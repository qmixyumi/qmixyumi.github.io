import type {Data} from './model';
import {mergeData} from './sync-merge';
/** One step back: `before` and `after` are the data around the change that is undone, `now` is the data as it stands.
 * Only that change is taken back. Anything that arrived since then, such as the partner's synced edits, stays,
 * and where the same field was changed again later the newer value wins (`kept`). */
export function undoChange(before:Data,after:Data,now:Data):{data:Data;kept:boolean}{
 const {data,conflicts}=mergeData(after,now,before);
 return {data,kept:conflicts.length>0};
}
