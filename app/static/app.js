const $=id=>document.getElementById(id);
let socket, audioContext, masterGain, musicTrack;
const royalVoice=new Audio();
const danceTrack=$('danceTrack');
let speaking=false, dancing=false;
let spokenAudience, pendingVoice;
let banquetActive=false;
let lastCourtEventContent='', courtEffect='';
let shownCoup;
let lastSnapshot=0, lastAudience, lastLaws;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function render(s){
  if(!s||(s.snapshot_at&&s.snapshot_at<lastSnapshot))return;
  lastSnapshot=s.snapshot_at||lastSnapshot;
  const liveStatus=$('tiktokStatus');
  const labels={connected:'TIKTOK CONNECTÉ',connecting:'CONNEXION TIKTOK…',reconnecting:'TIKTOK · RECONNEXION…',live_offline:'LIVE TIKTOK NON DÉTECTÉ',not_configured:'TIKTOK NON CONFIGURÉ'};
  liveStatus.lastChild.textContent=' '+(labels[s.tiktok_status]||'TIKTOK INDISPONIBLE');
  liveStatus.classList.toggle('offline',s.tiktok_status!=='connected');
  $('graced').textContent=s.graced;$('jailed').textContent=s.jailed;$('likes').textContent=s.likes;$('likeGoal').textContent=s.like_goal;
  $('meterFill').style.width=Math.min(100,s.likes/s.like_goal*100)+'%';$('queueCount').textContent=s.queue_count;
  $('queueInAudience').hidden=!s.current;
  $('queueOverflow').hidden=!s.queue_dropped;
  $('queueOverflow').textContent=s.queue_dropped?`${s.queue_dropped} requêtes refusées faute de place`:'';
  $('lawGoal').textContent=s.law_gift_goal;
  const lawKey=JSON.stringify(s.laws);
  if(s.laws&&lawKey!==lastLaws){
    lastLaws=lawKey;
    $('lawList').replaceChildren(...s.laws.map(law=>{
      const item=document.createElement('li');
      item.textContent=law;
      return item;
    }));
  }
  $('stage').classList.toggle('coup',!!s.usurper_seconds);
  if(s.coup&&s.coup.id!==shownCoup){
    shownCoup=s.coup.id;
    const stage=$('stage');
    stage.classList.remove('stage-coup');
    void stage.offsetWidth;
    stage.classList.add('stage-coup');
    toast(`${s.coup.to} PREND LA COURONNE !`);
    if(royalVoice.paused)playEffect('revolt');
  }
  if(!s.coup)$('stage').classList.remove('stage-coup');
  renderBanquet(s);
  renderCourtEvent(s.court_event,s.court_effect,s.court_effect_elapsed);
  const c=s.current;
  const audienceKey=c?`${c.id}:${c.verdict}`:'idle';
  const changed=lastAudience!==audienceKey;
  lastAudience=audienceKey;
  if(pendingVoice&&pendingVoice.kind!=='follow'&&c?.id!==pendingVoice.id)pendingVoice=null;
  if(changed&&c){
    $('personTitle').textContent=c.titre_sujet||'SUJET DU ROYAUME';$('personName').textContent=c.username;
    $('request').textContent=c.message;$('sentence').textContent=c.sentence||'';
    const av=$('avatar');av.innerHTML=c.avatar?`<img src="${esc(c.avatar)}" referrerpolicy="no-referrer">`:esc((c.username||'?').slice(0,1).toUpperCase());
    const stamp=$('seal');stamp.className='verdict-stamp '+(c.verdict==='GRACE'?'grace':c.verdict==='CACHOT'?'cachot':c.verdict==='PENDING'?'pending':'');
    $('sealText').textContent=c.appointed?'GARDE NOMMÉ':c.verdict==='GRACE'?'GRÂCE':c.verdict==='CACHOT'?'CACHOT':c.verdict==='PENDING'?'LE ROI DÉLIBÈRE':'EN ATTENTE';
    $('sealIcon').textContent=c.verdict==='CACHOT'?'⚖':'♛';
  }else if(changed&&!c){
    $('personTitle').textContent='NOUVELLE AUDIENCE';$('personName').textContent='Le Roi attend vos requêtes';
    $('request').textContent='Écris ta requête dans le chat pour comparaître.';$('sentence').textContent='';
    $('avatar').textContent='?';$('seal').className='verdict-stamp';$('sealText').textContent='EN ATTENTE';$('sealIcon').textContent='♛';
  }
  if(window.KingdomScene)window.KingdomScene.update(s);
  if(changed&&c&&c.verdict!=='PENDING'){
    window.KingdomScene?.react(c.verdict,c.id);
    if(c.voice_url)playRoyalVoice(c);
    else playEffect(c.verdict==='GRACE'?'grace':'cachot');
  }
}

function renderBanquet(state){
  const active=Boolean(state.banquet_active);
  const goal=state.banquet_goal||5;
  const count=state.banquet_progress||0;
  $('banquetTitle').textContent=active?'🎉 Banquet ouvert !':'🎁 Banquet royal';
  $('banquetCounter').textContent=active?'La cour est en fête':`${count} / ${goal} cadeaux`;
  $('banquetTrack').setAttribute('aria-valuemax',String(goal));
  $('banquetTrack').setAttribute('aria-valuenow',String(active?goal:count));
  $('banquetFill').style.width=`${active?100:count/goal*100}%`;
  const thanks=$('giftThanks');
  const gift=state.last_gift;
  thanks.hidden=!gift;
  thanks.textContent=gift?`Merci ${gift.username} · ${gift.gift}${gift.count>1?` ×${gift.count}`:''}`:'';
  $('stage').classList.toggle('banquet',active);
  if(active!==banquetActive){
    banquetActive=active;
    window.KingdomScene?.setBanquet(active);
    if(active&&royalVoice.paused)playEffect('banquet');
  }
}

