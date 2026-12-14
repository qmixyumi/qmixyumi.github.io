import type {Trip,Stop} from './model';
import type {Ticket} from './tickets';

// Only new imports have a stable link. Matching by station or time could change
// an unrelated booking on another day, or a second passenger's ticket.
export function linkedSchedule(trip:Trip,ticket:Ticket){
 if(!ticket.stopId)return null;
 const stop=trip.stops.find(s=>s.id===ticket.stopId);
 if(!stop||stop.deletedAt||stop.status==='取消')return {message:'相關行程已刪除或取消，票券同票價仍保留，請核對。'};
 if(stop.kind!=='交通')return {message:'相關行程已改分類，請核對交通票券。'};
 const [date,time]=ticket.departure.split('T');
 const day=1+Math.round((Date.parse(date)-Date.parse(trip.start))/86400000);
 const sameZone=ticket.departureZone===ticket.arrivalZone;
 const end=sameZone&&ticket.arrival.startsWith(date+'T')&&ticket.arrival>ticket.departure?ticket.arrival.slice(11,16):'';
 const changed=day!==stop.day||time!==stop.time;
 if(!changed&&(!ticket.arrival||!stop.end||end===stop.end))return null;
 const message='「'+stop.title+'」同票券時間唔一致。';
 if(date<trip.start||date>trip.end||stop.status==='已到訪'||stop.locked||stop.booking?.trim())
  return {message:message+'請手動核對已鎖定、已到訪或旅程日期以外嘅行程。'};
 const patch:Pick<Stop,'day'|'time'|'end'|'timing'>={day,time,end,timing:'fixed'};
 const preview=date+' '+time+(end?' – '+end:'（結束時間留空）');
 return {message,patch,preview};
}
