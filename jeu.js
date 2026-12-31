import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// ───────────── Réglages faciles à changer ─────────────
const MARCHE=2.8, COURSE=6.4, SAUT=9.6, SALTO=9.2, GRAVITE=23, VIES=5, TAILLE=1.5;
const PORTEE_KAME=15, VITESSE_CROCO=2.5, VITESSE_GOBELIN=3.3;
const PORTEE_POING=10, TEMPS_PAR_TERRE=5; // le tremblement de terre
const TEMPS_DRAGON=20, RECHARGE_DRAGON=15, VITESSE_VOL=7.2, MONTEE=5, PORTEE_FLAMMES=9, TAILLE_DRAGON=2.8; // Pipo dragon

// Le chemin : des îles autour du volcan. a = angle, R = distance au centre, y = hauteur, r = taille.
// lien = comment on arrive sur l'île : pont, pierres (n) ou plateau qui bouge.
const CHEMIN_VOLCAN=[
 {a:0,  R:42,y:1,   r:9,  village:true, drapeau:true, mot:['Avance vers le pont !','Avance vers le pont !']},
 {a:32, R:38,y:2,   r:5,  lien:'pont', mot:['Saute de pierre en pierre avec Espace','Saute avec le bouton rouge']},
 {a:60, R:36,y:3,   r:4,  lien:'pierres',n:2, gobelins:1, mot:['Un gobelin ! Saute-lui sur la tête','Un gobelin ! Saute-lui sur la tête']},
 {a:90, R:35,y:4.5, r:6.5,lien:'pont', crocos:1, drapeau:true, mot:['Un crocodile ! Appuie sur E : kaméhaméha !','Un crocodile ! Touche Kamé : kaméhaméha !']},
 {a:120,R:34,y:6,   r:3.6,lien:'pierres',n:1, mot:['Appuie sur T : Pipo devient un dragon !','Touche Dragon : Pipo devient un dragon !']},
 {a:150,R:33,y:7,   r:4.2,lien:'bouge', gobelins:2, mot:['Des gobelins ! Tape du poing avec R','Des gobelins ! Touche Poing']},
 {a:180,R:31,y:9,   r:6,  lien:'pont', crocos:2, drapeau:true, mot:['Deux crocodiles ! Appuie sur R : la terre tremble !','Deux crocodiles ! Touche Poing : la terre tremble !']},
 {a:208,R:29,y:11,  r:3.2,lien:'pierres',n:1},
 {a:238,R:27,y:13,  r:3.6,lien:'pierres',n:2, gobelins:1},
 {a:268,R:25,y:15,  r:5.5,lien:'pont', crocos:2, drapeau:true},
 {a:300,R:23,y:17,  r:3.2,lien:'bouge'},
 {a:338,R:21,y:20,  r:7,  lien:'pierres',n:1, crocos:1, gobelins:2, porte:true, mot:['La grande porte est là !','La grande porte est là !']},
];
// ──────────────────────────────────────────────────────

const $=id=>document.getElementById(id), V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const clamp=THREE.MathUtils.clamp, lerp=THREE.MathUtils.lerp, TAU=Math.PI*2;
const angle=d=>Math.atan2(Math.sin(d),Math.cos(d));
let graine=7; const rnd=()=>(graine=(graine*16807)%2147483647)/2147483647;
const tactile=matchMedia('(pointer:coarse)').matches, calme=matchMedia('(prefers-reduced-motion:reduce)').matches;

const canvas=$('vue');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
let ratio=Math.min(devicePixelRatio,1.75);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(55,1,.1,420);
const BRUME=new THREE.Color('#f7b98d'); scene.fog=new THREE.Fog(BRUME,55,210);
function taille(){renderer.setPixelRatio(ratio);renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.fov=camera.aspect<1?68:55;camera.updateProjectionMatrix()}
addEventListener('resize',taille); taille();

// Lumières
const ambiance=new THREE.HemisphereLight('#d8f3ff','#ff8a4a',1.7);scene.add(ambiance);
const soleil=new THREE.DirectionalLight('#fff0d0',2.9); soleil.castShadow=true; soleil.shadow.mapSize.set(2048,2048);
Object.assign(soleil.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:1,far:80}); soleil.shadow.bias=-.0006; soleil.shadow.normalBias=.03;
scene.add(soleil,soleil.target);

