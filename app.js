'use strict';
const $ = s => document.querySelector(s);
const cv = $('#stage'), ctx = cv.getContext('2d');
const W = 1080, H = 1920, CX = 540, CY = 850, R = 455, TAU = Math.PI * 2, DAY = 864e5, YEAR = 365.25 * DAY;
const GOLD = '#e9c583', ROSE = '#ff9fc0', INK = '#f3eee1', SOFT = '#b9b6c9';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const lerp = (a, b, k) => a + (b - a) * k;
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const say = (t, ms = 3000) => { $('#status').textContent = t; clearTimeout(say.t); if (ms) say.t = setTimeout(() => { $('#status').textContent = ''; }, ms); };

/* ---------- catalogue ---------- */
const vec = (ra, dec) => { const a = ra * Math.PI / 180, d = dec * Math.PI / 180; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
const tint = bv => bv < 0 ? '#b4caff' : bv < .5 ? '#eef2ff' : bv < 1 ? '#fff0d4' : '#ffcf9f';
const STARS = SKY.stars.map(([ra, dec, mag, bv, ly, name]) => ({ ra, dec, v: vec(ra, dec), mag, ly, name, c: tint(bv), r: Math.max(1, Math.pow(Math.max(0, 6.3 - mag), 1.3) * .62), tw: ra * 7 }));
const MILKY = SKY.milky.map(([ra, dec, lv]) => ({ ra, dec, v: vec(ra, dec), lv }));
const LINES = SKY.lines.map(([name, segs]) => ({ name, segs: segs.map(s => s.map(([ra, dec]) => ({ ra, dec, v: vec(ra, dec) }))) }));
const glows = {};
function glow(colour) {
  if (glows[colour]) return glows[colour];
  const c = make(64, 64), g = c.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, colour); rg.addColorStop(.18, colour + '88'); rg.addColorStop(1, colour + '00');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  return glows[colour] = c;
}

/* ---------- astronomy ---------- */
// horizon coordinates: x north, y west, z up. The disc is centred overhead, north up, east left.
function horizon(time, p) { return Astronomy.Rotation_EQJ_HOR(Astronomy.MakeTime(new Date(time)), new Astronomy.Observer(p.lat, p.lon, 0)).rot; }
function project(m, v) {
  const x = m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], y = m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], z = m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2];
  const h = Math.hypot(x, y) || 1, r = Math.acos(clamp(z, -1, 1)) / (Math.PI / 2);
  return { u: y / h * r, w: -x / h * r, up: z > 0, alt: Math.asin(clamp(z, -1, 1)) * 180 / Math.PI };
}
const moonPhase = time => Astronomy.MoonPhase(Astronomy.MakeTime(new Date(time)));
// wall-clock time in a city's time zone -> real instant
function zonedTime(date, time, zone) {
  const [y, mo, d] = date.split('-').map(Number), [h, mi] = time.split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  const offset = at => { const q = Object.fromEntries(fmt.formatToParts(at).map(x => [x.type, +x.value])); return Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute) - at; };
  return wall - offset(wall - offset(wall));
}

/* ---------- the star whose light is that old ---------- */
function birthStar(p, now, taken) {
  const years = (now - p.at) / YEAR;
  if (years > 128) return null;
  if (years < 4.5) { // too recent for any starlight: follow the light of that night outward instead
    const s = STARS.find(x => x.name === 'Rigil Kentaurus') || STARS.find(x => x.ly && x.ly < 4.5);
    const arrives = new Date(p.at + s.ly * YEAR);
    if (arrives <= now) return null;
    return { ...s, name: 'Alpha Centauri', future: true, arrivesText: arrives.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) };
  }
  const m = horizon(p.at, p);
  let best = null, score = Infinity;
  for (const s of STARS) {
    if (!s.ly || s.name === taken) continue;
    const k = Math.abs(s.ly - years) + Math.max(0, s.mag - 2) * .06 + (/^HIP/.test(s.name) ? .6 : /^\d/.test(s.name) ? .12 : 0) + (project(m, s.v).up ? 0 : .15);
    if (k < score) { score = k; best = s; }
  }
  if (Math.abs(best.ly - years) > 4) return null;
  const left = now - best.ly * YEAR, months = Math.round((left - p.at) / (YEAR / 12)), n = Math.abs(months);
  const howLong = n < 18 ? `${n} month${n === 1 ? '' : 's'}` : `${Math.round(n / 12)} years`;
  return { ...best, leftText: new Date(left).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), rel: n < 2 ? 'the very month of that night' : `${howLong} ${months < 0 ? 'before' : 'after'} that night` };
}

