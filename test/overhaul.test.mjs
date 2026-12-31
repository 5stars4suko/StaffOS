import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/domain.mjs';
import * as U from '../src/ui.mjs';
import * as O from '../src/onboarding.mjs';
import { renderV2,countComponents } from '../src/components-v2.mjs';
import { hydrateState } from '../src/migration.mjs';
import { createAssignment, generateRecurring } from '../src/recurring.mjs';
import { recordTaskEvent,reassignTask,overdueGroups,reserveTaskReminder,recordReminderResult } from '../src/tasks.mjs';
import { safeError,recentDiagnostics } from '../src/diagnostics.mjs';
import { webAction,webSnapshot } from '../src/web-actions.mjs';
import { PermissionFlagsBits as flags } from '../scripts/fake-discord.mjs';
const gid='900000000000000000',owner='100000000000000001',a='100000000000000002',b='100000000000000003',helper='200000000000000001',mgr='200000000000000002';
const role=(name,rank,manager=false)=>({name,rank,department:'General',manager,quotas:{},responsibilities:'Review reports'});
function fixture(){
 const s=D.initial();s.configured=true;s.config.roles[helper]=role('Helper',1);D.syncStaff(s,a,helper);D.syncStaff(s,b,helper);return s;
}
const walk=components=>components.flatMap(c=>[c,...walk(c.components??[]),...(c.accessory?[c.accessory]:[])]);
function validateV2(payload,source){
 assert(payload);assert.equal(payload.flags,32768);assert.equal(payload.components[0].type,17);
 const all=walk(payload.components),text=all.filter(x=>x.type===10);
 assert(countComponents(payload.components)<=40);assert(text.reduce((n,x)=>n+x.content.length,0)<=4000);
 const control=all.filter(x=>x.custom_id),original=source.components.flatMap(r=>r.components).filter(x=>x.custom_id);
 assert.deepEqual(control.map(x=>x.custom_id).sort(),original.map(x=>x.custom_id).sort());
 assert.equal(new Set(control.map(x=>x.custom_id)).size,control.length);
 assert.deepEqual(payload.allowedMentions,{parse:[]});
}
test('V2 panels preserve actions, text, privacy and official component budgets',()=>{
 const s=fixture(),scope=D.managerScope(s,null,true),panels=[O.home(s,scope,owner,true),U.person(s,a,scope,owner),U.quotaEditor(s,helper),O.workHub(s,scope,owner),O.hiringHub(s,scope,owner,true),U.staff(s,a)];
 for(const p of panels)validateV2(renderV2(p,'Saved.'),p);
 const p=U.txt('Simple action','Choose below.',[],[U.row(U.primary('Continue','team'))]);
 const v=renderV2(p);validateV2(v,p);assert.equal(v.components[0].components[0].type,9);assert.equal(v.components[0].components[0].accessory.custom_id,'so|team');
 const h=O.home(s,scope,owner,true);const branded=renderV2(h,null,true,{brandUrl:'https://example.test/brand-logo'});validateV2(branded,h);assert.equal(branded.components[0].components[0].accessory.type,11);
 const large=U.txt('Full record','x'.repeat(3700),[{name:'Long evidence',value:'y'.repeat(900)}],[U.back()]);
 assert.equal(renderV2(large),null,'long records use explicit legacy fallback rather than losing evidence');
 assert(!('embeds' in renderV2(p,null,false)));
});
test('older state is hydrated additively without overwriting records or management roles',()=>{
 const s=fixture();s.schema=1;s.config.modules.voice=false;s.config.roles[helper].manager=false;s.staff[a].notes.push({body:'Retained note'});s.extra={unknown:'preserve'};
 delete s.recurringTasks;delete s.taskReminders;delete s.staff[a].training;delete s.config.lastRosterSync;
 const old=structuredClone(s);hydrateState(s);
 assert.deepEqual(s.extra,old.extra);assert.deepEqual(s.staff[a].notes,old.staff[a].notes);assert.equal(s.config.roles[helper].manager,false);assert.equal(s.config.modules.voice,false);
 assert.deepEqual(s.recurringTasks,{});assert.deepEqual(s.taskReminders,{});assert.deepEqual(s.staff[a].training,{});
 assert.equal(s.schema,1);assert.deepEqual(s.ledger,old.ledger);
});
test('task evidence is retained across reassignment and overdue reminders are once daily',()=>{
 const s=fixture();const t=createAssignment(s,{uid:a,actor:owner,title:'Review queue',details:'Provide evidence',due:D.date()});
 t.due=D.shift(D.date(),-1);assert.equal(overdueGroups(s)[0].uid,a);
 assert(reserveTaskReminder(s,a));assert(!reserveTaskReminder(s,a));recordReminderResult(s,a,false);assert.equal(s.taskReminders[a].status,'not_delivered');
 t.status='submitted';t.submission='Verified evidence';recordTaskEvent(t,a,'Submitted',t.submission);reassignTask(t,owner,b);
 assert.equal(t.status,'open');assert.equal(t.submission,'');assert.equal(t.history.at(-1).previousSubmission,'Verified evidence');
 assert.equal(overdueGroups(s)[0].uid,b);assert(reserveTaskReminder(s,b));recordReminderResult(s,b,true);
 assert.equal(s.taskReminders[b].status,'sent');assert.equal(overdueGroups(s).length,0);
 assert.equal(overdueGroups(s,D.shift(D.date(),1))[0].uid,b);s.config.alerts=false;assert.equal(overdueGroups(s).length,0);
});
test('malformed legacy recurrence pauses without hanging the maintenance worker',()=>{
 const s=fixture();s.recurringTasks.bad={id:'bad',uid:a,createdBy:owner,active:true,nextOpen:D.date(),nextDue:D.date(),intervalDays:0};
 assert.deepEqual(generateRecurring(s,owner),[]);assert.equal(s.recurringTasks.bad.active,false);
});
test('reviewed Auto Setup is immutable, scoped, capacity bounded and protects valid destinations',async()=>{
 let s=D.initial();const r={id:helper,name:'Helper',position:1,managed:false},m={id:mgr,name:'Manager',position:10,managed:false};
 const ch={id:'300000000000000001',name:'staff-reports',type:0,permissionsFor:()=>({has:()=>false})};
 const g={id:gid,name:'Server',ownerId:owner,memberCount:2,roles:{cache:new Map([[r.id,r],[m.id,m]]),everyone:{id:gid}},channels:{cache:new Map([[ch.id,ch]])},members:{cache:new Map([[a,{id:a,user:{bot:false},roles:[helper]}]])}};
 const c={uid:owner,owner:true,guild:g,member:{roles:[]}};
 const db={read:async()=>structuredClone(s),tx:async(_g,fn)=>{const x=structuredClone(s),out=await fn(x);s=x;return out;}};
 const services={db,flags,dm:async()=>true};
 const snapshot=webSnapshot(c,s,flags);assert.equal(snapshot.smart.fresh.find(x=>x.id===helper).members,1);
 assert.equal(snapshot.smart.fresh.length,2);assert.equal(snapshot.smart.channels.reportsChannel.id,ch.id);
 const oldScan=snapshot.smart.scanId;m.name='Senior Manager';
 await assert.rejects(webAction(c,'smart',{scanId:oldScan,confirm:true},services),/changed/);assert.deepEqual(s.config.roles,{});
 const scan=O.detectStructure(g,s,flags);await assert.rejects(webAction(c,'smart',{scanId:scan.scanId,confirm:false},services),/confirm/);
 await webAction(c,'smart',{scanId:scan.scanId,confirm:true},services);
 assert.equal(s.config.roles[mgr].manager,false);assert.equal(s.config.reportsChannel,ch.id);
 assert.equal(O.detectStructure(g,s,flags).channels.reportsChannel,undefined);
 assert.notEqual(O.detectStructure(g,s,flags).scanId,oldScan);
});
test('diagnostics do not echo transport errors or secrets to a user',()=>{
 const error=Object.assign(Error('secret database connection string'),{code:'ECONNREFUSED'});const output=safeError(error);
 assert.match(output,/Reference:/);assert(!output.includes('secret'));assert.equal(recentDiagnostics()[0].code,'ECONNREFUSED');
});
