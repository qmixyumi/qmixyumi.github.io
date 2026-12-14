import {useEffect,useRef,useState} from 'react';
import type {ImportRow} from './import-parser';
import type {Proposal} from './ai-review';

export function AIReview({rows,apply}:{rows:ImportRow[];apply:(rows:ImportRow[])=>void}){
 const worker=useRef<Worker|null>(null);
 const [progress,setProgress]=useState('');
 const [message,setMessage]=useState('');
 const [proposals,setProposals]=useState<Proposal[]>([]);
 useEffect(()=>{
  setProposals([]);setProgress('');setMessage('');
  return ()=>{worker.current?.terminate();worker.current=null};
 },[rows]);
 function stop(note:string){
  worker.current?.terminate();worker.current=null;setMessage(note);setProgress('');
 }
 function run(){
  if(!('gpu' in navigator))return stop('呢部裝置未支援 WebGPU，可以繼續用一般整理。');
  setProposals([]);setProgress('準備本機模型…');setMessage('');
  try{
   const w=new Worker(new URL('./ai-worker.ts',import.meta.url),{type:'module'});
   worker.current=w;
   w.onerror=()=>stop('模型未能啟動，請檢查連線同 WebGPU 支援。');
   w.onmessage=({data})=>{
    if(w!==worker.current)return;
    if(data.progress)setProgress(data.progress);
    else if(data.error)stop(data.error);
    else{setProposals(data.results);stop(data.results.length?'請對照原文，勾選想套用嘅建議。':'暫時冇額外建議。')}
   };
   w.postMessage(rows);
  }catch{stop('裝置未能啟動本機 AI。')}
 }
 return <details className="planner-edit">
  <summary>AI 智能整理（選用）</summary>
  <p>本機 Qwen2.5 會核對已選行程同備選方案嘅名稱、地點及分類，列出要確認嘅問題。首次需下載約 1 GB 模型，建議用 Wi-Fi，需要支援 WebGPU。修改預覽會取消今次分析。</p>
  <button type="button" className="secondary" onClick={progress?()=>stop('已取消'):run}>{progress?'取消分析':'下載或啟動模型並分析'}</button>
  <p role="status">{progress||message}</p>
  {proposals.map(p=><label className="check-row" key={p.index}>
   <input type="checkbox" name="aiChoice" value={p.index}/>
   <span>{rows[p.index].title} → {p.title} · {p.kind} · {p.place}<br/>{p.question}<small>原文　{rows[p.index].source}</small></span>
  </label>)}
  {!!proposals.length&&<button type="button" className="primary" onClick={e=>{
   const selected=new FormData(e.currentTarget.form!).getAll('aiChoice');
   if(!selected.length){setMessage('請先勾選建議。');return}
   apply(rows.map((row,index)=>{
    const p=proposals.find(x=>x.index===index);
    if(!p||!selected.includes(String(index)))return row;
    return {...row,title:p.title,place:p.place,kind:p.kind,hint:[row.hint,p.question].filter(Boolean).join(' ')};
   }));
  }}>套用已選建議</button>}
 </details>
}
