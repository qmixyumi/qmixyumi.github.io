import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const moduleURL=code=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');
const load=async path=>import(moduleURL(await readFile(path,'utf8')));
const {demo,validData}=await load('app/model.ts');const questURL=moduleURL(await readFile('app/quest-model.ts','utf8'));const quest=await import(questURL);const {alive,tripsOnDate,visibleTrip,markDeleted,trashRows,localDate,todayDay}=await import(moduleURL((await readFile('app/travel-tools.ts','utf8')).replaceAll('./quest-model',questURL)));const {mergeData}=await load('app/sync-merge.ts');
const d=demo(),id=d.trips[0].id;d.trips[0].expenses=[{id:'e',title:'Lunch',amount:200,currency:'HKD',rate:1,payer:'QMI',people:['QMI'],status:'已付',category:'美食',date:'2026-11-20'}];d.trips[0].notes=[{id:'n',date:'2026-11-20',text:'Memory'}];d.trips[0].tickets=[{id:'t',type:'train',from:'A',to:'B',departure:'2026-11-20T10:00',arrival:'',departureZone:'',arrivalZone:'',number:'1',boarding:'',seat:'',cabin:'',currency:'HKD',fare:null,note:''}];
for(const kind of ['stops','expenses','notes','tickets','checks']){const x=d.trips[0][kind][0],count=d.trips[0][kind].length;markDeleted(d,kind,id,x.id,true);assert.equal(visibleTrip(d.trips[0])[kind].length,count-1);assert.ok(trashRows(d).some(r=>r.id===x.id));assert.ok(validData(d));markDeleted(d,kind,id,x.id,false);assert.equal(visibleTrip(d.trips[0])[kind].length,count)}
const base=structuredClone(d),removed=structuredClone(d),edited=structuredClone(d);markDeleted(removed,'stops',id,removed.trips[0].stops[0].id,true);edited.trips[0].stops[0].title='Other edit';assert.equal(mergeData(base,removed,edited).conflicts.length,1,'delete versus edit needs a choice');assert.equal(visibleTrip(mergeData(base,removed,base).data.trips[0]).stops.length,base.trips[0].stops.length-1);
markDeleted(d,'trips',id,id,true);assert.equal(alive(d.trips).length,0);assert.equal(trashRows(d).length,1);assert.ok(validData(d));markDeleted(d,'trips',id,id,false);assert.equal(alive(d.trips).length,1);
const instant=new Date('2026-11-20T00:30:00Z');assert.equal(localDate('America/Los_Angeles',instant),'2026-11-19');assert.equal(localDate('Asia/Tokyo',instant),'2026-11-20');assert.equal(todayDay(d.trips[0],'2026-11-22'),3);assert.equal(todayDay(d.trips[0],'2026-11-01'),1);assert.equal(todayDay(d.trips[0],'2026-12-01'),5);
d.trips[0].timezone='not/a-zone';assert.equal(validData(d),false);delete d.trips[0].timezone;
let source=(await readFile('app/photos.tsx','utf8')).split('export default function Photo')[0].replace(/^import .*$/gm,'').replace(/^export const PhotoContext=.*$/gm,'');
source=`export const blobs=new Map();let fail=false;export const setFailure=v=>fail=v;const readLocalFile=async id=>blobs.get(id);const storeBlob=async(id,blob)=>{if(fail)throw Error('storage full');blobs.set(id,blob)};const fileDigest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');\n`+source;
const {migratePhotos,hasInlinePhotos,blobs,setFailure}=await import(moduleURL(source));
const original=demo();original.trips[0].stops[0].photo='data:image/png;base64,aGVsbG8=';original.trips[0].notes=[{id:'photo-note',date:'2026-11-20',text:'photo',photo:original.trips[0].stops[0].photo}];
const migrated=await migratePhotos(original);assert.ok(hasInlinePhotos(original));assert.equal(hasInlinePhotos(migrated),false);assert.equal(migrated.photos.length,1);assert.equal(blobs.size,1);assert.ok(validData(migrated));assert.ok(migrated.trips[0].stops[0].photo.startsWith('photo:'));assert.equal(await blobs.values().next().value.text(),'hello');assert.deepEqual(await migratePhotos(migrated),migrated);assert.equal(original.photos,undefined,'migration must not mutate original');
setFailure(true);await assert.rejects(migratePhotos(original),/storage full/);assert.ok(hasInlinePhotos(original));setFailure(false);
const missing=structuredClone(migrated);missing.photos=[];assert.equal(validData(missing),false);
const prose=demo();prose.trips[0].stops[0].note='data:image/ mentioned in prose';assert.equal(hasInlinePhotos(prose),false);
console.log('PASS: recoverable deletion for all six record types, delete/edit conflict, timezone boundaries, deterministic photo migration, deduplication, failure preservation and reference validation.');

