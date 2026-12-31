import { randomBytes } from 'node:crypto';
import { txt, row, primary, button,selector,entity } from './ui.mjs';
import { log } from './domain.mjs';
import { HUB_CATEGORIES,HUB_ROLES,HUB_FORUMS,guidePayloads } from './hub-brand.mjs';
import { PANEL_LABELS,defaultDestination,panelLocation,isPanelDestination,publishPanel } from './hub-panels.mjs';
import { recordHeartbeat,statusPayload } from './status.mjs';
export { HUB_ROLES,HUB_CATEGORIES } from './hub-brand.mjs';

const snowflake=/^\d{16,22}$/;
export const DEV_COMMAND={name:'dev',description:'StaffOS developer tools (official hub only)',dm_permission:false,default_member_permissions:'8',options:[{type:1,name:'hub-setup',description:'Preview and provision the official StaffOS hub'},{type:1,name:'panel',description:'Post or relocate any official hub panel'},{type:1,name:'diagnostics',description:'View service readiness and diagnostic references'}]};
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
const reason='StaffOS official hub design and provisioning';
const ARCHIVE_NAME='✦  DISCUSSION ARCHIVE';
const assert=(x,m)=>{if(!x)throw Error(m);return x;};
const required=['ManageRoles','ManageChannels','ViewChannel','SendMessages','ReadMessageHistory','EmbedLinks','ManageMessages','ManageThreads','UseApplicationCommands','CreatePublicThreads','CreatePrivateThreads','SendMessagesInThreads'];
function bits(flags,names){return names.map(x=>flags[x]).filter(x=>typeof x==='bigint');}
export function hubOverwrites(guild,botId,roles,access,flags){
  const view=['ViewChannel','ReadMessageHistory'],chat=[...view,'SendMessages','UseApplicationCommands',...(access==='forum'?['SendMessagesInThreads','CreatePublicThreads']:[])];
  const noPost=['SendMessages','SendMessagesInThreads','CreatePublicThreads','CreatePrivateThreads'];
  const privateArea=['staff','dev','beta'].includes(access);
  const list=[{id:guild.id,allow:bits(flags,privateArea?[]:access==='read'?[...view,'UseApplicationCommands']:chat),deny:bits(flags,privateArea?['ViewChannel']:access==='read'?noPost:[])}];
  for(const {key} of HUB_ROLES){
    const id=roles[key];if(!id||(key==='tester'&&access!=='beta'))continue;
    const permitted=access==='dev'?key==='developer':access==='read'?['developer','admin'].includes(key):true;
    if(!permitted)continue;
    list.push({id,allow:bits(flags,[...chat,...(['developer','admin','mod'].includes(key)?['ManageMessages',...(access==='forum'?['ManageThreads']:[])]:[])]),deny:[]});
  }
  list.push({id:botId,type:1,allow:bits(flags,[...chat,'EmbedLinks','ManageMessages','ManageChannels',...(access==='forum'?['ManageThreads']:[])]),deny:[]});
  return list;
}
async function inventory(guild){
  const roles=await guild.roles.fetch(),channels=await guild.channels.fetch();
  return {roles,channels};
}
const stateOf=s=>s.hubProvision??{roles:{},categories:{},channels:{},messages:{},guideVersions:{}};
function inspect(guild,inv,state,types){
  const issues=[],newRoles=[],newCategories=[],newChannels=[],conversions=[];
  if(!guild.features?.includes('COMMUNITY'))issues.push('Enable Community in Discord Server Settings before creating forum channels.');
  const matches=(x,name,legacy)=>x===name||!!legacy&&x===legacy;
  for(const r of HUB_ROLES){
    const saved=inv.roles.get(state.roles?.[r.key]);
    if(saved&&(saved.managed||!saved.editable||saved.id===guild.id))issues.push('Cannot manage tracked role: '+r.name);
    if([...inv.roles.values()].some(x=>x.id!==saved?.id&&x.name===r.name))issues.push('Untracked role already named '+r.name+'; rename it before applying.');
    if(!saved)newRoles.push(r.name);
  }
  for(const cat of HUB_CATEGORIES){
    const parent=inv.channels.get(state.categories?.[cat.key]);
    if(parent&&(parent.type!==types.GuildCategory||parent.manageable===false))issues.push('Cannot manage tracked category: '+cat.name);
    if([...inv.channels.values()].some(x=>x?.type===types.GuildCategory&&x.id!==parent?.id&&matches(x.name,cat.name,cat.legacy)))issues.push('Untracked category matches '+cat.name+'; rename it before applying.');
    if(!parent)newCategories.push(cat.name);
    for(const ch of cat.channels){
      const saved=inv.channels.get(state.channels?.[ch.key]),forum=!!HUB_FORUMS[ch.key],want=forum?types.GuildForum:types.GuildText;
      if(saved&&(saved.manageable===false||(saved.type!==want&&!(forum&&saved.type===types.GuildText))))issues.push('Cannot manage tracked channel: #'+ch.name);
      if(saved&&forum&&saved.type===types.GuildText){conversions.push(ch.name);newChannels.push(ch.name);}
      if(parent&&[...inv.channels.values()].some(x=>x?.parentId===parent.id&&x.id!==saved?.id&&x.id!==state.forumArchives?.[ch.key]&&matches(x.name,ch.name,ch.legacy)))issues.push('Untracked channel matches #'+ch.name+' in '+cat.name+'; rename it before applying.');
      const archive=inv.channels.get(state.forumArchives?.[ch.key]);
      if(archive&&archive.manageable===false)issues.push('Cannot manage recorded archive for #'+ch.name);
      if(!saved)newChannels.push(ch.name);
    }
  }
  const needsArchive=conversions.length>0||Object.keys(state.forumArchives??{}).length>0;
  if(needsArchive){
    const archive=inv.channels.get(state.categories?.archives);
    if(archive&&(archive.type!==types.GuildCategory||archive.manageable===false))issues.push('Cannot manage the tracked discussion archive category.');
    if([...inv.channels.values()].some(x=>x?.type===types.GuildCategory&&x.id!==archive?.id&&x.name===ARCHIVE_NAME))issues.push('Untracked discussion archive category already exists; rename it before applying.');
    if(!archive)newCategories.push(ARCHIVE_NAME);
  }
  return {issues,newRoles,newCategories,newChannels,conversions,needsArchive};
}
const layout=HUB_CATEGORIES.map(c=>'**'+c.name+'**'+(c.access==='dev'?' · developers only':c.access==='staff'?' · staff only':'')+'\n'+c.channels.map(ch=>ch.name+(HUB_FORUMS[ch.key]?' (forum)':ch.access==='beta'?' (beta testers)':'')).join('  ·  ')).join('\n\n');

