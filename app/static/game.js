import * as THREE from 'three';

const canvas = document.getElementById('world');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9c7e4');
scene.fog = new THREE.Fog('#a9c7e4', 17, 40);
const camera = new THREE.PerspectiveCamera(36, 9 / 16, 0.1, 80);
camera.position.set(0, 9.4, 17.5);
camera.lookAt(0, 2.2, -0.5);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const ambient = new THREE.HemisphereLight('#e5f1ff', '#68506a', 2.25);
scene.add(ambient);
const sun = new THREE.DirectionalLight('#fff0cb', 3.2);
sun.position.set(-7, 13, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -13; sun.shadow.camera.right = 13;
sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -13;
sun.shadow.bias = -0.0004;
scene.add(sun);

const mat = (color, roughness = 1) => new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
const M = {
  grass: mat('#9caa62'), grass2: mat('#899653'), stone: mat('#a69d91'), stoneLight: mat('#c8b9a2'),
  mortar: mat('#837e79'), wood: mat('#704b37'), woodLight: mat('#9d7049'), roof: mat('#67415b'), roof2: mat('#814d52'),
  wall: mat('#e0c58f'), wall2: mat('#c9a477'), dark: mat('#27324e'), gold: mat('#efc34f', .55),
  blue: mat('#416a88'), green: mat('#52765c'), red: mat('#a84d4f'), cream: mat('#f3e5c4'), skin: mat('#d79e70'),
  shadow: mat('#343344'), iron: mat('#555b66', .62), window: mat('#f8cf74', .4), flag: mat('#bb4852'),
  leather: mat('#493047'), paleSkin: mat('#efb78d'), deepSkin: mat('#a96f50'),
  rose: mat('#b86e61'), beard: mat('#71432c'), silver: mat('#bfcad4', .55),
};
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
const cylinderGeo = (r1, r2, h, n = 6) => new THREE.CylinderGeometry(r1, r2, h, n);

function box(parent, x, y, z, w, h, d, material, cast = true) {
  const mesh = new THREE.Mesh(boxGeo, material);
  mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
  mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function roof(parent, x, y, z, w, h, d, material) {
  const g = new THREE.BufferGeometry();
  const v = new Float32Array([
    -w/2,0,-d/2, w/2,0,-d/2, 0,h,-d/2,
    -w/2,0,d/2, w/2,0,d/2, 0,h,d/2,
  ]);
  g.setAttribute('position', new THREE.BufferAttribute(v, 3));
  g.setIndex([0,2,1, 3,4,5, 0,3,5,0,5,2, 2,5,4,2,4,1, 0,1,4,0,4,3]);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material); mesh.position.set(x,y,z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function house(x, z, width, height, wall, roofColor, seed = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  box(g,0,height/2,0,width,height,width*.72,wall);
  box(g,0,.2,width*.37,width*.43,.4,.06,M.wood);
  box(g,0,.18,width*.408,width*.31,.32,.035,M.woodLight);
  box(g,0,.18,width*.431,width*.045,.32,.025,M.iron);
  for (const side of [-1,1]) {
    box(g,side*width*.31,height*.55,width*.38,width*.13,height*.2,.04,M.wood);
    box(g,side*width*.31,height*.55,width*.405,width*.075,height*.15,.03,M.window);
    box(g,side*width*.31,height*.55,width*.423,.025,height*.17,.025,M.wood);
  }
  roof(g,0,height-.03,0,width*1.17,height*.62,width*.88,roofColor);
  box(g,0,height*.31,width*.52,width*1.21,.17,.13,M.wood);
  if (seed % 2 === 0) {
    box(g,-width*.28,height*.8,width*.42,.12,.17,.1,M.gold);
    box(g,width*.28,height*.8,width*.42,.12,.17,.1,M.gold);
  }
  return g;
}

const ground = new THREE.Mesh(new THREE.PlaneGeometry(42, 48), M.grass);
ground.rotation.x = -Math.PI/2; ground.position.set(0,-.16,-3); ground.receiveShadow = true; scene.add(ground);
// Stone road and hand-laid square pavers
box(scene,0,-.04,3.8,7.1,.24,19,M.mortar,false);
for (let row = 0; row < 17; row++) {
  for (let col = 0; col < 7; col++) {
    const x = -3.1 + col*.92 + (row%2)*.28;
    const z = -4.7 + row*.99;
    if (x > 3.25) continue;
    const p = box(scene,x,.11,z,.82,.16,.87,(row+col)%3===0?M.stoneLight:M.stone);
    p.rotation.y = ((row*3+col)%4)*.018;
  }
}
// Small village houses frame the public square
house(-7,-3.3,5.1,5.4,M.wall,M.roof,0);
house(7.1,-3.7,5.4,5.7,M.wall2,M.roof2,1);
house(-6,4.7,4.4,4.8,M.wall2,M.roof2,2);
house(7,5.2,4.7,4.5,M.wall,M.roof,3);
house(0,-8.7,7.4,6.6,M.wall,M.roof2,4);

// Royal platform, steps, and the carved judge's bench
box(scene,1.05,.08,-2.1,5.2,.35,3.7,M.wood);
box(scene,1.05,.29,-2.1,4.9,.14,3.48,M.gold);
box(scene,1.05,.43,-2.1,4.55,.18,3.12,M.woodLight);
box(scene,1.2,1.18,-3.05,3.2,1.25,.8,M.wood);
box(scene,1.2,1.82,-3.05,3.55,.16,1.05,M.gold);
box(scene,1.2,1.43,-2.61,2.95,.42,.12,M.woodLight);
for(let i=0;i<3;i++) box(scene,-.1-i*.1,.25+i*.12,.2-i*.47,3.9-i*.35,.22,1.02,M.stoneLight);
// Royal canopy, finials and banners
box(scene,1.2,3.05,-3.2,4.8,.22,1.8,M.red);
box(scene,1.2,3.18,-3.2,4.3,.12,1.55,M.gold);
for(const x of [-.9,3.3]){box(scene,x,2.55,-3.3,.16,3.5,.16,M.wood);const f=new THREE.Mesh(cylinderGeo(.36,0,.62,4),M.flag);f.position.set(x,3.5,-3.3);f.rotation.y=Math.PI/4;scene.add(f)}

// Low-poly fir trees and warm lanterns around the square
function tree(x,z,s=1){
  box(scene,x,.65*s,z,.34*s,1.3*s,.34*s,M.wood);
  for(let i=0;i<3;i++){const c=new THREE.Mesh(cylinderGeo(0,.92*s,.95*s,5),i===1?M.green:M.blue);c.position.set(x,(1.25+i*.58)*s,z);c.castShadow=true;scene.add(c)}
}
for(const p of [[-9,-6,1.35],[9,-7,1.5],[-9,2,1.2],[9,1,1.25],[-7,9,1.1],[7,10,1.15]])tree(...p);
function lantern(x,z){
  box(scene,x,.95,z,.12,1.9,.12,M.wood);box(scene,x,1.92,z,.62,.56,.58,M.wood);
  box(scene,x,1.95,z+.31,.35,.32,.04,M.window);box(scene,x,2.25,z,.72,.1,.68,M.iron);
  const lamp=new THREE.PointLight('#ffd77c',1.8,5);lamp.position.set(x,2,z);scene.add(lamp);
}
lantern(-4,.2);lantern(5.2,.4);lantern(-5,-5);

const labelLayer=document.getElementById('sceneLabels');
function createLabel(text, style=''){
  const label=document.createElement('span');
  label.className=`scene-label ${style}`;
  label.textContent=text;
  labelLayer.append(label);
  return label;
}

function buildCell(x,z){
  const cell=new THREE.Group();
  cell.position.set(x,0,z);
  scene.add(cell);
  box(cell,0,.20,0,1.66,.14,1.56,M.stoneLight);
  box(cell,0,.85,-.71,1.58,1.22,.19,M.stone);
  for(const side of [-1,1]){
    for(const depth of [-.7,.7]){
      box(cell,side*.77,1.24,depth,.16,2.1,.16,M.stone);
    }
    box(cell,side*.77,2.19,0,.22,.21,1.6,M.stoneLight);
    for(const depth of [-.42,-.14,.14,.42]){
      box(cell,side*.77,1.23,depth,.065,1.92,.065,M.iron);
    }
  }
  box(cell,0,2.15,.70,1.65,.28,.22,M.stoneLight);
  const door=new THREE.Group();
  door.position.set(-.69,.27,.71);
  cell.add(door);
  for(let i=0;i<6;i++)box(door,i*.27, .93,0,.07,1.83,.07,M.iron);
  for(const y of [.11,1.7])box(door,.67,y,0,1.4,.09,.075,M.iron);
  box(door,1.18,.85,.063,.17,.13,.09,M.gold);
  return door;
}

function hash(s=''){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
function character(name, opts={}){
  const h=hash(name), colors=[M.blue,M.green,M.red,M.roof2,M.dark,M.woodLight];
  const group=new THREE.Group();
  const scale=opts.king?1.38:.92;
  group.scale.setScalar(scale);
  const torso=new THREE.Group();torso.position.y=1.05;group.add(torso);
  const cloth=opts.king?M.dark:opts.guard?M.blue:colors[h%colors.length];
  const trim=opts.king?M.gold:opts.guard?M.silver:(h%2?M.cream:M.leather);
  const skin=opts.king?M.paleSkin:[M.skin,M.paleSkin,M.deepSkin][h%3];
  box(torso,0,0,0,.82,.9,.48,cloth);
  box(torso,0,.38,.245,.47,.12,.07,trim);
  box(torso,0,-.15,.027,.88,.13,.53,M.leather);
  box(torso,.11,-.15,.308,.21,.17,.065,trim);
  box(torso,.11,-.15,.35,.12,.085,.025,M.leather);
  const sash=box(torso,0,.13,.28,.13,.48,.07,opts.king?M.red:trim);
  sash.rotation.z=-.49;
  for(let i=0;i<3;i++)box(torso,.16,.05+i*.10,.284,.055,.05,.06,trim,false);
  box(torso,0,-.37,.25,.68,.07,.07,trim,false);
  const cape=box(torso,0,-.13,-.29,.87,.94,.10,opts.king?M.red:cloth);
  if(opts.king)box(torso,0,.32,-.16,.98,.18,.42,M.cream);
  const head=new THREE.Group();
  head.position.y=.79;
  torso.add(head);
  box(head,0,0,0,.66,.64,.59,skin);
  for(const side of [-1,1]){
    box(head,side*.35,-.01,-.015,.095,.15,.19,skin);
    box(head,side*.23,-.083,.302,.13,.075,.025,M.rose,false);
    const brow=box(head,side*.145,.135,.315,.16,.052,.04,M.beard,false);
    brow.rotation.z=side*(opts.king?.24:.08);
  }
  const eyes=new THREE.Group();
  eyes.position.y=.06;
  head.add(eyes);
  for(const side of [-1,1]){
    box(eyes,side*.145,0,.307,.145,.097,.04,M.cream,false);
    box(eyes,side*.145+.015,-.005,.338,.065,.076,.025,M.dark,false);
    box(eyes,side*.145+.027,.014,.355,.020,.023,.012,M.cream,false);
  }
  box(head,0,-.035,.336,.12,.13,.13,skin);
  box(head,0,.296,-.043,.70,.16,.65,M.beard);
  const mouth=box(head,0,-.15,.34,.15,.04,.035,M.leather,false);
  if(opts.king||h%3===0){
    box(head,0,-.247,.26,.45,.16,.16,opts.king?M.silver:M.beard);
    for(const side of [-1,1])box(head,side*.12,-.115,.347,.15,.06,.075,opts.king?M.silver:M.beard,false);
  }
  if(opts.king){
    box(head,0,.355,0,.74,.16,.73,M.gold);
    for(let i=-1;i<=1;i++)box(head,i*.24,.49,.28,.10,.23,.13,M.gold);
    box(head,0,.39,.39,.13,.105,.055,M.red);
  }else if(opts.guard){
    box(head,0,.33,-.03,.76,.26,.7,M.iron);
    box(head,0,.18,.31,.81,.105,.17,M.silver);
    box(head,0,.48,-.055,.15,.13,.45,M.blue);
    for(const side of [-1,1])box(head,side*.35,.07,-.03,.12,.43,.57,M.iron);
  }else if(h%2){
    const hat=new THREE.Mesh(cylinderGeo(.08,.38,.42,5),colors[(h+2)%colors.length]);
    hat.position.set(0,.52,0);head.add(hat);
    box(head,0,.335,.04,.75,.10,.73,M.leather);
    box(head,.19,.41,.42,.12,.08,.03,trim,false);
  }
  const arms=[-1,1].map(side=>{
    const arm=new THREE.Group();
    arm.position.set(side*.51,.28,0);
    torso.add(arm);
    box(arm,0,-.07,0,.29,.25,.35,trim);
    box(arm,0,-.26,0,.22,.5,.25,cloth);
    box(arm,0,-.43,0,.245,.09,.28,trim,false);
    box(arm,0,-.55,.04,.22,.17,.23,skin);
    return arm;
  });
  if(opts.king){
    box(arms[0],0,-.52,.23,.065,.67,.065,M.gold);
    box(arms[0],0,-.18,.23,.16,.16,.16,M.red);
  }
  if(opts.guard){
    box(arms[0],-.07,-.32,.19,.37,.45,.10,M.iron);
    box(arms[0],-.07,-.32,.25,.28,.35,.045,M.blue);
    box(arms[0],-.07,-.32,.285,.10,.12,.035,M.gold);
    box(arms[1],0,-.11,.16,.07,1.58,.075,M.woodLight);
    const tip=new THREE.Mesh(cylinderGeo(0,.115,.29,4),M.silver);
    tip.position.set(0,.82,.16);
    arms[1].add(tip);
  }
  const legs=[-1,1].map(side=>{
    const leg=new THREE.Group();
    leg.position.set(side*.2,.59,0);
    box(leg,0,-.29,0,.28,.6,.34,M.dark);
    box(leg,0,-.51,.09,.31,.15,.46,M.iron);
    box(leg,0,-.45,.16,.21,.05,.34,trim,false);
    group.add(leg);
    return leg;
  });
  group.userData={torso,arms,legs,phase:(h%100)/12,head,mouth,eyes,cape,
                  label:createLabel(name,opts.king?'king-label':opts.guard?'guard-label':'')};
  return group;
}

const king=character('Roi Théobald',{king:true});king.position.set(1.2,.58,-1.95);scene.add(king);
const audienceActors=new Map();
let kingSpeaking=false, lastFrame, gestureUntil=0, kingMood='';
let danceTrack=null;
let prisonerId=null, cellOccupant=null;
const kingPosition=king.position.clone();
const guardPosts=[new THREE.Vector3(-.39,.51,-2.62),new THREE.Vector3(2.84,.51,-2.62)];
const guards=[null,null];
const galaxy=new THREE.Group();
galaxy.visible=false;
const star=new THREE.Mesh(new THREE.OctahedronGeometry(.26),new THREE.MeshBasicMaterial({color:'#fff0bc'}));
const wave=new THREE.Mesh(new THREE.TorusGeometry(.24,.027,6,24),new THREE.MeshBasicMaterial({
  color:'#e2a2ff',transparent:true,opacity:.8,depthWrite:false,
}));
galaxy.add(star,wave);
scene.add(galaxy);
let coupStart=null,lastCoupId='',rulerName='Roi Théobald',rulerTimer='',rulerUsurping=false;
const arrival=new THREE.Vector3(-1.55,.19,6.6);
const queueSlot=index=>new THREE.Vector3(-2.58+index*.29,.19,-.55+index*1.05);
const queueGate=new THREE.Vector3(-2.48,.19,1.05);
const stairBase=new THREE.Vector3(-.25,.19,1.03);
const stairs=[
  new THREE.Vector3(-.25,.36,.53),
  new THREE.Vector3(-.25,.48,.06),
  new THREE.Vector3(-.25,.60,-.41),
];
const podium=new THREE.Vector3(-.25,.52,-1.10);
const graceExit=new THREE.Vector3(5.2,.12,1.15);
const cellSeat=new THREE.Vector3(-2.75,.27,-3.05);
const cellDoor=buildCell(cellSeat.x,cellSeat.z);
const cellAisle=new THREE.Vector3(-1.65,.19,1.08);
const cellWaiting=new THREE.Vector3(-1.65,.19,-1.85);
const cellThreshold=new THREE.Vector3(cellSeat.x,.19,-1.85);
const cellRelease=new THREE.Vector3(-3.74,.19,-1.85);
const cellExit=new THREE.Vector3(-5.1,.12,-.12);
const projectedLabel=new THREE.Vector3();
const confettiMaterial=new THREE.MeshBasicMaterial({ color: '#ffffff' });
const confetti=new THREE.InstancedMesh(boxGeo,confettiMaterial,56);
const confettiPiece=new THREE.Object3D();
const confettiColors=['#ffce61','#ffdce9','#ff6b60','#76dad0','#a4a8ff'];
let banquetSince=null;
let giftBanquet=false;
let courtEffect='';
let courtEffectStarted=0;
confetti.visible=false;
confetti.frustumCulled=false;
for(let i=0;i<confetti.count;i++){
  confetti.setColorAt(i,new THREE.Color(confettiColors[i%confettiColors.length]));
}
scene.add(confetti);

function buildChicken(index){
  const bird=new THREE.Group();
  const feathers=[M.cream,M.woodLight,M.paleSkin][index%3];
  box(bird,0,.40,0,.33,.31,.47,feathers);
  box(bird,0,.54,.24,.22,.33,.22,feathers);
  box(bird,0,.58,.39,.13,.09,.13,M.gold);
  box(bird,0,.74,.24,.12,.14,.18,M.red);
  box(bird,0,.44,.33,.09,.11,.08,M.red);
  box(bird,0,.52,-.30,.16,.28,.19,feathers).rotation.x=-.48;
  const wings=[];
  const feet=[];
  for(const side of [-1,1]){
    box(bird,side*.114,.62,.284,.026,.051,.056,M.dark,false);
    wings.push(box(bird,side*.18,.41,-.015,.09,.21,.33,feathers));
    const foot=new THREE.Group();
    foot.position.set(side*.09,.30,0);
    box(foot,0,-.09,0,.04,.22,.04,M.gold);
    box(foot,0,-.20,.04,.09,.035,.15,M.gold);
    feet.push(foot);
    bird.add(foot);
  }
  bird.visible=false;
  scene.add(bird);
  return {bird,wings,feet};
}

function buildBarrel(){
  const prop=new THREE.Group();
  const roller=new THREE.Group();
  const drum=new THREE.Group();
  drum.rotation.z=Math.PI/2;
  prop.add(roller);
  roller.add(drum);
  const body=new THREE.Mesh(cylinderGeo(.43,.43,.72,12),M.woodLight);
  body.castShadow=true;
  drum.add(body);
  const hoopGeometry=cylinderGeo(.45,.45,.085,12);
  for(const height of [-.24,.24]){
    const hoop=new THREE.Mesh(hoopGeometry,M.iron);
    hoop.position.y=height;
    drum.add(hoop);
  }
  for(const side of [-1,1]){
    box(drum,0,side*.366,0,.61,.038,.15,M.wood);
    const stave=box(drum,0,side*.372,0,.58,.039,.08,M.wood);
    stave.rotation.y=Math.PI/2;
  }
  prop.visible=false;
  prop.rotation.y=Math.atan2(-8.8,4.4);
  scene.add(prop);
  return {prop,roller};
}

const chickens=Array.from({length:6},(_,index)=>buildChicken(index));
const barrels=Array.from({length:4},()=>buildBarrel());
const movingProps=[];
for(let index=0;index<6;index++){
  const slot=queueSlot(index);
  box(scene,slot.x,.196,slot.z,.7,.018,.12,M.gold,false);
}
const particles=[];
for(let i=0;i<32;i++){
  const mesh=new THREE.Mesh(boxGeo,i%2?M.cream:M.stoneLight);
  mesh.scale.setScalar(.035+Math.random()*.045);mesh.position.set((Math.random()-.5)*18,Math.random()*8-1,(Math.random()-.5)*20-1);scene.add(mesh);
  particles.push({mesh,v:.3+Math.random()*.55,phase:Math.random()*Math.PI*2});
}

function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const pixelRatio = Math.min(2.5, Math.max(window.devicePixelRatio || 1, 1080 / width));
  renderer.setDrawingBufferSize(width, height, pixelRatio);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize',resize);resize();

function placeActor(person, role, target, verdict){
  let actor=audienceActors.get(person.id);
  const isNew=!actor;
  if(!actor){
    actor=character(person.username||'Sujet');
    actor.position.copy(role==='audience'?queueSlot(0):role==='cell'?cellSeat:arrival);
    if(role==='queue')actor.scale.setScalar(.62);
    if(role==='cell')actor.scale.setScalar(.71);
    audienceActors.set(person.id,actor);
    scene.add(actor);
  }
  const u=actor.userData;
  if(role==='queue'){
    u.target=target;
    u.route=[];
  }else if(role==='cell'){
    u.target=cellSeat;
    u.route=[];
  }else if(isNew||u.role!==role){
    u.target=queueGate;
    u.route=[stairBase,...stairs,podium];
  }
  u.role=role;
  u.verdict=verdict;
  return actor;
}

function walk(actor, role, route){
  const u=actor.userData;
  u.role=role;
  [u.target,...u.route]=route;
}

function setKingAppearance(name,usurping,timer){
  const kingLabel=`♛ ${name}${timer}`;
  if(king.userData.label.textContent!==kingLabel)king.userData.label.textContent=kingLabel;
  if(king.userData.isUsurper!==usurping){
    king.traverse(o=>{if(o.isMesh){o.userData.baseMaterial??=o.material;o.material=usurping&&o.userData.baseMaterial===M.gold?M.red:o.userData.baseMaterial}});
    king.userData.isUsurper=usurping;
  }
}

function update(data){
  rulerName=data?.sovereign?.name||'Roi Théobald';
  const remaining=data?.usurper_seconds||0;
  rulerTimer=remaining?` · ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`:'';
  rulerUsurping=Boolean(remaining);
  if(data.coup&&lastCoupId!==data.coup.id){
    lastCoupId=data.coup.id;
    coupStart=performance.now()/1000-Math.max(0,data.snapshot_at-data.coup.started_at);
    setKingAppearance(data.coup.from,data.coup.outgoing_usurper,'');
  }
  if(coupStart===null)setKingAppearance(rulerName,rulerUsurping,rulerTimer);
  for(const [index, post] of guardPosts.entries()){
    const viewer=data.guards?.[index];
    const id=viewer?.id||`guard-${index}`;
    if(guards[index]?.userData.id===id)continue;
    if(guards[index]){
      guards[index].userData.label.remove();
      scene.remove(guards[index]);
    }
    const guard=character(viewer?.username||'Garde royal',{guard:true});
    guard.userData.id=id;
    guard.userData.label.hidden=!viewer;
    guard.userData.entered=performance.now()/1000;
    guard.userData.viewer=Boolean(viewer);
    guard.position.copy(post);
    guard.rotation.y=index===0?.12:-.12;
    guard.scale.setScalar(.9);
    guards[index]=guard;
    scene.add(guard);
  }
  const queue=data?.queue||[];
  const visible=new Set();
  for(const [index, person] of queue.entries()){
    visible.add(person.id);
    placeActor(person,'queue',queueSlot(index));
  }
  if(data?.current?.id){
    visible.add(data.current.id);
    placeActor(data.current,'audience',podium,data.current.verdict);
  }
  const prisoner=data?.prisoner;
  prisonerId=prisoner?.id??null;
  if(prisonerId&&!audienceActors.has(prisonerId)){
    const actor=placeActor(prisoner,'cell',cellSeat,'CACHOT');
    if(audienceActors.has(cellOccupant)){
      actor.position.copy(cellWaiting);
      walk(actor,'cell-wait',[cellWaiting]);
    }else{
      cellOccupant=prisonerId;
    }
  }else if(!prisonerId){
    const occupant=audienceActors.get(cellOccupant);
    if(occupant?.userData.role==='cell'){
      walk(occupant,'cell-leaving',[cellThreshold,cellRelease,cellExit]);
    }
  }
  for(const [id, actor] of audienceActors){
    const u=actor.userData;
    if(visible.has(id)||u.role==='cell'||u.role==='cell-leaving'||u.role==='exit')continue;
    if(id===prisonerId){
      if(u.role!=='cell-wait'){
        walk(actor,'cell-wait',[...stairs.slice().reverse(),stairBase,cellAisle,cellWaiting]);
      }
    }else if(u.role==='audience'){
      walk(actor,'exit',[...stairs.slice().reverse(),stairBase,graceExit]);
    }else{
      walk(actor,'exit',[arrival]);
    }
  }
}

function animateCoup(now){
  king.position.x=kingPosition.x;
  king.position.y=kingPosition.y;
  king.rotation.z=0;
  king.visible=true;
  king.userData.label.hidden=false;
  galaxy.visible=false;
  if(coupStart===null)return;
  const elapsed=now-coupStart;
  const fall=THREE.MathUtils.smoothstep(elapsed,.72,1.48);
  king.position.y-=fall*.65;
  king.rotation.z=-fall*Math.PI*.57;
  king.userData.label.hidden=elapsed>=.72&&elapsed<1.85;
  king.visible=elapsed<1.48||elapsed>=1.85;
  if(elapsed<1.55){
    galaxy.visible=true;
    const travel=THREE.MathUtils.smoothstep(elapsed,0,.72);
    galaxy.position.set(kingPosition.x+2.35*(1-travel),kingPosition.y+1.55+3.1*(1-travel),kingPosition.z+.75);
    star.rotation.set(elapsed*8,elapsed*10,elapsed*4);
    star.visible=elapsed<.82;
    wave.visible=elapsed>=.65;
    const burst=THREE.MathUtils.smoothstep(elapsed,.65,1.55);
    wave.scale.setScalar(1+burst*7);
    wave.material.opacity=.85*(1-burst);
  }
  if(elapsed>=1.85){
    const rise=THREE.MathUtils.smoothstep(elapsed,1.85,3.15);
    setKingAppearance(rulerName,rulerUsurping,rulerTimer);
    king.position.x=kingPosition.x+(1-rise)*1.25;
    king.position.y=kingPosition.y-(1-rise)*.45;
    king.rotation.z=0;
  }
  if(elapsed>=3.15)coupStart=null;
}

function movePrisoners(){
  const next=audienceActors.get(prisonerId);
  if(!next||next.userData.role!=='cell-wait'||next.position.distanceTo(cellWaiting)>.05)return;
  if(cellOccupant){
    const previous=audienceActors.get(cellOccupant);
    if(previous&&previous.userData.role==='cell'){
      walk(previous,'cell-leaving',[cellThreshold,cellRelease,cellExit]);
    }
    if(previous&&previous.position.x>cellRelease.x+.07)return;
  }
  walk(next,'cell',[cellThreshold,cellSeat]);
  cellOccupant=prisonerId;
}

function positionLabel(label, position, height){
  projectedLabel.copy(position);
  projectedLabel.y+=height;
  projectedLabel.project(camera);
  const {x,y,z}=projectedLabel;
  label.hidden=Math.abs(x)>1||Math.abs(y)>1||z>1;
  if(!label.hidden){
    label.style.left=`${(x+1)*50}%`;
    label.style.top=`${(1-y)*50}%`;
    label.style.transform='translate(-50%, -100%)';
  }
}

function face(actor,x,z,dt){
  const heading=Math.atan2(x-actor.position.x,z-actor.position.z);
  const turn=heading-actor.rotation.y;
  actor.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(1,dt*10);
}

function animateBanquet(now){
  if(banquetSince===null)return;
  const elapsed=now-banquetSince;
  for(let i=0;i<confetti.count;i++){
    const time=(elapsed+i*.083)%2.5;
    const side=i%2?1:-1;
    const speed=.7+(i%9)*.13;
    const startX=side*(3.25+(i%4)*.1);
    const y=1.1+4.6*time-2.0*time*time;
    confettiPiece.position.set(startX-side*time*speed,y,-.6+(i%12)*.39);
    confettiPiece.rotation.set(i+time*5,time*4,i*.4+time*6);
    confettiPiece.scale.set(.12,.08,.026);
    confettiPiece.updateMatrix();
    confetti.setMatrixAt(i,confettiPiece.matrix);
  }
  confetti.instanceMatrix.needsUpdate=true;
}

function updateConfetti(){
  const active=giftBanquet||courtEffect==='parade';
  if(active===confetti.visible)return;
  confetti.visible=active;
  banquetSince=active?performance.now()/1000:null;
}

function animateCourtProps(now){
  const elapsed=now-courtEffectStarted;
  movingProps.length=0;
  for(const [index,{bird,wings,feet}] of chickens.entries()){
    const run=(elapsed-index*.63)/(3.6+index*.17);
    bird.visible=courtEffect==='chickens'&&run>=0&&run<1;
    if(!bird.visible)continue;
    const stride=elapsed*24+index;
    const swing=run*9+index*.6;
    bird.position.set(-5.65+11.3*run,.22+Math.abs(Math.sin(stride))*.14,2.1+index*.44+Math.sin(swing)*.67);
    bird.rotation.y=Math.atan2(11.3,Math.cos(swing)*6.03);
    wings.forEach((wing,i)=>wing.rotation.z=(i?1:-1)*(.28+Math.sin(stride)*.36));
    feet.forEach((foot,i)=>foot.rotation.x=Math.sin(stride)*(i?.88:-.88));
    movingProps.push(bird);
  }
  for(const [index,{prop,roller}] of barrels.entries()){
    const roll=(elapsed-index*1.08)/(3.35+index*.1);
    prop.visible=courtEffect==='barrels'&&roll>=0&&roll<1;
    if(!prop.visible)continue;
    const bounce=Math.abs(Math.sin(roll*Math.PI*5));
    prop.position.set(4.4-8.8*roll,.64+bounce*.2,-.05+4.4*roll+index*.42);
    roller.rotation.x=roll*23;
    movingProps.push(prop);
  }
}

function animate(t){
  const now=t*.001;
  const dt=Math.min(.05,now-(lastFrame??now));
  lastFrame=now;
  animateCourtProps(now);
  movePrisoners();
  const occupant=audienceActors.get(cellOccupant);
  const doorOpen=occupant&&(occupant.userData.role==='cell-leaving'||occupant.userData.route.length>0||
    occupant.position.distanceTo(cellSeat)>.05);
  cellDoor.rotation.y=THREE.MathUtils.lerp(cellDoor.rotation.y,doorOpen?1.45:0,Math.min(1,dt*9));
  for(const [id, actor] of audienceActors){
    const u=actor.userData;
    const scale=u.role==='queue'?.62:u.role.startsWith('cell')?.71:.92;
    actor.scale.setScalar(THREE.MathUtils.lerp(actor.scale.x,scale,Math.min(1,dt*4)));
    const distance=actor.position.distanceTo(u.target);
    u.walking=distance>.035;
    if(u.walking){
      face(actor,u.target.x,u.target.z,dt);
      const speed=u.role==='queue'?2.8:u.role.startsWith('cell')?3.7:4.8;
      actor.position.lerp(u.target,Math.min(1,speed*dt/distance));
    }else if(u.route.length){
      u.target=u.route.shift();
      u.walking=true;
    }else if(u.role==='exit'||u.role==='cell-leaving'){
      scene.remove(actor);
      u.label.remove();
      audienceActors.delete(id);
    }else if(u.role==='audience'){
      face(actor,king.position.x,king.position.z,dt);
    }else if(u.role==='cell'){
      face(actor,cellSeat.x,cellSeat.z+1,dt);
    }else{
      face(actor,stairBase.x,stairBase.z,dt);
    }
  }
  for(const [index, guard] of guards.entries()){
    if(!guard)continue;
    const approach=THREE.MathUtils.smoothstep(now-guard.userData.entered,0,1.2);
    guard.position.x=guardPosts[index].x+(index===0?-1:1)*(1-approach)*.75;
    guard.userData.walking=approach<1;
    guard.userData.reactionUntil=coupStart===null?0:coupStart+1.45;
    if(guard.userData.viewer)positionLabel(guard.userData.label,guard.position,2.58);
  }
  for(const c of [king,...guards,...audienceActors.values()]){
    if(!c)continue;
    const u=c.userData;
    if(!c.visible)continue;
    const stride=Math.sin(now*13+u.phase);
    const reacting=u.reactionUntil>now;
    const cheering=courtEffect==='parade'&&!u.walking&&(c===king||u.role==='queue');
    const bouncing=cheering||(reacting&&u.verdict==='GRACE');
    u.torso.position.y=1.05+(u.walking?Math.abs(stride)*.115:bouncing?Math.abs(stride)*.2:0);
    u.torso.rotation.z=u.walking?stride*.10:Math.sin(now*2.2+u.phase)*.055;
    u.torso.rotation.x=reacting&&u.verdict==='CACHOT'?.24:0;
    u.head.rotation.y=Math.sin(now*1.25+u.phase)*.18;
    u.head.rotation.x=Math.sin(now*2+u.phase)*.08;
    u.eyes.scale.y=(now+u.phase)%4.4<.13?.12:1;
    u.cape.rotation.x=u.walking?-.18+stride*.16:Math.sin(now*2.8+u.phase)*.09;
    u.legs.forEach((leg,i)=>leg.rotation.x=u.walking?stride*(i?-.55:.55):0);
    u.arms.forEach((arm,i)=>{
      arm.rotation.x=reacting||cheering?-.75+stride*.34:u.walking?stride*(i?.66:-.66):Math.sin(now*2.6+u.phase+i*Math.PI)*.23;
      arm.rotation.z=0;
    });
    const flinching=movingProps.some(prop=>prop.position.distanceToSquared(c.position)<(c===king?7.2:1.75));
    if(flinching)u.propReactionUntil=now+.34;
    if(u.propReactionUntil>now){
      const jump=Math.sin((u.propReactionUntil-now)*Math.PI/.34);
      u.torso.position.y+=.10+.26*jump;
      u.torso.rotation.z+=c.position.x<0?-.19:.19;
      u.arms.forEach((arm,i)=>{
        arm.rotation.x=-1.52;
        arm.rotation.z=i?.42:-.42;
      });
    }
    if(danceTrack){
      const step=danceTrack.currentTime*8.6+u.phase*.35;
      const sway=Math.sin(step);
      u.torso.position.y=1.05+Math.abs(sway)*.19;
      u.torso.rotation.z=sway*.19;
      u.head.rotation.x=Math.cos(step*2)*.14;
      u.legs.forEach((leg,i)=>leg.rotation.x=sway*(i?-.38:.38));
      u.arms.forEach((arm,i)=>{
        const side=i?1:-1;
        arm.rotation.x=-1.05+side*sway*.52;
        arm.rotation.z=side*(.42+.18*Math.cos(step));
      });
    }
  }
  king.userData.mouth.scale.y=.04*(kingSpeaking?1.5+Math.abs(Math.sin(now*21))*2.2:1);
  const gesturing=!danceTrack&&(kingSpeaking||gestureUntil>now);
  king.position.z=kingPosition.z+(gesturing?.18:0);
  king.userData.torso.rotation.x=gesturing?.12:0;
  if(gesturing)king.userData.arms[1].rotation.x=(kingMood==='CACHOT'?-1.28:-.85)+Math.sin(now*7)*.32;
  animateCoup(now);
  if(!king.userData.label.hidden)positionLabel(king.userData.label,king.position,3.43);
  for(const actor of audienceActors.values()){
    positionLabel(actor.userData.label,actor.position,2.55*actor.scale.x);
  }
  particles.forEach(p=>{p.mesh.position.y+=Math.sin(now+p.phase)*.0015;p.mesh.rotation.y+=.003*p.v});
  animateBanquet(now);
  renderer.render(scene,camera);requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
window.KingdomScene={
  update,scene,renderer,
  setSpeaking:active=>{kingSpeaking=active},
  setDanceTrack:track=>{danceTrack=track},
  setBanquet(active){
    giftBanquet=active;
    updateConfetti();
    if(active)this.react('BANQUET');
  },
  setCourtEffect(effect,elapsed=0){
    courtEffect=effect;
    courtEffectStarted=performance.now()/1000-elapsed;
    updateConfetti();
    const night=effect==='night';
    const gold=effect==='gold';
    scene.background.set(night?'#4a6294':gold?'#efba86':'#a9c7e4');
    scene.fog.color.copy(scene.background);
    ambient.color.set(night?'#aabfff':gold?'#fff0c8':'#e5f1ff');
    ambient.intensity=night?1.9:2.25;
    sun.color.set(night?'#b9ccff':gold?'#ffbf68':'#fff0cb');
    sun.intensity=night?1.9:3.2;
  },
  react(mood,id){
    const now=performance.now()/1000;
    kingMood=mood;
    gestureUntil=now+1.25;
    const actor=audienceActors.get(id);
    if(actor)actor.userData.reactionUntil=now+1.8;
  },
};
