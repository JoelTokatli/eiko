import { CONFIG } from './config.js';
import { svg, WEIGHT } from './logo.js';
import { createStage, VIEWS } from './scene.js';
import { createMirror } from './mirror.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const root = document.documentElement, body = document.body;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const money = n => `$${n}`;

for (const [k, v] of Object.entries({ drop: CONFIG.drop, units: CONFIG.units })) $$(`[data-${k}]`).forEach(e => { e.textContent = v; });
$$('[data-logo]').forEach(e => { e.innerHTML = svg(WEIGHT[e.dataset.logo]); });
$('#price').textContent = `${money(CONFIG.price)}, preventa`;

// ---------- product options ----------
const picked = { color: 'hueso', size: 'M', ...store.get('pick') };
if (!CONFIG.colors[picked.color]) picked.color = 'hueso';
if (!CONFIG.sizes[picked.size]) picked.size = 'M';
$('.swatches').insertAdjacentHTML('beforeend', Object.entries(CONFIG.colors).map(([id, c]) => `<label title="${c.label}"><input type="radio" name="color" id="c-${id}" value="${id}" aria-label="${c.label}"><span style="--c:${c.cloth};--k:${c.ink}"></span></label>`).join(''));
$('.pick').insertAdjacentHTML('beforeend', Object.keys(CONFIG.sizes).map(s => `<label><input type="radio" name="size" id="s-${s}" value="${s}"><span>${s}</span></label>`).join(''));
$('#size-rows').innerHTML = Object.entries(CONFIG.sizes).map(([s, m]) => `<tr data-size="${s}"><th scope="row">${s}</th>${Object.values(m).map(v => `<td>${String(v).replace('.', ',')}</td>`).join('')}</tr>`).join('');

let stage = null;
function applyPick() {
  $(`#c-${picked.color}`).checked = true; $(`#s-${picked.size}`).checked = true;
  $$('#size-rows tr').forEach(r => r.classList.toggle('sel', r.dataset.size === picked.size));
  stage?.setColor(CONFIG.colors[picked.color]); stage?.setSize(CONFIG.sizes[picked.size]);
  store.set('pick', picked); drawFlat(); labelMeasures();
}
$('.swatches').addEventListener('change', e => { picked.color = e.target.value; applyPick(); });
$('.pick').addEventListener('change', e => { picked.size = e.target.value; applyPick(); });

// ---------- light = theme ----------
function setLight(n) { root.dataset.light = n; stage?.setLight(n); }
$('.lights').addEventListener('change', e => setLight(e.target.value));

// ---------- size guide ----------
const teePath = (c, l, sh, sl) => {
  const a = .47, x = sh / 2, tx = x + sl * Math.cos(a), ty = 4.3 + sl * Math.sin(a), w = 21, bx = tx - w * Math.sin(a), by = ty + w * Math.cos(a), h = c / 2;
  const half = s => [[9.8, 0], [x, 4.3], [tx, ty], [bx, by], [h, 29.5], [h, l]].map(([X, Y]) => `${(X * s).toFixed(1)} ${Y.toFixed(1)}`);
  return `M${half(1).join('L')}L${half(-1).reverse().join('L')}Q0 ${19} 9.8 0Z`;
};
let advised = 'M';
function drawFlat() {
  const own = +$('#own').value, list = Object.entries(CONFIG.sizes);
  $('#own-out').textContent = `${own} cm`;
  // The cut is meant to sit about 6 cm wider than a regular tee.
  advised = list.reduce((b, s) => Math.abs(s[1].chest - own - 6) < Math.abs(CONFIG.sizes[b].chest - own - 6) ? s[0] : b, 'S');
  const m = CONFIG.sizes[advised], d = m.chest - own;
  const p = document.createElement('b'); p.textContent = `Talla ${advised}.`;
  $('#advice').replaceChildren(p, d > 9 ? ` Queda ${d} cm más ancha que la tuya: muy suelta, incluso en la talla menor.` : d < 3 ? ` Queda ${d > 0 ? `solo ${d} cm más ancha` : d === 0 ? 'igual de ancha' : `${-d} cm más angosta`} que la tuya: no se sentirá oversized.` : ` Queda ${d} cm más ancha que la tuya, con la caída boxy que ves en el visor.`);
  $('#use-size').textContent = `Elegir talla ${advised}`;
  $('#flat').innerHTML = `<path class="ours" d="${teePath(m.chest, m.length, m.shoulder, m.sleeve)}"/><path class="yours" d="${teePath(own, 50 + own * .37, own * .88, 20)}"/>`;
}
$('#own').addEventListener('input', drawFlat);
$('#use-size').addEventListener('click', () => { picked.size = advised; applyPick(); $('#use-size').textContent = `Talla ${advised} elegida`; });

