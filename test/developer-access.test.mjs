import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { developerAllowlist, configurationAccess,verifiedDeveloperMember } from '../src/developer-access.mjs';
import { initial,syncStaff } from '../src/domain.mjs';
import { webAction,webSnapshot } from '../src/web-actions.mjs';
import { startDashboard } from '../src/web.mjs';
import { createStickyService } from '../src/sticky.mjs';
import { PermissionFlagsBits as flags } from '../scripts/fake-discord.mjs';
const owner='100000000000000001',dev='100000000000000009',member='100000000000000002',role='200000000000000001',gid='900000000000000000',otherGid='900000000000000001';
const ids=new Set([dev]);
function fixture(id=gid){
 let s=initial();s.configured=true;s.config.roles[role]={name:'Helper',rank:1,manager:false,department:'General',quotas:{},responsibilities:'Help members'};
 syncStaff(s,member,role);s.staff[member].notes.push({body:'Confidential private note'});
 s.tasks.x={id:'x',uid:member,title:'Sensitive task',status:'open'};
 s.applications.x={id:'x',uid:member,role,answers:['Sensitive application answer']};
 s.tickets.x={id:'x',uid:member,title:'Private help request'};
 s.ownReports.x={id:'x',reporter:member,target:owner,body:'Confidential report'};
 s.reports.x={week:'2026-12-28',people:{}};s.audit.push({action:'Private management history'});
 const guild={id,ownerId:owner,name:'Test Guild',roles:{cache:new Map([[role,{id:role,name:'Helper',position:1}]]),everyone:{id}},channels:{cache:new Map()},members:{cache:new Map()}};
 for(const u of [owner,member])guild.members.cache.set(u,{id:u,user:{id:u,bot:false},guild,roles:u===member?[role]:[]});
 guild.members.fetch=async({user,force})=>{assert.equal(force,true);const m=guild.members.cache.get(user);if(!m)throw Error('Unknown Member');return m;};
 function join(){guild.members.cache.set(dev,{id:dev,user:{id:dev,bot:false},guild,roles:[]});}
 const db={read:async g=>{assert.equal(g,id);return structuredClone(s);},tx:async(g,fn)=>{assert.equal(g,id);const x=structuredClone(s);const result=await fn(x);s=x;return result;}};
 return {guild,db,join,services:{db,flags,developerIds:ids,dm:async()=>true},actor:u=>({guild,uid:u,owner:u===owner,member:guild.members.cache.get(u),developer:u===dev,canConfigure:u===dev||u===owner})};
}
test('developer allowlist is independent of hub config, accepts exact IDs only, checks live membership',async()=>{
 assert.deepEqual([...developerAllowlist({STAFFOS_DEVELOPER_IDS:dev})],[dev]);assert.equal(developerAllowlist({}).size,0);
 assert.throws(()=>developerAllowlist({STAFFOS_DEVELOPER_IDS:'Developer'}),/user IDs/);
 const f=fixture();assert.equal((await configurationAccess(f.guild,dev,ids)).canConfigure,false);
 f.join();assert.equal((await configurationAccess(f.guild,dev,ids)).canConfigure,true);
 assert.equal((await configurationAccess(f.guild,member,ids)).canConfigure,false);
 assert.equal((await configurationAccess(f.guild,owner,ids)).owner,true);
 assert(!verifiedDeveloperMember(f.guild,dev,{user:{id:member,bot:false}},ids));
 assert(!verifiedDeveloperMember(f.guild,dev,{user:{id:dev,bot:false},guild:{id:otherGid}},ids));
 f.guild.members.cache.delete(dev);assert.equal((await configurationAccess(f.guild,dev,ids)).canConfigure,false);
});
test('configuration-only web snapshot exposes settings but no private staff, tickets, application answers or audit',async()=>{
 const f=fixture();f.join();const s=await f.db.read(gid),snapshot=webSnapshot(f.actor(dev),s,flags);
 assert.equal(snapshot.actor.owner,false);assert.equal(snapshot.actor.canConfigure,true);assert.equal(snapshot.actor.management,false);
 assert.equal(snapshot.roles.length,1);assert.equal(snapshot.roles[0].manageable,false);assert(snapshot.setup);
 for(const key of ['staff','applications','tasks','recurring','leave','reports','tickets','weekly','audit','inbox','training'])assert.deepEqual(snapshot[key],[],key);
 assert.doesNotMatch(JSON.stringify(snapshot),/Confidential private note|Sensitive application answer|Private help request/);
});
test('developer configuration actions are audited and ordinary or removed members cannot write',async()=>{
 const f=fixture();f.join();
 await webAction(f.actor(dev),'toggle_module',{module:'voice',enabled:true},f.services);
 await webAction(f.actor(dev),'set_quota',{role,metric:'tasks',target:4},f.services);
 let s=await f.db.read(gid);assert(s.config.modules.voice);assert.equal(s.config.roles[role].quotas.tasks,4);
 assert(s.audit.some(x=>x.actor===dev&&x.action==='Developer configuration override'));
 await assert.rejects(webAction(f.actor(dev),'note',{uid:member,body:'Forged'},f.services),/Management access/);
 await assert.rejects(webAction(f.actor(dev),'snapshot',{},f.services),/owner/);
 await assert.rejects(webAction(f.actor(member),'toggle_module',{module:'voice',enabled:false,owner:true,developer:true},f.services),/owner/);
 await webAction(f.actor(dev),'create_opening',{role,title:'Helper',description:'Help',questions:'Why join?'},f.services);
 assert(Object.values((await f.db.read(gid)).openings).some(x=>x.createdBy===dev));
 f.guild.members.cache.delete(dev);await assert.rejects(webAction(f.actor(dev),'toggle_module',{module:'voice',enabled:false},f.services),/membership/);
 assert((await f.db.read(gid)).config.modules.voice);
});
test('sticky developer access rechecks membership and logs delegated changes',async()=>{
 const f=fixture();f.join();const ch={id:'300000000000000001',guildId:gid,type:0,guild:f.guild,permissionsFor:()=>({has:()=>true}),send:async()=>({id:'999'})};
 f.guild.channels.cache.set(ch.id,ch);f.guild.channels.fetch=async()=>ch;f.guild.members.fetchMe=async()=>({id:'bot'});
 const service=createStickyService({db:f.db,flags,botId:()=> 'bot',authorize:async(g,u)=>(await configurationAccess(g,u,ids)).canConfigure});
 await service.set(f.guild,dev,ch.id,'Rules');assert((await f.db.read(gid)).audit.some(x=>x.actor===dev&&x.action==='Developer configuration override'));
 f.guild.members.cache.delete(dev);await assert.rejects(service.status(f.guild,dev),/owner/);await service.stop();
});
test('HTTP OAuth developer membership is checked for each guild and every request',async t=>{
 const f=fixture(),other=fixture(otherGid);f.join();
 const client={isReady:()=>true,guilds:{cache:new Map([[gid,f.guild],[otherGid,other.guild]])}};
 const db={read:g=>g===gid?f.db.read(g):other.db.read(g),tx:(g,fn)=>g===gid?f.db.tx(g,fn):other.db.tx(g,fn)};
 const settings={url:'http://localhost',redirect:'http://localhost/auth/callback',clientId:gid,secret:'mock',secure:false,port:0};
 let server;try{server=await startDashboard(settings,{client,db,flags,developerIds:ids});}catch(e){if(['EACCES','EPERM','EADDRNOTAVAIL'].includes(e.code)){t.skip('Local server bind unavailable');return;}throw e;}
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 const realFetch=globalThis.fetch;let loginUid=dev;
 globalThis.fetch=async (url,opt)=>{
   if(String(url).startsWith('https://discord.com/')){
     if(String(url).includes('/oauth2/token'))return Response.json({access_token:'mock'});
     if(String(url).includes('/users/@me/guilds'))return Response.json([{id:gid},{id:otherGid}]);
     if(String(url).endsWith('/users/@me'))return Response.json({id:loginUid,username:'Mock user'});
   }
   const u=new URL(url),req=Readable.from(opt?.body?[Buffer.from(opt.body)]:[]);req.url=u.pathname+u.search;req.method=opt?.method??'GET';req.headers=opt?.headers??{};
   return new Promise((resolve,reject)=>{const headers=new Headers();let status=200;const res={headersSent:false,setHeader(k,v){if(Array.isArray(v))for(const a of v)headers.append(k,a);else headers.set(k,v);},writeHead(n,h){status=n;for(const [k,v] of Object.entries(h??{}))this.setHeader(k,v);this.headersSent=true;},end(body){resolve(new Response(body??null,{status,headers}));}};try{server.emit('request',req,res);}catch(e){reject(e);}});
 };
 t.after(()=>{globalThis.fetch=realFetch;});
 const base='http://localhost:'+server.address().port;
 async function login(){let r=await fetch(base+'/auth/login'),url=new URL(r.headers.get('location')),cookie=r.headers.get('set-cookie').split(';')[0];r=await fetch(base+'/auth/callback?code=mock&state='+url.searchParams.get('state'),{headers:{cookie}});return r.headers.getSetCookie().find(x=>x.startsWith('staffos-session=')).split(';')[0];}
 const cookie=await login(),h={cookie},statePath=base+'/api/guild/'+gid+'/state',actionPath=base+'/api/guild/'+gid+'/action';
 const guilds=(await (await fetch(base+'/api/guilds',{headers:h})).json()).guilds;assert.deepEqual(guilds.map(x=>x.id),[gid]);assert(guilds[0].developer);assert(!guilds[0].owner);
 const response=await fetch(statePath,{headers:h});assert.equal(response.status,200);assert.equal((await response.json()).actor.management,false);
 assert.equal((await fetch(base+'/api/guild/'+otherGid+'/state',{headers:h})).status,403);
 const session=await (await fetch(base+'/api/session',{headers:h})).json(),headers={...h,'content-type':'application/json',origin:settings.url,'x-staffos-csrf':session.csrf};
 assert.equal((await fetch(actionPath,{method:'POST',headers,body:JSON.stringify({action:'toggle_module',module:'voice',enabled:true})})).status,200);
 f.guild.members.cache.delete(dev);assert.equal((await fetch(statePath,{headers:h})).status,403);assert.equal((await fetch(actionPath,{method:'POST',headers,body:JSON.stringify({action:'toggle_module',module:'voice',enabled:false})})).status,403);
 loginUid=member;const otherCookie=await login();assert.equal((await fetch(statePath,{headers:{cookie:otherCookie}})).status,403);
});
