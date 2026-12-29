import { MODULES,METRICS,week,progress,streak,activeStrikes,inbox,canPerson,canRole,nextRole,date,clean } from './domain.mjs';

export const cid=(...parts)=>['so',...parts].join('|');
export const color=0x8B71D6;
export const button=(label,...args)=>({type:2,style:2,label:clean(label,80),custom_id:cid(...args)});
export const primary=(label,...args)=>({...button(label,...args),style:1});
export const danger=(label,...args)=>({...button(label,...args),style:4});
export const row=(...components)=>({type:1,components});
export const selector=(placeholder,route,options,...args)=>row({type:3,custom_id:cid(route,...args),placeholder:clean(placeholder,150),min_values:1,max_values:1,options:options.slice(0,25).map(o=>({label:clean(o.label,100)||'Unnamed',value:String(o.value),...(o.detail?{description:clean(o.detail,100)}:{})}))});
export const entity=(type,placeholder,route,args=[],max=1,types)=>row({type,custom_id:cid(route,...args),placeholder,min_values:1,max_values:max,...(types?{channel_types:types}:{})});
export const str=(s,n=1000)=>clean(s,n)||'—';
export const mention=u=>'<@'+u+'>';
export const role=r=>r?'<@&'+r+'>':'No staff role';
export const channel=c=>c?'<#'+c+'>':'Not configured';
export const status=x=>String(x??'unknown').replaceAll('_',' ');
export function txt(title,description,fields=[],components=[]){
  const t=clean(title,256)||'StaffOS',d=str(description,3800), footer='StaffOS • 1.0.0';
  let budget=5900-t.length-d.length-footer.length;
  const fs=[];
  for(const f of fields.slice(0,25)){
    const n=str(f.name,256);
    if(budget<n.length+5)break;
    const v=str(f.value,Math.min(1000,budget-n.length));
    budget-=n.length+v.length;fs.push({name:n,value:v,inline:!!f.inline});
  }
  return {embeds:[{title:t,description:d,color,fields:fs,footer:{text:footer}}],components:components.slice(0,5),allowedMentions:{parse:[]}};
}
export const back=(where='manage')=>row(button('Back',where));
export function modal(name,route,args,fields){
  return {title:clean(name,45),custom_id:cid(route,...args),components:fields.slice(0,5).map(([key,label,opts={}])=>row({type:4,custom_id:key,label:clean(label,45),style:opts.long?2:1,required:opts.required!==false,max_length:opts.max??(opts.long?1000:100),...(opts.value!==undefined&&String(opts.value).length?{value:String(opts.value).slice(0,opts.max??(opts.long?1000:100))}:{}),...(opts.placeholder?{placeholder:clean(opts.placeholder,100)}:{})}))};
}
const field=(name,value,inline=false)=>({name,value,inline});
export function setup(s,owner){
  if(!owner) return txt('Setup is owner-only','Ask the Discord server owner to run /setup.');
  return txt('StaffOS • Setup','1. Add your existing staff roles.\n2. Configure rank, manager access and responsibilities.\n3. Choose modules and channels.\n4. Finish and open your dashboard.',[
    field('Staff roles',String(Object.keys(s.config.roles).length),true),field('Modules enabled',String(Object.values(s.config.modules).filter(Boolean).length),true),field('Status',s.configured?'Active':'Not activated',true)
  ],[row(primary('Add staff roles','setuproles'),button('Choose managers','quickmanagers'),button('Role settings','roles'),button('Modules','modules')),row(button('Channels','channels'),button('Rules & handbook','rules'),button('Permission check','permissions')),row(primary(s.configured?'Open dashboard':'Finish setup',s.configured?'manage':'activate'))]);
}
export function manage(s,scope,actor,owner){
  if(!scope) return txt('Management access required','Ask the owner to configure your staff role as a manager. Your personal dashboard is /staff.');
  if(!s.configured) return txt('Finish setup first','The server owner must complete /setup.');
  const n=inbox(s,scope,actor).length;
  const opts=[{label:'Staff team',value:'team'},{label:'Management inbox ('+n+')',value:'inbox'}];
  const pairs=[['quotas','Quota overview','quotas'],['applications','Applications & interviews','recruit'],['tickets','Support tickets','tickets'],['tasks','Assignments','tasks'],['leave','Inactivity requests','leaves'],['discipline','Misconduct reports','reports'],['reviews','Progression & evaluations','progression'],['training','Training academy','training'],['reports','Performance reports','weekly'],['audit','Audit history','audit']];
  for(const [k,label,value] of pairs) if(s.config.modules[k])opts.push({label,value});
  if(owner)opts.push({label:'Server settings',value:'setup'});
  return txt('StaffOS • Management','Select a section. Your permissions determine which staff members and records you can manage.',[field('Team access',scope.global?'Server-wide':'Lower-ranked staff in '+scope.department,true),field('Pending attention',String(n),true)],[selector('Open a management section','nav',opts),row(primary('Management inbox','inbox'),button('Staff team','team'),button('My profile','staff'))]);
}
export function staff(s,uid){
  if(!s.configured)return txt('StaffOS is not active','Ask your server owner to complete setup.');
  const r=s.staff[uid]; if(!r?.active)return txt('StaffOS • Member','You are not currently assigned a configured staff role.',[],[row(primary('Apply for staff','apply'),...(s.config.modules.tickets&&s.config.ticketCategory?[button('Get support','publicticket')]:[]),...(s.staff[uid]?[button('My history','myhistory')]:[]))]);
  const p=progress(s,uid);
  const opts=[{label:'Staff handbook',value:'handbook'},{label:'My history',value:'myhistory'}];
  for(const [k,l,v] of [['tasks','My tasks','mytasks'],['leave','Request or view inactivity','myleave'],['training','My training','mytraining'],['discipline','Report staff misconduct','makereport'],['tickets','Support tickets','mytickets'],['shifts','Clock in / out','shiftpanel']])if(s.config.modules[k])opts.push({label:l,value:v});
  return txt('StaffOS • Your staff profile',role(r.role)+'\n'+str(s.config.roles[r.role]?.responsibilities,600),[
    field('Weekly quota • UTC Monday',!p.quotas.length?'No quotas assigned.':p.quotas.map(q=>q.label+': '+q.actual+'/'+q.target+(q.met?' ✓':'')).join('\n')),
    field('Active strikes',activeStrikes(r)+' / '+s.config.strikeLimit,true),field('Promotion streak',streak(s,uid)+' / '+s.config.promotionWeeks+' completed weeks',true),
    field('Trial',r.trial?.status==='active'?'Ends '+r.trial.due:r.trial?.status??'Not in trial',true),
    field('Approved leave',p.leaveDays+' days this week',true)
  ],[selector('Open your staff tools','nav',opts),row(button('Refresh','staff'),button('Open management','manage'))]);
}
export function list(title,desc,items,route,page=0,home='manage',extra=[]){
  const pages=Math.max(1,Math.ceil(items.length/20)); page=Math.min(Math.max(Number(page)||0,0),pages-1);
  const sliced=items.slice(page*20,page*20+20);
  const rows=[];
  if(sliced.length)rows.push(selector('Select a record',route,sliced));
  rows.push(row(...(page>0?[button('Previous','page',home,page-1)]:[]),...(page<pages-1?[button('Next','page',home,page+1)]:[]),button('Back',home==='apply'||home==='myapps'?'apply':home.startsWith('my')?'staff':'manage')));
  return txt(title,desc+'\n\n'+items.length+' record(s) • Page '+(page+1)+'/'+pages,[],[...extra,...rows]);
}
export const scopedStaff=(s,scope,actor)=>Object.entries(s.staff).filter(([u,r])=>r.active&&canPerson(s,scope,u,actor)).sort((a,b)=>(s.config.roles[b[1].role]?.rank??0)-(s.config.roles[a[1].role]?.rank??0));
export function person(s,uid,scope,actor){
  if(!canPerson(s,scope,uid,actor)) throw Error('You cannot manage this person.');
  const r=s.staff[uid],p=progress(s,uid),n=nextRole(s,r.role);
  const opts=[{label:'Staff history & reviews',value:'history'},{label:'Verified manual credit',value:'credit'},{label:'Private management note',value:'note'}];
  if(s.config.modules.discipline)opts.push({label:'Issue strike',value:'strike'},{label:'Revoke a strike',value:'revokes'});
  if(s.config.modules.reviews)opts.push({label:'Create evaluation',value:'eval'},{label:'Review trial period',value:'trial'},{label:'Change assigned staff role',value:'rolechange'},{label:'Offboard staff member',value:'offboard'});
  if(s.config.modules.tasks)opts.push({label:'Assign task',value:'assigntask'});
  return txt('Staff member • '+uid,mention(uid)+' • '+role(r.role)+'\nJoined '+r.joined.slice(0,10),[
    field('Quota progress',p.quotas.map(q=>q.label+': '+q.actual+'/'+q.target).join('\n')||'No quota configured'),
    field('Active strikes',String(activeStrikes(r)),true),field('Completed aligned weeks',String(streak(s,uid)),true),field('Next rank',role(n),true),field('Trial',r.trial?.status==='active'?r.trial.due:r.trial?.status??'None',true)
  ],[selector('Staff member actions','personaction',opts,uid),row(button('Back to team','team'),button('Management','manage'))]);
}
export function roles(s){
  const entries=Object.entries(s.config.roles).sort((a,b)=>b[1].rank-a[1].rank).map(([v,r])=>({label:r.name??v,value:v,detail:'Rank '+r.rank+' • '+r.department+(r.manager?' • Manager':'')}));
  return txt('Staff roles','Rank values define StaffOS authority independently of Discord. Larger ranks are senior. Managers can only see or manage lower ranks in their own department; use * for cross-department managers.',[],[...(entries.length?[selector('Select a staff role','roleview',entries)]:[]),row(primary('Add existing roles','setuproles'),button('Back','setup'))]);
}
export function roleView(s,rid){
  const r=s.config.roles[rid];if(!r)throw Error('Staff role no longer exists.');
  return txt('Configure staff role',role(rid)+'\nQuota keys: '+Object.keys(METRICS).join(', '),[field('Rank',String(r.rank),true),field('Department',r.department,true),field('Manager / trial',(r.manager?'Yes':'No')+' / '+(r.trial?'Yes':'No'),true),field('Responsibilities',r.responsibilities||'Not set'),field('Minimum staffing target',String(r.target??0),true),field('Quotas',Object.entries(r.quotas).map(([k,v])=>METRICS[k]+': '+v).join('\n')||'No quotas assigned')],[row(primary('Edit role','editrole',rid),button('Edit quotas','editquota',rid),button('Staffing target','stafftarget',rid),danger('Remove role','removerole',rid)),back('roles')]);
}
export function appView(s,a){
  const fields=[field('Applicant',mention(a.uid),true),field('Status',status(a.status),true),field('Position',role(a.role),true),...a.questions.map((q,i)=>field(q,clean(a.answers[i],400)||'No response'))];
  if(a.interview)fields.push(field('Interview',a.interview.when+'\n'+a.interview.notes));
  if(a.review)fields.push(field('Interview evaluation',a.review.score+'/10 • '+a.review.notes));
  if(a.decision)fields.push(field('Decision',a.decision.reason));
  const pending=['pending','interview','evaluated'].includes(a.status);
  return txt('Application • '+a.position,'Submitted '+a.created.slice(0,10),fields,[...(pending?[row(primary('Schedule interview','interview',a.id),button('Record evaluation','appscore',a.id)),row(primary('Accept','appdecision',a.id,'accepted'),danger('Deny','appdecision',a.id,'denied'))]:a.status==='accepted'&&!a.roleAssigned?[row(primary('Assign position role','appassign',a.id))]:[]),row(button('Full answers','appanswers',a.id),button('Back','recruit'))]);
}
export function taskView(t,manager){
  return txt('Task • '+t.title,t.details,[field('Assigned to',mention(t.uid),true),field('Due',t.due,true),field('Status',status(t.status),true),field('Submission',t.submission||'No submission'),field('Review feedback',t.note||'None')],[...(manager&&['open','submitted'].includes(t.status)?[row(...(t.status==='submitted'?[primary('Verify completion','taskapprove',t.id),button('Return for revision','taskreturn',t.id)]:[]),button('Reassign','taskreassign',t.id),danger('Cancel','taskcancel',t.id))]:!manager&&t.status==='open'?[row(primary('Submit completion','tasksubmit',t.id))]:[]),back(manager?'tasks':'staff')]);
}
export function leaveView(l,manager){
  return txt('Inactivity request',l.reason,[field('Member',mention(l.uid),true),field('Dates',l.from+' to '+l.to,true),field('Status',status(l.status),true),field('Decision',l.note||'Pending')],[...(manager&&l.status==='pending'?[row(primary('Approve','leavedecl',l.id,'approved'),danger('Deny','leavedecl',l.id,'denied'))]:!manager&&l.status==='pending'?[row(danger('Withdraw','leavewithdraw',l.id))]:[]),back(manager?'leaves':'staff')]);
}
export function ticketView(t,staff){
  return txt('Ticket • '+t.title,t.details,[field('Requester',mention(t.uid),true),field('Status',status(t.status),true),field('Assigned',t.claimed?mention(t.claimed):'Unclaimed',true),field('Channel',channel(t.channel),true)],[...(staff&&t.status==='open'?[row(primary('Claim','ticketclaim',t.id),button('Resolve','ticketresolve',t.id))]:[]),back(staff?'tickets':'staff')]);
}
