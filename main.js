import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js?v=188';
import { buildTerminal } from './terminal.js?v=realismo-1';
import { criarAviao,animarAviao,criarFumoPneus } from './aviao.js?v=realismo-1';
import { criarCeu,texturaCeu,fundirEstaticos,gerirDesempenho } from './realismo.js?v=realismo-1';
import { criarPaisagem,criarPista,comGrao } from './paisagem.js?v=realismo-1';
import { criarAlturas,malhasFixas } from './colisao.js?v=camara-3';
import { geoToLocal,localToGeo,northOffsetRadians } from './geo.js';
import { sampleLanding,totalDuration,phases } from './landing-simulation.js';
import { createDayRenderer } from './daily-trajectories.js?v=realismo-1';
const root=document.getElementById('scene');
let viewportWidth=Math.max(1,root.clientWidth),viewportHeight=Math.max(1,root.clientHeight);
let renderer;
try {renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});} catch(e){document.getElementById('loading').innerHTML='<div class="error">Não foi possível iniciar o 3D.<br>Ativa a aceleração gráfica do navegador e volta a abrir esta página.</div>';throw e;}
renderer.setSize(viewportWidth,viewportHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;root.appendChild(renderer.domElement);
const scene=new THREE.Scene();
// Céu com nuvens, que também ilumina e se reflete nos vidros. O nevoeiro tem a cor do horizonte.
const SOL={dia:[-1300,1750,1350],tarde:[-2300,620,900]},HORIZONTE={dia:'#c9d8df',tarde:'#e3b893'};
scene.fog=new THREE.FogExp2(HORIZONTE.dia,.000078);
const ceu=criarCeu(scene,renderer,{sol:SOL.dia,horizonte:HORIZONTE.dia,zenite:'#3a76b8',nuvens:.5,largura:2048},{raio:9000,ambiente:.62});
let ceuTarde=null;const ceuDia=ceu.material.map;
const camera=new THREE.PerspectiveCamera(43,viewportWidth/viewportHeight,8,34000);
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.07;controls.minDistance=65;controls.maxDistance=6800;controls.maxPolarAngle=Math.PI/2-.025;controls.target.set(0,0,300);camera.position.set(2300,2500,3300);
const hemi=new THREE.HemisphereLight('#dcebff','#6b7450',.75);scene.add(hemi);
const sun=new THREE.DirectionalLight('#fff1da',3.6);sun.castShadow=true;sun.shadow.mapSize.set(4096,4096);scene.add(sun);scene.add(sun.target);
// A sombra acompanha o ponto observado: fina ao pé dos aviões, larga na vista geral. O tamanho muda por degraus e a
// posição anda de texel em texel, para as orlas não tremerem quando a câmara se mexe.
const direcaoSol=new THREE.Vector3(...SOL.dia).normalize(),eixoX=new THREE.Vector3(),eixoY=new THREE.Vector3(),centroSombra=new THREE.Vector3();let meiaSombra=0;
function ajustarSombra(){const alcance=THREE.MathUtils.clamp(camera.position.distanceTo(controls.target)*.8,90,2100),meia=90*1.3**Math.ceil(Math.log(alcance/90)/Math.log(1.3));
const texel=2*meia/sun.shadow.mapSize.x;centroSombra.copy(controls.target);centroSombra.y=0;
eixoX.set(direcaoSol.z,0,-direcaoSol.x).normalize();eixoY.crossVectors(direcaoSol,eixoX);
for(const e of [eixoX,eixoY]){const d=centroSombra.dot(e);centroSombra.addScaledVector(e,Math.round(d/texel)*texel-d);}
sun.target.position.copy(centroSombra);sun.position.copy(centroSombra).addScaledVector(direcaoSol,3200);
if(meia!==meiaSombra){meiaSombra=meia;paisagem.sombraArvores(meia<900);Object.assign(sun.shadow.camera,{left:-meia,right:meia,top:meia,bottom:-meia,near:200,far:6200});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=texel*1.1;sun.shadow.bias=-.00012;}}
let seed=513;function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
function texture(base,noise){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,256,256);for(let i=0;i<16000;i++){const v=rand()>.5?255:0;g.fillStyle='rgba('+v+','+v+','+v+','+noise+')';g.fillRect(rand()*256,rand()*256,rand()*3+1,rand()*3+1);}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(40,40);t.colorSpace=THREE.SRGBColorSpace;return t;}
const asphalt=comGrao(new THREE.MeshStandardMaterial({color:'#56554f',roughness:.96}),{perto:3.1,longe:47,forca:.5});
const roadway=comGrao(new THREE.MeshStandardMaterial({color:'#5a5c5d',roughness:.97}),{perto:4,longe:71,forca:.35});
const concrete=new THREE.MeshStandardMaterial({color:'#b3b2a3',map:texture('#cac9bd',.05),roughness:.95});
// Placa de estacionamento: lajes de betão de 7,5 m com juntas escuras e tons ligeiramente diferentes.
const slabCanvas=document.createElement('canvas');slabCanvas.width=slabCanvas.height=1024;{const g=slabCanvas.getContext('2d');for(let i=0;i<4;i++)for(let j=0;j<4;j++){const v=196+Math.floor(rand()*16);g.fillStyle='rgb('+v+','+(v-2)+','+(v-9)+')';g.fillRect(i*256,j*256,256,256);if(rand()<.35){const x=i*256+40+rand()*170,y=j*256+40+rand()*170,r=14+rand()*46,o=g.createRadialGradient(x,y,1,x,y,r);o.addColorStop(0,'rgba(58,54,48,.14)');o.addColorStop(1,'rgba(58,54,48,0)');g.fillStyle=o;g.fillRect(x-r,y-r,2*r,2*r);}}g.fillStyle='#7f7d74';for(let i=0;i<=4;i++){g.fillRect(i*256-2,0,4,1024);g.fillRect(0,i*256-2,1024,4);}}
const slabMap=new THREE.CanvasTexture(slabCanvas);slabMap.wrapS=slabMap.wrapT=THREE.RepeatWrapping;slabMap.colorSpace=THREE.SRGBColorSpace;slabMap.anisotropy=8;
const slab=comGrao(new THREE.MeshStandardMaterial({color:'#c6c5bd',map:slabMap,roughness:.93}),{perto:9,longe:97,forca:.3});slab.userData.metros=30;
const white=new THREE.MeshStandardMaterial({color:'#eee9d6',roughness:.8});const yellow=new THREE.MeshBasicMaterial({color:'#e8ba4c'});const steel=new THREE.MeshStandardMaterial({color:'#bbc0bd',metalness:.6,roughness:.45});const glass=new THREE.MeshStandardMaterial({color:'#395d64',metalness:.7,roughness:.23});const dark=new THREE.MeshStandardMaterial({color:'#263c3e',roughness:.65});
function box(w,h,d,x,y,z,mat,parent=scene){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=h>3;m.receiveShadow=true;parent.add(m);return m;}
const estradasPintadas=[];
function ground(w,d,x,z,mat=asphalt,y=.04){return box(w,.12,d,x,y,z,mat);}
// Caminhos (pistas de circulação, linhas pintadas): um troço por segmento e, em cada mudança de direção,
// um disco com a mesma largura, para a curva ficar fechada (sem dentes nem falhas no asfalto e na linha).
const discos=new Map();
function path(points,width,material=asphalt,height=.14){if(material===asphalt)estradasPintadas.push([points,width]);for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];const len=Math.hypot(b[0]-a[0],b[1]-a[1]);const m=ground(width,len,(a[0]+b[0])/2,(a[1]+b[1])/2,material,height);m.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);}
for(let i=1;i<points.length-1;i++){const k=width+'',g=discos.get(k)??discos.set(k,new THREE.CylinderGeometry(width/2,width/2,.12,width>4?40:12)).get(k);const d=new THREE.Mesh(g,material);d.position.set(points[i][0],height,points[i][1]);d.receiveShadow=true;scene.add(d);}}
function line(points,material=yellow,width=.8,y=.24){path(points,width,material,y);}
const selectables=[],labels=[];
function tag(text,pos,maxDistance=Infinity){const el=document.createElement('div');el.className='label';el.textContent=text;document.getElementById('label-layer').appendChild(el);labels.push({el,pos:new THREE.Vector3(...pos),maxDistance});}
function selectable(mesh,name,info){mesh.userData={name,info};selectables.push(mesh);}
function textPlane(text,w,d,x,z,rotation=0,color='#eee9d6'){const c=document.createElement('canvas');c.width=512;c.height=128;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.font='bold 102px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,68);const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}));m.rotation.x=-Math.PI/2;m.rotation.z=rotation;m.position.set(x,.3,z);scene.add(m);return m;}
// 1 unidade = 1 metro. Referencial local alinhado com a pista; norte verdadeiro desfasado 11,17°.
ground(45,3480,0,0,asphalt);
estradasPintadas.push([[[0,-1740],[0,1740]],60]);
const luzesPista=criarPista({scene,ground,textPlane,box,branco:white,aco:steel});
const arp=geoToLocal(41+14/60+8/3600,-(8+40/60+41/3600));
tag('ARP · LPPR',[arp.x,6,arp.z]);
// Caminho paralelo e ligações principais, simplificados a partir da carta NAV.
path([[210,-1110],[210,620],[235,740],[235,1660]],26);
// Acesso sul: curva contínua para alinhar a norte antes da descolagem 35.
path([[235,1510],[235,1660],[0,1660]],26);line([[235,1510],[235,1660],[0,1660],[0,1590]]);
for(const z of [1460,1110,760,-910,-1040]){path([[0,z],[210,z]],24);line([[25,z],[210,z]]);}
path([[0,280],[45,350],[120,400],[210,420]],25);path([[0,-450],[90,-380],[210,-360]],25);line([[0,280],[45,350],[120,400],[210,420]]);line([[0,-450],[90,-380],[210,-360]]);
line([[210,-1110],[210,620],[235,740],[235,1510]]);
path([[-210,420],[-210,1410],[-280,1490]],24);for(const z of [1510,1190]){path([[0,z],[-210,z]],24);line([[0,z],[-210,z]]);}path([[0,50],[-70,70],[-210,350],[-210,420]],24);line([[0,50],[-70,70],[-210,350],[-210,1410]]);
ground(330,1120,398,1090,slab);ground(330,490,-425,1260,slab);
line([[280,570],[280,1480],[350,1540],[460,1540]],yellow,1.1);
for(const z of [760,1110,1460]){line([[210,z],[280,z]]);for(let x=35;x<95;x+=8)ground(3,14,x,z,white,.27);textPlane(z===760?'D':z===1110?'C':'B',18,15,125,z,0,'#e8ba4c');}
const {stands,updateApron,moveis}=buildTerminal({scene,box,line,tag,selectable,concrete,slab,steel,glass,white,yellow});
// Torre interpretada da fotografia: base escalonada e cabine com faixa vermelha.
const tower=new THREE.Group();tower.position.set(570,0,728);scene.add(tower);
// Edifício de apoio da torre: cobertura larga, parapeitos e equipamentos.
box(94,5.8,92,0,2.9,0,concrete,tower);box(97,.8,95,0,6.2,0,steel,tower);
for(const x of [-47,47])box(.7,1.2,94,x,7,0,concrete,tower);for(const z of [-46,46])box(95,1.2,.7,0,7,z,concrete,tower);
for(const [x,z] of [[-29,-25],[24,29],[-28,28]]){box(8,2.7,6,x,7.9,z,steel,tower);box(8.4,.25,6.4,x,9.4,z,dark,tower);}
for(const z of [-41,41])for(let x=-39;x<=39;x+=11)box(5,.18,.14,x,6.75,z,white,tower);
const towerRed=new THREE.MeshStandardMaterial({color:'#944d45',roughness:.65});
box(45,5,40,0,2.5,0,concrete,tower);box(49,1.3,44,0,5.5,0,dark,tower);
box(33,7,29,0,8.5,0,concrete,tower);box(39,1.3,35,0,12.5,0,dark,tower);
box(12,23,12,0,24,0,white,tower);box(4,23,12.2,-4,24,0,concrete,tower);
const cab=new THREE.Mesh(new THREE.CylinderGeometry(10.5,8.5,6,8),glass);cab.position.y=38;cab.castShadow=true;tower.add(cab);
for(const [y,radius,height,mat] of [[34.8,9.5,1.5,steel],[41.7,11,2.2,towerRed],[43.3,12.2,1.2,white],[44.1,12.5,.7,dark]]){const cap=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,height,8),mat);cap.position.y=y;cap.castShadow=true;tower.add(cap);}
for(let i=0;i<8;i++){const a=i*Math.PI/4;box(.3,6,.3,Math.cos(a)*9.5,38,Math.sin(a)*9.5,steel,tower);}
box(.3,5,.3,0,46.5,0,steel,tower);selectable(cab,'Torre de controlo','Modelo visual da torre e da base escalonada, com geometria interpretada das fotografias. Implantação e altura ainda aproximadas.');tag('TORRE DE CONTROLO',[570,66,728]);
// Carga e manutenção.
for(const [x,z,w,d] of [[660,550,100,110],[-590,1320,110,180],[-580,1010,110,140]]){const h=box(w,15,d,x,7.5,z,concrete);box(w+4,1,d+4,x,15.5,z,steel);selectable(h,'Instalações de apoio','Volumes de apoio, carga e manutenção representados de forma simplificada.');for(let k=0;k<4;k++)box(2,9,d/6,x-w/2-.2,4.5,z-d/2+20+k*d/5,dark);}
tag('PLATAFORMA DE CARGA',[-425,35,1200]);
// Acessos viários, estacionamento e envolvente procedural.
path([[760,400],[760,1500],[690,1580],[600,1580],[600,1700],[970,1900]],20);
ground(200,440,935,1170,asphalt);for(let z=970;z<1380;z+=28)for(let x=860;x<1025;x+=16)for(const k of [0,3,6,9])line([[x+k,z],[x+k,z+12]],white,.14);
const paisagem=criarPaisagem({scene,path,line,ground,estrada:roadway,caminhos:estradasPintadas.slice()});
// Vedação do recinto e portões de serviço.
{const p=[[-840,-2160],[1085,-2160],[1085,2160],[-840,2160],[-840,-2160]],postes=[];for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],n=Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/12);for(let k=0;k<n;k++)postes.push([a[0]+(b[0]-a[0])*k/n,0,a[1]+(b[1]-a[1])*k/n]);const len=Math.hypot(b[0]-a[0],b[1]-a[1]);for(const y of [.4,1.4,2.4]){const f=new THREE.Mesh(new THREE.BoxGeometry(.05,.05,len),steel);f.position.set((a[0]+b[0])/2,y,(a[1]+b[1])/2);f.rotation.y=Math.atan2(b[0]-a[0],b[1]-a[1]);scene.add(f);}}
paisagem.instancias(new THREE.BoxGeometry(.09,2.6,.09).translate(0,1.3,0),steel,postes,{sombra:false});}
// Luzes de bordo instanciadas.
function lights(color,points,radius){const mat=new THREE.MeshBasicMaterial({color});const inst=new THREE.InstancedMesh(new THREE.SphereGeometry(radius,5,4),mat,points.length);const dummy=new THREE.Object3D();points.forEach((p,i)=>{dummy.position.set(...p);dummy.updateMatrix();inst.setMatrixAt(i,dummy.matrix);});scene.add(inst);return mat;}
const runwayPoints=[];for(let z=-1740;z<=1740;z+=60)for(const x of [-25,25])runwayPoints.push([x,.7,z]);lights('#fff4bd',runwayPoints,.45);for(const [nome,cor] of [['branca','#ffffff'],['verde','#38ff8a'],['vermelha','#ff3b2c'],['ambar','#fff0c0']])lights(cor,luzesPista[nome],.32);
const taxiPoints=[];for(let z=-1100;z<1540;z+=45)for(const x of [193,227])taxiPoints.push([x,.7,z]);lights('#538bff',taxiPoints,.38);
for(let z=670;z<1560;z+=150){box(.65,24,.65,470,12,z,steel);box(9,.6,1.4,470,24,z,white);}
// Aviões genéricos, sem marcas comerciais. Comprimento aproximado: 38 m.
const planes=[];
function aircraft(id,x,z,color,heading=0){const group=criarAviao(color);group.userData.flightCode=id;scene.add(group);group.position.set(x,0,z);group.rotation.y=heading;
group.traverse(o=>{if(o.isMesh){o.userData={name:id+' · Avião',info:'Voo fictício de demonstração. Selecionável e preparado para receber ações de circulação, chegada e partida.'};selectables.push(o);}});planes.push(group);return group;}
for(const i of [0,2,4,6,8]){const s=stands[i];s.occupiedBy=['PY101','PY202','PY303','PY404','PY505'][i/2];aircraft(s.occupiedBy,s.x-12,s.z,['#4c7574','#b94e46','#51708e'][i%3],-Math.PI/2);}
for(const stand of stands.filter(s=>s.aircraft&&s.occupiedBy)){const a=stand.aircraft;aircraft(stand.occupiedBy,a.x,a.z,stand.type==='walk'?'#617987':'#71678a',a.heading);}
aircraft('PY606',-385,1260,'#718a65',Math.PI/2);
const moving=aircraft('PY001',210,380,'#a2493d',0);tag('PISTA 17 / 35',[0,12,-500]);
// Assistência em terra aos aviões estacionados: comboio de bagagens, cisterna e carrinha de apoio.
planes.filter(p=>p!==moving&&p.userData.flightCode!=='PY606').forEach((p,i)=>{const por=(g,x,z,ry=0)=>{const m=new THREE.Mesh(g,paisagem.materialVeiculo);m.position.set(x,.1,z);m.rotation.y=ry;m.castShadow=m.receiveShadow=true;p.add(m);};por(paisagem.apoio.comboio,5,11.5);if(i%2===0)por(paisagem.apoio.cisterna,10.8,-8.2);por(paisagem.apoio.carrinha,i%3?-9:9.5,i%3?9:-1.5,i%3?.5:0);});
paisagem.instancias(paisagem.apoio.autocarro,paisagem.materialVeiculo,[[268,.1,705,0],[268,.1,723,0],[268,.1,741,0],[-300,.1,1080,.2]]);
paisagem.instancias(paisagem.apoio.carrinha,paisagem.materialVeiculo,Array.from({length:9},(_,i)=>[437,.1,790+i*61,i%2?0:Math.PI]));
// Tudo o que está parado fica numa malha por material.
fundirEstaticos(scene,new Set([...planes,...selectables,...moveis,ceu.cupula]));
const fumo=criarFumoPneus(scene),desempenho=gerirDesempenho(renderer,scene);
const daily3D=createDayRenderer({scene,originalPlanes:planes.slice(),createActor(id){const a=moving.clone(true);a.userData.flightCode=id;scene.add(a);a.traverse(o=>{if(o.isMesh)selectables.push(o);});return a;},stands,camera,controls,addLabel(text,actor){tag(text,[0,12,0],900);const label=labels[labels.length-1];label.sourcePlane=actor;label.dayOnly=true;return label.el;}});
let playbackStopTime=totalDuration,commandMode=false;
let running=false,paused=false,elapsed=0,speedMultiplier=6,follow=true,labelsVisible=true,dusk=false,fly=null;
const views={overview:{p:[2300,2500,3300],t:[0,0,260]},terminal:{p:[-220,470,440],t:[530,12,1110]},access:{p:[1450,310,510],t:[585,14,1040]},walk:{p:[300,105,455],t:[450,3,640]},gates:{p:[180,255,1810],t:[455,9,1435]},end:{p:[110,345,745],t:[510,8,760]},tower:{p:[554,47,728],t:[20,7,620]},runway:{p:[230,170,2070],t:[0,0,-200]},top:{p:[15,4900,180],t:[0,0,180]}};
function setFollow(on){follow=on;const btn=document.getElementById('follow');btn.setAttribute('aria-pressed',on);btn.textContent=on?'Câmara a seguir: ON':'Câmara a seguir: OFF';}
function view(name){const v=views[name];setFollow(false);daily3D.release();fly=null;camera.position.set(...v.p);controls.target.set(...v.t);controls.update();document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));document.body.classList.toggle('focused-view',name==='terminal'||name==='access'||name==='end'||name==='walk'||name==='gates');}
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>view(b.dataset.view)));
controls.addEventListener('start',()=>{fly=null;setFollow(false);daily3D.release();});
function setEvent(t){document.getElementById('event').textContent=t;}
// Estado das peças do avião da missão em cada fase: flaps e trem em baixo, spoilers a travar, fumo no toque.
function animarChegada(state,dt){const rolar=state.phase==='rollout',t=elapsed-26,recolher=state.phase==='exit'?1-state.phaseProgress:0;animarAviao(moving,{dt:running&&!paused?dt*speedMultiplier:0,relogio:previous/1000,velocidade:state.speed,motores:state.complete?0:rolar?(t<14?.9:.3):state.onGround?.25:.5,flaps:!state.onGround||rolar?1:recolher,spoilers:rolar?THREE.MathUtils.smoothstep(t,.4,1.6):recolher>.6?1:0,aterragem:!state.complete&&(!state.onGround||rolar),emVoo:!state.onGround});fumo(-1140,rolar?state.position.z+1140:null);}
function renderSimulation(){const state=sampleLanding(elapsed);if(commandMode&&playbackStopTime<totalDuration&&elapsed>=playbackStopTime)state.label='Na pista · aterragem concluída';const destination=stands.find(s=>s.code==='P04');destination.occupiedBy=state.complete?'PY001':null;moving.position.copy(state.position);moving.rotation.set(state.pitch,state.heading,0,'YXZ');document.getElementById('phase-name').textContent=state.label;document.getElementById('altitude').textContent=Math.round(state.position.y)+' m';document.getElementById('air-speed').textContent=Math.round(state.speed*3.6)+' km/h';document.getElementById('timeline').value=Math.round(state.progress*1000);document.getElementById('sim-progress').style.width=state.progress*100+'%';document.querySelectorAll('[data-phase]').forEach((el,i)=>{el.classList.toggle('current',i===state.phaseIndex&&!state.complete);el.classList.toggle('finished',i<state.phaseIndex||state.complete);});
document.querySelector('.player-note').textContent=speedMultiplier+'× · usa a barra para rever cada fase · arrastar o cenário liberta a câmara.';
const text=state.complete?'PY001 estacionado em P04 · chegada concluída.':paused?'Simulação em pausa · '+state.label:'PY001 · '+state.label+' · Pista 17 → P04';setEvent(text);document.getElementById('demo').textContent=state.complete?'▶ Repetir chegada':!running?'▶ Aterrar e parquear':paused?'▶ Continuar simulação':'Ⅱ Pausar simulação';document.getElementById('player-toggle').textContent=paused||!running?'▶':'Ⅱ';document.getElementById('player-toggle').setAttribute('aria-label',paused||!running?'Continuar simulação':'Pausar simulação');return state;}
function reset(){playbackStopTime=totalDuration;commandMode=false;running=false;paused=false;elapsed=0;document.body.classList.remove('simulating','focused-view');setFollow(true);camera.position.set(...views.overview.p);controls.target.set(...views.overview.t);controls.update();document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view==='overview'));moving.position.set(0,103,-3100);moving.rotation.set(0,Math.PI,0);document.getElementById('flight-player').hidden=true;renderSimulation();setEvent('PY001 pronto para a aproximação à pista 17.');}
function toggleSimulation(){if(!running){elapsed=0;running=true;paused=false;document.getElementById('flight-player').hidden=false;setFollow(true);document.body.classList.add('focused-view','simulating');document.querySelectorAll('[data-view]').forEach(b=>b.classList.remove('active'));}else paused=!paused;renderSimulation();}
document.getElementById('reset').onclick=reset;document.getElementById('player-reset').onclick=reset;document.getElementById('demo').onclick=toggleSimulation;document.getElementById('player-toggle').onclick=toggleSimulation;document.getElementById('follow').onclick=()=>setFollow(!follow);document.getElementById('sim-speed').onchange=e=>{speedMultiplier=Number(e.target.value);};document.getElementById('timeline').oninput=e=>{elapsed=Number(e.target.value)/1000*totalDuration;running=elapsed<totalDuration;paused=true;renderSimulation();};
document.getElementById('focus-toggle').onclick=()=>{const on=document.body.classList.toggle('model-only');document.getElementById('focus-toggle').textContent=on?'Mostrar controlos':'Ver só o modelo';};
document.getElementById('labels').onclick=()=>{labelsVisible=!labelsVisible;document.getElementById('labels').setAttribute('aria-pressed',labelsVisible);document.querySelector('#labels b').textContent=labelsVisible?'ON':'OFF';};
document.getElementById('light').onclick=()=>{dusk=!dusk;document.getElementById('light').setAttribute('aria-pressed',dusk);document.querySelector('#light b').textContent=dusk?'ON':'OFF';document.getElementById('mode-value').textContent=dusk?'Entardecer':'Luz diurna';const hora=dusk?'tarde':'dia';if(dusk&&!ceuTarde){ceuTarde=texturaCeu({sol:SOL.tarde,horizonte:HORIZONTE.tarde,zenite:'#4a618f',nuvens:.5,largura:2048});ceuTarde.mapping=THREE.UVMapping;}ceu.material.map=dusk?ceuTarde:ceuDia;ceu.material.color.set(dusk?'#c9bfc4':'#ffffff');scene.fog.color.set(HORIZONTE[hora]).multiply(ceu.material.color);scene.environmentIntensity=dusk?.34:.62;direcaoSol.set(...SOL[hora]).normalize();sun.color.set(dusk?'#ffae6e':'#fff1da');sun.intensity=dusk?3.3:3.6;hemi.intensity=dusk?.6:.75;renderer.toneMappingExposure=dusk?.92:1;};
const ray=new THREE.Raycaster();const pointer=new THREE.Vector2();let down=null;
renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
renderer.domElement.addEventListener('pointerup',e=>{if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);const hits=ray.intersectObjects(selectables).filter(hit=>{for(let o=hit.object;o;o=o.parent)if(!o.visible)return false;return true;});if(hits.length){const d=hits[0].object.userData;document.getElementById('object-name').textContent=d.name;document.getElementById('object-info').textContent=d.info;}});
function resizeViewport(){viewportWidth=Math.max(1,root.clientWidth);viewportHeight=Math.max(1,root.clientHeight);camera.aspect=viewportWidth/viewportHeight;camera.updateProjectionMatrix();renderer.setSize(viewportWidth,viewportHeight);}
new ResizeObserver(resizeViewport).observe(root);window.addEventListener('resize',resizeViewport);
// Com o painel da chegada aberto, o centro da imagem passa para a zona livre de painéis, para o avião seguido não ficar tapado.
let enquadramento='';
function enquadrar(ativo){let dx=0,dy=0;if(ativo){const r=root.getBoundingClientRect(),p=document.getElementById('flight-player').getBoundingClientRect(),l=document.querySelector('aside.detail')?.getBoundingClientRect();let baixo=r.bottom,direita=r.right;if(p.width&&p.left<r.right&&p.right>r.left&&p.top<r.bottom&&p.top>r.top+r.height*.35)baixo=p.top;if(l&&l.width&&l.top<baixo&&l.bottom>r.top&&l.left<r.right&&l.left>r.left+r.width*.55)direita=l.left;dx=Math.round((direita-r.right)/2);dy=Math.round((baixo-r.bottom)/2);}
const chave=dx||dy?[viewportWidth,viewportHeight,dx,dy].join():'';if(chave===enquadramento)return;enquadramento=chave;if(chave)camera.setViewOffset(viewportWidth,viewportHeight,-dx,-dy,viewportWidth,viewportHeight);else camera.clearViewOffset();}
let previous=performance.now();const projected=new THREE.Vector3();const direction=new THREE.Vector3();
// A câmara passa por cima dos edifícios, torres e aviões parados, em vez de os atravessar. Devolve a altura livre por baixo dela.
let alturas=null,tolerancia=0;const ultimaCamara=new THREE.Vector3();
setTimeout(async()=>{const fora=new Set(scene.children.filter(o=>o.userData.flightCode||o===moving));scene.updateMatrixWorld(true);
const malhas=malhasFixas(scene,fora).filter(m=>!m.isInstancedMesh&&!m.material.transparent);alturas=await criarAlturas(malhas,new THREE.Box3(new THREE.Vector3(-300,2,-1200),new THREE.Vector3(1100,150,2200)));},1500);
function sobrevoar(){const p=camera.position;if(!alturas)return 1e4;const h=alturas(p.x,p.z),falta=Math.max(0,h-p.y),salto=p.distanceTo(ultimaCamara)>.45*Math.max(60,ultimaCamara.distanceTo(controls.target));
tolerancia=salto?falta:Math.min(tolerancia,falta);if(falta>tolerancia){p.y=h-tolerancia;camera.lookAt(controls.target);}ultimaCamara.copy(p);return h?Math.max(3,p.y-h+3):1e4;}
function animate(now){requestAnimationFrame(animate);const dt=document.hidden?0:Math.min((now-previous)/1000,.25);previous=now;const salaAberta=document.querySelector('.aberta')!==null;
if(fly){fly.t=Math.min(1,fly.t+dt/.95);const a=fly.t*fly.t*(3-2*fly.t);camera.position.lerpVectors(fly.from,fly.to,a);controls.target.lerpVectors(fly.start,fly.target,a);if(fly.t>=1)fly=null;}
if(running&&!paused){elapsed=Math.min(playbackStopTime,elapsed+dt*speedMultiplier);if(elapsed>=playbackStopTime){running=false;paused=false;}}
if(!document.getElementById('flight-player').hidden){const state=renderSimulation();animarChegada(state,dt);if(follow){const forward=new THREE.Vector3(-Math.sin(state.heading),0,-Math.cos(state.heading)),side=new THREE.Vector3(-Math.cos(state.heading),0,Math.sin(state.heading));const airborne=state.phase==='approach';const offset=forward.clone().multiplyScalar(airborne?-135:-155).addScaledVector(side,airborne?83:105);offset.y=airborne?62:92;camera.position.copy(state.position).add(offset);controls.target.copy(state.position).addScaledVector(forward,10);controls.target.y+=5;}
}
enquadrar(!document.getElementById('flight-player').hidden);
if(salaAberta)return;                                   // com uma sala aberta por cima, o mapa não gasta a placa gráfica
daily3D.update(now,!document.getElementById('flight-player').hidden);updateApron(now/1000);paisagem.atualizar(now/1000);controls.update();const livre=sobrevoar();
// Plano próximo conforme a distância: evita que as marcas pintadas tremam nas vistas de longe.
const perto=THREE.MathUtils.clamp(Math.min(camera.position.distanceTo(controls.target)*.05,camera.position.y*.4,livre*.6),1.2,140);if(Math.abs(perto-camera.near)>camera.near*.12){camera.near=perto;camera.updateProjectionMatrix();}ajustarSombra();
for(const label of labels){if(label.sourcePlane)label.pos.copy(label.sourcePlane.position).add(new THREE.Vector3(0,15,0));projected.copy(label.pos).project(camera);direction.copy(label.pos).sub(camera.position);const visible=labelsVisible&&(!label.sourcePlane||label.sourcePlane.visible)&&camera.position.distanceTo(label.pos)<label.maxDistance&&projected.z<1&&projected.z>-1&&Math.abs(projected.x)<1&&Math.abs(projected.y)<1&&direction.dot(camera.getWorldDirection(new THREE.Vector3()))>0;label.el.style.display=(visible&&(!label.dayOnly||document.body.classList.contains('day-mode')))?'block':'none';if(visible){label.el.style.left=(projected.x*.5+.5)*viewportWidth+'px';label.el.style.top=(-projected.y*.5+.5)*viewportHeight-28+'px';label.el.style.transform='translate(-50%,-100%)';}}
const scaleA=controls.target.clone().project(camera),groundRight=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0);groundRight.y=0;groundRight.normalize();const scaleB=controls.target.clone().addScaledVector(groundRight,100).project(camera);const pixelsPerMetre=Math.max(.001,Math.abs(scaleB.x-scaleA.x)*viewportWidth/200);const units=[1,2,5,10,20,50,100,200,500,1000];let scaleMetres=units[0];for(const n of units)if(n*pixelsPerMetre<=100)scaleMetres=n;document.querySelector('.scale span').style.width=scaleMetres*pixelsPerMetre+'px';document.getElementById('scale-length').textContent=scaleMetres+' m';const camDir=camera.getWorldDirection(new THREE.Vector3());document.querySelector('.compass svg').style.transform='rotate('+(Math.atan2(camDir.x,-camDir.z)+northOffsetRadians)+'rad)';desempenho(now);renderer.render(scene,camera);}
reset();document.getElementById('loading').remove();requestAnimationFrame(animate);
// API de visualização: recebe ações da futura camada de execução Python.
function playCommands(actions){if(!Array.isArray(actions)||actions.length<1||actions.length>2)throw new Error('Sequência de ações inválida.');if(actions[0].type!=='land'||actions[0].flight!=='PY001')throw new Error('A primeira ação deve autorizar a aterragem de PY001.');const hasPark=actions.length===2;if(hasPark&&(actions[1].type!=='park'||actions[1].flight!=='PY001'||actions[1].stand!=='P04'))throw new Error('Nesta missão, o destino é P04.');reset();commandMode=true;playbackStopTime=hasPark?totalDuration:62;toggleSimulation();}
function setFlightIndicators(items){for(let i=labels.length-1;i>=0;i--)if(labels[i].dayOnly){labels[i].el.remove();labels.splice(i,1);}for(const item of items){const plane=planes.find(p=>p.userData.flightCode===item.aircraft);if(!plane)continue;tag(item.label,[plane.position.x,14,plane.position.z],700);labels[labels.length-1].dayOnly=true;}}
window.airportViewer={updateDay3D:(snapshot,rate,timestamp)=>daily3D.sync(snapshot,rate,timestamp),followDayFlight:id=>daily3D.follow(id),releaseDayCamera:()=>daily3D.release(),setFlightIndicators,info:()=>({...renderer.info.render}),scene,camera,controls,planes,stands,view,reset,playCommands,pause:()=>{if(running){paused=true;renderSimulation();}},togglePause:()=>{if(running){paused=!paused;renderSimulation();}},setSpeed:value=>{if([1,3,6,12].includes(value)){speedMultiplier=value;document.getElementById('sim-speed').value=value;}},geoToLocal,localToGeo,getState:()=>({demoRunning:running,paused,elapsed,totalDuration,commandCompleted:commandMode&&elapsed>=playbackStopTime,missionComplete:commandMode&&elapsed>=totalDuration,follow,speedMultiplier,...sampleLanding(elapsed),stands:stands.map(s=>({...s}))})};
