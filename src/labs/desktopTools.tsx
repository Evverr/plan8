import {useEffect,useState} from 'react';
import {emojiUrl} from '../emoji/emoji';
import {personalApp} from './desktop';
import {currentLocale} from '../i18n/english';

type Tool={label:string;hint:string;choices:[string,string,string][]};
type Values=Record<string,string>;

// The optional local module supplies its own controls. No extension payload enters
// the assistant request, the shared document or exported conversations.
let tail=Promise.resolve();
export function desktopEvent<T=unknown>(event:Record<string,unknown>):Promise<T|null>{
  if(!personalApp()) return Promise.resolve(null);
  const task=tail.then(async()=>{
    const response=await fetch('/__plan_desktop_ai/settings',{method:'POST',redirect:'error',
      headers:{'Content-Type':'application/json','X-Plan-Extension':'1','X-Plan-Session':'start'},
      body:JSON.stringify(event),signal:AbortSignal.timeout(5000)});
    if(!response.ok) throw new Error();
    return await response.json() as T|null;
  }).catch(()=>{
    window.dispatchEvent(new CustomEvent('planx:toast',{detail:{bottom:true,text:currentLocale()==='en'
      ? 'The local AI extension did not respond.' : 'Локальное расширение AI не ответило.'}}));
    return null;
  });
  tail=task.then(()=>{});
  return task;
}

export function useDesktopTool(){
  const [tool,setTool]=useState<Tool|null>(null);
  const lang=currentLocale();
  useEffect(()=>{
    if(!personalApp()) return;
    let live=true;
    void desktopEvent<Tool>({type:'config',lang}).then(value=>{if(live) setTool(value);});
    return ()=>{live=false;};
  },[lang]);
  return tool;
}

export function useDesktopActions(tool:Tool|null,ids:string[]){
  const [values,setValues]=useState<Values>({});
  const key=tool?ids.join(','):'';
  useEffect(()=>{
    if(!key) return;
    let live=true;
    void desktopEvent<Values>({type:'values',ids:key.split(',')}).then(data=>{
      if(live&&data) setValues(data);
    });
    return ()=>{live=false;};
  },[key]);
  return (id?:string)=>{
    if(!tool||!id||!Object.hasOwn(values,id)) return null;
    return <span className="ai-local-actions" data-modal-no-drag translate="no">
      {tool.choices.map(([code,icon,label])=>{
        const active=values[id]===code;
        return <button type="button" key={code} aria-pressed={active} title={label} aria-label={label}
          onClick={async()=>{
            const value=active?'':code;
            if(await desktopEvent({type:'choose',id,value})) setValues(prev=>({...prev,[id]:value}));
          }}><img src={emojiUrl(icon)} width={20} height={20} alt="" draggable={false}/></button>;
      })}
    </span>;
  };
}
