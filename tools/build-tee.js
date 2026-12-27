// Sews a flat T-shirt pattern around an invisible mannequin with an XPBD cloth
// simulation and writes a quantized .glb. Units are metres; y = 0 is the hem.
// Usage: node build-tee.js <boxy|regular>
import Delaunator from 'delaunator';
import { writeFileSync } from 'node:fs';

// Arm heights baked for the camera mirror, in radians below horizontal. The .92 pose is the main model.
const REST_ARM = .92, ARM_POSES = [1.38, REST_ARM, .45, 0, -.4, -.8];

const CUTS = {
  boxy:    { chest: .58, length: .70, shoulder: .54, sleeve: .235, cuff: .215, pit: .405, h: .0088, th: .0020, steps: 7000 },
  regular: { chest: .50, length: .69, shoulder: .45, sleeve: .205, cuff: .175, pit: .455, h: .0170, th: .0015, steps: 5000 },
};
const name = process.argv[2] ?? 'boxy';
const cut = CUTS[name];
const TOP = .70; // high point of the shoulder in world space, shared by both cuts
const hemY = TOP - cut.length;
const h = cut.h;

// ---------- pattern ----------
const neckW = .098, frontDrop = .098, backDrop = .022;
const a = 27 * Math.PI / 180;
const sh = [cut.shoulder / 2, TOP - .043];
const cuffTop = [sh[0] + cut.sleeve * Math.cos(a), sh[1] - cut.sleeve * Math.sin(a)];
const cuffBot = [cuffTop[0] - cut.cuff * Math.sin(a), cuffTop[1] - cut.cuff * Math.cos(a)];
const pit = [cut.chest / 2, cut.pit];
const bez = (p, c, q, n = 40) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, s = 1 - t;
  return [s * s * p[0] + 2 * s * t * c[0] + t * t * q[0], s * s * p[1] + 2 * s * t * c[1] + t * t * q[1]];
});
function resample(poly) {
  const d = [0];
  for (let i = 1; i < poly.length; i++) d.push(d[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const L = d.at(-1), n = Math.max(2, Math.round(L / h)), out = [];
  for (let k = 0, i = 0; k <= n; k++) {
    const s = L * k / n;
    while (i < d.length - 2 && d[i + 1] < s) i++;
    const t = (s - d[i]) / (d[i + 1] - d[i]);
    out.push([poly[i][0] + t * (poly[i + 1][0] - poly[i][0]), poly[i][1] + t * (poly[i + 1][1] - poly[i][1])]);
  }
  return out;
}
const hps = [neckW, TOP];
// The right half runs from the shoulder point down to the hem centre, then it is mirrored.
const topR = resample([hps, ...bez([hps[0] + (sh[0] - hps[0]) * .75, TOP - .043 * .75], sh, [sh[0] + .05 * Math.cos(a), sh[1] - .05 * Math.sin(a)], 12), cuffTop]);
const cuffR = resample([cuffTop, cuffBot]);
const underR = resample([cuffBot, ...bez([pit[0] + (cuffBot[0] - pit[0]) * .45, pit[1] + (cuffBot[1] - pit[1]) * .45], pit, [pit[0], pit[1] - .05], 12), [pit[0], hemY]]);
const hemHalf = resample([[pit[0], hemY], [0, hemY]]);
const mirror = s => s.map(([x, y]) => [-x, y]).reverse();
const neckCurve = drop => { // left HPS to right HPS, passing through the bottom centre
  const r = bez([0, TOP - drop], [neckW * .98, TOP - drop], hps, 60);
  return resample([...mirror(r), ...r.slice(1)]);
};

const V = [];               // sim vertices: rest x, y
const add = p => V.push(p) - 1;
const seg = (pts, first, last) => pts.map((p, i) => i === 0 && first !== undefined ? first : i === pts.length - 1 && last !== undefined ? last : add(p));
const iHpsR = add(hps), iHpsL = add([-neckW, TOP]);
const sTopR = seg(topR, iHpsR);
const sCuffRf = seg(cuffR, sTopR.at(-1));
const sUnderR = seg(underR, sCuffRf.at(-1));
const sHemRf = seg(hemHalf, sUnderR.at(-1));
const sHemLf = seg(mirror(hemHalf), sHemRf.at(-1));
const sUnderL = seg(mirror(underR), sHemLf.at(-1));
const sCuffLf = seg(mirror(cuffR), sUnderL.at(-1));
const sTopL = seg(mirror(topR), sCuffLf.at(-1), iHpsL);
const cuffRb = seg(cuffR, sTopR.at(-1), sUnderR[0]);
const cuffLb = seg(mirror(cuffR), sUnderL.at(-1), sTopL[0]);
const hemRb = seg(hemHalf, sUnderR.at(-1));
const hemLb = seg(mirror(hemHalf), hemRb.at(-1), sUnderL[0]);
const neckF = seg(neckCurve(frontDrop), iHpsL, iHpsR);
const neckB = seg(neckCurve(backDrop), iHpsL, iHpsR);
const loop = (...s) => s.flatMap(x => x.slice(0, -1));
const loopF = loop(neckF, sTopR, sCuffRf, sUnderR, sHemRf, sHemLf, sUnderL, sCuffLf, sTopL);
const loopB = loop(neckB, sTopR, cuffRb, sUnderR, hemRb, hemLb, sUnderL, cuffLb, sTopL);
const seamSet = new Set([...sTopR, ...sUnderR, ...sUnderL, ...sTopL]);

const inside = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const dist = (poly, x, y) => {
  let m = 9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], dx = poly[i][0] - ax, dy = poly[i][1] - ay;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    m = Math.min(m, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return m;
};
const side = [];            // +1 front, -1 back, 0 seam
const tris = [];            // {a,b,c,g}
function panel(lp, sgn, g) {
  const poly = lp.map(i => V[i]), ids = [...lp];
  lp.forEach(i => { side[i] = seamSet.has(i) ? 0 : sgn; });
  let row = 0;
  for (let y = hemY + h * .8; y < TOP; y += h * .866, row++)
    for (let x = -.6 + (row % 2) * h / 2; x < .6; x += h) {
      const jx = x + (Math.sin(x * 9e3 + y * 7e3) * .12) * h, jy = y + Math.cos(x * 8e3 - y * 5e3) * .12 * h;
      if (inside(poly, jx, jy) && dist(poly, jx, jy) > h * .62) { const i = add([jx, jy]); side[i] = sgn; ids.push(i); }
    }
  const T = Delaunator.from(ids.map(i => V[i])).triangles;
  for (let t = 0; t < T.length; t += 3) {
    const [p, q, r] = [ids[T[t]], ids[T[t + 1]], ids[T[t + 2]]];
    const cx = (V[p][0] + V[q][0] + V[r][0]) / 3, cy = (V[p][1] + V[q][1] + V[r][1]) / 3;
    if (!inside(poly, cx, cy)) continue;
    const area = (V[q][0] - V[p][0]) * (V[r][1] - V[p][1]) - (V[r][0] - V[p][0]) * (V[q][1] - V[p][1]);
    if (Math.abs(area) < 1e-9) continue;
    tris.push((area > 0) === (sgn > 0) ? [p, q, r, g] : [p, r, q, g]);
  }
}
panel(loopF, 1, 0);
panel(loopB, -1, 1);

// ---------- initial 3D placement ----------
const outline = [...sTopR, ...sUnderR, ...sUnderL, ...sTopL].map(i => V[i]);
const P = [];
const seamDist = (x, y) => outline.reduce((m, p) => Math.min(m, Math.hypot(p[0] - x, p[1] - y)), 9);
V.forEach(([x, y], i) => { P.push(x, y, side[i] ? side[i] * .17 * Math.sqrt(Math.min(1, seamDist(x, y) / .14)) : 0); });

// ---------- constraints ----------
const edges = new Map(), cons = [];
const key = (i, j) => i < j ? i * 1e6 + j : j * 1e6 + i;
const rest = (i, j) => Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1]);
for (const [p, q, r] of tris) for (const [i, j, k] of [[p, q, r], [q, r, p], [r, p, q]]) {
  const e = edges.get(key(i, j));
  e ? e.push(k) : edges.set(key(i, j), [i, j, k]);
}
for (const e of edges.values()) {
  cons.push([e[0], e[1], rest(e[0], e[1]), 0]);
  if (e.length === 4) {
    const [i, j, k, l] = e, s = seamSet.has(i) && seamSet.has(j) && side[k] !== side[l];
    if (!s) cons.push([k, l, rest(k, l), 1]);
  }
}
// Neck rib: a short band knitted upwards from the neckline, tighter at the top.
const ringBase = [...neckF, ...neckB.slice(1, -1).reverse()];
const RN = ringBase.length, ROWS = name === 'boxy' ? 5 : 2, ribH = .024 / ROWS;
const ribUV = new Map(), rings = [ringBase];
let acc = 0; const arc = ringBase.map((i, k) => (acc += k ? rest(ringBase[k - 1], i) : 0));
for (let r = 1; r <= ROWS; r++) {
  const s = 1 - .13 * r / ROWS;
  rings.push(ringBase.map((b, k) => {
    const i = add([0, 0]);
    side[i] = side[b] || 0;
    P.push(P[b * 3] * s, P[b * 3 + 1] + ribH * r * .8, P[b * 3 + 2] * s);
    ribUV.set(i, [arc[k], r * ribH]);
    return i;
  }));
  const A = rings[r - 1], B = rings[r];
  for (let k = 0; k < RN; k++) {
    const n = (k + 1) % RN, base = rest(ringBase[k], ringBase[n]);
    cons.push([B[k], B[n], base * (.93 - .13 * r / ROWS), 0], [A[k], B[k], ribH, 0],
      [A[k], B[n], Math.hypot(ribH, base * .85), 1], [A[n], B[k], Math.hypot(ribH, base * .85), 1]);
    if (r > 1) cons.push([rings[r - 2][k], B[k], ribH * 2, 2]);
    tris.push([A[k], A[n], B[n], 2], [A[k], B[n], B[k], 2]);
  }
}
const N = V.length;
console.log(name, 'verts', N, 'tris', tris.length, 'constraints', cons.length);

