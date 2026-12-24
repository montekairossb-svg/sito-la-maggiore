/* Viaggio nella fetta, prova C: scene 3D.
   1) apertura: la fetta vera, con il suo spessore e la crosta, poggiata sul tavolo da lavoro; la camera si porta in verticale.
   2) ingresso nell'alveolo: gli scatti macro prendono rilievo (profondità ricavata da luce e ombra) e la camera scende
      nella cavità con un leggero movimento, seguendo esattamente lo zoom del film. Unità: pixel della foto base (y in su = -y foto). */
import * as THREE from "./three.module.min.js";
import { makeEnv, makeCell } from "./micro3d.js?v=17";
import { makeScope } from "./scope.js?v=6";
const SMS = 2048;

const ss = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
const cl = x => Math.max(0, Math.min(1, x));
function loadImg(src) { return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src }) }

export async function create(o) {
  /* o: {lv:[{img,rect}] (scatti in rilievo, dal più largo al più stretto), F, FW, FH, depth, intro} */
  const dImg = await loadImg(o.depth);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2a1608);
  const cam = new THREE.PerspectiveCamera(40, 1, .5, 20000);
  const TAN = Math.tan(20 * Math.PI / 180);
  const FWc = o.FW, FHc = o.FH, fx = o.F[0], fy = -o.F[1];
  const mk = (im, srgb = true) => { const t = new THREE.Texture(im); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy();
    if (!(im instanceof HTMLImageElement) || (im.complete && im.naturalWidth)) t.needsUpdate = true; else im.addEventListener("load", () => { t.needsUpdate = true }, { once: true }); return t };

  /* --- rilievo: profondità dalla mappa (ricavata da luce e ombra dello scatto 105 mm), in coordinate base --- */
  const [dx0, dy0, dw0, dh0] = o.depthRect || o.lv[0].rect;
  const dc = document.createElement("canvas"); dc.width = dImg.width; dc.height = dImg.height;
  const dg = dc.getContext("2d"); dg.drawImage(dImg, 0, 0); const dd = dg.getImageData(0, 0, dc.width, dc.height).data;
  const depthAt = (bx, by) => { const u = (bx - dx0) / dw0, v = (by - dy0) / dh0; if (u < 0 || v < 0 || u > 1 || v > 1) return 0;
    const px = u * (dc.width - 1), py = v * (dc.height - 1), x0 = Math.floor(px), y0 = Math.floor(py), x1 = Math.min(dc.width - 1, x0 + 1), y1 = Math.min(dc.height - 1, y0 + 1), fx_ = px - x0, fy_ = py - y0;
    const g = (x, y) => dd[(y * dc.width + x) * 4] / 255;
    return (g(x0, y0) * (1 - fx_) + g(x1, y0) * fx_) * (1 - fy_) + (g(x0, y1) * (1 - fx_) + g(x1, y1) * fx_) * fy_ };
  const DZ = 28, layers = [];
  /* maschera del contorno esatto dell'alveolo, ad alta risoluzione attorno a F */
  const MKR = [o.F[0] - 64, o.F[1] - 64, 128, 128], MKU = { uMask: { value: null }, uMaskOn: { value: 0 } };
  /* apertura vera della parete in fondo (img/fc-open): i lembi in primo piano restano della foto, dietro c'è la parete 3D (img/fc-wall) */
  let wallT = null; if (o.holes) { const [mI, wI] = await Promise.all([loadImg(o.open), loadImg(o.wall)]); MKU.uMask.value = mk(mI, false); wallT = mk(wI) }
  o.lv.forEach((L, i) => {
    const [x, y, w, h] = L.rect, NX = 260, NY = Math.round(NX * h / w);
    const geo = new THREE.PlaneGeometry(w, h, NX, NY), pos = geo.attributes.position, dep = new Float32Array(pos.count);
    for (let k = 0; k < pos.count; k++) dep[k] = depthAt(x + w / 2 + pos.getX(k), y + h / 2 - pos.getY(k));
    const mat = new THREE.MeshBasicMaterial({ map: mk(L.img), transparent: true, depthWrite: i === 0, opacity: i ? 0 : 1 });
    const MR = new THREE.Vector4(w / MKR[2], h / MKR[3], (x - MKR[0]) / MKR[2], (MKR[1] + MKR[3] - y - h) / MKR[3]);
    /* dentro il contorno esatto dell'alveolo la foto si apre sulla cavità 3D (solo dopo il passaggio) */
    mat.onBeforeCompile = sh => { sh.uniforms.uMask = MKU.uMask; sh.uniforms.uMaskOn = MKU.uMaskOn; sh.uniforms.uMR = { value: MR };
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uMask;uniform float uMaskOn;uniform vec4 uMR;")
        .replace("#include <map_fragment>", (i === 0 ? "diffuseColor.rgb *= texture2D( map, vMapUv ).rgb;" : "#include <map_fragment>") +
          "\n{vec2 mu_=vMapUv*uMR.xy+uMR.zw;float mk_=(mu_.x>0.&&mu_.x<1.&&mu_.y>0.&&mu_.y<1.)?texture2D(uMask,mu_).r:0.;diffuseColor.a*=1.-mk_*uMaskOn;}") };
    mat.customProgramCacheKey = () => "lay" + (i ? 1 : 0); /* il primo strato ignora l'alfa, gli altri no: programmi distinti */
    if (i > 0) mat.depthTest = false; /* sovrapposto allo scatto sotto */
    const m = new THREE.Mesh(geo, mat); m.position.set(x + w / 2, -(y + h / 2), 0); m.renderOrder = i; scene.add(m);
    layers.push({ m, pos, dep, rect: L.rect, img: L.img, k: -1 });
  });
  const setRelief = k => { for (const L of layers) if (Math.abs(L.k - k) > 1e-4) { for (let i = 0; i < L.pos.count; i++) L.pos.setZ(i, -DZ * k * L.dep[i]); L.pos.needsUpdate = true; L.k = k } };
  const depF = depthAt(o.F[0], o.F[1]);

  /* --- camera: segue esattamente lo zoom del film (st.s, st.cx, st.cy); in più si inclina appena e gira un poco
         intorno all'alveolo, con inizio e fine a velocità zero, così la profondità si legge senza scosse --- */
  const tgt = new THREE.Vector3();
  function render(W, H, dpr, x, st) {
    /* x: 0→1 avanzamento della discesa; st: {s,cx,cy,dpr} stato dello zoom 2D nello stesso istante */
    const k2 = W + "x" + H; if (key !== k2) { key = k2; ikey = ""; r.setPixelRatio(dpr); r.setSize(W, H, false) }
    cam.aspect = W / H; cam.updateProjectionMatrix();
    const kR = 0; /* niente rilievo: l'alveolo resta identico alla foto */
    const d = (H / st.s) / (2 * TAN), b = 0, th = 0, az = -Math.PI / 2 + .9 * (ss(x) - .5);
    tgt.set(st.cx, -st.cy, -DZ * kR * depF * .55 * b);
    cam.position.set(tgt.x + d * Math.sin(th) * Math.cos(az), tgt.y + d * Math.sin(th) * Math.sin(az), d * Math.cos(th) + tgt.z * (1 - b));
    cam.up.set(0, 1, 0); cam.lookAt(tgt);
    /* gli scatti più ravvicinati entrano con la stessa regola del 2D: quando quello sotto arriva alla sua definizione piena */
    for (let i = 1; i < layers.length; i++) { const L = layers[i], P = layers[i - 1], [rx_, ry_, rw_, rh_] = L.rect;
      const res = cl((st.s * dpr * P.rect[2] / (P.img.naturalWidth || 1e9) - .3) / .2);
      const cv = Math.min((st.cx - rx_) * st.s / (W / 2), (rx_ + rw_ - st.cx) * st.s / (W / 2), (st.cy - ry_) * st.s / (H / 2), (ry_ + rh_ - st.cy) * st.s / (H / 2));
      const a = L.img.complete && L.img.naturalWidth ? Math.min(res, cl((cv - .3) / .2)) : 0; L.m.material.opacity = a; L.m.visible = a > 0 }
    r.render(scene, cam); return r.domElement;
  }
  let key = "";


  /* --- apertura: il mezzo pane in piedi sul tavolo da lavoro, con la faccia tagliata verso la camera.
         La camera non ruota mai: guarda sempre dritto e avanza, come nello zoom. --- */
  const I = o.intro, iscene = new THREE.Scene();
  const [wS, wB, crI, crN, outl] = await Promise.all([loadImg(I.woodS), loadImg(I.woodB), loadImg(I.crust), loadImg(I.crustN), fetch(I.outline).then(x => x.json())]);
  const TH = I.TH;
  let ox0 = 0, yb = -1e9, xl = 1e9, xr = -1e9; for (const [x, y] of outl) { ox0 += x; if (y > yb) yb = y; xl = Math.min(xl, x); xr = Math.max(xr, x) } ox0 /= outl.length;
  /* linea d'appoggio: i punti più bassi a sinistra e a destra (la base della pagnotta) */
  const lowL = outl.filter(([x]) => x < xl + (xr - xl) * .3).reduce((m, p) => p[1] > m[1] ? p : m, [0, -1e9]);
  const lowR = outl.filter(([x]) => x > xr - (xr - xl) * .3).reduce((m, p) => p[1] > m[1] ? p : m, [0, -1e9]);
  const roll = 0, bx = (lowL[0] + lowR[0]) / 2, by = yb; /* il pane poggia sul suo punto più basso: nessuna parte entra nel piano */
  const ground = new THREE.Group(); ground.position.set(bx, -by - 2, 0); ground.rotation.z = roll; iscene.add(ground);
  /* tavolo: piano orizzontale sotto il pane, venatura nitida ovunque */
  const wtS = mk(wS), wtB = mk(wB), wmat = new THREE.MeshBasicMaterial({ map: wtS, transparent: true });
  const U = { mapB: { value: wtB }, uFocus: { value: 1000 }, uBlurK: { value: 0 }, uEdge: { value: 1.6 } };
  wmat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vVD;").replace("#include <project_vertex>", "#include <project_vertex>\nvVD = -mvPosition.z;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vVD;uniform sampler2D mapB;uniform float uFocus,uBlurK,uEdge;")
      .replace("#include <map_fragment>", `float b_=uBlurK;
vec3 cS_=texture2D(map,vMapUv).rgb, cB_=texture2D(mapB,vMapUv,b_*2.5).rgb;
diffuseColor.rgb*=mix(cS_,cB_*1.08,smoothstep(0.,1.,b_));diffuseColor.a*=1.-smoothstep(uEdge-.05,uEdge,vMapUv.y);`) };
  const TW = 40000, TD = 16000, TF = 7000; /* larghezza, profondità, quanto viene verso la camera */
  const wg = new THREE.PlaneGeometry(TW, TD); { const ua = wg.attributes.uv; for (let i = 0; i < ua.count; i++) ua.setXY(i, ua.getX(i) * TW / 9000, ua.getY(i) * TD / 9000) }
  for (const t of [wtS, wtB]) { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true }
  const wood = new THREE.Mesh(wg, wmat); wood.rotation.x = -Math.PI / 2; wood.position.set(ox0 - bx, 0, TF - TD / 2); ground.add(wood);
  /* sfondo dietro il tavolo: parete calda in penombra (niente sfocature) */
  { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const q = c.getContext("2d");
    const gr = q.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#0d0805"); gr.addColorStop(.6, "#22150b"); gr.addColorStop(1, "#2e1d10"); q.fillStyle = gr; q.fillRect(0, 0, 512, 256);
    const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace;
    const bw = 60000, bh = 30000, bg = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: bt }));
    bg.position.set(ox0 - bx, bh / 2 - 6000, TF - TD - 3000); bg.name = "bg"; ground.add(bg); iscene.background = new THREE.Color(0x1e120a) }
  /* ombra del pane sul tavolo: morbida intorno alla base, più scura dove tocca */
  { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const q = c.getContext("2d");
    const g1 = q.createRadialGradient(256, 128, 10, 256, 128, 250); g1.addColorStop(0, "rgba(0,0,0,.55)"); g1.addColorStop(.5, "rgba(0,0,0,.28)"); g1.addColorStop(1, "rgba(0,0,0,0)");
    q.setTransform(1, 0, 0, .5, 0, 64); q.fillStyle = g1; q.fillRect(0, 0, 512, 512);
    const st_ = new THREE.CanvasTexture(c), sw = (xr - xl) * 1.45, sd = TH * 2.6;
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), new THREE.MeshBasicMaterial({ map: st_, transparent: true, depthWrite: false, color: 0x000000 }));
    sp.material.alphaMap = st_; sp.rotation.x = -Math.PI / 2; sp.position.set(ox0 - bx, 1, -sd * .12); ground.add(sp);
  }
  /* il mezzo pane: faccia tagliata = foto; dietro, il volume della pagnotta che si chiude a cupola, rivestito di crosta */
  const shape = new THREE.Shape(outl.map(([x, y]) => new THREE.Vector2(x, -y)));
  const topG = new THREE.ShapeGeometry(shape);
  { const pa = topG.attributes.position, ua = topG.attributes.uv; for (let i = 0; i < pa.count; i++) ua.setXY(i, pa.getX(i) / FWc, 1 + pa.getY(i) / FHc) }
  const topT = mk(o.intro.lv[0].img);
  const topM = new THREE.MeshBasicMaterial({ map: topT });
  const LU = { uL: { value: 99 }, uLb: { value: new THREE.Vector4(xl / FWc, 1 - yb / FHc, (xr - xl) / FWc, 0) } };
  /* luce soffusa: una penombra larghissima scopre la mollica dal lato del controluce, passando da un tono ambrato alla luce piena */
  topM.onBeforeCompile = sh => { Object.assign(sh.uniforms, LU); sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uL;uniform vec4 uLb;").replace("#include <map_fragment>", `vec3 tx_=texture2D(map,vMapUv).rgb;
/* luce radente: entra dal controluce in alto a destra e attraversa la mollica; finché è bassa mette in ombra ogni alveolo, poi sale e lascia la foto com'è */
if(uL<7.){float x_=(vMapUv.x-uLb.x)/uLb.z,y_=(vMapUv.y-uLb.y)/uLb.z,d_=length(vec2(x_-.66,(y_-.6)*.9)),e_=.0011;
float k_=clamp((uL-1.-d_*2.5)/2.6,0.,1.);k_=k_*k_*(3.-2.*k_);float up=smoothstep(2.8,6.2,uL-d_*.6);
#define LM_(v) dot(texture2D(map,vMapUv+(v),1.2).rgb,vec3(.3,.6,.1))
vec2 ld=normalize(vec2(.66-x_,.66-y_)+vec2(.12,.10));
float hi=LM_(ld*e_)-LM_(-ld*e_),lo=LM_(ld*e_*4.)-LM_(-ld*e_*4.);
float rk=clamp(1.-hi*4.2-lo*2.1,.15,1.9);rk=mix(rk,1.,up);
float front=exp(-pow((uL-1.55-d_*2.5)/.75,2.))*(1.-up);
vec3 lt=vec3(.034,.014,.005)+k_*mix(vec3(1.,.50,.20)*.85,vec3(1.),clamp(k_*.35+up,0.,1.))*mix(.78,1.,up)*rk+vec3(1.,.55,.2)*front*.34*rk;
tx_*=mix(lt,vec3(1.),smoothstep(6.2,7.,uL));}
diffuseColor.rgb*=tx_;`) };
  topM.side = THREE.DoubleSide; const faceM = new THREE.Mesh(topG, topM); iscene.add(faceM);
  let crustM; { const n = outl.length, DEP = TH, NS = 14, posA = [], uvA = [], idx = []; /* TH = profondità della mezza pagnotta */
    let L = 0, Lt = 0; for (let i = 0; i < n; i++) { const [x, y] = outl[i], [qx, qy] = outl[(i + 1) % n]; Lt += Math.hypot(qx - x, qy - y) }
    for (let i = 0; i <= n; i++) { const [x, y] = outl[i % n]; if (i) { const [qx, qy] = outl[i - 1]; L += Math.hypot(x - qx, y - qy) }
      for (let j = 0; j <= NS; j++) { const a_ = j / NS * Math.PI / 2, k = Math.cos(a_), z = -Math.sin(a_) * DEP;
        /* si stringe verso il dietro, restando appoggiata sulla base */
        const px = bx + (x - bx) * (.25 + .75 * k) * .985, py = by + (y - by) * (.12 + .88 * k) * .985;
        posA.push(px, -py, z); uvA.push(L / Lt, j / NS) } }
    for (let i = 0; i < n; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, b = (i + 1) * (NS + 1) + j; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(posA, 3)); sg.setAttribute("uv", new THREE.Float32BufferAttribute(uvA, 2)); sg.setIndex(idx); sg.computeVertexNormals();
    const crT = mk(crI), cnT = mk(crN, false); for (const t of [crT, cnT]) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(1, 3) }
    iscene.add(crustM = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: crT, normalMap: cnT, normalScale: new THREE.Vector2(1.3, 1.3), roughness: .55, metalness: 0, side: THREE.DoubleSide }))) }
  const amb = new THREE.HemisphereLight(0xfff3e0, 0x5a3418, 1.5); iscene.add(amb);
  const rim = new THREE.DirectionalLight(0xff9a48, 0); rim.position.set(1.6, 1.5, -.9); iscene.add(rim);
  const sun = new THREE.DirectionalLight(0xffe2b8, 1.9); sun.position.set(-1.2, 1.6, 2.2); iscene.add(sun);
  /* resa "teatro": niente tavolo di legno; il pane illuminato come da un faro su un palco scuro,
     con un piano nero appena accennato sotto (ombra e riflesso leggeri). Il buio sta solo attorno al pane. */
  const LOOK = I.look || (I.theatre ? "teatro" : "legno"); let flour = null;
  if (LOOK !== "legno") {
    wood.visible = false; iscene.getObjectByName("bg").visible = false; const K = 0x070403; iscene.background = new THREE.Color(K);
    const pool = (w, h, cx, cy, rx, ry, c0) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const q = c.getContext("2d");
      q.fillStyle = "#070403"; q.fillRect(0, 0, w, h); q.save(); q.translate(cx, cy); q.scale(1, ry / rx);
      const g_ = q.createRadialGradient(0, 0, 0, 0, 0, rx); g_.addColorStop(0, c0); g_.addColorStop(.45, "rgba(30,17,8,1)"); g_.addColorStop(1, "rgba(7,4,3,1)");
      q.fillStyle = g_; q.fillRect(-rx, -rx, 2 * rx, 2 * rx); q.restore(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t };
    /* fondale: buio pieno, senza linee d'orizzonte */
    /* palco: piano scuro, semitrasparente per lasciar vedere un riflesso tenue del pane */
    const FS = 60000, fl = new THREE.Mesh(new THREE.PlaneGeometry(FS, FS), new THREE.MeshBasicMaterial({ map: pool(2048, 2048, 1024, 1024, 176, 176, LOOK !== "teatro" ? "rgba(34,20,10,1)" : "rgba(62,37,18,1)"), transparent: true, opacity: LOOK !== "teatro" ? .84 : .93, depthWrite: false }));
    fl.rotation.x = -Math.PI / 2; fl.position.set(ox0 - bx, 0, -TH * .4); fl.renderOrder = -1; ground.add(fl);
    const rf = new THREE.Group(); rf.add(faceM.clone(), crustM.clone()); rf.scale.y = -1; rf.position.y = -2 * (by + 2); iscene.add(rf);
  }
  /* "scuro": controluce caldo dietro il pane, che ne disegna la sagoma nel buio */
  if (LOOK === "scuro" || LOOK === "farina") {
    let yt = 1e9; for (const [, y] of outl) yt = Math.min(yt, y);
    const c = document.createElement("canvas"); c.width = 512; c.height = 512; const q = c.getContext("2d");
    const g_ = q.createRadialGradient(256, 300, 0, 256, 300, 256); g_.addColorStop(0, "rgba(255,175,85,1)"); g_.addColorStop(.3, "rgba(230,130,50,.55)"); g_.addColorStop(.6, "rgba(160,80,25,.18)"); g_.addColorStop(1, "rgba(0,0,0,0)"); q.fillStyle = g_; q.fillRect(0, 0, 512, 512);
    const t_ = new THREE.CanvasTexture(c); t_.colorSpace = THREE.SRGBColorSpace;
    const hw = (xr - xl) * 1.9, hh = (yb - yt) * 2.1, hl = new THREE.Mesh(new THREE.PlaneGeometry(hw, hh), new THREE.MeshBasicMaterial({ map: t_, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    hl.name = "halo"; hl.position.set((xl + xr) / 2, -(yt + yb) / 2 + (yb - yt) * .1, -TH - 400); iscene.add(hl);
  }
  /* "farina": un fascio di luce dall'alto a sinistra in cui galleggia polvere di semola, e un velo di farina sul palco */
  if (LOOK === "farina") {
    let yt = 1e9; for (const [, y] of outl) yt = Math.min(yt, y);
    const Hh = yb - yt, cxL = ox0, cyL = -(yt + yb) / 2;
    const A0 = new THREE.Vector3(xl - Hh * .9, -yt + Hh * 1.3, 1400), A1 = new THREE.Vector3(cxL, cyL, 0), AX = A1.clone().sub(A0).normalize();
    /* polvere finissima: granelli irregolari di misure e profondità diverse, quasi invisibili fuori dal fascio e davanti alla mollica */
    const N = 9000, pos = new Float32Array(N * 3), ph = new Float32Array(N * 4), R_ = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < N; i++) { let P_;
      if (i < N * .7) { const u = R_(0, 1.1); P_ = A0.clone().lerp(A1, u); P_.x += R_(-1, 1) * Hh * .3 * (.5 + u); P_.y += R_(-1, 1) * Hh * .22 * (.5 + u); P_.z = A0.z * (1 - u) + R_(-700, 1400) }
      else P_ = new THREE.Vector3(R_(xl - Hh, xr + Hh * .5), R_(-yb, -yt + Hh * .8), R_(-1200, 2400));
      pos[i * 3] = P_.x; pos[i * 3 + 1] = P_.y; pos[i * 3 + 2] = P_.z;
      ph[i * 4] = Math.random() * 6.283; ph[i * 4 + 1] = R_(.5, 1.5); ph[i * 4 + 2] = Math.pow(Math.random(), 5); ph[i * 4 + 3] = Math.random() }
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); pg.setAttribute("ph", new THREE.BufferAttribute(ph, 4));
    const FU = { uT: { value: 0 }, uFade: { value: 1 }, uScale: { value: 400 }, uA0: { value: A0 }, uAX: { value: AX }, uW: { value: Hh * .42 }, uY0: { value: -yb }, uYH: { value: Hh * 1.9 },
      uBox: { value: new THREE.Vector4(xl, -yb, xr, -yt) } };
    const pm = new THREE.ShaderMaterial({ uniforms: FU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 ph;uniform float uT,uScale,uW,uY0,uYH;uniform vec3 uA0,uAX;uniform vec4 uBox;varying float vI;varying vec3 vR;
float n1(float x){return sin(x)*.6+sin(x*2.13+1.7)*.3+sin(x*4.7+.3)*.1;}
void main(){vec3 p=position;float t=uT;
/* correnti d'aria lente: il campo dipende dalla posizione, i granelli vicini si muovono insieme (sbuffi) */
vec3 q=p*.00045;float s=t*.18;
p.x+=n1(q.y*3.+s+ph.x*.15)*260.+n1(q.z*2.+s*.7)*140.+t*35.;
p.z+=n1(q.x*2.5+s*.8)*180.;
p.y=uY0+mod(p.y-uY0-t*(6.+ph.w*22.)+n1(q.x*3.+s*1.3)*120.,uYH);
vec3 d=p-uA0;float along=dot(d,uAX);float dist=length(d-uAX*along);
float beam=exp(-dist*dist/(uW*uW*(.4+max(along,0.)/8000.)));
/* davanti alla mollica quasi nulla */
float inF=step(uBox.x+150.,p.x)*step(p.x,uBox.z-150.)*step(uBox.y+120.,p.y)*step(p.y,uBox.w-150.)*step(-200.,p.z);
vI=(.012+.988*beam)*(.25+.75*ph.w)*(1.-.92*inF);
vR=vec3(ph.x,ph.z,fract(ph.w*7.31));
vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp((3.5+ph.z*30.)*uScale/-mv.z,1.5,64.);}`,
      fragmentShader: `uniform float uFade;varying float vI;varying vec3 vR;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){vec2 q=gl_PointCoord-.5;float c=cos(vR.x),s_=sin(vR.x);q=mat2(c,-s_,s_,c)*q;q.x*=1.+vR.z*1.6;
float ang=atan(q.y,q.x),r=length(q)*2.;float edge=.8+.09*sin(ang*2.+vR.x*5.)+.06*sin(ang*3.+vR.z*9.);
float a=smoothstep(edge,edge*.1,r);
if(a<.01)discard;gl_FragColor=vec4(vec3(1.,.96,.9)*a*vI*uFade*2.3*(.55+.45*(1.-vR.y)),1.);}` });
    const pts = new THREE.Points(pg, pm); pts.frustumCulled = false; pts.renderOrder = 50; iscene.add(pts);
    /* veli e sbuffi: nuvolette di farina sottili nel fascio, che girano e scorrono piano */
    const pc = document.createElement("canvas"); pc.width = pc.height = 256; const pq = pc.getContext("2d");
    for (let i = 0; i < 70; i++) { const x_ = 128 + R_(-70, 70), y_ = 128 + R_(-55, 55), r_ = R_(14, 60), g_ = pq.createRadialGradient(x_, y_, 0, x_, y_, r_);
      g_.addColorStop(0, `rgba(255,246,230,${R_(.03, .09)})`); g_.addColorStop(1, "rgba(255,246,230,0)"); pq.fillStyle = g_; pq.fillRect(0, 0, 256, 256) }
    const ptx = new THREE.CanvasTexture(pc); ptx.colorSpace = THREE.SRGBColorSpace; const puffs = [];
    for (let i = 0; i < 22; i++) { let u, P_, sz, k_ = 0; do { u = R_(0, .7); P_ = A0.clone().lerp(A1, u); P_.x += R_(-1, 1) * Hh * .35; P_.y += R_(-1, 1) * Hh * .25; sz = Hh * R_(.3, .6); k_++ } while (k_ < 30 && P_.x + sz * .4 > xl + (xr - xl) * .15 && P_.y - sz * .3 < -yt);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz * R_(.5, .8)), new THREE.MeshBasicMaterial({ map: ptx, color: 0xffc68a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: R_(.22, .5) }));
      m.position.set(P_.x, P_.y, R_(300, 1500)); m.userData = { p0: m.position.clone(), ph: R_(0, 6.28), sp: R_(.5, 1.2), op: m.material.opacity }; m.renderOrder = 48; iscene.add(m); puffs.push(m) }
    /* il fascio: lama di luce morbida davanti al pane */
    const c = document.createElement("canvas"); c.width = 256; c.height = 1024; const q = c.getContext("2d");
    for (let y = 0; y < 1024; y++) { const k = y / 1024, w_ = 30 + k * 110, a_ = .5 * Math.pow(1 - k, .6) * Math.min(1, k * 8);
      const g_ = q.createLinearGradient(128 - w_, 0, 128 + w_, 0); g_.addColorStop(0, "rgba(255,236,200,0)"); g_.addColorStop(.5, `rgba(255,236,200,${a_})`); g_.addColorStop(1, "rgba(255,236,200,0)"); q.fillStyle = g_; q.fillRect(0, y, 256, 1) }
    const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace;
    const L_ = A0.distanceTo(A1) * 1.25, sh = new THREE.Mesh(new THREE.PlaneGeometry(Hh * 1.4, L_), new THREE.MeshBasicMaterial({ map: bt, color: 0xffd3a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .5 }));
    const mid = A0.clone().lerp(A1, .55); sh.position.set(mid.x, mid.y, 900); sh.rotation.z = Math.atan2(AX.y, AX.x) + Math.PI / 2; sh.renderOrder = 49; iscene.add(sh);
    /* velo di farina sul palco attorno alla base */
    const fc = document.createElement("canvas"); fc.width = 1024; fc.height = 512; const fq = fc.getContext("2d");
    for (let i = 0; i < 30000; i++) { const a_ = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * 480, x_ = 512 + Math.cos(a_) * rr, y_ = 256 + Math.sin(a_) * rr * .45;
      const f_ = Math.pow(1 - rr / 490, 1.5); fq.fillStyle = `rgba(248,242,228,${(.03 + .09 * Math.random()) * f_})`; fq.beginPath(); fq.arc(x_, y_, .4 + Math.random() * .9, 0, 6.283); fq.fill() }
    const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
    const fd = new THREE.Mesh(new THREE.PlaneGeometry((xr - xl) * 1.7, TH * 2.4), new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false }));
    fd.rotation.x = -Math.PI / 2; fd.position.set(ox0 - bx, 2, TH * .2); ground.add(fd);
    /* apertura: farina sospesa. Un respiro lento la solleva attorno al pane; la polvere gira in volute morbide nella luce e poi si posa */
    const mkAir = (N, smoke) => { const P0 = new Float32Array(N * 3), R1 = new Float32Array(N * 4), w_ = xr - xl;
      for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random());
        P0[i * 3] = ox0 + Math.cos(a) * d * w_ * 1.05; P0[i * 3 + 1] = -yb + Hh * (Math.pow(Math.random(), smoke ? 1.6 : 1.25) * 1.45 - .05); P0[i * 3 + 2] = i % 4 ? R_(-TH - 900, -150) : R_(300, 1500);
        R1[i * 4] = Math.random(); R1[i * 4 + 1] = R_(.6, 1.3); R1[i * 4 + 2] = Math.pow(Math.random(), 2.2); R1[i * 4 + 3] = Math.random() * 6.283 }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P0, 3)); g.setAttribute("r1", new THREE.BufferAttribute(R1, 4));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uO: { value: 0 }, uW: { value: 0 }, uScale: FU.uScale, uH: { value: Hh }, uB: { value: new THREE.Vector4(ox0, -yb, w_, 0) } },
        vertexShader: `attribute vec4 r1;uniform float uO,uW,uScale,uH;uniform vec4 uB;varying float vA;varying vec3 vC;
float n(float x){return sin(x)*.55+sin(x*2.13+1.3)*.3+sin(x*4.31+.7)*.15;}
void main(){vec3 p=position;float t=uO*.55+uW*.32,e=1.-exp(-uO*.55),h=(p.y-uB.y)/uH;
/* corrente comune e lenta: i granelli vicini si muovono insieme, in larghe volute */
vec3 q=p/uH;float a=n(q.y*2.1+q.z*.8+t*.7)*1.9+n(q.x*1.7-t*.5)*1.2;
p.x+=uH*(.16*e+.13*cos(a)*e+.03*n(t*1.6+r1.w));
p.y+=uH*(.20*e*r1.y*(1.-.4*h)+.10*sin(a)*e-.022*uO*r1.y+.02*n(t*1.3+r1.w*2.));
p.z+=uH*.08*n(q.x*2.3+t*.6+r1.w*.2);p.y=max(p.y,uB.y+8.);
/* luce radente larga: piena vicino al controluce, sfuma in tutte le direzioni senza un bordo */
vec2 l=(p.xy-vec2(uB.x+uB.z*.3,uB.y+uH*.6))/(uH*vec2(1.7,1.1));float L=exp(-dot(l,l)*1.15);
float al=smoothstep(r1.x*.9,r1.x*.9+1.5,uO)*(1.-smoothstep(3.4+r1.x*.8,5.6+r1.x*.9,uO));
vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
${smoke ? "gl_PointSize=clamp(uH*(.45+.55*r1.z)*uScale/-mv.z,2.,1000.);vA=al*L*.05;" : "gl_PointSize=clamp((4.+r1.z*13.)*uScale/-mv.z,1.4,10.);vA=al*L*(.24+.6*r1.z);"}
vA*=1.-step(0.,p.z)*(.35+.6*smoothstep(1.2,3.,uO));vC=mix(vec3(1.,.70,.42),vec3(1.,.90,.76),clamp((p.z+600.)/1400.,0.,1.));}`,
        fragmentShader: smoke ? `varying float vA;varying vec3 vC;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}void main(){float r=length(gl_PointCoord-.5)*2.;float a=max(exp(-r*r*3.2)-.041,0.)*vA;gl_FragColor=vec4(max(vC*a+(h(gl_FragCoord.xy)-.5)*.006*step(.0005,a),0.),1.);}`
          : `varying float vA;varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.05,r);if(a*vA<.012)discard;gl_FragColor=vec4(vC*a*vA,1.);}` });
      const q_ = new THREE.Points(g, m); q_.frustumCulled = false; q_.renderOrder = smoke ? 51 : 52; iscene.add(q_); return q_ };
    const mob_ = Math.min(innerWidth, innerHeight) < 700, fall = [mkAir(mob_ ? 12000 : 30000, false), mkAir(mob_ ? 110 : 220, true)];
    /* controluce: lame di luce che filtrano da dietro il pane nella farina sospesa */
    const rays = new THREE.Mesh(new THREE.PlaneGeometry(Hh * 7, Hh * 7), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: FU.uT, uK: { value: 0 } },
      vertexShader: "varying vec2 vP;void main(){vP=(uv-.5)*7.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform float uT,uK;varying vec2 vP;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float r=length(vP);vec2 d=vP/max(r,.001);