// Ciel
const cielU={a:{value:V()},b:{value:V()},c:{value:V()},d:{value:V()}};
const ciel=new THREE.Mesh(new THREE.SphereGeometry(380,32,16),new THREE.ShaderMaterial({uniforms:cielU,side:THREE.BackSide,depthWrite:false,fog:false,
 vertexShader:'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform vec3 a,b,c,d;varying vec3 p;void main(){float h=p.y;vec3 k=mix(a,b,smoothstep(-.05,.10,h));k=mix(k,c,smoothstep(.08,.42,h));k=mix(k,d,smoothstep(.4,.95,h));gl_FragColor=vec4(k,1.);\n#include <colorspace_fragment>\n}`}));
scene.add(ciel);

// Lave animée
const temps={value:0};
const lave=new THREE.ShaderMaterial({uniforms:{t:temps,brume:{value:BRUME},ech:{value:.16}},
 vertexShader:'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
 fragmentShader:`uniform float t,ech;uniform vec3 brume;varying vec3 w;
 vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
 float cell(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=.5+.42*sin(t*.5+6.28*h2(i+g));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
 void main(){vec2 p=w.xz*ech+vec2(0.,w.y*ech+(w.y>.6?t*.35:t*.03));float c=cell(p+.12*sin(p.yx*3.+t*.4));
 vec3 k=mix(vec3(1.,.86,.30),vec3(1.,.42,.05),smoothstep(.0,.14,c));k=mix(k,vec3(.86,.16,.03),smoothstep(.14,.5,c));
 float f=smoothstep(55.,210.,distance(w,cameraPosition));gl_FragColor=vec4(mix(k*1.05,brume,f*.85),1.);\n#include <colorspace_fragment>\n}`});
// Le monde en construction, puis le monde où l'on joue. Chaque niveau remplit ces listes.
let W,ILES,solides,cristaux,crocos,mobiles,drapeaux,M0;
function ouvre(nom,chemin,plus){W=new THREE.Group();W.visible=false;scene.add(W);M0={nom,g:W,ILES:ILES=chemin,solides:solides=[],cristaux:cristaux=[],crocos:crocos=[],mobiles:mobiles=[],drapeaux:drapeaux=[],...plus};return M0}

// ═════════════ NIVEAU 1 : LE VOLCAN ═════════════
const volcan=ouvre('volcan',CHEMIN_VOLCAN,{brume:'#f7b98d',sol:'#ff8a4a',ciel:[[.97,.62,.42],[.99,.80,.60],[.36,.76,.78],[.07,.42,.56]],biais:.24,objets:['cristal','cristaux'],mur:(x,z,y)=>rayonV(y)});
const mer=new THREE.Mesh(new THREE.CircleGeometry(360,48).rotateX(-Math.PI/2),lave); W.add(mer);

const mat=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:.9,flatShading:true,...o});
const M={roche:mat('#7a4350'),roche2:mat('#95565a'),sol:mat('#d79a6c'),bord:mat('#8f5650'),dalle:mat('#c9a48a'),bois:mat('#7a3f2a'),creme:mat('#fff0d6'),rouge:mat('#d3222f'),toit:mat('#b81f2e'),noir:mat('#1d1518'),
 lampe:new THREE.MeshStandardMaterial({color:'#ffb347',emissive:'#ff7a1a',emissiveIntensity:1.1}),cristal:new THREE.MeshStandardMaterial({color:'#5df0e4',emissive:'#0fa9b0',emissiveIntensity:.8,roughness:.15,flatShading:true}),
 vert:mat('#3f8f3f'),vert2:mat('#2d6b34'),ventre:mat('#d9d68a'),cuir:mat('#77706e'),jaune:new THREE.MeshStandardMaterial({color:'#ffe03a',emissive:'#a87c00',emissiveIntensity:.5}),erable:mat('#e2452b'),crabe:mat('#e8402c'),jag:new THREE.MeshStandardMaterial({color:'#f2a52e',roughness:.85}),tache:mat('#3a1d12'),oeil:new THREE.MeshStandardMaterial({color:'#b8ff3a',emissive:'#4f8a00',emissiveIntensity:.6}),gob:mat('#7d5bb5'),gobV:mat('#b79ad9'),gobN:mat('#5a3c8c'),haillon:mat('#a5672f',{side:THREE.DoubleSide}),meche:mat('#ff8f1f'),crabe2:mat('#b92a22'),etoile:new THREE.MeshStandardMaterial({color:'#ff5fa2',emissive:'#c01868',emissiveIntensity:.55,roughness:.4,flatShading:true}),palme:mat('#3f9e46',{side:THREE.DoubleSide}),palme2:mat('#2c7f42',{side:THREE.DoubleSide}),tronc:mat('#a9764a'),coco:mat('#5a3420'),sable:mat('#f0cf94'),galet:mat('#8d8a86'),galet2:mat('#a7a39c')};
function mesh(g,m,x=0,y=0,z=0,p=W){const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o}
const box=(w,h,d)=>new THREE.BoxGeometry(w,h,d);

// Volcan
const HAUT=36, rayonV=y=>{const t=clamp((y+1)/(HAUT+1),0,1);return 6.5+20*Math.pow(1-t,1.55)};
const bosse=(a,y)=>(Math.sin(a*5+y*.23)*.8+Math.sin(a*11-y*.4)*.45+Math.sin(a*17+y)*.2)*(1-y/80);
{const na=84,ny=26,pos=[],idx=[],col=[],c1=new THREE.Color('#96505a'),c2=new THREE.Color('#5a3044'),c=new THREE.Color();
 for(let j=0;j<=ny;j++)for(let i=0;i<na;i++){const y=-1+(HAUT+1)*j/ny+(j===ny?Math.sin(i*1.7)*.7:0),a=i/na*TAU,r=rayonV(y)+bosse(a,y);pos.push(Math.cos(a)*r,y,Math.sin(a)*r);c.copy(c1).lerp(c2,j/ny);col.push(c.r,c.g,c.b)}
 for(let j=0;j<ny;j++)for(let i=0;i<na;i++){const p=j*na+i,q=j*na+(i+1)%na;idx.push(p,p+na,q,q,p+na,q+na)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();
 const v=new THREE.Mesh(g,mat('#fff',{vertexColors:true,side:THREE.DoubleSide}));v.receiveShadow=true;W.add(v);
 mesh(new THREE.CircleGeometry(7.6,30).rotateX(-Math.PI/2),lave,0,HAUT-1.3,0).castShadow=false;
 // rivières de lave
 for(const [a0,w0,k] of [[.5,.10,.5],[1.75,.075,-.4],[2.9,.11,.35],[4.1,.08,-.5],[5.4,.10,.3]]){const P=[],I=[],n=60;for(let j=0;j<=n;j++){const y=-1+(HAUT+.4)*j/n,a=a0+k*Math.sin(y*.13)*.35,w=w0*(1+.35*Math.sin(y*.8))*(1+.9*(1-j/n));for(let s=0;s<=4;s++){const b=a+(s/4-.5)*2*w,r=rayonV(y)+bosse(b,y)+.42-Math.abs(s-2)*.16;P.push(Math.cos(b)*r,y,Math.sin(b)*r)}if(j<n)for(let s=0;s<4;s++){const p=j*5+s;I.push(p,p+5,p+1,p+1,p+5,p+6)}}
  const q=new THREE.BufferGeometry();q.setAttribute('position',new THREE.Float32BufferAttribute(P,3));q.setIndex(I);const m=new THREE.Mesh(q,laveR());W.add(m)}
}
function laveR(){return laveR.m??=(()=>{const m=lave.clone();m.uniforms.t=temps;m.uniforms.ech={value:.42};m.side=THREE.DoubleSide;return m})()}

// ───────────── Le chemin ─────────────
const polaire=(a,R,y)=>{a*=Math.PI/180;return V(Math.cos(a)*R,y,Math.sin(a)*R)};
function pilier(x,y,z,r,solM=M.sol){const mer=M0.nom!=='volcan';
 const h=y+3,n=Math.max(9,Math.round(r*4)),g=new THREE.CylinderGeometry(r,r*.8,h,n,Math.max(2,Math.round(h/2.5)),true),p=g.attributes.position;
 for(let i=0;i<p.count;i++){const yy=p.getY(i);if(yy<h/2-.05){const t=Math.atan2(p.getZ(i),p.getX(i)),k=1+.13*Math.sin(t*3+yy*1.3+x)+.08*Math.sin(t*5-yy*2)-.07;p.setX(i,p.getX(i)*k);p.setZ(i,p.getZ(i)*k)}}g.computeVertexNormals();
 const o=new THREE.Group();o.position.set(x,y,z);W.add(o);mesh(g,mer?(rnd()<.5?M.galet:M.galet2):rnd()<.5?M.roche:M.roche2,0,-h/2-.3,0,o);mesh(new THREE.CylinderGeometry(r+.06,r,.34,n),mer?M.galet2:M.bord,0,-.2,0,o);mesh(new THREE.CylinderGeometry(r-.14,r-.14,.1,n),solM,0,-.05,0,o);
 const s={t:'d',x,y,z,r,bas:-9,o};solides.push(s);return s}
function cristal(x,y,z){const o=mesh(M0.geo||(M0.nom==='plage'?ET:CR),M0.matiere||(M0.nom==='plage'?M.etoile:M.cristal),x,y+.9,z);o.receiveShadow=false;cristaux.push({o,y:y+.9,pris:false,f:rnd()*6});}
const ET=(()=>{const f=new THREE.Shape();for(let i=0;i<10;i++){const a=i/10*TAU+Math.PI/2,r=i%2?.17:.42;f[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r)}f.closePath();return new THREE.ExtrudeGeometry(f,{depth:.08,bevelEnabled:true,bevelSize:.05,bevelThickness:.05,bevelSegments:1}).translate(0,0,-.04)})(), EG=new THREE.OctahedronGeometry(.13);
const CR=new THREE.OctahedronGeometry(.34).scale(.8,1.25,.8);
function lanterne(x,y,z){const g=new THREE.Group();g.position.set(x,y,z);mesh(new THREE.CylinderGeometry(.07,.09,2.2,6),M.bois,0,1.1,0,g);mesh(box(.7,.09,.09),M.bois,.25,2.15,0,g);mesh(new THREE.SphereGeometry(.25,10,8).scale(1,1.2,1),M.lampe,.5,1.78,0,g);W.add(g);return g}
function bloc(x,y,z,w,d,ry,h){solides.push({t:'b',x,y:y+h,z,l:d,w,c:Math.cos(ry),s:Math.sin(ry),y0:y+h,y1:y+h,bas:-9})}
ILES.forEach((n,i)=>{
 n.p=polaire(n.a,n.R,n.y); n.s=pilier(n.p.x,n.y,n.p.z,n.r); n.s.ile=i;
 if(i){const A=ILES[i-1],d=n.p.clone().sub(A.p),L=Math.hypot(d.x,d.z),ux=d.x/L,uz=d.z/L,g=L-A.r-n.r,at=k=>V(A.p.x+ux*(A.r+k),lerp(A.y,n.y,clamp(k/g,0,1)),A.p.z+uz*(A.r+k));A.vers=Math.atan2(ux,uz);
  if(n.lien==='pont'){const c=at(g/2),ry=Math.atan2(ux,uz),l=g+1,o=new THREE.Group();o.position.copy(c);o.rotation.y=ry;W.add(o);const pente=-Math.atan2(n.y-A.y,g),P=new THREE.Group();P.rotation.x=pente;o.add(P);const LL=Math.hypot(g,n.y-A.y)+.5,k=Math.ceil(LL/.8);
   for(let j=0;j<k;j++)mesh(box(2.9,.26,LL/k-.06),M.dalle,0,-.13+(j%2?-.012:0),-LL/2+LL/k*(j+.5),P);
   for(const s of [-1,1]){mesh(box(.22,.3,LL),M.roche2,s*1.42,-.24,0,P);for(let j=0;j<=3;j++)mesh(box(.2,.95,.2),M.rouge,s*1.42,.4,-LL/2+.3+(LL-.6)*j/3,P);mesh(box(.12,.12,LL-.3),M.rouge,s*1.42,.78,0,P)}
   solides.push({t:'b',x:c.x,z:c.z,w:2.9,l,c:Math.cos(ry),s:Math.sin(ry),y0:A.y,y1:n.y,g,bas:1});
   for(const f of [.25,.75]){const q=at(g*f);cristal(q.x,q.y,q.z)}}
  if(n.lien==='pierres'){const r=n.n===1?1.35:1.15,t=(g-2*r*n.n)/(n.n+1);for(let j=0;j<n.n;j++){const q=at(t*(j+1)+r*(2*j+1));q.y=lerp(A.y,n.y,(j+1)/(n.n+1));pilier(q.x,q.y,q.z,r,M.dalle);cristal(q.x,q.y+.5,q.z)}}
  if(n.lien==='bouge'){const r=1.7,o=new THREE.Group();W.add(o);mesh(new THREE.CylinderGeometry(r,r*.6,.7,10),M.roche2,0,-.4,0,o);mesh(new THREE.CylinderGeometry(r-.1,r-.1,.12,10),M.dalle,0,-.05,0,o);mesh(new THREE.TorusGeometry(r-.05,.1,6,20).rotateX(Math.PI/2),M.lampe,0,-.12,0,o);
   const a=at(r+.5),b=at(g-r-.5),s={t:'d',x:a.x,y:a.y,z:a.z,r,bas:null,o,a,b,f:i,dx:0,dy:0,dz:0};s.mobile=true;solides.push(s);mobiles.push(s);const m=at(g/2);cristal(m.x,m.y+1,m.z)}
 }
 const nb=n.village?5:n.r>5?3:2;for(let j=0;j<nb;j++){const a=n.a*Math.PI/180+j/nb*TAU+.9,r=n.r*.58;if(!n.porte||j)cristal(n.p.x+Math.cos(a)*r,n.y,n.p.z+Math.sin(a)*r)}
 if(n.drapeau){const e=n.a*Math.PI/180,g=new THREE.Group(),r=n.r-.9;g.position.set(n.p.x+Math.cos(e)*r,n.y,n.p.z+Math.sin(e)*r);g.rotation.y=-e+Math.PI/2;mesh(new THREE.CylinderGeometry(.07,.09,3.4,6),M.bois,0,1.7,0,g);const f=mesh(box(1.1,1.7,.06),M.creme.clone(),.62,2.4,0,g);mesh(new THREE.CylinderGeometry(.3,.3,.09,18).rotateX(Math.PI/2),M.lampe,.62,2.5,0,g);W.add(g);drapeaux[i]=f}
 for(let j=0;j<(n.crocos||0);j++)crocos.push(croco(n,j));
 for(let j=0;j<(n.gobelins||0);j++)crocos.push(gobelin(n,j));
});

// Village
{const n=ILES[0];const maison=(da,ry,s=1)=>{const x=n.p.x+Math.cos(da)*5.9,z=n.p.z+Math.sin(da)*5.9,g=new THREE.Group();g.position.set(x,n.y,z);g.rotation.y=ry;g.scale.setScalar(s);W.add(g);
  mesh(box(3.2,2,2.7),M.creme,0,1,0,g);for(const a of [-1.6,1.6])for(const b of [-1.35,1.35])mesh(box(.2,2.1,.2),M.bois,a,1.05,b,g);mesh(box(3.3,.16,2.8),M.bois,0,.1,0,g);
  mesh(box(.9,1.45,.1),M.bois,0,.75,1.38,g);mesh(box(.62,.55,.1),M.lampe,1.05,1.15,1.37,g);mesh(box(.62,.55,.1),M.lampe,-1.05,1.15,1.37,g);
  const t=mesh(new THREE.CylinderGeometry(.35,3.05,1.25,4,1).rotateY(Math.PI/4),M.toit,0,2.6,0,g);t.scale.z=.88;mesh(box(1.1,.18,.24),M.noir,0,3.25,0,g);bloc(x,n.y,z,3.3*s,2.8*s,ry,2.2*s)};
 const vers=a=>Math.atan2(-Math.cos(a),-Math.sin(a));maison(.1,vers(.1));maison(-.78,vers(-.78),.9);maison(.98,vers(.98),.9);
 for(const a of [2.55,3.6]){const x=n.p.x+Math.cos(a)*7,z=n.p.z+Math.sin(a)*7;mesh(new THREE.CylinderGeometry(.13,.24,2.3,6),M.bois,x,n.y+1.1,z);for(const [u,v,w,s] of [[0,2.7,0,1.05],[.65,2.3,.3,.7],[-.5,2.35,-.4,.75]])mesh(new THREE.IcosahedronGeometry(s,0),M.erable,x+u,n.y+v,z+w);solides.push({t:'d',x,y:n.y+2.2,z,r:.3,bas:-9})}
 lanterne(n.p.x-2.6,n.y,n.p.z+7.4);lanterne(n.p.x+1.6,n.y,n.p.z+8);for(const i of [3,6,9]){const q=ILES[i];lanterne(q.p.x*(1-(q.r-1)/q.R),q.y,q.p.z*(1-(q.r-1)/q.R))}
}
// Grande porte
const porte=new THREE.Group();{const n=ILES.at(-1),av=ILES.at(-2),d=n.p.clone().sub(av.p).setY(0).normalize();porte.position.copy(n.p).addScaledVector(d,3.6);porte.rotation.y=Math.atan2(d.x,d.z);W.add(porte);
 for(const s of [-1,1]){mesh(new THREE.CylinderGeometry(.3,.38,4.8,10),M.rouge,s*2,2.4,0,porte);mesh(new THREE.CylinderGeometry(.45,.5,.6,10),M.noir,s*2,.3,0,porte);mesh(new THREE.SphereGeometry(.34,10,8).scale(1,1.25,1),M.lampe,s*1.2,3.15,0,porte);const q=V(s*2,0,0).applyAxisAngle(V(0,1,0),porte.rotation.y).add(porte.position);solides.push({t:'d',x:q.x,y:n.y+4.5,z:q.z,r:.4,bas:-9})}
 mesh(box(6,.42,.6),M.rouge,0,4.95,0,porte);mesh(box(6.7,.3,.85),M.noir,0,5.3,0,porte);mesh(box(4.4,.3,.35),M.rouge,0,4,0,porte)}
const lueur=new THREE.Mesh(new THREE.PlaneGeometry(3.4,3.7),new THREE.ShaderMaterial({transparent:true,side:THREE.DoubleSide,depthWrite:false,uniforms:{t:temps},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float t;varying vec2 u;void main(){vec2 p=(u-.5)*2.;float r=length(p),a=atan(p.y,p.x);float s=.5+.5*sin(a*3.+r*9.-t*3.);gl_FragColor=vec4(mix(vec3(.2,.95,.9),vec3(1.,1.,.85),s),(1.-smoothstep(.55,1.,r))*(.55+.4*s));}'}));lueur.position.y=1.95;porte.add(lueur);

// Rochers, nuages, fumée
{const g=new THREE.ConeGeometry(1,1,6,1),im=new THREE.InstancedMesh(g,M.roche,90),m=new THREE.Matrix4(),q=new THREE.Quaternion();for(let i=0;i<90;i++){const a=rnd()*TAU,R=62+rnd()*130,h=3+rnd()*13;q.setFromEuler(new THREE.Euler(rnd()*.25,rnd()*6,rnd()*.25));im.setMatrixAt(i,m.compose(V(Math.cos(a)*R,h/2-1,Math.sin(a)*R),q,V(h*.42,h,h*.38)))}W.add(im);
 const ng=new THREE.IcosahedronGeometry(1,1),nm=new THREE.MeshBasicMaterial({color:'#fff1df',fog:false}),nu=new THREE.InstancedMesh(ng,nm,70);for(let i=0;i<14;i++){const a=i/14*TAU+rnd()*.3,R=230+rnd()*50,y=42+rnd()*70;for(let j=0;j<5;j++){const s=(9-Math.abs(j-2)*2.3)*(1+rnd()*.4);nu.setMatrixAt(i*5+j,m.compose(V(Math.cos(a+(j-2)*.045)*R,y+rnd()*2,Math.sin(a+(j-2)*.045)*R),q.identity(),V(s*1.3,s*.55,s*1.3)))}}W.add(nu)}
const NF=26,fumee=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshLambertMaterial({color:'#6b4a58',emissive:'#7a3a3a',emissiveIntensity:.35,flatShading:true}),NF);fumee.frustumCulled=false;W.add(fumee);
const NB=130,bp=new Float32Array(NB*3),bv=[];for(let i=0;i<NB;i++){bp[i*3]=(rnd()-.5)*70;bp[i*3+1]=rnd()*24;bp[i*3+2]=(rnd()-.5)*70;bv.push([rnd()*6,.8+rnd()*1.6])}
const bg=new THREE.BufferGeometry();bg.setAttribute('position',new THREE.BufferAttribute(bp,3));const braises=new THREE.Points(bg,new THREE.PointsMaterial({color:'#ffd36b',size:.13,transparent:true,opacity:.9}));braises.frustumCulled=false;W.add(braises);

volcan.arrive=p=>{const q=porte.worldToLocal(p.clone());return Math.abs(q.x)<1.7&&Math.abs(q.z)<.7&&q.y>-.5&&q.y<3.5};

// ═════════════ NIVEAU 2 : LA PLAGE ═════════════
// Une île dont on fait le tour : la mer à l'extérieur, la jungle au milieu, trois passages d'eau à traverser.
const bordMer=a=>48+2*Math.sin(3*a+.6)+1.3*Math.sin(5*a), bordJungle=a=>31+1.2*Math.sin(4*a+1);
const PASSAGES=[{a:62,l:6.4},{a:150,l:7},{a:236,l:9}]; // a = angle, l = demi-largeur en degrés
const creux=a=>{let c=0;for(const p of PASSAGES)c=Math.max(c,Math.exp(-1*(Math.abs(angle(a-p.a*Math.PI/180))*180/Math.PI/p.l)**4));return c};
const lisse=(a,b,x)=>THREE.MathUtils.smoothstep(x,a,b);
function hauteurPlage(x,z){const a=Math.atan2(z,x),t=bordMer(a)-Math.hypot(x,z);let h=t<0?Math.max(-4,t*.17):1.9*(1-Math.exp(-t/6))+.2*Math.sin(x*.36)*Math.sin(z*.41)*lisse(1,6,t);return lerp(h,Math.min(h,-2.4),creux(a))}
const CHEMIN_PLAGE=[
 {a:0,  drapeau:true, mot:['Fais le tour de l’île jusqu’au bateau !','Fais le tour de l’île jusqu’au bateau !']},
 {a:20, mot:['Des crabes ! Évite-les ou saute par-dessus','Des crabes ! Évite-les ou saute par-dessus']},
 {a:49, mot:['Saute de rocher en rocher','Saute de rocher en rocher']},
 {a:74, drapeau:true, mot:['Un crocodile ! Appuie sur R : la terre tremble !','Un crocodile ! Touche Poing : la terre tremble !']},
 {a:101,mot:['Encore des crabes !','Encore des crabes !']},
 {a:126.5,mot:['Un camp de gobelins, puis le ponton','Un camp de gobelins, puis le ponton']},
 {a:163,drapeau:true, mot:['Deux crocodiles ! Passe vite !','Deux crocodiles ! Passe vite !']},
 {a:197,mot:['Ces crabes sont rapides !','Ces crabes sont rapides !']},
 {a:221,mot:['Attends le radeau, puis saute dessus','Attends le radeau, puis saute dessus']},
 {a:251,drapeau:true, mot:['Appuie sur T : Pipo devient un dragon !','Touche Dragon : Pipo devient un dragon !']},
 {a:295.5,mot:['Les gobelins gardent le bateau !','Les gobelins gardent le bateau !']},
];
const plage=ouvre('plage',CHEMIN_PLAGE,{brume:'#cdeeea',sol:'#f5dcae',ciel:[[.72,.92,.90],[.86,.96,.92],[.33,.76,.88],[.06,.42,.72]],biais:.1,objets:['étoile de mer','étoiles de mer'],poussiere:'#c98a48',cocos:[],feux:[],palmes:[],sable:{sable:true},
 terrain:hauteurPlage,mur:(x,z)=>bordJungle(Math.atan2(z,x)),
 etape:p=>{let a=Math.atan2(p.z,p.x)*180/Math.PI;if(a<-15)a+=360;let i=0;CHEMIN_PLAGE.forEach((n,j)=>{if(a>=n.a-3)i=j});return i}});
{
 for(const n of CHEMIN_PLAGE){n.R=39.5;n.p=polaire(n.a,n.R,0);n.y=n.p.y=hauteurPlage(n.p.x,n.p.z);n.r=4}
 const sur=(a,R)=>{const p=polaire(a,R,0);p.y=hauteurPlage(p.x,p.z);return p};
 // sable (aussi sous l'eau)
 {const na=360,nr=44,P=[],C=[],I=[],c=new THREE.Color(),sec=new THREE.Color('#f6d9a0'),mou=new THREE.Color('#d6ac70'),fond=new THREE.Color('#2fa9b0'),herbe=new THREE.Color('#8fae55');
  for(let j=0;j<=nr;j++)for(let i=0;i<na;i++){const a=i/na*TAU,R=29+j*.85,x=Math.cos(a)*R,z=Math.sin(a)*R,h=hauteurPlage(x,z);P.push(x,h,z);c.copy(mou).lerp(sec,lisse(.12,.75,h));c.lerp(herbe,.75*(1-lisse(.6,3.2,R-bordJungle(a)+Math.sin(a*40)*.5))*lisse(.8,1.4,h));c.lerp(fond,1-lisse(-2.2,-.2,h));C.push(c.r,c.g,c.b)}
  for(let j=0;j<nr;j++)for(let i=0;i<na;i++){const p=j*na+i,q=j*na+(i+1)%na;I.push(p,q,p+na,q,q+na,p+na)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));m.receiveShadow=true;W.add(m)}
 // mer
 const eau=new THREE.ShaderMaterial({transparent:true,uniforms:{t:temps,brume:{value:BRUME}},vertexShader:'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
  fragmentShader:`uniform float t;uniform vec3 brume;varying vec3 w;
  vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
  float cell(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=.5+.42*sin(t*.8+6.28*h2(i+g));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
  void main(){float a=atan(w.z,w.x),d=length(w.xz)-(48.+2.*sin(3.*a+.6)+1.3*sin(5.*a));float c=cell(w.xz*.28+vec2(t*.05,0.));
  vec3 k=mix(vec3(.16,.78,.76),vec3(.02,.42,.60),smoothstep(0.,34.,d));k=mix(k,vec3(.86,1.,.97),(1.-smoothstep(.02,.09,c))*(.55-.35*smoothstep(10.,70.,d)));
  float v=d-.6*sin(a*37.)-.3*sin(a*71.+t),e=0.;for(int i=0;i<2;i++){float q=fract(t*.13+float(i)*.5),x=6.5*(1.-q)-1.2;e=max(e,(1.-smoothstep(.12,.5,abs(v-x)))*smoothstep(0.,.25,q)*(1.-smoothstep(.8,1.,q)));}k=mix(k,vec3(1.),e*step(-3.,d));
  float f=smoothstep(55.,210.,distance(w,cameraPosition));gl_FragColor=vec4(mix(k,brume,f*.85),mix(.62,1.,smoothstep(0.,9.,d))+e*.3);\n#include <colorspace_fragment>\n}`});
 const mer2=new THREE.Mesh(new THREE.RingGeometry(27,360,96,1).rotateX(-Math.PI/2),eau);W.add(mer2);
 // colline de jungle
 {const na=90,ny=14,P=[],C=[],I=[],c=new THREE.Color(),ro=new THREE.Color('#9a7b62'),v1=new THREE.Color('#4f9a45'),v2=new THREE.Color('#2f7a3e');
  for(let j=0;j<=ny;j++)for(let i=0;i<na;i++){const a=i/na*TAU,u=j/ny,falaise=Math.min(1,u*4),k=Math.max(0,(u-.25)/.75),R=(bordJungle(a)+.5*Math.sin(a*23+j)-falaise*1.2)*(1-Math.pow(k,1.25)),y=-1+falaise*5.5+13*Math.sin(k*Math.PI/2)+Math.sin(a*7+j*1.7)*.8*(j&&j<ny?1:0);P.push(Math.cos(a)*R,y,Math.sin(a)*R);c.copy(ro).lerp(rnd()<.5?v1:v2,lisse(.12,.28,u));C.push(c.r,c.g,c.b)}
  for(let j=0;j<ny;j++)for(let i=0;i<na;i++){const p=j*na+i,q=j*na+(i+1)%na;I.push(p,p+na,q,q,p+na,q+na)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();const m=new THREE.Mesh(g,mat('#fff',{vertexColors:true,side:THREE.DoubleSide}));m.receiveShadow=true;W.add(m);
  const n=150,im=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),mat('#fff'),n),m4=new THREE.Matrix4(),q=new THREE.Quaternion();for(let i=0;i<n;i++){const a=rnd()*TAU,u=Math.sqrt(rnd()),R=u*(bordJungle(a)-2.6),s=1.5+rnd()*1.6,y=4.2+13*Math.sin((1-Math.pow(u,.8))*Math.PI/2);im.setMatrixAt(i,m4.compose(V(Math.cos(a)*R,y+s*.3,Math.sin(a)*R),q,V(s*1.15,s*.9,s*1.15)));im.setColorAt(i,c.set(['#4fa64a','#2f8443','#76b84e'][i%3]))}W.add(im)}
 // palmiers, avec des noix de coco qui tombent quand la terre tremble
 const feuille=(()=>{const g=new THREE.BufferGeometry(),P=[],I=[],n=6;for(let i=0;i<=n;i++){const u=i/n,x=u*2.7,y=.55*Math.sin(u*2.1)-1.25*u*u,w=.42*Math.sin(Math.PI*Math.min(1,u*.93+.09))+.02;P.push(x,y-.14,-w,x,y+.05,0,x,y-.14,w);if(i<n)for(const s of [0,1]){const p=i*3+s;I.push(p,p+1,p+3,p+1,p+4,p+3)}}g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();return g})();
 const palmier=(p,s,cap)=>{const g=new THREE.Group();g.position.copy(p);g.rotation.y=cap;g.scale.setScalar(s);W.add(g);plage.palmes.push(g);let x=0,y=-.2;for(let i=0;i<7;i++){const o=mesh(new THREE.CylinderGeometry(.17-.012*i,.22-.012*i,.85,7),i%2?M.tronc:M.bois,x,y+.4,0,g);o.rotation.z=-.05-.035*i;x+=.05+.03*i;y+=.77}
  for(let i=0;i<9;i++){const f=mesh(feuille,i%2?M.palme:M.palme2,x,y+.05,0,g);f.rotation.set(0,i/9*TAU+i%2*.2,0);f.scale.setScalar(i%2?1:.86)}
  g.updateMatrixWorld();for(let i=0;i<3;i++){const a=i*2.1,q=g.localToWorld(V(x+Math.cos(a)*.26,y-.18,Math.sin(a)*.26));plage.cocos.push({o:mesh(new THREE.IcosahedronGeometry(.19*s,1),M.coco,q.x,q.y,q.z),y0:q.y,v:0})}
  solides.push({t:'d',x:p.x,y:p.y+4,z:p.z,r:.28,bas:-9})};
 for(const [a,d,s] of [[-9,3,1.1],[8,2.4,.95],[17,3.2,1.15],[43,2.4,1],[53,2,1.1],[73,2.5,1.05],[82,3.4,.95],[99,2.3,1.15],[112,2.6,1],[131,2.8,1.1],[140,2.2,.95],[160,2.4,1.1],[172,3,1],[191,2.5,1.1],[199,2.2,.95],[214,2.6,1.1],[223,2.1,1],[249,2.4,1.1],[260,3,.95],[277,2.4,1.1],[290,2.8,1],[300,2.3,1.15],[325,3,1.1]])palmier(sur(a,bordJungle(a*Math.PI/180)+d),s,-a*Math.PI/180+(rnd()-.5)*1.2);
 // passages
 {const y=.75;for(const a of [59.2,64.8])pilier(...polaire(a,39.5,y).toArray(),1.3,M.galet2);for(const a of [59.2,64.8]){const p=polaire(a,39.5,y);cristal(p.x,p.y+.4,p.z)}
  const A=sur(141.3,39.5),B=sur(158.7,39.5),c=A.clone().add(B).multiplyScalar(.5),dx=B.x-A.x,dz=B.z-A.z,l=Math.hypot(dx,dz),ry=Math.atan2(dx,dz),h=Math.max(A.y,B.y)+.12,o=new THREE.Group();o.position.set(c.x,h,c.z);o.rotation.y=ry;W.add(o);const k=Math.ceil(l/.62);for(let i=0;i<k;i++)mesh(box(2.9+(i%3)*.12,.16,.52),i%2?M.tronc:M.bois,0,-.08,-l/2+l/k*(i+.5),o);for(let i=0;i<4;i++)for(const s of [-1,1]){mesh(new THREE.CylinderGeometry(.13,.13,4.2,7),M.bois,s*1.45,-1.3,-l/2+.5+(l-1)*i/3,o)}
  solides.push({t:'b',x:c.x,z:c.z,w:3,l,c:Math.cos(ry),s:Math.sin(ry),y0:h,y1:h,bas:-9});for(const u of [.3,.5,.7])cristal(lerp(A.x,B.x,u),h,lerp(A.z,B.z,u));
  const r=1.8,ra=new THREE.Group();W.add(ra);for(let i=0;i<6;i++)mesh(new THREE.CylinderGeometry(.29,.29,3.5-Math.abs(i-2.5)*.35,8).rotateX(Math.PI/2),i%2?M.tronc:M.bois,(i-2.5)*.58,-.27,0,ra);for(const z of [-.9,.9])mesh(box(3.5,.1,.2),M.creme,0,-.02,z,ra);ra.rotation.y=-236*Math.PI/180+Math.PI/2;
  const s={t:'d',x:0,y:.45,z:0,r,o:ra,a:polaire(229.4,39.5,.45),b:polaire(242.6,39.5,.45),f:0,dx:0,dy:0,dz:0,mobile:true};Object.assign(s,{x:s.a.x,z:s.a.z});solides.push(s);mobiles.push(s);const m=polaire(236,39.5,1.4);cristal(m.x,m.y,m.z)}
 // cascade
 const chute=new THREE.Mesh(new THREE.PlaneGeometry(4.6,7.5,6,1),new THREE.ShaderMaterial({transparent:true,side:THREE.DoubleSide,uniforms:{t:temps},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float t;varying vec2 u;void main(){float s=sin(u.x*38.+sin(u.y*9.+t*7.))*.5+.5,q=sin(u.y*26.+t*13.+sin(u.x*17.)*3.)*.5+.5;gl_FragColor=vec4(mix(vec3(.35,.82,.86),vec3(1.),s*q*.8+.25*(1.-u.y)),smoothstep(0.,.12,u.x)*smoothstep(1.,.88,u.x)*.93);\n#include <colorspace_fragment>\n}'.replace(/\\n/g,'\n')}));
 {const p=polaire(150,bordJungle(150*Math.PI/180)+.75,2.1);plage.chute=chute;chute.position.copy(p);chute.rotation.y=Math.atan2(p.x,p.z);W.add(chute)}
 // rochers qui ferment la fin de la plage
 for(let i=0;i<8;i++){const p=polaire(341+(i%2)*2.5,29+i*4,0);pilier(p.x,7.5-i*.45,p.z,3.4,M.vert)}
 // galets, parasols, serviettes, château de sable
 for(let i=0;i<46;i++){const a=rnd()*330,q=a*Math.PI/180,p=sur(a,bordMer(q)+(rnd()<.6?2+rnd()*9:-rnd()*1.5));const s=.25+rnd()*.7;mesh(new THREE.IcosahedronGeometry(s,0).scale(1.2,.7,1),i%2?M.galet:M.galet2,p.x,p.y+s*.15,p.z)}
 for(const [a,R,c] of [[6,44.5,'#d3222f'],[92,45,'#23a4b8'],[186,44.5,'#d3222f'],[272,45,'#ff7a1a']]){const p=sur(a,R),g=new THREE.Group();g.position.copy(p);g.rotation.y=a;W.add(g);mesh(new THREE.CylinderGeometry(.05,.05,2.8,6),M.creme,0,1.4,0,g).parent.rotation.z=.12;const n=10,G=new THREE.ConeGeometry(1.6,.65,n,1,true).toNonIndexed(),K=[],k1=new THREE.Color(c),k2=new THREE.Color('#fff4e2');for(let i=0;i<G.attributes.position.count;i++){const q=Math.floor(i/6)%2?k1:k2;K.push(q.r,q.g,q.b)}G.setAttribute('color',new THREE.Float32BufferAttribute(K,3));mesh(G,mat('#fff',{vertexColors:true,side:THREE.DoubleSide}),0,2.75,0,g);mesh(box(.95,.05,2),mat(c),1.3,.05,.2,g).castShadow=false;solides.push({t:'d',x:p.x,y:p.y+2.2,z:p.z,r:.15,bas:-9})}
 {const p=sur(-3,41.5),g=new THREE.Group();g.position.copy(p);W.add(g);mesh(new THREE.CylinderGeometry(.55,.7,.7,12),M.sable,0,.35,0,g);mesh(new THREE.ConeGeometry(.3,.5,10),M.sable,0,.95,0,g);for(let i=0;i<4;i++){const a=i*TAU/4;mesh(new THREE.CylinderGeometry(.24,.3,.6,9),M.sable,Math.cos(a)*.85,.3,Math.sin(a)*.85,g);mesh(new THREE.ConeGeometry(.25,.35,9),M.sable,Math.cos(a)*.85,.77,Math.sin(a)*.85,g)}mesh(box(.4,.24,.03),M.rouge,.2,1.4,0,g);mesh(box(.03,.5,.03),M.bois,0,1.3,0,g);solides.push({t:'d',x:p.x,y:p.y+.7,z:p.z,r:1.05,bas:-9})}
 // drapeaux
 CHEMIN_PLAGE.forEach((n,i)=>{if(!n.drapeau)return;const p=sur(n.a,43.5),g=new THREE.Group();g.position.copy(p);g.rotation.y=-n.a*Math.PI/180+Math.PI;W.add(g);mesh(new THREE.CylinderGeometry(.07,.09,3.4,6),M.bois,0,1.7,0,g);drapeaux[i]=mesh(box(1.1,1.7,.06),M.creme.clone(),.62,2.4,0,g);mesh(new THREE.CylinderGeometry(.3,.3,.09,18).rotateX(Math.PI/2),M.lampe,.62,2.5,0,g)});
 // étoiles de mer à ramasser
 for(const [a,R] of [[4,38],[10,42],[15,37],[25,40],[34,43],[42,38],[52,41],[71,39.5],[79,43],[88,36],[95,41],[105,38],[112,42.5],[120,38],[129,41],[136,38.5],[162,40],[170,36.5],[178,43],[187,38],[195,41],[206,37.5],[213,42],[222,39.5],[248,39.5],[257,42.5],[264,37],[274,41],[281,38],[288,42],[297,39],[306,42]]){const p=sur(a,R);cristal(p.x,p.y,p.z)}
 // ennemis
 for(const [a,R,am,v] of [[29,39.5,4,1],[38,39.5,4.5,1.2],[104,40,4.5,1.2],[111,39.5,5,1.4],[118,40,4.5,1.25],[203,40,5,1.7],[209,39.5,5,1.55],[215.5,40,4.5,1.8],[284,40,5,1.5],[291,39.5,5,1.7]])crabe(a,R,am,v);
 for(const [a,nb] of [[89,1],[180,2],[267,2]]){const p=sur(a,39.5),n={a,p,y:p.y,r:6.6};for(let j=0;j<nb;j++)crocos.push(croco(n,j))}
 for(const [a,nb,ray] of [[13,1,4.4],[135,2,3.9],[303.5,3,4.3]]){const p=sur(a,39.5),n={a,p,y:p.y,r:ray};for(let j=0;j<nb;j++)crocos.push(gobelin(n,j));feuDeCamp(sur(a+1,34.6))}
 for(const [a,t,c] of [[46,1.05,['#c2417f','#ffc2d6']],[164,1.1,['#3f6fc9','#bfe3ff']],[251,1.35,['#8a2fa8','#f3b7ff']]])poulpe(a,t,c);
 // bateau d'arrivée
 {const q=316*Math.PI/180,p=polaire(316,bordMer(q)+1.2,.1),g=new THREE.Group();g.position.copy(p);g.rotation.y=-q+.5;W.add(g);const co=new THREE.SphereGeometry(1,16,8,0,TAU,Math.PI/2,Math.PI/2).scale(1.15,.95,3.3);mesh(co,mat('#8a4a2c',{side:THREE.DoubleSide}),0,.75,0,g);mesh(new THREE.TorusGeometry(1,.075,6,28).rotateX(Math.PI/2).scale(1.15,1,3.3),M.rouge,0,.76,0,g);mesh(new THREE.CircleGeometry(.96,20).rotateX(-Math.PI/2).scale(1.05,1,3),M.tronc,0,.42,0,g);mesh(new THREE.CylinderGeometry(.08,.1,5,7),M.bois,0,2.8,.2,g);
  const v=new THREE.PlaneGeometry(2.7,3,6,6),A=v.attributes.position;for(let i=0;i<A.count;i++)A.setZ(i,.5*Math.cos(A.getX(i)/1.35*1.4)*Math.cos(A.getY(i)/1.5*1.2));v.computeVertexNormals();mesh(v,new THREE.MeshStandardMaterial({color:'#ff7a1a',side:THREE.DoubleSide,roughness:.9}),0,3.5,.25,g);const d=mesh(new THREE.CircleGeometry(.62,24),new THREE.MeshStandardMaterial({color:'#fff4e2',side:THREE.DoubleSide}),0,3.5,.84,g);d.castShadow=false;mesh(box(2.9,.1,.1),M.bois,0,5,.25,g);mesh(box(2.9,.1,.1),M.bois,0,2,.25,g);
  const an=mesh(new THREE.TorusGeometry(2.1,.09,6,30).rotateX(Math.PI/2),M.lampe,0,0,0,W);const s=polaire(316,bordMer(q)-2.2,0);an.position.set(s.x,hauteurPlage(s.x,s.z)+.25,s.z);an.castShadow=false;plage.bateau=g;plage.anneau=an;plage.fin=V(s.x,hauteurPlage(s.x,s.z)+1.9,s.z);plage.arrive=p=>Math.hypot(p.x-s.x,p.z-s.z)<2.1&&p.y<4}
 // îlots, nuages, mouettes
 for(let i=0;i<13;i++){const a=i/13*TAU+rnd()*.3,R=105+rnd()*70,s=5+rnd()*8,p=V(Math.cos(a)*R,0,Math.sin(a)*R);mesh(new THREE.IcosahedronGeometry(s,1).scale(1.5,.35,1.1),M.sable,p.x,-.6,p.z).castShadow=false;mesh(new THREE.IcosahedronGeometry(s*.7,1).scale(1.3,.8,1),i%2?M.vert:M.palme,p.x,s*.35,p.z).castShadow=false}
 {const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),nu=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:'#ffffff',fog:false}),70);for(let i=0;i<14;i++){const a=i/14*TAU+rnd()*.3,R=230+rnd()*50,y=46+rnd()*60;for(let j=0;j<5;j++){const s=(9-Math.abs(j-2)*2.3)*(1+rnd()*.4);nu.setMatrixAt(i*5+j,m4.compose(V(Math.cos(a+(j-2)*.045)*R,y+rnd()*2,Math.sin(a+(j-2)*.045)*R),q,V(s*1.3,s*.55,s*1.3)))}}W.add(nu)}
 const mouettes=[];{const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute([0,0,.18,0,0,-.22,1.1,.1,-.15],3));G.computeVertexNormals();const m=new THREE.MeshBasicMaterial({color:'#ffffff',side:THREE.DoubleSide});for(let i=0;i<7;i++){const g=new THREE.Group();const a=new THREE.Mesh(G,m),b=new THREE.Mesh(G,m);b.scale.x=-1;g.add(a,b);W.add(g);mouettes.push({g,a,b,R:44+i*4,f:i*.9,y:9+i%3*2.5})}}
 plage.anime=dt=>{for(const g of plage.palmes)g.visible=Math.hypot(g.position.x-camera.position.x,g.position.z-camera.position.z)>4.2; // un palmier collé à la caméra s'efface
  plage.feux.forEach((f,i)=>f.scale.set(1+.1*Math.sin(horloge*13+i),1+.2*Math.sin(horloge*17+i*2),1+.1*Math.cos(horloge*11+i)));for(const m of mouettes){const a=horloge*.13+m.f;m.g.position.set(Math.cos(a)*m.R,m.y+Math.sin(horloge+m.f),Math.sin(a)*m.R);m.g.rotation.y=-a;const b=Math.sin(horloge*7+m.f)*.5;m.a.rotation.z=b;m.b.rotation.z=-b}
  plage.bateau.position.y=.1+Math.sin(horloge*1.3)*.09;plage.bateau.rotation.z=Math.sin(horloge*1.1)*.04;plage.anneau.scale.setScalar(1+.06*Math.sin(horloge*4));
  for(const c of plage.cocos)if(c.v){c.v+=dt*14;const s=hauteurPlage(c.o.position.x,c.o.position.z)+.16;if(c.o.position.y>s){c.o.position.y=Math.max(s,c.o.position.y-c.v*dt)}else if((c.v-=dt*13)>40||(c.sol=(c.sol||0)+dt)>5){c.o.position.y=c.y0;c.v=c.sol=0}}}
}


// ═════════════ NIVEAU 3 : L'AMAZONIE ═════════════
// Un sentier qui serpente dans la jungle, coupé par la rivière, jusqu'à un vieux temple.
const sentier=z=>13*Math.sin(z*.032)+5*Math.sin(z*.075), largeur=z=>7.5+1.3*Math.sin(z*.06)+8*lisse(188,203,z);
const RIVIERES=[{z:46,l:6},{z:100,l:12},{z:158,l:7}];
const riviere=(x,z)=>{let c=0;for(const r of RIVIERES)c=Math.max(c,Math.exp(-1*(Math.abs(z-r.z-2*Math.sin(x*.13)*lisse(4,14,Math.abs(x-sentier(r.z))))/r.l)**4));return c};
function hauteurJungle(x,z){const d=Math.abs(x-sentier(z)),w=largeur(z);const h=.95+.22*Math.sin(x*.4)*Math.sin(z*.33)+3.2*lisse(w,w+6,d);return lerp(h,-2.4,riviere(x,z))}
const CHEMIN_JUNGLE=[
 {z:0,  drapeau:true, mot:['Suis le sentier jusqu’au vieux temple !','Suis le sentier jusqu’au vieux temple !']},
 {z:33, mot:['Traverse sur le tronc','Traverse sur le tronc']},
 {z:58, drapeau:true, mot:['Saute sur les champignons, puis attrape les lianes !','Saute sur les champignons, puis attrape les lianes !']},
 {z:84, mot:['Vite ! Les nénuphars coulent sous tes pieds','Vite ! Les nénuphars coulent sous tes pieds']},
 {z:115,drapeau:true, mot:['Grimpe sur les ruines pour trouver de l’or','Grimpe sur les ruines pour trouver de l’or']},
 {z:147,mot:['Passe le pont suspendu','Passe le pont suspendu']},
 {z:168,drapeau:true, mot:['Des gobelins ! Tape du poing avec R','Des gobelins ! Touche Poing']},
 {z:191,mot:['Voilà le temple ! Monte l’escalier','Voilà le temple ! Monte l’escalier']},
];
const jungle=ouvre('jungle',CHEMIN_JUNGLE,{brume:'#b7d6ae',fog:[26,135],sol:'#6f9a4c',ciel:[[.72,.86,.66],[.87,.93,.74],[.52,.80,.70],[.13,.45,.47]],biais:0,objets:['pépite d’or','pépites d’or'],poussiere:'#a9814e',feux:[],rayons:[],geo:new THREE.IcosahedronGeometry(.36,0).scale(1,.85,.8),
 matiere:new THREE.MeshStandardMaterial({color:'#ffc928',emissive:'#a86a00',emissiveIntensity:.55,metalness:.35,roughness:.3,flatShading:true}),sable:{sable:true},terrain:hauteurJungle,
 dir:p=>Math.atan2(sentier(p.z+3)-sentier(p.z-1),4),
 borne:(o,m=.5)=>{o.z=clamp(o.z,-6-m,232);const c=sentier(o.z),w=largeur(o.z)+m;o.x=clamp(o.x,c-w,c+w)},
 etape:p=>{let i=0;CHEMIN_JUNGLE.forEach((n,j)=>{if(p.z>=n.z-1)i=j});return i}});
{
 const ici=(z,dx=0)=>V(sentier(z)+dx,hauteurJungle(sentier(z)+dx,z),z);
 for(const n of CHEMIN_JUNGLE){n.p=ici(n.z);n.y=n.p.y;n.r=4}
 const J={ecorce:mat('#7b5a3c'),ecorce2:mat('#5e4430'),mousse:mat('#6f9a3e'),pierre:mat('#8f9484'),pierre2:mat('#747b6d'),or:new THREE.MeshStandardMaterial({color:'#ffc928',emissive:'#8a5600',emissiveIntensity:.5,metalness:.4,roughness:.35,flatShading:true}),liane:mat('#5f8a35'),chapeau:mat('#e0453a'),pied:mat('#f2e3c4'),nenu:mat('#4fae52'),nenu2:mat('#2f7f45'),rose:mat('#ff8fc0')};
 const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),eu=new THREE.Euler(),co=new THREE.Color();
 // sol
 {const nx=70,nz=260,P=[],C=[],I=[],te=new THREE.Color('#a87f4d'),he=new THREE.Color('#5f8f3a'),he2=new THREE.Color('#3f7032'),va=new THREE.Color('#5b4a2c');
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const z=-26+j*1.06,x=sentier(z)+(i/nx-.5)*72,h=hauteurJungle(x,z),d=Math.abs(x-sentier(z));P.push(x,h,z);co.copy(te).lerp(he,lisse(1.6,4,d+Math.sin(z*.7+x)*.7)).lerp(he2,lisse(7,13,d));co.lerp(va,1-lisse(-.3,.55,h));C.push(co.r,co.g,co.b)}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const p=j*(nx+1)+i;I.push(p,p+nx+1,p+1,p+1,p+nx+1,p+nx+2)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));m.receiveShadow=true;W.add(m)}
 // rivière
 W.add(new THREE.Mesh(new THREE.PlaneGeometry(260,330).rotateX(-Math.PI/2).translate(0,0,110),new THREE.ShaderMaterial({transparent:true,uniforms:{t:temps,brume:{value:BRUME}},vertexShader:'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
  fragmentShader:`uniform float t;uniform vec3 brume;varying vec3 w;
  vec2 h2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
  float cell(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=.5+.42*sin(t*.9+6.28*h2(i+g));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
  void main(){float c=cell(vec2(w.x*.22-t*.35,w.z*.5));vec3 k=mix(vec3(.20,.62,.52),vec3(.10,.42,.40),smoothstep(0.,.6,c));k=mix(k,vec3(.88,1.,.90),(1.-smoothstep(.02,.10,c))*.6);
  float f=smoothstep(26.,135.,distance(w,cameraPosition));gl_FragColor=vec4(mix(k,brume,f*.9),.86);\n#include <colorspace_fragment>\n}`})));
 // forêt : troncs, feuillages, buissons, fougères (tout est répété avec des instances)
 const inst=(g,m,n,ombre=true)=>{const o=new THREE.InstancedMesh(g,m,n);o.castShadow=ombre;o.receiveShadow=true;o.frustumCulled=false;W.add(o);return o};
 const poser=(o,i,x,y,z,sx,sy,sz,ry=0,rx=0,c)=>{q.setFromEuler(eu.set(rx,ry,0));o.setMatrixAt(i,m4.compose(V(x,y,z),q,V(sx,sy,sz)));if(c)o.setColorAt(i,co.set(c))};
 const cote=(i,min,max)=>{const z=-22+rnd()*262,s=i%2?1:-1,d=largeur(z)+min+rnd()*(max-min);return [sentier(z)+s*d,z,s]};
 const verts=['#3f8f3c','#2f7535','#5aa83f','#7bb845','#256b3a'];
 const NT=130,tr=inst(new THREE.CylinderGeometry(.62,1,1,8,1),J.ecorce,NT),ra=inst(new THREE.ConeGeometry(1,1,4),J.ecorce2,NT*3,false),fe=inst(new THREE.IcosahedronGeometry(1,1),mat('#fff'),NT*4);
 for(let i=0;i<NT;i++){let x,z;do{[x,z]=cote(i,3.2,24)}while(riviere(x,z)>.15||(z>200&&Math.abs(x-sentier(214))<19));const y=hauteurJungle(x,z)-.4,h=13+rnd()*9,r=.55+rnd()*.65;poser(tr,i,x,y+h/2,z,r,h,r,rnd()*6,0,verts[0]);tr.setColorAt(i,co.set(i%3?'#ffffff':'#c9d6b0'));
  for(let j=0;j<3;j++){const a=j*2.1+i;poser(ra,i*3+j,x+Math.cos(a)*r*1.1,y+1.1,z+Math.sin(a)*r*1.1,r*.75,3,r*.75,a)}
  for(let j=0;j<4;j++){const a=j*1.7+i,k=j?1:0,s=(j?2.3:3.2)+rnd()*1.3;poser(fe,i*4+j,x+Math.cos(a)*2.5*k,y+h-.3-k*(1+rnd()*2.4),z+Math.sin(a)*2.5*k,s*1.25,s*.62,s*1.25,a,0,verts[(i+j)%5])}}
 const NBu=420,bu=inst(new THREE.IcosahedronGeometry(1,1),mat('#fff'),NBu);for(let i=0;i<NBu;i++){let x,z;do{[x,z]=cote(i,1.7,15)}while(riviere(x,z)>.2||(z>200&&Math.abs(x-sentier(214))<16&&z<228));const s=.8+rnd()*1.7;poser(bu,i,x,hauteurJungle(x,z)+s*.35,z,s*1.2,s*.95,s*1.1,rnd()*6,0,verts[i%5])}
 const fougere=(n,L,larg,tombe)=>{const P=[],I=[];for(let f=0;f<n;f++){const a=f/n*TAU+(f%2)*.2,c=Math.cos(a),s=Math.sin(a),b=P.length/3,k=5;for(let i=0;i<=k;i++){const u=i/k,r=.08+u*L*(f%2?1:.8),y=.1+Math.sin(u*2)*L*.62-u*u*L*tombe,w=larg*Math.sin(Math.PI*Math.min(1,u*.9+.1))+.01;for(const e of [-1,0,1])P.push(c*r-s*w*e,y+(e?0:-.08),s*r+c*w*e);if(i<k)for(const e of [0,1]){const p=b+i*3+e;I.push(p,p+3,p+1,p+1,p+3,p+4)}}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();return g};
 const mf=mat('#fff',{side:THREE.DoubleSide}),NFo=330,fo=inst(fougere(9,1.5,.2,.55),mf,NFo),ba=inst(fougere(6,2.7,.48,.4),mf,110);
 for(let i=0;i<NFo;i++){let x,z;do{[x,z]=cote(i,-1.4,8)}while(riviere(x,z)>.12||(z>200&&z<228&&Math.abs(x-sentier(214))<13));const s=.7+rnd()*.7;poser(fo,i,x,hauteurJungle(x,z)-.05,z,s,s,s,rnd()*6,0,verts[(i*3)%5])}
 for(let i=0;i<110;i++){let x,z;do{[x,z]=cote(i,.4,5)}while(riviere(x,z)>.12||(z>200&&z<228&&Math.abs(x-sentier(214))<14));const s=.8+rnd()*.7;poser(ba,i,x,hauteurJungle(x,z)-.05,z,s,s*1.15,s,rnd()*6,0,['#74c044','#4da343','#93cc50'][i%3])}
 // fleurs de couleur au bord du sentier
 {const n=120,fl0=inst(new THREE.IcosahedronGeometry(.17,0),mat('#fff'),n,false);for(let i=0;i<n;i++){let x,z;do{[x,z]=cote(i,-1.2,2.5)}while(riviere(x,z)>.1||z>200);poser(fl0,i,x,hauteurJungle(x,z)+.35+rnd()*.7,z,1,1,1,0,0,['#ff4f7d','#ffd23c','#c45cff','#ff7a2a'][i%4])}}
 // grands arbres penchés au-dessus du sentier, avec des lianes
 const lianes=[];for(const [z,s] of [[14,1],[27,-1],[66,1],[80,-1],[124,1],[139,-1],[178,1],[188,-1]]){const c=sentier(z),w=largeur(z),x=c+s*(w+2),y=hauteurJungle(x,z)-.5,g=new THREE.Group();g.position.set(x,y,z);W.add(g);
  mesh(new THREE.CylinderGeometry(.95,1.6,11,9),J.ecorce,0,5.5,0,g);for(let j=0;j<5;j++){const a=j*TAU/5,o=mesh(new THREE.ConeGeometry(.55,3.4,4),J.ecorce2,Math.cos(a)*1.35,1.2,Math.sin(a)*1.35,g);o.rotation.set(Math.sin(a)*-.32,0,Math.cos(a)*.32)}
  const br=mesh(new THREE.CylinderGeometry(.35,.75,w*1.7,7),J.ecorce,-s*w*.75,11.6,0,g);br.rotation.z=s*1.35;for(const [u,r] of [[.2,3],[.9,2.6],[1.6,2.2]])mesh(new THREE.IcosahedronGeometry(r,1).scale(1.4,.55,1.2),mat(verts[Math.round(u*5)%5]),-s*w*u*.85,13+u*.6,(u-.9)*1.5,g);
  if(z!==66&&z!==80)for(let j=0;j<5;j++){const o=new THREE.Group();o.position.set(-s*w*(.25+j*.27),11.8,(j%2-.5)*.9);g.add(o);const L=4.2+(j*37%5)*.75;mesh(new THREE.CylinderGeometry(.055,.055,L,5),J.liane,0,-L/2,0,o);for(let k=1;k<4;k++)mesh(new THREE.OctahedronGeometry(.2).scale(1.3,.35,.8),J.mousse,(k%2-.5)*.3,-L*k/4,0,o).castShadow=false;lianes.push({o,f:z+j})}}
 // rayons de soleil
 {const m=new THREE.MeshBasicMaterial({color:'#fff3b0',transparent:true,opacity:.07,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,fog:false});for(const z of [8,22,38,62,76,92,108,122,136,150,172,186,204]){const o=new THREE.Mesh(new THREE.CylinderGeometry(.8,2,19,10,1,true),m);o.position.set(sentier(z)+Math.sin(z)*4,8.5,z);o.rotation.set(-.3,0,.38);W.add(o);jungle.rayons.push(o)}}
 // 1. tronc couché
 const pont=(z0,z1,y,larg)=>{const A=ici(z0),B=ici(z1),dx=B.x-A.x,dz=B.z-A.z,l=Math.hypot(dx,dz),ry=Math.atan2(dx,dz),c=V((A.x+B.x)/2,y,(A.z+B.z)/2);solides.push({t:'b',x:c.x,z:c.z,w:larg,l,c:Math.cos(ry),s:Math.sin(ry),y0:y,y1:y,bas:y-.6});const o=new THREE.Group();o.position.copy(c);o.rotation.y=ry;W.add(o);return {o,l,A,B}};
 {const {o,l,A,B}=pont(37.5,54.5,1.2,1.9);const t=mesh(new THREE.CylinderGeometry(1.12,1.3,l+1.5,11).rotateX(Math.PI/2),J.ecorce,0,-1.18,0,o);t.receiveShadow=true;for(let i=0;i<9;i++)mesh(new THREE.IcosahedronGeometry(.6,0).scale(1.2,.22,1.3),J.mousse,Math.sin(i*2.3)*.45,-.06,-l/2+1+i*(l-2)/8,o).castShadow=false;for(const s of [-1,1]){const b=mesh(new THREE.CylinderGeometry(.12,.26,2.4,6),J.ecorce2,s*1.3,-.2,s*3,o);b.rotation.z=-s*.95}
  for(const u of [.25,.5,.75])cristal(lerp(A.x,B.x,u),1.38,lerp(A.z,B.z,u))}
 // 2. champignons qui rebondissent
 const champi=(z,dx,y,r)=>{const p=ici(z,dx),g=new THREE.Group();g.position.set(p.x,p.y-.1,p.z);W.add(g);mesh(new THREE.CylinderGeometry(r*.28,r*.4,y,8),J.pied,0,y/2,0,g);const ch=new THREE.Group();ch.position.y=y;g.add(ch);mesh(new THREE.SphereGeometry(r,14,6,0,TAU,0,Math.PI/2).scale(1,.42,1),J.chapeau,0,-.3,0,ch);mesh(new THREE.CylinderGeometry(r*.98,r*.6,.16,14),J.pied,0,-.36,0,ch);for(let i=0;i<6;i++){const a=i*1.05;mesh(new THREE.SphereGeometry(.17,7,5).scale(1,.4,1),J.pied,Math.cos(a)*r*.6,-.3+r*.34,Math.sin(a)*r*.6,ch).castShadow=false}
  solides.push({t:'d',x:p.x,y:p.y+y+r*.1-.1,z:p.z,r:r*.95,bas:p.y+y-1.1,rebond:true,ch,u:0});cristal(p.x,p.y+y+3.2,p.z)};
 champi(66,-3.2,1.1,1.5);champi(71,2.6,1.4,1.7);champi(76.5,-1.8,1.2,1.5);
 // 3. nénuphars
 [[90.6,-.6],[94.8,1.5],[99.2,-1.1],[103.6,1.3],[108,-.4]].forEach(([z,dx],i)=>{const x=sentier(z)+dx,g=new THREE.Group();W.add(g);const r=1.65;mesh(new THREE.CylinderGeometry(r,r*.92,.13,18,1,false,.18,TAU-.36),J.nenu,0,-.07,0,g);mesh(new THREE.TorusGeometry(r-.03,.07,5,22,TAU-.36).rotateX(Math.PI/2).rotateY(.18-Math.PI/2),J.nenu2,0,.0,0,g);if(i%2){const f=new THREE.Group();f.position.set(-1,.12,-.7);g.add(f);for(let k=0;k<6;k++){const p=mesh(new THREE.ConeGeometry(.13,.42,4),J.rose,Math.cos(k*1.05)*.15,.12,Math.sin(k*1.05)*.15,f);p.rotation.set(Math.sin(k*1.05)*.7,0,-Math.cos(k*1.05)*.7)}mesh(new THREE.SphereGeometry(.09,7,5),M.jaune,0,.15,0,f)}
  const s={t:'d',x,y:.3,z,r,o:g,dx:0,dy:0,dz:0,mobile:true,nenu:true,enf:0,f:i};solides.push(s);mobiles.push(s);cristal(x,.4,z)});
 // 3 bis. lianes de Tarzan : des champignons jusqu'à l'autre rive
 jungle.tarzan=[];Object.assign(J,{tarzan:new THREE.MeshStandardMaterial({color:'#b5d13c',emissive:'#5f7a10',emissiveIntensity:.45,roughness:.8}),tarzan2:mat('#8a9a2a'),fleur:new THREE.MeshStandardMaterial({color:'#ff5fa8',emissive:'#b01860',emissiveIntensity:.5,flatShading:true})});
 for(const [z,dx,c] of [[73.6,.6,1],[82,-.6,-1],[90.6,0,-1],[99.2,.4,1],[107.8,0,1]])creeLiane(z,dx,c,J,verts);
 for(const [z,dx,y] of [[77.8,0,5.4],[86.3,-.3,5.4],[94.9,.2,5.4],[103.5,.2,5.4],[111.5,0,4.6]])cristal(sentier(z)+dx,y,z);
 // 4. ruines à escalader
 const ruine=(z,dx,h,r)=>{const p=ici(z,dx),n=7,g=new THREE.Group();g.position.set(p.x,p.y+h,p.z);W.add(g);mesh(new THREE.CylinderGeometry(r,r*1.08,h+1,n),J.pierre,0,-(h+1)/2-.15,0,g);mesh(new THREE.CylinderGeometry(r+.12,r+.12,.35,n),J.pierre2,0,-.18,0,g);mesh(new THREE.CylinderGeometry(r*.92,r*.95,.09,n),J.mousse,0,-.02,0,g);for(let i=0;i<4;i++)mesh(box(.12,.5+rnd()*h*.6,.1),J.liane,Math.cos(i*1.7)*(r+.1),-.5-rnd()*.4,Math.sin(i*1.7)*(r+.1),g);solides.push({t:'d',x:p.x,y:p.y+h,z:p.z,r,bas:-9});cristal(p.x,p.y+h,p.z)};
 ruine(121,-4.6,1.4,1.6);ruine(125,-5.2,2.9,1.5);ruine(129.4,-4.4,4.4,1.6);ruine(134,3.6,1.5,1.7);
 // 5. pont suspendu
 {const {o,l,A,B}=pont(148.8,167.2,1.2,2.6);const k=Math.round(l/.7),pl=[];for(let i=0;i<k;i++){const u=(i+.5)/k;mesh(box(2.5+(i%3)*.1,.13,.52),i%2?M.tronc:M.bois,0,-.07,-l/2+u*l,o)}
  for(const s of [-1,1]){for(let i=0;i<=10;i++){const u=i/10,h=1.25-.55*Math.sin(u*Math.PI);if(i<10){const h2=1.25-.55*Math.sin((u+.1)*Math.PI),L=Math.hypot(l/10,h2-h),c=mesh(new THREE.CylinderGeometry(.055,.055,L,5).rotateX(Math.PI/2),J.liane,s*1.35,(h+h2)/2,-l/2+(u+.05)*l,o);c.rotation.x=-Math.atan2(h2-h,l/10)}mesh(new THREE.CylinderGeometry(.03,.03,h,4),J.liane,s*1.35,h/2,-l/2+u*l,o)}for(const e of [-1,1])mesh(new THREE.CylinderGeometry(.17,.24,3.2,7),J.ecorce2,s*1.45,.2,e*l/2,o)}
  for(const u of [.2,.5,.8])cristal(lerp(A.x,B.x,u),1.5,lerp(A.z,B.z,u))}
 // cascade au bord des nénuphars
 {const z=100,x=sentier(z)+27,g=new THREE.Group();g.position.set(x,0,z+2);g.rotation.y=-Math.PI/2-.35;W.add(g);mesh(new THREE.IcosahedronGeometry(9,1).scale(1.5,1.35,.8),J.pierre2,0,4,-7,g);for(const s of [-1,1])mesh(new THREE.IcosahedronGeometry(5,1).scale(1,1.6,1),J.pierre,s*8,4,-3,g);for(let i=0;i<9;i++)mesh(new THREE.IcosahedronGeometry(2.1,1).scale(1.3,.6,1),mat(verts[i%5]),(i-4)*2.6,14.4-Math.abs(i-4)*.55,-3,g);
  const c=new THREE.Mesh(new THREE.PlaneGeometry(8,15),plage.chute.material);c.position.set(0,6.6,1.4);g.add(c);const e=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:'#e9fff4',transparent:true,opacity:.75}),12);g.add(e);jungle.ecume=e}
 // 6. temple
 {const zc=216,c=ici(zc),g=new THREE.Group();g.position.set(c.x,.7,zc);W.add(g);const ry=0,bl=(x,z,w,l,y)=>solides.push({t:'b',x:c.x+x,z:zc+z,w,l,c:1,s:0,y0:y,y1:y,bas:-9});
  for(let i=0;i<5;i++){const d=8.4-i*1.25,y=1.3*(i+1);mesh(box(d*2,1.3,d*2),i%2?J.pierre2:J.pierre,0,y-.65,0,g);mesh(box(d*2+.25,.2,d*2+.25),J.pierre2,0,y-.1,0,g);bl(0,0,d*2,d*2,.7+y);for(const s of [-1,1])mesh(box(1.5,.1,1),J.mousse,s*(d-.9),y+.03,(i%2?1:-1)*(d-1),g)}
  const H=6.5,z0=-12.4,z1=-3.2,L=z1-z0;solides.push({t:'b',x:c.x,z:zc+(z0+z1)/2,w:4,l:L+.6,g:L,c:1,s:0,y0:.75,y1:.7+H,bas:-9});const n=14;for(let i=0;i<n;i++){const y=H*(i+1)/n;mesh(box(4,y,L/n+.02),i%2?J.pierre:J.pierre2,0,y/2-.12,z0+L/n*(i+.5),g)}
  for(const s of [-1,1])for(let i=0;i<4;i++){const u=(i+.3)/4,y=H*u;mesh(box(.8,y+.9,L/4),J.pierre2,s*2.4,(y+.9)/2,z0+L*(i+.5)/4,g)}
  // grandes têtes de pierre
  for(const s of [-1,1]){const t=new THREE.Group();t.position.set(s*6.6,0,-11.5);g.add(t);mesh(box(2.6,3.4,2.3),J.pierre,0,1.7,0,t);mesh(box(3,.7,2.6),J.pierre2,0,3.6,0,t);mesh(box(2.7,.35,.5),J.pierre2,0,2.6,-1.2,t);mesh(box(.6,1.1,.6),J.pierre2,0,1.9,-1.3,t);mesh(box(1.5,.35,.3),J.or,0,.95,-1.15,t);for(const e of [-1,1])mesh(box(.5,.32,.2),J.or,e*.68,2.25,-1.18,t);mesh(box(1.6,.12,1.4),J.mousse,.3,4,0,t);solides.push({t:'d',x:c.x+s*6.6,y:4.6,z:zc-11.5,r:1.5,bas:-9})}
  // porte en or
  const P=new THREE.Group();P.position.set(0,H,1);g.add(P);for(const s of [-1,1]){mesh(box(.8,4.2,.8),J.or,s*2,2.1,0,P);mesh(box(1.05,.4,1.05),J.pierre2,s*2,.2,0,P);solides.push({t:'d',x:c.x+s*2,y:.7+H+4,z:zc+1,r:.45,bas:-9})}mesh(box(5.6,.9,1),J.or,0,4.55,0,P);mesh(box(3.6,.8,.9),J.or,0,5.35,0,P);mesh(new THREE.SphereGeometry(.45,12,9),M.cristal,0,5.4,-.45,P);
  const lu=new THREE.Mesh(lueur.geometry,lueur.material);lu.position.y=1.95;P.add(lu);jungle.fin=V(c.x,.7+H+2,zc+1);jungle.arrive=p=>Math.abs(p.x-c.x)<1.6&&Math.abs(p.z-zc-1)<.8&&p.y>6.5&&p.y<11;
  for(const s of [-1,1])for(const z of [-13.6,-4.4]){const y=z<-10?0:H-.9,f=feuDeCamp(V(c.x+s*3.3,y+.7+(z<-10?1.25:0),zc+z));if(z<-10)mesh(new THREE.CylinderGeometry(.62,.4,1.3,7),J.pierre2,s*3.3,.65,z,g)}}
 // drapeaux
 CHEMIN_JUNGLE.forEach((n,i)=>{if(!n.drapeau)return;const p=ici(n.z,4.6),g=new THREE.Group();g.position.copy(p);g.rotation.y=jungle.dir(p)+Math.PI;W.add(g);mesh(new THREE.CylinderGeometry(.07,.09,3.4,6),M.bois,0,1.7,0,g);drapeaux[i]=mesh(box(1.1,1.7,.06),M.creme.clone(),.62,2.4,0,g);mesh(new THREE.CylinderGeometry(.3,.3,.09,18).rotateX(Math.PI/2),M.lampe,.62,2.5,0,g)});
 // pépites d'or sur le chemin
 for(const [z,dx] of [[7,0],[13,3],[19,-3],[25,1],[31,-1],[59,2],[63,-4],[82,2],[86,-1.5],[114,0],[118,3],[140,-2],[145,1.5],[172,-3],[176,3],[183,0],[190,-3],[195,4],[199,-5]]){const p=ici(z,dx);cristal(p.x,p.y,p.z)}
 // ennemis
 for(const [z,dx,nb,r,quoi] of [[15,0,1,4.6,jaguar],[25,2,1,3.6,gobelin],[65,1,1,4.4,jaguar],[74,3,1,3.4,gobelin],[123,2.5,1,4.6,croco],[132,0,1,4.4,jaguar],[139.5,0,2,3.2,gobelin],[176,0,1,4.6,jaguar],[180,1,2,4.6,gobelin],[199,-7,1,4.6,croco],[199,7,2,4.6,gobelin],[204,0,1,5,jaguar]]){const p=ici(z,dx),n={a:z,p,y:p.y,r};for(let j=0;j<nb;j++)crocos.push(quoi(n,j))}
 for(const [z,am,v] of [[29.5,4,1.1],[60.5,4.5,1.2],[185.5,5,1.4],[188.5,4.5,1.2]]){const c=sentier(z);crabe(0,0,am,v,{x:c,z,f:z})}
 for(const [z,s,co2] of [[100,1.25,['#e0672a','#ffd9a8']],[158,.95,['#14959b','#b9f2e6']]]){const x=sentier(z)-15;poulpe(0,s,co2,{x,z,rot:Math.PI/2})}
 for(const z of [24,140,179])feuDeCamp(ici(z,5.6));
 // aras et papillons
 const aras=[],paps=[];{const G=new THREE.BufferGeometry();G.setAttribute('position',new THREE.Float32BufferAttribute([0,0,.22,0,0,-.3,.95,.05,-.2],3));G.computeVertexNormals();const db=c=>new THREE.MeshBasicMaterial({color:c,side:THREE.DoubleSide}),co2=[['#e8322c','#2a6fe0'],['#2a7de8','#ffcf2a'],['#e8322c','#ffcf2a'],['#3fae4a','#e8322c']];
  for(let i=0;i<10;i++){const g=new THREE.Group(),[a,b]=co2[i%4],l=new THREE.Mesh(G,db(b)),r=new THREE.Mesh(G,db(b));r.scale.x=-1;mesh(new THREE.ConeGeometry(.15,.75,6).rotateX(Math.PI/2),mat(a),0,0,0,g);mesh(new THREE.ConeGeometry(.1,.9,4).rotateX(-Math.PI/2),mat(b),0,0,-.65,g);mesh(new THREE.ConeGeometry(.07,.2,5).rotateX(Math.PI/2),M.noir,0,0,.42,g);g.add(l,r);W.add(g);aras.push({g,l,r,z:i*23+10,f:i*1.3})}
  const PG=new THREE.CircleGeometry(.17,6).translate(.15,0,0).rotateX(-Math.PI/2);for(let i=0;i<26;i++){const g=new THREE.Group(),m=db(['#2b8cff','#35d0ff','#ffd23c'][i%3]),l=new THREE.Mesh(PG,m),r=new THREE.Mesh(PG,m);r.scale.x=-1;g.add(l,r);W.add(g);const z=i*8+3,p=ici(z,(i%5-2)*2.2);paps.push({g,l,r,x:p.x,y:Math.max(.4,p.y)+1.2,z,f:i*2.1})}}
 let chant=3;
 jungle.anime=dt=>{const h=horloge;balanceLianes(dt);for(const o of jungle.rayons)o.visible=Math.hypot(o.position.x-camera.position.x,o.position.z-camera.position.z)>8.5;jungle.feux.forEach((f,i)=>f.scale.set(1+.1*Math.sin(h*13+i),1+.2*Math.sin(h*17+i*2),1+.1*Math.cos(h*11+i)));for(const l of lianes){l.o.rotation.z=Math.sin(h*.9+l.f)*.06;l.o.rotation.x=Math.cos(h*.7+l.f)*.05}
  for(const a of aras){const u=h*.35+a.f,z=a.z+Math.sin(u)*13,x=sentier(z)+Math.cos(u*1.3)*6;a.g.rotation.y=Math.atan2(x-a.g.position.x,z-a.g.position.z);a.g.position.set(x,7+Math.sin(u*2)*1.2,z);const b=Math.sin(h*11+a.f)*.7;a.l.rotation.z=b;a.r.rotation.z=-b;a.g.visible=a.g.position.distanceTo(camera.position)>4.5}
  for(const p of paps){p.g.position.set(p.x+Math.sin(h*.8+p.f)*1.4,p.y+Math.sin(h*2.1+p.f)*.4,p.z+Math.cos(h*.6+p.f)*1.4);p.g.rotation.y=h*.5+p.f;const b=Math.sin(h*16+p.f)*1;p.l.rotation.z=b;p.r.rotation.z=-b}
  for(let i=0;i<12;i++){const u=(h*.8+i/12)%1,s=.5+u*1.1;jungle.ecume.setMatrixAt(i,m4.compose(V((i/11-.5)*8,.1+u*.9,1.9+u*1.4),q.identity(),V(s,s*.7*(1-u*.6),s)))}jungle.ecume.instanceMatrix.needsUpdate=true;
  for(const s of solides)if(s.rebond){s.u=Math.max(0,s.u-dt*2.2);const w=1-Math.sin(s.u*Math.PI*3)*s.u*.4;s.ch.scale.set(2-w,w,2-w)}
  if(etat==='jeu'&&(chant-=dt)<0){chant=2.5+Math.random()*4;S.oiseau()}}
}

