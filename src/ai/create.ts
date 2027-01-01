import {renderedFormula} from './math';
import type {Formula} from '../labs/formula/model';
import type {Board} from '../model/board';
import {syncOps} from '../model/components';
import {DEFAULTS,uid,type Item} from '../model/types';
import {newTable,tableLook} from '../model/table';
import {cardLayout} from '../model/card';
import {doodleSize} from '../canvas/doodles';
import {PAD_IN,PAD_TOP} from '../labs/stickyPad';
import {codeFit,CODE_FS,CODE_LANG,CODE_NEW,CODE_RAD,LANGS} from '../labs/codeBlock';
import {FORM_W,FORM_H,FORM_RAD} from '../labs/formObject';
import {HEADER_W,headerHeight} from '../labs/header';
import {POLL_W,POLL_RAD,pollLayout} from '../labs/poll';
import {myId} from '../labs/labs';
import {shapedBy} from '../labs/paths';
import {assets,number,requireValue as check} from './properties';

type Kind=keyof typeof assets;
type Data=Record<string,unknown>;
const text=(v:unknown)=>{check(typeof v==='string'&&v.length<=4000);return v;};

// One catalogue cursor per request, including requests split across operations.
export function creator(formulas:ReadonlyMap<string,Formula>=new Map()){
  const used=new Map<Kind,Set<string>>();
  function pick(k:Kind,v:unknown){
    const ids:string[]=assets[k], seen=used.get(k)??new Set<string>();
    used.set(k,seen);
    if(seen.size===ids.length) seen.clear();
    if(v===undefined||v==='any'){
      const free=ids.filter(id=>!seen.has(id));
      v=free[Math.floor(Math.random()*free.length)];
    }
    check(typeof v==='string'&&ids.includes(v),'Нет такого элемента в каталоге Plan.');
    seen.add(v);
    return v;
  }
  return (p:Data,web?:Partial<Item>):Item|undefined=>{
    const base={id:uid(),x:0,y:0,z:0};
    function keys(extra:string){
      const valid=new Set(('ref type x y '+extra).split(' '));
      check(Object.keys(p).every(k=>valid.has(k)));
    }
    switch(p.type){
      case 'emoji':case 'icon':case 'doodle':{
        const kind=p.type;
        keys(kind+' size w h'+(kind==='icon'?' color':''));
        const id=pick(kind,p[kind]);
        const size=number(p.size??(kind==='doodle'?doodleSize(id):DEFAULTS[kind].w),1,10000);
        const box={...base,w:number(p.w??size,1,10000),h:number(p.h??size,1,10000)};
        if(kind==='doodle')return {...box,type:'image',doodle:id};
        if(kind==='emoji')return {...box,type:kind,emoji:id};
        return {...box,type:kind,icon:id,color:text(p.color??'ink')};
      }
      case 'table':{
        // A standalone table has no extra title or implicit header row.
        keys('cols rows cells header');
        const cols=number(p.cols,1,12,true),rows=number(p.rows,1,30,true);
        check(p.header===undefined||typeof p.header==='boolean');
        const data=newTable(cols,rows);
        if(p.cells!==undefined){
          check(Array.isArray(p.cells)&&p.cells.length===cols*rows);
          data.cells=p.cells.map(value=>{
            check((typeof value==='string'||Number.isFinite(value))&&String(value).length<=500);
            return String(value);
          });
        }
        const look=tableLook(cols);
        if(!p.header) delete look.cellFmt;
        return {...DEFAULTS.table,...base,type:'table',...data,...look};
      }
      case 'card':{
        keys('text color emoji');
        const objectLayout=cardLayout(text(p.text??'Карточка'),text(p.color??'blue'),p.emoji===undefined?undefined:pick('emoji',p.emoji));
        const {w,h}=objectLayout.frame;
        return {...DEFAULTS.frame,...base,type:'frame',w,h,inst:'@object',text:'Карточка',members:[],born:Date.now(),objectLayout,manualCardEmoji:p.emoji!==undefined};
      }
      case 'pad':
        keys('color');
        return {...DEFAULTS.sticky,...base,type:'sticky',pad:true,nt:true,text:'',w:DEFAULTS.sticky.w+2*PAD_IN,h:DEFAULTS.sticky.h+PAD_TOP+PAD_IN,...(p.color!==undefined&&{color:text(p.color)})};
      case 'formula':{
        keys('latex color');
        const formula=renderedFormula(formulas,p.latex);
        return {...DEFAULTS.formula,...base,type:'formula',formula,w:formula.width,h:formula.height,color:text(p.color??'ink')};
      }
      case 'code':{
        keys('text language');
        const code=text(p.language??CODE_LANG);
        check(Object.hasOwn(LANGS,code),'Неизвестный язык блока кода.');
        const i:Item={...base,type:'rect',...CODE_NEW,code,text:text(p.text??''),fs:CODE_FS,ff:'mono',ta:'left',va:'top',rad:CODE_RAD};
        return typeof document==='undefined'?i:{...i,...codeFit(i,i.text??'',{w:960,h:720})};
      }
      case 'form':
        keys('');
        return {...base,type:'rect',w:FORM_W,h:FORM_H,rad:FORM_RAD,form:true,fv:['',''],text:''};
      case 'title':{
        keys('text desc icon color');
        const i:Item={...base,type:'rect',hd:true,text:text(p.text??'Заголовок'),desc:text(p.desc??''),icon:p.icon===undefined?'kanban':pick('icon',p.icon),color:text(p.color??'blue'),sc:'none',w:HEADER_W,h:1};
        return {...i,h:headerHeight(i)};
      }
      case 'poll':{
        keys('text options');
        const options=p.options??['',''];
        check(Array.isArray(options)&&options.length>=2&&options.length<=20);
        const i:Item={...base,type:'rect',poll:true,pd:true,pq:text(p.text??''),po:options.map(text),pa:myId(),text:'',rad:POLL_RAD,w:POLL_W,h:1};
        return {...i,h:Math.round(pollLayout(i).h)};
      }
      case 'mermaid':case 'embed':{
        keys(p.type==='mermaid'?'code':'url');
        check(web?.webObject?.kind===p.type);
        return {...base,...DEFAULTS.rect,type:'rect',...web};
      }
      case 'line':case 'arrow':
      case 'ink':case 'path':{
        keys('points color sw');
        const arrow=p.type==='arrow',line=arrow||p.type==='line';
        check(Array.isArray(p.points)&&p.points.length>=(p.type==='path'?3:2)&&p.points.length<=256);
        if(line) check(p.points.length===2);
        const nodes=p.points.map(pair=>{
          check(Array.isArray(pair)&&pair.length===2);
          const point={x:number(pair[0],-10000,10000),y:number(pair[1],-10000,10000)};
          return {p:point,i:point,o:point};
        });
        const type=p.type==='path'?'polygon':'ink',sw=arrow?0:number(p.sw??2,1,100);
        const shapeLine=arrow?'arrow':line||undefined;
        const shape=shapedBy({type,w:1,iw:1,sw,shapeLine},nodes);
        return {...base,type,w:1,h:1,sw,fo:arrow ? .9 : 1,shapeLine,
          color:text(p.color??(arrow?'#E0572E':type==='ink'?'#212121':'blue')),...(type==='ink'&&!arrow&&{sharp:true}),...shape};
      }
    }
  };
}