/* il rumore gira su un cerchio: nessuna cucitura */
float a=n(d*4.+vec2(uT*.05,3.))*.6+n(d*9.+vec2(7.,-uT*.07))*.4;a=smoothstep(.26,.95,a);
float fog=.55+.75*n(vP*1.3+vec2(-uT*.05,uT*.03))*n(vP*2.9+vec2(uT*.06,9.))*2.;
float I=(a*.9+.16)*exp(-r*.85)*fog+.6*exp(-r*r*2.2);I*=smoothstep(3.4,1.6,r)*(.10+.90*smoothstep(-.62,-.12,vP.y));
vec3 c=mix(vec3(1.,.42,.13),vec3(1.,.76,.44),exp(-r*1.5));gl_FragColor=vec4(max(c*I*uK+(h(gl_FragCoord.xy)-.5)*.008*step(.001,I*uK),0.),1.);}` }));
    rays.position.set(xl + (xr - xl) * .56, -yb + Hh * .47, -TH - 380); rays.frustumCulled = false; iscene.add(rays);
    /* granelli vicinissimi all'obiettivo: dischi morbidi fuori fuoco che attraversano l'inquadratura */
    const NB = 46, bp = new Float32Array(NB * 3), br_ = new Float32Array(NB * 4); for (let i = 0; i < NB; i++) { bp.set([R_(-1, 1), R_(-1, 1), 0], i * 3); br_.set([Math.random(), R_(.4, 1), Math.pow(Math.random(), 2), Math.random() * 6.283], i * 4) }
    const bg_ = new THREE.BufferGeometry(); bg_.setAttribute("position", new THREE.BufferAttribute(bp, 3)); bg_.setAttribute("r1", new THREE.BufferAttribute(br_, 4));
    const bok = new THREE.Points(bg_, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uT: FU.uT, uO: { value: 0 }, uK: { value: 0 }, uPxH: { value: 900 } },
      vertexShader: `attribute vec4 r1;uniform float uT,uO,uK,uPxH;varying float vA,vS;
