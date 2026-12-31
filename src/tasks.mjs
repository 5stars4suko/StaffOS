import { clean,now,date,shift } from './domain.mjs';
export function recordTaskEvent(task,actor,action,detail='',extra={}){
 const history=task.history??=[];
 history.push({at:now(),actor,action,detail:clean(detail,1500),...extra});
 // Keep task history with the record; no silent truncation of old events.
}
export function reassignTask(task,actor,uid){
 recordTaskEvent(task,actor,'Reassigned','Assignee changed',{previousAssignee:task.uid,previousSubmission:task.submission??null,nextAssignee:uid});
 task.uid=uid;task.status='open';task.submission='';task.note='Reassigned by management';
 delete task.submittedAt;
}
export function overdueGroups(s,today=date()){
 if(!s.config.modules.tasks||!s.config.alerts)return [];
 const groups=new Map();
 for(const t of Object.values(s.tasks)){
  if(t.status!=='open'||t.due>=today||!s.staff[t.uid]?.active||s.taskReminders?.[t.uid]?.day===today)continue;
  const list=groups.get(t.uid)??[];list.push(t);groups.set(t.uid,list);
 }
 return [...groups].map(([uid,tasks])=>({uid,tasks:tasks.sort((a,b)=>a.due.localeCompare(b.due))}));
}
export function reserveTaskReminder(s,uid,today=date()){
 if(!overdueGroups(s,today).some(x=>x.uid===uid))return false;
 (s.taskReminders??={})[uid]={day:today,status:'attempted'};return true;
}
export function recordReminderResult(s,uid,sent,today=date()){
 if(s.taskReminders?.[uid]?.day===today)s.taskReminders[uid].status=sent?'sent':'not_delivered';
 for(const [k,v] of Object.entries(s.taskReminders??{}))if(v.day<shift(today,-35))delete s.taskReminders[k];
}