// ---------- cart ----------
let cart = (store.get('cart') ?? []).filter(l => CONFIG.colors[l.color] && CONFIG.sizes[l.size] && l.qty > 0);
const dlg = $('#cart');
const orderText = () => [`Hola, quiero reservar del Drop ${CONFIG.drop}:`, ...cart.map(l => `${l.qty} x Camiseta 01, ${CONFIG.colors[l.color].label}, talla ${l.size}`), `Total: ${money(cart.reduce((s, l) => s + l.qty, 0) * CONFIG.price)}`].join('\n');
function renderCart() {
  const n = cart.reduce((s, l) => s + l.qty, 0);
  $('#cart-n').textContent = n; $('#total').textContent = money(n * CONFIG.price);
  $('#lines').innerHTML = cart.length ? cart.map((l, i) => `<li><span class="chip" style="background:${CONFIG.colors[l.color].cloth}"></span><div><strong>Camiseta 01</strong><br>${CONFIG.colors[l.color].label}, talla ${l.size}</div><div class="qty"><button type="button" data-i="${i}" data-d="-1" aria-label="Quitar una">−</button>${l.qty}<button type="button" data-i="${i}" data-d="1" aria-label="Agregar una">+</button></div></li>`).join('') : '<li class="empty">Todavía no hay nada. Elige color y talla en la barra inferior.</li>';
  $('#cart-foot').hidden = !cart.length;
  $('#checkout').hidden = !CONFIG.whatsapp; $('#copy').hidden = !!CONFIG.whatsapp; $('#copy-msg').textContent = '';
  if (CONFIG.whatsapp) $('#checkout').href = `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(orderText())}`;
  store.set('cart', cart);
}
const total = () => cart.reduce((s, l) => s + l.qty, 0);
$('#add').addEventListener('click', () => {
  if (total() < CONFIG.units) { const l = cart.find(l => l.color === picked.color && l.size === picked.size); l ? l.qty++ : cart.push({ ...picked, qty: 1 }); }
  renderCart(); dlg.showModal();
});
$('#lines').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = +b.dataset.d; if (d > 0 && total() >= CONFIG.units) return;
  cart[b.dataset.i].qty += d; cart = cart.filter(l => l.qty > 0); renderCart();
});
$('#cart-open').addEventListener('click', () => { renderCart(); dlg.showModal(); });
$('#cart-close').addEventListener('click', () => dlg.close());
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
$('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(orderText()); $('#copy-msg').textContent = 'Pedido copiado. Falta conectar el número de WhatsApp en config.js.'; }
  catch { $('#copy-msg').textContent = orderText(); }
});

// ---------- measurements drawn over the garment ----------
const MEASURES = [
  { id: 'chest', name: 'Pecho', a: [-.215, .36, .16], b: [.215, .36, .16], tick: [0, .012, 0], at: .5 },
  { id: 'length', name: 'Largo', a: [-.44, .70, .02], b: [-.44, .0, .02], tick: [.012, 0, 0], at: .5 },
  { id: 'sleeve', name: 'Manga', a: [.245, .67, .02], b: [.435, .445, .02], tick: [.009, .008, 0], at: .5 },
];
$('#measures').innerHTML = MEASURES.map(m => `<path id="m-${m.id}"/>`).join('');
$('#tags').innerHTML = MEASURES.map(m => `<span id="g-${m.id}"></span>`).join('');
function labelMeasures() { for (const m of MEASURES) $(`#g-${m.id}`).textContent = `${m.name} ${String(CONFIG.sizes[picked.size][m.id]).replace('.', ',')} cm`; }
function drawMeasures() {
  for (const m of MEASURES) {
    const P = (p, s = 0) => stage.project(...p.map((v, i) => v + m.tick[i] * s)), L = p => p.map(v => v.toFixed(1)).join(' ');
    $(`#m-${m.id}`).setAttribute('d', `M${L(P(m.a))}L${L(P(m.b))}M${L(P(m.a, -1))}L${L(P(m.a, 1))}M${L(P(m.b, -1))}L${L(P(m.b, 1))}`);
    const [x, y] = P(m.a.map((v, i) => v + (m.b[i] - v) * m.at)), g = $(`#g-${m.id}`);
    g.style.transform = `translate(${clamp(x - g.offsetWidth / 2, 6, innerWidth - g.offsetWidth - 6)}px, ${y - 13}px)`;
  }
}

