import { randomBytes,createHash } from 'node:crypto';
import { txt, row, primary, button } from './ui.mjs';
import { log } from './domain.mjs';
import { HUB_CATEGORIES,HUB_ROLES,HUB_BRAND_REVISION,HUB_GUIDE_LEGACY_TITLES,guidePayloads } from './hub-brand.mjs';
export { HUB_ROLES,HUB_CATEGORIES } from './hub-brand.mjs';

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
const reason='StaffOS official hub design and provisioning';
const assert=(x,m)=>{if(!x)throw Error(m);return x;};
const required=['ManageRoles','ManageChannels','ViewChannel','SendMessages','ReadMessageHistory','EmbedLinks','ManageMessages','UseApplicationCommands','CreatePublicThreads','CreatePrivateThreads','SendMessagesInThreads'];
function bits(flags,names){return names.map(x=>flags[x]).filter(x=>typeof x==='bigint');}
export function hubOverwrites(guild,botId,roles,access,flags){
  const view=['ViewChannel','ReadMessageHistory'],chat=[...view,'SendMessages','UseApplicationCommands'];
  const noPost=['SendMessages','SendMessagesInThreads','CreatePublicThreads','CreatePrivateThreads'];
  const privateArea=['staff','dev','beta'].includes(access);
  const list=[{id:guild.id,allow:bits(flags,privateArea?[]:access==='read'?[...view,'UseApplicationCommands']:chat),deny:bits(flags,privateArea?['ViewChannel']:access==='read'?noPost:[])}];
  for(const {key} of HUB_ROLES){
    const id=roles[key];if(!id||(key==='tester'&&access!=='beta'))continue;
    const permitted=access==='dev'?key==='developer':access==='read'?['developer','admin'].includes(key):true;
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
const stateOf=s=>s.hubProvision??{roles:{},categories:{},channels:{},messages:{},guideVersions:{}};
function inspect(guild,inv,state,types){
  const issues=[],newRoles=[],newCategories=[],newChannels=[];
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
      const saved=inv.channels.get(state.channels?.[ch.key]);
      if(saved&&(saved.type!==types.GuildText||saved.manageable===false))issues.push('Cannot manage tracked channel: #'+ch.name);
      if(parent&&[...inv.channels.values()].some(x=>x?.parentId===parent.id&&x.id!==saved?.id&&matches(x.name,ch.name,ch.legacy)))issues.push('Untracked channel matches #'+ch.name+' in '+cat.name+'; rename it before applying.');
      if(!saved)newChannels.push(ch.name);
    }
  }
  return {issues,newRoles,newCategories,newChannels};
}
const layout=HUB_CATEGORIES.map(c=>'**'+c.name+'**'+(c.access==='dev'?' · developers only':c.access==='staff'?' · staff only':'')+'\n'+c.channels.map(ch=>ch.name+(ch.access==='beta'?' (beta testers)':'')).join('  ·  ')).join('\n\n');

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
    return txt('StaffOS · Official hub designer','Review the official hub before applying the purple-accented layout, channel icons and branded navigation guides.\n\n'+layout,[
      {name:'New resources',value:counts},
      {name:'Permissions',value:'Welcome and updates are read-only. Community/support are public. Beta feedback is limited to testers and staff. Staff HQ and Development are private. No global staff permissions are granted or roles assigned.'},
      {name:'Upgrade existing hub',value:'Tracked roles retain their IDs and membership; their colors and tracked channel names, topics, categories, slowmode and permissions are refreshed. Existing bot guides are updated in place. Other server resources are not taken over or deleted.'},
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
      for(const c of HUB_CATEGORIES){
        let cat=inv.channels.get(s.categories?.[c.key]);
        if(cat){await cat.edit({name:c.name,permissionOverwrites:perms(c.access),reason});repaired++;}
        else{cat=await i.guild.channels.create({name:c.name,type:types.GuildCategory,permissionOverwrites:perms(c.access),reason});await save('categories',c.key,cat.id);made++;}
        for(const ch of c.channels){
          let channel=inv.channels.get(s.channels?.[ch.key]);
          if(channel){
            if(channel.parentId!==cat.id)await channel.setParent(cat.id,{lockPermissions:false,reason});
            await channel.edit({name:ch.name,topic:ch.topic,rateLimitPerUser:ch.slow,permissionOverwrites:perms(ch.access),reason});repaired++;
          }else{
            channel=await i.guild.channels.create({name:ch.name,type:types.GuildText,parent:cat.id,topic:ch.topic,rateLimitPerUser:ch.slow,permissionOverwrites:perms(ch.access),reason});
            await save('channels',ch.key,channel.id);made++;
          }
        }
      }
      const messages=guidePayloads({guildId:i.guild.id,channels:s.channels,botId:me.id,flags,avatar:me.user?.displayAvatarURL?.({size:128})});
      for(const [key,payload] of Object.entries(messages)){
        const ch=await i.guild.channels.fetch(s.channels[key]);
        const title=payload.embeds[0].title,fingerprint=createHash('sha256').update(HUB_BRAND_REVISION).update(JSON.stringify(payload)).digest('hex');
        const matches=m=>m?.author?.id===me.id&&[title,HUB_GUIDE_LEGACY_TITLES[key]].filter(Boolean).includes(m.embeds?.[0]?.title);
        let message=null;
        if(s.messages?.[key])try{const m=await ch.messages.fetch(s.messages[key]);if(matches(m))message=m;}catch(e){if(e.code!==10008)throw e;}
        if(!message)message=[...(await ch.messages.fetch({limit:50})).values()].find(matches)??null;
        if(message){
          if(s.messages?.[key]!==message.id||s.guideVersions?.[key]!==fingerprint){await message.edit(payload);updated++;}
        }else{message=await ch.send(payload);posted++;}
        if(s.messages?.[key]!==message.id)await save('messages',key,message.id);
        if(s.guideVersions?.[key]!==fingerprint)await save('guideVersions',key,fingerprint);
      }
      await db.tx(i.guild.id,x=>log(x,i.user.id,'Official hub provisioned',made+' created, '+repaired+' channels refreshed, '+styled+' roles restyled, '+posted+' guide messages created, '+updated+' guides updated'));
      return txt('StaffOS · Hub ready','Your official StaffOS hub design has been applied. Existing unrelated server content was preserved.',[
        {name:'Resources created',value:String(made),inline:true},{name:'Channels refreshed',value:String(repaired),inline:true},{name:'Roles restyled',value:String(styled),inline:true},
        {name:'Guides posted',value:String(posted),inline:true},{name:'Guides updated',value:String(updated),inline:true},
        {name:'Explore the hub',value:'<#'+s.channels.start+'> · <#'+s.channels.install+'> · <#'+s.channels.quickstart+'> · <#'+s.channels.help+'>'},
        {name:'Next steps',value:'Assign staff and beta roles manually. Check private channel visibility with a regular test member. Move the front-door categories above unrelated channels if needed. Run /setup separately to activate staff management.'}
      ],[row(button('View setup again','hubpreview'))],0x54C7B5);
    }catch(e){
      throw Error('Hub setup stopped. '+made+' resources were created before the failure; saved resources can be resumed with /dev hub-setup. '+e.message);
    }finally{running=false;}
  }
  return {preview,apply};
}