// Bouffées (étincelles, poussière)
const bouf=[],BG=new THREE.IcosahedronGeometry(.16,0),bm={};
function bouffee(p,c,n=10,v=4){bm[c]??=new THREE.MeshBasicMaterial({color:c});for(let i=0;i<n;i++){const o=new THREE.Mesh(BG,bm[c]);o.position.copy(p);scene.add(o);const a=Math.random()*TAU;bouf.push({o,v:V(Math.cos(a)*v*Math.random(),Math.random()*v,Math.sin(a)*v*Math.random()),t:.5+Math.random()*.35})}}

// Étoiles qui tournent au-dessus d'un ennemi tombé par terre
function etoiles(g,h){const o=new THREE.Group();o.position.y=h;o.visible=false;for(let i=0;i<4;i++){const a=i/4*TAU;mesh(EG,M.jaune,Math.cos(a)*.55,0,Math.sin(a)*.55,o).castShadow=false}g.add(o);return o}
// Crabe : il court de côté, d'un bord à l'autre du chemin
function crabe(a,R,ampl,vite,b={x:0,z:0,f:a}){const k0=a*Math.PI/180,g=new THREE.Group(),c=new THREE.Group();g.add(c);W.add(g);
 mesh(new THREE.IcosahedronGeometry(.5,1).scale(1.15,.62,.85),M.crabe,0,.5,0,c);mesh(new THREE.IcosahedronGeometry(.42,1).scale(1.1,.4,.8),M.creme,0,.36,.06,c);
 for(const s of [-1,1]){mesh(new THREE.CylinderGeometry(.035,.045,.34,5),M.crabe,s*.17,.88,.26,c);mesh(new THREE.SphereGeometry(.11,10,8),M.creme,s*.17,1.07,.27,c);mesh(new THREE.SphereGeometry(.055,8,6),M.noir,s*.17,1.08,.36,c)}
 mesh(box(.62,.1,.12),M.noir,0,.77,.3,c); // bandeau noir des méchants
 const pattes=[],pinces=[];for(const s of [-1,1]){for(let i=0;i<3;i++){const l=new THREE.Group();l.position.set(s*.45,.45,-.28+i*.24);l.rotation.y=-s*(i-1)*.35;c.add(l);mesh(box(.42,.09,.1),M.crabe2,s*.2,.06,0,l).rotation.z=s*.35;mesh(box(.09,.5,.09),M.crabe2,s*.42,-.12,0,l).rotation.z=s*.25;pattes.push(l)}
  const b=new THREE.Group();b.position.set(s*.52,.55,.3);c.add(b);mesh(box(.34,.13,.13),M.crabe2,s*.12,.03,.08,b);const q=mesh(new THREE.IcosahedronGeometry(.25,0).scale(.85,.7,1.15),M.crabe,s*.28,.12,.32,b);q.rotation.y=-s*.3;mesh(new THREE.ConeGeometry(.09,.34,5).rotateX(Math.PI/2),M.crabe,s*.18,.2,.62,b);mesh(new THREE.ConeGeometry(.09,.34,5).rotateX(Math.PI/2),M.crabe,s*.38,.1,.62,b);pinces.push(b)}
 const k={crabe:true,g,c,pattes,pinces,monde:M0,ax:Math.cos(k0),az:Math.sin(k0),R,ampl,vite,f:b.f,t:0,vivant:true,mort:0,ko:0};k.etoiles=etoiles(g,1.25);
 k.pos=()=>{const r=R+ampl*Math.sin(k.t*vite+k.f),x=b.x+k.ax*r,z=b.z+k.az*r;g.position.set(x,k.monde.terrain(x,z),z)};k.reset=()=>{g.visible=k.vivant=true;k.mort=k.ko=k.t=0;c.rotation.set(0,0,0);c.position.set(0,0,0);g.scale.setScalar(1);g.rotation.y=Math.atan2(k.az,-k.ax);k.pos()};k.reset();crocos.push(k);return k}

function feuDeCamp(p){const g=new THREE.Group();g.position.copy(p);W.add(g);for(let i=0;i<4;i++){const b=mesh(new THREE.CylinderGeometry(.09,.09,1.1,6).rotateZ(Math.PI/2),M.bois,0,.12,0,g);b.rotation.y=i*Math.PI/4}for(let i=0;i<8;i++)mesh(new THREE.IcosahedronGeometry(.17,0),M.galet,Math.cos(i*TAU/8)*.75,.08,Math.sin(i*TAU/8)*.75,g);
 const f=new THREE.Group();f.position.y=.15;g.add(f);for(const [c,r,h] of [['#ff6a0a',.38,1.1],['#ffc21f',.25,.8],['#fff6b0',.13,.5]]){const m=new THREE.Mesh(new THREE.ConeGeometry(r,h,7),new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:.88}));m.position.y=h/2;f.add(m)}M0.feux.push(f)}
// Gobelin : petit, malin, rapide, avec un gourdin. Dessin original.
function gobelin(n,j){const g=new THREE.Group(),c=new THREE.Group();g.add(c);W.add(g);
 const corps=mesh(new THREE.IcosahedronGeometry(.36,1).scale(1.05,1.05,.95),M.gob,0,.66,0,c);corps.castShadow=true;mesh(new THREE.IcosahedronGeometry(.3,1).scale(.95,.95,.8),M.gobV,0,.62,.13,c);
 const jupe=mesh(new THREE.CylinderGeometry(.33,.46,.3,9,1,true),M.haillon,0,.44,0,c);jupe.castShadow=true;mesh(new THREE.CylinderGeometry(.36,.36,.08,9),M.bois,0,.6,0,c);mesh(box(.16,.14,.06),M.jaune,0,.6,.35,c);
 const tete=new THREE.Group();tete.position.set(0,1.2,.06);c.add(tete);mesh(new THREE.IcosahedronGeometry(.37,1).scale(1.2,.92,.95),M.gob,0,0,0,tete);
 mesh(new THREE.IcosahedronGeometry(.13,1).scale(.95,.85,1.35),M.gobN,0,-.04,.42,tete); // gros nez
 for(const s of [-1,1]){const o=mesh(new THREE.ConeGeometry(.15,.72,5).scale(1,1,.45),M.gob,s*.66,.1,-.04,tete);o.rotation.z=-s*1.25;const i=mesh(new THREE.ConeGeometry(.085,.5,5).scale(1,1,.45),M.gobN,s*.63,.1,.02,tete);i.rotation.z=-s*1.25;mesh(new THREE.TorusGeometry(.07,.018,5,10),M.jaune,s*.62,-.06,.03,tete);
  mesh(new THREE.SphereGeometry(.105,10,8).scale(1,1.15,.7),M.jaune,s*.17,.09,.31,tete);mesh(new THREE.SphereGeometry(.045,8,6),M.noir,s*.155,.08,.385,tete)}
 mesh(box(.36,.045,.05),M.noir,0,-.2,.32,tete);mesh(new THREE.ConeGeometry(.04,.13,4),M.creme,.1,-.14,.35,tete);mesh(new THREE.ConeGeometry(.035,.1,4),M.creme,-.09,-.15,.35,tete);
 mesh(new THREE.CylinderGeometry(.42,.44,.12,12).scale(1,1,.86),M.noir,0,.24,0,tete);for(const s of [-1,1])mesh(box(.09,.36,.04),M.noir,s*.07,.1,-.38,tete).rotation.z=s*.3;mesh(new THREE.ConeGeometry(.1,.4,5),M.meche,0,.46,-.04,tete).rotation.x=-.45;
 const jambes=[-1,1].map(s=>{const l=new THREE.Group();l.position.set(s*.17,.4,0);c.add(l);mesh(box(.14,.34,.15),M.gob,0,-.18,0,l);mesh(box(.2,.1,.36),M.gobN,0,-.35,.07,l);return l});
 const bras=[-1,1].map(s=>{const l=new THREE.Group();l.position.set(s*.38,.88,0);l.rotation.z=s*.35;c.add(l);mesh(box(.12,.48,.13),M.gob,0,-.22,0,l);mesh(new THREE.IcosahedronGeometry(.1,0),M.gobN,0,-.46,0,l);return l});
 mesh(new THREE.CylinderGeometry(.17,.06,.95,7).rotateX(Math.PI/2),M.tronc,0,-.46,.42,bras[0]);for(let i=0;i<4;i++){const a=i*TAU/4;mesh(new THREE.ConeGeometry(.045,.14,4),M.creme,Math.cos(a)*.17,-.46+Math.sin(a)*.17,.74,bras[0]).rotation.z=a-Math.PI/2}
 const cri=new THREE.Group();cri.position.y=2.05;cri.visible=false;g.add(cri);mesh(new THREE.ConeGeometry(.11,.42,6).rotateX(Math.PI),M.rouge,0,.12,0,cri);mesh(new THREE.SphereGeometry(.09,8,6),M.rouge,0,-.24,0,cri);
 const a=j*TAU/3+n.a*.7+.8,k={gobelin:true,g,c,tete,queue:new THREE.Group(),jambes,bras,cri,n,x0:n.p.x+Math.cos(a)*n.r*.45,z0:n.p.z+Math.sin(a)*n.r*.45,cap:0,ph:rnd()*6,mort:0,coup:0,repos:0,but:null,vivant:true,monde:M0,vu:false,alerte:0};k.etoiles=etoiles(g,1.75);
 g.scale.setScalar(1.12);k.reset=()=>{k.ko=k.alerte=0;k.vu=cri.visible=false;g.position.set(k.x0,k.monde.terrain?k.monde.terrain(k.x0,k.z0):n.y,k.z0);g.visible=k.vivant=true;k.mort=k.coup=k.repos=0;k.but=null;c.rotation.set(0,0,0);c.position.set(0,0,0);g.scale.setScalar(1.12)};k.reset();return k}

// ───────────── Poulpe géant : il sort de la mer et tape la plage avec un tentacule ─────────────
// La bande rouge sur le sable montre où le tentacule va tomber. Il faut 3 coups pour le battre.
function tube(n,m,mat0){const G=new THREE.BufferGeometry(),P=new Float32Array((n+1)*m*3),C=new Float32Array((n+1)*m*3),I=[],a=new THREE.Color(mat0[0]),b=new THREE.Color(mat0[1]);
 for(let i=0;i<=n;i++)for(let j=0;j<m;j++){const c=j===0||j===1||j===m-1?b:a;C.set([c.r,c.g,c.b],(i*m+j)*3);if(i<n){const p=i*m+j,q=i*m+(j+1)%m;I.push(p,p+m,q,q,p+m,q+m)}}
 G.setAttribute('position',new THREE.BufferAttribute(P,3));G.setAttribute('color',new THREE.BufferAttribute(C,3));G.setIndex(I);const o=new THREE.Mesh(G,mat('#fff',{vertexColors:true,side:THREE.DoubleSide}));o.castShadow=o.receiveShadow=true;o.frustumCulled=false;
 const A=V(),B=V(),T1=V(),U=V(),L=V();o.pose=(f,r)=>{for(let i=0;i<=n;i++){const u=i/n;f(u,A);f(Math.min(1,u+.03),B);if(u>.97)f(u-.03,B),T1.copy(A).sub(B);else T1.copy(B).sub(A);T1.normalize();L.set(T1.z,0,-T1.x);if(L.lengthSq()<1e-4)L.set(1,0,0);L.normalize();U.crossVectors(T1,L).normalize();const R=r(u);for(let j=0;j<m;j++){const w=j/m*TAU-Math.PI/2-Math.PI/m*0,c=Math.cos(w)*R,s=Math.sin(w)*R;P.set([A.x+L.x*c+U.x*s,A.y+L.y*c+U.y*s,A.z+L.z*c+U.z*s],(i*m+j)*3)}}G.attributes.position.needsUpdate=true};return o}
function poulpe(a,s,coul,lieu){const q=a*Math.PI/180,R=bordMer(q)+7+s*2.2,g=new THREE.Group(),c=new THREE.Group();if(lieu){g.position.set(lieu.x,0,lieu.z);g.rotation.y=lieu.rot}else{g.position.set(Math.cos(q)*R,0,Math.sin(q)*R);g.rotation.y=Math.atan2(-Math.cos(q),-Math.sin(q))}g.add(c);W.add(g);c.scale.setScalar(s);
 const peau=mat(coul[0]),clair=mat(coul[1]);
 const tete=new THREE.Group();tete.position.y=2.2;c.add(tete);
 mesh(new THREE.IcosahedronGeometry(2.4,2).scale(1,1.25,1),peau,0,2.9,-.5,tete);mesh(new THREE.IcosahedronGeometry(2,2).scale(1.1,.85,1),peau,0,.7,0,tete);
 for(const [x,y,z,r] of [[-1.3,4.6,.6,.42],[.9,5.2,.35,.5],[1.75,3.9,.4,.34],[-.2,5.75,-.2,.3],[-1.9,3.4,.2,.3]])mesh(new THREE.IcosahedronGeometry(r,1).scale(1,1,.45),clair,x,y,z,tete);
 for(const k of [-1,1]){mesh(new THREE.SphereGeometry(.72,14,10),M.jaune,k*.95,1.75,1.55,tete);mesh(new THREE.SphereGeometry(.3,10,8).scale(1.5,.62,.6),M.noir,k*.92,1.72,2.13,tete);const p=mesh(box(1.5,.42,.7),peau,k*.98,2.42,1.75,tete);p.rotation.z=k*.38}
 mesh(new THREE.CylinderGeometry(2.32,2.36,.6,18),M.noir,0,3.05,-.42,tete);for(const k of [-1,1])mesh(box(.45,1.9,.12),M.noir,k*.4,2.3,-2.95,tete).rotation.z=k*.3;
 mesh(new THREE.ConeGeometry(.34,.75,5).rotateX(Math.PI),M.jaune,0,.62,2.05,tete); // bec
 const petits=[];for(let i=0;i<6;i++){const t=tube(12,7,coul);g.add(t);petits.push({t,a:i/6*TAU+.52})}
 const grand=tube(26,8,coul);W.add(grand);grand.visible=false;
 const nb=14,bp0=new Float32Array((nb+1)*6),bi=[];for(let i=0;i<nb;i++){const p=i*2;bi.push(p,p+2,p+1,p+1,p+2,p+3)}const bG=new THREE.BufferGeometry();bG.setAttribute('position',new THREE.BufferAttribute(bp0,3));bG.setIndex(bi);const bande=new THREE.Mesh(bG,new THREE.MeshBasicMaterial({color:'#ff1f10',toneMapped:false,transparent:true,opacity:.5,side:THREE.DoubleSide,depthWrite:false}));bande.frustumCulled=false;bande.visible=false;W.add(bande);
 const coeurs=new THREE.Group();coeurs.position.y=9.3*s;g.add(coeurs);for(let i=0;i<3;i++)mesh(new THREE.IcosahedronGeometry(.34,1),M.rouge,(i-1)*1,0,0,coeurs).castShadow=false;
 const k={poulpe:true,cote:lieu?-1:1,zone:p=>lieu?Math.abs(p.z-lieu.z)<20:Math.abs(angle(Math.atan2(p.z,p.x)-q))*180/Math.PI<12,plein:(x,z)=>lieu||Math.hypot(x,z)>34.6,g,c,tete,petits,grand,bande,bp0,nb,coeurs,peau,monde:M0,s,q,R,vivant:true,mort:0,ko:0,sorti:0,vie:3,inv:0,t:-1,pause:0,dx:0,dz:0,L:0};k.etoiles=etoiles(g,8.2*s);k.etoiles.scale.setScalar(3);
 k.reset=()=>{k.vivant=true;k.mort=k.ko=k.sorti=k.inv=0;k.vie=3;k.t=-1;k.pause=1;g.visible=grand.visible=bande.visible=false;c.position.set(0,-9,0);c.rotation.set(0,0,0);peau.emissive.set('#000');k.etoiles.visible=false};k.reset();crocos.push(k);return k}
const visible=k=>k.vivant&&(!k.poulpe||k.sorti>.55);
function touchePoulpe(k){if(k.inv>0||!k.vivant)return;k.vie--;k.inv=1.1;S.boum();bouffee(V(k.g.position.x,3.5,k.g.position.z),'#fff1df',16,8);if(k.vie<=0){k.vivant=false;k.mort=.0001;battus++;S.poulpe();secousse=.5;bouffee(V(k.g.position.x,1,k.g.position.z),'#d8fbff',36,13);mot('Le poulpe géant est battu !',3)}}
function majPoulpe(k,dt){const g=k.g.position,p=pipo.p,d=Math.hypot(p.x-g.x,p.z-g.z);k.inv=Math.max(0,k.inv-dt);
 if(!k.vivant&&!k.mort)return;
 if(k.mort){k.mort+=dt;k.sorti=Math.max(0,1-k.mort/1.7);k.c.rotation.z=Math.sin(k.mort*9)*.25;k.grand.visible=k.bande.visible=k.etoiles.visible=false;k.coeurs.visible=false;if(k.mort>1.7){k.mort=0;k.g.visible=false;return}}
 else{const pres=d<28&&etat==='jeu';if(pres&&k.sorti===0){S.poulpe();bouffee(V(g.x,.4,g.z),'#d8fbff',36,12);if(!vusMots.has('poulpe')&&!pipo.liane){vusMots.add('poulpe');mot('Un poulpe géant ! Évite les bandes rouges',4.5)}}
  k.sorti=clamp(k.sorti+dt*(pres?.95:-.7),0,1);if(k.sorti===0){k.g.visible=k.grand.visible=k.bande.visible=false;k.t=-1;return}}
 k.g.visible=true;const e=k.sorti,mo=1-(1-e)**3,h=horloge;let dort=0;
 if(k.ko>0&&!k.mort){dort=parTerre(k,dt);k.t=-1}else k.etoiles.visible=false;
 k.c.position.y=-9*k.s*(1-mo)+Math.sin(h*1.4+k.q)*.18-dort*.9;k.tete.rotation.set(dort*.28+Math.sin(h*1.1)*.03,0,Math.sin(h*(dort?6:.9))*(dort?.16:.05));
 const f=k.inv>.75?1:0;k.peau.emissive.setRGB(f*.8,f*.8,f*.8);k.coeurs.visible=!k.mort&&e>.9;k.coeurs.children.forEach((c,i)=>c.visible=i<k.vie);k.coeurs.rotation.y=Math.sin(h*1.5)*.25;
 for(const {t,a} of k.petits){const s=k.s,ca=Math.cos(a),sa=Math.sin(a),y0=-9*s*(1-mo);t.pose((u,o)=>{const r=(1.3+u*3.7)*s,w=Math.sin(h*1.8+a*3-u*4)*(.7*u)*s;o.set(ca*r-sa*w,y0+(.9+Math.sin(u*2.6+.2)*1.5*(1-dort*.6)+u*u*(1.4+Math.sin(h*2+a*5)*.9)*(1-dort))*s-dort*u*1.2,sa*r+ca*w)},u=>(.62*(1-u)+.1)*s)}
 // attaque
 if(k.mort||dort||e<1){k.grand.visible=k.bande.visible=false;return}
 if(k.t<0){k.grand.visible=k.bande.visible=false;k.pause-=dt;if(k.pause<=0&&k.zone(p)&&(k.cote>0||pipo.sol===M0.sable)&&!occupe&&!estDragon()&&pipo.sol&&!pipo.sol.mobile&&etat==='jeu'){k.t=0;k.fait=false;const x=p.x+pipo.v.x*.35-g.x,z=p.z+pipo.v.z*.35-g.z,l=Math.hypot(x,z);k.dx=x/l;k.dz=z/l;
    let L=l;while(L<34&&k.plein(g.x+k.dx*L,g.z+k.dz*L)&&L<l+(k.cote>0?7:4))L+=.25;k.L=L;
    for(let i=0;i<=k.nb;i++){const r=3+(L-3)*i/k.nb;for(const s of [0,1]){const w=(s-.5)*2.1,X=g.x+k.dx*r-k.dz*w,Z=g.z+k.dz*r+k.dx*w;k.bp0.set([X,Math.max(.06,k.monde.terrain(X,Z))+.09,Z],(i*2+s)*3)}}k.bande.geometry.attributes.position.needsUpdate=true}else return}
 k.t+=dt;const t=k.t,V1=1.15,V2=1.33;
 k.bande.visible=t<V2;k.bande.material.opacity=.55+.25*Math.sin(t*18);
 const sort=lisse(0,.6,t)*(1-lisse(2.05,2.8,t)),fi=t<V1?1.2*lisse(0,.7,t)+.08*Math.sin(t*9):t<V2?1.2*(1-(t-V1)/(V2-V1)):0;
 k.grand.visible=sort>.02;k.grand.pose((u,o)=>{const r=k.L*u*sort,co=Math.cos(fi*(1-.0*u)),x=g.x+k.dx*r*co,z=g.z+k.dz*r*co,sol=Math.max(-.3,k.monde.terrain(x,z))+.38*(1-u*.6);o.set(x,Math.max(sol,r*Math.sin(fi)*(1-.28*u*u)+.2)-(u<.08?.6:0),z)},u=>(.85*(1-u)**.8+.16)*Math.min(1.15,k.s));
 const rx=p.x-g.x,rz=p.z-g.z,av=rx*k.dx+rz*k.dz,la=Math.abs(rx*k.dz-rz*k.dx),au=p.y-Math.max(0,k.monde.terrain(p.x,p.z));
 if(t>=V2&&!k.fait){k.fait=true;secousse=Math.max(secousse,.32);S.claque();for(const u of [.45,.6,.75,.9]){const X=g.x+k.dx*k.L*u,Z=g.z+k.dz*k.L*u;bouffee(V(X,Math.max(0,k.monde.terrain(X,Z))+.2,Z),'#f3d9a4',5,5)}
  if(la<1.25&&av>0&&av<k.L+.6&&au<1.25){const s=Math.sign(rx*-k.dz+rz*k.dx)||1;aie(-k.dz*s,k.dx*s)}}
 else if(t>V2&&t<2.2&&la<1&&av>4&&av<k.L&&au<1.35&&au>.3&&pipo.v.y<-1){touchePoulpe(k);pipo.v.y=8.5;pipo.sauts=1;pipo.salto=0;pipo.plonge=false;pipo.sol=null}
 if(t>2.8){k.t=-1;k.pause=.9+k.vie*.25}}

// ───────────── Jaguar : il se tapit, puis il bondit là où tu étais. Dessin original. ─────────────
function tachesJaguar(){const L=[];for(let i=0;i<34;i++){const u=(i*.618)%1,a=.35+(i*2.4)%(Math.PI-.7),z=(u-.5)*1.25,k=Math.sqrt(Math.max(.05,1-(z/.88)**2));L.push([Math.cos(a)*.37*k,.02+Math.sin(a)*.35*k,z,a])}return L}
function jaguar(n,j){const TJ=tachesJaguar(),g=new THREE.Group(),c=new THREE.Group();g.add(c);W.add(g);const co=new THREE.Group();co.position.y=.78;c.add(co);
 mesh(new THREE.SphereGeometry(1,14,10).scale(.36,.34,.86),M.jag,0,0,0,co);mesh(new THREE.SphereGeometry(1,12,8).scale(.27,.2,.72),M.creme,0,-.17,.02,co).castShadow=false;mesh(new THREE.SphereGeometry(1,12,8).scale(.33,.36,.34),M.jag,0,.05,.52,co);
 {const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),o=new THREE.InstancedMesh(new THREE.TorusGeometry(.06,.026,4,6),M.tache,TJ.length);TJ.forEach(([x,y,z,a],i)=>{q.setFromEuler(e.set(-Math.PI/2+0*a,0,0).set(0,Math.PI/2-(a-Math.PI/2)*0,0));const v=V(Math.cos(a),Math.sin(a),0);q.setFromUnitVectors(V(0,0,1),v);o.setMatrixAt(i,m.compose(V(x,y,z),q,V(1,1.25,1)))});co.add(o)}
 const tete=new THREE.Group();tete.position.set(0,.3,.9);co.add(tete);mesh(new THREE.SphereGeometry(.31,12,9).scale(1.05,.95,1),M.jag,0,0,0,tete);mesh(new THREE.SphereGeometry(.18,10,7).scale(1.15,.8,1.1),M.creme,0,-.09,.25,tete);mesh(new THREE.ConeGeometry(.07,.1,3).rotateX(-Math.PI/2),M.tache,0,-.01,.45,tete);
 for(const s of [-1,1]){mesh(new THREE.SphereGeometry(.11,8,6).scale(1,1,.5),M.jag,s*.22,.28,-.03,tete);mesh(new THREE.SphereGeometry(.06,7,5).scale(1,1,.5),M.tache,s*.22,.28,.03,tete);mesh(new THREE.SphereGeometry(.065,9,7).scale(1.2,.85,.7),M.oeil,s*.135,.07,.265,tete);mesh(new THREE.SphereGeometry(.028,6,5).scale(.7,1.4,1),M.noir,s*.135,.07,.315,tete);mesh(box(.15,.04,.06),M.tache,s*.14,.145,.27,tete).rotation.z=s*.45;mesh(new THREE.ConeGeometry(.025,.12,4).rotateX(Math.PI),M.creme,s*.07,-.22,.37,tete)}
 mesh(new THREE.CylinderGeometry(.315,.325,.1,14).scale(1.03,1,.99),M.noir,0,.17,-.02,tete);for(const s of [-1,1])mesh(box(.07,.3,.03),M.noir,s*.06,.05,-.36,tete).rotation.z=s*.35;
 const jambes=[];for(const z of [.5,-.55])for(const s of [-1,1]){const l=new THREE.Group();l.position.set(s*.22,-.08,z);co.add(l);mesh(new THREE.CylinderGeometry(.12,.085,.64,7),M.jag,0,-.32,0,l);mesh(new THREE.SphereGeometry(.12,8,6).scale(1,.6,1.35),M.creme,0,-.64,.05,l);jambes.push(l)}
 const queue=[];let q=co;for(let i=0;i<5;i++){const o=new THREE.Group();o.position.set(0,i?0:.12,i?-.24:-.8);q.add(o);mesh(new THREE.CylinderGeometry(.055,.06,.26,6).rotateX(Math.PI/2),i%2?M.tache:M.jag,0,0,-.12,o);queue.push(o);q=o}
 const cri=new THREE.Group();cri.position.y=2.1;cri.visible=false;g.add(cri);mesh(new THREE.ConeGeometry(.11,.42,6).rotateX(Math.PI),M.rouge,0,.12,0,cri);mesh(new THREE.SphereGeometry(.09,8,6),M.rouge,0,-.24,0,cri);
 const a=j*TAU/3+n.a,k={jaguar:true,g,c,co,tete,jambes,queue,cri,n,x0:n.p.x+Math.cos(a)*n.r*.4*(j?1:0),z0:n.p.z+Math.sin(a)*n.r*.4*(j?1:0),cap:Math.PI,ph:rnd()*6,vivant:true,mort:0,ko:0,monde:M0};k.etoiles=etoiles(g,1.7);
 g.scale.setScalar(1.15);k.reset=()=>{k.et='guet';k.t=0;k.ko=k.mort=0;k.but=null;cri.visible=false;g.position.set(k.x0,k.monde.terrain(k.x0,k.z0),k.z0);g.visible=k.vivant=true;c.rotation.set(0,0,0);c.position.set(0,0,0);co.rotation.set(0,0,0);co.position.y=.78;g.scale.setScalar(1.15)};k.reset();return k}
