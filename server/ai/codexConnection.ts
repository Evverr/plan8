import {promises as dns} from 'node:dns';
import type {CodexProblem} from '../../src/ai/codexErrors';

// Check the OS resolver only during a stalled connection, never send board data.
// Share an outstanding lookup: macOS can keep it in the worker pool for 30s.
let pending:Promise<boolean>|undefined;
function resolved(){
  return pending??=dns.lookup('chatgpt.com').then(()=>true,()=>false).finally(()=>{pending=undefined;});
}

export function watchDns(onFailure:()=>void){
  let stopped=false,attempts=0;
  let timer=setTimeout(check,6000);
  function stop(){stopped=true;clearTimeout(timer);}
  function check(){
    if(stopped) return;
    if(++attempts>2){stop();onFailure();return;}
    timer=setTimeout(check,7000);
    void resolved().then(ok=>{if(ok) stop();});
  }
  return stop;
}

// The CLI may report an HTTP error wrapped inside a stream error.
// A login or quota failure must never be treated as a transient disconnect.
export function codexProblem(info:unknown):CodexProblem|'context'|undefined {
  if(typeof info==='object'&&info){
    for(const key of ['httpConnectionFailed','responseStreamConnectionFailed','responseStreamDisconnected','responseTooManyFailedAttempts']){
      if(!Object.hasOwn(info,key)) continue;
      const status=(info as Record<string,{httpStatusCode?:number}|null>)[key]?.httpStatusCode;
      if(status===401) return 'login';
      if(status===429) return 'limit';
      if(status===502||status===503||status===504) return 'busy';
      if(status==null||status===408) return 'network';
      return;
    }
  }
  switch(info){
    case 'unauthorized':return 'login';
    case 'contextWindowExceeded':return 'context';
    case 'usageLimitExceeded':case 'rateLimitExceeded':case 'sessionBudgetExceeded':
    case 'apiKeySpendLimitExceeded':case 'organizationSpendLimitExceeded':case 'projectSpendLimitExceeded':return 'limit';
    case 'internalServerError':case 'serverOverloaded':return 'busy';
  }
}

// A legacy worker can report only "other" or close the pipe after an error.
// Never turn access or policy failures into an automatic second submission.
export function retryableStop(info:unknown,message:unknown){
  if(info!=null&&info!=='other') return false;
  if(typeof message!=='string') return message==null;
  return !/\b4\d\d\b|cancel|interrupt|abort|quota|limit|billing|credits|sign[ -]?in|login|auth|token|permission|access|denied|forbidden|refus|policy|safety|block|invalid|unsupported|not (?:allowed|supported)|доступ|авторизац|отмен|лимит|заблок/i.test(message);
}

// Retry only a complete envelope with a malformed nested JSON string.
// Never salvage partial edits or choose between competing commands.
export function malformedOperations(output:unknown){
  if(typeof output!=='string'||output.length>64000) return false;
  let reply;
  try {reply=JSON.parse(output);} catch {return false;}
  if(typeof reply?.message!=='string'||typeof reply.operations!=='string'||'actions' in reply) return false;
  try {JSON.parse(reply.operations);return false;} catch {return true;}
}
