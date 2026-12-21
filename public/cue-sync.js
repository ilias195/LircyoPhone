import {wordsOf} from './music.js';

const key=text=>String(text).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}']/gu,'').replace(/’/g,"'");
const tokens=text=>wordsOf(text).map(w=>key(w.text)).filter(Boolean);
const numberWords={one:1,two:2,three:3,four:4,five:5,six:6,een:1,twee:2,drie:3,vier:4,vijf:5,zes:6,'1':1,'2':2,'3':3,'4':4,'5':5,'6':6};

// Only an isolated opening sequence of consecutive counts, never numbers
// occurring in the middle of a lyric. The count text stays in the work song.
export function openingCountIds(rows){
 const ids=[],all=[];
 for(const row of rows.filter(r=>r.text.trim()).slice(0,4)){
  if(row.section&&row.section!=='Intro')break;
  const words=tokens(row.text);if(!words.length||words.some(w=>!numberWords[w]))break;
  const ns=words.map(w=>numberWords[w]);
  if(ns.some((n,i)=>n!==all.length+i+1))break;
  all.push(...ns);ids.push(row.id);if(all.length>=4)break;
 }
 return all.length>=3&&all.length<=6?new Set(ids):new Set();
}
// Old projects did not store an audio-content key. Only consider their
// archive a likely match when BOTH filename and full recording duration agree.
// A mismatching modern content key must never be overridden by a filename.
export function timelineMatch({beatKey,transcript,beatName,duration,sameFile=false}={}){
 if(!transcript)return 'none';
 if(beatKey&&transcript.sourceKey)return beatKey===transcript.sourceKey?'exact':'none';
 if(sameFile)return 'exact';
 const normalizeName=n=>String(n||'').trim().normalize('NFC').toLowerCase();
 const oldDuration=Math.max(0,...(transcript.fragments||[]).map(f=>Number(f.end)||0));
 if(!transcript.sourceKey&&transcript.complete===true&&normalizeName(beatName)&&normalizeName(beatName)===normalizeName(transcript.filename)&&Number.isFinite(duration)&&duration>0&&oldDuration>0&&Math.abs(duration-oldDuration)<=Math.max(.7,duration*.003))return 'legacy';
 return 'none';
}
// Build a timing-only index from archived model segments, independent of work
// lyric edits. Segment boundaries still win over interpolation. Untimed text
// is never promoted into a proven audio cue.
function archiveWords(fragments){
 const out=[];
 for(const f of fragments||[]){
  for(const s of f.segments||[]){
   if(s.timed===false||!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.end<=s.start)continue;
   if((f.segments||[]).length===1&&Number.isFinite(f.start)&&Number.isFinite(f.end)&&f.end-f.start>5&&Math.abs(s.start-f.start)<.015&&Math.abs(s.end-f.end)<.015)continue;
   const words=tokens(s.text);if(!words.length)continue;
   const span=s.end-s.start;
   words.forEach((word,i)=>out.push({word,start:s.start+span*i/words.length,end:s.start+span*(i+1)/words.length,uncertain:!!s.uncertain,approx:words.length>1,segmentStart:s.start,segmentEnd:s.end}));
  }
 }
 return out;
}
export function recoverCueRows(rows,fragments,{openingOnly=false,force=false}={}){
 const timeline=archiveWords(fragments);let cursor=0;
 const recovered=rows.map(row=>{
  const wanted=tokens(row.originalText||row.text);if(!wanted.length)return row;
  let found=-1,bestScore=Infinity;
  // Match exact normalized word sequence and keep chronological order,
  // using existing timestamps as a tie-breaker for repeated hooks.
  for(let i=cursor;i<=timeline.length-wanted.length;i++){
   if(timeline[i].word!==wanted[0]||!wanted.every((w,j)=>timeline[i+j].word===w))continue;
   const existing=Number.isFinite(row.start)?Math.abs(timeline[i].start-row.start):0;
   const score=existing*.1+(i-cursor)*.01;
   if(score<bestScore){found=i;bestScore=score;}
   if(i===cursor)break;
  }
  let matchedLength=wanted.length;
  // An opening re-listen may recognize a few different words. A unique
  // sequence of at least three leading words may recover the start only.
  if(found<0&&openingOnly&&wanted.length>=3){
   const prefix=wanted.slice(0,Math.min(5,wanted.length)),matches=[];
   for(let i=cursor;i<=timeline.length-prefix.length;i++)if(prefix.every((w,j)=>timeline[i+j].word===w))matches.push(i);
   if(matches.length===1){found=matches[0];matchedLength=prefix.length;}
  }
  if(found<0)return row;
  const first=timeline[found],last=timeline[found+matchedLength-1];cursor=found+matchedLength;
  if(row.timed===true&&!force)return row;
  const end=matchedLength===wanted.length?last.end:Math.max(last.end,last.segmentEnd);
  return {...row,start:first.start,end,timed:true,timingApproximate:first.approx||last.approx||matchedLength!==wanted.length,uncertain:first.uncertain||last.uncertain};
 });
 return recovered;
}
export function countInPlan(plan,countIds){
 if(!countIds.size)return plan;
 return {...plan,entries:plan.entries.map(e=>countIds.has(e.row.id)?{...e,countIn:true,cue:false}:e)};
}
// Apply a known first sung word to a provisional grid, leaving the spoken
// count-in at the front rather than shifting it into the vocal entrance.
export function startSingingAt(plan,countIds,firstBeat){
 const first=plan.entries.find(e=>!countIds.has(e.row.id));if(!first||!Number.isFinite(firstBeat))return countInPlan(plan,countIds);
 const delta=firstBeat-first.start;
 const entries=plan.entries.map(e=>countIds.has(e.row.id)?{...e,countIn:true,cue:false}:{...e,start:e.start+delta,end:e.end+delta});
 return {...plan,entries,end:plan.end+delta,first:firstBeat};
}
