import { angleGap, fitGarment, makeSmoother, mirrorPose, newBody, pickArmPose, swapSides, turnOf } from './pose-fit.js';

const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0';
const MODEL = kind => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${kind}/float16/1/pose_landmarker_${kind}.task`;
const DIST = 3, VIEW_H = 2 * DIST * Math.tan(Math.PI / 12); // the stage camera has a 30° field of view
const LOST_AFTER = 1100;
const HEADROOM = .5; // blank space added above the image: people are found even with the head at the edge
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// The heavy model is the only one that follows a person who turns their back; phones cannot run it in real time.
const SIZES = ['lite', 'full', 'heavy'];
let shared = null, size = matchMedia('(pointer: coarse)').matches ? 1 : 2;
function loadDetector() {
  return (shared ??= createDetector(SIZES[size]).catch(e => { shared = null; throw e; }));
}
// Returns a promise with the next smaller detector, or null when there is none.
function smallerDetector() {
  if (!size) return null;
  size--; shared = null;
  return loadDetector();
}
async function createDetector(kind) {
  const { FilesetResolver, PoseLandmarker } = await import(`${LIB}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
  const make = delegate => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL(kind), delegate }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .4, minTrackingConfidence: .4 });
  try { return await make('GPU'); } catch { return make('CPU'); }
}

// Garment shapes simulated with the arms at several heights (see tools/build-tee.js).
let baked = null;
async function loadArmShapes() {
  if (baked) return baked;
  const at = f => new URL(`../models/${f}`, import.meta.url).href;
  const [meta, buf] = await Promise.all([fetch(at('tee-arms.json')).then(r => r.json()), fetch(at('tee-arms.bin')).then(r => r.arrayBuffer())]);
  const { total, block, scale, min } = meta;
  const poses = meta.angles.map((_, p) => {
    const q = new Uint16Array(buf, p * block, total * 3), n = new Int8Array(buf, p * block + Math.ceil(total * 6 / 4) * 4, total * 3), pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
    for (let i = 0; i < q.length; i++) { pos[i] = q[i] * scale + min[i % 3]; nor[i] = n[i] / 127; }
    return { pos, nor };
  });
  return (baked = { ...meta, poses });
}

const CAMERA_ERRORS = {
  NotAllowedError: 'El navegador no tiene permiso para usar la cámara. Actívalo en el icono junto a la dirección y vuelve a intentarlo.',
  NotFoundError: 'No encontramos una cámara en este dispositivo.',
  NotReadableError: 'Otra aplicación está usando la cámara. Ciérrala y vuelve a intentarlo.',
};

