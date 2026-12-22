import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const url=async(file,replacements={})=>{let src=ts.transpileModule(await readFile(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;for(const [a,b]of Object.entries(replacements))src=src.replaceAll(a,b);return 'data:text/javascript;base64,'+Buffer.from(src).toString('base64')};
const mergeURL=await url('app/sync-merge.ts');const {mergeData,same,emptyData}=await import(mergeURL);const {SyncEngine}=await import(await url('app/sync-engine.ts',{'./sync-merge':mergeURL}));const {demo,validData}=await import(await url('app/model.ts'));
const clone=structuredClone;const base=demo();const local=clone(base),remote=clone(base);local.trips[0].name='Local';remote.trips[0].destination='Remote';
let result=mergeData(base,local,remote);assert.equal(result.conflicts.length,0);assert.equal(result.data.trips[0].name,'Local');assert.equal(result.data.trips[0].destination,'Remote');
const both=clone(base);both.trips[0].name='Other';result=mergeData(base,local,both);assert.equal(result.conflicts.length,1);assert.equal(mergeData(base,local,both,{[result.conflicts[0].path]:'remote'}).data.trips[0].name,'Other');
const deleted=clone(base);deleted.trips=[];assert.equal(mergeData(base,deleted,local).conflicts.length,1,'delete vs edit conflicts');
const added=clone(base);added.trips.push({...clone(base.trips[0]),id:'second'});assert.equal(mergeData(base,deleted,added).data.trips.length,1);
assert.ok(same(mergeData(emptyData(),base,emptyData()).data,base));assert.equal(mergeData(base,base,emptyData()).data.trips.length,0);
let cloud={data:clone(base),version:1};let fail=false,hook=async()=>{};
function device(initial=base){let draft=clone(initial),state,backups=[];const io={get:()=>draft,apply:d=>draft=d,read:async()=>{if(fail)throw Error('offline');return clone(cloud)},write:async(v,d)=>{await hook();if(v!==cloud.version)throw Error('stale');cloud={data:clone(d),version:v+1};return cloud.version},attachments:async d=>d,persist:async()=>{},checkpoint:async(d)=>backups.push(clone(d)),valid:validData,notify:s=>state=s};const engine=new SyncEngine(io,{data:clone(base),version:1});return {engine,edit:f=>f(draft),get:()=>draft,state:()=>state,backups}}
const a=device(),b=device();a.edit(d=>d.trips[0].name='A');b.edit(d=>d.trips[0].destination='B');await a.engine.run();await b.engine.run();await a.engine.run();assert.ok(same(a.get(),b.get()));assert.equal(cloud.data.trips[0].name,'A');assert.equal(cloud.data.trips[0].destination,'B');
a.edit(d=>d.trips[0].name='A2');b.edit(d=>d.trips[0].name='B2');await a.engine.run();await b.engine.run();assert.equal(b.state().phase,'conflict');assert.equal(b.get().trips[0].name,'B2');assert.equal(cloud.data.trips[0].name,'A2');await b.engine.resolve(Object.fromEntries(b.state().conflicts.map(c=>[c.path,'local'])));await b.engine.run();assert.equal(cloud.data.trips[0].name,'B2');
cloud={data:clone(base),version:1};const c=device();c.edit(d=>d.trips[0].name='before');hook=async()=>c.edit(d=>d.trips[0].name='during');await c.engine.run();assert.equal(c.get().trips[0].name,'during');assert.equal(cloud.data.trips[0].name,'before');hook=async()=>{};await c.engine.run();assert.equal(cloud.data.trips[0].name,'during');
fail=true;c.edit(d=>d.trips[0].name='offline edit');await c.engine.run();assert.equal(c.state().phase,'error');assert.equal(c.get().trips[0].name,'offline edit');fail=false;await c.engine.run();assert.equal(cloud.data.trips[0].name,'offline edit');
cloud={data:clone(base),version:1};const d=device();d.edit(x=>x.trips[0].name='retry');hook=async()=>{cloud.version++;hook=async()=>{}};await d.engine.run();assert.equal(d.state().phase,'error');await d.engine.run();assert.equal(cloud.data.trips[0].name,'retry');
d.engine.stop();d.edit(x=>x.trips[0].name='signed out');await d.engine.run();assert.equal(cloud.data.trips[0].name,'retry');
cloud={data:clone(base),version:1};const e=device();e.edit(x=>x.trips[0].name='stale retry');let writes=0;const realWrite=e.engine['io'].write;e.engine['io'].write=async(v,dd)=>{writes++;if(writes===1){cloud.version++;const err=Error('stale');err.name='StaleVersion';throw err}return realWrite(v,dd)};await e.engine.run();assert.equal(writes,2,'stale version retried at once');assert.equal(e.state().phase,'synced');assert.equal(cloud.data.trips[0].name,'stale retry');
console.log('PASS: field merge, add/delete, conflict choices, two clients, in-flight edits, offline retry, optimistic locking, immediate stale-version retry and stopped sessions.');

// 撤銷 takes back this device's own change only. What the partner synced in after it stays.
{
 const {undoChange}=await import(await url('app/undo.ts',{'./sync-merge':mergeURL}));
 const before=demo(),t=d=>d.trips[0],after=clone(before);t(after).stops[0].title='改錯咗';
 const now=clone(after);t(now).stops[1].note='YUMI 補充';t(now).checks.push({id:'c9',title:'雨傘',done:false});
 let u=undoChange(before,after,now);
 assert.equal(u.kept,false);assert.equal(t(u.data).stops[0].title,t(before).stops[0].title,'own change is taken back');
 assert.equal(t(u.data).stops[1].note,'YUMI 補充','partner edit stays');assert.ok(t(u.data).checks.some(c=>c.id==='c9'),'partner addition stays');
 const again=clone(now);t(again).stops[0].title='YUMI 改過';u=undoChange(before,after,again);
 assert.equal(u.kept,true);assert.equal(t(u.data).stops[0].title,'YUMI 改過','the same field changed again later: the newer text wins');
 // Taking back an added trip or a deletion.
 const added=clone(before);added.trips.push({...clone(before.trips[0]),id:'new'});assert.deepEqual(undoChange(before,added,added).data.trips.map(x=>x.id),[t(before).id]);
 const removed=clone(before);removed.trips=[];assert.ok(same(undoChange(before,removed,removed).data,before));
}
// The name and amount of an automatic row are worked out from its stop, so two versions of them are no question for people.
{
 const row={id:'auto-fare:a',source:'fare:a',title:'步行：甲 → 乙',amount:460,currency:'JPY',rate:.05,payer:'QMI',people:['QMI','YUMI'],status:'已付',category:'交通',date:'2026-11-20'};
 const b=demo();b.trips[0].expenses=[row];const l=clone(b),r=clone(b);l.trips[0].expenses[0].title='步行：甲一 → 乙';r.trips[0].expenses[0].title='步行：甲 → 乙二';r.trips[0].expenses[0].payer='YUMI';
 let m=mergeData(b,l,r);assert.equal(m.conflicts.length,0,'worked-out names never clash');assert.equal(m.data.trips[0].expenses[0].payer,'YUMI','a payer picked by hand is kept');
 l.trips[0].expenses[0].payer='QMI ';m=mergeData(b,l,r);assert.equal(m.conflicts.length,1,'two different payers are still asked about');
 const gone=clone(b);gone.trips[0].expenses=[];m=mergeData(b,gone,r);assert.equal(m.conflicts.length,0,'price removed here, stop renamed there');
}
// A form left open while the partner's edit of the same item arrives: only what was changed in the form is written.
{
 const {saveOver}=await import(await url('app/save-over.ts',{'./sync-merge':mergeURL}));
 const opened={id:'s',title:'大阪城',time:'10:00',end:'11:00',place:'大阪',note:'',lat:34.6,lng:135.5},sets=[['time','end'],['place','lat','lng']];
 const now={...opened,note:'YUMI 加嘅備註',time:'15:00',end:'16:00'};
 let s=saveOver(opened,{...opened,title:'大阪城公園',locked:false,booking:''},now,sets);
 assert.deepEqual(s,{...now,title:'大阪城公園'},'own title is saved, partner note and time stay, untouched empty fields add nothing');
 s=saveOver(opened,{...opened,end:'12:00'},now,sets);assert.deepEqual([s.time,s.end,s.note],['10:00','12:00','YUMI 加嘅備註'],'start and end belong together');
 assert.equal(saveOver(opened,{...opened,note:'我寫嘅'},now,sets).note,'我寫嘅','same field on both sides: the one that is saved now');
 const {lat,lng,...moved}={...opened,place:'奈良'};s=saveOver(opened,moved,now,sets);assert.equal(s.place,'奈良');assert.ok(!('lat' in s),'a new place drops the old position');
 assert.equal(saveOver(opened,{...opened,title:'留低'},{...now,deletedAt:'2026-12-22T00:00:00Z'},sets).deletedAt,undefined,'saved after a deletion elsewhere: it is wanted');
}
console.log('PASS: undo and open forms keep newer synced edits, automatic rows never ask a meaningless question.');