function majJaguar(k,dt){if(k.mort)return meurt(k,dt);if(!k.vivant)return;const g=k.g.position,p=pipo.p,dx=p.x-g.x,dz=p.z-g.z,d=Math.hypot(dx,dz),dy=p.y-g.y;if(ecrase(k,d,dy,.65,2))return;
 k.queue.forEach((q,i)=>{q.rotation.y=Math.sin(horloge*3-i*.7+k.ph)*.28;q.rotation.x=i<2?.25:.05});
 if(k.ko>0){const u=parTerre(k,dt);k.c.rotation.z=Math.PI*.55*u;k.c.position.y=.35*u+Math.sin(u*Math.PI)*.5;k.etoiles.position.set(0,1.1,.7);k.cri.visible=false;k.et='guet';k.t=0;k.co.rotation.x=0;k.jambes.forEach((l,i)=>l.rotation.x=Math.sin(horloge*12+i*1.6)*.5*u);return}
 k.c.rotation.z=0;k.etoiles.visible=false;k.t+=dt;const chez=Math.hypot(p.x-k.n.p.x,p.z-k.n.p.z)<k.n.r+3.5&&Math.abs(dy)<2.6&&etat==='jeu';let cap=k.cap,vit=0,bas=0,sol=true;
 if(k.et==='guet'){if(chez&&k.t>.25){k.et='tapi';k.t=0;S.jaguar();if(!vusMots.has('jaguar')){vusMots.add('jaguar');mot(`Un jaguar ! ${tactile?'Touche Glace':'Appuie sur G'} pour le geler`,3.5)}}
  else{if(!k.but){const a=Math.random()*TAU,r=Math.random()*k.n.r*.8;k.but=[k.n.p.x+Math.cos(a)*r,k.n.p.z+Math.sin(a)*r,.6+Math.random()*1.5]}const bx=k.but[0]-g.x,bz=k.but[1]-g.z;if(Math.hypot(bx,bz)>.3){cap=Math.atan2(bx,bz);vit=1.5}else if((k.but[2]-=dt)<0)k.but=null}}
 else if(k.et==='tapi'){cap=Math.atan2(dx,dz);bas=Math.min(1,k.t/.25);if(k.t>.85){const l=Math.min(d,7.5),ux=dx/(d||1),uz=dz/(d||1);let L=l;while(L>.5&&(k.monde.terrain(g.x+ux*L,g.z+uz*L)<.35||Math.hypot(g.x+ux*L-k.n.p.x,g.z+uz*L-k.n.p.z)>k.n.r+3.5))L-=.4;k.de=g.clone();k.a=V(g.x+ux*L,0,g.z+uz*L);k.a.y=k.monde.terrain(k.a.x,k.a.z);k.et='bond';k.t=0;k.touche=false}}
 else if(k.et==='bond'){const u=Math.min(1,k.t/.52);g.lerpVectors(k.de,k.a,u);g.y+=Math.sin(u*Math.PI)*1.5;sol=false;k.co.rotation.x=lerp(-.5,.45,u);k.jambes.forEach((l,i)=>l.rotation.x=i<2?-1.1+u*.6:1.1-u*.6);if(!k.touche&&d<1.2&&Math.abs(dy)<1.3){k.touche=true;aie(dx||.1,dz)}if(u>=1){k.et='repos';k.t=0;bouffee(g,M0.poussiere,6,3)}}
 else if(k.t>1.15){k.et='guet';k.t=0;k.but=null}else bas=.35*(1-k.t/1.15);
 k.cri.visible=k.et==='tapi'&&k.t<.6;k.cap+=angle(cap-k.cap)*Math.min(1,dt*9);k.g.rotation.y=k.cap;
 if(vit){g.x+=Math.sin(k.cap)*vit*dt;g.z+=Math.cos(k.cap)*vit*dt}
 if(sol){g.y=k.monde.terrain(g.x,g.z);k.co.rotation.x=bas*.12;k.co.position.y=.78-bas*.26;k.ph+=dt*(vit?9:0);k.co.rotation.z=k.et==='tapi'?Math.sin(k.t*22)*.05:0;k.jambes.forEach((l,i)=>l.rotation.x=vit?Math.sin(k.ph+(i===0||i===3?0:Math.PI))*.55:bas*(i<2?-.7:.6));k.tete.rotation.x=bas*.1+(k.et==='repos'?.3:0)}}

// Crocodile provisoire, en formes simples
function croco(n,j){const g=new THREE.Group(),c=new THREE.Group();g.add(c);W.add(g);
 const corps=mesh(new THREE.CapsuleGeometry(.46,.55,4,10),M.vert,0,1.05,0,c);corps.scale.z=.9;const v=mesh(new THREE.CapsuleGeometry(.36,.5,4,10),M.ventre,0,1.0,.17,c);v.castShadow=false;mesh(new THREE.CylinderGeometry(.49,.52,.34,10),M.cuir,0,.86,0,c);
 const tete=new THREE.Group();tete.position.set(0,1.82,.05);c.add(tete);mesh(box(.72,.5,.6),M.vert,0,0,0,tete);mesh(box(.52,.2,.85),M.vert,0,-.02,.62,tete);mesh(box(.48,.13,.78),M.vert2,0,-.2,.58,tete);
 for(const s of [-1,1]){mesh(new THREE.SphereGeometry(.14,10,8),M.jaune,s*.22,.3,.2,tete);mesh(new THREE.SphereGeometry(.065,8,6),M.noir,s*.22,.32,.32,tete);mesh(box(.3,.07,.1),M.noir,s*.2,.44,.27,tete).rotation.z=s*.45;for(let k=0;k<4;k++)mesh(new THREE.ConeGeometry(.045,.13,4).rotateX(Math.PI),M.creme,s*.25,-.15,.4+k*.18,tete)}
 mesh(box(.76,.15,.64),M.noir,0,.15,0,tete);mesh(box(.12,.42,.05),M.noir,.12,-.02,-.36,tete).rotation.z=.3;mesh(box(.12,.42,.05),M.noir,-.1,-.05,-.36,tete).rotation.z=-.2;
 const queue=new THREE.Group();queue.position.set(0,.75,-.3);c.add(queue);let q=queue;for(let k=0;k<3;k++){mesh(new THREE.ConeGeometry(.3-k*.08,.75,6).rotateX(-Math.PI/2),M.vert2,0,0,-.3,q);const e=new THREE.Group();e.position.z=-.42;e.rotation.x=.12;q.add(e);q=e}
 const jambes=[-1,1].map(s=>{const l=new THREE.Group();l.position.set(s*.25,.6,0);c.add(l);mesh(box(.27,.55,.3),M.vert2,0,-.28,0,l);mesh(box(.32,.14,.52),M.vert2,0,-.53,.1,l);return l});
 const bras=[-1,1].map(s=>{const l=new THREE.Group();l.position.set(s*.52,1.38,0);l.rotation.z=s*.3;c.add(l);mesh(box(.2,.62,.22),M.vert2,0,-.28,0,l);return l});const baton=mesh(new THREE.CylinderGeometry(.06,.08,1.7,6).rotateX(Math.PI/2),M.bois,0,-.58,.45,bras[0]);
 const a=j*Math.PI+n.a;const k={n,g,c,tete,queue,jambes,bras,x0:n.p.x+Math.cos(a)*n.r*.4,z0:n.p.z+Math.sin(a)*n.r*.4,cap:0,ph:rnd()*6,mort:0,coup:0,repos:0,but:null,att:0,vivant:true,monde:M0};k.etoiles=etoiles(g,2.1);k.reset=()=>{k.ko=0;g.position.set(k.x0,k.monde.terrain?k.monde.terrain(k.x0,k.z0):n.y,k.z0);g.visible=k.vivant=true;k.mort=k.coup=k.repos=0;k.but=null;c.rotation.set(0,0,0);c.position.set(0,0,0);g.scale.setScalar(1)};k.reset();return k}

// ───────────── Sons (fabriqués par l'ordinateur) ─────────────
let ac=null,sonOn=true;
function note(f0,f1,d,type='square',vol=.05,quand=0){if(!ac||!sonOn)return;const t=ac.currentTime+quand,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+d);g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d+.02)}
const S={saut:()=>note(260,560,.18),salto:()=>{note(380,900,.25);note(560,1200,.2,'triangle',.05,.05)},cristal:()=>{note(880,890,.08,'triangle',.09);note(1320,1330,.16,'triangle',.09,.07)},charge:()=>note(90,520,.95,'sawtooth',.045),dragon:()=>{note(70,260,.5,'sawtooth',.13);note(140,420,.55,'square',.05,.05);[392,523,784].forEach((f,i)=>note(f,f,.2,'triangle',.08,.25+i*.08))},redevient:()=>{note(600,180,.4,'triangle',.1)},seisme:()=>{note(75,24,1,'sawtooth',.16);note(130,30,.5,'square',.12);note(48,30,1.1,'square',.09,.1)},poulpe:()=>{note(160,45,.9,'sawtooth',.11);note(95,190,.7,'triangle',.12)},claque:()=>{note(140,35,.35,'square',.12);note(900,200,.12,'triangle',.06)},glace:()=>{note(1900,500,.5,'triangle',.08);[1568,2093,2637].forEach((f,i)=>note(f,f*.98,.25,'sine',.06,.08+i*.06))},casse:()=>{[2400,1700,2900,1300].forEach((f,i)=>note(f,f*.5,.1,'triangle',.08,i*.035))},etoile:()=>[523,659,784,1047,1319].forEach((f,i)=>note(f,f,.28,'triangle',.11,i*.09)),requin:()=>{note(110,48,.7,'sawtooth',.11);note(70,40,.8,'triangle',.12,.05)},piranha:()=>[0,1,2,3].forEach(i=>note(900-i*60,420,.05,'square',.035,i*.07)),turbo:()=>{note(300,1300,.45,'triangle',.1);note(600,1800,.35,'sine',.05,.06)},bulle:()=>[0,1,2].forEach(i=>note(380+i*130,760+i*160,.09,'sine',.035,i*.1)),liane:()=>{note(210,420,.16,'triangle',.09);note(160,240,.2,'sawtooth',.025,.03)},aigle:()=>{note(1700,900,.35,'sawtooth',.05);note(1500,800,.3,'triangle',.06,.12)},charge2:()=>note(120,700,1,'sawtooth',.04),eclair:()=>{note(1800,60,.3,'sawtooth',.14);note(90,30,.8,'square',.12,.04)},vent:()=>note(300,620,.5,'sine',.05),jaguar:()=>{note(150,70,.45,'sawtooth',.1);note(95,60,.5,'square',.06,.05)},rebond:()=>note(180,820,.28,'triangle',.12),oiseau:()=>{const f=1500+Math.random()*900;for(let i=0;i<3;i++)note(f*(1+i*.08),f*1.35,.09,'sine',.022,i*.13)},gobelin:()=>{note(520,900,.09,'square',.045);note(700,1250,.11,'square',.045,.1)},tir:()=>{note(700,120,.85,'sawtooth',.07);note(1400,200,.7,'square',.03)},aie:()=>note(300,90,.3,'sawtooth',.07),boum:()=>note(180,40,.35,'square',.09),drapeau:()=>[523,659,784].forEach((f,i)=>note(f,f,.14,'triangle',.09,i*.09)),gagne:()=>[523,659,784,1047,784,1047].forEach((f,i)=>note(f,f,.22,'triangle',.1,i*.14))};

let bruit=null;
function souffle(o){if(!ac||(!bruit&&!o))return;if(!bruit){const n=ac.sampleRate,b=ac.createBuffer(1,n,n),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();s.buffer=b;s.loop=true;f.type='lowpass';f.frequency.value=750;g.gain.value=0;s.connect(f).connect(g).connect(ac.destination);s.start();bruit={g,o:false}}
 const v=o&&sonOn;if(v!==bruit.o){bruit.o=v;bruit.g.gain.setTargetAtTime(v?.22:0,ac.currentTime,.06)}}
// ───────────── Pipo ─────────────
const pipo={g:new THREE.Group(),p:V(),v:V(),cap:0,sol:null,sauts:0,coyote:0,tampon:0,elan:0,kame:-1,poing:-1,plonge:false,dragon:0,recharge:0,plume:false,tire:false,inv:0,recul:0,vies:VIES,ile:0,drap:0,atter:0,salto:0};
scene.add(pipo.g);
let mixer=null,actes={},acte=null,pret=false;
function joue(nom,fondu=.15,t0=0){const a=actes[nom];if(!a||acte===a)return a;a.reset();a.enabled=true;a.setEffectiveWeight(1);a.time=t0;a.play();if(acte)a.crossFadeFrom(acte,fondu,false);acte=a;return a}
const F=1/30;
function prepare(gltf){
 const m=gltf.scene;m.scale.setScalar(TAILLE);pipo.g.add(m);
 m.traverse(o=>{if(o.isMesh){o.frustumCulled=false;const e=/Energie/.test(o.name+o.material.name),c=/contour/i.test(o.name+o.material.name);o.castShadow=!e&&!c;o.receiveShadow=!e&&!c}});
 mixer=new THREE.AnimationMixer(m);
 for(const c of gltf.animations){for(const t of c.tracks){t.times=t.times.map(x=>Math.max(0,x-F));t.values=t.values.slice()} // copies : le fichier partage ses tableaux
  // le jeu gère la hauteur : on l'enlève du saut et du salto
  const [d,f,h]={Saut:[13,31,1.75],Salto:[13,39,2.75]}[c.name]||[];
  if(h){const t=c.tracks.find(t=>t.name==='hips.position');for(let i=0;i<t.times.length;i++){const u=(t.times[i]/F-d)/(f-d);if(u>0&&u<1)t.values[i*3+2]-=h*4*u*(1-u)*.2}}
  if(c.name==='Kamehameha'){const t=c.tracks.find(t=>t.name==='rayon.scale');for(let i=0;i<t.times.length;i++)if(t.values[i*3+1]>.01){t.values[i*3+1]*=PORTEE_KAME/(26*.2*TAILLE);t.values[i*3]*=2;t.values[i*3+2]*=2}}
  c.resetDuration();const a=mixer.clipAction(c);if(/Saut|Salto|Kame/.test(c.name)){a.setLoop(THREE.LoopOnce);a.clampWhenFinished=true}actes[c.name]=a}
 m.traverse(o=>{if(o.material?.name==='Energie_halo')o.material.color.set('#1f8dff')});
 pret=true;place(0);joue('Repos',0);const b=$('jouer');b.disabled=false;b.textContent='1. Le volcan';$('jouer2').disabled=$('jouer3').disabled=$('jouer4').disabled=$('jouer5').disabled=false;b.focus();
}

