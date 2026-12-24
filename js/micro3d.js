/* Viaggio al centro del Pane La Maggiore, prova C: il mondo microscopico in 3D.
   1) cella: l'alveolo vero diventa una cavità con il suo contorno esatto; la camera ci entra e la parete
      della bolla di CO2 si rivela fatta di fili di glutine e granuli di amido.
   2) lieviti e batteri lattici: gli enzimi spezzano l'amido in zuccheri, i lieviti li mangiano, gemmano e liberano CO2;
      i batteri lattici producono acido lattico e acido acetico.
   3) molecole: acido lattico, acido acetico e acqua; gli acidi cedono ioni idrogeno H+.
   Tutto è funzione del tempo del film (si può portare avanti e indietro con la barra). */
import * as THREE from "./three.module.min.js";

const cl = x => Math.max(0, Math.min(1, x)), ss = x => { x = cl(x); return x * x * (3 - 2 * x) }, lerp = (a, b, k) => a + (b - a) * k;
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
/* rumore liscio 3D (valore) per deformazioni organiche */
function noise3(seed) {
  const P = new Uint8Array(512), R = rng(seed); for (let i = 0; i < 256; i++) P[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [P[i], P[j]] = [P[j], P[i]] } for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const V = new Float32Array(256); for (let i = 0; i < 256; i++) V[i] = R() * 2 - 1;
  const f = t => t * t * (3 - 2 * t);
  return (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = f(x - X), v = f(y - Y), w = f(z - Z), A = X & 255, B = Y & 255, C = Z & 255;
    const h = (i, j, k) => V[P[P[P[A + i] + B + j] + C + k]];
    return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w) } }
const fbm = (n, x, y, z, o = 3) => { let a = 0, m = 1, s = 0; for (let i = 0; i < o; i++) { a += n(x * m, y * m, z * m) / m; s += 1 / m; m *= 2.03 } return a / s };

/* ambiente per i riflessi: luce calda morbida, come una lampada da microscopio */
export function makeEnv(r) {
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec3 vP;void main(){float y=vP.y;vec3 c=mix(vec3(.10,.06,.03),vec3(.95,.80,.58),smoothstep(-.6,.9,y));gl_FragColor=vec4(c,1.);}" }));
  s.add(sky);
  const panel = (w, h, c, k, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.copy(p); m.lookAt(0, 0, 0); s.add(m) };
  panel(30, 18, 0xfff1d8, 6, new THREE.Vector3(-22, 28, 22));
  panel(40, 10, 0xffd6a0, 1.6, new THREE.Vector3(30, 6, 10));
  panel(20, 20, 0xffe8c8, 1.2, new THREE.Vector3(0, -10, 40));
  const pm = new THREE.PMREMGenerator(r); const t = pm.fromScene(s, .03).texture; pm.dispose(); return t;
}

