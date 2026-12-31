import { randomBytes } from 'node:crypto';
const eventLog=[];
export function safeError(error){
 if(!error)return 'Something went wrong. Try again.';
 // Known external/internal errors are not action feedback. Avoid leaking SQL,
 // request payloads, headers, Discord REST internals, or credentials.
 if(error.code!==undefined||error.stack?.includes('node_modules')||/^(TypeError|ReferenceError|SyntaxError)$/.test(error.name)){
  const id=randomBytes(5).toString('hex');
  const code=String(error.code??error.name??'error').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,40);
  eventLog.push({id,code,at:new Date().toISOString()});
  if(eventLog.length>30)eventLog.shift();
  console.error('StaffOS diagnostic',id,code);
  return 'Unable to complete this action. Check bot permissions or connectivity, then retry. Reference: '+id;
 }
 return String(error.message??error).slice(0,400);
}
export const recentDiagnostics=()=>eventLog.slice().reverse();
