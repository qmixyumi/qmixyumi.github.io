import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
// Loads a module on its own: local imports are removed and the few helpers they provided are prepended.
const load=async(path,prefix='')=>{let code=ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;code=prefix+code.replace(/^import .*$/gm,'').replace(/^export \{[^}]*\} from .*$/gm,'');return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))};
// A module whose functions another one needs: its code without the export words, to put in front.
const helper=async path=>ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText.replace(/^import .*$/gm,'').replace(/^export /gm,'');
const model=await load('app/model.ts');const {demo,validData}=model;
const amountFn='const amount=v=>new Intl.NumberFormat("en-HK",{maximumFractionDigits:2}).format(v);';
const {shareOf,balances,readSplit}=await load('app/split.ts',amountFn);
const zoneTime=await helper('app/zone-time.ts');
const {tripWarnings,ticketOutside}=await load('app/trip-check.ts',zoneTime);
const {makeZip,readZip,crc32}=await load('app/zip.ts');
const {suggestZone,zoneLabel,zoneShort}=await load('app/zones.tsx','const _jsx=()=>null,_jsxs=()=>null;');
const quest=await load('app/quest-model.ts');

// Time zones: friendly names and suggestions from the destination.
assert.equal(suggestZone('京都，日本'),'Asia/Tokyo');assert.equal(suggestZone('長沙 3 日'),'Asia/Shanghai');assert.equal(suggestZone('首爾'),'Asia/Seoul');assert.equal(suggestZone('火星'),'');
assert.match(zoneLabel('Asia/Tokyo'),/日本／東京 UTC\+9/);
assert.match(zoneLabel('Asia/Shanghai'),/（.*長沙.*）/);assert.equal(zoneShort('Asia/Shanghai'),'中國內地 UTC+8');assert.equal(zoneShort('Asia/Tokyo'),'日本／東京 UTC+9');

// Split bills: fixed amounts, percentages and repayments.
const d=demo(),t=d.trips[0];
t.expenses=[{id:'a',title:'Hotel',amount:1000,currency:'HKD',rate:1,payer:'QMI',people:['QMI','YUMI'],status:'已付',category:'酒店',date:'2026-11-20',split:{mode:'amount',shares:{QMI:700,YUMI:300}}},{id:'b',title:'Dinner',amount:10000,currency:'JPY',rate:0.05,payer:'YUMI',people:['QMI','YUMI'],status:'已付',category:'美食',date:'2026-11-20',split:{mode:'percent',shares:{QMI:60,YUMI:40}}},{id:'c',title:'Snack',amount:100,currency:'HKD',rate:1,payer:'QMI',people:['QMI','YUMI'],status:'已付',category:'美食',date:'2026-11-21'}];
assert.equal(shareOf(t.expenses[0],'YUMI'),0.3);assert.equal(shareOf(t.expenses[1],'QMI'),0.6);assert.equal(shareOf(t.expenses[2],'QMI'),0.5);
let b=balances(t);assert.ok(Math.abs(b.QMI-(300-300+50))<1e-9,'QMI gets 300 for the hotel, owes 300 for dinner, gets 50 for snacks');assert.ok(Math.abs(b.QMI+b.YUMI)<1e-9);
t.settlements=[{id:'s',title:'YUMI 還 QMI HKD 50',from:'YUMI',to:'QMI',amount:50,date:'2026-11-22'}];b=balances(t);assert.ok(Math.abs(b.QMI)<1e-9&&Math.abs(b.YUMI)<1e-9,'repayment clears the debt');
assert.ok(validData(d));
t.settlements[0].deletedAt='2026-11-23T00:00:00Z';assert.ok(Math.abs(balances(t).QMI-50)<1e-9,'a deleted repayment no longer counts');
const form=(o)=>({get:k=>o[k]??null});
assert.match(readSplit(form({'split-mode':'amount','share-QMI':'500','share-YUMI':'400'}),['QMI','YUMI'],1000),/要等於全單總額/);
assert.match(readSplit(form({'split-mode':'percent','share-QMI':'50','share-YUMI':'40'}),['QMI','YUMI'],1000),/100%/);
assert.deepEqual(readSplit(form({'split-mode':'percent','share-QMI':'50','share-YUMI':'50'}),['QMI','YUMI'],1000),{mode:'percent',shares:{QMI:50,YUMI:50}});
assert.equal(readSplit(form({}),['QMI','YUMI'],10),undefined);
const bad=structuredClone(d);bad.trips[0].settlements=[{id:'x',title:'x',from:'QMI',to:'QMI',amount:5,date:'2026-11-22'}];assert.equal(validData(bad),false,'cannot repay yourself');
const bad2=structuredClone(d);bad2.trips[0].expenses[0].split={mode:'weird',shares:{}};assert.equal(validData(bad2),false);