/* materiale con "luce che passa": un bordo caldo che imita la traslucenza delle cellule e dei granuli */
function rimify(m, col, k, pw = 2.2) {
  m.onBeforeCompile = sh => { sh.uniforms.uRimC = { value: new THREE.Color(col) }; sh.uniforms.uRimK = { value: k };
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uRimC;uniform float uRimK;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
{vec3 vd_=normalize(vViewPosition);float fr_=1.-abs(dot(vd_,normal));totalEmissiveRadiance+=uRimC*uRimK*pow(fr_,${pw.toFixed(2)});}`) };
  m.customProgramCacheKey = () => "rim" + pw.toFixed(2);
  return m;
}

/* bollicine di gas: solo bordo luminoso e un riflesso, il resto trasparente */
function bubbleMat() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uOp: { value: 1 }, uTint: { value: new THREE.Color(0xfff6e6) } },
    vertexShader: `varying vec3 vN,vV;varying float vA;void main(){mat4 im=mat4(1.);
#ifdef USE_INSTANCING
im=instanceMatrix;
#endif
vA=1.;
#ifdef USE_INSTANCING_COLOR
vA=instanceColor.r;
#endif
vec4 mv=modelViewMatrix*im*vec4(position,1.);vN=normalize(normalMatrix*mat3(im)*normal);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uOp;uniform vec3 uTint;varying vec3 vN,vV;varying float vA;void main(){vec3 n=normalize(vN),v=normalize(vV);float f=1.-abs(dot(n,v));
vec3 L=normalize(vec3(-.5,.7,.6));float sp=pow(max(dot(reflect(-v,n),L),0.),40.);float sp2=pow(max(dot(reflect(-v,n),normalize(vec3(.6,-.5,.4))),0.),12.)*.35;
float a=clamp(.05+.95*pow(f,2.6)+sp+sp2,0.,1.)*uOp*vA;gl_FragColor=vec4(uTint*(.55+.6*pow(f,1.5))+sp+sp2,a);}` });
}

/* ======================= 1) la cella: l'alveolo diventa una cavità 3D ======================= */
const SMS = 2048;
export function makeCell(scene, o) {
  /* La parete in fondo all'alveolo: una superficie a sé, dietro i lembi della foto (che restano davanti, intatti).
     o: {F:[x,y] base, holes, mob}; unità: pixel della foto base, y in su = -y foto */
  const pp = o.holes.main.p, F = o.F, cx = -9, cy = -10; let Rm = 0; for (const [x, y] of pp) Rm += Math.hypot(x, y) / pp.length;
  const D = Rm * 1.05, nz = noise3(7), EXT = 82;
  const zAt = (x, y) => { const d = Math.hypot(x - cx, y - cy) / 62; return -D * (1 - .5 * ss(d)) + .05 * Rm * fbm(nz, x * .06, y * .06, 3.1) };
  /* granuli d'amido sotto la pellicola di glutine: lenticolari grandi e tondi piccoli */
  const R = rng(5), GR = [], cell_ = 4, bins = new Map(), near = (x, y) => { const bx = Math.floor(x / cell_), by = Math.floor(y / cell_), L = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = bins.get((bx + a) + "," + (by + b)); if (l) L.push(...l) } return L };
  /* il varco in cui entra la camera: uno spazio di sola pasta (la "malta"), fermo, tra sei granuli che nascono per primi */
  const GAP = 1.15, inGap = (x, y, r) => Math.hypot(x - cx, y - cy) < GAP + r;
  [[.15, 1.12], [1.2, .92], [2.2, 1.2], [3.35, .98], [4.3, 1.16], [5.35, .95]].forEach(([a, r], k) => { const d = GAP + .06 + r, g = { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, r, h: r * .56, e: 1, c: 1, s: 0, t: .03 + k * .035 }; GR.push(g); const q = Math.floor(g.x / cell_) + "," + Math.floor(g.y / cell_); if (!bins.has(q)) bins.set(q, []); bins.get(q).push(g) });
  const RG = 58, NG = 3000; for (let tries = 0; GR.length < NG && tries < 60000; tries++) { const big = tries < 9000, r = big ? lerp(.9, 1.6, R()) : lerp(.38, .75, R()), a = R() * 6.283, q = Math.sqrt(R()) * RG, x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q;
    const e = lerp(1, 1.22, R()); if (inGap(x, y, r * e) || near(x, y).some(g => Math.hypot(g.x - x, g.y - y) < (g.r * g.e + r * e) * .96)) continue;
    const an = R() * 3.14, g = { x, y, r, h: r * (big ? lerp(.48, .62, R()) : lerp(.65, .85, R())), e, c: Math.cos(an), s: Math.sin(an), t: Math.min(1, q / 46 * .72 + R() * .28) };
    GR.push(g); const k = Math.floor(x / cell_) + "," + Math.floor(y / cell_); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(g) }
  /* gli stessi granuli in due tabelle per la scheda grafica: contorni, luci e ombre si calcolano per ogni pixel, non sui vertici (niente seghettature) */
  const GW = 128, GHt = Math.ceil(GR.length * 2 / GW), gd = new Float32Array(GW * GHt * 4); GR.forEach((g, i) => { g.i = i; gd.set([g.x, g.y, g.r, g.h, g.e, g.c, g.s, g.t], i * 8) });
  const CN = 256, CS = 124 / CN, cd = new Float32Array(CN * 2 * CN * 4).fill(-1);
  for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) { const x = cx - 62 + (i + .5) * CS, y = cy - 62 + (j + .5) * CS;
    near(x, y).map(g => { const d = Math.hypot(x - g.x, y - g.y); return [d - g.r * g.e, g.i, (d - CS * .71) / g.r / g.e] }).filter(a => a[2] < 1.75).sort((a, b) => a[0] - b[0]).slice(0, 8).forEach((a, k) => { cd[(j * CN * 2 + i * 2) * 4 + k] = a[1] }) }
  const ftex = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t };
  const M = o.mob ? 480 : 760, n1 = M + 1, map = i => { const s = i / M * 2 - 1; return EXT * s * (.36 + .64 * s * s) };
  const pg = new THREE.BufferGeometry(), cnt = n1 * n1, pos = new Float32Array(cnt * 3), B = new Float32Array(cnt), Gm = new Float32Array(cnt), AOv = new Float32Array(cnt), Tb = new Float32Array(cnt);
  for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) { const k = j * n1 + i, x = cx + map(i), y = cy + map(j); pos[k * 3] = F[0] + x; pos[k * 3 + 1] = -(F[1] + y); pos[k * 3 + 2] = zAt(x, y);
    let h = 0, gm = 0, d1 = 9, d2 = 9, tb = 1; for (const g of near(x, y)) { const dx = x - g.x, dy = y - g.y, d = Math.hypot((dx * g.c + dy * g.s) / g.e, -dx * g.s + dy * g.c) / g.r;
      if (d < d1) { d2 = d1; d1 = d; tb = g.t } else if (d < d2) d2 = d;
      if (d < 1.25) { const cap = d < 1 ? Math.pow(1 - d * d, .72) : 0, hh = g.h * Math.max(cap, ss((1.25 - d) / .5) * .18); if (hh > h) { h = hh; gm = ss((1 - d) / .25) } } }
    B[k] = h; Gm[k] = gm; Tb[k] = tb; AOv[k] = 1 - .5 * ss((d1 - .72) / .4) * ss((1.7 - d2) / .6) }
  { const idx = new Uint32Array(M * M * 6); let q = 0; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const a = j * n1 + i, b = a + 1, c = a + n1, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d }
    const at = (n, v) => pg.setAttribute(n, new THREE.BufferAttribute(v, v.length === cnt ? 1 : 3)); pg.setIndex(new THREE.BufferAttribute(idx, 1));
    at("position", pos); pg.computeVertexNormals(); at("aB", B); at("aT", Tb) }
  /* materiale: la foto proiettata dalla camera del passaggio (identica a ciò che si vedeva), che si trasforma nella parete vera della bolla */
  const U = { uPhoto: { value: null }, uC0: { value: new THREE.Vector3() }, uMR: { value: new THREE.Vector3(F[0] - 64, -(F[1] + 64), 128) }, uMix: { value: 0 }, uGrow: { value: 0 }, uTm: { value: 0 }, uFg: { value: 0 }, uGD: { value: ftex(gd, GW, GHt) }, uCD: { value: ftex(cd, CN * 2, CN) } };
  const wallMat = () => { const mat = new THREE.MeshPhysicalMaterial({ color: 0xf2c47c, roughness: .46, clearcoat: .3, clearcoatRoughness: .3, sheen: .35, sheenColor: new THREE.Color(0xffd28a), sheenRoughness: .55, envMapIntensity: .25 });
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    /* ogni granulo ha il suo momento di nascita (aT): spuntano dal punto più profondo e si allargano sulla parete */
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uGrow;varying vec3 vWP;varying vec2 vLP;attribute float aB,aT;")
      .replace("#include <beginnormal_vertex>", "float g_=smoothstep(0.,1.,clamp((uGrow*1.3-aT)/.3,0.,1.));vec3 objectNormal=normal;")
      .replace("#include <begin_vertex>", `/* il rilievo dei granuli è tutto nella luce: spostare i vertici ne deformerebbe il contorno mentre dondolano */vec3 transformed=position;vLP=vec2(position.x-${F[0].toFixed(1)},-position.y-${F[1].toFixed(1)});`)
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform sampler2D uPhoto;uniform vec3 uC0,uMR;uniform float uMix,uGrow,uTm;uniform highp sampler2D uGD,uCD;varying vec3 vWP;varying vec2 vLP;vec2 wLP;
uniform float uFg;float vBl,vBm,vSp,vG,vAO,vMo;vec4 gn1_;float gs_;vec4 gA_[8],gB_[8];int gN_;
/* altezza della pellicola: unione morbida dei granuli vicini */
vec2 hh_(vec2 p){float h=0.;vec2 g=vec2(0.);for(int i=0;i<gN_;i++){vec4 a=gA_[i],b=gB_[i];vec2 q=p-a.xy,n=vec2(-b.z,b.y);vec2 l=vec2(dot(q,b.yz)/b.x,dot(q,n))/a.z;float d=length(l);if(d>1.25)continue;
vec2 gd=(b.yz*l.x/b.x+n*l.y)/(a.z*max(d,1e-3));float o=1.-d*d,c=o>0.?pow(o,.72):0.,u=clamp((1.25-d)/.5,0.,1.),k=.18*u*u*(3.-2.*u),A=a.w*b.w,v=A*max(c,k);
vec2 gv=gd*A*(c>k?-1.44*d*pow(max(o,.02),-.28):-2.16*u*(1.-u));
float m=max(.07-abs(h-v),0.)/.07*step(.001,min(h,v));g=h>v?mix(g,gv,.5*m):mix(gv,g,.5*m);h=max(h,v)+m*m*.0175;}return g;}
vec2 dh_;
void gran_(){gN_=0;vG=0.;vMo=1.;vBl=0.;vBm=0.;vSp=9.;gn1_=vec4(9.);gs_=0.;vAO=1.;dh_=vec2(0.);/* i granuli si muovono appena nella pasta */
vec2 cq_=vLP-vec2(${cx.toFixed(1)},${cy.toFixed(1)});wLP=vLP+.42*smoothstep(1.5,5.,length(cq_))*vec2(sin(vLP.y*.33+uTm*1.6)+.5*sin(vLP.x*.5-uTm*1.2),sin(vLP.x*.29-uTm*1.4+1.7)+.5*sin(vLP.y*.47+uTm*1.1));vec2 g=(wLP-vec2(${(cx - 62).toFixed(1)},${(cy - 62).toFixed(1)}))/${CS.toFixed(6)};
if(g.x<0.||g.y<0.||g.x>=${CN}.||g.y>=${CN}.)return;ivec2 c=ivec2(g);vec4 l0=texelFetch(uCD,ivec2(c.x*2,c.y),0),l1=texelFetch(uCD,ivec2(c.x*2+1,c.y),0);
float d1=9.,d2=9.,g1=0.,g2=0.;
for(int i=0;i<8;i++){float f=i<4?l0[i]:l1[i-4];if(f<0.)break;int k=int(f+.5)*2;vec4 a=texelFetch(uGD,ivec2(k%${GW},k/${GW}),0),b=texelFetch(uGD,ivec2((k+1)%${GW},(k+1)/${GW}),0);
/* fuoco: ogni granulo nasce fuori fuoco e l'obiettivo lo raggiunge mentre cresce; ognuno sta su un piano un po' diverso */
float ag_=(uGrow*1.3-b.w)/.3,sf_=1.-smoothstep(.5+.5*fract(f*.377),1.75+.5*fract(f*.377),ag_);b.w=smoothstep(0.,1.,clamp(ag_,0.,1.));if(b.w<=0.)continue;float rf_=a.z;a.z*=mix(.45,1.,b.w);sf_=.85*rf_*sf_/a.z+uFg;gA_[gN_]=a;gB_[gN_]=b;gN_++;
vec2 q=wLP-a.xy;float d=length(vec2(dot(q,b.yz)/b.x,dot(q,vec2(-b.z,b.y))))/a.z;if(d<d1){d2=d1;vBm=vBl;g2=g1;d1=d;g1=b.w;gn1_=vec4(q/a.z,d,b.w);gs_=fract(f*.6180);vBl=sf_;}else if(d<d2){d2=d;g2=b.w;vBm=sf_;}}vSp=d2-d1;vBm=max(vBl,vBm);
if(gN_==0)return;float e=length(fwidth(vLP));dh_=hh_(wLP)/(1.+4.*e*e);dh_*=min(1.,2.6/max(length(dh_),1e-4));
vMo=mix(1.,clamp((d1-.97+vBl*.4)/(.45+vBl*.8),0.,1.),smoothstep(0.,.3,g1));dh_=vec2(0.);vAO=1.-.5*smoothstep(0.,1.,(d1-.72)/.4)*smoothstep(0.,1.,(1.7-d2)/.6)*min(g1,g2);
/* ombra di contatto: il granulo poggia sulla parete, la luce viene dall'alto a sinistra */
for(int i=0;i<gN_;i++){vec4 a=gA_[i];vec2 q=wLP-a.xy-vec2(.16,.24)*a.z;float s=length(q)/a.z;vAO*=1.-.5*max(0.,1.-vBl*1.6)*gB_[i].w*(1.-smoothstep(.82,1.4,s));}}
float h3_(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3_(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3_(i),h3_(i+vec3(1,0,0)),f.x),mix(h3_(i+vec3(0,1,0)),h3_(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3_(i+vec3(0,0,1)),h3_(i+vec3(1,0,1)),f.x),mix(h3_(i+vec3(0,1,1)),h3_(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float vKC;gran_();vec2 pu_=((uC0.xy+(vWP.xy-uC0.xy)*uC0.z/(uC0.z-vWP.z))-uMR.xy)/uMR.z;vec3 ph_=texture2D(uPhoto,pu_).rgb;
{float a_=n3_(vWP*.9)*.55+n3_(vWP*2.3)*.3+n3_(vWP*5.1)*.15;
/* fibre di glutine stirate nella pellicola */
float st_=smoothstep(.5,.8,n3_(vec3(vWP.x*.6,vWP.y*3.,vWP.z*.6)+a_*1.5));
vec3 base_=diffuseColor.rgb*mix(.88,1.05,a_);base_=mix(base_,vec3(.66,.42,.18),st_*.42*(1.-vG));
/* tra i granuli resta il colore della sporgenza nella foto */
base_=mix(base_,clamp(ph_*1.75,0.,1.)*mix(.9,1.06,a_),.8*(1.-vG));base_=mix(base_,vec3(1.,.87,.58),vG*.94);
/* colore: quello della foto (resa più chiara, perché la luce ora la dà la scena), che vicino alla camera lascia il posto alla parete fine */
vKC=(1.-smoothstep(${(.12 * Rm).toFixed(1)},${(1.5 * Rm).toFixed(1)},length(vViewPosition)));
vec3 pa_=clamp(ph_*1.9+.03,0.,1.);
diffuseColor.rgb=mix(pa_*mix(.92,1.04,a_),base_,vKC);}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
{normal=normalize(normal/max(normal.z,.2)+vec3(-dh_.x,dh_.y,0.));float e_=.3;vec3 q_=vWP*1.9;float b0_=n3_(q_),bx_=n3_(q_+vec3(e_,0,0)),by_=n3_(q_+vec3(0,e_,0));normal=normalize(normal-vec3(bx_-b0_,by_-b0_,0.)*mix(.28,.6,vKC)*(1.-vG*.8));}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
gl_FragColor.rgb*=vAO;
/* da lontano la parete tiene la tinta esatta della foto: la luce 3D aggiunge solo il rilievo */
{vec3 lw_=vec3(.2126,.7152,.0722);float sh_=dot(gl_FragColor.rgb,lw_)/max(dot(diffuseColor.rgb,lw_),.01);vec3 fr_=mix(ph_,dot(ph_,lw_)*vec3(2.05,1.4,.6)*2.5,vG*.75)*(1.+.45*vG)*clamp(sh_/1.5,.25,2.6);gl_FragColor.rgb=mix(ph_,mix(fr_,gl_FragColor.rgb*mix(.9,mix(.42,.5,vG),vKC),vKC),uMix);}
/* stesso linguaggio delle scene al microscopio: luce che attraversa granuli e pasta. Il granulo è traslucido, con il bordo scuro, la frangia chiara, gli anelli di crescita e l'ilo */
{float q=gn1_.z,on=smoothstep(0.,.35,gn1_.w)*uMix,ew=length(fwidth(vLP))*1.2;
float an=n3_(vec3(vLP*.045,uTm*.12));vec3 far_=ph_*vec3(3.1,2.75,2.)+vec3(.06,.04,.01),L_=mix(far_,mix(vec3(.74,.45,.18),vec3(1.,.80,.50),smoothstep(.25,.75,an)),.25+.75*vKC);
/* la pasta: fibre di glutine colorate dalla luce, più fitte lontano dal varco */
vec2 pf=wLP*vec2(.55,.55);float wa=n3_(vec3(pf*.8,3.)),f1=abs(n3_(vec3(pf*1.3+wa*1.6,7.))-.5),f2=abs(n3_(vec3(pf.yx*2.3+wa*2.1,11.))-.5);
float fb_=exp(-f1*f1*420.)*.8+exp(-f2*f2*300.)*.45,cc=length(vLP-vec2(${cx.toFixed(1)},${cy.toFixed(1)}));fb_*=smoothstep(.9,2.4,cc);
vec3 pasta=L_*exp(-vec3(.30,1.05,2.4)*(.26+.8*fb_));pasta=mix(gl_FragColor.rgb,pasta,vKC*uMix*smoothstep(.02,.2,uGrow));
if(q<1.6+vBl*.7){float bl=vBl,sh_f=1./(1.+bl*bl*30.),wd=.032+ew*.6+bl*.36;float r2=max(0.,1.-q*q),th=sqrt(r2),bd=exp(-pow((q-.945)/wd,2.)),fr=exp(-pow((q-.945+wd*2.1)/(wd*1.1),2.)),fo=exp(-pow((q-.945-wd*2.)/(wd*1.1),2.));
float in_=1.-smoothstep(.95-ew-bl*.55,1.03+ew+bl*.62,q),dh=length(gn1_.xy-.13*vec2(cos(gs_*50.),sin(gs_*50.)));
vec3 A=vec3(.26,.52,1.05)*(.30+.55*th)*(.8+.4*n3_(vec3(gn1_.xy*2.2,gs_*60.)));
A+=vec3(.06)*(.5+.5*sh_f*sin(dh*32.+n3_(vec3(gn1_.xy*3.,gs_*9.))*3.))*smoothstep(.1,.3,dh)*step(q,.9)*smoothstep(.09,.03,ew);
A+=vec3(.30)*sh_f*exp(-pow(length((gn1_.xy-.13*vec2(cos(gs_*50.),sin(gs_*50.)))*vec2(1.,2.6))/.07,2.));
/* la luce si raccoglie nel granulo come in una goccia: più chiaro in basso a destra, riflesso piccolo in alto a sinistra */
float gc=dot(gn1_.xy,normalize(vec2(.5,.8)));vec3 li=L_*(1.12+.38*gc*th+.55*min(bl,1.))+sh_f*vec3(1.,.9,.7)*(.55*exp(-pow(length(gn1_.xy-vec2(-.36,-.44))/.13,2.))+.10*exp(-pow(length(gn1_.xy-vec2(-.30,-.36))/.34,2.)));
vec3 gr_=li*exp(-A);gr_*=1.+.34*fr;vec3 c_=mix(pasta*(1.+.16*fo*on)*mix(1.,mix(mix(1.,.62,sh_f),1.,smoothstep(1.,1.5,q)),on),gr_,in_*on);
c_*=mix(vec3(1.),vec3(.30,.13,.045),bd*on*.95*pow((.032+ew*.6)/wd,.75));/* due granuli sfocati vicini si fondono, senza taglio netto a metà strada */
float ov=1.-smoothstep(0.,.08+vBm*.65,vSp);ov*=min(vBm*4.,1.)*mix(smoothstep(.97,1.1,q),1.,min(bl*3.,1.));c_=mix(c_,mix(pasta,L_*vec3(.86,.62,.36),.62*min(vBm*3.,1.)*(1.-smoothstep(.95,1.4,q))),ov);gl_FragColor.rgb=mix(gl_FragColor.rgb,c_,on);gl_FragColor.rgb=mix(gl_FragColor.rgb,pasta,smoothstep(1.5+bl*.7,1.6+bl*.7,q));}
else gl_FragColor.rgb=pasta;}
/* alfa = pasta tra i granuli: da lì si passa al livello successivo */
gl_FragColor.a=vMo;`) };
  mat.customProgramCacheKey = () => "cellwall16"; return mat };
  const floor = new THREE.Mesh(pg, wallMat()); floor.frustumCulled = false; floor.renderOrder = -10; floor.visible = false; floor.receiveShadow = true; scene.add(floor);
  /* fibrille di glutine: tese sopra i granuli, che seguono senza mai entrarci, con le estremità che si assottigliano */
  const hAt = (x, y) => { let h = 0; for (const g of near(x, y)) { const dx = x - g.x, dy = y - g.y, d = Math.hypot((dx * g.c + dy * g.s) / g.e, -dx * g.s + dy * g.c) / g.r; if (d < 1) h = Math.max(h, g.h * Math.sqrt(1 - d * d)) } return h };
  /* rete: fili principali su più piani, rami che nascono da un filo e confluiscono in un altro (mai estremità libere), nodi ispessiti */
  const env_ = P2 => { const n = P2.length - 1, H_ = P2.map(([x, y]) => hAt(x, y)), mx = H_.map((_, i) => { let m = 0; for (let q = -5; q <= 5; q++) m = Math.max(m, H_[Math.min(n, Math.max(0, i + q))]); return m });
    return P2.map(([x, y], i) => { let m = 0; for (let q = -6; q <= 6; q++) m += mx[Math.min(n, Math.max(0, i + q))]; return zAt(x, y) + m / 13 }) };
  const tubes = [], MA = [], NP = 150, v3 = ([x, y], z) => new THREE.Vector3(F[0] + x, -(F[1] + y), z);
  const main = (a, off, L, r, lift, soft, wa) => { const wf = lerp(.7, 1.7, R()), ph = R() * 6, w2 = lerp(2.5, 4.5, R()), c = Math.cos(a), s_ = Math.sin(a), X = [];
    for (let i = 0; i <= NP; i++) { const u = i / NP, l = (u - .5) * L, w = off + wa * Math.sin(u * wf * 6.283 + ph) + wa * .22 * Math.sin(u * w2 * 6.283 + ph * 2); X.push([cx + c * l - s_ * w, cy + s_ * l + c * w]) }
    const z = env_(X).map((q, i) => q + r + lift + lift * .35 * Math.sin(i / NP * 7 + ph)), p = X.map((q, i) => v3(q, z[i])), m = { X, z, r, lift, soft }; tubes.push({ p, r: () => r, k: soft === 2 ? 2.75 : 1, sd: R() }); if (!soft) MA.push(m); return m };
  for (let k = 0; k < 17; k++) { const a = k * 1.13 + R() * .8, off = (R() < .5 ? -1 : 1) * (.06 + .94 * Math.pow(R(), 1.15)) * 21, r = k < 5 ? lerp(.13, .19, R()) : lerp(.055, .1, R()), lift = k % 3 === 2 ? lerp(.7, 1.6, R()) : .02, L = lerp(48, 70, R()), wa = lerp(.8, 2.4, R());
    main(a, off, L, r, lift, 0, wa); if (k % 5 === 1) main(a + .035, off + r * 3.2, L, r * .62, lift, 0, wa) }
  for (let n = 0, tr = 0; n < 54 && tr < 3000; tr++) { const A = MA[Math.floor(R() * MA.length)], B_ = MA[Math.floor(R() * MA.length)]; if (A === B_) continue;
    const i = 8 + Math.floor(R() * (NP - 16)), p = A.X[i]; if (Math.hypot(p[0] - cx, p[1] - cy) > (n < 22 ? 11 : 25)) continue;
    const jj = 8 + Math.floor(R() * (NP - 16)), q = B_.X[jj], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 3.5 || d > (n < 22 ? 9 : 14)) continue;
    const tg = (M_, i_, o_) => { const a = M_.X[i_ - 3], b = M_.X[i_ + 3]; let x = b[0] - a[0], y = b[1] - a[1]; const l = Math.hypot(x, y); x /= l; y /= l; const sg = x * o_[0] + y * o_[1] < 0 ? -1 : 1; return [x * sg, y * sg] };
    const t0 = tg(A, i, [q[0] - p[0], q[1] - p[1]]), t1 = tg(B_, jj, [q[0] - p[0], q[1] - p[1]]), h = d * .42, X = []; for (let u = 0; u <= 60; u++) { const t = u / 60, m = 1 - t, b0 = m * m * m, b1 = 3 * m * m * t, b2 = 3 * m * t * t, b3 = t * t * t; X.push([0, 1].map(e => b0 * p[e] + b1 * (p[e] + t0[e] * h) + b2 * (q[e] - t1[e] * h) + b3 * q[e])) }
    const ev = env_(X), r = Math.min(A.r, B_.r) * lerp(.45, .8, R()), z = ev.map((e, u) => { const t = u / 60, f = Math.min(1, Math.min(t, 1 - t) * 5), lin = lerp(A.z[i], B_.z[jj], t); return lerp(lin, Math.max(e + r, lin), ss(f)) });
