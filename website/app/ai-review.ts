import type {ImportRow} from './import-parser';

export type Proposal={index:number;title:string;place:string;kind:string;question:string};
const categories=['景點','酒店','交通','日常','購物','活動','美食'];
export const schema=JSON.stringify({
 type:'object',required:['items'],properties:{items:{type:'array',items:{
  type:'object',required:['index','title','place','kind','question'],
  properties:{index:{type:'integer'},title:{type:'string'},place:{type:'string'},kind:{type:'string',enum:categories},question:{type:'string'}}
 }}}
});

export function reviewInput(rows:ImportRow[]){
 return rows.map((r,index)=>({index,day:r.day||r.date,title:r.title.slice(0,100),source:r.source.slice(0,230)}))
  .filter(({index})=>rows[index].include||rows[index].option);
}

export function parseProposals(json:string,rows:ImportRow[],allowed:number[]){
 const result:Proposal[]=[];
 let valid=false;
 const parsed=JSON.parse(json);
 if(!Array.isArray(parsed?.items))throw Error('AI 回應格式錯誤');
 for(const entry of parsed.items){
  if(!entry||!Number.isInteger(entry.index)||!allowed.includes(entry.index)||result.some(p=>p.index===entry.index))continue;
  const row=rows[entry.index];
  if(!row||!categories.includes(entry.kind)||![entry.title,entry.place,entry.question].every(v=>typeof v==='string'))continue;
  valid=true;
  const clean=(v:unknown)=>typeof v==='string'?v.trim().slice(0,100):'';
  const title=clean(entry.title)||row.title;
  const place=clean(entry.place);
  const question=clean(entry.question);
  const proposal={index:entry.index,title,place:place&&row.source.includes(place)?place:row.place,kind:row.ticket?'交通':entry.kind,question};
  if(title!==row.title||proposal.place!==row.place||proposal.kind!==row.kind||question)result.push(proposal);
 }
 if(parsed.items.length&&!valid)throw Error('AI 冇傳回有效項目');
 return result;
}

// Stop a failed worker only once. Ignore queued replies after retry, cancel
// or an edit of the underlying itinerary.
export function startReview(worker:Worker,rows:ImportRow[],progress:(text:string)=>void,
 finish:(results:Proposal[],message:string)=>void,timeout=180000){
 let ended=false;
 let timer:ReturnType<typeof setTimeout>;
 function cancel(){
  if(ended)return;
  ended=true;clearTimeout(timer);worker.terminate();
 }
 function done(message:string,results:Proposal[]=[]){
  if(ended)return;
  cancel();finish(results,message);
 }
 function arm(){
  clearTimeout(timer);
  timer=setTimeout(()=>done('AI 太耐冇回應，已停止。已保留預覽，可重試或繼續一般整理。'),timeout);
 }
 worker.onerror=()=>done('AI 啟動失敗，請檢查網絡同 WebGPU 支援。已保留預覽。');
 worker.onmessageerror=()=>done('讀唔到 AI 回應，已保留預覽。');
 worker.onmessage=({data})=>{
  if(ended)return;
  if(typeof data?.progress==='string'&&data.progress){progress(data.progress);arm();return}
  if(typeof data?.error==='string'&&data.error){done(data.error);return}
  if(!Array.isArray(data?.results)){done('AI 回應格式有問題，已保留預覽。');return}
  try{
   const results=parseProposals(JSON.stringify({items:data.results}),rows,reviewInput(rows).map(v=>v.index));
   done(data.partial?'AI 中途停止，只顯示已完成嘅建議。其餘預覽已保留。':results.length?'請對照原文，勾選想套用嘅建議。':'暫時冇額外建議。',results);
  }catch{done('AI 回應格式有問題，已保留預覽。')}
 };
 arm();
 try{worker.postMessage(rows)}catch{done('未能傳送到本機 AI，已保留預覽。')}
 return cancel;
}