// Shot lists live on stops and are validated.
d.trips[0].stops[1].shots=[{id:'x1',kind:'shot',text:'清水舞台全景',done:false},{id:'x2',kind:'line',text:'講點解揀呢度',done:true}];assert.ok(validData(d));
const bad3=structuredClone(d);bad3.trips[0].stops[1].shots[0].kind='video';assert.equal(validData(bad3),false);

// Time warnings: overlaps, travel time, past-midnight and tickets outside the trip.
const w=demo().trips[0];w.stops[1].time='09:30';w.stops[1].end='11:00';w.stops[3].end='13:00';w.stops[3].time='14:00';
w.stops.push({...w.stops[0],id:'late',day:2,time:'02:00',end:'01:00',title:'夜景'});
w.tickets=[{id:'tk',type:'flight',from:'HKG',to:'KIX',departure:'2026-12-01T10:00',arrival:'2026-12-01T14:00',departureZone:'',arrivalZone:'',number:'CX1',boarding:'',seat:'',cabin:'',currency:'HKD',fare:null,note:''},{id:'tk2',type:'flight',from:'KIX',to:'HKG',departure:'2026-11-24T23:30',arrival:'2026-11-25T02:30',departureZone:'Asia/Tokyo',arrivalZone:'Asia/Hong_Kong',number:'CX2',boarding:'',seat:'',cabin:'',currency:'HKD',fare:null,note:''}];
const warn=tripWarnings(w).map(x=>x.text).join('\n');
assert.match(warn,/抵達京都站.*清水寺.*時間重疊/);assert.match(warn,/結束 01:00 早過開始 02:00/);assert.match(warn,/CX1.*唔喺旅程日期/);assert.match(warn,/CX2.*跨午夜抵達/);
assert.equal(tripWarnings(demo().trips[0]).length,0,'demo trip has no false alarms');
{const range={start:'2026-11-20',end:'2026-11-24'};assert.equal(ticketOutside(range,'2026-11-20T01:40'),'');assert.equal(ticketOutside(range,'2026-11-24T23:59'),'');assert.equal(ticketOutside(range,''),'');assert.match(ticketOutside(range,'2026-11-19T23:00'),/2026-11-19/);assert.match(ticketOutside(range,'2027-11-20T01:40'),/2027-11-20/);}

// ZIP: round trip with Unicode names and binary data.
const bytes=new Uint8Array([0,1,2,255,254]);const zip=makeZip([{name:'backup.json',data:new TextEncoder().encode('{"a":1}')},{name:'attachments/001-長沙行程.docx',data:bytes}]);
const files=await readZip(await zip.arrayBuffer());assert.equal(new TextDecoder().decode(files.get('backup.json')),'{"a":1}');assert.deepEqual([...files.get('attachments/001-長沙行程.docx')],[...bytes]);assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);

// Quest: QMI and YUMI score separately; the shared score is their average and old shared scores are the starting point.
const metrics=quest.emptyQuest().metrics.food;let e={...quest.newQuestEntry('food'),name:'拉麵',scores:{taste:8,appearance:6,value:6,portion:6}};
e=quest.withPersonScore(e,'QMI','taste',10);assert.equal(e.people.QMI.taste,10);assert.equal(e.people.YUMI.taste,8);assert.equal(e.scores.taste,9);
e=quest.withPersonScore(e,'YUMI','value',2);assert.equal(e.scores.value,4);
const gap=quest.biggestGap(e,metrics);assert.equal(gap.name,'性價比');assert.equal(quest.personTotal(e,metrics,'QMI'),(10+6+6+6)/4);
e=quest.withPersonScore(quest.withPersonScore(e,'QMI','portion',null),'YUMI','portion',null);assert.equal(e.scores.portion,null);
const q=quest.emptyQuest();q.entries.push(e);const qd=demo();qd.quest=q;assert.ok(validData(qd));q.entries[0].people.QMI.taste=11;assert.equal(validData(qd),false);
{const q2=quest.emptyQuest();const f={...quest.newQuestEntry('food'),name:'糖水',level:'sweet',sweet:'微甜',scores:{taste:8,appearance:8,value:8,portion:8}};q2.entries.push(f);const d2=demo();d2.quest=q2;assert.ok(validData(d2));assert.equal(quest.questScore(f,q2.metrics.food),8);f.level='bitter';assert.equal(validData(d2),false);f.level='spice';f.sweet=3;assert.equal(validData(d2),false);
assert.equal(quest.metricColor({id:'view',name:'x',color:'#e9ad27',reverse:false}),'#d9473c');assert.equal(quest.metricColor({id:'view',name:'x',color:'#123456',reverse:false}),'#123456');}
console.log('PASS: time zone suggestions, split by amount/percent, repayments, shot lists, time clash and overnight warnings, ZIP round trip and per-person quest scores.');

