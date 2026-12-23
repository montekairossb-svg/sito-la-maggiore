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

/* punti luminosi (zuccheri, acidi): un nucleo netto con alone morbido */
function glowPoints(n, col, size) {
  const g = new THREE.BufferGeometry(), P = new Float32Array(n * 3), A = new Float32Array(n);
  g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("a", new THREE.BufferAttribute(A, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uC: { value: new THREE.Color(col) }, uS: { value: size }, uScale: { value: 500 }, uOp: { value: 1 } },
    vertexShader: `attribute float a;uniform float uS,uScale;varying float vA;void main(){vA=a;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(uS*uScale/-mv.z,1.,96.)*step(.001,a);}`,
    fragmentShader: `uniform vec3 uC;uniform float uOp;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float core=smoothstep(.42,.3,r),halo=pow(1.-r,2.)*.55;
float hi=smoothstep(.34,.0,length(gl_PointCoord-vec2(.42,.4))*2.);gl_FragColor=vec4(mix(uC,vec3(1.),hi*.7),(core+halo*.5*(1.-core))*vA*uOp);}` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return { p, P, A, m };
}

/* ---------- glutine come al microscopio ottico: fili traslucidi, bordo scuro, interno chiaro con minuscole inclusioni; i fili fuori dal piano di fuoco sono larghi e sfumati ---------- */
function fibre(pts, T, rf, soft, NR = 14) {
  const cv = new THREE.CatmullRomCurve3(pts), fr = cv.computeFrenetFrames(T, false), len = cv.getLength(), n = (T + 1) * (NR + 1), P = new Float32Array(n * 3), N = new Float32Array(n * 3), A = new Float32Array(n * 3), I = new Uint32Array(T * NR * 6), v = new THREE.Vector3(); let q = 0;
  for (let i = 0; i <= T; i++) { const u = i / T, c = cv.getPointAt(u), rr = rf(u, len); for (let m = 0; m <= NR; m++) { const a = m / NR * 6.28319, k = i * (NR + 1) + m; v.copy(fr.normals[i]).multiplyScalar(-Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a));
      N.set([v.x, v.y, v.z], k * 3); P.set([c.x + v.x * rr, c.y + v.y * rr, c.z + v.z * rr], k * 3); A.set([u * len, soft, rr], k * 3);
      if (i < T && m < NR) { const b = k + NR + 1; I[q++] = k; I[q++] = b; I[q++] = k + 1; I[q++] = b; I[q++] = b + 1; I[q++] = k + 1 } } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("aF", new THREE.BufferAttribute(A, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g }
const fibreMat = (fog, fogC) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uO: { value: 1 }, uFog: { value: fog || 0 }, uFC: { value: new THREE.Color(fogC || 0xffffff) } },
  vertexShader: `attribute vec3 aF;varying vec3 vN,vV,vF;varying float vD;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;vD=-mv.z;vF=aF;gl_Position=projectionMatrix*mv;}`,
  fragmentShader: `uniform float uO,uFog;uniform vec3 uFC;varying vec3 vN,vV,vF;varying float vD;
float h1(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
void main(){vec3 n=normalize(vN),v=normalize(vV);float c=clamp(dot(n,v),0.,1.),x=sqrt(1.-c*c);
/* a fuoco: contorno bruno netto, dentro miele chiaro che lascia passare la luce */
float edge=smoothstep(.5,.93,x),l=vF.x/vF.z;
float gr=smoothstep(.56,.8,n2(vec2(l*.75,n.y*2.6+l*.05)))*(1.-edge),st=n2(vec2(l*.16,n.x*5.));
vec3 body=mix(vec3(.42,.16,.035),vec3(.78,.42,.13),smoothstep(.75,.15,x));body=mix(body,vec3(.20,.07,.012),gr*.6+st*.16);
vec3 col=mix(body,vec3(.11,.032,.005),edge*.92);float a=mix(.66+.2*gr,.98,edge);
float sp=pow(max(dot(reflect(-v,n),normalize(vec3(-.45,.65,.6))),0.),36.);col+=sp*vec3(.75,.62,.42);
/* fuori fuoco: niente contorno, una scia morbida */
float sa=pow(c,1.5)*.6;vec3 sc=vec3(.10,.03,.004);
col=mix(col,sc,vF.y);a=mix(a,sa,vF.y);
col=mix(col,uFC,1.-exp(-uFog*uFog*vD*vD));a*=smoothstep(.6,2.4,vD);gl_FragColor=vec4(col,a*uO);}` });

