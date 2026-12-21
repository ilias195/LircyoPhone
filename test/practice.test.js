import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeRow} from '../public/music.js';
import {rehearsalPlan,rehearsalPosition,tempoAdvice,playbackRate,practiceClock} from '../public/practice.js';
test('unassigned lyrics are immediately playable in song order; longer phrases get more beats',()=>{
 const rows=[makeRow('Hey',{section:'Intro'}),makeRow('I keep thinking about the days when we were together and never had to say goodbye',{section:'Verse'}),makeRow('Stay with me',{section:'Chorus'})];
 const original=JSON.stringify(rows),plan=rehearsalPlan(rows);
 assert.equal(JSON.stringify(rows),original);
 assert.equal(plan.entries.length,3);assert.equal(plan.entries[0].start,0);
 assert.ok(plan.entries[1].end-plan.entries[1].start>4);
 assert.deepEqual(plan.entries.map(e=>e.row.id),rows.map(r=>r.id));
 assert.equal(rehearsalPosition(plan,5).index,1);
 assert.equal(rehearsalPosition(plan,plan.end).index,3);
 assert.equal(rehearsalPosition(plan,-.1).index,-1);
});
test('automatic beat fitting keeps every lyric row even with short audio',()=>{
 const rows=Array.from({length:8},(_,i)=>makeRow('This is my lyric '+i));
 const plan=rehearsalPlan(rows,{availableBeats:12});
 assert.equal(plan.end,12);assert.equal(plan.entries.length,8);assert.ok(plan.entries.every(e=>e.end>e.start));
 assert.equal(plan.overflow,false);assert.equal(rehearsalPlan(rows,{availableBeats:3}).overflow,true);
 for(let i=1;i<plan.entries.length;i++)assert.equal(plan.entries[i-1].end,plan.entries[i].start);
});
test('manual timings remain intact and incompatible anchors produce a non-destructive fallback',()=>{
 const rows=[makeRow('First',{bar:2,beat:1}),makeRow('Second',{bar:4,beat:3}),makeRow('Third')];
 const plan=rehearsalPlan(rows);
 assert.equal(plan.entries[0].start,4);assert.equal(plan.entries[1].start,14);assert.equal(plan.entries[2].start,18);
 const reversed=rehearsalPlan([rows[1],rows[0],rows[2]]);
 assert.equal(reversed.conflict,true);assert.deepEqual(reversed.entries.map(e=>e.row.id),[rows[1].id,rows[0].id,rows[2].id]);assert.equal(rows[0].bar,2);
});
test('the highlighted word advances with the original beat position, including repeated words',()=>{
 const plan=rehearsalPlan([makeRow('I I need you')]);
 assert.equal(rehearsalPosition(plan,0).word,0);
 assert.equal(rehearsalPosition(plan,1).word,1);
 assert.equal(rehearsalPosition(plan,3.8).word,3);
});
test('changing playback speed retains position: a tempo slowdown only changes future elapsed media time',()=>{
 const rate=playbackRate(78,104);assert.equal(rate,.75);
 const before=practiceClock(0,0,8000,1);
 assert.equal(practiceClock(before,8000,8000,rate),before);
 assert.equal(practiceClock(before,8000,9000,rate),8.75);
 assert.equal(playbackRate(15,100),.5);assert.equal(playbackRate(400,100),2);
});
test('rhythm advice distinguishes a measured tempo from genre and metric suggestions',()=>{
 const r=tempoAdvice({genre:'Funky',estimate:{bpm:103.4},description:'dance groove'});
 assert.equal(r.bpm,103.4);assert.equal(r.meter,4);assert.match(r.bpmReason,/aanslagen/);assert.match(r.meterReason,/niet betrouwbaar/);
 assert.equal(tempoAdvice({genre:'EDM'}).bpm,124);
 assert.equal(tempoAdvice({genre:'R&B',description:'slow ballad 6/8'}).meter,6);
 assert.equal(tempoAdvice({genre:'Pop',description:'wals'}).meter,3);
});
