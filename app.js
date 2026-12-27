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
const PLANETS = [['Mercury', '#d9c7b0', 6], ['Venus', '#fff6cf', 11], ['Mars', '#ff8a5c', 9], ['Jupiter', '#ffe0b0', 10], ['Saturn', '#f3d98b', 8]];
function bodies(time, p, m) { // time = the date whose Moon and planets are wanted; m = how the sky is turned
  const t = Astronomy.MakeTime(new Date(time)), o = new Astronomy.Observer(p.lat, p.lon, 0);
  return [...PLANETS, ['Moon', '#fdfaf0', 24]].map(([name, c, r]) => {
    const e = Astronomy.Equator(name, t, o, false, true);
    return { name, c, r: name === 'Moon' ? r : clamp(8 - Astronomy.Illumination(name, t).mag * 2.6, 5, 16), ...project(m, vec(e.ra * 15, e.dec)) };
  });
}
const moonPhase = time => Astronomy.MoonPhase(Astronomy.MakeTime(new Date(time)));
const phaseName = a => {
  const q = Math.round(a / 90);
  if (Math.abs(a - q * 90) < 7) return ['New moon', 'First quarter', 'Full moon', 'Last quarter'][q % 4];
  return ['Waxing crescent', 'Waxing gibbous', 'Waning gibbous', 'Waning crescent'][Math.floor(a / 90)];
};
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
    const k = Math.abs(s.ly - years) + Math.max(0, s.mag - 2) * .06 + (/^(HIP|\d)/.test(s.name) ? .12 : 0) + (project(m, s.v).up ? 0 : .15);
    if (k < score) { score = k; best = s; }
  }
  if (Math.abs(best.ly - years) > 4) return null;
  const left = now - best.ly * YEAR, months = Math.round((left - p.at) / (YEAR / 12)), n = Math.abs(months);
  const howLong = n < 18 ? `${n} month${n === 1 ? '' : 's'}` : `${Math.round(n / 12)} years`;
  return { ...best, leftText: new Date(left).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), rel: n < 2 ? 'the very month of that night' : `${howLong} ${months < 0 ? 'before' : 'after'} that night` };
}