// `view` is the visible canvas: it shows exactly the frame that was analysed, so garment and body stay in step.
export function createMirror(stage, video, view, { getHeight, onHint, load = loadDetector }) {
  let detector = null, shapes = null, stamp = 0, stream = null, running = false, session = 0, fit = null, seen = 0, lastFrame = -1, clock = 0, rig = null, own = null, rect = null, raw = null, odd = 0, body = newBody(), doubt = 0, cost = 0, ran = 0, swapping = false;
  const smoothLm = makeSmoother({ minCut: 2.2, beta: 26 }), smoothW = makeSmoother({ minCut: 1.2, beta: 4 });
  const input = document.createElement('canvas'), feed = input.getContext('2d');
  const paint = view.getContext('2d'), probe = Object.assign(document.createElement('canvas'), { width: 24, height: 14 }).getContext('2d', { willReadFrequently: true });
  const room = { level: 1, side: 0, tint: [1, 1, 1], at: 0 };

  // Invisible stand-ins for the wearer: they hide the parts of the garment that sit behind the body.
  function buildRig(THREE, scene) {
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false }), g = new THREE.Group();
    const part = geo => { const m = new THREE.Mesh(geo, mat); m.renderOrder = -1; m.frustumCulled = false; g.add(m); return m; };
    const neck = part(new THREE.CylinderGeometry(.056, .058, .22, 28)); neck.position.set(0, .755, -.014);
    const head = part(new THREE.SphereGeometry(.1, 24, 16)); head.scale.set(.85, 1.2, 1); head.position.set(0, .93, .015);
    const torso = part(new THREE.CylinderGeometry(1, 1, .62, 32)); torso.scale.set(.125, 1, .08); torso.position.set(0, .2, 0);
    const limb = (r, l) => { const geo = new THREE.CapsuleGeometry(r, l, 6, 14); geo.translate(0, l / 2, 0); return part(geo); };
    const arms = [0, 1].map(() => ({ upper: limb(.036, .13), fore: part(new THREE.CylinderGeometry(.034, .044, 1, 14)), hand: part(new THREE.SphereGeometry(.055, 14, 10)) }));
    arms.forEach(a => scene.add(a.fore, a.hand)); // these follow the image directly, not the body
    scene.add(g);
    return { g, arms };
  }

  // While the mirror is open the garment uses its own editable vertices.
  function takeOver(THREE) {
    let at = 0;
    own = shapes.meshes.map(m => {
      const geo = stage.geometries[m.name], keep = { p: geo.attributes.position, n: geo.attributes.normal }, start = at; at += m.count;
      const p = new THREE.BufferAttribute(new Float32Array(m.count * 3), 3).setUsage(THREE.DynamicDrawUsage), n = new THREE.BufferAttribute(new Float32Array(m.count * 3), 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', p); geo.setAttribute('normal', n);
      return { geo, keep, start, p, n };
    });
    const base = shapes.poses[1].pos, w = new Float32Array(shapes.total); // 1 = wearer's left half
    for (let i = 0; i < w.length; i++) { const t = clamp((base[i * 3] + .05) / .1, 0, 1); w[i] = t * t * (3 - 2 * t); }
    own.side = w;
  }
  function giveBack() { own?.forEach(o => { o.geo.setAttribute('position', o.keep.p); o.geo.setAttribute('normal', o.keep.n); }); own = null; }
  function shape(l, r) {
    const A = shapes.poses[l.lower], B = shapes.poses[l.upper], C = shapes.poses[r.lower], D = shapes.poses[r.upper], w = own.side;
    for (const o of own) for (const [out, k] of [[o.p, 'pos'], [o.n, 'nor']]) {
      const a = A[k], b = B[k], c = C[k], d = D[k], v = out.array;
      for (let i = 0, j = o.start * 3; i < v.length; i++, j++) {
        const s = w[(j / 3) | 0], L = a[j] + (b[j] - a[j]) * l.t, R = c[j] + (d[j] - c[j]) * r.t;
        v[i] = R + (L - R) * s;
      }
      out.needsUpdate = true;
    }
  }

  function readRoom(now) { // colour, level and side of the real light
    if (now - room.at < 250) return;
    const first = !room.at; room.at = now;
    probe.drawImage(view, 0, 0, 24, 14);
    const d = probe.getImageData(0, 0, 24, 14).data, half = [0, 0], sum = [0, 0, 0]; let level = 0;
    for (let i = 0; i < d.length; i += 4) {
      const y = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11, x = (i / 4) % 24;
      half[x < 12 ? 0 : 1] += y; level += Math.min(y, 200);
      if (y < 225) for (let k = 0; k < 3; k++) sum[k] += d[i + k]; // skip blown-out windows
    }
    level /= d.length / 4 * 255;
    const top = Math.max(...sum) || 1, k = first ? 1 : .25, ease = (a, b) => a + (b - a) * k;
    room.level = ease(room.level, clamp(.38 + level * .95, .45, 1.1));
    room.side = ease(room.side, clamp((half[1] - half[0]) / (half[0] + half[1] + 1) * 3, -1, 1));
    room.tint = room.tint.map((v, i) => ease(v, 1 - (1 - sum[i] / top) * .3));
  }

  function detect(now) {
    if (video.readyState < 2 || video.currentTime === lastFrame) return;
    lastFrame = video.currentTime; clock = Math.max(clock + 1, Math.round(now));
    const vw = video.videoWidth, vh = video.videoHeight;
    if (view.width !== vw || view.height !== vh) { view.width = vw; view.height = vh; layout(); }
    paint.setTransform(-1, 0, 0, 1, vw, 0); paint.drawImage(video, 0, 0, vw, vh);
    const w = Math.min(960, vw), h = Math.round(w * vh / vw), top = Math.round(h * HEADROOM);
    if (input.width !== w || input.height !== h + top) { input.width = w; input.height = h + top; feed.fillStyle = '#777'; feed.fillRect(0, 0, w, top); }
    feed.drawImage(video, 0, top, w, h);
    const t0 = performance.now(), res = detector.detectForVideo(input, clock), lm = res.landmarks[0], world = res.worldLandmarks[0];
    if (++ran > 20) cost += (Math.min(performance.now() - t0, 150) - cost) * .02; // the first frames compile shaders and say nothing
    if (cost > 55 && !swapping) { // too slow for this computer
      const next = smallerDetector();
      if (next) { swapping = true; next.then(d => { detector = d; }).catch(() => {}).finally(() => { cost = ran = 0; swapping = false; }); }
    }
    readRoom(now);
    if (!lm) return;
    let m = mirrorPose(lm.map(p => ({ ...p, y: p.y * (h + top) / h - top / h })), world);
    // Nobody turns half a circle between two frames: treat it as swapped labels unless it lasts.
    if (fit && now - seen < LOST_AFTER && angleGap(turnOf(m.world), fit.yaw) > Math.PI / 2) {
      doubt += now - stamp;
      if (doubt < 1200) m = swapSides(m); else { doubt = 0; smoothLm.reset(); smoothW.reset(); fit = null; }
    } else doubt = Math.max(0, doubt - (now - stamp));
    stamp = now; raw = m;
    const f = fitGarment({ lm: smoothLm(m.lm, now / 1000), world: smoothW(m.world, now / 1000) }, { aspect: vw / vh, height: getHeight(), body });
    if (!f || Math.abs(f.roll) > .9 || f.perMetre < .15) return;
    // A body cannot flip or change size between two frames: wait until the new reading holds.
    if (fit && now - seen < LOST_AFTER) {
      const spin = Math.abs(Math.atan2(Math.sin(f.yaw - fit.yaw), Math.cos(f.yaw - fit.yaw))), grow = Math.abs(Math.log(f.perMetre / fit.perMetre)), leap = Math.hypot(f.mid[0] - fit.mid[0], f.mid[1] - fit.mid[1]);
      if (spin > 1.2 || grow > .4 || leap > .3) { odd ||= now; if (now - odd < 700) return; }
    }
    if (fit) f.arms = f.arms.map((a, i) => a ?? fit.arms[i]); // keep the last pose of an arm that leaves the frame
    odd = 0; fit = f; seen = now;
  }

  // Shows the whole camera image, never cropped, inside the space the page leaves for it.
  function layout() {
    if (!view.width) return;
    const b = view.parentElement.getBoundingClientRect(), s = Math.min(b.width / view.width, b.height / view.height);
    const w = view.width * s, h = view.height * s;
    rect = { x: b.left + (b.width - w) / 2, y: b.top + (b.height - h) / 2, w, h };
    Object.assign(view.style, { width: `${w}px`, height: `${h}px`, left: `${rect.x - b.left}px`, top: `${rect.y - b.top}px` });
    const el = stage.renderer.domElement;
    el.style.clipPath = `inset(${rect.y}px ${innerWidth - rect.x - w}px ${Math.max(0, el.clientHeight - rect.y - h)}px ${rect.x}px)`;
  }
  addEventListener('resize', () => running && layout());

  function place({ camera, garment, arms, size, key, hemi, W, H, T: THREE }) {
    const now = performance.now();
    if (running) detect(now);
    camera.position.set(0, 0, DIST); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
    rig ??= buildRig(THREE, stage.scene);
    const lost = !running || !fit || !rect || now - seen > LOST_AFTER;
    garment.visible = rig.g.visible = !lost;
    if (lost) rig.arms.forEach(a => { a.fore.visible = a.hand.visible = false; });
    onHint(!running ? '' : lost ? 'Aléjate hasta que se vean tu cabeza y tus caderas' : !fit.hips ? 'Da un paso atrás hasta que se vean tus caderas' : !fit.head ? 'Tu cabeza sale del cuadro: aléjate un poco más' : '');
    if (lost) return;
    if (!own) takeOver(THREE);

    key.position.set(room.side * 3 || .01, 2.4, 2.6); key.lookAt(key.target.position);
    const contrast = Math.abs(room.side);
    key.intensity = room.level * (1.7 + contrast * 1.1); hemi.intensity = room.level * (1.35 - contrast * .45);
    key.color.setRGB(...room.tint, THREE.SRGBColorSpace); hemi.color.copy(key.color);
    stage.scene.environmentIntensity = .55 * room.level;

    const toX = x => (rect.x + x * rect.h - W / 2) / H * VIEW_H, toY = y => -(rect.y + y * rect.h - H / 2) / H * VIEW_H;
    const k = fit.perMetre * rect.h / H * VIEW_H;
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), fit.roll).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fit.yaw));
    const [jx, jy, jz] = stage.SHOULDER, back = turn.clone().invert();
    const put = (g, s) => { g.quaternion.copy(turn); g.scale.set(...s); g.position.set(toX(fit.mid[0]), toY(fit.mid[1]), 0).sub(new THREE.Vector3(0, jy * s[1], 0).applyQuaternion(turn)); };
    put(garment, [k * size[0] * fit.wide, k * size[1], k * size[0] * fit.wide * 1.18]);
    put(rig.g, [k * fit.wide, k, k * fit.wide * 1.1]);

    const up = new THREE.Vector3(0, 1, 0), local = v => { const d = new THREE.Vector3(...v).applyQuaternion(back); d.z *= .8; return d.normalize(); };
    const picks = [1, -1].map((s, i) => {
      const dir = fit.arms[i] ? local(fit.arms[i]) : new THREE.Vector3(s * .3, -.95, 0).normalize();
      if (dir.x * s < .02) { dir.x = s * .02; dir.normalize(); } // an arm never crosses inside the ribs
      const pick = pickArmPose(dir.toArray(), shapes.angles);
      // The baked shape already has the right height: only the forward or backward swing is left.
      const flat = new THREE.Vector3(s * Math.cos(pick.height), -Math.sin(pick.height), 0), axis = flat.clone().cross(dir), angle = Math.min(flat.angleTo(dir), 1.1);
      if (axis.lengthSq() > 1e-6) { axis.normalize(); arms[i].set(axis.x, axis.y, axis.z, angle); } else arms[i].set(0, 1, 0, 0);
      const { upper, fore, hand } = rig.arms[i], root = new THREE.Vector3(s * jx, jy, jz);
      upper.position.copy(root).addScaledVector(dir, .17); upper.quaternion.setFromUnitVectors(up, dir);
      fore.visible = hand.visible = !!fit.fore[i];
      if (fore.visible) {
        const [e, w] = fit.fore[i].map(([x, y, z]) => new THREE.Vector3(toX(x), toY(y), z * k)), along = w.clone().sub(e), a = e.clone().addScaledVector(along, .25);
        fore.position.copy(a).lerp(w, .5); fore.scale.set(k, along.length() * .75, k); fore.quaternion.setFromUnitVectors(up, along.clone().normalize());
        hand.position.copy(w).addScaledVector(along.normalize(), .07 * k); hand.scale.setScalar(k);
      }
      return pick;
    });
    shape(...picks);
  }

  function stop() {
    session++; running = false; fit = null; stream?.getTracks().forEach(t => t.stop()); stream = null;
    video.srcObject = null; smoothLm.reset(); smoothW.reset(); lastFrame = -1; room.at = 0; body = newBody(); cost = ran = 0;
    paint.setTransform(1, 0, 0, 1, 0, 0); paint.clearRect(0, 0, view.width, view.height);
    if (rig) { rig.g.visible = false; rig.arms.forEach(a => { a.fore.visible = a.hand.visible = false; }); }
  }

  return {
    get running() { return running; },
    get stream() { return stream; },
    get debug() { return { fit, raw, rect, cost, model: SIZES[size] }; },
    // Opening the mirror already starts the download, so the camera button responds sooner.
    enter() { stage.setMirror(place); load().catch(() => {}); loadArmShapes().catch(() => {}); },
    leave() { stop(); giveBack(); stage.setMirror(null); stage.renderer.domElement.style.clipPath = ''; },
    stop, layout,
    // Throws an Error whose message is ready to show.
    async start() {
      stop(); const mine = session;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara aquí. Abre la tienda con https en Safari o Chrome.');
      let s;
      try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }); }
      catch (e) { throw new Error(CAMERA_ERRORS[e.name] ?? 'No se pudo encender la cámara. Vuelve a intentarlo.'); }
      if (mine !== session) { s.getTracks().forEach(t => t.stop()); return false; }
      stream = s; video.srcObject = s; await video.play();
      try { [detector, shapes] = await Promise.all([load(), loadArmShapes()]); } catch (e) { console.error(e); if (mine === session) stop(); throw new Error('No se pudo cargar el probador. Revisa tu conexión y vuelve a intentarlo.'); }
      if (mine !== session) return false;
      s.getVideoTracks()[0].addEventListener('ended', () => { if (mine === session) stop(); });
      running = true; return true;
    },
    // Must be called right after a render, while the drawing buffer is still valid.
    snapshot(gl) {
      const c = Object.assign(document.createElement('canvas'), { width: view.width, height: view.height }), g = c.getContext('2d'), r = gl.width / innerWidth;
      g.drawImage(view, 0, 0); g.drawImage(gl, rect.x * r, rect.y * r, rect.w * r, rect.h * r, 0, 0, c.width, c.height);
      return new Promise(done => c.toBlob(done, 'image/jpeg', .92));
    },
  };
}
