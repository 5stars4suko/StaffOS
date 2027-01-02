import { randomUUID } from 'node:crypto';
import { log } from './domain.mjs';

export const STICKY_LIMIT=25;
export const STICKY_COOLDOWN_MS=15000;
export const STICKY_COMMAND={
 name:'sticky',description:'Keep a message at the bottom of a channel',dm_permission:false,
 options:[
  {type:1,name:'set',description:'Create or replace a sticky message',options:[{type:7,name:'channel',description:'Text or announcement channel',required:true,channel_types:[0,5]},{type:3,name:'message',description:'Message to repost (Markdown supported)',required:true,min_length:1,max_length:2000}]},
  {type:1,name:'remove',description:'Disable a channel sticky and remove its last message',options:[{type:7,name:'channel',description:'Channel with a sticky',required:true,channel_types:[0,5]}]},
  {type:1,name:'status',description:'List configured sticky messages'}
 ]
};
const key=(g,c)=>g+':'+c;
const missing=e=>Number(e?.code)===10008;
const missingChannel=e=>Number(e?.code)===10003;
const records=s=>s.stickies??{};

const contentOf=input=>{const content=String(input??'').trim();if(!content||content.length>2000)throw Error('Enter a sticky message between 1 and 2,000 characters.');return content;};
const retiredOf=r=>Array.isArray(r?.retired)?r.retired:[];

/**
 * One sticky per channel. The persisted message ID is the only message we
 * may remove; verify author and channel before deletion. No message content
 * is read from incoming events. GuildMessages intent is enough.
 */
