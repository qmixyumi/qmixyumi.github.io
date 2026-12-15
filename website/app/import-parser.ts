export type TicketKind='flight'|'train'|'high-speed';
export type ImportRow={serviceNumber?:string;timing?: "suggested"|"allDay"|"pending"|"fixed";option?:string;ticket?:TicketKind|'';id:string;day:string;date:string;time:string;end:string;title:string;place:string;kind:string;source:string;include:boolean;timeOptions?:string[];hint?:string;detail?:string;original?:string};
function parsePlainItinerary(text:string,source:string):ImportRow[]{
 const rows:ImportRow[]=[];let day='',date='';
 for(const raw of text.replace(/\r/g,'').split('\n')){let line=raw.replace(/：/g,':').trim();if(!line||/^(?:[（(]?來源|資料查證|资料查证|參考|参考|表\s*\d|查證日期|查证日期)/.test(line))continue;
 const d=line.match(/^(?:day\s*(\d{1,3})|第\s*([0-9一二三四五六七八九十兩]{1,3})\s*[日天])/i);
 if(d){day=String(dayNumber(d[1]||d[2]));date='';line=line.slice(d[0].length).replace(/^[\s:|]+/,'');if(!/^(?:\d{1,2}\s*[:時]|全日|全天|早上|日間|白天|上午|下午|晚上|中午|傍晚|清晨|夜晚)/.test(line))continue}
 const dt=line.match(/^(20\d{2})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})日?/);
 if(dt&&!/來源|查證|查证/.test(line)){date=dateValue(dt[1],dt[2],dt[3]);day='';line=line.slice(dt[0].length).replace(/^[\s|,\t:]+/,'');if(!line||/^[（(]?(星期|週|周)/.test(line))continue}
 line=normalizeClockText(line);
 const prefix=line.match(/^((?:[01]?\d|2[0-3])[:時][0-5]\d(?:分)?(?:\s*[–—~～→\/／或至到-]\s*(?:[01]?\d|2[0-3])[:時][0-5]\d(?:分)?)?(?:\s*[前後后])?)/);
 const period=line.match(/^(傍晚至晚上|全日|全天|日間|白天|凌晨|清晨|早上|早晨|上午|中午|午後|午后|下午|傍晚|黃昏|黄昏|晚上|夜晚|晚間|晚间|深夜)\s*/);
 const timeCell=prefix?.[0]||period?.[0]||'';
 const timing=parseTime(timeCell);
 const titleText=line.slice(timeCell.length).replace(/^[\s|,\t:→~–—-]+|[\s|,\t:→~–—-]+$/g,'').trim();if(!titleText)continue;
 const cols=titleText.split(/\t|\|/).map(s=>s.trim()).filter(Boolean);const title=cols[0]||titleText;
 const include=!!timeCell;
 const flexible=/全日|全天/.test(timeCell);
 if(flexible)timing.hint='全日活動，唔需要填時間。';
 rows.push({id:`${source}-${rows.length}`,day,date,...timing,timing:flexible?'allDay':period?'suggested':undefined,title,place:cols[1]||'',kind:classify(title),ticket:ticketKind(title),source:raw,include,hint:include?timing.hint:'未能確認呢行係活動，預設唔匯入；如有需要請勾選同補資料。'});
 }return rows;
}
// A time written in the document can be used as-is. Estimated times
// never become departures until the user accepts or edits them.
export function ticketReady(r:ImportRow){
 return !!r.time&&(r.timing==='fixed'||!r.timing);
}
export function resolveDay(row:ImportRow,start:string){if(row.date&&(!Number.isFinite(Date.parse(row.date))||new Date(row.date).toISOString().slice(0,10)!==row.date))return NaN;return row.date?Math.round((Date.parse(row.date)-Date.parse(start))/86400000)+1:Number(row.day)||0;}

