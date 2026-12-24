/* Le scene al microscopio, come in un vetrino vero: niente superfici illuminate, ma luce che attraversa il preparato.
   Ogni elemento scrive quanta luce lascia passare (T), i contributi si moltiplicano, e la sfocatura è quella di un obiettivo: dipende dalla distanza dal piano di fuoco. */
import * as THREE from "./three.module.min.js";
const lerp = (a, b, k) => a + (b - a) * k, cl = x => Math.min(1, Math.max(0, x)), ss = x => { x = cl(x); return x * x * (3 - 2 * x) };
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };

const NOISE = `float h1(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*17.);}
float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}`;
/* profilo ottico comune: d = distanza dal bordo-asse, r = raggio, s = sfocatura. Bordo scuro, frangia chiara fuori, leggera aberrazione cromatica */
const OPT = `vec3 cov(vec3 d,float r,float s){return 1./(1.+exp(clamp(1.7*(d-r)/s,-30.,30.)));}
vec3 line(vec3 d,float c,float w){vec3 q=(d-c)/w;return exp(-.5*q*q);}`;
const BL = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
/* corrente lenta che muove insieme fili e granuli: i nodi della rete restano uniti */
const FLOW = `vec3 flow(vec3 p,float t){return vec3(sin(p.y*.31+t*1.15)+.5*sin(p.x*.23-t*.8+p.z*.2),sin(p.x*.27-t*1.0+1.7)+.5*sin(p.y*.36+t*.7),.5*sin(p.x*.21+p.y*.17+t*.9));}`;
const flow = (x, y, z, t) => [Math.sin(y * .31 + t * 1.15) + .5 * Math.sin(x * .23 - t * .8 + z * .2), Math.sin(x * .27 - t + 1.7) + .5 * Math.sin(y * .36 + t * .7), .5 * Math.sin(x * .21 + y * .17 + t * .9)];
const FOC = `uniform float uDf,uAp,uDe,uPx,uK;
float coc(float D){return min(abs(D-uDf)*uAp+uDe,D*.055)+D*uPx*.55;}`;
const focU = () => ({ uDf: { value: 10 }, uAp: { value: .1 }, uDe: { value: 0 }, uPx: { value: .001 }, uK: { value: 1 } });

