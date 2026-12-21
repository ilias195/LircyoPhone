import {clamp, wordsOf} from './music.js';

// All times in this module are beats in the ORIGINAL media timeline.
export const meterLabel=m=>m===6?'6/8 (6 pulsen)':m===3?'3/4':'4/4';
export function tempoAdvice({genre='',description='',mood='',estimate=null,knownBpm=null}={}){
 const style=({ 'R&B':[85,'ruimte voor lange noten en R&B-frasering'],Pop:[105,'een goed herkenbare poppuls en ruimte voor een hook'],Funky:[110,'een dansbare groove en duidelijke syncopen'],Mix:[100,'een flexibel startpunt tussen pop en R&B'],EDM:[124,'een regelmatige dancepuls en opbouw naar de drop']})[genre]||[95,'een rustig, veelzijdig tempo om je melodie te oefenen'];
 const context=description.toLowerCase(), feeling=mood.toLowerCase();
 const slow=/rustig|ballad|slow|mellow|melancho|acoustic|akoestisch/.test(context+' '+feeling);
 const bpm=estimate?.bpm||knownBpm||(slow?Math.max(65,style[0]-15):style[0]);
 const describedMeter=/\b6\s*[\/-]\s*8\b|zesachtste|two groups of three/.test(context)?6:/\b3\s*[\/-]\s*4\b|wals|waltz/.test(context)?3:4;
 const audioMeter=[3,4,6].includes(estimate?.meter)&&estimate.meterDetected;
 const meter=audioMeter?estimate.meter:describedMeter;
 const bpmReason=estimate?'De regelmatige aanslagen in je beat wijzen op dit tempo.'+(estimate.tempoUncertain?' Half/dubbel tempo of een onregelmatige puls is mogelijk.':' Het gevonden tempo is automatisch ingesteld.'):knownBpm?'Dit is het BPM dat je bij je songrichting opgaf. Controleer of het past bij je melodie.':`Startpunt voor ${genre||'je song'}: ${style[1]}. ${slow?'Een wat rustiger tempo geeft je meer ademruimte.':''}`;
 let meterReason;
 if(audioMeter)meterReason=meter===6?'Een terugkerende accentgroep van zes pulsen wijst op 6/8 (twee groepen van drie). BPM telt hier alle zes achtsten.':`Terugkerende accenten om de ${meter} tellen wijzen op ${meter}/4.`;
 else{
  meterReason=meter===6?'Je beatbeschrijving noemt een zesdelige maat. Tel twee groepen van drie pulsen.':meter===3?'Je beatbeschrijving wijst op een walsmaat. Tel één-twee-drie.':`Vier tellen per maat zijn een praktisch startpunt voor ${genre||'populaire muziek'}: tel 1-2-3-4 en voel de eerste tel.`;
  meterReason+=estimate?' De maat kon niet betrouwbaar uit de audio worden herkend; dit is een voorlopige instelling.':' De maatsoort is een suggestie, niet gemeten uit de audio.';
 }
 return {bpm:Math.round(clamp(Number(bpm)||95,40,240)*100)/100,meter,bpmReason,meterReason};
}
// A new beat always receives a complete starting grid, not the previous beat's BPM or offset.
export function initialBeatGrid(estimate,fallback){
 return {bpm:estimate?.bpm||fallback.bpm,meter:estimate?.meterDetected?estimate.meter:fallback.meter,downbeat:Number.isFinite(estimate?.downbeat)?Math.max(0,estimate.downbeat):0,speed:1,provisional:!estimate||!!estimate.tempoUncertain||!estimate.meterDetected};
}
export function lineBeats(row,meter,barsPerLine=0){
 if(barsPerLine>0)return meter*barsPerLine;
 const n=wordsOf(row.text).length;
 return meter*clamp(Math.ceil(n/(meter*2)),1,4);
}
export function rehearsalPlan(rows,{meter=4,barsPerLine=0,availableBeats=Infinity}={}){
 const lyrics=rows.filter(r=>r.text.trim());const lengths=lyrics.map(r=>lineBeats(r,meter,barsPerLine));let cursor=0,conflict=false;
 const manual=lyrics.map(r=>Number.isFinite(r.bar)&&r.bar>=1?(r.bar-1)*meter+clamp(r.beat||1,1,meter)-1:null);
 const hasManual=manual.some(x=>x!==null);
 let entries=lyrics.map((row,i)=>{
  const anchor=manual[i];if(anchor!==null&&anchor<cursor)conflict=true;
  const start=anchor!==null?anchor:cursor;
  // A manually set next start can shorten the current phrase.
  const next=manual[i+1];let end=start+lengths[i];if(next!==null&&next!==undefined&&next>start)end=next;
  cursor=end;
  return {row,start,end};
 });
 if(!hasManual||conflict){
  const total=lengths.reduce((a,b)=>a+b,0);
  // Fit to a short beat when possible, while every line gets at least one pulse.
  let remaining=Math.max(lyrics.length,Math.floor(availableBeats+1e-6));const fit=Number.isFinite(remaining)&&remaining<total;
  cursor=0;let weight=total;
  entries=lyrics.map((row,i)=>{const left=lyrics.length-i-1;const len=fit?clamp(Math.round(remaining*lengths[i]/weight),1,remaining-left):lengths[i];const start=cursor;cursor+=len;remaining-=len;weight-=lengths[i];return {row,start,end:cursor};});
 }
 const end=entries.at(-1)?.end||0;
 return {entries,end,conflict,automatic:!hasManual||conflict||manual.some(x=>x===null),overflow:Number.isFinite(availableBeats)&&end>availableBeats+1e-6};
}
export function rehearsalPosition(plan,beat){
 const entries=plan.entries;
 if(beat<0)return {index:-1,progress:0,word:-1};
 const index=entries.findIndex(e=>beat>=e.start&&beat<e.end);
 if(index<0)return {index:beat>=plan.end?entries.length:-1,progress:0,word:-1};
 const e=entries[index],progress=clamp((beat-e.start)/(e.end-e.start),0,.999999);
 return {index,progress,word:Math.min(wordsOf(e.row.text).length-1,Math.floor(progress*wordsOf(e.row.text).length))};
}
export function playbackRate(target,base){return clamp(Number(target)/base||1,.5,2);}
export function practiceClock(anchorMedia,anchorWall,wall,rate){return anchorMedia+Math.max(0,wall-anchorWall)/1000*rate;}
