import {useEffect,useRef,useState} from 'react';
import {ticketDetails,type ImportRow} from './import-parser';
import {startReview,reviewInput,type ModelSize,type Proposal} from './ai-review';

type PendingProps={
 rows:ImportRow[]; edit:(id:string,patch:Partial<ImportRow>)=>void;
 stays:{day:number;nights:number;place:string}[]; edits:Record<string,string>;
 updateStay:(day:number,value:string)=>void;
};

export function PendingDetails({rows,edit,stays,edits,updateStay}:PendingProps){
 const tickets=rows.filter(r=>r.include&&r.ticket&&r.kind==='交通'&&
  (r.serviceNumber!==undefined||!ticketDetails(r.original||[r.title,r.detail].join(' '),r.ticket).number||r.timing==='suggested'||!r.time));
 const unnamed=rows.filter(r=>r.include&&r.kind==='酒店'&&
  /^(?:辦理)?(?:入住|住宿|check.?in)\s*(?:酒店|旅館|民宿)?[。.]?$/i.test(r.title)&&!stays.some(s=>Number(r.day)>=s.day&&Number(r.day)<s.day+s.nights));
 const returns=rows.filter(r=>r.include&&/機場.*車站待選/.test(r.title));
 const groups=new Map<string,ImportRow[]>();
 for(const r of rows.filter(r=>r.option)){
  const key=[r.id.replace(/-\d+$/,''),r.day,r.date].join('|');
  groups.set(key,[...groups.get(key)||[],r]);
 }
 if(!tickets.length&&!groups.size&&!stays.length&&!unnamed.length&&!returns.length)return null;
 return <details className="planner-edit pending-details">
  <summary>集中核對 · 住宿 {stays.length+unnamed.length} · 班次 {tickets.length} · 方案 {groups.size+returns.length}</summary>
  <p>未訂好可以留待之後補。改動行程會停止進行中嘅 AI 分析。</p>
  {stays.map(s=><label className="field" key={s.day}>Day {s.day} · {s.nights} 晚 · 確認酒店名或保留地區
   <input value={edits[s.day]??s.place} placeholder={s.place} onChange={e=>updateStay(s.day,e.target.value)}/>
  </label>)}
  {unnamed.map(r=><label className="field" key={r.id}>{r.date||'Day '+r.day} · {r.title} · 酒店名或地址
   <input value={r.place} onChange={e=>edit(r.id,{place:e.target.value})}/>
  </label>)}
  {tickets.map(r=><section key={r.id}>
   <strong>{r.date||'Day '+r.day} · {r.title}</strong>
   <label className="field">{r.ticket==='flight'?'航班編號':'車次'}（選填）
    <input maxLength={20} value={r.serviceNumber??ticketDetails(r.original||[r.title,r.detail].join(' '),r.ticket||'').number} onChange={e=>edit(r.id,{serviceNumber:e.target.value})}/>
   </label>
   <label className="field">出發時間{r.timing==='suggested'?'（建議，請核對）':''}
    <input type="time" value={r.time} onChange={e=>edit(r.id,{time:e.target.value})}/>
   </label>
   {r.timing==='suggested'&&r.time&&<button type="button" className="secondary" onClick={()=>edit(r.id,{timing:'fixed',hint:''})}>確認 {r.time} 出發</button>}
   {(!r.time||r.timing==='suggested')&&<small>確認出發時間後先會建立票券。</small>}
  </section>)}
  {[...groups].map(([key,options])=><section key={key}>
   <strong>{options[0].date||'Day '+options[0].day} · 揀一個方案或暫時留空</strong>
   {options.map(r=><label key={r.id} className="check-row"><input type="checkbox" checked={r.include} onChange={()=>edit(r.id,{include:!r.include})}/>
    <span>{r.option} · {r.title}<small>{r.detail}</small></span></label>)}
  </section>)}
  {returns.map(r=><label key={r.id} className="field">{r.date||'Day '+r.day} · 返程去邊個機場或車站？
   <input value={r.place} onChange={e=>edit(r.id,{place:e.target.value})}/>
  </label>)}
 </details>
}

export function AIReview({rows,apply}:{rows:ImportRow[];apply:(rows:ImportRow[])=>void}){
 const [model,setModel]=useState<ModelSize>('1.5B');
 const cancel=useRef<(()=>void)|null>(null);
 const [progress,setProgress]=useState('');
 const [message,setMessage]=useState('');
 const [proposals,setProposals]=useState<Proposal[]>([]);
 useEffect(()=>{
  setProposals([]);setProgress('');setMessage('');
  return ()=>{cancel.current?.();cancel.current=null};
 },[rows]);
 function stop(note:string){
  cancel.current?.();cancel.current=null;setMessage(note);setProgress('');
 }
 function run(){
  if(!reviewInput(rows).length)return stop('請先揀要整理嘅行程。');
  if(!('gpu' in navigator))return stop('呢部裝置未支援 WebGPU，可以繼續用一般整理。');
  const began=performance.now();
  setProposals([]);setProgress('準備本機模型…');setMessage('');
  try{
   const w=new Worker(new URL('./ai-worker.ts',import.meta.url),{type:'module'});
   cancel.current=startReview(w,rows,setProgress,(results,note)=>{
    setProposals(results);setMessage(model+' · '+((performance.now()-began)/1000).toFixed(1)+' 秒 · '+note);setProgress('');cancel.current=null;
   },undefined,model);
  }catch{stop('裝置未能啟動本機 AI。')}
 }
 return <details className="planner-edit">
  <summary>AI 智能整理（選用）</summary>
  <p>只建議補空白，已填嘅名稱、地點、分類同時間會保留。勾選並套用先會改預覽。</p>
  <label className="field">本機 Qwen2.5 模型
   <select value={model} disabled={!!progress} onChange={e=>{setModel(e.target.value as ModelSize);setProposals([]);setMessage('')}}>
    <option value="1.5B">1.5B · 較輕量（約 1 GB）</option>
    <option value="3B">3B · 較大（約 2 GB）</option>
   </select>
  </label>
  <p>首次下載建議用 Wi-Fi。需要 WebGPU，3B 佔用較多顯示記憶體。分析期間改行程會取消分析。</p>
  <button type="button" className="secondary" onClick={progress?()=>stop('已取消'):run}>{progress?'取消分析':'下載或啟動模型並分析'}</button>
  <p role="status">{progress||message}</p>
  {proposals.filter(p=>rows[p.index]?.title===p.title).map(p=><label className="check-row" key={p.index}>
   <input type="checkbox" name="aiChoice" value={p.index}/>
   <span className="ai-comparison"><strong>{rows[p.index].date||'Day '+rows[p.index].day} · {p.title}</strong>
    {p.place!==rows[p.index].place&&<span>地點　未填 → <b>{p.place}</b></span>}
    {p.kind!==rows[p.index].kind&&<span>分類　未填 → <b>{p.kind}</b></span>}
    <small>原文　{rows[p.index].source}</small></span>
  </label>)}
  {!!proposals.length&&<button type="button" className="primary" onClick={e=>{
   const selected=new FormData(e.currentTarget.form!).getAll('aiChoice');
   if(!selected.length){setMessage('請先勾選建議。');return}
   apply(rows.map((row,index)=>{
    const p=proposals.find(x=>x.index===index);
    if(!p||!selected.includes(String(index)))return row;
    return {...row,place:row.place||p.place,kind:row.kind||p.kind};
   }));
  }}>套用已選建議</button>}
 </details>
}
