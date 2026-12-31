import { randomBytes } from 'node:crypto';
import { txt, row, primary, button } from './ui.mjs';
import { log } from './domain.mjs';

const snowflake=/^\d{16,22}$/;
export const DEV_COMMAND={name:'dev',description:'StaffOS developer tools (official hub only)',dm_permission:false,default_member_permissions:'8',options:[{type:1,name:'hub-setup',description:'Preview and provision the official StaffOS hub'}]};
export function hubConfig(env=process.env){
  const guildId=String(env.STAFFOS_HUB_GUILD_ID??'').trim();
  const ids=String(env.STAFFOS_DEVELOPER_IDS??'').split(',').map(x=>x.trim()).filter(Boolean);
  if(!guildId&&!ids.length)return null;
  if(!snowflake.test(guildId)||!ids.length||ids.some(x=>!snowflake.test(x)))throw Error('Set STAFFOS_HUB_GUILD_ID and STAFFOS_DEVELOPER_IDS (comma-separated Discord user IDs).');
  return {guildId,developerIds:new Set(ids)};
}
export function canUseHub(config,i,flags){
  return !!(config&&i.inGuild()&&i.guild?.id===config.guildId&&config.developerIds.has(i.user.id)&&(i.guild.ownerId===i.user.id||i.memberPermissions?.has(flags.Administrator)));
}
export const HUB_ROLES=[
  {key:'developer',name:'StaffOS Developer',color:0xA78BFA},
  {key:'admin',name:'StaffOS Administrator',color:0xF1B86B},
  {key:'mod',name:'StaffOS Moderator',color:0x65A8F2},
  {key:'support',name:'StaffOS Support',color:0x53CBB4},
  {key:'tester',name:'Beta Tester',color:0xDB91D3}
];
export const HUB_CATEGORIES=[
  {key:'welcome',name:'START HERE',access:'public',channels:[
    {key:'start',name:'start-here',access:'read',topic:'Welcome, getting started, and how to add StaffOS.'},
    {key:'rules',name:'rules',access:'read',topic:'Community guidelines and safe support practices.'},
    {key:'announcements',name:'announcements',access:'read',topic:'Official StaffOS announcements.'}]},
  {key:'updates',name:'PRODUCT UPDATES',access:'public',channels:[
    {key:'changelog',name:'changelog',access:'read',topic:'Release notes and new StaffOS features.'},
    {key:'status',name:'status',access:'read',topic:'StaffOS availability and maintenance notices.'}]},
  {key:'community',name:'COMMUNITY',access:'public',channels:[
    {key:'general',name:'general',access:'public',topic:'Meet other StaffOS owners and discuss staff management.'},
    {key:'suggestions',name:'suggestions',access:'public',topic:'Suggest improvements and explain your use case.'}]},
  {key:'support',name:'HELP & SUPPORT',access:'public',channels:[
    {key:'help',name:'get-help',access:'public',topic:'Ask for setup or usage help. Do not post tokens or confidential staff information.'},
    {key:'bugs',name:'bug-reports',access:'public',topic:'Report reproducible problems with sanitized logs and screenshots.'},
    {key:'faq',name:'faq',access:'read',topic:'Frequently asked questions and quick setup instructions.'}]},
  {key:'staff',name:'STAFF ONLY',access:'staff',channels:[
    {key:'staffchat',name:'staff-chat',access:'staff',topic:'Internal hub staff discussion.'},
    {key:'queue',name:'support-queue',access:'staff',topic:'Internal support triage; keep sensitive records in approved private systems.'},
    {key:'modlog',name:'moderation-log',access:'staff',topic:'Internal hub moderation records; no automated logging is configured here.'}]},
  {key:'development',name:'DEVELOPMENT',access:'dev',channels:[
    {key:'devchat',name:'dev-chat',access:'dev',topic:'Private StaffOS engineering discussion.'},
    {key:'testing',name:'release-testing',access:'dev',topic:'Private release QA and regression testing.'}]}
];
const reason='StaffOS official hub provisioning';
const assert=(x,m)=>{if(!x)throw Error(m);return x;};
const required=['ManageRoles','ManageChannels','ViewChannel','SendMessages','ReadMessageHistory','EmbedLinks','ManageMessages','UseApplicationCommands','CreatePublicThreads','CreatePrivateThreads','SendMessagesInThreads'];
function bits(flags,names){return names.map(x=>flags[x]).filter(x=>typeof x==='bigint');}
export function hubOverwrites(guild,botId,roles,access,flags){
  const view=['ViewChannel','ReadMessageHistory'],chat=[...view,'SendMessages','UseApplicationCommands'];
  const noPost=['SendMessages','SendMessagesInThreads','CreatePublicThreads','CreatePrivateThreads'];
  const privateArea=access==='staff'||access==='dev';
  const list=[{id:guild.id,allow:bits(flags,privateArea?[]:access==='read'?[...view,'UseApplicationCommands']:chat),deny:bits(flags,privateArea?['ViewChannel']:access==='read'?noPost:[])}];
  for(const {key} of HUB_ROLES){
    const id=roles[key];if(!id||key==='tester')continue;
    const permitted=access==='dev'?key==='developer':access==='staff'?true:access==='read'?['developer','admin'].includes(key):true;
    if(!permitted)continue;
    list.push({id,allow:bits(flags,[...chat,...(['developer','admin','mod'].includes(key)?['ManageMessages']:[])]),deny:[]});
  }
  list.push({id:botId,type:1,allow:bits(flags,[...chat,'EmbedLinks','ManageMessages','ManageChannels']),deny:[]});
  return list;
}
async function inventory(guild){
  const roles=await guild.roles.fetch(),channels=await guild.channels.fetch();
  return {roles,channels};
}
const stateOf=s=>s.hubProvision??{roles:{},categories:{},channels:{},messages:{}};
function inspect(guild,inv,state,types){
  const issues=[],newRoles=[],newCategories=[],newChannels=[];
  for(const r of HUB_ROLES){
    const saved=inv.roles.get(state.roles?.[r.key]);
    if(saved){if(saved.managed||!saved.editable||saved.id===guild.id)issues.push('Cannot manage tracked role: '+r.name);continue;}
    if([...inv.roles.values()].some(x=>x.name===r.name))issues.push('Untracked role already named '+r.name+'; rename it before applying.');
    else newRoles.push(r.name);
  }
  for(const cat of HUB_CATEGORIES){
    const parent=inv.channels.get(state.categories?.[cat.key]);
    if(parent){if(parent.type!==types.GuildCategory||parent.manageable===false)issues.push('Cannot manage tracked category: '+cat.name);}
    else if([...inv.channels.values()].some(x=>x?.type===types.GuildCategory&&x.name===cat.name))issues.push('Untracked category already named '+cat.name+'; rename it before applying.');
    else newCategories.push(cat.name);
    for(const ch of cat.channels){
      const saved=inv.channels.get(state.channels?.[ch.key]);
      if(saved){if(saved.type!==types.GuildText||saved.manageable===false)issues.push('Cannot manage tracked channel: #'+ch.name);continue;}
      if(parent&&[...inv.channels.values()].some(x=>x?.parentId===parent.id&&x.name===ch.name))issues.push('Untracked channel already named #'+ch.name+' in '+cat.name+'; rename it before applying.');
      else newChannels.push(ch.name);
    }
  }
  return {issues,newRoles,newCategories,newChannels};
}
const layout=HUB_CATEGORIES.map(c=>'**'+c.name+'** '+(c.access==='dev'?'(developers only)':c.access==='staff'?'(staff only)':'')+'\n'+c.channels.map(ch=>'#'+ch.name).join(' • ')).join('\n\n');
function welcomeMessages(ch){
  const ref=k=>'<#'+ch[k]+'>';
  return {
    start:{title:'Welcome to StaffOS',description:'Your home for staff management, support, updates and feedback.\n\n**New here?**\n1. Read '+ref('rules')+'.\n2. Run `/setup` in a server you own after adding StaffOS.\n3. Open `/manage` to manage your team.\n4. Need help? Visit '+ref('help')+' or report a reproducible issue in '+ref('bugs')+'.\n\nOfficial releases appear in '+ref('changelog')+'.'},
    rules:{title:'Community rules',description:'1. Be respectful. No harassment, discrimination or abuse.\n2. Keep discussions in the appropriate channels; no spam or unsolicited advertising.\n3. Never share bot tokens, login credentials, personal information or private staff records.\n4. Use sanitized screenshots and logs for bug reports.\n5. Follow Discord’s Terms of Service and Community Guidelines.\n6. Follow reasonable staff instructions and use private escalation when appropriate.'},
    faq:{title:'StaffOS quick guide',description:'**How do I start?** Run `/setup` as the server owner and follow the guided checklist.\n\n**How do I manage staff?** Use `/manage`. Staff members use `/staff`.\n\n**Where are staff applications?** Use `/apply` to see open positions.\n\n**Something is not working?** Check bot permissions, role hierarchy and the setup checklist. Ask in '+ref('help')+' with the affected command and sanitized error.\n\n**Web dashboard?** The host must enable the optional Discord-login dashboard before it appears in the management panel.'},
    bugs:{title:'Report a bug',description:'Share the command or feature, what you expected, what actually happened, and steps to reproduce it. Include the StaffOS version and a sanitized error or screenshot if helpful. Never include bot tokens or private staff records.'},
    suggestions:{title:'Suggest an improvement',description:'What problem are you trying to solve? Describe your idea, how it would work, and who would benefit. Keep one suggestion per message or thread.'},
    status:{title:'Service status',description:'This channel is reserved for official service and maintenance notices. It is not an automatic monitoring feed.'}
  };
}
export function createHubTool({config,db,flags,types}){
  const previews=new Map();let running=false;
  const authorize=i=>assert(canUseHub(config,i,flags),'This developer tool is restricted to the official StaffOS hub and authorized administrator/developer IDs.');
  async function preflight(i){
    authorize(i);
    const me=await i.guild.members.fetchMe({force:true});
    const missing=required.filter(p=>typeof flags[p]==='bigint'&&!me.permissions.has(flags[p]));
    assert(!missing.length,'Bot is missing hub permissions: '+missing.join(', ')+'.');
    const s=stateOf(await db.read(i.guild.id)),inv=await inventory(i.guild),plan=inspect(i.guild,inv,s,types);
    return {me,s,inv,plan};
  }
  async function preview(i){
    const {plan}=await preflight(i);
    for(const [k,v] of previews)if(v.expires<Date.now())previews.delete(k);
    const nonce=randomBytes(12).toString('hex');previews.set(nonce,{uid:i.user.id,guildId:i.guild.id,expires:Date.now()+300000});
    const counts=plan.newRoles.length+' roles, '+plan.newCategories.length+' categories, '+plan.newChannels.length+' channels';
    return txt('StaffOS • Official hub setup','Create the official product community without touching customer-server configuration.\n\n**Planned layout**\n'+layout,[
      {name:'New resources',value:counts},
      {name:'Permissions',value:'Public announcements are read-only; community/support are public. Staff and development channels are private. Roles are created without server-wide elevated permissions and never assigned automatically.'},
      {name:'Existing server',value:'Only resources previously created by this command are repaired on repeat runs. Existing unrelated roles/channels are not edited or deleted. Confirmation expires after 5 minutes.'},
      ...(plan.issues.length?[{name:'Resolve before applying',value:plan.issues.join('\n')}]:[])
    ],[row({...primary('Create / repair hub','hubapply',nonce),disabled:!!plan.issues.length},button('Refresh preview','hubpreview'))]);
  }
  async function apply(i,nonce){
    authorize(i);
    const p=previews.get(nonce);assert(p&&p.uid===i.user.id&&p.guildId===i.guild.id&&p.expires>=Date.now(),'Preview expired. Run /dev hub-setup again.');
    assert(!running,'Hub setup is already running. Wait for it to finish.');
    previews.delete(nonce);running=true;
    let made=0,repaired=0,posted=0;
    try{
      const {me,s,inv,plan}=await preflight(i);
      assert(!plan.issues.length,'Resolve these conflicts first: '+plan.issues.join('; '));
      const save=async(group,key,id)=>{(s[group]??={})[key]=id;await db.tx(i.guild.id,x=>{const h=x.hubProvision??={roles:{},categories:{},channels:{},messages:{}};(h[group]??={})[key]=id;});};
      for(const r of HUB_ROLES){
        if(inv.roles.has(s.roles?.[r.key]))continue;
        const role=await i.guild.roles.create({name:r.name,colors:{primaryColor:r.color},permissions:[],hoist:r.key!=='tester',mentionable:false,reason});
        await save('roles',r.key,role.id);made++;
      }
      const perms=access=>hubOverwrites(i.guild,me.id,s.roles,access,flags);
      for(const c of HUB_CATEGORIES){
        let cat=inv.channels.get(s.categories?.[c.key]);
        if(cat){await cat.permissionOverwrites.set(perms(c.access),reason);repaired++;}
        else{cat=await i.guild.channels.create({name:c.name,type:types.GuildCategory,permissionOverwrites:perms(c.access),reason});await save('categories',c.key,cat.id);made++;}
        for(const ch of c.channels){
          let channel=inv.channels.get(s.channels?.[ch.key]);
          if(channel){
            if(channel.parentId!==cat.id)await channel.setParent(cat.id,{lockPermissions:false,reason});
            await channel.permissionOverwrites.set(perms(ch.access),reason);repaired++;
          }else{
            channel=await i.guild.channels.create({name:ch.name,type:types.GuildText,parent:cat.id,topic:ch.topic,permissionOverwrites:perms(ch.access),reason});
            await save('channels',ch.key,channel.id);made++;
          }
        }
      }
      const messages=welcomeMessages(s.channels);
      for(const [key,m] of Object.entries(messages)){
        const ch=await i.guild.channels.fetch(s.channels[key]);
        if(s.messages?.[key]){
          try{await ch.messages.fetch(s.messages[key]);continue;}catch(e){if(e.code!==10008)throw e;}
        }
        const existing=[...(await ch.messages.fetch({limit:20})).values()].find(x=>x.author?.id===me.id&&x.embeds?.[0]?.title===m.title);
        if(existing){await save('messages',key,existing.id);continue;}
        const message=await ch.send(txt(m.title,m.description));await save('messages',key,message.id);posted++;
      }
      await db.tx(i.guild.id,x=>log(x,i.user.id,'Official hub provisioned',made+' created, '+repaired+' channels repaired, '+posted+' guide messages'));
      return txt('StaffOS • Hub ready','The official hub is ready. Existing unrelated server content was preserved.',[
        {name:'Resources created',value:String(made),inline:true},{name:'Channel permissions refreshed',value:String(repaired),inline:true},{name:'Guides posted',value:String(posted),inline:true},
        {name:'Next steps',value:'Manually assign the new StaffOS staff roles to trusted people. Review private channel visibility using a regular test member. Add your official bot invite and support links in '+ '<#'+s.channels.start+'>. To manage your hub’s staff through StaffOS itself, run /setup separately.'}
      ],[row(button('View setup again','hubpreview'))],0x53CBB4);
    }catch(e){
      throw Error('Hub setup stopped. '+made+' resources were created before the failure; saved resources can be resumed with /dev hub-setup. '+e.message);
    }finally{running=false;}
  }
  return {preview,apply};
}

