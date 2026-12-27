import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as TX from './textures.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const MID = .35; // garment centre height
const FOV = 30, SPAN = 2 * Math.tan(FOV * Math.PI / 360);

// The light in the room also decides the interface theme (see main.js).
const LIGHTS = {
  sol:     { key: 3.5, keyC: '#fff8ee', pos: [-2.6, 2.9, 2.5], hemi: .95, env: .5, bag: 1.5, rimA: 0, rimB: 0, slit: 0, line: 1, exp: 1.0 },
  estudio: { key: 2.0, keyC: '#ffffff', pos: [-1.5, 2.6, 3.0], hemi: 1.15, env: .85, bag: 1.4, rimA: 0, rimB: 0, slit: 1, line: 1, exp: 1.0 },
  noche:   { key: .8, keyC: '#c9d4ea', pos: [-1.6, 3.0, 2.2], hemi: .16, env: .3, bag: .6, rimA: 24, rimB: 9, slit: 1, line: 1, exp: 1.1 },
};

// Camera framings. rot = garment turn, y = look height, d = distance, w = width that must stay in frame.
export const VIEWS = {
  bolsa:     { rot: 0, y: MID, x: 0, d: 2.3, w: .9, lift: .06 },
  silueta:   { rot: 0, y: MID, x: 0, d: 2.75, w: .98, lift: .06 },
  corte:     { rot: .5, y: MID + .01, x: 0, d: 2.45, w: .98, lift: .1 },
  estampado: { rot: Math.PI + .3, y: .46, x: 0, d: 1.7, w: .62, lift: .06 },
  relieve:   { rot: Math.PI - .35, y: .6, x: .03, d: .68, w: .3, lift: .12 },
  tela:      { rot: .34, y: .60, x: .03, d: .47, w: .2, lift: .16 },
  etiqueta:  { rot: 0, y: .665, x: 0, d: .62, w: .24, lift: .33 },
};

