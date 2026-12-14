import type {Stop} from './model';

export const locked=(s:Stop)=>!!s.locked||!!s.booking?.trim()||s.kind==='交通'||s.status==='已到訪';
const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
const clock=(value:number)=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');

export function shiftLater(stops:Stop[]){
 const changes=new Map<string,{time:string;end:string}>();
 let earliest=0;
 const ordered=stops.filter(s=>s.time&&!s.deletedAt&&s.status!=='取消').sort((a,b)=>a.time.localeCompare(b.time));
 for(const s of ordered){
  const start=minutes(s.time);
  const duration=s.end?minutes(s.end)-start:0;
  if(duration<0)return {changes,error:'請先修正跨午夜行程。'};
  const time=Math.max(start,earliest);
  if(time>start){
   if(locked(s))return {changes,error:'會撞到固定行程「'+s.title+'」，請先調整之前嘅活動。'};
   if(time+duration>=1440)return {changes,error:'會跨午夜，請先調整行程。'};
   changes.set(s.id,{time:clock(time),end:s.end?clock(time+duration):''});
  }
  earliest=time+Math.max(1,duration+s.minutes);
 }
 return {changes,error:''};
}

export function moveTime(s:Stop,time:string){
 const end=minutes(time)+(s.end&&s.time?minutes(s.end)-minutes(s.time):0);
 if(end>=1440||end<minutes(time))return null;
 return {time,end:s.end?clock(end):'',timing:'fixed' as const};
}
