import {stopTime} from './model';
'use client';
import {useState} from 'react';
import {Share2,CalendarPlus,Copy} from 'lucide-react';
import type {Trip,Stop,Expense} from './model';
import {amount,dateAt,kinds,days} from './model';
import {suggestZone,zoneShort} from './zones';
import {zonedMoment} from './zone-time';

// Currencies with a reference rate (see rates.ts) that are most useful for Hong Kong travellers.
export const currencies=['HKD','JPY','TWD','CNY','MOP','KRW','THB','SGD','MYR','VND','PHP','IDR','INR','AED','USD','CAD','AUD','NZD','EUR','GBP','CHF','SEK','NOK','DKK','CZK','HUF','PLN','TRY','ISK','MXN','BRL','ZAR'];

const hkd=(e:Expense)=>(e.status==='退款'?-1:1)*e.amount*e.rate;

function Bars({rows}:{rows:[string,number][]}){const max=Math.max(1,...rows.map(r=>Math.abs(r[1])));return <div className="bars">{rows.map(([label,v])=><div className="bar-row" key={label}><span>{label}</span><div className="bar-track"><i style={{width:Math.max(2,Math.abs(v)/max*100)+'%'}}/></div><b>HKD {amount(v)}</b></div>)}</div>}

export function ExpenseCharts({trip}:{trip:Trip}){
 const paid=trip.expenses.filter(e=>e.status!=='未付'&&!e.deletedAt);
 if(!paid.length)return null;
 const by=(key:(e:Expense)=>string)=>{const m=new Map<string,number>();for(const e of paid)m.set(key(e),(m.get(key(e))||0)+hkd(e));return [...m.entries()]};
 const categories=by(e=>(kinds[e.category]||'')+' '+e.category).sort((a,b)=>b[1]-a[1]);
 const daily=by(e=>e.date).sort((a,b)=>a[0].localeCompare(b[0])).map(([d,v])=>[d.slice(5).replace('-','/'),v] as [string,number]);
 const total=paid.reduce((a,e)=>a+hkd(e),0),daysWithSpend=daily.length;
 return <section className="two-col expense-charts"><section className="panel"><div className="section-title"><h2>按分類</h2><span className="tag">已付淨額</span></div><Bars rows={categories}/></section><section className="panel"><div className="section-title"><h2>每日花費</h2></div><div className="expense-means"><span>全程 {days(trip)} 日 · 日均 HKD {amount(total/Math.max(1,days(trip)))}</span><span>有記錄嘅 {daysWithSpend} 日 · 日均 HKD {amount(total/Math.max(1,daysWithSpend))}</span></div><Bars rows={daily}/></section></section>;
}

const ics=(s:string)=>s.replace(/[\\;,]/g,m=>'\\'+m).replace(/\r?\n/g,'\\n');
const utc=(at:number)=>new Date(at).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
/** Start and end of an event. With a known zone they are real moments, so the calendar is right wherever the phone is;
 * without one the time stays as typed. An end that is missing or not later becomes one hour. */
