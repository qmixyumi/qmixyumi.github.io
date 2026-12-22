import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
// Loads a module on its own: local imports are removed and the few helpers they provided are prepended.
const load=async(path,prefix='')=>{let code=ts.transpileModule(await readFile(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;code=prefix+code.replace(/^import .*$/gm,'').replace(/^export \{[^}]*\} from .*$/gm,'');return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))};
const model=await load('app/model.ts');
const {demo,validData,tripPeople}=model;
const amountFn='const amount=v=>new Intl.NumberFormat("en-HK",{maximumFractionDigits:2}).format(v);';
const {balances,perPerson,transfers}=await load('app/split.ts',amountFn);
const helpers=amountFn+'const kinds='+JSON.stringify(model.kinds)+';const dateAt=(t,d)=>new Date(Date.parse(t.start)+(d-1)*86400000).toISOString().slice(0,10);const tripPeople=t=>t.people&&t.people.length?t.people:["QMI","YUMI"];const currencies='+/export const currencies=(\[[^\]]*\])/.exec(await readFile('app/extras.tsx','utf8'))[1]+';const colorOf=()=>"#000";const travelIcon=()=>"";const _jsx=()=>null,_jsxs=()=>null,_Fragment=null;const useState=v=>[v,()=>{}],useEffect=()=>{},useRef=v=>({current:v});';
const {retainStopExpenses,syncAuto,syncAll,missingRates,autoSources,tripCurrency,zoneCurrency,usualCurrency,parsePrice,priceUnit,questCurrency,questLink,questCharges,likelyDuplicates,placeCurrency,expenseTitle}=await load('app/budget.tsx',helpers);

const d=demo(),t=d.trips[0];
t.expenses=[];t.tickets=[];
const [a,b]=t.stops.filter(s=>s.day===1).sort((x,y)=>x.time.localeCompare(y.time));
// A taxi fare on a leg becomes one transport expense, paid by the first traveller and shared by everyone.
a.travel='的士';a.fare={amount:80,currency:'HKD'};
assert.equal(syncAuto(t),true);
let e=t.expenses.find(x=>x.source==='leg:'+a.id);
assert.ok(e&&e.amount===80&&e.category==='交通'&&e.rate===1&&e.payer==='QMI'&&e.people.join()==='QMI,YUMI');
assert.match(e.title,/的士：.* → /);
assert.equal(syncAuto(t),false,'running again changes nothing');
assert.ok(validData(d));
// Edits made in the ledger (payer, status) survive a price change; the amount follows the source.
e.payer='YUMI';e.status='未付';a.fare.amount=95;syncAuto(t);
e=t.expenses.find(x=>x.source==='leg:'+a.id);assert.equal(e.amount,95);assert.equal(e.payer,'YUMI');assert.equal(e.status,'未付');
// Clearing the price removes the row, deleting the stop removes it too.
delete a.fare;syncAuto(t);assert.equal(t.expenses.filter(x=>x.source).length,0);
b.cost={amount:1200,currency:'HKD'};syncAuto(t);assert.equal(t.expenses.find(x=>x.source==='stop:'+b.id).category,b.kind);
b.deletedAt='2026-11-12T00:00:00Z';syncAuto(t);assert.equal(t.expenses.length,0);delete b.deletedAt;
// A ticket fare in a foreign currency waits for a rate, then is counted.
t.tickets=[{id:'k',type:'high-speed',from:'深圳北',to:'長沙南',departure:t.start+'T10:39',arrival:'',departureZone:'',arrivalZone:'',number:'G1152',boarding:'',seat:'',cabin:'',currency:'CNY',fare:431,note:''}];
syncAuto(t);assert.equal(t.expenses.some(x=>x.source==='ticket:k'),false);assert.deepEqual(missingRates(t),['CNY']);
t.rates={CNY:1.09};syncAuto(t);e=t.expenses.find(x=>x.source==='ticket:k');assert.ok(e&&e.rate===1.09&&e.title.startsWith('G1152'));
assert.deepEqual(missingRates(t),[]);assert.equal(tripCurrency(t),'CNY');
assert.ok(validData(d));
// A manual expense is never touched; a ticket that is deleted takes its row away.
t.expenses.push({id:'m',title:'晚餐',amount:300,currency:'HKD',rate:1,payer:'QMI',people:['QMI','YUMI'],status:'已付',category:'美食',date:t.start});
t.tickets[0].deletedAt='x';syncAuto(t);assert.deepEqual(t.expenses.map(x=>x.id),['auto-stop-'+b.id,'m']);