// ---------- viewer controls ----------
const mode = { measure: false, wire: false, compare: false }; let cam = 'silueta';
const press = (b, v) => b.setAttribute('aria-pressed', v);
$$('[data-cam]').forEach(b => b.addEventListener('click', () => { cam = b.dataset.cam; stage?.resetOrbit(); $$('[data-cam]').forEach(o => press(o, o === b)); onScroll(); }));
for (const [id, k] of [['#t-measure', 'measure'], ['#t-wire', 'wire'], ['#t-fit', 'compare']]) $(id).addEventListener('click', e => { mode[k] = !mode[k]; press(e.currentTarget, mode[k]); if (k !== 'wire' && mode[k] && cam !== 'silueta') $('[data-cam=silueta]').click(); onScroll(); });
$('#z-in').addEventListener('click', () => stage?.zoom(.8)); $('#z-out').addEventListener('click', () => stage?.zoom(1.25));
const pad = $('#drag'); let grab = null;
pad.addEventListener('pointerdown', e => { grab = [e.clientX, e.clientY]; pad.setPointerCapture(e.pointerId); });
pad.addEventListener('pointermove', e => { if (!grab) return; stage?.drag(e.clientX - grab[0], e.pointerType === 'touch' ? 0 : e.clientY - grab[1]); grab = [e.clientX, e.clientY]; });
for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => { grab = null; });
pad.addEventListener('keydown', e => { const d = { ArrowLeft: -40, ArrowRight: 40 }[e.key]; if (d) { e.preventDefault(); stage?.drag(d, 0); } });
if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', e => stage?.pointer(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true });

// ---------- scroll drives the camera ----------
const stops = $$('.stop').map(el => ({ el, view: el.dataset.view, box: el.querySelector('.copy, .viewer-ui') }));
const narrow = () => innerWidth <= 860;
const mix = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, a[k] + (b[k] - a[k]) * t]));
let waiting = false, mirroring = false, wasViewer = false;
function onScroll() {
  if (waiting || mirroring) return;
  const vh = innerHeight, y = scrollY;
  const at = stops.map(s => ({ ...s, top: s.el.offsetTop, h: s.el.offsetHeight }));
    let i = at.findIndex(s => y < s.top + s.h - vh * .75); if (i < 0) i = at.length - 1;
  const cur = at[i], end = cur.top + cur.h;
  const prev = at[i - 1], tin = prev ? smooth(prev.top + prev.h - vh * .75, prev.top + prev.h + vh * .15, y) : 1;
  const V = s => VIEWS[s.el.dataset.viewer !== undefined ? cam : s.view];
  const inViewer = cur.el.dataset.viewer !== undefined;
  stage?.setTarget(prev ? mix(V(prev), V(cur), tin) : V(cur));
  const shift = s => narrow() ? [0, s.el.dataset.viewer !== undefined ? -.07 : -.15] : [s.el.dataset.viewer !== undefined ? 0 : /relieve|tela/.test(s.view) ? .27 : .19, -.055];
  const A = prev ? shift(prev) : shift(cur), Z = shift(cur);
  stage?.setOffset(A[0] + (Z[0] - A[0]) * tin, A[1] + (Z[1] - A[1]) * tin);
  stage?.setUnbox(i > 0 ? 1 : clamp(y / (at[0].h - vh * 1.1)));
  for (const [j, s] of at.entries()) {
    const fin = j === 0 ? 1 - smooth(.08, .3, y / (s.h - vh)) : smooth(s.top - vh * .3, s.top, y) * (j === at.length - 1 ? 1 : 1 - smooth(s.top + s.h - vh * .95, s.top + s.h - vh * .6, y));
    s.box.style.setProperty('--o', fin.toFixed(3)); s.box.style.visibility = fin < .01 ? 'hidden' : '';
  }
  const measures = inViewer ? mode.measure && cam === 'silueta' : cur.el.dataset.measures !== undefined && tin > .85;
  body.classList.toggle('show-measures', !!stage && measures);
  stage?.setMode(inViewer ? mode : { wire: false, compare: false });
  if (wasViewer && !inViewer) stage?.resetOrbit(); wasViewer = inViewer;
  stage?.setActive(y < end || i < at.length - 1);
}
addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);

