import {AssistantError, parseReply, systemPrompt} from './protocol';

export type Endpoint = {url:URL; model:string; key?:string; auth?:'bearer'|'x-api-key'};

export async function propose(endpoint:Endpoint,input:unknown,signal:AbortSignal) {
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  signal.throwIfAborted();
  signal.addEventListener('abort',cancel);
  const timer=setTimeout(cancel,120000);
  try {
    const headers: Record<string,string> = {'Content-Type':'application/json'};
    if (endpoint.key) {
      if (endpoint.auth === 'x-api-key') headers['X-Api-Key'] = endpoint.key;
      else headers.Authorization = 'Bearer '+endpoint.key;
    }
    const response=await fetch(endpoint.url,{
      method:'POST',redirect:'error',signal:controller.signal,
      headers,
      body:JSON.stringify({
        model:endpoint.model,stream:false,response_format:{type:'json_object'},
        messages:[{role:'system',content:await systemPrompt(input)},{role:'user',content:JSON.stringify(input)}],
      }),
    });
    if(!response.ok || !response.body)
      throw new AssistantError('Ошибка сервиса AI (HTTP '+response.status+'). Проверь адрес, модель и доступ.');
    const reader=response.body.getReader();
    const decoder=new TextDecoder();
    let size=0, body='';
    for(;;) {
      const {done,value}=await reader.read();
      if(done) break;
      if((size+=value.length)>1_000_000) throw new AssistantError('Слишком длинный ответ AI.');
      body+=decoder.decode(value,{stream:true});
    }
    return parseReply(JSON.parse(body+decoder.decode()).choices?.[0]?.message?.content);
  } finally {
    cancel();
    clearTimeout(timer);
    signal.removeEventListener('abort',cancel);
  }
}
