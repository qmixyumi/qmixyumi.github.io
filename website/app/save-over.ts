import {same} from './sync-merge';
/** Nothing filled in: a field that is missing, empty or switched off, or that only has such parts. */
const blank=(v:unknown):boolean=>v===undefined||v===null||v===''||v===false||(typeof v==='object'&&Object.values(v).every(blank));
/** Saving a form that was open for a while. `opened` is the item as the form showed it, `filled` is what the form holds now and
 * `now` is the item as it stands. Only what was changed in the form is written, so an edit that synced in meanwhile stays.
 * `sets` are fields that belong together, such as start and end time: changing one of them takes over all of them. */
export function saveOver<T extends object>(opened:T,filled:T,now:T,sets:(keyof T)[][]=[]):T{
 const out:T&{deletedAt?:string}={...now},keys=[...new Set([...Object.keys(opened),...Object.keys(filled)])] as (keyof T)[];
 const grouped=new Set(sets.flat());
 for(const set of [...sets,...keys.filter(k=>!grouped.has(k)).map(k=>[k])]){
  if(set.every(k=>same(opened[k],filled[k])||blank(opened[k])&&blank(filled[k])))continue;
  for(const k of set)if(filled[k]===undefined)delete out[k];else out[k]=filled[k];
 }
 // It was saved just now, so it is wanted, also when it was deleted on the other side in the meantime.
 delete out.deletedAt;
 return out;
}