export async function createStage(el, CONFIG) {
  const small = Math.min(innerWidth, innerHeight) < 700;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  let dpr = Math.min(devicePixelRatio, small ? 1.75 : 2);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, .05, 20);

  // ---------- reflections: a dark studio with a few softboxes ----------
  {
    const env = new THREE.Scene(), box = (c, i, s, p) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) }));
      m.position.set(...p); m.lookAt(0, 0, 0); env.add(m);
    };
    env.background = new THREE.Color('#86847f');
    box('#fff', 9, [3, 1.4, .1], [0, 5, 1]); box('#fff', 6, [1, 4, .1], [-5, 1, 2]); box('#fff', 4, [.5, 4, .1], [5, 1, 1.5]);
    box('#fff', 2.5, [4, .4, .1], [0, .4, 6]); box('#0a0a0a', 1, [1.6, 5, .1], [-2.6, 0, 5]); box('#0a0a0a', 1, [1.6, 5, .1], [3, 0, 4.6]); box('#8a8680', 1, [10, 10, .1], [0, -5, 0]);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, .02).texture; pm.dispose();
  }

  // ---------- room ----------
  const std = o => new THREE.MeshStandardMaterial({ roughness: .94, metalness: 0, ...o });
  const wallT = TX.concrete(small ? 1024 : 2048, small ? 512 : 1024, [5, 3]);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), std({ map: wallT.map, bumpMap: wallT.bump, bumpScale: 2.2 }));
  wall.position.set(0, 1.35, -1.5); wall.receiveShadow = true;
  const flatT = TX.concrete(1024, 1024, null, 77);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 6), std({ map: flatT.map, bumpMap: flatT.bump, bumpScale: 1.2, color: '#cfccc6' }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -.5, 1.5); floor.receiveShadow = true;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.45, .2, .95), std({ map: flatT.map, bumpMap: flatT.bump, bumpScale: 1.6 }));
  slab.position.set(0, -.4, 0); slab.castShadow = slab.receiveShadow = true;
  const room = new THREE.Group(); room.add(wall, floor, slab); scene.add(room);
  // The brand's symbol, built into the room: light coming through a gap between two panels.
  const lineM = new THREE.MeshBasicMaterial({ color: '#fff6e2', toneMapped: false, transparent: true });
  const glowM = new THREE.MeshBasicMaterial({ color: '#ffdf9e', map: TX.glow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(.03, 4.5), lineM), halo = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 4.5), glowM);
  line.position.set(.9, 1.35, -1.49); halo.position.set(.9, 1.35, -1.495); room.add(halo, line);

  // ---------- lights ----------
  const key = new THREE.DirectionalLight('#fff', 3);
  key.castShadow = true; key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -1.6, near: .5, far: 9 });
  key.shadow.bias = -.0004; key.shadow.normalBias = .012; key.shadow.radius = 7;
  key.target.position.set(0, .3, 0);
  const hemi = new THREE.HemisphereLight('#ffffff', '#8d877d', 1);
  const rimA = new THREE.SpotLight('#dfe9ff', 0, 7, .3, .6, 1.6); rimA.position.set(2.3, .75, -.9); rimA.target.position.set(0, .47, 0);
  const rimB = new THREE.SpotLight('#ffd9a0', 0, 7, .3, .6, 1.6); rimB.position.set(-2.2, .6, -.8); rimB.target.position.set(0, .47, 0);
  scene.add(key, key.target, hemi, rimA, rimA.target, rimB, rimB.target);
  // Two unseen beams shape the sun into a diagonal window across the wall.
  const blind = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const beams = [[-1.02, 1.36], [1.9, 2.4]].map(([x, w]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 6, .05), blind);
    m.castShadow = true; m.position.set(x, 0, -1.2); m.userData.x = x; key.add(m); return m;
  });

  // ---------- garment ----------
  const T = { uTime: { value: 0 }, uSway: { value: 0 }, uMouth: { value: -9 },
    // Sleeve rotation per arm: axis (xyz) and angle (w). Zero outside the mirror.
    uArmL: { value: new THREE.Vector4(0, 0, 1, 0) }, uArmR: { value: new THREE.Vector4(0, 0, 1, 0) } };
  const SHOULDER = [.172, .612, -.008];
  const armFns = /* glsl */`
    attribute float aSleeve; uniform vec4 uArmL, uArmR;
    vec3 armTurn(vec3 v) { vec4 q = aSleeve > 0. ? uArmL : uArmR; float g = q.w * abs(aSleeve);
      return v * cos(g) + cross(q.xyz, v) * sin(g) + q.xyz * dot(q.xyz, v) * (1. - cos(g)); }`;
  const deform = /* glsl */`
    if (aSleeve != 0.) { vec3 j = vec3(sign(aSleeve) * ${SHOULDER[0]}, ${SHOULDER[1]}, ${SHOULDER[2]}); transformed = j + armTurn(transformed - j); }
    { float hang = smoothstep(.62, .0, transformed.y);
      transformed.z += uSway * hang * (sin(uTime * 1.3 + transformed.x * 7.) * .008 + sin(uTime * 2.1 + transformed.y * 9.) * .004);
      transformed.x += uSway * hang * sin(uTime * .9 + transformed.y * 4.) * .004;
      float out_ = smoothstep(uMouth - .02, uMouth + .3, transformed.y);
      transformed.x *= mix(.38, 1., out_); transformed.z *= mix(.22, 1., out_);
      vCloth = transformed.y - uMouth; }`;
  const patchVertex = s => {
    Object.assign(s.uniforms, T);
    s.vertexShader = 'uniform float uTime, uSway, uMouth; varying float vCloth;\n' + armFns + '\n' + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (aSleeve != 0.) objectNormal = armTurn(objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + deform);
    s.fragmentShader = 'varying float vCloth;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vCloth < 0.) discard;');
  };
  const cloth = { value: new THREE.Color() }, ink = { value: new THREE.Color() };
  const knitT = TX.knit(), blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const neutral = new THREE.DataTexture(new Uint8Array([128, 0, 0, 255]), 1, 1); neutral.needsUpdate = true;

  const backArt = { value: TX.backPrint(CONFIG.back) }, backRect = new THREE.Vector4(...TX.backRect(CONFIG.back));
  function fabric({ print = blank, rect = [0, 0, .001, .001], seam = neutral, rib = false, puff = .0016, inner = false }) {
    const m = new THREE.MeshPhysicalMaterial({ roughness: .92, sheen: .35, sheenRoughness: .6, sheenColor: '#ffffff', side: THREE.DoubleSide, envMapIntensity: 1 });
    m.defines = { ...m.defines, USE_UV: '' };
    m.onBeforeCompile = s => {
      patchVertex(s);
      Object.assign(s.uniforms, { uCloth: cloth, uInk: ink, uKnit: { value: knitT }, uPrint: print.isTexture ? { value: print } : print, uSeam: { value: seam }, uRect: { value: rect.isVector4 ? rect : new THREE.Vector4(...rect) }, uPuff: { value: puff } });
      s.fragmentShader = /* glsl */`
        uniform vec3 uCloth, uInk; uniform sampler2D uKnit, uPrint, uSeam; uniform vec4 uRect; uniform float uPuff;
        vec4 enPrint(vec2 uv) { vec2 q = (uv - uRect.xy) / uRect.zw; vec2 i = step(vec2(0.), q) * step(q, vec2(1.)); return texture2D(uPrint, q) * i.x * i.y; }
        float enHeight(vec2 uv) {
          vec4 p = enPrint(uv);
          float k = ${rib ? 'cos(uv.x * 6.2832 / .0034) * .00042 + texture2D(uKnit, uv * 62.5).r * .00006' : 'texture2D(uKnit, uv * 62.5).r * .00034 * (1. - p.g * .75) * (1. - p.b * .8)'};
          return k + (texture2D(uSeam, uv).r - .5) * .0013 + p.r * uPuff + p.b * .0004;
        }
      ` + s.fragmentShader
        .replace('#include <map_fragment>', /* glsl */`
          vec4 enP = enPrint(vUv); float enS = texture2D(uSeam, vUv).g, enK = texture2D(uKnit, vUv * 62.5).r;
          vec3 enC = uCloth * (.74 + .34 * enK) * (1. - enS * .45);
          enC = mix(enC, vec3(.86, .84, .79), enP.b);
          diffuseColor.rgb = mix(enC, mix(uInk, vec3(.02), enP.b), enP.g) ${inner ? '* .82' : ''};`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .58, enP.g * (1. - enP.b));')
        .replace('#include <normal_fragment_maps>', /* glsl */`
          { vec2 du = dFdx(vUv), dv = dFdy(vUv); float h0 = enHeight(vUv);
            vec2 dH = vec2(enHeight(vUv + du) - h0, enHeight(vUv + dv) - h0);
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1) * faceDirection;
            normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2)); }`);
    };
    m.customProgramCacheKey = () => `fabric${rib}${inner}`;
    return m;
  }

  const loader = new GLTFLoader();
  const [boxy, regular] = await Promise.all(['boxy', 'regular'].map(n => loader.loadAsync(new URL(`../models/tee-${n}.glb`, import.meta.url).href)));
  const parts = g => {
    g.scene.updateMatrixWorld(true);
    const out = {};
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const src = o.geometry.attributes.position, a = new Float32Array(src.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < src.count; i++) v.fromBufferAttribute(src, i).applyMatrix4(o.matrixWorld).toArray(a, i * 3);
      const geo = new THREE.BufferGeometry().setIndex(o.geometry.index);
      geo.setAttribute('position', new THREE.BufferAttribute(a, 3)); geo.setAttribute('normal', o.geometry.attributes.normal); geo.setAttribute('uv', o.geometry.attributes.uv);
      // How much each vertex belongs to a sleeve, read from its place in the flat pattern.
      const uv = geo.attributes.uv, w = new Float32Array(src.count), ss = (p, q, x) => smooth(p, q, x);
      if (!o.name.endsWith('rib')) for (let i = 0; i < src.count; i++) {
        const px = Math.abs(uv.getX(i) - .5), py = uv.getY(i);
        w[i] = Math.sign(a[i * 3]) * ss(.235, .33, px) * lerp(ss(.36, .46, py), 1, ss(.285, .33, px));
      }
      geo.setAttribute('aSleeve', new THREE.BufferAttribute(w, 1));
      out[o.name] = geo;
    });
    return out;
  };
  const B = parts(boxy), R = parts(regular), pat = boxy.asset.extras.pattern;
  const seamT = TX.seams(pat, small ? 1024 : 2048);
  const mats = {
    front: fabric({ print: TX.chestPrint(CONFIG.chest), rect: [.553, .482, .080, .056], seam: seamT }),
    back: fabric({ print: backArt, rect: backRect, seam: seamT }),
    rib: fabric({ rib: true }),
    inner_front: fabric({ inner: true }),
    inner_back: fabric({ inner: true, print: TX.neckLabel(), rect: [.5 - .033, .622, .066, .0385], puff: .0001 }),
    inner_rib: fabric({ rib: true, inner: true }),
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); depth.onBeforeCompile = patchVertex;
  const garment = new THREE.Group(), solid = new THREE.Group(), mesh = new THREE.Group(), ghost = new THREE.Group();
  const wire = (color, opacity) => { const m = new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity, depthWrite: false }); m.onBeforeCompile = patchVertex; return m; };
  const wireM = wire('#111', .3), ghostM = wire('#94661c', .3); ghostM.depthTest = false; ghost.renderOrder = 2;
  for (const [n, geo] of Object.entries(B)) {
    const m = new THREE.Mesh(geo, mats[n]); m.frustumCulled = false; m.receiveShadow = true;
    if (!n.startsWith('inner')) { m.castShadow = true; m.customDepthMaterial = depth; const w = new THREE.Mesh(geo, wireM); w.frustumCulled = false; mesh.add(w); }
    solid.add(m);
  }
  for (const [n, geo] of Object.entries(R)) if (!n.startsWith('inner')) { const m = new THREE.Mesh(geo, ghostM); m.frustumCulled = false; ghost.add(m); }
  garment.add(solid, mesh, ghost); mesh.visible = ghost.visible = false;
  scene.add(garment);

  // ---------- mylar bag ----------
  const bag = new THREE.Group(), BW = .5, BH = .66, bagU = { uOpen: { value: 0 } };
  {
    const n = TX.noise(5), art = TX.bagArt();
    const plain = new THREE.MeshStandardMaterial({ color: '#d6d6da', metalness: 1, roughness: .2, side: THREE.DoubleSide, envMap: scene.environment });
    const printed = plain.clone(); printed.color.set('#fff'); printed.map = art;
    const ridge = (x, y, f, s) => 1 - Math.abs(n(x * f + s, y * f + s * 1.7, 200) * 2 - 1);
    const sheet = (side, y0, y1) => {
      const g = new THREE.PlaneGeometry(BW, y1 - y0, 130, Math.round(170 * (y1 - y0) / BH)), p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i) + (y0 + y1) / 2, u = x / BW + .5, v = y / BH;
        const eu = Math.min(u, 1 - u) * BW, ev = Math.min(v, .93 - v) * BH;
        const puff = eu > .012 && ev > .012 ? Math.pow(clamp((eu - .012) / .13), .55) * Math.pow(clamp((ev - .012) / .15), .55) : 0;
        const crease = (ridge(u * 1.1, v * 1.3, 5, 3) ** 3 * .013 + ridge(u, v * 1.3, 11, 9) ** 3 * .006) * (.25 + puff) * (1.5 - puff);
        const pull = Math.sin((Math.abs(u - .5) > Math.abs(v - .5) ? v * BH : u * BW) * 150 + n(u * 6, v * 6, 64) * 6) * .0035 * smooth(.09, .012, Math.min(eu, Math.max(ev, 0))) * (puff > 0 ? 1 : .15);
        const crimp = puff > 0 ? 0 : Math.sin(y * 900) * .0004;
        p.setXYZ(i, x * (1 - .035 * Math.sin(Math.PI * v)), y, side * (.001 + puff * .062 + crease + pull + crimp)); uv.setXY(i, side > 0 ? u : 1 - u, v);
      }
      g.computeVertexNormals(); return g;
    };
    const cutY = BH * .925;
    const openPatch = s => {
      Object.assign(s.uniforms, bagU);
      s.vertexShader = 'uniform float uOpen;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float e = smoothstep(${(BH * .6).toFixed(3)}, ${cutY.toFixed(3)}, position.y) * (1. - pow(abs(position.x) / ${(BW / 2).toFixed(3)}, 2.)); transformed.z += sign(position.z) * uOpen * e * .085; }`);
    };
    printed.onBeforeCompile = plain.onBeforeCompile = openPatch; plain.customProgramCacheKey = printed.customProgramCacheKey = () => 'bag';
    for (const s of [1, -1]) { const m = new THREE.Mesh(sheet(s, 0, cutY), s > 0 ? printed : plain); m.castShadow = s > 0; bag.add(m); }
    const strip = new THREE.Group(), sm = new THREE.MeshStandardMaterial({ color: '#d6d6da', metalness: 1, roughness: .22, side: THREE.DoubleSide, envMap: scene.environment });
    for (const s of [1, -1]) { const g = sheet(s, cutY, BH); g.translate(BW / 2, -cutY, 0); strip.add(new THREE.Mesh(g, sm)); }
    strip.position.set(-BW / 2, cutY, 0); strip.userData.y = cutY; bag.add(strip); bag.userData = { strip, cutY, mats: [plain, printed, sm] };
  }
  scene.add(bag);

  // ---------- state ----------
  const S = { view: { ...VIEWS.silueta }, target: { ...VIEWS.silueta }, light: { ...LIGHTS.sol, keyC: new THREE.Color(LIGHTS.sol.keyC) }, lightName: 'sol',
    unbox: 0, unboxT: 0, off: [0, 0], offT: [0, 0], turn: 0, turnV: 0, zoom: 1, zoomT: 1, tilt: 0, tiltT: 0, scale: [1, 1], scaleT: [1, 1], spin: false, active: true, mouse: [0, 0], wire: false };
  let W = 1, H = 1;
  function resize() { W = innerWidth; H = innerHeight; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); camera.aspect = W / H; }
  addEventListener('resize', resize); resize();

  const api = {
    setTarget(v) { S.target = v; },
    setUnbox(p) { S.unboxT = p; },
    setOffset(x, y) { S.offT = [x, y]; },
    setLight(n) { S.lightName = n; },
    setColor(c) { cloth.value.set(c.cloth); ink.value.set(c.ink); const dark = c.cloth < '#5'; for (const m of Object.values(mats)) { m.sheen = dark ? .55 : .15; } },
    setSize(s) { S.scaleT = [s.chest / 58, s.length / 70]; },
    setMode(m) { S.wire = m.wire; mesh.visible = m.wire; solid.visible = !m.wire; ghost.visible = m.compare; },
    // Mirror mode: `fn` places the garment and camera itself on every frame.
    setMirror(fn) {
      S.mirror = fn; room.visible = !fn; renderer.setClearColor(0x000000, fn ? 0 : 1);
      camera.clearViewOffset(); T.uArmL.value.w = T.uArmR.value.w = 0; garment.visible = !fn;
      if (!fn) { garment.position.set(0, 0, 0); garment.rotation.set(0, 0, 0); S.snap = true; }
    },
    setSpin(v) { S.spin = v; },
    setActive(v) { S.active = v; },
    drag(dx, dy) { S.turn += dx * .0085; S.turnV = dx * .0085; S.tiltT = clamp(S.tiltT + dy * .003, -.15, .6); },
    zoom(f) { S.zoomT = clamp(S.zoomT * f, .35, 1.25); },
    resetOrbit() { S.turn = Math.atan2(Math.sin(S.turn), Math.cos(S.turn)); S.turnGoal = 0; S.zoomT = 1; S.tiltT = 0; },
    pointer(x, y) { S.mouse = [x, y]; },
    snap() { S.snap = true; },
    project(x, y, z) { const v = garment.localToWorld(new THREE.Vector3(x, y, z)).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; },
    facing: () => Math.cos(garment.rotation.y),
    pattern: pat, SHOULDER, geometries: B, setBack(name) { backArt.value.dispose(); backArt.value = TX.backPrint(name); backRect.set(...TX.backRect(name)); }, onFrame: null, scene, S, renderer,
  };

  let last = performance.now(), slow = 0, frames = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000; last = now;
    if (!S.active || document.hidden) return;
    const dt = Math.min(raw, .05), k = S.snap || calm ? 1 : 1 - Math.exp(-dt * 6.5), kl = S.snap ? 1 : 1 - Math.exp(-dt * 4);
    S.snap = false;
    for (const n in S.target) S.view[n] = lerp(S.view[n], S.target[n], k);
    S.unbox = lerp(S.unbox, S.unboxT, k);
    S.off = S.off.map((v, i) => lerp(v, S.offT[i], k)); S.scale = S.scale.map((v, i) => lerp(v, S.scaleT[i], k));
    S.zoom = lerp(S.zoom, S.zoomT, k); S.tilt = lerp(S.tilt, S.tiltT, k);
    S.turn += S.turnV; S.turnV *= Math.exp(-dt * 4.5);
    if (S.turnGoal === 0) { S.turn = lerp(S.turn, 0, k); if (Math.abs(S.turn) < .001) S.turnGoal = null; }
    if (S.spin && !calm) S.turn += dt * .45;

    const L = LIGHTS[S.mirror ? 'estudio' : S.lightName], C = S.light;
    for (const n in L) if (n === 'keyC') C.keyC.lerp(new THREE.Color(L.keyC), kl); else if (n === 'pos') C.pos = C.pos.map((v, i) => lerp(v, L.pos[i], kl)); else C[n] = lerp(C[n], L[n], kl);
    key.intensity = C.key; key.color.copy(C.keyC); key.position.set(...C.pos); key.lookAt(key.target.position); hemi.intensity = C.hemi;
    scene.environmentIntensity = C.env; bag.userData.mats.forEach(m => { m.envMapIntensity = C.bag; }); rimA.intensity = C.rimA; rimB.intensity = C.rimB; renderer.toneMappingExposure = C.exp;
    lineM.opacity = C.line; glowM.opacity = C.line * .55;
    beams.forEach(b => { b.position.x = b.userData.x + Math.sign(b.userData.x) * C.slit * 3; });
    wireM.color.set(S.lightName === 'noche' ? '#e9ecf2' : '#141414');

    // Unboxing: the strip tears, then the garment climbs out while the bag drops away.
    const u = S.unbox, tear = smooth(.1, .32, u), rise = smooth(.3, .92, u), t = now / 1000, bob = calm ? 0 : Math.sin(t * .8) * .008;
    const { strip, cutY } = bag.userData;
    bag.visible = u < .985; garment.visible = u > .24;
    bagU.uOpen.value = smooth(.2, .42, u);
    bag.position.set(0, .02 + bob - rise * 1.25, rise * .12);
    bag.rotation.set(.04 - rise * .15, lerp(-.42, 0, smooth(0, .26, u)) + (1 - smooth(0, .2, u)) * S.mouse[0] * .25, 0);
    strip.visible = tear < 1; strip.position.set(-BW / 2 + tear * .55, strip.userData.y + tear * .3, tear * .5); strip.rotation.set(tear * 1.2, -tear * .9, tear * 1.5);
    garment.position.y = lerp(-.36, 0, rise) + bob * rise;
    garment.scale.set(S.scale[0], S.scale[1], S.scale[0]);
    garment.rotation.y = S.view.rot * smooth(.75, 1, u) + S.turn + S.mouse[0] * .06 * smooth(.9, 1, u);
    T.uMouth.value = u > .985 ? -9 : bag.position.y + cutY - .012 - garment.position.y;
    T.uTime.value = t; T.uSway.value = calm ? 0 : .7 + Math.min(1.5, Math.abs(S.turnV) * 20);

    if (S.mirror) {
      bag.visible = false; T.uMouth.value = -9; T.uSway.value = .25;
      S.mirror({ camera, garment, arms: [T.uArmL.value, T.uArmR.value], size: S.scale, key, hemi, W, H, dt, T: THREE });
      renderer.render(scene, camera); api.onFrame?.(now); return;
    }
    const v = S.view, d = Math.max(v.d, v.w / (SPAN * camera.aspect)) * S.zoom, lift = v.lift + S.tilt;
    camera.position.set(v.x + S.mouse[0] * .03 * d, v.y + Math.sin(lift) * d, Math.cos(lift) * d);
    camera.lookAt(v.x, v.y, 0);
    camera.setViewOffset(W, H, -S.off[0] * W, -S.off[1] * H, W, H);
    camera.updateMatrixWorld(); garment.updateMatrixWorld();
    renderer.render(scene, camera);
    api.onFrame?.(now);

    // Drop resolution on slow GPUs instead of dropping frames.
    if (++frames > 40 && raw < .5) { slow = lerp(slow, raw, .05); if (slow > .03 && dpr > 1) { dpr = Math.max(1, dpr - .25); slow = .016; frames = 0; resize(); } }
  }
  api.start = () => { S.snap = true; requestAnimationFrame(frame); };
  return api;
}