/* ---------- drawing ---------- */
function text(g, s, x, y, size, { font = 'TNSans', colour = INK, italic = false, weight = 400, space = 0, alpha = 1, max = 960, align = 'center' } = {}) {
  if (alpha <= 0) return;
  g.save(); g.globalAlpha *= alpha; g.fillStyle = colour; g.textAlign = align; g.textBaseline = 'middle';
  const set = z => { g.font = `${italic ? 'italic ' : ''}${weight} ${z}px ${font}, Georgia, serif`; g.letterSpacing = space + 'px'; };
  set(size);
  const w = g.measureText(s).width; if (w > max) set(size * max / w);
  g.shadowColor = '#000b'; g.shadowBlur = 14; g.fillText(s, x, y); g.restore();
}
function backdrop(g, now) {
  const rg = g.createRadialGradient(CX, CY, 100, CX, CY, 1300);
  rg.addColorStop(0, '#111a45'); rg.addColorStop(.55, '#090c24'); rg.addColorStop(1, '#04050f');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  g.fillStyle = '#dfe4ff';
  for (let i = 0; i < 190; i++) { g.globalAlpha = .16 + .16 * Math.sin(now / 900 + i * 2.1); const s = i % 11 ? 2 : 4; g.fillRect((i * 463.7) % W, (i * 977.3) % H, s, s); }
  g.globalAlpha = 1;
}
function star(g, x, y, s, now, colour, alpha = 1) {
  const tw = .85 + .15 * Math.sin(now / 420 + s.tw);
  g.globalAlpha = alpha * tw; g.fillStyle = colour || s.c;
  if (s.r < 2.6) g.fillRect(x - s.r / 2 - .5, y - s.r / 2 - .5, s.r + 1, s.r + 1);
  else {
    if (s.mag < 2.2) g.drawImage(glow(colour || s.c), x - s.r * 4, y - s.r * 4, s.r * 8, s.r * 8);
    g.beginPath(); g.arc(x, y, s.r * .72, 0, TAU); g.fill();
  }
}
function rim(g, cx, cy, r, colour, labels) {
  g.strokeStyle = colour; g.globalAlpha = .9; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke();
  g.globalAlpha = .35; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r + 16, 0, TAU); g.stroke();
  g.globalAlpha = .5;
  for (let i = 0; i < 120; i++) { const a = i / 120 * TAU, l = i % 10 ? 6 : 14; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r + 16), cy + Math.sin(a) * (r + 16)); g.lineTo(cx + Math.cos(a) * (r + 16 - l), cy + Math.sin(a) * (r + 16 - l)); g.stroke(); }
  g.globalAlpha = 1;
  if (labels) [['N', 0, -1], ['E', -1, 0], ['S', 0, 1], ['W', 1, 0]].forEach(([n, x, y]) => text(g, n, cx + x * (r + 42), cy + y * (r + 42), 26, { colour }));
}
// constellations that are up, in the order they light
function visibleLines(m) {
  return LINES.map(c => {
    const segs = c.segs.map(s => s.map(q => project(m, q.v))).filter(s => s.every(q => q.alt > 1));
    if (!segs.length) return null;
    const all = segs.flat(), u = all.reduce((a, q) => a + q.u, 0) / all.length, w = all.reduce((a, q) => a + q.w, 0) / all.length;
    return { name: c.name, segs, u, w, size: all.length, turn: (Math.atan2(u, -w) + TAU) % TAU };
  }).filter(Boolean).sort((a, b) => a.turn - b.turn);
}
let hd = false; // the poster is drawn fresh at full resolution
function paintSky(g, m, cx, cy, r, alpha, step) {
  const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  rg.addColorStop(0, '#0b1438'); rg.addColorStop(1, '#141c4a');
  g.fillStyle = rg; g.fillRect(cx - r, cy - r, r * 2, r * 2);
  g.save(); g.globalCompositeOperation = 'lighter';
  const haze = glow('#7385e0'), scale = r / R;
  for (let i = 0; i < MILKY.length; i += step) {
    const s = MILKY[i], q = project(m, s.v); if (!q.up) continue;
    const z = (15 + s.lv * 3.5) * scale; g.globalAlpha = alpha * step * (.026 + s.lv * .006); g.drawImage(haze, cx + q.u * r - z, cy + q.w * r - z, z * 2, z * 2);
  }
  for (const s of STARS) { if (s.mag < 2.2) continue; const q = project(m, s.v); if (q.up) star(g, cx + q.u * r, cy + q.w * r, scale < .8 ? { ...s, r: s.r * .7 } : s, 0, null, alpha); }
  g.restore();
}
const layers = new Map();
function skyLayer(p, r) { // a sky that is standing still is painted once and reused
  const key = `${p.at} ${p.lat} ${p.lon} ${r}`;
  if (!layers.has(key)) {
    if (layers.size > 4) layers.clear();
    const c = make(r * 2, r * 2);
    paintSky(c.getContext('2d'), horizon(p.at, p), r, r, r, 1, 1);
    layers.set(key, c);
  }
  return layers.get(key);
}
function disc(g, p, { cx = CX, cy = CY, r = R, offset = 0, lines = 1, names = 1, alpha = 1, now = 0, planets = true, era } = {}) {
  if (alpha <= 0) return;
  const time = p.at + offset, m = horizon(time, p), X = q => cx + q.u * r, Y = q => cy + q.w * r;
  g.save(); g.globalAlpha = alpha;
  g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip();
  if (offset === 0 && !hd) g.drawImage(skyLayer(p, r), cx - r, cy - r);
  else paintSky(g, m, cx, cy, r, alpha, hd ? 1 : 2);
  // the brightest stars stay live so they twinkle
  g.globalCompositeOperation = 'lighter';
  for (const s of STARS) { if (s.mag >= 2.2) break; const q = project(m, s.v); if (q.up) star(g, X(q), Y(q), r / R < .8 ? { ...s, r: s.r * .7 } : s, now, null, alpha); }
  const scale = r / R;
  g.globalCompositeOperation = 'source-over';
  if (lines > 0) {
    const list = visibleLines(m);
    g.lineCap = 'round'; g.strokeStyle = GOLD; g.lineWidth = 3 * scale + .4;
    list.forEach((c, i) => {
      const k = clamp(lines * (list.length + 5) - i, 0, 6) / 6; if (!k) return;
      g.globalAlpha = alpha * (.62 + .38 * (1 - k)); g.beginPath();
      for (const s of c.segs) {
        const n = (s.length - 1) * k;
        g.moveTo(X(s[0]), Y(s[0]));
        for (let j = 1; j < s.length && j - 1 < n; j++) { const f = Math.min(1, n - j + 1); g.lineTo(lerp(X(s[j - 1]), X(s[j]), f), lerp(Y(s[j - 1]), Y(s[j]), f)); }
      }
      g.stroke();
    });
    if (names > 0) {
      const used = [];
      [...list].sort((a, b) => b.size - a.size).forEach(c => {
        if (used.length >= 7 || Math.hypot(c.u, c.w) > .8 || used.some(o => Math.abs(o.u - c.u) < .34 && Math.abs(o.w - c.w) < .14)) return;
        used.push(c); text(g, c.name.toUpperCase(), cx + c.u * r, cy + c.w * r, 19 * scale, { colour: '#d9d3f0', space: 3, alpha: alpha * names * .85 });
      });
    }
  }
  const placed = [];
  if (planets) for (const b of bodies(era ?? time, p, m)) {
    if (!b.up) continue;
    const x = X(b), y = Y(b), z = b.r * scale;
    g.globalAlpha = alpha; g.globalCompositeOperation = 'lighter'; g.drawImage(glow(b.c), x - z * 4, y - z * 4, z * 8, z * 8); g.globalCompositeOperation = 'source-over';
    if (b.name === 'Moon') moonIcon(g, x, y, z, moonPhase(era ?? time), p.lat);
    else { g.fillStyle = b.c; g.beginPath(); g.arc(x, y, z, 0, TAU); g.fill(); }
    const pull = Math.min(1, r * .84 / (Math.hypot(x - cx, y - cy) || 1)), lx = cx + (x - cx) * pull;
    let ly = y + z + 20 * scale;
    while (placed.some(o => Math.abs(o.x - lx) < 110 * scale && Math.abs(o.y - ly) < 28 * scale)) ly -= 30 * scale + z * 2;
    placed.push({ x: lx, y: ly });
    text(g, b.name, lx, ly, 24 * scale, { colour: b.c, alpha });
  }
  g.restore();
  g.save(); g.globalAlpha = alpha; rim(g, cx, cy, r, GOLD, scale > .8); g.restore();
}
function moonIcon(g, x, y, r, angle, lat) {
  g.save(); g.translate(x, y); if (lat < 0) g.scale(-1, 1);
  g.fillStyle = '#2a2d4a'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
  const a = angle * Math.PI / 180, waxing = angle < 180;
  if (!waxing) g.scale(-1, 1);
  const k = Math.cos(a); // terminator half-width
  g.fillStyle = '#fdf8e6'; g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  g.fill(); g.restore();
}
// where the chosen star sits on a disc (on the rim, in its direction, if it was below the horizon)
function starSpot(p) {
  const q = project(horizon(p.at, p), p.star.v), d = Math.hypot(q.u, q.w) || 1, r = q.up ? d : 1;
  return { x: CX + q.u / d * r * R, y: CY + q.w / d * r * R, up: q.up };
}
function marker(g, x, y, colour, now, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = 'lighter';
  g.drawImage(glow(colour), x - 55, y - 55, 110, 110);
  g.strokeStyle = colour; g.lineWidth = 3;
  const pulse = (now / 900) % 1;
  g.beginPath(); g.arc(x, y, 24, 0, TAU); g.stroke();
  g.globalAlpha = alpha * (1 - pulse); g.beginPath(); g.arc(x, y, 24 + pulse * 46, 0, TAU); g.stroke();
  g.globalAlpha = alpha; g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill();
  g.restore();
}

