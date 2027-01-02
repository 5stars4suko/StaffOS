import * as D from './domain.mjs';
import { createHash } from 'node:crypto';
import * as U from './ui.mjs';
import { hierarchyRanks,hierarchyChanges } from './hierarchy.mjs';
const {txt,row,button,primary,success,selector,role,channel,bar,back}=U;
const f=(name,value,inline=false)=>({name,value,inline});
export const STARTER=['quotas','tasks','leave','reviews','reports'];
export const SMART_NAMES={reportsChannel:'Private staff report channel',ticketCategory:'Support ticket category',publicPanel:'Public applications / support channel'};
const roleWords=/(^|[^a-z])(owner|co[ -]?owner|head[ -]?(?:admin|mod)|admin(?:istrator)?s?|moderators?|mods?|helpers?|staff|management|manager|supervisor|support team|trial[ -]?(?:admin|mod)|community manager)([^a-z]|$)/i;
const skipWords=/(ping|notification|notify|former|retired|ex[- ]staff|staff alumni|staff bot|bot staff|applicant|application)/i;
const managerWords=/(owner|administrator|admin|head|manager|management|supervisor|lead)/i;
const normalized=x=>String(x??'').replace(/[^a-z0-9]+/gi,' ').trim().toLowerCase();
export function detectStructure(guild,s,flags={}){
  const ranks=hierarchyRanks(guild);
  const candidates=[...(guild.roles?.cache?.values?.()??[])].filter(r=>r.id!==guild.id&&!r.managed&&roleWords.test(normalized(r.name))&&!skipWords.test(normalized(r.name))).sort((a,b)=>ranks.get(b.id)-ranks.get(a.id)).map(r=>({id:r.id,name:r.name,rank:ranks.get(r.id),manager:managerWords.test(r.name),tracked:!!s.config.roles[r.id],members:[...(guild.members?.cache?.values?.()??[])].filter(m=>!m.user?.bot&&(Array.isArray(m.roles)?m.roles.includes(r.id):m.roles?.cache?.has(r.id))).length}));
  const roles=candidates.slice(0,25),rankChanges=hierarchyChanges(guild,s,ranks);
  const found={};
  const channels=[...(guild.channels?.cache?.values?.()??[])].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const everyone=guild.roles?.everyone;
  const hasFlag=(ch,perm)=>{try{const perms=ch.permissionsFor(everyone);return perms?!!perms.has(perm):null;}catch{return null;}};
  if(everyone&&flags.ViewChannel!==undefined){
    const reports=channels.filter(c=>c.type===0&&/(staff|management|admin|moderation|mod).*(report|log)|(report|log).*(staff|management|admin|moderation|mod)/i.test(normalized(c.name))&&hasFlag(c,flags.ViewChannel)===false)[0];
    const panel=channels.filter(c=>c.type===0&&/(^|\s)(staff applications?|apply for staff|staff apply|staff recruitment|support tickets?|open ticket|applications? panel)(\s|$)/i.test(normalized(c.name))&&hasFlag(c,flags.ViewChannel)===true)[0];
    if(reports)found.reportsChannel={id:reports.id,name:reports.name};if(panel)found.publicPanel={id:panel.id,name:panel.name};
  }
  const category=channels.find(c=>c.type===4&&/(^|\s)(tickets?|support|help desk)(\s|$)/i.test(normalized(c.name)));if(category)found.ticketCategory={id:category.id,name:category.name};
  for(const k of Object.keys(found))if(channelStatus(guild,s,k,flags).valid)delete found[k];
  const fresh=candidates.filter(r=>!r.tracked).slice(0,Math.max(0,25-Object.keys(s.config.roles).length));
  const scanId=createHash('sha256').update(JSON.stringify({roles:fresh.map(({id,name,rank,manager})=>({id,name,rank,manager})),channels:found,rankChanges,existing:Object.keys(s.config.roles).sort(),destinations:['reportsChannel','ticketCategory','publicPanel'].map(k=>s.config[k]??null)})).digest('hex').slice(0,24);
  return {roles,channels:found,fresh,rankChanges,scanId,cachedMembers:guild.members?.cache?.size??0,totalMembers:guild.memberCount??null};
}
export function smartPanel(s,suggestions){
  const roles=suggestions.roles;
  const free=Math.max(0,25-Object.keys(s.config.roles).length);
  const fresh=suggestions.fresh.slice(0,free);
  const actions=fresh.length||Object.keys(suggestions.channels).length;
  return txt('Smart Setup · Review what I found','I scanned role names, Discord role order, and relevant channel names. **These are suggestions, not permissions changes.** Review them before applying. Select managers yourself on the next screen.',[
    f('Suggested staff roles',fresh.map(r=>role(r.id)+' · Rank '+r.rank+(r.manager?' · possible manager':'')).join('\n')||'No untracked staff roles found. Choose roles manually if needed.'),
    f('Existing tracked roles',String(Object.keys(s.config.roles).length),true),
    f('Suggested channel destinations',Object.entries(suggestions.channels).map(([k,v])=>SMART_NAMES[k]+': '+channel(v.id)).join('\n')||'No unused matching channels found. Choose or create channels manually.'),
    f('What happens next','Only missing StaffOS settings are filled. Existing role settings, channels and records are preserved. Nothing is posted or deleted.')
  ],[row(...(actions?[success('Use these suggestions','applysmart')]:[]),primary('Choose roles myself','wizard',1),button('Back','setup'))]);
}
export function setupChecklist(s){
  const roles=Object.values(s.config.roles),active=Object.values(s.staff).filter(x=>x.active).length,mod=s.config.modules;
  const defs=[
    {key:'roles',title:'Identify your staff roles',done:roles.length>0,description:'Tell StaffOS which Discord roles identify staff.',route:['smartsetup']},
    {key:'active',title:'Activate StaffOS',done:s.configured,description:'Confirm the roles and start tracking staff.',route:['wizard',5]},
    {key:'roster',title:'Find your staff members',done:active>0,description:s.configured?'Sync existing members, or assign a tracked role in Discord first.':'Staff will be detected when setup is activated.',route:s.configured?['sync']:['wizard',5]},
    ...(mod.quotas?[{key:'quotas',title:'Set a weekly goal',done:roles.some(r=>Object.values(r.quotas??{}).some(t=>t>0)),description:'Choose a staff role and add a simple quota target.',route:['quotaquick']}]:[]),
    ...(mod.tasks?[{key:'tasks',title:'Assign the first task',done:Object.keys(s.tasks).length>0,description:'Give a staff member a responsibility with a deadline.',route:['taskpick']}]:[]),
    ...(mod.applications?[{key:'opening',title:'Open staff recruitment',done:Object.values(s.openings).some(x=>x.open),description:'Create a position with short application questions.',route:['openingrole']}]:[]),
    ...(mod.reports?[{key:'reports',title:'Receive weekly reports',done:!!s.config.reportsChannel,description:'Choose a private channel for weekly and daily summaries.',route:['channels']}]:[]),
    ...(mod.tickets?[{key:'tickets',title:'Prepare support tickets',done:!!s.config.ticketCategory,description:'Choose a category for private support requests.',route:['channels']}]:[]),
    ...((mod.applications||mod.tickets)?[{key:'panel',title:'Post the member panel',done:!!s.config.publicPanel&&(s.config.publicPanelMessage?.channel===s.config.publicPanel||s.audit.some(x=>x.action==='Public panel posted'&&x.detail===s.config.publicPanel)),description:'Choose a public channel and publish the application/support buttons.',route:['channels']}]:[])
  ];
  return defs;
}
export function gettingStarted(s){
  const all=setupChecklist(s),done=all.filter(x=>x.done).length,next=all.find(x=>!x.done);
  const reachable=s.configured?all:all.filter(x=>['roles','active'].includes(x.key));
  return txt('Your launch checklist','**'+done+' of '+all.length+' steps complete.** '+bar(done,all.length,10)+'\nComplete the tools that matter to your server. Optional features can be turned off in Settings. This checklist reflects your actual setup.',[
    f('Essentials',all.slice(0,3).map(x=>(x.done?'\u2705':'\u25CB')+' **'+x.title+'**\n'+x.description).join('\n\n')),
    ...(all.length>3?[f('Enabled features',all.slice(3).map(x=>(x.done?'\u2705':'\u25CB')+' '+x.title).join('\n'))]:[]),
    f('Recommended next step',next?next.title:'Everything in your enabled workflow is ready.')
  ],[...(next?[row(primary(next.title,...next.route))]:[]),row(button('Learn with a demo','practice','task',1),button('Feature settings','modules'),button('Management home','manage'))]);
}
const nav=(...buttons)=>row(...buttons.filter(Boolean));
const mod=s=>s.config.modules;
const isOn=(s,k,b)=>mod(s)[k]?b:null;
const homeButton=()=>button('Home','manage');
const ownerButton=(owner,b)=>owner?b:null;
const dashboardLink=url=>url?[row({type:2,style:5,label:'Open web dashboard',url})]:[];
export function nextStep(s,scope,uid,owner){
 const q=U.queueEntries(s,scope,uid),people=U.scopedStaff(s,scope,uid);
 if(q.length)return {title:'Review pending items',body:q.length+' item'+(q.length===1?'':'s')+' need your decision.',route:'inbox'};
 if(!people.length)return {title:'Find your staff',body:'Give someone a tracked Discord staff role, then sync your roster.',route:'team'};
 if(owner&&mod(s).quotas&&!Object.values(s.config.roles).some(r=>Object.values(r.quotas??{}).some(v=>v>0)))return {title:'Set your first weekly goal',body:'Choose a role and decide how much work members should complete each week.',route:'quotaquick'};
 return {title:'You are all caught up',body:'Use the buttons below whenever you need to manage your team.',route:null};
}

