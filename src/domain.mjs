import { randomUUID } from 'node:crypto';

export const MODULES = {
  quotas:'Quotas', applications:'Recruitment', tickets:'Native tickets', tasks:'Assignments',
  discipline:'Discipline', reviews:'Evaluations & progression', leave:'Inactivity requests',
  training:'Training', reports:'Weekly reports', audit:'Audit log tracking', voice:'Optional voice tracking', shifts:'Voluntary staff shifts'
};
export const METRICS = {
  tickets:'Tickets resolved', moderation:'Moderation actions', applications:'Applications reviewed',
  interviews:'Interviews evaluated', tasks:'Tasks completed', days:'Active days', voice:'Voice minutes', shift:'Clocked minutes', manual:'Verified credits'
};
export const DAY = 86400000;
export const now = () => new Date().toISOString();
export const id = () => randomUUID().replace(/-/g,'').slice(0,12);
export const date = (t=Date.now()) => new Date(t).toISOString().slice(0,10);
export function week(t=Date.now()) {
  const d = new Date(t); d.setUTCHours(0,0,0,0); d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
  return date(d);
}
export const shift = (d,n) => date(Date.parse(d+'T00:00:00Z')+n*DAY);
export const clean = (s,n=1000) => String(s??'').trim().slice(0,n);
export function int(s,min,max,label='Number') {
  if(!/^\d+$/.test(String(s).trim()) || Number(s)<min || Number(s)>max) throw Error(label+' must be a whole number from '+min+' to '+max+'.');
  return Number(s);
}
export function validDate(s) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) || date(Date.parse(s))!==s) throw Error('Use a valid date in YYYY-MM-DD format.');
  return s;
}
export function initial() {
  return {
    schema:1, configured:false,
    config:{ roles:{}, modules:Object.fromEntries(Object.keys(MODULES).map(k=>[k,k!=='voice'])), reportsChannel:null, ticketCategory:null, publicPanel:null,
      handbook:'Welcome to the staff team! Ask your supervisor for your responsibilities.', promotionWeeks:3, strikeLimit:3, trialDays:14, reportHour:12, alerts:true, questions:['Why do you want to join the team?','What relevant experience do you have?','What is your availability?'], interviewQuestions:'Why do you want this position?\nHow would you handle a difficult member?\nHow would you respond to a rule violation?'},
    staff:{}, applications:{}, openings:{}, tickets:{}, tasks:{}, leave:{}, reports:{}, training:{}, ledger:{}, ownReports:{}, audit:[], dedup:{}, voice:{}, notices:{}, recurringTasks:{}, taskReminders:{}, stickies:{}
  };
}
export function staffRecord(s, uid, role=null) {
  if(!s.staff[uid]) s.staff[uid]={uid,role,joined:now(),active:true,history:[],strikes:[],evaluations:[],notes:[],training:{},trial:null};
  return s.staff[uid];
}
export function log(s,actor,action,detail='') {
  s.audit.push({at:now(),actor,action,detail:clean(detail,1000)});
  if(s.audit.length>5000) s.audit.splice(0,s.audit.length-5000);
}
export function roleFor(s,ids) {
  return Object.entries(s.config.roles).filter(([r])=>ids.includes(r)).sort((a,b)=>b[1].rank-a[1].rank || a[0].localeCompare(b[0]))[0]?.[0]??null;
}
export function syncStaff(s,uid,role) {
  const old=s.staff[uid];
  if(!role && !old) return null;
  const rec=staffRecord(s,uid,role);
  if(!old && role) {
    rec.history.push({at:now(),from:null,to:role});
    if(s.config.roles[role]?.trial) rec.trial={started:date(),due:shift(date(),s.config.trialDays),status:'active'};
  }
  if(rec.role!==role || rec.active!==!!role) {
    rec.history.push({at:now(),from:rec.role,to:role});
    if(role && s.config.roles[role]?.trial && rec.role!==role) rec.trial={started:date(),due:shift(date(),s.config.trialDays),status:'active'};
    else if(rec.trial?.status==='active' && role!==rec.role) rec.trial.status='ended';
    rec.role=role; rec.active=!!role;
  }
  return rec;
}
export function managerScope(s,role,global=false) {
  return global?{global:true,rank:Infinity,department:'*'}:s.config.roles[role]?.manager?{global:false,rank:s.config.roles[role].rank,department:s.config.roles[role].department}:null;
}
export function canRole(s,scope,rid) {
  if(!scope) return false;
  if(scope.global) return true;
  const r=s.config.roles[rid];
  return !!r && r.rank<scope.rank && (scope.department==='*'||scope.department===r.department);
}
export function canPerson(s,scope,uid,actor) {
  if(!scope || actor===uid) return false;
  const r=s.staff[uid];
  return !!r && (scope.global || (r.active && canRole(s,scope,r.role)));
}
export function addCredit(s,uid,metric,amount=1,event=id(),t=Date.now(),markActive=true) {
  if(!Object.hasOwn(METRICS,metric) || metric==='days' || !Number.isInteger(amount) || amount<1) throw Error('Invalid credit.');
  if(!s.staff[uid]?.active) return false;
  if(s.dedup[event]) return false;
  const w=week(t);
  s.dedup[event]=date(t);
  const row=(s.ledger[w]??={})[uid]??={counts:{},days:[]};
  row.counts[metric]=(row.counts[metric]??0)+amount;
  const d=date(t);
  if(markActive&&!row.days.includes(d)) row.days.push(d);
  return true;
}
export function approvedDays(s,uid,w) {
  const days=new Set();
  for(const l of Object.values(s.leave)) if(l.uid===uid&&l.status==='approved') {
    for(let i=0;i<7;i++) {const d=shift(w,i); if(d>=l.from&&d<=l.to) days.add(d);}
  }
  return days.size;
}
export function progress(s,uid,w=week(),roleOverride=null) {
  const rec=s.staff[uid]; const role=s.config.roles[roleOverride??rec?.role]; const row=s.ledger[w]?.[uid]??{counts:{},days:[]};
  const leaveDays=approvedDays(s,uid,w);
  const joinedDate=rec?.joined?.slice(0,10)??w;
  const available=Array.from({length:7},(_,i)=>shift(w,i)).filter(d=>d>=joinedDate&&!Object.values(s.leave).some(l=>l.uid===uid&&l.status==='approved'&&d>=l.from&&d<=l.to)).length;
  const quotas=Object.entries(role?.quotas??{}).filter(([k,v])=>METRICS[k]&&v>0).map(([k,v])=>{
    const target=Math.ceil(v*available/7), actual=k==='days'?row.days.length:(row.counts[k]??0);
    return {metric:k,label:METRICS[k],actual,target,met:actual>=target};
  });
  const applicable=s.config.modules.quotas&&quotas.length>0&&available>0;
  return {quotas,leaveDays,available,applicable,met:applicable&&quotas.every(q=>q.met)};
}
export function streak(s,uid,from=week()) {
  let n=0;
  for(let i=1;i<=52;i++){
    const w=shift(from,-7*i), snap=s.reports[w]?.people?.[uid];
    if(!snap) break;
    if(!snap.applicable){if(snap.leaveDays===7)continue;break;}
    if(!snap.met) break;
    n++;
  }
  return n;
}
export function activeStrikes(r) {return r?.strikes?.filter(x=>!x.revoked).length??0;}
export function snapshotWeek(s,w) {
  if(s.reports[w]) return s.reports[w];
  const people={};
  for(const [uid,r] of Object.entries(s.staff)){
    // Determine the last known role at the end of the measured week, not Monday’s new role.
    const end=Date.parse(shift(w,7)+'T00:00:00Z');
    const h=(r.history??[]).filter(x=>Date.parse(x.at)<end).at(-1);
    const rid=h?h.to:(r.history?.length?null:r.role);
    if(!rid||!s.config.roles[rid])continue;
    const p=progress(s,uid,w,rid);people[uid]={...p,role:rid,counts:{...(s.ledger[w]?.[uid]?.counts??{})}};
  }
  const snap={week:w,created:now(),people,posted:false};
  s.reports[w]=snap;
  return snap;
}
export function nextRole(s,rid) {
  const r=s.config.roles[rid];
  if(!r) return null;
  return Object.entries(s.config.roles).filter(([,v])=>v.rank>r.rank&&v.department===r.department).sort((a,b)=>a[1].rank-b[1].rank)[0]?.[0]??null;
}
export function inbox(s,scope,actor) {
  const result=[];
  const person=uid=>canPerson(s,scope,uid,actor);
  if(s.config.modules.applications) for(const a of Object.values(s.applications)) if(['pending','interview','evaluated'].includes(a.status)&&a.uid!==actor&&canRole(s,scope,a.role)) result.push({kind:'app',id:a.id,label:'Application: '+a.position,detail:a.status});
  if(s.config.modules.leave) for(const l of Object.values(s.leave)) if(l.status==='pending'&&person(l.uid)) result.push({kind:'leave',id:l.id,label:'Inactivity request',detail:l.from+' to '+l.to});
  if(s.config.modules.discipline) for(const r of Object.values(s.ownReports)) if(r.status==='pending'&&r.reporter!==actor&&r.target!==actor&&(scope.global||person(r.target))) result.push({kind:'report',id:r.id,label:'Staff misconduct report',detail:'Pending review'});
  if(s.config.modules.reviews) for(const [uid,r] of Object.entries(s.staff)) if(r.active&&person(uid)){
    if(r.trial?.status==='active'&&r.trial.due<=date()) result.push({kind:'person',id:uid,label:'Trial ended',detail:uid});
    const next=nextRole(s,r.role);
    if(next&&canRole(s,scope,next)&&streak(s,uid)>=s.config.promotionWeeks) result.push({kind:'person',id:uid,label:'Promotion recommendation',detail:uid});
    if(activeStrikes(r)>=s.config.strikeLimit) result.push({kind:'person',id:uid,label:'Disciplinary review',detail:uid});
  }
  if(s.config.modules.tasks) for(const t of Object.values(s.tasks)) if(t.status==='submitted'&&person(t.uid)) result.push({kind:'task',id:t.id,label:'Task awaiting verification',detail:t.title});
  return result;
}
export function purgeDedup(s,t=Date.now()) {
  const cutoff=date(t-120*DAY);
  for(const [k,v] of Object.entries(s.dedup)) if(v<cutoff) delete s.dedup[k];
}