void main(){vec2 p=position.xy*1.15;p.x+=.10*sin(uT*.21*r1.y+r1.w)+uT*.012*r1.y;p.y+=.09*cos(uT*.17*r1.y+r1.w*1.7)-uT*.010;p=mod(p+1.15,2.3)-1.15;
/* la camera avanza: i granelli vicini scorrono verso i bordi */
p*=1.+.55*smoothstep(1.35,7.,uO)*(.4+r1.z);gl_Position=vec4(p,0.,1.);
vS=r1.z;gl_PointSize=uPxH*mix(.010,.058,r1.z);float s=exp(-dot(p-vec2(.25,.2),p-vec2(.25,.2))*.9);vA=uK*s*mix(.34,.10,r1.z)*(.55+.45*sin(uT*.6*r1.y+r1.w*3.));}`,
      fragmentShader: `varying float vA,vS;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.72,r)*(.7+.5*smoothstep(.45,.9,r));if(a*vA<.004)discard;gl_FragColor=vec4(vec3(1.,.74,.44)*a*vA,1.);}` }));
    bok.frustumCulled = false; bok.renderOrder = 60; iscene.add(bok);
    flour = { FU, puffs, sheet: sh, fall, dust: fd, rays, bok };
  }
  /* scatti più ravvicinati sopra la fetta, con la stessa dissolvenza del film in 2D */
  const lvM = I.lv.map((L, i) => { if (!i) return null; const m = new THREE.Mesh(new THREE.PlaneGeometry(L.rect[2], L.rect[3]), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, map: mk(L.img) }));
    m.position.set(L.rect[0] + L.rect[2] / 2, -(L.rect[1] + L.rect[3] / 2), .2 * i); m.renderOrder = i; m.visible = false; iscene.add(m); return m });
  const icam = new THREE.PerspectiveCamera(40, 1, 5, 80000), itgt = new THREE.Vector3();
  let ikey = "";
  /* manda subito tutte le immagini alla scheda grafica, così lo zoom non si ferma mai a caricarle */
  const warm = () => { iscene.traverse(m => { if (m.material) for (const k of ["map", "alphaMap", "normalMap"]) if (m.material[k] && m.material[k].image && (m.material[k].image.naturalWidth || m.material[k].image.width)) r.initTexture(m.material[k]) }) };
  function intro(W, H, dpr, x, st) {
    /* x: 0→1 avanzamento dell'apertura; st: {s, cx, cy, al}: stato del film 2D nello stesso istante */
    const k2 = W + "x" + H + "i"; if (ikey !== k2) { ikey = k2; key = ""; fkey = ""; r.setPixelRatio(dpr); r.setSize(W, H, false) }
    icam.aspect = W / H; icam.updateProjectionMatrix();
    const O_ = st.op == null ? 99 : st.op, d = (H / st.s) / (2 * TAN) * (1 + .3 * (1 - ss((O_ - 1.35) / 7))); /* camera sempre dritta: solo avanzamento, già durante l'apertura */
    icam.position.set(st.cx, -st.cy, d); icam.up.set(0, 1, 0); itgt.set(st.cx, -st.cy, 0); icam.lookAt(itgt);
    U.uFocus.value = d; U.uBlurK.value = 0;
    if (flour) { flour.FU.uT.value = window.__ft != null ? window.__ft : performance.now() / 1000; flour.FU.uFade.value = 1 - ss((x - .3) / .4); flour.FU.uScale.value = H * dpr / (2 * TAN);
      flour.sheet.material.opacity = .26 * flour.FU.uFade.value; flour.sheet.visible = flour.FU.uFade.value > 0; const T_ = flour.FU.uT.value; for (const m of flour.puffs) { const u = m.userData; m.position.set(u.p0.x + Math.sin(T_ * .07 * u.sp + u.ph) * 300 + Math.sin(T_ * .04) * 420, u.p0.y + Math.sin(T_ * .05 * u.sp + u.ph * 2) * 150, u.p0.z); m.rotation.z = u.ph + T_ * .03 * u.sp; m.material.opacity = u.op * flour.FU.uFade.value * (.6 + .4 * Math.sin(T_ * .11 * u.sp + u.ph)) } }
    for (let i = 1; i < lvM.length; i++) { const a = st.al[i] || 0, m = lvM[i]; m.visible = a > 0;
      m.material.opacity = a }
    { const O = st.op == null ? 99 : st.op, li = ss((O - 1.1) / 3.7); LU.uL.value = O; const hal = iscene.getObjectByName("halo"); /* prima il controluce, poi la luce sulla mollica */
      for (const m of lvM) if (m) m.material.color.setScalar(li); sun.intensity = 1.9 * (.12 * ss(O / 1.4) + .88 * li); amb.intensity = 1.5 * (.05 * ss(O / 1.4) + .95 * li); rim.intensity = 9 * ss(O / 1.6) * (1 - ss((O - 3.6) / 3.4));
      if (hal) hal.material.opacity = .72 * ss((O - 2.6) / 4); if (flour) { const kr = ss((O + .35) / 2.6) * (1 - ss((O - 5.4) / 4.2)), kb = ss((O - .2) / 1.6) * (1 - ss((O - 4.6) / 2.4));
        flour.rays.visible = kr > 0; flour.rays.material.uniforms.uK.value = kr * .95; flour.bok.visible = kb > 0; flour.bok.material.uniforms.uK.value = kb; flour.bok.material.uniforms.uO.value = O; flour.bok.material.uniforms.uPxH.value = H * dpr; flour.dust.material.opacity = li * .35; for (const m of flour.puffs) m.material.opacity *= .3 + .3 * ss((O - 3) / 4); flour.sheet.material.opacity *= .35 + .65 * li; for (const f of flour.fall) { f.visible = O < 7.4; f.material.uniforms.uO.value = O; f.material.uniforms.uW.value = st.w || 0 } } }
    r.render(iscene, icam); return r.domElement }
  /* ================= film dal passaggio in poi: foto → cavità 3D → lieviti e batteri → molecole ================= */
  const env = makeEnv(r); scene.environment = env;
  const hemi = new THREE.HemisphereLight(0xfff0dc, 0x8a5428, 1.7); scene.add(hemi);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const keyL = new THREE.DirectionalLight(0xffeccc, 2.6); scene.add(keyL); scene.add(keyL.target);
  keyL.castShadow = true; keyL.shadow.mapSize.set(SMS, SMS); keyL.shadow.bias = -.0005; keyL.shadow.normalBias = .02;
  const head = new THREE.PointLight(0xfff2e0, .7, 0, 0); scene.add(head);
  const cell = o.holes ? makeCell(scene, { F: o.F, holes: o.holes, mob: Math.min(innerWidth, innerHeight) < 700 }) : null; if (cell) cell.U.uPhoto.value = wallT;
  const pv = new THREE.Vector3();
  let scope = null; const ensure = () => { if (!scope && cell) scope = makeScope(cell.net, o.F, cell.zF) };
  const mkRT = () => { const t = new THREE.WebGLRenderTarget(4, 4, { samples: 4 }); t.texture.colorSpace = THREE.SRGBColorSpace; return t };
  const rtA = mkRT(), mkM = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), rtM = mkM(), rtN = mkM();
  const post = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
    uniforms: { tA: { value: rtA.texture }, tM: { value: rtM.texture }, tN: { value: rtN.texture }, uR: { value: 0 }, uIn: { value: 0 }, uG2: { value: 0 }, uTA: { value: 0 }, uT: { value: 0 }, uSh: { value: 0 }, uPx: { value: new THREE.Vector2() }, uM: { value: 0 }, uC: { value: new THREE.Vector2(.5, .5) }, uAsp: { value: 1 }, uB: { value: 0 }, uG: { value: 0 }, uOp: { value: 0 }, uFB: { value: 0 }, uRb: { value: 1 }, uMe: { value: Array.from({ length: 6 }, (_, i) => { const e = cell ? cell.net.mesh[i] : null; return e ? new THREE.Vector4(e.nx, e.ny, e.d, e.r) : new THREE.Vector4() }) }, uMc: { value: cell ? cell.net.mesh.map(e => e.c) : [0, 0, 0, 0, 0, 0] } },
    vertexShader: "varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `uniform sampler2D tA,tM,tN;uniform float uSh,uTA,uT,uM,uR,uIn,uG2,uAsp,uB,uG;uniform vec2 uPx,uC;varying vec2 vU;