// ───────────── Pipo dragon ─────────────
const dragon={g:new THREE.Group(),pret:false,mixer:null,actes:{},acte:null,bat:{value:0},gueule:null,feu:false,pop:0,ph:0,pitch:0};dragon.g.visible=false;scene.add(dragon.g);
const estDragon=()=>pipo.dragon>0;
function prepareDragon(gltf){const m=gltf.scene;m.scale.setScalar(TAILLE_DRAGON);dragon.g.add(m);const anime=gltf.animations.length>0;
 m.traverse(o=>{if(o.name==='gueule')dragon.gueule=o;if(!o.isMesh)return;o.frustumCulled=false;const c=/contour/i.test(o.name+o.material.name);o.castShadow=!c;o.receiveShadow=!c;
  if(!anime)o.material.onBeforeCompile=s=>{ // modèle sans squelette : on plie les ailes directement
   s.uniforms.bat=dragon.bat;s.vertexShader='uniform float bat;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   {float c=sign(position.x),w=smoothstep(.075,.15,abs(position.x))*smoothstep(-.05,-.085,position.z)*smoothstep(.40,.44,position.y);float a=bat*w;vec2 q=vec2(abs(position.x)-.07,position.y-.55);transformed.x=c*(.07+q.x*cos(a)-q.y*sin(a));transformed.y=.55+q.x*sin(a)+q.y*cos(a);}`)}});
 if(anime){dragon.mixer=new THREE.AnimationMixer(m);for(const c of gltf.animations){for(const t of c.tracks)t.times=t.times.map(x=>Math.max(0,x-F));c.resetDuration();dragon.actes[c.name]=dragon.mixer.clipAction(c)}}
 dragon.pret=true;jauge()}
function joueD(...noms){const n=noms.find(n=>dragon.actes[n]),a=dragon.actes[n];if(!a||dragon.acte===a)return a;a.reset().play();if(dragon.acte)a.crossFadeFrom(dragon.acte,.2,false);return dragon.acte=a}
function transforme(){if(etat!=='jeu'||occupe||!dragon.pret||estDragon()||pipo.glace>0||pipo.kame>=0||pipo.poing>=0||pipo.plonge)return;if(pipo.recharge>0){mot(`Le dragon se repose encore ${Math.ceil(pipo.recharge)} s`,1.6);return}lacheLiane();
 pipo.dragon=TEMPS_DRAGON;pipo.salto=0;pipo.plume=false;dragon.pop=.0001;dragon.alerte=false;S.dragon();eclat();mot(tactile?'Garde Vole appuyé pour monter, et Feu pour cracher des flammes !':'Garde Espace appuyé pour voler, et E pour cracher des flammes !',5);commandes();jauge()}
function finDragon(){if(!estDragon())return;pipo.dragon=0;pipo.recharge=RECHARGE_DRAGON;pipo.plume=!pipo.sol;pipo.sauts=1;pipo.elan=0;dragon.feu=false;pipo.inv=Math.max(pipo.inv,1);S.redevient();eclat();if(pret)joue('Repos',.05);commandes();jauge()}
function eclat(){const q=pipo.p.clone();q.y+=1.2;bouffee(q,'#ffcf3a',22,9);bouffee(q,'#ff5a12',22,8);const o=new THREE.Mesh(OG,new THREE.MeshBasicMaterial({color:'#ffcf3a',transparent:true,side:THREE.DoubleSide,depthWrite:false}));o.position.copy(pipo.p);o.position.y+=.2;scene.add(o);ondes.push({o,t:0,d:.45,r:4})}
function commandes(){const d=estDragon();$('touches').classList.toggle('dragon',d);$('bS').textContent=d?'Vole':M0.eau?'Nage':'Saut';$('touches').classList.toggle('eau',!!M0.eau);$('bK').textContent=d?'Feu':'Kamé';$('bP').hidden=$('bG').hidden=$('bD').hidden=d}
function jauge(){const d=estDragon(),e=$('dragon');e.className=d?'actif':pipo.recharge>0?'repos':'pret';$('dragonT').textContent=!dragon.pret?'…':d?`Dragon ${Math.ceil(pipo.dragon)} s`:pipo.recharge>0?`Dragon dans ${Math.ceil(pipo.recharge)} s`:tactile?'Dragon prêt':'Dragon : T';e.style.setProperty('--p',d?pipo.dragon/TEMPS_DRAGON:1-pipo.recharge/RECHARGE_DRAGON)}
// Flammes : des petites boules qui partent de la gueule
const NFL=170,flammes=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({transparent:true,opacity:.86,fog:false,toneMapped:false}),NFL),fl=Array.from({length:NFL},()=>({t:9,d:1,p:V(),v:V(),s:1}));flammes.frustumCulled=false;flammes.visible=false;scene.add(flammes);
let flN=0,flR=0;const flC=[new THREE.Color('#fff6b0'),new THREE.Color('#ffc21f'),new THREE.Color('#ff6a0a'),new THREE.Color('#b8240c')],flc=new THREE.Color(),flm=new THREE.Matrix4(),flq=new THREE.Quaternion();
function bouche(){const o=V();if(dragon.gueule)return dragon.gueule.getWorldPosition(o);return dragon.g.localToWorld(o.set(0,.64*TAILLE_DRAGON,.17*TAILLE_DRAGON))}
const haut1=k=>k.poisson?0:k.poulpe?4:k.crabe?.5:1.1;
function crache(dt){const b=bouche();let but=null,m=PORTEE_FLAMMES+2;
 for(const k of crocos)if(visible(k)){const q=k.g.position,d=Math.hypot(q.x-b.x,q.y+haut1(k)-b.y,q.z-b.z)-(k.poulpe?4.5:0),a=Math.abs(angle(Math.atan2(q.x-pipo.p.x,q.z-pipo.p.z)-pipo.cap));if(d<m&&(a<.9||d<4||k.poulpe)){m=d;but=k}}
 const dir=V(Math.sin(pipo.cap),pipo.sol?-.12:-.42,Math.cos(pipo.cap));if(but){const q=but.g.position;pipo.cap+=angle(Math.atan2(q.x-pipo.p.x,q.z-pipo.p.z)-pipo.cap)*Math.min(1,dt*6);dir.set(q.x-b.x,q.y+haut1(but)-b.y,q.z-b.z)}dir.normalize();
 flR+=dt*130;while(flR>1){flR--;const f=fl[flN=(flN+1)%NFL];f.t=0;f.d=.5+Math.random()*.25;f.s=.75+Math.random()*.6;f.p.copy(b);f.v.copy(dir).multiplyScalar(13+Math.random()*3).add(V((Math.random()-.5)*3.6,(Math.random()-.5)*3,(Math.random()-.5)*3.6));f.v.x+=pipo.v.x*.6;f.v.z+=pipo.v.z*.6}
 for(const k of crocos)if(visible(k)){const q=V(k.g.position.x,k.g.position.y+haut1(k),k.g.position.z).sub(b),av=q.dot(dir);if(av>-.5&&av<PORTEE_FLAMMES+(k.poulpe?5:0)&&q.addScaledVector(dir,-av).length()<.8+Math.max(0,av)*.2+(k.poulpe?2:0)){k.brule=(k.brule||0)+dt;if(k.brule>.28){k.brule=0;bouffee(k.g.position.clone().setY(k.g.position.y+1),'#ff7a1a',12,6);bat(k)}}}}
const ombre=new THREE.Mesh(new THREE.RingGeometry(.55,.8,28).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#3a1220',transparent:true,opacity:.6,depthWrite:false}));ombre.visible=false;scene.add(ombre);
function majDragon(dt){
 let actif=false;for(let i=0;i<NFL;i++){const f=fl[i];f.t+=dt;const u=f.t/f.d;if(u<1){actif=true;f.v.multiplyScalar(1-dt*.9);f.v.y+=dt*5;f.p.addScaledVector(f.v,dt)}const s=u<1?f.s*(.1+.62*Math.min(1,u*1.5))*(u>.7?(1-u)/.3:1):0;flammes.setMatrixAt(i,flm.compose(f.p,flq,V(s,s,s)));const w=Math.min(2.999,u*3),j=Math.floor(w);flammes.setColorAt(i,flc.copy(flC[j]).lerp(flC[j+1],w-j))}
 flammes.visible=actif;if(actif){flammes.instanceMatrix.needsUpdate=true;flammes.instanceColor.needsUpdate=true}
 const d=estDragon();dragon.g.visible=d;ombre.visible=false;if(!d){souffle(false);return}
 const vol=!pipo.sol,vit=Math.hypot(pipo.v.x,pipo.v.z);dragon.pop=Math.min(1,dragon.pop+dt*2.6);const e=dragon.pop,k=e<1?1+Math.sin(e*Math.PI*2.5)*.22*(1-e)-.75*(1-e)**2:1;dragon.g.scale.setScalar(k);
 dragon.ph+=dt*(vol?(pipo.v.y>1?15:9.5):3);dragon.bat.value=vol?.15+Math.sin(dragon.ph)*.75:-.12+Math.sin(dragon.ph)*.07;
 const anime=!!dragon.mixer;dragon.pitch+=((vol&&!anime?vit*.055:0)-dragon.pitch)*Math.min(1,dt*6);
 dragon.g.position.copy(pipo.p);if(!anime)dragon.g.position.y+=vol?-Math.sin(dragon.ph)*.09+.1:vit>.5?Math.abs(Math.sin(horloge*9))*.12:0;
 dragon.g.rotation.set(dragon.pitch,pipo.cap,!anime&&!vol&&vit>.5?Math.sin(horloge*9)*.07:0,'YXZ');
 if(anime){const a=dragon.feu?joueD(vol?'Flammes':'Flammes_sol','Flammes','Vol'):vol?(vit>2.5?joueD('Vol_avant','Vol'):joueD('Vol')):vit>4.2?joueD('Course','Marche','Repos'):vit>.5?joueD('Marche','Repos'):joueD('Repos');if(a)a.timeScale=a===dragon.actes.Course?vit/COURSE*1.2:a===dragon.actes.Marche?clamp(vit/MARCHE,.6,1.5)*1.5:vol&&pipo.v.y>1&&!dragon.feu?1.4:1;dragon.mixer.update(dt)}
 if(vol){const s=solSous(pipo.p.x,pipo.p.y,pipo.p.z);if(s){ombre.visible=true;ombre.position.set(pipo.p.x,s.h+.09,pipo.p.z)}}
 dragon.g.updateMatrixWorld(true);if(dragon.feu)crache(dt);souffle(dragon.feu)}

// ───────────── Sol et murs ─────────────
function dessus(s,x,z,marge){ // hauteur du sol de ce solide à cet endroit, ou null
 const dx=x-s.x,dz=z-s.z;if(s.t==='d'){const r=s.r+marge;return dx*dx+dz*dz<r*r?s.y:null}
 const u=dx*s.c-dz*s.s,w=dx*s.s+dz*s.c;if(Math.abs(u)>s.w/2+marge||Math.abs(w)>s.l/2+marge)return null;return lerp(s.y0,s.y1,clamp(w/(s.g||s.l)+.5,0,1))}
function solSous(x,y,z){let b=null,h=-1e9;for(const s of solides){const t=dessus(s,x,z,.22);if(t!==null&&t<=y+.5&&t>h){h=t;b=s}}if(M0.terrain){const t=M0.terrain(x,z);if(t>h&&t<=y+.6)return{s:M0.sable,h:t}}return b&&{s:b,h}}
function bloque(x,y,z){for(const s of solides){const t=dessus(s,x,z,.28);if(t!==null&&t>y+.5&&(s.bas??s.y-.7)<y+1.6)return true}return false}
function avance(o,dx,dz){const y=o.y;if(!bloque(o.x+dx,y,o.z+dz)){o.x+=dx;o.z+=dz}else if(!bloque(o.x+dx,y,o.z))o.x+=dx;else if(!bloque(o.x,y,o.z+dz))o.z+=dz;
 if(M0.borne)return M0.borne(o);
 const R=Math.hypot(o.x,o.z),m=M0.mur(o.x,o.z,y)+(M0.terrain?.9:1.6);if(R<m){o.x*=m/R;o.z*=m/R}}

// ───────────── Commandes ─────────────
const T={},touch={x:0,y:0,saut:0,feu:0};
const JEU=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyW','KeyA','KeyS','KeyD','KeyE','KeyF','KeyR','KeyT','KeyG']);
// Les codes suivent la place des touches : KeyW/KeyA = Z/Q sur un clavier français.
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;if(etat==='choix'){const c=/^(?:Digit|Numpad)([1-5])$/.exec(e.code);if(c){e.preventDefault();document.querySelectorAll('#choix [data-n]')[c[1]-1].click()}else if(e.code==='Escape'||e.code==='KeyN'){e.preventDefault();fermeChoix()}return}if(e.code==='KeyN'&&etat!=='titre'){e.preventDefault();return ouvreChoix()}if(etat!=='jeu'){if(etat==='pause'&&(e.code==='Escape'||e.code==='KeyP')){e.preventDefault();pause(false)}return}
 if(JEU.has(e.code))e.preventDefault();if(e.repeat)return;T[e.code]=1;if(e.code==='Space')pipo.tampon=.14;if(e.code==='KeyE'||e.code==='KeyF')lanceKame();if(e.code==='KeyR')lancePoing();if(e.code==='KeyG')lanceGlace();if(e.code==='KeyT')transforme();if(e.code==='Escape'||e.code==='KeyP')pause(true)});
addEventListener('keyup',e=>{delete T[e.code]});
const lache=()=>{for(const k in T)delete T[k];touch.x=touch.y=touch.saut=touch.feu=0;$('stick').firstElementChild.style.transform=''};
addEventListener('blur',lache);document.addEventListener('visibilitychange',()=>{if(document.hidden&&etat==='jeu')pause(true)});
let tourne=0,haut=0,glisse=null,dernierG=-9;
canvas.addEventListener('pointerdown',e=>{canvas.focus();glisse={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)});
canvas.addEventListener('pointermove',e=>{if(!glisse||glisse.id!==e.pointerId)return;tourne=angle(tourne-(e.clientX-glisse.x)*.006);haut=clamp(haut+(e.clientY-glisse.y)*.004,-.25,.6);glisse.x=e.clientX;glisse.y=e.clientY;dernierG=horloge});
for(const n of ['pointerup','pointercancel'])canvas.addEventListener(n,()=>glisse=null);
{const st=$('stick'),b=st.firstElementChild;let id=null;const mv=e=>{const r=st.getBoundingClientRect(),x=(e.clientX-r.left-r.width/2)/50,y=(e.clientY-r.top-r.height/2)/50,l=Math.max(1,Math.hypot(x,y));touch.x=x/l;touch.y=y/l;b.style.transform=`translate(${touch.x*42}px,${touch.y*42}px)`};
 st.addEventListener('pointerdown',e=>{id=e.pointerId;st.setPointerCapture(id);mv(e)});st.addEventListener('pointermove',e=>{if(e.pointerId===id)mv(e)});for(const n of ['pointerup','pointercancel'])st.addEventListener(n,()=>{id=null;touch.x=touch.y=0;b.style.transform=''});
 for(const [b,k] of [['bS','saut'],['bK','feu']]){$(b).addEventListener('pointerdown',e=>{$(b).setPointerCapture(e.pointerId);touch[k]=1});for(const n of ['pointerup','pointercancel'])$(b).addEventListener(n,()=>touch[k]=0)}$('bD').addEventListener('pointerdown',e=>{e.preventDefault();transforme()});
 $('bS').addEventListener('pointerdown',e=>{e.preventDefault();pipo.tampon=.14});$('bK').addEventListener('pointerdown',e=>{e.preventDefault();lanceKame()});$('bG').addEventListener('pointerdown',e=>{e.preventDefault();lanceGlace()});$('bP').addEventListener('pointerdown',e=>{e.preventDefault();lancePoing()})}

// ───────────── Partie ─────────────
let etat='titre',horloge=0,chrono=0,pris=0,battus=0,yaw=0,occupe=false,motT=0;
const vusMots=new Set();
function mot(t,d=4){$('mot').textContent=t.replace(/ ([!?:])/g,'\u00a0$1');$('mot').classList.add('on');motT=d}
function vies(){$('vies').innerHTML=Array.from({length:VIES},(_,i)=>`<svg viewBox="0 0 22 20"><path d="M11 19C3 13 1 9 1 6a5 5 0 0 1 10-1.500A5 5 0 0 1 21 6c0 3-2 7-10 13Z" fill="${i<pipo.vies?'#ff4a4f':'#6b4a55'}"/></svg>`).join('');$('vies').setAttribute('aria-label',`${pipo.vies} vies sur ${VIES}`)}
function compte(){$('nb').textContent=pris;$('tot').textContent='/ '+cristaux.length}
const tangente=p=>{if(M0.dir)return M0.dir(p);const a=Math.atan2(p.z,p.x);return Math.atan2(-Math.sin(a),Math.cos(a))-M0.biais};
function place(i){pipo.liane=pipo.derniere=null;if(estDragon())finDragon();pipo.plume=false;const n=ILES[i];pipo.p.copy(n.p);if(!i)pipo.p.z-=1;pipo.p.y=n.y+.05;pipo.v.set(0,0,0);pipo.ile=i;pipo.kame=pipo.poing=-1;pipo.tire=pipo.plonge=false;pipo.sauts=pipo.recul=pipo.elan=pipo.salto=pipo.tampon=0;pipo.cap=n.vers??tangente(n.p);yaw=tangente(pipo.p);tourne=haut=0;if(pret)joue('Repos',.05);camVite=true}
// ───────────── Lianes de Tarzan : Pipo les attrape en l'air, se balance et saute sur la suivante ─────────────
const PRISE=7.7,ELAN_LIANE=.68,HL=1.85; // PRISE = où il tient la liane, HL = de ses pieds à ses mains
function creeLiane(z,dx,s,J,verts){const c=sentier(z),x=c+dx,w=largeur(z),y=12.4,tx=c+s*(w+2.6),ty=Math.min(-2.8,hauteurJungle(tx,z)-.5),h=y+1.4-ty,g=new THREE.Group();g.position.set(tx,ty,z);W.add(g);
 mesh(new THREE.CylinderGeometry(.8,1.5,h,9),J.ecorce,0,h/2,0,g);for(let j=0;j<5;j++){const a=j*TAU/5,o=mesh(new THREE.ConeGeometry(.5,3.6,4),J.ecorce2,Math.cos(a)*1.3,-ty*.6+.6,Math.sin(a)*1.3,g);o.rotation.set(Math.sin(a)*-.4,0,Math.cos(a)*.4)}
 // la grosse branche va de l'arbre jusqu'au-dessus du chemin
 const l=Math.abs(tx-x)+1.6,b=mesh(new THREE.CylinderGeometry(.3,.62,l,7),J.ecorce,-s*l/2,y+.75-ty,0,g);b.rotation.z=s*(Math.PI/2-.06);mesh(new THREE.TorusGeometry(.5,.12,6,12).rotateY(Math.PI/2),J.liane,x-tx,y+.45-ty,0,g);
 [[0,3.4,1.9],[.45,2.4,2.1],[.95,1.9,1.9]].forEach(([u,r,d],i)=>mesh(new THREE.IcosahedronGeometry(r,1).scale(1.4,.5,1.2),mat(verts[(i+Math.round(z))%5]),-s*l*u,y+d+.4-ty,(i-1)*.7,g));
 const o=new THREE.Group(),L=8.6;o.rotation.order='YXZ';o.position.set(x,y,z);W.add(o);mesh(new THREE.CylinderGeometry(.1,.12,L,7),J.tarzan,0,-L/2,0,o);
 for(let k=0;k<26;k++){const a=k*1.05;mesh(new THREE.SphereGeometry(.075,5,4).scale(1,2.1,1),J.tarzan2,Math.cos(a)*.1,-.3-k*L/27,Math.sin(a)*.1,o).castShadow=false}
 for(let k=1;k<6;k++){const a=k*2.2;mesh(new THREE.OctahedronGeometry(.3).scale(1.3,.3,.75),J.mousse,Math.cos(a)*.3,-k*L/7.5,Math.sin(a)*.3,o).castShadow=false}
 const fl2=new THREE.Group();o.add(fl2);mesh(new THREE.SphereGeometry(.24,9,7),J.tarzan2,0,-L,0,o);for(let k=0;k<6;k++){const a=k*TAU/6;mesh(new THREE.SphereGeometry(.17,7,5).scale(1.1,.4,.8),J.fleur,Math.cos(a)*.3,-L+.05,Math.sin(a)*.3,fl2).castShadow=false}
 const v={o,fleurs:fl2,A:V(x,y,z),L,th:0,om:0,cap:0,f:z};jungle.tarzan.push(v);return v}
const pointLiane=(l,s)=>V(l.A.x+Math.sin(l.th)*Math.sin(l.cap)*s,l.A.y-Math.cos(l.th)*s,l.A.z+Math.sin(l.th)*Math.cos(l.cap)*s);
function balanceLianes(dt){for(const l of jungle.tarzan){const E=.5*l.om*l.om+4.4*(1-Math.cos(l.th)),tenue=pipo.liane===l;l.om+=(-4.4*Math.sin(l.th)+(tenue?2.2*l.om*(4.4*(1-Math.cos(ELAN_LIANE))-E):-1.1*l.om))*dt;l.th+=l.om*dt;l.fleurs.visible=!tenue;l.o.rotation.set(-l.th-(tenue?0:Math.sin(horloge*1.1+l.f)*.03),l.cap,tenue?0:Math.sin(horloge*.9+l.f)*.03)}}
function lacheLiane(){if(!pipo.liane)return;pipo.derniere=pipo.liane;pipo.lache=.7;pipo.liane=null;pipo.sauts=1}
function suivante(l,cx,cz){let b=null,m=.45;for(const n of jungle.tarzan)if(n!==l){const x=n.A.x-l.A.x,z=n.A.z-l.A.z,d=Math.hypot(x,z);if(d<12){const c=(x*cx+z*cz)/d;if(c>m){m=c;b=n}}}return b}
function attrapeLiane(dt){pipo.lache=Math.max(0,(pipo.lache||0)-dt);if(M0!==jungle||pipo.sol||pipo.liane||estDragon()||pipo.plonge||pipo.glace>0||occupe)return;const p=pipo.p;
 for(const l of jungle.tarzan){if(l===pipo.derniere&&pipo.lache>0)continue;const q=pointLiane(l,1).sub(l.A),h=V(p.x-l.A.x,p.y+HL-l.A.y,p.z-l.A.z),s=h.dot(q);if(s<4.6||s>l.L+.5||h.addScaledVector(q,-s).length()>1.3)continue;
  const n=suivante(l,Math.sin(jungle.dir(l.A)),Math.cos(jungle.dir(l.A))),cap=n?Math.atan2(n.A.x-l.A.x,n.A.z-l.A.z):jungle.dir(l.A),av=pipo.v.x*Math.sin(cap)+pipo.v.z*Math.cos(cap);
  l.cap=cap;l.th=clamp(((p.x-l.A.x)*Math.sin(cap)+(p.z-l.A.z)*Math.cos(cap))/l.L,-.3,.3);l.om=clamp(av/l.L,-1.2,1.4);if(Math.abs(l.om)<.8)l.om=.8;pipo.liane=l;pipo.tenu=0;pipo.prise=clamp(s,5.4,l.L-.2);pipo.colle=.16;pipo.v.set(0,0,0);pipo.recul=pipo.salto=pipo.tampon=0;pipo.elan=0;if(pret)joue('Repos',.12).timeScale=1;S.liane();bouffee(pointLiane(l,pipo.prise),'#8fd04c',8,3);
  if(!vusMots.has('liane')){vusMots.add('liane');mot(`Une liane ! ${tactile?'Touche Saut':'Appuie sur Espace'} pour sauter sur la suivante`,4.5)}return}}
// Pipo est accroché : il suit la liane jusqu'à ce qu'il saute
function majLiane(dt,ix,iz,l0){const l=pipo.liane,p=pipo.p;if((pipo.tenu+=dt)>5){pipo.tenu=0;mot(tactile?'Touche Saut pour sauter':'Appuie sur Espace pour sauter',3)}pipo.colle=Math.max(0,pipo.colle-dt);pipo.prise+=(PRISE-pipo.prise)*Math.min(1,dt*3);const q=pointLiane(l,pipo.prise+HL);q.x-=Math.sin(l.cap)*.24;q.z-=Math.cos(l.cap)*.24;const k=pipo.colle>0?Math.min(1,dt*16):1;p.x=lerp(p.x,q.x,k);p.y=lerp(p.y,q.y,k);p.z=lerp(p.z,q.z,k);pipo.cap+=angle(l.cap-pipo.cap)*Math.min(1,dt*10);pipo.elan=1;pipo.coyote=0;
 if(pipo.tampon>0&&pipo.colle<=0){pipo.tampon=0;const d=yaw+tourne;let cx=Math.sin(l.cap),cz=Math.cos(l.cap);if(l0>.3){const wx=(Math.sin(d)*iz-Math.cos(d)*ix)/l0,wz=(Math.cos(d)*iz+Math.sin(d)*ix)/l0;if(wx*cx+wz*cz<.2){cx=wx;cz=wz}}
  const n=suivante(l,cx,cz);lacheLiane();if(n){const c=V(n.A.x-p.x,n.A.y-PRISE-HL+.5-p.y,n.A.z-p.z),t=clamp(Math.hypot(c.x,c.z)/10.5,.45,1);pipo.v.set(c.x/t,c.y/t+GRAVITE*t/2,c.z/t);pipo.recul=t+.05}else{pipo.v.set(cx*9,9.5,cz*9);pipo.recul=.75}
  pipo.cap=Math.atan2(pipo.v.x,pipo.v.z);pipo.salto=13;S.salto();S.liane();if(pret)joue('Salto',.07,13*F)}}
function poseLiane(){const l=pipo.liane;if(!l||!pret)return;const g=pipo.g,o=osPipo(),w=clamp(l.om,-1.3,1.3);g.rotation.order='YXZ';g.rotation.x=-l.th;g.updateMatrixWorld(true);
 // les deux mains en haut sur la liane, les jambes suivent l'élan
 for(const [k,sg] of [['L',1],['R',-1]]){const a=o['upper_arm'+k],f=o['forearm'+k],t=o['thigh'+k],s=o['shin'+k];tourneOs(a,LAT,sg>0?-3.02:-2.85);a.updateMatrixWorld(true);tourneOs(a,AVANT,sg*BRAS_LIANE);a.updateMatrixWorld(true);tourneOs(f,AVANT,sg*AVB_LIANE);
  tourneOs(t,LAT,-.45-w*.42+(sg>0?-.28:.12));t.updateMatrixWorld(true);tourneOs(s,LAT,.75-w*.3+(sg>0?.2:0));s.updateMatrixWorld(true);tourneOs(o['foot'+k],LAT,.4)}tourneOs(o.head,LAT,-.18)}
const BRAS_LIANE=.12,AVB_LIANE=.3;

// ═════════════ NIVEAU 4 : SOUS LA MER ═════════════
// Pipo nage dans un grand couloir de coraux. chenal = le milieu du couloir, SURFACE = le dessus de l'eau.
const SURFACE=19,NAGE=5.8;
const chenal=z=>11*Math.sin(z*.029+.4)+4*Math.sin(z*.081)-11*Math.sin(.4),largeurMer=z=>10+1.5*Math.sin(z*.07)+4*lisse(82,92,z)*(1-lisse(118,128,z))+5*lisse(184,194,z);
const CRETE=60,passeCrete=(x,z)=>Math.exp(-1*((x-chenal(z)-3)/3.4)**2);
function hauteurMer(x,z){const d=Math.abs(x-chenal(z)),w=largeurMer(z),b=1+.35*Math.sin(x*.35+1)*Math.sin(z*.27)+.18*Math.sin(x*.9+z*.7);
 return b+(7+3*Math.sin(z*.13+(x>chenal(z)?0:2)))*lisse(w-2,w+7,d+Math.sin(z*.5+x*.2)*.8)+(8.2-2.6*passeCrete(x,z)+.5*Math.sin(x*1.3))*Math.exp(-1*((z-CRETE)/4.6)**4)}
const CHEMIN_MER=[
 {z:0,  drapeau:true, mot:['Pipo nage ! Garde Espace appuyé pour monter','Pipo nage ! Garde Nage appuyé pour monter']},
 {z:24, mot:['Des piranhas ! Appuie sur G pour les geler','Des piranhas ! Touche Glace pour les geler']},
 {z:48, drapeau:true, mot:['Nage par-dessus les rochers','Nage par-dessus les rochers']},
 {z:70, mot:['Un requin ! Écarte-toi quand il fonce','Un requin ! Écarte-toi quand il fonce']},
 {z:88, drapeau:true, mot:['Une épave ! Tu peux nager dedans','Une épave ! Tu peux nager dedans']},
 {z:122,mot:['Traverse la forêt d’algues','Traverse la forêt d’algues']},
 {z:150,drapeau:true, mot:['Deux requins gardent le passage !','Deux requins gardent le passage !']},
 {z:180,mot:['L’étoile est dans le grand coquillage !','L’étoile est dans le grand coquillage !']},
];
const ocean=ouvre('ocean',CHEMIN_MER,{eau:true,plafond:SURFACE-3.2,brume:'#1583ab',fog:[10,88],sol:'#2a7f9e',ciel:[[.015,.16,.30],[.02,.25,.42],[.05,.45,.62],[.35,.85,.92]],biais:0,objets:['perle','perles'],poussiere:'#ead9a8',rayons:[],geo:new THREE.SphereGeometry(.3,16,12),
 matiere:new THREE.MeshStandardMaterial({color:'#fff6f2',emissive:'#ff9fc4',emissiveIntensity:.35,metalness:.1,roughness:.18}),sable:{sable:true},terrain:hauteurMer,
 dir:p=>Math.atan2(chenal(p.z+3)-chenal(p.z-1),4),
 borne:(o,m=.5)=>{o.z=clamp(o.z,-6-m,214);const c=chenal(o.z),w=largeurMer(o.z)+m-1;o.x=clamp(o.x,c-w,c+w)},
 etape:p=>{let i=0;CHEMIN_MER.forEach((n,j)=>{if(p.z>=n.z-1)i=j});return i}});
// colle plusieurs formes colorées en une seule (un poisson = un seul objet à dessiner)
function soude(L){const P=[],N=[],C=[],c=new THREE.Color();for(const [g0,...cs] of L){const g=g0.index?g0.toNonIndexed():g0;g.computeVertexNormals();const p=g.attributes.position,n=g.attributes.normal;for(let i=0;i<p.count;i++){P.push(p.getX(i),p.getY(i),p.getZ(i));N.push(n.getX(i),n.getY(i),n.getZ(i));const f=i-i%3,y=(p.getY(f)+p.getY(f+1)+p.getY(f+2))/3;c.set(cs[1]&&y<(cs[2]??0)?cs[1]:cs[0]);C.push(c.r,c.g,c.b)}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));return g}
const forme=(pts,ep)=>{const s=new THREE.Shape();pts.forEach(([a,b],i)=>s[i?'lineTo':'moveTo'](a,b));return new THREE.ExtrudeGeometry(s,{depth:ep,bevelEnabled:false}).translate(0,0,-ep/2).rotateY(-Math.PI/2)}; // dessin de profil : [z,y]
// matière qui ondule de la tête à la queue
function matPoisson(L,amp){const u={ph:{value:0},am:{value:amp}},m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,flatShading:true});m.onBeforeCompile=s=>{Object.assign(s.uniforms,u);s.vertexShader='uniform float ph,am;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 {float w=clamp((.25-position.z/${L.toFixed(2)})/.75,0.,1.);transformed.x+=sin(ph+position.z/${L.toFixed(2)}*3.2)*am*w*w;}`)};m.customProgramCacheKey=()=>'poisson'+L;m.u=u;return m}
{
 const ici=(z,dx=0,h=0)=>V(chenal(z)+dx,hauteurMer(chenal(z)+dx,z)+h,z);
 for(const n of CHEMIN_MER){n.p=ici(n.z,0,2);n.y=n.p.y;n.r=4}
 const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),eu=new THREE.Euler(),co=new THREE.Color();
 // sable, avec la lumière du soleil qui danse dessus
 {const nx=74,nz=240,P=[],C=[],I=[],sa=new THREE.Color('#ecd9a0'),ro=new THREE.Color('#6f6f94'),ro2=new THREE.Color('#a0647f');
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const z=-30+j*1.08,x=chenal(z)+(i/nx-.5)*74,h=hauteurMer(x,z);P.push(x,h,z);co.copy(sa).lerp(ro,lisse(1.9,3.6,h+Math.sin(x*1.7+z)*.3)).lerp(ro2,lisse(5,9,h)*.7);C.push(co.r,co.g,co.b)}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const p=j*(nx+1)+i;I.push(p,p+nx+1,p+1,p+1,p+nx+1,p+nx+2)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true});
  m.onBeforeCompile=s=>{s.uniforms.tt=temps;s.vertexShader='varying vec3 wq;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwq=(modelMatrix*vec4(position,1.)).xyz;');
   s.fragmentShader='uniform float tt;varying vec3 wq;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
   {vec2 p=wq.xz*.55;for(int i=0;i<3;i++){p+=vec2(sin(p.y*1.3+tt*.7),cos(p.x*1.2-tt*.6))*.75;}float c=pow(1.-abs(sin(p.x)*cos(p.y*.9)),7.);totalEmissiveRadiance+=vec3(.55,.75,.62)*c*.55;}`)};
  const o=new THREE.Mesh(g,m);o.receiveShadow=true;W.add(o)}
 // la surface vue d'en dessous
 {const o=new THREE.Mesh(new THREE.PlaneGeometry(300,340).rotateX(Math.PI/2).translate(0,SURFACE,90),new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{t:temps,brume:{value:BRUME}},vertexShader:'varying vec3 w;void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
  fragmentShader:`uniform float t;uniform vec3 brume;varying vec3 w;void main(){vec2 p=w.xz*.33;for(int i=0;i<3;i++)p+=vec2(sin(p.y*1.4+t*.8),cos(p.x*1.1-t*.7))*.7;float c=pow(1.-abs(sin(p.x)*cos(p.y)),5.);vec3 k=mix(vec3(.10,.62,.76),vec3(.88,1.,.97),c);float f=smoothstep(10.,75.,distance(w,cameraPosition));gl_FragColor=vec4(mix(k,brume,f),1.);\n#include <colorspace_fragment>\n}`}));W.add(o)}
 {const m=new THREE.MeshBasicMaterial({color:'#c8fff2',transparent:true,opacity:.06,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,fog:false});for(let i=0;i<20;i++){const z=6+i*10.5,o=new THREE.Mesh(new THREE.CylinderGeometry(.7,1.9,15,12,1,true),m);o.position.set(chenal(z)+Math.sin(i*2.3)*6,12.5,z);o.rotation.set(-.2,0,.3);W.add(o);ocean.rayons.push(o)}}
 const inst=(g,m,n,ombre=true)=>{const o=new THREE.InstancedMesh(g,m,n);o.castShadow=ombre;o.receiveShadow=true;o.frustumCulled=false;W.add(o);return o};
 const poser=(o,i,x,y,z,sx,sy,sz,ry=0,rx=0,c,rz=0)=>{q.setFromEuler(eu.set(rx,ry,rz));o.setMatrixAt(i,m4.compose(V(x,y,z),q,V(sx,sy,sz)));if(c)o.setColorAt(i,co.set(c))};
 const libre=(x,z)=>!(z>86&&z<116&&Math.abs(x-chenal(101))<8)&&!(z>190&&Math.abs(x-chenal(202))<8)&&Math.abs(z-CRETE)>1.5;
 const cote=(i,min,max)=>{let x,z;do{z=-16+rnd()*232;x=chenal(z)+(i%2?1:-1)*(largeurMer(z)+min+rnd()*(max-min))}while(!libre(x,z));return [x,z]};
 // coraux de toutes les couleurs
 const vif=['#ff5a6e','#ff8f3a','#ffcf3f','#c55cf0','#ff7fc1','#35d6b8','#7f7bff'],blanc=mat('#fff');
 const branche=(()=>{const L=[];const pousse=(x,y,z,dx,dy,dz,l,r,n)=>{const g=new THREE.CylinderGeometry(r*.72,r,l,5);const d=V(dx,dy,dz).normalize();g.translate(0,l/2,0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0),d)).translate(x,y,z);L.push([g,'#fff']);const X=x+d.x*l,Y=y+d.y*l,Z=z+d.z*l;if(n)for(let i=0;i<3;i++){const a=i*2.09+n*1.3+x*3;pousse(X,Y,Z,d.x+Math.cos(a)*.75,d.y+.25,d.z+Math.sin(a)*.75,l*.72,r*.7,n-1)}else L.push([new THREE.IcosahedronGeometry(r*1.15,0).translate(X,Y,Z),'#fff'])};pousse(0,-.1,0,0,1,0,.7,.17,2);return soude(L)})();
 const eventail=(()=>{const L=[];for(let i=0;i<9;i++){const a=(i-4)*.24,l=1.5-.12*Math.abs(i-4),g=new THREE.BoxGeometry(.1,l,.07).translate(0,l/2,0).rotateZ(a);L.push([g,'#fff']);if(i<8)for(const h of [.6,.95,1.28])L.push([new THREE.BoxGeometry(h*.26,.06,.05).translate(0,h,0).rotateZ(a+.12),'#fff'])}return soude(L)})();
 const tubes=(()=>{const L=[];for(let i=0;i<6;i++){const a=i*1.2,h=.6+.5*Math.abs(Math.sin(i*2.3)),r=.16+.04*(i%3);L.push([new THREE.CylinderGeometry(r*1.25,r*.8,h,7,1,true).translate(Math.cos(a)*.34,h/2,Math.sin(a)*.34),'#fff']);L.push([new THREE.CylinderGeometry(r*1.05,r*.9,.05,7).translate(Math.cos(a)*.34,h-.1,Math.sin(a)*.34),'#7a3350'])}return soude(L)})();
 const mc=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,flatShading:true,side:THREE.DoubleSide});
 const semer=(g,n,min,max,s0,s1,enf=.05,coul=vif)=>{const o=inst(g,mc,n);for(let i=0;i<n;i++){const [x,z]=cote(i,min,max),s=s0+rnd()*(s1-s0);poser(o,i,x,hauteurMer(x,z)-enf,z,s,s,s,rnd()*6,0,coul[Math.floor(rnd()*coul.length)])}};
 semer(branche,150,-4.5,7,.8,2,.05);semer(eventail,110,-4,7,.9,2.2);semer(tubes,130,-5,6,.8,1.9);
 {const o=inst(new THREE.IcosahedronGeometry(1,2),blanc,90);for(let i=0;i<90;i++){const [x,z]=cote(i,-4,8),s=.4+rnd()*1.1;poser(o,i,x,hauteurMer(x,z)+s*.15,z,s*1.2,s*.8,s*1.15,rnd()*6,0,vif[i%7])}}
 {const o=inst(new THREE.DodecahedronGeometry(1,0),mat('#fff'),110);for(let i=0;i<110;i++){const [x,z]=cote(i,-1,16),s=.8+rnd()*2.6;poser(o,i,x,hauteurMer(x,z)+s*.2,z,s*1.3,s*(.7+rnd()*.7),s,rnd()*6,rnd()*.5,['#7c7ba3','#8c6f94','#63749a'][i%3])}}
 // algues qui se balancent
 const algue=(h,l,n)=>{const P=[],I=[];for(let f=0;f<n;f++){const a=f/n*Math.PI,c=Math.cos(a),s=Math.sin(a),b=P.length/3;for(let i=0;i<=8;i++){const u=i/8,w=l*(1-u*u*.85)*(1+.35*Math.sin(i*2.6+f));for(const e of [-1,1])P.push(c*w*e+Math.cos(a+1.5)*.12*f,u*h,s*w*e+Math.sin(a+1.5)*.12*f);if(i<8){const p=b+i*2;I.push(p,p+2,p+1,p+1,p+2,p+3)}}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setIndex(I);g.computeVertexNormals();return g};
 const ma=mat('#fff',{side:THREE.DoubleSide,flatShading:false});ma.onBeforeCompile=s=>{s.uniforms.tt=temps;s.vertexShader='uniform float tt;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  {float f=instanceMatrix[3].x*.4+instanceMatrix[3].z*.3;transformed.xz*=smoothstep(4.5,9.,distance(instanceMatrix[3].xz,cameraPosition.xz));float k=position.y*position.y;transformed.x+=sin(tt*1.1+f+position.y*2.)*.22*k;transformed.z+=cos(tt*.9+f+position.y*1.7)*.16*k;}`)};
 const verts=['#3fae5a','#2f8a58','#7cc24a','#a3b53a','#237a62'];
 {const N=230,o=inst(algue(1,.075,3),ma,N,false);for(let i=0;i<N;i++){let x,z,h;if(i<105){do{z=121+rnd()*27;x=chenal(z)+(rnd()-.5)*2*(largeurMer(z)-.5)}while(Math.abs(x-chenal(z)-3.6*Math.sin(z*.35))<3.6);h=8+rnd()*6}else{[x,z]=cote(i,-3,6);h=2+rnd()*5}poser(o,i,x,hauteurMer(x,z)-.1,z,2.4+h*.38,h,2.4+h*.38,rnd()*6,0,verts[i%5])}}
 {const N=260,o=inst(algue(1,.09,2),ma,N,false);for(let i=0;i<N;i++){const [x,z]=cote(i,-7,4);const h=.6+rnd()*1.1;poser(o,i,x,hauteurMer(x,z)-.05,z,1.4,h,1.4,rnd()*6,0,['#4fc26a','#e0567a','#8fd04c'][i%3])}}
 // arches de pierre
 const pr=[mat('#7f7aa8'),mat('#93719c'),mat('#6a7ba6')];
 const arche=(z,dx,l,h)=>{const c=ici(z,dx),a=ocean.dir(c),co=Math.cos(a),si=Math.sin(a);const n=9;for(let i=0;i<=n;i++){const u=i/n*Math.PI,x=-Math.cos(u)*l,y=Math.sin(u)*h,s=1.35+.35*Math.sin(i*3.1),X=c.x+x*co,Z=c.z-x*si;const o=mesh(new THREE.IcosahedronGeometry(s,1).scale(1.1,1,1.25),pr[i%3],X,c.y+y-.3,Z);o.rotation.set(i,i*2,0);solides.push({t:'d',x:X,z:Z,y:c.y+y-.3+s*.75,r:s*.8,bas:i<2||i>n-2?-9:c.y+y-.3-s*.8});if(i%2)mesh(branche,new THREE.MeshStandardMaterial({color:vif[(i+z)%7],vertexColors:true,flatShading:true}),X,c.y+y-.3+s*.8,Z).scale.setScalar(.9)}cristal(c.x,c.y+h*.42-.9,c.z)};
 arche(14,0,5.5,6.5);arche(85,0,5.5,6);arche(180,0,5.8,6.5);
 // épave : une coque ouverte, on peut nager à l'intérieur
 {const zc=101,c=ici(zc),g=new THREE.Group(),L=22,Ro=4.3;g.position.set(c.x,hauteurMer(c.x,zc)+3,zc);const a=ocean.dir(c);g.rotation.y=a;W.add(g);const co2=Math.cos(a),si=Math.sin(a),pl=[mat('#7d5238',{side:THREE.DoubleSide}),mat('#6a4531',{side:THREE.DoubleSide}),mat('#8c6240',{side:THREE.DoubleSide})];
  const loc=(x,z)=>[c.x+x*co2+z*si,zc-x*si+z*co2];
  for(let i=0;i<11;i++){const z=-L/2+(i+.5)*L/11,ev=1-.38*Math.max(0,Math.abs(i-5)/5-.2);for(let j=0;j<11;j++){const t=-Math.PI*.12+j/10*Math.PI*1.24+Math.PI;const trou=(j===2&&i%4===1)||(j===8&&i%3===2)||(j===1&&i===6)||(j>7&&i===7);if(trou)continue;const x=Math.cos(t)*Ro*ev,y=Math.sin(t)*Ro*ev*.95+.6;const o=mesh(box(1.36,.18,L/11+.05),pl[(i+j*2)%3],x,y,z,g);o.rotation.z=t+Math.PI/2}
   mesh(new THREE.TorusGeometry(Ro*ev*.98,.16,5,14,Math.PI*1.24).rotateZ(Math.PI*.88),M.tronc,0,.6,z-L/22,g)}
  // les murs de la coque (le dessus est ouvert)
  for(const s of [-1,1])for(let i=0;i<6;i++){const z=-L/2+1.8+i*3.65,[X,Z]=loc(s*(Ro-.15)*(1-.12*Math.max(0,Math.abs(i-2.5)-1)),z);solides.push({t:'b',x:X,z:Z,w:.7,l:3.7,c:co2,s:si,y0:g.position.y+1.9,y1:g.position.y+1.9,bas:-9})}
  // mât cassé, voile déchirée, trésor
  const mt=mesh(new THREE.CylinderGeometry(.2,.3,9,8),M.tronc,2.4,5.2,3,g);mt.rotation.z=-.42;const v=mesh(new THREE.PlaneGeometry(3.4,3,5,4),mat('#d8c9a8',{side:THREE.DoubleSide}),3.6,5.9,3,g);v.rotation.set(0,.25,-.42);mesh(box(4.4,.16,.16),M.tronc,4,7.4,3,g).rotation.z=-.42;
  const cf=new THREE.Group();cf.position.set(0,-2.55,7.2);g.add(cf);mesh(box(1.9,.9,1.2),M.bois,0,.45,0,cf);const cv=mesh(new THREE.CylinderGeometry(.6,.6,1.9,10,1,false,0,Math.PI).rotateZ(Math.PI/2),M.bois,0,1.25,.45,cf);cv.rotation.x=1.15;for(let i=0;i<16;i++)mesh(new THREE.IcosahedronGeometry(.2,0),i%3?new THREE.MeshStandardMaterial({color:'#ffc928',emissive:'#a86a00',emissiveIntensity:.6,metalness:.3,roughness:.3,flatShading:true}):M.cristal,Math.sin(i*2.1)*.7,.95+.12*Math.cos(i*3),Math.cos(i*1.7)*.4,cf);
  for(const z of [-6,-2,2,6]){const [X,Z]=loc(Math.sin(z)*1.2,z);cristal(X,g.position.y-2.2,Z)}}
 // le grand coquillage et son étoile
 {const zc=203,c=ici(zc),g=new THREE.Group();g.position.set(c.x,c.y+.1,zc);W.add(g);const valve=(col,col2)=>{const P=[],C=[],I=[],n=40,k=9,A=new THREE.Color(col),B=new THREE.Color(col2);for(let i=0;i<=n;i++)for(let j=0;j<=k;j++){const u=j/k,a=(i/n-.5)*Math.PI*1.12,on=Math.cos(i/n*TAU*9),r=u*5.4*(1+.045*on*u);P.push(Math.sin(a)*r,Math.sin(u*Math.PI*.5)*-1.5*(1-u*.55)+.16*on*u,Math.cos(a)*r*.92);co.copy(A).lerp(B,.5+.5*on);C.push(co.r,co.g,co.b);if(i<n&&j<k){const p=i*(k+1)+j;I.push(p,p+k+1,p+1,p+1,p+k+1,p+k+2)}}const q2=new THREE.BufferGeometry();q2.setAttribute('position',new THREE.Float32BufferAttribute(P,3));q2.setAttribute('color',new THREE.Float32BufferAttribute(C,3));q2.setIndex(I);q2.computeVertexNormals();return q2};
  const mv=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.4,emissive:'#7a3a6a',emissiveIntensity:.25});const bas=mesh(valve('#ff9ec6','#ffe3ee'),mv,0,1.75,2.6,g);bas.rotation.y=Math.PI;const ht=mesh(valve('#ff9ec6','#ffe3ee'),mv,0,1.8,2.6,g);ht.rotation.set(-1.95,0,0);ht.scale.z=1.1;ocean.valve=ht;
  for(let i=0;i<9;i++){const a=(i/8)*Math.PI*1.1-.16;mesh(branche,new THREE.MeshStandardMaterial({color:vif[i%7],vertexColors:true,flatShading:true}),Math.cos(a)*6.6,0,Math.sin(a)*5.5+.6,g).scale.setScalar(1.5+.5*Math.sin(i*2))}
  ocean.fin=V(c.x,c.y+3.1,zc);ocean.arrive=p=>false;
  // deux rangées de vieilles colonnes
  const cl=mat('#d9d3c0');for(const s of [-1,1])for(let i=0;i<3;i++){const z=184+i*5.2,p=ici(z,s*6.2),h=[6.5,4.2,7][i];mesh(new THREE.CylinderGeometry(.75,.85,h,10),cl,p.x,p.y+h/2-.2,z);mesh(box(2.1,.4,2.1),cl,p.x,p.y+.1,z);if(i!==1)mesh(box(2.1,.5,2.1),cl,p.x,p.y+h,z);solides.push({t:'d',x:p.x,z,y:p.y+h+.2,r:.9,bas:-9})}}
 // drapeaux
 CHEMIN_MER.forEach((n,i)=>{if(!n.drapeau)return;const p=ici(n.z,4.4),g=new THREE.Group();g.position.copy(p);g.rotation.y=ocean.dir(p)+Math.PI;W.add(g);mesh(new THREE.CylinderGeometry(.07,.09,3.4,6),M.bois,0,1.7,0,g);drapeaux[i]=mesh(box(1.1,1.7,.06),M.creme.clone(),.62,2.4,0,g);mesh(new THREE.CylinderGeometry(.3,.3,.09,18).rotateX(Math.PI/2),M.lampe,.62,2.5,0,g)});
 // perles
 for(const [z,dx,h] of [[7,0,1.6],[18,-3,1.2],[22,2,3],[30,4,1],[34,-4,2.5],[39,0,4.5],[44,3,1.2],[51,1,4],[55,3,6.8],[60,3,1.6],[65,3,4.2],[74,-3,1.4],[77,4,3],[86,0,5],[117,0,3],[124,1.6,2],[128,3.5,3.5],[132,1.6,5],[136,-2.5,3],[140,-3.6,1.6],[144,0,2.2],[152,3,2],[158,-4,4],[163,0,6],[172,4,1.4],[176,-3,3],[182,0,1.6],[187,0,3]]){const p=ici(z,dx);cristal(p.x,p.y+h-.9,p.z)}
 // anneaux de bulles : ils poussent Pipo très vite
 const AG=new THREE.TorusGeometry(1.75,.13,8,34),am=new THREE.MeshStandardMaterial({color:'#c9fff6',emissive:'#37e0c8',emissiveIntensity:.8,transparent:true,opacity:.85});ocean.anneaux=[[42,0,3.6],[69,2,4.6],[118,0,3.4],[156,0,3.5],[174,0,3]].map(([z,dx,h],i)=>{const o=mesh(AG,am,0,0,0);o.position.copy(ici(z,dx,h));o.rotation.y=ocean.dir(o.position);o.castShadow=false;return {o,f:i,t:9}});
 // petits poissons gentils, en bancs
 const PF=soude([[new THREE.OctahedronGeometry(1,1).scale(.09,.17,.32),'#fff'],[forme([[-.25,0],[-.52,.2],[-.45,0],[-.52,-.2]],.03),'#fff'],[forme([[.1,.13],[-.12,.3],[-.16,.12]],.03),'#fff']]),NP=132,pf=inst(PF,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.5,emissive:'#224455'}),NP,false),bancs=[[10,'#ffb52e'],[37,'#ff6f91'],[75,'#ffe14d'],[112,'#7fe8ff'],[147,'#ffa04a'],[190,'#d99bff']],pa=[];for(let i=0;i<NP;i++){const b=bancs[i%6];pa.push({b,r:rnd()*6,x:(rnd()-.5)*3.4,y:(rnd()-.5)*2.4,z:(rnd()-.5)*3.4});pf.setColorAt(i,co.set(b[1]))}
 // méduses et tortues, tout en haut
 const mm=new THREE.MeshStandardMaterial({color:'#ffb3e6',emissive:'#d65cc0',emissiveIntensity:.5,transparent:true,opacity:.72,side:THREE.DoubleSide,roughness:.3}),meduses=[];for(let i=0;i<11;i++){const z=16+i*17,g=new THREE.Group(),c=mesh(new THREE.SphereGeometry(.75,14,7,0,TAU,0,Math.PI*.55),mm,0,0,0,g);c.castShadow=false;const f=[];for(let j=0;j<6;j++){const a=j/6*TAU,o=mesh(new THREE.ConeGeometry(.06,1.7,4).rotateX(Math.PI).translate(0,-.8,0),mm,Math.cos(a)*.42,0,Math.sin(a)*.42,g);o.castShadow=false;f.push(o)}g.position.set(chenal(z)+(i%2?1:-1)*(5+rnd()*3),10.5+rnd()*2.5,z);W.add(g);meduses.push({g,c,f,y:g.position.y,p:rnd()*6})}
 const tortues=[];for(const z of [33,108,170]){const g=new THREE.Group(),v=mat('#6fae5c'),e=mat('#8a6a3a'),e2=mat('#b98f4e');mesh(new THREE.SphereGeometry(1,10,6,0,TAU,0,Math.PI/2).scale(.95,.55,1.15),e,0,0,0,g);mesh(new THREE.CylinderGeometry(.98,.9,.16,12).scale(1,1,1.2),e2,0,0,0,g);mesh(new THREE.SphereGeometry(.32,9,7).scale(.9,.85,1.15),v,0,.05,1.45,g);for(const s of [-1,1])mesh(new THREE.SphereGeometry(.06,6,5),M.noir,s*.24,.14,1.6,g);const n=[];for(const [x,zz,l] of [[1,.7,1.5],[-1,.7,1.5],[1,-.85,.8],[-1,-.85,.8]]){const b=new THREE.Group();b.position.set(x*.75,-.02,zz);b.rotation.y=x*(zz>0?.45:.9);g.add(b);mesh(new THREE.SphereGeometry(1,8,5).scale(l/2,.07,.27),v,x*l/2,0,0,b);n.push([b,x])}W.add(g);tortues.push({g,n,z,f:z})}
 // bulles qui montent
 const NBL=150,bl=inst(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:'#d9fffb',transparent:true,opacity:.55}),NBL,false),bu=[];for(let i=0;i<NBL;i++){const s=i%15,z=8+s*13.5;bu.push([chenal(z)+(s%2?1:-1)*(largeurMer(z)-2.5),z,rnd(),.06+rnd()*.13])}
 let souf=0,cri=4;
 ocean.anime=dt=>{const h=horloge;for(const o of ocean.rayons)o.visible=Math.hypot(o.position.x-camera.position.x,o.position.z-camera.position.z)>7;
  for(let i=0;i<NP;i++){const a=pa[i],z0=a.b[0],s=h*.32+z0,cx=chenal(z0)+Math.cos(s)*4.5,cz=z0+Math.sin(s)*7,x=cx+a.x+Math.sin(h*1.3+a.r)*.25,z=cz+a.z,y=5+Math.sin(h*.5+z0)*1.4+a.y+Math.sin(h*1.7+a.r)*.15,d=Math.hypot(x-pipo.p.x,y-pipo.p.y-.9,z-pipo.p.z),f=d<2.6?(2.6-d)*.9:0,ang=Math.atan2(-Math.sin(s)*4.5,Math.cos(s)*7)+Math.sin(h*9+a.r)*.18;q.setFromEuler(eu.set(0,ang,0));pf.setMatrixAt(i,m4.compose(V(x+(x-pipo.p.x)/(d||1)*f,y+(y-pipo.p.y-.9)/(d||1)*f,z+(z-pipo.p.z)/(d||1)*f),q,V(1.25,1.25,1.25)))}pf.instanceMatrix.needsUpdate=true;
  for(const m of meduses){const u=Math.sin(h*1.7+m.p);m.g.position.y=m.y+Math.sin(h*.6+m.p)*.8;m.c.scale.set(1+u*.12,1-u*.14,1+u*.12);m.f.forEach((o,j)=>o.rotation.set(Math.sin(h*1.7+j+m.p)*.22,0,Math.cos(h*1.4+j*2)*.22))}
  for(const t of tortues){const s=h*.16+t.f,z=t.z+Math.sin(s)*11,x=chenal(z)+Math.cos(s*1)*6;t.g.position.set(x,10+Math.sin(h*.4+t.f),z);t.g.rotation.set(0,Math.atan2(-Math.sin(s)*6,Math.cos(s)*11),Math.sin(h*.7)*.1);for(const [b,x2] of t.n)b.rotation.z=Math.sin(h*1.8+t.f)*.45*x2}
  for(let i=0;i<NBL;i++){const [x,z,f,s]=bu[i],y=(h*1.7+f*19+i*3.1)%18;bl.setMatrixAt(i,m4.compose(V(x+Math.sin(y*1.1+f*6)*.35,y+1,z+Math.cos(y+f*9)*.3),q.identity(),V(s,s,s)))}bl.instanceMatrix.needsUpdate=true;
  for(const a of ocean.anneaux){a.t+=dt;const s=1+.05*Math.sin(h*3+a.f)+Math.max(0,.5-a.t)*1.2;a.o.scale.setScalar(s);const d=a.o.position,p=pipo.p;if(etat==='jeu'&&a.t>1.5&&Math.hypot(p.x-d.x,p.y+.9-d.y,p.z-d.z)<1.9){a.t=0;pipo.turbo=1.7;S.turbo();bouffee(d,'#d9fffb',26,6)}}
  ocean.valve.rotation.x=-1.95+Math.sin(h*.9)*.07;
  if(etat==='jeu'&&(souf-=dt)<0&&!estDragon()){souf=.55+Math.random()*.9;bouffee(pipo.p.clone().add(V(Math.sin(pipo.cap)*(pipo.nage>.5?1.5:.5),pipo.nage>.5?1.1:1.5,Math.cos(pipo.cap)*(pipo.nage>.5?1.5:.5))),'#e6fffb',3,1)}
  if(etat==='jeu'&&(cri-=dt)<0){cri=4+Math.random()*5;S.bulle()}};
}

// ───────────── Requin : il tourne en rond, il te vise, puis il fonce tout droit ─────────────
const REQUIN=(()=>{const G='#5f7f9c',B='#eef4f4',S2='#4a6684';const c=new THREE.SphereGeometry(1,14,12).toNonIndexed(),A=c.attributes.position;
 for(let i=0;i<A.count;i++){let x=A.getX(i),y=A.getY(i),z=A.getZ(i);const r=z>0?1:Math.pow(1+z*.93,.55)/Math.pow(1-z*z+.0001,.5)*Math.min(1,Math.sqrt(1-z*z));const w=z>0?(1-.18*z):Math.max(.1,1+z*.82);const n=Math.hypot(x,y)||1,R=Math.sqrt(Math.max(0,1-z*z)),k=z>0?1-.4*z*z:Math.max(w*Math.min(1,(1+z)*6),0)/(R||1);x*=k;y*=k;A.setXYZ(i,x*.56,y*.6+(z>.3?-(z-.3)*.12:0),z>0?z*1.5:z*1.95)}
 return {corps:soude([[c,G,B,-.13],[forme([[.35,.5],[-.25,1.32],[-.42,1.28],[-.4,.45]],.1),S2],[forme([[-1.75,.0],[-2.45,.95],[-2.62,.92],[-2.2,.05],[-2.5,-.55],[-2.35,-.6],[-1.75,-.08]],.09),S2],[forme([[-1.1,.25],[-1.4,.52],[-1.42,.2]],.07),S2],
  ...[-1,1].flatMap(s=>[[new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([s*.4,-.18,.55,s*1.35,-.5,-.28,s*.42,-.2,-.05,s*.4,-.26,.5,s*.42,-.26,-.05,s*1.35,-.5,-.28].slice(),3)),S2],[new THREE.SphereGeometry(.12,8,6).translate(s*.41,.14,.86),'#ffffff'],[new THREE.SphereGeometry(.065,7,5).translate(s*.48,.13,.93),'#141018'],[box(.07,.07,.34).rotateX(-.45).rotateY(s*-.25).translate(s*.45,.28,.88),'#26364a'],...[0,1,2].map(i=>[box(.03,.26,.045).rotateX(.2).translate(s*(.54-.012*i),-.02,.38-i*.12),'#35506b'])]),
  [new THREE.CylinderGeometry(.6,.6,.17,16,1,true).rotateX(Math.PI/2).scale(.92,1,1).translate(0,.02,.6),'#1d1518'],[box(.1,.05,.42).rotateX(.35).rotateY(.5).translate(.2,.62,.34),'#1d1518'],[box(.1,.05,.36).rotateX(.5).rotateY(-.5).translate(-.18,.64,.36),'#1d1518'],...[-1,1].map(s=>[new THREE.SphereGeometry(.03,5,4).translate(s*.14,.02,1.36),'#26364a']),
  ...Array.from({length:9},(_,i)=>{const a=(i-4)*.27;return [new THREE.ConeGeometry(.045,.15,4).rotateX(Math.PI).translate(Math.sin(a)*.36,-.27,.72+Math.cos(a)*.36),'#ffffff']})]),
 gueule:soude([[new THREE.SphereGeometry(1,10,6,0,TAU,Math.PI/2,Math.PI/2).scale(.38,.17,.46).translate(0,0,.36),'#dfe9ea'],[new THREE.CircleGeometry(1,14).rotateX(-Math.PI/2).scale(.36,1,.44).translate(0,.005,.36),'#a3263a'],...Array.from({length:8},(_,i)=>{const a=(i-3.5)*.3;return [new THREE.ConeGeometry(.04,.13,4).translate(Math.sin(a)*.33,.06,.38+Math.cos(a)*.38),'#ffffff']})])}})();
