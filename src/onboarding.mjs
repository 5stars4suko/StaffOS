import * as D from './domain.mjs';
import * as U from './ui.mjs';
const {txt,row,button,primary,success,selector,role,channel,bar,back}=U;
const f=(name,value,inline=false)=>({name,value,inline});
export const STARTER=['quotas','tasks','leave','reviews','reports'];
export const SMART_NAMES={reportsChannel:'Private staff report channel',ticketCategory:'Support ticket category',publicPanel:'Public applications / support channel'};
const roleWords=/(^|[^a-z])(owner|co[ -]?owner|head[ -]?(?:admin|mod)|admin(?:istrator)?s?|moderators?|mods?|helpers?|staff|management|manager|supervisor|support team|trial[ -]?(?:admin|mod)|community manager)([^a-z]|$)/i;
const skipWords=/(ping|notification|notify|former|retired|ex[- ]staff|staff alumni|staff bot|bot staff|applicant|application)/i;
const managerWords=/(owner|administrator|admin|head|manager|management|supervisor|lead)/i;
const normalized=x=>String(x??'').replace(/[_-]/g,' ').toLowerCase();
export function detectStructure(guild,s,flags={}){
  const roles=[...(guild.roles?.cache?.values?.()??[])].filter(r=>r.id!==guild.id&&!r.managed&&roleWords.test(normalized(r.name))&&!skipWords.test(normalized(r.name))).sort((a,b)=>b.position-a.position).slice(0,25).map(r=>({id:r.id,name:r.name,rank:Math.max(1,r.position),manager:managerWords.test(r.name),tracked:!!s.config.roles[r.id]}));
  const found={};
  const channels=[...(guild.channels?.cache?.values?.()??[])];
  const everyone=guild.roles?.everyone;
  const hasFlag=(ch,perm)=>{try{const perms=ch.permissionsFor(everyone);return perms?!!perms.has(perm):null;}catch{return null;}};
  if(everyone&&flags.ViewChannel!==undefined){
    const reports=channels.filter(c=>c.type===0&&/(staff|management|admin|moderation).*(report|log)|(report|log).*(staff|management|admin|moderation)/i.test(normalized(c.name))&&hasFlag(c,flags.ViewChannel)===false)[0];
    const panel=channels.filter(c=>c.type===0&&/(^|\s)(staff applications?|apply for staff|staff apply|support tickets?|open ticket|application panel)(\s|$)/i.test(normalized(c.name))&&hasFlag(c,flags.ViewChannel)===true)[0];
    if(reports)found.reportsChannel={id:reports.id,name:reports.name};if(panel)found.publicPanel={id:panel.id,name:panel.name};
  }
  const category=channels.find(c=>c.type===4&&/(^|\s)(tickets?|support|help desk)(\s|$)/i.test(normalized(c.name)));if(category)found.ticketCategory={id:category.id,name:category.name};
  for(const k of Object.keys(found))if(s.config[k])delete found[k];
  return {roles,channels:found};
}
export function smartPanel(s,suggestions){
  const roles=suggestions.roles;
  const free=Math.max(0,25-Object.keys(s.config.roles).length);
  const fresh=roles.filter(r=>!r.tracked).slice(0,free);
  const actions=fresh.length||Object.keys(suggestions.channels).length;
  return txt('Smart Setup · Review what I found','I scanned role names, Discord role order, and relevant channel names. **These are suggestions, not permissions changes.** Review them before applying. Select managers yourself on the next screen.',[
    f('Suggested staff roles',fresh.map(r=>role(r.id)+' · Rank '+r.rank+(r.manager?' · possible manager':'')).join('\n')||'No untracked staff roles found. Choose roles manually if needed.'),
    f('Existing tracked roles',String(Object.keys(s.config.roles).length),true),
    f('Suggested channel destinations',Object.entries(suggestions.channels).map(([k,v])=>SMART_NAMES[k]+': '+channel(v.id)).join('\n')||'No unused matching channels found. Choose or create channels manually.'),
    f('What happens next','Only missing StaffOS settings are filled. Existing role settings, channels and records are preserved. Nothing is posted or deleted.')
  ],[row(...(actions?[success('Use these suggestions','applysmart')]:[]),primary('Choose roles myself','wizard',1),button('Back','setup'))]);
}
export function setupChecklist(s){
  const roles=Object.values(s.config.roles),active=Object.values(s.staff).filter(x=>x.active).length,mod=s.config.modules;
  const defs=[
    {key:'roles',title:'Identify your staff roles',done:roles.length>0,description:'Tell StaffOS which Discord roles identify staff.',route:['smartsetup']},
    {key:'active',title:'Activate StaffOS',done:s.configured,description:'Confirm the roles and start tracking staff.',route:['wizard',5]},
    {key:'roster',title:'Find your staff members',done:active>0,description:s.configured?'Sync existing members, or assign a tracked role in Discord first.':'Staff will be detected when setup is activated.',route:s.configured?['sync']:['wizard',5]},
    ...(mod.quotas?[{key:'quotas',title:'Set a weekly goal',done:roles.some(r=>Object.values(r.quotas??{}).some(t=>t>0)),description:'Choose a staff role and add a simple quota target.',route:['quotaquick']}]:[]),
    ...(mod.tasks?[{key:'tasks',title:'Assign the first task',done:Object.keys(s.tasks).length>0,description:'Give a staff member a responsibility with a deadline.',route:['taskpick']}]:[]),
    ...(mod.applications?[{key:'opening',title:'Open staff recruitment',done:Object.values(s.openings).some(x=>x.open),description:'Create a position with short application questions.',route:['openingrole']}]:[]),
    ...(mod.reports?[{key:'reports',title:'Receive weekly reports',done:!!s.config.reportsChannel,description:'Choose a private channel for weekly and daily summaries.',route:['channels']}]:[]),
    ...(mod.tickets?[{key:'tickets',title:'Prepare support tickets',done:!!s.config.ticketCategory,description:'Choose a category for private support requests.',route:['channels']}]:[]),
    ...((mod.applications||mod.tickets)?[{key:'panel',title:'Post the member panel',done:!!s.config.publicPanel&&(s.config.publicPanelMessage?.channel===s.config.publicPanel||s.audit.some(x=>x.action==='Public panel posted'&&x.detail===s.config.publicPanel)),description:'Choose a public channel and publish the application/support buttons.',route:['channels']}]:[])
  ];
  return defs;
}
export function gettingStarted(s){
  const all=setupChecklist(s),done=all.filter(x=>x.done).length,next=all.find(x=>!x.done);
  const reachable=s.configured?all:all.filter(x=>['roles','active'].includes(x.key));
  return txt('Your launch checklist','**'+done+' of '+all.length+' steps complete.** '+bar(done,all.length,10)+'\nComplete the tools that matter to your server. Optional features can be turned off in Settings. This checklist reflects your actual setup.',[
    f('Essentials',all.slice(0,3).map(x=>(x.done?'\u2705':'\u25CB')+' **'+x.title+'**\n'+x.description).join('\n\n')),
    ...(all.length>3?[f('Enabled features',all.slice(3).map(x=>(x.done?'\u2705':'\u25CB')+' '+x.title).join('\n'))]:[]),
    f('Recommended next step',next?next.title:'Everything in your enabled workflow is ready.')
  ],[...(next?[row(primary(next.title,...next.route))]:[]),row(button('Learn with a demo','practice','task',1),button('Feature settings','modules'),button('Management home','manage'))]);
}
export function home(s,scope,uid,owner,url=null){
  if(!scope)return U.manage(s,scope,uid,owner);
  if(!s.configured&&!owner)return U.manage(s,scope,uid,owner);
  if(!s.configured)return txt('StaffOS · Welcome','Set up your staff team first. Smart Setup looks for existing staff roles and relevant channels, then you review the suggestions.',[],[row(primary('Smart Setup','smartsetup'),button('Manual setup','wizard',1)),row(button('Learn how StaffOS works','help'),...(owner?[]:[button('My profile','staff')]))]);
  const all=U.scopedStaff(s,scope,uid),q=U.queueEntries(s,scope,uid),p=all.map(([u])=>D.progress(s,u)).filter(x=>x.applicable),check=setupChecklist(s),left=check.filter(x=>!x.done),overdue=Object.values(s.tasks).filter(t=>['open','submitted'].includes(t.status)&&t.due<D.date()&&D.canPerson(s,scope,t.uid,uid)).length;
  const mod=s.config.modules;
  const actions=[{value:'inbox',label:'Review things that need attention',detail:q.length+' awaiting review'},{value:'team',label:'Manage staff members',detail:'Find profiles, evaluate, issue strikes or change roles'}];
  if(mod.tasks)actions.push({value:'taskpick',label:'Give someone work',detail:'Assign a one-time or repeating task'});
  if(mod.quotas)actions.push({value:owner?'quotaquick':'quotas',label:owner?'Set weekly staff goals':'Check weekly staff goals',detail:'View activity targets and progress'});
  if(mod.applications)actions.push({value:'recruit',label:'Recruit new staff',detail:'Open a position or review candidates'});
  if(mod.leave)actions.push({value:'leaves',label:'Review requests for time off',detail:'Approve or deny staff inactivity'});
  if(mod.reviews)actions.push({value:'progression',label:'Review staff performance',detail:'Promotions, trials and evaluations'});
  if(mod.tickets)actions.push({value:'tickets',label:'Review support tickets',detail:'Open, assigned and resolved requests'});
  if(mod.training)actions.push({value:'training',label:'Train my staff',detail:'Create staff training lessons'});
  if(mod.reports)actions.push({value:'weekly',label:'See weekly reports',detail:'Performance and completed goals'});
  if(owner)actions.push({value:'setup',label:'Change server settings',detail:'Roles, features, channels and rules'});
  const next=q.length?'Review your inbox first.':owner&&left.length?left[0].title+'.':all.length===0?'Assign a tracked staff role to someone and sync the roster.':'Your team is ready. Use the actions below as needed.';
  const links=url?[row({type:2,style:5,label:'Open web dashboard',url})]:[];
  return txt('Staff Control Center','**What do you want to get done today?**\n'+next,[
    f('Staff members',String(all.length),true),f('Needs attention',String(q.length),true),f('Overdue work',mod.tasks?String(overdue):'Off',true),
    f('Weekly goals',mod.quotas?p.filter(x=>x.met).length+' / '+p.length+' eligible staff met all targets':'Off',true),
    ...(owner?[f('Setup progress',check.length-left.length+' / '+check.length+' steps',true)]:[])
  ],[row(primary('Review inbox ('+q.length+')','inbox'),button('Staff team','team'),...(owner?[button('Getting started','gettingstarted')]:[])),selector('I want to…','homeaction',actions),row(button('All tools','tools'),button('Learn StaffOS','help'),button('My profile','staff'),...(owner?[button('Settings','setup')]:[])),...links]);
}
const TOPICS={
 start:{title:'Getting started',summary:'Set up your server in small steps. You do not need every feature enabled on day one.',steps:['Open /setup and choose Smart Setup. Review suggested staff roles.','Choose who may manage lower-ranked staff; keep owner-only access if you are unsure.','Enable features, choose optional channels and activate.','Open /manage. Follow Getting started for your next action.'],action:['Open setup','setup'],owner:true},
 team:{title:'Manage staff roles',summary:'StaffOS tracks people who hold configured Discord roles. Management permissions are separate from ordinary Discord permissions.',steps:['Open Staff team and choose a member.','See their role, weekly goals, strikes and trial status.','Use quick actions or More staff actions for evaluations, verified credits and role changes.','Owners can configure each role’s responsibilities, rank and department in Settings.'],action:['Open staff team','team'],manager:true},
 quota:{title:'Set weekly goals (quotas)',summary:'A quota is a weekly target, such as two verified tasks or three resolved tickets. StaffOS counts supported events; other work can be recorded manually.',steps:['Settings → Staff roles → select a role → Set weekly quotas.','Choose a metric, enter its weekly target and save. 0 removes a requirement.','A task earns credit only when a manager verifies it. Active days count unique days with supported activity.','Staff see progress in /staff. Approved leave lowers the target; each week runs Monday–Sunday UTC.'],action:['See weekly progress','quotas'],manager:true,module:'quotas',ownerAction:['Set weekly goals','quotaquick']},
 tasks:{title:'Assign and verify work',summary:'A task is a responsibility with a deadline. Repeating tasks appear automatically on future cycles.',steps:['Open Assignments → Assign a task and select a staff member.','Choose once, daily, weekly or every two weeks, then fill in the task and due date.','The staff member opens /staff → My tasks and submits evidence.','Review the submission in your inbox. Verification gives one task credit. You can return it if more work is needed.'],action:['Assign a task','taskpick'],manager:true,module:'tasks',demo:['task']},
 recruit:{title:'Recruit new staff',summary:'An opening defines which Discord staff role is being recruited for and the questions applicants answer.',steps:['Recruitment → Manage openings → Create opening. Select the intended role.','Enter the position, description and questions. Members apply with /apply or the public panel.','Open the application, arrange an interview, record an evaluation and accept or deny with a reason.','After acceptance, confirm a permitted role assignment. Elevated Discord roles are assigned manually. Trial roles create a trial record.'],action:['Create an opening','openingrole'],manager:true,module:'applications',demo:['recruit']},
 leave:{title:'Handle time off',summary:'Staff can request inactivity so they are not penalized while away.',steps:['Staff run /staff → Request time off, enter dates and a reason.','Managers see the pending request in the inbox.','Approve or deny with a reason. If approved, the weekly quota is adjusted for those dates.'],action:['Review time off','leaves'],manager:true,module:'leave'},
 review:{title:'Evaluate and promote',summary:'Recommendations help management decide whether a staff member should advance, but do not automatically promote or punish anyone.',steps:['Open Staff team and select the member.','Evaluate performance using a score and written feedback.','Review trial status or a recommendation from the inbox.','Approve any role change manually through StaffOS when permitted, or in Discord for elevated roles.'],action:['Review progression','progression'],manager:true,module:'reviews'},
 reports:{title:'Weekly summaries and alerts',summary:'StaffOS stores snapshots of completed weeks and sends aggregate summaries to a private channel if configured.',steps:['Choose a private report channel in Settings → Channels.','Set thresholds and a Monday UTC reporting hour in Rules & handbook.','Open Weekly reports to inspect completed weeks. Daily attention summaries highlight overdue work.'],action:['View weekly reports','weekly'],manager:true,module:'reports'},
 discipline:{title:'Strikes and confidential reports',summary:'Document concerns fairly with a written reason. Staff can see their own strikes; confidential management notes stay restricted.',steps:['Open a staff profile → More staff actions → Issue strike or add note.','Record a reason or revoke an invalid strike.','Review misconduct reports only if you are permitted and are not the reporter or subject.'],action:['Review staff reports','reports'],manager:true,module:'discipline'},
 tickets:{title:'Support tickets',summary:'Native StaffOS tickets are private channels with a requester and the configured staff roles.',steps:['Owners select a ticket category, then post the public panel if desired.','A member opens a support request, and a staff member claims it.','The claimant resolves it with a summary, receiving one credit. Close/archive the channel manually if desired.'],action:['View tickets','tickets'],manager:true,module:'tickets'},
 training:{title:'Train staff',summary:'Create short lessons for specific staff ranks and use knowledge checks to track completion.',steps:['Training → Create lesson. Choose the target role.','Enter instructions, a question, and acceptable short answers separated by |.','Staff open /staff → Training and complete the knowledge check.'],action:['Open training','training'],manager:true,module:'training'},
 personal:{title:'Use your staff dashboard',summary:'Your personal dashboard shows what you need to do, without needing management commands.',steps:['Run /staff to see your weekly goal progress, assignment count and training.','Open My tasks and submit completion evidence.','Request time off when needed, review the handbook and use History to see your own records.'],action:['Open my profile','staff']},
 troubleshoot:{title:'Something is not working',summary:'Most problems come from role or channel permissions.',steps:['If no staff are listed, verify configured Discord staff roles and sync the roster.','If a manager cannot see a member, check rank order and department. Managers supervise lower ranks only.','If tickets or role changes fail, check bot permissions and Discord role hierarchy. Elevated roles are intentionally not assigned by StaffOS.','If report messages are missing, choose a private report channel and check module settings.'],action:['My staff profile','staff'],ownerAction:['Permission check','permissions']}
};
export function helpHub(s,scope,owner){
  const topics=Object.entries(TOPICS).filter(([,t])=>t.owner?owner:t.manager?!!scope:true).map(([value,t])=>({value,label:t.title,detail:t.summary}));
  return txt('StaffOS Learning Center','**Choose what you are trying to do.** Each guide explains the feature, what to click, and what happens next. Practice mode does not create real server data.',[
    f('New owners','Start with Smart Setup and the launch checklist.'),f('Daily management','Review your inbox, assign work, check progress and review candidates.'),f('Staff','Use /staff to see your personal responsibilities and progress.')
  ],[selector('Choose a step-by-step guide','learnselect',topics),row(button('Practice a task','practice','task',1),button('Practice recruitment','practice','recruit',1)),row(button('My profile','staff'),...(scope?[button('Management home','manage')]:[]),...(owner?[button('Getting started','gettingstarted')]:[]))]);
}
export function learn(s,topic,scope,owner){
  const t=TOPICS[topic];if(!t||t.owner&&!owner||t.manager&&!scope)throw Error('This guide is not available with your access.');
  const active=!t.module||s.config.modules[t.module];
  const act=owner&&t.ownerAction?t.ownerAction:t.action;
  return txt('Learn · '+t.title,t.summary+(active?'':'\n\nThis feature is currently disabled. The guide is still available.'),[
    f('How to use it',t.steps.map((x,i)=>'**'+(i+1)+'.** '+x).join('\n\n'))
  ],[row(...(active&&(!t.manager||s.configured)?[primary(...act)]:owner?[button('Enable features','modules')]:[]),...(t.demo?[button('Try it without changing data','practice',t.demo[0],1)]:[]),button('All guides','help')),row(button('Dashboard',scope?'manage':'staff'))]);
}
const DEMOS={
 task:[
  ['Create an assignment','Example: Review the support queue, due Friday. Choose a staff member and clear instructions.','Assign example task'],
  ['Staff submits evidence','The staff member sees the assignment in /staff → My tasks. They submit a summary or proof of completion.','Submit example evidence'],
  ['Manager verifies it','The inbox shows the task awaiting verification. A manager reviews evidence and accepts or returns it.','Verify example task'],
  ['The quota updates','One verified task credit is recorded. The staff member sees their weekly progress change.','Finish practice']
 ],
 recruit:[
  ['Create a staff opening','Example: Helper. Choose the role, write a description and ask one to five short questions.','Create example opening'],
  ['Applicant applies','A member opens /apply or the public panel and submits answers. The application appears in the inbox.','Submit example application'],
  ['Review the candidate','A manager schedules an interview, records a score and notes, then decides the application.','Accept example applicant'],
  ['Onboard the new staff member','After accepting, a manager confirms a permitted role assignment. The member can see responsibilities, handbook and training.','Finish practice']
 ]
};
export function practice(kind,step=1){
  const frames=DEMOS[kind];if(!frames)throw Error('Choose a valid practice lesson.');
  step=Math.max(1,Math.min(frames.length,Number(step)||1));const [heading,ex,action]=frames[step-1];
  return txt('Practice mode · '+(kind==='task'?'Assignments':'Recruitment'),bar(step,frames.length,frames.length)+' · Step '+step+' of '+frames.length+'\n**No real server records or permissions are changed.**',[
    f(heading,ex)
  ],[row(...(step>1?[button('Previous','practice',kind,step-1)]:[]),primary(action,step===frames.length?'help':'practice',...(step===frames.length?[]:[kind,step+1])),button('Exit practice','help'))]);
}
