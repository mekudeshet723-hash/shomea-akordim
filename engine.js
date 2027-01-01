// Chord engine: audio samples -> spectral peaks + onset curve -> beats -> chords per beat.
function makeFFT(n){
  const c=new Float64Array(n/2),s=new Float64Array(n/2),rev=new Uint32Array(n),bits=Math.log2(n);
  for(let i=0;i<n/2;i++){c[i]=Math.cos(2*Math.PI*i/n);s[i]=-Math.sin(2*Math.PI*i/n)}
  for(let i=0;i<n;i++){let r=0;for(let b=0;b<bits;b++)if(i>>b&1)r|=1<<(bits-1-b);rev[i]=r}
  const win=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n)),re=new Float64Array(n),im=new Float64Array(n),mag=new Float64Array(n/2);
  return (ring,end)=>{ // the n samples that finish at ring position end
    const L=ring.length;
    for(let i=0;i<n;i++){re[rev[i]]=ring[(end-n+i+L)%L]*win[i]}
    im.fill(0);
    for(let size=2;size<=n;size*=2){const h=size/2,st=n/size;
      for(let i=0;i<n;i+=size)for(let j=0,k=0;j<h;j++,k+=st){const a=i+j,b=a+h,tr=re[b]*c[k]-im[b]*s[k],ti=re[b]*s[k]+im[b]*c[k];re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti}}
    for(let i=0;i<n/2;i++)mag[i]=Math.hypot(re[i],im[i])/n*4;
    return mag}
}
class Extractor{
  constructor(sr){this.sr=sr;this.N=sr>50000?32768:16384;this.n=sr>50000?4096:2048;this.ring=new Float32Array(this.N*2);this.pos=0;this.total=0;
    this.hop=Math.round(sr/50);this.left=this.hop;this.big=makeFFT(this.N);this.small=makeFFT(this.n);this.prev=null;this.flux=[];this.frames=[];this.level=0;this.count=0}
  push(x){const L=this.ring.length;for(let i=0;i<x.length;i++){this.ring[this.pos]=x[i];this.pos=(this.pos+1)%L;this.total++;if(--this.left===0){this.left=this.hop;this.step()}}}
  step(){
    const m=this.small(this.ring,this.pos),B=40,top=Math.min(m.length,Math.floor(8000*this.n/this.sr)),cur=new Float64Array(B);
    for(let i=2;i<top;i++)cur[Math.min(B-1,Math.floor(B*Math.log(i/2)/Math.log(top/2)))]+=m[i];
    let f=0;for(let b=0;b<B;b++){cur[b]=Math.log1p(300*cur[b]);if(this.prev)f+=Math.max(0,cur[b]-this.prev[b])}
    this.prev=cur;this.flux.push(f);
    if(this.count++%5===0)this.peaks();
  }
  peaks(){
    const m=this.big(this.ring,this.pos),hz=this.sr/this.N,lo=Math.ceil(50/hz),hi=Math.floor(2200/hz),out=[];let max=0,e=0;
    for(let i=lo;i<hi;i++){if(m[i]>max)max=m[i];e+=m[i]*m[i]}
    const fl=Math.max(max*.015,2e-5);
    for(let i=lo;i<hi;i++)if(m[i]>fl&&m[i]>=m[i-1]&&m[i]>m[i+1]){const a=Math.log(m[i-1]+1e-12),b=Math.log(m[i]),c=Math.log(m[i+1]+1e-12),d=.5*(a-c)/(a-2*b+c||-1);out.push([69+12*Math.log2((i+d)*hz/440),m[i]])}
    out.sort((a,b)=>b[1]-a[1]);out.length=Math.min(out.length,45);
    this.level=Math.sqrt(e);this.frames.push({t:this.total/this.sr-this.N/2/this.sr,p:out,e:this.level});
  }
  finish(){this.push(new Float32Array(this.N/2))}
}
const SHARP=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],FLAT=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
// suffix, notes, bias against richer chords
const KINDS=[['',[0,4,7],0],['m',[0,3,7],0],['dim',[0,3,6],.07],['7',[0,4,7,10],.035],['m7',[0,3,7,10],.035],['maj7',[0,4,7,11],.055]];
function chroma(frames){
  let x=0,y=0;for(const f of frames)for(const[p,m]of f.p){if(p<50)continue;const a=2*Math.PI*p;x+=m*Math.cos(a);y+=m*Math.sin(a)}
  const tune=Math.atan2(y,x)/2/Math.PI;
  for(const f of frames){if(f.c&&Math.abs(f.tune-tune)<.03)continue;f.tune=tune;const c=new Float64Array(12),b=new Float64Array(12);
    for(const[p0,m0]of f.p){let m=m0;for(const[q,k]of f.p){const d=p0-q;if(Math.abs(d-19.02)<.4)m-=.35*k;else if(Math.abs(d-27.86)<.4)m-=.3*k}
      if(m<=0)continue;const p=p0-tune,r=Math.round(p),w=Math.sqrt(m)*Math.exp(-(((p-r)/.3)**2)),pc=(r%12+12)%12;
      if(r<53)b[pc]+=w*(r<48?1:.5);if(r>=45)c[pc]+=w*Math.exp(-(((r-62)/17)**2))}
    f.c=c;f.b=b}
}
function beats(flux,scale){
  const n=flux.length,o=new Float64Array(n);if(n<150)return null;
  for(let i=0;i<n;i++){let s=0,k=0;for(let j=Math.max(0,i-25);j<Math.min(n,i+26);j++){s+=flux[j];k++}o[i]=Math.max(0,flux[i]-s/k)}
  let sd=0;for(const v of o)sd+=v*v;sd=Math.sqrt(sd/n)||1;
  const s=o.map((_,i)=>(.25*(o[i-1]||0)+.5*o[i]+.25*(o[i+1]||0))/sd);
  const ac=l=>{let a=0;for(let i=l;i<n;i++)a+=s[i]*s[i-l];return a/(n-l)};
  const A=[];for(let l=0;l<=200;l++)A[l]=l<10?0:ac(Math.min(l,n-1));
  let best=0,P=28;for(let l=17;l<=60;l++){const v=(A[l]+.5*Math.max(A[2*l],A[2*l-1],A[2*l+1]))*Math.exp(-.5*((Math.log2(l/28.5)/.75)**2));if(v>best){best=v;P=l}}
  P=Math.max(8,Math.min(150,Math.round(P*scale)));
  const C=new Float64Array(n),B=new Int32Array(n).fill(-1);
  for(let i=0;i<n;i++){let m=-1e9,k=-1;for(let j=i-2*P;j<=i-Math.round(P/2);j++)if(j>=0){const v=C[j]-60*(Math.log((i-j)/P)**2);if(v>m){m=v;k=j}}C[i]=s[i]+(k>=0&&m>0?m:0);B[i]=k>=0&&m>0?k:-1}
  let e=n-1;for(let i=Math.max(0,n-P);i<n;i++)if(C[i]>C[e])e=i;
  const r=[];for(let i=e;i>=0;i=B[i])r.unshift(i);
  while(r[0]-P>0)r.unshift(r[0]-P);
  return {at:r,bpm:r.length>2?60*50*(r.length-1)/(r[r.length-1]-r[0]):3000/P}
}
function viterbi(obs,cost){
  const S=obs[0].length,T=obs.length,back=[];let v=Float64Array.from(obs[0]);
  for(let t=1;t<T;t++){let m=0;for(let s=1;s<S;s++)if(v[s]>v[m])m=s;const jump=v[m]-cost(t),n=new Float64Array(S),b=new Int16Array(S);
    for(let s=0;s<S;s++){if(v[s]>=jump){n[s]=v[s];b[s]=s}else{n[s]=jump;b[s]=m}n[s]+=obs[t][s]}v=n;back[t]=b}
  let s=v.indexOf(Math.max(...v));const path=[s];for(let t=T-1;t>0;t--){s=back[t][s];path.unshift(s)}return path
}
function keyOf(frames,path,S){
  const maj=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],min=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17],h=new Float64Array(12);
  const dur=new Float64Array(24);for(const s of path)if(S[s]){for(const i of S[s].notes)h[i]++;h[S[s].root]+=.5;if(S[s].third<2)dur[S[s].root+12*S[s].third]++}
  const tot=path.length||1,mean=h.reduce((a,b)=>a+b)/12;let best=-9,k=0;
  for(let i=0;i<24;i++){const T=i<12?maj:min,mt=T.reduce((a,b)=>a+b)/12;let a=0,b=0,c=0;for(let j=0;j<12;j++){const x=h[(j+i)%12]-mean,y=T[j]-mt;a+=x*y;b+=x*x;c+=y*y}
    const v=a/Math.sqrt(b*c||1)+.5*dur[i]/tot;if(v>best){best=v;k=i}}
  return k
}
function analyze(x,opt){ // opt: detail 0/1, meter, shift, scale
  if(x.frames.length<30)return null;
  const B=beats(x.flux,opt.scale||1);if(!B||B.at.length<5)return null;
  chroma(x.frames);
  const off=x.n/2/x.sr,times=B.at.map(i=>(i+1)*x.hop/x.sr-off),S=[null];
  for(let r=0;r<12;r++)for(let k=0;k<(opt.detail?6:3);k++){const[suf,iv,bias]=KINDS[k],t=new Float64Array(12);iv.forEach((i,j)=>t[(r+i)%12]=j===3?.75:1);const nn=Math.hypot(...t);S.push({root:r,suf,bias,notes:iv.map(i=>(r+i)%12),third:suf==='dim'?2:iv[1]===3?1:0,t:t.map(v=>v/nn)})}
  const es=x.frames.map(f=>f.e).sort((a,b)=>a-b),quiet=Math.max(1e-4,es[Math.floor(es.length*.8)]*.04),obs=[];
  let j=0;
  for(let i=0;i<times.length;i++){const a=times[i],b=times[i+1]??a+60/B.bpm,c=new Float64Array(12),bs=new Float64Array(12);let e=0,n=0;
    while(j<x.frames.length&&x.frames[j].t<a)j++;
    for(let q=j;q<x.frames.length&&x.frames[q].t<b;q++){const f=x.frames[q];n++;e+=f.e;for(let k=0;k<12;k++){c[k]+=f.c[k];bs[k]+=f.b[k]}}
    const cn=Math.hypot(...c)||1,bn=Math.hypot(...bs)||1,silent=!n||e/n<quiet;
    obs.push(S.map(s=>{if(!s)return silent?12:5.5;if(silent)return 0;let d=0;for(let k=0;k<12;k++)d+=c[k]/cn*s.t[k];return 12*(d-s.bias+.16*bs[s.root]/bn+.04*bs[(s.root+7)%12]/bn)}))}
  const M=opt.meter||4;let path=viterbi(obs,()=>2.2);
  const votes=new Float64Array(M);for(let i=1;i<path.length;i++)if(path[i]!==path[i-1])votes[i%M]++;
  let ph=votes.indexOf(Math.max(...votes));
  path=viterbi(obs,t=>{const q=((t-ph)%M+M)%M;return q===0?1.3:M===4&&q===2?2.4:3.8});
  ph=(ph+(opt.shift||0))%M;
  const key=keyOf(x.frames,path,S),bars=[];
  for(let i=ph?ph-M:0;i<path.length;i+=M){const cells=[];for(let q=0;q<M;q++){const s=S[path[i+q]];cells.push(i+q<0||i+q>=path.length||!s?'':SHARP[s.root]+s.suf)}
    const u=[];cells.forEach((c,q)=>{if(c&&(!u.length||c!==u[u.length-1]))u.push(c)});bars.push({t:Math.max(0,times[Math.max(0,i)]),c:u.join(' ')})}
  while(bars.length&&!bars[0].c)bars.shift();while(bars.length&&!bars[bars.length-1].c)bars.pop();
  const marks=[];path.forEach((q,i)=>{const c=S[q]?SHARP[S[q].root]+S[q].suf:'';if(!marks.length||marks[marks.length-1].c!==c)marks.push({t:Math.max(0,times[i]),c})});
  return {bars,marks,key,bpm:Math.round(B.bpm)}
}
function flats(k){const maj=k<12?k:(k-12+3)%12;return [5,10,3,8,1].includes(maj)}
function transpose(text,n,fl){return text.replace(/(^|[\s/])([A-G])([#b]?)/g,(_,a,l,x)=>{const i=(SHARP.indexOf(l)+(x==='#'?1:x==='b'?-1:0)+n+24)%12;return a+(fl?FLAT:SHARP)[i]})}
