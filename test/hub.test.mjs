import test from 'node:test';
import assert from 'node:assert/strict';
import {hubConfig,canUseHub,HUB_ROLES,HUB_CATEGORIES,createHubTool,hubOverwrites} from '../src/hub.mjs';
import {initial} from '../src/domain.mjs';
import {guidePayloads,HUB_GUIDE_LEGACY_TITLES,botInvite} from '../src/hub-brand.mjs';
import {PermissionFlagsBits as flags,ChannelType as types} from '../scripts/fake-discord.mjs';

const guildId='900000000000000000',dev='100000000000000001',other='100000000000000002',bot='999999999999999999';
const config=hubConfig({STAFFOS_HUB_GUILD_ID:guildId,STAFFOS_DEVELOPER_IDS:dev});
const interaction=(guild,user=dev,administrator=true)=>({guild,user:{id:user},inGuild:()=>true,memberPermissions:{has:()=>administrator}});
function fixture(){
  let state=initial(),counter=0;
  const roles=new Map(),channels=new Map();
  const newID=()=>String(300000000000000000n+BigInt(++counter));
  const guild={id:guildId,ownerId:other,members:{fetchMe:async()=>({id:bot,permissions:{has:()=>true}})},roles:{cache:roles,fetch:async()=>roles,create:async data=>{const r={...data,id:newID(),editable:true,managed:false,edit:async x=>Object.assign(r,x)};roles.set(r.id,r);return r;}},channels:{cache:channels,fetch:async id=>id?channels.get(id):channels,create:async data=>{
    const messages=new Map(),c={...data,id:newID(),parentId:data.parent,manageable:true,permissionOverwrites:{set:async v=>{c.overwrites=v;}},overwrites:data.permissionOverwrites,edit:async x=>{Object.assign(c,x);if(x.permissionOverwrites)c.overwrites=x.permissionOverwrites;return c;},setParent:async id=>{c.parentId=id;},messages:{fetch:async q=>{if(typeof q!=='string')return messages;const msg=messages.get(q);if(!msg)throw Object.assign(Error('Unknown message'),{code:10008});return msg;}},send:async payload=>{const msg={...payload,id:newID(),author:{id:bot},edit:async x=>Object.assign(msg,x)};messages.set(msg.id,msg);return msg;},sent:messages};channels.set(c.id,c);return c;}}};
  const db={read:async()=>structuredClone(state),tx:async(_id,fn)=>{const s=structuredClone(state),r=await fn(s);state=s;return r;}};
  const tool=createHubTool({config,db,flags,types});
  return {guild,roles,channels,db,tool};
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
test('hub confirmation, private overwrites, harmless repeated setup and unrelated resources',async()=>{
  const {guild,roles,channels,db,tool}=fixture(),i=interaction(guild);
  const untouched={id:'777777777777777777',name:'Existing General',type:0};channels.set(untouched.id,untouched);
  await assert.rejects(tool.preview(interaction(guild,other)),/restricted/);
  const pre=await tool.preview(i);
  assert.equal(roles.size,0);assert.equal(channels.size,1);
  const nonce=pre.components[0].components[0].custom_id.split('|').at(-1);
  await assert.rejects(tool.apply(i,'forged'),/expired/);
  await assert.rejects(tool.apply(interaction(guild,other),nonce),/restricted/);
  const done=await tool.apply(i,nonce);assert(done.embeds[0].title.includes('Hub ready'));
  const s=await db.read(guildId),h=s.hubProvision,n=HUB_CATEGORIES.flatMap(x=>x.channels).length;
  assert.equal(roles.size,HUB_ROLES.length);assert.equal(channels.size,1+HUB_CATEGORIES.length+n);
  assert(roles.get(h.roles.developer).permissions.length===0);
  const overwrite=(k,id)=>channels.get(h.channels[k]).overwrites.find(x=>x.id===id);
  assert(overwrite('devchat',guildId).deny.includes(flags.ViewChannel));
  assert(!overwrite('devchat',h.roles.admin));assert(!overwrite('devchat',h.roles.support));assert(overwrite('devchat',h.roles.developer).allow.includes(flags.ViewChannel));
  assert(overwrite('staffchat',guildId).deny.includes(flags.ViewChannel));assert(overwrite('staffchat',h.roles.support).allow.includes(flags.ViewChannel));
  assert(overwrite('announcements',guildId).deny.includes(flags.SendMessages));assert(overwrite('announcements',h.roles.admin).allow.includes(flags.SendMessages));
  assert(!overwrite('announcements',h.roles.mod));assert(overwrite('general',guildId).allow.includes(flags.SendMessages));
  assert.equal(channels.get(untouched.id),untouched);
  assert.equal(Object.keys(h.messages).length,13);
  assert(overwrite('beta',guildId).deny.includes(flags.ViewChannel));assert(overwrite('beta',h.roles.tester).allow.includes(flags.ViewChannel));assert(!overwrite('staffchat',h.roles.tester));
  await assert.rejects(tool.apply(i,nonce),/expired/);
  const p2=await tool.preview(i);await tool.apply(i,p2.components[0].components[0].custom_id.split('|').at(-1));
  const h2=(await db.read(guildId)).hubProvision;
  assert.deepEqual(h2,h);assert.equal(roles.size,HUB_ROLES.length);assert.equal(channels.size,1+HUB_CATEGORIES.length+n);
  assert.equal([...channels.values()].reduce((sum,ch)=>sum+(ch.sent?.size??0),0),13);
});
test('untracked name collisions block all provisioning until resolved',async()=>{
  const {guild,roles,channels,tool}=fixture(),i=interaction(guild);
  const existing={id:'123456789012345678',name:HUB_ROLES[0].name,editable:true};roles.set(existing.id,existing);
  const p=await tool.preview(i);assert(p.components[0].components[0].disabled);
  await assert.rejects(tool.apply(i,p.components[0].components[0].custom_id.split('|').at(-1)),/conflicts/);
  assert.equal(roles.size,1);assert.equal(channels.size,0);
});

test('v1.2.0 hub upgrades in place with new style, guides and actual navigation buttons',async()=>{
  const {guild,roles,channels,db,tool}=fixture(),i=interaction(guild);
  const legacy={roles:{},categories:{},channels:{},messages:{}};
  for(const r of HUB_ROLES){
    const x=await guild.roles.create({name:r.name,colors:{primaryColor:0x123456},permissions:[]});legacy.roles[r.key]=x.id;
  }
  for(const c of HUB_CATEGORIES){
    const parent=await guild.channels.create({name:c.legacy,type:types.GuildCategory,permissionOverwrites:[]});legacy.categories[c.key]=parent.id;
  }
  for(const c of HUB_CATEGORIES)for(const ch of c.channels.filter(x=>x.legacy)){
    const parent=ch.key==='announcements'?legacy.categories.welcome:legacy.categories[c.key];
    const channel=await guild.channels.create({name:ch.legacy,type:types.GuildText,parent,topic:'Old topic',permissionOverwrites:[]});
    legacy.channels[ch.key]=channel.id;
    if(HUB_GUIDE_LEGACY_TITLES[ch.key]){
      const msg=await channel.send({embeds:[{title:HUB_GUIDE_LEGACY_TITLES[ch.key],description:'Legacy description'}]});
      legacy.messages[ch.key]=msg.id;
    }
  }
  const historic=await channels.get(legacy.channels.general).send({content:'An existing conversation'});
  await db.tx(guildId,s=>{s.hubProvision=structuredClone(legacy);});
  const pre=await tool.preview(i);assert(!pre.components[0].components[0].disabled);
  assert(pre.embeds[0].fields.some(f=>f.name==='New resources'&&f.value==='0 roles, 0 categories, 4 channels'));
  await tool.apply(i,pre.components[0].components[0].custom_id.split('|').at(-1));
  const h=(await db.read(guildId)).hubProvision;
  for(const [key,id] of Object.entries(legacy.roles))assert.equal(h.roles[key],id);
  for(const [key,id] of Object.entries(legacy.categories))assert.equal(h.categories[key],id);
  for(const [key,id] of Object.entries(legacy.channels))assert.equal(h.channels[key],id);
  for(const [key,id] of Object.entries(legacy.messages))assert.equal(h.messages[key],id);
  assert.equal(channels.get(h.channels.announcements).parentId,h.categories.updates);
  assert.equal(channels.get(h.channels.start).name,'👋・welcome');
  assert.equal(channels.get(h.channels.bugs).rateLimitPerUser,10);
  assert.equal(roles.get(h.roles.admin).colors.primaryColor,HUB_ROLES.find(r=>r.key==='admin').color);
  assert.equal(channels.get(h.channels.general).sent.get(historic.id).content,historic.content);
  const welcome=channels.get(h.channels.start).sent.get(h.messages.start);
  assert(!welcome.embeds[0].description.includes('Legacy'));
  assert(welcome.components[0].components.some(x=>x.url==='https://discord.com/channels/'+guildId+'/'+h.channels.quickstart));
  const invite=new URL(welcome.components[0].components.find(x=>x.label==='Add StaffOS').url);
  assert.equal(invite.searchParams.get('client_id'),bot);
  assert.equal(BigInt(invite.searchParams.get('permissions'))&flags.Administrator,0n);
  for(const ch of Object.values(guidePayloads({guildId,channels:h.channels,botId:bot,flags}))){
    const all=[ch.embeds[0].title,ch.embeds[0].description,...ch.embeds[0].fields.flatMap(x=>[x.name,x.value])].join('');
    assert(all.length<6000);assert(ch.components.length<=5);
    for(const b of ch.components.flatMap(x=>x.components)){assert(b.style===5);assert(b.url.startsWith('https://discord.com/'));}
  }
  const again=await tool.preview(i);await tool.apply(i,again.components[0].components[0].custom_id.split('|').at(-1));
  assert.deepEqual((await db.read(guildId)).hubProvision,h);
  assert.equal(channels.get(h.channels.start).sent.size,1);
});
test('old untracked category is not taken over by the redesigned hub',async()=>{
  const {guild,channels,tool}=fixture(),i=interaction(guild);
  await guild.channels.create({name:'START HERE',type:types.GuildCategory,permissionOverwrites:[]});
  const p=await tool.preview(i);assert(p.components[0].components[0].disabled);
  await assert.rejects(tool.apply(i,p.components[0].components[0].custom_id.split('|').at(-1)),/conflicts/);
  assert.equal(channels.size,1);
});
