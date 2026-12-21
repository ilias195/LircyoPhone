import {test} from 'node:test';
import assert from 'node:assert/strict';
import {analyzeRhythm} from '../public/rhythm.js';
import {tempoAdvice,initialBeatGrid} from '../public/practice.js';
import {beatPosition} from '../public/audio.js';
function makeBeat(bpm,accents,{offset=.173,count=90,drums=false,subdivision=false}={}){
 const rate=16000,period=60/bpm;
 const samples=new Float32Array(Math.ceil((count*period+offset+.15)*rate));let state=21;
 const noise=()=>{state=(state*1664525+1013904223)>>>0;return state/2**32*2-1;};
 function hit(t,f,amp,decay=130){const start=Math.round(t*rate);for(let j=0;j<800&&start+j<samples.length;j++)samples[start+j]+=(f?Math.sin(j*f*2*Math.PI/rate):noise())*amp*Math.exp(-j/decay);}
 for(let i=0;i<count;i++){
  const t=offset+i*period;
  if(drums){hit(t,0,.045,48);hit(t+period*.5,0,.055,48);if(i%4===0)hit(t,70,.85,220);else if(i%4===2)hit(t,80,.53,160);else hit(t,1800,.3,100);if(i%4===1)hit(t+period*.75,80,.18,120);}
  else hit(t,115,accents[i%accents.length]);
  if(subdivision)hit(t+period*.5,0,.035,50);
 }
 return samples;
}
for(const config of [
 {bpm:103.4,accents:[1,.27,.65,.27],meter:4,offset:.173},
 {bpm:137,accents:[1,.34,.34],meter:3,offset:.21},
 {bpm:174,accents:[1,.24,.25,.58,.24,.25],meter:6,offset:.12},
 {bpm:86,accents:[1,.25,.5,.25],meter:4,offset:.52}
]){
 test(`automatically detects ${config.bpm} BPM, ${config.meter} pulses and delayed downbeat`,()=>{
  const result=analyzeRhythm(makeBeat(config.bpm,config.accents,{offset:config.offset,count:144}));
  assert.ok(result);assert.ok(Math.abs(result.bpm-config.bpm)<.15,JSON.stringify(result));assert.equal(result.meter,config.meter);assert.equal(result.meterDetected,true);
  assert.ok(Math.abs(result.downbeat-config.offset)<.035,JSON.stringify(result));
  // Enough precision to stay on the original pulse over 24 bars.
  const realEnd=config.offset+24*config.meter*60/config.bpm;
  const foundEnd=result.downbeat+24*config.meter*60/result.bpm;
  assert.ok(Math.abs(realEnd-foundEnd)<.065);
 });
}
test('drums with eighth-note hi-hats do not force a double-tempo grid',()=>{
 const result=analyzeRhythm(makeBeat(75,[],{offset:.378,count:120,drums:true}));
 assert.ok(result);assert.ok(Math.abs(result.bpm-75)<.15,JSON.stringify(result));assert.equal(result.meter,4);
 assert.ok(Math.abs(result.downbeat-.378)<.04,JSON.stringify(result));
});
test('unaccented metronome has an identifiable tempo but no proven meter',()=>{
 const result=analyzeRhythm(makeBeat(120,[1],{offset:0,count:80}));
 assert.ok(result);assert.ok(Math.abs(result.bpm-120)<.1);assert.equal(result.meterDetected,false);assert.equal(result.meter,4);assert.ok(result.downbeat<.04);
 assert.equal(analyzeRhythm(new Float32Array(16000*15)),null);
});
test('new beat always uses its detected base BPM, meter, offset and 100 percent speed; ambiguous results are labeled',()=>{
 const estimate={bpm:103.4,meter:3,meterDetected:true,downbeat:.147,tempoUncertain:false};
 const advice=tempoAdvice({genre:'Funky',description:'4/4',estimate});
 const grid=initialBeatGrid(estimate,advice);
 assert.deepEqual(grid,{bpm:103.4,meter:3,downbeat:.147,speed:1,provisional:false});
 assert.match(advice.meterReason,/Terugkerende accenten/);
 assert.equal(beatPosition(grid.downbeat,grid.bpm,grid.meter,grid.downbeat).beat,1);
 const unknown=initialBeatGrid(null,tempoAdvice({genre:'R&B'}));
 assert.equal(unknown.provisional,true);assert.equal(unknown.downbeat,0);
 const unclear={bpm:110,downbeat:.3,meter:4,meterDetected:false,tempoUncertain:false};
 const fallback=initialBeatGrid(unclear,tempoAdvice({estimate:unclear,description:'wals'}));assert.equal(fallback.meter,3);assert.equal(fallback.provisional,true);
});
