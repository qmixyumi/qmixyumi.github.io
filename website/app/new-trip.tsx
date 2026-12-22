import {fileDigest} from './attachment-sync';
import {PendingDetails,AIReview} from './ai-panel';
import {extractExtras,addShots} from './import-extras';
'use client';
import {useState,useRef,useEffect,useMemo,FormEvent} from 'react';
import {Upload,FileText,CheckCircle,LoaderCircle} from 'lucide-react';
import {DayReview,markDuplicates,toggleImport} from './day-review';
import {Trip,Stop,kinds,uid} from './model';
import {parseItinerary,ticketReady,resolveDay,ImportRow,itineraryMetadata,DateChoice,ticketDetails,bookingNote,transportTotal,type TicketKind} from './import-parser';
import type {Ticket} from './tickets';
import {newQuestEntry,type QuestEntry,type QuestKind} from './quest-model';
const questKind:Record<string,QuestKind>={酒店:'hotel',美食:'food',景點:'spot'};
const ticketLabel={flight:'飛機',train:'火車',['high-speed']:'高鐵'} as const;
export const categoryOptions=['景點','美食','酒店','購物','活動','日常','交通:flight','交通:high-speed','交通:train','交通'];
export const categoryName=(v:string)=>v.startsWith('交通:')?'交通 · '+ticketLabel[v.slice(3) as keyof typeof ticketLabel]:v;
const rowCategory=(r:ImportRow)=>r.kind==='交通'&&r.ticket?'交通:'+r.ticket:r.kind;
const cleanName=(t:string)=>t.replace(/[（(][\s\S]*$/,'').replace(/^(?:入住|退房|check.?in|check.?out)\s*[:：]?\s*/i,'').replace(/^(?:早餐|午餐|晚餐|宵夜|下午茶|lunch|dinner|breakfast)\s*[:：]?\s*/i,'').replace(/\s*(?:早餐|午餐|晚餐|宵夜|lunch|dinner|breakfast)\s*$/i,'').replace(/[，,；;].*$/,'').trim()||t;
const hotelName=/酒店|飯店|饭店|賓館|宾馆|旅館|旅馆|民宿|公寓|hotel|hostel|\binn\b|resort/i;
const clock=(minutes:number)=>String(Math.floor(minutes%1440/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
/** Turns reviewed rows into tickets and atlas entries; text is the whole document, used for seats and fares noted outside the timetable. */
export function rowsToExtras(picked:ImportRow[],start:string,addQuest:boolean,text='',stops?:Stop[]){const day=(r:ImportRow,add=0)=>new Date(Date.parse(start)+(resolveDay(r,start)-1+add)*86400000).toISOString().slice(0,10);
 const tickets:Ticket[]=[];const unpriced:Ticket[]=[];
 for(const r of picked.filter(r=>r.kind==='交通'&&r.ticket&&ticketReady(r))){const d=ticketDetails(r.original||(r.detail?r.title+'（'+r.detail+'）':r.title),r.ticket as TicketKind);
  if(r.serviceNumber!==undefined)d.number=r.serviceNumber.trim().toUpperCase();
  const booked=bookingNote(d.number,text);
  const quote=/約.{0,10}[¥￥$]|[¥￥$]\s*\d+[-–—]/.test(r.source);
  const known=r.end||d.arrival;let arrival='',guessed=false;
  if(known)arrival=day(r,known<r.time?1:0)+'T'+known;
  else if(d.minutes&&r.time){const m=Number(r.time.slice(0,2))*60+Number(r.time.slice(3))+d.minutes;arrival=day(r,Math.floor(m/1440))+'T'+clock(m);guessed=true}
  const zone=r.ticket!=='flight'&&/^[GDC]\d/.test(d.number)?'Asia/Shanghai':'';const gate=d.gate||booked.gate;
  const ticket:Ticket={id:uid(),type:r.ticket as Ticket['type'],from:d.from||tickets[tickets.length-1]?.to||'待確認',to:d.to,departure:day(r)+'T'+r.time,arrival,departureZone:zone,arrivalZone:zone,number:d.number,boarding:'',seat:d.seat||booked.seat,cabin:d.cabin||booked.cabin,currency:d.currency||'HKD',fare:quote?null:d.fare,note:[gate&&`${r.ticket==='flight'?'登機口':'檢票口'} ${gate}`,guessed&&'抵達時間按文件所寫車程推算，請核對',`由行程文件自動分類：${r.title}`,r.detail&&`備註：${r.detail}`].filter(Boolean).join('；').slice(0,500)};
  const linked=stops?.[picked.indexOf(r)];
  if(linked){
   ticket.stopId=linked.id;
   if(!linked.end&&arrival.startsWith(day(r)+'T')&&arrival>ticket.departure&&ticket.type!=='flight'&&!guessed)
    linked.end=arrival.slice(11,16);
  }
  tickets.push(ticket);if(ticket.fare===null)unpriced.push(ticket)}
 const total=transportTotal(text);
 if(total&&!/參考價|參考費用/.test(text)&&unpriced.length&&unpriced.length===tickets.length&&tickets.every(t=>t.type!=='flight')){const share=Math.round(total.total/unpriced.length*100)/100;for(const t of unpriced){t.fare=share;t.currency=total.currency;t.note=(`票價由文件「${total.label}」平均分做 ${unpriced.length} 程，請按訂單核對；`+t.note).slice(0,500)}}
 const entries:QuestEntry[]=[];if(addQuest)for(const r of picked){const k=questKind[r.kind];if(!k||r.option)continue;const name=cleanName(r.title.trim()).slice(0,100);if(!name||(k==='hotel'&&(!hotelName.test(name)||/^(?:返回|回到?|返)/.test(name))))continue;if(entries.some(e=>e.kind===k&&e.name===name))continue;entries.push({...newQuestEntry(k),name,region:r.place===name?'':r.place.slice(0,150),notes:''})}
 return {tickets,entries}}
import {extractFile} from './file-reader';
const SITE_UPDATED='網站啱啱更新咗';
/** Switches to the newest version (activating a waiting service worker first) and reloads. */
async function refreshSite(){try{const reg=await navigator.serviceWorker?.getRegistration();if(reg){await reg.update().catch(()=>{});const w=reg.waiting||reg.installing;if(w){await new Promise<void>(done=>{navigator.serviceWorker.addEventListener('controllerchange',()=>done(),{once:true});w.postMessage({type:'SKIP_WAITING'});setTimeout(done,4000)})}}}catch{}location.reload()}
import {keepFiles} from './attachments';
import {saveValue,readValue,ago} from './drafts';
export function matchOriginals(expected:string[]|undefined,actual:string[]){
 if(!expected?.length||expected.length!==actual.length)return false;
 const sorted=[...actual].sort();
 return [...expected].sort().every((v,i)=>v===sorted[i]);
}
async function fingerprints(files:File[]){
 return Promise.all(files.map(async f=>JSON.stringify([f.name,await fileDigest(f)])));
}
type ImportDraft={fingerprints?:string[];name:string;destination:string;start:string;end:string;budget:string;rows:ImportRow[];raw:string;dateChoices:DateChoice[];files:string[];stayEdits?:Record<string,string>;addPlans?:boolean;addQuest?:boolean};
export type ImportResult={stays:NonNullable<Trip['stays']>;quotes:string[];checks:Trip['checks'];stops:Stop[];tickets:Ticket[];attachments:Awaited<ReturnType<typeof keepFiles>>;entries:QuestEntry[]};
export default function NewTrip({onCreate,into,onImport,initialFiles}:{onCreate:(trip:Trip,quest:QuestEntry[])=>void;into?:Trip;onImport?:(result:ImportResult)=>void;initialFiles?:File[]}){
 const [addPlans,setAddPlans]=useState(true);
 const [stayEdits,setStayEdits]=useState<Record<string,string>>({});
 const [addQuest,setAddQuest]=useState(true);
 const [name,setName]=useState(''),[destination,setDestination]=useState(''),[start,setStart]=useState(into?.start||''),[end,setEnd]=useState(into?.end||''),[budget,setBudget]=useState(''),[files,setFiles]=useState<File[]>([]),[rows,setRows]=useState<ImportRow[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[raw,setRaw]=useState(''),[reviewed,setReviewed]=useState(false),[parsed,setParsed]=useState(false),[drag,setDrag]=useState(false);
 const [dateChoices,setDateChoices]=useState<DateChoice[]>([]);
 const input=useRef<HTMLInputElement>(null),controller=useRef<AbortController|null>(null);useEffect(()=>()=>controller.current?.abort(),[]);
 // Files picked on the attachments page start reading straight away.
 useEffect(()=>{if(initialFiles?.length)choose(initialFiles)},[]);
 // Import review in progress is kept on this device, so a closed window or reload does not lose the checked rows.
const [signatures,setSignatures]=useState<string[]>([]);
 const [draftFailed,setDraftFailed]=useState(false);
 const draftKey='import:'+(into?.id||'new');const [restore,setRestore]=useState(()=>readValue<ImportDraft>(draftKey));const [restoredFiles,setRestoredFiles]=useState<string[]>([]);
  // A new trip starts with one clear choice; the file route only opens the review area once a file has been read.
  const [mode,setMode]=useState<''|'manual'|'file'>(()=>into||restore?'file':'');
 useEffect(()=>{if(rows.length)setDraftFailed(!saveValue(draftKey,{fingerprints:signatures,stayEdits,addPlans,addQuest,name,destination,start,end,budget,rows,raw,dateChoices,files:files.length?files.map(f=>f.name):restoredFiles}))},[rows,name,destination,start,end,budget,raw,stayEdits,addPlans,addQuest,signatures,files,restoredFiles]);
 function applyRestore(){if(!restore)return;const d=restore.value;setMode('file');setSignatures(d.fingerprints||[]);setStayEdits(d.stayEdits||{});setAddPlans(d.addPlans??true);setAddQuest(d.addQuest??true);setName(d.name);setDestination(d.destination);if(!into){setStart(d.start);setEnd(d.end)}setBudget(d.budget);setRows(d.rows);setRaw(d.raw);setDateChoices(d.dateChoices||[]);setRestoredFiles(d.files||[]);setParsed(true);setReviewed(false);setRestore(null);setMessage(`已還原上次核對到一半嘅 ${d.rows.length} 項；請重新揀原檔，內容核對吻合後會保留修改。`)}
 const plans=useMemo(()=>extractExtras(raw),[raw]);
 const picked=rows.filter(r=>r.include);const preview=useMemo(()=>start&&picked.every(r=>Number.isInteger(resolveDay(r,start))&&resolveDay(r,start)>=1&&resolveDay(r,start)<=366)?rowsToExtras(picked,start,true,raw):{tickets:[],entries:[]},[rows,start,raw]);const total=start&&end?Math.round((Date.parse(end)-Date.parse(start))/86400000)+1:0;
 async function choose(list:File[]){if(busy)return;setError('');const valid=['pdf','docx','xlsx','txt','csv','png','jpg','jpeg','webp'];if(list.some(f=>!valid.includes(f.name.split('.').pop()?.toLowerCase()||'')))return setError('唔支援呢種格式。舊版 DOC／XLS 請先另存 DOCX／XLSX。');if(list.length>6||list.reduce((s,f)=>s+f.size,0)>20*1024*1024)return setError('每次最多 6 個檔案，總大小上限 20MB。');let hashes:string[]=[];
  if(list.length){
   const check=new AbortController();controller.current=check;setBusy(true);
   try{hashes=await fingerprints(list);if(check.signal.aborted)return}
   catch{if(check.signal.aborted)return;setError('未能核對附件內容，請重新選擇檔案。');return}
   finally{if(!check.signal.aborted)setBusy(false)}
  }
  if(restoredFiles.length&&!files.length&&list.length&&matchOriginals(signatures,hashes)){
   setFiles(list);setMessage('附件內容吻合，已保留核對修改。');return;
  }
  if((rows.length||restore)&&!window.confirm(restoredFiles.length&&list.length?
    '附件內容不同或舊草稿未有檔案指紋。要重新讀取並取代草稿？取消可保留核對內容。':
    '會取代已核對嘅內容，繼續？'))return;
  setSignatures(hashes);
  setStayEdits({});setRestoredFiles([]);setFiles(list);setDateChoices([]);setRows([]);setRaw('');setParsed(false);setReviewed(false);setMessage('');if(!name&&list.length)setName(list[0].name.replace(/\.[^.]+$/,'').replace(/\s*\d+$/,''));if(list.length)void analyse(list);}
 async function analyse(files:File[]){if(!files.length)return;const c=new AbortController();controller.current=c;setBusy(true);setError('');setParsed(false);setReviewed(false);setStayEdits({});setRows([]);try{const all:ImportRow[]=[];const sources:string[]=[];const choices:DateChoice[]=[];let detectedDestination='';for(const f of files){c.signal.throwIfAborted();setMessage('讀取 '+f.name+'…');const text=await extractFile(f,s=>setMessage(f.name+' · '+s),c.signal);c.signal.throwIfAborted();if(!text.trim())throw Error(f.name+' 未辨識到文字；請換清晰版本或手動填寫。');if(text.length>150000)throw Error(f.name+' 文字太多，請分拆文件。');sources.push('【'+f.name+'】\n'+text);all.push(...parseItinerary(text,`${sources.length}-${f.name}`));const meta=itineraryMetadata(text);detectedDestination ||= meta.destination;for(const choice of meta.choices)if(!choices.some(x=>x.start===choice.start&&x.end===choice.end))choices.push(choice);}if(all.length>250)throw Error('整理出超過 250 項，請分拆文件，避免預覽過長。');if(!all.length)throw Error('未能確認行程表格式。請用「Day／日期、時間、安排、地點」欄位，或貼上每日行程文字；唔會將比較表硬拆成行程。');setDateChoices(choices);if(!destination&&detectedDestination)setDestination(detectedDestination);setRaw(sources.join('\n\n'));const dates=all.filter(r=>r.include).map(r=>r.date).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort();if(into){/* An existing trip keeps its own dates. */}else if(choices.length===1){setStart(choices[0].start);setEnd(choices[0].end)}else if(choices.length>1){if(!choices.some(x=>x.start===start&&x.end===end)){setStart('');setEnd('')}}else if(dates.length){setStart(dates[0]);setEnd(dates[dates.length-1])}setRestore(null);setRows(markDuplicates(all,into?.start||choices[0]?.start||dates[0]||start,into));setParsed(true);setMessage(`已整理 ${all.length} 項候選。請核對跨年日期同星期，文件無年份時會按最近一次行程推算。`)}catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:'辨識失敗，請換清晰版本或稍後再試');else setMessage('已取消辨識，未有建立旅程')}finally{if(!c.signal.aborted)setBusy(false)}}
 function edit(id:string,patch:Partial<ImportRow>){
 if(patch.include!==undefined){const row=rows.find(r=>r.id===id);if(row)setRows(toggleImport(rows,row,patch.include));setReviewed(false);return}
 if(patch.timing==='allDay')patch.time='';else if('time' in patch){patch.timing=patch.time?'fixed':'pending';patch.hint='';if(!patch.time)patch.end=''}
 setRows(rs=>rs.map(r=>r.id===id?{...r,...patch}:r));setReviewed(false)}
 async function submit(e:FormEvent){e.preventDefault();setError('');if(busy)return;if(!start||!end)return setError('請填開始同結束日期。');if(total<1)return setError(`結束日期 ${end} 早過開始日期 ${start}，請修正。`);if(total>366)return setError(`旅程最長 366 日，而家係 ${total} 日。`);if((files.length||rows.length)&&(!parsed||!reviewed))return setError('請先完成整理並核對預覽。');if(into&&!files.length&&!rows.length)return setError('請先選擇行程檔案。');if((files.length||rows.length)&&!picked.length)return setError('請選擇至少一個項目，或清空所選附件後建立空白旅程。');for(const r of picked){const d=resolveDay(r,start);if(!Number.isInteger(d)||d<1||d>total)return setError(`「${r.title}」嘅日期／Day 超出旅程範圍，請修正。`);if(!r.title.trim()||r.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))return setError('請補齊已選行程名稱或修正時間。');if(r.end&&r.end<r.time)return setError(`「${r.title}」結束時間早過開始；跨日班次請用交通票券記錄。`)}
 setBusy(true);try{const attachments=await keepFiles(files);const stops:Stop[]=picked.map(r=>({id:uid(),day:resolveDay(r,start),time:r.time,timing:r.timing||(!r.time?'pending':undefined),end:r.time?r.end:'',title:r.place.trim()&&r.title==='退房及返程（機場／車站待選）'?'退房及返程':r.title.trim(),place:r.place,kind:r.kind,note:(r.ticket&&r.serviceNumber?.trim()?'班次 '+r.serviceNumber.trim().toUpperCase()+'\n':'')+(r.detail?.trim()?r.detail.trim()+'\n\n':'')+'文件匯入，已經使用者核對。\n原文：'+r.source,status:'已安排',travel:'步行',minutes:0,rating:{QMI:null,YUMI:null}}));const extras=rowsToExtras(picked,start,addQuest,raw,stops);if(addPlans)addShots(picked,stops,uid);
 const stays=addPlans?plans.stays.filter(s=>s.day<=total).map(s=>({...s,place:stayEdits[s.day]||s.place})):[];
 const quotes=addPlans?plans.quotes:[];
 const checks=addPlans?plans.checks.map(title=>({id:uid(),title,done:false})):[];
 if(rows.length&&mode==='file')saveValue(draftKey,null);if(into&&onImport)return onImport({stays,quotes,checks,stops,tickets:extras.tickets,attachments,entries:extras.entries});onCreate({id:uid(),name:name.trim(),destination:destination.trim(),start,end,budget:Number(budget),stops,expenses:[],stays,quotes,checks,expenseCurrency:/哈爾濱|亞布力|雪鄉|中國內地|長沙/.test(destination)?'CNY':undefined,notes:[],attachments,tickets:extras.tickets},extras.entries)}catch(e){setError('附件未能儲存，資料未有加入。可能儲存空間不足。'+(e instanceof Error?' '+e.message:''));setBusy(false)}}
 const basics=<><div className="form-grid"><label className="field">旅程名稱<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="例如：東京 5 日冒險"/></label><label className="field">目的地<input required maxLength={100} value={destination} onChange={e=>setDestination(e.target.value)}/></label><label className="field">開始日期<input type="date" required value={start} onChange={e=>{setStart(e.target.value);setReviewed(false)}}/></label><label className="field">結束日期<input type="date" required value={end} onChange={e=>{setEnd(e.target.value);setReviewed(false)}}/></label></div>{dateChoices.length>1&&<label className="field">文件提供咗多個出發日期，請揀一個（亦可自行修改上面日期）<select value={dateChoices.some(c=>c.start===start&&c.end===end)?start+'|'+end:''} onChange={e=>{const [a,b]=e.target.value.split('|');setStart(a||'');setEnd(b||'');setReviewed(false)}}><option value="">請選擇出發日期</option>{dateChoices.map(c=><option key={c.start+'|'+c.end} value={c.start+'|'+c.end}>{c.start} → {c.end}</option>)}</select></label>}<label className="field">全程預算（HKD，可稍後補）<input type="number" min="0" value={budget} onChange={e=>setBudget(e.target.value)}/></label></>;
 return <form className="new-trip-form" onSubmit={submit} onInput={()=>{if(error)setError('')}}>{draftFailed&&<p role="alert">草稿未能儲存，離開前請先複製內容。</p>}{into?<><h2>匯入行程文件</h2><p>將 Word／PDF／Excel／圖片入面嘅行程，自動分類後加入「{into.name}」（{into.start} → {into.end}）。現有行程唔會被取代。</p></>:<><h2>新旅程</h2>{mode===''?<><p>你想點樣開始？</p><div className="start-choice"><button type="button" onClick={()=>setMode('manual')}><span>✍️</span><b>自己填寫</b><small>填名稱、目的地同日期，之後再慢慢加行程。</small></button><button type="button" onClick={()=>setMode('file')}><span>📄</span><b>由文件建立</b><small>上載 Word／PDF／Excel／圖片，自動整理成每日行程。</small></button></div></>:<><p className="start-switch">{mode==='manual'?'自己填寫基本資料。':'揀行程文件，讀取後會自動填入資料，再由你核對。'}<button type="button" className="text-btn" disabled={busy} onClick={()=>{
 if(mode==='file'){
  if(rows.length){
   if(draftFailed){setError('草稿未能儲存，請先完成今次核對。');return}
   if(!window.confirm('轉去手動填寫？已核對嘅行程保留喺草稿。'))return;
   setRestore(readValue<ImportDraft>(draftKey));
  }
  setRows([]);setFiles([]);setRaw('');setRestoredFiles([]);setDateChoices([]);setParsed(false);setReviewed(false);setMessage('');setError('');
 }
 setMode(mode==='manual'?'file':'manual');
}}>{mode==='manual'?'改為由文件建立':'改為自己填寫'}</button></p>{mode==='manual'&&basics}</>}
 </>}{mode==='file'&&!busy&&restore&&!rows.length&&<div className="draft-offer" role="status"><p>有一份 {ago(restore.at)} 未完成嘅匯入核對（{restore.value.rows.length} 項{restore.value.files.length?'，'+restore.value.files.join('、'):''}）。</p><div className="actions"><button type="button" className="primary" onClick={applyRestore}>還原核對</button><button type="button" className="text-btn" onClick={()=>{saveValue(draftKey,null);setRestore(null)}}>捨棄</button></div></div>}{(into||mode==='file')&&<><div className={'import-grid'+(rows.length?'':' single')}><section className="import-panel"><header><Upload size={21}/><h3>附加行程檔案</h3><small>PDF · Word（DOCX）· Excel（XLSX）· TXT · CSV · 圖片</small></header><button type="button" disabled={busy} className={'dropzone '+(drag?'dragging':'')} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);choose(Array.from(e.dataTransfer.files))}}><Upload size={34}/><strong>拖放檔案到呢度</strong><span>或點擊選擇檔案</span><small>最多 6 個 · 合共 20MB · PDF 最多 30 頁</small></button><input ref={input} hidden type="file" multiple accept=".pdf,.docx,.xlsx,.txt,.csv,.png,.jpg,.jpeg,.webp" onChange={e=>{choose(Array.from(e.target.files||[]));e.target.value=''}}/>{files.map((f,i)=><div className="import-file" key={i}><FileText size={16}/><span>{f.name}<small>{(f.size/1024).toFixed(0)} KB</small></span></div>)}<div className="actions"><button type="button" className="primary" disabled={!files.length||busy} onClick={()=>{if(!rows.length||window.confirm("重新讀取會取代已核對嘅內容，繼續？"))void analyse(files)}}>{busy?<LoaderCircle size={16}/>:<FileText size={16}/>}重新讀取</button>{busy?<button type="button" className="text-btn" onClick={()=>{controller.current?.abort();setBusy(false);setMessage('已取消辨識')}}>取消辨識</button>:!!files.length&&<button type="button" className="text-btn" onClick={()=>choose([])}>清空所選附件</button>}</div><p className="import-disclosure">預設用文字抽取及 OCR，AI 可以另行啟用。辨識喺本機進行；啟用自動同步後，原檔會同步到私人雲端。圖片辨識首次需要下載語言模型，速度視裝置而定。</p><p role="status">{message}</p></section>
 {!into&&<div className="file-basics"><h3>基本資料{rows.length?'（已按文件填入，請核對）':''}</h3>{basics}</div>}{rows.length>0&&<section className="import-panel review-panel"><header><CheckCircle size={21}/><h3>行程預覽與核對</h3><small>確認後先加入旅程，原文保留作對照</small></header>{!rows.length?<div className="import-empty"><FileText size={45}/><strong>下一段冒險，從呢度開始</strong><p>選擇檔案並開始整理，就會顯示每日行程。</p></div>:<><PendingDetails rows={rows} edit={edit} stays={addPlans?plans.stays:[]} edits={stayEdits} updateStay={(day,value)=>{setStayEdits({...stayEdits,[day]:value});setReviewed(false)}}/>
 <AIReview rows={rows} apply={next=>{setRows(next);setReviewed(false)}}/><DayReview rows={rows} start={start} total={total} change={next=>{setRows(next);setReviewed(false)}} editor={(r,i)=><article className="import-row" key={r.id}><label className="check-row"><input type="checkbox" checked={r.include} onChange={e=>edit(r.id,{include:e.target.checked})}/>項目 {i+1}{r.day?` · Day ${r.day}`:''}</label>{r.hint&&<p className="preview-warning">{r.hint}</p>}{r.timeOptions&&<div className="actions">{r.timeOptions.map(t=><button type="button" className={r.time===t?'primary':'secondary'} key={t} onClick={()=>edit(r.id,{time:t})}>{t}</button>)}</div>}<label className="field">名稱<input aria-label={`項目 ${i+1} 名稱`} value={r.title} onChange={e=>edit(r.id,{title:e.target.value})}/></label>{(r.detail!==undefined)&&<label className="field">備註（括號同名稱後面嘅補充，唔會入名稱）<input aria-label={`項目 ${i+1} 備註`} value={r.detail} onChange={e=>edit(r.id,{detail:e.target.value})}/></label>}<div className="form-grid"><label className="field">日期（可代替 Day）<input type="date" value={r.date} onChange={e=>edit(r.id,{date:e.target.value,day:''})}/></label><label className="field">Day<input type="number" min="1" max="366" disabled={!!r.date} value={r.day} placeholder="待確認" onChange={e=>edit(r.id,{day:e.target.value})}/></label><label className="field">開始時間（可留空）<input type="time" value={r.time} onChange={e=>edit(r.id,{time:e.target.value})}/></label><label className="check-row"><input type="checkbox" checked={r.timing==='allDay'} onChange={e=>edit(r.id,{timing:e.target.checked?'allDay':'pending',end:'',hint:''})}/>全日</label>
 {r.timing==='suggested'&&<button type="button" className="secondary" onClick={()=>edit(r.id,{timing:'fixed',hint:''})}>確認 {r.time}</button>}
 <label className="field">結束時間（選填）<input type="time" disabled={!r.time} value={r.end} onChange={e=>edit(r.id,{end:e.target.value})}/></label></div><label className="field">分類（自動判斷，可修改）<select value={rowCategory(r)} onChange={e=>{const [kind,ticket]=e.target.value.split(':');edit(r.id,{kind,serviceNumber:undefined,ticket:(ticket||'') as ImportRow['ticket']})}}>{categoryOptions.map(k=><option key={k} value={k}>{(kinds[k.split(':')[0]]||'')+' '+categoryName(k)}</option>)}</select></label>{r.ticket&&<label className="field">{r.ticket==='flight'?'航班編號':'車次'}（選填）<input maxLength={20} value={r.serviceNumber??ticketDetails(r.original||[r.title,r.detail].join(' '),r.ticket).number} onChange={e=>edit(r.id,{serviceNumber:e.target.value})}/></label>}<label className="field">地點<input value={r.place} onChange={e=>edit(r.id,{place:e.target.value})}/></label><details><summary>對照原文</summary><p>{r.source}</p></details></article>}/><label className="check-row"><input type="checkbox" checked={addPlans} onChange={e=>setAddPlans(e.target.checked)}/>加入住宿、待辦、拍攝提示同參考價</label>
 {addPlans&&<><details><summary>{plans.stays.reduce((n,s)=>n+s.nights,0)} 晚住宿 · 可補酒店名</summary>
 {plans.stays.map(s=><label className="field" key={s.day}>Day {s.day} · {s.nights} 晚<input value={stayEdits[s.day]??s.place} onChange={e=>{setStayEdits({...stayEdits,[s.day]:e.target.value});setReviewed(false)}}/></label>)}</details>
 <details><summary>出發前待辦 {plans.checks.length} 項 · 參考價 {plans.quotes.length} 項</summary>{[...plans.checks,...plans.quotes].map(x=><p key={x}>{x}</p>)}</details></>}
 <p className="import-summary">自動分類：{categoryOptions.map(k=>[k,picked.filter(r=>rowCategory(r)===k).length] as const).filter(([,n])=>n>0).map(([k,n])=>`${categoryName(k)} ${n}`).join(' · ')||'未有已選項目'}</p>{preview.tickets.length>0&&<div className="ticket-preview"><strong>會自動建立 {preview.tickets.length} 張交通票券（之後可喺「交通票券」修改）</strong>{preview.tickets.map(t=><p key={t.id}>{ticketLabel[t.type]} {t.number||'班次待填'} · {t.from} → {t.to||'目的地待填'} · {t.departure.slice(11,16)||'時間待填'} → {t.arrival?t.arrival.slice(11,16):'抵達待填'}{t.cabin||t.seat?' · '+[t.cabin,t.seat].filter(Boolean).join(' '):''} · {t.fare===null?'票價待填':t.currency+' '+t.fare}</p>)}</div>}<p className="muted">確認出發時間嘅飛機／火車／高鐵會加入「交通票券」；酒店、美食、景點可以同時加入「評分圖鑑」。</p><label className="check-row"><input type="checkbox" checked={addQuest} onChange={e=>setAddQuest(e.target.checked)}/>將酒店、美食、景點同時加入評分圖鑑（{preview.entries.length} 項）</label><label className="check-row"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>我已核對行程，未定時間可稍後補充</label></>}</section>}</div></>}
 {raw&&<details className="raw-extraction"><summary>查看完整辨識文字</summary><pre>{raw}</pre></details>}{error&&<p role="alert" className="import-error">{error}{error.startsWith(SITE_UPDATED)&&<> <button type="button" className="secondary" onClick={()=>void refreshSite()}>重新整理網頁</button></>}</p>}{(into||mode)&&<div className="modal-actions"><button className="primary" disabled={busy||(mode==='file'&&!rows.length)||((files.length>0||rows.length>0)&&(!parsed||!reviewed))}>{busy?'處理中…':into?`確認並加入旅程（${picked.length} 項）`:files.length||rows.length?`確認並建立旅程（${picked.length} 項）`:mode==='file'?'請先選擇文件':'建立旅程'}</button></div>}</form>
}
