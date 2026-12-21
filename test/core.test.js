import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRow,grammarIssues,applyIssues,localAlternative,suggestStructure,parseChord,chordShape,sanitizeChords,planRows,lineAtBeat,sheetText,projectImport,normalizeCloudReview,parsePastedLyrics,transcriptFragment,rowsFromTranscript,rawTranscriptText,directionReady,cleanDirection,coachTips,GENRES,mergeTranscriptRows,buildStructureDraft,songBlocks,songLyricsText} from '../public/music.js';
import {pcmToWav,splitNearSilence,detectTempo,tapBpm,beatPosition,normalizeCloudTranscript} from '../public/audio.js';
test('grammar matches exact words with an improvement and preserves intentional language',()=>{let text="i dont know why she don't love me";const issues=grammarIssues(text);assert.ok(issues.length>=3);assert.equal(applyIssues(text,issues),"I don't know why she doesn't love me");assert.equal(grammarIssues('Your beautiful eyes are all I need').length,0);assert.equal(grammarIssues('I was ill').length,0);assert.equal(localAlternative('I do not know').text,"I don't know");});
test('cloud corrections must match the exact original wording',()=>{const r=makeRow('I need you');const result=normalizeCloudReview([r],{lines:[{id:r.id,corrections:[{original:'I need they',replacement:'I need them',reason:'fake'},{original:'need',replacement:'want',reason:'possible'}],alternative:'I want you',section:'Chorus',sectionReason:'Hook'}]});assert.equal(result[r.id].issues.length,1);assert.equal(result[r.id].issues[0].original,'need');assert.equal(result[r.id].section.section,'Chorus');});
test('song sections favor repeated hooks and keep selected sections editable',()=>{const rows=['Oh tonight','I walk alone through city lights','I feel your voice','Stay with me tonight','Hold me close','I feel the cold again','Stay with me tonight','Hold me close'].map(x=>makeRow(x));let r=suggestStructure(rows);assert.equal(r[rows[3].id].section,'Chorus');assert.equal(r[rows[6].id].section,'Chorus');assert.equal(r[rows[2].id].section,'Pre-Chorus');assert.ok(r[rows[2].id].reason.length>10);const parsed=parsePastedLyrics('[Verse]\nHello\n[Chorus]\nCome back');assert.equal(parsed[1].section,'Chorus');});
test('chords validate and word positions survive a project round-trip',()=>{assert.deepEqual(parseChord('Am').notes,['A','C','E']);assert.deepEqual(parseChord('Cmaj7').pitches,[0,4,7,11]);assert.equal(parseChord('G/B').bass,'B');assert.equal(parseChord('not-a-chord'),null);assert.deepEqual(chordShape('Am'),['x',0,2,2,1,0]);const row=makeRow('Stay with me',{section:'Chorus',chords:[{word:0,name:'Am'},{word:2,name:'G'}]});const p=projectImport({title:'Song',rows:[row],bpm:90,meter:4});assert.equal(p.rows[0].chords[1].word,2);assert.match(sheetText(p),/\[Chorus\]/);assert.match(sheetText(p),/Am\s+G\nStay with me/);assert.equal(sanitizeChords([{word:3,name:'C'}],row.text).length,0);});
test('beat clock and assigned lines work in any meter',()=>{assert.deepEqual(beatPosition(0,120,4),{bar:1,beat:1,absolute:0,elapsed:0});let pos=beatPosition(2.5,120,4);assert.equal(pos.bar,2);assert.equal(pos.beat,2);assert.equal(beatPosition(.5,100,4,1).beat,0);const rows=planRows([makeRow('first'),makeRow('second')],2,4);assert.equal(rows[1].bar,3);assert.equal(lineAtBeat(rows,3,1,4).active.text,'second');assert.equal(tapBpm([0,500,1000,1500]),120);});
test('voice mono WAV always contains a valid PCM header and split chunks preserve all samples',()=>{const s=new Float32Array(16000*63);s[100]=.75;const chunks=splitNearSilence(s);assert.ok(chunks.length>=3);assert.equal(chunks.reduce((sum,c)=>sum+c.samples.length,0),s.length);assert.ok(chunks.every(c=>c.samples.length<=16000*28));const bytes=pcmToWav(s.subarray(0,1000));assert.equal(new TextDecoder().decode(bytes.subarray(0,4)),'RIFF');const dv=new DataView(bytes.buffer);assert.equal(dv.getUint32(24,true),16000);assert.equal(dv.getUint16(22,true),1);assert.equal(dv.getUint32(40,true),2000);const parts=normalizeCloudTranscript({segments:[{text:'hello',start:.3,end:.7,avg_logprob:-1}]},20,28);assert.equal(parts[0].start,20.3);assert.equal(parts[0].uncertain,true);});
test('tempo estimate recognizes a synthetic click pattern, or its half/double relationship',()=>{const s=new Float32Array(16000*16);for(let t=0;t<s.length;t+=8000){for(let j=0;j<320&&t+j<s.length;j++)s[t+j]=Math.sin(j*.5)*Math.exp(-j/100);}const result=detectTempo(s);assert.ok(result);assert.ok([60,120,240].some(x=>Math.abs(result.bpm-x)<3));});
test('HTML contains all statically referenced interface IDs',()=>{const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]));for(const match of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.has(match[1]),`Missing element ${match[1]}`);});