// More travellers: validation, average per head and the fewest repayments.
const g=demo(),u=g.trips[0];
assert.deepEqual(tripPeople(u),['QMI','YUMI'],'old trips mean QMI and YUMI');
u.people=['QMI','YUMI','阿明'];
u.expenses=[{id:'1',title:'酒店',amount:900,currency:'HKD',rate:1,payer:'QMI',people:['QMI','YUMI','阿明'],status:'已付',category:'酒店',date:u.start},{id:'2',title:'晚餐',amount:300,currency:'HKD',rate:1,payer:'阿明',people:['QMI','YUMI','阿明'],status:'已付',category:'美食',date:u.start}];
assert.ok(validData(g));
const p=perPerson(u);assert.equal(p.total,1200);assert.equal(p.average,400);assert.equal(p.paid.QMI,900);assert.equal(p.share.YUMI,400);
const bal=balances(u);assert.equal(Math.round(bal.QMI),500);assert.equal(Math.round(bal.YUMI),-400);assert.equal(Math.round(bal['阿明']),-100);
assert.deepEqual(transfers(bal),[{from:'YUMI',to:'QMI',amount:400},{from:'阿明',to:'QMI',amount:100}]);
u.settlements=[{id:'s1',title:'x',from:'YUMI',to:'QMI',amount:400,date:u.start},{id:'s2',title:'y',from:'阿明',to:'QMI',amount:100,date:u.start}];
assert.ok(validData(g));assert.deepEqual(transfers(balances(u)),[]);
const bad=structuredClone(g);bad.trips[0].expenses[0].payer='陌生人';assert.equal(validData(bad),false,'payer must be a traveller');
const bad2=structuredClone(g);bad2.trips[0].people=['QMI','QMI'];assert.equal(validData(bad2),false,'no duplicate travellers');
const bad3=structuredClone(g);bad3.trips[0].stops[0].fare={amount:-1,currency:'HKD'};assert.equal(validData(bad3),false,'no negative fares');
const bad4=structuredClone(g);bad4.trips[0].budgets={美食:-5};assert.equal(validData(bad4),false,'no negative category budget');
assert.equal(syncAll(g),false,'a trip without prices gets no automatic rows');
// A new expense starts in the trip's usual currency: a Kyoto trip with no prices yet still starts in JPY.
assert.equal(zoneCurrency('Asia/Tokyo'),'JPY');assert.equal(zoneCurrency('Europe/Paris'),'EUR');assert.equal(zoneCurrency('Asia/Hong_Kong'),'');
{const k={...structuredClone(g.trips[0]),id:'kyoto-test',timezone:'Asia/Tokyo',expenses:[],tickets:[],stops:[],rates:{JPY:0.05}};const u=usualCurrency(k);assert.equal(u.currency,'JPY');assert.equal(u.rate,0.05);
assert.equal(usualCurrency({...k,timezone:'Asia/Hong_Kong'}).currency,'HKD');
assert.equal(usualCurrency({...k,expenseCurrency:'HKD'}).currency,'HKD','the currency last used on the trip wins');}