export function createStickyService({db,flags,botId,authorize=async(g,u)=>g?.ownerId===u,clock=Date.now,schedule=setTimeout,cancel=clearTimeout,onError=()=>{}}){
 const entries=new Map(),timers=new Map(),jobs=new Map(),loaded=new Set(),loading=new Map();
 let closed=false;
 async function requireConfig(guild,actor){if(!await authorize(guild,actor))throw Error('Only the Discord server owner or a verified StaffOS developer can configure sticky messages.');}
 function cancelTimer(k){if(timers.has(k)){cancel(timers.get(k));timers.delete(k);}}
 function work(k,fn){
  if(closed)return Promise.reject(Error('StaffOS is shutting down.'));
  const run=(jobs.get(k)??Promise.resolve()).catch(()=>{}).then(fn);
  jobs.set(k,run);return run.finally(()=>{if(jobs.get(k)===run)jobs.delete(k);});
 }
 function remember(guild,channelId,record){const k=key(guild.id,channelId);if(record)entries.set(k,{guild,channelId,record});else{entries.delete(k);cancelTimer(k);}}
 async function restoreGuild(guild){
  if(closed||loaded.has(guild.id))return;
  if(loading.has(guild.id))return loading.get(guild.id);
  const promise=(async()=>{
   const s=await db.read(guild.id);if(closed)return;
   for(const [channelId,record] of Object.entries(records(s)))if(record?.content&&record.messageId){
    // A channel deleted while the bot was offline cannot be selected in the remove command.
    // Prune only when Discord explicitly reports Unknown Channel (not a permission/transport error).
    if(guild.channels.cache&&!guild.channels.cache.has(channelId)){
     try{await guild.channels.fetch(channelId);}catch(e){if(missingChannel(e)){await db.tx(guild.id,x=>{if(records(x)[channelId]?.revision===record.revision)delete records(x)[channelId];});continue;}}
    }
    if(!closed)remember(guild,channelId,record);
   }
   loaded.add(guild.id);
  })();
  loading.set(guild.id,promise);try{await promise;}finally{loading.delete(guild.id);}
 }
 async function channelFor(guild,channelId,checkPermissions=true){
  const ch=await guild.channels.fetch(channelId);
  if(!ch||ch.guildId!==guild.id||![0,5].includes(ch.type)||typeof ch.send!=='function')throw Error('Select an existing text or announcement channel in this server.');
  if(checkPermissions){
   const me=await guild.members.fetchMe();
   const perms=ch.permissionsFor(me);
   for(const [flag,label] of [[flags.ViewChannel,'View Channel'],[flags.SendMessages,'Send Messages'],[flags.ReadMessageHistory,'Read Message History']]){
    if(!perms?.has(flag))throw Error('StaffOS needs '+label+' in the selected channel.');
   }
  }
  return ch;
 }
 async function deleteOwn(ch,id){
  if(!id)return;
  let m;try{m=await ch.messages.fetch(id);}catch(e){if(missing(e))return;throw e;}
  if(!m||m.id!==id||m.channelId!==ch.id||m.author?.id!==botId())return;
  try{await m.delete();}catch(e){if(!missing(e))throw e;}
 }
 async function cleanRetired(guild,ch,record){
  const ids=retiredOf(record);if(!ids.length)return record;
  for(const id of new Set(ids))await deleteOwn(ch,id);
  const next=await db.tx(guild.id,s=>{const live=records(s)[ch.id];if(live?.revision!==record.revision||live.messageId!==record.messageId)throw Error('Sticky changed during cleanup.');live.retired=[];return structuredClone(live);});
  remember(guild,ch.id,next);return next;
 }
 async function publish(guild,ch,record,actor=null){
  const previous=record?.messageId?record:null;
  const next={revision:actor?randomUUID():record.revision,content:record.content,messageId:null,lastPostedAt:clock(),retired:previous?[...new Set([...retiredOf(previous),previous.messageId])]:[]};
  const posted=await ch.send({content:next.content,allowedMentions:{parse:[],repliedUser:false}});
  next.messageId=posted.id;
  try{
   await db.tx(guild.id,s=>{
    s.stickies??={};const live=s.stickies[ch.id];
    if(previous){if(live?.revision!==previous.revision||live?.messageId!==previous.messageId)throw Error('Sticky changed while posting. Try again.');}
    else {if(live)throw Error('Sticky changed while posting. Try again.');if(Object.keys(s.stickies).length>=STICKY_LIMIT)throw Error('This server already has '+STICKY_LIMIT+' sticky channels. Remove one first.');}
    s.stickies[ch.id]=next;if(actor){log(s,actor,'Sticky message configured',ch.id);if(guild.ownerId!==actor)log(s,actor,'Developer configuration override','sticky set '+ch.id);}
   });
  }catch(e){try{await deleteOwn(ch,next.messageId);}catch(err){onError(err);}throw e;}
  remember(guild,ch.id,next);
  // Never publish another replacement if previous messages could not be removed.
  // Keep retired IDs in the store and retry cleanup on the next activity.
  try{return await cleanRetired(guild,ch,next);}catch(e){onError(e);return next;}
 }
 async function set(guild,actor,channelId,input){
  await requireConfig(guild,actor);const content=contentOf(input);await restoreGuild(guild);
  const k=key(guild.id,channelId);
  return work(k,async()=>{
   await requireConfig(guild,actor);cancelTimer(k);const ch=await channelFor(guild,channelId);const s=await db.read(guild.id);let prior=records(s)[channelId];
   if(!prior&&Object.keys(records(s)).length>=STICKY_LIMIT)throw Error('This server already has '+STICKY_LIMIT+' sticky channels. Remove one first.');
   if(prior)prior=await cleanRetired(guild,ch,prior);
   const record=await publish(guild,ch,{...prior,content},actor);
   return {messageId:record.messageId,cleanupPending:retiredOf(record).length>0};
  });
 }
 async function remove(guild,actor,channelId){
  await requireConfig(guild,actor);await restoreGuild(guild);const k=key(guild.id,channelId);
  return work(k,async()=>{
   await requireConfig(guild,actor);cancelTimer(k);const old=await db.tx(guild.id,s=>{const r=records(s)[channelId];if(!r)return null;delete s.stickies[channelId];log(s,actor,'Sticky message disabled',channelId);if(guild.ownerId!==actor)log(s,actor,'Developer configuration override','sticky remove '+channelId);return r;});
   remember(guild,channelId,null);if(!old)return {removed:false,cleanupPending:false};
   try{const ch=await channelFor(guild,channelId,false);for(const id of new Set([old.messageId,...retiredOf(old)]))await deleteOwn(ch,id);return {removed:true,cleanupPending:false};}
   catch(e){onError(e);return {removed:true,cleanupPending:true};}
  });
 }
 async function status(guild,actor){
  await requireConfig(guild,actor);await restoreGuild(guild);
  const s=await db.read(guild.id);return Object.entries(records(s)).map(([channelId,r])=>({channelId,messageId:r.messageId,lastPostedAt:r.lastPostedAt,cleanupPending:retiredOf(r).length>0}));
 }
 async function refresh(guild,channelId){
  const k=key(guild.id,channelId);
  return work(k,async()=>{
   if(closed||!entries.has(k))return;
   const s=await db.read(guild.id);let record=records(s)[channelId];if(!record){remember(guild,channelId,null);return;}
   const ch=await channelFor(guild,channelId);
   record=await cleanRetired(guild,ch,record);
   if(clock()-record.lastPostedAt<STICKY_COOLDOWN_MS){remember(guild,channelId,record);queue(guild,channelId);return;}
   // Channel activity may have been followed by a newer sticky already.
   if(ch.lastMessageId&&ch.lastMessageId===record.messageId)return;
   await publish(guild,ch,record);
  });
 }
 function queue(guild,channelId){
  const k=key(guild.id,channelId),entry=entries.get(k);
  if(closed||!entry||timers.has(k))return;
  const wait=Math.max(2000,STICKY_COOLDOWN_MS-(clock()-entry.record.lastPostedAt));
  const timer=schedule(()=>{timers.delete(k);return refresh(guild,channelId).catch(onError);},wait);
  timer?.unref?.();timers.set(k,timer);
 }
 function observe(message){
  if(closed||!message.guild||!message.author||message.author.bot||message.webhookId||message.system)return;
  if(!entries.has(key(message.guild.id,message.channelId)))return;
  queue(message.guild,message.channelId);
 }
 function forgetGuild(gid){for(const [k,e] of entries)if(e.guild.id===gid){entries.delete(k);cancelTimer(k);}loaded.delete(gid);}
 async function channelDeleted(channel){
  const gid=channel.guildId,k=key(gid,channel.id);if(!gid||!channel.guild)return;await restoreGuild(channel.guild);if(!entries.has(k))return;
  await work(k,async()=>{remember(channel.guild,channel.id,null);await db.tx(gid,s=>{delete records(s)[channel.id];});});
 }
 async function stop(){closed=true;for(const k of timers.keys())cancelTimer(k);await Promise.allSettled([...jobs.values(),...loading.values()]);}
 return {restoreGuild,set,remove,status,observe,forgetGuild,channelDeleted,stop};
}