/* ---------- both skies on one map ---------- */
// whole celestial sphere seen from above the north pole
const flat = s => { const r = (90 - s.dec) / 180 * R, a = s.ra * Math.PI / 180; return { x: CX + r * Math.sin(a), y: CY + r * Math.cos(a) }; };
let sharedCache = null;
function sharedSets(show) {
  if (sharedCache?.show === show) return sharedCache;
  const [a, b] = show.people.map(p => { const m = horizon(p.at, p); return { m, seen: s => project(m, s.v) }; });
  const items = STARS.filter(s => s.mag < 5.4).map(s => ({ s, a: a.seen(s), b: b.seen(s), end: flat(s) })).filter(i => i.a.up || i.b.up);
  return sharedCache = { show, items, ma: a.m, mb: b.m };
}
function shared(g, show, k, now) {
  if (k === 1 && !hd) {
    const c = show.merged ||= (() => { const m = make(W, H); hd = true; shared(m.getContext('2d'), show, 1, 0); hd = false; return m; })();
    return g.drawImage(c, 0, 0);
  }
  const { items, ma, mb } = sharedSets(show), ax = lerp(285, CX, k), bx = lerp(795, CX, k), sr = 240;
  g.save();
  g.globalAlpha = k; const rg = g.createRadialGradient(CX, CY, 0, CX, CY, R); rg.addColorStop(0, '#0b1438'); rg.addColorStop(1, '#141c4a');
  g.fillStyle = rg; g.beginPath(); g.arc(CX, CY, R, 0, TAU); g.fill();
  g.globalCompositeOperation = 'lighter';
  for (const s of MILKY) { const q = flat(s), z = 14 + s.lv * 4; if (Math.hypot(q.x - CX, q.y - CY) > R - z) continue; g.globalAlpha = k * (.028 + s.lv * .006); g.drawImage(glow('#7385e0'), q.x - z, q.y - z, z * 2, z * 2); }
  g.strokeStyle = GOLD; g.lineWidth = 1.6; g.globalCompositeOperation = 'source-over'; g.globalAlpha = .38 * span(k, .7, 1); g.beginPath();
  for (const c of LINES) for (const s of c.segs) {
    if (!(s.every(q => project(ma, q.v).up) || s.every(q => project(mb, q.v).up))) continue;
    s.forEach((q, i) => { const e = flat(q); i ? g.lineTo(e.x, e.y) : g.moveTo(e.x, e.y); });
  }
  g.stroke();
  g.globalCompositeOperation = 'lighter';
  for (const { s, a, b, end } of items) {
    const both = a.up && b.up;
    for (const [q, cx, colour] of [[a, ax, GOLD], [b, bx, ROSE]]) {
      if (!q.up) continue;
      star(g, lerp(cx + q.u * sr, end.x, k), lerp(CY + q.w * sr, end.y, k), { ...s, r: s.r }, now, k > .5 && both ? '#ffffff' : colour);
    }
  }
  g.restore();
  g.save(); g.globalAlpha = 1 - span(k, 0, .4); rim(g, ax, CY, sr, GOLD); rim(g, bx, CY, sr, ROSE); g.restore();
  g.save(); g.globalAlpha = span(k, .6, 1); rim(g, CX, CY, R, GOLD); g.restore();
}

