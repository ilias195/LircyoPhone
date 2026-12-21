import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeRow,rowsFromTranscript,projectImport,rawTranscriptText,transcriptFragment} from '../public/music.js';
import {timedRehearsalPlan,rehearsalPlan,shiftRehearsalPlan,cueState,rehearsalPosition} from '../public/practice.js';
import {normalizeCloudTranscript,audioFileKey} from '../public/audio.js';
import {stereoFocus} from '../public/vocal-focus.js';
const row=(text,start,end,extra={})=>makeRow(text,{start,end,timed:true,...extra});
test('a timed song waits through an eight-second instrumental intro and a later gap',()=>{
 const rows=[row('First line',8,10),row('Next line',10,12),row('After the break',16,18)];
 const plan=timedRehearsalPlan(rows,{bpm:120,downbeat:0,duration:22});
 assert.deepEqual(cueState(plan,0),{kind:'intro',index:0,secondsUntil:16});
 assert.equal(rehearsalPosition(plan,15.9).index,-1);assert.equal(cueState(plan,16).kind,'sing');
 assert.equal(cueState(plan,26).kind,'instrumental');assert.equal(rehearsalPosition(plan,26).index,-1);
 assert.equal(cueState(plan,32).index,2);assert.equal(cueState(plan,37).kind,'outro');
 assert.deepEqual(plan.entries.map(e=>e.row.text),rows.map(r=>r.text));
});
test('pickups before the instrumental grid downbeat remain synced and custom intro offset shifts all cues',()=>{
 const rows=[row('Early pickup',.5,1.3),row('Second',2,3)];const plan=timedRehearsalPlan(rows,{bpm:120,downbeat:1});
 assert.equal(cueState(plan,-1).kind,'sing');assert.equal(rehearsalPosition(plan,-.9).index,0);
 const moved=timedRehearsalPlan(rows,{bpm:120,downbeat:1,introOverride:5});assert.equal(moved.entries[0].start,8);assert.equal(moved.entries[1].start,11);
 const grid=shiftRehearsalPlan(rehearsalPlan(rows),8);assert.equal(cueState(grid,0).kind,'intro');assert.equal(grid.entries[0].start,8);
});
test('uncertain early recognition and unknown-time rows are retained but not automatically sung',()=>{
 const rows=[row('Possible noise',1,2,{uncertain:true}),row('Reliable singing',9,11),makeRow('New manual line'),row('Final line',14,16)];
 const p=timedRehearsalPlan(rows,{bpm:120});
 assert.equal(p.entries.length,4);assert.equal(p.entries[0].cue,false);assert.equal(p.entries[2].cue,false);
 assert.equal(cueState(p,2).kind,'intro');assert.equal(cueState(p,18).index,1);assert.equal(cueState(p,25).kind,'instrumental');
 assert.equal(timedRehearsalPlan([rows[3],rows[1]],{bpm:120}),null);
});
test('phrase grouping retains real segment timestamps, separate phrases never share one full interval',()=>{
 const raw='First phrase. Second phrase.\nAfter the solo';
 const parts=[{text:' First phrase. Second phrase.',start:8,end:12},{text:'After the solo',start:16,end:18}];
 const rows=rowsFromTranscript(parts,raw,0,20);
 assert.deepEqual(rows.map(r=>r.text),['First phrase.','Second phrase.','After the solo']);
 assert.deepEqual(rows.map(r=>[r.start,r.end]),[[8,10],[10,12],[16,18]]);
 assert.equal(rows[0].timed,true);assert.equal(rows[0].timingApproximate,true);
 const restored=projectImport({rows,transcript:{filename:'original.wav',sourceKey:'a'.repeat(64),sourceKind:'song',fragments:[transcriptFragment(parts,raw,0,20)]}});
 assert.equal(restored.transcript.sourceKey,'a'.repeat(64));assert.equal(rawTranscriptText(restored.transcript),raw);assert.equal(restored.rows[1].timed,true);
});
test('missing model timestamps are not misrepresented as true lyric times',()=>{
 const result=normalizeCloudTranscript({text:'Maybe words'},12,25);
 assert.equal(result[0].timed,false);assert.equal(result[0].uncertain,true);
 const rows=rowsFromTranscript(result,'Maybe words',12,37);assert.equal(rows[0].timed,false);assert.equal(timedRehearsalPlan(rows),null);
});
test('local stereo focus keeps centred input, reduces wide components and preserves duration',()=>{
 const n=16000,l=new Float32Array(n),r=new Float32Array(n);
 for(let i=0;i<n;i++){const voice=.1*Math.sin(i*.22),wide=.2*Math.sin(i*.5);l[i]=voice+wide;r[i]=voice-wide;}
 const before=l.slice(),focus=stereoFocus(l,r),wideOnly=stereoFocus(l.map((_,i)=>Math.sin(i*.5)),r.map((_,i)=>-Math.sin(i*.5)));
 assert.equal(focus.length,n);assert.ok(focus.some(v=>Math.abs(v)>.05));assert.ok(wideOnly.every(v=>Math.abs(v)<.00001));assert.deepEqual(l,before);
});
test('local audio identity matches same file bytes and distinguishes changed audio',async()=>{
 const a=new Blob([new Uint8Array([1,2,3,4])]),b=new Blob([new Uint8Array([1,2,3,4])]),c=new Blob([new Uint8Array([1,2,3,5])]);
 const key=await audioFileKey(a);assert.ok(key);assert.equal(key,await audioFileKey(b));assert.notEqual(key,await audioFileKey(c));
});
test('subtitle timestamps can recover a delayed vocal cue when segments lack times',()=>{
 const res=normalizeCloudTranscript({text:'A lyric',segments:[],vtt:'WEBVTT\n\n1\n00:08.500 --> 00:10.000\nA lyric\n'},0,15);
 assert.equal(res[0].start,8.5);assert.equal(res[0].timed,true);
 const plan=timedRehearsalPlan(rowsFromTranscript(res,'A lyric',0,15),{bpm:120});
 assert.equal(cueState(plan,16).kind,'intro');assert.equal(cueState(plan,17).kind,'sing');
});
