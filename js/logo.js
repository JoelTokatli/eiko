// The Eiko logo: thin geometric letters and an i that crosses the word as a line of light.
// The gap in the line stands where the dot of the i would be, so the word reads "eiko" and not "elko".
// w = stroke weight: use a heavier one for small sizes. Box: 348 wide, 218 high, top at y = -78.
export const BOX = [0, -78, 348, 218];
export const WEIGHT = { large: 11, small: 16 };

// The four letters, each with its centre c on the baseline.
function letters(w, foot = 140) {
  const r = 50 - w / 2, q = r * Math.SQRT1_2, i = 132, k = 164, o = 298, gap = 12 + w * .5;
  const m = 1.08, h = w * Math.hypot(1, m) / 2; // upper arm of the k: slope and half width
  const n = 46 / 64, l = w * Math.hypot(1, n) / 2; // leg of the k
  return [
    { c: 50, stroke: `M${50 - r} 50H${50 + r}A${r} ${r} 0 1 0 ${50 + q} ${50 + q}`, fill: '' },
    { c: i, stroke: `M${i} -78V${-gap}M${i} 0V${foot}`, fill: '' },
    { c: k + 42, stroke: `M${k + w / 2} -46V100`, fill: `M${k + 66 - h} 0H${k + 66 + h}L${k + w - 1} ${(67 + h - w) / m}V${(67 - h - w) / m}zM${k + 26 - l} 36H${k + 26 + l}L${k + 72 + l} 100H${k + 72 - l}z` },
    { c: o, stroke: `M${o - r} 50a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, fill: '' },
  ];
}
export function shapes(w = WEIGHT.large, foot = 140) {
  const l = letters(w, foot);
  return { stroke: l.map(s => s.stroke).join(''), fill: l.map(s => s.fill).join('') };
}
export function svg(w, foot) {
  const s = shapes(w, foot);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BOX.join(' ')}" role="img" aria-label="eiko"><path fill="none" stroke="currentColor" stroke-width="${w}" d="${s.stroke}"/><path fill="currentColor" d="${s.fill}"/></svg>`;
}
// Draws the logo on a canvas in the current fill colour, x and y being the top left corner.
export function draw(g, x, y, width, w = WEIGHT.large) {
  const s = shapes(w), z = width / BOX[2];
  g.save(); g.translate(x, y - BOX[1] * z); g.scale(z, z);
  g.strokeStyle = g.fillStyle; g.lineWidth = w; g.stroke(new Path2D(s.stroke)); g.fill(new Path2D(s.fill));
  g.restore();
}
// Draws the word along a gentle curve that rises at both ends, like a neckline seen from behind.
// Letters tilt only half as much as the curve: with the full tilt the i starts to look like a j.
// For the same reason the i ends on the baseline here (foot = 100) instead of dropping below it.
// cx, y = middle of the baseline; unit = pixels per logo unit; radius in pixels; space = extra units between letters.
export function drawCurved(g, cx, y, unit, radius, { w = 14, space = 60, foot = 100 } = {}) {
  const ls = letters(w, foot), half = (BOX[2] + space * 3) / 2;
  ls.forEach((s, n) => {
    const a = (s.c + space * n - half) * unit / radius;
    g.save(); g.translate(cx + Math.sin(a) * radius, y - (1 - Math.cos(a)) * radius); g.rotate(-a * .5); g.scale(unit, unit); g.translate(-s.c, -100);
    g.strokeStyle = g.fillStyle; g.lineWidth = w; g.stroke(new Path2D(s.stroke)); if (s.fill) g.fill(new Path2D(s.fill));
    g.restore();
  });
}
// The symbol: a circle crossed by the line of light, with the same gap as the i of the logo.
export const SYMBOL = 'M50 0V31M50 44V100M12 50a38 38 0 1 0 76 0a38 38 0 1 0 -76 0';
// x, y = top left corner of a square of the given size.
export function drawSymbol(g, x, y, size, w = 8) {
  const z = size / 100;
  g.save(); g.translate(x, y); g.scale(z, z); g.strokeStyle = g.fillStyle; g.lineWidth = w;
  g.stroke(new Path2D(SYMBOL));
  g.restore();
}
