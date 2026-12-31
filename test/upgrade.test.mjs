import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import * as D from '../src/domain.mjs';
import {detectStructure,smartPanel,practice,home,setupStatus,autoSetupPanel,channelStatus} from '../src/onboarding.mjs';
import {generateRecurring} from '../src/recurring.mjs';
import {webSnapshot,webAction} from '../src/web-actions.mjs';
import {dashboardConfig,dashboardDiagnosticConfig,startDashboard} from '../src/web.mjs';
import {PermissionFlagsBits as flags} from '../scripts/fake-discord.mjs';
const gid='900000000000000000',owner='100000000000000001',manager='100000000000000002',staff='100000000000000003',peer='100000000000000004',outsider='100000000000000005',helper='200000000000000001',mgr='200000000000000002',higher='200000000000000003';
function fixture(){
  let s=D.initial();s.configured=true;
  for(const [id,name,rank,manager] of [[helper,'Helper',1,false],[mgr,'Moderator',10,true],[higher,'Administrator',20,true]])s.config.roles[id]={name,rank,manager,department:'General',quotas:{tasks:1}};
  for(const [id,role] of [[staff,helper],[manager,mgr],[peer,higher]])D.syncStaff(s,id,role);
  const roles=new Map([[helper,{id:helper,name:'Helper',position:1}],[mgr,{id:mgr,name:'Moderator',position:10}],[higher,{id:higher,name:'Administrator',position:20}]]);
  const members=new Map([[owner,[]],[manager,[mgr]],[staff,[helper]],[peer,[higher]],[outsider,[]]].map(([id,roles])=>[id,{id,user:{id,bot:false},roles,displayName:id}]));
  const guild={id:gid,name:'Test guild',ownerId:owner,roles:{cache:roles,everyone:{id:gid}},members:{cache:members,fetch:async p=>members.get(p.user)},channels:{cache:new Map()}};
  const db={read:async()=>structuredClone(s),tx:async(_gid,fn)=>{const x=structuredClone(s);const out=await fn(x);s=x;return out;}};
  const services={db,flags,dm:async()=>true};
  return {guild,members,db,services,actor:id=>({guild,uid:id,owner:id===owner,member:members.get(id)})};
}
test('Smart Setup only suggests roles and verified private reports; practice is read-only',()=>{
  const f=fixture(),s=D.initial(),g=f.guild;
  g.channels.cache.set('r',{id:'r',type:0,name:'staff-reports',permissionsFor:()=>({has:()=>false})});
  g.channels.cache.set('p',{id:'p',type:0,name:'staff-applications',permissionsFor:()=>({has:()=>true})});
  const before=JSON.stringify(s),d=detectStructure(g,s,flags);
  assert.equal(d.roles.length,3);assert.equal(d.channels.reportsChannel.id,'r');assert.equal(d.channels.publicPanel.id,'p');
  assert(smartPanel(s,d).embeds[0].title.includes('Smart Setup'));assert(practice('task',1).embeds[0].description.includes('No real server records'));
  assert.equal(JSON.stringify(s),before);
  assert(home(s,{global:true},owner,true).embeds[0].title.includes('Welcome'));
  assert(JSON.stringify(home(s,{global:true},owner,true,'https://staffos.example')).includes('Open web dashboard'));
});
test('setup checklist and Auto Setup detect decorated channels, distinguish missing settings and keep valid destinations',()=>{
  const {guild:g}=fixture(),s=D.initial();
  g.channels.cache.set('r',{id:'r',type:0,name:'📋・staff-logs',permissionsFor:()=>({has:()=>false})});
  g.channels.cache.set('public',{id:'public',type:0,name:'📝・staff-applications',permissionsFor:()=>({has:()=>true})});
  g.channels.cache.set('c',{id:'c',type:4,name:'📩・support-tickets'});
  s.config.reportsChannel='deleted';
  const before=JSON.stringify(s),scan=detectStructure(g,s,flags);
  assert.equal(scan.channels.reportsChannel.id,'r');
  assert.equal(scan.channels.publicPanel.id,'public');
  assert.equal(scan.channels.ticketCategory.id,'c');
  assert.equal(channelStatus(g,s,'reportsChannel',flags).valid,false);
  assert.equal(setupStatus(g,s,flags).embeds[0].fields.find(x=>x.name.includes('Staff roles')).value.includes('Select at least one'),true);
  const card=autoSetupPanel(g,s,flags);
  assert(card.embeds[0].fields.find(x=>x.name==='Still needs your attention').value.includes('Weekly goals'));
  assert(card.components.flatMap(r=>r.components).some(x=>x.custom_id==='so|applysmart|scan'));
  assert.equal(JSON.stringify(s),before);
  s.config.reportsChannel='r';assert(!detectStructure(g,s,flags).channels.reportsChannel);
  s.config.publicPanel='r';assert(!channelStatus(g,s,'publicPanel',flags).valid);
  s.config.roles[helper]={name:'Helper',rank:1,department:'General',manager:false,quotas:{}};
  s.configured=true;assert(setupStatus(g,s,flags).embeds[0].description.includes('StaffOS is active'));
});
test('web data and actions use the same scope and persistent recurring-task state',async()=>{
  const f=fixture(),m=f.actor(manager);
  assert.deepEqual(webSnapshot(m,await f.db.read(gid),flags).staff.map(x=>x.uid),[staff]);
  assert.throws(()=>webSnapshot(f.actor(outsider),D.initial(),flags),/access/i);
  await assert.rejects(webAction(m,'set_quota',{role:helper,metric:'tasks',target:4},f.services),/owner/i);
  await assert.rejects(webAction(m,'strike',{uid:peer,reason:'forged'},f.services),/outside/i);
  const due=D.shift(D.date(),1);
  await webAction(m,'create_task',{uid:staff,title:'Review tickets',details:'Review the queue',due,repeat:'weekly'},f.services);
  let s=await f.db.read(gid),t=Object.values(s.tasks)[0];assert.equal(t.due,due);assert(t.recurringId);
  await f.db.tx(gid,x=>{x.tasks[t.id].status='submitted';});
  await webAction(m,'task_decision',{id:t.id,result:'approve',reason:'Verified'},f.services);
  await assert.rejects(webAction(m,'task_decision',{id:t.id,result:'approve',reason:'Duplicate'},f.services),/submission/i);
  s=await f.db.read(gid);assert.equal(s.tasks[t.id].status,'completed');
  assert.equal(generateRecurring(s,owner,D.shift(due,1)).length,1);
  assert.equal(generateRecurring(s,owner,D.shift(due,1)).length,0);
  assert.equal(Object.values(s.tasks).length,2);
  await webAction(m,'recurrence',{id:t.recurringId,result:'pause'},f.services);assert(!(await f.db.read(gid)).recurringTasks[t.recurringId].active);
});
test('web config rejects missing credentials, insecure public URL and invalid origins',()=>{
  assert.equal(dashboardConfig({}),null);
  const valid={DASHBOARD_URL:'https://staffos.example',DISCORD_CLIENT_ID:gid,DISCORD_CLIENT_SECRET:'test'};
  assert.equal(dashboardConfig(valid).redirect,'https://staffos.example/auth/callback');
  assert.throws(()=>dashboardConfig({...valid,DASHBOARD_URL:'http://staffos.example'}));
  assert.throws(()=>dashboardConfig({...valid,DISCORD_CLIENT_SECRET:''}));
  assert.throws(()=>dashboardConfig({...valid,DASHBOARD_URL:'https://staffos.example/path'}));
  assert.equal(dashboardDiagnosticConfig({}),null);
  assert.deepEqual(dashboardDiagnosticConfig({PORT:'8080'}),{url:'http://localhost',port:8080,secure:false,disabled:true});
  assert.equal(dashboardDiagnosticConfig({PORT:'invalid'}),null);
});
test('dashboard HTTP security and mocked Discord login',async t=>{
  const f=fixture(),client={isReady:()=>true,guilds:{cache:new Map([[gid,f.guild]])}};
  const settings={url:'http://localhost',redirect:'http://localhost/auth/callback',clientId:gid,secret:'mock',secure:false,port:0};
  let server;
  try{server=await startDashboard(settings,{...f.services,client});}catch(e){if(['EACCES','EPERM','EADDRNOTAVAIL'].includes(e.code)){t.skip('Local HTTP listening is not permitted in this environment');return;}throw e;}
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  const base='http://127.0.0.1:'+server.address().port,realFetch=globalThis.fetch;
  globalThis.fetch=async (url,opt)=>{
    if(String(url).startsWith('https://discord.com/')){
      if(String(url).includes('/oauth2/token'))return Response.json({access_token:'mock'});
      if(String(url).includes('/users/@me/guilds'))return Response.json([{id:gid}]);
      if(String(url).endsWith('/users/@me'))return Response.json({id:manager,username:'Mock manager'});
      throw Error('Unexpected OAuth request');
    }
    // Exercise the actual HTTP handler without a network socket (sandbox blocks loopback connects).
    const u=new URL(url),req=Readable.from(opt?.body?[Buffer.from(opt.body)]:[]);req.url=u.pathname+u.search;req.method=opt?.method??'GET';req.headers=opt?.headers??{};
    return new Promise((resolve,reject)=>{const headers=new Headers();let status=200;const res={headersSent:false,setHeader(k,v){if(Array.isArray(v))for(const a of v)headers.append(k,a);else headers.set(k,v);},writeHead(n,h){status=n;for(const [k,v] of Object.entries(h??{}))this.setHeader(k,v);this.headersSent=true;},end(body){resolve(new Response(body??null,{status,headers}));}};try{server.emit('request',req,res);}catch(e){reject(e);}});
  };
  t.after(()=>{globalThis.fetch=realFetch;});
  const sessionPath=base+'/api/session',statePath=base+'/api/guild/'+gid+'/state',actionPath=base+'/api/guild/'+gid+'/action';
  assert.equal((await (await fetch(sessionPath)).json()).authenticated,false);
  assert.equal((await fetch(statePath)).status,401);
  assert((await fetch(base+'/')).headers.get('content-security-policy').includes("default-src 'none'"));
  const logo=await fetch(base+'/brand-logo');assert.equal(logo.status,200);assert.match(logo.headers.get('content-type'),/^image\/(svg\+xml|webp)$/);
  assert((await (await fetch(base+'/')).text()).includes('src="/brand-logo"'));
  assert.equal((await (await fetch(base+'/health')).json()).dashboardReady,true);
  let r=await fetch(base+'/auth/login',{redirect:'manual'});
  const url=new URL(r.headers.get('location')),cookie=r.headers.get('set-cookie').split(';')[0];
  assert(url.searchParams.get('code_challenge'));assert(r.headers.get('set-cookie').includes('HttpOnly'));
  r=await fetch(base+'/auth/callback?code=mock&state='+url.searchParams.get('state'),{headers:{cookie},redirect:'manual'});
  assert.equal(r.headers.get('location'),'/');
  const sid=r.headers.getSetCookie().find(x=>x.startsWith('staffos-session=')).split(';')[0];
  const ses=await (await fetch(sessionPath,{headers:{cookie:sid}})).json();assert(ses.authenticated);
  const data=await (await fetch(statePath,{headers:{cookie:sid}})).json();assert.deepEqual(data.staff.map(x=>x.uid),[staff]);
  assert.equal((await fetch(base+'/api/guild/777777777777777777/state',{headers:{cookie:sid}})).status,403);
  const body=JSON.stringify({action:'note',uid:staff,body:'Test note'});
  assert.equal((await fetch(actionPath,{method:'POST',headers:{cookie:sid,'content-type':'application/json'},body})).status,403);
  assert.equal((await fetch(actionPath,{method:'POST',headers:{cookie:sid,'content-type':'application/json',origin:settings.url,'x-staffos-csrf':ses.csrf},body})).status,200);
  assert.equal((await f.db.read(gid)).staff[staff].notes.length,1);
  f.members.get(manager).roles=[];assert.equal((await fetch(statePath,{headers:{cookie:sid}})).status,403);
});