// Calendar regression: overlapping live/deleted trips, deleted-only dates and restoration.
const calendarData=demo();const kyoto=calendarData.trips[0];
calendarData.trips.push({...structuredClone(kyoto),id:'test-calendar',name:'Test',start:'2026-11-16',end:'2026-11-20'}, {...structuredClone(kyoto),id:'changsha-calendar',name:'長沙',start:'2026-11-21',end:'2026-11-23'});
const names=date=>tripsOnDate(calendarData.trips,date).map(t=>t.name);
assert.equal(names('2026-11-20').length,2);
markDeleted(calendarData,'trips',kyoto.id,kyoto.id,true);
markDeleted(calendarData,'trips','test-calendar','test-calendar',true);
const beforeRead=structuredClone(calendarData);
assert.deepEqual(names('2026-11-16'),[],'deleted-only day has no highlight or day links');
assert.deepEqual(names('2026-11-20'),[]);
assert.deepEqual(names('2026-11-21'),['長沙']);
assert.deepEqual(names('2026-11-23'),['長沙'],'end date remains inclusive');
assert.deepEqual(names('2026-11-24'),[]);
assert.deepEqual(calendarData,beforeRead,'calendar query must not remove stored trips');
assert.equal(trashRows(calendarData).filter(r=>r.kind==='trips').length,2);
markDeleted(calendarData,'trips',kyoto.id,kyoto.id,false);
assert.ok(names('2026-11-20').includes(kyoto.name),'restored trip returns to calendar');
assert.equal(names('2026-11-21').length,2,'overlapping active trips remain visible');
assert.deepEqual(tripsOnDate([], '2026-11-21'),[]);
console.log('PASS: calendar hides recycled trips, keeps active overlaps and restores trips without data loss.');

// A deleted rating waits in the recycle bin like everything else, and comes back with its scores.
{
 const d=demo(),q=d.quest=quest.emptyQuest();q.folders.push({id:'f',name:'京都',kind:'hotel'});
 const hotel={...quest.newQuestEntry('hotel','f'),id:'h1',name:'町家',scores:{location:9}},other={...quest.newQuestEntry('food'),id:'f1',name:'拉麵'};q.entries.push(hotel,other);
 assert.ok(validData(d));const before=structuredClone(d);
 markDeleted(d,'quest','quest','h1',true);
 assert.deepEqual(q.entries.map(e=>e.id),['f1'],'gone from the ratings');assert.ok(validData(d));
 const row=trashRows(d).find(r=>r.id==='h1');assert.equal(row.kind,'quest');assert.equal(row.title,'町家');assert.ok(row.at);
 // Deleted here while the partner edits another rating there: both changes survive, nothing to choose.
 const partner=structuredClone(before);partner.quest.entries[1].name='豚骨拉麵';
 const merged=mergeData(before,d,partner);assert.equal(merged.conflicts.length,0);assert.deepEqual(merged.data.quest.entries.map(e=>e.name),['豚骨拉麵']);assert.equal(trashRows(merged.data).filter(r=>r.kind==='quest').length,1);
 q.folders=[];markDeleted(d,'quest','quest','h1',false);
 const back=q.entries.find(e=>e.id==='h1');assert.equal(back.scores.location,9);assert.equal(back.folder,'','its folder is gone, so it is 未分類');assert.ok(!('deletedAt' in back));
 assert.equal(trashRows(d).filter(r=>r.kind==='quest').length,0);assert.ok(validData(d));
 q.trash=[{...other,scores:{taste:99},deletedAt:'2026-12-22T00:00:00.000Z'}];assert.equal(validData(d),false,'a damaged bin is refused like other damaged data');
 console.log('PASS: deleted ratings go to the recycle bin, sync and come back.');
}
