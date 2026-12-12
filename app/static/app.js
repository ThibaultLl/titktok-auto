const $=id=>document.getElementById(id);
let socket, audioContext, masterGain, musicTrack;
const royalVoice=new Audio();
let spokenAudience, pendingVoice;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function render(s,tick=false){
  if(!s)return;
  const liveStatus=$('tiktokStatus');
  const labels={connected:'TIKTOK CONNECTÉ',connecting:'CONNEXION TIKTOK…',reconnecting:'TIKTOK · RECONNEXION…',live_offline:'LIVE TIKTOK NON DÉTECTÉ',not_configured:'TIKTOK NON CONFIGURÉ'};
  liveStatus.lastChild.textContent=' '+(labels[s.tiktok_status]||'TIKTOK INDISPONIBLE');
  liveStatus.classList.toggle('offline',s.tiktok_status!=='connected');
  $('graced').textContent=s.graced;$('jailed').textContent=s.jailed;$('likes').textContent=s.likes;$('likeGoal').textContent=s.like_goal;
  $('meterFill').style.width=Math.min(100,s.likes/s.like_goal*100)+'%';$('queueCount').textContent=s.queue_count;
  $('lawGoal').textContent=s.law_gift_goal;
  if(!tick&&s.laws){
    $('lawList').replaceChildren(...s.laws.map(law=>{
      const item=document.createElement('li');
      item.textContent=law;
      return item;
    }));
  }
  $('stage').classList.toggle('coup',!!s.usurper_seconds);
  const c=s.current;
  if(!tick&&c){
    $('personTitle').textContent=c.titre_sujet||'SUJET DU ROYAUME';$('personName').textContent=c.username;
    $('request').textContent=c.message;$('sentence').textContent=c.sentence||'';
    const av=$('avatar');av.innerHTML=c.avatar?`<img src="${esc(c.avatar)}" referrerpolicy="no-referrer">`:esc((c.username||'?').slice(0,1).toUpperCase());
    const stamp=$('seal');stamp.className='verdict-stamp '+(c.verdict==='GRACE'?'grace':c.verdict==='CACHOT'?'cachot':c.verdict==='PENDING'?'pending':'');
    $('sealText').textContent=c.verdict==='GRACE'?'GRÂCE':c.verdict==='CACHOT'?'CACHOT':c.verdict==='PENDING'?'LE ROI DÉLIBÈRE':'EN ATTENTE';
    $('sealIcon').textContent=c.verdict==='CACHOT'?'⚖':'♛';
  }else if(!tick&&!c){
    $('personTitle').textContent='NOUVELLE AUDIENCE';$('personName').textContent='Le Roi attend vos requêtes';
    $('request').textContent='Écris ta requête dans le chat pour comparaître.';$('sentence').textContent='';
    $('avatar').textContent='?';$('seal').className='verdict-stamp';$('sealText').textContent='EN ATTENTE';$('sealIcon').textContent='♛';
  }
  if(window.KingdomScene)window.KingdomScene.update(s);
}

function tone(freq,start,duration,volume=.07,type='triangle'){
  if(!audioContext||!masterGain)return;
  const osc=audioContext.createOscillator(),gain=audioContext.createGain(),filter=audioContext.createBiquadFilter();
  osc.type=type;osc.frequency.setValueAtTime(freq,start);filter.type='lowpass';filter.frequency.value=2100;
  gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(volume,start+.025);gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
  osc.connect(filter);filter.connect(gain);gain.connect(masterGain);osc.start(start);osc.stop(start+duration+.03);
}
function pluck(freq,start,volume=.06){tone(freq,start,.72,volume,'triangle');tone(freq*2.01,start,.36,volume*.28,'sine')}
function startMusic(){
  musicTrack=$('backgroundMusic');musicTrack.volume=.27;
  const attempt=musicTrack.play();if(attempt?.catch)attempt.catch(()=>{});
}
function unlockAudio(){
  if(!audioContext){audioContext=new(window.AudioContext||window.webkitAudioContext)();masterGain=audioContext.createGain();masterGain.gain.value=.65;masterGain.connect(audioContext.destination)}
  audioContext.resume().catch(()=>{});if(!musicTrack||musicTrack.paused)startMusic();
  if(pendingVoice)playRoyalVoice(pendingVoice);
}