export function channelStatus(guild,s,key,flags={}){
 const id=s.config[key],c=id?guild.channels?.cache?.get(id):null;
 if(!id)return {valid:false,reason:'Not selected'};
 if(!c)return {valid:false,reason:'Channel no longer exists'};
 if(c.type!==(key==='ticketCategory'?4:0))return {valid:false,reason:'Wrong channel type'};
 if(key==='reportsChannel'){
  try{if(flags.ViewChannel===undefined||!guild.roles?.everyone||c.permissionsFor(guild.roles.everyone)?.has(flags.ViewChannel)!==false)return {valid:false,reason:'Must be private to staff management'};}catch{return {valid:false,reason:'Could not verify channel privacy'};}
 }
 if(key==='publicPanel'){
  try{if(flags.ViewChannel===undefined||!guild.roles?.everyone||c.permissionsFor(guild.roles.everyone)?.has(flags.ViewChannel)!==true)return {valid:false,reason:'Not visible to members'};}catch{return {valid:false,reason:'Could not verify member visibility'};}
 }
 return {valid:true,channel:c};
}
const good='\u2705',missing='\u26A0\uFE0F',optional='\u25CB';
const channelLine=(guild,s,key,flags,on=true)=>{
 const c=channelStatus(guild,s,key,flags);
 return c.valid?good+' '+channel(c.channel.id):on?optional+' '+c.reason+' (optional)':'Not needed - feature is off';
};
export function setupStatus(guild,s,flags,url=null){
 const entries=Object.entries(s.config.roles),valid=entries.filter(([id])=>guild.roles.cache.has(id)),gone=entries.filter(([id])=>!guild.roles.cache.has(id));
 const managers=valid.filter(([,r])=>r.manager),rolesWithGoals=valid.filter(([,r])=>Object.values(r.quotas??{}).some(v=>v>0));
 const required=valid.length>0,live=s.configured&&required,indicator=live?'\u{1F7E2} StaffOS is active':s.configured?'\u{1F7E1} Staff roles need attention':'\u{1F7E1} Ready to configure';
 const details=[
  f('Staff roles  |  Required',required?good+' '+valid.map(([id])=>role(id)).join(' / ')+(gone.length?'\n'+missing+' '+gone.length+' tracked role(s) no longer exist.':''):missing+' Select at least one existing staff role.'),
  f('Management access',good+' '+(managers.length?managers.map(([id])=>role(id)).join(' / ')+' + owner':'Owner only - safe default')),
  f('Role responsibilities',valid.filter(([,r])=>r.responsibilities?.trim()).length+' of '+valid.length+' roles documented (optional)'),
  f('Weekly goals',!mod(s).quotas?'Not needed - feature is off':rolesWithGoals.length?good+' '+rolesWithGoals.length+' role(s) with targets':optional+' No weekly targets yet (optional)'),
  f('Recruitment',!mod(s).applications?'Disabled':Object.values(s.openings).filter(x=>x.open).length+' open position(s) (optional)'),
  f('Enabled features',Object.values(mod(s)).filter(Boolean).length+' of '+Object.keys(D.MODULES).length),
  f('Private reports channel',channelLine(guild,s,'reportsChannel',flags,mod(s).reports),true),
  f('Application / support panel',channelLine(guild,s,'publicPanel',flags,mod(s).applications||mod(s).tickets),true),
  f('Support ticket category',channelLine(guild,s,'ticketCategory',flags,mod(s).tickets),true)
 ];
 return txt('StaffOS | Server setup','**'+indicator+'**\n'+(live?'Your team can use StaffOS. Select any setting to change it.':required?'Your required role setting is ready. Launch now, or configure optional tools below.':'Run Auto Setup to find staff roles and channels, or choose roles yourself.')+'\nOnly staff roles are required to launch.',details,[
  row(primary('Auto Setup','autosetup'),...(live?[success('Open staff dashboard','manage')]:required?[success('Launch StaffOS','quickreview')]:[])),
  selector('Change a setting','settingpick',[
   {value:'roles',label:'Staff roles & responsibilities',detail:valid.length+' tracked roles'},
   {value:'quickmanagers',label:'Management access',detail:managers.length?managers.length+' management roles':'Owner only'},
   ...(mod(s).quotas?[{value:'quotaquick',label:'Weekly goals',detail:rolesWithGoals.length+' configured roles'}]:[]),
   ...(mod(s).applications&&live?[{value:'hirehub',label:'Staff recruitment',detail:Object.values(s.openings).filter(x=>x.open).length+' open positions'}]:[]),
   {value:'configurechannel:reportsChannel',label:'Private reports channel',detail:channelStatus(guild,s,'reportsChannel',flags).valid?'Configured':'Not ready'},
   {value:'configurechannel:publicPanel',label:'Application and support channel',detail:channelStatus(guild,s,'publicPanel',flags).valid?'Configured':'Not ready'},
   {value:'configurechannel:ticketCategory',label:'Support ticket category',detail:channelStatus(guild,s,'ticketCategory',flags).valid?'Configured':'Not ready'},
   {value:'modules',label:'Enabled features',detail:Object.values(mod(s)).filter(Boolean).length+' enabled'},
   {value:'rules',label:'Handbook and rules',detail:'Training, promotion and report rules'},
   {value:'advancedsettings',label:'Advanced settings',detail:'Permissions and troubleshooting'}
  ]),
  row(button('Choose staff roles','choosequickroles'),button('Launch checklist','gettingstarted'),...(live?[]:[button('Home','manage')])),
  ...dashboardLink(url)
 ],live?0x8E35F7:0xA46BFF);
}
const linesFields=(name,lines,emptyText)=>{if(!lines.length)return [f(name,emptyText)];const groups=[];let part=[];for(const line of lines){if(part.join('\n').length+line.length+1>950){groups.push(part.join('\n'));part=[];}part.push(line);}if(part.length)groups.push(part.join('\n'));return groups.map((v,i)=>f(i?name+' (continued)':name,v));};
export function autoSetupPanel(guild,s,flags,url=null,bindScan=false){
 const suggestions=detectStructure(guild,s,flags),roles=Object.entries(s.config.roles).filter(([id])=>guild.roles.cache.has(id)),fresh=suggestions.fresh;
 const found=Object.entries(suggestions.channels);
 const notFound=[];
 if(!roles.length&&!fresh.length)notFound.push('Staff roles - required. Choose an existing role manually.');
 if(!roles.length&&fresh.length)notFound.push('Review detected staff roles before launching.');
 if(mod(s).reports&&!channelStatus(guild,s,'reportsChannel',flags).valid&&!suggestions.channels.reportsChannel)notFound.push('Private reports channel - optional. Choose a private text channel.');
 if((mod(s).applications||mod(s).tickets)&&!channelStatus(guild,s,'publicPanel',flags).valid&&!suggestions.channels.publicPanel)notFound.push('Application / support panel channel - optional. Choose a member-visible text channel.');
 if(mod(s).tickets&&!channelStatus(guild,s,'ticketCategory',flags).valid&&!suggestions.channels.ticketCategory)notFound.push('Support ticket category - optional. Choose an existing category.');
 if(mod(s).quotas&&!roles.some(([,r])=>Object.values(r.quotas??{}).some(v=>v>0)))notFound.push('Weekly goals - optional. You decide the targets.');
 return txt('StaffOS | Auto Setup scan','Review the proposed configuration. Nothing has changed. Manager access always requires a separate owner decision.',[
  f('Existing settings',roles.length+' tracked role(s) available. '+['reportsChannel','publicPanel','ticketCategory'].filter(k=>channelStatus(guild,s,k,flags).valid).length+' / 3 channel destinations ready.'),
  ...linesFields('Detected roles (Discord order)',fresh.map(r=>good+' '+role(r.id)+' | Rank '+r.rank+(r.manager?' | Manager candidate':'')),'No additional staff roles detected.'),
  ...linesFields('Existing rank changes',suggestions.rankChanges.map(r=>role(r.id)+' | '+r.from+' → '+r.to),'Tracked staff ranks already match the Discord hierarchy.'),
  f('Member coverage',suggestions.cachedMembers+' cached'+(suggestions.totalMembers===null?'':' / '+suggestions.totalMembers+' server members')+'. Launch or Sync roster verifies the full staff roster.'),
  f('Detected channels',found.length?found.map(([k,v])=>good+' '+SMART_NAMES[k]+': '+channel(v.id)).join('\n'):'No additional channel matches.'),
  f('Still needs your attention',notFound.length?notFound.map(x=>optional+' '+x).join('\n'):good+' No missing enabled settings detected.'),
  f('Safe to apply','New ranks follow Discord role order. Apply matches keeps existing ranks; Apply & sync ranks also updates the listed ranks and may change StaffOS manager scope. Manager flags and Discord permissions remain unchanged.')
 ],[row(...(fresh.length||found.length?[success('Apply reviewed matches','applysmart','scan',...(bindScan?[suggestions.scanId]:[]))]:[]),button('Choose staff roles','choosequickroles'),button('Scan again','autosetup')),row(...(suggestions.rankChanges.length?[primary('Apply & sync ranks','applyhierarchy','scan',...(bindScan?[suggestions.scanId]:[]))]:[]),button('Back to setup','setup'))]);
}
export function quickReview(s,url=null,guild=null){
 const roles=Object.entries(s.config.roles).filter(([id])=>!guild||guild.roles.cache.has(id));
 if(!roles.length)return txt('StaffOS - Select roles first','Choose at least one Discord staff role. Nothing is activated yet.',[],[row(primary('Choose staff roles','setup'))]);
 const count=roles.filter(([,x])=>x.manager).length;
 return txt('StaffOS - Ready to launch','**Step 2 of 2: Confirm your staff team**\nStaffOS will track the members who hold these roles. You can add weekly goals, application forms and reporting channels after launch.',[
  f('Staff roles to track',roles.map(([rid])=>role(rid)).join(' / ')),
  f('Who can manage staff?',count?count+' existing management role(s), plus the owner.':'Only the server owner. Add other managers later if needed.')
 ],[row(success('Launch StaffOS','activate'),button('Edit staff roles','roles')),row(button('Choose different roles','setup'),button('Advanced setup','wizard',2)),...dashboardLink(url)]);
}
export function home(s,scope,uid,owner,url=null){
 if(!scope||!s.configured&&!owner)return U.manage(s,scope,uid,owner);
 if(!s.configured)return txt('StaffOS - Welcome','**Start here.** Choose your staff roles and launch StaffOS in two steps. Everything else is optional.',[],[row(primary('Start setup','setup'),button('Help','help')),...dashboardLink(url)]);
 const team=U.scopedStaff(s,scope,uid),q=U.queueEntries(s,scope,uid),next=nextStep(s,scope,uid,owner),p=team.map(([u])=>D.progress(s,u)).filter(x=>x.applicable);
 const overdue=mod(s).tasks?Object.values(s.tasks).filter(t=>['open','submitted'].includes(t.status)&&t.due<D.date()&&D.canPerson(s,scope,t.uid,uid)).length:0;
 const apps=q.filter(x=>x.kind==='app').length, reviews=q.filter(x=>x.kind==='person').length;
 return txt('StaffOS - Home','**'+next.title+'**\n'+next.body,[
  f('Staff team',String(team.length)+' active',true),f('Needs review',String(q.length),true),...(mod(s).tasks?[f('Overdue tasks',overdue,true)]:[]),...(mod(s).applications?[f('Pending applications',apps,true)]:[]),...(mod(s).reviews?[f('Staff reviews',reviews,true)]:[]),...(mod(s).quotas?[f('Weekly goals',p.length?p.filter(x=>x.met).length+' / '+p.length+' met':'Not set',true)]:[])
 ],[
  row(primary('Review requests ('+q.length+')','inbox'),button('Manage staff','team')),
  nav(isOn(s,'tasks',button('Tasks','workhub')),isOn(s,'quotas',button('Weekly goals','goalhub')),isOn(s,'applications',button('Staff applications','hirehub'))),
  ...(next.route&&next.route!=='inbox'&&next.route!=='team'?[row(primary('Set first weekly goal','nextstep'))]:[]),
  nav(button('More tools','tools'),ownerButton(owner,button('Settings','setup')),button('My profile','staff'),button('Help','help')),
  ...dashboardLink(url)
 ]);
}
export function workHub(s,scope,uid){
 const work=Object.values(s.tasks).filter(t=>D.canPerson(s,scope,t.uid,uid));
 const open=work.filter(t=>['open','submitted'].includes(t.status));
 return txt('StaffOS - Tasks','**Give someone a responsibility, then review their work.**\nStaff members submit proof through /staff. Verified tasks count toward weekly goals.',[
  f('Open tasks',open.length,true),f('Awaiting review',open.filter(t=>t.status==='submitted').length,true),f('Overdue',open.filter(t=>t.due<D.date()).length,true)
 ],[row(primary('Assign a task','taskpick'),button('View all tasks','tasks')),row(button('Repeating tasks','recurring'),homeButton())]);
}
export function goalHub(s,owner){
 return txt('StaffOS - Weekly goals','**Decide what good staff performance looks like.**\nA weekly goal is a target, such as two completed tasks. StaffOS tracks verified work and resets the week on Monday (UTC).',[],[row(...(owner?[primary('Set goals for a role','quotaquick')]:[]),button('See staff progress','quotas')),row(...(mod(s).reports?[button('Past weekly reports','weekly')]:[]),homeButton())]);
}
export function hiringHub(s,scope,uid,owner){
 const pending=Object.values(s.applications).filter(x=>x.uid!==uid&&D.canRole(s,scope,x.role)&&['pending','interview','evaluated'].includes(x.status)).length;
 const openings=Object.values(s.openings).filter(x=>x.open&&D.canRole(s,scope,x.role)).length;
 return txt('StaffOS - Staff applications','**Hiring new staff is three steps.**\nCreate a position, share /apply with applicants, then review applications here.',[f('Open positions',openings,true),f('Waiting for review',pending,true)],[
 row(primary('Create a position','openingrole'),button('Review applications ('+pending+')','recruit')),
 row(button('Manage positions','openings'),...(owner?[button('Application panel channel','channels')]:[]),homeButton())
 ]);
}
export function moreTools(s,owner){
 return txt('StaffOS - More tools','Optional tools for day-to-day staff management.',[],[
 nav(isOn(s,'leave',button('Time-off requests','leaves')),isOn(s,'discipline',button('Staff concerns & strikes','reports')),isOn(s,'reviews',button('Promotions & trials','progression'))),
 nav(isOn(s,'training',button('Staff training','training')),isOn(s,'tickets',button('Support tickets','tickets')),isOn(s,'reports',button('Weekly reports','weekly'))),
 nav(ownerButton(owner,isOn(s,'audit',button('Management history','audit'))),ownerButton(owner,button('Setup checklist','gettingstarted')),homeButton())
 ]);
}

