import {AsyncLocalStorage} from 'node:async_hooks';

type Source = {
  name:string; description:string; inputSchema:Record<string,unknown>;
  read:(args:unknown,signal:AbortSignal)=>Promise<string>|string;
};
type Readers = {search:boolean;instructions:string;tools:Source[];
  localReply?:{message:string;actions:unknown[];summary?:string}}|undefined;
export type ReaderFactory = (input:unknown)=>Readers|Promise<Readers>;
// Only installed by a trusted host for the lifetime of a verified request.
export const readerFactory=new AsyncLocalStorage<ReaderFactory>();

export async function requestReaders(input:unknown){
  const policy=await readerFactory.getStore()?.(input);
  const tools=policy?.tools??[];
  let remaining=12;
  return {
    localReply:policy?.localReply,
    search:policy?.search?'live':'disabled',
    instructions:policy?.instructions,
    specs:tools.map(({name,description,inputSchema})=>({type:'function',name,description,inputSchema})),
    async call(params:{tool:string;arguments:unknown;namespace?:unknown},signal:AbortSignal){
      const source=tools.find(t=>t.name===params.tool);
      if(!source||params.namespace!=null) return;
      try {
        signal.throwIfAborted();
        if(--remaining<0) throw new Error();
        const text=await source.read(params.arguments,signal);
        return {success:true,contentItems:[{type:'inputText',text:text.slice(0,32000)}]};
      } catch {
        return {success:false,contentItems:[{type:'inputText',text:'Read failed or unavailable. Tell the user. Do not infer the contents.'}]};
      }
    }
  };
}
