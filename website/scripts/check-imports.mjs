import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
async function load(path){const code=ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));}
const {parseItinerary,resolveDay}=await load('app/import-parser.ts');
const r=parseItinerary('2026-12-01\n09:00 - 10:00 京都站 | 京都\nDay 2\n12:00 Lunch\n未有時間的項目','test');
assert.equal(r.length,3);assert.equal(r[0].kind,'交通');assert.equal(r[0].place,'京都');assert.equal(resolveDay(r[0],'2026-12-01'),1);assert.equal(resolveDay(r[1],'2026-12-01'),2);assert.equal(r[2].time,'');assert.ok(Number.isNaN(resolveDay({...r[0],date:'2026-02-30'},'2026-02-01')));
const {demo,validData}=await load('app/model.ts');const d=demo();d.trips[0].tickets=[{id:'test',type:'flight',from:'HKG',to:'NRT',departure:'2026-11-20T09:00',arrival:'',departureZone:'',arrivalZone:'',number:'CX500',boarding:'',seat:'',cabin:'',currency:'HKD',fare:null,note:''}];d.trips[0].attachments=[{id:'test',name:'trip.pdf',size:123,type:'application/pdf'}];assert.ok(validData(d));d.trips[0].tickets[0].fare=-1;assert.ok(!validData(d));d.trips[0].tickets[0].fare=0;d.trips[0].attachments[0].size=-1;assert.ok(!validData(d));console.log('PASS: imported dates, missing times, categories, ticket and attachment backup validation');
// Text typed in 資料管理: good lines are read, the rest come back with a reason instead of vanishing.
{
 const {readPaste}=await load('app/paste-lines.ts');
 const {rows,skipped}=readPaste('09:00 | 清水寺 | 京都\r\n\n9:30｜二年坂｜京都\n10：15 | 祇園\n13:00 | 錦市場 | 京都 | 帶現金 | 下晝收檔\n午餐 12:00\n25:00 | 夜景\n中午 | 拉麵\n14:00 | | 京都\n');
 assert.deepEqual(rows.map(r=>[r.time,r.title,r.place,r.note]),[['09:00','清水寺','京都',''],['09:30','二年坂','京都',''],['10:15','祇園','',''],['13:00','錦市場','京都','帶現金 | 下晝收檔']]);
 assert.deepEqual(skipped.map(s=>s.line),['午餐 12:00','25:00 | 夜景','中午 | 拉麵','14:00 | | 京都']);
 assert.ok(skipped.every(s=>s.reason));assert.equal(new Set(skipped.map(s=>s.reason)).size,4,'each mistake has its own reason');
 assert.deepEqual(readPaste(' \n'),{rows:[],skipped:[]});
 console.log('PASS: text itinerary lines, full-width separators, single-digit hours and reasons for lines that are left out.');
}
