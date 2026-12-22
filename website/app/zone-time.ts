// A ticket shows the local time of each place. These turn 「當地時間 + 時區」 into real moments, so two places can be compared.
/** Minutes a zone is ahead of UTC at that moment; null when the text is not a zone name. */
export function zoneOffset(zone:string,at:number):number|null{
 try{
  const p:Record<string,number>={};
  for(const x of new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(at))p[x.type]=Number(x.value);
  return Math.round((Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute)-Math.floor(at/60000)*60000)/60000);
 }catch{return null}
}
/** The moment (in milliseconds) of a local 「2026-12-22T09:30」 in that zone; null without a usable zone or time. */
export function zonedMoment(stamp:string,zone:string):number|null{
 if(!zone||!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(stamp))return null;
 const wall=Date.parse(stamp.slice(0,16)+':00Z');
 if(Number.isNaN(wall))return null;
 const guess=zoneOffset(zone,wall);
 if(guess===null)return null;
 // Near a daylight-saving change the first guess can be an hour off, so it is read again at the moment found.
 return wall-(zoneOffset(zone,wall-guess*60000)??guess)*60000;
}
/** What a clock in that zone shows at the moment, as 「2026-12-22T09:30」. */
export const zoneClock=(at:number,zone:string)=>new Date(at+(zoneOffset(zone,at)??0)*60000).toISOString().slice(0,16);
type Journey={departure:string;arrival:string;departureZone:string;arrivalZone:string};
/** The arrival is before the departure, with the clocks of both places taken into account. */
export function arrivesTooEarly(t:Journey){
 if(!t.arrival)return false;
 if(t.departureZone===t.arrivalZone)return t.arrival<t.departure;
 const out=zonedMoment(t.departure,t.departureZone),back=zonedMoment(t.arrival,t.arrivalZone);
 if(out!==null&&back!==null)return back<=out;
 // One zone is not filled in: only a gap no two places on earth can have (26 hours) is surely wrong.
 return Date.parse(t.arrival+':00Z')+26*3600000<=Date.parse(t.departure+':00Z');
}
