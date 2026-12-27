// Turns body landmarks into a garment placement. Pure maths, no DOM and no three.js.
// Landmarks follow the MediaPipe order: 11/12 shoulders, 13/14 elbows, 15/16 wrists, 23/24 hips.

const PAIR = i => (i === 0 ? 0 : i % 2 ? i + 1 : i - 1);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Body proportions as a fraction of standing height.
const SHOULDERS = .197, TORSO = .288;

// The preview is a mirror, so flip x and swap left/right: the result is again a consistent body.
export function mirrorPose(lm, world) {
  const flip = (a, f) => a.map((_, i) => { const p = a[i > 10 ? PAIR(i) : i]; return { ...p, x: f(p.x) }; });
  return { lm: flip(lm, x => 1 - x), world: flip(world, x => -x) };
}

// Seen from behind, detectors often swap left and right for a moment. Same points, other labels.
export const swapSides = ({ lm, world }) => { const f = a => a.map((_, i) => a[i > 10 ? PAIR(i) : i]); return { lm: f(lm), world: f(world) }; };
export const turnOf = world => Math.atan2(world[11].z - world[12].z, world[11].x - world[12].x);
export const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// What we learn about the wearer while they stand calmly: it must not change when they move.
export const newBody = () => ({ wide: 1, seen: 0, size: 0 });

// aspect = video width / height. Lengths are returned in units of video height.
export function fitGarment({ lm, world }, { aspect, height, body = newBody() }) {
  const P = i => [lm[i].x * aspect, lm[i].y], see = i => lm[i].visibility ?? 1;
  const inside = i => lm[i].x > -.08 && lm[i].x < 1.08 && lm[i].y > -.12 && lm[i].y < 1.05;
  // One shoulder is hidden while the person turns, so only one has to be clearly visible.
  if (Math.max(see(11), see(12)) < .5 || !inside(11) || !inside(12)) return null;
  const [L, R] = [P(11), P(12)], mid = [(L[0] + R[0]) / 2, (L[1] + R[1]) / 2], width = Math.hypot(L[0] - R[0], L[1] - R[1]);

  // Turn: +x of the garment points to the wearer's left shoulder. World y grows down and z grows away.
  const dx = world[11].x - world[12].x, dy = world[11].y - world[12].y, dz = world[11].z - world[12].z;
  let yaw = Math.atan2(dz, dx);
  const front = clamp(Math.hypot(dx, dy) / (Math.hypot(dx, dy, dz) || 1), .35, 1);
  // Raised or folded arms pull the shoulders together, so the width is only trusted with the arms down.
  const down = (s, e) => see(e) > .5 && lm[e].y - lm[s].y > Math.abs(lm[e].x - lm[s].x) * aspect && Math.abs(world[e].z - world[s].z) < .15;
  const calm = down(11, 13) && down(12, 14) && front > .9;

  const hips = see(23) > .5 && see(24) > .5 && inside(23) && inside(24);
  let perMetre, roll;
  if (hips) {
    const a = P(23), b = P(24), h = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    perMetre = Math.hypot(h[0] - mid[0], h[1] - mid[1]) / (TORSO * height); // the torso stays readable in any pose
    if (calm) {
      const now = clamp(width / front / perMetre / (SHOULDERS * height), .95, 1.3);
      body.wide += (now - body.wide) * Math.max(.04, 1 / ++body.seen);
    }
    if (body.seen > 5) {
      // Leaning or folding the arms can only shorten what the camera sees, so the longer reading is the right one.
      perMetre = Math.max(perMetre, Math.min(width / (SHOULDERS * height * body.wide), perMetre * 1.5));
      // Depth is the weakest estimate: shoulders seen at full width cannot belong to a turned body.
      const full = SHOULDERS * height * perMetre * body.wide * (calm ? 1 : .85);
      const most = Math.acos(clamp(width / full, 0, 1)) + .2, base = Math.abs(yaw) > Math.PI / 2 ? Math.PI : 0;
      const off = Math.atan2(Math.sin(yaw - base), Math.cos(yaw - base));
      yaw = base + clamp(off, -most, most);
    }
    // Arms in front of the chest hide the torso and make it read short: shrink slowly unless standing calmly.
    body.size = calm ? perMetre : Math.max(perMetre, body.size * .9985);
    perMetre = Math.max(perMetre, body.size * .94);
    roll = Math.atan2(h[0] - mid[0], h[1] - mid[1]);
  } else {
    perMetre = width / front / (SHOULDERS * height * body.wide);
    const s = Math.sign(L[0] - R[0]) || 1;
    roll = Math.atan2(-(L[1] - R[1]) * s, Math.abs(L[0] - R[0])) * clamp((front - .5) * 2, 0, 1);
  }
  // Arms swing forward, so from behind they go away from the camera even if the estimate says otherwise.
  const depth = Math.cos(yaw) < -.3 ? z => Math.min(z, -.04) : z => z;
  // The image gives the arm's direction on screen (sharp and in sync); the world estimate only adds depth.
  const upper = (s, e) => {
    if (see(e) < .35 && !inside(e)) return null; // from behind, elbows score low but sit in the right place
    const a = P(s), b = P(e);
    return [(b[0] - a[0]) / perMetre, -(b[1] - a[1]) / perMetre, depth(world[s].z - world[e].z)];
  };
  // Forearms are returned as screen points plus depth towards the camera in metres.
  const centre = (world[11].z + world[12].z) / 2, joint = i => [...P(i), depth(centre - world[i].z)];
  const fore = (e, w) => (see(w) < .35 || see(e) < .35 ? null : [joint(e), joint(w)]);
  return { mid, yaw, roll, perMetre, wide: body.wide, hips, head: lm[0].y > .03, arms: [upper(11, 13), upper(12, 14)], fore: [fore(13, 15), fore(14, 16)] };
}

// One Euro filter: steady when still, quick when moving.
export function makeSmoother({ minCut = 1.4, beta = 5 } = {}) {
  let prev = null, speed = null, last = 0;
  const alpha = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
  const f = (pts, t) => {
    const cur = pts.flatMap(p => [p.x, p.y, p.z]), dt = clamp(t - last, .005, .2);
    if (!prev || t - last > .8) { prev = cur; speed = cur.map(() => 0); } else for (let i = 0; i < cur.length; i++) {
      speed[i] += alpha(1.5, dt) * ((cur[i] - prev[i]) / dt - speed[i]);
      prev[i] += alpha(minCut + beta * Math.abs(speed[i]), dt) * (cur[i] - prev[i]);
    }
    last = t;
    return pts.map((p, i) => ({ ...p, x: prev[i * 3], y: prev[i * 3 + 1], z: prev[i * 3 + 2] }));
  };
  f.reset = () => { prev = null; };
  return f;
}

// Splits an arm direction (body frame) into the baked height to use and the swing left for the shader.
// Returns { lower, upper, t } over `angles`, sorted from arms down to arms up, in radians below horizontal.
export function pickArmPose([x, y, z], angles) {
  const h = clamp(Math.atan2(-y, Math.hypot(x, z)), angles.at(-1), angles[0]);
  let i = 0; while (i < angles.length - 2 && h < angles[i + 1]) i++;
  return { lower: i, upper: i + 1, t: (angles[i] - h) / (angles[i] - angles[i + 1]), height: h };
}