/* ---------- drawing: one thing at a time ---------- */
function text(g, s, x, y, size, { font = 'TNSerif', colour = INK, italic = true, weight = 400, space = 0, alpha = 1, max = 940 } = {}) {
  if (alpha <= 0 || !s) return;
  g.save(); g.globalAlpha *= alpha; g.fillStyle = colour; g.textAlign = 'center'; g.textBaseline = 'middle';
  const set = z => { g.font = `${italic ? 'italic ' : ''}${weight} ${z}px ${font}, Georgia, serif`; g.letterSpacing = space + 'px'; };
  set(size);
  const w = g.measureText(s).width; if (w > max) set(size * max / w);
  g.shadowColor = '#000'; g.shadowBlur = 24; g.fillText(s, x, y); g.restore();
}
const small = (g, s, x, y, size, o = {}) => text(g, s, x, y, size, { font: 'TNSans', italic: false, colour: SOFT, ...o });
// soft darkness behind words so nothing runs through them
function veil(g, y, h, alpha) {
  if (alpha <= 0) return;
  g.save(); g.globalAlpha = alpha; g.translate(CX, y); g.scale(1, h / 520);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 520);
  gr.addColorStop(0, '#080c22'); gr.addColorStop(.55, '#080c22f2'); gr.addColorStop(1, '#080c2200');
  g.fillStyle = gr; g.fillRect(-540, -520, 1080, 1040); g.restore();
}
// a line of words that fades in at a and out at b
const beat = (t, a, b) => span(t, a, a + .6) * (1 - span(t, b - .5, b));

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
function spin(v, axis, a) { const c = Math.cos(a), s = Math.sin(a), k = cross(axis, v), d = dot(axis, v) * (1 - c); return v.map((x, i) => x * c + k[i] * s + axis[i] * d); }
// A camera in the sky. k = 0 looks straight up; k = 1 has swung round to the target.
function camera(p, { k = 0, target, roll = 0, zoom = 800, cx = CX, cy = 900 }) {
  const m = horizon(p.at, p), zenith = [m[0][2], m[1][2], m[2][2]];
  let dir = zenith, up = [m[0][0], m[1][0], m[2][0]], right = [m[0][1], m[1][1], m[2][1]];
  if (target && k) {
    const axis = unit(cross(zenith, target)), a = Math.acos(clamp(dot(zenith, target), -1, 1)) * k;
    dir = spin(dir, axis, a); up = spin(up, axis, a); right = spin(right, axis, a);
  }
  up = spin(up, dir, roll); right = spin(right, dir, roll);
  return { zenith, at(v) { const c = dot(v, dir); if (c < -.2) return null; const f = 2 * zoom / (1 + c); return { x: cx + dot(v, right) * f, y: cy - dot(v, up) * f }; } };
}
function night(g) {
  const rg = g.createRadialGradient(CX, 700, 50, CX, 900, 1300);
  rg.addColorStop(0, '#0d1538'); rg.addColorStop(.6, '#070a1d'); rg.addColorStop(1, '#030309');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
}
function star(g, x, y, s, now, alpha) {
  g.globalAlpha = alpha * (.8 + .2 * Math.sin(now / 420 + s.tw)); g.fillStyle = s.c;
  if (s.mag < 2.4) g.drawImage(glow(s.c), x - s.r * 5, y - s.r * 5, s.r * 10, s.r * 10);
  g.beginPath(); g.arc(x, y, s.r * .75, 0, TAU); g.fill();
}
// ground: how much of what is under the horizon shows. reveal: stars arrive outward from the middle.
function sky(g, p, cam, { alpha = 1, ground = 0, reveal = 1, lines = 0, now = 0, moonlight = 1 }) {
  if (alpha <= 0) return;
  g.save(); g.globalCompositeOperation = 'lighter';
  const haze = glow('#5566c8');
  for (let i = 0; i < MILKY.length; i += 3) {
    const s = MILKY[i], a = dot(s.v, cam.zenith) > 0 ? 1 : ground, q = a && cam.at(s.v);
    if (!q || q.x < -80 || q.x > W + 80 || q.y < -80 || q.y > H + 80) continue;
    g.globalAlpha = alpha * a * reveal * (.022 + s.lv * .006); g.drawImage(haze, q.x - 60, q.y - 60, 120, 120);
  }
  for (const s of STARS) {
    if (s.mag > 5.6) break;
    const a = dot(s.v, cam.zenith) > 0 ? 1 : ground, q = a && cam.at(s.v);
    if (!q || q.x < -20 || q.x > W + 20 || q.y < -20 || q.y > H + 20) continue;
    const seen = clamp(reveal * 1500 - Math.hypot(q.x - CX, q.y - 900));
    const born = clamp((reveal * 1500 - Math.hypot(q.x - CX, q.y - 900)) / 160);
    if (seen) star(g, q.x, q.y, { ...s, r: s.r * 1.15 }, now, alpha * a * born);
  }
  if (lines > 0) {
    g.strokeStyle = GOLD; g.lineWidth = 2; g.lineCap = 'round'; g.globalAlpha = .42 * alpha * lines; g.beginPath();
    for (const c of LINES) for (const seg of c.segs) {
      if (!seg.every(q => dot(q.v, cam.zenith) > 0)) continue;
      const pts = seg.map(q => cam.at(q.v)); if (pts.some(q => !q)) continue;
      pts.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y));
    }
    g.stroke();
  }
  const moon = Astronomy.Equator('Moon', Astronomy.MakeTime(new Date(p.at)), new Astronomy.Observer(p.lat, p.lon, 0), false, true), mv = vec(moon.ra * 15, moon.dec), q = dot(mv, cam.zenith) > 0 && cam.at(mv);
  if (q && reveal > .6 && moonlight > 0) { g.globalAlpha = alpha * moonlight * .7; g.drawImage(glow('#fdf6dd'), q.x - 90, q.y - 90, 180, 180); g.globalCompositeOperation = 'source-over'; g.globalAlpha = alpha * moonlight; moonIcon(g, q.x, q.y, 24, moonPhase(p.at), p.lat); }
  g.restore();
}
function moonIcon(g, x, y, r, angle, lat) {
  g.save(); g.translate(x, y); if (lat < 0) g.scale(-1, 1);
  g.fillStyle = '#1d2140'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  if (angle >= 180) g.scale(-1, 1);
  const k = Math.cos(angle * Math.PI / 180);
  g.fillStyle = '#fdf8e6'; g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); g.fill(); g.restore();
}
function beacon(g, x, y, colour, now, power = 1, size = 1) { // the chosen star
  if (power <= 0) return;
  g.save(); g.globalCompositeOperation = 'lighter';
  const beat = 1 + .08 * Math.sin(now / 320), R1 = 190 * size * beat;
  g.globalAlpha = power * .8; g.drawImage(glow(colour), x - R1, y - R1, R1 * 2, R1 * 2);
  g.globalAlpha = power; g.drawImage(glow('#ffffff'), x - 55 * size, y - 55 * size, 110 * size, 110 * size);
  for (const [dx, dy] of [[1, 0], [0, 1]]) { // diffraction spikes
    const len = 170 * size * beat, grad = g.createLinearGradient(x - dx * len, y - dy * len, x + dx * len, y + dy * len);
    grad.addColorStop(0, '#fff0'); grad.addColorStop(.5, '#fff'); grad.addColorStop(1, '#fff0');
    g.strokeStyle = grad; g.lineWidth = 3; g.beginPath(); g.moveTo(x - dx * len, y - dy * len); g.lineTo(x + dx * len, y + dy * len); g.stroke();
  }
  g.restore();
}
// light on its way: a faint path, a bright tail and a head
function journey(g, from, to, f, colour, alpha = 1) {
  if (alpha <= 0) return { x: from.x, y: from.y };
  const bend = (to.x - from.x) * .5, c = { x: from.x + bend * .1, y: lerp(from.y, to.y, .6) };
  const at = u => ({ x: (1 - u) ** 2 * from.x + 2 * (1 - u) * u * c.x + u * u * to.x, y: (1 - u) ** 2 * from.y + 2 * (1 - u) * u * c.y + u * u * to.y });
  const draw = (a, b, width, al) => { g.globalAlpha = al * alpha; g.lineWidth = width; g.beginPath(); for (let i = 0; i <= 40; i++) { const q = at(lerp(a, b, i / 40)); i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); } g.stroke(); };
  g.save(); g.strokeStyle = colour; g.lineCap = 'round';
  g.setLineDash([2, 18]); draw(0, 1, 4, .45); g.setLineDash([]);
  g.globalCompositeOperation = 'lighter';
  draw(0, f, 3, .55); for (let i = 1; i <= 6; i++) draw(Math.max(0, f - i * .045), f, 13 - i * 1.6, .16);
  const head = at(f);
  g.globalAlpha = alpha; g.drawImage(glow(colour), head.x - 70, head.y - 70, 140, 140); g.drawImage(glow('#ffffff'), head.x - 28, head.y - 28, 56, 56);
  g.restore();
  return head;
}
function burst(g, x, y, k, colour) {
  if (k <= 0 || k >= 1) return;
  g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = colour;
  for (let i = 0; i < 3; i++) { const u = clamp(k * 1.4 - i * .18); if (!u) continue; g.globalAlpha = (1 - u) * .8; g.lineWidth = 6 * (1 - u) + 1; g.beginPath(); g.arc(x, y, 20 + u * 320, 0, TAU); g.stroke(); }
  g.restore();
}
function home(g, x, y, alpha, label) { // the viewer
  if (alpha <= 0) return;
  g.save(); g.globalAlpha = alpha; g.fillStyle = INK; g.beginPath(); g.arc(x, y, 11, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.globalAlpha = alpha * .5; g.beginPath(); g.arc(x, y, 26, 0, TAU); g.stroke(); g.restore();
  small(g, label, x, y + 66, 40, { colour: INK, alpha, space: 6 });
}

/* ---------- the show ---------- */
let show = null, started = 0, ambient = { lat: 20.3, lon: 85.8, at: Date.now() };
const fmtDate = p => new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: p.zone });
const DURATION = () => 19;
const STAR = { x: CX, y: 560 }, YOU = { x: CX, y: 1600 };
function sinceWords(s) { return s.rel === 'the very month of that night' ? 'It left that very month.' : `It left ${s.rel}.`; }
function single(g, t, now) {
  const p = show.people[0], s = p.star, swing = s ? ease(span(t, 6.2, 9.4)) : 0;
  const cam = camera(p, { k: swing, target: s?.v, roll: (t - 9) * .012 * (1 - swing * .7), zoom: lerp(800, 960, swing), cy: lerp(900, STAR.y, swing) });
  const dim = 1 - .68 * span(t, 8, 10);
  night(g);
  sky(g, p, cam, { alpha: dim, ground: s ? swing : 0, reveal: span(t, .1, 2.8), lines: .7 * span(t, 3.6, 5) * (1 - span(t, 6.2, 7.2)), moonlight: 1 - span(t, 6, 7), now });
  const shade = (y0, y1, a) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, '#03030900'); gr.addColorStop(1, `rgba(3,3,9,${a})`); g.fillStyle = gr; g.fillRect(0, y0, W, H - y0); };
  shade(1150, 1750, .75);
  text(g, fmtDate(p), CX, 1480, 108, { italic: false, weight: 600, alpha: beat(t, .5, 6.4) });
  small(g, p.city, CX, 1570, 48, { alpha: beat(t, 1.1, 6.4) });
  text(g, 'This was your sky.', CX, 1700, 72, { alpha: beat(t, 3, 6.4) });
  if (!s) { // nothing to follow (very old date): end on the sky itself
    text(g, show.title, CX, 1480, 100, { alpha: span(t, 7, 8) });
    return small(g, `${fmtDate(p)} · ${p.city}`, CX, 1590, 46, { alpha: span(t, 7.5, 8.5) });
  }
  const spot = cam.at(s.v);
  if (t < 11) { text(g, 'One star is yours.', CX, 1480, 96, { alpha: beat(t, 6.6, 9.6) }); }
  const lit = span(t, 8.2, 9.4);
  const sinceNight = (show.now - p.at) / YEAR, part = s.future ? clamp(sinceNight / s.ly) : 1;
  const go = ease(span(t, 10.2, 15.6)) * part, arrived = s.future ? 0 : span(t, 15.6, 17);
  const show2 = span(t, 9.6, 10.4);
  if (spot) {
    const starAt = swing < 1 ? spot : STAR;
    beacon(g, starAt.x, starAt.y, s.future ? '#ffd58a' : s.c.length === 7 ? s.c : GOLD, now, lit, .9 + .1 * lit);
    if (show2) {
      if (s.future) journey(g, YOU, starAt, go, GOLD, show2); else journey(g, starAt, YOU, go, '#cfe0ff', show2);
      home(g, YOU.x, YOU.y, show2, 'YOU');
      burst(g, YOU.x, YOU.y, arrived, '#dbe8ff');
      small(g, s.name.toUpperCase(), STAR.x, STAR.y - 230, 48, { colour: GOLD, space: 8, alpha: show2 });
      small(g, `${s.ly} light-years away`, STAR.x, STAR.y - 160, 40, { alpha: show2, max: 920 });
    }
  }
  // the counter is the light's journey
  const run = ease(span(t, 10.2, 15.6)), counting = beat(t, 10, 16.4), ending = span(t, 16.4, 17.2);
  veil(g, 1070, 300, Math.max(counting, ending));
  if (s.future) { // too recent to count in years, so count the days
    const days = Math.max(0, Math.floor((show.now - p.at) / DAY)), total = Math.round(s.ly * 365.25);
    text(g, `Day ${Math.round(days * run).toLocaleString('en-GB')}`, CX, 1040, 180, { italic: false, weight: 600, alpha: counting });
    small(g, `of ${total.toLocaleString('en-GB')}`, CX, 1180, 52, { alpha: counting });
  } else {
    const left = new Date(show.now - s.ly * YEAR).getFullYear();
    text(g, String(Math.round(lerp(left, new Date(show.now).getFullYear(), run))), CX, 1070, 220, { italic: false, weight: 600, alpha: counting });
  }
  if (s.future) {
    text(g, 'The light of that night', CX, 1760, 68, { alpha: beat(t, 10.4, 16.4) });
    text(g, 'is still on its way.', CX, 1840, 68, { alpha: beat(t, 10.8, 16.4) });
    const end = span(t, 16.4, 17.2);
    text(g, 'It gets there in', CX, 1000, 76, { alpha: end });
    text(g, s.arrivesText, CX, 1130, 132, { italic: false, weight: 600, colour: GOLD, alpha: end });
    text(g, show.title, CX, 1790, 72, { alpha: end });
  } else {
    text(g, 'Its light left in ' + s.leftText + '.', CX, 1760, 68, { alpha: beat(t, 10.4, 13.6) });
    text(g, sinceWords(s), CX, 1760, 68, { alpha: beat(t, 13.5, 16.4) });
    const end = span(t, 16.4, 17.2);
    text(g, 'Tonight,', CX, 990, 120, { alpha: end });
    text(g, 'it reaches you.', CX, 1130, 120, { alpha: end });
    text(g, show.title, CX, 1780, 72, { alpha: end, colour: GOLD });
    small(g, `${fmtDate(p)} · ${p.city}`, CX, 1856, 40, { alpha: end });
  }
}
function couple(g, t, now) {
  const [a, b] = show.people, swap = span(t, 4.6, 5.8), dim = 1 - .7 * span(t, 8.4, 9.6);
  night(g);
  [[a, 1 - swap], [b, swap]].forEach(([p, al]) => sky(g, p, camera(p, { roll: (t - 6) * .012 }), { alpha: al * dim, reveal: p === a ? span(t, .1, 2.6) : 1, lines: .7 * span(t, 2.6, 3.6) * (1 - span(t, 8, 9)), moonlight: 1 - span(t, 8, 9), now }));
  [[a, beat(t, .5, 5.2), GOLD], [b, beat(t, 5.3, 8.8), ROSE]].forEach(([p, al, colour]) => {
    text(g, p.who || (p === a ? 'One night' : 'Another night'), CX, 1420, 96, { colour, alpha: al });
    text(g, fmtDate(p), CX, 1540, 80, { italic: false, weight: 600, alpha: al });
    small(g, p.city, CX, 1630, 46, { alpha: al });
  });
  const on = span(t, 9, 10), travel = ease(span(t, 10.4, 15.6)), end = span(t, 16, 17);
  [[a, { x: 270, y: 470 }, GOLD, '#ffd58a'], [b, { x: 810, y: 470 }, ROSE, '#ff9fc0']].forEach(([p, at, colour, beam], i) => {
    const s = p.star; if (!s || !on) return;
    beacon(g, at.x, at.y, beam, now + i * 500, on, .75);
    const part = s.future ? clamp((show.now - p.at) / YEAR / s.ly) : 1;
    if (s.future) journey(g, YOU, at, travel * part, beam, on); else journey(g, at, YOU, travel, beam, on);
    small(g, s.name.toUpperCase(), at.x, at.y - 200, 34, { colour, space: 3, alpha: on, max: 460 });
    text(g, p.who || (i ? 'Theirs' : 'Yours'), at.x, at.y + 215, 66, { colour, alpha: on, max: 440 });
    text(g, s.future ? `arrives ${s.arrivesText}` : `left in ${s.leftText}`, at.x, at.y + 290, 46, { alpha: on, max: 460 });
  });
  if (on) home(g, YOU.x, YOU.y, on, 'US');
  if (!a.star?.future) burst(g, YOU.x, YOU.y, span(t, 15.6, 17.2), '#ffe3ee');
  const future = a.star?.future && b.star?.future;
  veil(g, 1000, 200, span(t, 11, 11.6));
  text(g, future ? 'Our light is still travelling.' : 'Two lights, one meeting place.', CX, 1000, 76, { alpha: beat(t, 11, 16) });
  text(g, future ? 'Still on its way.' : 'Tonight, both reach us.', CX, 1000, 96, { alpha: end });
  text(g, show.title, CX, 1800, 84, { colour: GOLD, alpha: end });
}
function render(g, t, now) {
  if (!show) { night(g); return sky(g, ambient, camera(ambient, { roll: now / 90000 }), { now }); }
  (show.people.length > 1 ? couple : single)(g, t, now);
}

