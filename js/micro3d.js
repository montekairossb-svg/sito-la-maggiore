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
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(col) }, uS: { value: size }, uScale: { value: 500 }, uOp: { value: 1 } },
    vertexShader: `attribute float a;uniform float uS,uScale;varying float vA;void main(){vA=a;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(uS*uScale/-mv.z,1.,96.)*step(.001,a);}`,
    fragmentShader: `uniform vec3 uC;uniform float uOp;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float core=smoothstep(.42,.3,r),halo=pow(1.-r,2.)*.55;
gl_FragColor=vec4(mix(uC,vec3(1.),core*.55)*(core+halo)*vA*uOp,1.);}` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return { p, P, A, m };
}

/* ======================= 1) la cella: l'alveolo diventa una cavità 3D ======================= */
const SMS = Math.min(screen.width, screen.height) < 600 ? 1024 : 2048;
export function makeCell(scene, o) {
  /* o: {F:[x,y] base, holes:{main:{p,s}}, env} — unità: pixel della foto base, y in su = -y foto */
  const pp = o.holes.main.p, sp = o.holes.main.s, N = pp.length, F = o.F;
  let ax = 0, ay = 0, A2 = 0; for (let i = 0; i < N; i++) { const [x, y] = pp[i], [x1, y1] = pp[(i + 1) % N], c = x * y1 - x1 * y; A2 += c; ax += (x + x1) * c; ay += (y + y1) * c }
  const cx = ax / (3 * A2), cy = ay / (3 * A2); /* baricentro dell'alveolo (rispetto a F) */
  let Rm = 0; for (const [x, y] of pp) Rm += Math.hypot(x - cx, y - cy) / N;
  const D = Rm * 1.05, nz = noise3(7);
  const at = (arr, u) => { const f = ((u % 1) + 1) % 1 * N, i = Math.floor(f), j = (i + 1) % N, k = f - i; return [lerp(arr[i][0], arr[j][0], k), lerp(arr[i][1], arr[j][1], k)] };
  /* superficie della cavità: u = giro lungo il contorno, v = 0 (bordo, forma vera) → 1 (fondo) */
  const bumpA = .045 * Rm;
  const P = (u, v) => { const a = at(pp, u), b = at(sp, u), w = ss(v / .22), ph = v * Math.PI / 2, k = Math.cos(ph);
    let x = cx + lerp(a[0] - cx, b[0] - cx, w) * k, y = cy + lerp(a[1] - cy, b[1] - cy, w) * k, z = -D * Math.sin(ph);
    const e = Math.sin(ph) * bumpA * fbm(nz, x * .09, y * .09, z * .09); z += e;
    return new THREE.Vector3(F[0] + x, -(F[1] + y), z) };
  const sAt0 = th => { let best = 0, bd = 9; for (let i = 0; i < N; i++) { const a = Math.atan2(sp[i][1] - cy, sp[i][0] - cx), d = Math.abs(Math.atan2(Math.sin(a - th), Math.cos(a - th))); if (d < bd) { bd = d; best = Math.hypot(sp[i][0] - cx, sp[i][1] - cy) } } return best };
  /* griglia della superficie tra v0 e v1 (la parte bassa, dove arriva la camera, è molto più fitta) */
  const grid = (v0, v1, NU, NV) => { const pos = new Float32Array(NU * (NV + 1) * 3);
    for (let j = 0; j <= NV; j++) for (let i = 0; i < NU; i++) { const q = P(i / NU, lerp(v0, v1, j / NV)); pos.set([q.x, q.y, q.z], (j * NU + i) * 3) }
    const idx = new Uint32Array(NU * NV * 6); let o_ = 0; for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * NU + i, b = j * NU + (i + 1) % NU, c = a + NU, d = b + NU; idx.set([a, c, b, b, c, d], o_); o_ += 6 }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    const n = g.attributes.normal; let s = 0; for (let i = 0; i < n.count; i++) s += n.getZ(i); if (s < 0) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); return g };
  const VS = .56, geo = grid(0, VS + .01, N * 2, 70), pg = grid(VS, 1, 720, 200);
  /* granuli d'amido sul fondo: la pellicola di glutine li ricopre, così diventano rilievi lisci (lenticolari grandi e tondi piccoli) */
  const R = rng(5), GR = [], cell_ = 2.5, bins = new Map();
  { let tries = 0; while (GR.length < 700 && tries++ < 20000) { const big = GR.length < 330, r = big ? lerp(.85, 1.6, R()) : lerp(.42, .7, R()), a = R() * 6.283, q = Math.sqrt(R()) * .72;
      const th = a, rr = q * sAt0(th), x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr;
      if (GR.some(g => Math.hypot(g.x - x, g.y - y) < (g.r + r) * .92)) continue;
      const e = lerp(1, 1.3, R()), an = R() * 3.14; GR.push({ x, y, r, h: r * (big ? lerp(.42, .55, R()) : lerp(.6, .8, R())), e, c: Math.cos(an), s: Math.sin(an) }) } }
  for (const g of GR) { const k = Math.floor(g.x / cell_) + "," + Math.floor(g.y / cell_); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(g) }
  { const p = pg.attributes.position, n0 = pg.attributes.normal, B = new Float32Array(p.count), Gm = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) - F[0], y = -p.getY(i) - F[1]; let h = 0, gm = 0;
      const bx = Math.floor(x / cell_), by = Math.floor(y / cell_);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = bins.get((bx + a) + "," + (by + b)); if (!L) continue;
        for (const g of L) { const dx = x - g.x, dy = y - g.y, u = (dx * g.c + dy * g.s) / g.e, v = -dx * g.s + dy * g.c, d = Math.hypot(u, v) / g.r;
          if (d < 1.25) { const cap = d < 1 ? Math.sqrt(1 - d * d) : 0, skirt = ss((1.25 - d) / .5) * .18, hh = g.h * Math.max(cap, skirt); if (hh > h) { h = hh; gm = ss((1 - d) / .25) } } } }
      const fe = ss((Math.floor(i / 720) / 200) / .12); B[i] = h * fe; Gm[i] = gm * fe }
    /* occlusione di contatto calcolata dalla forma: le valli tra i granuli e i punti in cui si toccano restano in ombra */
    { const NUf = 720, NVf = Math.round(p.count / NUf), bl = new Float32Array(p.count), tmpA = new Float32Array(p.count), Rw = 7;
      for (let j = 0; j < NVf; j++) { let acc = 0; for (let k = -Rw; k <= Rw; k++) acc += B[j * NUf + ((k + NUf) % NUf)]; for (let i = 0; i < NUf; i++) { tmpA[j * NUf + i] = acc / (2 * Rw + 1); acc += B[j * NUf + (i + Rw + 1) % NUf] - B[j * NUf + (i - Rw + NUf) % NUf] } }
      for (let i = 0; i < NUf; i++) for (let j = 0; j < NVf; j++) { let acc = 0, n = 0; for (let k = -Rw; k <= Rw; k++) { const jj = j + k; if (jj < 0 || jj >= NVf) continue; acc += tmpA[jj * NUf + i]; n++ } bl[j * NUf + i] = acc / n }
      const AOv = new Float32Array(p.count); for (let i = 0; i < p.count; i++) AOv[i] = 1 - Math.min(.62, Math.max(0, (bl[i] - B[i]) * 1.4 + (Gm[i] < .05 && bl[i] > .05 ? .12 : 0)));
      pg.setAttribute("aAO", new THREE.BufferAttribute(AOv, 1)) }
    pg.setAttribute("aB", new THREE.BufferAttribute(B, 1)); pg.setAttribute("aG", new THREE.BufferAttribute(Gm, 1)); pg.setAttribute("aN0", n0.clone());
    /* normali con i rilievi a piena altezza */
    const tmp = pg.clone(), tp = tmp.attributes.position; for (let i = 0; i < tp.count; i++) tp.setXYZ(i, tp.getX(i) + n0.getX(i) * B[i], tp.getY(i) + n0.getY(i) * B[i], tp.getZ(i) + n0.getZ(i) * B[i]);
    tmp.computeVertexNormals(); const tn = tmp.attributes.normal; let s = 0; for (let i = 0; i < tn.count; i++) s += tn.getZ(i); if (s < 0) for (let i = 0; i < tn.count; i++) tn.setXYZ(i, -tn.getX(i), -tn.getY(i), -tn.getZ(i));
    pg.setAttribute("normal", tn); pg.setAttribute("position", tp); }
  /* materiale: la foto proiettata dalla camera del passaggio (identica a ciò che si vedeva), che si trasforma nella parete vera della bolla */
  const U = { uPhoto: { value: null }, uPV: { value: new THREE.Matrix4() }, uMix: { value: 0 }, uGrow: { value: 0 } };
  const wallMat = patch => { const mat = new THREE.MeshPhysicalMaterial({ color: 0xf2c47c, roughness: .5, clearcoat: .25, clearcoatRoughness: .35, sheen: .35, sheenColor: new THREE.Color(0xffd28a), sheenRoughness: .55, envMapIntensity: .25, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uPV;uniform float uGrow;varying vec4 vPP;varying vec3 vWP;varying float vG,vAO;" + (patch ? "attribute float aB,aG,aAO;attribute vec3 aN0;" : ""))
      
      .replace("#include <begin_vertex>", patch ? "#include <begin_vertex>\nvG=aG*uGrow;vAO=mix(1.,aAO,uGrow);" : "#include <begin_vertex>\nvG=0.;vAO=1.;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvPP=uPV*modelMatrix*vec4(transformed,1.);vWP=(modelMatrix*vec4(transformed,1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
uniform sampler2D uPhoto;uniform float uMix;varying vec4 vPP;varying vec3 vWP;varying float vG,vAO;
float h3_(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3_(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3_(i),h3_(i+vec3(1,0,0)),f.x),mix(h3_(i+vec3(0,1,0)),h3_(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3_(i+vec3(0,0,1)),h3_(i+vec3(1,0,1)),f.x),mix(h3_(i+vec3(0,1,1)),h3_(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
vec2 pu_=vPP.xy/vPP.w*.5+.5;vec3 ph_=texture2D(uPhoto,pu_).rgb;
{float a_=n3_(vWP*.9)*.55+n3_(vWP*2.3)*.3+n3_(vWP*5.1)*.15;
/* fibre di glutine stirate nella pellicola */
float st_=smoothstep(.5,.8,n3_(vec3(vWP.x*.6,vWP.y*3.,vWP.z*.6)+a_*1.5));
vec3 base_=diffuseColor.rgb*mix(.88,1.05,a_);base_=mix(base_,vec3(.66,.42,.18),st_*.42*(1.-vG));
base_=mix(base_,vec3(.99,.88,.66),vG*.6);
/* colore: quello della foto (resa più chiara, perché la luce ora la dà la scena), che vicino alla camera lascia il posto alla parete fine */
float kC_=1.-smoothstep(${(.4 * Rm).toFixed(1)},${(1.7 * Rm).toFixed(1)},length(vViewPosition));
vec3 pa_=clamp(ph_*1.9+.03,0.,1.);
diffuseColor.rgb=mix(pa_*mix(.92,1.04,a_),base_,kC_);}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
{float e_=.3;vec3 q_=vWP*1.9;float b0_=n3_(q_),bx_=n3_(q_+vec3(e_,0,0)),by_=n3_(q_+vec3(0,e_,0));normal=normalize(normal-vec3(bx_-b0_,by_-b0_,0.)*.7*(1.-vG*.8));}`)
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>
gl_FragColor.rgb*=vAO;gl_FragColor.rgb=mix(ph_,gl_FragColor.rgb,uMix);`) };
  mat.customProgramCacheKey = () => "cellwall" + (patch ? 1 : 0); return mat };
  const bowl = new THREE.Mesh(geo, wallMat(false)); bowl.renderOrder = -10; bowl.visible = false; scene.add(bowl);
  const floor = new THREE.Mesh(pg, wallMat(true)); floor.renderOrder = -10; floor.visible = false; floor.castShadow = floor.receiveShadow = true; bowl.receiveShadow = true; scene.add(floor);
  /* fibrille di glutine: sottili, adagiate nella pellicola e tese tra i granuli */
  const tubes = [];
  const lift = (u, v, r) => { const p = P(u, v), du = P(u + .002, v).sub(P(u - .002, v)), dv = P(u, Math.min(1, v + .004)).sub(P(u, Math.max(0, v - .004))), n = du.cross(dv).normalize(); if (n.z < 0) n.negate(); return p.add(n.multiplyScalar(r * .1)) };
  for (let k = 0; k < 0; k++) {
    const r = k < 5 ? lerp(.2, .3, R()) : lerp(.07, .14, R());
    const u0 = R(), du = lerp(.18, .55, R()) * (R() < .5 ? -1 : 1), v0 = lerp(.2, .6, R()), dv = lerp(-.15, .2, R()), wa = lerp(.02, .05, R()), wf = lerp(2, 5, R()), ph = R() * 6;
    const pts = []; for (let i = 0; i <= 90; i++) { const s = i / 90, v = cl(v0 + dv * s + wa * Math.sin(s * wf * 6.283 + ph)); pts.push(lift(u0 + du * s, Math.min(VS + .05, v), r)) }
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, r, 8, false));
  }
  /* sul fondo: fibrille che passano tra i granuli (seguono l'altezza della pellicola) */
  const hAt = (x, y) => { let h = 0; const L = bins.get(Math.floor(x / cell_) + "," + Math.floor(y / cell_)) || []; for (const g of L) { const dx = x - g.x, dy = y - g.y, d = Math.hypot((dx * g.c + dy * g.s) / g.e, -dx * g.s + dy * g.c) / g.r; if (d < 1) h = Math.max(h, g.h * Math.sqrt(1 - d * d)) } return h };
  const onFloor = (x, y, r) => { const th = Math.atan2(y - cy, x - cx), q = Math.min(.8, Math.hypot(x - cx, y - cy) / sAt0(th)), ph = Math.acos(q), z0 = -D * Math.sin(ph), e = Math.sin(ph) * bumpA * fbm(nz, x * .09, y * .09, z0 * .09);
    return new THREE.Vector3(F[0] + x, -(F[1] + y), z0 + e + r * .25 + hAt(x, y) * .55) };
  for (let k = 0; k < 60; k++) { const r = k < 10 ? lerp(.16, .24, R()) : lerp(.07, .12, R()), a = R() * Math.PI, off = lerp(-.5, .5, R()) * Rm, L = Rm * lerp(.6, 1.2, R()), wa = lerp(.6, 2, R()), wf = lerp(1.5, 4, R()), ph = R() * 6;
    const c = Math.cos(a), s_ = Math.sin(a), pts = [];
    /* solo il tratto che resta sul fondo (niente fili ammassati sul bordo) */
    let run = [], best = [];
    for (let i = 0; i <= 160; i++) { const l = (i / 160 - .5) * L, w = off + wa * Math.sin(i / 160 * wf * 6.283 + ph), x = cx + c * l - s_ * w, y = cy + s_ * l + c * w;
      if (Math.hypot(x - cx, y - cy) / sAt0(Math.atan2(y - cy, x - cx)) < .74) run.push(onFloor(x, y, r)); else { if (run.length > best.length) best = run; run = [] } }
    if (run.length > best.length) best = run;
    if (best.length >= 24) tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(best), best.length * 2, r, 8, false)) }
  const tm = rimify(new THREE.MeshPhysicalMaterial({ color: 0xd2a05c, roughness: .42, clearcoat: .5, clearcoatRoughness: .3, sheen: .8, sheenColor: new THREE.Color(0xffe4b8), sheenRoughness: .4, transparent: true, opacity: 0, envMapIntensity: .4 }), 0xffc878, .22);
  const strands = new THREE.Mesh(mergeGeos(tubes), tm); strands.renderOrder = -9; strands.visible = false; strands.castShadow = strands.receiveShadow = true; scene.add(strands);
  return {
    D, c: new THREE.Vector3(F[0] + cx, -(F[1] + cy), -D), Rm, U, bowl,
    show(on) { bowl.visible = floor.visible = on; strands.visible = on && tm.opacity > .005 },
    setMix(m, mg, ms) { U.uMix.value = m; U.uGrow.value = mg; tm.opacity = ms; strands.visible = bowl.visible && ms > .005; tm.depthWrite = ms > .6; strands.castShadow = ms > .5 }
  };

}
function mergeGeos(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index.count }
  const P = new Float32Array(nv * 3), Nn = new Float32Array(nv * 3), I = new Uint32Array(ni); let ov = 0, oi = 0;
  for (const g of list) { P.set(g.attributes.position.array, ov * 3); Nn.set(g.attributes.normal.array, ov * 3); const ix = g.index.array; for (let i = 0; i < ix.length; i++) I[oi + i] = ix[i] + ov; ov += g.attributes.position.count; oi += ix.length; g.dispose() }
  const m = new THREE.BufferGeometry(); m.setAttribute("position", new THREE.BufferAttribute(P, 3)); m.setAttribute("normal", new THREE.BufferAttribute(Nn, 3)); m.setIndex(new THREE.BufferAttribute(I, 1)); return m;
}

