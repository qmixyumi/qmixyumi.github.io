import type {Data,Trip} from './model';
import {binEntry,unbinEntry} from './quest-model';
export const alive=<T extends {deletedAt?:string}>(items:T[])=>items.filter(x=>!x.deletedAt);
/** Calendar cells and day details share the same recoverable-deletion filter. */
export const tripsOnDate=(trips:Trip[],date:string)=>alive(trips).filter(t=>t.start<=date&&t.end>=date);
export function visibleTrip(t:Trip):Trip{return {...t,settlements:alive(t.settlements||[]),stops:alive(t.stops),expenses:alive(t.expenses),checks:alive(t.checks),notes:alive(t.notes),tickets:alive(t.tickets||[])}}
export type BinKind='trips'|'stops'|'expenses'|'tickets'|'notes'|'checks'|'settlements'|'quest';
/** Ratings are shared by all trips, so their rows carry this instead of a trip id. */
export const QUEST_BIN='quest';
export type BinRow={kind:BinKind;id:string;tripId:string;title:string;at:string};
/** An automatic expense that was turned into a separate kept entry when its stop was recycled. The kept copy carries its id (retained-<id>-<time>), so the original must never come back or it would count twice. */
export function isRetainedOriginal(t:{expenses:{id:string}[]},id:string){const p='retained-'+id+'-';return t.expenses.some(e=>e.id.startsWith(p))}
/** A live expense that already stands for this recycled one: its kept copy, or another live row from the same automatic source. */
export function expenseAlreadyCounted(t:{expenses:{id:string;source?:string;deletedAt?:string}[]},id:string){const row=t.expenses.find(e=>e.id===id);if(!row)return false;const p='retained-'+id+'-';return t.expenses.some(e=>e!==row&&!e.deletedAt&&(e.id.startsWith(p)||(!!row.source&&e.source===row.source)))}
export function trashRows(d:Data):BinRow[]{const rows:BinRow[]=[];for(const t of d.trips){if(t.deletedAt){rows.push({kind:'trips',id:t.id,tripId:t.id,title:t.name,at:t.deletedAt});continue}for(const kind of ['stops','expenses','tickets','notes','checks','settlements'] as const)for(const x of t[kind]||[]){if(x.deletedAt&&!(kind==='expenses'&&isRetainedOriginal(t,x.id)))rows.push({kind,id:x.id,tripId:t.id,title:('title' in x?x.title:'text' in x?x.text:x.from+' → '+x.to).slice(0,100),at:x.deletedAt})}}for(const e of d.quest?.trash||[])if(!d.quest!.entries.some(x=>x.id===e.id))rows.push({kind:'quest',id:e.id,tripId:QUEST_BIN,title:e.name,at:e.deletedAt});return rows}
export function markDeleted(d:Data,kind:BinKind,tripId:string,id:string,deleted:boolean){if(kind==='quest'){if(d.quest)(deleted?binEntry:unbinEntry)(d.quest,id);return}const t=d.trips.find(x=>x.id===tripId);if(!t)return;const item=kind==='trips'?t:t[kind]?.find(x=>x.id===id);if(item)item.deletedAt=deleted?new Date().toISOString():undefined;}
export function localDate(zone:string,now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now)}
export function todayDay(t:Trip,today:string){const n=Math.floor((Date.parse(today)-Date.parse(t.start))/86400000)+1;return Math.max(1,Math.min(Math.floor((Date.parse(t.end)-Date.parse(t.start))/86400000)+1,n))}

/** Recycled stops outside shortened dates need an explicit replacement DAY. */
export function restoreStopDay(t:Trip,id:string,day:number){
 const max=Math.round((Date.parse(t.end)-Date.parse(t.start))/86400000)+1;
 if(!Number.isInteger(day)||day<1||day>max)return false;
 const s=t.stops.find(s=>s.id===id&&s.deletedAt);if(!s)return false;
 s.day=day;delete s.deletedAt;return true;
}