const PIRANHA=(()=>{const c=new THREE.SphereGeometry(1,12,9).toNonIndexed(),A=c.attributes.position;for(let i=0;i<A.count;i++){const z=A.getZ(i),k=z<0?1+z*.45:1;A.setXYZ(i,A.getX(i)*.2*k,A.getY(i)*.4*k,z*.5)}
 return {corps:soude([[c,'#2f9c8f','#ff5a3c',-.02],[forme([[.12,.36],[-.12,.66],[-.38,.5],[-.3,.24]],.05),'#1e6f70'],[forme([[-.4,.0],[-.82,.36],[-.7,0],[-.82,-.36]],.05),'#ff8a2a'],[forme([[0,-.36],[-.3,-.6],[-.32,-.26]],.05),'#ff8a2a'],
  ...[-1,1].flatMap(s=>[[new THREE.SphereGeometry(.1,8,6).translate(s*.15,.11,.27),'#fff36b'],[new THREE.SphereGeometry(.05,7,5).translate(s*.215,.11,.3),'#141018'],[box(.05,.05,.24).rotateX(.5).translate(s*.18,.225,.27),'#12383c'],[forme([[0,0],[-.26,.12],[-.24,-.12]],.03).rotateY(s*.7).translate(s*.18,-.08,.0),'#ff8a2a']]),
  [new THREE.CylinderGeometry(.4,.4,.08,12,1,true).rotateX(Math.PI/2).scale(.5,.98,1).translate(0,0,.13),'#1d1518'],...Array.from({length:5},(_,i)=>[new THREE.ConeGeometry(.03,.11,4).rotateX(Math.PI).translate((i-2)*.05,-.09,.47-Math.abs(i-2)*.03),'#fff'])]),
 gueule:soude([[new THREE.SphereGeometry(1,9,6,0,TAU,Math.PI/2,Math.PI/2).scale(.16,.16,.26).translate(0,0,.18),'#ff5a3c'],...Array.from({length:6},(_,i)=>[new THREE.ConeGeometry(.032,.13,4).translate((i-2.5)*.05,.05,.41-Math.abs(i-2.5)*.03),'#fff'])])}})();
function poisson(g3,L,amp,zg,yg,ech,he){const g=new THREE.Group(),c=new THREE.Group();g.add(c);W.add(g);const m=matPoisson(L,amp),o=mesh(g3.corps,m,0,0,0,c),b=mesh(g3.gueule,POISM,0,yg,zg,c);c.rotation.order='YXZ';g.scale.setScalar(ech);return {poisson:true,g,c,m,b,ech,cap:0,pique:0,ph:rnd()*6,vivant:true,mort:0,ko:0,monde:M0,etoiles:etoiles(g,he)}}
const POISM=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.55,flatShading:true,side:THREE.DoubleSide});
// tourne la tête et avance dans l'eau, sans rentrer dans le sable ni dans les bords
function nageVers(k,x,y,z,vit,dt,vir){const g=k.g.position,dx=x-g.x,dy=y-g.y,dz=z-g.z,h=Math.hypot(dx,dz);k.cap+=angle(Math.atan2(dx,dz)-k.cap)*Math.min(1,dt*vir);k.pique+=(Math.atan2(dy,h)-k.pique)*Math.min(1,dt*vir);const c=Math.cos(k.pique);g.x+=Math.sin(k.cap)*c*vit*dt;g.z+=Math.cos(k.cap)*c*vit*dt;g.y+=Math.sin(k.pique)*vit*dt;borneMer(k)}
function borneMer(k){if(k.monde!==ocean)return;const g=k.g.position,r=k.requin?1:.45;ocean.borne(g,-r);for(const s of ocean.solides)if(s.t==='d'){const x=g.x-s.x,z=g.z-s.z,l=Math.hypot(x,z),m=s.r+r*.9;if(l<m&&l>.01&&g.y>s.bas-r&&g.y<s.y+r*.6){g.x=s.x+x/l*m;g.z=s.z+z/l*m}}g.y=clamp(g.y,hauteurMer(g.x,g.z)+r,SURFACE-1.5)}
function poseP(k,vit,dt,ouv){k.ph+=dt*(3+vit*(k.requin?1.5:3.2));k.m.u.ph.value=k.ph;k.ouv=(k.ouv||0)+(ouv-(k.ouv||0))*Math.min(1,dt*12);k.b.rotation.x=k.ouv;k.g.rotation.y=k.cap;k.c.rotation.x=-k.pique;k.c.rotation.z=0}
function koP(k,dt){const u=parTerre(k,dt);k.c.rotation.z=Math.PI*u;k.c.rotation.x=Math.sin(horloge*2+k.ph)*.1;k.c.position.y=Math.sin(horloge*1.7)*.12*u;k.m.u.ph.value+=dt*2;k.b.rotation.x=.35*u}
const loinDe=(k,p)=>{const g=k.g.position;return Math.hypot(p.x-g.x,p.y+.85-g.y,p.z-g.z)};
function requin(z,dx,y,r){const k=Object.assign(poisson(REQUIN,2.2,.42,.45,-.3,1.3,1.25),{requin:true,n:{p:V(chenal(z)+dx,y,z),r}});const cri=new THREE.Group();cri.position.y=1.7;g3cri(cri);k.g.add(cri);k.cri=cri;k.f=z;
 k.reset=()=>{k.et='ronde';k.t=0;k.ko=k.mort=0;k.a=k.f;k.g.position.set(k.n.p.x+Math.cos(k.a)*r,y,z+Math.sin(k.a)*r);k.g.visible=k.vivant=true;k.g.scale.setScalar(k.ech);k.c.rotation.set(0,0,0);k.c.position.set(0,0,0);k.cap=0;k.pique=0;cri.visible=false};k.reset();crocos.push(k);return k}
function g3cri(cri){cri.visible=false;mesh(new THREE.ConeGeometry(.11,.42,6).rotateX(Math.PI),M.rouge,0,.12,0,cri);mesh(new THREE.SphereGeometry(.09,8,6),M.rouge,0,-.24,0,cri)}
function majRequin(k,dt){if(k.mort)return meurt(k,dt);if(!k.vivant)return;if(k.ko>0){k.cri.visible=false;k.et='repos';k.t=0;return koP(k,dt)}k.etoiles.visible=false;k.c.position.y=0;const g=k.g.position,p=pipo.p,d=loinDe(k,p),chez=etat==='jeu'&&!triomphe&&Math.hypot(p.x-k.n.p.x,p.z-k.n.p.z)<k.n.r+8;k.t+=dt;let v=3,ouv=.08;
 if(k.et==='ronde'){k.a+=dt*3/k.n.r;nageVers(k,k.n.p.x+Math.cos(k.a)*k.n.r,k.n.p.y+Math.sin(k.a*2)*1.1,k.n.p.z+Math.sin(k.a)*k.n.r,v,dt,3);if(chez&&d<11&&k.t>.8){k.et='vise';k.t=0;S.requin();if(!vusMots.has('requin')){vusMots.add('requin');mot('Un requin ! Écarte-toi quand il fonce',3.5)}}}
 else if(k.et==='vise'){v=.6;ouv=.75*Math.min(1,k.t/.4);nageVers(k,p.x,p.y+.85,p.z,v,dt,8);if(k.t>.95){k.et='fonce';k.t=0;k.long=Math.min(1.25,(d+3)/11.5);k.dir=V(p.x-g.x,p.y+.85-g.y,p.z-g.z).normalize();bouffee(g,'#d9fffb',12,4)}}
 else if(k.et==='fonce'){v=11.5;ouv=.85;const b=k.dir;nageVers(k,g.x+b.x*9,g.y+b.y*9,g.z+b.z*9,v,dt,14);const s=hauteurMer(g.x,g.z)+1.05;if(k.t>k.long||(g.y<=s&&b.y<-.5)){k.et='repos';k.t=0}}
 else{v=2.2;k.a=Math.atan2(g.z-k.n.p.z,g.x-k.n.p.x);nageVers(k,k.n.p.x+Math.cos(k.a+.8)*k.n.r,k.n.p.y,k.n.p.z+Math.sin(k.a+.8)*k.n.r,v,dt,2.2);if(k.t>2){k.et='ronde';k.t=0}}
 k.cri.visible=k.et==='vise';poseP(k,v,dt,ouv);
 // le museau est devant : on touche avec la tête
 const nx=g.x+Math.sin(k.cap)*1.1,nz=g.z+Math.cos(k.cap)*1.1;if(etat==='jeu'&&Math.hypot(p.x-nx,p.y+.85-g.y,p.z-nz)<(k.et==='fonce'?1.45:1)){aie(p.x-g.x||.1,p.z-g.z);if(k.et==='fonce'){k.et='repos';k.t=0}}}
// ───────────── Piranhas : petits, rapides, toujours en bande ─────────────
function banc(z,dx,y,n){const B={fuite:0};for(let i=0;i<n;i++){const k=Object.assign(poisson(PIRANHA,.8,.13,.13,-.14,1.35,.75),{piranha:true,B,i,n:{p:V(chenal(z)+dx,y,z),r:4}});k.reset=()=>{B.fuite=0;k.ko=k.mort=0;k.a=i/n*TAU;k.g.position.set(k.n.p.x+Math.cos(k.a)*1.8,y+Math.sin(i*2.4)*.7,z+Math.sin(k.a)*1.8);k.g.visible=k.vivant=true;k.g.scale.setScalar(k.ech);k.c.rotation.set(0,0,0);k.c.position.set(0,0,0);k.cap=k.a;k.pique=0};k.reset();crocos.push(k)}}
function majPiranha(k,dt){if(k.i===0)k.B.fuite=Math.max(0,k.B.fuite-dt);if(k.mort)return meurt(k,dt);if(!k.vivant)return;if(k.ko>0)return koP(k,dt);k.etoiles.visible=false;k.c.position.y=0;const g=k.g.position,p=pipo.p,d=loinDe(k,p),chez=etat==='jeu'&&!triomphe&&Math.hypot(p.x-k.n.p.x,p.z-k.n.p.z)<k.n.r+7,h=horloge*1.5+k.i*2.4;let v=2.2,ouv=.15;
 if(k.B.fuite>0){v=6;nageVers(k,k.n.p.x+Math.cos(h)*3,k.n.p.y+Math.sin(k.i*2)*1.4,k.n.p.z+Math.sin(h)*3,v,dt,5)}
 else if(chez&&d<8.5){if(!k.vu){k.vu=true;if(k.i%3===0)S.piranha()}v=d<2?4.4:3.9;ouv=.3+.3*Math.sin(horloge*22+k.i*2);nageVers(k,p.x+Math.sin(h)*.7,p.y+.85+Math.cos(h*1.2)*.5,p.z+Math.cos(h)*.7,v,dt,5.5)}
 else{k.vu=false;nageVers(k,k.n.p.x+Math.cos(h*.7)*2.6,k.n.p.y+Math.sin(h*.9)*.9,k.n.p.z+Math.sin(h*.7)*2.6,v,dt,4)}
 // ils ne se rentrent pas dedans
 for(const o of crocos)if(o!==k&&o.B===k.B&&o.vivant){const q=o.g.position,x=g.x-q.x,y=g.y-q.y,z=g.z-q.z,l=Math.hypot(x,y,z);if(l<.95&&l>.001){const f=(.95-l)*dt*4/l;g.x+=x*f;g.y+=y*f;g.z+=z*f}}
 poseP(k,v,dt,ouv);if(etat==='jeu'&&k.B.fuite<=0&&d<.85){aie(p.x-g.x||.1,p.z-g.z);if(pipo.inv>1.7)k.B.fuite=2.4}}
banc(31,0,4,4);banc(47,-3,3.5,3);requin(74,0,5.5,5);requin(110,0,7.5,7);banc(103,0,5.4,3);banc(128,1,5,4);banc(141,-1,4.5,4);requin(158,3,5,5);requin(170,-2,6.5,6);
for(const [z,dx,am,v] of [[20,0,4,1.1],[52,0,4,1.2],[118,0,4.5,1.2],[178,0,5,1.3]]){const c=chenal(z)+dx;crabe(0,0,am,v,{x:c,z,f:z})}

// ───────────── Pipo nage : le corps s'allonge, les bras font le crawl et les jambes battent ─────────────
const _qa=new THREE.Quaternion(),_qb=new THREE.Quaternion(),_ax=new THREE.Vector3(),LAT=V(1,0,0),AVANT=V(0,0,1);let osN=null,brasse=0;
const osBase=new Map(); // la pose d'origine revient avant chaque image, sinon les mouvements s'ajoutent
function rendOs(){for(const [o,q] of osBase)o.quaternion.copy(q);osBase.clear()}
function tourneOs(o,axe,a){if(!osBase.has(o))osBase.set(o,o.quaternion.clone());o.parent.getWorldQuaternion(_qa).invert();pipo.g.getWorldQuaternion(_qb);_ax.copy(axe).applyQuaternion(_qb).applyQuaternion(_qa);o.quaternion.premultiply(_qb.setFromAxisAngle(_ax,a))}
function osPipo(){return osN??=Object.fromEntries(['thigh','shin','foot','upper_arm','forearm'].flatMap(n=>['L','R'].map(k=>[n+k,pipo.g.getObjectByName(n+k)||pipo.g.getObjectByName(n+'.'+k)])).concat([['head',pipo.g.getObjectByName('head')]]))}
function poseNage(dt){const E=M0.eau&&etat!=='titre'&&!estDragon()&&pret,libre=E&&etat!=='fin'&&!(pipo.kame>=0||pipo.poing>=0||pipo.glace>0)&&!triomphe,vh=Math.hypot(pipo.v.x,pipo.v.z),v=Math.hypot(vh,pipo.v.y*.7),cible=libre?clamp((vh-.6)/2.6,0,1):0;pipo.nage=(pipo.nage||0)+(cible-(pipo.nage||0))*Math.min(1,dt*7);if(!E){pipo.nage=0;pipo.g.rotation.x=0;return}
 const u=pipo.nage,pi=clamp(Math.atan2(pipo.v.y,Math.max(2,vh)),-.7,.7),t=(1.38-pi)*u,H=.9;pipo.g.rotation.order='YXZ';pipo.g.rotation.x=t;const c=Math.cos(pipo.cap),s=Math.sin(pipo.cap),dy=H-Math.cos(t)*H,dz=-Math.sin(t)*H;pipo.g.position.y+=dy+Math.sin(horloge*2.2)*.06;pipo.g.position.x+=s*dz;pipo.g.position.z+=c*dz;
 if(!libre&&u<.02)return;osPipo();
 pipo.g.updateMatrixWorld(true);brasse+=dt*(2.2+v*1.05);const b=brasse,w=libre?1:0;
 for(const [k,sg] of [['L',1],['R',-1]]){const f=Math.sin(b*2+(sg>0?0:Math.PI));tourneOs(osN['thigh'+k],LAT,(f*.42*(.45+.55*u)-.12*(1-u))*w);osN['thigh'+k].updateMatrixWorld(true);tourneOs(osN['shin'+k],LAT,(.28+.28*Math.sin(b*2+(sg>0?0:Math.PI)-1.1))*w);osN['shin'+k].updateMatrixWorld(true);tourneOs(osN['foot'+k],LAT,.75*u*w);
  // bras : a=0 le long du corps, a=-PI tendu devant la tête
  const ph=(b*.62+(sg>0?0:Math.PI))%TAU,a=-Math.PI+ph,rec=Math.max(0,Math.sin(ph-Math.PI)),o=osN['upper_arm'+k];tourneOs(o,LAT,a*u*w);o.updateMatrixWorld(true);tourneOs(o,AVANT,sg*((.95*rec+.12)*u+(.75+.3*Math.sin(b*.9))*(1-u))*w);o.updateMatrixWorld(true);tourneOs(osN['forearm'+k],LAT,(-.25-.75*rec)*u*w-.25*(1-u)*w)}
 tourneOs(osN.head,LAT,-.75*u*w)}

// ═════════════ NIVEAU 5 : LE CIEL ═════════════
// Des îles qui flottent, de plus en plus haut, jusqu'au palais des nuages. x, y, z = le milieu de l'île, r = sa taille.
const CHEMIN_CIEL=[
 {x:0,  y:6,   z:0,  r:7,  drapeau:true, mot:['Saute de nuage en nuage jusqu’au palais !','Saute de nuage en nuage jusqu’au palais !']},
 {x:3,  y:8,   z:22, r:4.8,gobelins:2, mot:['Passe sur l’arc-en-ciel !','Passe sur l’arc-en-ciel !']},
 {x:-4, y:10,  z:50, r:6.5,crocos:1, drapeau:true, mot:['Les nuages roses te font rebondir très haut','Les nuages roses te font rebondir très haut']},
 {x:2,  y:19,  z:79, r:5.2,mot:['Attends le nuage qui bouge, puis saute dessus','Attends le nuage qui bouge, puis saute dessus']},
 {x:0,  y:20.5,z:106,r:6.2,gobelins:2, drapeau:true, mot:['Saute dans le vent : il te fait monter !','Saute dans le vent : il te fait monter !']},
 {x:4,  y:28,  z:125,r:5.6,mot:['Un nuage d’orage ! Sors du rond rouge','Un nuage d’orage ! Sors du rond rouge']},
 {x:-3, y:31,  z:162,r:6.2,gobelins:1, crocos:1, drapeau:true, mot:['Encore un effort, le palais est tout près !','Encore un effort, le palais est tout près !']},
 {x:0,  y:36,  z:195,r:11, mot:['Voilà le palais des nuages !','Voilà le palais des nuages !']},
];
const entreIles=(z,k)=>{const C=CHEMIN_CIEL;if(z<=C[0].z)return C[0][k];for(let i=1;i<C.length;i++)if(z<C[i].z)return lerp(C[i-1][k],C[i][k],lisse(C[i-1].z,C[i].z,z));return C.at(-1)[k]};
const nuees=ouvre('nuees',CHEMIN_CIEL,{brume:'#b9dcf8',fog:[50,210],sol:'#a9c4ea',ciel:[[.80,.90,1],[.72,.87,1],[.30,.62,.95],[.07,.30,.75]],biais:0,objets:['plume d’or','plumes d’or'],poussiere:'#ffffff',rayons:[],vents:[],
 geo:(()=>{const s=new THREE.Shape();s.moveTo(0,-.55);s.quadraticCurveTo(.42,-.1,.12,.55);s.quadraticCurveTo(-.34,.2,0,-.55);return new THREE.ExtrudeGeometry(s,{depth:.07,bevelEnabled:true,bevelSize:.03,bevelThickness:.03,bevelSegments:1}).translate(0,0,-.035)})(),
 matiere:new THREE.MeshStandardMaterial({color:'#ffd23c',emissive:'#c07a00',emissiveIntensity:.55,metalness:.3,roughness:.3,flatShading:true}),
 dir:p=>Math.atan2(entreIles(p.z+7,'x')-entreIles(p.z-2,'x'),9),vide:p=>entreIles(p.z,'y')-9.5,haut:p=>entreIles(p.z,'y')+13,
 borne:(o,m=.5)=>{o.z=clamp(o.z,-7-m*3,207+m);const c=entreIles(o.z,'x');o.x=clamp(o.x,c-15-m,c+15+m)}});
{
 const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),eu=new THREE.Euler(),co=new THREE.Color();
 const C={herbe:mat('#6fc24f'),herbe2:mat('#4fa544'),terre:mat('#a9714f'),terre2:mat('#8b5a4a'),nuage:new THREE.MeshStandardMaterial({color:'#ffffff',emissive:'#8fb4e8',emissiveIntensity:.32,roughness:1,flatShading:true}),rose:new THREE.MeshStandardMaterial({color:'#ffb3d4',emissive:'#ff6fae',emissiveIntensity:.35,roughness:1,flatShading:true}),dore:new THREE.MeshStandardMaterial({color:'#ffe08a',emissive:'#e09a20',emissiveIntensity:.35,roughness:1,flatShading:true}),cerise:mat('#ff9cc4'),cerise2:mat('#ffc4dc'),or:new THREE.MeshStandardMaterial({color:'#ffc93a',emissive:'#a86a00',emissiveIntensity:.45,metalness:.3,roughness:.35,flatShading:true}),toit:mat('#1f8fa8'),mur:mat('#fff6e4'),fleur:mat('#fff')};
 const inst=(g,m,n,ombre=true)=>{const o=new THREE.InstancedMesh(g,m,n);o.castShadow=ombre;o.receiveShadow=true;o.frustumCulled=false;W.add(o);return o};
 // la roche sous une île : un gros cône tout cabossé
 const roc=(r,h)=>{const g=new THREE.CylinderGeometry(r*.97,r*.12,h,11,5),A=g.attributes.position;for(let i=0;i<A.count;i++){const x=A.getX(i),y=A.getY(i),z=A.getZ(i),u=.5-y/h,l=Math.hypot(x,z);if(l<.01||u<.02)continue;const a=Math.atan2(z,x),k=(1-.45*u*u)*(.86+.17*Math.sin(a*3+u*7+r)+.1*Math.sin(a*5-u*11));A.setXYZ(i,x*k*1.12,y+Math.sin(a*4+r)*.3*u,z*k*1.12)}g.computeVertexNormals();return g};
 const cerisier=(x,y,z,s=1,dur=true,p=W)=>{const g=new THREE.Group();g.position.set(x,y,z);g.scale.setScalar(s);p.add(g);const t=mesh(new THREE.CylinderGeometry(.14,.3,2.4,6),M.bois,0,1.2,0,g);t.rotation.z=.1;for(const [a,b,c,r] of [[-.1,3,0,1.15],[.85,2.6,.3,.8],[-.95,2.65,-.3,.82],[.1,2.7,-.85,.7],[0,2.6,.9,.65]])mesh(new THREE.IcosahedronGeometry(r,1).scale(1.1,.8,1.1),r>.9?C.cerise:C.cerise2,a,b,c,g);if(dur)solides.push({t:'d',x,z,y:y+2.2,r:.32,bas:y-1})};
 const ile=(x,y,z,r,p=W)=>{mesh(new THREE.CylinderGeometry(r,r*.98,.7,22),C.herbe,x,y-.35,z,p);mesh(new THREE.CylinderGeometry(r*1.015,r*.9,.55,22),C.herbe2,x,y-.62,z,p);const h=r*1.25+1;mesh(roc(r,h),C.terre,x,y-.75-h/2,z,p);mesh(roc(r*.5,h*.6),C.terre2,x+r*.45,y-1-h*.35,z-r*.2,p)};
 CHEMIN_CIEL.forEach((n,i)=>{n.a=0;n.p=V(n.x,n.y,n.z);const s={t:'d',x:n.x,y:n.y,z:n.z,r:n.r,bas:n.y-2.2,ile:i};solides.push(s);ile(n.x,n.y,n.z,n.r);if(i)CHEMIN_CIEL[i-1].vers=Math.atan2(n.x-CHEMIN_CIEL[i-1].x,n.z-CHEMIN_CIEL[i-1].z);
  if(n.drapeau){const g=new THREE.Group();g.position.set(n.x+n.r*.62,n.y,n.z-n.r*.25);g.rotation.y=Math.PI;mesh(new THREE.CylinderGeometry(.07,.09,3.4,6),M.bois,0,1.7,0,g);drapeaux[i]=mesh(box(1.1,1.7,.06),M.creme.clone(),.62,2.4,0,g);mesh(new THREE.CylinderGeometry(.3,.3,.09,18).rotateX(Math.PI/2),M.lampe,.62,2.5,0,g);W.add(g)}
  if(i<7)for(const [a,k,e] of [[3.3-(i%3)*.25,.8,1],[.5,.84,.75]])if(i%2||a>1)cerisier(n.x+Math.cos(a)*n.r*k,n.y,n.z+Math.sin(a)*n.r*k,e);
  const nb=n.r>6?3:2;if(i<7)for(let j=0;j<nb;j++){const a=j/nb*TAU+1.6+i;cristal(n.x+Math.cos(a)*n.r*.52,n.y,n.z+Math.sin(a)*n.r*.52)}
  for(let j=0;j<(n.crocos||0);j++)crocos.push(croco(n,j));for(let j=0;j<(n.gobelins||0);j++)crocos.push(gobelin(n,j+(n.crocos||0)))});
 // herbes et fleurs
 {const N=190,o=inst(new THREE.ConeGeometry(.07,.42,4).translate(0,.2,0),C.fleur,N,false),f=inst(new THREE.IcosahedronGeometry(.12,0),C.fleur,N,false);for(let i=0;i<N;i++){const n=CHEMIN_CIEL[i%8],a=rnd()*TAU,r=n.r*(.45+.52*Math.sqrt(rnd())),x=n.x+Math.cos(a)*r,z=n.z+Math.sin(a)*r;q.setFromEuler(eu.set(rnd()*.4,rnd()*6,rnd()*.4));o.setMatrixAt(i,m4.compose(V(x,n.y-.02,z),q,V(1,1+rnd(),1)));o.setColorAt(i,co.set(i%2?'#4fa544':'#8bd35c'));f.setMatrixAt(i,m4.compose(V(x+.25,n.y+.16+rnd()*.15,z),q,V(1,.7,1)));f.setColorAt(i,co.set(['#ffffff','#ffd23c','#ff7fb0','#8f7bff'][i%4]))}}
 // un nuage sur lequel on peut marcher
 const nuage=(r,m)=>{const g=new THREE.Group();mesh(new THREE.CylinderGeometry(r*.93,r*.8,.36,14),m,0,-.18,0,g);const n=8;for(let i=0;i<n;i++){const a=i/n*TAU,s=r*(.36+.1*Math.sin(i*2.7));mesh(new THREE.IcosahedronGeometry(s,1).scale(1.15,.72,1.15),m,Math.cos(a)*r*.74,-.4+.05*Math.sin(i*3),Math.sin(a)*r*.74,g)}mesh(new THREE.IcosahedronGeometry(r*.62,1).scale(1.2,.6,1.2),m,0,-.55,0,g);W.add(g);return g};
 const pas1=(x,y,z,r)=>{nuage(r,C.nuage).position.set(x,y,z);solides.push({t:'d',x,y,z,r,bas:y-1})};
 const bond=(x,y,z,r)=>{const g=nuage(r,C.rose);g.position.set(x,y,z);solides.push({t:'d',x,y,z,r,bas:y-1,rebond:true,ch:g,u:0,ciel:true});cristal(x,y+3,z)};
 const bouge=(a,b,r,f)=>{const o=nuage(r,C.dore),s={t:'d',x:a.x,y:a.y,z:a.z,r,bas:null,o,a,b,f,dx:0,dy:0,dz:0,mobile:true};solides.push(s);mobiles.push(s);cristal((a.x+b.x)/2,(a.y+b.y)/2+1,(a.z+b.z)/2)};
 pas1(-.8,6.6,10.6,2);pas1(1.6,7.3,15.6,1.8);cristal(-.8,6.6,10.6);
 bond(-3,10.4,60.2,1.9);bond(0,13,66.6,1.9);bond(2.4,15.8,72.4,1.8);
 bouge(V(2.5,19.2,87.2),V(-3,19.6,92.4),2,0);bouge(V(-4,20,96.8),V(4,20.4,97),1.9,1.4);
 bond(-2,31.4,172.2,2);bond(1,34,179,1.9);
 // ponts arc-en-ciel
 const couleurs=['#ff4a55','#ff9a2e','#ffe14a','#4fd06a','#3fa7ff','#9a6bff'];
 const arc=(A,B,h)=>{const N=16,dx=B.x-A.x,dz=B.z-A.z,l=Math.hypot(dx,dz),ry=Math.atan2(dx,dz),c=Math.cos(ry),s=Math.sin(ry),Y=u=>lerp(A.y,B.y,u)+Math.sin(u*Math.PI)*h,w=3;
  couleurs.forEach((k,j)=>{const P=[],I=[],x0=(j/6-.5)*w,x1=x0+w/6;for(let i=0;i<=40;i++){const u=i/40,x=A.x+dx*u,z=A.z+dz*u,y=Y(u)+.02;for(const [e,d] of [[x0,0],[x1,0],[x1,-.28],[x0,-.28]])P.push(x+c*e,y+d,z-s*e);if(i<40)for(let f=0;f<4;f++){const a=i*4+f,b=i*4+(f+1)%4;I.push(a,a+4,b,b,a+4,b+4)}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setIndex(I);const o=mesh(g.toNonIndexed(),new THREE.MeshStandardMaterial({color:k,emissive:k,emissiveIntensity:.38,roughness:.45,side:THREE.DoubleSide,flatShading:true}));o.geometry.computeVertexNormals();o.castShadow=j===2});
  for(let i=0;i<N;i++){const u=(i+.5)/N,y0=Y(i/N),y1=Y((i+1)/N);solides.push({t:'b',x:A.x+dx*u,z:A.z+dz*u,w,l:l/N+.24,g:l/N,c,s,y0,y1,y:Math.max(y0,y1),bas:Math.min(y0,y1)-.5})}
  for(let i=1;i<5;i++)cristal(A.x+dx*i/5,Y(i/5),A.z+dz*i/5);for(const E of [A,B])for(let i=0;i<5;i++)mesh(new THREE.IcosahedronGeometry(.75+.2*Math.sin(i*3),1).scale(1.1,.7,1.1),C.nuage,E.x+c*(i-2)*.95,E.y-.75,E.z-s*(i-2)*.95)};
 const bord=(i,j)=>{const a=CHEMIN_CIEL[i],b=CHEMIN_CIEL[j],d=b.p.clone().sub(a.p).setY(0).normalize();return [V(a.x+d.x*(a.r-.5),a.y,a.z+d.z*(a.r-.5)),V(b.x-d.x*(b.r-.5),b.y,b.z-d.z*(b.r-.5))]};
 arc(...bord(1,2),1.6);arc(...bord(5,6),2.6);
 // colonne de vent
 const mv=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,uniforms:{t:temps},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float t;varying vec2 u;void main(){float a=u.x*6.2832;float s=smoothstep(.55,1.,sin(a*2.+u.y*16.-t*9.))+.6*smoothstep(.7,1.,sin(a*3.-u.y*11.+t*1.5-u.y*9.-t*8.));gl_FragColor=vec4(.95,1.,1.,s*.55*smoothstep(0.,.12,u.y)*(1.-smoothstep(.8,1.,u.y)));}'});
 for(const [x,z,r,y0,y1] of [[1.6,115.4,2.6,11,30.5]]){for(const k of [1,.62]){const o=new THREE.Mesh(new THREE.CylinderGeometry(r*k,r*k*.75,y1-y0+2,22,1,true),mv);o.position.set(x,(y0+y1)/2+1,z);W.add(o)}nuees.vents.push({x,z,r,y0,y1});for(let y=22;y<30;y+=2.5)cristal(x,y-.9,z)}
 // le palais des nuages
 {const n=CHEMIN_CIEL[7],g=new THREE.Group();g.position.set(n.x,n.y,n.z+6.2);W.add(g);let y=0;for(const [w,h] of [[6.4,2.6],[4.8,2.2],[3.3,1.9]]){mesh(box(w,h,w*.8),C.mur,0,y+h/2,0,g);for(const a of [-1,1])for(const b of [-1,-.34,.34,1])mesh(box(.24,h,.24),M.rouge,b*w/2,y+h/2,a*w*.4,g);for(const a of [-.33,.33])mesh(box(w*.14,h*.42,.1),M.lampe,a*w,y+h*.55,-w*.4-.03,g);y+=h;const t=mesh(new THREE.CylinderGeometry(w*.42,w*.98,1.05,4,1).rotateY(Math.PI/4),C.toit,0,y+.4,0,g);t.scale.z=.86;for(const a of [-1,1])for(const b of [-1,1]){const c2=mesh(new THREE.ConeGeometry(.16,.75,5),C.or,a*w*.68,y+.18,b*w*.585,g);c2.rotation.set(b*.7,0,-a*.7)}y+=.8}mesh(new THREE.ConeGeometry(.24,1.6,8),C.or,0,y+.9,0,g);mesh(new THREE.SphereGeometry(.34,10,8),C.or,0,y+.3,0,g);solides.push({t:'b',x:n.x,z:n.z+6.2,w:6.6,l:5.4,c:1,s:0,y0:n.y+7,y1:n.y+7,bas:-9});
  const P=new THREE.Group();P.position.set(n.x,n.y,n.z+.6);W.add(P);for(const s of [-1,1]){mesh(new THREE.CylinderGeometry(.3,.38,4.7,10),M.rouge,s*2.2,2.35,0,P);mesh(new THREE.CylinderGeometry(.46,.52,.6,10),C.or,s*2.2,.3,0,P);solides.push({t:'d',x:n.x+s*2.2,z:n.z+.6,y:n.y+4.6,r:.42,bas:-9})}mesh(box(6.4,.4,.6),M.rouge,0,4.8,0,P);mesh(box(7.2,.3,.85),C.or,0,5.15,0,P);mesh(box(4.7,.3,.35),M.rouge,0,3.95,0,P);const lu=new THREE.Mesh(lueur.geometry,lueur.material);lu.position.y=1.95;P.add(lu);
  nuees.fin=V(n.x,n.y+2,n.z+.6);nuees.arrive=p=>Math.abs(p.x-n.x)<1.8&&Math.abs(p.z-n.z-.6)<.7&&p.y>n.y-.5&&p.y<n.y+4;for(const [a,e] of [[.55,1.1],[2.6,1.1],[3.5,.9],[5.9,.9]])cerisier(n.x+Math.cos(a)*8.6,n.y,n.z+Math.sin(a)*8.6,e);for(const s of [-1,1])for(const z of [-7,-2.5]){const l=lanterne(n.x+s*3,n.y,n.z+z);l.rotation.y=s<0?0:Math.PI}
  for(let i=0;i<20;i++){const a=i/20*TAU,s=1.7+.8*Math.sin(i*2.3);mesh(new THREE.IcosahedronGeometry(s,1).scale(1.2,.65,1.2),C.nuage,n.x+Math.cos(a)*(n.r+.9),n.y-2,n.z+Math.sin(a)*(n.r+.9))}for(const [x,z] of [[0,-8],[-3.4,-5],[3.4,-5],[0,-3.5]])cristal(n.x+x,n.y,n.z+z)}
 // moulin à vent sur l'île du milieu
 const helice=new THREE.Group();{const n=CHEMIN_CIEL[4],g=new THREE.Group();g.position.set(n.x-4,n.y,n.z+1.8);g.rotation.y=2.6;W.add(g);mesh(new THREE.CylinderGeometry(.75,1.15,3.6,8),C.mur,0,1.8,0,g);mesh(new THREE.ConeGeometry(1.1,1.2,8),M.toit,0,4.2,0,g);mesh(box(.6,1.2,.1),M.bois,0,.6,1.12,g);helice.position.set(0,3.3,1.05);g.add(helice);mesh(new THREE.SphereGeometry(.18,8,6),C.or,0,0,.05,helice);for(let i=0;i<4;i++){const b=new THREE.Group();b.rotation.z=i*Math.PI/2;helice.add(b);mesh(box(.1,2.1,.06),M.bois,0,1.05,0,b);mesh(box(.62,1.5,.04),M.creme,.3,1.25,.03,b)}solides.push({t:'d',x:n.x-4,z:n.z+1.8,y:n.y+3.6,r:1.1,bas:-9})}
 // mer de nuages tout en bas
 {const nx=70,nz=110,P=[],I=[],c0=new THREE.Color('#f4f9ff'),c1=new THREE.Color('#6fa4ea'),c2=new THREE.Color('#ffdcec'),K=[];for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const z=-90+j*3.6,x=(i/nx-.5)*300,h=1.7*Math.sin(x*.11+Math.sin(z*.07)*2)*Math.sin(z*.13)+1.1*Math.sin(x*.31+z*.19)+.8*Math.sin(z*.43-x*.23);P.push(x,entreIles(z,'y')-14.5+h-Math.max(0,Math.abs(x)-60)*.02,z);co.copy(c1).lerp(c0,clamp(h*.27+.42,0,1)).lerp(c2,.16+.16*Math.sin(x*.03+z*.02));K.push(co.r,co.g,co.b)}for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const p=j*(nx+1)+i;I.push(p,p+nx+1,p+1,p+1,p+nx+1,p+nx+2)}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('color',new THREE.Float32BufferAttribute(K,3));g.setIndex(I);g.computeVertexNormals();W.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,emissive:'#7fb0f0',emissiveIntensity:.12})))}
 // gros nuages, îles et montgolfières au loin
 {const N=74,o=inst(new THREE.IcosahedronGeometry(1,2),C.nuage,N*6,false);for(let i=0;i<N;i++){const z=-50+rnd()*320,s=i%2?1:-1,x=entreIles(z,'x')+s*(24+rnd()*rnd()*95),y=entreIles(z,'y')-10+rnd()*24,k=1.8+rnd()*2.6+Math.abs(x)*.025;for(let j=0;j<6;j++){const e=k*(1-Math.abs(j-2.5)*.2)*(.8+rnd()*.4);o.setMatrixAt(i*6+j,m4.compose(V(x+(j-2.5)*k*.95,y+e*.35+rnd()*.5,z+(rnd()-.5)*k*1.4),q.identity(),V(e*1.2,e*.78,e*1.1)))}}}
 const loin=[];for(const [x,y,z,r] of [[-31,4,20,5],[34,9,44,6],[-36,22,76,7],[30,14,95,4.5],[-30,33,128,5.5],[37,30,150,7],[-40,42,182,6],[33,45,205,5],[0,40,262,13]]){const g=new THREE.Group();g.position.set(x,y,z);W.add(g);ile(0,0,0,r,g);cerisier(r*.3,0,-r*.2,1.5,false,g);cerisier(-r*.4,0,r*.2,1.1,false,g);if(r>5.5){const e=new THREE.Mesh(new THREE.PlaneGeometry(r*.4,15),plage.chute.material);e.position.set(-Math.sign(x||1)*r*.95,-7.4,0);e.rotation.y=-Math.sign(x||1)*Math.PI/2;g.add(e)}loin.push({g,y,f:z})}
 const ballons=[];for(const [x,y,z,a,b] of [[-17,15,34,'#ff5a5f','#fff0d6'],[19,25,70,'#2f9be8','#ffe14a'],[-20,31,112,'#7b5be0','#ffb3d4'],[21,38,143,'#2fb36b','#fff0d6'],[-19,44,176,'#ff8f2e','#ffe14a']]){const g=new THREE.Group();W.add(g);const L=[];for(let i=0;i<10;i++)L.push([new THREE.SphereGeometry(2.6,3,12,i*TAU/10,TAU/10).scale(1,1.12,1),i%2?a:b]);L.push([new THREE.CylinderGeometry(1.15,.55,1.5,10,1,true).translate(0,-2.95,0),a],[box(1.1,.8,1.1).translate(0,-5,0),'#8a5a34']);for(const s of [-1,1])for(const t of [-1,1])L.push([box(.05,1.5,.05).translate(s*.5,-4.1,t*.5),'#5a3420']);const o=mesh(soude(L),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.7,side:THREE.DoubleSide}),0,0,0,g);o.castShadow=false;ballons.push({g,x,y,z})}
 // grand arc-en-ciel et soleil
 couleurs.forEach((k,i)=>{const o=new THREE.Mesh(new THREE.TorusGeometry(78-i*1.7,.88,5,70,Math.PI),new THREE.MeshBasicMaterial({color:k,transparent:true,opacity:.34,depthWrite:false,fog:false}));o.position.set(20,20,265);W.add(o)});
 {const o=new THREE.Mesh(new THREE.PlaneGeometry(120,120),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;void main(){float r=length(u-.5)*2.;gl_FragColor=vec4(1.,.93,.7,(1.-smoothstep(.17,.2,r))*.95+pow(max(0.,1.-r),2.5)*.75);}'}));o.position.set(-95,120,300);o.lookAt(0,20,60);W.add(o)}
 // oiseaux blancs et pétales de cerisier
 const NO=26,VO=new THREE.BufferGeometry();VO.setAttribute('position',new THREE.Float32BufferAttribute([0,0,.28,1,0,-.1,0,0,-.18],3));VO.computeVertexNormals();const mo=new THREE.MeshBasicMaterial({color:'#ffffff',side:THREE.DoubleSide}),oi=[inst(VO,mo,NO,false),inst(VO,mo,NO,false)];
 const NP=130,pp=new Float32Array(NP*3),pv=[];for(let i=0;i<NP;i++){pp[i*3]=(rnd()-.5)*46;pp[i*3+1]=rnd()*20-6;pp[i*3+2]=(rnd()-.5)*46;pv.push(rnd()*6)}const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(pp,3));const petales=new THREE.Points(pg,new THREE.PointsMaterial({color:'#ff9cc4',size:.17}));petales.frustumCulled=false;W.add(petales);
 let vent=0;
 nuees.anime=dt=>{const h=horloge,p=pipo.p;helice.rotation.z=h*.9;
  for(const l of loin)l.g.position.y=l.y+Math.sin(h*.35+l.f)*.7;for(const b of ballons){b.g.position.set(b.x+Math.sin(h*.13+b.z)*3,b.y+Math.sin(h*.4+b.z)*1.1,b.z+Math.cos(h*.1+b.z)*4);b.g.rotation.y=h*.12+b.z}
  for(let i=0;i<NO;i++){const f=Math.floor(i/9),s=h*.13+f*2.1,j=i%9,cx=Math.cos(s)*34,cz=100+f*8+Math.sin(s)*95,ang=Math.atan2(-Math.sin(s)*34,Math.cos(s)*95),e=(j%2?1:-1)*Math.ceil(j/2)*1.8,b=-Math.ceil(j/2)*1.6,x=cx+Math.cos(ang)*e+Math.sin(ang)*b,z=cz-Math.sin(ang)*e+Math.cos(ang)*b,y=entreIles(z,'y')+11+f*2,a=Math.sin(h*7+i)*.55;for(const k of [0,1]){q.setFromEuler(eu.set(0,ang,k?-a+Math.PI:a,'YXZ'));oi[k].setMatrixAt(i,m4.compose(V(x,y,z),q,V(1.3,1.3,1.3)))}}oi[0].instanceMatrix.needsUpdate=oi[1].instanceMatrix.needsUpdate=true;
  petales.position.copy(p);for(let i=0;i<NP;i++){pp[i*3]+=(1.3+Math.sin(h+pv[i])*.6)*dt;pp[i*3+1]-=(.55+.3*Math.sin(h*2+pv[i]))*dt;if(pp[i*3+1]<-6)pp[i*3+1]=14;if(pp[i*3]>23)pp[i*3]=-23}pg.attributes.position.needsUpdate=true;
  for(const s of solides)if(s.rebond){s.u=Math.max(0,s.u-dt*2.2);const w=1-Math.sin(s.u*Math.PI*3)*s.u*.4;s.ch.scale.set(2-w,w,2-w)}
  vent-=dt;if(etat==='jeu'&&!occupe)for(const c of nuees.vents)if(!pipo.sol&&!pipo.plonge&&Math.hypot(p.x-c.x,p.z-c.z)<c.r&&p.y>c.y0&&p.y<c.y1&&!estDragon()){pipo.v.y+=(9.5-pipo.v.y)*Math.min(1,dt*7)+GRAVITE*dt;pipo.sauts=1;pipo.salto=0;if(vent<0){vent=.5;S.vent();bouffee(p,'#ffffff',4,3)}}};
}