export function placeBatch(draft:Board,batch:{p:Data,item:Item}[],center:{x:number,y:number},layer?:string){
  // Keep the layout local. The complete composition moves together afterwards.
  const occupied:Item[]=[];
  const gap=24,cols=Math.min(5,Math.ceil(Math.sqrt(batch.length)));
  // A positioned composition can have intentionally narrow gaps. Only resolve real overlaps.
  const clearance=batch.every(({p})=>p.x!=null&&p.y!=null)?0:gap;
  let top=center.y;
  for(let n=0;n<batch.length;n+=cols) top-=(Math.max(...batch.slice(n,n+cols).map(b=>b.item.h))+(n?gap:0))/2;
  for(let n=0;n<batch.length;n+=cols){
    const row=batch.slice(n,n+cols);
    let left=center.x-(row.reduce((s,b)=>s+b.item.w,0)+gap*(row.length-1))/2;
    for(const {p,item} of row){
      const {id,w,h}=item;
      let x=number(p.x??Math.round(left),-1e7,1e7),y=number(p.y??Math.round(top),-1e7,1e7);
      // Frames intentionally contain other objects.
      while(item.type!=='frame'){
        const hit=occupied.find(i=>i.type!=='frame'&&x<i.x+i.w+clearance&&x+w+clearance>i.x&&y<i.y+i.h+clearance&&y+h+clearance>i.y);
        if(!hit) break;
        if(p.y===undefined||p.x!==undefined)y=number(hit.y+hit.h+gap,-1e7,1e7);
        else x=number(hit.x+hit.w+gap,-1e7,1e7);
      }
      draft.update(id,{x,y,...(layer!==undefined&&{ly:layer})});
      const placed=draft.get(id)!;
      occupied.push(placed);
      if(placed.objectLayout){
        const ops=syncOps([placed],[]);
        draft.update(id,ops.change.get(id)??{});
        for(const child of ops.add) draft.add(child);
      }
      left+=w+gap;
    }
    top+=Math.max(...row.map(b=>b.item.h))+gap;
  }
}
