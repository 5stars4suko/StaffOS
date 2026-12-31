import { clean } from './domain.mjs';
export const V2_FLAG=32768;
const display=content=>({type:10,content});
const separator=()=>({type:14,divider:true,spacing:1});
const markdownLabel=s=>String(s??'').replace(/([\\*_~`|])/g,'\\$1').replace(/\r?\n/g,' ');
export function countComponents(list){
  return list.reduce((n,c)=>n+1+countComponents(c.components??[])+(c.accessory?countComponents([c.accessory]):0),0);
}
// Legacy embeds remain the canonical content model; this lossless adapter upgrades
// short, private interactive messages without changing their IDs or actions.
export function renderV2(payload,status=null,editing=true,{brandUrl}={}){
  if(!payload?.embeds||payload.embeds.length!==1||payload.files?.length||payload.attachments?.length)return null;
  const e=payload.embeds[0];
  if(e.image||e.thumbnail||e.author||e.url||e.timestamp)return null;
  const rows=(payload.components??[]).filter(r=>r.components?.length).slice();
  const heading=display('## '+markdownLabel(e.title||'StaffOS')+(e.description?'\n'+e.description:''));
  const logo=brandUrl&&/^https:\/\//.test(brandUrl)&&/StaffOS.*(?:Home|Server setup|Welcome)/i.test(e.title);
  const accessory=logo?{type:11,media:{url:brandUrl},description:'Official StaffOS logo'}:rows[0]?.components?.length===1&&rows[0].components[0].type===2&&!rows[0].components[0].disabled?rows.shift().components[0]:null;
  const body=[accessory?{type:9,components:[heading],accessory}:heading];
  if(status)body.unshift(display('**'+clean(status,900).replace(/^\*\*StaffOS\*\*\s*[^a-z0-9]?\s*/i,'')+'**'));
  if(e.fields?.length){
    body.push(separator());
    // Group fields in one display to avoid losing actions to Discord's 40-component cap.
    body.push(display(e.fields.map(f=>'**'+markdownLabel(f.name)+'**\n'+f.value).join('\n\n')));
  }
  if(rows.length){body.push(separator(),...rows);}
  const result=[{type:17,accent_color:e.color??0x8e35f7,components:body}];
  const textCount=list=>list.reduce((n,x)=>n+(x.type===10?x.content.length:0)+textCount(x.components??[]),0);
  const chars=textCount(body);
  if(chars>4000||countComponents(result)>40)return null;
  return {flags:V2_FLAG,components:result,allowedMentions:{parse:[]},...(editing?{content:null,embeds:[],attachments:[]}:{})};
}
export function isV2(message){return !!message?.flags?.has?.(V2_FLAG);}
