import {createHash} from 'node:crypto';
import {txt} from './ui.mjs';
import {HUB_BRAND_REVISION,HUB_GUIDE_LEGACY_TITLES,HUB_FORUMS} from './hub-brand.mjs';
import {STATUS_TITLE} from './status.mjs';

export const PANEL_LABELS={start:'Welcome',rules:'Rules',install:'Add StaffOS',quickstart:'Quick start',announcements:'Announcements',changelog:'Changelog',status:'Live service status',suggestions:'Suggestions guide',showcase:'Showcase guide',beta:'Beta feedback',help:'Support desk',bugs:'Bug report guide',faq:'FAQ'};
export const defaultDestination=(s,key)=>s.panelOverrides?.[key]??s.channels?.[key];
export const panelLocation=(s,key)=>s.panelLocations?.[key]??{channelId:s.channels?.[key],messageId:s.messages?.[key],threadId:null};
export const isPanelDestination=(ch,types)=>!!ch&&(ch.type===types.GuildText||ch.type===types.GuildForum);
const missing=e=>[10003,10008].includes(Number(e?.code));
async function fetchChannel(g,id){
  if(!id)return null;
  try{return await g.channels.fetch(id);}catch(e){if(missing(e))return null;throw e;}
}
function recognized(msg,key,payload,botId){
  const titles=[payload.embeds[0].title,HUB_GUIDE_LEGACY_TITLES[key]];
  if(key==='status')titles.push('Service updates','Service status',STATUS_TITLE);
  return msg?.author?.id===botId&&titles.includes(msg.embeds?.[0]?.title);
}
async function trackedMessage(g,loc,key,payload,botId){
  if(!loc?.messageId||!loc.channelId)return null;
  try{
    const parent=await fetchChannel(g,loc.channelId);
    if(!parent)return null;
    let channel=parent;
    if(loc.threadId){
      channel=await fetchChannel(g,loc.threadId);
      if(!channel||channel.parentId!==parent.id)return null;
    }
    if(!channel.messages?.fetch)return null;
    const msg=await channel.messages.fetch(loc.messageId);
    return recognized(msg,key,payload,botId)?msg:null;
  }catch(e){if(missing(e))return null;throw e;}
}
export async function publishPanel({guild,botId,s,key,payload,target,types,persist,move=false,force=false,editOnly=false}){
  if(!Object.hasOwn(PANEL_LABELS,key))throw Error('Unknown hub panel.');
  if(!isPanelDestination(target,types))throw Error('Choose a text channel or forum.');
  if(key==='status'&&target.type!==types.GuildText)throw Error('The live status monitor requires a normal text channel.');
  const old=panelLocation(s,key),same=old.channelId===target.id;
  const fingerprint=key==='status'?HUB_BRAND_REVISION+'-live-status':createHash('sha256').update(HUB_BRAND_REVISION).update(JSON.stringify(payload)).digest('hex');
  let message=same?await trackedMessage(guild,old,key,payload,botId):null;
  let threadId=message?old.threadId??null:null;
  let posted=false,updated=false,warning='';
  if(!message&&!editOnly){
    if(target.type===types.GuildText){
      message=[...(await target.messages.fetch({limit:50})).values()].find(m=>recognized(m,key,payload,botId))??null;
    }else{
      const active=await target.threads.fetchActive();
      for(const t of active.threads.values()){
        if(t.name!==(HUB_FORUMS[key]?.title??PANEL_LABELS[key]+' guide'))continue;
        const m=await t.fetchStarterMessage().catch(()=>null);
        if(recognized(m,key,payload,botId)){message=m;threadId=t.id;break;}
      }
    }
  }
  if(message){
    if(force||!same||s.guideVersions?.[key]!==fingerprint){
      await message.edit(payload);updated=true;
    }
  }else if(editOnly)return {posted:false,updated:false,warning:'Status message unavailable during storage outage.'};
  else if(target.type===types.GuildForum){
    const thread=await target.threads.create({name:HUB_FORUMS[key]?.title??PANEL_LABELS[key]+' guide',message:payload,autoArchiveDuration:10080,reason:'StaffOS official hub guide'});
    threadId=thread.id;message=await thread.fetchStarterMessage();if(!message)throw Error('Forum guide was created but its starter message could not be fetched. Re-run the panel tool to recover it.');posted=true;
  }else{message=await target.send(payload);posted=true;}
  const newLoc={channelId:target.id,messageId:message.id,threadId:threadId??null};
  if(!editOnly&&(move||!same||old.messageId!==message.id||old.threadId!==newLoc.threadId||s.guideVersions?.[key]!==fingerprint||!s.panelLocations?.[key])){
    await persist(key,newLoc,fingerprint,move);
  }
  if(move&&!same&&old?.messageId){
    try{
      const previous=await trackedMessage(guild,old,key,payload,botId);
      if(previous)await previous.edit(txt('Panel relocated','The current '+PANEL_LABELS[key]+' panel is now in <#'+(threadId??target.id)+'>. This previous location has been retired.',[],[],0x8B71D6));
    }catch{warning='New panel saved, but the old panel could not be marked as relocated.';}
  }
  return {posted,updated,warning,location:newLoc};
}