// ---------- mannequin (signed distance) ----------
let armDir = [Math.cos(a), -Math.sin(a)]; // starts along the sleeve, lowered while solving
const J = [.172, .612, -.008];
const jointY = J[1];
const cap = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy, z - az - t * dz) - (ra + (rb - ra) * t);
};
const smin = (p, q, k) => { const e = Math.max(k - Math.abs(p - q), 0) / k; return Math.min(p, q) - e * e * k * .25; };
function body(x, y, z) {
  x = Math.abs(x);
  // Torso: rounded cross-section that swells at the chest and tapers into the shoulders.
  const t = Math.min(1, Math.max(0, (y + .1) / .62)), bust = Math.exp(-(((y - .45) / .12) ** 2));
  const half = .050 + .026 * t, r = .098 + .016 * bust;
  const zc = z - .006 * bust + .004;
  const dxy = Math.hypot(Math.max(x - half, 0), zc, x * .22) - r, top = y - .625, R = .098;
  let d = Math.min(Math.max(dxy, top) + R, 0) - R + Math.hypot(Math.max(dxy + R, 0), Math.max(top + R, 0));
  d = smin(d, cap(x, y, z, .03, .652, -.014, J[0], J[1], J[2], .05, .055), .06);
  d = smin(d, cap(x, y, z, J[0], J[1], J[2], J[0] + armDir[0] * .36, J[1] + armDir[1] * .36, .02, .055, .043), .03);
  return smin(d, cap(x, y, z, 0, .62, -.012, 0, .85, .006, .066, .058), .06);
}

