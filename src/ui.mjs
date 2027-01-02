import { MODULES,METRICS,week,progress,streak,activeStrikes,inbox,canPerson,canRole,nextRole,date,clean,shift } from './domain.mjs';

export const VERSION='2.1.0';
export const cid=(...parts)=>['so',...parts].join('|');
export const color=0x8E35F7;
const ICONS={manage:'\u{1F3E0}',staff:'\u{1F464}',setup:'\u2699\uFE0F',wizard:'\u{1F9ED}',team:'\u{1F465}',inbox:'\u{1F4E5}',quotas:'\u{1F4CA}',recruit:'\u{1F4CB}',tickets:'\u{1F3AB}',tasks:'\u2705',mytasks:'\u2705',taskpick:'\u2795',leaves:'\u{1F4C5}',myleave:'\u{1F4C5}',newleave:'\u{1F4C5}',reports:'\u{1F6E1}\uFE0F',progression:'\u{1F4C8}',training:'\u{1F393}',mytraining:'\u{1F393}',weekly:'\u{1F4CA}',audit:'\u{1F4DC}',roles:'\u{1F465}',setuproles:'\u2795',quickmanagers:'\u{1F513}',modules:'\u{1F9E9}',channels:'\u{1F4AC}',rules:'\u{1F4D8}',permissions:'\u{1F50E}',apply:'\u{1F4DD}',myapps:'\u{1F4CB}',handbook:'\u{1F4D6}',shiftpanel:'\u23F0',clockin:'\u23F0',clockout:'\u23F0',myhistory:'\u{1F4DC}',history:'\u{1F4DC}',findstaff:'\u{1F50D}',sync:'\u{1F504}'};
export const button=(label,...args)=>({type:2,style:2,label:clean(label,80),custom_id:cid(...args)});
export const primary=(label,...args)=>({...button(label,...args),style:1});
export const success=(label,...args)=>({...button(label,...args),style:3});
export const danger=(label,...args)=>({...button(label,...args),style:4});
export const disabled=(b,flag=true)=>({...b,disabled:flag});
export const row=(...components)=>({type:1,components});
const option=o=>({label:clean(o.label,100)||'Unnamed',value:String(o.value),...(o.detail?{description:clean(o.detail,100)}:{}),...(o.default!==undefined?{default:!!o.default}:{}),...(o.emoji?{emoji:{name:o.emoji}}:{})});
export const selector=(placeholder,route,options,...args)=>row({type:3,custom_id:cid(route,...args),placeholder:clean(placeholder,150),min_values:1,max_values:1,options:options.slice(0,25).map(option)});
export const multiSelector=(placeholder,route,options,...args)=>row({type:3,custom_id:cid(route,...args),placeholder:clean(placeholder,150),min_values:0,max_values:Math.min(25,options.length),options:options.slice(0,25).map(option)});
export const entity=(type,placeholder,route,args=[],max=1,types)=>row({type,custom_id:cid(route,...args),placeholder,min_values:1,max_values:max,...(types?{channel_types:types}:{})});
export const str=(s,n=1000)=>clean(s,n)||'—';
export const mention=u=>'<@'+u+'>';
export const role=r=>r?'<@&'+r+'>':'No staff role';
export const channel=c=>c?'<#'+c+'>':'Not configured';
const statusNames={pending:'Pending',open:'Open',interview:'Interview scheduled',evaluated:'Interview evaluated',submitted:'Awaiting verification',completed:'Completed',accepted:'Accepted',denied:'Denied',approved:'Approved',resolved:'Resolved',withdrawn:'Withdrawn',cancelled:'Cancelled',active:'Active',passed:'Passed',failed:'Failed',ended:'Ended',creating:'Creating'};
export const status=x=>statusNames[x]??String(x??'unknown').replaceAll('_',' ').replace(/^./,t=>t.toUpperCase());
const badge=x=>['accepted','approved','completed','resolved','passed'].includes(x)?'\u{1F7E2} '+status(x):['denied','failed','cancelled'].includes(x)?'\u{1F534} '+status(x):['pending','submitted','evaluated','interview','open'].includes(x)?'\u{1F7E1} '+status(x):'\u26AA '+status(x);
const field=(name,value,inline=false)=>({name,value,inline});
const safe=s=>clean(s,120).replace(/([*_~`|\\])/g,'\\$1').replace(/\r?\n/g,' ');
export const bar=(actual,target,size=8)=>{const n=target>0?Math.round(Math.min(1,Math.max(0,actual/target))*size):size;return '\u25A0'.repeat(n)+'\u25A1'.repeat(size-n);};
const quotaLines=p=>p.quotas.length?p.quotas.map(q=>'**'+q.label+'**  '+q.actual+'/'+q.target+'\n'+bar(q.actual,q.target)+'  '+(q.met?'\u2713 Met':(q.target-q.actual)+' remaining')).join('\n'): 'No weekly requirements configured.';
export function txt(title,description,fields=[],components=[],accent=color){
  const t=clean(title,256)||'StaffOS',d=str(description,3800),footer='StaffOS \u2022 '+VERSION;
  let budget=5900-t.length-d.length-footer.length;
  const fs=[];
  for(const f of fields.slice(0,25)){
    const n=str(f.name,256);
    if(budget<n.length+5)break;
    const v=str(f.value,Math.min(1000,budget-n.length));
    budget-=n.length+v.length;fs.push({name:n,value:v,inline:!!f.inline});
  }
  return {embeds:[{title:t,description:d,color:accent,fields:fs,footer:{text:footer}}],components:components.filter(r=>r?.components?.length).slice(0,5),allowedMentions:{parse:[]}};
}
export const back=(where='manage')=>row(button('\u2190 Back',where));
export function modal(name,route,args,fields){
  return {title:clean(name,45),custom_id:cid(route,...args),components:fields.slice(0,5).map(([key,label,opts={}])=>row({type:4,custom_id:key,label:clean(label,45),style:opts.long?2:1,required:opts.required!==false,max_length:opts.max??(opts.long?1000:100),...(opts.value!==undefined&&String(opts.value).length?{value:String(opts.value).slice(0,opts.max??(opts.long?1000:100))}:{}),...(opts.placeholder?{placeholder:clean(opts.placeholder,100)}:{})}))};
}
const roleEntries=s=>Object.entries(s.config.roles).sort((a,b)=>b[1].rank-a[1].rank);
const roleOptions=s=>roleEntries(s).map(([value,r])=>({label:r.name??value,value,detail:'Rank '+r.rank+' | '+r.department+(r.manager?' | Manager':'')}));
const managerOptions=s=>roleOptions(s).map(o=>({...o,default:!!s.config.roles[o.value].manager}));
const managerCount=s=>roleEntries(s).filter(([,r])=>r.manager).length;
const enabledCount=s=>Object.values(s.config.modules).filter(Boolean).length;
const featureCount=Object.keys(MODULES).length;
const moduleInfo={
 quotas:['Weekly targets','Track progress by staff role.'],applications:['Recruitment','Applications, interviews and decisions.'],tickets:['Support tickets','Private ticket channels and resolution credits.'],
 tasks:['Assignments','Assign work and verify evidence.'],discipline:['Discipline','Strikes and confidential staff reports.'],reviews:['Progression','Evaluations, promotions and trial reviews.'],
 leave:['Inactivity','Approve time off and adjust weekly quotas.'],training:['Training','Lessons and knowledge checks.'],reports:['Weekly reports','Scheduled performance summaries.'],
 audit:['Moderation credits','Track supported native audit actions.'],voice:['Voice attendance','Opt-in attendance minutes; no audio recorded.'],shifts:['Shift clock','Voluntary clock-in and clock-out.']
};
const moduleOptions=s=>Object.entries(MODULES).map(([value,label])=>({value,label:moduleInfo[value]?.[0]??label,detail:(s.config.modules[value]?'ON - select to disable. ':'OFF - select to enable. ')+(moduleInfo[value]?.[1]??''),emoji:s.config.modules[value]?'\u2705':'\u26AA'}));
const statusModule=s=>Object.entries(MODULES).map(([k,label])=>(s.config.modules[k]?'\u2705':'\u26AA')+' '+(moduleInfo[k]?.[0]??label));
export function modulePanel(s,step=null){
  const lines=statusModule(s),nav=step?[row(button('Choose recommended setup','featurepreset'),button('Previous','wizard',2),primary('Continue','wizard',4),button('Exit setup','setup'))]:[back('setup')];
  return txt(step?'Setup 3 / 5 \u2022 Features':'Settings \u2022 Features',(step?bar(3,5,5)+'\n':'')+'Start with recommended settings, or choose individual features below. Changes save immediately.',[field('Staff & operations',lines.slice(0,6).join('\n'),true),field('Support & reporting',lines.slice(6).join('\n'),true),field('Active features',enabledCount(s)+' of '+featureCount,true)],[selector('Enable or disable a feature','toggle',moduleOptions(s),...(step?['wizard']:[])),...nav]);
}
export function managersPanel(s,step=null){
  const options=managerOptions(s),nav=step?row(button('Previous','wizard',1),primary('Continue','wizard',3),button('Exit setup','setup')):back('setup');
  return txt(step?'Setup 2 / 5 \u2022 Management roles':'Settings \u2022 Management access',(step?bar(2,5,5)+'\n':'')+'Select **only the roles that should manage staff**. Other roles can still use personal profiles. Managers supervise lower ranks in their own department. Leave this empty for owner-only management.',[
    field('Managers selected',String(managerCount(s)),true),field('Configured roles',String(options.length),true),
    field('Current managers',options.filter(x=>x.default).map(x=>role(x.value)).join(' · ')||'Owner only')
  ],[...(options.length?[multiSelector('Choose management roles','setmanagers',options,...(step?['wizard']:[]))]:[]),row(button('Edit ranks & departments','roles'),...(managerCount(s)?[button('Use owner only','clearmanagers',...(step?['wizard']:[]))]:[])),nav]);
}
export function channelPanel(s,step=null){
  const navigation=step?row(button('Previous','wizard',3),primary('Review & finish','wizard',5),button('Exit setup','setup')):row(primary('Post public panel','postpanel'),button('Clear channel','channelclear'),button('Back','setup'));
  return txt(step?'Setup 4 / 5 \u2022 Channels':'Settings \u2022 Channels',(step?bar(4,5,5)+'\n':'')+'Choose where StaffOS should work. All three are optional; the rest of the bot works without them. Reports require a private text channel.',[
    field('Reports',channel(s.config.reportsChannel),true),field('Ticket category',channel(s.config.ticketCategory),true),field('Public panel',channel(s.config.publicPanel),true)
  ],[entity(8,'1. Weekly report channel','setchannel',['reportsChannel',...(step?['wizard']:[])],1,[0]),entity(8,'2. Support ticket category','setchannel',['ticketCategory',...(step?['wizard']:[])],1,[4]),entity(8,'3. Application / support panel channel','setchannel',['publicPanel',...(step?['wizard']:[])],1,[0]),navigation]);
}
export function wizard(s,step=1){
  step=Math.min(5,Math.max(1,Number(step)||1));const n=roleEntries(s).length;
  if(!n&&step>1)step=1;
  if(step===2)return managersPanel(s,true);
  if(step===3)return modulePanel(s,true);
  if(step===4)return channelPanel(s,true);
  if(step===5){
    const missing=[s.config.modules.reports&&!s.config.reportsChannel?'Weekly report channel not configured.':null,s.config.modules.tickets&&!s.config.ticketCategory?'Ticket category not configured.':null].filter(Boolean);
    return txt('Setup 5 / 5 \u2022 Review & launch',bar(5,5,5)+'\n**Ready to activate StaffOS.** Review your choices below. Optional settings can be changed later.',[
      field('Staff roles',String(n),true),field('Managers',managerCount(s)?String(managerCount(s)):'Owner only',true),field('Active features',enabledCount(s)+'/'+featureCount,true),
      field('Role hierarchy',roleEntries(s).map(([rid,r])=>role(rid)+' · rank '+r.rank+(r.manager?' · manager':'')).join('\n')),
      field('Optional reminders',missing.join('\n')||'Channels are ready.')
    ],[row(button('Edit roles & quotas','roles'),button('Check bot permissions','permissions')),row(button('Previous','wizard',4),success('Activate StaffOS','activate'),button('Exit setup','setup'))]);
  }
  return txt('Setup 1 / 5 \u2022 Staff roles',bar(1,5,5)+'\nStart with the Discord roles that identify your staff team. Select existing roles; none of their Discord permissions are changed.',[
    field('Tracked roles',String(n),true),field('Rank order','Starts from Discord role order',true),
    field('Selected roles',roleEntries(s).map(([rid])=>role(rid)).join(' · ')||'No roles selected yet.')
  ],[entity(6,'Choose up to 25 existing staff roles','addroles',['wizard'],25),row(button('Manage selected roles','roles'),disabled(primary('Continue','wizard',2),!n),button('Exit setup','setup'))]);
}
export function setup(s,owner){
  if(!owner)return txt('Setup is owner-only','Ask the Discord server owner to run /setup.',[],[row(button('My profile','staff'))],0xE0A657);
  const n=roleEntries(s).length,configured=s.configured;
  return txt(configured?'StaffOS \u2022 Server settings':'StaffOS \u2022 Get started',configured?'Manage the configuration for your staff team. Changes are saved immediately.':'**Set up your team in five simple steps.** Add staff roles, choose managers and features, then launch.',[
    field('Status',configured?'\u{1F7E2} Active':'\u{1F7E1} Setup needed',true),field('Staff roles',String(n),true),field('Modules',enabledCount(s)+' / '+featureCount,true),
    field('Management access',managerCount(s)?managerCount(s)+' management role(s)':'Owner only',true),field('Reports channel',channel(s.config.reportsChannel),true),field('Ticket category',channel(s.config.ticketCategory),true)
  ],[
    row(primary(configured?'Open Control Center':'Smart Setup',configured?'manage':'smartsetup'),button(configured?'Getting started':'Manual setup',configured?'gettingstarted':'wizard',...(configured?[]:[1])),...(configured?[button('Smart Setup','smartsetup')]:[])),
    row(button('Staff roles','roles'),button('Managers','quickmanagers'),button('Features','modules')),
    row(button('Channels','channels'),button('Rules & handbook','rules'),button('Permission check','permissions'),button('Help','help')),
    ...(!configured&&n?[row(success('Review & launch','wizard',5))]:[])
  ]);
}
export const scopedStaff=(s,scope,actor)=>Object.entries(s.staff).filter(([u,r])=>r.active&&canPerson(s,scope,u,actor)).sort((a,b)=>(s.config.roles[b[1].role]?.rank??0)-(s.config.roles[a[1].role]?.rank??0));
export function queueEntries(s,scope,actor){
  const map=new Map();
  for(const x of inbox(s,scope,actor)){
    const key=x.kind+':'+x.id;
    if(map.has(key)){const y=map.get(key);y.label+=' / '+x.label;}
    else map.set(key,{...x,key});
  }
  return [...map.values()];
}
export function manage(s,scope,actor,owner){
  if(!scope)return txt('Management access required','Your role is not configured to manage staff. Use your personal dashboard below.',[],[row(primary('My staff profile','staff'))],0xE0A657);
  if(!s.configured)return txt('Finish setup first','The server owner must complete setup before management is available.',[],[row(primary('Open setup','setup'))]);
  const team=scopedStaff(s,scope,actor), q=queueEntries(s,scope,actor),n=q.length, ps=team.map(([u])=>progress(s,u)).filter(p=>p.applicable),overdue=Object.values(s.tasks).filter(t=>['open','submitted'].includes(t.status)&&t.due<date()&&canPerson(s,scope,t.uid,actor)).length;
  const active=(k,label,route)=>s.config.modules[k]?button(label,route):null;
  const count=kind=>q.filter(x=>x.kind===kind).length;
  return txt('StaffOS \u2022 Management center','**Welcome to your management center.** Choose an action below. Only records in your management scope are shown.',[
    field('Staff in scope',String(team.length),true),field('Needs attention',n?String(n)+' pending':'All caught up',true),field('Quotas met',s.config.modules.quotas?(ps.filter(p=>p.met).length+'/'+ps.length+' staff'):'Disabled',true),
    field('Inbox breakdown',n?[['Applications','app'],['Leave','leave'],['Tasks','task'],['Reviews','person'],['Reports','report']].filter(([,k])=>count(k)).map(([l,k])=>l+': **'+count(k)+'**').join('  ·  '):'Nothing needs review right now.'),
    field('Overdue assignments',s.config.modules.tasks?String(overdue):'Disabled',true),field('Access',scope.global?'Server-wide':'Lower ranks · '+scope.department,true)
  ],[
    row(...[primary('Inbox'+(n?' ('+n+')':''),'inbox'),button('Staff team','team'),active('quotas','Quota overview','quotas')].filter(Boolean)),
    row(...[active('applications','Recruitment','recruit'),active('tickets','Support tickets','tickets'),active('tasks','Assignments','tasks')].filter(Boolean)),
    row(...[active('leave','Inactivity','leaves'),active('discipline','Staff reports','reports'),active('reviews','Progression','progression')].filter(Boolean)),
    row(...[active('training','Training','training'),active('reports','Weekly reports','weekly'),owner&&s.config.modules.audit?button('Audit history','audit'):null].filter(Boolean)),
    row(button('Control Center','manage'),button('My profile','staff'),...(owner?[button('Settings','setup')]:[]),button('Refresh','tools'),button('Help','help'))
  ]);
}
export function staff(s,uid,scope=null){
  const r=s.staff[uid];if(!s.configured||!r?.active)return staffMore(s,uid,scope);
  const m=s.config.modules,p=progress(s,uid),tasks=m.tasks?Object.values(s.tasks).filter(t=>t.uid===uid&&t.status==='open').length:0;
  const train=m.training?Object.values(s.training).filter(x=>x.role===r.role&&x.active&&!r.training[x.id]?.passed).length:0;
  const next=tasks?'You have '+tasks+' task'+(tasks===1?'':'s')+' to complete.':train?'You have '+train+' training lesson'+(train===1?'':'s')+' to finish.':'You are caught up on assigned work.';
  return txt('StaffOS - My staff profile',role(r.role)+'\n**'+next+'**',[
    ...(m.quotas?[field('My weekly goals',quotaLines(p))]:[]),
    ...(m.tasks?[field('Open tasks',String(tasks),true)]:[]),...(m.training?[field('Training left',String(train),true)]:[])
  ],[row(...[m.tasks?primary('My tasks'+(tasks?' ('+tasks+')':''),'mytasks'):null,m.leave?button('Request time off','newleave'):null,m.training?button('My training','mytraining'):null].filter(Boolean)),
     row(button('My responsibilities','handbook'),button('More personal tools','staffmore'),...(scope?[button('Management home','manage')]:[])),row(button('Refresh','staff'),button('Help','help'))]);
}
export function staffMore(s,uid,scope=null){
  if(!s.configured)return txt('StaffOS is not active','Ask your server owner to complete setup.');
  const r=s.staff[uid];
  if(!r?.active)return txt('StaffOS \u2022 Member center','You are not currently assigned a configured staff role. Available actions:',[],[row(...[s.config.modules.applications?primary('Apply for staff','apply'):null,s.config.modules.tickets&&s.config.ticketCategory?button('Get support','publicticket'):null,r?button('My history','myhistory'):null,scope?button('Management','manage'):null].filter(Boolean))]);
  const p=progress(s,uid),tasks=Object.values(s.tasks).filter(t=>t.uid===uid&&t.status==='open').length,train=Object.values(s.training).filter(x=>x.role===r.role&&x.active&&!r.training[x.id]?.passed).length,st=streak(s,uid),strikes=activeStrikes(r);
  const b=(k,x)=>s.config.modules[k]?x:null;
  const due=r.trial?.status==='active'?'Ends '+r.trial.due:r.trial?.status?status(r.trial.status):'Not on trial';
  return txt('StaffOS \u2022 My staff dashboard',role(r.role)+'\n'+str(s.config.roles[r.role]?.responsibilities,500),[
    field('Weekly progress',s.config.modules.quotas?quotaLines(p):'Quotas are disabled.'),
    field('Standing',strikes?'\u{1F7E1} '+strikes+'/'+s.config.strikeLimit+' strikes':'\u{1F7E2} Good standing',true),
    field('Promotion streak',s.config.modules.reviews?bar(st,s.config.promotionWeeks,5)+' '+st+'/'+s.config.promotionWeeks:'Disabled',true),
    field('Trial',due,true),field('Approved leave',p.leaveDays+' day(s) this week',true),
    field('My work',s.config.modules.tasks?tasks+' open assignment(s)':'Assignments disabled',true),field('Training',s.config.modules.training?train+' lesson(s) left':'Disabled',true)
  ],[
    row(...[b('tasks',primary('My tasks'+(tasks?' ('+tasks+')':''),'mytasks')),b('leave',button('Request time off','newleave')),b('training',button('Training'+(train?' ('+train+')':''),'mytraining'))].filter(Boolean)),
    row(...[b('leave',button('My leave requests','myleave')),b('shifts',button(r.clockIn?'Clock out / shifts':'Clock in / shifts','shiftpanel')),b('tickets',button('My tickets','mytickets'))].filter(Boolean)),
    row(button('Handbook','handbook'),button('My history','myhistory'),...(s.config.modules.discipline?[button('Report misconduct','makereport')]:[])),
    row(button('Back to my profile','staff'),button('Learn StaffOS','help'),...(scope?[button('Management','manage')]:[]))
  ]);
}
const parents={tasks:'workhub',taskpick:'workhub',quotas:'goalhub',recruit:'hirehub',progression:'tools',leaves:'tools',reports:'tools',tickets:'tools',training:'tools',weekly:'tools',recurring:'tasks',apply:'staff',myapps:'apply',archived:'team',openings:'recruit',mytasks:'staff',myleave:'staff',mytraining:'staff',mytickets:'staff'};
export function list(title,desc,items,route,page=0,home='manage',extra=[],options={}){
  const size=10,pages=Math.max(1,Math.ceil(items.length/size));page=Math.min(Math.max(Number(page)||0,0),pages-1);
  const sliced=items.slice(page*size,page*size+size),args=options.pageArgs??[],parent=options.parent??parents[home]??'manage';
  const lines=sliced.map((o,n)=>'**'+(page*size+n+1)+'. '+safe(o.label)+'**'+(o.detail?'\n'+safe(o.detail):'')).join('\n\n');
  const actions=[];
  if(sliced.length)actions.push(selector('Choose a record to open',route,sliced.map((o,n)=>({...o,label:(page*size+n+1)+'. '+o.label})),...(options.selectArgs??[])));
  const topics={team:'team',quotas:'quota',tasks:'tasks',mytasks:'personal',recurring:'tasks',recruit:'recruit',openings:'recruit',leaves:'leave',myleave:'personal',reports:'discipline',tickets:'tickets',mytickets:'personal',training:'training',mytraining:'personal',weekly:'reports',progression:'review'};
  actions.push(row(...(pages>1?[disabled(button('\u2190 Previous','page',home,page-1,...args),page===0),disabled(button('Next \u2192','page',home,page+1,...args),page===pages-1)]:[]),button('Refresh','page',home,page,...args),button('Back',parent),...(parent!=='manage'&&parent!=='staff'?[button('Home','manage')]:[])));
  return txt(title,desc+'\n\n'+(lines||'*No matching records.*')+'\n\n**'+items.length+' record'+(items.length===1?'':'s')+'**  ·  Page '+(page+1)+' of '+pages,[],[...extra,...actions]);
}
export function person(s,uid,scope,actor,name=null){
  if(!canPerson(s,scope,uid,actor))throw Error('You cannot manage this person.');
  const r=s.staff[uid],p=progress(s,uid),n=nextRole(s,r.role),opts=[{label:'Staff history & reviews',value:'history',detail:'View role changes, evaluations and notes'},{label:'Private management note',value:'note',detail:'Document an internal observation'}];
  if(r.active){
    if(s.config.modules.quotas)opts.push({label:'Verified manual credit',value:'credit',detail:'Record evidence-based activity'});
    if(s.config.modules.discipline)opts.push({label:'Issue strike',value:'strike'},{label:'Revoke a strike',value:'revokes'});
    if(s.config.modules.reviews)opts.push({label:'Create evaluation',value:'eval'},{label:'Review trial period',value:'trial'},{label:'Change staff role',value:'rolechange'},{label:'Offboard staff member',value:'offboard'});
    if(s.config.modules.tasks)opts.push({label:'Assign task',value:'assigntask'});
  }
  const quick=[r.active&&s.config.modules.tasks?primary('Assign task','assigntask',uid):null,r.active&&s.config.modules.reviews?button('Give feedback','eval',uid):null,r.active&&s.config.modules.quotas?button('Record work','credit',uid):null].filter(Boolean);
  return txt('Staff profile · '+(name??s.config.roles[r.role]?.name??'Archived staff'),mention(uid)+' · '+role(r.role)+'\n'+(r.active?'\u{1F7E2} Active':'\u26AA Archived')+' · Joined '+r.joined.slice(0,10),[
    field('Weekly goals',s.config.modules.quotas?quotaLines(p):'No weekly goals enabled'),field('Active strikes',String(activeStrikes(r)),true),field('Weeks meeting goals',streak(s,uid)+' weeks',true),
    field('Next rank',role(n),true),field('Trial',r.trial?.status==='active'?r.trial.due:status(r.trial?.status??'None'),true),field('Responsibilities',s.config.roles[r.role]?.responsibilities||'Not configured'),field('Completed work',String(Object.values(s.tasks).filter(t=>t.uid===uid&&t.status==='completed').length)+' verified task(s)',true),field('Approved inactivity',p.leaveDays+' day(s) this week',true),field('Training',String(Object.values(r.training??{}).filter(t=>t.passed).length)+' passed',true)
  ],[...(quick.length?[row(...quick)]:[]),selector('More staff actions','personaction',opts,uid),row(button('History','history',uid),button('Back to team',r.active?'team':'archived'),button('Management','manage'))]);
}
export function roles(s){
  const entries=roleOptions(s);
  const display=roleEntries(s).map(([rid,r])=>'**'+r.name+'** · Rank '+r.rank+' · '+r.department+(r.manager?' · Manager':'')+'\n'+role(rid)+' · '+Object.values(r.quotas??{}).filter(x=>x>0).length+' quota(s)');
  return txt('Settings \u2022 Staff roles','Select a role to edit its hierarchy, permissions, trial settings or quota targets.\n\n'+(display.join('\n\n')||'*No staff roles have been added.*'),[],[...(entries.length?[selector('Choose a role to configure','roleview',entries)]:[]),row(primary('Add existing roles','setuproles'),button('Choose managers','quickmanagers'),button('Back','setup'))]);
}
export function roleView(s,rid){
  const r=s.config.roles[rid];if(!r)throw Error('Staff role no longer exists.');
  return txt('Settings \u2022 '+r.name,role(rid),[field('Rank',String(r.rank),true),field('Department',r.department,true),field('Management access',r.manager?'\u2705 Enabled':'Off',true),field('Trial role',r.trial?'\u2705 Enabled':'Off',true),field('Minimum staffing',String(r.target??0),true),field('Responsibilities',r.responsibilities||'Not set'),field('Weekly quotas',Object.entries(r.quotas??{}).filter(([,v])=>v>0).map(([k,v])=>METRICS[k]+': **'+v+'**').join('\n')||'No quotas assigned')],[row(primary('Edit role details','editrole',rid),button('Set weekly goals','editquota',rid),button('Staffing target','stafftarget',rid)),row(button(r.manager?'Disable management':'Enable management','togglemanager',rid),button(r.trial?'Disable trial role':'Enable trial role','toggletrial',rid)),row(danger('Stop tracking role','removerole',rid),button('Back to roles','roles'))]);
}
export function quotaEditor(s,rid,all=false){
  const r=s.config.roles[rid];if(!r)throw Error('Staff role no longer exists.');
  const targets=r.quotas??{},m=s.config.modules,byModule={tasks:'tasks',tickets:'tickets',moderation:'audit',applications:'applications',interviews:'applications',voice:'voice',shift:'shifts'};
  const descriptions={tasks:'Completed and verified assignments',days:'Days with recorded activity',tickets:'Resolved StaffOS tickets',manual:'Verified work recorded by a manager',moderation:'Supported moderation actions',applications:'Decided staff applications',interviews:'Recorded interview evaluations',voice:'Opt-in tracked voice minutes',shift:'Voluntary clocked minutes'};
  const metricKeys=all?Object.keys(METRICS):[...new Set(['days','tasks','tickets','manual',...Object.keys(targets)])].filter(k=>METRICS[k]&&(!byModule[k]||m[byModule[k]]||targets[k]>0));
  const summary=Object.entries(targets).filter(([k,n])=>METRICS[k]&&n>0).map(([k,n])=>'**'+METRICS[k]+'**: '+n+' per week').join('\n')||'No goals yet. Choose a target below, or use suggested starter goals.';
  return txt(r.name+' weekly goals (quotas)','Choose what staff must complete each week. Enter 0 to remove a goal.',[
    field('Current targets',summary),
    ...(!all?[field('How they count','Tasks count after verification. Active days count supported recorded work, not just being online. Approved time off adjusts goals.')]:[])
  ],[selector('Choose a goal to set','quotametric',metricKeys.map(value=>({value,label:METRICS[value],detail:descriptions[value]+' - '+(targets[value]||'not set')})),rid),
  row(...(!Object.values(targets).some(v=>v>0)?[primary('Use suggested goals','starterquota',rid)]:[]),button(all?'Common goals':'All goal types',all?'editquota':'allquotas',rid),button('Advanced bulk edit','editquotaadvanced',rid)),
  row(button('Back to roles','roleview',rid),button('Weekly goals','goalhub'),button('Home','manage'))]);
}
export function appView(s,a){
  const fields=[field('Applicant',mention(a.uid),true),field('Status',badge(a.status),true),field('Position',role(a.role),true),...a.questions.map((q,i)=>field(q,clean(a.answers[i],400)||'No response'))];
  if(a.interview)fields.push(field('Interview',a.interview.when+'\n'+a.interview.notes));
  if(a.review)fields.push(field('Interview evaluation',a.review.score+'/10 · '+a.review.notes));
  if(a.decision)fields.push(field('Decision',a.decision.reason));
  const pending=['pending','interview','evaluated'].includes(a.status);
  return txt('Recruitment \u2022 '+a.position,'Submitted '+a.created.slice(0,10),fields,[...(pending?[row(primary('Schedule interview','interview',a.id),button('Record evaluation','appscore',a.id)),row(success('Accept application','appdecision',a.id,'accepted'),danger('Deny application','appdecision',a.id,'denied'))]:a.status==='accepted'&&!a.roleAssigned?[row(primary('Assign position role','appassign',a.id))]:[]),row(button('Full answers','appanswers',a.id),button('Back to recruitment','recruit'))],a.status==='accepted'?0x42BF89:a.status==='denied'?0xD96877:color);
}
export function taskView(t,manager){
  return txt('Assignment \u2022 '+t.title,t.details,[field('Assigned to',mention(t.uid),true),field('Due',t.due,true),field('Status',badge(t.status),true),field('Submission',t.submission||'No submission'),field('Review feedback',t.note||'None'),...(manager&&t.history?.length?[field('Recent task history',t.history.slice(-6).map(x=>x.at.slice(0,10)+' · '+status(x.action)+(x.detail?' — '+clean(x.detail,100):'')).join('\n'))]:[])],[...(manager&&['open','submitted'].includes(t.status)?[row(...(t.status==='submitted'?[success('Verify completion','taskapprove',t.id),button('Return for revision','taskreturn',t.id)]:[]),button('Reassign','taskreassign',t.id),danger('Cancel task','taskcancel',t.id))]:!manager&&t.status==='open'?[row(primary('Submit completion','tasksubmit',t.id))]:[]),back(manager?'tasks':'mytasks')],t.status==='completed'?0x42BF89:color);
}
export function leaveView(l,manager){
  return txt('Inactivity request',l.reason,[field('Member',mention(l.uid),true),field('Dates',l.from+' to '+l.to,true),field('Status',badge(l.status),true),field('Decision',l.note||'Pending')],[...(manager&&l.status==='pending'?[row(success('Approve leave','leavedecl',l.id,'approved'),danger('Deny leave','leavedecl',l.id,'denied'))]:!manager&&l.status==='pending'?[row(danger('Withdraw','leavewithdraw',l.id))]:[]),back(manager?'leaves':'myleave')],l.status==='approved'?0x42BF89:l.status==='denied'?0xD96877:color);
}
export function ticketView(t,staff,canClaim=staff,canResolve=staff){
  return txt('Support ticket \u2022 '+t.title,t.details,[field('Requester',mention(t.uid),true),field('Status',badge(t.status),true),field('Assigned',t.claimed?mention(t.claimed):'Unclaimed',true),field('Channel',channel(t.channel),true)],[...(t.status==='open'&&(canClaim||canResolve)?[row(...(canClaim?[primary('Claim ticket','ticketclaim',t.id)]:[]),...(canResolve?[success('Resolve ticket','ticketresolve',t.id)]:[]))]:[]),back(staff?'tickets':'mytickets')],t.status==='resolved'?0x42BF89:color);
}