export function createHubTool({config,db,flags,types}){
  const previews=new Map(),panelPreviews=new Map();let running=false,lastStatus=null,lastHub=null;
  const authorize=i=>assert(canUseHub(config,i,flags),'This developer tool is restricted to the official StaffOS hub and authorized administrator/developer IDs.');
  const panelPayloads=(guild,s,me)=> {
    const p=guidePayloads({guildId:guild.id,channels:s.channels,botId:me.id,flags,avatar:me.user?.displayAvatarURL?.({size:128})});
    if(lastStatus)p.status=statusPayload(lastStatus.sample,lastStatus.history,p.status.components);
    return p;
  };
  const persistPanel=(guild,s)=>async(key,loc,fingerprint,move)=>{
    const update=h=>{(h.messages??={})[key]=loc.messageId;(h.panelLocations??={})[key]=loc;(h.guideVersions??={})[key]=fingerprint;if(move)(h.panelOverrides??={})[key]=loc.channelId;};
    await db.tx(guild.id,x=>update(x.hubProvision??={}));update(s);
  };
  const targetFor=async(guild,s,key)=>{
    const id=defaultDestination(s,key);
    let target=await guild.channels.fetch(id).catch(e=>{if([10003,10008].includes(Number(e.code)))return null;throw e;});
    if(!target&&s.channels[key]!==id){
      target=await guild.channels.fetch(s.channels[key]);
      await db.tx(guild.id,x=>{delete x.hubProvision.panelOverrides?.[key];});delete s.panelOverrides?.[key];
    }
    return assert(isPanelDestination(target,types)&&target,'Panel channel unavailable. Run /dev hub-setup.');
  };
  const publish=async({guild,s,key,target,me,move=false,force=false,editOnly=false})=>publishPanel({guild,botId:me.id,s,key,payload:panelPayloads(guild,s,me)[key],target,types,persist:persistPanel(guild,s),move,force,editOnly});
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
    return txt('StaffOS · Official hub designer','Review the official hub before applying the purple-accented layout, channel icons and branded navigation guides.\n\n'+layout,[
      {name:'New resources',value:counts},
      {name:'Permissions',value:'Welcome and updates are read-only. Community/support are public. Beta feedback is limited to testers and staff. Staff HQ and Development are private. No global staff permissions are granted or roles assigned.'},
      {name:'Upgrade existing hub',value:'Tracked channels and roles are refreshed. Suggestions, showcase and bug reports become forums; their old text channels remain as read-only archives. Existing panel locations and unrelated server resources are preserved.'},
      ...(plan.conversions.length?[{name:'Text channels to archive',value:plan.conversions.join(', ')}]:[]),
      {name:'Confirmation',value:'Review conflicts before applying; this preview expires in 5 minutes.'},
      ...(plan.issues.length?[{name:'Resolve before applying',value:plan.issues.join('\n')}]:[])
    ],[row({...primary('Apply hub design','hubapply',nonce),disabled:!!plan.issues.length},button('Refresh preview','hubpreview'))]);
  }
  async function apply(i,nonce){
    authorize(i);
    const p=previews.get(nonce);assert(p&&p.uid===i.user.id&&p.guildId===i.guild.id&&p.expires>=Date.now(),'Preview expired. Run /dev hub-setup again.');
    assert(!running,'Hub setup is already running. Wait for it to finish.');
    previews.delete(nonce);running=true;
    let made=0,repaired=0,posted=0,updated=0,styled=0;
    try{
      const {me,s,inv,plan}=await preflight(i);
      assert(!plan.issues.length,'Resolve these conflicts first: '+plan.issues.join('; '));
      const save=async(group,key,id)=>{(s[group]??={})[key]=id;await db.tx(i.guild.id,x=>{const h=x.hubProvision??={roles:{},categories:{},channels:{},messages:{},guideVersions:{}};(h[group]??={})[key]=id;});};
      for(const r of HUB_ROLES){
        const old=inv.roles.get(s.roles?.[r.key]);
        if(old){
          if(old.name!==r.name||Number(old.colors?.primaryColor??old.color)!==r.color){await old.edit({name:r.name,colors:{primaryColor:r.color},reason});styled++;}
          continue;
        }
        const role=await i.guild.roles.create({name:r.name,colors:{primaryColor:r.color},permissions:[],hoist:r.key!=='tester',mentionable:false,reason});
        await save('roles',r.key,role.id);made++;
      }
      const perms=access=>hubOverwrites(i.guild,me.id,s.roles,access,flags);
      let archiveCategory=null;
      if(plan.needsArchive){
        archiveCategory=inv.channels.get(s.categories?.archives);
        if(archiveCategory){await archiveCategory.edit({name:ARCHIVE_NAME,permissionOverwrites:perms('read'),reason});repaired++;}
        else{archiveCategory=await i.guild.channels.create({name:ARCHIVE_NAME,type:types.GuildCategory,permissionOverwrites:perms('read'),reason});await save('categories','archives',archiveCategory.id);made++;}
      }
      for(const c of HUB_CATEGORIES){
        let cat=inv.channels.get(s.categories?.[c.key]);
        if(cat){await cat.edit({name:c.name,permissionOverwrites:perms(c.access),reason});repaired++;}
        else{cat=await i.guild.channels.create({name:c.name,type:types.GuildCategory,permissionOverwrites:perms(c.access),reason});await save('categories',c.key,cat.id);made++;}
        for(const ch of c.channels){
          let channel=inv.channels.get(s.channels?.[ch.key]);
          const forum=HUB_FORUMS[ch.key],access=forum?'forum':ch.access;
          if(forum&&channel?.type===types.GuildText){
            await save('forumArchives',ch.key,channel.id);
            channel=null;
          }
          const opts={name:ch.name,topic:forum?forum.guidelines:ch.topic,rateLimitPerUser:ch.slow,permissionOverwrites:perms(access),reason,...(forum?{defaultForumLayout:forum.layout,defaultAutoArchiveDuration:10080,defaultThreadRateLimitPerUser:ch.slow}:{})};
          if(channel){
            if(channel.parentId!==cat.id)await channel.setParent(cat.id,{lockPermissions:false,reason});
            await channel.edit(opts);repaired++;
          }else{
            channel=await i.guild.channels.create({...opts,type:forum?types.GuildForum:types.GuildText,parent:cat.id,...(forum?{availableTags:forum.tags.map(name=>({name,moderated:['Under review','Planned','Released','Investigating','Fixed'].includes(name)}))}:{})});
            await save('channels',ch.key,channel.id);made++;
          }
          if(forum&&s.forumArchives?.[ch.key]){
            const archive=inv.channels.get(s.forumArchives[ch.key]);
            if(archive?.type===types.GuildText&&archive.id!==channel.id){
              await archive.edit({name:'archive-'+ch.key+'-'+archive.id.slice(-4),topic:'Read-only history. New discussions belong in <#'+channel.id+'>.',permissionOverwrites:perms('read'),rateLimitPerUser:0,reason});
              if(archiveCategory&&archive.parentId!==archiveCategory.id)await archive.setParent(archiveCategory.id,{lockPermissions:false,reason});
              repaired++;
              if(s.panelOverrides?.[ch.key]===archive.id){await db.tx(i.guild.id,x=>{delete x.hubProvision.panelOverrides[ch.key];});delete s.panelOverrides[ch.key];}
            }
          }
        }
      }
      for(const key of Object.keys(PANEL_LABELS)){
        const target=await targetFor(i.guild,s,key);
        const result=await publish({guild:i.guild,s,key,target,me});
        if(result.posted)posted++;if(result.updated)updated++;
      }
      lastHub=structuredClone(s);
      await db.tx(i.guild.id,x=>log(x,i.user.id,'Official hub provisioned',made+' created, '+repaired+' channels refreshed, '+styled+' roles restyled, '+posted+' guide messages created, '+updated+' guides updated'));
      return txt('StaffOS · Hub ready','Your official StaffOS hub design has been applied. Existing unrelated server content was preserved.',[
        {name:'Resources created',value:String(made),inline:true},{name:'Channels refreshed',value:String(repaired),inline:true},{name:'Roles restyled',value:String(styled),inline:true},
        {name:'Guides posted',value:String(posted),inline:true},{name:'Guides updated',value:String(updated),inline:true},
        {name:'Explore the hub',value:'<#'+s.channels.start+'> · <#'+s.channels.install+'> · <#'+s.channels.quickstart+'> · <#'+s.channels.help+'>'},
        {name:'Next steps',value:'Assign staff and beta roles manually. Check private channel visibility with a regular test member. Move the front-door categories above unrelated channels if needed. Run /setup separately to activate staff management.'}
      ],[row(button('View setup again','hubpreview'),button('Move a panel','hubpanels'))],0x54C7B5);
    }catch(e){
      throw Error('Hub setup stopped. '+made+' resources were created before the failure; saved resources can be resumed with /dev hub-setup. '+e.message);
    }finally{running=false;}
  }
  async function panelMenu(i){
    authorize(i);const s=stateOf(await db.read(i.guild.id));
    assert(s.channels?.start,'Run /dev hub-setup first.');
    return txt('StaffOS · Hub panels','Choose the panel to post or relocate. The original channel and its message history are not deleted.',[],[selector('Choose a panel','hubpanelpick',Object.entries(PANEL_LABELS).map(([value,label])=>({value,label,detail:s.panelLocations?.[value]?'Already published':'Ready to publish'})))]);
  }
  async function panelPick(i,key){
    authorize(i);assert(Object.hasOwn(PANEL_LABELS,key),'Unknown hub panel.');
    return txt('Move '+PANEL_LABELS[key],'Choose the destination in this server. Permissions in the destination will not be changed.',[],[entity(8,'Choose destination channel','hubpanelchannel',[key],1,key==='status'?[types.GuildText]:[types.GuildText,types.GuildForum]),row(button('Back','hubpanels'))]);
  }
  async function panelConfirm(i,key,channelId){
    authorize(i);assert(Object.hasOwn(PANEL_LABELS,key),'Unknown hub panel.');
    const target=await i.guild.channels.fetch(channelId);
    assert(isPanelDestination(target,types)&&target.id===channelId&&(!target.guildId||target.guildId===i.guild.id),'Choose a text channel or forum in this hub.');
    if(key==='status')assert(target.type===types.GuildText,'Status must be in a text channel.');
    if(key==='beta')assert(target.permissionsFor?.(i.guild.roles.everyone)?.has(flags.ViewChannel)===false,'Beta feedback must remain in a private channel.');
    const s=stateOf(await db.read(i.guild.id));assert(s.channels?.start,'Run /dev hub-setup first.');
    for(const [k,v] of panelPreviews)if(v.expires<Date.now())panelPreviews.delete(k);
    const nonce=randomBytes(12).toString('hex');panelPreviews.set(nonce,{uid:i.user.id,guildId:i.guild.id,key,channelId,expires:Date.now()+300000});
    return txt('Confirm panel destination','**'+PANEL_LABELS[key]+'** will be published in <#'+channelId+'>. If it moves, its old bot message is replaced with a relocation notice; human messages and forum replies stay intact. Future updates use this destination.',[],[row(primary('Post / move panel','hubpanelapply',nonce),button('Cancel','hubpanels'))]);
  }
  async function panelApply(i,nonce){
    authorize(i);const p=panelPreviews.get(nonce);
    assert(p&&p.uid===i.user.id&&p.guildId===i.guild.id&&p.expires>=Date.now(),'Panel preview expired. Run /dev panel again.');
    assert(!running,'Another hub operation is running. Try again shortly.');panelPreviews.delete(nonce);running=true;
    try{
      const s=stateOf(await db.read(i.guild.id)),me=await i.guild.members.fetchMe({force:true}),target=await i.guild.channels.fetch(p.channelId);
      assert(isPanelDestination(target,types)&&(!target.guildId||target.guildId===i.guild.id),'Destination no longer exists in this hub.');
      if(p.key==='beta')assert(target.permissionsFor?.(i.guild.roles.everyone)?.has(flags.ViewChannel)===false,'Beta feedback must remain private.');
      const result=await publish({guild:i.guild,s,key:p.key,target,me,move:true,force:true});
      lastHub=structuredClone(s);
      return txt('Panel published',PANEL_LABELS[p.key]+' is now in <#'+(result.location.threadId??result.location.channelId)+'>.'+(result.warning?'\n'+result.warning:''),[],[row(button('Move another panel','hubpanels'))],0x54C7B5);
    }finally{running=false;}
  }
  async function refreshStatus(guild,me,sample){
    if(!config||guild?.id!==config.guildId||running)return false;
    running=true;
    try{
      let s,history=null;
      try{
        const state=await db.read(guild.id);s=stateOf(state);
        if(!s.channels?.status)return false;
        sample={...sample,storage:true};
        history=recordHeartbeat(state.hubStatus,sample.at,sample.gateway&&sample.dashboard!=='unavailable');
        await db.tx(guild.id,x=>{x.hubStatus=history;});
      }catch(e){
        if(!lastHub)return false;
        sample={...sample,storage:false};s=structuredClone(lastHub);history=lastStatus?.history??null;
        lastStatus={sample,history};
        const loc=panelLocation(s,'status'),target=await guild.channels.fetch(loc.channelId);
        await publish({guild,s,key:'status',target,me,force:true,editOnly:true});return true;
      }
      lastStatus={sample,history};lastHub=structuredClone(s);
      const target=await targetFor(guild,s,'status');
      await publish({guild,s,key:'status',target,me,force:true});lastHub=structuredClone(s);
      return true;
    }finally{running=false;}
  }
  return {preview,apply,panelMenu,panelPick,panelConfirm,panelApply,refreshStatus};
}