const TOPICS={
 start:{title:'Getting started',summary:'Set up your server in small steps. You do not need every feature enabled on day one.',steps:['Open /setup and press Auto Setup. Review detected roles and channels, then apply matches.','Confirm at least one staff role. Management is owner-only unless you explicitly select manager roles.','Launch StaffOS. Configure optional goals, applications and channels when needed.','Open /staffos. Choose what you want to do from the home panel.'],action:['Open setup','setup'],owner:true},
 team:{title:'Manage staff roles',summary:'StaffOS tracks people who hold configured Discord roles. Management permissions are separate from ordinary Discord permissions.',steps:['Open Staff team and choose a member.','See their role, weekly goals, strikes and trial status.','Use quick actions or More staff actions for evaluations, verified credits and role changes.','Owners can configure each role’s responsibilities, rank and department in Settings.'],action:['Open staff team','team'],manager:true},
 quota:{title:'Set weekly goals (quotas)',summary:'A quota is a weekly target, such as two verified tasks or three resolved tickets. StaffOS counts supported events; other work can be recorded manually.',steps:['Settings → Staff roles → select a role → Set weekly quotas.','Choose a metric, enter its weekly target and save. 0 removes a requirement.','A task earns credit only when a manager verifies it. Active days count unique days with supported activity.','Staff see progress in /staff. Approved leave lowers the target; each week runs Monday–Sunday UTC.'],action:['See weekly progress','quotas'],manager:true,module:'quotas',ownerAction:['Set weekly goals','quotaquick']},
 tasks:{title:'Assign and verify work',summary:'A task is a responsibility with a deadline. Repeating tasks appear automatically on future cycles.',steps:['Open Assignments → Assign a task and select a staff member.','Choose once, daily, weekly or every two weeks, then fill in the task and due date.','The staff member opens /staff → My tasks and submits evidence.','Review the submission in your inbox. Verification gives one task credit. You can return it if more work is needed.'],action:['Assign a task','taskpick'],manager:true,module:'tasks',demo:['task']},
 recruit:{title:'Recruit new staff',summary:'An opening defines which Discord staff role is being recruited for and the questions applicants answer.',steps:['Recruitment → Manage openings → Create opening. Select the intended role.','Enter the position, description and questions. Members apply with /apply or the public panel.','Open the application, arrange an interview, record an evaluation and accept or deny with a reason.','After acceptance, confirm a permitted role assignment. Elevated Discord roles are assigned manually. Trial roles create a trial record.'],action:['Create an opening','openingrole'],manager:true,module:'applications',demo:['recruit']},
 leave:{title:'Handle time off',summary:'Staff can request inactivity so they are not penalized while away.',steps:['Staff run /staff → Request time off, enter dates and a reason.','Managers see the pending request in the inbox.','Approve or deny with a reason. If approved, the weekly quota is adjusted for those dates.'],action:['Review time off','leaves'],manager:true,module:'leave'},
 review:{title:'Evaluate and promote',summary:'Recommendations help management decide whether a staff member should advance, but do not automatically promote or punish anyone.',steps:['Open Staff team and select the member.','Evaluate performance using a score and written feedback.','Review trial status or a recommendation from the inbox.','Approve any role change manually through StaffOS when permitted, or in Discord for elevated roles.'],action:['Review progression','progression'],manager:true,module:'reviews'},
 reports:{title:'Weekly summaries and alerts',summary:'StaffOS stores snapshots of completed weeks and sends aggregate summaries to a private channel if configured.',steps:['Choose a private report channel in Settings → Channels.','Set thresholds and a Monday UTC reporting hour in Rules & handbook.','Open Weekly reports to inspect completed weeks. Daily attention summaries highlight overdue work.'],action:['View weekly reports','weekly'],manager:true,module:'reports'},
 discipline:{title:'Strikes and confidential reports',summary:'Document concerns fairly with a written reason. Staff can see their own strikes; confidential management notes stay restricted.',steps:['Open a staff profile → More staff actions → Issue strike or add note.','Record a reason or revoke an invalid strike.','Review misconduct reports only if you are permitted and are not the reporter or subject.'],action:['Review staff reports','reports'],manager:true,module:'discipline'},
 tickets:{title:'Support tickets',summary:'Native StaffOS tickets are private channels with a requester and the configured staff roles.',steps:['Owners select a ticket category, then post the public panel if desired.','A member opens a support request, and a staff member claims it.','The claimant resolves it with a summary, receiving one credit. Close/archive the channel manually if desired.'],action:['View tickets','tickets'],manager:true,module:'tickets'},
 training:{title:'Train staff',summary:'Create short lessons for specific staff ranks and use knowledge checks to track completion.',steps:['Training → Create lesson. Choose the target role.','Enter instructions, a question, and acceptable short answers separated by |.','Staff open /staff → Training and complete the knowledge check.'],action:['Open training','training'],manager:true,module:'training'},
 personal:{title:'Use your staff dashboard',summary:'Your personal dashboard shows what you need to do, without needing management commands.',steps:['Run /staff to see your weekly goal progress, assignment count and training.','Open My tasks and submit completion evidence.','Request time off when needed, review the handbook and use History to see your own records.'],action:['Open my profile','staff']},
 troubleshoot:{title:'Something is not working',summary:'Most problems come from role or channel permissions.',steps:['If no staff are listed, verify configured Discord staff roles and sync the roster.','If a manager cannot see a member, check rank order and department. Managers supervise lower ranks only.','If tickets or role changes fail, check bot permissions and Discord role hierarchy. Elevated roles are intentionally not assigned by StaffOS.','If report messages are missing, choose a private report channel and check module settings.'],action:['My staff profile','staff'],ownerAction:['Permission check','permissions']}
};
export function helpHub(s,scope,owner){
  const topics=Object.entries(TOPICS).filter(([,t])=>t.owner?owner:t.manager?!!scope:true).map(([value,t])=>({value,label:t.title,detail:t.summary}));
  return txt('StaffOS Learning Center','**Choose what you are trying to do.** Each guide explains the feature, what to click, and what happens next. Practice mode does not create real server data.',[
    f('New owners','Start with Smart Setup and the launch checklist.'),f('Daily management','Review your inbox, assign work, check progress and review candidates.'),f('Staff','Use /staff to see your personal responsibilities and progress.')
  ],[selector('Choose a step-by-step guide','learnselect',topics),row(button('Practice a task','practice','task',1),button('Practice recruitment','practice','recruit',1)),row(button('My profile','staff'),...(scope?[button('Management home','manage')]:[]),...(owner?[button('Getting started','gettingstarted')]:[]))]);
}
export function learn(s,topic,scope,owner){
  const t=TOPICS[topic];if(!t||t.owner&&!owner||t.manager&&!scope)throw Error('This guide is not available with your access.');
  const active=!t.module||s.config.modules[t.module];
  const act=owner&&t.ownerAction?t.ownerAction:t.action;
  return txt('Learn · '+t.title,t.summary+(active?'':'\n\nThis feature is currently disabled. The guide is still available.'),[
    f('How to use it',t.steps.map((x,i)=>'**'+(i+1)+'.** '+x).join('\n\n'))
  ],[row(...(active&&(!t.manager||s.configured)?[primary(...act)]:owner?[button('Enable features','modules')]:[]),...(t.demo?[button('Try it without changing data','practice',t.demo[0],1)]:[]),button('All guides','help')),row(button('Dashboard',scope?'manage':'staff'))]);
}
const DEMOS={
 task:[
  ['Create an assignment','Example: Review the support queue, due Friday. Choose a staff member and clear instructions.','Assign example task'],
  ['Staff submits evidence','The staff member sees the assignment in /staff → My tasks. They submit a summary or proof of completion.','Submit example evidence'],
  ['Manager verifies it','The inbox shows the task awaiting verification. A manager reviews evidence and accepts or returns it.','Verify example task'],
  ['The quota updates','One verified task credit is recorded. The staff member sees their weekly progress change.','Finish practice']
 ],
 recruit:[
  ['Create a staff opening','Example: Helper. Choose the role, write a description and ask one to five short questions.','Create example opening'],
  ['Applicant applies','A member opens /apply or the public panel and submits answers. The application appears in the inbox.','Submit example application'],
  ['Review the candidate','A manager schedules an interview, records a score and notes, then decides the application.','Accept example applicant'],
  ['Onboard the new staff member','After accepting, a manager confirms a permitted role assignment. The member can see responsibilities, handbook and training.','Finish practice']
 ]
};
export function practice(kind,step=1){
  const frames=DEMOS[kind];if(!frames)throw Error('Choose a valid practice lesson.');
  step=Math.max(1,Math.min(frames.length,Number(step)||1));const [heading,ex,action]=frames[step-1];
  return txt('Practice mode · '+(kind==='task'?'Assignments':'Recruitment'),bar(step,frames.length,frames.length)+' · Step '+step+' of '+frames.length+'\n**No real server records or permissions are changed.**',[
    f(heading,ex)
  ],[row(...(step>1?[button('Previous','practice',kind,step-1)]:[]),primary(action,step===frames.length?'help':'practice',...(step===frames.length?[]:[kind,step+1])),button('Exit practice','help'))]);
}
