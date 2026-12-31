import { recordTaskEvent } from './tasks.mjs';
import { MODULES, METRICS, date, shift, clean, int, validDate, id, now, managerScope, canPerson, log } from './domain.mjs';

export const REPEATS={once:0,daily:1,weekly:7,biweekly:14};
export function createAssignment(s,{uid,actor,title,details,due,repeat='once'}){
  if(!s.config.modules.tasks)throw Error('Assignments are disabled.');
  if(!s.staff[uid]?.active)throw Error('Choose an active staff member.');
  title=clean(title,80);details=clean(details,1500);if(!title||!details)throw Error('Give the assignment a title and clear instructions.');
  due=validDate(due);if(due<date())throw Error('Due date cannot be in the past.');
  if(!Object.hasOwn(REPEATS,repeat))throw Error('Choose once, daily, weekly or every two weeks.');
  const k=id(),r=REPEATS[repeat];
  let recurringId=null;
  if(r){recurringId=id();(s.recurringTasks??={})[recurringId]={id:recurringId,uid,createdBy:actor,title,details,intervalDays:r,repeat,nextOpen:shift(due,1),nextDue:shift(due,r),active:true,created:now()};}
  const task={id:k,uid,assignedBy:actor,title,details,due,status:'open',created:now(),...(recurringId?{recurringId}:{})};
  recordTaskEvent(task,actor,'Assigned',details);s.tasks[k]=task;log(s,actor,'Task assigned',k+(recurringId?' | recurring '+repeat:''));return task;
}
export function recurrenceAvailable(s,t,ownerId){
  const actor=t.createdBy,scope=managerScope(s,s.staff[actor]?.active?s.staff[actor].role:null,actor===ownerId);
  return !!s.staff[t.uid]?.active&&canPerson(s,scope,t.uid,actor);
}
export function generateRecurring(s,ownerId,today=date()){
  if(!s.config.modules.tasks)return [];
  const created=[];
  for(const t of Object.values(s.recurringTasks??{})){
    if(!t.active||t.nextOpen>today)continue;
    if(![1,7,14].includes(t.intervalDays)||!/^\d{4}-\d{2}-\d{2}$/.test(t.nextDue??'')){t.active=false;t.pauseReason='Invalid interval or due date. Recreate this schedule.';continue;}
    if(!recurrenceAvailable(s,t,ownerId)){t.active=false;t.pauseReason='Assignee is inactive or original manager no longer has access.';log(s,'system','Recurring assignment paused',t.id);continue;}
    let due=t.nextDue;
    while(due<today)due=shift(due,t.intervalDays);
    const exists=Object.values(s.tasks).some(x=>x.recurringId===t.id&&x.due===due);
    if(!exists){const k=id(),task={id:k,uid:t.uid,assignedBy:t.createdBy,title:t.title,details:t.details,due,status:'open',created:now(),recurringId:t.id};recordTaskEvent(task,'system','Recurring task opened',t.details);s.tasks[k]=task;created.push(task);log(s,'system','Recurring assignment created',k);}
    t.nextOpen=shift(due,1);t.nextDue=shift(due,t.intervalDays);
  }
  return created;
}
export function changeRecurring(s,t,actor,action,ownerId,scope){
  if(!s.config.modules.tasks||!canPerson(s,scope,t.uid,actor))throw Error('Recurring assignment is outside your access.');
  if(action==='pause'){t.active=false;t.pauseReason='Paused by management.';}
  else if(action==='resume'){if(!recurrenceAvailable(s,t,ownerId))throw Error('The original manager no longer has access, or the assignee is inactive. Create a new recurring assignment instead.');t.active=true;delete t.pauseReason;if(t.nextDue<date()){t.nextOpen=date();t.nextDue=shift(date(),t.intervalDays);}}
  else throw Error('Unknown recurring assignment action.');
  log(s,actor,'Recurring assignment '+action,t.id);
}