/* ======================= 2) lieviti e batteri lattici ======================= */
export function makeLife(env) {
  const sc = new THREE.Scene(), BG = 0xb08850; sc.fog = new THREE.FogExp2(BG, .0042); sc.environment = env;
  { const c = document.createElement("canvas"); c.width = c.height = 512; const q = c.getContext("2d"), g = q.createRadialGradient(200, 190, 10, 256, 256, 420);
    g.addColorStop(0, "#d9b47a"); g.addColorStop(.6, "#a77a43"); g.addColorStop(1, "#6e4a22"); q.fillStyle = g; q.fillRect(0, 0, 512, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; sc.background = t }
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
    for (let i = 0; i <= 60; i++) { const s = (i / 60 - .5) * 240; pts.push(a.clone().add(d.clone().multiplyScalar(s)).add(new THREE.Vector3(Math.sin(s * .03 + k) * 9, Math.cos(s * .025 + k * 2) * 9, Math.sin(s * .02 + k * 3) * 6))) }
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, r, 10, false)) }
  sc.add(new THREE.Mesh(mergeGeos(tubes), rimify(new THREE.MeshPhysicalMaterial({ color: 0xc08446, roughness: .4, clearcoat: .5, sheen: 1, sheenColor: new THREE.Color(0xffd8a0), envMapIntensity: .6 }), 0xffb868, .3)));
  /* lieviti: cellula madre ellissoidale con cicatrici di gemmazione, e la figlia che cresce */
  const yg = new THREE.SphereGeometry(1, 96, 64); { const p = yg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), e = 1 + .035 * fbm(nz, x * 2.2, y * 2.2, z * 2.2) + .012 * nz(x * 9, y * 9, z * 9); p.setXYZ(i, x * e * 1.16, y * e, z * e) } yg.computeVertexNormals() }
  /* parete cellulare traslucida: la luce passa e si intravedono vacuolo, nucleo e goccioline */
  const ym = rimify(new THREE.MeshPhysicalMaterial({ color: 0xf3cf8e, roughness: .34, transmission: .62, thickness: 1.5, ior: 1.38, attenuationColor: new THREE.Color(0xd8963c), attenuationDistance: 7,
    clearcoat: .45, clearcoatRoughness: .25, sheen: .7, sheenColor: new THREE.Color(0xfff0c8), sheenRoughness: .45, envMapIntensity: .7 }), 0xffc878, .3, 1.8);
  const orgV = new THREE.MeshStandardMaterial({ color: 0xfbf1da, roughness: .15, envMapIntensity: .8 }), orgN = new THREE.MeshStandardMaterial({ color: 0xa8692c, roughness: .5 }), orgL = new THREE.MeshStandardMaterial({ color: 0xffcf6a, roughness: .2, emissive: 0x6a3a08 });
  const sg = new THREE.SphereGeometry(1, 32, 20);
  const scarM = new THREE.MeshPhysicalMaterial({ color: 0xb98a46, roughness: .55, clearcoat: .2 });
  const Y = [], YP = [[0, 0, 0, 5.2], [-21, 11, -16, 4.6], [24, -9, -24, 4.8], [-14, -15, -6, 4.2], [17, 15, -40, 4.9], [-36, -4, -52, 5], [40, 24, -70, 4.6], [-6, 30, -64, 4.5], [8, -30, -46, 4.7], [-48, 30, -95, 5]];
  for (const [x, y, z, s] of YP) { const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); const m = new THREE.Mesh(yg, ym); m.castShadow = m.receiveShadow = true; g.add(m);
    { const v = new THREE.Mesh(sg, orgV); v.scale.set(.46, .42, .42); v.position.set(.18, .08, 0); g.add(v); const n = new THREE.Mesh(sg, orgN); n.scale.setScalar(.24); n.position.set(-.42, -.12, .2); g.add(n);
      for (let k = 0; k < 6; k++) { const l = new THREE.Mesh(sg, orgL); l.scale.setScalar(lerp(.05, .09, R())); l.position.set(lerp(-.6, .6, R()), lerp(-.5, .5, R()), lerp(-.5, .5, R())); g.add(l) } }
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
  const SU = glowPoints(420, 0xbfe8ff, .55), AL = glowPoints(360, 0xff9a3a, .5), AC = glowPoints(240, 0x56c27a, .5); sc.add(SU.p, AL.p, AC.p);
  const sug = []; for (let i = 0; i < 420; i++) { const y = Y[i % 6], d = new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(); sug.push({ y, d, r0: lerp(14, 30, R()), ph: R(), per: lerp(3.5, 6, R()) }) }
  const acd = []; for (let i = 0; i < 600; i++) { const b = B[Math.floor(R() * NB)], d = new THREE.Vector3(R() - .5, R() - .5, R() - .5).normalize(); acd.push({ b, d, ph: R(), per: lerp(3, 5, R()), sp: lerp(4, 9, R()) }) }
  const NC = 140, co = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 32, 20), bubbleMat(), NC); co.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NC * 3), 3); sc.add(co);
  const cb = []; for (let i = 0; i < NC; i++) { const y = Y[i % 8], d = new THREE.Vector3(R() - .5, R() - .5 + .3, R() - .5).normalize(); cb.push({ y, d, ph: R(), per: lerp(3.5, 5.5, R()), r: lerp(.5, 1.4, R()) }) }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), Q2 = new THREE.Quaternion();
  const wp = new THREE.Vector3();
  function update(t, W, H, dpr, zoom) {
    cam.aspect = W / H; cam.updateProjectionMatrix();
    /* camera: avanza verso il lievito al centro, che resta un po' a destra (i testi stanno in basso a sinistra) */
    key.target.position.set(0, 0, -10); key.position.set(-60, 80, 80);
    const d = 64 * Math.exp(-zoom); cam.position.set(-d * .1 - 3.5 * (W > H ? 1 : .2), -d * .05 - 1, d + 2); cam.lookAt(-3.5 * (W > H ? 1 : .2) + 0, -1, 0);
    const sc_ = H * dpr / (2 * Math.tan(18 * Math.PI / 180)); for (const g of [SU, AL, AC]) g.m.uniforms.uScale.value = sc_;
    for (let i = 0; i < NGr; i++) { const o = G[i]; Q2.setFromAxisAngle(V.set(0, 1, 0), t * o.w); Q.copy(o.q).multiply(Q2); S.set(o.r * 1.15, o.r, o.r * o.f); M.compose(o.p, Q, S); gr.setMatrixAt(i, M) } gr.instanceMatrix.needsUpdate = true;
    /* gemmazione: la figlia nasce, cresce fino a 2/3 della madre, poi si stacca e ricomincia */
    for (const y of Y) { const c = ((t / y.per + y.ph) % 1 + 1) % 1, gR = ss(c / .8) * .66, sep = ss((c - .8) / .2);
      y.bud.visible = gR > .02; y.bud.scale.setScalar(Math.max(.001, gR)); y.bud.position.copy(y.dir).multiply(V.set(1.16, 1, 1)).multiplyScalar(.92 + gR * .92 + sep * .9);
      y.g.rotation.y += 0; y.g.quaternion.setFromEuler(new THREE.Euler(y.ph * 6 + t * y.sp, y.ph * 9 + t * y.sp * .7, y.ph * 3));
      y.g.position.set(y.p0.x + Math.sin(t * .21 + y.ph * 9) * .8, y.p0.y + Math.sin(t * .17 + y.ph * 7) * .8, y.p0.z) }
    let n = 0; for (let i = 0; i < NB; i++) { const o = B[i];
      wp.set(o.p.x + Math.sin(t * .23 + o.ph) * 1.6 + Math.sin(t * .51 + o.ph * 2) * .6, o.p.y + Math.cos(t * .19 + o.ph * 3) * 1.6, o.p.z + Math.sin(t * .13 + o.ph) * 1.2);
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
  return { scene: sc, update };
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
    const d = 34 * Math.exp(-zoom), ox = W > H ? -4 : 0; cam.position.set(ox + d * .08, d * .05, d + 6); cam.lookAt(ox, 0, 0);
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
