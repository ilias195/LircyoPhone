// Stereo-centre emphasis for a mixed song. This is NOT a stem separator.
// Centre-panned bass/drums may remain, and off-centre vocals can be attenuated.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function stereoFocus(left,right,rate=16000){
 const n=Math.min(left.length,right.length),out=new Float32Array(n);
 const lowA=1-Math.exp(-2*Math.PI*100/rate),highA=1-Math.exp(-2*Math.PI*6500/rate);
 // Smooth local mid/side amplitudes to gently suppress wide, stereo-panned instruments.
 const a=1-Math.exp(-1/(rate*.055));let midEnergy=0,sideEnergy=0,lo=0,hi=0;
 for(let i=0;i<n;i++){
  const mid=(left[i]+right[i])*.5,side=(left[i]-right[i])*.5;
  midEnergy+=a*(mid*mid-midEnergy);sideEnergy+=a*(side*side-sideEnergy);
  const ratio=midEnergy/(midEnergy+sideEnergy+1e-8),gain=.68+.32*clamp(ratio*1.6,0,1);
  lo+=lowA*(mid-lo);hi+=highA*(mid-hi);out[i]=(hi-lo)*gain;
 }
 // Normalize with headroom; original audio remains untouched.
 let peak=0;for(let i=0;i<n;i++)peak=Math.max(peak,Math.abs(out[i]));const gain=peak>.01?Math.min(3,.85/peak):1;
 for(let i=0;i<n;i++)out[i]=clamp(out[i]*gain,-1,1);
 return out;
}
