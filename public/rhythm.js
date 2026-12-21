// Local, deterministic rhythm analysis. No audio or metadata is sent off-device.
// BPM = pulse count/minute; for 6/8 the grid uses all six eighth-note pulses.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=x=>((x%1)+1)%1;
const smoothFrame=200;
function percentile(values,ratio){const sorted=Array.from(values).sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*ratio)]||0;}
function features(samples,sampleRate){
 const hop=Math.max(1,Math.round(sampleRate/smoothFrame)),fps=sampleRate/hop;
 const frames=Math.min(Math.floor(samples.length/hop),Math.floor(fps*180));
 if(frames<fps*5)return null;
 const bands=Array.from({length:3},()=>new Float32Array(frames));const bassPower=new Float32Array(frames);const prev=[0,0,0];
 const a=1-Math.exp(-2*Math.PI*180/sampleRate),b=1-Math.exp(-2*Math.PI*1700/sampleRate);
 let low=0,mid=0;
 for(let i=0;i<frames;i++){
  let l=0,m=0,h=0;
  for(let j=i*hop;j<(i+1)*hop;j++){const v=samples[j];low+=a*(v-low);mid+=b*(v-mid);l+=low*low;m+=(mid-low)**2;h+=(v-mid)**2;}
  bassPower[i]=Math.sqrt(l/hop);const energies=[l,m,h];
  for(let k=0;k<3;k++){
   const current=Math.log1p(Math.sqrt(energies[k]/hop)*80);
   bands[k][i]=Math.max(0,current-prev[k]);prev[k]=current;
  }
 }
 // Normalize each frequency band robustly without treating a silent band as a rhythm.
 for(const band of bands){const nonzero=Array.from(band).filter(v=>v>.005);const scale=nonzero.length>12?Math.max(.05,percentile(nonzero,.91)):1;for(let i=0;i<frames;i++)band[i]=Math.min(3,band[i]/scale);}
 const env=new Float32Array(frames);
 for(let i=0;i<frames;i++)env[i]=.46*bands[0][i]+.36*bands[1][i]+.18*bands[2][i];
 // Max-filter a few frames so a transient shifted by a few ms can correlate.
 const broad=new Float32Array(frames);
 for(let i=0;i<frames;i++)broad[i]=Math.max(env[i],env[i-1]||0,env[i+1]||0,env[i-2]||0,env[i+2]||0);
 const peakThreshold=Math.max(.045,percentile(env,.90)*.22),events=[];
 for(let i=0;i<frames-1;i++){
  if(env[i]<peakThreshold||env[i]<(env[i-1]||0)||env[i]<=env[i+1])continue;
  let bass=0;for(let j=i;j<Math.min(frames,i+Math.round(.05*fps));j++)bass=Math.max(bass,bassPower[j]);
  const event={t:i/fps,s:env[i],bass,bands:bands.map(x=>Math.max(x[i],x[i-1]||0,x[i+1]||0,x[i-2]||0,x[i+2]||0))};
  const previous=events.at(-1);
  if(previous&&event.t-previous.t<.055){if(event.s>previous.s)events[events.length-1]=event;}else events.push(event);
 }
 if(events.length<8||events.at(-1).t-events[0].t<4)return null;
 return {env:broad,events,fps};
}
function correlations(env,fps){
 const minLag=Math.floor(fps*60/240),maxLag=Math.ceil(fps*60/40);
 const values=new Float64Array(maxLag*2+2);
 for(let lag=minLag;lag<values.length;lag++){
  let x=0,y=0,z=0;
  for(let i=lag;i<env.length;i++){const a=env[i],b=env[i-lag];x+=a*b;y+=a*a;z+=b*b;}
  values[lag]=y&&z?x/Math.sqrt(y*z):0;
 }
 const peaks=[];
 for(let lag=minLag+1;lag<maxLag;lag++){
  if(values[lag]<values[lag-1]||values[lag]<values[lag+1]||values[lag]<.055)continue;
  const a=values[lag-1],b=values[lag],c=values[lag+1],den=a-2*b+c;
  const interpolated=lag+(den?clamp(.5*(a-c)/den,-.5,.5):0);
  const BPM=60*fps/interpolated;
  const score=.76*b+.24*(values[Math.round(interpolated*2)]||0);
  peaks.push({bpm:BPM,score});
 }
 peaks.sort((a,b)=>b.score-a.score);return peaks.slice(0,14);
}
// Fold onset timestamps around a candidate pulse train. Alignment and coverage
// distinguish between a real pulse, an empty double-tempo grid and half tempo.
function evaluate(events,bpm,corr=0,details=false){
 const period=60/bpm,binCount=48,hist=new Float64Array(binCount);let total=0;
 for(const e of events){const p=wrap(e.t/period)*binCount,at=Math.floor(p);hist[at]+=e.s*(1-(p-at));hist[(at+1)%binCount]+=e.s*(p-at);total+=e.s;}
 let best=-1,phaseBin=0;
 for(let i=0;i<binCount;i++){let score=0;for(let d=-4;d<=4;d++)score+=hist[(i+d+binCount)%binCount]*(1-Math.abs(d)/5);if(score>best){best=score;phaseBin=i;}}
 let phase=phaseBin/binCount*period;
 const tolerance=Math.min(.09,Math.max(.035,period*.17));
 let n=0,correction=0;
 for(const e of events){const off=e.t-phase-Math.round((e.t-phase)/period)*period;if(Math.abs(off)<tolerance){n+=e.s;correction+=off*e.s;}}
 if(n)phase=wrap((phase+correction/n)/period)*period;
 const slots=new Map();let aligned=0;
 for(const e of events){const num=Math.round((e.t-phase)/period),off=e.t-phase-num*period;if(Math.abs(off)>tolerance)continue;
  const weight=1-Math.abs(off)/tolerance*.28;aligned+=e.s*weight;
  if(details){const old=slots.get(num)||[0,0,0,0,0];for(let k=0;k<3;k++)old[k]=Math.max(old[k],e.bands[k]*weight);old[3]=Math.max(old[3],e.s*weight);old[4]=Math.max(old[4],e.bass*weight);slots.set(num,old);}
  else slots.set(num,true);
 }
 const first=Math.ceil((events[0].t-phase)/period-.17),last=Math.floor((events.at(-1).t-phase)/period+.17);
 const coverage=clamp(slots.size/Math.max(1,last-first+1),0,1),alignment=aligned/(total||1);
 // Very fast subdivision grids are somewhat less likely to describe the beat.
 const preference=bpm>=70&&bpm<=165?.018:bpm>200?-.035:0;
 const score=.58*alignment+.24*coverage+.18*corr+preference;
 return {bpm,period,phase,coverage,alignment,corr,score,slots,first,last};
}
function identifyMeter(grid){
 const {slots,first,last,period,phase}=grid;let start=first,end=last;
 while(start<end&&!slots.has(start))start++;
 while(end>start&&!slots.has(end))end--;
 const count=end-start+1;
 if(count<15)return {meter:4,meterConfidence:0,meterDetected:false,downbeat:Math.max(0,phase+start*period)};
 const data=Array.from({length:count},(_,i)=>slots.get(start+i)||[0,0,0,0,0]);
 const means=Array.from({length:4},(_,k)=>data.reduce((s,v)=>s+v[k],0)/count);
 const weights=[.36,.27,.12,.25];
 const results=[];
 for(const m of [3,4,6]){
  if(count<m*5)continue;
  const halves=[0,1].map(()=>Array.from({length:m},()=>({sum:[0,0,0,0,0],n:0})));
  for(let i=0;i<count;i++){const entry=halves[i<Math.floor(count/2)?0:1][i%m];entry.n++;for(let k=0;k<5;k++)entry.sum[k]+=data[i][k];}
  const templates=halves.map(group=>group.map(e=>e.sum.map(v=>v/Math.max(1,e.n))));
  const averages=Array.from({length:m},(_,i)=>templates[0][i].map((v,k)=>(v+templates[1][i][k])/2));
  // Cross-validate accent patterns between the first and second half.
  let explained=0,weightTotal=0;
  for(let k=0;k<4;k++){
   if(means[k]<.025)continue;
   const variance=data.reduce((s,v)=>s+(v[k]-means[k])**2,0)/count;
   if(variance<.001)continue;
   let cross=0;
   for(let j=0;j<m;j++)cross+=(templates[0][j][k]-means[k])*(templates[1][j][k]-means[k])/m;
   explained+=weights[k]*clamp(cross/(variance+.004),-.2,1);weightTotal+=weights[k];
  }
  const score=weightTotal?explained/weightTotal:0;
  // A 6-pulse grid should offer meaningfully more information than grouping in 3.
  results.push({meter:m,score,averages,rank:score-(m===6?.025:0)});
 }
 results.sort((a,b)=>b.rank-a.rank);const best=results[0];
 const margin=best?best.rank-(results[1]?.rank??0):0;
 const detected=!!best&&best.score>=.095&&margin>=.025;
 const chosen=detected?best:results.find(r=>r.meter===4);
 let accentIndex=0,accent=-Infinity;
 if(chosen){
  for(let i=0;i<chosen.meter;i++){
   const v=chosen.averages[i],bassMax=Math.max(.001,...chosen.averages.map(x=>x[4])),onsetMax=Math.max(.001,...chosen.averages.map(x=>x[0])),mixMax=Math.max(.001,...chosen.averages.map(x=>x[3]));const score=.65*v[4]/bassMax+.25*v[0]/onsetMax+.10*v[3]/mixMax;
   if(score>accent){accent=score;accentIndex=i;}
  }
  // With no repeatable meter, the first clear pulse is a more honest default.
  if(!detected)accentIndex=0;
 }
 const meter=detected?best.meter:4;
 let firstAccent=start+accentIndex;
 // If the previous theoretical downbeat is at/near zero, retain it rather than
 // skipping an entire bar because an onset was just a few milliseconds late.
 if(Math.abs(phase+(firstAccent-meter)*period)<.025)firstAccent-=meter;
 if(!detected&&Math.abs(phase+(firstAccent-1)*period)<.025)firstAccent--;
 let downbeat=Math.max(0,phase+firstAccent*period);
 if(downbeat<.025)downbeat=0;
 return {meter,meterConfidence:detected?clamp(best.score,0,1):0,meterDetected:detected,downbeat};
}
export function analyzeRhythm(samples,sampleRate=16000){
 const feature=features(samples,sampleRate);if(!feature)return null;
 const {env,events,fps}=feature,peaks=correlations(env,fps);if(!peaks.length)return null;
 // Refine autocorrelation peaks by phase coherence. Use multiple nearby values
 // rather than quantizing arbitrary tempos to an integer autocorrelation lag.
 const candidates=[];
 for(const peak of peaks){
  let best=null;const span=Math.max(.6,peak.bpm*.012);
  for(let bpm=peak.bpm-span;bpm<=peak.bpm+span+.001;bpm+=.1){if(bpm<40||bpm>240)continue;
   const current=evaluate(events,bpm,peak.score);if(!best||current.score>best.score)best=current;
  }
  if(best){const center=best.bpm;for(let j=-9;j<=9;j++){const bpm=center+j*.01;if(bpm<40||bpm>240)continue;const current=evaluate(events,bpm,peak.score);if(current.score>best.score)best=current;}
   candidates.push(best);
  }
 }
 candidates.sort((a,b)=>b.score-a.score);let best=candidates[0];
 // Hi-hat subdivisions may align at twice the actual tempo. Prefer the
 // slower pulse only when it has substantially stronger periodic repetition.
 const half=best&&candidates.find(c=>Math.abs(best.bpm/c.bpm-2)<.035&&c.score>=best.score-.06&&c.corr>best.corr+.12);
 if(half)best=half;
 if(!best||best.alignment<.30||best.corr<.075||best.coverage<.37)return null;
 const bpm=Math.round(best.bpm*100)/100,grid=evaluate(events,bpm,best.corr,true);
 const info=identifyMeter(grid);const runner=candidates.find(c=>Math.abs(c.bpm-bpm)>bpm*.04);
 const ambiguous=!!runner&&Math.abs(best.score-runner.score)<.055;
 return {bpm,confidence:clamp(best.score,0,1),tempoUncertain:ambiguous||best.score<.64,...info,downbeat:Math.round(info.downbeat*1000)/1000};
}
