import {useState, type ReactNode} from 'react';
import {resolveDay,ticketReady, type ImportRow} from './import-parser';
import type {Trip} from './model';
import './planner.css';

export function markDuplicates(rows:ImportRow[],start:string,trip?:Trip){
 const signature=(day:number,time:string,title:string)=>[day,time,title.trim().replace(/\s/g,'')].join('|');
 const seen=new Set(trip?.stops.filter(s=>!s.deletedAt).map(s=>signature(s.day,s.time,s.title)));
 return rows.map(r=>{
  const day=resolveDay(r,start);
  if(!r.include||!day)return r;
  const key=signature(day,r.time,r.title);
  if(seen.has(key))return {...r,include:false,hint:'同日同時間已有相同名稱，已略過。'};
  seen.add(key);
  return r;
 });
}

export function toggleImport(rows:ImportRow[],row:ImportRow,include:boolean){
 return rows.map(r=>{
  if(r===row)return {...r,include};
  if(include&&row.option&&r.option&&r.day===row.day&&r.date===row.date&&
     r.id.replace(/-\d+$/,'')===row.id.replace(/-\d+$/,''))return {...r,include:false};
  return r;
 });
}

const filters=['每日行程','待確認','已忽略','全部'] as const;
type Props={
 rows:ImportRow[];start:string;total:number;
 change:(rows:ImportRow[])=>void;
 editor:(r:ImportRow,i:number)=>ReactNode;
};
export function DayReview({rows,start,total,change,editor}:Props){
 const [filter,setFilter]=useState<typeof filters[number]>('每日行程');
 const picked=rows.filter(r=>r.include);
 const dayOf=(r:ImportRow)=>resolveDay(r,start)||0;
 const invalid=(r:ImportRow)=>!Number.isInteger(dayOf(r))||!r.title.trim()||dayOf(r)<1||dayOf(r)>total||!!(r.end&&r.time&&r.end<r.time);
 const needs=(r:ImportRow)=>r.include&&(invalid(r)||r.timing==='suggested'||(!r.time&&r.timing!=='allDay')||!!(r.ticket&&!ticketReady(r)));
 const choices=new Set(rows.filter(r=>r.option&&r.include).map(r=>r.id.replace(/-\d+$/,'')+'|'+dayOf(r)));
 const groups=new Map<number,ImportRow[]>();
 if(filter==='每日行程')for(let i=1;i<=Math.min(total,366);i++)groups.set(i,[]);
 for(const r of rows){
  const show=filter==='全部'||(filter==='已忽略'?!r.include:filter==='待確認'?needs(r)||r.option&&!choices.has(r.id.replace(/-\d+$/,'')+'|'+dayOf(r)):r.include||r.option);
  if(!show)continue;
  const day=dayOf(r);
  if(!groups.has(day))groups.set(day,[]);
  groups.get(day)!.push(r);
 }
 const suggested=picked.filter(r=>r.timing==='suggested');
 const missing=picked.filter(r=>!r.time&&r.timing!=='allDay');
 return <div className="day-review">
  <p role="status">已揀 {picked.length} 項 · {suggested.length} 項建議時間 · {missing.length} 項時間未定 · {picked.filter(invalid).length} 項要修正</p>
  <div className="actions">{filters.map(f=><button type="button" key={f} className={filter===f?'primary':'secondary'} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div>
  {suggested.some(r=>!r.ticket)&&<button type="button" className="text-btn" onClick={()=>change(rows.map(r=>suggested.includes(r)&&!r.ticket?{...r,timing:'fixed',hint:''}:r))}>接受建議時間（班次另行核對）</button>}
  {!groups.size&&<p>呢個分類暫時冇項目。</p>}
  {[...groups].sort(([a],[b])=>a-b).map(([d,list])=><section key={d}>
   <h4>{d>0?'Day '+d:'日期待填'} {Number.isFinite(Date.parse(start))&&Number.isInteger(d)&&d>0&&d<=366&&new Date(Date.parse(start)+(d-1)*86400000).toISOString().slice(5,10).replace('-','/')}</h4>
   {!list.some(r=>r.include)&&filter==='每日行程'&&<p role="status">未有已選行程，可喺「已忽略」補選。</p>}
   {list.map(r=><div className="review-line" key={r.id}>
    <input type="checkbox" aria-label={'加入 '+r.title} checked={r.include} onChange={()=>change(toggleImport(rows,r,!r.include))}/>
    <details><summary>{r.option?'方案 '+r.option+' · ':''}{r.timing==='allDay'?'全日':r.time?(r.timing==='suggested'?'約 ':'')+r.time:'時間未定'}　{r.title||'填寫名稱'} <small>{r.kind} {r.ticket?(ticketReady(r)?r.timing==='fixed'?'· 已核對時間':'· 文件時間':'· 核對班次'):''} {invalid(r)?'· 核對日期／名稱／時間':''}</small></summary>
     {editor(r,rows.indexOf(r))}
    </details>
   </div>)}
  </section>)}
 </div>
}
