import {useRef,useState} from 'react';
import {days,dateAt,kinds,stopTime,type Trip,type Stop,uid} from './model';
import {locked,moveTime} from './schedule';

type Props={
 trip:Trip;selected:string;select:(date:string)=>void;
 add:(day:number)=>void;edit:(stop:Stop)=>void;
 update:(fn:(trip:Trip)=>void,label:string)=>void;
};
const numberOf=(date:string,trip:Trip)=>1+Math.round((Date.parse(date)-Date.parse(trip.start))/86400000);

function copyStop(s:Stop,day:number):Stop{
 return {id:uid(),day,time:s.time,end:s.end,timing:s.timing,title:s.title,kind:s.kind,place:s.place,
  lat:s.lat,lng:s.lng,travel:s.travel,minutes:s.minutes,note:s.note,planB:s.planB,
  status:'已安排',rating:{QMI:null,YUMI:null},
  shots:s.shots?.map(shot=>({...shot,id:uid(),done:false}))};
}

export function CalendarPlanner({trip,selected,select,add,edit,update}:Props){
 const [mode,setMode]=useState('月曆');
 const [choice,setChoice]=useState('');
 const [target,setTarget]=useState(1);
 const [time,setTime]=useState('');
 const [msg,setMsg]=useState('');
 const hold=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const held=useRef(false);
 const count=days(trip);
 const day=selected>=trip.start&&selected<=trip.end?numberOf(selected,trip):1;
 const first=mode==='每週'?day-(day-1)%7:day;
 const list=Array.from({length:mode==='每週'?Math.min(7,count-first+1):1},(_,i)=>first+i);
 const items=trip.stops.filter(s=>!s.deletedAt&&s.status!=='取消').sort((a,b)=>a.time.localeCompare(b.time));
 const active=items.find(s=>s.id===choice);
 function pick(s?:Stop){
  setChoice(s?.id||'day');setTarget(s?.day||day);setTime(s?.time||'');setMsg('');
 }
 function go(d:number){select(dateAt(trip,d));setChoice('');setMsg('')}
 function move(s:Stop,d:number,next:string,copy=false){
  if(!copy&&locked(s)){setMsg('固定行程請直接撳名稱編輯。');return}
  const patch=next&&next!==s.time?moveTime(s,next):null;
  if(next&&next!==s.time&&!patch){setMsg('活動會跨午夜，請改用其他時間。');return}
  if(!next&&s.time){setMsg('請揀開始時間。');return}
  if(!copy&&s.day===d&&s.time===next)return;
  if(!window.confirm((copy?'複製':'移動')+'「'+s.title+'」到 '+dateAt(trip,d)+' '+(next||stopTime(s))+'？'))return;
  update(t=>{
   const item=copy?copyStop(s,d):t.stops.find(x=>x.id===s.id);
   if(!item)return;
   item.day=d;
   if(patch)Object.assign(item,patch);
   if(copy)t.stops.push(item);
  },copy?'複製行程':'移動行程');
  go(d);setMsg('已更新 '+dateAt(trip,d)+'，可在逐日路線檢查時間。');
 }
 function copyDay(){
  const source=items.filter(s=>s.day===day);
  if(!source.length||target===day)return;
  if(!window.confirm('複製 '+source.length+' 項到 '+dateAt(trip,target)+'？現有項目會保留。'))return;
  update(t=>t.stops.push(...source.map(s=>copyStop(s,target))),'複製全日');
  go(target);
 }
 function drop(e:React.DragEvent,d:number,next?:string){
  e.preventDefault();e.stopPropagation();
  const s=items.find(x=>x.id===e.dataTransfer.getData('application/x-trip-stop'));
  if(s)move(s,d,next||s.time);
 }
 function cancelHold(){clearTimeout(hold.current)}
 return <section className="planner" data-mode={mode}>
  <div className="actions">{['月曆','每週','時間軸'].map(v=><button key={v} aria-pressed={mode===v} className={mode===v?'primary':'secondary'} onClick={()=>{setMode(v);setChoice('')}}>{v}</button>)}</div>
  <div className="planner-nav">
   <button className="secondary" disabled={first===1} onClick={()=>go(Math.max(1,first-(mode==='每週'?7:1)))}>{mode==='每週'?'上一週':'上一日'}</button>
   <strong>{trip.name} · Day {day}</strong>
   <button className="secondary" disabled={first+list.length>count} onClick={()=>go(first+list.length)}>{mode==='每週'?'下一週':'下一日'}</button>
  </div>
  <div className="actions">
   <button className="primary" onClick={()=>add(day)}>＋ 新增行程</button>
   <button className="secondary" disabled={!items.some(s=>s.day===day)||count===1} onClick={()=>pick()}>複製全日</button>
   <button className="text-btn" onClick={()=>{const today=new Date().toLocaleDateString('sv-SE',{timeZone:trip.timezone});if(today>=trip.start&&today<=trip.end)go(numberOf(today,trip));else setMsg('今日喺旅程日期以外。')}}>今日</button>
  </div>
  {choice&&(active||choice==='day')&&<div className="planner-edit">
   <b>{active?.title||'複製全日'}</b>
   <label>揀日期<select value={target} onChange={e=>setTarget(Number(e.target.value))}>{Array.from({length:count},(_,i)=><option key={i} value={i+1}>{dateAt(trip,i+1)}</option>)}</select></label>
   {active&&<label>開始時間<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>}
   <small>複製會略過費用、預約編號、相片同評分，請核對備註。</small>
   <div className="actions">{active&&!locked(active)&&<button className="primary" onClick={()=>move(active,target,time)}>移動</button>}
    <button className="secondary" disabled={!active&&day===target} onClick={()=>active?move(active,target,time,true):copyDay()}>複製</button>
    <button className="text-btn" onClick={()=>setChoice('')}>取消</button>
   </div>
  </div>}
  {msg&&<p role="status">{msg}</p>}
  <div className={mode==='每週'?'planner-week':'planner-list'}>
   {list.map(d=>{
    const entries=items.filter(s=>s.day===d);
    return <article key={d} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,d)}>
     <div className="planner-nav"><button className="text-btn" onClick={()=>go(d)}>{dateAt(trip,d)} · {entries.length} 項</button><button className="secondary" aria-label={'新增 '+dateAt(trip,d)} onClick={()=>add(d)}>＋</button></div>
     {entries.map(s=><div key={s.id} className="planner-stop" draggable={!locked(s)}
      onDragStart={e=>{cancelHold();e.dataTransfer.setData('application/x-trip-stop',s.id)}}>
      <button className="text-btn" onPointerDown={e=>{held.current=false;if(e.pointerType==='touch')hold.current=setTimeout(()=>{held.current=true;pick(s)},550)}}
       onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold}
       onClick={()=>{if(!held.current)edit(s);held.current=false}}>
       <time>{stopTime(s)}{s.end?' – '+s.end:''}</time> {kinds[s.kind]} {s.title}
      </button>
      <button className="text-btn" onClick={()=>pick(s)}>{locked(s)?'複製':'移動／複製'}</button>
     </div>)}
     {mode==='時間軸'&&<div className="planner-times">{Array.from({length:24},(_,i)=>{
      const slot=String(i).padStart(2,'0')+':00';
      return <button className="secondary" key={slot} onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,d,slot)} onClick={()=>{if(active)setTime(slot);else setMsg('先揀「移動／複製」，或將活動拖到時間格。')}}>{slot}</button>
     })}</div>}
    </article>
   })}
  </div>
 </section>
}
