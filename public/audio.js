import {clamp} from './music.js';
import {stereoFocus} from './vocal-focus.js';
export const SAMPLE_RATE=16000;
export const formatTime=s=>Number.isFinite(s)?`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`:'--:--';
export async function decodeAudio(file,limitSeconds=1200,{vocalFocus=false}={}){
 const Context=globalThis.AudioContext||globalThis.webkitAudioContext,Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
 if(!Context||!Offline)throw new Error('Je browser ondersteunt lokale audiodecodering niet.');
 const context=new Context();try{
  const decoded=await context.decodeAudioData(await file.arrayBuffer());if(decoded.duration>limitSeconds)throw new Error(`Opname is langer dan ${Math.floor(limitSeconds/60)} minuten. Knip hem op in kortere fragmenten.`);
  const stereo=decoded.numberOfChannels>=2,channels=vocalFocus&&stereo?2:1,offline=new Offline(channels,Math.max(1,Math.ceil(decoded.duration*SAMPLE_RATE)),SAMPLE_RATE),source=offline.createBufferSource();
  source.buffer=decoded;source.connect(offline.destination);source.start();const rendered=await offline.startRendering();
  let samples=new Float32Array(rendered.getChannelData(0)),focused=null;
  if(channels===2){const right=rendered.getChannelData(1);focused=stereoFocus(samples,right,SAMPLE_RATE);for(let i=0;i<samples.length;i++)samples[i]=(samples[i]+right[i])*.5;}
  return {samples,focused,stereo,duration:decoded.duration};
 }finally{await context.close().catch(()=>{});}
}
// A local sampled-content identity catches the same file even after it is
// selected in a second file picker. No names or audio leave the device.
export async function audioFileKey(file){
 if(!file?.size||!globalThis.crypto?.subtle)return null;
 try{const block=65536,positions=[0,Math.max(0,Math.floor(file.size/2)-block/2),Math.max(0,file.size-block)];const chunks=await Promise.all(positions.map(at=>file.slice(at,at+block).arrayBuffer()));const bytes=new Uint8Array(8+chunks.reduce((n,x)=>n+x.byteLength,0));new DataView(bytes.buffer).setBigUint64(0,BigInt(file.size));let at=8;for(const chunk of chunks){bytes.set(new Uint8Array(chunk),at);at+=chunk.byteLength;}return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}catch{return null;}
}
export function drawWave(canvas,samples){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h||!samples?.length)return;const dpr=Math.min(globalThis.devicePixelRatio||1,2);canvas.width=w*dpr;canvas.height=h*dpr;const ctx=canvas.getContext('2d');const bars=Math.max(24,Math.floor(w/4)),span=Math.max(1,Math.floor(samples.length/bars)),peaks=[];for(let i=0;i<bars;i++){let p=0;for(let j=i*span;j<Math.min((i+1)*span,samples.length);j+=Math.max(1,Math.floor(span/220)))p=Math.max(p,Math.abs(samples[j]));peaks.push(p);}const max=Math.max(...peaks,.02);ctx.fillStyle='#4e9570';const dx=canvas.width/bars;for(let i=0;i<bars;i++){const bh=Math.max(2*dpr,Math.pow(peaks[i]/max,.65)*canvas.height*.88);ctx.fillRect(i*dx+dx*.2,(canvas.height-bh)/2,dx*.55,bh);}}
export function pcmToWav(samples,rate=SAMPLE_RATE){const bytes=new Uint8Array(44+samples.length*2),view=new DataView(bytes.buffer);const write=(at,str)=>{for(let i=0;i<str.length;i++)bytes[at+i]=str.charCodeAt(i);};write(0,'RIFF');view.setUint32(4,bytes.length-8,true);write(8,'WAVE');write(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,'data');view.setUint32(40,samples.length*2,true);for(let i=0;i<samples.length;i++){const n=clamp(samples[i],-1,1);view.setInt16(44+2*i,n<0?n*32768:n*32767,true);}return bytes;}
export function toBase64(bytes){let binary='';const step=0x8000;for(let i=0;i<bytes.length;i+=step)binary+=String.fromCharCode(...bytes.subarray(i,i+step));return btoa(binary);}
export function splitNearSilence(samples,rate=SAMPLE_RATE,maxSeconds=28,firstSeconds=maxSeconds,openingSeconds=0){const chunks=[];let start=0;while(start<samples.length){const max=Math.max(1,Math.floor(rate*(chunks.length===0||start/rate<openingSeconds?firstSeconds:maxSeconds)));let end=Math.min(start+max,samples.length);if(end<samples.length){const searchStart=Math.max(start+Math.floor(max*.82),end-rate*4);const window=Math.floor(rate*.18);let best=Infinity,bestEnd=end;for(let at=searchStart;at+window<end;at+=Math.floor(rate*.07)){let power=0;for(let j=at;j<at+window;j+=8)power+=samples[j]**2;if(power<best){best=power;bestEnd=at+Math.floor(window/2);}}end=bestEnd;}chunks.push({start:start/rate,end:end/rate,samples:samples.subarray(start,end)});start=end;}return chunks;}
export function parseVttSegments(vtt){
 const parse=t=>{const parts=t.replace(',','.').split(':').map(Number);return parts.length===3?parts[0]*3600+parts[1]*60+parts[2]:parts.length===2?parts[0]*60+parts[1]:NaN;};
 const result=[];
 for(const block of String(vtt||'').replace(/\r/g,'').split(/\n{2,}/)){
  const lines=block.split('\n');const i=lines.findIndex(line=>line.includes('-->'));if(i<0)continue;
  const match=lines[i].match(/^\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{3})\s*-->\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{3})/);
  if(!match)continue;
  const start=parse(match[1]),end=parse(match[2]),text=lines.slice(i+1).join(' ').trim();
  if(Number.isFinite(start)&&Number.isFinite(end)&&end>start&&text)result.push({start,end,text});
 }
 return result;
}
export function normalizeCloudTranscript(res,offset,duration){
 const original=Array.isArray(res.segments)?res.segments:[],vtt=parseVttSegments(res.vtt);const list=original.some(r=>Number.isFinite(r.start)&&Number.isFinite(r.end)&&r.end>r.start)?original:vtt.length?vtt:original,out=[];
 for(const segment of list){
  if(typeof segment.text!=='string'||!segment.text.trim())continue;
  const timed=Number.isFinite(segment.start)&&Number.isFinite(segment.end)&&segment.end>segment.start;
  const start=timed?offset+clamp(segment.start,0,duration):offset,end=timed?offset+clamp(segment.end,0,duration):offset+duration;
  out.push({text:segment.text.trim(),start,end,timed:timed&&end>start,uncertain:!timed||typeof segment.avg_logprob==='number'&&segment.avg_logprob<-.85||typeof segment.no_speech_prob==='number'&&segment.no_speech_prob>.45});
 }
 if(!out.length&&typeof res.text==='string'&&res.text.trim())out.push({text:res.text.trim(),start:offset,end:offset+duration,timed:false,uncertain:true});
 return out;
}
// Autocorrelation of a positive onset envelope. A suggestion, not a beat-grid guarantee.
export function detectTempo(samples,rate=SAMPLE_RATE){const hop=Math.max(1,Math.round(rate*.01)),frameRate=rate/hop,n=Math.min(Math.floor(samples.length/hop),12000);if(n<400)return null;const envelope=new Float32Array(n);let previous=0,overall=0;for(let i=0;i<n;i++){let energy=0;for(let j=i*hop;j<(i+1)*hop;j++){energy+=samples[j]**2;}energy=Math.sqrt(energy/hop);const onset=Math.max(0,Math.log1p(energy*100)-Math.log1p(previous*100));envelope[i]=onset;previous=energy;overall+=onset;}if(overall<.05)return null;const mean=overall/n;for(let i=0;i<n;i++)envelope[i]=Math.max(0,envelope[i]-mean*.5);const lo=Math.round(60*frameRate/205),hi=Math.round(60*frameRate/54);const scores=[];for(let lag=lo;lag<=hi;lag++){let corr=0,a=0,b=0;for(let i=lag;i<n;i++){const x=envelope[i],y=envelope[i-lag];corr+=x*y;a+=x*x;b+=y*y;}scores.push({lag,bpm:60*frameRate/lag,score:a&&b?corr/Math.sqrt(a*b):0});}const peaks=scores.filter((x,i)=>x.score>=(scores[i-1]?.score??-1)&&x.score>=(scores[i+1]?.score??-1));peaks.sort((a,b)=>{const prefer=x=>x.score+(x.bpm>=75&&x.bpm<=170?.015:0);return prefer(b)-prefer(a);});const best=peaks[0];if(!best||best.score<.08)return null;return {bpm:Math.round(best.bpm*10)/10,confidence:best.score};}
export function tapBpm(times){if(times.length<3)return null;const last=times.slice(-7);const intervals=last.slice(1).map((t,i)=>t-last[i]).filter(t=>t>200&&t<1600).sort((a,b)=>a-b);if(intervals.length<2)return null;const median=intervals[Math.floor(intervals.length/2)];return Math.round(clamp(60000/median,40,240)*10)/10;}
export function beatPosition(seconds,bpm,meter,offset=0){const elapsed=seconds-offset;const step=60/bpm;if(elapsed<0)return {bar:1,beat:0,absolute:-1,elapsed};const absolute=Math.floor(elapsed/step+1e-6);return {bar:Math.floor(absolute/meter)+1,beat:absolute%meter+1,absolute,elapsed};}
