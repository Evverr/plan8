import {currentLocale} from '../i18n/english';
import {CANVAS_PALETTE,STICKY_SWATCHES,STICKY_DEFAULT,INK_COLORS,type Item} from '../model/types';
import {requireValue as check} from './properties';

const names:Record<string,[string,string]>={
  graphite:['Графитовый','Graphite'],gray:['Серый','Grey'],white:['Белый','White'],red:['Красный','Red'],
  orange:['Оранжевый','Orange'],yellow:['Жёлтый','Yellow'],green:['Зелёный','Green'],teal:['Бирюзовый','Teal'],
  blue:['Голубой','Blue'],purple:['Фиолетовый','Purple'],pink:['Розовый','Pink'],none:['Без заливки','No fill'],
};

function colorName(item:Item,en:boolean,hex:boolean){
  const key=(item.color??(item.type==='sticky'?STICKY_DEFAULT:'')).toLowerCase();
  const palette=CANVAS_PALETTE.find(([name,light,strong])=>name===key||light.toLowerCase()===key||strong.toLowerCase()===key);
  const swatch=STICKY_SWATCHES.findIndex(([,color])=>color.toLowerCase()===key);
  const name=palette?.[0]??(swatch===0?'yellow':swatch===1||key==='#ffffff'?'white':CANVAS_PALETTE[swatch]?.[0]??key);
  if(!hex&&Object.hasOwn(names,name)) return names[name][en?1:0];
  const value=key.startsWith('#')?key:item.type==='ink'?INK_COLORS[key]:palette?.[1];
  return value&&/^#[0-9a-f]{6}$/i.test(value)?value.toUpperCase():undefined;
}

// A named swatch matches its visible variants. A hex query requests that exact paint.
export function matchesColor(item:Item,value:unknown){
  if(typeof value!=='string') return item.color===value;
  const q=value.toLowerCase();
  if(q.startsWith('#')) return colorName(item,true,true)?.toLowerCase()===q;
  return item.color===value||colorName(item,true,false)?.toLowerCase()===q||
    colorName(item,false,false)?.toLowerCase()===q;
}

// Values are read from the staged item. Text from the board is never evaluated
// as a second template, a selector or an instruction.
export function calloutLabel(template:unknown,item:Item|undefined,index:number,language:unknown){
  check(typeof template==='string'&&template.length<=4000);
  check(language===undefined||language==='ru'||language==='en');
  const en=(language??currentLocale())==='en';
  const label=template.replace(/\{(n|color|hex|text|size|due|status)\}/g,(_,key:string)=>{
    if(key==='n') return String(index+1);
    check(item);
    const value=key==='color'||key==='hex'?colorName(item,en,key==='hex'):
      key==='size'?Math.round(item.w)+' × '+Math.round(item.h):
      key==='text'?item.text:key==='due'?item.due:
      item.type==='task'?(item.st==='done'||!item.st&&item.done?(en?'Done':'Готово'):item.st==='doing'?(en?'In progress':'В работе'):(en?'To do':'К выполнению')):undefined;
    check(value,en?'The object lacks the requested property.':'У объекта нет нужного свойства.');
    return value;
  });
  check(label.length<=4000);
  return label;
}