// 評分圖鑑 prices: hotel per night × nights, spot tickets × travellers, food price; linked to the trip they came from.
assert.deepEqual(parsePrice('792.75','CNY'),{amount:792.75,currency:'CNY'});
assert.deepEqual(parsePrice('HK$1,220','CNY'),{amount:1220,currency:'HKD'});
assert.deepEqual(parsePrice('¥68','HKD'),{amount:68,currency:'CNY'});
assert.deepEqual(parsePrice('80元','CNY'),{amount:80,currency:'CNY'});assert.deepEqual(parsePrice('80元','JPY'),{amount:80,currency:'CNY'});
assert.deepEqual(parsePrice('CNY 45','HKD'),{amount:45,currency:'CNY'});
assert.equal(parsePrice('免費','HKD'),undefined);
// 越南盾、澳門幣、迪拜幣: written with their code, sign or name, and picked by the trip's time zone.
for(const [text,amount,currency] of [['350,000₫',350000,'VND'],['VND 90000',90000,'VND'],['50000越南盾',50000,'VND'],['MOP$128',128,'MOP'],['MOP 60',60,'MOP'],['88澳門幣',88,'MOP'],['120 葡幣',120,'MOP'],['AED 45',45,'AED'],['200迪拉姆',200,'AED'],['30澳幣',30,'AUD']])assert.deepEqual(parsePrice(text,'HKD'),{amount,currency},text);
assert.deepEqual(['Asia/Ho_Chi_Minh','Asia/Macau','Asia/Dubai'].map(zoneCurrency),['VND','MOP','AED']);
// Per-night / per-person words people type next to a price are read, not rejected.
for(const input of ['HKD 22,000／晚','HKD 22,000/晚','HKD22000 每晚','每晚 HK$22,000','HK$22,000 一晚','HKD 22000 per night','HKD 22,000 / night','22000港元／夜'])
 assert.deepEqual(parsePrice(input,'CNY'),{amount:22000,currency:'HKD'},'per night: '+input);
assert.deepEqual(parsePrice('¥80/人','HKD'),{amount:80,currency:'CNY'});
assert.deepEqual(parsePrice('80元每位','CNY'),{amount:80,currency:'CNY'});
assert.equal(parsePrice('／晚','HKD'),undefined);assert.equal(parsePrice('每晚','HKD'),undefined);
assert.equal(parsePrice('HKD 100／晚 HKD 200','HKD'),undefined,'two amounts still rejected');
{const q=demo();const t=q.trips[0];t.id='cs';t.name='長沙';t.start='2026-11-21';t.end='2026-11-23';t.expenses=[];t.tickets=[];t.rates={CNY:1.1};
 t.stops=[{id:'h1',day:1,time:'15:00',end:'',title:'單一酒店',kind:'酒店',place:'',note:'',status:'待定',travel:'',minutes:0,rating:{}},{id:'f1',day:2,time:'12:00',end:'',title:'文和友',kind:'美食',place:'',note:'',status:'待定',travel:'',minutes:0,rating:{},cost:{amount:300,currency:'CNY'}}];
 const base={folder:'',region:'',category:'',room:'',price:'',ticket:'',ride:'',duration:'',seasons:[],spice:'',review:'',notes:'',photo:'',breakfast:false,scores:{},created:1};
 q.quest={version:1,folders:[],metrics:Object.fromEntries(['hotel','spot','food'].map(k=>[k,[{id:'m',name:'m',color:'#aaaaaa',reverse:false}]])),entries:[
  {...base,id:'qh',kind:'hotel',name:'單一酒店',price:'792.75／晚'},
  {...base,id:'qs',kind:'spot',name:'橘子洲',ticket:'¥50',ride:'免費',trip:'cs'},
  {...base,id:'qf',kind:'food',name:'文和友',price:'¥200'},
  {...base,id:'qn',kind:'food',name:'無名小店',price:'¥30'},
  {...base,id:'qx',kind:'food',name:'唔計',price:'¥30',trip:'none'}]};
 assert.equal(questLink(q.quest.entries[0],q).how,'matched','a hotel with the same name as a stop is linked by itself');
 assert.equal(questLink(q.quest.entries[3],q).how,'unmatched');
 syncAll(q);
 const h=t.expenses.find(e=>e.source==='quest:qh');assert.ok(h,'hotel counted');assert.equal(h.amount,1585.5,'one hotel on a 3-day trip = 2 nights');assert.equal(h.category,'酒店');assert.equal(h.currency,'CNY');assert.equal(h.date,'2026-11-21');
 const s=t.expenses.find(e=>e.source==='quest:qs');assert.equal(s.amount,100,'spot ticket per person × 2 travellers');
 assert.equal(t.expenses.some(e=>e.source==='questride:qs'),false,'免費 adds nothing');
 assert.equal(t.expenses.some(e=>e.source==='quest:qf'),false,'stop already has its own cost: not counted twice');
 assert.ok(t.expenses.some(e=>e.source==='stop:f1'));
 assert.equal(t.expenses.some(e=>/qn|qx/.test(e.source||'')),false,'unlinked and opted-out entries stay out');
 {const fq=structuredClone(q);const f=fq.quest.entries.find(e=>e.kind==='food');const ft=fq.trips.find(x=>x.id==='cs');const fs=ft.stops.find(st=>st.kind==='美食'&&st.cost);if(fs)delete fs.cost;f.price='CNY 80/人';syncAll(fq);const r=ft.expenses.find(e=>e.source==='quest:'+f.id);assert.ok(r,'per-person food counted');assert.equal(r.amount,160,'per-person food price × 2 travellers');}
 q.quest.entries[0].nights=1;syncAll(q);assert.equal(t.expenses.find(e=>e.source==='quest:qh').amount,792.75,'typed nights win');
 assert.equal(questCurrency(q.quest.entries[0],q),'CNY','no currency picked: the trip currency');
 q.quest.entries[0].currency='HKD';syncAll(q);{const r=t.expenses.find(e=>e.source==='quest:qh');assert.equal(r.currency,'HKD','picked currency wins');assert.equal(r.rate,1);}
 assert.equal(questCurrency(q.quest.entries[0],q),'HKD');q.quest.entries[0].currency='CNY';syncAll(q);
 assert.equal(questCurrency({...q.quest.entries[0],currency:undefined,price:'HK$500'},q),'HKD','a symbol in the price is used when nothing is picked');
 // Deleting an automatic row (a duplicate) keeps it deleted: sync does not bring it back.
 t.expenses.find(e=>e.source==='quest:qh').deletedAt='2026-11-13T00:00:00Z';syncAll(q);
 assert.equal(t.expenses.filter(e=>e.source==='quest:qh').length,1);assert.ok(t.expenses.find(e=>e.source==='quest:qh').deletedAt);
 // Removing the atlas entry removes its live row.
 q.quest.entries=q.quest.entries.filter(e=>e.id!=='qs');syncAll(q);assert.equal(t.expenses.some(e=>e.source==='quest:qs'),false);
 assert.ok(validData(q));
 const bq=structuredClone(q);bq.quest.entries[0].nights=-2;assert.equal(validData(bq),false,'no negative nights');
 // Possible duplicates: a hand-typed hotel row on the same day with the same HKD amount is flagged.
 delete t.expenses.find(e=>e.source==='quest:qh').deletedAt;
 t.expenses.push({id:'dup',title:'酒店住宿',amount:872.03,currency:'HKD',rate:1,payer:'QMI',people:['QMI','YUMI'],status:'已付',category:'酒店',date:'2026-11-21'});
 const dd=likelyDuplicates(t);assert.ok(dd.has('dup')&&dd.has('auto-quest-qh'));assert.equal(dd.has('auto-stop-f1'),false);}
