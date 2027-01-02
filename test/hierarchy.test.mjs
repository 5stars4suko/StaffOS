import test from 'node:test';
import assert from 'node:assert/strict';
import { initial } from '../src/domain.mjs';
import { hierarchyRanks } from '../src/hierarchy.mjs';
import { detectStructure,autoSetupPanel } from '../src/onboarding.mjs';
import { webAction } from '../src/web-actions.mjs';
import { PermissionFlagsBits as flags } from '../scripts/fake-discord.mjs';
import {renderV2,countComponents} from '../src/components-v2.mjs';
const owner='100000000000000001',gid='900000000000000000';
const id=n=>String(200000000000000000n+BigInt(n));
const role=(n,name,position,managed=false)=>({id:id(n),name,position,managed});
function guild(roles){return {id:gid,ownerId:owner,roles:{cache:new Map(roles.map(r=>[r.id,r]))},channels:{cache:new Map()},members:{cache:new Map()}};}
function cfg(name,rank,manager=false){return {name,rank,manager,department:'General',quotas:{tasks:2},responsibilities:'Keep existing'};}
test('higher Discord roles always get higher StaffOS ranks even with equal positions and misleading names',()=>{
 const helper=role(1,'Helper',9),admin=role(2,'Admin',1),lead=role(3,'Manager',9),other=role(4,'Other',3),integration=role(5,'Bot',10,true);
 const g=guild([helper,admin,lead,other,integration]);
 const ranks=hierarchyRanks(g);assert(ranks.get(helper.id)>ranks.get(lead.id));assert(ranks.get(lead.id)>ranks.get(admin.id));
 const scan=detectStructure(g,initial());assert.deepEqual(scan.fresh.map(r=>r.name),['Helper','Manager','Admin']);
 assert(scan.fresh.every((r,i)=>i===0||r.rank<scan.fresh[i-1].rank));
 assert(!scan.fresh.some(r=>r.id===integration.id||r.id===other.id));
});
test('custom-named existing roles appear in rank sync; preview does not mutate state',()=>{
 const g=guild([role(1,'Helper',1),role(2,'Operations',3),role(3,'Administrator',2)]);
 const s=initial();s.config.roles[id(2)]=cfg('Operations',2,true);s.config.roles[id(1)]=cfg('Helper',99);
 const before=JSON.stringify(s),scan=detectStructure(g,s);
 assert.deepEqual(scan.rankChanges.map(r=>[r.id,r.from,r.to]),[[id(2),2,3],[id(1),99,1]]);
 const p=autoSetupPanel(g,s,flags,null,true),button=p.components.flatMap(r=>r.components).find(r=>r.label==='Apply & sync ranks');
 assert(button.custom_id.endsWith(scan.scanId));assert.equal(JSON.stringify(s),before);
});
test('reviewed web hierarchy sync preserves all other role settings, rejects stale confirmations and ordinary users',async()=>{
 const lower=role(1,'Helper',1),higher=role(2,'Admin',2),g=guild([lower,higher]);
 let s=initial();s.config.roles[lower.id]=cfg('Helper',50);s.config.roles[higher.id]=cfg('Admin',1,true);
 const db={read:async()=>structuredClone(s),tx:async(_gid,fn)=>{const x=structuredClone(s),out=await fn(x);s=x;return out;}},services={db,flags};
 const c={guild:g,owner:true,uid:owner,member:{roles:[]}},first=detectStructure(g,s);
 await assert.rejects(webAction({...c,owner:false,uid:'member'},'smart_hierarchy',{scanId:first.scanId,confirm:true},services),/access|owner/i);
 await assert.rejects(webAction(c,'smart_hierarchy',{scanId:first.scanId,confirm:false},services),/confirm/i);
 higher.position=0;await assert.rejects(webAction(c,'smart_hierarchy',{scanId:first.scanId,confirm:true},services),/changed/);
 higher.position=2;
 await webAction(c,'smart',{scanId:detectStructure(g,s).scanId,confirm:true},services);assert.equal(s.config.roles[lower.id].rank,50);
 await webAction(c,'smart_hierarchy',{scanId:detectStructure(g,s).scanId,confirm:true},services);
 assert.equal(s.config.roles[lower.id].rank,1);assert.equal(s.config.roles[higher.id].rank,2);assert.equal(s.config.roles[higher.id].manager,true);assert.equal(s.config.roles[lower.id].manager,false);
 assert.deepEqual(s.config.roles[higher.id].quotas,{tasks:2});assert.equal(s.config.roles[higher.id].responsibilities,'Keep existing');assert.equal(detectStructure(g,s).rankChanges.length,0);
});
test('maximum configured role count stays within Discord panel budgets and every rank change is listed',()=>{
 const roles=Array.from({length:25},(_,i)=>role(i+1,'Helper '+i,i+1)),g=guild(roles),s=initial();
 for(const r of roles)s.config.roles[r.id]=cfg(r.name,500);
 const p=autoSetupPanel(g,s,flags,null,true);const fields=p.embeds[0].fields.filter(f=>f.name.startsWith('Existing rank changes'));
 assert.equal(fields.map(f=>f.value).join('\n').split('\n').length,25);assert(fields.every(f=>f.value.length<=1024));const v2=renderV2(p);assert(v2);assert(countComponents(v2.components)<=40);
});