// ---------- waiting page ----------
const launch = new Date(CONFIG.launchAt).getTime(), pad2 = n => String(n).padStart(2, '0');
function tick() {
  const s = Math.max(0, Math.floor((launch - Date.now()) / 1000));
  $('#clock').textContent = `${Math.floor(s / 86400)}d ${pad2(Math.floor(s / 3600) % 24)}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
}
function route() {
  const locked = CONFIG.gate && Date.now() < launch;
  mirroring = !locked && location.hash === '#espejo'; showMirror();
  waiting = locked || location.hash === '#espera';
  $('#wait').hidden = !waiting; $('#wait-exit').hidden = locked; body.classList.toggle('waiting', waiting);
  if (mirroring) {
    body.classList.remove('show-measures'); stage?.setSpin(false); stage?.setActive(true); stage?.setUnbox(1); stage?.setMode({ wire: false, compare: false });
  } else if (waiting) {
    body.classList.remove('show-measures'); setLight('noche'); tick();
    stage?.setActive(true); stage?.setUnbox(1); stage?.setMode({ wire: true, compare: false }); stage?.setSpin(true);
    stage?.setTarget(VIEWS.silueta); stage?.setOffset(...(narrow() ? [0, -.2] : [.22, 0]));
  } else { stage?.setSpin(false); stage?.resetOrbit(); setLight($('input[name=light]:checked').value); onScroll(); }
}
setInterval(() => waiting && tick(), 1000);
addEventListener('hashchange', route);
$('#wl').addEventListener('submit', async e => {
  e.preventDefault(); const msg = $('#wl-msg');
  if (!CONFIG.waitlistEndpoint) { msg.textContent = 'El registro todavía no está conectado: tu correo no se guardó.'; return; }
  msg.textContent = 'Enviando…';
  try {
    const r = await fetch(CONFIG.waitlistEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('#wl-email').value }) });
    if (!r.ok) throw new Error(r.status); e.target.reset(); msg.textContent = 'Listo. Te escribimos antes de abrir.';
  } catch { msg.textContent = 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'; }
});

// ---------- mirror ----------
let mirror = null, person = clamp(+(store.get('height') ?? 170) || 170, 145, 205);
const setHeight = v => { person = v; $('#m-height').value = v; $('#m-height-out').textContent = `${v} cm`; store.set('height', v); };
const setLive = on => { $('#m-live').hidden = !on; $('#m-intro').hidden = on; $('#cam-box').hidden = !on; if (on) mirror.layout(); };
let mirrorOpen = false;
function showMirror() {
  $('#mirror').hidden = !mirroring; body.classList.toggle('mirroring', mirroring);
  if (mirroring === mirrorOpen || (mirroring && !mirror)) return;
  mirrorOpen = mirroring; setLive(false); $('#m-error').textContent = '';
  if (mirroring) { mirror.enter(); return; }
  mirror.leave();
  // The store was hidden when the browser tried to jump to the section, so jump now.
  document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
}
$('#m-height').addEventListener('input', e => setHeight(+e.target.value));
$('#m-start').addEventListener('click', async e => {
  const b = e.currentTarget, msg = $('#m-error');
  if (!mirror) { msg.textContent = 'El espejo necesita gráficos 3D, y este dispositivo no los tiene disponibles.'; return; }
  if (mirror.running) { setLive(true); return; }
  b.disabled = true; b.textContent = 'Preparando el espejo…'; msg.textContent = '';
  try { if (await mirror.start()) setLive(true); } catch (err) { msg.textContent = err.message; }
  b.disabled = false; b.textContent = 'Encender cámara';
});
$('#m-off').addEventListener('click', () => { mirror.stop(); setLive(false); });
$('#m-fix').addEventListener('click', () => { $('#m-live').hidden = true; $('#m-intro').hidden = false; $('#m-start').textContent = 'Seguir en el espejo'; });
addEventListener('pagehide', () => mirror?.stop());
document.addEventListener('visibilitychange', () => { if (document.hidden && mirror?.running) { mirror.stop(); setLive(false); } });

let shot = null, counting = false;
$('#m-photo').addEventListener('click', async () => {
  if (counting) return; counting = true;
  for (let n = 3; n && mirror.running; n--) { $('#m-count').textContent = n; await new Promise(r => setTimeout(r, 900)); }
  $('#m-count').textContent = ''; counting = false;
  if (!mirror.running) return;
  const blob = await new Promise(done => { const keep = stage.onFrame; stage.onFrame = () => { stage.onFrame = keep; done(mirror.snapshot(stage.renderer.domElement)); }; });
  shot = new File([blob], 'drop-001.jpg', { type: 'image/jpeg' });
  URL.revokeObjectURL($('#shot-img').src); $('#shot-img').src = $('#shot-save').href = URL.createObjectURL(shot);
  $('#shot-share').hidden = !navigator.canShare?.({ files: [shot] }); $('#shot').showModal();
});
$('#shot-close').addEventListener('click', () => $('#shot').close());
$('#shot-share').addEventListener('click', () => navigator.share({ files: [shot] }).catch(() => {}));
setHeight(person);

// Local tool: records the plain camera (no garment) while guiding through poses, to tune the fit offline.
const GUIDE = ['Prepárate: aléjate hasta ver tus caderas', 'Quédate de frente, brazos abajo', 'Abre los brazos a los lados', 'Sube los brazos', 'Pon las manos delante del pecho', 'Gira despacio, vuelta completa', 'Sigue girando hasta quedar de frente', 'Da un paso adelante y otro atrás'];
let guide = '';
$('#m-rec').hidden = !['localhost', '127.0.0.1'].includes(location.hostname) || !window.MediaRecorder;
$('#m-rec').addEventListener('click', async e => {
  const b = e.currentTarget, type = ['video/mp4', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  if (guide || !mirror.running) return;
  const rec = new MediaRecorder(mirror.stream, { mimeType: type, videoBitsPerSecond: 8e6 }), parts = [];
  rec.ondataavailable = d => parts.push(d.data); b.disabled = true;
  const ended = new Promise(r => { rec.onstop = r; }); rec.start();
  for (const g of GUIDE) { if (!mirror.running) break; guide = g; await new Promise(r => setTimeout(r, 3500)); }
  if (rec.state !== 'inactive') rec.stop(); await ended; b.disabled = false;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(parts, { type })), download: `espejo-prueba.${type.split('/')[1]}` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  guide = 'Listo: el video quedó en Descargas'; setTimeout(() => { guide = ''; }, 5000);
});

// Local tool: compare back designs on the garment before choosing one in config.js.
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  const names = { nuca: 'Nuca', grande: 'Nombre grande', ventana: 'Ventana', frase: 'Frase' }, box = $('#backs');
  box.innerHTML = Object.entries(names).map(([id, t]) => `<button type="button" data-back="${id}" aria-pressed="${id === CONFIG.back}">${t}</button>`).join('');
  box.hidden = false; document.documentElement.classList.add('picking');
  box.addEventListener('click', e => {
    const id = e.target.dataset.back; if (!id) return;
    window.__stage?.setBack(id); $$('[data-back]').forEach(b => b.setAttribute('aria-pressed', b === e.target)); $('[data-cam=estampado]').click();
  });
}

// ---------- boot ----------
applyPick(); renderCart(); route();
try {
  await Promise.race([document.fonts.load('900 40px Archivo'), new Promise(r => setTimeout(r, 2500))]);
  stage = await createStage($('#stage'), CONFIG);
  stage.onFrame = () => { if (body.classList.contains('show-measures')) drawMeasures(); };
  mirror = createMirror(stage, $('#cam'), $('#cam-view'), { getHeight: () => person / 100, onHint: hint => { const t = guide || hint, h = $('#m-hint'); if (h.textContent !== t) h.textContent = t; } });
  window.__stage = stage; window.__mirror = mirror;
  applyPick(); setLight(root.dataset.light); route(); stage.start();
} catch (err) { console.error('3D unavailable', err); body.classList.add('no3d'); }
body.classList.add('ready');