console.log('PASS: atlas prices linked to trips without double counting, duplicate flags, leg fares, stop costs and ticket fares counted automatically (kept in step, rates, removal), category budgets and travellers validation, per-head average, fewest repayments and the usual trip currency.');

// Deletion never reassigns an explicit atlas link to a same-name stop elsewhere.
{
 const d=demo(),a=d.trips[0];a.id='A';a.expenses=[];a.tickets=[];
 a.stops=[{...a.stops[0],id:'s',kind:'美食',title:'Restaurant',cost:undefined,fare:undefined}];
 const b=structuredClone(a);b.id='B';b.stops[0].id='b';d.trips.push(b);
 const entry={id:'entry',kind:'food',name:'Restaurant',price:'100',currency:'HKD',trip:'A',stop:'s'};
 d.quest={entries:[entry]};
 syncAll(d);assert.equal(a.expenses[0].amount,100);assert.equal(b.expenses.length,0);
 a.deletedAt='2026-11-13T00:00:00Z';syncAll(d);
 assert.equal(questLink(entry,d).how,'missing-trip');assert.equal(b.expenses.length,0);
 delete a.deletedAt;syncAll(d);assert.equal(a.expenses[0].amount,100);
 a.stops[0].deletedAt='2026-11-13T00:00:00Z';syncAll(d);
 assert.equal(questLink(entry,d).how,'missing-stop');assert.equal(a.expenses.length,0);
 delete a.stops[0].deletedAt;a.stops[0].status='取消';syncAll(d);assert.equal(a.expenses.length,0);
 a.stops[0].status='待定';syncAll(d);assert.equal(a.expenses[0].amount,100);
 retainStopExpenses(d,a,'s');a.stops[0].deletedAt='2026-11-13T00:00:00Z';syncAll(d);
 assert.equal(a.expenses.filter(e=>!e.deletedAt).length,1);
 assert.equal(a.expenses.find(e=>!e.deletedAt).source,undefined);
 delete a.stops[0].deletedAt;syncAll(d);
 assert.equal(a.expenses.filter(e=>!e.deletedAt).length,1,'restoring the stop does not double-charge retained spending');
 entry.trip='B';entry.stop=undefined;assert.equal(questLink(entry,d).trip.id,'B','explicit relinking works');
}
for(const input of ['-100','2人共200','447／晚（2晚）','100-200','1,2','1.2.3','HK$100 CNY','100abc','1e3'])
 assert.equal(parsePrice(input,'HKD'),undefined,'ambiguous price rejected: '+input);