// ---------- XPBD solve ----------
const pos = Float64Array.from(P), prev = Float64Array.from(P), vel = new Float64Array(N * 3);
const nor = new Float64Array(N * 3);
const C = cons.length, ci = Int32Array.from(cons, c => c[0]), cj = Int32Array.from(cons, c => c[1]);
const cl = Float64Array.from(cons, c => c[2]);
const ck = Float64Array.from(cons, c => [1, .10, .5][c[3]]);
const order = Int32Array.from({ length: C }, (_, i) => i);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = C - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
function normals(p, out, T) {
  out.fill(0);
  for (const [i, j, k] of T) {
    const ax = p[j * 3] - p[i * 3], ay = p[j * 3 + 1] - p[i * 3 + 1], az = p[j * 3 + 2] - p[i * 3 + 2];
    const bx = p[k * 3] - p[i * 3], by = p[k * 3 + 1] - p[i * 3 + 1], bz = p[k * 3 + 2] - p[i * 3 + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    for (const v of [i, j, k]) { out[v * 3] += nx; out[v * 3 + 1] += ny; out[v * 3 + 2] += nz; }
  }
  for (let v = 0; v < out.length; v += 3) { const l = Math.hypot(out[v], out[v + 1], out[v + 2]) || 1; out[v] /= l; out[v + 1] /= l; out[v + 2] /= l; }
}
const dt = 1 / 500, gap = .0035;
function step(s, { g, press, damp, drop, settle }) {
  armDir = [Math.cos(drop), -Math.sin(drop)];
  J[1] = jointY + .025 * Math.max(0, .3 - drop); // the shoulder lifts with a raised arm
  if (s % 8 === 0) normals(pos, nor, tris);
  for (let i = 0; i < N * 3; i++) {
    vel[i] = vel[i] * damp + dt * (nor[i] * press + (i % 3 === 1 ? g : 0));
    prev[i] = pos[i]; pos[i] += vel[i] * dt;
  }
  for (let it = 0; it < 4; it++) {
    for (let q = 0; q < C; q++) {
      const c = order[q], i = ci[c] * 3, j = cj[c] * 3;
      const dx = pos[j] - pos[i], dy = pos[j + 1] - pos[i + 1], dz = pos[j + 2] - pos[i + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, f = ck[c] * .5 * (l - cl[c]) / l;
      pos[i] += dx * f; pos[i + 1] += dy * f; pos[i + 2] += dz * f;
      pos[j] -= dx * f; pos[j + 1] -= dy * f; pos[j + 2] -= dz * f;
    }
    if (it === 3) for (let v = 0; v < N; v++) {
      const i = v * 3, x = pos[i], y = pos[i + 1], z = pos[i + 2], d = body(x, y, z) - gap;
      if (d < 0) {
        const e = 1e-4, gx = body(x + e, y, z) - gap - d, gy = body(x, y + e, z) - gap - d, gz = body(x, y, z + e) - gap - d;
        const l = Math.hypot(gx, gy, gz) || 1, mu = .35;
        pos[i] -= d * gx / l; pos[i + 1] -= d * gy / l; pos[i + 2] -= d * gz / l;
        for (let k = 0; k < 3; k++) pos[i + k] += (prev[i + k] - pos[i + k]) * mu * .25;
      }
    }
  }
  if (settle) { // keep the neckline centred while the garment settles
    const L = iHpsL * 3, Rr = iHpsR * 3;
    const mx = (Math.abs(pos[L]) + Math.abs(pos[Rr])) / 2, my = (pos[L + 1] + pos[Rr + 1]) / 2, mz = (pos[L + 2] + pos[Rr + 2]) / 2;
    pos[L] = -mx; pos[Rr] = mx; pos[L + 1] = pos[Rr + 1] = my; pos[L + 2] = pos[Rr + 2] = mz;
  }
  let e = 0;
  for (let i = 0; i < N * 3; i++) {
    vel[i] = Math.max(-2, Math.min(2, (pos[i] - prev[i]) / dt)); e += vel[i] ** 2;
  }
  if (s % 1000 === 999) console.log(' step', s + 1, 'rms v', Math.sqrt(e / N).toFixed(4));
}
for (let s = 0; s < cut.steps; s++) {
  const t = s / cut.steps;
  step(s, { g: t < .12 ? 0 : -9.8, press: t < .12 ? 0 : 1.0, damp: t < .3 ? .97 : .995, settle: t < .6, drop: a + (REST_ARM - a) * Math.min(1, Math.max(0, (t - .08) / .35)) });
}
function finish(raw) {
  const pos = raw.slice();
// Light smoothing removes solver noise and keeps the folds.
const nb = Array.from({ length: N }, () => new Set());
const count = new Map();
for (const [i, j, k] of tris) for (const [p, q] of [[i, j], [j, k], [k, i]]) { nb[p].add(q); nb[q].add(p); count.set(key(p, q), (count.get(key(p, q)) ?? 0) + 1); }
const edgeV = new Set(); for (const [k, c] of count) if (c === 1) { edgeV.add(Math.floor(k / 1e6)); edgeV.add(k % 1e6); }
for (let it = 0; it < 4; it++) {
  const w = it % 2 ? -.34 : .36, old = pos.slice();
  for (let v = 0; v < N; v++) {
    const n = [...nb[v]].filter(q => !edgeV.has(v) || edgeV.has(q)); if (!n.length) continue;
    for (let k = 0; k < 3; k++) pos[v * 3 + k] += w * (n.reduce((s, q) => s + old[q * 3 + k], 0) / n.length - old[v * 3 + k]);
  }
}

// ---------- shell: thickness, rolled edges ----------
normals(pos, nor, tris);
const full = Array.from(pos), faces = tris.map(t => [...t]);
const ribV = new Set(rings.slice(1).flat());
for (let v = 0; v < N; v++) { const t = cut.th * (ribV.has(v) ? 1.5 : 1); for (let k = 0; k < 3; k++) full.push(pos[v * 3 + k] - nor[v * 3 + k] * t); }
for (const [i, j, k, g] of tris) faces.push([i + N, k + N, j + N, g + 3]);
const mid = new Map(), src = new Map();
const midOf = v => {
  if (mid.has(v)) return mid.get(v);
  const c = [0, 0, 0]; let n = 0;
  for (const q of nb[v]) if (!edgeV.has(q)) { for (let k = 0; k < 3; k++) c[k] += pos[q * 3 + k]; n++; }
  const o = [0, 1, 2].map(k => n ? pos[v * 3 + k] - c[k] / n : 0), l = Math.hypot(...o) || 1, i = full.length / 3;
  for (let k = 0; k < 3; k++) full.push((full[v * 3 + k] + full[(v + N) * 3 + k]) / 2 + o[k] / l * cut.th * .6);
  mid.set(v, i); src.set(i, v); return i;
};
for (const [i, j, k, g] of tris) for (const [p, q] of [[i, j], [j, k], [k, i]]) if (count.get(key(p, q)) === 1) {
  const mp = midOf(p), mq = midOf(q);
  faces.push([q, p, mp, g], [q, mp, mq, g], [mq, mp, p + N, g + 3], [mq, p + N, q + N, g + 3]);
}
const FN = new Float64Array(full.length); normals(full, FN, faces);
  return { full, FN, faces, src };
}
const { full, FN, faces, src } = finish(pos);

// ---------- glb ----------
const NAMES = ['front', 'back', 'rib', 'inner_front', 'inner_back', 'inner_rib'];
const lo = [9, 9, 9], hi = [-9, -9, -9];
full.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
const scale = Math.max(...hi.map((v, k) => v - lo[k])) / 65535;
const chunks = [], views = [], accs = [], meshes = [], nodes = [];
let off = 0;
const push = (buf, target, stride) => { views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, target, ...(stride && { byteStride: stride }) }); chunks.push(buf); off += buf.length; const p = (4 - off % 4) % 4; if (p) { chunks.push(Buffer.alloc(p)); off += p; } return views.length - 1; };
NAMES.forEach((nm, g) => {
  const map = new Map(), ix = [];
  for (const f of faces) if (f[3] === g) for (let k = 0; k < 3; k++) { if (!map.has(f[k])) map.set(f[k], map.size); ix.push(map.get(f[k])); }
  const n = map.size, pb = Buffer.alloc(n * 8), nb8 = Buffer.alloc(n * 4), ub = Buffer.alloc(n * 4);
  const mn = [65535, 65535, 65535], mx = [0, 0, 0];
  for (const [v, i] of map) {
    const s = src.get(v) ?? v % N;
    for (let k = 0; k < 3; k++) {
      const q = Math.round((full[v * 3 + k] - lo[k]) / scale);
      pb.writeUInt16LE(q, i * 8 + k * 2); mn[k] = Math.min(mn[k], q); mx[k] = Math.max(mx[k], q);
      nb8.writeInt8(Math.round(FN[v * 3 + k] * 127), i * 4 + k);
    }
    // Panels use pattern metres (1 m = 1 UV); the back is mirrored so graphics read correctly.
    let u, w;
    if (g % 3 === 2) [u, w] = ribUV.get(s) ?? [arc[ringBase.indexOf(s)], 0];
    else { u = g === 1 || g === 3 ? .5 - V[s][0] : .5 + V[s][0]; w = V[s][1] - hemY; }
    ub.writeUInt16LE(Math.round(Math.min(1, Math.max(0, u)) * 65535), i * 4); ub.writeUInt16LE(Math.round(Math.min(1, Math.max(0, w)) * 65535), i * 4 + 2);
  }
  const ib = Buffer.alloc(ix.length * 2); ix.forEach((v, i) => ib.writeUInt16LE(v, i * 2));
  const A = accs.length;
  accs.push({ bufferView: push(pb, 34962, 8), componentType: 5123, count: n, type: 'VEC3', min: mn, max: mx },
    { bufferView: push(nb8, 34962, 4), componentType: 5120, normalized: true, count: n, type: 'VEC3' },
    { bufferView: push(ub, 34962, 4), componentType: 5123, normalized: true, count: n, type: 'VEC2' },
    { bufferView: push(ib, 34963), componentType: 5123, count: ix.length, type: 'SCALAR' });
  meshes.push({ name: nm, primitives: [{ attributes: { POSITION: A, NORMAL: A + 1, TEXCOORD_0: A + 2 }, indices: A + 3 }] });
  nodes.push({ name: nm, mesh: g, scale: [scale, scale, scale], translation: lo });
});
const bin = Buffer.concat(chunks);
let js = JSON.stringify({ asset: { version: '2.0', generator: 'build-tee.js', extras: { pattern: { sh, pit, cuffTop, cuffBot, hemY, hps } } }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
  scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors: accs, bufferViews: views, buffers: [{ byteLength: bin.length }] });