#include <tonemapping_pars_fragment>
float lu(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float h1(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*17.);}
float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return n2(p)*.5+n2(p*2.1+3.7)*.3+n2(p*4.3+9.1)*.2;}
/* campo luminoso del microscopio: luce della lampada, sempre calda come il pane: miele sul glutine, avorio sui lieviti, quasi bianca sulle molecole, mai perfettamente uniforme, con residui fuori fuoco che scorrono piano */
vec3 lamp(vec2 u,float g_){vec2 p=(u-.5)*vec2(uAsp,1.);float a=fb(p*1.5+vec2(uT*.035,-uT*.022)),b=fb(p*3.1+vec2(-uT*.05,uT*.03)+7.);
vec3 mie=mix(vec3(.80,.52,.24),vec3(.99,.83,.56),smoothstep(.2,.8,a)),gri=mix(vec3(.80,.68,.50),vec3(.99,.92,.77),smoothstep(.2,.75,a)),aci=mix(vec3(.92,.85,.74),vec3(1.,.97,.91),smoothstep(.2,.75,a));
vec3 c=mix(mix(mie,gri,g_),aci,uB);c*=.93+.14*b;c*=1.10-.16*dot(p-vec2(-.12,.1),p-vec2(-.12,.1));return c*(1.+.008*sin(uT*9.)+.006*sin(uT*23.));}
/* risposta della pellicola: alte luci morbide */
vec3 film(vec3 c){vec3 f=c/pow(1.+pow(c,vec3(6.)),vec3(1./6.));f=min(f*1.02,1.);f=mix(vec3(lu(f)),f,1.12);return max(f*.985+vec3(.004,.005,.010),0.);}
vec3 wall(vec2 u){vec3 a=texture2D(tA,u).rgb;
if(uSh>0.){float s=0.;for(int i=0;i<8;i++){float an=float(i)*.785398+.3927;s+=lu(texture2D(tA,u+vec2(cos(an),sin(an))*uPx).rgb);}
float s2=0.;for(int i=0;i<8;i++){float an=float(i)*.785398;s2+=lu(texture2D(tA,u+vec2(cos(an),sin(an))*uPx*2.2).rgb);}
float l=lu(a),bl=(s/8.)*.6+(s2/8.)*.4,dl=clamp((l-bl)*uSh,-.09,.09);a*=max(0.,1.+dl/max(l,.02));}
return mix(a,ACESFilmicToneMapping(a*1.05),uTA);}
/* uM: 0 = parete del pane, 1 = vetrino. uR > 0: varco in cui si entra, al centro uC. Sulla parete è la pasta tra i granuli (alfa di tA), nella rete è una maglia tra sei fili (uMe).
   Granuli e fili restano interi davanti; nel varco c'è già il livello successivo, che si apre dal centro (uOp) */