// Tickets show the local time of each place, so an arrival is compared with both clocks in mind.
{
 const {zonedMoment,zoneClock,arrivesTooEarly}=await load('app/zone-time.ts');
 const at=(stamp,zone)=>{const m=zonedMoment(stamp,zone);return m===null?null:new Date(m).toISOString().slice(0,16)};
 assert.equal(at('2026-12-22T09:30','Asia/Tokyo'),'2026-12-22T00:30');assert.equal(at('2026-07-01T09:30','Europe/London'),'2026-07-01T08:30');
 assert.equal(at('2027-03-28T00:30','Europe/London'),'2027-03-28T00:30','just before the clocks change');assert.equal(at('2027-03-28T02:30','Europe/London'),'2027-03-28T01:30','just after');
 for(const [stamp,zone] of [['2026-12-22T09:30',''],['2026-12-22T09:30','日本'],['','Asia/Tokyo']])assert.equal(zonedMoment(stamp,zone),null);
 assert.equal(zoneClock(Date.parse('2026-11-20T07:00:00Z'),'Asia/Tokyo'),'2026-11-20T16:00');
 const early=(departure,arrival,departureZone,arrivalZone)=>arrivesTooEarly({departure,arrival,departureZone,arrivalZone});
 assert.ok(early('2026-11-20T15:00','2026-11-20T09:00','Asia/Hong_Kong','Asia/Tokyo'));
 assert.ok(early('2026-11-20T15:00','2026-11-20T15:30','Asia/Hong_Kong','Asia/Tokyo'),'15:30 in Tokyo is 14:30 in Hong Kong');
 assert.ok(!early('2026-11-20T15:00','2026-11-20T20:00','Asia/Hong_Kong','Asia/Tokyo'));
 assert.ok(!early('2026-11-20T23:00','2026-11-20T20:00','Asia/Hong_Kong','America/Los_Angeles'),'flying east over the date line arrives earlier on the calendar');
 assert.ok(early('2026-11-20T15:00','2026-11-20T09:00','',''),'no zones: both places share a clock');
 assert.ok(!early('2026-11-20T23:00','2026-11-20T20:00','','America/Los_Angeles'),'one zone missing: no guess');assert.ok(early('2026-11-20T23:00','2026-10-20T20:00','','America/Los_Angeles'),'a month early is wrong in any zone');
 assert.ok(!early('2026-11-20T15:00','','Asia/Hong_Kong','Asia/Tokyo'),'no arrival yet');
 const d=demo(),t=d.trips[0];t.tickets=[{...t.tickets[0],departure:t.start+'T15:00',arrival:t.start+'T09:00'}];
 assert.ok(tripWarnings(t).some(w=>w.text.includes('早過出發')),'a stored ticket that is wrong shows up in the warnings');
}
// The calendar file holds real moments, tickets included, and a journey that is both a ticket and a stop only once.
{
 const kit=zoneTime+await helper('app/zones.tsx')+'const kinds='+JSON.stringify(model.kinds)+';'+model.stopTime.toString()+';const dateAt=(t,d)=>new Date(Date.parse(t.start)+(d-1)*86400000).toISOString().slice(0,10);const days=()=>1;const _jsx=()=>null,_jsxs=()=>null;';
 const {tripCalendar}=await load('app/extras.tsx',kit);
 const events=t=>tripCalendar(t).split('BEGIN:VEVENT').slice(1).map(e=>Object.fromEntries(e.trim().split('\r\n').filter(l=>!/^END:/.test(l)).map(l=>[l.slice(0,l.indexOf(':')),l.slice(l.indexOf(':')+1)])));
 const stop=(id,day,time,end,title,kind='景點')=>({id,day,time,end,title,kind,place:title,note:'',status:'已安排',travel:'步行',minutes:0,rating:{}});
 const ticket=(id,from,to,departure,arrival,more={})=>({id,type:'flight',from,to,departure,arrival,departureZone:'',arrivalZone:'',number:'CX 1',boarding:'',seat:'12A',cabin:'',currency:'HKD',fare:null,note:'',...more});
 const t={id:'t',name:'東京',destination:'東京',timezone:'Asia/Tokyo',start:'2026-11-20',end:'2026-11-24',budget:0,expenses:[],checks:[],notes:[],
  stops:[stop('a',1,'09:00','10:30','淺草寺'),stop('b',1,'23:30','','夜景'),stop('c',2,'','','自由活動'),{...stop('x',2,'11:00','','取消咗'),status:'取消'},stop('fly',5,'19:30','','返香港','交通'),stop('fly2',5,'20:00','','行機場','購物')],
  tickets:[ticket('t1','香港 HKG','東京成田','2026-11-20T01:40','2026-11-20T06:15',{departureZone:'Asia/Hong_Kong',arrivalZone:'Asia/Tokyo'}),ticket('t2','東京成田','香港','2026-11-24T19:30','2026-11-24T23:45'),{...ticket('t3','東京','大阪','2026-11-21T08:00','2026-11-21T10:30'),deletedAt:'2026-11-01'}]};
 const list=events(t),by=id=>list.find(e=>e.UID.startsWith(id+'@'));
 assert.equal(list.length,6,'4 stops and 2 tickets, one of them on the same line as a stop: '+list.map(e=>e.SUMMARY));
 assert.equal(by('a').DTSTART,'20261120T000000Z','09:00 in Tokyo');assert.equal(by('a').DTEND,'20261120T013000Z');
 assert.equal(by('b').DTEND,'20261120T153000Z','no end: one hour, also over midnight');
 assert.equal(by('c')['DTSTART;VALUE=DATE'],'20261121');
 assert.equal(by('t1').DTSTART,'20261119T174000Z','01:40 in Hong Kong');assert.equal(by('t1').DTEND,'20261119T211500Z','06:15 in Tokyo');assert.match(by('t1').DESCRIPTION,/香港 UTC\+8.*日本／東京 UTC\+9.*座位：12A/);
 assert.equal(by('fly').DTSTART,'20261124T103000Z');assert.equal(by('fly').DTEND,'20261124T154500Z','zones read from the place names');assert.match(by('fly').SUMMARY,/CX 1 東京成田 → 香港/);assert.ok(!by('t2'));
 // Without any zone the times stay as typed.
 const plain=events({...t,timezone:undefined,tickets:[ticket('t4','甲','乙','2026-11-20T08:00','')]});assert.equal(plain.find(e=>e.UID.startsWith('a@')).DTSTART,'20261120T090000');assert.equal(plain.find(e=>e.UID.startsWith('t4@')).DTEND,'20261120T090000');
}
// Reference rates: the usual currencies and the ones only the newer service has.
{
 const {referenceRate}=await load('app/rates.ts');const asked=[];const real=globalThis.fetch;
 globalThis.fetch=async u=>{asked.push(String(u));return {ok:true,json:async()=>/v2/.test(u)?{date:'2026-12-22',base:'VND',quote:'HKD',rate:.000300421234}:{date:'2026-12-22',rates:{HKD:.0498765432}}}};
 try{
  assert.deepEqual(await referenceRate('JPY'),{rate:.0498765,date:'2026-12-22'});assert.deepEqual(await referenceRate('VND'),{rate:.000300421,date:'2026-12-22'},'a small rate keeps its figures');
  assert.match(asked[0],/v1\/latest\?base=JPY&symbols=HKD$/);assert.match(asked[1],/v2\/rate\/VND\/HKD$/);
  globalThis.fetch=async()=>({ok:true,json:async()=>({date:'2026-12-22',rates:{}})});await assert.rejects(referenceRate('JPY'));
 }finally{globalThis.fetch=real}
}
console.log('PASS: ticket times across zones, calendar file with tickets, and reference rates.');