function renderCourtEvent(challenge,effect='',elapsed=0){
  const card=$('courtEvent');
  card.hidden=!challenge;
  if(challenge){
    const timer=challenge.result?'':`${challenge.seconds} s`;
    if($('courtEventTimer').textContent!==timer)$('courtEventTimer').textContent=timer;
    const contentKey=JSON.stringify([challenge.id,challenge.result,challenge.counts]);
    if(contentKey!==lastCourtEventContent){
      lastCourtEventContent=contentKey;
      const title=challenge.result||challenge.title;
      if($('courtEventTitle').textContent!==title)$('courtEventTitle').textContent=title;
      $('courtEventInstruction').textContent=challenge.instruction||'';
      $('courtEventChoices').replaceChildren(...(challenge.commands||[]).map((command,index)=>{
        const choice=document.createElement('span');
        const count=challenge.counts[index];
        choice.textContent=`${command} · ${count}${challenge.target?`/${challenge.target}`:''}`;
        return choice;
      }));
    }
  }
  if(effect!==courtEffect){
    courtEffect=effect;
    window.KingdomScene?.setCourtEffect(effect,elapsed);
    if(elapsed<1.5&&royalVoice.paused&&!dancing){
      if(effect==='parade')playEffect('banquet');
      if(effect==='chickens'||effect==='barrels')playEffect(effect);
    }
  }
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
  musicTrack=$('backgroundMusic');mixAudio();
  const attempt=musicTrack.play();if(attempt?.catch)attempt.catch(()=>{});
}
function unlockAudio(){
  if(!audioContext){audioContext=new(window.AudioContext||window.webkitAudioContext)();masterGain=audioContext.createGain();masterGain.gain.value=.65;masterGain.connect(audioContext.destination)}
  audioContext.resume().catch(()=>{});if(!musicTrack||musicTrack.paused)startMusic();
  if(pendingVoice)playRoyalVoice(pendingVoice);
}

function mixAudio(){
  if(musicTrack)musicTrack.volume=dancing?0:speaking?.08:.27;
  royalVoice.volume=dancing?.22:1;
}
function setSpeaking(active){
  speaking=active;
  mixAudio();
  window.KingdomScene?.setSpeaking(active);
}
function setDancing(active){
  dancing=active;
  mixAudio();
  window.KingdomScene?.setDanceTrack(active?danceTrack:null);
}
danceTrack.addEventListener('playing',()=>setDancing(true));
for(const event of ['pause','ended','error','waiting']){
  danceTrack.addEventListener(event,()=>setDancing(false));
}
function playDance(){
  if(!danceTrack.paused&&!danceTrack.ended)return;
  danceTrack.play().catch(error=>console.warn('Lecture d’Allo Doudou impossible',error));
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
  else if(kind==='banquet'){[392,523.25,659.25,783.99,1046.5].forEach((f,i)=>pluck(f,now+i*.13,.09))}
  else if(kind==='chickens'){[615,820,695,880].forEach((f,i)=>tone(f,now+i*.1,.11,.08,'triangle'))}
  else if(kind==='barrels'){[132,97,84,66].forEach((f,i)=>tone(f,now+i*.14,.16,.13,'triangle'))}
  else [392,493.88,587.33,783.99].forEach((f,i)=>pluck(f,now+i*.105,.075));
}
function toast(text){const t=$('sceneToast');t.textContent=text;t.classList.remove('show');void t.offsetWidth;t.classList.add('show')}
function onEvent({event,data}){
  if(event==='allo_doudou'){
    playDance();
  }else if(event==='revolt'){
    $('stage').classList.add('revolt');
    setTimeout(()=>$('stage').classList.remove('revolt'),2200);
    toast('RÉVOLTE PAYSANNE !');
    playEffect('revolt');
  }else if(event==='follow'){
    toast(`BIENVENUE DANS LE ROYAUME, ${data.username} !`);
  }else if(event==='follow_voice'){
    window.KingdomScene?.react('FOLLOW');
    playRoyalVoice(data);
  }else if(event==='subscription'){
    toast(`${data.username} REJOINT LES FIDÈLES DE LA COUR !`);
    playEffect('grace');
  }else if(event==='law'){
    toast(`LOI ${data.slot} MODIFIÉE PAR ${data.author}`);
    window.KingdomScene?.react('LAW');
    playEffect('grace');
  }
  if(data&&typeof data.likes==='number'){
    render(data);
  }
}
function connect(){const proto=location.protocol==='https:'?'wss':'ws';socket=new WebSocket(`${proto}://${location.host}/ws`);socket.onmessage=e=>onEvent(JSON.parse(e.data));socket.onclose=()=>setTimeout(connect,1800)}
startMusic();document.addEventListener('pointerdown',unlockAudio,{once:true,passive:true});document.addEventListener('keydown',unlockAudio,{once:true});
const refreshState=()=>fetch('/api/state',{cache:'no-store'}).then(r=>r.json()).then(render).catch(()=>{});
refreshState();connect();
setInterval(refreshState,1000);
