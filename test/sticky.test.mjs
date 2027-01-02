import test from 'node:test';
import assert from 'node:assert/strict';
import { createStickyService, STICKY_COOLDOWN_MS, STICKY_COMMAND } from '../src/sticky.mjs';
import { initial } from '../src/domain.mjs';
import { hydrateState } from '../src/migration.mjs';
import { PermissionFlagsBits as flags } from '../scripts/fake-discord.mjs';
const owner='100000000000000001',bot='999999999999999999',member='100000000000000002';
function fixture(){
 let ms=1700000000000,n=0,sequence=0;const rows=new Map(),timers=new Map(),errors=[],posts=[],deletes=[];
 const db={async read(g){return structuredClone(rows.get(g)??initial());},async tx(g,fn){const s=await db.read(g),result=await fn(s);rows.set(g,structuredClone(s));return result;}};
 function guild(id){
  const g={id,ownerId:owner,channels:{cache:new Map()},members:{fetchMe:async()=>({id:bot})}};
  g.channels.fetch=async id=>{if(!g.channels.cache.has(id))throw Object.assign(Error('Unknown channel'),{code:10003});return g.channels.cache.get(id);};
  return g;
 }
 function channel(g,id='channel',type=0){
  const messages=new Map();const ch={id,guildId:g.id,guild:g,type,lastMessageId:null,permit:true,failDelete:false,failSend:false,permissionsFor:()=>({has:()=>ch.permit}),messages:{fetch:async id=>{if(!messages.has(id))throw Object.assign(Error('Unknown message'),{code:10008});return messages.get(id);}}};
  function push(author,content){
   const id=String(++sequence),m={id,author:{id:author,bot:author===bot},channelId:ch.id,guild:g,content,delete:async()=>{if(ch.failDelete)throw Error('delete blocked');deletes.push(id);messages.delete(id);}};
   messages.set(id,m);ch.lastMessageId=id;return m;
  }
  ch.send=async options=>{if(ch.failSend)throw Error('send blocked');posts.push(options);return push(bot,options.content);};
  ch.memberPost=()=>push(member,'hello');
  g.channels.cache.set(id,ch);return ch;
 }
 const opts={db,flags,botId:()=>bot,clock:()=>ms,schedule:(fn,delay)=>{const id=++n;timers.set(id,{fn,at:ms+delay});return id;},cancel:id=>timers.delete(id),onError:e=>errors.push(e.message)};
 async function advance(delta){ms+=delta;for(const [id,t] of [...timers])if(t.at<=ms){timers.delete(id);await t.fn();}}
 return {db,rows,guild,channel,opts,advance,timers,errors,posts,deletes};
}
test('sticky command is guild-only, supports set/remove/status and safely migrates legacy state',()=>{
 assert.equal(STICKY_COMMAND.dm_permission,false);assert.deepEqual(STICKY_COMMAND.options.map(o=>o.name),['set','remove','status']);
 const legacy=initial();delete legacy.stickies;legacy.staff.keep={notes:[],history:[],strikes:[],evaluations:[],training:{}};
 assert.deepEqual(hydrateState(legacy).stickies,{});assert(legacy.staff.keep);
});
test('owner sets a sticky in a selected channel; permissions, invalid inputs and cross-guild targets are rejected',async()=>{
 const f=fixture(),g=f.guild('a'),ch=f.channel(g),service=createStickyService(f.opts),other=f.guild('b');
 await assert.rejects(()=>service.set(g,member,ch.id,'no'),/server owner/);
 await assert.rejects(()=>service.set(g,owner,ch.id,' '),/characters/);
 await assert.rejects(()=>service.set(g,owner,ch.id,'x'.repeat(2001)),/characters/);
 await assert.rejects(()=>service.set(other,owner,ch.id,'bad'),/Unknown channel/);
 ch.permit=false;await assert.rejects(()=>service.set(g,owner,ch.id,'bad'),/View Channel/);ch.permit=true;
 const result=await service.set(g,owner,ch.id,'**Rules**\n@everyone');assert(result.messageId);
 assert.equal(f.posts.length,1);assert.deepEqual(f.posts[0].allowedMentions,{parse:[],repliedUser:false});assert.equal(f.posts[0].content,'**Rules**\n@everyone');
 assert.equal((await service.status(g,owner)).length,1);await assert.rejects(()=>service.status(g,member),/server owner/);
 await service.stop();
});
test('activity coalesces into a single repost after cooldown; only the previous bot message is deleted',async()=>{
 const f=fixture(),g=f.guild('a'),ch=f.channel(g),unconfigured=f.channel(g,'other'),service=createStickyService(f.opts);
 const first=await service.set(g,owner,ch.id,'Sticky');
 service.observe({...ch.memberPost(),author:{id:bot,bot:true}});
 service.observe(unconfigured.memberPost());assert.equal(f.timers.size,0);
 const userMessage=ch.memberPost();service.observe(userMessage);service.observe(ch.memberPost());assert.equal(f.timers.size,1);
 await f.advance(STICKY_COOLDOWN_MS-1);assert.equal(f.posts.length,1);
 await f.advance(1);assert.equal(f.posts.length,2);assert.deepEqual(f.deletes,[first.messageId]);assert(await ch.messages.fetch(userMessage.id));
 assert.equal((await service.status(g,owner))[0].messageId,ch.lastMessageId);await service.stop();
});
test('replace and remove persist; restart restores settings without sending a duplicate',async()=>{
 const f=fixture(),g=f.guild('a'),ch=f.channel(g),service=createStickyService(f.opts);
 const a=await service.set(g,owner,ch.id,'First');const b=await service.set(g,owner,ch.id,'Second');
 assert.equal(f.posts.length,2);assert.deepEqual(f.deletes,[a.messageId]);await service.stop();
 const restored=createStickyService(f.opts);await restored.restoreGuild(g);assert.equal(f.posts.length,2);
 restored.observe(ch.memberPost());await f.advance(STICKY_COOLDOWN_MS);assert.equal(f.posts.at(-1).content,'Second');
 assert.notEqual((await restored.status(g,owner))[0].messageId,b.messageId);
 await assert.rejects(()=>restored.remove(g,member,ch.id),/server owner/);
 const result=await restored.remove(g,owner,ch.id);assert.equal(result.removed,true);assert.equal((await f.db.read(g.id)).stickies[ch.id],undefined);
 restored.observe(ch.memberPost());await f.advance(STICKY_COOLDOWN_MS);assert.equal(f.posts.length,3);await restored.stop();
});
test('failed replacement rolls back state; cleanup failures do not create an unbounded duplicate chain',async()=>{
 const f=fixture(),g=f.guild('a'),ch=f.channel(g),service=createStickyService(f.opts);
 const first=await service.set(g,owner,ch.id,'Sticky');ch.failSend=true;service.observe(ch.memberPost());await f.advance(STICKY_COOLDOWN_MS);
 assert.equal((await service.status(g,owner))[0].messageId,first.messageId);ch.failSend=false;ch.failDelete=true;
 service.observe(ch.memberPost());await f.advance(STICKY_COOLDOWN_MS);assert.equal(f.posts.length,2);
 assert.equal((await service.status(g,owner))[0].cleanupPending,true);
 service.observe(ch.memberPost());await f.advance(STICKY_COOLDOWN_MS);assert.equal(f.posts.length,2,'failed cleanup blocks additional duplicates');
 ch.failDelete=false;service.observe(ch.memberPost());await f.advance(STICKY_COOLDOWN_MS);assert.equal(f.posts.length,3);
 assert.equal((await service.status(g,owner))[0].cleanupPending,false);await service.stop();
});
test('deletion checks bot identity; mismatched legacy IDs cannot delete member messages',async()=>{
 const f=fixture(),g=f.guild('a'),ch=f.channel(g),human=ch.memberPost();
 await f.db.tx(g.id,s=>{s.stickies[ch.id]={revision:'legacy',content:'sticky',messageId:human.id,lastPostedAt:0,retired:[]};});
 const service=createStickyService(f.opts);
 await service.remove(g,owner,ch.id);assert.equal(f.deletes.length,0);assert(await ch.messages.fetch(human.id));await service.stop();
});
test('each guild is isolated; deleted channels are cleaned up and pending timers cancelled',async()=>{
 const f=fixture(),a=f.guild('a'),b=f.guild('b'),ch=f.channel(a),other=f.channel(b),service=createStickyService(f.opts);
 await service.set(a,owner,ch.id,'A');await service.set(b,owner,other.id,'B');
 service.observe(ch.memberPost());assert.equal(f.timers.size,1);
 await service.channelDeleted(ch);assert.equal(f.timers.size,0);assert.equal((await service.status(a,owner)).length,0);assert.equal((await service.status(b,owner)).length,1);
 await service.stop();
});
