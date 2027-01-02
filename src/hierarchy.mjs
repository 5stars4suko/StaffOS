/**
 * Rank all Discord roles using the guild's real order (not keyword priority).
 * comparePositionTo resolves API position ties using Discord's role ordering.
 * The fallback supports older/mock role objects; smaller snowflakes win ties.
 */
export function compareHierarchy(a,b){
  if(a.id===b.id)return 0;
  if(typeof a.comparePositionTo==='function'){const v=a.comparePositionTo(b);if(Number.isFinite(v)&&v!==0)return Math.sign(v);}
  const delta=Number(a.position??a.rawPosition??0)-Number(b.position??b.rawPosition??0);
  if(delta)return Math.sign(delta);
  try{return BigInt(a.id)<BigInt(b.id)?1:-1;}catch{return String(b.id).localeCompare(String(a.id));}
}
export function hierarchyRanks(guild){
 const roles=[...(guild.roles?.cache?.values?.()??[])].filter(r=>r.id!==guild.id).sort(compareHierarchy);
 return new Map(roles.map((r,index)=>[r.id,index+1]));
}
export function hierarchyChanges(guild,state,ranks=hierarchyRanks(guild)){
 return Object.entries(state.config.roles).filter(([id])=>ranks.has(id)).map(([id,r])=>({id,name:guild.roles.cache.get(id)?.name??r.name,from:r.rank,to:ranks.get(id)}))
   .filter(x=>x.from!==x.to).sort((a,b)=>b.to-a.to);
}