/* ---------- elementi tondi e bastoncelli: K = 0 semplice, 1 lievito, 2 granulo d'amido, 3 bolla, 4 atomo ---------- */
function shapes(max) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a };
  const a = at("iA"), b = at("iB"), c = at("iC"), e = at("iE"), U = focU();
  const m = new THREE.ShaderMaterial({ ...BL, uniforms: U,
    vertexShader: `attribute vec4 iA,iB,iC,iE;varying vec2 vP;varying vec4 vR,vC,vE;varying float vS;${FOC}
void main(){vec4 mv=modelViewMatrix*vec4(iA.xyz,1.);float D=-mv.z;vec3 ax=(modelViewMatrix*vec4(iB.xyz,0.)).xyz;float L=length(ax.xy);vec2 u=L>1e-5?ax.xy/L:vec2(1.,0.);
float s=coc(max(D,.01)),R=iA.w+3.2*s+iA.w*.25;vP=position.xy*vec2(L+R,R);vR=vec4(iA.w,L,iB.w,sign(D-uDf));vS=s;vC=iC;vE=iE;
mv.xy+=u*vP.x+vec2(-u.y,u.x)*vP.y;gl_Position=D<.12?vec4(2.,2.,2.,1.):projectionMatrix*mv;}`,
    fragmentShader: `varying vec2 vP;varying vec4 vR,vC,vE;varying float vS;${FOC}${NOISE}${OPT}
void main(){float r=vR.x,L=vR.y,sd=vR.z,s=vS;int K=int(vE.w+.5);vec2 p=vP;float an=atan(p.y,p.x);
/* contorno mai geometrico: ogni cellula è un po' diversa */
float wb=K==1||K==2?1.+.035*sin(an*2.+sd*40.)+.02*sin(an*3.+sd*91.)+.012*sin(an*5.+sd*17.):1.;
float d0=length(vec2(max(abs(p.x)-L,0.),p.y))/wb;vec3 d=vec3(d0)+vec3(-1.,0.,1.)*min(r*.012+s*.05,r*.05);
float en=pow(r*(r+L)/((r+s*.8)*(r+L+s*.8)),1.5),q=d0/r;vec3 cv=cov(d,r,s);float th=sqrt(max(0.,1.-q*q));
float w=max(r*(K==3?.13:K==4?.07:.055),s*.35),wd=sqrt(w*w+s*s),am=pow(w/wd,.55);
vec3 E=line(d,r-w*.9,wd)*vE.x*am*mix(1.,en,.6);                     /* parete scura */
vec3 Hh=line(d,r+wd*1.35,wd*.9)*vE.y*am+line(d,r-w*2.6-s,wd*1.1)*vE.y*.55*am;  /* frangia chiara dentro e fuori */
vec3 A=vC.rgb*vC.w*cv*mix(.35+.65*th,1.,clamp(s/r,0.,1.))*en;
float fo=exp(-s/r*5.),lens=vE.z*exp(-d0*d0/(2.*(.10*r*r+s*s*.5)))*(vR.w>0.?1.:.35)*min(1.,.4+s/r*3.);
if(K==1&&fo>.02){ /* vacuolo, granulazioni del citoplasma */
vec2 o=r*.34*vec2(cos(sd*50.),sin(sd*50.));float dv=length(p-o),rv=r*(.30+.16*fract(sd*7.3));float in_=cv.g*fo;
A+=vC.rgb*.55*in_*line(vec3(dv),rv,max(r*.03,s)).g;A*=1.-.45*in_*cov(vec3(dv),rv,max(r*.04,s)).g;
float n=n2(p/r*5.+sd*90.)*.6+n2(p/r*11.+sd*40.)*.4;A+=vec3(1.,.9,.95)*.45*in_*smoothstep(.52,.84,n)*step(rv,dv)*smoothstep(1.,.8,q);
vec2 g=r*.5*vec2(cos(sd*50.+2.4),sin(sd*50.+2.4));float dg=length(p-g);A+=vec3(1.3,1.2,1.)*.9*in_*exp(-dg*dg/(r*r*.006));lens+=in_*.35*exp(-pow(length(p-g+r*.03)/(r*.05),2.));}
if(K==2&&fo>.02){ /* amido: anelli di crescita appena visibili e ilo */
vec2 o=r*.12*vec2(cos(sd*50.),sin(sd*50.));float dh=length((p-o)*vec2(1.,1.1))/r;A+=vec3(1.)*.05*fo*cv.g*(.5+.5*sin(dh*34.+n2(p/r*3.+sd*9.)*3.))*smoothstep(.1,.3,dh);
A+=vec3(1.)*.35*fo*exp(-pow(length((p-o)/r*vec2(1.,2.6))/.07,2.));}
if(K!=4)A*=.82+.36*n2(p/r*2.2+sd*60.);
vec3 T=exp(-(A+E*(vec3(.72,.98,1.30)+vC.rgb*.35))*uK)*(1.+min(Hh*vec3(1.02,1.,1.06)*en+lens*en,.9)*uK);gl_FragColor=vec4(T,1.);}` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; let n = 0;
  return { o, U, begin() { n = 0 }, end() { g.instanceCount = n; for (const x of [a, b, c, e]) { x.clearUpdateRanges(); x.addUpdateRange(0, n * 4); x.needsUpdate = true } },
    /* centro, raggio, mezzo asse, seme, assorbimento (rgb, quantità), bordo, frangia, lente, tipo */
    add(x, y, z, r, ax, ay, az, sd, C, k, ed, ha, le, K) { if (n >= max) return; const i = n++; a.setXYZW(i, x, y, z, r); b.setXYZW(i, ax, ay, az, sd); c.setXYZW(i, C[0], C[1], C[2], k); e.setXYZW(i, ed, ha, le, K) } };
}

/* ---------- fili: nastri sempre rivolti all'obiettivo, con il profilo di un tubicino trasparente ---------- */
function ribbons(list) {
  let nv = 0, ni = 0; for (const l of list) { nv += l.p.length * 2; ni += (l.p.length - 1) * 6 }
  const P = new Float32Array(nv * 3), Tn = new Float32Array(nv * 3), A = new Float32Array(nv * 4), I = new Uint32Array(ni); let v = 0, q = 0;
  for (const l of list) { const n = l.p.length; let len = 0; for (let i = 0; i < n; i++) { const a = l.p[Math.max(0, i - 1)], b = l.p[Math.min(n - 1, i + 1)], c = l.p[i]; if (i) len += c.distanceTo(l.p[i - 1]);
      for (let k = 0; k < 2; k++) { P.set([c.x, c.y, c.z], v * 3); Tn.set([b.x - a.x, b.y - a.y, b.z - a.z], v * 3); A.set([k ? 1 : -1, l.r(i / (n - 1)), len, l.k * (l.br ? ss(Math.min(i, n - 1 - i) / (n * .14)) : 1) + Math.floor(l.sd * 50) * 4], v * 4); v++ }
      if (i < n - 1) { const s = v - 2; I[q++] = s; I[q++] = s + 1; I[q++] = s + 2; I[q++] = s + 1; I[q++] = s + 3; I[q++] = s + 2 } } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("aT", new THREE.BufferAttribute(Tn, 3)); g.setAttribute("aR", new THREE.BufferAttribute(A, 4)); g.setIndex(new THREE.BufferAttribute(I, 1));
  const U = { ...focU(), uT: { value: 0 }, uAm: { value: 0 }, uO0: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uBk: { value: 1 } };
  const m = new THREE.ShaderMaterial({ ...BL, side: THREE.DoubleSide, uniforms: U,
    vertexShader: `attribute vec3 aT;attribute vec4 aR;varying vec4 vA;varying float vS,vSd,vKk;uniform float uBk,uT,uAm;uniform vec3 uO0;${FOC}${FLOW}
void main(){vec3 p0=position-uO0;float hk=smoothstep(2.6,8.,length(p0.xy));/* la maglia in cui si entra resta ferma */vec3 p1=position+hk*uAm*flow(p0,uT)+hk*uAm*.10*vec3(sin(p0.y*1.9+uT*3.1),sin(p0.x*2.1-uT*2.7),0.);vec4 mv=modelViewMatrix*vec4(p1,1.);float D=max(-mv.z,.01);vec2 t=(modelViewMatrix*vec4(aT,0.)).xy;t=normalize(t+1e-6);float s=coc(D),R=aR.y+3.2*s,k=mod(aR.w,4.);
vA=vec4(aR.x*R,aR.y,aR.z,D);vS=s;vSd=floor(aR.w/4.);vKk=k>=2.?(k-2.)*uBk:k;mv.xy+=vec2(-t.y,t.x)*aR.x*R;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec4 vA;varying float vS,vSd,vKk;uniform vec3 uC;${FOC}${NOISE}${OPT}
void main(){float r=vA.y,s=vS,l=vA.z/r,y=vA.x/r;vec3 d=vec3(abs(vA.x))+vec3(-1.,0.,1.)*min(r*.02+s*.04,r*.10);float q=abs(y),fo=exp(-s/r*3.);
float th=sqrt(max(0.,1.-q*q)),w=max(r*.16,s*.35),wd=sqrt(w*w+s*s),am=pow(w/wd,.6),en=pow(r/(r+s*.75),1.25);
/* il colorante si deposita a chiazze, più denso in certi tratti; dentro corrono striature sottili */
float n=n2(vec2(l*.10+vSd*7.,vSd)),n1=n2(vec2(l*.55,y*1.7+vSd*3.)),n3=n2(vec2(l*.13+vSd,y*7.));
float dy=mix(.55,1.35,n)*(1.+fo*(.8*(n1-.45)+.55*(n3-.5)));
vec3 A=uC*cov(d,r,s)*mix(.45+.55*th,1.,clamp(s/r,0.,1.))*en*dy*1.15+uC*line(d,r-w*.8,wd)*.95*am;
vec3 T=exp(-A*vKk*uK)*(1.+line(d,r+wd*1.5,wd)*.16*am*vKk*uK);gl_FragColor=vec4(T,1.);}` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; return { o, U };
}

export function makeScope(net, F, zF) {
  const S1 = new THREE.Scene(), S2 = new THREE.Scene(), S3 = new THREE.Scene();
  /* ===== glutine e amido: stesse posizioni della parete dell'alveolo ===== */
  const fil = ribbons(net.lines); S1.add(fil.o);
  const O0 = new THREE.Vector3(net.B.X, net.B.Y, zF), st = shapes(net.GR.length + 80), SG_ = []; fil.U.uO0.value.copy(O0);
  { const R = rng(3); for (const g of net.GR) { const keep = R(); if (keep > .5 || Math.hypot(g.X - O0.x, g.Y - O0.y) < g.r + 2.3) continue; SG_.push({ x: g.X - O0.x, y: g.Y - O0.y, z: g.Z - O0.z, r: g.r * .97, sd: R(), k: .22 + .15 * R(), e: .55 + .35 * R(), ph: R() * 6.283, w: lerp(.5, 1.2, R()), dr: lerp(.35, 1.1, R()) }) } }
  const GB = []; { const R = rng(23); for (let i = 0; i < 26; i++) GB.push({ x: lerp(-20, 20, R()), y: lerp(-14, 14, R()), z: lerp(-2, 2.5, R()), r: lerp(.25, .75, R()), ph: R(), per: lerp(3.5, 6, R()), sd: R() }) }
  /* i granuli dondolano ognuno per conto suo dentro la corrente comune; bollicine di gas nascono, crescono e salgono */
  const grains = t => { st.begin(); const am = .55; for (const g of SG_) { const f = flow(g.x, g.y, g.z, t), x = g.x + f[0] * am + Math.sin(t * g.w + g.ph) * g.dr * .55, y = g.y + f[1] * am + Math.cos(t * g.w * .8 + g.ph * 2) * g.dr * .55, z = g.z + f[2] * am, a = g.ph + t * .25 * g.w, q = g.r * .13;
      st.add(O0.x + x, O0.y + y, O0.z + z, g.r, Math.cos(a) * q, Math.sin(a) * q, 0, g.sd, [.35, .62, 1.15], g.k, g.e, .22, .16, 2) }
    for (const b of GB) { const c = ((t / b.per + b.ph) % 1 + 1) % 1, f = ss(c / .12) * (1 - ss((c - .86) / .14)), w = flow(b.x, b.y, b.z, t); st.add(O0.x + b.x + w[0] * am + Math.sin(t * 2 + b.ph * 9) * .2, O0.y + b.y + w[1] * am + c * 5, O0.z + b.z, b.r * (.35 + .75 * c), 0, 0, 0, b.sd, [.3, .5, .9], .08 * f, 1.5 * f, .4 * f, .45 * f, 3) } st.end() };
S1.add(st.o);
  /* ===== lieviti, batteri lattici, zuccheri, CO2, acidi ===== */
  const lf = shapes(2200); S2.add(lf.o); const camL = new THREE.PerspectiveCamera(36, 1, .1, 900);
  const R = rng(41), CE = [], BA = [], HB = new THREE.Vector3(8.5, -5, 10), YC = [.24, .40, .86];
  const cell = (x, y, z, r, k, main) => CE.push({ x, y, z, r, k, sd: R(), e: lerp(0, .24, R() * R()), a: R() * 6.283, den: lerp(.35, 1.05, R()), le: R() < .45 ? lerp(.35, 1, R()) : .1, bud: main || R() < .16, ph: R(), per: lerp(6, 9, R()), ba: R() * 6.283 });
  const free = (x, y, z, r) => !CE.some(o => Math.hypot(o.x - x, o.y - y, (o.z - z)) < (o.r + r) * .93) && !(z > -16 && Math.hypot(x - HB.x, y - HB.y) < 6.5);
  for (const [x, y, z, r] of [[-3, 3.5, 0, 5.2], [-21, 11, -10, 4.4], [21, 9, -7, 4.7], [-15, -14, -5, 4], [26, -13, -12, 4.5]]) cell(x, y, z, r, CE.length, 1);
  [[-29, 5, -13, 26], [19, 19, -12, 24], [15, -20, -10, 18], [-3, 19, -14, 20], [-42, -18, -34, 34], [40, 2, -30, 32], [-8, -28, -26, 24], [2, 8, -46, 16], [58, 30, -60, 20], [-62, 30, -62, 20], [-14, 14, 16, 5], [30, -8, 18, 4]].forEach(([kx, ky, kz, n], k) => {
    const M = []; for (let t = 0; M.length < n && t < 900; t++) { const q = lerp(1.2, 3.6, Math.pow(R(), .9)); let x = kx, y = ky, z = kz; if (M.length) { const b = M[Math.floor(R() * M.length)], a = R() * 6.283, e = (R() - .5) * 1.1, d = (b.r + q) * .97; x = b.x + Math.cos(a) * Math.cos(e) * d; y = b.y + Math.sin(a) * Math.cos(e) * d; z = b.z + Math.sin(e) * d }
      if (free(x, y, z, q)) { cell(x, y, z, q, 10 + k); M.push(CE[CE.length - 1]) } } });
  for (let t = 0, n = 0; n < 105 && t < 6000; t++) { const z = lerp(-80, 20, R()), w = 24 + (62 - z) * .42, x = lerp(-w, w, R()), y = lerp(-w * .72, w * .72, R()), q = lerp(.9, 3.1, R()); if (z > 4 && Math.hypot(x, y) < 13) continue; if (free(x, y, z, q)) { cell(x, y, z, q, 40 + n); n++ } }
  /* batteri lattici: a coppie e in catenelle, tremano per moto browniano */
  for (let i = 0; i < 150; i++) { const z = lerp(-60, 14, Math.pow(R(), .7)), w = 20 + (60 - z) * .42, a = R() * 6.283, n = R() < .3 ? 1 : R() < .7 ? 2 : 3 + Math.floor(R() * 3); BA.push({ x: lerp(-w, w, R()), y: lerp(-w * .7, w * .7, R()), z, a, n, bend: lerp(-.35, .35, R()), l: lerp(.95, 1.5, R()), r: lerp(.40, .52, R()), ph: R() * 9, sd: R(), tl: lerp(-.5, .5, R()) }) }
  const DO = []; for (let i = 0; i < 620; i++) { const ac = i % 3, src = ac ? BA[Math.floor(R() * BA.length)] : CE[Math.floor(R() * 90)], a = R() * 6.283, e = R() - .5; DO.push({ ac, src, dx: Math.cos(a), dy: Math.sin(a), dz: e, ph: R(), per: lerp(4, 7, R()), k: R(), R0: lerp(7, 16, R()) }) }
  const BU = []; for (let i = 0; i < 26; i++) BU.push({ src: CE[i % 14], a: R() * 6.283, ph: R(), per: lerp(5, 8, R()), r: lerp(.7, 1.7, R()) });
  const BC = [.42, 1.30, 1.55], OR = [.10, 1.0, 2.6], GN = [1.5, .45, 1.6], SG = [.75, .40, .12];
  const jit = (t, p, k) => Math.sin(t * 5.1 * k + p * 7) * .5 + Math.sin(t * 8.7 * k + p * 13) * .3 + Math.sin(t * 13.3 * k + p * 5) * .2;
  function life(t, W, H, mL = 1, sh) {
    camL.aspect = W / H; camL.updateProjectionMatrix(); if (sh) { camL.projectionMatrix.elements[8] = -sh.x; camL.projectionMatrix.elements[9] = -sh.y } const wide = W > H ? 1 : .2;
    /* discesa: prima la colonia, poi dritti su un batterio fino a entrarci */
    const e = ss((t - 22.6) / 3.6), d0 = (W > H ? 58 : 76) * mL * Math.exp(-(t - 20.8) * .15), d = Math.exp(lerp(Math.log(d0), Math.log(.75), e * e * (3 - 2 * e) * .55 + e * .45)), k = ss((t - 22.2) / 2.2);
    camL.position.set(lerp(-3.5 * wide, HB.x, k), lerp(-.5, HB.y, k), lerp(0, HB.z, k) + d); camL.rotation.set(0, 0, (t - 21) * .012); camL.updateMatrixWorld();
    lf.begin();
    for (const o of CE) { const x = o.x + Math.sin(t * .23 + o.k * 1.7) * .7, y = o.y + Math.cos(t * .19 + o.k * 2.3) * .7, a = o.a + t * .02, b = o.e * o.r;
      lf.add(x, y, o.z, o.r, Math.cos(a) * b, Math.sin(a) * b, 0, o.sd, YC, o.den, 1.25, .34, o.le, 1);
      if (o.bud) { const c = ((t / o.per + o.ph) % 1 + 1) % 1, g = ss(c / .85) * .68, q = o.r * g; if (g > .08) { const dd = o.r + q * .82; lf.add(x + Math.cos(o.ba) * dd, y + Math.sin(o.ba) * dd, o.z + .1, q, 0, 0, 0, o.sd * .7, YC, o.den, 1.15 * ss(g / .2), .3, o.le * .8, 1) } } }
    for (const o of BA) { const cx = o.x + Math.sin(t * .31 + o.ph) * 1.1 + jit(t, o.ph, 1) * .12, cy = o.y + Math.cos(t * .27 + o.ph * 2) * 1.1 + jit(t, o.ph + 3, 1) * .12; let a = o.a + t * .05 * Math.sin(o.ph) + jit(t, o.ph + 5, .6) * .04; let x = cx, y = cy, z = o.z;
      for (let i = 0; i < o.n; i++) { const ax = Math.cos(a) * o.l, ay = Math.sin(a) * o.l, az = o.tl * .6; lf.add(x, y, z, o.r, ax, ay, az, o.sd, BC, 1.05, 1.1, .3, .25, 0); const st_ = (o.l + o.r) * 1.0; x += Math.cos(a) * st_; y += Math.sin(a) * st_; z += az; a += o.bend; x += Math.cos(a) * st_; y += Math.sin(a) * st_; z += az } }
    /* il batterio in cui si entra */
    { const f = ss((t - 23.6) / 2.4); lf.add(HB.x, HB.y, HB.z, 1.05, 1.5, 1.05, .1, .37, BC, lerp(1.05, .22, f), 1.2, .3, .25 * (1 - f), 0); lf.add(HB.x + 4.1, HB.y + 2.87, HB.z + .2, 1.03, 1.45, 1.0, .1, .61, BC, 1.0, 1.2, .3, .25, 0) }
    for (const o of DO) { const c = ((t / o.per + o.ph) % 1 + 1) % 1, f = ss(c / .15) * (1 - ss((c - .75) / .25)), q = o.ac ? .8 + c * 5 : (o.src.r || 3) * .9 + o.R0 * (1 - ss(c)); if (f < .02) continue;
      lf.add(o.src.x + o.dx * q, o.src.y + o.dy * q, o.src.z + o.dz * q, o.ac ? .2 : .16, 0, 0, 0, o.k, o.ac === 1 ? OR : o.ac ? GN : SG, 1.5 * f, .5 * f, .2 * f, 0, 0) }
    for (const o of BU) { const c = ((t / o.per + o.ph) % 1 + 1) % 1, q = o.src.r * (1.05 + c * 1.6), f = ss(c / .15) * (1 - ss((c - .85) / .15)), r = o.r * (.3 + .9 * c); lf.add(o.src.x + Math.cos(o.a) * q, o.src.y + Math.sin(o.a) * q + c * c * 3, o.src.z + 1 + c * 2, r, 0, 0, 0, o.ph, [.4, .4, .3], .1 * f, 1.9 * f, .45 * f, .5 * f, 3) }
    lf.end(); return d;
  }
  /* ===== molecole ===== */
  const mo = shapes(1600); S3.add(mo.o); const camM = new THREE.PerspectiveCamera(36, 1, .1, 400), Rm = rng(29);
  const H2O = { a: [["O", 0, 0, 0], ["H", .76, .59, 0], ["H", -.76, .59, 0]], b: [[0, 1], [0, 2]] };
  const ACE = { a: [["C", 0, 0, 0], ["C", 1.52, 0, 0], ["O", 2.13, 1.06, 0], ["O", 2.13, -1.15, 0], ["H", 3.08, -1.0, 0], ["H", -.38, 1.03, 0], ["H", -.38, -.52, .89], ["H", -.38, -.52, -.89]], b: [[0, 1], [1, 2], [1, 3], [3, 4], [0, 5], [0, 6], [0, 7]], acid: 4, dbl: [[1, 2]] };
  const LAC = { a: [["C", 0, 0, 0], ["O", .62, 1.05, 0], ["O", .62, -1.13, 0], ["H", 1.58, -1.0, 0], ["C", -1.53, 0, 0], ["O", -2.03, -.06, 1.32], ["H", -2.98, -.1, 1.3], ["H", -1.88, .93, -.45], ["C", -2.08, -1.2, -.78], ["H", -3.17, -1.2, -.78], ["H", -1.73, -2.13, -.33], ["H", -1.73, -1.17, -1.81]], b: [[0, 1], [0, 2], [2, 3], [0, 4], [4, 5], [5, 6], [4, 7], [4, 8], [8, 9], [8, 10], [8, 11]], acid: 3, dbl: [[0, 1]] };
  const eul = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(Rm() * 6, Rm() * 6, Rm() * 6)), mols = [{ T: LAC, p: new THREE.Vector3(2.5, .5, 0), ax: new THREE.Vector3(.3, 1, .2).normalize(), w: .2, q0: new THREE.Quaternion().setFromEuler(new THREE.Euler(.3, -.5, .2)), ph: 0, td: 26.8, hero: 1 }];
  const addM = (T, n, gap) => { for (let i = 0; i < n; i++) { let p, tr = 0; do { p = new THREE.Vector3(lerp(-32, 32, Rm()), lerp(-24, 24, Rm()), lerp(-42, 14, Rm())) } while (tr++ < 200 && (mols.some(m => m.p.distanceTo(p) < gap) || (p.z > -4 && Math.hypot(p.x - 1, p.y) < 7)));
    mols.push({ T, p, ax: new THREE.Vector3(Rm() - .5, Rm() - .5, Rm() - .5).normalize(), w: lerp(.12, .35, Rm()) * (Rm() < .5 ? -1 : 1), q0: eul(), ph: Rm() * 6, td: 25.8 + Rm() * 3 }) } };
  addM(LAC, 10, 5.5); addM(ACE, 9, 5.5); addM(H2O, 70, 3.4);
  const EL = { O: [[.22, 1.7, 1.9], .60, 1.0], C: [[1.05, 1.2, 1.3], .64, 1.2], H: [[.10, .24, .55], .42, .9] };
  const ltex = (() => { const c = document.createElement("canvas"); c.width = 256; c.height = 128; const q = c.getContext("2d"); q.fillStyle = "#fff"; q.fillRect(0, 0, 256, 128); q.font = "700 78px 'Averia Libre', Outfit, system-ui, sans-serif"; q.textAlign = "center"; q.textBaseline = "middle"; q.fillStyle = "#5a3012"; q.fillText("H⁺", 128, 68); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t })();
  const labs = mols.filter(m => m.T.acid != null).map(m => { const s = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.ShaderMaterial({ ...BL, uniforms: { uM: { value: ltex }, uO: { value: 0 } }, vertexShader: "varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform sampler2D uM;uniform float uO;varying vec2 vU;void main(){gl_FragColor=vec4(mix(vec3(1.),texture2D(uM,vU).rgb,uO),1.);}" })); s.frustumCulled = false; S3.add(s); m.lab = s; return s });
  const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V = new THREE.Vector3();
  function molec(t, W, H) {
    camM.aspect = W / H; camM.updateProjectionMatrix(); const wide = W > H, d = (wide ? 30 : 38) * Math.exp(-(t - 26.4) * .10 + 1.1 * (1 - ss((t - 24.4) / 3))), ox = wide ? -3 : 3.6; camM.position.set(ox, wide ? 0 : -3, d); camM.rotation.set(0, 0, (t - 27) * -.014); camM.updateMatrixWorld();
    mo.begin();
    for (const m of mols) { Q2.setFromAxisAngle(m.ax, t * m.w + m.ph); Q.copy(m.q0).multiply(Q2); const px = m.p.x + Math.sin(t * .3 + m.ph) * .8 + jit(t, m.ph, .5) * .1, py = m.p.y + Math.cos(t * .26 + m.ph * 2) * .8 + jit(t, m.ph + 2, .5) * .1, pz = m.p.z + Math.sin(t * .15 + m.ph * 3) * .6;
      const A = m.T.a.map(a => new THREE.Vector3(a[1], a[2], a[3]).applyQuaternion(Q).add(V.set(px, py, pz))), ai = m.T.acid, rel = ai != null ? ss((t - m.td) / 1.6) : 0;
      if (ai != null) { const oi = m.T.b.find(b => b[1] === ai)[0], dr = A[ai].clone().sub(A[oi]).normalize(); A[ai].addScaledVector(dr, rel * 4.2).add(V.set(0, rel * 1.1, 0)) }
      m.T.a.forEach((a, i) => { const e = EL[a[0]], p = A[i]; if (i === ai) mo.add(p.x, p.y, p.z, e[1] * (1 + rel * .35), 0, 0, 0, .5, [lerp(.10, .04, rel), lerp(.24, .38, rel), lerp(.55, 2.6, rel)], .8 + rel * .5, .5 + rel * .5, .3 + rel * .5, .3 + rel * .5, 4); else mo.add(p.x, p.y, p.z, e[1], 0, 0, 0, .5, e[0], .95, e[2], .26, .3, 4) });
      const bd = (i, j, k, off) => { const a = A[i], b = A[j], f = off || 0; mo.add((a.x + b.x) / 2 + f, (a.y + b.y) / 2 + f, (a.z + b.z) / 2, .11, (b.x - a.x) * .32, (b.y - a.y) * .32, (b.z - a.z) * .32, .5, [.75, .9, 1.05], 1.1 * k, .7 * k, .1 * k, 0, 4) };
      for (const [i, j] of m.T.b) { const k = j === ai ? 1 - ss(rel / .3) : 1; if (k > .02) bd(i, j, k, m.T.dbl && m.T.dbl.some(x => x[0] === i && x[1] === j) ? .13 : 0) } if (m.T.dbl) for (const [i, j] of m.T.dbl) bd(i, j, 1, -.13);
      if (m.lab) { m.lab.visible = rel > .4 && Math.abs(pz) < 12; m.lab.position.copy(A[ai]).add(V.set(0, 1.25, 0)); m.lab.quaternion.copy(camM.quaternion); m.lab.material.uniforms.uO.value = ss((rel - .4) / .4) } }
    mo.end(); return d;
  }
  const set = (U, D, ap, de, k, px) => { U.uDf.value = D; U.uAp.value = ap; U.uDe.value = de; U.uK.value = k; U.uPx.value = px };
  const AMB = new THREE.Vector3(.56, 1.22, 2.15), white = new THREE.Color(1, 1, 1), old = new THREE.Color();
  /* fuoco: respira appena, come una mano sulla vite micrometrica */
  const br = t => Math.sin(t * 1.1) * .5 + Math.sin(t * 2.3 + 1) * .3;
  return {
    /* rt: livello che si guarda; rt2: livello già visibile dentro la bollicina (solo durante il passaggio). mL = quanto da lontano si vede la colonia mentre ci si entra */
    /* foc: sfocature in più, in frazione della distanza: a = rete (entra a fuoco, poi si sfoca mentre la si attraversa), b = lieviti che entrano a fuoco */
    render(r, rt, t, W, H, cam, prep, rt2, mL, sh, foc = { a: 0, b: 0 }) {
      const px = 2 * Math.tan(18 * Math.PI / 180) / rt.height; r.getClearColor(old); const oa = r.getClearAlpha(), ac = r.autoClear; r.setRenderTarget(rt); r.setClearColor(white, 1); r.clear(); r.autoClear = false;
      if (cam) { const D = Math.max(.3, cam.position.z - zF), pxc = 2 * Math.tan(cam.fov * Math.PI / 360) / rt.height, Df = D * (1 + .03 * br(t));
        fil.U.uC.value.copy(AMB); fil.U.uT.value = t; fil.U.uAm.value = .55; grains(t); set(fil.U, Df, .062, Math.min(D * foc.a, .34), 1, pxc); set(st.U, Df, .062, Math.min(D * foc.a, .34), 1, pxc); r.render(S1, cam) }
      if (rt2) { r.setRenderTarget(rt2); r.clear() }
      if (rt2 || !cam && t < 26.6 || prep) { const d = life(t, W, H, rt2 ? mL : 1, rt2 && sh), z0 = lerp(0, HB.z, ss((t - 22.2) / 1.6)), D = camL.position.z - z0 + 3.5 * (1 - ss((t - 22.2) / 1.6)) + br(t) * .035 * d;
        set(lf.U, D, .05, Math.min(d * foc.b, .3 * foc.b / .03), prep ? 1 : 1 - ss((t - 25.6) / 1), px); r.render(S2, camL) }
      if (t > 24.6 || prep) { const d = molec(t, W, H), i = ss((t - 24.8) / 2); set(mo.U, d * (1 + .02 * br(t)), .012, d * .03 * (1 - i), prep ? 1 : ss((t - 24.8) / 1.5), px); r.render(S3, camM) }
      r.autoClear = ac; r.setClearColor(old, oa); r.setRenderTarget(null);
    }
  };
}
