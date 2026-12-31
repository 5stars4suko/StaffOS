import {txt} from './ui.mjs';
export const STATUS_TITLE='StaffOS · Live service status';
export const STATUS_INTERVAL_MS=60000;
const MINUTES=1440;
export function recordHeartbeat(old,at,ok){
  const minute=Math.floor(at/60000);
  const first=Math.min(old?.first??minute,minute);
  const samples=(old?.samples??[]).filter(x=>Array.isArray(x)&&x[0]>=minute-MINUTES+1&&x[0]<=minute);
  const i=samples.findIndex(x=>x[0]===minute);
  if(i>=0)samples[i]=[minute,ok?1:0];else samples.push([minute,ok?1:0]);
  return {first,samples:samples.sort((a,b)=>a[0]-b[0])};
}
export function heartbeatStats(history,at){
  const minute=Math.floor(at/60000),start=Math.max(history?.first??minute,minute-MINUTES+1);
  const total=Math.max(1,minute-start+1);
  const observed=(history?.samples??[]).filter(x=>x[0]>=start&&x[0]<=minute);
  const good=observed.filter(x=>x[1]===1).length;
  return {good,total,observed:observed.length,missing:Math.max(0,total-observed.length),percent:(100*good/total).toFixed(2)};
}
function duration(seconds){
  let s=Math.max(0,Math.floor(seconds||0));const d=Math.floor(s/86400);s%=86400;
  const h=Math.floor(s/3600);s%=3600;const m=Math.floor(s/60);
  return [d?d+'d':'',h?h+'h':'',m?m+'m':'',!d&&!h&&!m?s+'s':''].filter(Boolean).join(' ');
}
const stamp=t=>'<t:'+Math.floor(t/1000)+':R>';
export function statusPayload(sample=null,history=null,components=[]){
  const f=(name,value,inline=true)=>({name,value,inline});
  if(!sample)return txt(STATUS_TITLE,'🟡 **Waiting for the first live heartbeat**\nThe bot refreshes this panel automatically every minute. If the last update becomes older than 3 minutes, availability is unknown.',[],components,0xF4BF75);
  const operational=sample.gateway&&sample.storage&&sample.dashboard!=='unavailable';
  const stats=heartbeatStats(history,sample.at),checked=sample.at;
  const fields=[
    f('Discord connection',sample.gateway?'🟢 Connected':'🔴 Disconnected'),
    f('Gateway latency',sample.gateway&&Number.isFinite(sample.ping)&&sample.ping>=0?Math.round(sample.ping)+' ms':'Unavailable'),
    f('Current process uptime',duration(sample.uptime)),
    f('Storage',sample.storage?'🟢 Responding':'🔴 Unavailable'),
    f('Web dashboard',sample.dashboard==='disabled'?'⚪ Not enabled':sample.dashboard==='running'?'🟢 Local listener running':'🔴 Listener unavailable'),
    f('Heartbeat availability (up to 24h)',history?stats.percent+'% ('+stats.good+'/'+stats.total+' minute slots)':'Unavailable'),
    f('Last checked',stamp(checked)),
    f('Missed heartbeats',history?String(stats.missing)+' minute slots':'Unavailable'),
    f('Monitoring notes','Updates every minute while the bot can reach Discord. A stale timestamp (over 3 minutes) means status is unknown, not confirmed online. Missed checks lower heartbeat availability but do not prove an outage. Dashboard listener health is not an external website check.',false)
  ];
  return txt(STATUS_TITLE,operational?'🟢 **Operational at last check**':'🟠 **Degraded at last check**',fields,components,operational?0x54C7B5:0xF4BF75);
}