assert.deepEqual(parsePrice('1,234.50','HKD'),{amount:1234.5,currency:'HKD'});
{
 const t=demo().trips[0];t.timezone='Asia/Hong_Kong';t.rates={};t.expenseCurrency=undefined;
 t.stops.forEach(s=>{s.deletedAt='x';s.cost={amount:10,currency:'CNY'}});
 t.tickets=[{currency:'CNY',deletedAt:'x'}];
 t.expenses=[{currency:'CNY',rate:99,deletedAt:'x'}];
 assert.equal(tripCurrency(t),'HKD');assert.deepEqual(usualCurrency(t),{currency:'HKD'});
 t.expenseCurrency='CNY';assert.equal(usualCurrency(t).rate,undefined,'deleted rate ignored');
 t.expenses.push({currency:'CNY',rate:1.1});assert.equal(usualCurrency(t).rate,1.1);
}
console.log('PASS: deleted links never migrate; deleted/cancelled stops stop charging; optional retained spending survives restore without duplicates; ambiguous prices and recycled currency/rates rejected.');

{
 const d=demo(),t=d.trips[0];t.expenses=[];t.tickets=[];t.stops=[t.stops[0]];
 const s=t.stops[0];s.cost={amount:200,currency:'HKD'};s.fare={amount:50,currency:'HKD'};
 syncAll(d);t.expenses[0].payer='YUMI';t.expenses[0].status='未付';
 retainStopExpenses(d,t,s.id);s.deletedAt='2026-11-13T00:00:00Z';syncAll(d);
 assert.equal(t.expenses.filter(e=>!e.deletedAt).reduce((n,e)=>n+e.amount,0),250);
 assert.equal(t.expenses.find(e=>!e.deletedAt&&e.amount===200).payer,'YUMI');
 assert.equal(t.expenses.find(e=>!e.deletedAt&&e.amount===200).status,'未付');
 delete s.deletedAt;syncAll(d);assert.equal(t.expenses.filter(e=>!e.deletedAt).length,2);
 assert.ok(validData(d),'retained expenses survive backup validation');
}
// Kept spending: the original automatic row must not be restorable from the recycle bin (it would count twice).
{
 const {trashRows,expenseAlreadyCounted}=await load('app/travel-tools.ts');
 const d=demo(),t=d.trips[0];t.expenses=[];t.tickets=[];t.stops=[t.stops[0]];
 const s=t.stops[0];s.cost={amount:200,currency:'HKD'};syncAll(d);const orig=t.expenses[0].id;
 retainStopExpenses(d,t,s.id);s.deletedAt='2026-11-13T00:00:00Z';syncAll(d);delete s.deletedAt;syncAll(d);
 assert.equal(t.expenses.filter(e=>!e.deletedAt).reduce((n,e)=>n+e.amount,0),200);
 assert.ok(!trashRows(d).some(r=>r.id===orig),'kept original is not offered in the recycle bin');
 assert.ok(expenseAlreadyCounted(t,orig),'restoring the kept original is refused');
 const other={id:'x1',title:'晚餐',amount:80,currency:'HKD',rate:1,payer:'QMI',people:['QMI'],status:'已付',category:'餐飲',date:t.start,deletedAt:'2026-11-13T00:00:00Z'};t.expenses.push(other);
 assert.ok(trashRows(d).some(r=>r.id==='x1')&&!expenseAlreadyCounted(t,'x1'),'ordinary recycled spending can still be restored');
 console.log('PASS: kept spending cannot be restored twice from the recycle bin.');
}
// Prices typed on a stop start in the money of the place, even before anything has been paid there.
{
 const t=demo().trips[0];t.stops=[];t.tickets=[];t.expenses=[];t.rates={};
 assert.equal(placeCurrency({...t,timezone:'Asia/Tokyo'}),'JPY');
 assert.equal(placeCurrency({...t,timezone:'Asia/Tokyo',expenseCurrency:'HKD'}),'JPY','paying one bill in HKD does not change the price tags in Japan');
 assert.equal(placeCurrency({...t,timezone:'Asia/Hong_Kong'}),'HKD');assert.equal(placeCurrency({...t,timezone:undefined}),'HKD');
 assert.equal(placeCurrency({...t,timezone:'Asia/Tokyo',tickets:[{id:'k',currency:'CNY',fare:20}]}),'CNY','a currency already used on the trip wins');
}
// The fare after a day's last stop has no next stop: the ledger calls it the way back, and the stored title is left alone.
{
 const t=demo().trips[0];t.expenses=[];t.tickets=[];t.rates={JPY:0.05};
 const day=t.stops.filter(s=>s.day===1).sort((a,b)=>a.time.localeCompare(b.time)),first=day[0],last=day.at(-1);
 first.fare={amount:500,currency:'JPY'};last.fare={amount:500,currency:'JPY'};syncAuto(t);
 const row=s=>t.expenses.find(e=>e.source==='leg:'+s.id);
 assert.match(expenseTitle(row(last),t),/ → 回程$/);assert.ok(!row(last).title.includes('回程'));
 assert.equal(expenseTitle(row(first),t),row(first).title);assert.match(row(first).title,/ → /);
 assert.equal(syncAuto(t),false,'the label is not written into the data');
 // Two rides that cost the same are two rides.
 assert.equal(likelyDuplicates(t).size,0);
}
// Possible duplicates: only rows that could really be one payment entered twice.
{
 const row=(id,title,amount,category,more={})=>({id,title,amount,currency:'HKD',rate:1,payer:'QMI',people:['QMI','YUMI'],status:'已付',category,date:'2026-11-21',...more});
 const flagged=(...rows)=>likelyDuplicates({expenses:rows}).size;
 assert.equal(flagged(row('a','地鐵：A → B',34,'交通',{source:'leg:a'}),row('b','地鐵：B → C',34,'交通',{source:'leg:b'})),0,'equal fares of two rides');
 assert.equal(flagged(row('a','巴士去程',34,'交通'),row('b','巴士回程',34,'交通')),0,'two hand-typed fares');
 assert.equal(flagged(row('a','清水寺',200,'景點',{source:'stop:a'}),row('b','巴士：清水寺 → 二年坂',34,'交通',{source:'leg:a'})),0,'a visit and the ride away from it');
 assert.equal(flagged(row('a','晚餐',300,'美食'),row('b','晚餐退款',300,'美食',{status:'退款'})),0,'a payment and its refund');
 assert.equal(flagged(row('a','的士：酒店 → 機場',120,'交通',{source:'leg:a'}),row('b','的士',120,'交通')),2,'a taxi typed again by hand');
 assert.equal(flagged(row('a','單一酒店',872,'酒店',{source:'quest:h'}),row('b','酒店住宿',872,'酒店')),2,'a hotel typed again by hand');
 assert.equal(flagged(row('a','午餐',300,'美食'),row('b','一蘭拉麵',300,'美食')),2,'two hand-typed rows with one price');
 assert.equal(flagged(row('a','一蘭拉麵',300,'美食'),row('b','一蘭拉麵',310,'美食')),2,'the same name');
 assert.equal(flagged(row('a','午餐',300,'美食'),row('b','午餐',300,'美食',{date:'2026-11-22'})),0,'another day');
}
console.log('PASS: local currency for prices on a stop, 回程 label on the last fare of a day and duplicate flags without false alarms.');