const LL = d * 1.1; tubes.push({ p: X.map((e, u) => v3(e, z[u])), r: u => r * (1 + .8 * Math.exp(-u * LL / (r * 5)) + .8 * Math.exp(-(1 - u) * LL / (r * 5))), k: 1, br: 1, sd: R() }); n++ }
  for (let k = 0; k < 8; k++) main(k * 2.17 + .4, (k % 2 ? 1 : -1) * lerp(1.5, 17, k / 7), 80, lerp(.16, .42, R()), lerp(1.8, 4.2, R()), 1, lerp(1, 3.5, R()));
  /* fili più in basso della parete: si vedono solo quando la luce attraversa il preparato */
  for (let k = 0; k < 11; k++) main(k * 1.71 + .9, (k % 2 ? 1 : -1) * lerp(1, 30, k / 10), 110, lerp(.2, .75, R()), -lerp(4, 13, R()), 2, lerp(1, 5, R()));
  /* la maglia della rete in cui entra la camera: sei fili tesi che si incrociano attorno a uno spazio libero; gli altri fili gli girano attorno */
  const HR = 1.75, off = p => Math.hypot(p.x - F[0] - cx, p.y + F[1] + cy); for (let i = tubes.length - 1; i >= 0; i--) if (tubes[i].k < 2 && tubes[i].p.some(p => off(p) < .9)) tubes.splice(i, 1);
  for (const T of tubes) if (T.k < 2) for (const p of T.p) { const x = p.x - F[0] - cx, y = p.y + F[1] + cy, d = Math.max(Math.hypot(x, y), 1e-3), k = Math.cbrt(d * d * d + HR * HR * HR) / d; p.x += x * (k - 1); p.y += y * (k - 1) }
  const mesh = [[.35, 1.14, .10], [1.32, 1.26, .075], [2.5, 1.10, .115], [3.42, 1.28, .08], [4.55, 1.12, .105], [5.5, 1.24, .075]].map(([a, d, r], k) => ({ nx: Math.cos(a), ny: Math.sin(a), d, r, c: .10 + .02 * (k % 3) })), zM = zAt(cx, cy) + .75;
  for (const [k, m] of mesh.entries()) { const p = []; for (let i = 0; i <= 260; i++) { const s = (i / 130 - 1) * 36, f = ss((Math.abs(s) - 2.4) / 5), w = m.d - m.c * s * s / (1 + s * s / 8) + f * 1.5 * Math.sin(s * .42 + k * 2.1); p.push(new THREE.Vector3(F[0] + cx + m.nx * w - m.ny * s, -(F[1] + cy) + m.ny * w + m.nx * s, zM + (k % 2 ? .06 : -.06) + f * Math.sin(s * .3 + k) * .8)) } tubes.push({ p, r: u => m.r * (1 + .35 * Math.exp(-Math.pow(((u - .5) * 72) / 1.6, 2))), k: 1, sd: (k * .37) % 1 }) }
  const net = { mesh, B: { X: F[0] + cx, Y: -(F[1] + cy) }, lines: tubes, GR: GR.map(g => ({ X: F[0] + g.x, Y: -(F[1] + g.y), Z: zAt(g.x, g.y) + g.h * .4, r: g.r })) }, zF = zAt(cx, cy) + .75, zc = zAt(cx, cy);
  return {
    net, zF, zW: zAt(cx, cy) + .1, D: -zc, c: new THREE.Vector3(F[0] + cx, -(F[1] + cy), zc), Rm, U,
    show(on) { floor.visible = on },
setMix(m, mg, t, fg = 0) { U.uFg.value = fg; U.uTm.value = t; U.uMix.value = m; U.uGrow.value = mg }
  };

}
