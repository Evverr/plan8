import {commandBudget} from './limits';
import {cleanLatex,safeLatex,type Formula} from '../labs/formula/model';
import {requireValue as check} from './properties';

// Models can supply only notation. Masks always come from Plan's own local
// renderer, never from a provider or board snapshot. Load MathLive on demand.
export async function renderFormulas(actions:unknown[],signal:AbortSignal){
  check(actions.length<=commandBudget);
  const sources=new Set<string>();
  const collect=(value:unknown)=>{
    check(typeof value==='string'&&value.length<=2048,'Проверьте запись LaTeX');
    const latex=cleanLatex(value);
    check(latex&&safeLatex(latex)&&!/[\\]placeholder\b|[\\](frac|dfrac|tfrac|sqrt)\s*$/.test(latex),'Проверьте запись LaTeX');
    sources.add(latex);
  };
  for(const raw of actions){
    const action=raw as {op?:string;items?:{type?:string;latex?:unknown}[];latex?:unknown};
    if(action?.op==='set_formula') collect(action.latex);
    if(action?.op==='add_items'&&Array.isArray(action.items)){
      for(const item of action.items) if(item?.type==='formula') collect(item.latex);
    }
  }
  check(sources.size<=commandBudget);
  const rendered=new Map<string,Formula>();
  if(!sources.size) return rendered;
  const {renderFormula}=await import('../labs/formula/preview');
  for(const latex of sources){
    signal.throwIfAborted();
    try {rendered.set(latex,await renderFormula(latex));}
    catch {throw new Error('Проверьте запись LaTeX');}
  }
  return rendered;
}

export function renderedFormula(rendered:ReadonlyMap<string,Formula>,value:unknown){
  check(typeof value==='string');
  const formula=rendered.get(cleanLatex(value));
  check(formula,'Проверьте запись LaTeX');
  return formula;
}
