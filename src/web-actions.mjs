import * as D from './domain.mjs';
import { createAssignment,changeRecurring } from './recurring.mjs';
import { recordTaskEvent,reassignTask } from './tasks.mjs';
import { queueEntries } from './ui.mjs';
import { detectStructure,channelStatus,STARTER } from './onboarding.mjs';
import { hierarchyRanks } from './hierarchy.mjs';
import { configurationAccess,canConfigure } from './developer-access.mjs';
const {MODULES,METRICS,clean,now,date,shift,week,id,int,validDate,managerScope,roleFor,canRole,canPerson,progress,streak,activeStrikes,syncStaff,log,addCredit,snapshotWeek}=D;
const insist=(x,m='Action not available.')=>{if(!x)throw Error(m);return x;};
const text=(v,n,label='Value',required=true)=>{const x=clean(v,n);if(required)insist(x,label+' is required.');return x;};
const rec=(map,k)=>insist(map&&Object.hasOwn(map,k)&&map[k],'Record not found.');
const bool=v=>v===true;
const memberRoleIds=m=>Array.isArray(m?.roles)?m.roles:[...(m?.roles?.cache?.keys()??[])];
const moduleOn=(s,k)=>insist(s.config.modules[k],MODULES[k]+' is disabled. Enable it in Settings first.');
const currentScope=(c,s)=>managerScope(s,roleFor(s,memberRoleIds(c.member)),c.owner);
const ownerOnly=c=>insist(c.owner,'Only the server owner can access this feature.');
const configOnly=c=>insist(canConfigure(c),'Only the server owner or a verified StaffOS developer can change these settings.');
const openingAllowed=(c,s,r)=>insist(s.config.roles[r]&&(canConfigure(c)||canRole(s,currentScope(c,s),r)),'Role is outside your access.');
const configActions=new Set(['smart','smart_hierarchy','add_roles','edit_role','remove_role','set_quota','toggle_module','preset','set_channel','rules','activate','sync','post_panel']);
const openingActions=new Set(['create_opening','toggle_opening']);
const subject=(c,s,uid)=>{insist(canPerson(s,currentScope(c,s),uid,c.uid),'Staff member is outside your management access.');return rec(s.staff,uid);};
const applicant=(c,s,k)=>{const a=rec(s.applications,k);insist(a.uid!==c.uid&&canRole(s,currentScope(c,s),a.role),'Application is outside your access.');return a;};
const roleAllowed=(c,s,r)=>insist(s.config.roles[r]&&canRole(s,currentScope(c,s),r),'Role is outside your access.');
const named=(c,uid)=>c.guild.members.cache.get(uid)?.displayName??c.guild.members.cache.get(uid)?.user?.username??uid;
const lim=(v,n,label)=>int(String(v),0,n,label);
const validDue=s=>{const d=validDate(String(s));insist(d>=date(),'Due date cannot be in the past.');return d;};
export function webSnapshot(c,s,flags){
  const scope=currentScope(c,s),settings=canConfigure(c);insist(scope||settings,'Management access required.');
  const scopePerson=u=>canPerson(s,scope,u,c.uid);
  const roles=Object.entries(s.config.roles).filter(([r])=>settings||canRole(s,scope,r)).map(([id,r])=>({id,...r,manageable:canRole(s,scope,id)}));
  // Scope is enforced on the server before any record is returned. The UI never receives another server's data.
  const staff=Object.entries(s.staff).filter(([u])=>scopePerson(u)).map(([uid,r])=>({...r,name:named(c,uid),quota:progress(s,uid),streak:streak(s,uid),strikeCount:activeStrikes(r)}));
  const applications=Object.values(s.applications).filter(x=>x.uid!==c.uid&&canRole(s,scope,x.role)).map(x=>({...x,name:named(c,x.uid)}));
  const tasks=Object.values(s.tasks).filter(x=>scopePerson(x.uid)).map(x=>({...x,name:named(c,x.uid)}));
  const recurring=Object.values(s.recurringTasks??{}).filter(x=>scopePerson(x.uid)).map(x=>({...x,name:named(c,x.uid)}));
  const leave=Object.values(s.leave).filter(x=>scopePerson(x.uid)).map(x=>({...x,name:named(c,x.uid)}));
  const reports=Object.values(s.ownReports).filter(x=>x.reporter!==c.uid&&x.target!==c.uid&&(c.owner||scopePerson(x.target))).map(x=>({...x,reporterName:named(c,x.reporter),subjectName:named(c,x.target)}));
  const tickets=scope?Object.values(s.tickets).map(x=>({...x,name:named(c,x.uid),claimName:x.claimed?named(c,x.claimed):null})):[];
  const openings=Object.values(s.openings).filter(x=>settings||canRole(s,scope,x.role));
  const training=Object.values(s.training).filter(x=>canRole(s,scope,x.role));
  const weekly=scope?Object.values(s.reports).sort((a,b)=>b.week.localeCompare(a.week)).map(r=>({week:r.week,posted:r.posted,people:Object.entries(r.people).filter(([u,x])=>u!==c.uid&&canRole(s,scope,x.role)).map(([uid,p])=>({uid,name:named(c,uid),...p}))})):[];
  const inbox=scope?queueEntries(s,scope,c.uid).map(x=>({...x})):[];
  const guildRoles=settings?[...c.guild.roles.cache.values()].filter(r=>r.id!==c.guild.id&&!r.managed).map(r=>({id:r.id,name:r.name,position:r.position})).sort((a,b)=>b.position-a.position):[];
  const guildChannels=settings?[...c.guild.channels.cache.values()].filter(x=>x.type===0||x.type===4).map(x=>({id:x.id,name:x.name,type:x.type,private:x.type===0&&x.permissionsFor?.(c.guild.roles.everyone)?!x.permissionsFor(c.guild.roles.everyone).has(flags.ViewChannel):false})):[]; 
  return {generatedAt:now(),guild:{id:c.guild.id,name:c.guild.name},actor:{uid:c.uid,owner:c.owner,developer:!!c.developer,canConfigure:settings,management:!!scope,staffActive:!!s.staff[c.uid]?.active,scope:scope?(scope.global?'Server-wide':scope.department):'Developer - configuration only'},configured:s.configured,
    config:{modules:s.config.modules,...(settings?{reportsChannel:s.config.reportsChannel,ticketCategory:s.config.ticketCategory,publicPanel:s.config.publicPanel,handbook:s.config.handbook,lastRosterSync:s.config.lastRosterSync??null,promotionWeeks:s.config.promotionWeeks,strikeLimit:s.config.strikeLimit,trialDays:s.config.trialDays,reportHour:s.config.reportHour,alerts:s.config.alerts}: {})},
    roles,staff,applications:s.config.modules.applications?applications:[],tasks:s.config.modules.tasks?tasks:[],recurring:s.config.modules.tasks?recurring:[],leave:s.config.modules.leave?leave:[],reports:s.config.modules.discipline?reports:[],tickets:s.config.modules.tickets?tickets:[],openings:s.config.modules.applications?openings:[],training:s.config.modules.training?training:[],weekly:s.config.modules.reports?weekly:[],inbox,metrics:METRICS,guildRoles,guildChannels,
    setup:settings?{activeStaffCount:Object.values(s.staff).filter(r=>r.active).length,validRoles:roles.filter(r=>c.guild.roles.cache.has(r.id)).length,missingRoles:roles.filter(r=>!c.guild.roles.cache.has(r.id)).map(r=>r.name),managers:roles.filter(r=>r.manager).length,responsibilities:roles.filter(r=>r.responsibilities?.trim()).length,goals:roles.filter(r=>Object.values(r.quotas??{}).some(v=>v>0)).length,channels:Object.fromEntries(['reportsChannel','ticketCategory','publicPanel'].map(k=>{const status=channelStatus(c.guild,s,k,flags);return [k,{valid:status.valid,reason:status.valid?'Ready':status.reason}];}))}:null,smart:settings?detectStructure(c.guild,s,flags):null,audit:c.owner?s.audit.slice(-100).reverse():[]};
}
async function syncTarget(c,uid,services){
  const m=await c.guild.members.fetch({user:uid,force:true}).catch(()=>null);
  insist(m&&!m.user.bot,'Unable to verify that member’s current Discord roles.');
  await services.db.tx(c.guild.id,s=>syncStaff(s,uid,roleFor(s,memberRoleIds(m))));
}
export async function webAction(c,action,b,services){
  // Recheck live actor roles before each request and re-evaluate scope within the database transaction.
  const {db,flags}=services;const gid=c.guild.id,actor=c.uid;
  let s=await db.read(gid);
  const setting=configActions.has(action),opening=openingActions.has(action);
  if(setting)configOnly(c);
  else if(action==='snapshot'){ownerOnly(c);insist(s.configured,'StaffOS setup is not complete.');}
  else {insist(currentScope(c,s)||(opening&&canConfigure(c)),'Management access required.');insist(s.configured,'Activate StaffOS in Settings before managing records.');}
  // For delegated configuration, reverify membership immediately before each write.
  const delegated=!!(c.developer&&!c.owner&&(setting||opening));
  const checkDev=async()=>{if(delegated)insist((await configurationAccess(c.guild,actor,services.developerIds)).canConfigure,'Developer membership could not be verified.');};
  const markDev=x=>{if(delegated)log(x,actor,'Developer configuration override',action+' (web)');};
  await checkDev();
  let target=null;
  if(['note','strike','revoke','evaluate','credit','trial','create_task','role_change','offboard'].includes(action))target=String(b.uid??'');
  if(['task_decision','task_reassign'].includes(action))target=rec(s.tasks,b.id).uid;
  if(action==='leave_decision')target=rec(s.leave,b.id).uid;
  if(action==='recurrence')target=rec(s.recurringTasks,b.id).uid;
  if(target){subject(c,s,target);await syncTarget(c,target,services);}
  if(action==='task_reassign'){subject(c,s,String(b.uid));await syncTarget(c,String(b.uid),services);}
  if(action==='role_change'||action==='assign_applicant'){
    const rid=action==='role_change'?String(b.role):applicant(c,s,b.id).role;
    const uid=action==='role_change'?String(b.uid):applicant(c,s,b.id).uid;
    if(action==='role_change'){moduleOn(s,'reviews');subject(c,s,uid);}
    else{moduleOn(s,'applications');insist(applicant(c,s,b.id).status==='accepted','Accept this application first.');}
    insist(b.confirm===true,'Confirm this role assignment first.');
    if(action==='assign_applicant'){
      insist(Object.hasOwn(s.config.roles,rid),'The position role is no longer configured.');
      const current=await c.guild.members.fetch({user:uid,force:true}).catch(()=>null);
      insist(current&&!current.user.bot,'Applicant is no longer a verifiable server member.');
      if(memberRoleIds(current).includes(rid))await syncTarget(c,uid,services);
      else await services.assignRole(c,uid,rid,false);
    }else await services.assignRole(c,uid,rid,true);
    if(action==='assign_applicant')await db.tx(gid,x=>{rec(x.applications,b.id).roleAssigned=true;log(x,actor,'Accepted applicant role assigned (web)',b.id);});
    await services.dm(uid,'Your staff role in '+c.guild.name+' was updated through StaffOS. Use /staff for your profile.');
    return {message:'Role updated successfully.'};
  }
  if(action==='offboard'){
    moduleOn(s,'reviews');subject(c,s,String(b.uid));insist(b.confirm===true,'Confirm offboarding first.');
    await services.offboard(c,String(b.uid),text(b.reason,1000,'Reason'));
    return {message:'Configured staff roles removed and history archived.'};
  }
  if(action==='sync'){await services.roster(c.guild);if(delegated)await db.tx(gid,x=>markDev(x));return {message:'Staff roster refreshed.'};}
  if(action==='activate'){
    await db.tx(gid,x=>{insist(Object.keys(x.config.roles).some(r=>c.guild.roles.cache.has(r)),'Add at least one existing Discord staff role first.');x.configured=true;log(x,actor,'StaffOS activated (web)');markDev(x);});
    try{await services.roster(c.guild);return {message:'StaffOS activated and roster synced.'};}catch{return {message:'StaffOS activated; roster sync failed. Check Server Members Intent.'};}
  }
  if(action==='post_panel'){configOnly(c);return services.postPanel(c);}
  let channelSetting;
  if(action==='set_channel'){
    insist(['reportsChannel','ticketCategory','publicPanel'].includes(b.key),'Unknown channel setting.');
    if(b.channel){const ch=await c.guild.channels.fetch(String(b.channel)).catch(()=>null);insist(ch&&ch.type===(b.key==='ticketCategory'?4:0),'Choose a valid channel.');if(b.key==='reportsChannel'){const perms=ch.permissionsFor(c.guild.roles.everyone);insist(perms&&perms.has(flags.ViewChannel)===false,'Reports require a verified private channel.');}if(b.key==='publicPanel')insist(ch.permissionsFor(c.guild.roles.everyone)?.has(flags.ViewChannel)===true,'Application panel requires a member-visible channel.');channelSetting=ch.id;}
    else channelSetting=null;
  }
  if(['smart','smart_hierarchy','add_roles'].includes(action))await c.guild.roles.fetch?.();
  const smart=['smart','smart_hierarchy'].includes(action)?detectStructure(c.guild,s,flags):null;
  if(smart)insist(typeof b.scanId==='string'&&smart.scanId===b.scanId&&b.confirm===true,'Auto Setup scan changed. Refresh and confirm the new suggestions.');
  let notification=null,ticketClose=null,message='Changes saved.';
  await checkDev();
  await db.tx(gid,x=>{
    const scope=currentScope(c,x);if(setting)configOnly(c);else insist(scope||(opening&&canConfigure(c)),'Management access required.');
    if(!setting)insist(x.configured,'StaffOS setup is not complete.');
    const stamp=()=>now();
    const person=u=>subject(c,x,u);
    if(action==='smart'||action==='smart_hierarchy'||action==='add_roles'){
      configOnly(c);if(smart)insist(detectStructure(c.guild,x,flags).scanId===b.scanId,'Settings changed during review. Refresh the scan.');const ids=smart?smart.fresh.map(r=>r.id):b.roles,ranks=hierarchyRanks(c.guild);
      insist(Array.isArray(ids)&&ids.length<=25,'Select up to 25 roles.');
      const rs=ids.map(r=>c.guild.roles.cache.get(String(r))).filter(r=>r&&!r.managed&&r.id!==gid);
      for(const r of rs){if(!x.config.roles[r.id]&&Object.keys(x.config.roles).length<25)x.config.roles[r.id]={name:clean(r.name,100),rank:ranks.get(r.id),department:'General',manager:false,trial:false,responsibilities:'',quotas:{}};}
      if(action==='smart_hierarchy')for(const r of smart.rankChanges)x.config.roles[r.id].rank=r.to;
      if(smart)for(const [k,v] of Object.entries(smart.channels))if(!channelStatus(c.guild,x,k,flags).valid)x.config[k]=v.id;
      log(x,actor,action==='smart_hierarchy'?'Discord rank sync (web)':'Staff roles configured (web)',rs.map(r=>r.id).join(',')+(action==='smart_hierarchy'?' '+smart.rankChanges.map(r=>r.id+' '+r.from+' > '+r.to).join(', '):''));
    }else if(action==='edit_role'){
      configOnly(c);const r=rec(x.config.roles,b.role);r.rank=int(String(b.rank),1,10000,'Rank');r.department=text(b.department,60,'Department');r.manager=bool(b.manager);r.trial=bool(b.trial);r.responsibilities=text(b.responsibilities,900,'Responsibilities',false);r.target=lim(b.target??0,10000,'Staffing target');log(x,actor,'Role details changed (web)',b.role);
    }else if(action==='remove_role'){
      configOnly(c);insist(b.confirm===true,'Confirm removal first.');rec(x.config.roles,b.role);delete x.config.roles[b.role];for(const a of Object.values(x.openings))if(a.role===b.role)a.open=false;for(const [u,r] of Object.entries(x.staff))if(r.role===b.role)syncStaff(x,u,null);log(x,actor,'Role tracking removed (web)',b.role);
    }else if(action==='set_quota'){
      configOnly(c);moduleOn(x,'quotas');const r=rec(x.config.roles,b.role);insist(Object.hasOwn(METRICS,b.metric),'Unknown metric.');const target=lim(b.target,b.metric==='days'?7:['voice','shift'].includes(b.metric)?10080:10000,'Weekly target');r.quotas??={};if(target)r.quotas[b.metric]=target;else delete r.quotas[b.metric];log(x,actor,'Quota target updated (web)',b.role+' '+b.metric+'='+target);
    }else if(action==='toggle_module'){
      configOnly(c);insist(Object.hasOwn(MODULES,b.module),'Unknown feature.');x.config.modules[b.module]=bool(b.enabled);log(x,actor,'Module changed (web)',b.module+' '+x.config.modules[b.module]);
    }else if(action==='preset'){
      configOnly(c);insist(['starter','full'].includes(b.preset)&&b.confirm===true,'Confirm a valid preset.');for(const k of Object.keys(MODULES))x.config.modules[k]=b.preset==='starter'?STARTER.includes(k):k!=='voice';log(x,actor,'Feature preset applied (web)',b.preset);
    }else if(action==='set_channel'){
      configOnly(c);x.config[b.key]=channelSetting;log(x,actor,'Channel configured (web)',b.key);
    }else if(action==='rules'){
      configOnly(c);Object.assign(x.config,{promotionWeeks:int(String(b.promotionWeeks),1,52,'Promotion weeks'),strikeLimit:int(String(b.strikeLimit),1,30,'Strike limit'),trialDays:int(String(b.trialDays),1,180,'Trial days'),reportHour:lim(b.reportHour,23,'Report UTC hour'),alerts:bool(b.alerts),handbook:text(b.handbook,3500,'Handbook',false)});log(x,actor,'Rules changed (web)');
    }else if(action==='note'){
      const r=person(b.uid);r.notes.push({at:stamp(),actor,body:text(b.body,1000,'Note')});log(x,actor,'Management note (web)',b.uid);
    }else if(action==='strike'){
      moduleOn(x,'discipline');const r=person(b.uid);const reason=text(b.reason,1000,'Reason');r.strikes.push({id:id(),at:stamp(),actor,reason,revoked:false});log(x,actor,'Strike issued (web)',b.uid);notification=[b.uid,'You received a StaffOS strike in '+c.guild.name+': '+reason];
    }else if(action==='revoke'){
      moduleOn(x,'discipline');const r=person(b.uid),strike=insist(r.strikes.find(v=>v.id===b.id&&!v.revoked),'Strike is not active.');strike.revoked=true;strike.revokedBy=actor;strike.revokedAt=stamp();strike.revokedReason=text(b.reason,1000,'Reason');log(x,actor,'Strike revoked (web)',b.uid);
    }else if(action==='evaluate'){
      moduleOn(x,'reviews');const r=person(b.uid);r.evaluations.push({at:stamp(),actor,score:int(String(b.score),0,10,'Score'),notes:text(b.notes,1500,'Feedback')});log(x,actor,'Evaluation created (web)',b.uid);notification=[b.uid,'You received a StaffOS evaluation in '+c.guild.name+'. Use /staff → History.'];
    }else if(action==='credit'){
      moduleOn(x,'quotas');insist(person(b.uid).active,'Credits require an active staff member.');insist(Object.hasOwn(METRICS,b.metric)&&b.metric!=='days','Choose a valid metric.');const reason=text(b.reason,1000,'Evidence');addCredit(x,b.uid,b.metric,int(String(b.amount),1,100,'Amount'),'web:'+id());log(x,actor,'Verified credit (web)',b.uid+' '+b.metric+' '+reason);
    }else if(action==='trial'){
      moduleOn(x,'reviews');const r=person(b.uid);insist(r.trial?.status==='active','This member has no active trial.');insist(['passed','failed','extended'].includes(b.result),'Choose a trial outcome.');if(b.result==='extended')r.trial.due=shift(r.trial.due,int(String(b.days),1,90,'Extension days'));else r.trial.status=b.result;r.trial.note=text(b.reason,1000,'Feedback');r.trial.reviewer=actor;log(x,actor,'Trial reviewed (web)',b.uid);notification=[b.uid,'Your StaffOS trial in '+c.guild.name+' has been reviewed.'];
    }else if(action==='create_task'){
      moduleOn(x,'tasks');person(b.uid);const t=createAssignment(x,{uid:b.uid,actor,title:b.title,details:b.details,due:b.due,repeat:b.repeat??'once'});notification=[b.uid,'New StaffOS assignment in '+c.guild.name+': '+t.title+' · due '+t.due+'. Use /staff.'];message='Assignment created.';
    }else if(action==='task_decision'){
      moduleOn(x,'tasks');const t=rec(x.tasks,b.id);person(t.uid);const reason=text(b.reason,1000,'Review notes');
      if(b.result==='approve'){insist(t.status==='submitted','Wait for a staff submission.');t.status='completed';addCredit(x,t.uid,'tasks',1,'task:'+t.id);}
      else if(b.result==='return'){insist(t.status==='submitted','Task is not awaiting verification.');t.status='open';}
      else if(b.result==='cancel'){insist(['open','submitted'].includes(t.status),'Task already closed.');t.status='cancelled';}else throw Error('Choose a task decision.');
      Object.assign(t,{note:reason,reviewedAt:stamp(),reviewedBy:actor});recordTaskEvent(t,actor,t.status,reason);log(x,actor,'Task '+t.status+' (web)',t.id);notification=[t.uid,'Task '+t.title+' in '+c.guild.name+': '+t.status+'. '+reason];
    }else if(action==='task_reassign'){
      moduleOn(x,'tasks');const t=rec(x.tasks,b.id);person(t.uid);insist(person(b.uid).active&&b.uid!==t.uid&&['open','submitted'].includes(t.status),'Choose another eligible staff member.');reassignTask(t,actor,b.uid);log(x,actor,'Task reassigned (web)',t.id);notification=[b.uid,'New StaffOS assignment: '+t.title];
    }else if(action==='recurrence'){
      const t=rec(x.recurringTasks,b.id);changeRecurring(x,t,actor,b.result,c.guild.ownerId,scope);
    }else if(action==='create_opening'){
      moduleOn(x,'applications');openingAllowed(c,x,b.role);const questions=String(b.questions??'').split(/\r?\n/).map(k=>k.trim()).filter(Boolean);insist(questions.length>=1&&questions.length<=5&&questions.every(k=>k.length<=45),'Use 1–5 questions, each at most 45 characters.');const k=id();x.openings[k]={id:k,role:b.role,title:text(b.title,80,'Position'),description:text(b.description,700,'Description'),questions,open:true,created:stamp(),createdBy:actor};log(x,actor,'Staff opening created (web)',k);
    }else if(action==='toggle_opening'){
      moduleOn(x,'applications');const o=rec(x.openings,b.id);openingAllowed(c,x,o.role);o.open=!o.open;log(x,actor,'Opening changed (web)',o.id);
    }else if(action==='interview'||action==='score'||action==='application_decision'){
      moduleOn(x,'applications');const a=applicant(c,x,b.id);insist(['pending','interview','evaluated'].includes(a.status),'Application already decided.');
      if(action==='interview'){a.interview={when:text(b.when,100,'Date and time'),notes:text(b.notes,1000,'Instructions'),by:actor};a.status='interview';notification=[a.uid,'Interview for '+a.position+' in '+c.guild.name+': '+a.interview.when+'\n'+a.interview.notes];}
      if(action==='score'){a.review={score:int(String(b.score),0,10,'Score'),notes:text(b.notes,1500,'Feedback'),by:actor,at:stamp()};a.status='evaluated';addCredit(x,actor,'interviews',1,'interview:'+a.id);}
      if(action==='application_decision'){insist(['accepted','denied'].includes(b.result),'Invalid decision.');const reason=text(b.reason,1000,'Reason');a.status=b.result;a.decision={reason,by:actor,at:stamp()};addCredit(x,actor,'applications',1,'application:'+a.id);notification=[a.uid,'Your '+a.position+' application in '+c.guild.name+' was '+b.result+'. '+reason];}
      log(x,actor,'Application '+a.status+' (web)',a.id);
    }else if(action==='leave_decision'){
      moduleOn(x,'leave');const l=rec(x.leave,b.id);person(l.uid);insist(l.status==='pending'&&['approved','denied'].includes(b.result),'Request already decided.');l.status=b.result;l.note=text(b.reason,1000,'Reason');l.reviewer=actor;l.decidedAt=stamp();log(x,actor,'Inactivity '+l.status+' (web)',l.id);notification=[l.uid,'Your StaffOS inactivity request was '+l.status+'. '+l.note];
    }else if(action==='report_resolve'){
      moduleOn(x,'discipline');const r=rec(x.ownReports,b.id);insist(r.status==='pending'&&r.reporter!==actor&&r.target!==actor&&(c.owner||canPerson(x,scope,r.target,actor)),'Report is outside your access or resolved.');r.status='resolved';r.note=text(b.reason,1000,'Resolution');r.reviewer=actor;r.resolvedAt=stamp();log(x,actor,'Confidential report resolved (web)',r.id);notification=[r.reporter,'Your confidential StaffOS report was reviewed. Contact authorized management privately for details.'];
    }else if(action==='create_training'){
      moduleOn(x,'training');roleAllowed(c,x,b.role);const k=id();x.training[k]={id:k,role:b.role,title:text(b.title,80,'Title'),lesson:text(b.lesson,2200,'Lesson'),question:text(b.question,150,'Question'),answer:text(b.answer,300,'Accepted answers'),active:true,created:stamp(),by:actor};log(x,actor,'Training created (web)',k);
    }else if(action==='toggle_training'){
      moduleOn(x,'training');const t=rec(x.training,b.id);roleAllowed(c,x,t.role);t.active=!t.active;log(x,actor,'Training changed (web)',t.id);
    }else if(action==='ticket_claim'){
      moduleOn(x,'tickets');const t=rec(x.tickets,b.id);insist(x.staff[actor]?.active&&t.status==='open'&&!t.claimed&&t.uid!==actor,'You cannot claim this ticket.');t.claimed=actor;t.claimedAt=stamp();log(x,actor,'Ticket claimed (web)',t.id);
    }else if(action==='ticket_resolve'){
      moduleOn(x,'tickets');const t=rec(x.tickets,b.id);insist(t.status==='open'&&(c.owner||t.claimed===actor&&x.staff[actor]?.active),'Only the claimant or owner may resolve.');t.status='resolved';t.resolution=text(b.reason,1000,'Resolution');t.resolvedBy=actor;t.resolvedAt=stamp();if(t.claimed&&t.claimed!==t.uid)addCredit(x,t.claimed,'tickets',1,'ticket:'+t.id);log(x,actor,'Ticket resolved (web)',t.id);ticketClose={...t};
    }else if(action==='snapshot'){
      ownerOnly(c);moduleOn(x,'reports');snapshotWeek(x,shift(week(),-7));log(x,actor,'Weekly snapshot (web)');
    }else throw Error('Unknown action.');
    markDev(x);
  });
  if(action==='smart_hierarchy'&&s.configured&&services.roster){try{await services.roster(c.guild);}catch{message+=' Run Sync staff roster to refresh memberships.';}}
  if(notification&&!await services.dm(...notification))message+=' Discord DM could not be delivered.';
  if(ticketClose)await services.closeTicket(c.guild,ticketClose).catch(()=>{});
  return {message};
}
