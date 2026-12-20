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
   lib.env.backends.onnx.wasm.numThreads=1;
   lib.env.backends.onnx.wasm.proxy=false;
 }
 return lib;
}
self.onmessage=async({data})=>{
 if(data.type!=='transcribe')return;
 const {model,language,samples}=data;
 try{
   post('phase',{phase:'library'});
   const {pipeline}=await loadLibrary();
   if(!instance||lastModel!==model){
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
   }
   post('phase',{phase:'inference'});
   const result=await instance(samples,{language,task:'transcribe',chunk_length_s:30,stride_length_s:5,return_timestamps:true});
   post('result',{text:result.text||'',chunks:result.chunks||[]});
 }catch(error){
   post('error',{message:error?.message||String(error)});
 }
};
