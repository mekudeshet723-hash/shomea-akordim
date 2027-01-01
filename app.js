'use strict';
const $=i=>document.getElementById(i),STORE='chords.site.v1';
const PHONE=/iPhone|iPad|Android/i.test(navigator.userAgent)||(/Mac/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
const CANTAB=!PHONE&&!!navigator.mediaDevices?.getDisplayMedia;
const demo={title:'',tr:0,key:14,bpm:112,demo:true,bars:['Dm','Dm','Gm','Gm','C','C','F','A7'].map((c,i)=>({t:i*2.14,c})),marks:[]};
let song=demo,ex=null,opt,live=null,hist=[],editing=-1,lib=[],busy=false,fileURL='',yt=null,ytId='',ytSong=false,conv=t=>t;
const newOpt=()=>({detail:+$('detail').value,meter:+$('meterSel').value,shift:0,scale:1});opt=newOpt();
try{lib=JSON.parse(localStorage.getItem(STORE)||'[]')}catch{}
const persist=()=>{try{localStorage.setItem(STORE,JSON.stringify(lib));return true}catch{return false}};
const place=y=>{(y?$('ytlive'):document.querySelector('header')).append($('live'),$('msg'))};
const say=t=>$('msg').textContent=t;
const fl=()=>flats((song.key%12+song.tr+12)%12+(song.key>=12?12:0)),shown=c=>transpose(c,song.tr,fl());
const keyName=()=>(fl()?FLAT:SHARP)[(song.key%12+song.tr+12)%12]+(song.key>=12?'m':'');
function draw(){
  $('tr').value=song.tr>0?'+'+song.tr:song.tr;$('key').textContent=keyName();$('bpm').textContent=song.bpm||'';$('demo').hidden=!song.demo;$('sheet').hidden=!!song.demo&&!$('ytbox').hidden;
  $('title').hidden=$('save').hidden=$('share').hidden=$('print').hidden=!!song.demo;$('fix').hidden=!ex||!!live;$('undo').hidden=!hist.length;
  $('chart').replaceChildren(...song.bars.map((b,i)=>{const e=document.createElement('button'),same=i%4&&b.c&&b.c===song.bars[i-1].c,parts=same?['%']:b.c?shown(b.c).split(/\s+/):['–'];
    for(const p of parts){const s=document.createElement('span');s.textContent=p;if(same)s.className='rep';e.append(s)}if(parts.length>1)e.className='many';
    e.setAttribute('aria-label',`תיבה ${i+1}: ${b.c?shown(b.c):'ריקה'}`);e.onclick=()=>openEdit(i);return e}));
  $('lib').hidden=!lib.length;$('songs').replaceChildren(...lib.map((s,i)=>{const li=document.createElement('li'),a=document.createElement('button'),d=document.createElement('button');a.textContent=s.title;d.textContent='מחיקה';
    a.onclick=()=>{if(live||busy)return;song=structuredClone(s);ex=null;hist=[];ytSong=false;clearAudio();$('title').value=song.title;draw();$('res').scrollIntoView()};
    d.onclick=()=>{if(d.dataset.sure){lib.splice(i,1);persist();draw()}else{d.dataset.sure=1;d.textContent='בטוח?'}};li.append(a,d);return li}))}
function clearAudio(){const p=$('player');p.pause();p.removeAttribute('src');p.hidden=true;if(fileURL)URL.revokeObjectURL(fileURL);fileURL=''}
function refresh(){const r=ex&&analyze(ex,opt);if(!r?.bars.length)return false;for(const b of r.bars)b.t=conv(b.t);for(const m of r.marks)m.t=conv(m.t);Object.assign(song,r);hist=[];draw();return true}
function fresh(t){song={title:t||'',tr:0,key:0,bpm:0,bars:[],marks:[]};opt=newOpt();hist=[];conv=t=>t;ytSong=false;$('title').value=song.title;clearAudio()}
function back(){ex=null;song=structuredClone(demo);hist=[];draw()}
function ui(on){$('mic').hidden=$('alt').hidden=on;$('live').hidden=!on;$('tab').disabled=$('ytmic').disabled=$('open').disabled=on;$('big').textContent='…';$('meter').firstChild.style.width=0}

async function listen(kind){
  if(live||busy)return;place(kind!=='mic');busy=true;const ctx=new AudioContext();ctx.resume();let stream,wake;const clean={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
  try{stream=kind==='tab'?await navigator.mediaDevices.getDisplayMedia({video:true,audio:{...clean,suppressLocalAudioPlayback:false},preferCurrentTab:true,selfBrowserSurface:'include'}):await navigator.mediaDevices.getUserMedia({audio:clean})}
  catch{busy=false;ctx.close();say(kind==='tab'?'השיתוף בוטל. לוחצים שוב ומאשרים שיתוף של הלשונית עם השמע.':'אין גישה למיקרופון. מאשרים אותה בהגדרות הדפדפן לאתר הזה ולוחצים שוב.');return}
  if(!stream.getAudioTracks().length){busy=false;ctx.close();stream.getTracks().forEach(t=>t.stop());say('הלשונית שותפה בלי שמע. לוחצים שוב ומסמנים שיתוף שמע.');return}
  busy=false;await ctx.resume();const fromYT=kind!=='mic';fresh('');const x=ex=new Extractor(ctx.sampleRate),pts=[],src=ctx.createMediaStreamSource(stream),pr=ctx.createScriptProcessor(4096,2,1);let heard=false,seen=0;
  if(fromYT){ytSong=true;conv=t=>{let near=pts.filter(p=>Math.abs(p[0]-t)<3);if(!near.length)near=pts;if(!near.length)return t;const d=near.map(p=>p[1]-p[0]).sort((a,b)=>a-b);return Math.max(0,t+d[d.length>>1])}}
  pr.onaudioprocess=e=>{const a=e.inputBuffer.getChannelData(0),b=e.inputBuffer.numberOfChannels>1?e.inputBuffer.getChannelData(1):a,m=new Float32Array(a.length);let p=0;for(let i=0;i<m.length;i++){m[i]=(a[i]+b[i])/2;p=Math.max(p,Math.abs(m[i]))}
    if(fromYT){const s=yt.getPlayerState();if(s===0&&pts.length){live?.stop();return}if(s!==1||!(yt.getCurrentTime()>0))return;pts.push([(x.total+m.length)/x.sr,yt.getCurrentTime()])}
    else if(!heard){if(p<.004)return;heard=true}
    x.push(m);$('meter').firstChild.style.width=Math.min(100,p*130)+'%';const t=x.total/x.sr;
    if(t-seen>2){seen=t;if(refresh())$('big').textContent=shown(song.marks.filter(m=>m.c).at(-1)?.c||'')||'…';say(`מקשיב, ${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`)}};
  src.connect(pr);pr.connect(ctx.destination);navigator.wakeLock?.request('screen').then(w=>{if(live)wake=w;else w.release()},()=>{});
  live={stop(){live=null;pr.onaudioprocess=null;pr.disconnect();src.disconnect();stream.getTracks().forEach(t=>t.stop());ctx.close();wake?.release();x.finish();ui(false);
    if(refresh()){say('הצ\'ארט מוכן.');$(ytSong?'strip':'res').scrollIntoView({block:'center'})}else{back();say('לא נקלטה מספיק מוזיקה. מקרבים את המכשיר לרמקול ומנסים שוב.')}}};
  stream.getTracks().forEach(t=>t.onended=()=>live?.stop());ui(true);draw();say(kind==='ytmic'?'אם השיר לא מתחיל לבד, לוחצים על ניגון בסרטון.':fromYT?'השיר מתחיל. הזיהוי נעצר לבד בסוף.':'אפשר להפעיל את השיר. בסופו לוחצים על סיום.');
  if(fromYT){yt.seekTo(0,true);yt.playVideo()}
}
async function load(f){
  place(!$('ytbox').hidden);  busy=true;ui(true);$('stop').hidden=true;say('פותח את הקובץ.');const ctx=new AudioContext();
  try{const au=await ctx.decodeAudioData(await f.arrayBuffer()),a=au.getChannelData(0),b=au.numberOfChannels>1?au.getChannelData(1):a,x=new Extractor(au.sampleRate),n=au.sampleRate*3;
    for(let i=0;i<a.length;i+=n){const m=new Float32Array(Math.min(n,a.length-i));for(let j=0;j<m.length;j++)m[j]=(a[i+j]+b[i+j])/2;x.push(m);const pc=Math.round(100*Math.min(1,(i+n)/a.length));$('meter').firstChild.style.width=pc+'%';say(`מנתח, ${pc}%`);await new Promise(r=>setTimeout(r))}
    x.finish();fresh(f.type.startsWith('audio')?f.name.replace(/\.\w+$/,''):'');ex=x;
    if(refresh()){fileURL=URL.createObjectURL(f);$('player').src=fileURL;$('player').hidden=false;say('הצ\'ארט מוכן.');$('res').scrollIntoView()}else{back();say('לא זוהו אקורדים בקובץ הזה.')}
  }catch{say('אי אפשר לקרוא את הקובץ. אם זו הקלטת מסך ארוכה, מנסים קצרה יותר.')}finally{ctx.close();busy=false;ui(false);$('stop').hidden=false;draw()}
}
// YouTube player inside the page
function videoId(s){try{const u=new URL(s.trim()),h=u.hostname.replace(/^(www|m|music)\./,'');const id=h==='youtu.be'?u.pathname.slice(1).split('/')[0]:h==='youtube.com'?(u.searchParams.get('v')||u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1]):'';return /^[\w-]{6,20}$/.test(id||'')?id:''}catch{return ''}}
let api;const ytAPI=()=>api??=new Promise((ok,no)=>{window.onYouTubeIframeAPIReady=ok;const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.onerror=()=>{api=null;no()};document.head.append(s)});
$('open').onclick=async()=>{if(live||busy)return;const id=videoId($('url').value);place(!!id);if(!id){say('צריך קישור של סרטון מיוטיוב.');$('msg').scrollIntoView({block:'center'});return}
  $('ytbox').hidden=false;$('deskrow').hidden=!CANTAB;$('phone').hidden=CANTAB;$('strip').hidden=true;$('tab').disabled=$('ytmic').disabled=true;ytSong=false;say('');if(!song.demo)back();else draw();
  try{await ytAPI();yt?.destroy?.();const d=document.createElement('div');$('frame').replaceChildren(d);ytId=id;
    yt=new YT.Player(d,{videoId:id,host:'https://www.youtube-nocookie.com',playerVars:{playsinline:1,rel:0},events:{onReady:()=>{$('tab').disabled=$('ytmic').disabled=false},onError:()=>say('בעל הסרטון לא מאפשר לנגן אותו באתרים אחרים. אפשר לנגן אותו ביוטיוב וללחוץ על להקשיב לשיר.')}})
  }catch{say('הנגן של יוטיוב לא נטען. בודקים את החיבור ומנסים שוב.')}};
$('url').onkeydown=e=>{if(e.key==='Enter')$('open').click()};
$('mic').onclick=()=>listen('mic');$('tab').onclick=()=>listen('tab');$('ytmic').onclick=()=>listen('ytmic');$('stop').onclick=()=>live?.stop();
$('file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f&&!live&&!busy)load(f)};
$('title').oninput=()=>song.title=$('title').value;
const tr=d=>{song.tr=(song.tr+d+17)%12-5;draw()};$('up').onclick=()=>tr(1);$('down').onclick=()=>tr(-1);
const redo=(k,v)=>{opt[k]=v;if(k==='meter')opt.shift=0;refresh()};
$('detail').onchange=e=>redo('detail',+e.target.value);$('meterSel').onchange=e=>redo('meter',+e.target.value);$('shift').onclick=()=>redo('shift',(opt.shift+1)%opt.meter);$('half').onclick=()=>redo('scale',Math.min(4,opt.scale*2));$('dbl').onclick=()=>redo('scale',Math.max(.25,opt.scale/2));
function openEdit(i){if(live||song.demo)return;editing=i;$('edit').value=shown(song.bars[i].c);$('seek').hidden=!fileURL&&!ytSong;$('dlg').returnValue='';$('dlg').showModal();$('edit').select()}
$('dlg').onclose=()=>{const v=$('dlg').returnValue,b=song.bars[editing];if(!b)return;
  if(v==='seek'){if(fileURL){$('player').currentTime=b.t;$('player').play().catch(()=>{})}else{yt.seekTo(b.t,true);yt.playVideo()}}
  if(v==='ok'){const c=transpose($('edit').value.trim().replace(/\s+/g,' ').replace(/(^|[\s/])([a-g])/g,(_,a,l)=>a+l.toUpperCase()),-song.tr,false);if(c!==b.c){hist.push([editing,b.c]);b.c=c;draw()}}};
$('undo').onclick=()=>{const h=hist.pop();if(h){song.bars[h[0]].c=h[1];draw()}};
$('save').onclick=()=>{song.id??=Date.now();song.title=$('title').value.trim()||'שיר ללא שם';$('title').value=song.title;const c=structuredClone(song),i=lib.findIndex(s=>s.id===song.id);if(i<0)lib.unshift(c);else lib[i]=c;const ok=persist();draw();flash('save',ok?'נשמר':'השמירה נכשלה')};
const flash=(i,t)=>{const b=$(i);b.dataset.t??=b.textContent;b.textContent=t;setTimeout(()=>b.textContent=b.dataset.t,1800)};
$('share').onclick=async()=>{let o=`${$('title').value||'צ\'ארט אקורדים'}\n${keyName()}, ${song.bpm} BPM\n`;for(let i=0;i<song.bars.length;i+=4)o+='\n| '+song.bars.slice(i,i+4).map(b=>shown(b.c)||'-').join(' | ')+' |';
  try{if(PHONE&&navigator.share)await navigator.share({text:o});else{await navigator.clipboard.writeText(o);flash('share','הועתק')}}catch(e){if(e.name!=='AbortError')flash('share','לא הצליח')}};
$('print').onclick=()=>print();
setInterval(()=>{if(live||(!fileURL&&!ytSong))return;const t=(fileURL?$('player').currentTime:yt?.getCurrentTime?.()||0)+.05;let k=-1,q=-1;song.bars.forEach((b,i)=>{if(b.t<=t)k=i});[...$('chart').children].forEach((e,i)=>e.classList.toggle('on',i===k));
  $('strip').hidden=!ytSong;if(ytSong){song.marks.forEach((m,i)=>{if(m.t<=t)q=i});$('now').textContent=shown(song.marks[q]?.c||'')||'–';$('next').textContent=shown(song.marks[q+1]?.c||'')}},100);
draw();if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