/* ---------- sound ---------- */
let audio = null, muted = false, cue = 0;
const LOUD = 3;
const SCALE = [293.66, 329.63, 392, 440, 493.88, 587.33, 659.25, 783.99, 880, 987.77, 1174.66];
function initAudio() {
  if (audio) return audio.ac.resume();
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  const ac = new AC(), out = ac.createGain(), tap = ac.createMediaStreamDestination?.();
  const squash = ac.createDynamicsCompressor();
  out.connect(squash); squash.connect(ac.destination); if (tap) squash.connect(tap);
  out.gain.value = muted ? 0 : LOUD;
  audio = { ac, out, tap };
}
function note(freq, gain = .12, long = 2.2, delay = 0) {
  if (!audio) return;
  const { ac, out } = audio, at = ac.currentTime + delay;
  [[1, 1], [2.01, .28], [3.02, .1]].forEach(([mult, amp]) => {
    const o = ac.createOscillator(), v = ac.createGain();
    o.frequency.value = freq * mult; v.gain.setValueAtTime(.0001, at); v.gain.exponentialRampToValueAtTime(gain * amp, at + .02); v.gain.exponentialRampToValueAtTime(.0001, at + long / mult);
    o.connect(v).connect(out); o.start(at); o.stop(at + long);
  });
}
// one rising note for every year the light has travelled
function score(show) {
  const cues = [], chord = (t, notes, g = .1, long = 4) => notes.forEach((f, i) => cues.push({ t: t + i * .09, f, g, long }));
  for (let t = .2; t < DURATION() - 2; t += 3.2) chord(t, [146.83, 220], .05, 5);
  [.8, 1.3, 1.9, 2.5].forEach((t, i) => cues.push({ t, f: SCALE[3 + i * 2], g: .07, long: 3 }));
  const s = show.people[0].star;
  chord(8.3, [293.66, 440, 587.33]);
  if (s) {
    const n = Math.round(clamp(s.future ? (show.now - show.people[0].at) / YEAR + 4 : s.ly, 6, 28));
    for (let i = 0; i < n; i++) cues.push({ t: 10.3 + ease((i + .5) / n) * 5.2, f: SCALE[Math.floor(i / n * SCALE.length)], g: .07, long: 1.4 });
  }
  chord(15.7, [293.66, 369.99, 440, 587.33, 880], .13, 4);
  return cues.sort((x, y) => x.t - y.t);
}

