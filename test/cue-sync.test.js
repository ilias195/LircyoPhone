import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeRow} from '../public/music.js';
import {openingCountIds,timelineMatch,recoverCueRows,countInPlan,startSingingAt} from '../public/cue-sync.js';
import {timedRehearsalPlan,rehearsalPlan,cueState,rehearsalPosition} from '../public/practice.js';
import {splitNearSilence} from '../public/audio.js';

const row=(text,start,end,extra={})=>makeRow(text,{start,end,timed:true,...extra});
test('spoken opening count, musical break, then sung line are three distinct cue states',()=>{
 const rows=[row('One, two, three, four!',0,2),row('Here I am',8,10),row('Stay a little longer',10,12)];
 const countIds=openingCountIds(rows);assert.deepEqual([...countIds],[rows[0].id]);
 const p=countInPlan(timedRehearsalPlan(rows,{bpm:120,countIds}),countIds);
 assert.equal(cueState(p,2).kind,'count-in');assert.equal(rehearsalPosition(p,2).index,-1);
 assert.equal(cueState(p,6).kind,'intro');assert.equal(cueState(p,15.9).kind,'intro');
 assert.equal(cueState(p,16).kind,'sing');assert.equal(rehearsalPosition(p,16).index,1);
 assert.equal(p.entries[0].row.text,rows[0].text);
});
test('numbers in real lyric lines are not treated as an opening count-in',()=>{
 assert.equal(openingCountIds([makeRow('One two three four times I called you')]).size,0);
 assert.equal(openingCountIds([makeRow('Come here'),makeRow('One two three four')]).size,0);
 assert.equal(openingCountIds([makeRow('One two three four',{section:'Chorus'})]).size,0);
});
test('missing timing stops premature automatic singing after the count without dropping lyrics',()=>{
 const rows=[makeRow('One, two, three, four!'),makeRow('First lyric')];
 const ids=openingCountIds(rows),plan={...countInPlan(rehearsalPlan(rows),ids),waitForTiming:true};
 assert.equal(cueState(plan,2).kind,'count-in');assert.equal(cueState(plan,5).kind,'timing-needed');assert.equal(rehearsalPosition(plan,5).index,-1);
 const manual=startSingingAt(rehearsalPlan(rows),ids,12);
 assert.equal(cueState(manual,5).kind,'intro');assert.equal(cueState(manual,12).kind,'sing');assert.equal(manual.entries.length,2);
});
test('manual vocal override shifts actual lyric but not count-in time',()=>{
 const rows=[row('One two three four',0,2),row('First line',5,7),row('Next',9,11)];
 const ids=openingCountIds(rows),plan=countInPlan(timedRehearsalPlan(rows,{bpm:120,introOverride:8,countIds:ids}),ids);
 assert.equal(plan.entries[0].start,0);
 assert.equal(plan.entries[1].start,16);assert.equal(cueState(plan,10).kind,'intro');
});
test('same audio content key takes priority; old archive only links by matching full name and duration',()=>{
 const t={filename:'my song.mp3',complete:true,fragments:[{start:0,end:12},{start:12,end:213}]};
 assert.equal(timelineMatch({beatName:'MY SONG.mp3',duration:213.2,transcript:t}),'legacy');
 assert.equal(timelineMatch({beatName:'my song.mp3',duration:185,transcript:t}),'none');
 assert.equal(timelineMatch({beatName:'different song.mp3',duration:213,transcript:t}),'none');
 assert.equal(timelineMatch({beatKey:'aaa',beatName:'different song.mp3',duration:213,transcript:{...t,sourceKey:'aaa'}}),'exact');
 assert.equal(timelineMatch({beatKey:'bbb',beatName:'my song.mp3',duration:213,transcript:{...t,sourceKey:'aaa'}}),'none');
});
test('legacy lyric time metadata is recovered from raw archive without rewriting edited text',()=>{
 const rows=[makeRow('One two three four',{originalText:'One two three four'}),makeRow('Here I stay',{originalText:'Here I am'})];
 const original=JSON.stringify(rows);
 const archive=[{start:0,end:12,segments:[{text:'One two three four',start:0,end:2},{text:'Here I am',start:8,end:10}]}];
 const recovered=recoverCueRows(rows,archive);
 assert.equal(JSON.stringify(rows),original);assert.equal(recovered[1].text,'Here I stay');assert.equal(recovered[1].timed,true);assert.equal(recovered[1].start,8);assert.equal(recovered[1].end,10);
 const ids=openingCountIds(rows),plan=countInPlan(timedRehearsalPlan(recovered,{bpm:120,countIds:ids}),ids);
 assert.equal(cueState(plan,6).kind,'intro');assert.equal(cueState(plan,16).kind,'sing');
});
test('a chunk-sized fallback timestamp is not treated as proven audio timing',()=>{
 const rows=[makeRow('First lyric')];
 const recovered=recoverCueRows(rows,[{start:0,end:12,segments:[{text:'First lyric',start:0,end:12}]}]);
 assert.equal(recovered[0],rows[0]);
});
test('new mixed song opening uses short recognition windows without losing or duplicating audio',()=>{
 const sr=16000,s=new Float32Array(sr*65);
 const chunks=splitNearSilence(s,sr,25,8,24);
 assert.ok(chunks.filter(c=>c.start<24).every(c=>c.end-c.start<=8.00001));
 assert.equal(chunks.reduce((n,c)=>n+c.samples.length,0),s.length);
 for(let i=1;i<chunks.length;i++)assert.equal(chunks[i-1].end,chunks[i].start);
});
test('intro synchronization is stored only as validated timing data for an exact media key',async()=>{
 const {projectImport}=await import('../public/music.js');
 const row=makeRow('First line');
 const result=projectImport({rows:[row],practiceSync:{audioKey:'a'.repeat(64),introStart:8.25,cues:[{id:row.id,originalText:row.text,start:8.25,end:10.1}]}});
 assert.equal(result.practiceSync.introStart,8.25);
 assert.equal(result.practiceSync.cues[0].start,8.25);
 assert.equal(projectImport({rows:[],practiceSync:{audioKey:'invalid'}}).practiceSync,null);
});
