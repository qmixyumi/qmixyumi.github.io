import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import mammoth from 'mammoth';
import ts from 'typescript';
async function load(path){const code=ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));}
const {docxStructuredText}=await load('app/docx-structure.ts');
const {parseItinerary,itineraryMetadata,resolveDay}=await load('app/import-parser.ts');
const synthetic='<h1>Trip</h1><p>第一天</p><table><tr><td><p>時間</p></td><td><p>安排</p></td></tr><tr><td>09:00–10:00</td><td>景點（營業 08:00–23:00）</td></tr></table>';
const rows=parseItinerary(docxStructuredText(synthetic),'test');assert.equal(rows.length,1);assert.equal(rows[0].day,'1');assert.equal(rows[0].time,'09:00');assert.equal(rows[0].end,'10:00');
assert.equal(parseItinerary('第二天\n09:00 景點','plain')[0].day,'2');
assert.equal(itineraryMetadata('來源：2026-10-31').choices.length,0);
assert.equal(docxStructuredText('<p>A &amp; B &#x4e00;</p>'),'A & B 一');

const {csvText,spreadsheetCell}=await load('app/tabular-text.ts');
const csv=csvText('Day,時間,安排,地點\r\n1,09:00,"早餐,咖啡","餐廳 A"\r\n2,14:00,公園,公園北門');
const csvRows=parseItinerary(csv,'csv');assert.equal(csvRows.length,2);assert.equal(csvRows[0].title,'早餐,咖啡');assert.equal(csvRows[1].day,'2');assert.equal(csvRows[0].place,'餐廳 A');
assert.throws(()=>csvText('"unclosed'),/引號/);
assert.equal(spreadsheetCell(new Date('1899-12-30T09:15:00Z')),'09:15');
assert.equal(spreadsheetCell(new Date('2026-11-20T00:00:00Z')),'2026-11-20');
const reordered=parseItinerary('地點\t安排\t結束時間\t開始時間\t日期\n京都\t散步\t11:30\t10:30\t2026-12-01','xlsx');assert.equal(reordered.length,1);assert.equal(reordered[0].date,'2026-12-01');assert.equal(reordered[0].end,'11:30');
const plain=parseItinerary('旅遊攻略\n來源：2026-10-31\n第一天：輕鬆遊\n09:00 景點（營業 08:00–22:00）\n下午 街市\n第二天\n10:00 酒店','plain');assert.equal(plain.filter(r=>r.include).length,3);assert.ok(plain.every(r=>!r.date));assert.equal(plain.find(r=>r.time==='09:00').end,'');assert.equal(plain[0].include,false);
const unsupported=docxStructuredText('<table><tr><td>酒店</td><td>價格</td></tr><tr><td>A</td><td>2026-10-31</td></tr></table>');assert.equal(parseItinerary(unsupported,'comparison').length,0);
const escaped=docxStructuredText('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');assert.equal(escaped,'<script>alert(1)</script>');

assert.equal(parseItinerary(docxStructuredText('<p>Day 1</p><ul><li>09:00 Breakfast</li><li>10:00 Park</li></ul>'),'list').filter(r=>r.include).length,2);
const {default:readExcel}=await import('read-excel-file/node');const sheets=await readExcel('tests/fixtures/itinerary.xlsx');
const excelText=sheets.map(s=>s.data.map(r=>r.map(spreadsheetCell).join('\t')).join('\n')).join('\n');const excelRows=parseItinerary(excelText,'fixture');assert.equal(excelRows.length,2);assert.ok(excelRows.every(r=>r.day==='1'&&r.include));
assert.equal(parseItinerary('Day 2\t\t\n時間\t安排\n10:00\tPark','sheet')[0].day,'2');
if(process.argv[2]){
 const {value}=await mammoth.convertToHtml({buffer:await readFile(process.argv[2])});
 const text=docxStructuredText(value);const result=parseItinerary(text,'docx');const meta=itineraryMetadata(text);
 assert.equal(result.length,16);assert.deepEqual(['1','2','3'].map(d=>result.filter(r=>r.day===d).length),[5,5,6]);
 assert.equal(meta.destination,'湖南長沙');assert.deepEqual(meta.choices,[{start:'2026-11-20',end:'2026-11-22'},{start:'2026-11-27',end:'2026-11-29'}]);
 assert.deepEqual(result.filter(r=>!r.time).map(r=>r.id),[result[0].id]);
 assert.deepEqual(result.filter(r=>r.timing==='suggested').map(r=>r.time),['14:00','20:00']);
 assert.deepEqual(result[0].timeOptions,['09:02','09:18']);
 assert.ok(result.every(r=>!r.date&&resolveDay(r,'2026-11-20')>=1&&resolveDay(r,'2026-11-20')<=3));
 const park=result.find(r=>r.title.includes('長沙世界之窗'));assert.equal(park.time,'09:30');assert.equal(park.end,'15:30');
 const checkout=result.find(r=>r.title.includes('退房'));assert.equal(checkout.time,'08:30');assert.equal(checkout.end,'');
 console.log(JSON.stringify({rows:result.length,dayCounts:[5,5,6],...meta,needsTime:result.filter(r=>!r.time).map(r=>({day:r.day,hint:r.hint})),park:{time:park.time,end:park.end}},null,2));
}
console.log('PASS: DOCX table structure, Chinese days, date alternatives, metadata exclusion and schedule-only times');

