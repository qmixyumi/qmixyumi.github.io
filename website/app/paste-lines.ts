/** Reads the 「HH:MM | 名稱 | 地點」 lines typed in 資料管理. A line it cannot use comes back with the reason, so nothing vanishes without a word. */
export type PasteRow={time:string;title:string;place:string;note:string};
export type PasteSkip={line:string;reason:string};
export function readPaste(text:string):{rows:PasteRow[];skipped:PasteSkip[]}{
 const rows:PasteRow[]=[],skipped:PasteSkip[]=[];
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();if(!line)continue;
  // Chinese keyboards type ｜ and ：, and 9:00 is as clear as 09:00.
  const [clock,title='',place='',...more]=line.replace(/｜/g,'|').split('|').map(x=>x.trim());
  const m=/^(\d{1,2})[:：](\d{2})$/.exec(clock);
  const reason=!line.includes('|')&&!line.includes('｜')?'欠「|」分隔':!m?'開頭要係時間，例如 09:00':Number(m[1])>23||Number(m[2])>59?'冇呢個時間':!title?'未有名稱':'';
  if(reason||!m)skipped.push({line,reason});
  else rows.push({time:m[1].padStart(2,'0')+':'+m[2],title:title.slice(0,120),place,note:more.filter(Boolean).join(' | ')});
 }
 return {rows,skipped};
}