function eventTimes(from:string,to:string,fromZone:string,toZone=fromZone){
 const start=zonedMoment(from,fromZone),end=zonedMoment(to,toZone);
 if(start!==null)return ['DTSTART:'+utc(start),'DTEND:'+utc(end!==null&&end>start?end:start+3600000)];
 const typed=(s:string)=>s.replace(/[-:]/g,'')+'00';
 return ['DTSTART:'+typed(from),'DTEND:'+typed(to>from?to:new Date(Date.parse(from+':00Z')+3600000).toISOString().slice(0,16))];
}
const ticketIcon:Record<string,string>={flight:'✈',train:'🚆','high-speed':'🚄'};
export function tripCalendar(trip:Trip){
 const zone=trip.timezone||'',live=trip.stops.filter(x=>!x.deletedAt&&x.status!=='取消'),shown=new Set<string>(),made=utc(Date.now());
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//QMI x YUMI//Travel//ZH-HK','CALSCALE:GREGORIAN'];
 const event=(id:string,times:string[],title:string,place:string,about:(string|false|undefined)[])=>{const text=about.filter(Boolean).join('\n');lines.push('BEGIN:VEVENT','UID:'+id+'@qmixyumi.github.io','DTSTAMP:'+made,...times,'SUMMARY:'+ics(title),...(place?['LOCATION:'+ics(place)]:[]),...(text?['DESCRIPTION:'+ics(text)]:[]),'END:VEVENT')};
 for(const t of (trip.tickets||[]).filter(x=>!x.deletedAt)){
  // A journey that is both a ticket and a stop of the day is one event, with the ticket's own times.
  const stop=live.find(s=>!shown.has(s.id)&&(t.stopId?s.id===t.stopId:s.kind==='交通'&&dateAt(trip,s.day)+'T'+s.time===t.departure));
  if(stop)shown.add(stop.id);
  // A ticket without zones: read them from the place names; in the middle of the trip it is the trip's own zone.
  const date=t.departure.slice(0,10),usual=date>trip.start&&date<trip.end?zone:'';
  const out=t.departureZone||suggestZone(t.from)||usual,back=t.arrivalZone||suggestZone(t.to)||usual;
  const local=(s:string,z:string)=>s.replace('T',' ')+'（當地時間'+(z?'，'+zoneShort(z,new Date(s.slice(0,10)+'T12:00:00Z')):'')+'）';
  event((stop||t).id,eventTimes(t.departure,t.arrival,out,back),[ticketIcon[t.type],t.number,t.from,'→',t.to].filter(Boolean).join(' '),stop?.place||t.from,
   ['出發：'+local(t.departure,out),t.arrival&&'抵達：'+local(t.arrival,back),t.boarding&&'登機／上車：'+t.boarding,t.seat&&'座位：'+t.seat,t.cabin&&'艙等：'+t.cabin,stop?.booking&&'預訂：'+stop.booking,t.note,stop?.note]);
 }
 for(const s of live.filter(x=>!shown.has(x.id))){const date=dateAt(trip,s.day);
  event(s.id,s.time?eventTimes(date+'T'+s.time,s.end>s.time?date+'T'+s.end:'',zone):['DTSTART;VALUE=DATE:'+date.replace(/-/g,'')],(s.timing==='pending'?'[時間未定] ':s.timing==='suggested'?'[暫定] ':'')+s.title,s.place,[s.booking&&'預訂：'+s.booking,s.note]);
 }
 lines.push('END:VCALENDAR');return lines.join('\r\n');
}
export function dayText(trip:Trip,day:number,stops:Stop[]){return [`${trip.name} · DAY ${day} · ${dateAt(trip,day)}`,...stops.map(s=>`${stopTime(s)}${s.end?'–'+s.end:''}  ${kinds[s.kind]||''} ${s.title}${s.place?' @ '+s.place:''}`)].join('\n')}

function download(name:string,text:string,type:string){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

export function DayExport({trip,day,stops}:{trip:Trip;day:number;stops:Stop[]}){
 const [msg,setMsg]=useState('');
 const text=dayText(trip,day,stops);
 async function share(){try{if(navigator.share){await navigator.share({title:trip.name,text});return}await navigator.clipboard.writeText(text);setMsg('已複製當日行程文字')}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setMsg('未能分享或複製，請改用「分享行程」')}}
 return <span className="day-export"><button className="secondary" onClick={share} title="分享或複製當日行程"><Share2 size={15}/> 分享當日</button><button className="secondary" onClick={async()=>{try{await navigator.clipboard.writeText(text);setMsg('已複製當日行程文字')}catch{setMsg('未能複製，請手動選取')}}} title="複製當日行程文字"><Copy size={15}/></button><button className="secondary" onClick={()=>{download(trip.name.replace(/[\\/:*?"<>|]/g,'_')+'.ics',tripCalendar(trip),'text/calendar');setMsg('已下載 .ics（連票券），可匯入 Google／Apple 日曆'+(trip.timezone?'；喺其他時區睇，日曆會自動換算時間':''))}} title="匯出全程到日曆"><CalendarPlus size={15}/> 日曆</button>{msg&&<small role="status">{msg}</small>}</span>;
}
