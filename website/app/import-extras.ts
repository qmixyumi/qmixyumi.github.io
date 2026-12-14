import type {ImportRow} from './import-parser';
import type {Stop} from './model';

export type Stay={day:number;nights:number;place:string};
export function extractExtras(raw:string){
 const nights=new Map<number,string>();
 const checks=new Set<string>();
 const quotes=new Set<string>();
 let day=0,section='',owner='';
 for(const source of raw.split('\n')){
  const line=source.trim();
  const heading=line.match(/^(?:[一二三四五六七八九十]+、)(.*)/);
  if(heading){section=heading[1];owner='';continue}
  const date=line.match(/^(?:Day\s*|第)(\d+)(?:[天日]|\s|$)/i);
  if(date)day=Number(date[1]);
  const stay=line.match(/^住宿[：:]\s*(.+)/);
  if(stay&&day)nights.set(day,stay[1].replace(/[。.]$/,''));
  const cells=line.split('\t');
  const night=cells[0].match(/^第\s*(\d+)\s*晚$/);
  if(night&&cells.length>=4)nights.set(Number(night[1]),cells.slice(2).join(' · '));
  if(/待確認|待辦|清單/.test(section)){
   const group=line.match(/^\d+[.、]\s*(.+)/);
   if(group)owner=group[1];
   if(/^[·•●-]/.test(line))checks.add([owner,line.slice(1).trim()].filter(Boolean).join(' · '));
  }
  if(/(?:約|參考|預算).{0,12}[¥￥$]|[¥￥$]\s*\d+[-–—]/.test(line))quotes.add(line.slice(0,350));
  for(const item of ['充電寶','保濕用品','保暖用品','護臀','護膝','證件']){
   if(line.includes(item)&&/帶|保暖|備|租借/.test(line))checks.add(item+' · '+(/租借/.test(line)?'確認租借':'出發前檢查'));
  }
 }
 const stays:Stay[]=[];
 for(const [day,place] of [...nights].sort(([a],[b])=>a-b)){
  const last=stays.at(-1);
  if(last&&last.place===place&&last.day+last.nights===day)last.nights++;
  else stays.push({day,nights:1,place});
 }
 return {stays,checks:[...checks],quotes:[...quotes]};
}

export function addShots(rows:ImportRow[],stops:Stop[],uid:()=>string){
 const seen=new Set<string>();
 rows.forEach((row,i)=>{
  const cue=row.source.split(/[；。]/).find(s=>/拍攝|拍片|夜拍|補拍|拍日落|拍清晨|夜景|旁白/.test(s));
  if(!cue||seen.has(row.source))return;
  seen.add(row.source);
  const related=stops.filter((s,j)=>rows[j].source===row.source);
  const target=related.findLast(s=>s.place&&cue.includes(s.place))||stops[i];
  target.shots=[{id:uid(),kind:cue.includes('旁白')?'line':'shot',text:cue.slice(0,200),done:false}];
 });
}