uniform vec4 uMe[6];uniform float uOp,uRb,uFB,uMc[6];
void main(){vec3 c=vec3(0.);float lb=uM,m=0.,sh=1.;vec2 p=(vU-uC)*vec2(uAsp,1.);
if(uR>0.&&uIn>0.){vec2 w=p*uRb/uR;float px=uPx.y*uRb/uR,rr=length(w),op=uIn*(1.-smoothstep(uOp,uOp*1.3+.4,rr));
if(uM>.5){float d=9.;for(int i=0;i<6;i++){vec4 e=uMe[i];float s=dot(w,vec2(-e.y,e.x)),a=e.z-uMc[i]*s*s/(1.+s*s/8.)-e.w*1.12-dot(w,e.xy);d=min(d,a);}
m=smoothstep(-px-uFB,px*1.5+uFB,d)*op;sh=1.-.42*exp(-max(d,0.)/.09);}
else{float a=texture2D(tA,vU).a;m=smoothstep(.02,.16+uFB*2.,a)*op;sh=mix(.5,1.,smoothstep(0.,.9,a));}}
if(m<.999)c=uM>.5?film(lamp(vU,uG)*texture2D(tM,vU).rgb):wall(vU);
if(m>0.){vec3 T=uM>.5?texture2D(tN,vU).rgb:texture2D(tM,vU).rgb,b=film(lamp(vU,uG2)*T);
/* ombra calda dei bordi del varco: si guarda dentro uno spessore */
b*=mix(vec3(1.),vec3(sh,sh*sh,sh*sh*sh),1.-smoothstep(.7,1.6,uR));c=mix(c,b,m);lb=mix(lb,1.,m);}
vec2 gp=floor(gl_FragCoord.xy)+fract(uT*7.13)*vec2(417.,231.);float gr=fract(sin(dot(gp,vec2(12.9898,78.233)))*43758.5453)-.5,g2=n2(gl_FragCoord.xy*.55+fract(uT*3.7)*vec2(911.,377.))-.5;
c+=gr*.016*uTA*(.4+sqrt(max(lu(c),0.)))*(1.-lb)+(gr*.018+g2*.034)*lb*sqrt(max(lu(c),0.));gl_FragColor=vec4(max(c,0.),1.);
#include <colorspace_fragment>
}` });
  const pq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post); pq.frustumCulled = false; const pScene = new THREE.Scene(); pScene.add(pq); const pCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let fkey = "", KT = null, C0 = new THREE.Vector3(), Bt = new THREE.Vector3();
  const RATE = o.RATE || Math.log(1.5) / 6, T2 = 20.6;
  function poseP(t, st, W, H) {
    const h = st.h, d0 = (H / h.s) / (2 * TAN);
    if (t <= o.tH) { const d = (H / st.s) / (2 * TAN); cam.position.set(st.cx, -st.cy, d) }
    else {
      const kk = W + "x" + H + ":" + h.s.toFixed(5);
      if (!KT || KT.k !== kk) { C0.set(h.cx, -h.cy, d0); Bt.copy(cell.c); const L0 = C0.distanceTo(Bt), k0 = (h.a || RATE) * d0 / L0, Ke = Math.log(L0 / (.2 * cell.Rm)), dt = .01;
        const bump = x => ss((x - o.tH) / 2) * (1 - .8 * ss((x - 14.6) / 2.8)); let ib = 0; for (let x = o.tH; x < T2; x += dt) ib += bump(x + dt / 2) * dt;
        const A = k0 + (Ke - k0 * (T2 - o.tH)) / ib, tab = [0]; for (let x = o.tH; x < 31; x += dt) tab.push(tab[tab.length - 1] + (k0 + (A - k0) * bump(x + dt / 2)) * dt);
        KT = { k: kk, tab, dt } }
      const f = (t - o.tH) / KT.dt, i = Math.min(KT.tab.length - 2, Math.floor(f)), K = KT.tab[i] + (KT.tab[i + 1] - KT.tab[i]) * (f - i);
      cam.position.copy(Bt).addScaledVector(C0.clone().sub(Bt), Math.exp(-K)) }
    { const dd = cell && t > o.tH ? Math.max(1, cam.position.z - cell.c.z) : Math.max(1, cam.position.z); cam.near = Math.max(.05, dd * .02); cam.far = dd * 40 + 200; cam.updateProjectionMatrix() }
    cam.up.set(0, 1, 0); tgt.set(cam.position.x, cam.position.y, cam.position.z - 100); cam.lookAt(tgt); cam.updateMatrixWorld();
    /* scatti: stessa regola di dissolvenza del film 2D, con la scala equivalente della camera */
    const zc = Math.max(cam.position.z, 1e-3), s = H / (2 * TAN * zc), cx = cam.position.x, cy = -cam.position.y;
    for (let i = 0; i < layers.length; i++) { const L = layers[i]; if (cam.position.z < .5) { L.m.visible = false; continue } if (!i) { L.m.visible = true; continue }
      const P = layers[i - 1], [rx_, ry_, rw_, rh_] = L.rect, res = cl((s * dpr_ * P.rect[2] / (P.img.naturalWidth || 1e9) - .3) / .2);
      const cv = Math.min((cx - rx_) * s / (W / 2), (rx_ + rw_ - cx) * s / (W / 2), (cy - ry_) * s / (H / 2), (ry_ + rh_ - cy) * s / (H / 2));
      const a = L.img.complete && L.img.naturalWidth ? Math.min(res, cl((cv - .3) / .2)) : 0; L.m.material.opacity = a; L.m.visible = a > 0 }
  }
  let dpr_ = 1, lastMM = 0; const camG = new THREE.PerspectiveCamera(), bub = new THREE.Vector3(), sh = new THREE.Vector2(), lerp_ = (a, b, k) => a + (b - a) * k;
  function film(W, H, dpr, t, st) {
    dpr_ = dpr; const k2 = W + "x" + H + "f" + dpr; if (fkey !== k2) { fkey = k2; key = ""; ikey = ""; r.setPixelRatio(dpr); r.setSize(W, H, false);
      for (const rt of [rtM, rtN]) rt.setSize(Math.round(W * dpr), Math.round(H * dpr)); for (const rt of [rtA]) { const sm = W * H * dpr * dpr > 5.2e6 ? 2 : 4; if (rt.samples !== sm) { rt.dispose(); rt.samples = sm } rt.setSize(Math.round(W * dpr), Math.round(H * dpr)) } post.uniforms.uPx.value.set(1 / (W * dpr), 1 / (H * dpr)); }
    cam.aspect = W / H; cam.updateProjectionMatrix();
    /* niente stacchi: dalla parete alla rete la luce cambia da sola, poi la messa a fuoco scende da uno strato all'altro */
    const E0 = 14.7, E1 = 17.3, X0 = 18.5, X1 = 20.7, wP = t < X1, mic = !!cell && t > 13.7, inA = mic && t < E1, inB = t > 17.7 && t < X1; let R_ = 0, mL = 1; if (mic) ensure();
    if (wP) {
      if (cell && t > o.tH) cell.U.uC0.value.set(st.h.cx, -st.h.cy, (H / st.h.s) / (2 * TAN)); /* punto di vista da cui la parete coincide con la foto */
      poseP(t, st, W, H);
      const on = !!cell && t > o.tH; MKU.uMaskOn.value = on ? 1 : 0;
      if (cell) { cell.show(on); cell.setMix(ss((t - o.tH - .5) / 2.6), cl((t - o.tH - 1.9) / 3.1), t, .42 * ss((t - 15.7) / 1.1)) }
      /* tuffo nella pasta: la camera accelera dritta nel varco tra i granuli (poi nella maglia tra i fili), finché il varco copre lo schermo */
      const zP = cam.position.z; if (mic) { camG.copy(cam); const B = bub.set(cell.net.B.X, cell.net.B.Y, inA ? cell.zW : cell.zF), far = Math.hypot(W / H, 1) * .5 * 1.25, dive = (e, rb, c) => { const D = c.position.z - B.z, De = rb / (2 * TAN * far), k = Math.exp(lerp_(0, Math.log(De / D), e)); c.position.set(B.x + (c.position.x - B.x) * k, B.y + (c.position.y - B.y) * k, B.z + D * k); c.near = Math.max(.02, D * k * .02); c.updateProjectionMatrix(); c.updateMatrixWorld(); pv.copy(B).project(c); post.uniforms.uC.value.set(pv.x * .5 + .5, pv.y * .5 + .5); R_ = rb / (2 * TAN * (c.position.z - B.z)); post.uniforms.uRb.value = rb; post.uniforms.uOp.value = 9 * e * e + 2.4 * ss((R_ - .05) / .22) };
        const shift = () => { const k = 1 - ss((R_ - .25) / .8), C = post.uniforms.uC.value; sh.set((C.x * 2 - 1) * k, (C.y * 2 - 1) * k) }, es = x => { x = cl(x); return x * x * x * (x * (6 * x - 15) + 10) };
        if (inA) { const e = ss((t - E0) / (E1 - E0)); dive(e, 1.0, cam); B.z = cell.zF; camG.position.z = B.z + (camG.position.z - B.z) * (1 + .5 * (1 - e)); camG.position.x = lerp_(B.x, camG.position.x, e); camG.position.y = lerp_(B.y, camG.position.y, e); camG.updateMatrixWorld(); shift(); camG.projectionMatrix.elements[8] = -sh.x; camG.projectionMatrix.elements[9] = -sh.y }
        else if (inB) { const e = es((t - X0) / (X1 - X0)); dive(e, .86, camG); mL = 1 + .9 * (1 - e); shift() } }
      /* luci della cavità: una lampada sulla camera e una luce radente che gira piano, così il rilievo si legge */
      head.position.copy(cam.position);
      if (cell) { const an = t * .3, dir = new THREE.Vector3(-.55 + .25 * Math.cos(an), .62 + .15 * Math.sin(an), .62).normalize(), dist = Math.max(1, cam.position.z - cell.c.z), hs = Math.min(70, Math.max(4, dist * .95));
        keyL.target.position.set(cam.position.x, cam.position.y, cell.c.z); keyL.position.copy(keyL.target.position).addScaledVector(dir, hs * 3 + 20);
        const sc_ = keyL.shadow.camera; sc_.left = sc_.bottom = -hs; sc_.right = sc_.top = hs; sc_.near = 1; sc_.far = hs * 6 + 60; sc_.updateProjectionMatrix(); keyL.shadow.normalBias = hs * .015; keyL.shadow.bias = -.0008; keyL.castShadow = t > o.tH + .6 }
      /* ingrandimento reale della camera: distanza dalla parete che si sta guardando */
      if (cell && st.MM) { const dE = zP + cell.D * ss((t - o.tH) / 2.5), sE = H / (2 * TAN * Math.max(dE, 1e-3)); lastMM = st.MM / sE }
}
    /* gioco di fuoco: la rete entra sfocata e si mette a fuoco, poi i suoi fili si sfocano quando li si attraversa e arrivano a fuoco i lieviti */
    const foc = { a: .035 * (1 - ss((t - 15.6) / 1.3)) + .045 * ss((t - 19.1) / .9), b: .03 * (1 - ss((t - 19.3) / 1.2)) };
    const u = post.uniforms, outW = !mic || inA;
    if (outW) { r.setRenderTarget(rtA); r.render(scene, cam); r.setRenderTarget(null) }
    if (mic) scope.render(r, rtM, t, W, H, wP ? camG : null, 0, inB ? rtN : null, mL, sh, foc);
    u.uFB.value = inA ? .42 * ss((t - 15.7) / 1.1) : inB ? foc.a * (camG.position.z - cell.zF) : 0; u.uTA.value = ss((t - 15.6) / 2.4); u.uT.value = t; u.uM.value = outW ? 0 : 1; u.uAsp.value = W / H; u.uB.value = ss((t - 24.4) / 1.8);
    u.uR.value = R_; u.uIn.value = inA || inB ? ss((R_ - .045) / .2) : 0; u.uG.value = wP ? 0 : 1; u.uG2.value = inB ? 1 : 0;
    u.uSh.value = (window.__nosh ? 0 : 1) * 1.1 * ss((t - st.T3) / 3) * (1 - ss((t - o.tH - .5) / 2.6));
    r.render(pScene, pCam); return r.domElement;
  }
  const warm0 = warm;
  const warmAll = () => { warm0(); ensure(); try { r.compile(scene, cam); if (scope) scope.render(r, rtM, 25.5, 16, 9, cam, 1); r.compile(pScene, pCam) } catch (e) { } };
  const mmAt = (tt, H, MM) => { if (!KT || !cell || tt <= o.tH) return lastMM; const f = (tt - o.tH) / KT.dt, i = Math.min(KT.tab.length - 2, Math.floor(f)), K = KT.tab[i] + (KT.tab[i + 1] - KT.tab[i]) * (f - i);
    const z = Bt.z + (C0.z - Bt.z) * Math.exp(-K), dE = z + cell.D * ss((tt - o.tH) / 2.5); return MM / (H / (2 * TAN * Math.max(dE, 1e-3))) };
  return { render, intro, warm: warmAll, film, mm: () => lastMM, mmAt };
}
