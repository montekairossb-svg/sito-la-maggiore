/* Viaggio nella fetta, prova C: volo 3D dentro l'alveolo.
   La foto dell'alveolo (scatto 105 mm) diventa una superficie in rilievo; la cavità continua in un tunnel
   ricostruito con la mollica vera degli scatti. Unità di misura: pixel della foto base (asse y verso l'alto = -y foto). */
import * as THREE from "./three.module.min.js";

const ss = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
function loadImg(src) { return new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src }) }
function noise3(x, y, z) { /* rumore liscio economico, deterministico */
  return (Math.sin(x * 1.7 + Math.sin(y * 2.3 + z * .7) * 1.3) + Math.sin(y * 1.9 + Math.sin(z * 1.6 + x * .9) * 1.4) + Math.sin(z * 2.1 + Math.sin(x * 1.3 + y * .8) * 1.2)) / 3 }

export async function create(o) {
  /* o: {img, rect:[x,y,w,h], F:[x,y], R, depth, wall, wallN} */
  const [dImg, wImg, nImg] = await Promise.all([loadImg(o.depth), loadImg(o.wall), loadImg(o.wallN)]);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const fogC = new THREE.Color(0x3c200c); scene.background = fogC; scene.fog = new THREE.Fog(fogC, 1e4, 2e4);
  const cam = new THREE.PerspectiveCamera(40, 1, .5, 6000);
  const TAN = Math.tan(20 * Math.PI / 180);
  const FWc = o.FW, FHc = o.FH, [rx, ry, rw, rh] = o.rect, fx = o.F[0], fy = -o.F[1], R = o.R;

  /* --- rilievo: la foto prende volume, profondità ricavata da luce e ombra --- */
  const NX = 360, NY = Math.round(NX * rh / rw), DZ = 34;
  const geo = new THREE.PlaneGeometry(rw, rh, NX, NY);
  const dc = document.createElement("canvas"); dc.width = dImg.width; dc.height = dImg.height;
  const dg = dc.getContext("2d"); dg.drawImage(dImg, 0, 0); const dd = dg.getImageData(0, 0, dc.width, dc.height).data;
  const pos = geo.attributes.position, uv = geo.attributes.uv, dep = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i), v = 1 - uv.getY(i), px = Math.min(dc.width - 1, Math.round(u * (dc.width - 1))), py = Math.min(dc.height - 1, Math.round(v * (dc.height - 1)));
    dep[i] = dd[(py * dc.width + px) * 4] / 255;
  }
  /* il fondo più scuro dell'alveolo si apre dolcemente sul tunnel (trasparenza sfumata, nessun bordo netto) */
  const col = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) { col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = 1; col[i * 4 + 3] = 1 }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
  const tex = new THREE.Texture(o.img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = r.capabilities.getMaxAnisotropy();
  if (o.img.complete && o.img.naturalWidth) tex.needsUpdate = true; else o.img.addEventListener("load", () => { tex.needsUpdate = true }, { once: true });
  const rm = new THREE.MeshBasicMaterial({ map: tex, fog: true, vertexColors: true, transparent: true });
  rm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", "#ifdef USE_MAP\n diffuseColor.rgb *= texture2D( map, vMapUv ).rgb;\n#endif") }; /* conta solo la trasparenza del bordo dell'alveolo, non quella della foto */
  const relief = new THREE.Mesh(geo, rm);
  relief.position.set(rx + rw / 2, -(ry + rh / 2), 0); scene.add(relief);
  const ca = geo.attributes.color; let lastK = -1, lastH = -1;
  const setRelief = (k, h) => { /* k: quanto rilievo; h: quanto si apre il fondo dell'alveolo */
    if (Math.abs(k - lastK) > 1e-4) { for (let i = 0; i < pos.count; i++) pos.setZ(i, -DZ * k * dep[i]); pos.needsUpdate = true; lastK = k }
    if (Math.abs(h - lastH) > 1e-4) { for (let i = 0; i < pos.count; i++) ca.setW(i, 1 - h * ss((dep[i] - .8) / .17)); ca.needsUpdate = true; lastH = h } };

  /* --- tunnel dentro l'alveolo: curva che scende e gira, pareti di mollica vera --- */
  const P = (x, y, z) => new THREE.Vector3(fx + x, fy + y, z);
  const tPts = [P(0, 0, -30), P(-6, -10, -110), P(-40, -34, -200), P(-110, -40, -270), P(-200, -6, -310), P(-280, 60, -330), P(-340, 140, -340), P(-420, 230, -360), P(-520, 300, -390), P(-640, 340, -420)];
  const tube = new THREE.CatmullRomCurve3(tPts, false, "centripetal");
  const TS = 360, RS = 64, tg = new THREE.TubeGeometry(tube, TS, 1, RS, false);
  const tp = tg.attributes.position, fr = tube.computeFrenetFrames(TS, false);
  for (let i = 0; i <= TS; i++) {
    const u = i / TS, c = tube.getPointAt(u), N = fr.normals[i], B = fr.binormals[i];
    const R0 = R * (1.25 + 1.9 * (1 - ss(u / .1))) * (1 + .35 * Math.sin(u * 9.4) * ss(u / .2)) * (1 + .5 * ss((u - .35) / .25));
    for (let j = 0; j <= RS; j++) {
      const th = j / RS * Math.PI * 2, k = i * (RS + 1) + j;
      const n = noise3(Math.cos(th) * 1.3 + u * 7, Math.sin(th) * 1.3, u * 11) * .34 + noise3(Math.cos(th) * 4 + u * 31, Math.sin(th) * 4, u * 29) * .12;
      const rr = R0 * (1 + n);
      const co = -Math.cos(th), si = Math.sin(th); /* stesso verso di TubeGeometry */
      tp.setXYZ(k, c.x + rr * (co * N.x + si * B.x), c.y + rr * (co * N.y + si * B.y), c.z + rr * (co * N.z + si * B.z));
    }
  }
  tg.computeVertexNormals();
  { const nm = tg.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i <= TS; i++) { const a = i * (RS + 1), b = a + RS; /* cucitura: stessa normale ai due lati */
    v.set(nm.getX(a) + nm.getX(b), nm.getY(a) + nm.getY(b), nm.getZ(a) + nm.getZ(b)).normalize(); nm.setXYZ(a, v.x, v.y, v.z); nm.setXYZ(b, v.x, v.y, v.z) } }
  const wt = new THREE.Texture(wImg), wn = new THREE.Texture(nImg);
  for (const t of [wt, wn]) { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(12, 5); t.anisotropy = r.capabilities.getMaxAnisotropy(); t.needsUpdate = true }
  wt.colorSpace = THREE.SRGBColorSpace;
  const wm = new THREE.MeshStandardMaterial({ map: wt, normalMap: wn, normalScale: new THREE.Vector2(1.4, 1.4), roughness: .5, metalness: 0, side: THREE.BackSide, color: 0xffffff });
  /* pareti sottili: la mollica è bucata, dai pori si vedono le celle vicine attraversate dalla luce */
  const pc = document.createElement("canvas"); pc.width = 1024; pc.height = 512; const pq = pc.getContext("2d");
  pq.fillStyle = "#fff"; pq.fillRect(0, 0, 1024, 512); let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 22; i++) { const x = rnd() * 1024, y = rnd() * 512, rr = 5 + Math.pow(rnd(), 2.6) * 34, sx = .7 + rnd() * .6, an = rnd() * 3.14;
    for (const dx of [-1024, 0, 1024]) for (const dy of [-512, 0, 512]) { pq.save(); pq.translate(x + dx, y + dy); pq.rotate(an); pq.scale(sx, 1 / sx);
      const gr = pq.createRadialGradient(0, 0, 0, 0, 0, rr * 1.8); gr.addColorStop(0, "#000"); gr.addColorStop(.5, "#000"); gr.addColorStop(.62, "#888"); gr.addColorStop(1, "rgba(255,255,255,0)");
      pq.fillStyle = gr; pq.beginPath(); pq.arc(0, 0, rr * 1.8, 0, 7); pq.fill(); pq.restore() } }
  const pt = new THREE.CanvasTexture(pc); pt.wrapS = pt.wrapT = THREE.RepeatWrapping; pt.repeat.set(9, 3);
  wm.alphaMap = pt; wm.alphaTest = .5;
  wm.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <alphamap_fragment>",
    "float am_ = texture2D( alphaMap, vAlphaMapUv ).g; diffuseColor.rgb *= mix( .5, 1., smoothstep( .5, .9, am_ ) ); diffuseColor.a *= am_;") };
  const tunnel = new THREE.Mesh(tg, wm); scene.add(tunnel);
  /* le celle dietro le pareti: stessa mollica, più calda e luminosa (luce che filtra) */
  const og = tg.clone(); { const op = og.attributes.position; for (let i = 0; i <= TS; i++) { const c = tube.getPointAt(i / TS); for (let j = 0; j <= RS; j++) { const k = i * (RS + 1) + j;
    op.setXYZ(k, c.x + (op.getX(k) - c.x) * 2.6, c.y + (op.getY(k) - c.y) * 2.6, c.z + (op.getZ(k) - c.z) * 2.6) } } og.computeVertexNormals() }
  const om = new THREE.MeshStandardMaterial({ map: wt, normalMap: wn, roughness: .6, side: THREE.BackSide, color: 0x8a5a30, emissive: 0x5a2a0a, emissiveIntensity: .25 });
  scene.add(new THREE.Mesh(og, om));
  scene.add(new THREE.HemisphereLight(0xfff0d0, 0x8a5020, 1.1));
  const lamp = new THREE.PointLight(0xffd59a, 2.2, 0, 0); cam.add(lamp); lamp.position.set(0, 18, 0); scene.add(cam);

  /* --- percorso della camera: discesa a passo di zoom, poi dentro il tunnel lungo la curva --- */
  let path = null, Lp = 0, key = "";
  function setup(W, H, s, cx, cy, a, dur) {
    const d0 = (H / s) / (2 * TAN), A = new THREE.Vector3(cx, -cy, d0);
    const pts = [A, new THREE.Vector3(lerp(cx, fx, .5), lerp(-cy, fy, .5), d0 * .45), new THREE.Vector3(fx, fy, 24), ...tPts.slice(1, 5), tube.getPointAt(.55)];
    path = new THREE.CatmullRomCurve3(pts, false, "centripetal"); Lp = path.getLength();
    /* velocità: all'inizio uguale allo zoom (v = a·distanza), poi accelera dolcemente nel tunnel */
    const n = 400, dt = dur / n, v0 = a * d0; let sAcc = 0; const S = [0];
    const raw = []; for (let i = 0; i < n; i++) { const tt = (i + .5) * dt; raw.push(v0 * Math.exp(-a * tt) * (1 - ss(tt / dur * 1.6)) + ss(tt / dur * 1.3) * 1) }
    /* la seconda componente è scalata per arrivare in fondo esattamente a fine tempo */
    let s1 = 0, s2 = 0; for (let i = 0; i < n; i++) { const tt = (i + .5) * dt; s1 += v0 * Math.exp(-a * tt) * (1 - ss(tt / dur * 1.6)) * dt; s2 += ss(tt / dur * 1.3) * dt }
    const kB = Math.max(0, (Lp * .985 - s1) / s2);
    for (let i = 0; i < n; i++) { const tt = (i + .5) * dt; sAcc += (v0 * Math.exp(-a * tt) * (1 - ss(tt / dur * 1.6)) + kB * ss(tt / dur * 1.3)) * dt; S.push(sAcc) }
    path.S = S; path.dur = dur; path.d0 = d0;
  }
  const lerp = (a, b, k) => a + (b - a) * k;
  const look = new THREE.Vector3(), down = new THREE.Vector3(0, 0, -1), tmp = new THREE.Vector3();
  function render(W, H, dpr, tau, hand) {
    /* hand: {s,cx,cy,a,dur} stato dello zoom 2D al momento del passaggio */
    const k2 = W + "x" + H + ":" + hand.s.toFixed(4);
    if (k2 !== key) { key = k2; ikey = ""; r.setPixelRatio(dpr); r.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); setup(W, H, hand.s, hand.cx, hand.cy, hand.a, hand.dur) }
    const n = path.S.length - 1, f = Math.max(0, Math.min(n, tau / path.dur * n)), i = Math.min(n - 1, Math.floor(f));
    let sArc = path.S[i] + (path.S[i + 1] - path.S[i]) * (f - i); if (tau > path.dur) sArc = path.S[n] + (tau - path.dur) * 6;
    const u = Math.min(1, sArc / Lp), p = path.getPointAt(u);
    cam.position.copy(p);
    const tg_ = path.getTangentAt(Math.min(1, u + .004)), kL = ss((u - .12) / .3);
    look.copy(down).lerp(tg_, kL).normalize();
    { const kE = ss((u - .5) / .45); if (kE > 0) { tmp.copy(tube.getPointAt(.8)).sub(p).normalize(); look.lerp(tmp, kE).normalize() } } /* in fondo guarda la cella successiva, che va al centro */ tmp.copy(p).add(look); cam.up.set(0, 1, 0); cam.lookAt(tmp);
    setRelief(ss(tau / .9), ss((tau - .25) / 1.1));
    const dz = Math.max(30, p.z);  /* nebbia: lontana all'inizio (foto identica), poi avvolge il fondo dell'alveolo */
    const kf = ss((u - .15) / .35); scene.fog.near = lerp(path.d0 * 3, 60, kf); scene.fog.far = lerp(path.d0 * 6, 420, kf);
    lamp.intensity = lerp(.8, 3.2, ss((u - .15) / .3));
    r.render(scene, cam);
    return r.domElement;
  }

  /* --- apertura: la fetta poggiata sul tavolo da lavoro, vista di sbieco; la camera si alza e si mette in verticale --- */
  const I = o.intro, iscene = new THREE.Scene();
  const [wS, wB, shI, crI, outl] = await Promise.all([loadImg(I.woodS), loadImg(I.woodB), loadImg(I.shadow), loadImg(I.crust), fetch(I.outline).then(x => x.json())]);
  const mk = (im, srgb = true) => { const t = new THREE.Texture(im); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy(); t.needsUpdate = true; return t };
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
    const posA = [], uvA = [], idx = []; let L = 0;
    for (let i = 0; i <= n; i++) { const [x, y] = outl[i % n], [px, py] = outl[(i + n - 1) % n], [nx, ny] = outl[(i + 1) % n];
      if (i) { const [qx, qy] = outl[i - 1]; L += Math.hypot(x - qx, y - qy) }
      let ox = ny - py, oy = -(nx - px); const ln = Math.hypot(ox, oy) || 1; ox /= ln; oy /= ln;
      if (ox * (x - cx_) + oy * (y - cy_) < 0) { ox = -ox; oy = -oy } /* normale verso l'esterno */
      for (let j = 0; j < m; j++) { const [o_, z] = prof[j]; posA.push(x + ox * o_, -(y + oy * o_), z); uvA.push(L / 900, -z / (TH + 30)) } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = (i + 1) * m + j; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(posA, 3)); sg.setAttribute("uv", new THREE.Float32BufferAttribute(uvA, 2)); sg.setIndex(idx); sg.computeVertexNormals();
    const crT = mk(crI); crT.wrapS = crT.wrapT = THREE.MirroredRepeatWrapping;
    iscene.add(new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: crT, roughness: .8, metalness: 0, side: THREE.DoubleSide }))) }
  iscene.add(new THREE.HemisphereLight(0xfff3e0, 0x5a3418, 1.5));
  const sun = new THREE.DirectionalLight(0xffe2b8, 1.9); sun.position.set(-1.2, -1.6, 2.2); iscene.add(sun);
  /* scatti più ravvicinati sopra la fetta, con la stessa dissolvenza del film in 2D */
  const lvM = I.lv.map((L, i) => { if (!i) return null; const m = new THREE.Mesh(new THREE.PlaneGeometry(L.rect[2], L.rect[3]), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
    m.position.set(L.rect[0] + L.rect[2] / 2, -(L.rect[1] + L.rect[3] / 2), .2 * i); m.renderOrder = i; m.visible = false; iscene.add(m); return m });
  const icam = new THREE.PerspectiveCamera(40, 1, 5, 80000), tgt = new THREE.Vector3();
  let ikey = "";
  function intro(W, H, dpr, x, st) {
    /* x: 0→1 avanzamento dell'apertura; st: {s, cx, cy, al}: stato del film 2D nello stesso istante */
    const k2 = W + "x" + H + "i"; if (ikey !== k2) { ikey = k2; key = ""; r.setPixelRatio(dpr); r.setSize(W, H, false) }
    icam.aspect = W / H; icam.updateProjectionMatrix();
    const e = 1 - ss(x), th = I.tilt * e, d = (H / st.s) / (2 * TAN) * (1 + .18 * e);
    tgt.set(st.cx, -st.cy - I.lift * e, 0);
    icam.position.set(tgt.x, tgt.y - d * Math.sin(th), d * Math.cos(th)); icam.up.set(0, 1, 0); icam.lookAt(tgt);
    U.uFocus.value = d * (1 + .08 * e); U.uBlurK.value = .25 + .75 * ss((x - .35) / .55);
    for (let i = 1; i < lvM.length; i++) { const a = st.al[i] || 0, m = lvM[i]; m.visible = a > 0;
      if (a > 0 && !m.material.map) { const L = I.lv[i]; if (L.img.complete && L.img.naturalWidth) { m.material.map = mk(L.img); m.material.needsUpdate = true } else m.visible = false }
      m.material.opacity = a }
    r.render(iscene, icam); return r.domElement }
  return { render, intro };
}
