import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/domain.mjs';
import * as U from '../src/ui.mjs';
import * as O from '../src/onboarding.mjs';

const staff='100000000000000001', manager='100000000000000002', helper='200000000000000001', admin='200000000000000002';
function fixture(){
  const s=D.initial();
  s.config.roles[helper]={name:'Helper',rank:1,department:'General',manager:false,trial:true,quotas:{tickets:4,days:5}};
  s.config.roles[admin]={name:'Administrator',rank:2,department:'General',manager:true,trial:false,quotas:{}};
  s.configured=true;D.syncStaff(s,staff,helper);D.syncStaff(s,manager,admin);return s;
}
function validate(p){
  const all=p.components.flatMap(r=>r.components);
  assert(p.components.length<=5);assert(p.components.every(r=>r.components.length>=1&&r.components.length<=5));
  const ids=all.map(c=>c.custom_id);assert.equal(new Set(ids).size,ids.length,'every message component needs a unique ID: '+p.embeds[0].title);
  for(const c of all){assert(c.custom_id.length<=100);if(c.type===2)assert(c.label&&c.label.length<=80);if(c.options){assert(c.options.length>=1&&c.options.length<=25);assert.equal(new Set(c.options.map(x=>x.value)).size,c.options.length);assert(c.max_values<=c.options.length);assert(c.min_values<=c.max_values);}}
  const e=p.embeds[0];assert(e.title.length<=256);assert(e.description.length<=4096);assert(e.fields.every(f=>f.name.length<=256&&f.value.length<=1024));assert(e.title.length+e.description.length+e.footer.text.length+e.fields.reduce((n,f)=>n+f.name.length+f.value.length,0)<=6000);
  assert.deepEqual(p.allowedMentions,{parse:[]});return p;
}
test('guided setup has five valid screens and prevents skipping without staff roles',()=>{
  const empty=D.initial();const first=validate(U.wizard(empty,5));assert(first.embeds[0].title.includes('1 / 5'));assert(first.components.flatMap(r=>r.components).find(x=>x.custom_id==='so|wizard|2').disabled);
  const s=fixture();for(let step=1;step<=5;step++){const p=validate(U.wizard(s,step));assert(p.embeds[0].title.includes(step+' / 5'));}
  validate(U.setup(empty,true));validate(U.setup(s,true));validate(U.managersPanel(s));validate(U.modulePanel(s));validate(U.channelPanel(s));
  assert(U.managersPanel(s).components[0].components[0].options.find(x=>x.value===admin).default);
});
test('dashboard navigation respects enabled modules and manager scope',()=>{
  const s=fixture(),ownerScope=D.managerScope(s,null,true),managerScope=D.managerScope(s,admin);
  const owner=validate(U.manage(s,ownerScope,'owner',true));
  const m=validate(U.manage(s,managerScope,manager,false));
  const routes=p=>p.components.flatMap(r=>r.components).map(x=>x.custom_id);
  assert(routes(owner).includes('so|audit'));assert(!routes(m).includes('so|audit'));assert(!routes(m).includes('so|setup'));
  assert(!routes(validate(U.staff(s,staff))).includes('so|manage'));
  assert(routes(validate(U.staff(s,manager,managerScope))).includes('so|manage'));
  for(const k of Object.keys(s.config.modules))s.config.modules[k]=false;
  validate(U.manage(s,ownerScope,'owner',true));validate(U.staff(s,staff));validate(U.staff(s,'nonstaff'));
  assert(!routes(U.manage(s,ownerScope,'owner',true)).includes('so|recruit'));
});
test('simple home and action hubs fit Discord limits, preserve owner gating and hide disabled features',()=>{
  const s=fixture(),ownerScope=D.managerScope(s,null,true),scope=D.managerScope(s,admin);
  const owner=validate(O.home(s,ownerScope,'owner',true)),m=validate(O.home(s,scope,manager,false));
  const routes=p=>p.components.flatMap(r=>r.components).map(x=>x.custom_id);
  assert(routes(owner).includes('so|setup'));assert(!routes(m).includes('so|setup'));
  assert(routes(m).includes('so|workhub'));assert(routes(m).includes('so|hirehub'));assert(routes(m).includes('so|goalhub'));
  for(const p of [O.workHub(s,scope,manager),O.goalHub(s,true),O.goalHub(s,false),O.hiringHub(s,scope,manager,false),O.moreTools(s,true),U.staff(s,staff),U.staffMore(s,staff)])validate(p);
  for(const k of Object.keys(s.config.modules))s.config.modules[k]=false;
  const empty=validate(O.home(s,ownerScope,'owner',true));assert(!routes(empty).includes('so|workhub'));assert(!routes(empty).includes('so|goalhub'));assert(!routes(empty).includes('so|hirehub'));
  validate(O.moreTools(s,true));validate(U.staff(s,staff));
  const g={roles:{cache:new Map([[helper,{id:helper,name:'Helper'}],[admin,{id:admin,name:'Administrator'}]])},channels:{cache:new Map()}};
  validate(O.setupStatus(g,s,{}));validate(O.autoSetupPanel(g,s,{}));
});
test('quota editor and staff detail component budgets',()=>{
  const s=fixture(),scope=D.managerScope(s,admin);
  for(const p of [U.roles(s),U.roleView(s,helper),U.quotaEditor(s,helper),U.person(s,staff,scope,manager,'Helper'),U.staff(s,staff)])validate(p);
  assert(U.bar(2,4,8).length===8);
});
test('lists provide previews, unique options, filters and stable pagination',()=>{
  const items=Array.from({length:26},(_,n)=>({label:'Staff '+n,value:String(n),detail:'Needs review'}));
  const p=validate(U.list('Inbox','Pending',items,'pickperson',1,'inbox',[],{pageArgs:['app']}));
  assert(p.embeds[0].description.includes('Page 2 of 3'));assert(p.embeds[0].description.includes('Staff 10'));
  const controls=p.components.flatMap(r=>r.components);
  assert(controls.find(c=>c.custom_id==='so|page|inbox|2|app'));
  assert(controls.find(c=>c.custom_id==='so|pickperson').options.length===10);
  validate(U.list('Empty','Nothing pending',[],'pickperson'));
});
test('inbox groups multiple recommendations for one member and excludes reports about the reviewer',()=>{
  const s=fixture();s.staff[staff].trial={status:'active',due:'2000-01-01'};
  s.staff[staff].strikes=Array.from({length:3},()=>({revoked:false}));s.ownReports.r={id:'r',status:'pending',reporter:staff,target:manager};
  const global=D.managerScope(s,null,true);
  const q=U.queueEntries(s,global,manager);
  assert.equal(q.filter(x=>x.kind==='person'&&x.id===staff).length,1);
  assert(q.find(x=>x.id===staff).label.includes('Disciplinary review'));
  assert(!q.some(x=>x.id==='r'));
});