export type DateChoice={start:string;end:string};
function dayNumber(s:string):number{if(/^\d+$/.test(s))return Number(s);const digits='零一二三四五六七八九';s=s.replace('兩','二');if(s.includes('十')){const [a,b]=s.split('十');return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0)}return digits.indexOf(s)}
function dateValue(y:string,m:string,d:string){const value=`${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;return Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:''}
export function itineraryMetadata(text:string):{destination:string;choices:DateChoice[]}{
 const lines=text.split('\n');let destination=lines.find(l=>/^目的地\t/.test(l))?.split('\t')[1]||'';
 const choices:DateChoice[]=[];
 if(!destination){
  const route=text.match(/(?:^|[｜| ])路線[：:]\s*([^\n]+)/m)?.[1];
  const title=lines[0]?.split(/\s*\d+\s*[天日]/)[0];
  if(route&&title&&/[·・]/.test(title))destination=title.replace(/\s*[·・]\s*/g,'、').slice(0,100);
  else if(route)destination=[...new Set(route.split(/→|->/).map(x=>x.trim().replace(/^返(回)?/,'')).filter(Boolean))].join('、').slice(0,100);
 }
 for(const line of lines){
  if(!/^\s*(出行日期|旅程日期|出發日期|出发日期|日期範圍|旅行日期)/.test(line))continue;
  const m=line.match(/(?:(20\d\d)\s*[年/-]\s*)?(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*日?\s*(?:至|到|[–—~～-])\s*(?:(20\d\d)\s*[年/-]\s*)?(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*日?/);
  if(!m)continue;
  const rollover=Number(m[5])<Number(m[2])?1:0;
  const now=new Date();
  let year=m[1]?Number(m[1]):m[4]?Number(m[4])-rollover:now.getFullYear();
  if(!m[1]&&!m[4]&&new Date(year+rollover,Number(m[5])-1,Number(m[6]),23,59,59)<now)year++;
  const start=dateValue(String(year),m[2],m[3]),end=dateValue(m[4]||String(year+rollover),m[5],m[6]);
  if(start&&end&&end>=start&&!choices.some(c=>c.start===start&&c.end===end))choices.push({start,end});
 }
 // Only explicit departure rows and introductory date alternatives qualify, never source dates.
 for(const line of lines){if(/來源|查證|查证|開業|开业|購票|购票|放票/.test(line)&&!line.includes('｜'))continue;
  if(!/^出發日期\t/.test(line)&&!(/兩個周末|两个周末|出發日期|出发日期/.test(line)))continue;
  const prefix=line.split('｜')[0];const year=prefix.match(/(20\d{2})\s*年/)?.[1]||lines.slice(0,3).join(' ').match(/(20\d{2})\s*年/)?.[1];if(!year)continue;
  for(const m of prefix.matchAll(/(\d{1,2})\s*月\s*(\d{1,2})\s*[–—~～-]\s*(\d{1,2})\s*日/g)){const start=dateValue(year,m[1],m[2]),end=dateValue(year,m[1],m[3]);if(start&&end&&start<=end&&!choices.some(c=>c.start===start&&c.end===end))choices.push({start,end})}
 }
 return {destination,choices};
}
const localRide=/的士|計程車|出租車|出租车|地鐵|地铁|巴士|接機|送機|接机|送机|機場快[線綫]|机场快线|airport express|shuttle bus|taxi/i;
export function ticketKind(title:string):TicketKind|''{
 if(localRide.test(title)&&!/航班|飛往|飞往|起飛|起飞|\b[A-Z]{2}\s?\d{2,4}\b|高鐵|高铁|新幹線/i.test(title))return '';
 if(/航班|機場|机场|飛機|飞机|飛往|飞往|起飛|起飞|登機|登机|航空|flight|airport|airlines?|\b(?:CX|UO|HX|JL|NH|MM|TR|KE|OZ|CI|BR|SQ|TG|AK|FD|VJ|MU|CA|CZ|HO|9C|ZH|7C|LJ|TW|IT|GK|BX)\s?\d{2,4}\b/i.test(title))return 'flight';if(/高鐵|高铁|新幹線|新干线|shinkansen|HSR|KTX|動車|动车|G\d{2,4}\b/i.test(title))return 'high-speed';if(/火車|火车|列車|列车|鐵路|铁路|\bJR\b|\btrain\b|\brail(?:way)?\b|特急|急行|Express/i.test(title))return 'train';return ''}
export function flightNumber(title:string){return title.match(/\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{2,4})\b/)?.slice(1).join('')||''}
export function classify(title:string){if(/採購|手信/.test(title))return '購物';
 if(/美食探店/.test(title))return '美食';
 if(localRide.test(title))return '交通';
 if(/包車|包车|拼車|拼车|接站|送站|大巴/.test(title)||ticketKind(title))return '交通';
 if(/退房|辦理入住/.test(title))return '酒店';
 if(/滑雪|滑冰/.test(title))return '活動';
 if(/^(?:早餐|午餐|晚餐|宵夜|下午茶|早午餐)[：:\s]|(?:餐廳|餐厅|小食店|咖啡店|茶餐廳|麵館|面馆|酒樓|餐館|食堂)$/.test(title))return '美食';
 if(/^(?:入住|住宿[：:]|check[ -]?in\b)|(?:酒店|旅館|旅馆|賓館|宾馆|客棧|客栈|民宿|旅店|青旅)$/i.test(title))return '酒店';
 if(/^(?:乘坐?|搭乘?|轉乘|转乘|坐|前往).{0,16}(?:地鐵|地铁|高鐵|高铁|火車|火车|巴士|機場|机场|車站|车站)/.test(title))return '交通';
 if(/度假區|公園|教堂|紀念塔|大街|江畔/.test(title)&&!/購物|採購/.test(title))return '景點';
 const head=title.replace(/[（(][\s\S]*$/,'').trim()||title;
 if(/^(?:早餐|午餐|晚餐|宵夜|下午茶|brunch|lunch|dinner|breakfast)/i.test(head))return '美食';
 if(/入住|退房|check.?in|check.?out/i.test(head))return '酒店';
 if(/休息|起床|自由活動|自由活动|自由時間|自由时间/.test(head)&&!/[逛餐]/.test(head))return '日常';
 if(/逛|步行街|夜市|購物|购物|shopping/i.test(head)&&!/^(?:的士|地鐵|地铁|巴士|乘|搭|坐)/.test(head))return '購物';
 return /高鐵|高铁|出發|出发|的士|地鐵|地铁|車站|南站|西九龍|西九龙|航班|機場|机场|列車|列车|火車|火车|flight|\btrain\b|station|京都站|新幹線|交通|過關|过关/i.test(title)?'交通':/酒店|住宿|飯店|旅宿|hotel/i.test(title)?'酒店':/餐|宵夜|小食|拉麵|拉面|壽司|寿司|燒肉|烧肉|居酒屋|咖啡|café|cafe|甜品|茶室|食堂|restaurant|lunch|dinner|breakfast|brunch|ramen|sushi|bar\b/i.test(title)?'美食':/演唱會|演出|表演|音樂會|展覽|体验|體驗|工作坊|tour|show|concert/i.test(title)?'活動':'景點'}
export type TicketDetails={from:string;to:string;number:string;arrival:string;minutes:number;seat:string;cabin:string;gate:string;fare:number|null;currency:string};
const cabinPattern=/商務座|商务座|特等座|一等座|二等座|無座|无座|硬座|軟座|软座|硬臥|硬卧|軟臥|软卧|動臥|动卧|グリーン車|指定席|自由席|特選經濟艙|經濟艙|经济舱|商務艙|商务舱|頭等艙|头等舱/;
const moneyPattern='(HK\\$|HKD|港幣|港币|NT\\$|TWD|RMB|CNY|人民幣|人民币|JPY|日圓|日元|円|USD|US\\$|¥|￥)';
function currencyCode(symbol:string,context:string){const s=symbol.toUpperCase();if(/HK|港/.test(s))return 'HKD';if(/NT|TWD/.test(s))return 'TWD';if(/RMB|CNY|人民/.test(s))return 'CNY';if(/JPY|日|円/.test(s))return 'JPY';if(/US/.test(s))return 'USD';return /新幹線|新干线|shinkansen|\bJR\b|日本|東京|大阪|京都/i.test(context)?'JPY':'CNY'}
export function trainNumber(title:string){return title.match(/(?:^|[^A-Za-z0-9])([GDCKTZSY]\d{1,4})(?![A-Za-z0-9])/)?.[1]||''}
function seatDetails(text:string){const seat=text.match(/(\d{1,2})\s*(?:號車廂|号车厢|號車|号车|車廂|车厢|車|车)\s*(\d{1,3}\s*[A-F](?:\s*[／/、,，]\s*\d{1,3}\s*[A-F])*)/);return {seat:seat?`${seat[1]}車 ${seat[2].replace(/\s+/g,'').replace(/[、,，/]/g,'／')}`:'',cabin:text.match(cabinPattern)?.[0]||'',gate:text.match(/(?:檢票口|检票口|登機口|登机口|gate)\s*([0-9]{0,3}[A-Z]?[0-9]{0,3})/i)?.[1]||''}}
/** Reads what a single itinerary line says about a flight or train: endpoints, number, arrival, seat and fare. */
export function ticketDetails(title:string,kind:TicketKind|''):TicketDetails{
 const clause=title.split(/[；;。]/)[0];const bare=clause.replace(/[（(][^）)]*[）)]?/g,' ');
 const number=kind==='flight'?flightNumber(title):trainNumber(title)||(kind?'':flightNumber(title));
 const route=bare.replace(/(?:[01]?\d|2[0-3])[:：][0-5]\d\s*(?:開|开|出發|出发|到達?|抵達?|起飛|起飞|發車|发车)?/g,' ').replace(/(?:^|[^A-Za-z0-9])(?:[A-Z][A-Z0-9]|[0-9][A-Z])\s?\d{2,4}(?![A-Za-z0-9])/g,' ').replace(/(?:^|[^A-Za-z0-9])[GDCKTZSY]\d{1,4}(?![A-Za-z0-9])/g,' ').replace(new RegExp(cabinPattern.source,'g'),' ').replace(new RegExp(moneyPattern+'\\s*[\\d,.]+','gi'),' ').replace(/新幹線|新干线|高鐵|高铁|航班|飛機|飞机|\bJR\b|特急|列車|列车|火車|火车|動車|动车|乘搭|乘坐|乘|搭|坐/g,' ').replace(/^[\s，,、]*(?:由|從|从)/,'').replace(/[，,].*$/,'').trim();
 const parts=route.split(/\s*(?:→|->|⇒|—|–|～|~|飛往|飞往|前往|開往|开往|往|至|到|去|\bto\b)\s*/i).map(x=>x.replace(/^[:：\s]+|[:：\s]+$/g,''));
 const from=parts.length>=2?parts[0]:route,to=parts.length>=2?parts[parts.length-1]:'';
 const arrival=clause.match(/((?:[01]?\d|2[0-3])[:：][0-5]\d)\s*(?:到|抵)/)?.[1]||title.match(/((?:[01]?\d|2[0-3])[:：][0-5]\d)\s*(?:到達|抵達|到站|到(?![家]))/)?.[1]||'';
 const duration=(title.match(/(?:車程|车程|航程)[^；;。]{0,24}/)?.[0]||clause).match(/(\d{1,2})\s*(?:小時|小时|h(?:ours?|rs?)?)\s*(?:(\d{1,2})\s*(?:分|m))?/i);
 const price=title.match(new RegExp('(?:票價|票价|車費|车费|fare|'+cabinPattern.source+')[^¥￥$\\d；;]{0,8}'+moneyPattern+'\\s*([\\d,]+(?:\\.\\d+)?)','i'));
 return {from:from.slice(0,100),to:to.slice(0,100),number,arrival:arrival?arrival.replace('：',':').padStart(5,'0'):'',minutes:duration?Number(duration[1])*60+Number(duration[2]||0):0,...seatDetails(title),fare:price?Number(price[2].replace(/,/g,'')):null,currency:price?currencyCode(price[1],title):''};
}
/** Looks elsewhere in the document for "G1152（二等座 08 車 12D，檢票口 14A）" style booking notes. */
export function bookingNote(number:string,text:string){const out={seat:'',cabin:'',gate:''};if(!number)return out;const safe=number.replace(/[^A-Za-z0-9]/g,'');for(const m of text.matchAll(new RegExp(safe.replace(/^([A-Z]+)/,'$1\\s?')+'\\s*[（(]([^）)]{0,80})[）)]','g'))){const d=seatDetails(m[1]);out.seat||=d.seat;out.cabin||=d.cabin;out.gate||=d.gate}return out}
/** A document-wide transport total, e.g. "來回 2 人總計 約 HK$2,000". */
export function transportTotal(text:string):{total:number;currency:string;label:string}|null{
 for(const line of text.split('\n')){const m=line.match(new RegExp('((?:來回|来回|往返)[^\\n¥￥$]{0,24}?(?:總計|总计|合計|合计|總共|总共|共|票價|票价|車費|车费)[^\\n¥￥$\\d]{0,6})'+moneyPattern+'\\s*([\\d,]+(?:\\.\\d+)?)','i'));if(m){const total=Number(m[3].replace(/,/g,''));if(total>0)return {total,currency:currencyCode(m[2],text),label:(m[1]+m[2]+m[3]).replace(/\s+/g,' ').trim()}}}
 return null}
const periods:[RegExp,string][]=[[/日間|白天/,'10:00'],[/凌晨/,'05:00'],[/清晨|早上|早晨|朝早/,'08:00'],[/上午/,'09:00'],[/中午|午間|午间/,'12:00'],[/午後|午后|下午/,'14:00'],[/傍晚|黃昏|黄昏/,'18:00'],[/晚上|夜晚|晚間|晚间|入夜/,'20:00'],[/深夜|宵夜/,'22:00']];
function periodTime(value:string){return periods.find(([p])=>p.test(value))?.[1]||''}
function meridiem(hour:number,period:string){
 if(hour>12||hour===0)return hour;
 if(/am|上午|早上/i.test(period))return hour%12;
 return hour%12+12;
}
function normalizeClockText(value:string){
 return value.replace(/(\d{1,2})\s*[:：]\s*([0-5]\d)/g,'$1:$2')
  .replace(/(上午|下午|晚上|早上|中午)\s*(\d{1,2}):([0-5]\d)/g,(_,p,h,m)=>meridiem(Number(h),p)+':'+m)
  .replace(/(\d{1,2}):([0-5]\d)\s*(am|pm)\b/gi,(_,h,m,p)=>meridiem(Number(h),p)+':'+m);
}
function parseTime(value:string){
 // A numeric Excel time can arrive as a fraction of a day. Only read it
 // inside a time column, never as a free-standing amount or a day number.
 if(/^0\.\d+$/.test(value)){
  const n=Math.round(Number(value)*1440);
  if(n<1440)value=String(Math.floor(n/60))+':'+String(n%60).padStart(2,'0');
 }
 value=normalizeClockText(value);
 const timeCell=value.replace(/：|時/g,':');const times=[...timeCell.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)/g)].map(t=>`${t[1].padStart(2,'0')}:${t[2]}`);
 const alternative=times.length>1&&/[／/或]/.test(timeCell);const range=times.length===2&&/[–—~～→至到-]/.test(timeCell);
 const guess=!times.length?periodTime(value):'';
 return {time:alternative?'':times[0]||guess,end:range?times[1]:'',timeOptions:alternative?times:undefined,hint:alternative?'有多個時間選項，請揀一個。':guess?`原文只寫「${value.trim()}」，已暫定 ${guess}，請核對。`:!times.length?`原文寫「${value||'未提供時間'}」，請補一個開始時間。`:/前|後|后/.test(timeCell)?`原文寫「${value}」，請核對呢個時間限制。`:''};
}
function columns(cells:string[]){
 const find=(pattern:RegExp)=>cells.findIndex(c=>pattern.test(c.trim()));
 const cols={time:find(/^(時間|时间|開始時間|开始时间|time|start(?: time)?)$/i),end:find(/^(結束時間|结束时间|end(?: time)?)$/i),title:find(/^(安排|行程|活動|活动|名稱|名称|activity|title|event|description)$/i),day:find(/^(day|天數|天数|第幾天)$/i),date:find(/^(日期|date)$/i),place:find(/^(地點|地点|位置|place|location)$/i)};
 return cols.title>=0&&(cols.time>=0||cols.day>=0||cols.date>=0)?cols:null;
}
/** Words in brackets are notes (prices, opening hours, tips), not part of the name: 「到長沙南站（大站提早45–60分鐘）」 → 名稱「到長沙南站」，備註「大站提早45–60分鐘」. */
export function splitBracketNote(text:string):{title:string;detail:string}{const notes:string[]=[];let rest=text,prev='';
 while(rest!==prev){prev=rest;rest=rest.replace(/[（(]([^（()）]*)[)）]/g,(_,inner:string)=>{if(inner.trim())notes.push(inner.trim());return ' '})}
 rest=rest.replace(/[（(][^()（）]*$/,m=>{const inner=m.slice(1).trim();if(inner)notes.push(inner);return ''});
 const title=rest.replace(/\s+([，,、；;：:])/g,'$1').replace(/\s{2,}/g,' ').replace(/^[\s，,、；;]+|[\s，,、；;：:→-]+$/g,'').trim();
 return title?{title,detail:notes.join('；')}:{title:text.trim(),detail:''}}
/** Keeps only the main place or action as the name (a comma only cuts before a longer clause, so 「早餐,咖啡」 stays): 「坡子街夜市 → 有精力就去超級文和友」 → 「坡子街夜市」, 「晚餐：火宮殿」 → 「火宮殿」, 「退房，行李寄存前台」 → 「退房」.
 * The words cut off are returned so they can go to 備註. OCR often reads → as 一, so 一 followed by a next step also counts as an arrow. */
export function mainName(text:string):{name:string;rest:string}{let t=text.trim();const rest:string[]=[];
 t=t.replace(/^[“”"'《》「」|·•\-\s]+|[“”"'《》「」|·•\-\s]+$/g,'');const meal=t.match(/^.?(早餐|午餐|晚餐|宵夜|下午茶|早午餐)\s*[：:]\s*(.+)$/);if(meal)t=meal[2];
 else{const label=t.match(/^([^\s：:，,；;→]{1,4})\s*[：:]\s*(.+)$/);if(label&&!/\d$/.test(label[1])){rest.push(label[2]);t=label[1]}}
 const cut=t.search(/\s*(?:→|⇒|➜|➔|->|=>)\s*|\s*[，,；;。]\s*(?=\S{4})|(?<=[\u3400-\u9fff])(?<![五第十二三四六七八九百千萬星週周初單唯統])一(?=有|去|地鐵|地铁|打的|搭|坐|乘|轉|转|再|返|回|行|步行|\s*\d)/);
 if(cut>0){const after=t.slice(cut).replace(/^\s*(?:→|⇒|➜|➔|->|=>|[，,；;。]|一)\s*/,'').trim();if(after)rest.unshift(after);t=t.slice(0,cut).trim()}
 t=t.replace(/[\s“”"'《》「」|·•-]+$/,'');
 return t?{name:t,rest:rest.join('；')}:{name:text.trim(),rest:''}}
function basicRows(text:string,source:string):ImportRow[]{return parseItineraryRows(text,source).map(r=>{const {title:bare,detail}=splitBracketNote(r.title);const {name,rest}=mainName(bare);const notes=[rest,detail,r.detail].filter(Boolean).join('；');return name===r.title&&!notes?r:{...r,title:name,detail:notes,original:r.title}})}
function parseItineraryRows(text:string,source:string):ImportRow[]{
 if(!text.includes('[[TABLE]]')){
  if(text.split('\n').some(l=>columns(l.split('\t'))))text='[[TABLE]]\n'+text+'\n[[/TABLE]]';
  else return parsePlainItinerary(text,source);
 }
 const rows:ImportRow[]=[];let day='',carryDay='',carryDate='',inTable=false,cols:ReturnType<typeof columns>=null;
 for(const raw of text.split('\n')){const line=raw.trim();
  if(line==='[[TABLE]]'){inTable=true;cols=null;carryDay=carryDate='';continue}
  if(line==='[[/TABLE]]'){inTable=false;cols=null;continue}
  const d=line.match(/^(?:第\s*([0-9一二三四五六七八九十兩]+)\s*[天日]|Day\s*(\d+))(?:\s|[（(:：]|$)/i);
  if(d&&raw.split('\t').slice(1).every(c=>!c.trim())){
   day=String(dayNumber(d[1]||d[2]));carryDate=carryDay='';
   if(!inTable){
    const sameLine=parsePlainItinerary(line,source).find(r=>r.include);
    if(sameLine)rows.push({...sameLine,id:source+'-'+rows.length});
   }
   continue;
  }
  if(!inTable){
   // A DOCX can mix paragraphs with itinerary tables. Only keep timed
   // paragraphs under a day heading, never page titles or comparison text.
   if(day&&/^(?:\d{1,2}\s*[:：時]\s*\d{2}|[一-龥]{2,5}\s*(?:[:：]|\d{1,2}[:：時]\d{2}))/.test(line)){
    const activity=parsePlainItinerary(line,source).find(r=>r.include);
    if(activity)rows.push({...activity,day:activity.date?'':day,id:source+'-'+rows.length});
   }
   continue;
  }
  const cells=raw.split('\t').map(c=>c.trim());const header=columns(cells);if(header){cols=header;carryDay=carryDate='';continue}
  if(!cols||!cells[cols.title]||cells.length<2)continue;
  const value=(index:number)=>index<0?'':cells[index]||'';
  const title=value(cols.title);
  const allDay=/^(?:全日|全天|all[ -]?day)$/i.test(value(cols.time));
  const timing=parseTime(value(cols.time));
  if(allDay)timing.hint='全日活動，唔需要填時間。';
  if(cols.end>=0&&value(cols.end)&&timing.time)timing.end=parseTime(value(cols.end)).time;
  const explicitDay=value(cols.day).replace(/^(?:Day\s*|第\s*)/i,'').replace(/[日天]$/,'');let rowDay=explicitDay?String(dayNumber(explicitDay)):day;
  const rawDate=value(cols.date);const dm=rawDate.match(/^(20\d{2})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})日?$/);let date=dm?dateValue(dm[1],dm[2],dm[3]):'';
  if(rawDate||explicitDay){
   carryDate=date;carryDay=explicitDay?rowDay:'';
   if(rawDate&&!date&&!explicitDay)rowDay='';
  }else if(cols.date>=0||cols.day>=0){
   date=carryDate;rowDay=carryDay||day;
  }
  const inferredPlace=title.replace(/（[\s\S]*|\([\s\S]*/,'').replace(/^(?:晚餐|午餐|早餐)[：:]?/,'').trim();
  rows.push({id:`${source}-${rows.length}`,day:date?'':rowDay,date,...timing,timing:allDay?'allDay':undefined,title,place:cols.place>=0?value(cols.place):/交通|酒店/.test(classify(title))?'':inferredPlace,kind:classify(title),ticket:ticketKind(title),source:raw,include:true,hint:[timing.hint,rawDate&&!date?'日期格式未能確認，請自行填寫日期。':''].filter(Boolean).join(' ')});
 }
 if(!rows.length){const outside=text.replace(/\[\[TABLE\]\][\s\S]*?\[\[\/TABLE\]\]/g,'');return parsePlainItinerary(outside,source)}
 return rows;
}

// Keep structured timetables intact. Split narrative stops only when a place or action
// is recognisable, retaining the full sentence as evidence on each stop.
export function parseItinerary(text:string,source:string):ImportRow[]{
 const detailed=text.match(/(?:^|\n)(?:[一二三四五六七八九十]+、)?每日詳細行程\s*\n([\s\S]*?)(?=\n[一二三四五六七八九十]+、|$)/);
 const input=(detailed?.[1]||text).replace(/^\uFEFF/,'').replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248));
 const rows=input.includes('[[SHEET]]\n')?
  input.split('[[SHEET]]\n').flatMap((sheet,i)=>basicRows(sheet,source+'-sheet'+i)):basicRows(input,source);
 return rows.flatMap((row):ImportRow[]=>{
  const r={...row};
  if(!r.time)r.end='';
  if(!r.timing&&r.hint?.includes('暫定'))r.timing='suggested';
  if(!r.time&&!r.timing)r.timing='pending';
  const option=r.source.match(/^(?:返程)?方案\s*([A-Z])[^：:]*[：:](.+)/);
  if(option){
   const label=r.source.match(/方案\s*[A-Z]\s*[（(]([^）)]+)[）)]/)?.[1];
   const description=option[2].split(/[；。]/)[0].trim();
   return [{...r,include:false,title:label||description,detail:label?description:r.detail,option:option[1],hint:'備選方案，揀選後先加入。',kind:'活動'}];
  }
  if(r.source.includes('\t')&&r.ticket&&!r.place)r.place=ticketDetails(r.original||r.title,r.ticket).to;
  if(!r.include||r.source.includes('\t')||r.place)return [r];
  const body=r.source.replace(/^(?:Day\s*\d+|第\S+?[日天]|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})[\s:：|]*/i,'')
   .replace(/^(?:早上|上午|下午|晚上|中午|傍晚至晚上|傍晚|清晨|日間|夜晚|白天|全日|全天)?[\s:：]*(?:\d{1,2}[:：時]\d{2}(?:\s*[-~–—至]\s*\d{1,2}[:：時]\d{2})?)?[\s:：|]*/,'').replace(/[（(][^）)]*[）)]/g,'');
  const clean=(v:string)=>v.trim().replace(/^(?:輕鬆逛|逛|步行至|參觀|遊|打卡|於|前往|可安排|抵達)/,'').replace(/[。；]+$/,'');
  const places=body.split(/[、，,；;]/).map(clean).map(v=>v.match(/^([^，；。]{1,18}?(?:大街|公園|紀念塔|教堂|江畔|江邊|早市|夜市|木屋|廣場|博物館|度假區|林園|大世界|景區|古城|老街|步行街))/)?.[1]).filter((x):x is string=>!!x);
  if(r.timing==='suggested'&&places.length>=2&&!r.ticket){
   const names=[...new Set(places)];
   if(/辦理入住/.test(body))names[0]=names[0]+'辦理入住';
   if(/採購手信/.test(body))names.push('採購手信');
   if(/美食探店/.test(body))names.splice(2,0,'美食探店');
   return names.map((name,i)=>{
    const time=Math.min(1439,Number(r.time.slice(0,2))*60+Number(r.time.slice(3))+i*45);
    return {...r,id:r.id+'-'+i,title:name,place:places.find(p=>name===p||name===p+'辦理入住')||'',kind:classify(name),time:String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0'),hint:'同一時段按原文次序暫排，每站相隔約 45 分鐘，請核對。'};
   });
  }
  if(/傍晚至晚上/.test(r.source))r.title=body.split(/[；。]/)[0].replace(/^.*主攻/,'');
  if(/拍清晨/.test(body))r.title=body.match(/拍清晨[^，；。]*/)?.[0]||r.title;
  if(/退房.*機場.*車站/.test(body)){r.title='退房及返程（機場／車站待選）';r.kind='交通';r.ticket=''}
  if(/^抵達.*入住/.test(body)){r.kind='酒店';r.title=body.split(/[，；]/)[0]+'及入住';r.place=places[0]?.replace(/^入住/,'')||''}
  else if(/滑雪/.test(r.title))r.place=r.title.split('滑雪')[0];
  else if(r.ticket)r.place=ticketDetails(r.original||r.title,r.ticket).to;
  else r.place=places[0]||r.title.match(/(?:往|抵達)([^，；。]{2,12})/)?.[1]||'';
  return [r];
 });
}