/* ---------- the show ---------- */
let show = null, started = 0, ambient = { lat: 20.3, lon: 85.8, at: Date.now() };
const fmtDate = p => new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: p.zone });
const fmtPlace = p => `${p.clock} · ${p.city}, ${p.cc} · ${Math.abs(p.lat).toFixed(1)}°${p.lat < 0 ? 'S' : 'N'} ${Math.abs(p.lon).toFixed(1)}°${p.lon < 0 ? 'W' : 'E'}`;
const DURATION = s => s.people.length > 1 ? 19 : 17;
function header(g, title, alpha) {
  text(g, 'THAT NIGHT', CX, 130, 30, { colour: GOLD, space: 12, alpha });
  text(g, title, CX, 235, 88, { font: 'TNSerif', italic: true, alpha });
}
function years(g, p, k) {
  const now = new Date(show.now).getFullYear(), then = new Date(p.at).getFullYear();
  if (show.now - p.at < 2 * YEAR) return text(g, new Date(lerp(show.now, p.at, ease(k))).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: p.zone }), CX, 1490, 130, { font: 'TNSerif', weight: 600 });
  text(g, String(Math.round(lerp(now, then, ease(k)))), CX, 1490, 190, { font: 'TNSerif', weight: 600 });
}
function facts(g, p, alpha) {
  const a = moonPhase(p.at), up = bodies(p.at, p, horizon(p.at, p)).filter(b => b.up && b.name !== 'Moon').map(b => b.name);
  text(g, fmtDate(p), CX, 1420, 66, { font: 'TNSerif', weight: 600, alpha });
  text(g, fmtPlace(p), CX, 1486, 34, { colour: SOFT, space: 2, alpha });
  if (alpha <= 0) return;
  const line = `${phaseName(a)}, ${Math.round((1 - Math.cos(a * Math.PI / 180)) * 50)}% lit` + (up.length ? `   ·   ${up.join(', ')} up` : '');
  g.save(); g.font = '400 36px TNSans, sans-serif'; g.letterSpacing = '0px'; const w = Math.min(g.measureText(line).width, 900);
  g.globalAlpha = alpha; moonIcon(g, CX - w / 2 - 14, 1546, 21, a, p.lat); g.restore();
  text(g, line, CX + 22, 1546, 36, { alpha, max: 900 });
  if (p.at > Date.UTC(2003, 6, 27) && p.at < Date.UTC(2003, 8, 27) && up.includes('Mars')) text(g, 'That summer Mars came closer than it had in nearly 60,000 years.', CX, 1592, 30, { font: 'TNSerif', italic: true, colour: '#ffab85', alpha, max: 900 });
}
function starCard(g, p, alpha, y = 1630) {
  if (alpha <= 0) return;
  const s = p.star;
  g.save(); g.globalAlpha = alpha; g.fillStyle = '#e9c58314'; g.strokeStyle = '#e9c58366'; g.lineWidth = 2; g.beginPath(); g.roundRect(70, y, 940, 210, 30); g.fill(); g.stroke(); g.restore();
  if (!s) return text(g, 'The closest stars are still on their way.', CX, y + 105, 46, { font: 'TNSerif', italic: true, alpha });
  text(g, `✦  ${s.name.toUpperCase()}  ·  ${s.ly} LIGHT-YEARS`, CX, y + 46, 28, { colour: GOLD, space: 3, alpha, max: 880 });
  if (s.future) {
    text(g, 'The light from that night is still travelling.', CX, y + 108, 44, { font: 'TNSerif', italic: true, alpha, max: 880 });
    text(g, `It reaches this star in ${s.arrivesText}.`, CX, y + 162, 44, { font: 'TNSerif', italic: true, alpha, max: 880 });
  } else {
  text(g, `The light you see from it tonight left in ${s.leftText},`, CX, y + 108, 44, { font: 'TNSerif', italic: true, alpha, max: 880 });
  text(g, `${s.rel}.`, CX, y + 162, 44, { font: 'TNSerif', italic: true, alpha, max: 880 });
  }
  const note = !starSpot(p).up ? 'It was below your horizon that night.' : !s.future && s.mag > 4.5 ? 'Faint: look for it from a dark place.' : '';
  if (note) text(g, note, CX, y + 240, 30, { colour: SOFT, alpha });
}
function single(g, t, now) {
  const p = show.people[0], back = ease(span(t, 2, 7)), zoomIn = p.star ? ease(span(t, 11.6, 12.8)) * (1 - ease(span(t, 14.8, 16.2))) : 0;
  const offset = -(1 - back) * 3 * DAY, spot = p.star && starSpot(p);
  g.save();
  if (zoomIn) { const z = 1 + (spot.up ? 1.3 : .55) * zoomIn; g.translate(lerp(0, CX - spot.x, zoomIn) + spot.x, lerp(0, CY - spot.y, zoomIn) + spot.y); g.scale(z, z); g.translate(-spot.x, -spot.y); }
  disc(g, p, { offset, era: back < 1 ? lerp(show.now, p.at, back) : undefined, lines: span(t, 7, 11.4), names: span(t, 9.5, 11) * (1 - zoomIn), now });
  if (p.star && t > 11.6) marker(g, spot.x, spot.y, GOLD, now, span(t, 11.6, 12.2));
  g.restore();
  if (zoomIn) { // keep words readable over the zoomed sky
    g.save(); g.globalAlpha = zoomIn; const top = g.createLinearGradient(0, 0, 0, 460); top.addColorStop(.55, '#05061a'); top.addColorStop(1, '#05061a00'); g.fillStyle = top; g.fillRect(0, 0, W, 460);
    const bot = g.createLinearGradient(0, 1220, 0, 1500); bot.addColorStop(0, '#05061a00'); bot.addColorStop(.5, '#05061a'); g.fillStyle = bot; g.fillRect(0, 1220, W, 700); g.restore();
  }
  // opening hook
  const hook = 1 - span(t, 2, 2.6);
  if (hook) {
    g.save(); g.globalAlpha = hook * .72; g.fillStyle = '#04050f'; g.fillRect(0, 0, W, H); g.restore();
    const lines = !p.star ? ['Let’s go back to', 'that night.'] : p.star.future ? ['The light from', 'that night is still', 'travelling.'] : ['Somewhere up there,', `light that left in ${p.star.leftText.split(' ')[1]}`, 'is landing tonight.'];
    lines.forEach((l, i) => text(g, l, CX, 780 + i * 112, 92, { font: 'TNSerif', italic: true, alpha: hook * span(t, .1 + i * .35, .6 + i * .35) }));
  }
  header(g, show.title, span(t, 2.2, 3));
  if (t > 2.2 && t < 7.3) years(g, p, span(t, 2, 7));
  const info = span(t, 7.3, 8) * (1 - zoomIn);
  facts(g, p, info);
  starCard(g, p, p.star ? span(t, 12, 12.8) : info);
}
function couple(g, t, now) {
  const [a, b] = show.people, k = ease(span(t, 13, 16));
  const hook = 1 - span(t, 1.8, 2.4);
  if (t < 13) {
    const swap = span(t, 9, 9.8), back = ease(span(t, 2, 6)), jump = ease(span(t, 8.6, 10.6));
    if (swap < 1) disc(g, a, { offset: -(1 - back) * 3 * DAY + jump * DAY, era: back < 1 ? lerp(show.now, a.at, back) : undefined, lines: span(t, 6, 8.5) * (1 - span(t, 8.6, 9)), names: 1 - swap, alpha: 1 - swap, now });
    if (swap > 0) disc(g, b, { offset: -(1 - jump) * DAY, era: jump < 1 ? lerp(a.at, b.at, jump) : undefined, lines: span(t, 10.6, 12.6), names: span(t, 12, 12.6), alpha: swap, now });
  } else shared(g, show, k, now);
  if (hook) {
    g.save(); g.globalAlpha = hook * .72; g.fillStyle = '#04050f'; g.fillRect(0, 0, W, H); g.restore();
    ['Two nights.', 'One sky.'].forEach((l, i) => text(g, l, CX, 830 + i * 120, 104, { font: 'TNSerif', italic: true, alpha: hook * span(t, .1 + i * .5, .6 + i * .5) }));
  }
  header(g, show.title, span(t, 2, 2.8));
  if (t > 2 && t < 6.4) years(g, a, span(t, 2, 6));
  if (t >= 6.4 && t < 13) { const q = t < 9.4 ? a : b; facts(g, q, t < 9.4 ? 1 - span(t, 8.8, 9.3) : span(t, 9.8, 10.4) * (1 - span(t, 12.6, 13))); }
  if (t >= 13) {
    const link = ease(span(t, 16, 17.4)), spots = [a, b].map(q => q.star && flat(q.star));
    if (spots[0] && spots[1] && a.star.name !== b.star.name && link) {
      g.save(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.shadowColor = ROSE; g.shadowBlur = 24; g.beginPath(); g.moveTo(spots[0].x, spots[0].y); g.lineTo(lerp(spots[0].x, spots[1].x, link), lerp(spots[0].y, spots[1].y, link)); g.stroke(); g.restore();
    }
    spots.forEach((s, i) => { if (s) marker(g, s.x, s.y, i ? ROSE : GOLD, now + i * 450, span(t, 15.6, 16.2)); });
    const al = span(t, 15.8, 16.6);
    [a, b].forEach((q, i) => {
      const x = i ? 800 : 280, colour = i ? ROSE : GOLD, s = q.star, o = { alpha: al, max: 480 };
      text(g, q.who || (i ? 'Second sky' : 'First sky'), x, 1420, 58, { ...o, font: 'TNSerif', italic: true, colour });
      text(g, fmtDate(q), x, 1486, 34, o);
      text(g, `${q.city}, ${q.cc}`, x, 1532, 26, { ...o, colour: SOFT });
      if (s) {
        text(g, `✦ ${s.name}`, x, 1620, 32, { ...o, colour });
        text(g, `${s.ly} light-years away`, x, 1664, 26, { ...o, colour: SOFT });
        text(g, s.future ? `our light arrives ${s.arrivesText}` : `light that left in ${s.leftText}`, x, 1710, 34, { ...o, font: 'TNSerif', italic: true });
      }
    });
    text(g, 'white stars: the ones you both had overhead', CX, 1810, 26, { colour: SOFT, alpha: al });
  }
}
function render(g, t, now) {
  backdrop(g, now);
  if (!show) return disc(g, ambient, { cy: 1500, r: 620, lines: 1, names: 0, now, planets: false });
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
// every date has its own tune: one note per constellation, pitched by how high it stood
function score(s) {
  const cues = [], tune = (p, from, to) => {
    const list = visibleLines(horizon(p.at, p));
    list.forEach((c, i) => cues.push({ t: lerp(from, to, i / (list.length + 5)), f: SCALE[Math.round(clamp(1 - Math.hypot(c.u, c.w)) * (SCALE.length - 1))], g: .09 }));
  };
  const chord = (t, notes) => notes.forEach((f, i) => cues.push({ t: t + i * .09, f, g: .11, long: 4 }));
  chord(.15, [146.83, 220]);
  for (let t = .2; t < DURATION(s) - 2; t += 3.2) [146.83, 220, 293.66].forEach(f => cues.push({ t, f, g: .045, long: 5 }));
  if (s.people.length > 1) { tune(s.people[0], 6, 8.5); tune(s.people[1], 10.6, 12.6); chord(13, [196, 246.94, 293.66]); chord(16.1, [293.66, 369.99, 440, 587.33, 880]); }
  else { tune(s.people[0], 7, 11.4); chord(2.1, [196, 293.66]); if (s.people[0].star) chord(11.9, [293.66, 369.99, 440, 587.33, 880]); }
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
$('#sound').addEventListener('click', e => { muted = !muted; e.target.setAttribute('aria-pressed', String(!muted)); if (audio) audio.out.gain.value = muted ? 0 : LOUD; });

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
  hd = true; try { render(g, DURATION(show), 0); } finally { hd = false; }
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