test('literal transcript preserves repeated words, section-like words and the entire model output separately from edits',()=>{
  const text='Verse\nI, I, I need you. Stay. Stay.';
  const chunks=[{text:'Verse',start:0,end:1},{text:'I, I, I need you. Stay. Stay.',start:1,end:8}];
  const rows=rowsFromTranscript(chunks,text,0,12);
  assert.deepEqual(rows.map(r=>r.text),['Verse','I, I, I need you.','Stay.','Stay.']);
  assert.ok(rows.every(r=>r.section===''&&r.originalText===r.text));
  rows[1].text='I want you';
  const raw={filename:'memo.m4a',complete:true,language:'en',fragments:[transcriptFragment(chunks,text,0,12)]};
  const p=projectImport({rows,transcript:raw,direction:{genre:'Pop',beat:'none',confirmed:true}});
  assert.equal(p.rows[1].originalText,'I, I, I need you.');
  assert.equal(rawTranscriptText(p.transcript),text);
  assert.equal(p.rows[1].text,'I want you');
  assert.equal(p.direction.confirmed,true);
  assert.equal(rowsFromTranscript([{text:'Hello'}],'Hello again.')[0].text,'Hello again.');
});
test('song direction must be confirmed before tips and supports all five requested genres',()=>{
  assert.deepEqual(GENRES,['R&B','Pop','Funky','Mix','EDM']);
  assert.equal(directionReady({genre:'Pop',beat:'none'}),false);
  assert.equal(directionReady({genre:'EDM',beat:'described',confirmed:true}),false);
  assert.deepEqual(coachTips({genre:'Pop',beat:'none'}),[]);
  for(const genre of GENRES){const d=cleanDirection({genre,beat:'none',confirmed:true,tempo:88});assert.equal(directionReady(d),true);assert.ok(coachTips(d).length>=2);}
  assert.notDeepEqual(coachTips({genre:'R&B',beat:'none',confirmed:true}),coachTips({genre:'EDM',beat:'none',confirmed:true}));
});
test('short first fragment enables earlier results without discarding any samples',()=>{
  const samples=new Float32Array(16000*62);const chunks=splitNearSilence(samples,16000,25,12);
  assert.ok(chunks[0].samples.length<=16000*12);
  assert.ok(chunks.every(c=>c.samples.length<=16000*25));
  assert.equal(chunks.reduce((sum,c)=>sum+c.samples.length,0),samples.length);
  for(let i=1;i<chunks.length;i++)assert.equal(chunks[i-1].end,chunks[i].start);
});

test('word-level recognition is joined into lyric phrases without losing or inventing words',()=>{
 const source=['I','dont','know','why','you','left.','Stay','with','me','tonight.'];
 const segments=source.map((text,i)=>({text,start:i*.35,end:i*.35+.3}));
 const raw=source.join(' ');const rows=rowsFromTranscript(segments,raw,0,4);
 assert.deepEqual(rows.map(r=>r.text),['I dont know why you left.','Stay with me tonight.']);
 assert.equal(rows.map(r=>r.text).join(' '),raw);
 assert.ok(grammarIssues(rows[0].text).length);
 const across=mergeTranscriptRows(rowsFromTranscript([{text:'I need',start:0,end:1}],'I need',0,1),rowsFromTranscript([{text:'you tonight.',start:1.1,end:3}],'you tonight.',1.1,3));
 assert.equal(across[0].text,'I need you tonight.');assert.equal(across[0].originalText,'I need you tonight.');
 const isolated=rowsFromTranscript([{text:'Why?',start:0,end:.5},{text:'I need you',start:2,end:4}],'Why? I need you');
 assert.deepEqual(isolated.map(r=>r.text),['Why?','I need you']);
 const long='I remember the rain on the windows and how you smiled when I told you I would always stay with you forever';
 const wrapped=rowsFromTranscript([],long);assert.equal(wrapped.map(r=>r.text).join(' '),long);assert.ok(wrapped.length>1);assert.ok(wrapped.every(r=>r.text.split(/\s+/).length>2));
});
test('structure proposal is a detached, editable, genre-coach draft preserving all source rows exactly once',()=>{
 const rows=['I wait at night','Take me home','Hey','A different feeling','Take me home','The end'].map(text=>makeRow(text,{originalText:text}));
 const sections=['Verse','Chorus','Intro','Bridge','Chorus','Outro'];const advice=Object.fromEntries(rows.map((row,i)=>[row.id,{section:sections[i],reason:'Sample reason'}]));
 const original=JSON.stringify(rows);const draft=buildStructureDraft(rows,advice);
 assert.deepEqual(draft.map(r=>r.section),['Intro','Verse','Chorus','Bridge','Chorus','Outro']);assert.equal(JSON.stringify(rows),original);
 assert.equal(new Set(draft.map(r=>r.id)).size,rows.length);assert.deepEqual([...draft.map(r=>r.text)].sort(),[...rows.map(r=>r.text)].sort());
 draft[0].text='Changed only in draft';assert.equal(rows[2].text,'Hey');
 assert.deepEqual(songBlocks(draft).map(b=>b.label),['Intro','Verse 1','Chorus','Bridge','Chorus','Outro']);
 const song=songLyricsText({title:'Our song',rows:draft});
 assert.match(song,/Our song\n\n\[Intro\]\nChanged only in draft\n\n\[Verse 1\]/);assert.equal((song.match(/Take me home/g)||[]).length,2);assert.ok(!song.includes('BPM'));
});