/* ---------- loop ---------- */
const still = matchMedia('(prefers-reduced-motion: reduce)');
function loop(now) {
  let t = show ? (now - started) / 1000 : 0;
  if (show) {
    t = clamp(t, 0, DURATION(show));
    while (cue < show.cues.length && show.cues[cue].t <= t) { const c = show.cues[cue++]; if (t - c.t < .5) note(c.f, c.g, c.long); }
  }
  render(ctx, t, now);
  requestAnimationFrame(loop);
}
function play(fromStart = true) {
  cue = 0; started = performance.now() - (fromStart ? 0 : DURATION(show) * 1000);
  if (!fromStart) cue = show.cues.length;
}

/* ---------- cities ---------- */
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const NAMES = CITIES.list.map(c => fold(c[0]));
const find = q => { const k = fold(q.split(',')[0].trim()), out = []; if (k.length < 2) return out; for (let i = 0; i < NAMES.length && out.length < 6; i++) if (NAMES[i].startsWith(k)) out.push(CITIES.list[i]); return out; };
const cityLabel = c => `${c[0]}, ${c[1]}`;
function combo(input) {
  const box = input.nextElementSibling; let hits = [], at = 0;
  const close = () => { box.textContent = ''; input.setAttribute('aria-expanded', 'false'); hits = []; };
  const pick = c => { input.value = cityLabel(c); input.city = c; close(); };
  const mark = () => [...box.children].forEach((b, i) => b.setAttribute('aria-selected', String(i === at)));
  input.addEventListener('input', () => {
    input.city = null; close(); hits = find(input.value); at = 0;
    for (const c of hits) { const b = document.createElement('button'); b.type = 'button'; b.role = 'option'; b.tabIndex = -1; b.textContent = cityLabel(c); b.addEventListener('pointerdown', e => e.preventDefault()); b.addEventListener('click', e => { e.preventDefault(); pick(c); }); box.append(b); }
    input.setAttribute('aria-expanded', String(!!hits.length)); mark();
  });
  input.addEventListener('keydown', e => {
    if (!hits.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); e.preventDefault(); }
    else if (e.key === 'Enter') { pick(hits[at]); e.preventDefault(); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => { if (!input.city && hits.length) pick(hits[at]); else close(); });
}
document.querySelectorAll('input[name=city]').forEach(combo);

/* ---------- form ---------- */
const form = $('#f');
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
form.querySelectorAll('input[type=date]').forEach(i => { i.max = today; });
$('#add').addEventListener('click', e => {
  const b = $('#b'), on = b.hidden;
  b.hidden = !on; b.disabled = !on; e.target.setAttribute('aria-expanded', String(on));
  e.target.textContent = on ? '− Remove the second sky' : '+ Add a second sky';
});
function read(set, label) {
  const get = n => set.querySelector(`[name=${n}]`), date = get('date').value, clock = get('time').value || '21:00', input = get('city');
  const c = input.city || find(input.value)[0];
  if (!date || date < '1900-01-01' || date > today) throw [get('date'), `Pick ${label} date between 1900 and today.`];
  if (!c) throw [input, `Choose ${label} city from the list.`];
  const [city, cc, lat, lon, z] = c, zone = CITIES.zones[z];
  const p = { city, cc, lat, lon, zone, clock, at: zonedTime(date, clock, zone), who: get('who').value.trim() };
  return p;
}
form.addEventListener('submit', async e => {
  e.preventDefault(); $('#err').textContent = '';
  let people;
  try { people = [read($('#a'), 'a'), ...($('#b').hidden ? [] : [read($('#b'), 'the second')])]; }
  catch (err) { if (!Array.isArray(err)) { console.error(err); $('#err').textContent = 'Something went wrong. Check the date and city.'; return; } $('#err').textContent = err[1]; err[0].focus(); return; }
  people.forEach((p, i) => { p.star = birthStar(p, Date.now(), i && !people[0].star?.future ? people[0].star?.name : null); });
  initAudio();
  await Promise.all([document.fonts.load('italic 60px TNSerif'), document.fonts.load('600 60px TNSerif'), document.fonts.load('30px TNSans')]).catch(() => {});
  const line = form.querySelector('[name=line]').value.trim(), [a, b] = people;
  const title = line || (b ? (a.who && b.who ? `${a.who} & ${b.who}` : 'Two skies, one') : a.who ? `${a.who}’s night` : 'The sky that night');
  show = { people, title, now: Date.now() };
  show.cues = score(show);
  document.body.classList.remove('form'); $('#panel').hidden = true; $('#bar').hidden = false; $('#share').hidden = true;
  scrollTo(0, 0); play(!still.matches);
});
$('#edit').addEventListener('click', () => { if (rec) return; show = null; document.body.classList.add('form'); $('#panel').hidden = false; $('#bar').hidden = true; say(''); });
$('#replay').addEventListener('click', () => { if (!rec) { initAudio(); play(); } });

/* ---------- save and share ---------- */
let rec = null, lastFile = null;
function keep(file) {
  lastFile = file;
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  $('#share').hidden = !navigator.canShare?.({ files: [file] });
}
const locked = on => ['#replay', '#poster', '#edit'].forEach(s => { $(s).disabled = on; });
$('#reel').addEventListener('click', () => {
  if (rec) { rec.cancelled = true; return rec.stop(); }
  const type = ['video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(x => window.MediaRecorder && MediaRecorder.isTypeSupported(x));
  if (!type || !cv.captureStream) return say('This browser cannot record. Tap Replay and use your screen recorder.', 6000);
  initAudio(); play();
  const stream = cv.captureStream(30); audio?.tap?.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  const parts = [], btn = $('#reel'), total = DURATION(show) + 2;
  rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 10e6 });
  let left = total; btn.textContent = `Stop · ${left}s`; locked(true); $('#share').hidden = true;
  const tick = setInterval(() => { left--; btn.textContent = `Stop · ${Math.max(0, left)}s`; if (left <= 0) rec?.stop(); }, 1000);
  rec.ondataavailable = e => parts.push(e.data);
  rec.onstop = () => {
    const cancelled = rec.cancelled; clearInterval(tick); rec = null; btn.textContent = 'Save reel'; locked(false);
    if (cancelled) return say('Recording cancelled.');
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
    keep(new File(parts, `that-night.${ext}`, { type: `video/${ext}` }));
    say(ext === 'mp4' ? 'Reel saved.' : 'Saved as WebM. Instagram may need MP4: use your screen recorder instead.', 6000);
  };
  rec.start(1000);
});
$('#poster').addEventListener('click', () => {
  const big = make(W * 2, H * 2), g = big.getContext('2d'); g.scale(2, 2);
  render(g, DURATION(show), 0);
  big.toBlob(b => { if (!b) return say('Could not make the poster on this device.'); keep(new File([b], 'that-night.png', { type: 'image/png' })); say('Poster saved.'); });
});
$('#share').addEventListener('click', () => navigator.share({ files: [lastFile] }).catch(() => {}));
addEventListener('visibilitychange', () => { if (document.hidden && rec) { rec.cancelled = true; rec.stop(); } });

// background: tonight's sky over your part of the world
(() => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, z = CITIES.zones.indexOf(zone), c = CITIES.list.find(x => x[4] === z);
  if (c) Object.assign(ambient, { lat: c[2], lon: c[3] });
  const d = new Date(); d.setHours(22, 0, 0, 0); ambient.at = d.getTime();
})();
requestAnimationFrame(loop);
