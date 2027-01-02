import { Client,GatewayIntentBits,PermissionFlagsBits,AuditLogEvent,ChannelType,Events,MessageFlags } from 'discord.js';
import { createStore } from './store.mjs';
import { renderV2,isV2 } from './components-v2.mjs';
import { safeError,recentDiagnostics } from './diagnostics.mjs';
import { recordTaskEvent,reassignTask,overdueGroups,reserveTaskReminder,recordReminderResult } from './tasks.mjs';
import * as D from './domain.mjs';
import * as U from './ui.mjs';
import * as O from './onboarding.mjs';
import { hierarchyRanks } from './hierarchy.mjs';
import { createStickyService,STICKY_COMMAND } from './sticky.mjs';
import { developerAllowlist,configurationAccess,canConfigure } from './developer-access.mjs';
import { dashboardConfig,dashboardDiagnosticConfig,startDashboard } from './web.mjs';
import { REPEATS,createAssignment,generateRecurring,changeRecurring } from './recurring.mjs';
import { DEV_COMMAND,hubConfig,createHubTool,canUseHub } from './hub.mjs';
import { STATUS_INTERVAL_MS } from './status.mjs';
const {MODULES,METRICS,clean,id,now,date,week,shift,int,validDate,staffRecord,syncStaff,roleFor,managerScope,canRole,canPerson,log,addCredit,activeStrikes,progress,streak,inbox,snapshotWeek,purgeDedup,nextRole}=D;
const {cid,button,primary,success,danger,row,selector,entity,txt,back,modal,list,role,mention,channel,scopedStaff}=U;
let dashboardSettings=null,dashboardServer=null;
const dashboardRequested=!!(process.env.DASHBOARD_URL||process.env.DISCORD_CLIENT_SECRET||process.env.DISCORD_CLIENT_ID);
try{dashboardSettings=dashboardConfig();}catch(e){console.warn('Dashboard disabled:',e.message);}
const TOKEN=process.env.DISCORD_TOKEN;
if(!TOKEN)throw Error('Set DISCORD_TOKEN in Railway variables or .env.');
const db=await createStore();
let developerIds=new Set();try{developerIds=developerAllowlist();}catch(e){console.warn('Developer configuration override disabled:',e.message);}
let hubSettings=null;try{hubSettings=hubConfig();}catch(e){console.warn('Developer hub tools disabled:',e.message);}
const hubTool=createHubTool({config:hubSettings,db,flags:PermissionFlagsBits,types:ChannelType});
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMembers,GatewayIntentBits.GuildModeration,GatewayIntentBits.GuildVoiceStates,GatewayIntentBits.GuildMessages],allowedMentions:{parse:[]}});
const sticky=createStickyService({db,flags:PermissionFlagsBits,botId:()=>client.user?.id,authorize:async(g,u)=>(await configurationAccess(g,u,developerIds)).canConfigure,onError:e=>console.warn('Sticky message:',safeError(e))});
const commands=['setup','manage','staff','apply','help','staffos','autosetup'].map((name,i)=>({name,description:['Configure StaffOS (owner or developer)','Open the management dashboard','View your staff profile and tools','Browse staff openings','Learn how to use StaffOS','Open StaffOS - choose what you want to do','Scan server roles and channels for StaffOS setup'][i],dm_permission:false}));
commands.push(STICKY_COMMAND);
const memberRoles=m=>Array.isArray(m?.roles)?m.roles:[...(m?.roles?.cache?.keys()??[])];
const field=(name,value,inline=false)=>({name,value,inline});
const opts=(arr,fn)=>arr.map(fn);
const sorted=map=>Object.values(map).sort((a,b)=>String(b.created??b.at??'').localeCompare(String(a.created??a.at??'')));
const enabled=(s,k)=>{if(!s.config.modules[k])throw Error(MODULES[k]+' is disabled by the server owner.');};
const requireOwner=c=>{if(!c.owner)throw Error('Only the Discord server owner may access this feature.');};
const requireConfig=c=>{if(!canConfigure(c))throw Error('Only the Discord server owner or a verified StaffOS developer in this server may change settings.');};
const canOpening=(c,s,scope,rid)=>Object.hasOwn(s.config.roles,rid)&&(canConfigure(c)||canRole(s,scope,rid));
const requireManager=c=>{if(!c.scope)throw Error('You do not have management access.');};
const requireStaff=c=>{if(!c.s.staff[c.uid]?.active)throw Error('A configured staff role is required.');};
const assert=(x,msg='This action is not available.')=>{if(!x)throw Error(msg);return x;};
const get=(map,key)=>assert(map&&Object.hasOwn(map,key)&&map[key],'This record no longer exists.');
const ref=(i,k)=>i.fields.getTextInputValue(k).trim();
const bool=(v)=>{v=v.toLowerCase();if(!['yes','no'].includes(v))throw Error('Enter yes or no.');return v==='yes';};
const noPing={parse:[]};
async function dm(uid,content){try{await (await client.users.fetch(uid)).send({content:clean(content,1900),allowedMentions:noPing});return true;}catch{return false;}}
function isEphemeral(i){return !!i.message?.flags?.has?.(MessageFlags.Ephemeral);}
async function ack(i){if(i.deferred||i.replied)return;if(isEphemeral(i)&&(i.isMessageComponent()||(i.isModalSubmit()&&i.isFromMessage()))) await i.deferUpdate();else await i.deferReply({flags:MessageFlags.Ephemeral});}
const modern=()=>process.env.STAFFOS_COMPONENTS_V2!=='false';
async function send(i,payload){
 await ack(i);
 const legacy={content:i.staffosStatus??null,attachments:[],...payload};
 if(modern()||isV2(i.message)){
  const v2=renderV2(payload,i.staffosStatus,true,{brandUrl:dashboardSettings?.secure?dashboardSettings.url+'/brand-logo':null});
  if(v2)return i.editReply(v2);
  if(isV2(i.message)){
   // V2 flags cannot be removed. Preserve long records/files in a separate private reply.
   const info=renderV2(txt('Full record opened','The complete details are in the private response below.',[],[back('manage')]));
   await i.editReply(info);return i.followUp({flags:MessageFlags.Ephemeral,...legacy});
  }
 }
 return i.editReply(legacy);
}
async function notice(i,msg,destination='manage'){
  const [r,...args]=Array.isArray(destination)?destination:[destination];
  i.staffosStatus='**StaffOS** · '+clean(msg,900);
  try{const c=await context(i);return await route(c,r,args);}
  catch(e){console.warn('Could not reopen panel:',e.message);delete i.staffosStatus;return send(i,txt('StaffOS · Saved',msg,[],[row(button('Continue',r,...args),...(r==='staff'?[]:[button('Dashboard','staff')]))],0x42BF89));}
}
function errorDestination(i){
  const [,r,a]=String(i.customId??'').split('|');
  if(['m_metric','m_quota','quotametric','editquota','editquotaadvanced'].includes(r)&&a)return ['editquota',a];
  if(['m_role','m_roledetails','m_target','togglemanager','toggletrial','removerole','confirmremove'].includes(r)&&a)return ['roles'];
  if(['addroles','setmanagers','selectmanagers','toggle','setchannel','m_rules','m_handbook','m_interview','m_import','activate','clearmanagers'].includes(r))return ['setup'];
  if(['m_apply','openingapply','myappview'].includes(r))return ['apply'];
  if(['m_opening','m_interviewapp','m_score','m_decide','appassignconfirm'].includes(r))return ['recruit'];
  if(['m_tasksubmit','m_answer','m_leave','m_report','m_ticket','clockin','clockout'].includes(r))return ['staff'];
  return ['manage'];
}
async function fail(i,e){
  const m=safeError(e);
  console.error('Interaction:',m);
  delete i.staffosStatus;
  const target=errorDestination(i);const msg=txt('Unable to complete action',m||'Please try again.',[],[row(button('Go back',...target),...(target[0]==='staff'?[]:[button('My profile','staff')]))],0xD96877);
  try{await send(i,msg);}catch{}
}
async function context(i){
  assert(i.inGuild()&&i.guild,'Use StaffOS inside a Discord server.');
  const gid=i.guildId,uid=i.user.id,access=await configurationAccess(i.guild,uid,developerIds),owner=access.owner;
  let s=await db.read(gid); const rid=roleFor(s,memberRoles(i.member));
  if((s.staff[uid]?.role??null)!==rid|| (!!s.staff[uid]?.active)!==!!rid){
    await db.tx(gid,x=>syncStaff(x,uid,roleFor(x,memberRoles(i.member))));
    s=await db.read(gid);
  }
  return {i,gid,uid,...access,s,scope:managerScope(s,rid,owner),rid};
}
function scopeNow(c,s){return managerScope(s,roleFor(s,memberRoles(c.i.member)),c.owner);}
function checkPerson(c,s,u){assert(canPerson(s,scopeNow(c,s),u,c.uid),'You cannot manage this staff member.');return s.staff[u];}
function checkApp(c,s,a){assert(a.uid!==c.uid&&canRole(s,scopeNow(c,s),a.role),'You cannot manage this application.');return a;}
async function currentTarget(c,uid){const m=await c.i.guild.members.fetch({user:uid,force:true}).catch(()=>null);if(m&&!m.user?.bot){await db.tx(c.gid,s=>syncStaff(s,uid,roleFor(s,memberRoles(m))));c.s=await db.read(c.gid);}return m&&!m.user?.bot?m:null;}
async function roster(guild){
  const s=await db.read(guild.id);if(!s.configured)return 0;
  const members=await guild.members.fetch({time:30000});
  await db.tx(guild.id,x=>{
    for(const m of members.values())if(!m.user.bot)syncStaff(x,m.id,roleFor(x,memberRoles(m)));
    for(const u of Object.keys(x.staff))if(!members.has(u))syncStaff(x,u,null);
    x.config.lastRosterSync=now();
  });return members.size;
}
async function applyRole(c,uid,rid,removeOld){
  const g=c.i.guild;const member=await currentTarget(c,uid);
  assert(member&&!member.user.bot&&uid!==c.uid&&uid!==g.ownerId,'Cannot change that member.');
  const s=c.s;const scope=scopeNow(c,s);
  assert(Object.hasOwn(s.config.roles,rid)&&canRole(s,scope,rid),'You cannot assign this rank.');
  if(removeOld)assert(canPerson(s,scope,uid,c.uid),'You cannot manage that staff member.');
  if(!removeOld)assert(!s.staff[uid]?.active,'Applicant already holds a configured staff role. Use the staff role change tool.');
  const nr=await g.roles.fetch(rid);assert(nr&&!nr.managed&&nr.id!==g.id,'Configured role is unavailable.');
  const me=await g.members.fetchMe();assert(me.permissions.has(PermissionFlagsBits.ManageRoles)&&member.manageable&&nr.editable,'Move the bot role higher and grant Manage Roles.');
  const actor=await g.members.fetch({user:c.uid,force:true});
  assert(c.owner||actor.roles.highest.comparePositionTo(member.roles.highest)>0&&actor.roles.highest.comparePositionTo(nr)>0,'Discord role hierarchy blocks this change.');
  // Elevated roles require manual assignment by an authorized human; no privilege grants via bot.
  const high=[PermissionFlagsBits.Administrator,PermissionFlagsBits.ManageGuild,PermissionFlagsBits.ManageRoles,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ManageWebhooks,PermissionFlagsBits.BanMembers,PermissionFlagsBits.KickMembers,PermissionFlagsBits.ModerateMembers,PermissionFlagsBits.ManageMessages];
  assert(!high.some(p=>nr.permissions.has(p)),'This role has elevated Discord permissions. Assign it manually in Discord, then sync staff.');
  const oldIds=removeOld?memberRoles(member).filter(r=>r!==rid&&s.config.roles[r]):[];
  for(const oid of oldIds){const or=g.roles.cache.get(oid);assert(or&&or.editable&&canRole(s,scope,oid),'An existing staff role cannot be removed by this manager.');assert(c.owner||actor.roles.highest.comparePositionTo(or)>0,'Discord hierarchy blocks removing existing role.');}
  // Single Discord role-set request avoids partial add/remove; avoid replacing unrelated concurrent changes by fetching immediately above.
  const desired=memberRoles(member).filter(r=>r!==g.id&&!oldIds.includes(r));if(!desired.includes(rid))desired.push(rid);
  await member.roles.set(desired,'StaffOS authorized role transition by '+c.uid);
  await db.tx(c.gid,x=>{syncStaff(x,uid,roleFor(x,desired));log(x,c.uid,'Role transition',uid+' → '+rid);});
}
async function webOffboard(w,uid,reason){
  const c={...w,i:{guild:w.guild,member:w.member},gid:w.guild.id,s:await db.read(w.guild.id)};
  const m=await currentTarget(c,uid);assert(m&&m.manageable&&!m.user.bot&&uid!==c.i.guild.ownerId&&uid!==c.uid,'This member cannot be offboarded by the bot.');
  checkPerson(c,c.s,uid);const g=c.i.guild,ids=memberRoles(m).filter(r=>c.s.config.roles[r]);assert(ids.length,'Member already has no configured staff roles.');
  const me=await g.members.fetchMe(),actor=await g.members.fetch(c.uid);assert(me.permissions.has(PermissionFlagsBits.ManageRoles),'Bot needs Manage Roles.');
  assert(c.owner||actor.roles.highest.comparePositionTo(m.roles.highest)>0,'Discord hierarchy blocks offboarding.');
  for(const rid of ids){const r=g.roles.cache.get(rid);assert(r&&r.editable&&canRole(c.s,scopeNow(c,c.s),rid)&&(c.owner||actor.roles.highest.comparePositionTo(r)>0),'Cannot remove one of this member’s configured roles.');}
  await m.roles.remove(ids,'StaffOS web offboarding by '+c.uid);await db.tx(g.id,s=>{syncStaff(s,uid,null);log(s,c.uid,'Staff offboarded (web)',uid+' · '+reason);});await dm(uid,'Your staff role in '+g.name+' was removed. Reason: '+reason);
}
const postingPanels=new Set();
async function webPostPanel(c){
  requireConfig(c);
  if(c.developer&&!c.owner)assert((await configurationAccess(c.guild,c.uid,developerIds)).canConfigure,'Developer membership could not be verified.');
  const gid=c.guild.id;
  assert(!postingPanels.has(gid),'The public panel is already being updated. Please wait.');
  postingPanels.add(gid);
  try{
   const s=await db.read(gid);
   assert(s.configured&&s.config.publicPanel,'Activate StaffOS and select a public panel channel first.');
   const ch=await safeChannel(c.guild,s.config.publicPanel,ChannelType.GuildText);
   assert(ch.permissionsFor(c.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)===true,'Choose a channel visible to members.');
   const buttons=[],fields=[];
   if(s.config.modules.applications){buttons.push(primary('Apply for staff','apply'));fields.push(field('Join our staff team','Browse openings and submit an application.'));}
   if(s.config.modules.tickets&&s.config.ticketCategory){buttons.push(button('Get support','publicticket'));fields.push(field('Need help?','Open a private ticket with our staff team.'));}
   assert(buttons.length,'Enable applications or configure native tickets first.');
   const payload=txt(c.guild.name+' · Staff & support','Choose what you need to do.',fields,[row(...buttons)]);
   let posted=null;const old=s.config.publicPanelMessage;
   if(old?.channel===ch.id&&ch.messages?.fetch){
    let m;try{m=await ch.messages.fetch(old.id);}catch(e){if(![10003,10008].includes(Number(e.code)))throw e;}
    if(m?.author?.id===client.user.id){
     const next=(modern()||isV2(m))?renderV2(payload,null,true):null;
     posted=await m.edit(next??payload);
    }
   }
   if(!posted)posted=await ch.send(modern()?(renderV2(payload,null,false)??payload):payload);
   await db.tx(gid,x=>{if(posted?.id)x.config.publicPanelMessage={channel:ch.id,id:posted.id};log(x,c.uid,'Public panel posted',ch.id);if(c.developer&&!c.owner)log(x,c.uid,'Developer configuration override','postpanel');});
   return {message:'Public panel published or updated.'};
  }finally{postingPanels.delete(gid);}
}
async function webCloseTicket(g,t){if(!t.channel)return;const ch=await g.channels.fetch(t.channel).catch(()=>null);if(ch){await ch.send(txt('Ticket resolved',t.resolution));await ch.permissionOverwrites.edit(t.uid,{SendMessages:false});}}
async function safeChannel(g,id,type){
  const ch=await g.channels.fetch(id).catch(()=>null);
  assert(ch&&ch.type===type,'Select a valid channel in this server.');return ch;
}
async function showModal(c,title,route,args,fields){await c.i.showModal(modal(title,route,args,fields));}
const inputs={
 reason:[['reason','Reason',{long:true,max:1000}]],
 titleDetails:[['title','Title',{max:80}],['details','Details',{long:true,max:1500}]]
};
async function route(c,r,args=[],page=0) {
  const {i,s,uid,scope,owner}=c; const [a,b]=args;
  const out=x=>send(i,x);
  const man=()=>requireManager(c);
  const staff=()=>requireStaff(c);
  if(r==='nav')return route(c,i.values[0]);
  if(r==='page')return route(c,a,args.slice(2),Number(b));
  if(r==='filterlist'){assert(['recruit','tasks','mytasks','leaves','myleave','tickets','mytickets','reports'].includes(a),'Invalid list filter.');return route(c,a,[i.values[0]],0);}
  if(r==='staffos')return route(c,c.developer?'setup':scope?'manage':'staff');
  if(r==='setup'){if(!canConfigure(c))return out(txt('Owner access required','Only the server owner or a verified StaffOS developer in this server can change settings. Open your own workspace instead.',[],[row(button('My workspace','staffos'))]));if(c.developer)i.staffosStatus='Developer configuration access · '+i.guild.name+' · changes are audited.';return out(O.setupStatus(i.guild,s,PermissionFlagsBits,dashboardSettings?.url??null));}
  if(r==='quickreview'){requireConfig(c);return out(s.configured?O.setupStatus(i.guild,s,PermissionFlagsBits,dashboardSettings?.url??null):O.quickReview(s,dashboardSettings?.url??null,i.guild));}
  if(r==='autosetup'){requireConfig(c);await ack(i);await i.guild.roles.fetch?.().catch(()=>{throw Error('Could not refresh server roles. Try Auto Setup again.');});await i.guild.channels.fetch?.().catch(()=>{throw Error('Could not refresh server channels. Try Auto Setup again.');});if((i.guild.memberCount??0)<=1000)await i.guild.members.fetch({time:10000}).catch(()=>{});return out(O.autoSetupPanel(i.guild,s,PermissionFlagsBits,null,true));}
  if(r==='choosequickroles'){requireConfig(c);return out(txt('StaffOS | Choose staff roles','Select the existing Discord roles StaffOS should track. The bot will find members with those roles. Discord permissions are not changed.',[],[entity(6,'Choose staff roles','addroles',['quick'],25),row(button('Edit tracked roles','roles'),button('Back to setup','setup'))]));}
  if(r==='configurechannel'){requireConfig(c);assert(['reportsChannel','publicPanel','ticketCategory'].includes(a),'Unknown channel setting.');const status=O.channelStatus(i.guild,s,a,PermissionFlagsBits);const info={reportsChannel:'Choose a private text channel where management can receive reports.',publicPanel:'Choose a member-visible text channel for applications or support requests. Once selected, publish your panel.',ticketCategory:'Choose a Discord category where private support ticket channels can be created.'};
    return out(txt('StaffOS | '+O.SMART_NAMES[a],info[a],[field('Current setting',status.valid?channel(status.channel.id):status.reason)],[entity(8,'Select a destination','setchannel',[a,'quick'],1,a==='ticketCategory'?[4]:[0]),row(...(a==='publicPanel'&&status.valid&&s.configured?[primary('Publish panel','postpanel')]:[]),button('Back to setup','setup'))]));}
  if(r==='settingpick'){requireConfig(c);const [target,arg]=String(i.values?.[0]??'').split(':');assert(['roles','quickmanagers','quotaquick','hirehub','configurechannel','modules','rules','advancedsettings'].includes(target),'Unknown setting.');return route(c,target,arg?[arg]:[]);}
  if(r==='advancedsettings'){requireConfig(c);return out(U.setup(s,true));}
  if(r==='nextstep'){man();const next=O.nextStep(s,scope,uid,owner);return route(c,next.route??'manage');}
  if(r==='workhub'){man();enabled(s,'tasks');return out(O.workHub(s,scope,uid));}
  if(r==='goalhub'){man();enabled(s,'quotas');return out(O.goalHub(s,owner));}
  if(r==='hirehub'){if(c.developer)return route(c,'openings');man();enabled(s,'applications');return out(O.hiringHub(s,scope,uid,owner));}
  if(r==='staffmore')return out(U.staffMore(s,uid,scope));
  if(r==='wizard'){requireConfig(c);return out(U.wizard(s,a));}
  if(r==='manage'){if(c.developer&&(!scope||!s.configured))return route(c,'setup');return out(O.home(s,scope,uid,owner,dashboardSettings?.url??null));}
  if(r==='tools'){man();return out(s.configured?O.moreTools(s,owner):O.home(s,scope,uid,owner,dashboardSettings?.url??null));}
  if(r==='gettingstarted'){requireConfig(c);return out(O.gettingStarted(s));}
  if(r==='homeaction'){man();const choice=i.values[0];assert(['inbox','team','taskpick','quotaquick','quotas','recruit','leaves','progression','tickets','training','weekly','setup'].includes(choice),'Choose an available action.');return route(c,choice);}
  if(r==='smartsetup'){requireConfig(c);return route(c,'autosetup');}
  if(r==='featurepreset'){requireConfig(c);return out(txt('Choose a starting point','Start with essentials or keep every feature available. You can enable more later. Existing records are never deleted. Current feature settings change only if you confirm.',[field('Recommended starter','Weekly goals, assignments, leave requests, evaluations and reports.'),field('Full feature set','Every available module except optional voice attendance.')],[row(primary('Use starter features','confirmpreset','starter'),button('Use full feature set','confirmpreset','full')),row(button('Customize individually','modules'),button('Back','wizard',3))]));}
  if(r==='confirmpreset'){requireConfig(c);assert(['starter','full'].includes(a),'Unknown preset.');return out(txt('Apply '+a+' feature preset?','This changes which modules are enabled. Data and existing Discord channels remain intact.',[],[row(success('Apply preset','applypreset',a),button('Cancel','featurepreset'))]));}
  if(r==='quotaquick'){requireConfig(c);enabled(s,'quotas');const roles=Object.entries(s.config.roles).map(([value,r])=>({value,label:r.name,detail:Object.values(r.quotas??{}).filter(x=>x>0).length+' weekly target(s)'}));return out(txt('Set your weekly staff goals','Choose the role whose weekly targets you want to set. For example, helpers could have two active days and one verified assignment per week.',[],[...(roles.length?[selector('Choose a staff role','quotaquickselect',roles)]:[row(primary('Add staff roles','wizard',1))]),back('goalhub')]));}
  if(r==='quotaquickselect'){requireConfig(c);return route(c,'editquota',[i.values[0]]);}
  if(r==='starterquota'){requireConfig(c);enabled(s,'quotas');const x=get(s.config.roles,a);assert(!Object.values(x.quotas??{}).some(v=>v>0),'This role already has targets; edit them individually.');return out(txt('Set example targets for '+x.name,'These are suggested beginner goals, not mandatory rules. Two active days count meaningful recorded activity. '+(s.config.modules.tasks?'One completed assignment counts after management verifies it.':'Assignments are disabled.'),[],[row(success('Apply example goals','applystarterquota',a),button('Cancel','editquota',a))]));}
  if(r==='staff')return out(U.staff(s,uid,scope));
  if(r==='help')return out(O.helpHub(s,scope,canConfigure(c)));
  if(r==='learnselect')return out(O.learn(s,i.values[0],scope,canConfigure(c)));
  if(r==='learn')return out(O.learn(s,a,scope,canConfigure(c)));
  if(r==='practice')return out(O.practice(a,b));
  if(r==='setuproles'){requireConfig(c);return out(txt('Select staff roles','Select up to 25 existing roles. New roles use their actual Discord hierarchy order as their initial rank. They do not become managers until configured.',[],[entity(6,'Select staff roles','addroles',[],25),back('setup')]));}
  if(r==='quickmanagers'){requireConfig(c);return out(U.managersPanel(s));}
  if(r==='stafftarget'){requireConfig(c);const x=get(s.config.roles,a);return showModal(c,'Minimum staffing target','m_target',[a],[['target','Minimum role members (0 = disabled)',{value:x.target??0}]]);}
  if(r==='roles'){requireConfig(c);return out(U.roles(s));}
  if(r==='roleview'){requireConfig(c);return out(U.roleView(s,a??i.values?.[0]));}
  if(r==='editrole'){
    requireConfig(c);const x=get(s.config.roles,a);return showModal(c,'Edit staff role details','m_roledetails',[a],[['rank','Rank (higher = senior)',{value:x.rank}],['department','Department (* = all departments)',{value:x.department}],['responsibilities','Responsibilities',{long:true,value:x.responsibilities,required:false,max:900}]]);
  }
  if(r==='editquota'||r==='allquotas'){requireConfig(c);return out(U.quotaEditor(s,a,r==='allquotas'));}
  if(r==='quotametric'){
    requireConfig(c);const x=get(s.config.roles,a),metric=i.values[0];assert(METRICS[metric],'Unknown quota metric.');return showModal(c,'Set weekly quota','m_metric',[a,metric],[['target',METRICS[metric]+' (0 = disabled)',{value:x.quotas?.[metric]??0,max:5}]]);
  }
  if(r==='editquotaadvanced'){
    requireConfig(c);const x=get(s.config.roles,a);return showModal(c,'Advanced quota editing','m_quota',[a],[['quotas','Metric=target, one per line',{long:true,value:Object.entries(x.quotas??{}).map(([k,v])=>k+'='+v).join('\n'),required:false,placeholder:'tickets=10\nmoderation=5\ndays=4',max:400}]]);
  }
  if(r==='removerole'){requireConfig(c);return out(txt('Remove staff role?','This stops tracking the role and retains historical records. It does not delete the Discord role.',[],[row(danger('Confirm removal','confirmremove',a),button('Cancel','roles'))]));}
  if(r==='modules'){requireConfig(c);return out(U.modulePanel(s));}
  if(r==='channels'){requireConfig(c);return out(U.channelPanel(s));}
  if(r==='channelclear'){requireConfig(c);return out(txt('Settings · Clear a channel','Clear only the selected channel setting. Existing Discord channels and messages will not be deleted.',[],[selector('Choose a setting to clear','clearonechannel',[{label:'Weekly report channel',value:'reportsChannel'},{label:'Ticket category',value:'ticketCategory'},{label:'Public panel channel',value:'publicPanel'}]),row(danger('Clear all channel settings','clearchannels'),button('Cancel','channels'))]));}
  if(r==='clearchannels'){requireConfig(c);return out(txt('Clear all channel settings?','This disconnects reporting, tickets and the public panel destination. No Discord channels or messages will be deleted.',[],[row(danger('Confirm clear all','confirmclearchannels'),button('Cancel','channels'))],0xE0A657));}
  if(r==='rules'){requireConfig(c);return out(txt('Rules & handbook','Configure progression thresholds, weekly reports, onboarding and interview questions.',[field('Promotion',s.config.promotionWeeks+' consecutive met weeks',true),field('Strikes',String(s.config.strikeLimit),true),field('Trial',s.config.trialDays+' days',true),field('Report hour','Monday '+s.config.reportHour+':00 UTC',true),field('Alerts',s.config.alerts?'Enabled':'Disabled',true)],[row(button('Progression rules','editrules'),button('Staff handbook','edithandbook'),button('Interview prompts','editinterview')),row(button('Toggle alerts','togglealerts'),button('Export configuration','exportconfig'),button('Import configuration','importconfig')),back('setup')]));}
  if(r==='editrules'){requireConfig(c);return showModal(c,'Progression and report rules','m_rules',[],[['weeks','Weeks meeting quota',{value:s.config.promotionWeeks}],['strikes','Strike review threshold',{value:s.config.strikeLimit}],['trial','Trial length in days',{value:s.config.trialDays}],['hour','Monday report hour UTC (0–23)',{value:s.config.reportHour}]]);}
  if(r==='edithandbook'){requireConfig(c);return showModal(c,'Staff handbook','m_handbook',[],[['body','Handbook and onboarding guidance',{long:true,value:s.config.handbook,max:3500}]]);}
  if(r==='editinterview'){requireConfig(c);return showModal(c,'Interview questions','m_interview',[],[['body','Questions, one per line',{long:true,value:s.config.interviewQuestions,max:2000}]]);}
  if(r==='importconfig'){requireConfig(c);return showModal(c,'Import settings','m_import',[],[['body','Paste exported portable JSON',{long:true,max:4000}]]);}
  if(r==='permissions'){
    requireConfig(c);const me=await i.guild.members.fetchMe();
    const checks=[['View Audit Log',PermissionFlagsBits.ViewAuditLog],['Manage Channels',PermissionFlagsBits.ManageChannels],['Manage Roles',PermissionFlagsBits.ManageRoles],['Send Messages',PermissionFlagsBits.SendMessages],['Embed Links',PermissionFlagsBits.EmbedLinks]];
    const n=checks.filter(([,p])=>me.permissions.has(p)).length;
    return out(txt('Settings · Permission check','**'+n+'/'+checks.length+' permissions available** '+U.bar(n,checks.length,5)+'\nCorrect missing permissions for the features you enabled.',[
      field('Permissions',checks.map(([l,p])=>(me.permissions.has(p)?'\u2705 ':'\u274C ')+l).join('\n')),
      field('Also verify','Enable Server Members Intent in the Developer Portal. Keep the bot role above non-elevated staff roles it may manage.')
    ],[row(button('Check again','permissions'),button('Back to settings','setup'),...(!s.configured?[button('Review & launch','wizard',5)]:[]))],n===checks.length?0x42BF89:0xE0A657));
  }
  if(r==='team'){man();return listSend(c,'Staff team','Manage lower-ranked staff (or all staff if you own the server).',scopedStaff(s,scope,uid).map(([u,x])=>({label:i.guild.members.cache.get(u)?.displayName??u,value:u,detail:s.config.roles[x.role]?.name??'Staff'})),'pickperson',page,'team',[row(button('Find a member','findstaff'),button('Sync roster','sync'),...(owner?[button('Archived staff','archived')]:[]))]);}
  if(r==='archived'){requireOwner(c);return listSend(c,'Archived staff records','Previous staff members retain their records. Offboarding removes configured Discord staff roles only.',Object.entries(s.staff).filter(([,x])=>!x.active).map(([value,x])=>({label:i.guild.members.cache.get(value)?.displayName??value,value,detail:'Joined '+x.joined.slice(0,10)})),'archiveperson',page,'archived');}
  if(r==='archiveperson'){requireOwner(c);return out(U.person(s,a??i.values?.[0],scope,uid,i.guild.members.cache.get(a??i.values?.[0])?.displayName));}
  if(r==='offboard'){checkPerson(c,s,a);assert(s.staff[a].active,'Already inactive.');return showModal(c,'Offboard staff member','m_offboard',[a],[['reason','Reason (removes all configured roles)',{long:true,max:1000}],['confirm','Type OFFBOARD to confirm',{max:20}]]);}
  if(r==='findstaff'){man();return out(txt('Find a staff member','Select a member to load their live role and staff record.',[],[entity(5,'Choose member','pickperson'),back('team')]));}
  if(r==='pickperson'||r==='person'){man();await ack(i);const u=a??i.values?.[0];await currentTarget(c,u);return out(U.person(c.s,u,scopeNow(c,c.s),uid,i.guild.members.cache.get(u)?.displayName));}
  if(r==='personaction'){man();checkPerson(c,c.s,a);return route(c,i.values[0],[a]);}
  if(r==='history'||r==='myhistory'){
    const u=r==='myhistory'?uid:a;if(r==='history')checkPerson(c,s,u);else assert(s.staff[u],'No staff history found.');
    const x=get(s.staff,u);return out(txt('Staff history',mention(u),[field('Role changes',x.history.slice(-8).map(h=>h.at.slice(0,10)+' • '+role(h.from)+' → '+role(h.to)).join('\n')||'None'),field('Strikes',x.strikes.slice(-8).map(v=>v.at.slice(0,10)+' • '+(v.revoked?'Revoked: ':'')+v.reason).join('\n')||'None'),field('Evaluations',x.evaluations.slice(-5).map(v=>v.at.slice(0,10)+' • '+v.score+'/10 — '+v.notes).join('\n')||'None'),...(r==='history'?[field('Private notes',x.notes.slice(-5).map(v=>v.at.slice(0,10)+' • '+v.body).join('\n')||'None')]:[])],[back(r==='history'?'team':'staff')]));
  }
  if(r==='credit'){checkPerson(c,s,a);enabled(s,'quotas');return out(txt('Verified staff activity',mention(a)+' · Choose the credit type. Credits require evidence and are audited.',[],[selector('Choose activity metric','creditmetric',Object.entries(METRICS).filter(([k])=>k!=='days').map(([value,label])=>({value,label})),a),row(button('Back to staff profile','person',a))]));}
  if(r==='creditmetric'){checkPerson(c,s,a);enabled(s,'quotas');const metric=i.values[0];assert(METRICS[metric]&&metric!=='days','Invalid credit metric.');return showModal(c,'Add verified activity','m_creditqty',[a,metric],[['amount',METRICS[metric]+' (1–100)',{value:'1'}],['reason','Verification or evidence',{long:true,max:1000}]]);}
  if(r==='note'){checkPerson(c,s,a);return showModal(c,'Private management note','m_note',[a],[['body','Note',{long:true,max:1000}]]);}
  if(r==='strike'){checkPerson(c,s,a);enabled(s,'discipline');return showModal(c,'Issue disciplinary strike','m_strike',[a],inputs.reason);}
  if(r==='revokes'){checkPerson(c,s,a);enabled(s,'discipline');const items=s.staff[a].strikes.filter(x=>!x.revoked).map(x=>({label:clean(x.reason,90),value:x.id,detail:x.at.slice(0,10)}));return out(txt('Revoke a strike','Select an active strike to document its revocation.',[],[...(items.length?[selector('Choose strike','revokeselect',items,a)]:[]),back('team')]));}
  if(r==='revokeselect'){checkPerson(c,s,a);return showModal(c,'Revoke strike','m_revoke',[a,i.values[0]],inputs.reason);}
  if(r==='eval'){checkPerson(c,s,a);enabled(s,'reviews');return showModal(c,'Performance evaluation','m_eval',[a],[['score','Score 0–10',{}],['notes','Feedback and action plan',{long:true,max:1500}]]);}
  if(r==='trial'){checkPerson(c,s,a);enabled(s,'reviews');return out(txt('Trial period',s.staff[a].trial?.status==='active'?'Ends '+s.staff[a].trial.due+' • Review training and performance before deciding.':'No active trial.',[],[...(s.staff[a].trial?.status==='active'?[row(primary('Pass','trialdecision',a,'passed'),danger('Fail','trialdecision',a,'failed'),button('Extend','trialdecision',a,'extended'))]:[]),back('team')]));}
  if(r==='trialdecision'){checkPerson(c,s,a);return showModal(c,'Review trial period','m_trial',[a,b],[['reason','Decision and feedback',{long:true,max:1000}],...(b==='extended'?[['days','Extra days (1–90)',{value:'7'}]]:[])]);}
  if(r==='rolechange'){checkPerson(c,s,a);enabled(s,'reviews');const choices=Object.entries(s.config.roles).filter(([rid])=>rid!==s.staff[a].role&&canRole(s,scope,rid)).map(([value,x])=>({value,label:x.name,detail:x.department+' • '+x.rank}));return out(txt('Change staff role','Only non-elevated Discord roles can be assigned automatically. Elevated roles must be assigned manually by authorized owners.',[],[...(choices.length?[selector('Select new staff role','roleconfirm',choices,a)]:[]),back('team')]));}
  if(r==='roleconfirm'){checkPerson(c,s,a);const rid=i.values[0];assert(canRole(s,scope,rid),'Rank not in scope.');return out(txt('Confirm staff role change',mention(a)+' → '+role(rid)+'\nThis replaces their configured staff roles and keeps unrelated roles.',[],[row(danger('Confirm change','roleexecute',a,rid),button('Cancel','team'))]));}
  if(r==='assigntask'){checkPerson(c,s,a);enabled(s,'tasks');return out(txt('Assign work','Choose how often this responsibility should repeat. A repeating task creates a new assignment automatically after each deadline.',[],[row(primary('One time','taskfrequency',a,'once'),button('Daily','taskfrequency',a,'daily'),button('Weekly','taskfrequency',a,'weekly'),button('Every 2 weeks','taskfrequency',a,'biweekly')),row(button('Cancel','workhub'))]));}
  if(r==='taskfrequency'){checkPerson(c,s,a);enabled(s,'tasks');assert(Object.hasOwn(REPEATS,b),'Invalid frequency.');return showModal(c,b==='once'?'Assign a task':'Create recurring task','m_task',[a,b],[...inputs.titleDetails,['due','First due date (YYYY-MM-DD)',{value:shift(date(),b==='daily'?1:b==='biweekly'?14:7)}]]);}
  if(r==='quotas'){
    man();enabled(s,'quotas');const records=scopedStaff(s,scope,uid).map(([u,x])=>({u,x,p:progress(s,u)}));
    const eligible=records.filter(x=>x.p.applicable),met=eligible.filter(x=>x.p.met).length;
    const items=records.map(({u,x,p})=>({label:i.guild.members.cache.get(u)?.displayName??u,value:u,detail:(s.config.roles[x.role]?.name??'Staff')+' · '+(!p.applicable?'No applicable quota':p.met?'All targets met':p.quotas.filter(q=>q.met).length+'/'+p.quotas.length+' targets met')}));
    return listSend(c,'Quota overview · '+week(),'**'+met+'/'+eligible.length+' eligible staff meeting their weekly targets.** '+U.bar(met,eligible.length||1,10)+'\nSelect a member to view their individual progress.',items,'pickperson',page,'quotas',[row(...[owner?button('Set weekly goals','quotaquick'):null,s.config.modules.reports?button('Weekly reports','weekly'):null].filter(Boolean))]);
  }
  if(r==='progression'){man();enabled(s,'reviews');return listSend(c,'Progression & trials','Select a staff member to review their evaluations, promotion status or trial.',scopedStaff(s,scope,uid).map(([u,x])=>({label:i.guild.members.cache.get(u)?.displayName??u,value:u,detail:streak(s,u)+' week streak • '+activeStrikes(x)+' strikes'})),'pickperson',page,'progression');}
  if(r==='inbox'){
    man();const all=U.queueEntries(s,scope,uid),filter=a??'all',names={all:'All',app:'Applications',leave:'Inactivity',task:'Assignments',person:'Staff reviews',report:'Confidential reports'};
    assert(Object.hasOwn(names,filter),'Invalid inbox filter.');
    const items=all.filter(x=>filter==='all'||x.kind===filter).map(x=>{
      const record=x.kind==='app'?s.applications[x.id]:x.kind==='leave'?s.leave[x.id]:x.kind==='task'?s.tasks[x.id]:null;
      const target=record?.uid??(x.kind==='person'?x.id:null),name=target?(i.guild.members.cache.get(target)?.displayName??target):null;
      return {label:x.label+(name?' · '+name:''),value:x.key,detail:x.kind==='person'?'Staff review required':x.detail};
    });
    const filters=Object.entries(names).map(([value,label])=>({value,label:label+' ('+(value==='all'?all.length:all.filter(x=>x.kind===value).length)+')',default:filter===value}));
    return listSend(c,'Management inbox','**'+all.length+' actionable record(s)** · Showing '+names[filter]+'. Choose a request below. Filters are optional.',items,'inboxselect',page,'inbox',[selector('Filter inbox','inboxfilter',filters)],{pageArgs:[filter]});
  }
  if(r==='inboxfilter'){man();return route(c,'inbox',[i.values[0]]);}
  if(r==='inboxselect'){man();const [kind,key]=i.values[0].split(':');return route(c,{app:'apprecord',leave:'leaverecord',report:'reportrecord',person:'person',task:'taskrecord'}[kind],[key]);}
  if(r==='apply'){enabled(s,'applications');assert(s.configured,'StaffOS setup is not complete.');const items=sorted(s.openings).filter(o=>o.open&&s.config.roles[o.role]).map(o=>({label:o.title,value:o.id,detail:clean(o.description,100)}));return listSend(c,'Staff applications',items.length?'Select an available position.':'No positions are currently accepting applications.',items,'openingapply',page,'apply',[row(button('My applications','myapps'))]);}
  if(r==='myapps'){enabled(s,'applications');return listSend(c,'My applications','View status and interview details.',sorted(s.applications).filter(x=>x.uid===uid).map(x=>({label:x.position,value:x.id,detail:x.status})),'myappview',page,'myapps');}
  if(r==='myappview'){const x=get(s.applications,a??i.values?.[0]);assert(x.uid===uid,'Not your application.');return out(txt(x.position,'Application status: '+status(x.status),[field('Interview',x.interview?x.interview.when+'\n'+x.interview.notes:'Not scheduled'),field('Decision',x.decision?.reason??'Awaiting review')],[back('apply')]));}
  if(r==='openingapply'){
    enabled(s,'applications');const x=get(s.openings,i.values[0]);assert(x.open&&s.config.roles[x.role],'This position is closed.');assert(!Object.values(s.applications).some(y=>y.uid===uid&&y.opening===x.id&&['pending','interview','evaluated'].includes(y.status)),'You already have an active application for this opening.');
    return showModal(c,clean(x.title,45),'m_apply',[x.id],x.questions.map((q,k)=>['q'+k,clean(q,45),{long:true,max:1000}]));
  }
  if(r==='recruit'){
    man();enabled(s,'applications');
    const all=sorted(s.applications).filter(x=>x.uid!==uid&&canRole(s,scope,x.role)),filter=a??'pending',filters={pending:'Needs review',accepted:'Accepted',denied:'Denied',all:'All applications'};
    const records=filterRecords(all,filter,filters,x=>['pending','interview','evaluated'].includes(x.status));
    return listSend(c,'Recruitment center','**'+all.filter(x=>['pending','interview','evaluated'].includes(x.status)).length+' awaiting review.** · '+filters[filter],records.map(x=>({label:x.position+' · '+(i.guild.members.cache.get(x.uid)?.displayName??x.uid),value:x.id,detail:U.status(x.status)})),'apprecord',page,'recruit',[row(primary('Manage openings','openings'),button('Interview guide','interviewguide')),filterMenu('recruit',filters,filter)],{pageArgs:[filter]});
  }
  if(r==='openings'){if(!canConfigure(c))man();enabled(s,'applications');const items=sorted(s.openings).filter(x=>canOpening(c,s,scope,x.role)).map(x=>({label:x.title,value:x.id,detail:x.open?'Open':'Closed'}));return listSend(c,'Staff openings','Create an opening for a role you manage. Questions are limited to five.',items,'openingview',page,'openings',[row(primary('Create opening','openingrole'))]);}
  if(r==='openingrole'){if(!canConfigure(c))man();enabled(s,'applications');const items=Object.entries(s.config.roles).filter(([rid])=>canOpening(c,s,scope,rid)).map(([value,x])=>({label:x.name,value,detail:x.department}));return out(txt('New opening','Choose the target staff role.',[],[...(items.length?[selector('Choose role','openingselect',items)]:[]),back('openings')]));}
  if(r==='openingselect'){if(!canConfigure(c))man();const rid=i.values[0];assert(canOpening(c,s,scope,rid),'Role outside your scope.');return showModal(c,'Create staff opening','m_opening',[rid],[['title','Position title',{max:80}],['description','Position description',{long:true,max:700}],['questions','1–5 questions (one per line, ≤45 chars)',{long:true,max:230,value:s.config.questions.join('\n')}]]);}
  if(r==='openingview'){if(!canConfigure(c))man();const x=get(s.openings,a??i.values?.[0]);assert(canOpening(c,s,scope,x.role),'Opening outside your scope.');return out(txt(x.title,x.description,[field('Status',x.open?'Accepting applications':'Closed'),field('Questions',x.questions.join('\n'))],[row(button(x.open?'Close opening':'Reopen opening','openingtoggle',x.id)),back('openings')]));}
  if(r==='apprecord'){man();enabled(s,'applications');const x=get(s.applications,a??i.values?.[0]);checkApp(c,s,x);return out(U.appView(s,x));}
  if(r==='appanswers'){man();enabled(s,'applications');const x=checkApp(c,s,get(s.applications,a));return out(txt('Full application answers',x.position+' • '+mention(x.uid),x.questions.map((q,n)=>field(q,x.answers[n]||'No response')),[row(button('Back to application','apprecord',a))]));}
  if(r==='interviewguide'){man();return out(txt('Interview guide',s.config.interviewQuestions,[],[back('recruit')]));}
  if(r==='interview'||r==='appscore'||r==='appdecision'){man();enabled(s,'applications');const x=get(s.applications,a);checkApp(c,s,x);assert(['pending','interview','evaluated'].includes(x.status),'Application already decided.');
    if(r==='interview')return showModal(c,'Schedule interview','m_interviewapp',[a],[['when','Date/time including time zone',{max:100}],['notes','Joining instructions',{long:true,max:1000}]]);
    if(r==='appscore')return showModal(c,'Evaluate interview','m_score',[a],[['score','Score 0–10',{}],['notes','Interview evaluation',{long:true,max:1500}]]);
    return showModal(c,b==='accepted'?'Accept application':'Deny application','m_decide',[a,b],inputs.reason);
  }
  if(r==='appassign'){man();const x=get(s.applications,a);checkApp(c,s,x);assert(x.status==='accepted','Application not accepted.');return out(txt('Assign accepted position?',mention(x.uid)+' → '+role(x.role)+'\nElevated roles must be assigned manually.',[],[row(primary('Confirm role assignment','appassignconfirm',a),button('Cancel','recruit'))]));}
  if(r==='tasks'||r==='mytasks'){
    enabled(s,'tasks');if(r==='tasks')man();else staff();
    const all=sorted(s.tasks).filter(x=>r==='tasks'?canPerson(s,scope,x.uid,uid):x.uid===uid),filter=a??'active',filters={active:'Open & awaiting review',submitted:'Awaiting verification',completed:'Completed',all:'All assignments'};
    const records=filterRecords(all,filter,filters,x=>['open','submitted'].includes(x.status));
    return listSend(c,r==='tasks'?'Assignment center':'My assignments','**'+all.filter(x=>['open','submitted'].includes(x.status)).length+' active assignments.** · '+filters[filter],records.map(x=>({label:x.title,value:x.id,detail:U.status(x.status)+' · Due '+x.due+(r==='tasks'?' · '+(i.guild.members.cache.get(x.uid)?.displayName??x.uid):'')})),r==='tasks'?'taskrecord':'mytaskrecord',page,r,[...(r==='tasks'?[row(primary('Assign a task','taskpick'),button('Recurring tasks','recurring'))]:[]),filterMenu(r,filters,filter)],{pageArgs:[filter]});
  }
  if(r==='recurring'){man();enabled(s,'tasks');const items=Object.values(s.recurringTasks??{}).filter(t=>canPerson(s,scope,t.uid,uid)).map(t=>({label:t.title,value:t.id,detail:(t.active?'Active':'Paused')+' · '+t.repeat+' · Due '+t.nextDue}));return listSend(c,'Recurring assignments','Manage repeating responsibilities. Pausing a schedule does not cancel the tasks that already exist.',items,'recurringview',page,'recurring',[row(primary('Create recurring assignment','taskpick'),button('How repeating tasks work','learn','tasks'))]);}
  if(r==='recurringview'){man();enabled(s,'tasks');const t=get(s.recurringTasks??{},a??i.values?.[0]);checkPerson(c,s,t.uid);return out(txt('Recurring task · '+t.title,t.details,[field('Assigned to',mention(t.uid)),field('Repeats',t.repeat,true),field('Status',t.active?'Active':'Paused',true),field('Next deadline',t.nextDue,true),...(t.pauseReason?[field('Reason paused',t.pauseReason)]:[])],[row(button(t.active?'Pause schedule':'Resume schedule','recurringchange',t.id,t.active?'pause':'resume'),button('Back to schedules','recurring'))]));}
  if(r==='taskpick'){man();enabled(s,'tasks');const people=scopedStaff(s,scope,uid);const choices=people.map(([u,x])=>({label:i.guild.members.cache.get(u)?.displayName??u,value:u,detail:s.config.roles[x.role]?.name??'Staff'}));
    return listSend(c,'Assign a task',choices.length?'Choose the staff member who will do the work.':'No eligible staff yet. Assign a configured staff role in Discord, then sync the roster.',choices,'taskpickselect',page,'taskpick',[row(button('Sync staff roster','sync'))],{parent:'workhub'});}

  if(r==='taskpickselect'){man();enabled(s,'tasks');const u=i.values[0];checkPerson(c,s,u);assert(s.staff[u].active,'Choose an active staff member.');return route(c,'assigntask',[u]);}
  if(r==='taskrecord'||r==='mytaskrecord'){enabled(s,'tasks');const t=get(s.tasks,a??i.values?.[0]);if(r==='taskrecord')checkPerson(c,s,t.uid);else assert(t.uid===uid,'Not your task.');return out(U.taskView(t,r==='taskrecord'));}
  if(r==='taskreassign'){enabled(s,'tasks');const t=get(s.tasks,a);checkPerson(c,s,t.uid);assert(['open','submitted'].includes(t.status),'Task already closed.');const choices=scopedStaff(s,scope,uid).filter(([u])=>u!==t.uid).map(([u,x])=>({label:i.guild.members.cache.get(u)?.displayName??u,value:u,detail:s.config.roles[x.role]?.name??'Staff'}));return listSend(c,'Reassign task',t.title+' — select another eligible staff member.',choices,'tasknewassignee',page,'taskreassign',[],{parent:'tasks',pageArgs:[a],selectArgs:[a]});}
  if(r==='tasksubmit'){enabled(s,'tasks');const t=get(s.tasks,a);assert(t.uid===uid&&t.status==='open','Cannot submit this task.');return showModal(c,'Submit completion','m_tasksubmit',[a],[['body','What did you complete? Include evidence.',{long:true,max:1500}]]);}
  if(['taskapprove','taskreturn','taskcancel'].includes(r)){enabled(s,'tasks');const t=get(s.tasks,a);checkPerson(c,s,t.uid);return showModal(c,{taskapprove:'Verify task completion',taskreturn:'Return task for revision',taskcancel:'Cancel task'}[r],'m_taskdecision',[a,r],inputs.reason);}
  if(r==='leaves'||r==='myleave'){
    enabled(s,'leave');if(r==='leaves')man();else staff();
    const all=sorted(s.leave).filter(l=>r==='leaves'?canPerson(s,scope,l.uid,uid):l.uid===uid),filter=a??(r==='leaves'?'pending':'all'),filters={pending:'Pending',approved:'Approved',denied:'Denied',all:'All requests'};
    const records=filterRecords(all,filter,filters,x=>x.status==='pending');
    return listSend(c,r==='leaves'?'Inactivity center':'My inactivity requests','Approved leave proportionally adjusts weekly quota targets. · '+filters[filter],records.map(l=>({label:l.from+' to '+l.to,value:l.id,detail:U.status(l.status)+' · '+(i.guild.members.cache.get(l.uid)?.displayName??l.uid)})),r==='leaves'?'leaverecord':'myleaverecord',page,r,[...(r==='myleave'?[row(primary('Request time off','newleave'))]:[]),filterMenu(r,filters,filter)],{pageArgs:[filter]});
  }
  if(r==='newleave'){staff();enabled(s,'leave');return showModal(c,'Request inactivity','m_leave',[],[['from','First day (YYYY-MM-DD)',{value:date()}],['to','Last day (YYYY-MM-DD)',{value:shift(date(),7)}],['reason','Reason',{long:true,max:1000}]]);}
  if(r==='leaverecord'||r==='myleaverecord'){enabled(s,'leave');const l=get(s.leave,a??i.values?.[0]);if(r==='leaverecord')checkPerson(c,s,l.uid);else assert(l.uid===uid,'Not your request.');return out(U.leaveView(l,r==='leaverecord'));}
  if(r==='leavedecl'){enabled(s,'leave');checkPerson(c,s,get(s.leave,a).uid);return showModal(c,b==='approved'?'Approve inactivity':'Deny inactivity','m_leavedecl',[a,b],inputs.reason);}
  if(r==='makereport'){staff();enabled(s,'discipline');return out(txt('Private misconduct report','Choose the staff member. Only eligible management can view the report, and the subject never receives reporter details via StaffOS.',[],[entity(5,'Choose staff member','reporttarget'),back('staff')]));}
  if(r==='reporttarget'){staff();enabled(s,'discipline');const target=i.values[0];await currentTarget(c,target);assert(c.s.staff[target]?.active&&target!==uid,'Choose another configured staff member.');return showModal(c,'Report staff misconduct','m_report',[target],[['body','Describe the concern and evidence',{long:true,max:1800}]]);}
  if(r==='reports'){
    man();enabled(s,'discipline');const all=sorted(s.ownReports).filter(x=>x.reporter!==uid&&x.target!==uid&&(owner||canPerson(s,scope,x.target,uid))),filter=a??'pending',filters={pending:'Pending review',resolved:'Resolved',all:'All reports'};
    const records=filterRecords(all,filter,filters,x=>x.status==='pending');
    return listSend(c,'Confidential staff reports','Review reports visible within your management scope. · '+filters[filter],records.map(x=>({label:'Report '+x.id,value:x.id,detail:U.status(x.status)})),'reportrecord',page,'reports',[filterMenu('reports',filters,filter)],{pageArgs:[filter]});
  }
  if(r==='reportrecord'){man();enabled(s,'discipline');const x=get(s.ownReports,a??i.values?.[0]);assert(x.reporter!==uid&&x.target!==uid&&(owner||canPerson(s,scope,x.target,uid)),'You cannot review this report.');return out(txt('Confidential staff report',x.body,[field('Reporter',mention(x.reporter),true),field('Subject',mention(x.target),true),field('Status',x.status,true),field('Outcome',x.note||'Pending')],[...(x.status==='pending'?[row(primary('Resolve report','reportresolve',x.id))]:[]),back('reports')]));}
  if(r==='reportresolve'){man();enabled(s,'discipline');const x=get(s.ownReports,a);assert(x.reporter!==uid&&x.target!==uid&&(owner||canPerson(s,scope,x.target,uid)),'You cannot review this report.');return showModal(c,'Resolve confidential report','m_reportresolve',[a],inputs.reason);}
  if(r==='training'||r==='mytraining'){enabled(s,'training');if(r==='training')man();else staff();const items=sorted(s.training).filter(x=>r==='training'?canRole(s,scope,x.role):x.role===s.staff[uid].role&&x.active).map(x=>({label:x.title,value:x.id,detail:r==='training'?(x.active?'Active':'Archived'):(s.staff[uid].training[x.id]?.passed?'Passed':'Not completed')}));return listSend(c,r==='training'?'Training academy':'My training','Lessons include a short knowledge check with recorded completion.',items,r==='training'?'trainingview':'mytrainingview',page,r,r==='training'?[row(primary('Create lesson','trainingrole'))]:[]);}
  if(r==='trainingrole'){man();enabled(s,'training');const items=Object.entries(s.config.roles).filter(([rid])=>canRole(s,scope,rid)).map(([value,x])=>({value,label:x.name}));return out(txt('Create lesson','Select the staff role that must complete this training.',[],[...(items.length?[selector('Choose role','trainingselect',items)]:[]),back('training')]));}
  if(r==='trainingselect'){man();const rid=i.values[0];assert(canRole(s,scope,rid),'Role outside your scope.');return showModal(c,'Create training lesson','m_training',[rid],[['title','Lesson title',{max:80}],['lesson','Lesson content',{long:true,max:2200}],['question','Knowledge check question',{max:150}],['answer','Exact answer / accepted alternatives |',{max:300}]]);}
  if(r==='trainingview'){man();const x=get(s.training,a??i.values?.[0]);assert(canRole(s,scope,x.role),'Lesson outside your scope.');return out(txt(x.title,x.lesson,[field('Question',x.question),field('Accepted answers',x.answer),field('Status',x.active?'Active':'Archived')],[row(button(x.active?'Archive lesson':'Restore lesson','trainingtoggle',x.id)),back('training')]));}
  if(r==='mytrainingview'){staff();enabled(s,'training');const x=get(s.training,a??i.values?.[0]);assert(x.active&&x.role===s.staff[uid].role,'Lesson not assigned to your role.');return out(txt(x.title,x.lesson,[field('Knowledge check',x.question),field('Status',s.staff[uid].training[x.id]?.passed?'Passed':'Not completed')],[row(primary('Answer question','traininganswer',x.id)),back('mytraining')]));}
  if(r==='traininganswer'){staff();enabled(s,'training');const x=get(s.training,a);assert(x.active&&x.role===s.staff[uid].role,'Lesson not assigned to your role.');return showModal(c,'Answer knowledge check','m_answer',[a],[['body',clean(x.question,45),{max:300}]]);}
  if(r==='shiftpanel'){staff();enabled(s,'shifts');const x=s.staff[uid];const active=x.clockIn;return out(txt('Staff shift clock',active?'Clocked in since '+active.slice(0,16).replace('T',' ')+' UTC.':'Clock in to record a voluntary shift. This records time only, not verified productivity.',[field('Recent shifts',(x.shifts??[]).slice(-5).map(v=>v.at.slice(0,10)+' • '+v.minutes+' minutes').join('\n')||'None')],[row(primary(active?'Clock out':'Clock in',active?'clockout':'clockin')),back('staff')]));}
  if(r==='handbook'){staff();return out(txt('Staff handbook',s.config.handbook,[field('Your responsibilities',s.config.roles[s.staff[uid].role]?.responsibilities||'Ask a supervisor.')],[back('staff')]));}
  if(r==='tickets'||r==='mytickets'){
    enabled(s,'tickets');if(r==='tickets')man();
    const all=sorted(s.tickets).filter(x=>r==='tickets'?true:x.uid===uid||x.claimed===uid),filter=a??'active',filters={active:'Open tickets',unclaimed:'Unclaimed',resolved:'Resolved',all:'All tickets'};
    const records=filterRecords(all,filter,filters,x=>x.status==='open'&&(!x.claimed||filter!=='unclaimed'));
    return listSend(c,r==='tickets'?'Support center':'My tickets','**'+all.filter(x=>x.status==='open').length+' open tickets.** · '+filters[filter],records.map(x=>({label:x.title,value:x.id,detail:U.status(x.status)+(x.claimed?' · Claimed':' · Unclaimed')})),r==='tickets'?'ticketrecord':'myticketrecord',page,r,[...(s.config.ticketCategory?[row(primary('Open support ticket','publicticket'))]:[]),filterMenu(r,filters,filter)],{pageArgs:[filter]});
  }
  if(r==='publicticket'){enabled(s,'tickets');assert(s.configured&&s.config.ticketCategory,'Ticket category has not been configured.');return showModal(c,'Open a support ticket','m_ticket',[],inputs.titleDetails);}
  if(r==='ticketrecord'||r==='myticketrecord'){enabled(s,'tickets');const x=get(s.tickets,a??i.values?.[0]);if(r==='ticketrecord')man();else assert(x.uid===uid||x.claimed===uid,'Ticket is not yours.');return out(U.ticketView(x,r==='ticketrecord',!!s.staff[uid]?.active&&!x.claimed&&x.uid!==uid,owner||(x.claimed===uid&&!!s.staff[uid]?.active)));}
  if(r==='ticketresolve'){enabled(s,'tickets');const x=get(s.tickets,a);assert(x.status==='open'&&(owner||x.claimed===uid&&s.staff[uid]?.active),'Only the claiming staff member or owner may resolve this ticket.');return showModal(c,'Resolve support ticket','m_ticketresolve',[a],inputs.reason);}
  if(r==='weekly'){man();enabled(s,'reports');const items=Object.values(s.reports).sort((a,b)=>b.week.localeCompare(a.week)).map(x=>({label:'Week of '+x.week,value:x.week,detail:x.posted?'Posted':'Saved'}));return listSend(c,'Weekly performance reports','Historical snapshots are immutable unless the underlying database is manually edited. Reports use your management scope.',items,'weeklyview',page,'weekly',[row(button('Current quota overview','quotas'),...(owner?[button('Snapshot last week','snapshot')]:[]))]);}
  if(r==='weeklyview'){man();const snap=get(s.reports,a??i.values?.[0]);const records=Object.entries(snap.people).filter(([u,p])=>u!==uid&&canRole(s,scope,p.role));const applicable=records.filter(([,p])=>p.applicable);return out(txt('Week of '+snap.week,records.length+' staff members in scope • '+applicable.filter(([,p])=>p.met).length+'/'+applicable.length+' met quota.',[field('Results',records.slice(0,35).map(([u,p])=>mention(u)+' — '+(!p.applicable?'Exempt / no quota':p.met?'Met':'Missed')).join('\n')||'No records in scope')],[back('weekly')]));}
  if(r==='audit'){requireOwner(c);const history=s.audit.slice().reverse();const p=Math.max(0,Math.min(Number(page)||0,Math.ceil(history.length/10)-1));return out(txt('Ownership audit history',history.slice(p*10,p*10+10).map(x=>x.at.slice(0,16).replace('T',' ')+' UTC — '+x.action+' • '+(x.actor==='system'?'System':mention(x.actor))+'\n'+clean(x.detail,150)).join('\n\n')||'No entries',[],[row(...(p>0?[button('Previous','page','audit',p-1)]:[]),...(p+1<Math.ceil(history.length/10)?[button('Next','page','audit',p+1)]:[]),button('Back','manage'))]));}
  return mutate(c,r,args);
}
const filterMenu=(route,names,current)=>selector('Filter records','filterlist',Object.entries(names).map(([value,label])=>({value,label,default:value===current})),route);
function filterRecords(all,filter,names,isActive){assert(Object.hasOwn(names,filter),'Invalid record filter.');if(filter==='all')return all;if(['active','pending','unclaimed'].includes(filter))return all.filter(isActive);return all.filter(x=>x.status===filter);}
async function listSend(c,title,desc,items,route,page,home,extra=[],options={}){return send(c.i,list(title,desc,items,route,page,home,extra,options));}
async function mutate(c,r,args){
  const {i,gid,uid,owner}=c;const [a,b]=args;const v=k=>ref(i,k);const value=i.values?.[0];
  await ack(i);
  const ownerAction=()=>requireConfig(c);
  const settings=new Set(['applysmart','applyhierarchy','applypreset','applystarterquota','addroles','setmanagers','clearmanagers','selectmanagers','m_target','activate','togglemanager','toggletrial','m_roledetails','m_role','m_metric','m_quota','confirmremove','toggle','setchannel','clearonechannel','confirmclearchannels','m_rules','m_handbook','m_interview','togglealerts','exportconfig','m_import']);
  const configWrite=settings.has(r)||['sync','postpanel','m_opening','openingtoggle'].includes(r);
  const tx=async fn=>{
    if(c.developer&&configWrite)assert((await configurationAccess(i.guild,uid,developerIds)).canConfigure,'Developer membership could not be verified.');
    return db.tx(gid,async s=>{const result=await fn(s,scopeNow(c,s));if(c.developer&&configWrite)log(s,uid,'Developer configuration override',r);return result;});
  };
  assert(c.s.configured||settings.has(r),'Ask the owner to activate StaffOS before using this feature.');
  let go='manage',message='Saved.',notify=null;
  if(r==='applysmart'||r==='applyhierarchy'){
    ownerAction();await i.guild.roles.fetch();await i.guild.channels.fetch();const suggestions=O.detectStructure(i.guild,c.s,PermissionFlagsBits);assert(a==='scan'&&b===suggestions.scanId,'The scan is out of date. Run /autosetup again and review current matches.');const verified={};for(const [k,v] of Object.entries(a==='quick'?{}:suggestions.channels)){const ch=await safeChannel(i.guild,v.id,k==='ticketCategory'?ChannelType.GuildCategory:ChannelType.GuildText);if(k==='reportsChannel'&&ch.permissionsFor(i.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)!==false)continue;if(k==='publicPanel'&&ch.permissionsFor(i.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)!==true)continue;verified[k]=ch.id;}
    await tx(s=>{assert(O.detectStructure(i.guild,s,PermissionFlagsBits).scanId===b,'Settings changed during review. Run /autosetup again.');for(const x of suggestions.fresh)if(!s.config.roles[x.id]&&Object.keys(s.config.roles).length<25)s.config.roles[x.id]={name:x.name,rank:x.rank,department:'General',manager:false,trial:false,responsibilities:'',quotas:{}};if(r==='applyhierarchy')for(const x of suggestions.rankChanges)s.config.roles[x.id].rank=x.to;for(const [k,v] of Object.entries(verified))if(!O.channelStatus(i.guild,s,k,PermissionFlagsBits).valid)s.config[k]=v;log(s,uid,r==='applyhierarchy'?'Smart setup and Discord rank sync applied':'Smart setup suggestions applied',r==='applyhierarchy'?suggestions.rankChanges.map(x=>x.id+' '+x.from+' > '+x.to).join(', '):'');});let rosterFailed=false;if(r==='applyhierarchy'&&c.s.configured)await roster(i.guild).catch(e=>{rosterFailed=true;console.warn('Roster sync after hierarchy update:',safeError(e));});go=a==='scan'?'setup':a==='quick'?'quickreview':['wizard',2];message=r==='applyhierarchy'?'Auto Setup saved. StaffOS ranks now follow the Discord hierarchy. Manager flags are unchanged.'+(rosterFailed?' Roster sync failed; use Sync staff roster.':''):a==='scan'?'Auto Setup matches saved. Check the remaining settings below.':a==='quick'?'Staff roles selected. Confirm them before launch.':'Suggestions saved. Review your management roles next. No Discord role permissions were changed.';
  }else if(r==='applypreset'){
    ownerAction();assert(['starter','full'].includes(a),'Invalid preset.');await tx(s=>{for(const k of Object.keys(MODULES))s.config.modules[k]=a==='starter'?O.STARTER.includes(k):k!=='voice';log(s,uid,'Feature preset applied',a);});go=['wizard',3];message='Feature preset saved. Existing data is preserved.';
  }else if(r==='applystarterquota'){
    ownerAction();await tx(s=>{enabled(s,'quotas');const x=get(s.config.roles,a);assert(!Object.values(x.quotas??{}).some(v=>v>0),'Role already has weekly targets.');x.quotas={days:2,...(s.config.modules.tasks?{tasks:1}:{})};log(s,uid,'Example quotas applied',a);});go=['editquota',a];message='Example targets saved. You may edit them at any time.';
  }else if(r==='recurringchange'){
    await tx((s,scope)=>{const t=get(s.recurringTasks??{},a);changeRecurring(s,t,uid,b,i.guild.ownerId,scope);});go=['recurringview',a];message='Recurring schedule updated.';
  }else if(r==='addroles'){
    ownerAction();await i.guild.roles.fetch();const ranks=hierarchyRanks(i.guild);const roles=i.values.map(x=>i.guild.roles.cache.get(x)).filter(x=>x&&x.id!==gid&&!x.managed);
    assert(roles.length>0,'Choose normal Discord roles, not integration roles.');
    await tx(s=>{assert(new Set([...Object.keys(s.config.roles),...roles.map(x=>x.id)]).size<=25,'You may configure up to 25 staff roles.');for(const x of roles)s.config.roles[x.id]??={name:x.name,rank:ranks.get(x.id),department:'General',manager:false,trial:false,responsibilities:'',quotas:{}};log(s,uid,'Staff roles configured',roles.map(x=>x.id).join(','));});
    go=a==='quick'?'setup':a==='wizard'?['wizard',1]:'roles';message='Staff roles saved. Continue when ready.';
  }else if(r==='setmanagers'||r==='clearmanagers'){
    ownerAction();const selected=r==='clearmanagers'?[]:(i.values??[]);await tx(s=>{for(const rid of selected)assert(s.config.roles[rid],'Choose only configured staff roles.');for(const [rid,record] of Object.entries(s.config.roles))record.manager=selected.includes(rid);log(s,uid,'Management role selection saved',selected.join(','));});go=a==='wizard'?['wizard',2]:'quickmanagers';message=selected.length?'Management roles updated.':'Management is now owner-only.';
  }else if(r==='selectmanagers'){
    ownerAction();await tx(s=>{for(const rid of i.values)assert(s.config.roles[rid],'Choose only roles added to StaffOS.');for(const rid of i.values)s.config.roles[rid].manager=true;log(s,uid,'Management roles configured',i.values.join(','));});go='quickmanagers';
  }else if(r==='m_target'){
    ownerAction();await tx(s=>{get(s.config.roles,a).target=int(v('target'),0,10000,'Staff target');log(s,uid,'Staffing target updated',a);});go=['roleview',a];
  }else if(r==='activate'){
    ownerAction();await tx(s=>{assert(Object.keys(s.config.roles).some(r=>i.guild.roles.cache.has(r)),'Choose at least one existing staff role first.');s.configured=true;log(s,uid,'StaffOS activated');});
    try{const n=await roster(i.guild);message='StaffOS is ready! Scanned '+n+' Discord members. Start with the buttons below.';}catch{message='StaffOS is active. Roster sync failed; enable Server Members Intent and run Sync roster.';}
  }else if(r==='sync'){
    if(!canConfigure(c))requireManager(c);if(c.developer)assert((await configurationAccess(i.guild,uid,developerIds)).canConfigure,'Developer membership could not be verified.');const n=await roster(i.guild);if(c.developer)await db.tx(gid,s=>log(s,uid,'Developer configuration override','sync'));message='Roster synchronized ('+n+' members).';go=c.scope?'team':'setup';
  }else if(r==='togglemanager'||r==='toggletrial'){
    ownerAction();const key=r==='togglemanager'?'manager':'trial';await tx(s=>{const x=get(s.config.roles,a);x[key]=!x[key];message=(key==='manager'?'Management access':'Trial role')+' '+(x[key]?'enabled.':'disabled.');log(s,uid,'Role setting toggled',a+' '+key+' '+x[key]);});go=['roleview',a];
  }else if(r==='m_roledetails'){
    ownerAction();const department=clean(v('department'),60);assert(department,'Department is required.');await tx(s=>{const x=get(s.config.roles,a);Object.assign(x,{rank:int(v('rank'),1,10000,'Rank'),department,responsibilities:clean(v('responsibilities'),900)});log(s,uid,'Role details updated',a);});go=['roleview',a];
  }else if(r==='m_role'){
    ownerAction();const rank=int(v('rank'),1,10000,'Rank'),dept=clean(v('department'),60);assert(dept,'Department is required.');
    await tx(s=>{const x=get(s.config.roles,a);Object.assign(x,{rank,department:dept,manager:bool(v('manager')),trial:bool(v('trial')),responsibilities:clean(v('responsibilities'),900)});log(s,uid,'Role settings updated',a);});go=['roleview',a];
  }else if(r==='m_metric'){
    ownerAction();enabled(c.s,'quotas');assert(Object.hasOwn(METRICS,b),'Unknown quota metric.');const target=int(v('target'),0,b==='days'?7:['voice','shift'].includes(b)?10080:10000,METRICS[b]);await tx(s=>{enabled(s,'quotas');const q=get(s.config.roles,a);q.quotas??={};if(target===0)delete q.quotas[b];else q.quotas[b]=target;log(s,uid,'Quota target updated',a+' '+b+'='+target);});go=['editquota',a];message=METRICS[b]+(target?' set to '+target+' per week.':' removed from weekly quotas.');
  }else if(r==='m_quota'){
    ownerAction();enabled(c.s,'quotas');const q={};for(const line of v('quotas').split(/\r?\n/).filter(x=>x.trim())){
      const [k,n,...other]=line.split('=').map(x=>x.trim());assert(Object.hasOwn(METRICS,k)&&!other.length,'Unknown metric. Valid keys: '+Object.keys(METRICS).join(', '));q[k]=int(n,0,k==='days'?7:['voice','shift'].includes(k)?10080:10000,k);
    }
    await tx(s=>{enabled(s,'quotas');get(s.config.roles,a).quotas=q;log(s,uid,'Role quotas updated',a);});go=['editquota',a];
  }else if(r==='confirmremove'){
    ownerAction();await tx(s=>{get(s.config.roles,a);delete s.config.roles[a];for(const o of Object.values(s.openings))if(o.role===a)o.open=false;for(const [u,x] of Object.entries(s.staff))if(x.role===a)syncStaff(s,u,null);log(s,uid,'Staff role removed',a);});go='roles';
  }else if(r==='toggle'){
    ownerAction();assert(Object.hasOwn(MODULES,value),'Unknown module.');await tx(s=>{s.config.modules[value]=!s.config.modules[value];log(s,uid,'Module toggled',value+': '+s.config.modules[value]);message=MODULES[value]+' '+(s.config.modules[value]?'enabled.':'disabled.');});go=a==='wizard'?['wizard',3]:'modules';
  }else if(r==='setchannel'){
    ownerAction();assert(['reportsChannel','ticketCategory','publicPanel'].includes(a),'Invalid channel setting.');
    const ch=await safeChannel(i.guild,value,a==='ticketCategory'?ChannelType.GuildCategory:ChannelType.GuildText);
    if(a==='reportsChannel')assert(ch.permissionsFor(i.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)===false,'Reports channel must not be visible to @everyone. Choose a private management channel.');if(a==='publicPanel')assert(ch.permissionsFor(i.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)===true,'Choose a channel visible to members.');
    await tx(s=>{s.config[a]=ch.id;log(s,uid,'Channel configured',a+' '+ch.id);});go=b==='quick'?'setup':b==='wizard'?['wizard',4]:'channels';message='Channel saved.';
  }else if(r==='clearonechannel'){
    ownerAction();assert(['reportsChannel','ticketCategory','publicPanel'].includes(value),'Invalid channel setting.');await tx(s=>{s.config[value]=null;log(s,uid,'Channel setting cleared',value);});go='channels';message='Channel disconnected. Existing channels were not deleted.';
  }else if(r==='confirmclearchannels'){
    ownerAction();await tx(s=>{s.config.reportsChannel=null;s.config.ticketCategory=null;s.config.publicPanel=null;log(s,uid,'Channel settings cleared');});go='channels';
  }else if(r==='postpanel'){
    const result=await webPostPanel({owner,uid,guild:i.guild,developer:c.developer,canConfigure:c.canConfigure});go='channels';message=result.message;
  }else if(r==='m_rules'){
    ownerAction();await tx(s=>{Object.assign(s.config,{promotionWeeks:int(v('weeks'),1,52,'Weeks'),strikeLimit:int(v('strikes'),1,30,'Strike threshold'),trialDays:int(v('trial'),1,180,'Trial days'),reportHour:int(v('hour'),0,23,'Report hour')});log(s,uid,'Progression rules updated');});go='rules';
  }else if(r==='m_handbook'||r==='m_interview'){
    ownerAction();await tx(s=>{s.config[r==='m_handbook'?'handbook':'interviewQuestions']=clean(v('body'),r==='m_handbook'?3500:2000);log(s,uid,'Guidance edited',r);});go='rules';
  }else if(r==='togglealerts'){
    ownerAction();await tx(s=>{s.config.alerts=!s.config.alerts;log(s,uid,'Alert setting changed',String(s.config.alerts));});go='rules';
  }else if(r==='exportconfig'){
    ownerAction();const {modules,handbook,promotionWeeks,strikeLimit,trialDays,reportHour,alerts,questions,interviewQuestions}=c.s.config;
    const data={format:1,modules,promotionWeeks,strikeLimit,trialDays,reportHour,alerts,questions};if(JSON.stringify({...data,handbook,interviewQuestions}).length<=3800)Object.assign(data,{handbook,interviewQuestions});
    const filePayload={content:'Portable configuration only (no server IDs or sensitive records). Download the file, then paste its JSON into Import configuration.',embeds:[],components:[back('rules')],files:[{attachment:Buffer.from(JSON.stringify(data)),name:'staffos-portable-config.json'}],allowedMentions:noPing};
    if(isV2(i.message)){await send(i,txt('Configuration exported','Download the portable JSON in the private response below.',[],[back('rules')]));return i.followUp({...filePayload,flags:MessageFlags.Ephemeral});}
    return i.editReply(filePayload);
  }else if(r==='m_import'){
    ownerAction();let x;try{x=JSON.parse(v('body'));}catch{throw Error('Invalid JSON. Paste the portable StaffOS export.');}assert(x?.format===1&&x.modules&&typeof x.modules==='object','Unsupported configuration.');
    await tx(s=>{for(const k of Object.keys(MODULES))if(typeof x.modules[k]==='boolean')s.config.modules[k]=x.modules[k];for(const k of ['handbook','interviewQuestions'])if(typeof x[k]==='string')s.config[k]=clean(x[k],k==='handbook'?3500:2000);for(const [k,min,max] of [['promotionWeeks',1,52],['strikeLimit',1,30],['trialDays',1,180],['reportHour',0,23]])if(x[k]!==undefined)s.config[k]=int(x[k],min,max,k);if(typeof x.alerts==='boolean')s.config.alerts=x.alerts;if(Array.isArray(x.questions)&&x.questions.length>=1&&x.questions.length<=5&&x.questions.every(q=>typeof q==='string'&&q.length<=45))s.config.questions=x.questions;log(s,uid,'Portable configuration imported');});go='rules';
  }else if(['m_credit','m_creditqty','m_note','m_strike','m_revoke','m_eval','m_trial','m_task'].includes(r)){
    assert(await currentTarget(c,a),'Unable to verify the member’s current Discord roles.');
    await tx(s=>{
      const x=checkPerson(c,s,a);
      if(r==='m_credit'||r==='m_creditqty'){enabled(s,'quotas');const metric=r==='m_creditqty'?b:v('metric').toLowerCase();assert(METRICS[metric]&&metric!=='days','Valid metrics: '+Object.keys(METRICS).filter(x=>x!=='days').join(', '));assert(v('reason'),'Provide verification evidence.');assert(x.active,'Credits require an active staff member.');addCredit(s,a,metric,int(v('amount'),1,100,'Amount'),'manual:'+i.id);log(s,uid,'Verified credit',a+' • '+metric+' • '+v('reason'));}
      if(r==='m_note'){x.notes.push({at:now(),actor:uid,body:v('body')});log(s,uid,'Private staff note added',a);}
      if(r==='m_strike'){enabled(s,'discipline');x.strikes.push({id:id(),at:now(),actor:uid,reason:v('reason'),revoked:false});log(s,uid,'Strike issued',a);notify=[a,'You received a StaffOS strike in '+i.guild.name+': '+v('reason')];}
      if(r==='m_revoke'){enabled(s,'discipline');const strike=x.strikes.find(z=>z.id===b&&!z.revoked);assert(strike,'Strike is no longer active.');Object.assign(strike,{revoked:true,revokedBy:uid,revokedAt:now(),revokedReason:v('reason')});log(s,uid,'Strike revoked',a);notify=[a,'A StaffOS strike was revoked in '+i.guild.name+'.'];}
      if(r==='m_eval'){enabled(s,'reviews');x.evaluations.push({at:now(),actor:uid,score:int(v('score'),0,10,'Score'),notes:v('notes')});log(s,uid,'Evaluation created',a);notify=[a,'You received a StaffOS performance evaluation in '+i.guild.name+'. Use /staff to view your history.'];}
      if(r==='m_trial'){enabled(s,'reviews');assert(x.trial?.status==='active','No active trial.');assert(['passed','failed','extended'].includes(b),'Invalid trial decision.');if(b==='extended'){x.trial.due=shift(x.trial.due,int(v('days'),1,90,'Days'));}else{x.trial.status=b;}x.trial.note=v('reason');x.trial.reviewer=uid;log(s,uid,'Trial '+b,a);notify=[a,'Your StaffOS trial was '+b+' in '+i.guild.name+': '+v('reason')];}
      if(r==='m_task'){const task=createAssignment(s,{uid:a,actor:uid,title:v('title'),details:v('details'),due:v('due'),repeat:b??'once'});notify=[a,'New StaffOS task in '+i.guild.name+': '+task.title+' · due '+task.due+'. Use /staff.'];}
    });go=r==='m_task'?'tasks':['person',a];
  }else if(r==='m_offboard'){
    enabled(c.s,'reviews');assert(v('confirm')==='OFFBOARD','Type OFFBOARD exactly.');const m=await currentTarget(c,a);assert(m&&m.manageable&&!m.user.bot&&a!==i.guild.ownerId&&a!==uid,'This member cannot be offboarded by the bot.');checkPerson(c,c.s,a);const ids=memberRoles(m).filter(r=>c.s.config.roles[r]);assert(ids.length,'Member already has no configured staff roles.');const me=await i.guild.members.fetchMe(),actor=await i.guild.members.fetch(uid);assert(me.permissions.has(PermissionFlagsBits.ManageRoles),'Bot needs Manage Roles.');assert(owner||actor.roles.highest.comparePositionTo(m.roles.highest)>0,'Discord hierarchy blocks offboarding.');
    for(const rid of ids){const r=i.guild.roles.cache.get(rid);assert(r&&r.editable&&canRole(c.s,scopeNow(c,c.s),rid)&&(owner||actor.roles.highest.comparePositionTo(r)>0),'Cannot remove one of this member’s configured roles.');}
    await m.roles.remove(ids,'StaffOS offboarding by '+uid);
    await tx(s=>{syncStaff(s,a,null);log(s,uid,'Staff member offboarded',a+' • '+v('reason'));});notify=[a,'Your staff role in '+i.guild.name+' was removed. Reason: '+v('reason')];go='team';message='Staff roles removed and staff record archived. Open tasks can be reassigned from Assignments.';
  }else if(r==='roleexecute'){
    enabled(c.s,'reviews');await applyRole(c,a,b,true);go='team';message='Staff role changed successfully.';
  }else if(r==='m_opening'){
    enabled(c.s,'applications');const qs=v('questions').split(/\r?\n/).map(q=>q.trim()).filter(Boolean);assert(qs.length>=1&&qs.length<=5&&qs.every(q=>q.length<=45),'Use 1–5 questions, each 45 characters or fewer.');
    await tx((s,scope)=>{enabled(s,'applications');assert(canOpening(c,s,scope,a),'Role outside your scope.');const k=id();s.openings[k]={id:k,role:a,title:clean(v('title'),80),description:v('description'),questions:qs,open:true,created:now(),createdBy:uid};log(s,uid,'Staff opening created',k);});go='hirehub';message='Position opened. Applicants can now run /apply. Use Review applications when submissions arrive.';
  }else if(r==='openingtoggle'){
    await tx((s,scope)=>{enabled(s,'applications');const x=get(s.openings,a);assert(canOpening(c,s,scope,x.role),'Opening outside your scope.');x.open=!x.open;log(s,uid,'Opening status changed',a);});go='openings';
  }else if(r==='m_apply'){
    await tx(s=>{enabled(s,'applications');assert(s.configured,'StaffOS not activated.');const x=get(s.openings,a);assert(x.open&&s.config.roles[x.role],'Opening closed.');assert(!Object.values(s.applications).some(y=>y.uid===uid&&y.opening===a&&['pending','interview','evaluated'].includes(y.status)),'You already have an active application.');
      assert(x.questions.every((q,n)=>v('q'+n)),'Answer every application question.');const k=id();s.applications[k]={id:k,opening:a,uid,role:x.role,position:x.title,questions:[...x.questions],answers:x.questions.map((q,n)=>v('q'+n)),status:'pending',created:now()};log(s,uid,'Application submitted',k);});go='apply';message='Your application is submitted. Use /apply → My applications to check its status.';
  }else if(['m_interviewapp','m_score','m_decide'].includes(r)){
    await tx(s=>{enabled(s,'applications');const x=checkApp(c,s,get(s.applications,a));assert(['pending','interview','evaluated'].includes(x.status),'This application was already decided.');
      if(r==='m_interviewapp'){x.interview={when:v('when'),notes:v('notes'),by:uid};x.status='interview';notify=[x.uid,'Interview for '+x.position+' in '+i.guild.name+': '+v('when')+'\n'+v('notes')];log(s,uid,'Interview scheduled',a);}
      if(r==='m_score'){x.review={score:int(v('score'),0,10,'Score'),notes:v('notes'),by:uid,at:now()};x.status='evaluated';addCredit(s,uid,'interviews',1,'interview:'+a);log(s,uid,'Interview evaluated',a);}
      if(r==='m_decide'){assert(['accepted','denied'].includes(b),'Invalid decision.');x.status=b;x.decision={reason:v('reason'),by:uid,at:now()};addCredit(s,uid,'applications',1,'application:'+a);log(s,uid,'Application '+b,a);notify=[x.uid,'Your '+x.position+' application in '+i.guild.name+' was '+b+'. Reason: '+v('reason')];}
    });go=['apprecord',a];
  }else if(r==='appassignconfirm'){
    const x=checkApp(c,c.s,get(c.s.applications,a));enabled(c.s,'applications');assert(x.status==='accepted','Application not accepted.');assert(Object.hasOwn(c.s.config.roles,x.role),'The position role is no longer configured.');const member=await currentTarget(c,x.uid);assert(member,'Applicant is no longer a verifiable member.');if(!memberRoles(member).includes(x.role))await applyRole(c,x.uid,x.role,false);await db.tx(gid,s=>{enabled(s,'applications');const x=checkApp(c,s,get(s.applications,a));assert(x.status==='accepted','Application no longer accepted.');x.roleAssigned=true;log(s,uid,'Accepted applicant assigned role',a);});go=['apprecord',a];message='Applicant role verified and onboarding marked complete. If the role is a trial role, StaffOS tracks the trial.';notify=[x.uid,'Welcome to the '+i.guild.name+' staff team! Run /staff to view your quotas, responsibilities, handbook and training.'];
  }else if(r==='tasknewassignee'){
    const t=get(c.s.tasks,a);let newUser=value;assert(newUser!==t.uid,'Select another staff member.');assert(await currentTarget(c,newUser),'Unable to verify new assignee.');await tx(s=>{enabled(s,'tasks');const task=get(s.tasks,a);checkPerson(c,s,task.uid);const next=checkPerson(c,s,newUser);assert(next.active&&['open','submitted'].includes(task.status),'Task cannot be reassigned.');reassignTask(task,uid,newUser);log(s,uid,'Task reassigned',a+' → '+newUser);notify=[newUser,'StaffOS assignment in '+i.guild.name+': '+task.title+' • due '+task.due];});go='tasks';
  }else if(r==='m_tasksubmit'){
    await tx(s=>{enabled(s,'tasks');const t=get(s.tasks,a);assert(t.uid===uid&&t.status==='open'&&s.staff[uid]?.active,'Cannot submit this task.');assert(v('body'),'Include completion evidence before submitting.');t.status='submitted';t.submission=v('body');t.submittedAt=now();recordTaskEvent(t,uid,'Submitted',t.submission);log(s,uid,'Task submitted',a);});go=['mytaskrecord',a];message='Submitted for manager verification.';
  }else if(r==='m_taskdecision'){
    assert(await currentTarget(c,get(c.s.tasks,a).uid),'Unable to verify current Discord roles.');
    await tx(s=>{enabled(s,'tasks');const t=get(s.tasks,a);checkPerson(c,s,t.uid);
      if(b==='taskapprove'){assert(t.status==='submitted','Task must be submitted first.');t.status='completed';addCredit(s,t.uid,'tasks',1,'task:'+a);}
      else if(b==='taskreturn'){assert(t.status==='submitted','Task is not awaiting review.');t.status='open';}
      else if(b==='taskcancel'){assert(['open','submitted'].includes(t.status),'Task already closed.');t.status='cancelled';}else throw Error('Invalid task action.');
      assert(v('reason'),'Explain the review decision.');t.note=v('reason');t.reviewedBy=uid;t.reviewedAt=now();recordTaskEvent(t,uid,t.status,t.note);log(s,uid,'Task '+t.status,a);notify=[t.uid,'Task '+t.title+' in '+i.guild.name+': '+t.status+'. '+t.note];
    });go=['taskrecord',a];
  }else if(r==='m_leave'){
    const from=validDate(v('from')),to=validDate(v('to'));assert(from>=date()&&to>=from&&(Date.parse(to)-Date.parse(from))/D.DAY<=180,'Leave must start today or later; maximum 181 days.');
    await tx(s=>{enabled(s,'leave');assert(s.staff[uid]?.active,'Staff role required.');assert(!Object.values(s.leave).some(x=>x.uid===uid&&['pending','approved'].includes(x.status)&&x.from<=to&&x.to>=from),'A leave request already overlaps those dates.');const k=id();s.leave[k]={id:k,uid,from,to,reason:v('reason'),status:'pending',created:now()};log(s,uid,'Inactivity request submitted',k);});go='myleave';
  }else if(r==='leavewithdraw'){
    await tx(s=>{enabled(s,'leave');const l=get(s.leave,a);assert(l.uid===uid&&l.status==='pending','Cannot withdraw this request.');l.status='withdrawn';log(s,uid,'Inactivity request withdrawn',a);});go='myleave';
  }else if(r==='m_leavedecl'){
    assert(await currentTarget(c,get(c.s.leave,a).uid),'Unable to verify current Discord roles.');
    await tx(s=>{enabled(s,'leave');const l=get(s.leave,a);checkPerson(c,s,l.uid);assert(l.status==='pending'&&['approved','denied'].includes(b),'Request already decided.');l.status=b;l.note=v('reason');l.reviewer=uid;l.decidedAt=now();log(s,uid,'Inactivity '+b,a);notify=[l.uid,'Your inactivity request in '+i.guild.name+' was '+b+'. '+v('reason')];});go=['leaverecord',a];
  }else if(r==='m_report'){
    await tx(s=>{enabled(s,'discipline');assert(s.staff[uid]?.active&&s.staff[a]?.active&&uid!==a,'Select another staff member.');const k=id();s.ownReports[k]={id:k,reporter:uid,target:a,body:v('body'),status:'pending',created:now()};log(s,uid,'Confidential staff report submitted',k);});go='staff';message='Your confidential report has been submitted for authorized management review.';
  }else if(r==='m_reportresolve'){
    await tx((s,scope)=>{enabled(s,'discipline');const x=get(s.ownReports,a);assert(x.status==='pending'&&x.reporter!==uid&&x.target!==uid&&(owner||canPerson(s,scope,x.target,uid)),'Report cannot be reviewed.');x.status='resolved';x.note=v('reason');x.reviewer=uid;x.resolvedAt=now();log(s,uid,'Confidential report resolved',a);notify=[x.reporter,'Your StaffOS report in '+i.guild.name+' was reviewed. Contact authorized management privately for further details.'];});go='reports';
  }else if(r==='m_training'){
    await tx((s,scope)=>{enabled(s,'training');assert(canRole(s,scope,a),'Role outside your scope.');const k=id();s.training[k]={id:k,role:a,title:clean(v('title'),80),lesson:v('lesson'),question:v('question'),answer:v('answer'),active:true,created:now(),by:uid};log(s,uid,'Training lesson created',k);});go='training';
  }else if(r==='trainingtoggle'){
    await tx((s,scope)=>{enabled(s,'training');const x=get(s.training,a);assert(canRole(s,scope,x.role),'Lesson outside your scope.');x.active=!x.active;log(s,uid,'Training status changed',a);});go='training';
  }else if(r==='m_answer'){
    let passed=false;await tx(s=>{enabled(s,'training');const x=get(s.training,a),record=s.staff[uid];assert(record?.active&&record.role===x.role&&x.active,'Lesson is not assigned to you.');const prior=record.training[a];if(prior?.passed){passed=true;return;}assert(!prior||Date.now()-Date.parse(prior.at)>=60000,'Wait one minute before trying again.');passed=x.answer.split('|').some(k=>k.trim().toLowerCase()===v('body').trim().toLowerCase());record.training[a]={passed,at:now(),attempts:(prior?.attempts??0)+1};log(s,uid,'Training attempt',a+' • '+(passed?'Passed':'Not passed'));});go=['mytrainingview',a];message=passed?'Knowledge check passed.':'Not quite. Review the lesson and retry in one minute.';
  }else if(r==='clockin'||r==='clockout'){
    await tx(s=>{enabled(s,'shifts');const x=get(s.staff,uid);assert(x.active,'Staff role required.');if(r==='clockin'){assert(!x.clockIn,'You are already clocked in.');x.clockIn=now();log(s,uid,'Staff clocked in');}else{assert(x.clockIn,'No active shift.');const minutes=Math.max(0,Math.min(720,Math.floor((Date.now()-Date.parse(x.clockIn))/60000)));const started=x.clockIn;delete x.clockIn;(x.shifts??=[]).push({at:now(),started,minutes});if(minutes>0&&s.config.modules.quotas)addCredit(s,uid,'shift',minutes,'shift:'+i.id,Date.now(),false);log(s,uid,'Staff clocked out',String(minutes)+' minutes');message='Shift recorded: '+minutes+' minutes (maximum 12 hours per shift).';}});go='shiftpanel';
  }else if(r==='m_ticket'){
    enabled(c.s,'tickets');assert(c.s.configured&&c.s.config.ticketCategory,'Tickets are not configured.');const title=clean(v('title'),80),details=v('details');const category=await safeChannel(i.guild,c.s.config.ticketCategory,ChannelType.GuildCategory);
    const k=id();await tx(s=>{enabled(s,'tickets');assert(!Object.values(s.tickets).some(t=>t.uid===uid&&['open','creating'].includes(t.status)),'You already have an open ticket.');s.tickets[k]={id:k,uid,title,details,status:'creating',created:now(),channel:null,claimed:null};});
    let ch;try{
      const allow=[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory];
      const overwrites=[{id:gid,deny:[PermissionFlagsBits.ViewChannel]},{id:uid,allow},{id:client.user.id,allow:[...allow,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.EmbedLinks]}];
      for(const rid of Object.keys(c.s.config.roles))if(i.guild.roles.cache.has(rid))overwrites.push({id:rid,allow});
      ch=await i.guild.channels.create({name:'ticket-'+k.slice(0,6),type:ChannelType.GuildText,parent:category.id,permissionOverwrites:overwrites,reason:'StaffOS support ticket'});
      await tx(s=>{const t=get(s.tickets,k);t.channel=ch.id;t.status='open';log(s,uid,'Ticket opened',k);});
      await ch.send(txt('StaffOS support • '+title,details,[field('Requester',mention(uid))],[row(primary('Claim ticket','ticketclaim',k),button('Resolve ticket','ticketresolve',k))]));
    }catch(e){if(ch){await tx(s=>{const t=get(s.tickets,k);t.status='open';t.channel=ch.id;log(s,uid,'Ticket panel posting failed',k);});return notice(i,'Ticket created: '+channel(ch.id)+'. Staff can manage it via /manage even though the channel message failed.','staff');}await tx(s=>{delete s.tickets[k];});throw e;}
    go=['myticketrecord',k];message='Your private ticket is available at '+channel(ch.id)+'.';
  }else if(r==='ticketclaim'){
    await tx(s=>{enabled(s,'tickets');assert(s.staff[uid]?.active,'Configured staff role required.');const t=get(s.tickets,a);assert(t.status==='open'&&!t.claimed&&t.uid!==uid,'Ticket is closed, claimed or yours.');t.claimed=uid;t.claimedAt=now();log(s,uid,'Ticket claimed',a);});go=c.scope?['ticketrecord',a]:['myticketrecord',a];message='Ticket claimed. Resolve it when the issue is handled.';
  }else if(r==='m_ticketresolve'){
    let t;await tx(s=>{enabled(s,'tickets');t=get(s.tickets,a);assert(t.status==='open'&&(owner||t.claimed===uid&&s.staff[uid]?.active),'Only the claimant or owner may resolve this ticket.');t.status='resolved';t.resolution=v('reason');t.resolvedBy=uid;t.resolvedAt=now();if(t.claimed&&t.claimed!==t.uid)addCredit(s,t.claimed,'tickets',1,'ticket:'+a);log(s,uid,'Ticket resolved',a);});
    const ch=t.channel?await i.guild.channels.fetch(t.channel).catch(()=>null):null;
    if(ch){await ch.send(txt('Ticket resolved',t.resolution,[],[])).catch(()=>{});await ch.permissionOverwrites.edit(t.uid,{SendMessages:false}).catch(()=>{});}
    go=c.scope?['ticketrecord',a]:['myticketrecord',a];message='Ticket resolved and recorded. Channel retained for reference; authorized staff can archive it manually.';
  }else if(r==='snapshot'){
    requireOwner(c);await tx(s=>{enabled(s,'reports');snapshotWeek(s,shift(week(),-7));log(s,uid,'Weekly snapshot created');});go='weekly';
  }else throw Error('Unknown or expired StaffOS action. Use /help.');
  if(notify){const ok=await dm(...notify);if(!ok)message+=' Discord DM could not be delivered; the record remains saved.';}
  return notice(i,message,go);
}
const interactionSeen=new Map();
const earlyAck=new Set(['setup','autosetup','smartsetup','manage','staff','staffos','team','sync','inbox','workhub','goalhub','hirehub','tools','tasks','taskpick','taskreassign','applysmart','applyhierarchy','applypreset','applystarterquota','addroles','setmanagers','clearmanagers','selectmanagers','activate','togglemanager','toggletrial','confirmremove','toggle','setchannel','postpanel','exportconfig','tasknewassignee','roleexecute','appassignconfirm','ticketclaim','recurringchange']);
client.on(Events.InteractionCreate, async i=>{
  if(!i.isChatInputCommand()&&!i.isMessageComponent()&&!i.isModalSubmit())return;
  if(!i.isChatInputCommand()&&!i.customId?.startsWith('so|'))return;
  if(i.id){const cutoff=Date.now()-10*60000;for(const [key,t] of interactionSeen)if(t<cutoff)interactionSeen.delete(key);
    if(interactionSeen.has(i.id))return;interactionSeen.set(i.id,Date.now());
    if(interactionSeen.size>20000)interactionSeen.delete(interactionSeen.keys().next().value);
  }
  try{
    if(!i.inGuild())throw Error('Use StaffOS inside a server.');
    if(i.isChatInputCommand()&&i.commandName==='sticky'){
      await ack(i);
      const sub=i.options.getSubcommand();
      if(sub==='set'){
        const ch=i.options.getChannel('channel',true),result=await sticky.set(i.guild,i.user.id,ch.id,i.options.getString('message',true));
        return await send(i,txt('Sticky message active','Posted in '+channel(ch.id)+'. StaffOS reposts it after human messages, no more than once every 15 seconds. Mentions are suppressed.'+(result.cleanupPending?' An older sticky could not be removed yet; cleanup is pending.':'')));
      }
      if(sub==='remove'){
        const ch=i.options.getChannel('channel',true),result=await sticky.remove(i.guild,i.user.id,ch.id);
        return await send(i,txt('Sticky message',result.removed?'Disabled in '+channel(ch.id)+'.'+(result.cleanupPending?' The old message could not be deleted. You can remove it manually.':' The previous sticky has been removed.'):'There is no sticky configured in '+channel(ch.id)+'.'));
      }
      if(sub==='status'){
        const list=await sticky.status(i.guild,i.user.id);
        return await send(i,txt('Sticky messages',list.length?list.map(r=>channel(r.channelId)+' — '+(r.cleanupPending?'Cleanup pending':'Active')+' · <t:'+Math.floor(r.lastPostedAt/1000)+':R>').join('\n'):'No sticky channels. Use /sticky set to configure one.',[],[],0x8B43EF));
      }
      throw Error('Unknown sticky action.');
    }
    if(i.isChatInputCommand()&&i.commandName==='dev'){
      await ack(i);const sub=i.options.getSubcommand();
      if(sub==='diagnostics'){
        assert(canUseHub(hubSettings,i,PermissionFlagsBits),'You are not authorized to access developer diagnostics.');
        const logs=recentDiagnostics();
        return await send(i,txt('StaffOS · Service diagnostics','This view excludes tokens, request bodies and staff content.',[field('Gateway',client.isReady()?'Connected':'Connecting',true),field('Storage',db.mode,true),field('Dashboard',dashboardServer?.listening?'Running':'Not running',true),field('Uptime',Math.floor(process.uptime()/60)+' minutes',true),field('Connected servers',client.guilds.cache.size,true),field('Recent diagnostic references',logs.map(x=>x.at+' · '+x.code+' · '+x.id).join('\n')||'No captured infrastructure errors')]));
      }
      if(sub==='panel')return await send(i,await hubTool.panelMenu(i));
      if(sub==='hub-setup')return await send(i,await hubTool.preview(i));
      throw Error('Unknown developer action.');
    }
    if(i.isMessageComponent()&&['hubpreview','hubapply','hubpanels','hubpanelpick','hubpanelchannel','hubpanelapply'].includes(i.customId?.split('|')[1])){
      await ack(i);const [,r,a]=i.customId.split('|');let payload;
      if(r==='hubpreview')payload=await hubTool.preview(i);
      else if(r==='hubapply')payload=await hubTool.apply(i,a);
      else if(r==='hubpanels')payload=await hubTool.panelMenu(i);
      else if(r==='hubpanelpick')payload=await hubTool.panelPick(i,i.values?.[0]);
      else if(r==='hubpanelchannel')payload=await hubTool.panelConfirm(i,a,i.values?.[0]);
      else payload=await hubTool.panelApply(i,a);
      await send(i,payload);if(r==='hubapply'||r==='hubpanelapply')void statusTick();return;
    }
    if(i.isChatInputCommand()&&!commands.some(x=>x.name===i.commandName))return;
    // Modal-opening buttons must be acknowledged with showModal, not deferred.
    if(i.isChatInputCommand()||i.isModalSubmit()||earlyAck.has(String(i.customId??'').split('|')[1]))await ack(i);
    const c=await context(i);
    if(i.isChatInputCommand())await route(c,i.commandName);
    else {const [,r,...args]=i.customId.split('|');await route(c,r,args);}
  }catch(e){await fail(i,e);}
});
client.on(Events.MessageCreate,m=>sticky.observe(m));
client.on(Events.GuildCreate,g=>void sticky.restoreGuild(g).catch(e=>console.warn('Sticky startup:',safeError(e))));
client.on(Events.GuildDelete,g=>sticky.forgetGuild(g.id));
client.on(Events.GuildAvailable,g=>void sticky.restoreGuild(g).catch(e=>console.warn('Sticky startup:',safeError(e))));
client.on(Events.ChannelDelete,ch=>void sticky.channelDeleted(ch).catch(e=>console.warn('Sticky channel cleanup:',safeError(e))));
client.on(Events.GuildMemberUpdate,async (before,after)=>{if(after.user.bot)return;try{await db.tx(after.guild.id,s=>{if(s.configured)syncStaff(s,after.id,roleFor(s,memberRoles(after)));});}catch(e){console.error('Member update:',e.message);}});
client.on(Events.GuildMemberAdd,async m=>{if(m.user.bot)return;try{await db.tx(m.guild.id,s=>{if(s.configured)syncStaff(s,m.id,roleFor(s,memberRoles(m)));});}catch(e){console.error('Member add:',e.message);}});
client.on(Events.GuildMemberRemove,async m=>{try{await db.tx(m.guild.id,s=>{if(s.staff[m.id])syncStaff(s,m.id,null);});}catch(e){console.error('Member remove:',e.message);}});
client.on(Events.GuildAuditLogEntryCreate,async (entry,guild)=>{
  const supported=[AuditLogEvent.MemberKick,AuditLogEvent.MemberBanAdd,AuditLogEvent.MemberBanRemove];
  const timeout=entry.action===AuditLogEvent.MemberUpdate&&entry.changes?.some(x=>x.key==='communication_disabled_until'&&x.new);
  if(!supported.includes(entry.action)&&!timeout)return;
  try{
    const u=entry.executorId;if(!u||u===entry.targetId||u===client.user.id)return;
    const m=await guild.members.fetch(u).catch(()=>null);if(!m||m.user.bot)return;
    await db.tx(guild.id,s=>{if(!s.configured||!s.config.modules.audit||!s.config.modules.quotas)return;
      syncStaff(s,u,roleFor(s,memberRoles(m)));if(addCredit(s,u,'moderation',1,'audit:'+entry.id,entry.createdTimestamp??Date.now()))log(s,u,'Native moderation credit',String(entry.action));
    });
  }catch(e){console.error('Audit credit:',e.message);}
});
client.on(Events.Error,e=>{const message=safeError(e);console.error('Discord gateway:',message);});

