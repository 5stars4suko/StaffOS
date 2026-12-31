import test from 'node:test';
import assert from 'node:assert/strict';
import {hubConfig,canUseHub,HUB_ROLES,HUB_CATEGORIES,createHubTool} from '../src/hub.mjs';
import {initial} from '../src/domain.mjs';
import {guidePayloads,HUB_GUIDE_LEGACY_TITLES,HUB_FORUMS} from '../src/hub-brand.mjs';
import {recordHeartbeat,heartbeatStats,statusPayload,STATUS_TITLE} from '../src/status.mjs';
import {PermissionFlagsBits as flags,ChannelType as types} from '../scripts/fake-discord.mjs';

const guildId='900000000000000000',dev='100000000000000001',other='100000000000000002',bot='999999999999999999';
const config=hubConfig({STAFFOS_HUB_GUILD_ID:guildId,STAFFOS_DEVELOPER_IDS:dev});
const interaction=(guild,user=dev,administrator=true)=>({guild,user:{id:user},inGuild:()=>true,memberPermissions:{has:()=>administrator}});
const nonce=p=>p.components[0].components[0].custom_id.split('|').at(-1);
function fixture(community=true){
  let state=initial(),counter=0;
  const roles=new Map(),channels=new Map(),threads=new Map();
  const newID=()=>String(300000000000000000n+BigInt(++counter));
  const me={id:bot,permissions:{has:()=>true}};
  function textChannel(data){
    const messages=new Map();
    const c={...data,id:newID(),guildId,parentId:data.parent,manageable:true,overwrites:data.permissionOverwrites??[],edit:async x=>{Object.assign(c,x);if(x.permissionOverwrites)c.overwrites=x.permissionOverwrites;return c;},setParent:async id=>{c.parentId=id;},permissionsFor:role=>({has:flag=>!(c.overwrites.find(x=>x.id===role.id)?.deny??[]).includes(flag)}),messages:{fetch:async q=>{if(typeof q!=='string')return messages;const msg=messages.get(q);if(!msg)throw Object.assign(Error('Unknown message'),{code:10008});return msg;}},send:async payload=>{const msg={...payload,id:newID(),author:{id:bot},edit:async x=>Object.assign(msg,x)};messages.set(msg.id,msg);return msg;},sent:messages};
    return c;
  }
  const guild={id:guildId,features:community?['COMMUNITY']:[],ownerId:other,members:{fetchMe:async()=>me},roles:{everyone:{id:guildId},cache:roles,fetch:async()=>roles,create:async data=>{const r={...data,id:newID(),editable:true,managed:false,edit:async x=>Object.assign(r,x)};roles.set(r.id,r);return r;}},channels:{cache:channels,fetch:async id=>id?channels.get(id)??threads.get(id)??null:channels,create:async data=>{
    const c=textChannel(data);channels.set(c.id,c);
    if(data.type===types.GuildForum){
      delete c.send;delete c.messages;
      const forumThreads=new Map();
      c.threads={fetchActive:async()=>({threads:forumThreads}),create:async opts=>{
        const t=textChannel({name:opts.name,type:types.PublicThread,parent:c.id});const starter=await t.send(opts.message);t.fetchStarterMessage=async()=>starter;forumThreads.set(t.id,t);threads.set(t.id,t);return t;
      }};
    }
    return c;
  }}};
  const db={read:async()=>structuredClone(state),tx:async(_id,fn)=>{const s=structuredClone(state),r=await fn(s);state=s;return r;}};
  const tool=createHubTool({config,db,flags,types});
  const apply=async()=>{const i=interaction(guild);return tool.apply(i,nonce(await tool.preview(i)));};
  const getMessage=(h,k)=>{const loc=h.panelLocations[k];return (loc.threadId?threads.get(loc.threadId):channels.get(loc.channelId)).sent.get(loc.messageId);};
  return {guild,roles,channels,threads,db,tool,me,apply,getMessage};
}
test('hub authorization is fail-closed, guild-bound, user-allowlisted and admin gated',()=>{
  assert.equal(hubConfig({}),null);
  assert.throws(()=>hubConfig({STAFFOS_HUB_GUILD_ID:guildId}),/Set STAFFOS/);
  assert(canUseHub(config,interaction({id:guildId,ownerId:other}),flags));
  assert(!canUseHub(config,interaction({id:guildId,ownerId:other},other),flags));
  assert(!canUseHub(config,interaction({id:guildId,ownerId:other},dev,false),flags));
  assert(!canUseHub(config,interaction({id:'999990000000000000',ownerId:dev}),flags));
  assert(!canUseHub(null,interaction({id:guildId,ownerId:dev}),flags));
});
test('Community is required before setup and no changes are made on failure',async()=>{
  const f=fixture(false),i=interaction(f.guild),p=await f.tool.preview(i);
  assert(p.components[0].components[0].disabled);assert(p.embeds[0].fields.some(x=>x.value.includes('Enable Community')));
  await assert.rejects(f.tool.apply(i,nonce(p)),/Community/);
  assert.equal(f.roles.size,0);assert.equal(f.channels.size,0);
});
test('hub confirmation, native forums, privacy and harmless repeated setup',async()=>{
  const f=fixture(),{guild,roles,channels,db,tool,threads}=f,i=interaction(guild);
  const untouched={id:'777777777777777777',name:'Existing General',type:0};channels.set(untouched.id,untouched);
  await assert.rejects(tool.preview(interaction(guild,other)),/restricted/);
  const pre=await tool.preview(i);assert.equal(roles.size,0);assert.equal(channels.size,1);
  await assert.rejects(tool.apply(i,'forged'),/expired/);
  await assert.rejects(tool.apply(interaction(guild,other),nonce(pre)),/restricted/);
  assert((await tool.apply(i,nonce(pre))).embeds[0].title.includes('Hub ready'));
  const h=(await db.read(guildId)).hubProvision,n=HUB_CATEGORIES.flatMap(x=>x.channels).length;
  assert.equal(roles.size,HUB_ROLES.length);assert.equal(channels.size,1+HUB_CATEGORIES.length+n);
  const overwrite=(k,id)=>channels.get(h.channels[k]).overwrites.find(x=>x.id===id);
  assert(overwrite('devchat',guildId).deny.includes(flags.ViewChannel));assert(!overwrite('devchat',h.roles.admin));
  assert(overwrite('beta',guildId).deny.includes(flags.ViewChannel));assert(overwrite('beta',h.roles.tester).allow.includes(flags.ViewChannel));
  assert(overwrite('announcements',guildId).deny.includes(flags.SendMessages));assert.equal(channels.get(untouched.id),untouched);
  for(const key of Object.keys(HUB_FORUMS)){
    const ch=channels.get(h.channels[key]);assert.equal(ch.type,types.GuildForum);assert(ch.availableTags.length>=5);assert(ch.topic.includes('post'));assert(h.panelLocations[key].threadId);assert(overwrite(key,guildId).allow.includes(flags.SendMessagesInThreads));
  }
  assert.equal(channels.get(h.channels.showcase).defaultForumLayout,2);assert.equal(threads.size,3);assert.equal(Object.keys(h.messages).length,13);
  await assert.rejects(tool.apply(i,nonce(pre)),/expired/);
  await f.apply();assert.deepEqual((await db.read(guildId)).hubProvision,h);assert.equal(threads.size,3);
});
test('untracked name collisions including legacy categories block all provisioning',async()=>{
  const f=fixture(),i=interaction(f.guild);
  f.roles.set('123456789012345678',{id:'123456789012345678',name:HUB_ROLES[0].name,editable:true});
  await f.guild.channels.create({name:'START HERE',type:types.GuildCategory,permissionOverwrites:[]});
  const p=await f.tool.preview(i);assert(p.components[0].components[0].disabled);
  await assert.rejects(f.tool.apply(i,nonce(p)),/conflicts/);assert.equal(f.roles.size,1);assert.equal(f.channels.size,1);
});
test('v1.2.1 migration preserves old forum conversations as read-only archives and updates other guides',async()=>{
  const f=fixture(),{guild,roles,channels,db}=f;
  const legacy={roles:{},categories:{},channels:{},messages:{}};
  for(const r of HUB_ROLES){const x=await guild.roles.create({name:r.name,colors:{primaryColor:0x123456},permissions:[]});legacy.roles[r.key]=x.id;}
  for(const c of HUB_CATEGORIES){
    const parent=await guild.channels.create({name:c.name,type:types.GuildCategory,permissionOverwrites:[]});legacy.categories[c.key]=parent.id;
    for(const ch of c.channels){const x=await guild.channels.create({name:ch.name,type:types.GuildText,parent:parent.id,topic:'Old topic',permissionOverwrites:[]});legacy.channels[ch.key]=x.id;}
  }
  const guides=guidePayloads({guildId,channels:legacy.channels,botId:bot,flags});
  for(const key of Object.keys(guides)){
    const title=key==='status'?'Service updates':guides[key].embeds[0].title;
    legacy.messages[key]=(await channels.get(legacy.channels[key]).send({embeds:[{title,description:'old guide'}]})).id;
  }
  const historic=await channels.get(legacy.channels.bugs).send({content:'Existing bug report'});
  await db.tx(guildId,s=>{s.hubProvision=structuredClone(legacy);});await f.apply();
  const h=(await db.read(guildId)).hubProvision;
  for(const [key,id] of Object.entries(legacy.roles))assert.equal(h.roles[key],id);
  for(const [key,id] of Object.entries(legacy.categories))assert.equal(h.categories[key],id);
  for(const [key,id] of Object.entries(legacy.channels)){
    if(HUB_FORUMS[key]){
      assert.notEqual(h.channels[key],id);assert.equal(h.forumArchives[key],id);
      assert.equal(channels.get(id).type,types.GuildText);assert(channels.get(id).name.startsWith('archive-'));
      assert.equal(channels.get(id).parentId,h.categories.archives);
      assert(channels.get(id).overwrites.find(x=>x.id===guildId).deny.includes(flags.SendMessages));
    }else assert.equal(h.channels[key],id);
  }
  assert.equal(channels.get(legacy.channels.bugs).sent.get(historic.id).content,historic.content);
  assert.equal(h.messages.start,legacy.messages.start);assert.equal(h.messages.status,legacy.messages.status);
  const w=f.getMessage(h,'start'),invite=new URL(w.components[0].components.find(x=>x.label==='Add StaffOS').url);
  assert.equal(invite.searchParams.get('client_id'),bot);assert.equal(BigInt(invite.searchParams.get('permissions'))&flags.Administrator,0n);
  await f.apply();assert.deepEqual((await db.read(guildId)).hubProvision,h);
});
test('developer can relocate any panel, status follows destination, stale and forged confirmation rejected',async()=>{
  const f=fixture(),{guild,db,tool,me}=f,i=interaction(guild);await f.apply();
  const h=(await db.read(guildId)).hubProvision;
  await assert.rejects(tool.panelMenu(interaction(guild,other)),/restricted/);
  assert.equal((await tool.panelMenu(i)).components[0].components[0].options.length,13);
  const dest=await guild.channels.create({name:'custom-status',type:types.GuildText,permissionOverwrites:[]});
  await assert.rejects(tool.panelConfirm(i,'status',h.channels.bugs),/text channel/);
  await assert.rejects(tool.panelConfirm(i,'beta',dest.id),/private/);
  const p=await tool.panelConfirm(i,'status',dest.id);await assert.rejects(tool.panelApply(i,'fake'),/expired/);
  await tool.panelApply(i,nonce(p));
  const moved=(await db.read(guildId)).hubProvision;assert.equal(moved.panelOverrides.status,dest.id);assert.equal(moved.panelLocations.status.channelId,dest.id);
  assert.equal(f.getMessage(h,'status').embeds[0].title,'Panel relocated');
  const at=Date.now(),sample={at,gateway:true,ping:42,uptime:670,dashboard:'disabled'};
  await tool.refreshStatus(guild,me,sample);const first=(await db.read(guildId)).hubProvision;
  assert.equal(first.messages.status,moved.messages.status);assert.equal(f.getMessage(first,'status').embeds[0].title,STATUS_TITLE);
  assert(f.getMessage(first,'status').embeds[0].fields.some(x=>x.value==='42 ms'));
  await tool.refreshStatus(guild,me,{...sample,at:at+120000,gateway:false});
  assert(f.getMessage(first,'status').embeds[0].description.includes('Degraded'));assert.equal(dest.sent.size,1);
  await f.apply();assert.equal((await db.read(guildId)).hubProvision.panelLocations.status.channelId,dest.id);
  const forum=h.channels.showcase;
  const move=await tool.panelConfirm(i,'quickstart',forum);await tool.panelApply(i,nonce(move));
  const latest=(await db.read(guildId)).hubProvision;assert(latest.panelLocations.quickstart.threadId);assert.equal(latest.panelOverrides.quickstart,forum);
});
test('heartbeat stats detect gaps, cap at 24h, and never claim offline while stale',()=>{
  const at=Date.UTC(2026,11,30),a=recordHeartbeat(null,at,true),b=recordHeartbeat(a,at+120000,true),stats=heartbeatStats(b,at+120000);
  assert.deepEqual(stats,{good:2,total:3,observed:2,missing:1,percent:'66.67'});
  const c=recordHeartbeat(b,at+86400000,false);assert.equal(heartbeatStats(c,at+86400000).total,1440);
  const p=statusPayload({at,gateway:false,storage:true,ping:-1,uptime:120,dashboard:'disabled'},a);
  assert(p.embeds[0].description.includes('Degraded'));assert(p.embeds[0].fields.some(f=>f.value.includes('unknown, not confirmed online')));
});
