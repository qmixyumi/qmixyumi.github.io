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
 const parsed=JSON.parse(json);
 if(!Array.isArray(parsed?.items))throw Error('AI 回應格式錯誤');
 for(const entry of parsed.items){
  if(!entry||!Number.isInteger(entry.index)||!allowed.includes(entry.index)||result.some(p=>p.index===entry.index))continue;
  const row=rows[entry.index];
  if(!row||!categories.includes(entry.kind))continue;
  const clean=(v:unknown)=>typeof v==='string'?v.trim().slice(0,100):'';
  const title=clean(entry.title)||row.title;
  const place=clean(entry.place);
  const question=clean(entry.question);
  const proposal={index:entry.index,title,place:place&&row.source.includes(place)?place:row.place,kind:row.ticket?'交通':entry.kind,question};
  if(title!==row.title||proposal.place!==row.place||proposal.kind!==row.kind||question)result.push(proposal);
 }
 return result;
}