function setSpeaking(active){
  if(musicTrack)musicTrack.volume=active?.08:.27;
  window.KingdomScene?.setSpeaking(active);
}
royalVoice.addEventListener('playing',()=>setSpeaking(true));
for(const event of ['pause','ended','error']){
  royalVoice.addEventListener(event,()=>setSpeaking(false));
}
function playRoyalVoice(audience){
  if(!audience?.voice_url||spokenAudience===audience.id)return;
  spokenAudience=audience.id;
  pendingVoice=null;
  royalVoice.src=audience.voice_url;
  royalVoice.play().catch(error=>{
    if(spokenAudience!==audience.id)return;
    if(error.name==='NotAllowedError'){
      spokenAudience=null;
      pendingVoice=audience;
    }else{
      console.warn('Lecture de la voix royale impossible',error);
    }
  });
}
async function optionalSound(name){
  if(!optionalSound.available)optionalSound.available={};
  if(optionalSound.available[name]===undefined){try{optionalSound.available[name]=(await fetch(`/static/sounds/${name}.mp3`,{method:'HEAD'})).ok}catch{optionalSound.available[name]=false}}
  if(optionalSound.available[name]){const a=new Audio(`/static/sounds/${name}.mp3`);a.volume=.55;a.play().catch(()=>{});return true}return false;
}
async function playEffect(kind){
  if(!audioContext)return;
  if(await optionalSound(kind))return;
  const now=audioContext.currentTime;
  if(kind==='cachot'){[196,146.83,110].forEach((f,i)=>tone(f,now+i*.14,.25,.12,'square'))}
  else if(kind==='revolt'){[110,130.81,98,146.83,87.31].forEach((f,i)=>tone(f,now+i*.11,.3,.16,'sawtooth'))}
  else [392,493.88,587.33,783.99].forEach((f,i)=>pluck(f,now+i*.105,.075));
}
function toast(text){const t=$('sceneToast');t.textContent=text;t.classList.remove('show');void t.offsetWidth;t.classList.add('show')}
function onEvent({event,data}){
  if(event==='revolt'){
    $('stage').classList.add('revolt');
    setTimeout(()=>$('stage').classList.remove('revolt'),2200);
    toast('RÉVOLTE PAYSANNE !');
    playEffect('revolt');
  }else if(event==='verdict'){
    const audience=data.current;
    window.KingdomScene?.react(audience.verdict,audience.id);
    if(audience.voice_url)playRoyalVoice(audience);
    else playEffect(audience.verdict==='GRACE'?'grace':'cachot');
  }else if(event==='coup'){
    toast(`${data.username} USURPE LE TRÔNE !`);
    playEffect('grace');
  }else if(event==='gift'){
    toast(`${data.username} OFFRE ${data.gift}${data.queued?' · PRIORITÉ':''}`);
  }else if(event==='follow'){
    toast(`BIENVENUE DANS LE ROYAUME, ${data.username} !`);
  }else if(event==='subscription'){
    toast(`${data.username} REJOINT LES FIDÈLES DE LA COUR !`);
    playEffect('grace');
  }else if(event==='law'){
    toast(`LOI ${data.slot} MODIFIÉE PAR ${data.author}`);
    window.KingdomScene?.react('LAW');
    playEffect('grace');
  }
  if(data&&typeof data.likes==='number'){
    if(pendingVoice&&data.current?.id!==pendingVoice.id)pendingVoice=null;
    render(data);
  }else if(event==='coup'){
    fetch('/api/state').then(r=>r.json()).then(render).catch(()=>{});
  }
}
function connect(){const proto=location.protocol==='https:'?'wss':'ws';socket=new WebSocket(`${proto}://${location.host}/ws`);socket.onmessage=e=>onEvent(JSON.parse(e.data));socket.onclose=()=>setTimeout(connect,1800)}
startMusic();document.addEventListener('pointerdown',unlockAudio,{once:true,passive:true});document.addEventListener('keydown',unlockAudio,{once:true});
fetch('/api/state').then(r=>r.json()).then(render);connect();
setInterval(()=>fetch('/api/state').then(r=>r.json()).then(s=>render(s,true)).catch(()=>{}),1000);
