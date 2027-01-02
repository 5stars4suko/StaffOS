import http from 'node:http';
import fs from 'node:fs/promises';
import { randomBytes,createHash,timingSafeEqual } from 'node:crypto';
import { URL,URLSearchParams } from 'node:url';
import { safeError } from './diagnostics.mjs';
import { webSnapshot,webAction } from './web-actions.mjs';
import { managerScope,roleFor,syncStaff,clean } from './domain.mjs';
import { verifiedDeveloperMember } from './developer-access.mjs';

const API='https://discord.com/api/v10';
const token=()=>randomBytes(32).toString('base64url');
const safeEqual=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const err=(status,message)=>Object.assign(Error(message),{status});
const roles=m=>Array.isArray(m?.roles)?m.roles:[...(m?.roles?.cache?.keys()??[])];
const cookies=req=>Object.fromEntries((req.headers.cookie??'').split(';').map(x=>x.trim().split('=')).filter(x=>x.length===2));
export function dashboardConfig(env=process.env){
  const requested=!!(env.DASHBOARD_URL||env.DISCORD_CLIENT_SECRET||env.DISCORD_CLIENT_ID);
  if(!requested)return null;
  if(!env.DASHBOARD_URL||!env.DISCORD_CLIENT_SECRET||!/^\d{16,22}$/.test(env.DISCORD_CLIENT_ID??''))throw Error('Dashboard requires DASHBOARD_URL, DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.');
  let u;try{u=new URL(env.DASHBOARD_URL);}catch{throw Error('DASHBOARD_URL must be a valid HTTP(S) origin.');}
  const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if(u.username||u.password||u.search||u.hash||u.pathname!=='/'||(u.protocol!=='https:'&&!(local&&u.protocol==='http:')))throw Error('Use an HTTPS dashboard origin, without a path or credentials. HTTP is allowed only for localhost testing.');
  const port=Number(env.PORT||8080);if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT must be a valid TCP port.');
  return {url:u.origin,redirect:u.origin+'/auth/callback',clientId:env.DISCORD_CLIENT_ID,secret:env.DISCORD_CLIENT_SECRET,secure:u.protocol==='https:',port};
}
export function dashboardDiagnosticConfig(env=process.env){
  if(!env.PORT&&!env.DASHBOARD_URL&&!env.DISCORD_CLIENT_ID&&!env.DISCORD_CLIENT_SECRET)return null;
  const port=Number(env.PORT||8080);if(!Number.isInteger(port)||port<1||port>65535)return null;
  return {url:'http://localhost',port,secure:false,disabled:true};
}
function setCookie(name,value,max,secure){return name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+max+(secure?'; Secure':'');}
async function jsonFetch(url,options={}){
  const r=await fetch(url,{...options,signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw err(502,'Discord authentication could not be completed. Please sign in again.');return r.json();
}
async function readBody(req){
  if(!String(req.headers['content-type']??'').toLowerCase().startsWith('application/json'))throw err(415,'Send JSON.');
  if(Number(req.headers['content-length']??0)>32768)throw err(413,'Request is too large.');
  let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>32768)throw err(413,'Request is too large.');chunks.push(chunk);}
  let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw err(400,'Invalid JSON.');}
  if(!body||typeof body!=='object'||Array.isArray(body))throw err(400,'Invalid request.');return body;
}
export async function startDashboard(config,services){
  if(!config)return null;
  const {client,db}=services,secure=config.secure,sidName=secure?'__Host-staffos-session':'staffos-session',authName=secure?'__Host-staffos-oauth':'staffos-oauth';
  const pending=new Map(),sessions=new Map();
  const assets=new Map();for(const [path,name,type] of [['/','index.html','text/html; charset=utf-8'],['/style.css','style.css','text/css; charset=utf-8'],['/app.js','app.js','text/javascript; charset=utf-8']])assets.set(path,{body:await fs.readFile(new URL('./web/'+name,import.meta.url)),type});
  try{assets.set('/brand-logo',{body:await fs.readFile(new URL('./web/brand-logo.png',import.meta.url)),type:'image/png'});}
  catch(e){if(e.code!=='ENOENT')throw e;try{assets.set('/brand-logo',{body:await fs.readFile(new URL('./web/brand-logo.webp',import.meta.url)),type:'image/webp'});}catch(f){if(f.code!=='ENOENT')throw f;assets.set('/brand-logo',{body:await fs.readFile(new URL('./web/brand-mark.svg',import.meta.url)),type:'image/svg+xml'});}}
  function prune(){const t=Date.now();for(const [k,v] of pending)if(v.expires<t)pending.delete(k);for(const [k,v] of sessions)if(v.expires<t)sessions.delete(k);}
  async function context(session,gid){
    if(!client.isReady())throw err(503,'StaffOS is connecting to Discord. Try again shortly.');
    if(!/^\d{16,22}$/.test(gid)||!session.guilds.includes(gid))throw err(403,'You do not have access to this server.');
    const guild=client.guilds.cache.get(gid);if(!guild)throw err(404,'StaffOS is not installed in this server.');
    const member=await guild.members.fetch({user:session.uid,force:true}).catch(()=>null);if(!member||member.user.bot)throw err(403,'Discord membership could not be verified.');
    const owner=guild.ownerId===session.uid,developer=!owner&&verifiedDeveloperMember(guild,session.uid,member,services.developerIds),canConfigure=owner||developer;let s=await db.read(gid);
    const rid=roleFor(s,roles(member));let scope=managerScope(s,rid,owner);
    if(!canConfigure&&(!scope||!s.configured))throw err(403,'Your Discord role is not configured for StaffOS management.');
    if((s.staff[session.uid]?.role??null)!==rid||!!s.staff[session.uid]?.active!==!!rid){await db.tx(gid,x=>syncStaff(x,session.uid,roleFor(x,roles(member))));s=await db.read(gid);scope=managerScope(s,roleFor(s,roles(member)),owner);}
    if(!scope&&!canConfigure)throw err(403,'Your management access has changed.');
    return {guild,member,owner,developer,canConfigure,uid:session.uid,s,scope};
  }
  const server=http.createServer(async(req,res)=>{
    const head={
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      ...(secure?{'Strict-Transport-Security':'max-age=31536000'}:{})
    };for(const [k,v] of Object.entries(head))res.setHeader(k,v);
    const json=(status,data)=>{if(res.headersSent)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    const redirect=(location,cookie)=>{if(cookie)res.setHeader('Set-Cookie',cookie);res.writeHead(303,{Location:location});res.end();};
    try{
      prune();const u=new URL(req.url,config.url),path=u.pathname,method=req.method;
      if(method==='GET'&&assets.has(path)){const a=assets.get(path);res.writeHead(200,{'Content-Type':a.type});return res.end(a.body);}
      if(method==='GET'&&path==='/health')return json(200,{ok:true,discordReady:client.isReady(),dashboardReady:!config.disabled});
      if(method==='GET'&&path==='/ready')return json(client.isReady()?200:503,{ready:client.isReady()});
      if(config.disabled){if(method==='GET'&&path==='/api/session')return json(200,{authenticated:false,dashboardReady:false,message:'The web server is running, but Discord sign-in is not configured. Ask the StaffOS host to set DASHBOARD_URL, DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET.'});return json(503,{error:'Dashboard sign-in is not configured.'});}
      if(method==='GET'&&path==='/auth/login'){
        if(pending.size>=1500)throw err(429,'Too many sign-in attempts. Try again in a few minutes.');
        const state=token(),nonce=token(),verifier=token(),challenge=createHash('sha256').update(verifier).digest('base64url');
        pending.set(state,{nonce,verifier,expires:Date.now()+10*60000});
        const params=new URLSearchParams({client_id:config.clientId,response_type:'code',redirect_uri:config.redirect,scope:'identify guilds',state,code_challenge:challenge,code_challenge_method:'S256'});
        return redirect('https://discord.com/oauth2/authorize?'+params.toString(),setCookie(authName,nonce,600,secure));
      }
      if(method==='GET'&&path==='/auth/callback'){
        const state=u.searchParams.get('state'),entry=pending.get(state);pending.delete(state);
        if(!entry||!safeEqual(cookies(req)[authName],entry.nonce)||Date.now()>entry.expires||u.searchParams.get('iss')&&u.searchParams.get('iss')!=='https://discord.com'||!u.searchParams.get('code'))return redirect('/?signin=failed',setCookie(authName,'',0,secure));
        try{
          const params=new URLSearchParams({grant_type:'authorization_code',code:u.searchParams.get('code'),redirect_uri:config.redirect,client_id:config.clientId,client_secret:config.secret,code_verifier:entry.verifier});
          const auth=await jsonFetch('https://discord.com/api/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params});
          if(!auth.access_token)throw err(502,'Discord authentication failed.');
          const headers={Authorization:'Bearer '+auth.access_token};
          const me=await jsonFetch(API+'/users/@me',{headers});const gs=await jsonFetch(API+'/users/@me/guilds?limit=200',{headers});
          if(!/^\d{16,22}$/.test(me.id)||!Array.isArray(gs))throw err(502,'Discord account could not be verified.');
          const previous=cookies(req)[sidName];if(previous)sessions.delete(previous);
          if(sessions.size>=5000)throw err(429,'Too many active dashboard sessions.');
          const sid=token();sessions.set(sid,{uid:me.id,name:clean(me.global_name||me.username,100),guilds:gs.map(g=>g.id),csrf:token(),expires:Date.now()+8*3600000});
          // The access token is deliberately not retained in session storage.
          return redirect('/',[setCookie(authName,'',0,secure),setCookie(sidName,sid,8*3600,secure)]);
        }catch(e){console.warn('Dashboard sign-in failed:',e.status??'oauth');return redirect('/?signin=failed',setCookie(authName,'',0,secure));}
      }
      const sid=cookies(req)[sidName],session=sessions.get(sid);
      if(method==='GET'&&path==='/api/session')return json(200,session?{authenticated:true,user:{id:session.uid,name:session.name},csrf:session.csrf}:{authenticated:false});
      if(!session)throw err(401,'Sign in with Discord first.');
      const t=Date.now();session.requests=(session.requests??[]).filter(v=>t-v<60000);if(session.requests.length>=120)throw err(429,'Too many requests. Refresh in a minute.');session.requests.push(t);
      if(method==='POST'){
        if(req.headers.origin!==config.url||!safeEqual(req.headers['x-staffos-csrf'],session.csrf))throw err(403,'Request verification failed. Refresh the dashboard.');
        if(path==='/api/logout'){sessions.delete(sid);res.setHeader('Set-Cookie',setCookie(sidName,'',0,secure));return json(200,{ok:true});}
      }
      if(method==='GET'&&path==='/api/guilds'){
        if(!client.isReady())throw err(503,'StaffOS is connecting to Discord. Refresh in a moment.');
        const possible=session.guilds.filter(g=>client.guilds.cache.has(g));const results=[];
        // Bound concurrency; every guild is checked with live membership.
        for(let n=0;n<possible.length;n+=5){const contexts=await Promise.all(possible.slice(n,n+5).map(g=>context(session,g).catch(()=>null)));for(const c of contexts)if(c)results.push({id:c.guild.id,name:c.guild.name,owner:c.owner,developer:c.developer,canConfigure:c.canConfigure,configured:c.s.configured});}
        return json(200,{guilds:results});
      }
      const match=/^\/api\/guild\/(\d{16,22})\/(state|action)$/.exec(path);
      if(match){
        const c=await context(session,match[1]);
        if(method==='GET'&&match[2]==='state')return json(200,webSnapshot(c,c.s,services.flags));
        if(method==='POST'&&match[2]==='action'){
          const body=await readBody(req);
          if(typeof body.action!=='string'||body.action.length>50)throw err(400,'Choose a valid action.');
          // Serialize browser retries per active session and server. A repeated request key
          // receives the original successful response, not another staff mutation.
          const requestId=req.headers['x-staffos-request-id'];
          if(requestId!==undefined&&(!/^[a-zA-Z0-9_-]{16,80}$/.test(requestId)))throw err(400,'Invalid request reference.');
          const key=match[1]+':'+requestId;
          session.mutations??=new Map();session.busyGuilds??=new Set();
          const signature=createHash('sha256').update(JSON.stringify(body)).digest('hex');
          const prior=requestId&&session.mutations.get(key);
          if(prior){if(prior.signature!==signature)throw err(409,'Request reference already used. Refresh before retrying.');return json(200,prior.result);}
          if(session.busyGuilds.has(match[1]))throw err(409,'A change is already being saved. Please wait.');
          session.busyGuilds.add(match[1]);
          try{const result=await webAction(c,body.action,body,services);
            if(requestId){if(session.mutations.size>=200)session.mutations.delete(session.mutations.keys().next().value);session.mutations.set(key,{signature,result});}
            return json(200,result);
          }catch(e){return json(400,{error:safeError(e)});}finally{session.busyGuilds.delete(match[1]);}
        }
      }
      return json(404,{error:'Page not found.'});
    }catch(e){if(!e.status)console.warn('Dashboard request:',e.message);return json(e.status??500,{error:e.status?e.message:'Unable to process this request. Try again.'});}
  });
  server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;server.maxRequestsPerSocket=200;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(config.port,'0.0.0.0',resolve);});console.log('StaffOS web '+(config.disabled?'setup page':'dashboard')+' listening on '+config.port);
  return server;
}