/* ======================= 1) la cella: l'alveolo diventa una cavità 3D ======================= */
const SMS = 2048;
export function makeCell(scene, o) {
  /* La parete in fondo all'alveolo: una superficie a sé, dietro i lembi della foto (che restano davanti, intatti).
     o: {F:[x,y] base, holes, mob}; unità: pixel della foto base, y in su = -y foto */
  const pp = o.holes.main.p, F = o.F, cx = -9, cy = -10; let Rm = 0; for (const [x, y] of pp) Rm += Math.hypot(x, y) / pp.length;
  const D = Rm * 1.05, nz = noise3(7), EXT = 82;
  const zAt = (x, y) => { const d = Math.hypot(x - cx, y - cy) / 62; return -D * (1 - .5 * ss(d)) + .05 * Rm * (fbm(nz, x * .06, y * .06, 3.1) - .0) };
  /* granuli d'amido sotto la pellicola di glutine: lenticolari grandi e tondi piccoli */
  const R = rng(5), GR = [], cell_ = 3, bins = new Map(), near = (x, y) => { const bx = Math.floor(x / cell_), by = Math.floor(y / cell_), L = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = bins.get((bx + a) + "," + (by + b)); if (l) L.push(...l) } return L };
  const RG = 58, NG = 3000; for (let tries = 0; GR.length < NG && tries < 60000; tries++) { const big = tries < 9000, r = big ? lerp(.9, 1.6, R()) : lerp(.38, .75, R()), a = R() * 6.283, q = Math.sqrt(R()) * RG, x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q;
    if (near(x, y).some(g => Math.hypot(g.x - x, g.y - y) < (g.r + r) * .94)) continue;
    const e = lerp(1, 1.22, R()), an = R() * 3.14, g = { x, y, r, h: r * (big ? lerp(.48, .62, R()) : lerp(.65, .85, R())), e, c: Math.cos(an), s: Math.sin(an), t: Math.min(1, q / 46 * .72 + R() * .28) };
    GR.push(g); const k = Math.floor(x / cell_) + "," + Math.floor(y / cell_); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(g) }
  /* gli stessi granuli in due tabelle per la scheda grafica: contorni, luci e ombre si calcolano per ogni pixel, non sui vertici (niente seghettature) */
  const GW = 128, GHt = Math.ceil(GR.length * 2 / GW), gd = new Float32Array(GW * GHt * 4); GR.forEach((g, i) => { g.i = i; gd.set([g.x, g.y, g.r, g.h, g.e, g.c, g.s, g.t], i * 8) });
  const CN = 256, CS = 124 / CN, cd = new Float32Array(CN * 2 * CN * 4).fill(-1);
  for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) { const x = cx - 62 + (i + .5) * CS, y = cy - 62 + (j + .5) * CS;
    near(x, y).map(g => [Math.max(0, Math.hypot(x - g.x, y - g.y) - CS * .71) / g.r / g.e, g.i]).filter(a => a[0] < 1.75).sort((a, b) => a[0] - b[0]).slice(0, 8).forEach((a, k) => { cd[(j * CN * 2 + i * 2) * 4 + k] = a[1] }) }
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
  const U = { uPhoto: { value: null }, uC0: { value: new THREE.Vector3() }, uMR: { value: new THREE.Vector3(F[0] - 64, -(F[1] + 64), 128) }, uMix: { value: 0 }, uGrow: { value: 0 }, uGD: { value: ftex(gd, GW, GHt) }, uCD: { value: ftex(cd, CN * 2, CN) } };
  const wallMat = () => { const mat = new THREE.MeshPhysicalMaterial({ color: 0xf2c47c, roughness: .46, clearcoat: .3, clearcoatRoughness: .3, sheen: .35, sheenColor: new THREE.Color(0xffd28a), sheenRoughness: .55, envMapIntensity: .25 });
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    /* ogni granulo ha il suo momento di nascita (aT): spuntano dal punto più profondo e si allargano sulla parete */
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uGrow;varying vec3 vWP;varying vec2 vLP;attribute float aB,aT;")
      .replace("#include <beginnormal_vertex>", "float g_=smoothstep(0.,1.,clamp((uGrow*1.3-aT)/.3,0.,1.));vec3 objectNormal=normal;")
      .replace("#include <begin_vertex>", `vec3 transformed=position+vec3(0.,0.,aB*g_);vLP=vec2(position.x-${F[0].toFixed(1)},-position.y-${F[1].toFixed(1)});`)
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform sampler2D uPhoto;uniform vec3 uC0,uMR;uniform float uMix,uGrow;uniform highp sampler2D uGD,uCD;varying vec3 vWP;varying vec2 vLP;
float vG,vAO;vec4 gA_[8],gB_[8];int gN_;
/* altezza della pellicola: unione morbida dei granuli vicini */
vec2 hh_(vec2 p){float h=0.;vec2 g=vec2(0.);for(int i=0;i<gN_;i++){vec4 a=gA_[i],b=gB_[i];vec2 q=p-a.xy,n=vec2(-b.z,b.y);vec2 l=vec2(dot(q,b.yz)/b.x,dot(q,n))/a.z;float d=length(l);if(d>1.25)continue;
vec2 gd=(b.yz*l.x/b.x+n*l.y)/(a.z*max(d,1e-3));float o=1.-d*d,c=o>0.?pow(o,.72):0.,u=clamp((1.25-d)/.5,0.,1.),k=.18*u*u*(3.-2.*u),A=a.w*b.w,v=A*max(c,k);
vec2 gv=gd*A*(c>k?-1.44*d*pow(max(o,.02),-.28):-2.16*u*(1.-u));
float m=max(.07-abs(h-v),0.)/.07*step(.001,min(h,v));g=h>v?mix(g,gv,.5*m):mix(gv,g,.5*m);h=max(h,v)+m*m*.0175;}return g;}
vec2 dh_;
void gran_(){gN_=0;vG=0.;vAO=1.;dh_=vec2(0.);vec2 g=(vLP-vec2(${(cx - 62).toFixed(1)},${(cy - 62).toFixed(1)}))/${CS.toFixed(6)};
if(g.x<0.||g.y<0.||g.x>=${CN}.||g.y>=${CN}.)return;ivec2 c=ivec2(g);vec4 l0=texelFetch(uCD,ivec2(c.x*2,c.y),0),l1=texelFetch(uCD,ivec2(c.x*2+1,c.y),0);
float d1=9.,d2=9.,g1=0.,g2=0.;
for(int i=0;i<8;i++){float f=i<4?l0[i]:l1[i-4];if(f<0.)break;int k=int(f+.5)*2;vec4 a=texelFetch(uGD,ivec2(k%${GW},k/${GW}),0),b=texelFetch(uGD,ivec2((k+1)%${GW},(k+1)/${GW}),0);
b.w=smoothstep(0.,1.,clamp((uGrow*1.3-b.w)/.3,0.,1.));if(b.w<=0.)continue;gA_[gN_]=a;gB_[gN_]=b;gN_++;
vec2 q=vLP-a.xy;float d=length(vec2(dot(q,b.yz)/b.x,dot(q,vec2(-b.z,b.y))))/a.z;if(d<d1){d2=d1;g2=g1;d1=d;g1=b.w;}else if(d<d2){d2=d;g2=b.w;}}
if(gN_==0)return;float e=length(fwidth(vLP));dh_=hh_(vLP)/(1.+4.*e*e);dh_*=min(1.,2.6/max(length(dh_),1e-4));
vG=smoothstep(0.,1.,(1.03-d1)/.22)*g1;vAO=1.-.5*smoothstep(0.,1.,(d1-.72)/.4)*smoothstep(0.,1.,(1.7-d2)/.6)*min(g1,g2);}
float h3_(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3_(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3_(i),h3_(i+vec3(1,0,0)),f.x),mix(h3_(i+vec3(0,1,0)),h3_(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3_(i+vec3(0,0,1)),h3_(i+vec3(1,0,1)),f.x),mix(h3_(i+vec3(0,1,1)),h3_(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float vKC;gran_();vec2 pu_=((uC0.xy+(vWP.xy-uC0.xy)*uC0.z/(uC0.z-vWP.z))-uMR.xy)/uMR.z;vec3 ph_=texture2D(uPhoto,pu_).rgb;
{float a_=n3_(vWP*.9)*.55+n3_(vWP*2.3)*.3+n3_(vWP*5.1)*.15;
/* fibre di glutine stirate nella pellicola */
float st_=smoothstep(.5,.8,n3_(vec3(vWP.x*.6,vWP.y*3.,vWP.z*.6)+a_*1.5));
vec3 base_=diffuseColor.rgb*mix(.88,1.05,a_);base_=mix(base_,vec3(.66,.42,.18),st_*.42*(1.-vG));
base_=mix(base_,vec3(1.,.93,.76),vG*.9);
/* colore: quello della foto (resa più chiara, perché la luce ora la dà la scena), che vicino alla camera lascia il posto alla parete fine */
vKC=(1.-smoothstep(${(.12 * Rm).toFixed(1)},${(1.5 * Rm).toFixed(1)},length(vViewPosition)));
vec3 pa_=clamp(ph_*1.9+.03,0.,1.);
diffuseColor.rgb=mix(pa_*mix(.92,1.04,a_),base_,vKC);}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
{normal=normalize(normal/max(normal.z,.2)+vec3(-dh_.x,dh_.y,0.));float e_=.3;vec3 q_=vWP*1.9;float b0_=n3_(q_),bx_=n3_(q_+vec3(e_,0,0)),by_=n3_(q_+vec3(0,e_,0));normal=normalize(normal-vec3(bx_-b0_,by_-b0_,0.)*mix(.28,.6,vKC)*(1.-vG*.8));}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
gl_FragColor.rgb*=vAO;
/* da lontano la parete tiene la tinta esatta della foto: la luce 3D aggiunge solo il rilievo */
{vec3 lw_=vec3(.2126,.7152,.0722);float sh_=dot(gl_FragColor.rgb,lw_)/max(dot(diffuseColor.rgb,lw_),.01);vec3 fr_=mix(ph_,dot(ph_,lw_)*vec3(1.95,1.4,.66)*2.1,vG*.75)*(1.+.45*vG)*clamp(sh_/1.5,.25,2.6);gl_FragColor.rgb=mix(ph_,mix(fr_,gl_FragColor.rgb*mix(.9,mix(.5,.54,vG),vKC),vKC),uMix);}`) };
  mat.customProgramCacheKey = () => "cellwall4"; return mat };
  const floor = new THREE.Mesh(pg, wallMat()); floor.frustumCulled = false; floor.renderOrder = -10; floor.visible = false; floor.receiveShadow = true; scene.add(floor);
  /* fibrille di glutine: tese sopra i granuli, che seguono senza mai entrarci, con le estremità che si assottigliano */
  const hAt = (x, y) => { let h = 0; for (const g of near(x, y)) { const dx = x - g.x, dy = y - g.y, d = Math.hypot((dx * g.c + dy * g.s) / g.e, -dx * g.s + dy * g.c) / g.r; if (d < 1) h = Math.max(h, g.h * Math.sqrt(1 - d * d)) } return h };
  /* rete: fili principali su più piani, rami che nascono da un filo e confluiscono in un altro (mai estremità libere), nodi ispessiti */
  const env_ = P2 => { const n = P2.length - 1, H_ = P2.map(([x, y]) => hAt(x, y)), mx = H_.map((_, i) => { let m = 0; for (let q = -5; q <= 5; q++) m = Math.max(m, H_[Math.min(n, Math.max(0, i + q))]); return m });
    return P2.map(([x, y], i) => { let m = 0; for (let q = -6; q <= 6; q++) m += mx[Math.min(n, Math.max(0, i + q))]; return zAt(x, y) + m / 13 }) };
  const tubes = [], MA = [], NP = 150, v3 = ([x, y], z) => new THREE.Vector3(F[0] + x, -(F[1] + y), z);
  const main = (a, off, L, r, lift, soft, wa) => { const wf = lerp(.7, 1.7, R()), ph = R() * 6, w2 = lerp(2.5, 4.5, R()), c = Math.cos(a), s_ = Math.sin(a), X = [];
    for (let i = 0; i <= NP; i++) { const u = i / NP, l = (u - .5) * L, w = off + wa * Math.sin(u * wf * 6.283 + ph) + wa * .22 * Math.sin(u * w2 * 6.283 + ph * 2); X.push([cx + c * l - s_ * w, cy + s_ * l + c * w]) }
    const z = env_(X).map((q, i) => q + r + lift + lift * .35 * Math.sin(i / NP * 7 + ph)), p = X.map((q, i) => v3(q, z[i])), m = { X, z, r, lift, soft }; tubes.push(fibre(p, 280, () => r, soft)); if (!soft) MA.push(m); return m };
  for (let k = 0; k < 17; k++) { const a = k * 1.13 + R() * .8, off = (R() < .5 ? -1 : 1) * (.06 + .94 * Math.pow(R(), 1.15)) * 21, r = k < 5 ? lerp(.13, .19, R()) : lerp(.055, .1, R()), lift = k % 3 === 2 ? lerp(.7, 1.6, R()) : .02, L = lerp(48, 70, R()), wa = lerp(.8, 2.4, R());
    main(a, off, L, r, lift, 0, wa); if (k % 5 === 1) main(a + .035, off + r * 3.2, L, r * .62, lift, 0, wa) }
  for (let n = 0, tr = 0; n < 54 && tr < 3000; tr++) { const A = MA[Math.floor(R() * MA.length)], B_ = MA[Math.floor(R() * MA.length)]; if (A === B_) continue;
    const i = 8 + Math.floor(R() * (NP - 16)), p = A.X[i]; if (Math.hypot(p[0] - cx, p[1] - cy) > (n < 22 ? 11 : 25)) continue;
    const jj = 8 + Math.floor(R() * (NP - 16)), q = B_.X[jj], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < 3.5 || d > (n < 22 ? 9 : 14)) continue;
    const tg = (M_, i_, o_) => { const a = M_.X[i_ - 3], b = M_.X[i_ + 3]; let x = b[0] - a[0], y = b[1] - a[1]; const l = Math.hypot(x, y); x /= l; y /= l; const sg = x * o_[0] + y * o_[1] < 0 ? -1 : 1; return [x * sg, y * sg] };
    const t0 = tg(A, i, [q[0] - p[0], q[1] - p[1]]), t1 = tg(B_, jj, [q[0] - p[0], q[1] - p[1]]), h = d * .42, X = []; for (let u = 0; u <= 60; u++) { const t = u / 60, m = 1 - t, b0 = m * m * m, b1 = 3 * m * m * t, b2 = 3 * m * t * t, b3 = t * t * t; X.push([0, 1].map(e => b0 * p[e] + b1 * (p[e] + t0[e] * h) + b2 * (q[e] - t1[e] * h) + b3 * q[e])) }
    const ev = env_(X), r = Math.min(A.r, B_.r) * lerp(.45, .8, R()), z = ev.map((e, u) => { const t = u / 60, f = Math.min(1, Math.min(t, 1 - t) * 5), lin = lerp(A.z[i], B_.z[jj], t); return lerp(lin, Math.max(e + r, lin), ss(f)) });
    tubes.push(fibre(X.map((e, u) => v3(e, z[u])), 90, (u, L) => r * (1 + .75 * Math.exp(-u * L / (r * 5)) + .75 * Math.exp(-(1 - u) * L / (r * 5))), 0, 12)); n++ }
  for (let k = 0; k < 9; k++) main(k * 2.17 + .4, (k % 2 ? 1 : -1) * lerp(1.5, 17, k / 8), 70, lerp(.13, .25, R()), lerp(1.8, 3.8, R()), 1, lerp(1, 3.5, R()));
  const tm = fibreMat();
  const strands = new THREE.Mesh(mergeGeos(tubes), tm); strands.renderOrder = -9; strands.visible = false; strands.frustumCulled = false; scene.add(strands);
  return {
    D, c: new THREE.Vector3(F[0] + cx, -(F[1] + cy), -D), Rm, U,
    show(on) { floor.visible = on; strands.visible = on && tm.uniforms.uO.value > .005 },
    setMix(m, mg, ms) { U.uMix.value = m; U.uGrow.value = mg; tm.uniforms.uO.value = ms; strands.visible = floor.visible && ms > .005 }
  };

}
function mergeGeos(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index.count }
  const P = new Float32Array(nv * 3), Nn = new Float32Array(nv * 3), I = new Uint32Array(ni), Fa = list[0].attributes.aF ? new Float32Array(nv * 3) : null; let ov = 0, oi = 0;
  for (const g of list) { P.set(g.attributes.position.array, ov * 3); Nn.set(g.attributes.normal.array, ov * 3); if (Fa) Fa.set(g.attributes.aF.array, ov * 3); const ix = g.index.array; for (let i = 0; i < ix.length; i++) I[oi + i] = ix[i] + ov; ov += g.attributes.position.count; oi += ix.length; g.dispose() }
  const m = new THREE.BufferGeometry(); m.setAttribute("position", new THREE.BufferAttribute(P, 3)); m.setAttribute("normal", new THREE.BufferAttribute(Nn, 3)); if (Fa) m.setAttribute("aF", new THREE.BufferAttribute(Fa, 3)); m.setIndex(new THREE.BufferAttribute(I, 1)); return m;
}

/* ======================= 2) lieviti e batteri lattici ======================= */
export function makeLife(env) {
  const sc = new THREE.Scene(), BG = 0xd2ab6e; sc.fog = new THREE.FogExp2(BG, .0042); sc.environment = env;
  { const c = document.createElement("canvas"); c.width = c.height = 512; const q = c.getContext("2d"), g = q.createRadialGradient(200, 190, 10, 256, 256, 420);
    g.addColorStop(0, "#f0d9ac"); g.addColorStop(.6, "#d2ab6e"); g.addColorStop(1, "#a07640"); q.fillStyle = g; q.fillRect(0, 0, 512, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; sc.background = t }
  sc.add(new THREE.HemisphereLight(0xfff6e4, 0x6a4420, .75));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.8); key.position.set(-30, 40, 40); sc.add(key);
  key.castShadow = true; key.shadow.mapSize.set(SMS, SMS); { const c = key.shadow.camera; c.left = c.bottom = -48; c.right = c.top = 48; c.near = 1; c.far = 260 } key.shadow.bias = -.0004; key.shadow.normalBias = .04; key.shadow.radius = 4;
  key.position.set(-60, 80, 90); sc.add(key.target);
  const back = new THREE.DirectionalLight(0xffc888, 1.4); back.position.set(25, -10, -40); sc.add(back);
  const R = rng(17), nz = noise3(3);
  const cam = new THREE.PerspectiveCamera(36, 1, .5, 900);
  /* granuli d'amido e fili di glutine sullo sfondo: l'impasto in cui vivono */
  const gm = rimify(new THREE.MeshPhysicalMaterial({ color: 0xf6e8c8, roughness: .3, clearcoat: .8, clearcoatRoughness: .2, sheen: .5, sheenColor: new THREE.Color(0xffffff), envMapIntensity: .7 }), 0xfff3dc, .35);
  const NGr = 34, gr = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 48, 28), gm, NGr), G = []; gr.castShadow = gr.receiveShadow = true;
  for (let i = 0; i < NGr; i++) { let p; do { p = new THREE.Vector3(lerp(-90, 90, R()), lerp(-60, 60, R()), lerp(-140, 10, R())) } while (Math.abs(p.x) < 22 && Math.abs(p.y) < 16 && p.z > -40);
    G.push({ p, r: lerp(7, 15, R()), f: lerp(.4, .55, R()), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)), w: lerp(-.03, .03, R()) }) }
  sc.add(gr);
  const tubes = []; for (let k = 0; k < 14; k++) { const pts = [], a = new THREE.Vector3(lerp(-120, 120, R()), lerp(-80, 80, R()), lerp(-150, -20, R())), d = new THREE.Vector3(R() - .5, R() - .5, (R() - .5) * .6).normalize(), r = lerp(.9, 2.2, R());
    for (let i = 0; i <= 60; i++) { const s = (i / 60 - .5) * 460; pts.push(a.clone().add(d.clone().multiplyScalar(s)).add(new THREE.Vector3(Math.sin(s * .03 + k) * 9, Math.cos(s * .025 + k * 2) * 9, Math.sin(s * .02 + k * 3) * 6))) }
    tubes.push(fibre(pts, 240, () => r * (k % 4 === 3 ? 1.9 : .8), k % 4 === 3 ? 1 : 0, 20)) }
  { const fm = new THREE.Mesh(mergeGeos(tubes), fibreMat(.0042, BG)); fm.frustumCulled = false; fm.renderOrder = -5; sc.add(fm) }
  /* lieviti: cellula madre ellissoidale con cicatrici di gemmazione, e la figlia che cresce */
  const yg = new THREE.SphereGeometry(1, 168, 112); { const p = yg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), e = 1 + .014 * fbm(nz, x * 2.2, y * 2.2, z * 2.2) + .002 * nz(x * 9, y * 9, z * 9); p.setXYZ(i, x * e * 1.16, y * e, z * e) } yg.computeVertexNormals() }
  /* parete cellulare traslucida: la luce passa e si intravedono vacuolo, nucleo e goccioline */
  const cellMat = (cC, cE, a0) => new THREE.ShaderMaterial({ transparent: true, uniforms: { uC: { value: new THREE.Color(cC) }, uE: { value: new THREE.Color(cE) }, uA: { value: a0 }, uFC: { value: new THREE.Color(BG) } },
    vertexShader: `varying vec3 vN,vV,vP;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;vP=position;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform vec3 uC,uE,uFC;uniform float uA;varying vec3 vN,vV,vP;void main(){vec3 n=normalize(vN),v=normalize(vV);float c=clamp(dot(n,v),0.,1.),x=sqrt(1.-c*c);
/* contorno scuro della parete, subito dentro un anello chiaro di rifrazione, al centro la cellula è trasparente */
float edge=smoothstep(.86,.975,x),ring=smoothstep(.62,.8,x)*(1.-smoothstep(.8,.9,x));vec3 L=normalize(vec3(-.45,.65,.6));
vec3 col=uC*(.72+.34*max(dot(n,L),0.));col=mix(col,vec3(1.,.95,.8),ring*.6);col=mix(col,uE,edge*.9);float a=mix(uA+.25*ring,.97,edge);
float sp=pow(max(dot(reflect(-v,n),L),0.),60.)*.8;col+=sp;a=max(a,sp);
float d=length(vV);col=mix(col,uFC,1.-exp(-d*d*.0000176));gl_FragColor=vec4(col,a);}` });
  const ym = cellMat(0xf0c270, 0x6b3a0c, .5), orgV = cellMat(0xfff3d8, 0xb07a34, .55), orgN = new THREE.MeshStandardMaterial({ color: 0xa8692c, roughness: .5 }), orgL = new THREE.MeshStandardMaterial({ color: 0xc8842c, roughness: .3 }); orgV.depthWrite = false;
  const sg = new THREE.SphereGeometry(1, 32, 20);
  const scarM = new THREE.MeshPhysicalMaterial({ color: 0xb98a46, roughness: .55, clearcoat: .2 });
  const Y = [], YP = [[0, 0, 0, 5.2], [-21, 11, -16, 4.6], [24, -9, -24, 4.8], [-14, -15, -6, 4.2], [17, 15, -40, 4.9], [-36, -4, -52, 5], [40, 24, -70, 4.6], [-6, 30, -64, 4.5], [8, -30, -46, 4.7], [-48, 30, -95, 5]];
  for (const [x, y, z, s] of YP) { const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); const m = new THREE.Mesh(yg, ym); m.castShadow = m.receiveShadow = true; g.add(m);
    { const v = new THREE.Mesh(sg, orgV); v.renderOrder = -1; v.scale.set(.46, .42, .42); v.position.set(.18, .08, 0); g.add(v); const n = new THREE.Mesh(sg, orgN); n.scale.setScalar(.24); n.position.set(-.42, -.12, .2); g.add(n);
      for (let k = 0; k < 13; k++) { const l = new THREE.Mesh(sg, orgL); l.scale.setScalar(lerp(.05, .09, R())); l.position.set(lerp(-.6, .6, R()), lerp(-.5, .5, R()), lerp(-.5, .5, R())); g.add(l) } }
    for (let k = 0; k < 0; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(.11, .025, 10, 32), scarM), n = new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(); t.position.copy(n.clone().multiply(new THREE.Vector3(1.16, 1, 1)).multiplyScalar(1.0)); t.lookAt(t.position.clone().multiplyScalar(2)); g.add(t) }
    const bud = new THREE.Mesh(yg, ym); bud.castShadow = bud.receiveShadow = true; const dir = new THREE.Vector3(R() < .5 ? 1 : -1, lerp(-.5, .5, R()), lerp(-.3, .6, R())).normalize(); g.add(bud);
    g.rotation.set(R() * 3, R() * 3, R() * 3); sc.add(g); Y.push({ g, bud, dir, ph: R(), per: lerp(5.5, 8, R()), sp: lerp(-.08, .08, R()), p0: g.position.clone(), s }) }
  /* batteri lattici: bastoncelli, spesso in coppia o in catenella; alcuni si stanno dividendo */
  const NB = 190, bm = rimify(new THREE.MeshPhysicalMaterial({ color: 0xd88270, roughness: .36, transmission: .4, thickness: .8, ior: 1.38, attenuationColor: new THREE.Color(0xb04a38), attenuationDistance: 2.5, clearcoat: .45, clearcoatRoughness: .3, sheen: .7, sheenColor: new THREE.Color(0xffd0c0), envMapIntensity: .6 }), 0xff9a80, .3);
  const ba = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.5, 2.6, 10, 20), bm, NB), B = [];
  for (let i = 0; i < NB; i++) { let p; do { p = new THREE.Vector3(lerp(-70, 70, R()), lerp(-45, 45, R()), lerp(-120, 12, R())) } while (YP.some(([x, y, z, s]) => Math.hypot(p.x - x, p.y - y, p.z - z) < s * 1.9) || (Math.abs(p.x) < 9 && Math.abs(p.y) < 8 && p.z > -12));
    B.push({ p, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)), ax: new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(), w: lerp(.1, .35, R()), ph: R() * 6, pair: R() < .4, len: lerp(.85, 1.2, R()), div: R() }) }
  const NBI = NB * 2; const bi = new THREE.InstancedMesh(ba.geometry, bm, NBI); bi.castShadow = bi.receiveShadow = true; sc.add(bi);
  /* zuccheri (maltosio) che vanno verso i lieviti; CO2 che esce; acidi lattico (arancio) e acetico (verde) dai batteri */
  const SU = glowPoints(420, 0x4fb0e8, .62), AL = glowPoints(360, 0xf07a12, .62), AC = glowPoints(240, 0x2fa35a, .62); sc.add(SU.p, AL.p, AC.p);
  const sug = []; for (let i = 0; i < 420; i++) { const y = Y[i % 6], d = new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(); sug.push({ y, d, r0: lerp(14, 30, R()), ph: R(), per: lerp(3.5, 6, R()) }) }
  const acd = []; for (let i = 0; i < 600; i++) { const b = B[Math.floor(R() * NB)], d = new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(); acd.push({ b, d, ph: R(), per: lerp(3, 5, R()), sp: lerp(4, 9, R()) }) }
  const NC = 140, co = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 32, 20), bubbleMat(), NC); co.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NC * 3), 3); sc.add(co);
  const cb = []; for (let i = 0; i < NC; i++) { const y = Y[i % 8], d = new THREE.Vector3(R() - .5, R() - .5 + .3, R() - .5).normalize(); cb.push({ y, d, ph: R(), per: lerp(3.5, 5.5, R()), r: lerp(.5, 1.4, R()) }) }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), Q2 = new THREE.Quaternion();
  const wp = new THREE.Vector3(), HB = new THREE.Vector3(8.5, -5, 10), hero = HB.clone(), look = new THREE.Vector3();
  B[0] = { p: HB, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(.35, .2, 1.05)), ax: new THREE.Vector3(0, 1, 0), w: .12, ph: 0, pair: false, len: 1.15, div: 0, still: 1 };
  function update(t, W, H, dpr, zoom) {
    cam.aspect = W / H; cam.updateProjectionMatrix();
    /* camera: avanza verso il lievito al centro, che resta un po' a destra (i testi stanno in basso a sinistra) */
    key.target.position.set(0, 0, -10); key.position.set(-60, 80, 80);
    sc.fog.density = .0042 * Math.min(1, 64 / (64 * Math.exp(-zoom)));
    const d = 64 * Math.exp(-zoom); cam.position.set(-d * .1 - 3.5 * (W > H ? 1 : .2), -d * .05 - 1, d + 2); cam.lookAt(-3.5 * (W > H ? 1 : .2) + 0, -1, 0);
    /* finale: la camera punta un batterio lattico in divisione e ci arriva addosso */
    hero.set(HB.x + Math.sin(t * .23) * 1.6 * 0, HB.y, HB.z); { const e = ss((t - 22.8) / 3.4), k = Math.exp(-2.3 * e); cam.getWorldDirection(V); look.copy(cam.position).addScaledVector(V, 30); cam.position.sub(hero).multiplyScalar(k).add(hero); look.lerp(hero, ss((t - 22.8) / 2.2)); cam.lookAt(look) }
    cam.updateMatrixWorld();
    const sc_ = H * dpr / (2 * Math.tan(18 * Math.PI / 180)); for (const g of [SU, AL, AC]) g.m.uniforms.uScale.value = sc_;
    for (let i = 0; i < NGr; i++) { const o = G[i]; Q2.setFromAxisAngle(V.set(0, 1, 0), t * o.w); Q.copy(o.q).multiply(Q2); S.set(o.r * 1.15, o.r, o.r * o.f); M.compose(o.p, Q, S); gr.setMatrixAt(i, M) } gr.instanceMatrix.needsUpdate = true;
    /* gemmazione: la figlia nasce, cresce fino a 2/3 della madre, poi si stacca e ricomincia */
    for (const y of Y) { const c = ((t / y.per + y.ph) % 1 + 1) % 1, gR = ss(c / .8) * .66, sep = ss((c - .8) / .2);
      y.bud.visible = gR > .02; y.bud.scale.setScalar(Math.max(.001, gR)); y.bud.position.copy(y.dir).multiply(V.set(1.16, 1, 1)).multiplyScalar(.92 + gR * .92 + sep * .9);
      y.g.rotation.y += 0; y.g.quaternion.setFromEuler(new THREE.Euler(y.ph * 6 + t * y.sp, y.ph * 9 + t * y.sp * .7, y.ph * 3));
      y.g.position.set(y.p0.x + Math.sin(t * .21 + y.ph * 9) * .8, y.p0.y + Math.sin(t * .17 + y.ph * 7) * .8, y.p0.z) }
    let n = 0; for (let i = 0; i < NB; i++) { const o = B[i];
      wp.set(o.p.x + Math.sin(t * .23 + o.ph) * 1.6 + Math.sin(t * .51 + o.ph * 2) * .6, o.p.y + Math.cos(t * .19 + o.ph * 3) * 1.6, o.p.z + Math.sin(t * .13 + o.ph) * 1.2); if (o.still) wp.copy(o.p);
      Q2.setFromAxisAngle(o.ax, t * o.w + o.ph); Q.copy(o.q).multiply(Q2);
      const L = o.len * (o.pair ? 1 : 1 + .35 * ss(((t * .12 + o.div) % 1))), gap = o.pair ? 3.55 * o.len : 0;
      S.set(1, L, 1); V.set(0, gap / 2, 0).applyQuaternion(Q);
      M.compose(wp.clone().add(V), Q, S); bi.setMatrixAt(n++, M);
      if (o.pair) { M.compose(wp.clone().sub(V), Q, S); bi.setMatrixAt(n++, M) } }
    bi.count = n; bi.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < sug.length; i++) { const o = sug[i], c = ((t / o.per + o.ph) % 1 + 1) % 1, yp = o.y.g.position, r = o.y.s * 1.05 + o.r0 * (1 - ss(c));
      SU.P[i * 3] = yp.x + o.d.x * r; SU.P[i * 3 + 1] = yp.y + o.d.y * r; SU.P[i * 3 + 2] = yp.z + o.d.z * r; SU.A[i] = ss(c / .15) * (1 - ss((c - .85) / .15)) }
    SU.p.geometry.attributes.position.needsUpdate = SU.p.geometry.attributes.a.needsUpdate = true;
    for (let i = 0; i < acd.length; i++) { const o = acd[i], c = ((t / o.per + o.ph) % 1 + 1) % 1, g = i % 5 < 3 ? AL : AC, j = i % 5 < 3 ? Math.floor(i / 5) * 3 + i % 5 : Math.floor(i / 5) * 2 + (i % 5 - 3);
      const bp = o.b.p, r = 1.5 + c * o.sp; g.P[j * 3] = bp.x + Math.sin(t * .23 + o.b.ph) * 1.6 + o.d.x * r; g.P[j * 3 + 1] = bp.y + Math.cos(t * .19 + o.b.ph * 3) * 1.6 + o.d.y * r; g.P[j * 3 + 2] = bp.z + o.d.z * r; g.A[j] = ss(c / .1) * (1 - ss((c - .6) / .4)) * .9 }
    for (const g of [AL, AC]) g.p.geometry.attributes.position.needsUpdate = g.p.geometry.attributes.a.needsUpdate = true;
    for (let i = 0; i < NC; i++) { const o = cb[i], c = ((t / o.per + o.ph) % 1 + 1) % 1, yp = o.y.g.position, rr = o.y.s * (1.05 + c * 2.2);
      V.set(yp.x + o.d.x * rr, yp.y + o.d.y * rr + c * c * 6, yp.z + o.d.z * rr); const rad = o.r * (.35 + c * .9); S.set(rad, rad, rad); M.compose(V, Q.identity(), S); co.setMatrixAt(i, M); co.instanceColor.setXYZ(i, ss(c / .12) * (1 - ss((c - .8) / .2)), 0, 0) }
    co.instanceMatrix.needsUpdate = true; co.instanceColor.needsUpdate = true;
    return cam;
  }
  return { scene: sc, update, hero };
}

/* ======================= 3) molecole: acido lattico, acido acetico, acqua, ioni H+ ======================= */
export function makeMolecules(env) {
  const sc = new THREE.Scene(); sc.environment = env;
  { const c = document.createElement("canvas"); c.width = c.height = 512; const q = c.getContext("2d"), g = q.createRadialGradient(256, 230, 20, 256, 256, 380);
    g.addColorStop(0, "#4a2c15"); g.addColorStop(.55, "#2a170b"); g.addColorStop(1, "#140b05"); q.fillStyle = g; q.fillRect(0, 0, 512, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; sc.background = t }
  sc.fog = new THREE.Fog(0x1e1108, 40, 120);
  sc.add(new THREE.HemisphereLight(0xffe8cc, 0x2a1808, 1.1));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.6); key.position.set(-40, 60, 60); sc.add(key);
  key.castShadow = true; key.shadow.mapSize.set(SMS, SMS); { const c = key.shadow.camera; c.left = c.bottom = -40; c.right = c.top = 40; c.near = 1; c.far = 220 } key.shadow.bias = -.0005; key.shadow.normalBias = .03; key.shadow.radius = 3;
  const rim = new THREE.DirectionalLight(0xffa860, 1.6); rim.position.set(25, 5, -30); sc.add(rim);
  const cam = new THREE.PerspectiveCamera(36, 1, .3, 400), R = rng(29);
  /* geometrie approssimate reali (Å): ogni atomo [elemento, x, y, z]; legami tra indici */
  const H2O = { a: [["O", 0, 0, 0], ["H", .76, .59, 0], ["H", -.76, .59, 0]], b: [[0, 1], [0, 2]] };
  const ACE = { a: [["C", 0, 0, 0], ["C", 1.52, 0, 0], ["O", 2.13, 1.06, 0], ["O", 2.13, -1.15, 0], ["H", 3.08, -1.0, 0], ["H", -.38, 1.03, 0], ["H", -.38, -.52, .89], ["H", -.38, -.52, -.89]], b: [[0, 1], [1, 2], [1, 3], [3, 4], [0, 5], [0, 6], [0, 7]], acid: 4, dbl: [[1, 2]] };
  const LAC = { a: [["C", 0, 0, 0], ["O", .62, 1.05, 0], ["O", .62, -1.13, 0], ["H", 1.58, -1.0, 0], ["C", -1.53, 0, 0], ["O", -2.03, -.06, 1.32], ["H", -2.98, -.1, 1.3], ["H", -1.88, .93, -.45], ["C", -2.08, -1.2, -.78], ["H", -3.17, -1.2, -.78], ["H", -1.73, -2.13, -.33], ["H", -1.73, -1.17, -1.81]], b: [[0, 1], [0, 2], [2, 3], [0, 4], [4, 5], [5, 6], [4, 7], [4, 8], [8, 9], [8, 10], [8, 11]], acid: 3, dbl: [[0, 1]] };
  const mols = []; const add = (T, n, k) => { for (let i = 0; i < n; i++) { let p; do { p = new THREE.Vector3(lerp(-34, 34, R()), lerp(-21, 21, R()), lerp(-60, 8, R())) } while (mols.some(m => m.p.distanceTo(p) < (m.k === "w" && k === "w" ? 3.4 : 5.5)));
    mols.push({ T, k, p, ax: new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(), w: lerp(.15, .45, R()) * (R() < .5 ? -1 : 1), q0: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)), ph: R() * 6, td: 25.3 + R() * 3.4 + (i % 3) * .2 }) } };
  add(LAC, 11, "l"); add(ACE, 9, "a"); add(H2O, 95, "w");
  /* molecola protagonista al centro: acido lattico, che cede il suo H+ davanti alla camera */
  mols.unshift({ T: LAC, k: "l", p: new THREE.Vector3(2.5, .5, 0), ax: new THREE.Vector3(.3, 1, .2).normalize(), w: .22, q0: new THREE.Quaternion().setFromEuler(new THREE.Euler(.3, -.5, .2)), ph: 0, td: 26.6, hero: 1 });
  const EL = { O: [0xe0483c, .58], C: [0x3a3f4b, .6], H: [0xf4f1ea, .36] }, cnt = { O: 0, C: 0, H: 0 }; let nb = 0;
  for (const m of mols) { for (const a of m.T.a) cnt[a[0]]++; nb += m.T.b.length + (m.T.dbl ? m.T.dbl.length : 0) }
  const sph = new THREE.SphereGeometry(1, 40, 24), IM = {};
  for (const e in EL) { const mt = new THREE.MeshPhysicalMaterial({ color: EL[e][0], roughness: e === "C" ? .3 : .22, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: 1.1, sheen: e === "H" ? .3 : 0 });
    IM[e] = new THREE.InstancedMesh(sph, mt, cnt[e]); IM[e].castShadow = IM[e].receiveShadow = true; sc.add(IM[e]) }
  const bondM = new THREE.MeshPhysicalMaterial({ color: 0xd9d3c8, roughness: .3, clearcoat: .8, envMapIntensity: .9 });
  const BI = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 20, 1), bondM, nb); BI.castShadow = BI.receiveShadow = true; sc.add(BI);
  /* ioni H+: sfera luminosa con alone e la scritta */
  const acids = mols.filter(m => m.T.acid != null);
  const HP = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe6a0).multiplyScalar(1.15) }), acids.length); sc.add(HP);
  const HG = glowPoints(acids.length, 0xffc860, 5.5); sc.add(HG.p);
  const lab = (() => { const c = document.createElement("canvas"); c.width = 256; c.height = 128; const q = c.getContext("2d"); q.font = "700 84px Outfit, system-ui, sans-serif"; q.textAlign = "center"; q.textBaseline = "middle";
    q.lineWidth = 10; q.strokeStyle = "rgba(60,30,8,.85)"; q.strokeText("H⁺", 128, 68); q.fillStyle = "#fff1c8"; q.fillText("H⁺", 128, 68); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t })();
  const labels = acids.map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: lab, transparent: true, depthWrite: false, depthTest: false })); s.scale.set(2.6, 1.3, 1); s.renderOrder = 10; sc.add(s); return s });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), V2 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const A = [];
  function update(t, W, H, dpr, zoom) {
    cam.aspect = W / H; cam.updateProjectionMatrix();
    const d = 34 * Math.exp(-zoom), ox = W > H ? -4 : 0; cam.position.set(ox + d * .08, d * .05, d + 6); cam.lookAt(ox, 0, 0); sc.fog.near = Math.max(40, d * 1.15); sc.fog.far = Math.max(120, d + 90);
    HG.m.uniforms.uScale.value = H * dpr / (2 * Math.tan(18 * Math.PI / 180));
    const c = { O: 0, C: 0, H: 0 }; let b = 0, h = 0;
    for (const m of mols) {
      Q2.setFromAxisAngle(m.ax, t * m.w + m.ph); Q.copy(m.q0).multiply(Q2);
      const P0 = V2.set(m.p.x + Math.sin(t * .2 + m.ph) * .8, m.p.y + Math.cos(t * .17 + m.ph * 2) * .8, m.p.z + Math.sin(t * .11 + m.ph * 3) * .6).clone();
      const rel = m.T.acid != null ? ss((t - m.td) / 1.6) : 0; /* 0 = legato, 1 = H+ libero */
      A.length = 0; for (const a of m.T.a) A.push(new THREE.Vector3(a[1], a[2], a[3]).applyQuaternion(Q).add(P0));
      if (m.T.acid != null) { const ai = m.T.acid, oi = m.T.b.find(([x, y]) => y === ai)[0], dir = A[ai].clone().sub(A[oi]).normalize();
        const hp = A[ai].clone().add(dir.multiplyScalar(rel * 4.5 + rel * rel * 2)).add(V.set(0, rel * 1.2, 0));
        S.setScalar(EL.H[1] * (1 + rel * .25)); M.compose(hp, Q, S); HP.setMatrixAt(h, M);
        HG.P[h * 3] = hp.x; HG.P[h * 3 + 1] = hp.y; HG.P[h * 3 + 2] = hp.z; HG.A[h] = ss((rel - .15) / .5) * (m.hero ? 1.2 : .85);
        labels[h].position.copy(hp).add(V.set(0, 1.25, 0)); labels[h].material.opacity = ss((rel - .45) / .4); labels[h].visible = rel > .45; h++ }
      m.T.a.forEach((a, i) => { if (i === m.T.acid) return; const e = a[0]; S.setScalar(EL[e][1]); M.compose(A[i], Q, S); IM[e].setMatrixAt(c[e]++, M) });
      const bond = (i, j, off, k) => { const p1 = A[i], p2 = A[j], mid = V.copy(p1).add(p2).multiplyScalar(.5), dir = p2.clone().sub(p1), L = dir.length(); dir.normalize();
        const qb = new THREE.Quaternion().setFromUnitVectors(Y, dir); if (off) mid.add(new THREE.Vector3(0, 0, 1).applyQuaternion(Q).cross(dir).normalize().multiplyScalar(off));
        S.set(.13 * k, L * k, .13 * k); M.compose(mid, qb, S); BI.setMatrixAt(b++, M) };
      for (const [i, j] of m.T.b) { const k = j === m.T.acid ? 1 - ss(rel / .35) : 1; bond(i, j, m.T.dbl && m.T.dbl.some(([x, y]) => x === i && y === j) ? .17 : 0, Math.max(.001, k)) }
      if (m.T.dbl) for (const [i, j] of m.T.dbl) bond(i, j, -.17, 1);
    }
    for (const e in IM) { IM[e].count = c[e]; IM[e].instanceMatrix.needsUpdate = true } BI.count = b; BI.instanceMatrix.needsUpdate = true; HP.instanceMatrix.needsUpdate = true;
    HG.p.geometry.attributes.position.needsUpdate = HG.p.geometry.attributes.a.needsUpdate = true;
    return cam;
  }
  return { scene: sc, update };
}