// Bracketed words are notes, not part of the stop name (KC: 「到長沙南站（大站提早45–60分鐘）」 should fill only 到長沙南站).
const hinted=parseItinerary('Day 3\n14:15前 到長沙南站（大站提早45–60分鐘）\n08:30 退房（12:00前），行李寄存前台\n09:02 高鐵出發（G914 4h17m ¥535）\n10:00 （全部都喺括號）','plain');
assert.equal(hinted[0].title,'到長沙南站');assert.equal(hinted[0].detail,'大站提早45–60分鐘');
assert.equal(hinted[1].title,'退房');assert.equal(hinted[1].detail,'行李寄存前台；12:00前');
assert.equal(hinted[2].title,'高鐵出發');assert.equal(hinted[2].ticket,'high-speed');
assert.equal(hinted[3].title,'（全部都喺括號）');
const tableHint=parseItinerary(docxStructuredText('<p>第一天</p><table><tr><td>時間</td><td>安排</td></tr><tr><td>18:30</td><td>晚餐：火宮殿（人均¥55–63）</td></tr></table>'),'docx');
assert.equal(tableHint[0].detail,'人均¥55–63');assert.ok(!tableHint[0].title.includes('人均'));
console.log('PASS: bracket notes kept out of names');

// Only the main place stays in the name (KC: 「坡子街夜市 → 有精力就去超級文和友」 → 「坡子街夜市」); OCR reads → as 一.
const named=parseItinerary('Day 1\n20:00後 坡子街夜市 → 有精力就去超級文和友宵夜（開到凌晨2–3點）\n20:30 坡子街夜市一有精力就去超級文和友宵夜\n18:30 晚餐：火宮殿·坡子街總店（人均¥55–63）\n08:30 退房（12:00前），行李寄存前台\n13:20 到長沙南一地鐵2號線 / 打的去五一廣場酒店\n09:00 出發：打的約30分鐘\n10:00 五一廣場\n11:00 一票通入園','plain');
assert.deepEqual(named.map(r=>r.title),['坡子街夜市','坡子街夜市','火宮殿·坡子街總店','退房','到長沙南','出發','五一廣場','一票通入園']);
assert.equal(named[0].detail,'有精力就去超級文和友宵夜；開到凌晨2–3點');assert.equal(named[2].kind,'美食');assert.equal(named[5].detail,'打的約30分鐘');
console.log('PASS: names keep only the main place, the rest goes to 備註');
const ocrNames=parseItinerary('Day 1\n18:30 上晚餐: 次宮殿 - 坡子街總店\n15:13 直達返西九龍一 18:12 到\n09:02 高鐵出發 《','plain').map(r=>r.title);
assert.deepEqual(ocrNames,['次宮殿 - 坡子街總店','直達返西九龍','高鐵出發']);console.log('PASS: OCR noise around names');

const winter = '出行日期：2026 年 12 月 29 日 – 1 月 6 日｜路線：甲 → 乙\nDay 1\n全日：滑雪體驗\nDay 2\n傍晚至晚上：雪景拍攝\nDay 3\n日間：參觀甲教堂、乙公園';
assert.deepEqual(itineraryMetadata(winter).choices,[{start:'2026-12-29',end:'2027-01-06'}]);
const winterRows=parseItinerary(winter,'winter').filter(r=>r.include);
assert.equal(winterRows[0].timing,'allDay');
assert.deepEqual(winterRows.map(r=>r.title),['滑雪體驗','雪景拍攝','甲教堂','乙公園']);
assert.equal(winterRows[2].timing,'suggested');

const options=parseItinerary('Day 2\n返程方案 A（先食飯）：午飯後，乘車返程。\n返程方案 B（先返程）：先坐車，再食飯。','options').filter(r=>r.option);
assert.deepEqual(options.map(r=>r.title),['先食飯','先返程']);
assert.ok(options.every(r=>!r.include));
assert.equal(options[0].detail,'午飯後，乘車返程');

const afternoon=parseItinerary('Day 1\n1:30 PM - 2:30 PM Museum','txt')[0];
assert.deepEqual([afternoon.time,afternoon.end,afternoon.title],['13:30','14:30','Museum']);
const dated=parseItinerary(csvText('日期,開始時間,結束時間,名稱\n2026-12-31,0.375,,散步\n,1:30 PM,2:30 PM,午餐\n2027-01-01,全日,,展覽\n2027-02-30,10:00,,待確認'),'csv');
assert.deepEqual(dated.map(r=>[r.date,r.time,r.end]),[
 ['2026-12-31','09:00',''],['2026-12-31','13:30','14:30'],['2027-01-01','',''],['','10:00','']
]);
assert.equal(dated[2].timing,'allDay');
const sheetsText='Day\t時間\t名稱\n1\t09:00\tA\n\t10:00\tB\n[[SHEET]]\nDay\t時間\t名稱\n\t11:00\tC';
assert.deepEqual(parseItinerary(sheetsText,'xlsx').map(r=>r.day),['1','1','']);
const mixed=parseItinerary('Day 1\n上午先逛街再吃飯。\n09:00 商店\n[[TABLE]]\n時間\t安排\n12:00\t午餐\n[[/TABLE]]\nDay 2\n下午 ３：００ 博物館','doc');
assert.deepEqual(mixed.map(r=>[r.day,r.time]),[['1','09:00'],['1','12:00'],['2','15:00']]);
const OCR=parseItinerary('第１天 上午 ９：３０ 搭的士去機場\n１３ : ４５ 至 １４ : ３０ 巴士去機場\nDay 2\n08:00 高鐵 G123 往西站','ocr');
assert.deepEqual(OCR.map(r=>[r.time,r.end,r.ticket]),[['09:30','',''],['13:45','14:30',''],['08:00','','high-speed']]);
assert.equal(parseItinerary('Day 1\n09:00 公園\n2026-02-30\n12:00 午餐','txt')[1].day,'');
console.log('PASS: mixed DOCX, day boundaries, OCR spacing, Excel times, AM/PM, ground transport and invalid dates.');
