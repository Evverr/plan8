import {guide,starProtocol} from './guide';

export class AssistantError extends Error {}
export class AssistantLimitError extends AssistantError {}

export const schema = {type:'object',additionalProperties:false,required:['message','operations'],
  properties:{message:{type:'string'},operations:{type:'string'}}};

export async function systemPrompt(input:unknown) {
  const english = (input as { lang?: unknown } | null)?.lang === 'en';
  const [context,protocol]=await Promise.all([guide(input),starProtocol()]);
  return context+'\n\n'+protocol+'\n'+(english ? 'Answer in English.' : 'Отвечай по-русски.');
}

export function parseReply(output:string) {
  if(typeof output==='string' && output.length<=64000) {
    try {
      // Accept a single fenced JSON response from compatible providers.
      // Never extract a command from prose or choose between competing plans.
      const body=output.trim();
      const result=JSON.parse(body.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1]??body);
      if('operations' in result&&'actions' in result) throw new Error();
      const plan='operations' in result?result.operations:result.actions;
      const actions=typeof plan==='string'?JSON.parse(plan):plan;
      if(typeof result.message==='string' && Array.isArray(actions))
        return {message:result.message as string,actions:actions as unknown[]};
    } catch { /* Never expose raw provider output in errors. */ }
  }
  throw new AssistantError('Помощник вернул неверный формат ответа. Доска не изменилась.');
}