// ───────────── Aigle : il tourne au-dessus de l'île, puis il plonge sur Pipo ─────────────
const AIGLE=(()=>{const B='#7a4a2c',T='#ffffff',J2='#ffb21f';const aile=soude([[new THREE.ExtrudeGeometry((()=>{const s=new THREE.Shape();[[0,.34],[.7,.46],[1.35,.3],[1.95,.02],[1.72,-.12],[1.78,-.34],[1.42,-.28],[1.38,-.52],[1.05,-.4],[.92,-.6],[.6,-.44],[0,-.42]].forEach(([a,b],i)=>s[i?'lineTo':'moveTo'](a,b));return s})(),{depth:.07,bevelEnabled:false}).rotateX(Math.PI/2),'#8d5834'],[new THREE.ExtrudeGeometry((()=>{const s=new THREE.Shape();[[0,.3],[.7,.4],[1.2,.26],[.8,.02],[0,-.05]].forEach(([a,b],i)=>s[i?'lineTo':'moveTo'](a,b));return s})(),{depth:.12,bevelEnabled:false}).rotateX(Math.PI/2).translate(0,.025,0),'#5e3820']]);
 return {aile,corps:soude([[new THREE.IcosahedronGeometry(1,2).scale(.36,.36,.78),B],[new THREE.IcosahedronGeometry(.33,2).scale(1,.98,1.1).translate(0,.2,.76),T],[new THREE.ConeGeometry(.13,.4,6).rotateX(Math.PI/2+.25).translate(0,.13,1.2),J2],[new THREE.CylinderGeometry(.335,.335,.1,14,1,true).translate(0,.3,.75),'#1d1518'],[box(.08,.05,.34).rotateY(.4).translate(.14,.3,.33),'#1d1518'],[box(.08,.05,.3).rotateY(-.5).translate(-.13,.27,.35),'#1d1518'],
  [new THREE.ConeGeometry(.42,.85,5).rotateX(Math.PI/2).scale(1.15,.16,1).translate(0,.04,-1.02),T],...[-1,1].flatMap(s=>[[new THREE.SphereGeometry(.075,8,6).translate(s*.19,.22,1.02),'#ffe93b'],[new THREE.SphereGeometry(.036,6,5).translate(s*.205,.22,1.085),'#141018'],[box(.04,.045,.2).rotateX(.4).rotateY(s*-.4).translate(s*.2,.31,1.02),'#3a2010'],[box(.07,.26,.07).translate(s*.16,-.4,.1),J2],[box(.17,.06,.26).translate(s*.16,-.52,.16),J2]])]),
 gueule:soude([[new THREE.ConeGeometry(.09,.24,5).rotateX(Math.PI/2).translate(0,0,.12),'#e58f10']])}})();
function aigle(i,dx,dz,h,r){const n=CHEMIN_CIEL[i],k=Object.assign(poisson(AIGLE,1,0,1.02,.05,1.15,.95),{aigle:true,n:{p:V(n.x+dx,n.y+h,n.z+dz),r}});k.ailes=[1,-1].map(s=>{const o=new THREE.Group();o.position.set(s*.2,.1,.05);o.scale.x=s;k.c.add(o);const w=mesh(AIGLE.aile,POISM,0,0,0,o);return o});const cri=new THREE.Group();cri.position.y=1.35;g3cri(cri);k.g.add(cri);k.cri=cri;k.f=i*1.7+dx;
 k.reset=()=>{k.et='ronde';k.t=0;k.ko=k.mort=0;k.a=k.f;k.g.position.set(k.n.p.x+Math.cos(k.a)*r,k.n.p.y,k.n.p.z+Math.sin(k.a)*r);k.g.visible=k.vivant=true;k.g.scale.setScalar(k.ech);k.c.rotation.set(0,0,0);k.c.position.set(0,0,0);k.cap=k.pique=0;cri.visible=false};k.reset();crocos.push(k);return k}
function majAigle(k,dt){if(k.mort)return meurt(k,dt);if(!k.vivant)return;const bat=(f,a,b=0)=>{k.ba=(k.ba||0)+dt*f;k.ailes.forEach((o,i)=>o.rotation.z=(i?-1:1)*(b+Math.sin(k.ba)*a))};if(k.ko>0){k.cri.visible=false;k.et='repos';k.t=0;bat(3,.15,-.6);return koP(k,dt)}
 k.etoiles.visible=false;k.c.position.y=0;const g=k.g.position,p=pipo.p,d=loinDe(k,p),chez=etat==='jeu'&&!triomphe&&Math.hypot(p.x-k.n.p.x,p.z-k.n.p.z)<k.n.r+1;k.t+=dt;let v=4.6,ouv=0;
 if(k.et==='ronde'){k.a+=dt*4.6/k.n.r;nageVers(k,k.n.p.x+Math.cos(k.a)*k.n.r,k.n.p.y+Math.sin(k.a*2)*.6,k.n.p.z+Math.sin(k.a)*k.n.r,v,dt,4);bat(5,.4,.12);if(chez&&d<13&&k.t>1.4){k.et='vise';k.t=0;S.aigle();if(!vusMots.has('aigle')){vusMots.add('aigle');mot('Un aigle ! Écarte-toi quand il plonge',3.5)}}}
 else if(k.et==='vise'){v=.4;ouv=.5;nageVers(k,p.x,p.y+.85,p.z,v,dt,8);g.y+=dt*.8;bat(17,.7,.25);if(k.t>.95){k.et='fonce';k.t=0;k.long=Math.min(1.3,(d+2.5)/11.5);k.dir=V(p.x-g.x,p.y+.85-g.y,p.z-g.z).normalize()}}
 else if(k.et==='fonce'){v=11.5;ouv=.5;const b=k.dir;nageVers(k,g.x+b.x*9,g.y+b.y*9,g.z+b.z*9,v,dt,14);bat(2,.05,.75);if(k.t>k.long){k.et='repos';k.t=0}}
 else{v=5;k.a=Math.atan2(g.z-k.n.p.z,g.x-k.n.p.x);nageVers(k,k.n.p.x+Math.cos(k.a+.7)*k.n.r,k.n.p.y+1,k.n.p.z+Math.sin(k.a+.7)*k.n.r,v,dt,3);bat(9,.6,.15);if(k.t>2.2){k.et='ronde';k.t=0}}
 if(k.et!=='ronde'){const s=solSous(g.x,g.y+1.2,g.z);if(s&&g.y<s.h+.75)g.y=s.h+.75}
 k.cri.visible=k.et==='vise';poseP(k,v,dt,ouv);if(etat==='jeu'&&d<(k.et==='fonce'?1.35:.9)){aie(p.x-g.x||.1,p.z-g.z);if(k.et==='fonce'){k.et='repos';k.t=0}}}
// ───────────── Nuage d'orage : un rond rouge, puis l'éclair tombe dedans ─────────────
const ORAGE={corps:soude([...[[0,0,0,1],[-.95,-.12,0,.72],[.95,-.12,0,.72],[-.45,.5,-.05,.72],[.5,.42,-.05,.66],[0,-.2,-.5,.75],[-1.5,-.22,-.05,.42],[1.5,-.22,-.05,.42]].map(([x,y,z,r],i)=>[new THREE.IcosahedronGeometry(r,1).scale(1,.86,.86).translate(x,y,z),i%2?'#6a6f93':'#575b7c','#474a69',-.25]),...[-1,1].flatMap(s=>[[new THREE.SphereGeometry(.2,10,8).scale(1.1,.9,.6).translate(s*.36,.1,.78),'#ffe93b'],[new THREE.SphereGeometry(.085,8,6).translate(s*.34,.07,.9),'#141018'],[box(.44,.12,.14).rotateZ(s*.42).translate(s*.38,.31,.84),'#23233a']]),[new THREE.CylinderGeometry(1.02,1.04,.18,18,1,true).scale(1,1,.88).translate(0,.5,0),'#1d1518']]),gueule:soude([[box(.5,.09,.08),'#23233a'],...[-1,0,1].map(i=>[new THREE.ConeGeometry(.05,.12,3).rotateX(Math.PI).translate(i*.15,-.05,.03),'#ffffff'])])};
const ECLAIR=(()=>{const P=[[0,0],[.45,-.22],[-.2,-.36],[.35,-.6],[-.15,-.72],[.05,-1]],L=[];for(let i=1;i<P.length;i++){const [a,b]=P[i-1],[c,d]=P[i],l=Math.hypot(c-a,d-b);L.push([box(.16,l+.04,.16).rotateZ(Math.atan2(c-a,b-d)).translate((a+c)/2,(b+d)/2,0),'#fff']);}return soude(L)})();
function orage(i,dx,dz,r){const n=CHEMIN_CIEL[i],k=Object.assign(poisson(ORAGE,1,0,.86,-.27,1.05,1.5),{orage:true,n:{p:V(n.x+dx,n.y+4.5,n.z+dz),r}});const e=new THREE.Mesh(ECLAIR,new THREE.MeshBasicMaterial({color:'#fff36b',fog:false,toneMapped:false})),a=new THREE.Mesh(new THREE.CircleGeometry(1.55,30).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#ff2a2a',transparent:true,opacity:.4,depthWrite:false})),b=new THREE.Mesh(OG_ORAGE,new THREE.MeshBasicMaterial({color:'#ff2a2a',transparent:true,opacity:.95,depthWrite:false}));e.frustumCulled=false;e.visible=a.visible=b.visible=false;W.add(e,a,b);Object.assign(k,{e,ro:a,ro2:b,f:i});
 k.cache=()=>{e.visible=a.visible=b.visible=false};k.reset=()=>{k.et='suit';k.t=0;k.ko=k.mort=0;k.g.position.copy(k.n.p);k.g.visible=k.vivant=true;k.g.scale.setScalar(k.ech);k.c.rotation.set(0,0,0);k.c.position.set(0,0,0);k.cap=Math.PI;k.pique=0;k.cache()};k.reset();crocos.push(k);return k}
const OG_ORAGE=new THREE.RingGeometry(1.4,1.62,36).rotateX(-Math.PI/2);
function majOrage(k,dt){if(k.mort){k.cache();return meurt(k,dt)}if(!k.vivant)return;if(k.ko>0){k.cache();k.et='suit';k.t=0;return koP(k,dt)}k.etoiles.visible=false;k.t+=dt;const g=k.g.position,p=pipo.p,chez=etat==='jeu'&&!triomphe&&Math.hypot(p.x-k.n.p.x,p.z-k.n.p.z)<k.n.r+3&&Math.abs(p.y-k.n.p.y+4.5)<5;
 const av=nuees.dir(p),tx=chez?p.x+Math.sin(av)*1.7:k.n.p.x+Math.sin(horloge*.5+k.f)*k.n.r*.5,tz=chez?p.z+Math.cos(av)*1.7:k.n.p.z+Math.cos(horloge*.4)*k.n.r*.5,dx=tx-g.x,dz=tz-g.z,l=Math.hypot(dx,dz);k.c.position.y=Math.sin(horloge*2+k.f)*.15;k.g.visible=g.distanceTo(camera.position)>3.4;
 if(k.et==='suit'){if(l>.15){const v=Math.min(l*2,2.7)*dt/l;g.x+=dx*v;g.z+=dz*v}g.y+=(k.n.p.y-g.y)*Math.min(1,dt*2);if(chez&&l<3&&k.t>1.3){const s=solSous(p.x,p.y+.3,p.z);if(s&&p.y-s.h<3){k.et='charge';k.t=0;k.but=V(p.x,s.h+.08,p.z);k.ro.position.copy(k.but);k.ro2.position.copy(k.but).y+=.02;S.charge2();if(!vusMots.has('orage')){vusMots.add('orage');mot('Sors du rond rouge, l’éclair va tomber !',3.5)}}}}
 else if(k.et==='charge'){const u=Math.min(1,k.t/1.05);k.ro.visible=k.ro2.visible=true;k.ro.scale.setScalar(.15+.85*u);k.c.position.x=Math.sin(horloge*50)*.07*u;if(u>=1){k.et='tombe';k.t=0;k.e.visible=true;const y=g.y-.5;k.e.position.set((g.x+k.but.x)/2*0+k.but.x,y,k.but.z);k.e.scale.set(1.5,y-k.but.y,1.5);S.eclair();bouffee(k.but,'#fff36b',16,7);if(!calme)secousse=Math.max(secousse,.3);if(Math.hypot(p.x-k.but.x,p.z-k.but.z)<1.6&&Math.abs(p.y-k.but.y)<3)aie(p.x-k.but.x||.1,p.z-k.but.z)}}
 else{k.e.visible=k.t<.24&&Math.sin(k.t*60)>-.5;k.ro.visible=k.ro2.visible=false;k.c.position.x=0;if(k.t>1){k.et='suit';k.t=-.6}}
 k.cap+=angle(Math.atan2(p.x-g.x,p.z-g.z)-k.cap)*Math.min(1,dt*4);if(l<1&&chez)k.cap+=angle(Math.PI+nuees.dir(p)-k.cap)*Math.min(1,dt*4);k.g.rotation.y=k.cap;k.c.rotation.x=.25;k.c.rotation.z=0;k.b.scale.y=k.et==='charge'?2.2:1}
aigle(2,0,0,6,6);orage(3,0,0,5);aigle(4,1,0,6.2,6);orage(5,0,0,5.4);aigle(6,0,-10,6.5,7);aigle(6,0,3,7,6.5);orage(7,0,-5,5);

const MONDES={volcan,plage,jungle,ocean,nuees};
const SUITE={volcan:['Tu as passé la grande porte','La porte s’ouvre sur une île pleine de crabes…','plage','Niveau 2 : la plage'],plage:['Tu as trouvé le bateau','Le bateau remonte un grand fleuve, au milieu de la jungle…','jungle','Niveau 3 : l’Amazonie'],jungle:['Tu as passé la porte en or','Le fleuve d’Amazonie descend jusqu’à la mer…','ocean','Niveau 4 : sous la mer'],ocean:['Tu as trouvé le grand coquillage','Une grosse bulle emporte Pipo très haut…','nuees','Niveau 5 : le ciel'],nuees:['Tu es arrivé au palais des nuages','Crocdure, le chef des crocodiles, t’attend plus loin…','volcan','Retour au volcan']};
const ICONES={nuees:'<path d="M8 25C1 17 3 6 15 1c4 9 1 18-7 24Z" fill="#ffd23c"/><path d="M8 25C8 17 10 9 15 1" stroke="#a86a00" stroke-width="1.4" fill="none"/>',ocean:'<circle cx="10" cy="13" r="9" fill="#ffd9e6"/><circle cx="7" cy="10" r="3" fill="#fff"/>',volcan:'<path d="M10 0 20 10 10 26 0 10Z" fill="#23c4c0"/><path d="M10 0 14 10 10 26 6 10Z" fill="#b5fff4"/>',plage:'<path d="M10 2l2.9 6.5 7 .7-5.3 4.700 1.600 7L10 17.300 3.800 20.900l1.600-7L.1 9.200l7-.7Z" fill="#ff7db3"/>',jungle:'<path d="M5 5 14 3 19 11 16 20 6 22 1 13Z" fill="#ffc928"/><path d="M5 5 14 3 11 11Z" fill="#fff0a8"/>'};
function entre(m){M0=m;W=m.g;({ILES,solides,cristaux,crocos,mobiles,drapeaux}=m);for(const n in MONDES)MONDES[n].g.visible=MONDES[n]===m;BRUME.set(m.brume);scene.fog.color.copy(BRUME);ambiance.groundColor.set(m.sol);['a','b','c','d'].forEach((k,i)=>cielU[k].value.set(...m.ciel[i]));for(const o of ondes)scene.remove(o.o);ondes.length=0;secousse=0;$('icone').innerHTML=ICONES[m.nom];[scene.fog.near,scene.fog.far]=m.fog||[55,210]}
function choisit(nom){audio();entre(MONDES[nom]);nouvelle()}
function menu(){entre(volcan);place(0);montre('titre');$('jouer').focus()}
function nouvelle(){rangeEtoile();pipo.dragon=pipo.recharge=0;commandes();jauge();for(const f of fl)f.t=9;pipo.vies=VIES;pipo.drap=0;pipo.inv=0;pris=battus=chrono=0;cristaux.forEach(c=>{c.pris=false;c.o.visible=true});crocos.forEach(k=>{degele(k);k.reset()});pipo.glace=pipo.froid=0;vusMots.clear();drapeaux.forEach((f,i)=>f.material.color.set(i?'#fff0d6':'#ff7a1a'));place(0);vies();compte();montre('jeu')}
function montre(e){etat=e;if(e!=='jeu')souffle(false);$('titre').hidden=e!=='titre';$('pause').hidden=e!=='pause';$('fin').hidden=e!=='fin';$('choix').hidden=e!=='choix';$('hud').hidden=e==='titre'||e==='fin';$('touches').hidden=tactile||e!=='jeu';$('doigts').hidden=!tactile||e!=='jeu';lache();if(e!=='jeu')$('mot').classList.remove('on');if(e==='jeu')canvas.focus()}
// Le choix du niveau s'ouvre à tout moment : la partie attend derrière
let avantChoix='jeu';
function ouvreChoix(){if(etat==='choix'||etat==='titre')return;avantChoix=etat==='fin'?'fin':'jeu';document.querySelectorAll('#choix [data-n]').forEach(b=>{const ici=b.dataset.n===M0.nom;b.classList.toggle('ici',ici);if(ici)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')});$('retour').textContent=avantChoix==='fin'?'Retour':'Continuer la partie';montre('choix');document.querySelector('#choix .ici').focus()}
function fermeChoix(){montre(avantChoix)}
function pause(o){montre(o?'pause':'jeu');if(o)$('reprendre').focus()}
function audio(){try{ac??=new (window.AudioContext||window.webkitAudioContext)();ac.resume()}catch{}}
$('jouer').onclick=()=>choisit('volcan');$('jouer2').onclick=()=>choisit('plage');$('jouer3').onclick=()=>choisit('jungle');$('jouer4').onclick=()=>choisit('ocean');$('jouer5').onclick=()=>choisit('nuees');$('suite').onclick=()=>choisit(SUITE[M0.nom][2]);$('niveaux').onclick=$('niveauxB').onclick=$('niveaux2').onclick=ouvreChoix;$('retour').onclick=fermeChoix;document.querySelectorAll('#choix [data-n]').forEach(b=>b.onclick=()=>choisit(b.dataset.n));$('encore').onclick=nouvelle;$('recom').onclick=nouvelle;$('reprendre').onclick=()=>pause(false);$('pauseB').onclick=()=>pause(etat==='jeu');
$('son').onclick=()=>{sonOn=!sonOn;audio();$('son').textContent='Son : '+(sonOn?'oui':'non');$('son').setAttribute('aria-pressed',sonOn);if(etat==='jeu')canvas.focus()};
if(tactile){$('intro').after(Object.assign(document.createElement('p'),{textContent:'Le rond fait bouger Pipo. Touche Saut deux fois pour un salto, et Poing pour faire trembler la terre.'}));$('aide').hidden=true}

function viseHaut(){const k=pipo.vise,fr=pipo.kame/F;if(!M0.vide)return;if(pipo.kame<0||!k||!(k.aigle||k.orage)||estDragon()){pipo.g.rotation.x=0;return}const g=k.g.position,p=pipo.p;if(k.vivant)pipo.incl=Math.atan2(g.y-p.y-.9,Math.max(1.5,Math.hypot(g.x-p.x,g.z-p.z)));pipo.g.rotation.order='YXZ';pipo.g.rotation.x=-(pipo.incl||0)*clamp(fr/40,0,1)*clamp((98-fr)/8,0,1)}
function lanceKame(){if(etat!=='jeu'||occupe||pipo.glace>0||pipo.kame>=0||pipo.poing>=0||!pipo.sol&&!M0.eau||!pret||estDragon())return;
 let b=null,m=PORTEE_KAME;for(const k of crocos)if(visible(k)){const d=k.g.position.distanceTo(pipo.p)-(k.poulpe?4.5:0),a=Math.abs(angle(Math.atan2(k.g.position.x-pipo.p.x,k.g.position.z-pipo.p.z)-pipo.cap));if(d<m&&(a<1.1||d<5||k.poulpe)&&Math.abs(k.g.position.y-pipo.p.y)<(k.aigle||k.orage?8.5:k.poisson?6:2.5)){m=d;b=k}}
 pipo.vise=b;pipo.kame=8*F;pipo.tire=false;pipo.v.x=pipo.v.z=0;const a=joue('Kamehameha',.12,8*F);a.timeScale=1.7;S.charge()}
// Coup de poing au sol : Pipo tape, la terre tremble, les ennemis tombent. En l'air, il plonge d'abord.
function lancePoing(){if(etat!=='jeu'||occupe||pipo.glace>0||pipo.kame>=0||pipo.poing>=0||pipo.plonge||!pret||estDragon())return;if(!pipo.sol&&!M0.eau){lacheLiane();pipo.plonge=true;pipo.v.set(0,-15,0);pipo.salto=0;const a=joue('Poing',.1,9*F);a.timeScale=0;return}frappe(2)}
function frappe(im){pipo.plonge=false;pipo.poing=im;pipo.tire=false;pipo.v.x=pipo.v.z=0;if(acte===actes.Poing)acte=null;joue('Poing',.1,im*F).timeScale=1.35}
const ondes=[];let secousse=0;const OG=new THREE.RingGeometry(.8,1,48).rotateX(-Math.PI/2);
const FG=(()=>{const P=[];for(let i=0;i<9;i++){const a=i/9*TAU+Math.sin(i*7)*.25,L=1.1+.8*Math.abs(Math.sin(i*4.3)),w=.13,x=Math.cos(a),z=Math.sin(a),m=L*.5,d=.16*Math.sin(i*5);const A=[-z*w,0,x*w],B=[z*w,0,-x*w],C=[x*m-z*d,0,z*m+x*d],D=[x*L,0,z*L];P.push(...A,...C,...B, -z*w*.7+C[0],0,x*w*.7+C[2],...D,z*w*.7+C[0],0,-x*w*.7+C[2])}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));return g})();
function seisme(){S.seisme();secousse=.75;const p=pipo.p,q=V(p.x+Math.sin(pipo.cap)*.55,p.y,p.z+Math.cos(pipo.cap)*.55);
 for(let i=0;i<3;i++){const o=new THREE.Mesh(OG,new THREE.MeshBasicMaterial({color:i%2?'#ffffff':M0.poussiere||'#ffd9a0',transparent:true,opacity:.9,side:THREE.DoubleSide,depthWrite:false}));o.position.copy(q);o.position.y+=.18+i*.1;scene.add(o);ondes.push({o,t:-i*.11,d:.62,r:PORTEE_POING})}
 const f=new THREE.Mesh(FG,new THREE.MeshBasicMaterial({color:'#3a1a1c',transparent:true,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4}));f.position.copy(q);f.position.y+=.07;if(M0.eau&&p.y-M0.terrain(p.x,p.z)>.6)f.geometry=new THREE.BufferGeometry();scene.add(f);ondes.push({o:f,t:0,d:2.2,fixe:true});
 bouffee(q,M0.poussiere||'#d79a6c',26,8);bouffee(q,'#5b3140',12,7);
 for(const k of crocos)if(visible(k)){const d=Math.max(0,k.g.position.distanceTo(p)-(k.poulpe?11:0));if(d<PORTEE_POING&&Math.abs(k.g.position.y-p.y)<(k.poisson?9:3)){if(k.gel){bat(k);if(!k.poulpe)continue}k.ko=TEMPS_PAR_TERRE+d*.045;k.secoue=d*.045;k.coup=0}}
 for(const c of M0.cocos||[])if(!c.v&&c.o.position.distanceTo(p)<PORTEE_POING+4)c.v=.01+Math.random()}
function aie(dx,dz){if(pipo.liane||pipo.inv>0||estDragon()||pipo.glace>0||pipo.kame>=0||pipo.poing>=0||occupe)return;pipo.vies--;vies();S.aie();pipo.inv=1.8;bouffee(pipo.p.clone().setY(pipo.p.y+1),'#ffffff',8);if(pipo.vies<=0)return retour(true);const l=Math.hypot(dx,dz)||1;pipo.v.set(dx/l*5,4.5,dz/l*5);pipo.recul=.35;pipo.sol=null}
function retour(fini){if(occupe)return;occupe=true;$('voile').classList.add('on');setTimeout(()=>{if(fini){pipo.vies=VIES;place(pipo.drap);mot('Pipo se relève. Essaie encore !')}else place(pipo.ile);vies();pipo.inv=2;occupe=false;$('voile').classList.remove('on')},380)}
function tombe(){if(occupe)return;S.aie();bouffee(M0.vide?pipo.p:pipo.p.clone().setY(.4),M0.terrain?'#d8fbff':M0.vide?'#ffffff':'#ffb52e',18,7);pipo.vies--;vies();retour(pipo.vies<=0)}
function bat(k){degele(k,true);if(k.poulpe)return touchePoulpe(k);k.vivant=false;k.mort=.0001;battus++;S.boum();bouffee(k.g.position.clone().setY(k.g.position.y+1),'#fff1df',14,6)}
// ───────────── Étoile de la victoire : une par niveau, posée à l'arrivée ─────────────
const etoileG=(()=>{const f=new THREE.Shape();for(let i=0;i<=10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.5:1;f[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r)}const g=new THREE.ExtrudeGeometry(f,{depth:.22,bevelEnabled:true,bevelThickness:.16,bevelSize:.12,bevelSegments:3});g.translate(0,0,-.11);return g})();
const etoileM=new THREE.MeshStandardMaterial({color:'#ffc81f',emissive:'#ff9a00',emissiveIntensity:.55,roughness:.3,metalness:.15}),haloM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{t:temps},vertexShader:'varying vec2 u;void main(){u=uv;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);c.xy+=position.xy;gl_Position=projectionMatrix*c;}',fragmentShader:'uniform float t;varying vec2 u;void main(){vec2 p=(u-.5)*2.;float r=length(p),a=atan(p.y,p.x);gl_FragColor=vec4(1.,.82,.35,(1.-smoothstep(.1,1.,r))*(.42+.3*sin(a*8.+t*1.5)));}'});
volcan.fin=porte.localToWorld(V(0,2,0));
for(const n in MONDES){const m=MONDES[n],g=new THREE.Group(),o=new THREE.Group();g.position.copy(m.fin);m.g.add(g);g.add(o);const e=mesh(etoileG,etoileM,0,0,0,o);e.scale.setScalar(.85);const h=new THREE.Mesh(new THREE.PlaneGeometry(4.6,4.6),haloM);h.frustumCulled=false;g.add(h);m.etoile={g,o}}
let triomphe=0;
function rangeEtoile(){triomphe=0;occupe=false;const e=M0.etoile;e.g.position.copy(M0.fin);e.g.scale.setScalar(1)}
function attrape(){if(occupe||triomphe)return;if(estDragon())finDragon();souffle(false);triomphe=.0001;occupe=true;pipo.v.set(0,0,0);pipo.kame=pipo.poing=-1;pipo.plonge=pipo.tire=false;pipo.salto=0;pipo.inv=0;S.etoile();mot('Tu as attrapé l’étoile !',3);bouffee(M0.etoile.g.position,'#ffe27a',24,8);if(pret)joue('Salto',.08,13*F).timeScale=0}
// Pipo fait un salto de joie, l'étoile monte au-dessus de lui, puis l'écran de victoire arrive
function majTriomphe(dt){const a=triomphe;triomphe+=dt;const t=triomphe,p=pipo.p,s=solSous(p.x,p.y+.4,p.z),y=M0.eau?p.y:s&&p.y-s.h<6?s.h:p.y;if(a<.001)attrape.y=p.y;const u=Math.min(1,t/.8);p.y=lerp(attrape.y,y,u)+Math.sin(u*Math.PI)*1.3;pipo.cap+=angle(yaw+tourne+Math.PI-pipo.cap)*Math.min(1,dt*7);if(pret){if(u<1)actes.Salto.time=lerp(13,38.5,u)*F;else joue('Repos',.2).timeScale=1}
 const e=M0.etoile.g;e.position.lerp(V(p.x,y+3.1,p.z),1-Math.exp(-dt*6));e.scale.setScalar(1+.2*Math.sin(t*9)*Math.exp(-t));if(Math.floor(t*5)!==Math.floor(a*5))bouffee(e.position,['#ffe27a','#ff7a1a','#7fe8ff','#ff8fb8'][Math.floor(t*5)%4],9,7);if(t>2.3){rangeEtoile();gagne()}}

