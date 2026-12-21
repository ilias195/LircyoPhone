import {splitNearSilence,SAMPLE_RATE} from './audio.js';
let modulePromise;
let instance;
let lastModel;
const post=(type,detail={})=>self.postMessage({type,...detail});
async function loadLibrary(){
 if(!modulePromise){
  modulePromise=import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1').catch(async first=>{
   try{return await import('https://unpkg.com/@huggingface/transformers@3.8.1/dist/transformers.min.js');}catch{throw first;}
  });
 }
 const lib=await modulePromise;
 lib.env.allowLocalModels=false;
 lib.env.useBrowserCache=true;
 if(lib.env.backends?.onnx?.wasm){
   lib.env.backends.onnx.wasm.numThreads=self.crossOriginIsolated?Math.min(4,self.navigator?.hardwareConcurrency||1):1;
   lib.env.backends.onnx.wasm.proxy=false;
 }
 return lib;
}
async function getModel(model){
 post('phase',{phase:'library'});
 const {pipeline}=await loadLibrary();
 if(instance&&lastModel===model)return instance;
 if(instance){try{await instance.dispose();}catch{}instance=null;}
 const files=new Map();
 const progress_callback=(event)=>{
   if(event.status==='progress'||event.status==='done'){
     if(event.file)files.set(event.file,{loaded:event.status==='done'?(event.total||files.get(event.file)?.total||1):(event.loaded||0),total:event.total||files.get(event.file)?.total||0});
     const all=[...files.values()].filter(x=>x.total>0);const t=all.reduce((a,x)=>a+x.total,0);const l=all.reduce((a,x)=>a+x.loaded,0);
     post('download',{progress:t?Math.min(100,l*100/t):null,file:event.file||''});
   }else if(event.status==='initiate')post('download',{progress:null,file:event.file||''});
 };
 post('phase',{phase:'model'});
 instance=await pipeline('automatic-speech-recognition',`onnx-community/whisper-${model}`,{device:'wasm',dtype:'q8',progress_callback});
 lastModel=model;
 return instance;
}
// Start with a shorter slice so words can appear before the whole recording is done.
// Subsequent slices prefer quiet cut points and retain every source audio sample.
let busy=false;
self.onmessage=async({data})=>{
 if(!['transcribe','prepare'].includes(data.type)||busy)return;
 busy=true;
 try{
   const {model,language,samples,sourceKind}=data;
   const asr=await getModel(model);
   if(data.type==='prepare'){post('prepared',{model});return;}
   const parts=splitNearSilence(samples,SAMPLE_RATE,25,sourceKind==='song'?8:12,sourceKind==='song'?24:0);
   for(let index=0;index<parts.length;index++){
     const part=parts[index];
     post('phase',{phase:'inference',index,total:parts.length,start:part.start,end:part.end});
     const result=await asr(part.samples,{language,task:'transcribe',return_timestamps:true,...(sourceKind==='song'?{num_beams:5}: {})});
     const duration=part.end-part.start;
     const chunks=(Array.isArray(result.chunks)?result.chunks:[]).map(c=>({...c,timed:Number.isFinite(c.timestamp?.[0])&&Number.isFinite(c.timestamp?.[1])&&c.timestamp[1]>c.timestamp[0],start:Number.isFinite(c.timestamp?.[0])?part.start+Math.max(0,Math.min(duration,c.timestamp[0])):part.start,end:Number.isFinite(c.timestamp?.[1])?part.start+Math.max(0,Math.min(duration,c.timestamp[1])):part.end}));
     // No grammar correction, lyric expansion, deduplication or section inference here.
     post('fragment',{index,total:parts.length,start:part.start,end:part.end,text:typeof result.text==='string'?result.text:'',chunks});
   }
   post('done',{total:parts.length});
 }catch(error){
   post('error',{message:error?.message||String(error)});
 }finally{busy=false;}
};
