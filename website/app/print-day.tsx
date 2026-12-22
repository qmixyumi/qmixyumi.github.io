import {dateAt,kinds,stopTime,type Trip,type Stop} from './model';
import './print.css';
/** The paper version of a day: on screen it stays hidden, and printing 行程地圖 shows only this. The page itself is made of
 * buttons and a map, which come out blank or half empty on paper. */
export default function PrintDay({trip,day}:{trip:Trip;day:number}){
 const date=dateAt(trip,day),weekday='日一二三四五六'[new Date(date+'T00:00:00Z').getUTCDay()];
 const stops:Stop[]=trip.stops.filter(s=>s.day===day&&!s.deletedAt&&s.status!=='取消').sort((a,b)=>a.time.localeCompare(b.time));
 const tickets=(trip.tickets||[]).filter(t=>!t.deletedAt&&t.departure.slice(0,10)===date).sort((a,b)=>a.departure.localeCompare(b.departure));
 const stays=(trip.stays||[]).filter(s=>s.day<=day&&day<s.day+s.nights);
 return <section className="print-day">
  <header><h1>{trip.name}</h1><p>DAY {String(day).padStart(2,'0')} · {date}（星期{weekday}）{trip.destination&&' · '+trip.destination}</p></header>
  {stays.map(s=><p key={s.day+s.place}><b>住宿</b> {s.place}</p>)}
  {tickets.map(t=><p key={t.id}><b>{t.type==='flight'?'飛機':t.type==='train'?'火車':'高鐵'} {t.number}</b> {t.departure.slice(11,16)} {t.from} → {t.to}{t.arrival&&' '+(t.arrival.slice(0,10)===date?'':t.arrival.slice(5,10)+' ')+t.arrival.slice(11,16)+' 抵達'}{t.boarding&&' · 登機 '+t.boarding}{t.seat&&' · 座位 '+t.seat}</p>)}
  {stops.length?<ol>{stops.map((s,i)=><li key={s.id}>
   <time>{stopTime(s)}{s.end&&'–'+s.end}</time>
   <div><h2>{kinds[s.kind]||'📍'} {s.title}</h2>
    {s.place&&<p>地點：{s.place}</p>}
    {s.booking&&<p>預約：{s.booking}</p>}
    {s.note&&<p>備註：{s.note}</p>}
    {s.planB&&<p>雨天備案：{s.planB}</p>}
    {stops[i+1]&&s.travel&&s.travel!=='毋須交通'&&<p className="print-leg">↓ {s.travel} · {s.minutes} 分鐘</p>}
   </div></li>)}</ol>:<p>當日未有行程。</p>}
 </section>;
}