// ───────────── Pouvoir de glace : Pipo souffle le froid devant lui, les ennemis gèlent ─────────────
const TEMPS_GEL=5.5,PORTEE_GLACE=10,DUREE_GLACE=.62,glaceM=new THREE.MeshPhysicalMaterial({color:'#5fcfff',emissive:'#1c96dc',emissiveIntensity:.4,roughness:.12,transparent:true,opacity:.5,flatShading:true,depthWrite:false}),givreM=new THREE.MeshStandardMaterial({color:'#d4f6ff',emissive:'#4fc3ee',emissiveIntensity:.4,roughness:.25,flatShading:true});
// bloc de glace taillé, à la taille de chaque ennemi
function blocGlace(k){const s=k.poulpe?k.s:1,[w,h,l]=k.poulpe?[7.4*s,8.6*s,7*s]:k.requin?[1.7,2,4.4]:k.aigle?[1.7,1.5,2.6]:k.orage?[3.9,2.3,2.3]:k.piranha?[.75,1.2,1.5]:k.crabe?[2,1.15,1.7]:k.jaguar?[1.25,1.75,2.9]:k.gobelin?[1.9,1.9,1.5]:[1.9,2.7,2],g=new THREE.BoxGeometry(w,h,l,2,3,2),A=g.attributes.position;
 for(let i=0;i<A.count;i++){const x=A.getX(i),y=A.getY(i),z=A.getZ(i),n=Math.sin(x*7.1+y*3.7+z*5.3)*.5,u=y/h+.5;A.setXYZ(i,x*(1.08-.2*u*u+n*.09),y+(u>.9?n*h*.1:0),z*(1.08-.2*u*u-n*.09))}
 g.translate(0,k.poisson?0:h/2-(k.poulpe?.4:.03),0);if(k.requin)g.translate(0,.15,-.5);g.computeVertexNormals();const o=new THREE.Mesh(g,glaceM);o.renderOrder=2;k.g.add(o);
 const n=k.poulpe?14:7;for(let i=0;i<n;i++){const a=i/n*TAU+Math.sin(i*5)*.3,H=h*(.2+.12*Math.abs(Math.sin(i*3.1))),c=mesh(new THREE.ConeGeometry(H*.28,H,5),givreM,Math.cos(a)*w*.56,H*.4-(k.poisson?h*.45:0),Math.sin(a)*l*.56,o);c.rotation.set(Math.sin(a)*.45,0,-Math.cos(a)*.45);c.castShadow=false}
 return o}
function gele(k){if(!k.vivant)return;if(!k.glace)k.glace=blocGlace(k);k.gel=TEMPS_GEL;k.glace.visible=true;k.naissance=0;k.etoiles.visible=false;if(k.cri)k.cri.visible=false;if(k.cache){k.cache();k.et='suit';k.t=0}if(k.poulpe){k.t=-1;k.grand.visible=k.bande.visible=false}bouffee(k.g.position.clone().setY(k.g.position.y+haut1(k)),'#e6fbff',10,5)}
function degele(k,bruit){if(!k.gel)return;k.gel=0;k.glace.visible=false;if(bruit){S.casse();const p=k.g.position.clone();p.y+=haut1(k);bouffee(p,'#bff0ff',k.poulpe?34:14,k.poulpe?11:6);bouffee(p,'#ffffff',6,5)}}
function majGel(k,dt){k.gel-=dt;k.naissance+=dt;if(k.gel<=0){k.gel=.001;return degele(k,true)}const g=k.g.position,p=pipo.p,u=Math.min(1,k.naissance/.22);k.glace.scale.set(1,u*(1+.12*Math.sin(u*Math.PI)),1);const f=k.gel<1.2?Math.sin(horloge*45)*.05:0;k.glace.rotation.z=f*(k.poulpe?.3:1);if(k.jaguar)g.y=Math.max(k.monde.terrain(g.x,g.z),g.y-dt*9);
 if(k.poisson)k.g.position.y+=Math.sin(horloge*2)*.12*dt;else if(!k.poulpe&&etat==='jeu')ecrase(k,Math.hypot(p.x-g.x,p.z-g.z)*.8,p.y-g.y,.3,2.6)}
// piques de givre qui sortent du sol
const NG=54,givre=new THREE.InstancedMesh(new THREE.ConeGeometry(.2,1,5).translate(0,.42,0),givreM,NG),givres=[];let givreT=9;givre.frustumCulled=false;givre.visible=false;scene.add(givre);
const _gm=new THREE.Matrix4(),_gq=new THREE.Quaternion(),_ge=new THREE.Euler();
function lanceGlace(){if(etat!=='jeu'||occupe||pipo.liane||pipo.kame>=0||pipo.poing>=0||pipo.glace>0||pipo.froid>0||pipo.plonge||!pret||estDragon())return;let b=null,m=1e9;
 for(const k of crocos)if(visible(k)){const dx=k.g.position.x-pipo.p.x,dz=k.g.position.z-pipo.p.z,d=Math.hypot(dx,dz)-(k.poulpe?11:0),a=Math.abs(angle(Math.atan2(dx,dz)-pipo.cap));if(d<PORTEE_GLACE&&(a<1.5||d<3)&&d+a*2+(k.gel?20:0)<m){m=d+a*2+(k.gel?20:0);b=k}}
 if(b)pipo.cap=Math.atan2(b.g.position.x-pipo.p.x,b.g.position.z-pipo.p.z);pipo.glace=DUREE_GLACE;pipo.froid=1.3;pipo.v.x=pipo.v.z=0;pipo.gele=new Set();const a=joue('Kamehameha',.08,52*F);a.timeScale=.9;S.glace();
 const p=pipo.p,G=V();givres.length=0;for(let i=0;i<NG;i++){const r=1.3+(i/NG)*(PORTEE_GLACE-1),an=pipo.cap+Math.sin(i*12.9898)*.5,x=p.x+Math.sin(an)*r,z=p.z+Math.cos(an)*r,s=solSous(x,p.y+1.2,z);if(s&&Math.abs(s.h-p.y)<2.6)givres.push([x,s.h,z,r,.45+.75*Math.abs(Math.sin(i*4.7)),an])}givreT=0;givre.visible=true;givre.count=givres.length}
function majGlace(dt){pipo.froid=Math.max(0,(pipo.froid||0)-dt);
 if(pipo.glace>0){pipo.glace=Math.max(0,pipo.glace-dt);const t=DUREE_GLACE-pipo.glace,front=t*24,p=pipo.p,sx=Math.sin(pipo.cap),sz=Math.cos(pipo.cap);for(let i=0;i<2;i++){const r=Math.min(PORTEE_GLACE,front),e=(Math.random()-.5)*r*.9;bouffee(V(p.x+sx*r+sz*e,p.y+.6+Math.random(),p.z+sz*r-sx*e),i?'#ffffff':'#a5e9ff',2,2.5)}
  for(const k of crocos)if(visible(k)&&!pipo.gele.has(k)){const dx=k.g.position.x-p.x,dz=k.g.position.z-p.z,d=Math.max(0,Math.hypot(dx,dz)-(k.poulpe?11:0));if(d<Math.min(PORTEE_GLACE,front)&&Math.abs(k.g.position.y-p.y)<(k.poisson?6.5:3.2)&&(d<1.6||Math.abs(angle(Math.atan2(dx,dz)-pipo.cap))<.62)){pipo.gele.add(k);gele(k)}}}
 if(givreT<1.6){givreT+=dt;givres.forEach(([x,y,z,r,h,a],i)=>{const u=clamp((givreT-r/24)/.12,0,1)*clamp((1.55-givreT)/.4,0,1);givre.setMatrixAt(i,_gm.compose(V(x,y-.05,z),_gq.setFromEuler(_ge.set(.45*Math.cos(a),0,-.45*Math.sin(a))),V(h,h*u+.0001,h)))});givre.instanceMatrix.needsUpdate=true;if(givreT>=1.6)givre.visible=false}}

function gagne(){if(estDragon())finDragon();pipo.recharge=0;S.gagne();const s=Math.round(chrono);const n=(q,a,b)=>`${q} ${q>1?b:a}`;$('bilan').textContent=`${SUITE[M0.nom][0]} en ${Math.floor(s/60)} min ${String(s%60).padStart(2,'0')} s, avec ${pris} ${M0.objets[1]} sur ${cristaux.length} et ${n(battus,'ennemi battu','ennemis battus')} sur ${crocos.length}.`;$('annonce').textContent=SUITE[M0.nom][1];$('suite').textContent=SUITE[M0.nom][3];montre('fin');joue('Repos');$('suite').focus()}

function ramasse(){const p=pipo.p;for(const c of cristaux)if(!c.pris&&(c.o.position.x-p.x)**2+(c.o.position.z-p.z)**2<1.1&&Math.abs(c.o.position.y-p.y-.9)<1.6){c.pris=true;c.o.visible=false;pris++;compte();S.cristal();bouffee(c.o.position,'#9ffff2',7,3)}}
function majPipo(dt){const E=M0.eau;pipo.turbo=Math.max(0,(pipo.turbo||0)-dt);
 const p=pipo.p,v=pipo.v;let ix=(T.ArrowRight||T.KeyD||0)-(T.ArrowLeft||T.KeyA||0)+touch.x,iz=(T.ArrowUp||T.KeyW||0)-(T.ArrowDown||T.KeyS||0)-touch.y,l=Math.hypot(ix,iz);if(l>1){ix/=l;iz/=l;l=1}if(l<.15)l=ix=iz=0;
 if(estDragon()){const a=Math.ceil(pipo.dragon);pipo.dragon-=dt;if(pipo.dragon<=0){pipo.dragon=1e-9;finDragon()}else{if(Math.ceil(pipo.dragon)!==a)jauge();else $('dragon').style.setProperty('--p',pipo.dragon/TEMPS_DRAGON);if(pipo.dragon<5&&!dragon.alerte){dragon.alerte=true;if(!pipo.sol)mot('Vite, pose-toi ! Le dragon s’en va…',4)}}}
 else if(pipo.recharge>0){const a=Math.ceil(pipo.recharge);pipo.recharge=Math.max(0,pipo.recharge-dt);if(Math.ceil(pipo.recharge)!==a)jauge()}
 const D=estDragon(),monte=(D||E)&&(T.Space||touch.saut);dragon.feu=D&&dragon.pop>.6&&!!(T.KeyE||T.KeyF||touch.feu);
 pipo.inv=Math.max(0,pipo.inv-dt);pipo.tampon-=dt;pipo.coyote-=dt;pipo.atter-=dt;
 if(pipo.liane){majLiane(dt,ix,iz,l);ramasse();return}
 // plateau qui bouge : il emporte Pipo
 if(pipo.sol?.mobile){p.x+=pipo.sol.dx;p.y+=pipo.sol.dy;p.z+=pipo.sol.dz}
 if(pipo.poing>=0){pipo.poing+=dt*1.35/F;if(pipo.poing>=14&&!pipo.tire){pipo.tire=true;seisme()}if(pipo.poing>=46){pipo.poing=-1;pipo.tire=false}v.x=v.z=0}
 else if(pipo.glace>0)v.x=v.z=0;
 else if(pipo.kame>=0){ // kaméhaméha
  pipo.kame+=dt*1.7;const fr=pipo.kame/F;if(pipo.vise?.vivant&&fr<54)pipo.cap+=angle(Math.atan2(pipo.vise.g.position.x-p.x,pipo.vise.g.position.z-p.z)-pipo.cap)*Math.min(1,dt*10);
  else if(fr<54&&l){const w=yaw+tourne+Math.atan2(-ix,iz);pipo.cap+=angle(w-pipo.cap)*Math.min(1,dt*4)}
  if(pipo.vise?.poisson&&M0.eau&&fr<54){const y=pipo.vise.g.position.y-1;p.y+=clamp(y-p.y,-dt*9,dt*9);p.y=clamp(p.y,M0.terrain(p.x,p.z)+.12,M0.plafond)}
  if(fr>=54&&!pipo.tire){pipo.tire=true;S.tir()}
  if(fr>=55&&fr<90){const sx=Math.sin(pipo.cap),sz=Math.cos(pipo.cap);for(const k of crocos)if(visible(k)){const dx=k.g.position.x-p.x,dz=k.g.position.z-p.z,av=dx*sx+dz*sz-(k.poulpe?4.5:0)+(k.requin?.8:0),co=Math.abs(dx*sz-dz*sx)-(k.poulpe?1.8:k.orage?1:k.requin||k.aigle?.5:0);if(av>(k.orage?-2:k.jaguar||k.aigle?-1.2:0)&&av<Math.min(PORTEE_KAME,(fr-54)*3+3)&&co<1.35&&Math.abs(k.g.position.y-p.y)<(k.aigle||k.orage?9:2.6))bat(k)}}
  if(fr>98)pipo.kame=-1;v.x=v.z=0;
 }else{
  pipo.elan=l>.05?pipo.elan+dt:0;const cible=pipo.turbo>0&&l?l*12:D&&!pipo.sol?l*VITESSE_VOL:E?l*NAGE:l*(pipo.elan>.55||(tactile&&l>.75)?COURSE:MARCHE)*(M0.terrain&&p.y<-.1&&pipo.sol?.6:1);
  if(pipo.recul>0)pipo.recul-=dt;else if(pipo.plonge){v.x=v.z=0;v.y=Math.min(v.y,-15);pipo.tampon=0}else{const d=yaw+tourne,sx=Math.sin(d),cz=Math.cos(d),n=l||1,wx=(sx*iz-cz*ix)/n*cible,wz=(cz*iz+sx*ix)/n*cible,k=1-Math.exp(-dt*(E&&!D?4.5:pipo.sol?14:7));v.x+=(wx-v.x)*k;v.z+=(wz-v.z)*k;if(l)pipo.cap+=angle(Math.atan2(wx,wz)-pipo.cap)*(1-Math.exp(-dt*13))}
  if(D||E){pipo.tampon=0;if(monte){pipo.sol=null;v.y+=(MONTEE-v.y)*(1-Math.exp(-dt*7))}else if(!pipo.sol)v.y+=((D?-2.4:-1.5)-v.y)*(1-Math.exp(-dt*(D?4:2.6)))}
  else if(pipo.tampon>0){if(pipo.sol||pipo.coyote>0){v.y=SAUT;pipo.sol=null;pipo.coyote=pipo.tampon=0;pipo.sauts=1;pipo.salto=0;S.saut();joue('Saut',.07,13*F);bouffee(p,'#f3d3b0',5,2)}
   else if(pipo.sauts<2){v.y=SALTO;pipo.sauts=2;pipo.tampon=0;pipo.salto=13;S.salto();joue('Salto',.07,13*F)}}
 }
 if(E&&!D&&(pipo.kame>=0||pipo.poing>=0||pipo.glace>0))v.y=0;
 avance(p,v.x*dt,v.z*dt);
 if(E){const y0=p.y;p.y=Math.min(p.y+v.y*dt,M0.plafond);if(bloque(p.x,p.y,p.z)&&v.y>0){p.y=y0;v.y=0}let b=M0.terrain(p.x,p.z)+.12;for(const s of solides){const t=dessus(s,p.x,p.z,.28);if(t!==null&&t<=y0+.55&&t>b)b=t}if(p.y<b){p.y+=(b-p.y)*Math.min(1,dt*14);v.y=Math.max(0,v.y)}pipo.sol=null}
 else if(D){const m=M0.haut?M0.haut(p):M0.terrain?16:32,R=Math.hypot(p.x,p.z);if(p.y>m){p.y=m;v.y=Math.min(0,v.y)}if(R>60&&!M0.borne){p.x*=60/R;p.z*=60/R}const bas=M0.terrain?0:M0.vide?M0.vide(p)+1.5:.7;if(p.y<bas){pipo.sol=null;v.y=Math.max(0,v.y);p.y+=(bas+.12-p.y)*Math.min(1,dt*9)}}
 else if(!pipo.sol){v.y-=GRAVITE*dt;if(pipo.plume)v.y=Math.max(v.y,-5.5)}
 const avant=pipo.sol,chute=v.y;p.y+=pipo.sol||E?0:v.y*dt;
 const s=E?null:solSous(p.x,p.y,p.z);
 if(avant){if(s&&p.y-s.h<.55){pipo.sol=s.s;p.y=s.h;v.y=0}else{pipo.sol=null;pipo.coyote=.13;v.y=0;pipo.sauts=1}}
 else if(s&&v.y<=0&&p.y<=s.h){p.y=s.h;v.y=0;pipo.sol=s.s;pipo.sauts=0;pipo.salto=0;pipo.plume=false;if(s.s.rebond&&!D&&!pipo.plonge){v.y=14.5;pipo.sol=null;pipo.sauts=1;s.s.u=1;S.rebond();joue('Saut',.07,13*F)}else if(pipo.plonge)frappe(12);else if(chute<-6){pipo.atter=.3;bouffee(p,'#f3d3b0',5,2)}}
 const ici=M0.etape?(pipo.sol||E?M0.etape(p):pipo.ile):pipo.sol?.ile;
 if(ici!==undefined&&pipo.ile!==ici||!vusMots.has(0)){const i=ici??0;pipo.ile=i;const n=ILES[i];if(n.mot&&!vusMots.has(i)){vusMots.add(i);mot(n.mot[+tactile])}
  if(n.drapeau&&i>pipo.drap){pipo.drap=i;pipo.vies=Math.min(VIES,pipo.vies+1);vies();S.drapeau();drapeaux[i].material.color.set('#ff7a1a');bouffee(drapeaux[i].getWorldPosition(V()),'#ffcf3a',12)}}
 if(!D&&(M0.terrain?p.y<-.8:p.y<(M0.vide?M0.vide(p):.1)&&!pipo.sol))tombe();
 attrapeLiane(dt);if(pipo.liane)return;ramasse();
 if(M0.arrive(p)||V(p.x,p.y+1,p.z).distanceTo(M0.fin)<1.4)attrape();
 // mouvements du modèle
 if(!D&&!(pipo.glace>0)&&pipo.kame<0&&pipo.poing<0&&!pipo.plonge){const vit=Math.hypot(v.x,v.z);
  if(E)joue('Repos',.25).timeScale=1;
  else if(!pipo.sol){if(pipo.salto){pipo.salto=Math.min(38.5,pipo.salto+dt*33);actes.Salto.time=pipo.salto*F}else if(pipo.coyote<=0||pipo.sauts&&v.y>0){const a=joue('Saut',.15);a.timeScale=0;a.time=clamp(13+18*(SAUT-v.y)/(2*SAUT),13.5,30)*F}if(actes.Salto===acte)acte.timeScale=0}
  else if(vit>4.2){joue('Course').timeScale=vit/COURSE*1.75}
  else if(vit>.5){joue('Marche').timeScale=clamp(vit/MARCHE,.5,1.4)*1.9}
  else if(pipo.atter>0){const a=joue('Saut',.06);a.timeScale=0;a.time=lerp(42,32,pipo.atter/.3)*F}
  else joue('Repos',.2).timeScale=1}
}
function meurt(k,dt){if(k.poisson){k.mort+=dt;k.g.position.y+=dt*2.2;k.c.rotation.z+=dt*7;k.g.scale.setScalar(Math.max(.01,1-k.mort/.9)*k.ech);k.etoiles.visible=false;if(k.cri)k.cri.visible=false;if(k.mort>.9)k.g.visible=false,k.mort=0;return}k.mort+=dt;k.c.position.y+=dt*(9-k.mort*14);k.c.rotation.x-=dt*11;k.g.scale.setScalar(Math.max(.01,1-k.mort/.9));k.etoiles.visible=false;if(k.mort>.9)k.g.visible=false,k.mort=0}
// Ennemi par terre : 0 = debout, 1 = tombé
function parTerre(k,dt){k.ko-=dt;const fait=TEMPS_PAR_TERRE-k.ko;k.etoiles.visible=k.ko>.5&&fait>.25;k.etoiles.rotation.y+=dt*5;return clamp(fait/.28,0,1)*clamp(k.ko/.45,0,1)}
const ecrase=(k,d,dy,bas,haut)=>{if(d<1.15&&dy>(k.ko>0?.15:bas)&&dy<haut&&pipo.v.y<-1&&!pipo.plonge&&!occupe){bat(k);pipo.v.y=8;pipo.sauts=1;pipo.salto=0;pipo.sol=null;return true}};
function majCrabe(k,dt){if(k.mort)return meurt(k,dt);if(!k.vivant)return;const g=k.g.position,p=pipo.p,dx=p.x-g.x,dz=p.z-g.z,d=Math.hypot(dx,dz),dy=p.y-g.y;if(ecrase(k,d,dy,.35,1.6))return;
 if(k.ko>0){const u=parTerre(k,dt);k.c.rotation.z=Math.PI*u;k.c.position.y=u*.95+Math.sin(u*Math.PI)*.9;k.pattes.forEach((l,i)=>l.rotation.z=Math.sin(horloge*17+i*2)*.45*u);return}
 k.c.rotation.z=0;k.etoiles.visible=false;k.t+=dt;k.pos();k.c.position.y=Math.abs(Math.sin(k.t*13))*.06;k.pattes.forEach((l,i)=>l.rotation.z=Math.sin(k.t*15+i*2.1)*.3);k.pinces.forEach((b,i)=>b.rotation.x=-.25+Math.sin(k.t*5+i*2)*.25);
 if(d<1.05&&Math.abs(dy)<.8)aie(dx,dz)}
function majCroco(k,dt){if(k.gel&&k.vivant)return majGel(k,dt);if(k.requin)return majRequin(k,dt);if(k.aigle)return majAigle(k,dt);if(k.orage)return majOrage(k,dt);if(k.piranha)return majPiranha(k,dt);if(k.jaguar)return majJaguar(k,dt);if(k.poulpe)return majPoulpe(k,dt);if(k.crabe)return majCrabe(k,dt);
 const g=k.g.position,p=pipo.p;if(k.mort)return meurt(k,dt);if(!k.vivant)return;
 const dx=p.x-g.x,dz=p.z-g.z,d=Math.hypot(dx,dz),dy=p.y-g.y,chez=Math.hypot(p.x-k.n.p.x,p.z-k.n.p.z)<k.n.r+.6&&Math.abs(dy)<3;let vit=0,cap=k.cap;k.repos-=dt;
 if(ecrase(k,d,dy,k.gobelin?.7:1.1,k.gobelin?2.1:2.7))return;
 if(k.ko>0){const u=parTerre(k,dt);k.c.rotation.x=-Math.PI/2*u;k.c.position.y=(k.gobelin?.36:.5)*u+Math.sin(u*Math.PI)*.5;k.etoiles.position.set(0,k.gobelin?.95:1.15,k.gobelin?-1.1:-1.7);if(k.cri)k.cri.visible=false;k.jambes[0].rotation.x=Math.sin(horloge*11)*.5*u;k.jambes[1].rotation.x=-k.jambes[0].rotation.x;k.repos=.5;return}k.c.rotation.x=0;k.etoiles.visible=false;
 if(k.gobelin){ // il te voit : il sursaute, puis il court
  if(chez&&!k.vu){k.vu=true;k.alerte=.5;S.gobelin()}else if(!chez)k.vu=false;
  k.cri.visible=k.alerte>0;if(k.alerte>0){k.alerte-=dt;k.cap+=angle(Math.atan2(dx,dz)-k.cap)*Math.min(1,dt*12);k.g.rotation.y=k.cap;k.c.position.y=Math.sin(clamp(1-k.alerte/.5,0,1)*Math.PI)*.55;k.bras[1].rotation.x=-2.4;k.bras[0].rotation.x=-2;return}}
 if(k.coup>0){k.coup+=dt*(k.gobelin?1.3:1);if(k.coup>.5&&!k.fait){k.fait=true;if(d<(k.gobelin?1.55:1.75)&&Math.abs(dy)<1.3)aie(dx,dz)}if(k.coup>.95){k.coup=0;k.repos=.7}}
 else if(chez&&etat==='jeu'){cap=Math.atan2(dx,dz);if(d>(k.gobelin?1.15:1.35))vit=k.gobelin?VITESSE_GOBELIN:VITESSE_CROCO;else if(k.repos<=0){k.coup=.0001;k.fait=false}}
 else{if(!k.but){const a=Math.random()*TAU,r=Math.random()*(k.n.r-1.6);k.but=[k.n.p.x+Math.cos(a)*r,k.n.p.z+Math.sin(a)*r,1+Math.random()*2]}const bx=k.but[0]-g.x,bz=k.but[1]-g.z;if(Math.hypot(bx,bz)>.3){cap=Math.atan2(bx,bz);vit=1.1}else if((k.but[2]-=dt)<0)k.but=null}
 k.cap+=angle(cap-k.cap)*Math.min(1,dt*7);if(vit){let x=g.x+Math.sin(k.cap)*vit*dt,z=g.z+Math.cos(k.cap)*vit*dt;for(const o of crocos)if(o!==k&&o.vivant&&o.n===k.n){const ex=x-o.g.position.x,ez=z-o.g.position.z,e=Math.hypot(ex,ez);if(e<1.4&&e>.01){x+=ex/e*(1.4-e)*.5;z+=ez/e*(1.4-e)*.5}}const ox=x-k.n.p.x,oz=z-k.n.p.z,R=Math.hypot(ox,oz),m=k.n.r-.9;if(R>m){x=k.n.p.x+ox/R*m;z=k.n.p.z+oz/R*m}g.x=x;g.z=z;if(M0.terrain)g.y=M0.terrain(x,z)}
 k.ph+=dt*(vit?vit*(k.gobelin?4.6:3.6):1.5);const s=Math.sin(k.ph),w=vit?.6:0;k.g.rotation.y=k.cap;k.jambes[0].rotation.x=s*w;k.jambes[1].rotation.x=-s*w;k.bras[1].rotation.x=s*w;k.c.position.y=Math.abs(s)*(vit?.07:.02);k.queue.rotation.y=Math.sin(k.ph*.7)*.35;k.tete.rotation.x=k.coup?-.15:0;
 const c=k.coup;k.bras[0].rotation.x=c?(c<.4?-2.5*Math.min(1,c/.3):lerp(-2.5,-.2,Math.min(1,(c-.4)/.12))):-.35-s*w*.4}

// ───────────── Caméra ─────────────
const camP=V(),camC=V();let camVite=true,camGros=0;
function majCam(dt){
 if(etat==='titre'){const n=ILES[0],s=calme?0:Math.sin(horloge*.18),pc=camera.aspect<1;camera.position.set(n.p.x+(pc?3.6:3.1),n.y+1.25,n.p.z-.2+s*.4);camera.lookAt(n.p.x-3,n.y+(pc?-.9:2.5),n.p.z+(pc?-1.6:.9));pipo.cap=Math.atan2(camera.position.x-pipo.p.x,camera.position.z-pipo.p.z);return}
 const p=pipo.p;yaw+=angle(tangente(p)-yaw)*(1-Math.exp(-dt*3));if(horloge-dernierG>1.6&&!glisse&&pipo.elan>.2){tourne*=Math.exp(-dt*1.8);haut*=Math.exp(-dt*1.8)}
 let gros=null;for(const k of crocos)if(k.poulpe&&k.vivant&&k.sorti>.05&&k.g.position.distanceTo(p)<26)gros=k;
 // un poulpe est sorti : la caméra recule et se tourne vers la mer (les touches ne changent pas de sens)
 const am=1-Math.exp(-dt*2.2);camGros+=((gros?gros.cote:0)-camGros)*am;const d=yaw+tourne+camGros*.62,D=(camera.aspect<1?8.6:7.4)+Math.abs(camGros)*4+(dragon.recul=lerp(dragon.recul||0,estDragon()?2.6:0,1-Math.exp(-dt*3))),e=.38+haut,c=V(p.x-Math.sin(d)*D*Math.cos(e),p.y+1.3+Math.sin(e)*D,p.z-Math.cos(d)*D*Math.cos(e)),R=Math.hypot(c.x,c.z),m=M0.borne?0:M0.mur(c.x,c.z,c.y)+(M0.terrain?1.2:3);if(M0.borne)M0.borne(c,1.6);if(R<m){c.x*=m/R;c.z*=m/R}c.y=Math.max(c.y,1.5,M0.terrain?M0.terrain(c.x,c.z)+(M0.eau?.7:1.2):0);if(M0.eau)c.y=Math.min(c.y,SURFACE-.8);
 // si un gros rocher cache Pipo, la caméra se rapproche
 for(let f=.3;f<1.01;f+=.07){const x=lerp(p.x,c.x,f),y=lerp(p.y+1.5,c.y,f),z=lerp(p.z,c.z,f);if(solides.some(s=>s.t==='d'&&s.r>2.5&&y<s.y+.3&&(x-s.x)**2+(z-s.z)**2<(s.r+.5)**2)){const g=Math.max(.28,f-.09);c.set(lerp(p.x,c.x,g),lerp(p.y+1.5,c.y,g),lerp(p.z,c.z,g));break}}
 const but=V(p.x+Math.sin(d)*1.6,p.y+1.5,p.z+Math.cos(d)*1.6),k=camVite?1:1-Math.exp(-dt*7),ky=camVite?1:1-Math.exp(-dt*4.5);
 camP.x+=(c.x-camP.x)*k;camP.z+=(c.z-camP.z)*k;camP.y+=(c.y-camP.y)*ky;camC.x+=(but.x-camC.x)*k;camC.z+=(but.z-camC.z)*k;camC.y+=(but.y-camC.y)*ky;camVite=false;
 camera.position.copy(camP);const fr=pipo.kame/F;if(!calme&&fr>54&&fr<88){camera.position.x+=(Math.random()-.5)*.07;camera.position.y+=(Math.random()-.5)*.07}if(secousse&&!calme){camera.position.x+=(Math.random()-.5)*.6*secousse;camera.position.y+=(Math.random()-.5)*.6*secousse}camera.lookAt(camC)}

const m4=new THREE.Matrix4(),q0=new THREE.Quaternion();
function decor(dt){temps.value=horloge;
 for(const s of mobiles){if(s.nenu){const y0=s.y;s.enf=pipo.sol===s?s.enf+dt:Math.max(0,Math.min(s.enf,2)-dt*1.5);const e=Math.max(0,s.enf-.9);s.y=.3+Math.sin(horloge*1.6+s.f)*.04-Math.min(1.9,e*1.15);s.dy=s.y-y0;s.o.position.set(s.x,s.y,s.z);s.o.rotation.z=pipo.sol===s?Math.sin(horloge*9)*.03:0;continue}const u=.5-.5*Math.cos(horloge*.95+s.f),x=lerp(s.a.x,s.b.x,u),y=lerp(s.a.y,s.b.y,u),z=lerp(s.a.z,s.b.z,u);s.dx=x-s.x;s.dy=y-s.y;s.dz=z-s.z;s.x=x;s.y=y;s.z=z;s.o.position.set(x,y,z)}
 for(const c of cristaux)if(!c.pris){c.o.rotation.y=horloge*2+c.f;c.o.position.y=c.y+Math.sin(horloge*2.4+c.f)*.12}
 if(M0===volcan){for(let i=0;i<NF;i++){const u=(horloge*.045+i/NF)%1,a=i*2.4,s=(1.6+u*6.5)*Math.min(1,u*8)*(u>.8?(1-u)*5:1);fumee.setMatrixAt(i,m4.compose(V(Math.cos(a)*(2.5+u*5)+u*u*22,HAUT-2+u*34,Math.sin(a)*(2.5+u*5)),q0,V(s,s*.85,s)))}fumee.instanceMatrix.needsUpdate=true;
 braises.position.set(pipo.p.x,0,pipo.p.z);for(let i=0;i<NB;i++){bp[i*3+1]+=bv[i][1]*dt;bp[i*3]+=Math.sin(horloge+bv[i][0])*dt*.5;if(bp[i*3+1]>26)bp[i*3+1]=0}bg.attributes.position.needsUpdate=true}else M0.anime(dt);
 secousse=Math.max(0,secousse-dt);
 for(let i=ondes.length-1;i>=0;i--){const o=ondes[i];o.t+=dt;const u=clamp(o.t/o.d,0,1);o.o.visible=o.t>=0;if(!o.fixe)o.o.scale.setScalar(.6+o.r*(1-(1-u)**2));o.o.material.opacity=o.fixe?Math.min(1,(1-u)*2)*.85:(1-u)*.9;if(u>=1){scene.remove(o.o);o.o.material.dispose();ondes.splice(i,1)}}
 for(let i=bouf.length-1;i>=0;i--){const b=bouf[i];b.t-=dt;b.v.y+=(M0.eau?3:-9)*dt;b.o.position.addScaledVector(b.v,dt);b.o.scale.setScalar(Math.max(.01,b.t*2));if(b.t<=0){scene.remove(b.o);bouf.splice(i,1)}}}

function pas(dt){horloge+=dt;decor(dt);if(etat==='jeu'){chrono+=dt;if(triomphe)majTriomphe(dt);else if(!occupe)majPipo(dt);majGlace(dt);M0.etoile.o.rotation.y+=dt*(triomphe?7:1.6);if(!triomphe)M0.etoile.g.position.y=M0.fin.y+Math.sin(horloge*2)*.12;for(const k of crocos)majCroco(k,dt);if(motT>0&&(motT-=dt)<=0)$('mot').classList.remove('on')}
 pipo.g.position.copy(pipo.p);pipo.g.rotation.y=pipo.cap;pipo.g.visible=pret&&!estDragon()&&(etat!=='jeu'||pipo.inv<=0||Math.sin(horloge*28)>-.3);rendOs();mixer?.update(dt);poseNage(dt);poseLiane();viseHaut();majDragon(dt)}
let prec=performance.now(),lent=0,mes=0;
function image(t){const reel=(t-prec)/1000;prec=t;const dt=Math.min(.1,reel);
 if(etat!=='pause'&&etat!=='choix'){let r=dt;while(r>1e-5){const s=Math.min(r,1/60);pas(s);r-=s}majCam(dt)}
 soleil.position.set(pipo.p.x+14,pipo.p.y+30,pipo.p.z+12);soleil.target.position.copy(pipo.p);
 renderer.render(scene,camera);
 // ordinateur lent : on allège l'image
 if(!document.hidden&&reel<.5&&etat==='jeu'){lent+=reel;if(++mes===90){if(lent/90>1/33){if(ratio>.8){ratio=Math.max(.75,ratio*.75);taille()}else if(soleil.shadow.mapSize.x>1024){soleil.shadow.mapSize.set(1024,1024);soleil.shadow.map?.dispose();soleil.shadow.map=null}}lent=mes=0}}
}

// Une nouvelle version du jeu recharge la page : on garde la partie en cours.
const hot=window.claude?.hot;
hot?.snapshot?.(()=>etat==='jeu'||etat==='pause'||etat==='choix'&&avantChoix==='jeu'?{niv:M0.nom,ile:pipo.ile,drap:pipo.drap,vies:pipo.vies,chrono,pris:cristaux.map(c=>+c.pris),bat:crocos.map(k=>+!k.vivant)}:{});
function reprend(d){if(!d||d.ile===undefined)return;entre(MONDES[d.niv]||volcan);if(d.pris?.length!==cristaux.length||d.bat?.length!==crocos.length)return entre(volcan);nouvelle();cristaux.forEach((c,i)=>{if(d.pris[i]){c.pris=true;c.o.visible=false;pris++}});crocos.forEach((k,i)=>{if(d.bat[i]){k.vivant=false;k.g.visible=false;k.mort=0;battus++}});chrono=d.chrono;pipo.vies=d.vies;pipo.drap=d.drap;drapeaux.forEach((f,i)=>{if(i<=d.drap)f.material.color.set('#ff7a1a')});place(d.ile);vies();compte();pause(true)}

entre(volcan);place(0);camera.position.set(0,0,0);
import('./pipo.js').then(async m=>{const t=atob(m.default),o=new Uint8Array(t.length);for(let i=0;i<t.length;i++)o[i]=t.charCodeAt(i);
 prepare(await new GLTFLoader().parseAsync(o.buffer,''));if(hot?.ready)hot.ready(reprend);else reprend(hot?.data);
 const d=atob((await import('./dragon.js')).default),q=new Uint8Array(d.length);for(let i=0;i<d.length;i++)q[i]=d.charCodeAt(i);try{prepareDragon(await new GLTFLoader().parseAsync(q.buffer,''))}catch(e){console.error(e)}}).catch(e=>{console.error(e);$('jouer').textContent='Pipo n’a pas pu venir. Recharge la page.'});
renderer.setAnimationLoop(image);
if(location.hostname==='localhost')window.__jeu={pipo,get M0(){return M0},get ILES(){return ILES},get crocos(){return crocos},get cristaux(){return cristaux},get solides(){return solides},get mobiles(){return mobiles},T,lancePoing,lanceGlace,poseNage,transforme,dragon,choisit,seisme,pas,majCam,place,lanceKame,camera,etat:()=>etat,yaw:()=>yaw+tourne,stop:()=>renderer.setAnimationLoop(null),rendu:()=>renderer.render(scene,camera),scene};
