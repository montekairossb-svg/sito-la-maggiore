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
  const DZ = 28, layers = [];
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
  const roll = Math.atan2(-(lowR[1] - lowL[1]), lowR[0] - lowL[0]), bx = (lowL[0] + lowR[0]) / 2, by = (lowL[1] + lowR[1]) / 2;
  const ground = new THREE.Group(); ground.position.set(bx, -by - 2, 0); ground.rotation.z = roll; iscene.add(ground);
  /* tavolo: piano orizzontale sotto il pane, venatura nitida ovunque */
  const wtS = mk(wS), wtB = mk(wB), wmat = new THREE.MeshBasicMaterial({ map: wtS, transparent: true });
  const U = { mapB: { value: wtB }, uFocus: { value: 1000 }, uBlurK: { value: 0 }, uEdge: { value: .93 } };
  wmat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vVD;").replace("#include <project_vertex>", "#include <project_vertex>\nvVD = -mvPosition.z;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vVD;uniform sampler2D mapB;uniform float uFocus,uBlurK,uEdge;")
      .replace("#include <map_fragment>", `float b_=uBlurK;
vec3 cS_=texture2D(map,vMapUv).rgb, cB_=texture2D(mapB,vMapUv,b_*2.5).rgb;
diffuseColor.rgb*=mix(cS_,cB_*1.08,smoothstep(0.,1.,b_));diffuseColor.a*=1.-smoothstep(uEdge-.05,uEdge,vMapUv.y);`) };
  const TW = 40000, TD = 16000, TF = 7000; /* larghezza, profondità, quanto viene verso la camera */
  const wg = new THREE.PlaneGeometry(TW, TD); { const ua = wg.attributes.uv; for (let i = 0; i < ua.count; i++) ua.setX(i, ua.getX(i) * TW / 9000) }
  for (const t of [wtS, wtB]) { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true }
  const wood = new THREE.Mesh(wg, wmat); wood.rotation.x = -Math.PI / 2; wood.position.set(ox0 - bx, 0, TF - TD / 2); ground.add(wood);
  /* sfondo dietro il tavolo: parete calda in penombra (niente sfocature) */
  { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const q = c.getContext("2d");
    const gr = q.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#1e120a"); gr.addColorStop(.6, "#3e2614"); gr.addColorStop(1, "#4a2e17"); q.fillStyle = gr; q.fillRect(0, 0, 512, 256);
    const bt = new THREE.CanvasTexture(c); bt.colorSpace = THREE.SRGBColorSpace;
    const bw = 60000, bh = 30000, bg = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: bt }));
    bg.position.set(ox0 - bx, bh / 2 - 6000, TF - TD - 3000); bg.name = "bg"; ground.add(bg); iscene.background = new THREE.Color(0x1e120a) }
  /* ombra del pane sul tavolo: morbida intorno alla base, più scura dove tocca */
  { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const q = c.getContext("2d");
    const g1 = q.createRadialGradient(256, 128, 10, 256, 128, 250); g1.addColorStop(0, "rgba(0,0,0,.62)"); g1.addColorStop(.55, "rgba(0,0,0,.35)"); g1.addColorStop(1, "rgba(0,0,0,0)");
    q.setTransform(1, 0, 0, .5, 0, 64); q.fillStyle = g1; q.fillRect(0, 0, 512, 512);
    const st_ = new THREE.CanvasTexture(c), sw = (xr - xl) * 1.45, sd = TH * 2.6;
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(sw, sd), new THREE.MeshBasicMaterial({ map: st_, transparent: true, depthWrite: false, color: 0x000000 }));
    sp.material.alphaMap = st_; sp.rotation.x = -Math.PI / 2; sp.position.set(ox0 - bx, 1, -sd * .32); ground.add(sp);
    const ct = new THREE.Mesh(new THREE.PlaneGeometry(xr - xl, 26), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .55, depthWrite: false }));
    ct.rotation.x = -Math.PI / 2; ct.position.set((xl + xr) / 2 - bx, 1.5, 8); ground.add(ct) }
  /* il mezzo pane: faccia tagliata = foto; dietro, il volume della pagnotta che si chiude a cupola, rivestito di crosta */
  const shape = new THREE.Shape(outl.map(([x, y]) => new THREE.Vector2(x, -y)));
  const topG = new THREE.ShapeGeometry(shape);
  { const pa = topG.attributes.position, ua = topG.attributes.uv; for (let i = 0; i < pa.count; i++) ua.setXY(i, pa.getX(i) / FWc, 1 + pa.getY(i) / FHc) }
  const topT = mk(o.intro.lv[0].img);
  const topM = new THREE.MeshBasicMaterial({ map: topT });
  topM.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "diffuseColor.rgb *= texture2D( map, vMapUv ).rgb;") };
  topM.side = THREE.DoubleSide; const faceM = new THREE.Mesh(topG, topM); iscene.add(faceM);
  let crustM; { const n = outl.length, DEP = TH, NS = 14, posA = [], uvA = [], idx = []; /* TH = profondità della mezza pagnotta */
    let L = 0, Lt = 0; for (let i = 0; i < n; i++) { const [x, y] = outl[i], [qx, qy] = outl[(i + 1) % n]; Lt += Math.hypot(qx - x, qy - y) }
    for (let i = 0; i <= n; i++) { const [x, y] = outl[i % n]; if (i) { const [qx, qy] = outl[i - 1]; L += Math.hypot(x - qx, y - qy) }
      for (let j = 0; j <= NS; j++) { const a_ = j / NS * Math.PI / 2, k = Math.cos(a_), z = -Math.sin(a_) * DEP;
        /* si stringe verso il dietro, restando appoggiata sulla base */
        const px = bx + (x - bx) * (.25 + .75 * k), py = by + (y - by) * (.12 + .88 * k);
        posA.push(px, -py, z); uvA.push(L / Lt, j / NS) } }
    for (let i = 0; i < n; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, b = (i + 1) * (NS + 1) + j; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(posA, 3)); sg.setAttribute("uv", new THREE.Float32BufferAttribute(uvA, 2)); sg.setIndex(idx); sg.computeVertexNormals();
    const crT = mk(crI), cnT = mk(crN, false); for (const t of [crT, cnT]) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(1, 3) }
    iscene.add(crustM = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: crT, normalMap: cnT, normalScale: new THREE.Vector2(1.3, 1.3), roughness: .55, metalness: 0, side: THREE.DoubleSide }))) }
  iscene.add(new THREE.HemisphereLight(0xfff3e0, 0x5a3418, 1.5));
  const sun = new THREE.DirectionalLight(0xffe2b8, 1.9); sun.position.set(-1.2, 1.6, 2.2); iscene.add(sun);
  /* resa "teatro": niente tavolo di legno; il pane illuminato come da un faro su un palco scuro,
     con un piano nero appena accennato sotto (ombra e riflesso leggeri). Il buio sta solo attorno al pane. */
  if (I.theatre) {
    wood.visible = false; iscene.getObjectByName("bg").visible = false; const K = 0x070403; iscene.background = new THREE.Color(K);
    const pool = (w, h, cx, cy, rx, ry, c0) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const q = c.getContext("2d");
      q.fillStyle = "#070403"; q.fillRect(0, 0, w, h); q.save(); q.translate(cx, cy); q.scale(1, ry / rx);
      const g_ = q.createRadialGradient(0, 0, 0, 0, 0, rx); g_.addColorStop(0, c0); g_.addColorStop(.45, "rgba(30,17,8,1)"); g_.addColorStop(1, "rgba(7,4,3,1)");
      q.fillStyle = g_; q.fillRect(-rx, -rx, 2 * rx, 2 * rx); q.restore(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t };
    /* fondale: buio pieno, senza linee d'orizzonte */
    /* palco: piano scuro, semitrasparente per lasciar vedere un riflesso tenue del pane */
    const FS = 60000, fl = new THREE.Mesh(new THREE.PlaneGeometry(FS, FS), new THREE.MeshBasicMaterial({ map: pool(2048, 2048, 1024, 1024, 176, 176, "rgba(62,37,18,1)"), transparent: true, opacity: .93, depthWrite: false }));
    fl.rotation.x = -Math.PI / 2; fl.position.set(ox0 - bx, 0, -TH * .4); fl.renderOrder = -1; ground.add(fl);
    const rf = new THREE.Group(); rf.add(faceM.clone(), crustM.clone()); rf.scale.y = -1; rf.position.y = -2 * (by + 2); iscene.add(rf);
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
    const k2 = W + "x" + H + "i"; if (ikey !== k2) { ikey = k2; key = ""; r.setPixelRatio(dpr); r.setSize(W, H, false) }
    icam.aspect = W / H; icam.updateProjectionMatrix();
    const d = (H / st.s) / (2 * TAN); /* camera sempre dritta: solo avanzamento */
    icam.position.set(st.cx, -st.cy, d); icam.up.set(0, 1, 0); itgt.set(st.cx, -st.cy, 0); icam.lookAt(itgt);
    U.uFocus.value = d; U.uBlurK.value = 0;
    for (let i = 1; i < lvM.length; i++) { const a = st.al[i] || 0, m = lvM[i]; m.visible = a > 0;
      m.material.opacity = a }
    r.render(iscene, icam); return r.domElement }
  return { render, intro, warm };
}
