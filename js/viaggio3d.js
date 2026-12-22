/* Viaggio nella fetta, prova C: scene 3D.
   1) apertura: la fetta vera, con il suo spessore e la crosta, poggiata sul tavolo da lavoro; la camera si porta in verticale.
   2) ingresso nell'alveolo: gli scatti macro prendono rilievo (profondità ricavata da luce e ombra) e la camera scende
      nella cavità con un leggero movimento, seguendo esattamente lo zoom del film. Unità: pixel della foto base (y in su = -y foto). */
import * as THREE from "./three.module.min.js";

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
  const DZ = 46, layers = [];
  o.lv.forEach((L, i) => {
    const [x, y, w, h] = L.rect, NX = 260, NY = Math.round(NX * h / w);
    const geo = new THREE.PlaneGeometry(w, h, NX, NY), pos = geo.attributes.position, dep = new Float32Array(pos.count);
    for (let k = 0; k < pos.count; k++) dep[k] = depthAt(x + w / 2 + pos.getX(k), y + h / 2 - pos.getY(k));
    const mat = new THREE.MeshBasicMaterial({ map: mk(L.img), transparent: i > 0, depthWrite: i === 0, opacity: i ? 0 : 1 });
    if (i === 0) mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "diffuseColor.rgb *= texture2D( map, vMapUv ).rgb;") };
    else mat.depthTest = false; /* sovrapposto allo scatto sotto, con lo stesso rilievo */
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
    const kR = ss(x / .4) * (1 - ss((x - .7) / .3)); setRelief(kR); /* il rilievo cresce, poi all'arrivo torna piano: l'inquadratura finale coincide con quella dell'animazione */
    const d = (H / st.s) / (2 * TAN), b = Math.sin(Math.PI * ss(x)), th = .30 * b * b, az = -Math.PI / 2 + .9 * (ss(x) - .5);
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


  /* --- apertura: la fetta poggiata sul tavolo da lavoro, vista di sbieco; la camera si alza e si mette in verticale --- */
  const I = o.intro, iscene = new THREE.Scene();
  const [wS, wB, shI, crI, crN, outl] = await Promise.all([loadImg(I.woodS), loadImg(I.woodB), loadImg(I.shadow), loadImg(I.crust), loadImg(I.crustN), fetch(I.outline).then(x => x.json())]);
  const TH = I.TH, [wx, wy, ww, wh] = I.woodR, EDGE = I.edge;
  /* sfondo dietro il tavolo: laboratorio fuori fuoco, caldo e scuro */
  { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const q = c.getContext("2d");
    const gr = q.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#24160c"); gr.addColorStop(.55, "#4a2e17"); gr.addColorStop(1, "#4e321a"); q.fillStyle = gr; q.fillRect(0, 0, 512, 256);
    const bk = [[40, 150, 40, .16], [110, 120, 26, .12], [170, 95, 34, .10], [250, 140, 48, .13], [330, 110, 30, .14], [400, 150, 44, .10], [470, 115, 30, .12], [520, 160, 38, .1], [200, 175, 22, .1], [300, 180, 26, .08]];
    for (const [x, y, rr, a] of bk) { const b = q.createRadialGradient(x, y, 0, x, y, rr); b.addColorStop(0, "rgba(255,196,120," + a * 2.4 + ")"); b.addColorStop(1, "rgba(255,190,110,0)"); q.fillStyle = b; q.fillRect(0, 0, 512, 256) }
    const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace;
    const bw = 40000, bh = 16000, bg = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: bt }));
    bg.rotation.x = Math.PI / 2; bg.position.set(FWc / 2, -(EDGE - 5000), bh / 2 - 5000); iscene.add(bg); iscene.background = new THREE.Color(0x24160c) }
  /* piano del tavolo: venatura nitida vicino alla fetta, fuori fuoco man mano che si allontana (profondità di campo) */
  const wtS = mk(wS), wtB = mk(wB), wmat = new THREE.MeshBasicMaterial({ map: wtS, transparent: true });
  const U = { mapB: { value: wtB }, uFocus: { value: 1000 }, uBlurK: { value: 0 }, uEdge: { value: 1 - (EDGE - wy) / wh } };
  wmat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vVD;").replace("#include <project_vertex>", "#include <project_vertex>\nvVD = -mvPosition.z;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vVD;uniform sampler2D mapB;uniform float uFocus,uBlurK,uEdge;")
      .replace("#include <map_fragment>", `vec2 q_=vMapUv-.5;float vg_=1.-.55*pow(clamp(length(vec2(q_.x,q_.y*1.1))/.6,0.,1.),2.);vg_=max(vg_,.45);
float b_=max(uBlurK,clamp(abs(vVD-uFocus)/(uFocus*.45),0.,1.));
vec3 cS_=texture2D(map,vMapUv).rgb*vg_, cB_=texture2D(mapB,vMapUv,b_*2.5).rgb;
diffuseColor.rgb*=mix(cS_,cB_,smoothstep(0.,1.,b_));diffuseColor.a*=1.-smoothstep(uEdge-.06,uEdge,vMapUv.y);`) };
  const XW = 4, wg = new THREE.PlaneGeometry(ww * XW, wh); { const ua = wg.attributes.uv; for (let i = 0; i < ua.count; i++) ua.setX(i, (ua.getX(i) - .5) * XW + .5) }
  for (const t of [wtS, wtB]) { t.wrapS = THREE.MirroredRepeatWrapping; t.needsUpdate = true }
  const wood = new THREE.Mesh(wg, wmat); wood.position.set(wx + ww / 2, -(wy + wh / 2), -TH); iscene.add(wood);
  /* ombra di contatto sotto la fetta */
  const shT = mk(shI, false), shm = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: shT, transparent: true, depthWrite: false });
  const shp = new THREE.Mesh(new THREE.PlaneGeometry(FWc, FHc), shm); shp.position.set(FWc / 2, -FHc / 2, -TH + .5); iscene.add(shp);
  /* la fetta: faccia superiore = foto, fianco = crosta, con il suo spessore */
  const shape = new THREE.Shape(outl.map(([x, y]) => new THREE.Vector2(x, -y)));
  const topG = new THREE.ShapeGeometry(shape);
  { const pa = topG.attributes.position, ua = topG.attributes.uv; for (let i = 0; i < pa.count; i++) ua.setXY(i, pa.getX(i) / FWc, 1 + pa.getY(i) / FHc) }
  const topT = mk(o.intro.lv[0].img);
  const topM = new THREE.MeshBasicMaterial({ map: topT });
  topM.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "diffuseColor.rgb *= texture2D( map, vMapUv ).rgb;") };
  iscene.add(new THREE.Mesh(topG, topM));
  /* fianco: la crosta che gira tutto intorno, con lo spigolo superiore arrotondato */
  { const n = outl.length, prof = [[0, -2], [3, -8], [7, -20], [9, -40], [10, -TH * .5], [9, -TH + 12], [6, -TH]], m = prof.length;
    let cx_ = 0, cy_ = 0; for (const [x, y] of outl) { cx_ += x; cy_ += y } cx_ /= n; cy_ /= n;
    const posA = [], uvA = [], idx = []; let L = 0, Lt = 0; for (let i = 0; i < n; i++) { const [x, y] = outl[i], [qx, qy] = outl[(i + 1) % n]; Lt += Math.hypot(qx - x, qy - y) }
    for (let i = 0; i <= n; i++) { const [x, y] = outl[i % n], [px, py] = outl[(i + n - 1) % n], [nx, ny] = outl[(i + 1) % n];
      if (i) { const [qx, qy] = outl[i - 1]; L += Math.hypot(x - qx, y - qy) }
      let ox = ny - py, oy = -(nx - px); const ln = Math.hypot(ox, oy) || 1; ox /= ln; oy /= ln;
      if (ox * (x - cx_) + oy * (y - cy_) < 0) { ox = -ox; oy = -oy } /* normale verso l'esterno */
      for (let j = 0; j < m; j++) { const [o_, z] = prof[j]; posA.push(x + ox * o_, -(y + oy * o_), z); uvA.push(L / Lt, -z / TH) } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = (i + 1) * m + j; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(posA, 3)); sg.setAttribute("uv", new THREE.Float32BufferAttribute(uvA, 2)); sg.setIndex(idx); sg.computeVertexNormals();
    const crT = mk(crI), cnT = mk(crN, false); for (const t of [crT, cnT]) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping }
    iscene.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: crT, normalMap: cnT, normalScale: new THREE.Vector2(1.3, 1.3), roughness: .55, metalness: 0, side: THREE.DoubleSide }))) }
  iscene.add(new THREE.HemisphereLight(0xfff3e0, 0x5a3418, 1.5));
  const sun = new THREE.DirectionalLight(0xffe2b8, 1.9); sun.position.set(-1.2, -1.6, 2.2); iscene.add(sun);
  /* scatti più ravvicinati sopra la fetta, con la stessa dissolvenza del film in 2D */
  const lvM = I.lv.map((L, i) => { if (!i) return null; const m = new THREE.Mesh(new THREE.PlaneGeometry(L.rect[2], L.rect[3]), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
    m.position.set(L.rect[0] + L.rect[2] / 2, -(L.rect[1] + L.rect[3] / 2), .2 * i); m.renderOrder = i; m.visible = false; iscene.add(m); return m });
  const icam = new THREE.PerspectiveCamera(40, 1, 5, 80000), itgt = new THREE.Vector3();
  let ikey = "";
  function intro(W, H, dpr, x, st) {
    /* x: 0→1 avanzamento dell'apertura; st: {s, cx, cy, al}: stato del film 2D nello stesso istante */
    const k2 = W + "x" + H + "i"; if (ikey !== k2) { ikey = k2; key = ""; r.setPixelRatio(dpr); r.setSize(W, H, false) }
    icam.aspect = W / H; icam.updateProjectionMatrix();
    const e = 1 - ss(x), th = I.tilt * e, d = (H / st.s) / (2 * TAN) * (1 + .18 * e);
    itgt.set(st.cx, -st.cy - I.lift * e, 0);
    icam.position.set(itgt.x, itgt.y - d * Math.sin(th), d * Math.cos(th)); icam.up.set(0, 1, 0); icam.lookAt(itgt);
    U.uFocus.value = d * (1 + .08 * e); U.uBlurK.value = .25 + .75 * ss((x - .35) / .55);
    for (let i = 1; i < lvM.length; i++) { const a = st.al[i] || 0, m = lvM[i]; m.visible = a > 0;
      if (a > 0 && !m.material.map) { const L = I.lv[i]; if (L.img.complete && L.img.naturalWidth) { m.material.map = mk(L.img); m.material.needsUpdate = true } else m.visible = false }
      m.material.opacity = a }
    r.render(iscene, icam); return r.domElement }
  return { render, intro };
}
