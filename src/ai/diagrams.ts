import {currentLocale} from '../i18n/english';
import type {Item} from '../model/types';
import {labOn} from '../labs/labs';
import {commandBudget} from './limits';
import {requireValue as check} from './properties';

// Match exactly the item lists accepted by prepare, including those inside a slide.
export function* creationItems(actions:unknown[]){
  for(const raw of actions){
    const a=raw as {op?:string;items?:unknown;slides?:unknown};
    const batches=a?.op==='add_items'?[a]:a?.op==='add_slides'&&Array.isArray(a.slides)?a.slides:[];
    for(const batch of batches) if(Array.isArray(batch?.items)){
      for(const item of batch.items) if(item&&typeof item==='object') yield item as Record<string,unknown>;
    }
  }
}

// Render through the same isolated engine as the interactive editor. Never accept
// HTML, an SVG or a preview image supplied by the assistant.
async function preview(code:string,signal:AbortSignal){
  const {connectMermaid}=await import('../labs/mermaidEngine');
  signal.throwIfAborted();
  const frame=document.createElement('iframe');
  frame.className='diagram-engine';
  frame.sandbox.add('allow-scripts');
  frame.tabIndex=-1;
  frame.setAttribute('aria-hidden','true');
  let stop:(()=>void)|undefined,abort:(()=>void)|undefined,timer:number|undefined;
  try{
    return await new Promise<{preview:string;w:number;h:number}>((resolve,reject)=>{
      abort=()=>reject(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      const failed=()=>reject(new Error(currentLocale()==='en'?'Check the Mermaid code.':'Проверьте код текстовой диаграммы.'));
      timer=window.setTimeout(failed,15000);
      stop=connectMermaid(frame,port=>{
        port.onmessage=({data})=>{
          const {preview,w,h}=data??{};
          if(typeof preview==='string'&&preview.startsWith('data:image/png;base64,')&&w>0&&h>0&&Number.isFinite(w+h))
            resolve({preview,w,h});
          else failed();
        };
        port.postMessage({id:1,code});
      });
      document.body.appendChild(frame);
    });
  }finally{
    if(abort) signal.removeEventListener('abort',abort);
    clearTimeout(timer);
    stop?.();
    frame.remove();
  }
}

export async function renderDiagrams(actions:unknown[],prompt:string,signal:AbortSignal){
  const drafts=new Map<unknown,Partial<Item>>();
  const diagrams=new Map<string,Partial<Item>>();
  for(const item of creationItems(actions)){
    if(item.type!=='mermaid'&&item.type!=='embed') continue;
    check(drafts.size<commandBudget&&labOn(item.type));
    const {embedUrl,webDraft,diagramSize}=await import('../labs/embed');
    if(item.type==='embed'){
      const input=item.url;
      check(typeof input==='string'&&/^https:\/\//i.test(input)&&prompt.match(/https:\/\/[^\s<>"']+/gi)?.some(s=>s.replace(/[.,!?)»]+$/,'')===input||s===input));
      const url=embedUrl(input);
      check(url,currentLocale()==='en'?'Provide an HTTPS URL to embed.':'Укажите HTTPS-адрес для встраивания.');
      drafts.set(item,{...webDraft('embed'),webObject:{kind:'embed',url}});
    }else{
      const code=item.code;
      check(typeof code==='string'&&code.trim()&&code.length<=50000);
      if(!diagrams.has(code)){
        const image=await preview(code,signal);
        diagrams.set(code,{...webDraft('mermaid'),...diagramSize(image.w,image.h),webObject:{kind:'mermaid',code,preview:image.preview}});
      }
      drafts.set(item,diagrams.get(code)!);
    }
  }
  return drafts;
}
