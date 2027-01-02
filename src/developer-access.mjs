const snowflake=/^\d{16,22}$/;

// Use the deployment's existing explicit user-ID allowlist. This is independent
// of the official hub ID, and never interprets a role, nickname or body field as trust.
export function developerAllowlist(env=process.env){
 const ids=String(env.STAFFOS_DEVELOPER_IDS??'').split(',').map(x=>x.trim()).filter(Boolean);
 if(ids.some(id=>!snowflake.test(id)))throw Error('STAFFOS_DEVELOPER_IDS must contain comma-separated Discord user IDs.');
 return new Set(ids);
}
export function verifiedDeveloperMember(guild,uid,member,ids){
 return !!(guild&&ids?.has(uid)&&member&&member.user?.id===uid&&!member.user.bot&&(!member.guild?.id||member.guild.id===guild.id)&&(!member.guildId||member.guildId===guild.id));
}
export async function configurationAccess(guild,uid,ids){
 if(!guild||!uid)return {owner:false,developer:false,canConfigure:false};
 if(guild.ownerId===uid)return {owner:true,developer:false,canConfigure:true};
 if(!ids?.has(uid))return {owner:false,developer:false,canConfigure:false};
 let member=null;
 try{member=await guild.members.fetch({user:uid,force:true});}catch{}
 const developer=verifiedDeveloperMember(guild,uid,member,ids);
 return {owner:false,developer,canConfigure:developer};
}
export const canConfigure=c=>!!(c.owner||c.developer&&c.canConfigure);