js += ' '.repeat((4 - Buffer.byteLength(js) % 4) % 4);
const head = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
const top = Buffer.alloc(12); top.writeUInt32LE(0x46546C67, 0); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + js.length + bin.length, 8);
const file = new URL(`../models/tee-${name}.glb`, import.meta.url);
writeFileSync(file, Buffer.concat([top, head(js.length, 0x4E4F534A), Buffer.from(js), head(bin.length, 0x004E4942), bin]));
console.log('bounds', lo.map(v => v.toFixed(3)), hi.map(v => v.toFixed(3)), 'KB', Math.round((28 + js.length + bin.length) / 1024));

// ---------- arm poses for the mirror ----------
if (name === 'boxy') {
  const orders = NAMES.map((_, g) => { const m = new Set(); for (const f of faces) if (f[3] === g) for (let k = 0; k < 3; k++) m.add(f[k]); return [...m]; });
  const settled = pos.slice(), shapes = new Map([[REST_ARM, { full, FN }]]);
  const run = angles => {
    pos.set(settled); prev.set(settled); vel.fill(0);
    let from = REST_ARM;
    for (const to of angles) {
      for (let s = 0; s < 2600; s++) step(s, { g: -9.8, press: 1, damp: .99, settle: true, drop: from + (to - from) * Math.min(1, s / 1500) });
      from = to; shapes.set(to, finish(pos)); console.log(' arm pose', to);
    }
  };
  run(ARM_POSES.filter(v => v > REST_ARM).reverse()); run(ARM_POSES.filter(v => v < REST_ARM));
  const l = [9, 9, 9], u = [-9, -9, -9];
  for (const { full: f } of shapes.values()) f.forEach((v, i) => { l[i % 3] = Math.min(l[i % 3], v); u[i % 3] = Math.max(u[i % 3], v); });
  const q = Math.max(...u.map((v, k) => v - l[k])) / 65535, total = orders.reduce((n, o) => n + o.length, 0);
  // Layout: for each pose, all positions (3 x uint16) and then all normals (3 x int8), padded to 4 bytes.
  const block = Math.ceil(total * 6 / 4) * 4 + Math.ceil(total * 3 / 4) * 4, out = Buffer.alloc(block * ARM_POSES.length);
  ARM_POSES.forEach((angle, p) => {
    const { full: f, FN: n } = shapes.get(angle); let at = p * block, an = p * block + Math.ceil(total * 6 / 4) * 4;
    for (const o of orders) for (const v of o) for (let k = 0; k < 3; k++) { out.writeUInt16LE(Math.round((f[v * 3 + k] - l[k]) / q), at); at += 2; out.writeInt8(Math.round(n[v * 3 + k] * 127), an++); }
  });
  writeFileSync(new URL('../models/tee-arms.bin', import.meta.url), out);
  writeFileSync(new URL('../models/tee-arms.json', import.meta.url), JSON.stringify({ angles: ARM_POSES, meshes: NAMES.map((nm, g) => ({ name: nm, count: orders[g].length })), total, block, min: l, scale: q }));
  console.log('arm poses KB', Math.round(out.length / 1024));
}
