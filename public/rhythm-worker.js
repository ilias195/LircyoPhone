import {analyzeRhythm} from './rhythm.js';
self.onmessage=({data})=>{
 try{self.postMessage({result:analyzeRhythm(new Float32Array(data.samples),data.sampleRate)});}
 catch{self.postMessage({error:'Ritmeanalyse mislukt.'});}
};