const voiceStarted=new Map();
const voiceKey=(g,u)=>g+':'+u;
client.on(Events.VoiceStateUpdate,(oldState,newState)=>{
  const k=voiceKey(newState.guild.id,newState.id);
  if(newState.channelId&&!newState.member?.user.bot&&newState.channelId!==newState.guild.afkChannelId){
    if(!voiceStarted.has(k)||oldState.channelId!==newState.channelId)voiceStarted.set(k,Date.now());
  }else voiceStarted.delete(k);
});
async function voiceTick(g,s){
  if(!s.config.modules.voice||!s.config.modules.quotas)return;
  const t=Date.now(),credits=[];
  for(const v of g.voiceStates.cache.values()){
    if(!v.channelId||v.channelId===g.afkChannelId||v.member?.user.bot||!s.staff[v.id]?.active)continue;
    const k=voiceKey(g.id,v.id);if(!voiceStarted.has(k)){voiceStarted.set(k,t);continue;}
    const minutes=Math.min(5,Math.floor((t-voiceStarted.get(k))/60000));if(minutes>0){credits.push([v.id,minutes]);voiceStarted.set(k,t);}
  }
  if(credits.length)await db.tx(g.id,x=>{for(const [uid,n] of credits)addCredit(x,uid,'voice',n,'voice:'+uid+':'+Math.floor(t/60000),t,false);});
}
async function privateReportChannel(g,id){
  if(!id)return null;
  const ch=await g.channels.fetch(id).catch(()=>null);
  if(!ch||ch.type!==ChannelType.GuildText||ch.permissionsFor(g.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)!==false)return null;
  return ch;
}
async function sendWeekly(g,w){
  const s=await db.read(g.id);
  if(!s.config.modules.reports||!s.config.reportsChannel||!s.reports[w]||s.reports[w].posted)return;
  const ch=await privateReportChannel(g,s.config.reportsChannel);if(!ch)return;
  let reserved=false;await db.tx(g.id,x=>{const snap=x.reports[w];if(snap&&!snap.posted&&(!snap.postingAt||Date.now()-Date.parse(snap.postingAt)>15*60000)){snap.postingAt=now();reserved=true;}});
  if(!reserved)return;
  try{
    const snap=s.reports[w];const people=Object.values(snap.people);
    const app=people.filter(p=>p.applicable);
    const counts=app.filter(p=>p.met).length;
    await ch.send(txt('StaffOS • Weekly management report','Week of '+w+' (UTC)\nUse /manage → Performance reports to view authorized individual results.',[
      field('Staff evaluated',String(people.length),true),field('Quota met',counts+' / '+app.length,true),field('Tickets resolved',String(people.reduce((n,p)=>n+(p.counts?.tickets??0),0)),true),field('Applications reviewed',String(people.reduce((n,p)=>n+(p.counts?.applications??0),0)),true),field('No applicable quota',String(people.length-app.length),true),
      field('Pending applications',String(Object.values(s.applications).filter(a=>['pending','interview','evaluated'].includes(a.status)).length),true),
      field('Pending leave requests',String(Object.values(s.leave).filter(l=>l.status==='pending').length),true),
      field('Overdue tasks',String(Object.values(s.tasks).filter(x=>['open','submitted'].includes(x.status)&&x.due<date()).length),true)
    ]));
    await db.tx(g.id,x=>{x.reports[w].posted=true;delete x.reports[w].postingAt;log(x,'system','Weekly report posted',w);});
  }catch(e){await db.tx(g.id,x=>{delete x.reports[w].postingAt;});console.warn('Weekly report failed:',g.id,e.message);}
}
async function dailyAlert(g,s){
  if(!s.config.alerts||!s.config.reportsChannel)return;
  const d=date();if(s.notices[d])return;
  const scope={global:true,rank:Infinity,department:'*'};
  const count=inbox(s,scope,'system').length;
  const overdue=Object.values(s.tasks).filter(x=>['open','submitted'].includes(x.status)&&x.due<d).length;
  const understaffed=Object.entries(s.config.roles).filter(([r,c])=>(c.target??0)>Object.values(s.staff).filter(x=>x.active&&x.role===r).length).length;
  const unclaimed=Object.values(s.tickets).filter(x=>x.status==='open'&&!x.claimed&&Date.now()-Date.parse(x.created)>12*3600000).length;
  const aged=Object.values(s.applications).filter(x=>x.status==='pending'&&Date.now()-Date.parse(x.created)>48*3600000).length;
  const trials=Object.values(s.staff).filter(r=>r.active&&r.trial?.status==='active'&&r.trial.due<=shift(d,3)).length;
  if(!count&&!overdue&&!unclaimed&&!aged&&!trials&&!understaffed)return;
  const ch=await privateReportChannel(g,s.config.reportsChannel);if(!ch)return;
  let reserved=false;await db.tx(g.id,x=>{if(!x.notices[d]){x.notices[d]='reserved';reserved=true;}});
  if(!reserved)return;
  try{await ch.send(txt('StaffOS • Daily attention summary','Open /manage → Management inbox to review details. This summary contains no confidential identities.',[
    field('Pending review / recommendations',String(count),true),field('Overdue tasks',String(overdue),true),field('Unclaimed tickets >12h',String(unclaimed),true),field('Pending applications >48h',String(aged),true),field('Trials due within 3 days',String(trials),true),field('Roles below staffing target',String(understaffed),true)
  ]));await db.tx(g.id,x=>{x.notices[d]='sent';for(const k of Object.keys(x.notices))if(k<shift(d,-35))delete x.notices[k];});}
  catch(e){await db.tx(g.id,x=>{delete x.notices[d];});console.warn('Alert failed:',g.id,e.message);}
}
async function notifyOverdue(g,s){
 for(const {uid,tasks} of overdueGroups(s)){
  if(!await db.tx(g.id,x=>reserveTaskReminder(x,uid)))continue;
  const lines=tasks.slice(0,8).map(t=>'• '+t.title+' — due '+t.due);
  const delivered=await dm(uid,'Overdue StaffOS tasks in '+g.name+':\n'+lines.join('\n')+(tasks.length>8?'\nAnd '+(tasks.length-8)+' more.':'')+'\nOpen /staff to submit evidence or contact your manager.');
  await db.tx(g.id,x=>recordReminderResult(x,uid,delivered));
 }
}
let busy=false,lastRoster=0,stopping=false;
async function tick(){
  if(busy||stopping)return;busy=true;
  const refresh=Date.now()-lastRoster>3600000;
  if(refresh)lastRoster=Date.now();
  try{
    for(const g of client.guilds.cache.values()){
      try{
        let s=await db.read(g.id);if(!s.configured)continue;
        if(refresh)await roster(g).catch(e=>console.warn('Roster sync:',g.id,e.message));
        // Close the most recent completed week; snapshots feed promotion streaks even when report posting is disabled.
        const current=week();const previous=shift(current,-7);const hour=new Date().getUTCHours();
        const after=(date()!==current||hour>=s.config.reportHour);
        if(after&&!s.reports[previous])await db.tx(g.id,x=>{snapshotWeek(x,previous);purgeDedup(x);});
        if(after)await sendWeekly(g,previous);
        s=await db.read(g.id);
        if(s.config.modules.tasks&&Object.values(s.recurringTasks??{}).some(t=>t.active&&t.nextOpen<=date())){const tasks=await db.tx(g.id,x=>generateRecurring(x,g.ownerId));for(const task of tasks)await dm(task.uid,'New recurring StaffOS assignment in '+g.name+': '+task.title+' · due '+task.due+'.');}
        await voiceTick(g,s);
        await dailyAlert(g,s);
        await notifyOverdue(g,s);
      }catch(e){console.warn('Guild maintenance:',g.id,e.message);}
    }
  }finally{busy=false;}
}
let timer,statusTimer,lastStatusError='';
async function statusTick(){
  if(stopping||!hubSettings||!client.user)return;
  const guild=client.guilds.cache.get(hubSettings.guildId);if(!guild)return;
  try{
    await hubTool.refreshStatus(guild,{id:client.user.id,user:client.user},{at:Date.now(),gateway:client.isReady(),ping:client.ws?.ping,uptime:process.uptime(),dashboard:dashboardRequested?(dashboardSettings&&dashboardServer?.listening?'running':'unavailable'):'disabled'});
    lastStatusError='';
  }catch(e){const msg=String(e.message??e);if(msg!==lastStatusError)console.warn('Hub status:',msg);lastStatusError=msg;}
}
client.once(Events.ClientReady,async c=>{
  console.log('StaffOS '+U.VERSION+' ready as '+c.user.tag+' • '+db.mode);
  try{
    if(process.env.DISCORD_GUILD_ID){const g=await c.guilds.fetch(process.env.DISCORD_GUILD_ID);await g.commands.set(hubSettings?.guildId===g.id?[...commands,DEV_COMMAND]:commands);console.log('Registered '+commands.length+' guild commands (plus /dev if this is the official hub).');}
    else {await c.application.commands.set(commands);console.log('Registered '+commands.length+' global commands.');}
    if(hubSettings&&hubSettings.guildId!==process.env.DISCORD_GUILD_ID){const g=await c.guilds.fetch(hubSettings.guildId);await g.commands.set(process.env.DISCORD_GUILD_ID?[...commands,DEV_COMMAND]:[DEV_COMMAND]);console.log('Registered /dev exclusively in the official hub.');}
  }catch(e){console.error('Command registration failed:',e.message);}
  for(const guild of c.guilds.cache.values())await sticky.restoreGuild(guild).catch(e=>console.warn('Sticky startup:',safeError(e)));
  timer=setInterval(()=>void tick(),5*60000);void tick();
  if(hubSettings){statusTimer=setInterval(()=>void statusTick(),STATUS_INTERVAL_MS);void statusTick();}
});
async function shutdown(){if(stopping)return;stopping=true;clearInterval(timer);clearInterval(statusTimer);if(dashboardServer){dashboardServer.closeAllConnections?.();await new Promise(resolve=>dashboardServer.close(()=>resolve()));}await sticky.stop();client.destroy();await db.close();process.exit(0);}
process.on('SIGTERM',()=>void shutdown());process.on('SIGINT',()=>void shutdown());
const webConfig=dashboardSettings??dashboardDiagnosticConfig();
if(webConfig){try{dashboardServer=await startDashboard(webConfig,{client,db,developerIds,flags:PermissionFlagsBits,dm,roster,assignRole:async(w,u,r,remove)=>applyRole({...w,i:{guild:w.guild,member:w.member},gid:w.guild.id,s:await db.read(w.guild.id)},u,r,remove),offboard:webOffboard,postPanel:webPostPanel,closeTicket:webCloseTicket});}catch(e){dashboardSettings=null;console.error('Unable to start dashboard:',e.message);}}
await client.login(TOKEN);

