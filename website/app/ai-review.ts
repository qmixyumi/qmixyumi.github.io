import type {ImportRow} from './import-parser';

export type Proposal={index:number;title:string;place:string;kind:string};
export type ModelSize='1.5B'|'3B';
const categories=['景點','酒店','交通','日常','購物','活動','美食'];
export const schema=JSON.stringify({
 type:'object',required:['place','kind'],
 properties:{place:{type:'string'},kind:{type:'string',enum:categories}}
});

function focus(row:ImportRow,rows:ImportRow[]){
 // Split stops can share the same source paragraph. Never send sibling text.
 const title=row.title.trim();
 if(row.option||rows.some(r=>r!==row&&r.source===row.source))return title;
 const plain=row.source.replace(/^(?:早上|上午|中午|下午|傍晚|晚上|清晨|夜晚)[：:]\s*/,'').trim();
 // Expand only generic descriptions, never an edited proper name.
 if(/^(?:參觀|遊覽|前往)?(?:公園|教堂|酒店|餐廳|博物館)$/.test(title)&&!plain.includes(title)&&plain.endsWith(title.slice(-2))&&!/[，、,；;。→／/\n\t]/.test(plain)&&plain.length<=40)return plain;
 return title;
}
export function reviewInput(rows:ImportRow[]){
 return rows.flatMap((r,index)=>r.include||r.option?[{index,source:focus(r,rows).slice(0,100)}]:[]);
}

function supportedPlace(place:string,source:string){
 if(place.length<2||place.length>40||!source.includes(place))return false;
 if(/[，,。；;、：:→／/（）()\n\t]|待定|待確認|未定|不詳|未知|待選|二選一|附近|前往|返回|安排|入住|退房|休息|體驗|探店|採購|清晨|夜景|早餐|出發|抵達/.test(place))return false;
 if(/^(?:酒店|旅館|民宿|車站|機場|市區|景區|餐廳|手信|街景|補拍街景|行李|收拾行李|返程|拍片優先|美食|活動|目的地|公園|木屋)$/.test(place))return false;
 const tail=source.slice(source.indexOf(place)+place.length);
 return !/^(?:[東南西北]?站|大街|大世界|公園|教堂|景區|廣場|酒店|機場|度假區|博物館|紀念塔)/.test(tail);
}

export function inspectBatch(json:string,rows:ImportRow[],allowed:number[]){
 const results:Proposal[]=[];
 const seen=new Set<number>();
 let protectedRows=0,rejectedPlaces=0;
 const parsed=JSON.parse(json);
 if(!Array.isArray(parsed?.items))throw Error('AI 回應格式錯誤');
 for(const entry of parsed.items){
  if(!entry||!Number.isInteger(entry.index)||!allowed.includes(entry.index)||seen.has(entry.index))continue;
  const row=rows[entry.index];
  if(!row||!categories.includes(entry.kind)||typeof entry.place!=='string')continue;
  seen.add(entry.index);
  const source=focus(row,rows);
  const offered=entry.place.trim();
  if((row.kind&&row.kind!==entry.kind)||(row.place&&offered&&row.place!==offered))protectedRows++;
  // Only fill an empty field. Ignore unexpected keys, even if the model
  // tries to change names, ticket times, notes or other itinerary details.
  const safe=!row.option&&!/機場.*車站待選/.test(row.title)&&supportedPlace(offered,source)&&row.source.includes(offered);
  if(!row.place&&offered&&!safe)rejectedPlaces++;
  const place=row.place||(safe?offered:'');
  const kind=row.kind||(row.ticket?'交通':entry.kind);
  if(place!==row.place||kind!==row.kind)results.push({index:entry.index,title:row.title,place,kind});
 }
 if(parsed.items.length&&!seen.size)throw Error('AI 冇傳回有效項目');
 return {results,protectedRows,rejectedPlaces,answered:seen.size};
}
export function parseProposals(json:string,rows:ImportRow[],allowed:number[]){
 return inspectBatch(json,rows,allowed).results;
}

// Stop a failed worker only once. Ignore queued replies after retry, cancel
// or an edit of the underlying itinerary.
export function startReview(worker:Worker,rows:ImportRow[],progress:(text:string)=>void,
 finish:(results:Proposal[],message:string)=>void,timeout=180000,model:ModelSize="1.5B"){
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
   const report=data.report;
   const stats=report?(' · 已回覆 '+report.answered+' / '+reviewInput(rows).length+' 項 · 可補 '+results.length+' 項 · 保留原值 '+report.protectedRows+' 項 · 略過可疑地點 '+report.rejectedPlaces+' 項'):'';
   done((data.partial?'AI 中途有項目未能分析。已保留原有預覽。':results.length?'請對照原文，勾選想套用嘅建議。':'暫時冇額外建議。')+stats,results);
  }catch{done('AI 回應格式有問題，已保留預覽。')}
 };
 arm();
 try{worker.postMessage({rows,model})}catch{done('未能傳送到本機 AI，已保留預覽。')}
 return cancel;
}
