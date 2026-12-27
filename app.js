'use strict';
const $ = s => document.querySelector(s);
const cv = $('#stage'), ctx = cv.getContext('2d');
const W = 1080, H = 1920, CX = 540, TAU = Math.PI * 2, DAY = 864e5, YEAR = 365.25 * DAY, D2R = Math.PI / 180;
const GOLD = '#e9c583', INK = '#f3eee1', SOFT = '#b9b6c9';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const lerp = (a, b, k) => a + (b - a) * k;
const say = (t, ms = 3000) => { $('#status').textContent = t; clearTimeout(say.t); if (ms) say.t = setTimeout(() => { $('#status').textContent = ''; }, ms); };

/* ---------- catalogue ---------- */
const vec = (ra, dec) => { const a = ra * Math.PI / 180, d = dec * Math.PI / 180; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };
const tint = bv => bv < 0 ? '#b4caff' : bv < .5 ? '#eef2ff' : bv < 1 ? '#fff0d4' : '#ffcf9f';
const STARS = SKY.stars.map(([ra, dec, mag, bv, ly, name]) => ({ ra, dec, v: vec(ra, dec), mag, ly, name, c: tint(bv), bv }));
/* ---------- astronomy ---------- */
// horizon coordinates: x north, y west, z up. The disc is centred overhead, north up, east left.
function horizon(time, p) { return Astronomy.Rotation_EQJ_HOR(Astronomy.MakeTime(new Date(time)), new Astronomy.Observer(p.lat, p.lon, 0)).rot; }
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
function horizontal(m, v) { // -> [north, west, up]
  return [0, 1, 2].map(i => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]);
}
const when = t => new Date(t).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
// Only a star you could actually see from where you stand: above the far shore, closest in distance to the years gone by.
function birthStar(m, at, now) {
  const years = (now - at) / YEAR;
  if (years < 4.5 || years > 128) return null;
  let best = null, score = Infinity;
  for (const s of STARS) {
    if (!s.ly || /^HIP/.test(s.name) || s.mag > 5.6) continue;
    if (horizontal(m, s.v)[2] < .17) continue;
    const k = Math.abs(s.ly - years) + Math.max(0, s.mag - 3) * .15;
    if (k < score) { score = k; best = s; }
  }
  if (!best || Math.abs(best.ly - years) > 4) return null;
  return { ...best, left: when(now - best.ly * YEAR) };
}

/* ---------- that night ---------- */
const GAL = [[-.0548755604, -.8734370902, -.4838350155], [.4941094279, -.44482963, .7469822445], [-.867666149, -.1980763734, .4559837762]];
const PLANETS = [['Venus', [1, .96, .84]], ['Jupiter', [1, .9, .74]], ['Mars', [1, .52, .32]], ['Saturn', [1, .85, .55]], ['Mercury', [.9, .84, .76]]];
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
function nightAt(p) {
  const time = Astronomy.MakeTime(new Date(p.at)), obs = new Astronomy.Observer(p.lat, p.lon, 0), m = horizon(p.at, p);
  const body = name => { const e = Astronomy.Equator(name, time, obs, false, true); return horizontal(m, vec(e.ra * 15, e.dec)); };
  const sunAlt = Math.asin(body('Sun')[2]) / D2R;
  const points = [];
  for (const s of STARS) {
    const d = horizontal(m, s.v);
    if (d[2] < 0) continue;
    points.push(...d, ...rgb(s.c), clamp(34 - s.mag * 6.2, 3.2, 44));
  }
  // thousands of faint ones make it feel like a real sky; they sit along the Milky Way
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const [ra, dec, lv] of SKY.milky) for (let i = 0; i < 2; i++) {
    const d = horizontal(m, vec(ra + (rnd() - .5) * 6, dec + (rnd() - .5) * 6));
    if (d[2] > 0) points.push(...d, .82, .86, 1, 2.2 + rnd() * 2 + lv * .15);
  }
  const planets = [];
  for (const [name, colour] of PLANETS) {
    const d = body(name);
    if (d[2] < .03) continue;
    const size = clamp(30 - Astronomy.Illumination(name, time).mag * 9, 16, 58);
    points.push(...d, ...colour, size); planets.push({ name, d });
  }
  const col = [0, 1, 2].map(i => { const eq = [m[0][i], m[1][i], m[2][i]]; return GAL.map(r => r[0] * eq[0] + r[1] * eq[1] + r[2] * eq[2]); });
  const moon = body('Moon');
  Scene.load({ points: new Float32Array(points), moon, sun: body('Sun'), gal: new Float32Array(col.flat()), dusk: clamp((sunAlt + 12) / 18) });
  return { m, moon, planets, core: horizontal(m, vec(266.4, -29)), phase: moonPhase(p.at) };
}

/* ---------- looking ---------- */
const azOf = d => Math.atan2(-d[1], d[0]), altOf = d => Math.asin(clamp(d[2], -1, 1));
function camera(az, alt, fov) {
  const ca = Math.cos(az), sa = Math.sin(az), c = Math.cos(alt), s = Math.sin(alt);
  return { az, alt, fov, fwd: [c * ca, -c * sa, s], rgt: [-sa, -ca, 0], up: [-s * ca, s * sa, c] };
}
function onScreen(cam, d) {
  const dot = v => v[0] * d[0] + v[1] * d[1] + v[2] * d[2], z = dot(cam.fwd);
  if (z < .2) return null;
  const F = H / 2 / Math.tan(cam.fov / 2);
  return { x: CX + dot(cam.rgt) / z * F, y: H / 2 - dot(cam.up) / z * F };
}

/* ---------- constellations ---------- */
const LINES = SKY.lines.map(([name, segs]) => ({ name, segs: segs.map(s => s.map(([ra, dec]) => vec(ra, dec))) }));
let showLines = false;
function constellations(cam, m, labelFrom, labelTo) {
  const seen = [];
  ctx.save(); ctx.strokeStyle = '#a9c0ff'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.globalAlpha = .55;
  ctx.beginPath();
  for (const c of LINES) {
    let x = 0, y = 0, n = 0;
    for (const seg of c.segs) {
      let prev = null;
      for (const v of seg) {
        const d = horizontal(m, v), at = d[2] > .06 ? onScreen(cam, d) : null; // hidden behind the far shore
        if (at && prev) {
          const dx = at.x - prev.x, dy = at.y - prev.y, len = Math.hypot(dx, dy) || 1, gap = Math.min(11, len / 3);
          ctx.moveTo(prev.x + dx / len * gap, prev.y + dy / len * gap); ctx.lineTo(at.x - dx / len * gap, at.y - dy / len * gap); // leave the stars clear
        }
        if (at) { x += at.x; y += at.y; n++; }
        prev = at;
      }
    }
    if (n > 3) seen.push({ name: c.name, x: x / n, y: y / n, n });
  }
  ctx.stroke(); ctx.restore();
  const used = [];
  for (const c of seen.sort((a, b) => b.n - a.n)) {
    if (used.length >= 6) break;
    if (c.x < 230 || c.x > W - 230 || c.y < labelFrom || c.y > labelTo || used.some(u => Math.abs(u.x - c.x) < 280 && Math.abs(u.y - c.y) < 90)) continue;
    used.push(c); text(c.name.toUpperCase(), c.y, 28, { font: 'TNSans', italic: false, x: c.x, colour: '#c3d2ff', alpha: .9, max: 270, space: 4 });
  }
}

/* ---------- words and people ---------- */
// your star is faint to the eye, so it is made to shine while we point at it
function shine(at, alpha, now) {
  if (!at || alpha <= 0) return;
  const k = 1 + .1 * Math.sin(now / 300);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, 120 * k);
  g.addColorStop(0, '#ffffff'); g.addColorStop(.07, '#dfe8ff'); g.addColorStop(.25, '#7f9be055'); g.addColorStop(1, '#7f9be000');
  ctx.fillStyle = g; ctx.fillRect(at.x - 130, at.y - 130, 260, 260);
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const len = 150 * k, l = ctx.createLinearGradient(at.x - dx * len, at.y - dy * len, at.x + dx * len, at.y + dy * len);
    l.addColorStop(0, '#fff0'); l.addColorStop(.5, '#fff'); l.addColorStop(1, '#fff0'); ctx.strokeStyle = l; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(at.x - dx * len, at.y - dy * len); ctx.lineTo(at.x + dx * len, at.y + dy * len); ctx.stroke();
  }
  ctx.restore();
}
function text(s, y, size, { font = 'TNSerif', colour = INK, italic = true, weight = 400, alpha = 1, max = 940, x = CX, space = 0 } = {}) {
  if (alpha <= 0 || !s) return;
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = colour; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const set = z => { ctx.font = `${italic ? 'italic ' : ''}${weight} ${z}px ${font}, Georgia, serif`; ctx.letterSpacing = space + 'px'; };
  set(size);
  const w = ctx.measureText(s).width; if (w > max) set(size * max / w);
  ctx.shadowColor = '#000'; ctx.shadowBlur = 28; ctx.fillText(s, x, y); ctx.fillText(s, x, y); ctx.restore();
}
const beat = (t, a, b) => span(t, a, a + .6) * (1 - span(t, b - .5, b));
function ring(at, label, alpha) {
  if (!at || alpha <= 0) return;
  ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = GOLD; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(at.x, at.y, 52, 0, TAU); ctx.stroke(); ctx.restore();
  text(label, at.y - 100, 46, { font: 'TNSans', italic: false, x: clamp(at.x, 200, W - 200), colour: GOLD, alpha, max: 620, space: 2 });
}
// a small figure on the shore, seen from behind, head tipped back
function person(x, y, k, hair) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  const shape = new Path2D();
  shape.moveTo(-26, 0); shape.bezierCurveTo(-24, -46, -20, -76, -24, -92); shape.bezierCurveTo(-40, -100, -40, -150, -32, -178);
  shape.bezierCurveTo(-26, -198, -14, -204, -9, -207); shape.lineTo(-9, -218); shape.lineTo(9, -218); shape.lineTo(9, -207);
  shape.bezierCurveTo(14, -204, 26, -198, 32, -178); shape.bezierCurveTo(40, -150, 40, -100, 24, -92);
  shape.bezierCurveTo(20, -76, 24, -46, 26, 0); shape.lineTo(9, 0); shape.lineTo(3, -74); shape.lineTo(-3, -74); shape.lineTo(-9, 0); shape.closePath();
  shape.moveTo(21, -236); shape.ellipse(0, -236, 21, 23, 0, 0, TAU);
  ctx.shadowColor = '#7f9bd6'; ctx.shadowBlur = 10; ctx.shadowOffsetY = -2;
  ctx.fillStyle = '#02040a'; ctx.fill(shape);
  if (hair) { // long hair, painted on top
    const h = new Path2D(); h.moveTo(-21, -240); h.bezierCurveTo(-34, -205, -34, -175, -30, -156); h.bezierCurveTo(-10, -170, 10, -170, 30, -156); h.bezierCurveTo(34, -175, 34, -205, 21, -240); h.bezierCurveTo(12, -266, -12, -266, -21, -240);
    ctx.shadowColor = 'transparent'; ctx.fill(h);
  }
  ctx.restore();
}
function people(cam, azHome) {
  const foot = 25.2 * D2R, d = [Math.cos(foot) * Math.cos(azHome), -Math.cos(foot) * Math.sin(azHome), -Math.sin(foot)];
  const at = onScreen(cam, d); if (!at) return;
  const k = 1.25 * Math.tan(40 * D2R) / Math.tan(cam.fov / 2);
  if (show.two) { person(at.x - 46 * k, at.y, k, false); person(at.x + 46 * k, at.y, k * .93, true); }
  else person(at.x, at.y, k, false);
}

/* ---------- the film ---------- */
let show = null, started = 0, free = null; // free = the direction you are looking once the film ends
const fmtDate = p => new Date(p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: p.zone });
const DURATION = () => show.stops.at(-1).t;
function plan(p, n) {
  const home = n.core[2] > .02 ? azOf(n.core) : n.moon[2] > 0 ? azOf(n.moon) : Math.PI;
  const look = d => ({ az: azOf(d), alt: clamp(altOf(d), 6 * D2R, 72 * D2R) });
  const stops = [{ t: 0, az: home, alt: 1 * D2R, fov: 78 }, { t: 3.2, az: home, alt: 1 * D2R, fov: 76 }, { t: 6.8, az: home + .25, alt: 40 * D2R, fov: 80 }];
  const beats = [];
  let t = 6.8;
  const visit = (d, words, sub, label, hold = 3) => {
    const to = look(d);
    stops.push({ t: t + 1.6, ...to, fov: 58 }, { t: t + 1.6 + hold, ...to, fov: 52 });
    beats.push({ from: t + 1.2, to: t + 1.6 + hold, d, words, sub, label });
    t += 1.6 + hold;
  };
  const mars = n.planets.find(x => x.name === 'Mars'), bright = mars || n.planets.find(x => x.name !== 'Mercury');
  if (n.moon[2] > .05) visit(n.moon, 'This moon was up.', `${Math.round((1 - Math.cos(n.phase * D2R)) * 50)}% lit, exactly like this`, '', 2.2);
  const summer2003 = p.at > Date.UTC(2003, 6, 27) && p.at < Date.UTC(2003, 8, 27);
  if (summer2003 && mars) visit(mars.d, 'Mars came closer that summer', 'than in nearly 60,000 years.', 'Mars');
  else if (bright) visit(bright.d, `${bright.name} was watching too.`, '', bright.name, 2.2);
  if (p.star) visit(horizontal(n.m, p.star.v), `This star’s light left in ${p.star.left}.`, 'It is only reaching you now.', p.star.name, 3.6);
  if (p.star) beats.at(-1).isStar = true;
  stops.push({ t: t + 2.2, az: home, alt: 9 * D2R, fov: 80 }, { t: t + 5.2, az: home, alt: 11 * D2R, fov: 78 });
  return { home, stops, beats, end: t + 1.6 };
}
function filmCamera(t) {
  const s = show.stops; let i = 0;
  while (i < s.length - 2 && t > s[i + 1].t) i++;
  const a = s[i], b = s[i + 1], k = ease(span(t, a.t, b.t));
  const turn = Math.atan2(Math.sin(b.az - a.az), Math.cos(b.az - a.az));
  return camera(a.az + turn * k + Math.sin(t * .35) * .012, lerp(a.alt, b.alt, k), lerp(a.fov, b.fov, k) * D2R);
}
let last = 0, slow = 0; // if this phone cannot keep up, draw the sky with fewer pixels
function pace(now) {
  const gap = now - last; last = now;
  if (!show || rec || Scene.canvas.width <= 450 || gap > 500) return;
  slow = slow * .96 + gap * .04;
  if (slow > 34) { Scene.canvas.width = Math.round(Scene.canvas.width * .8); Scene.canvas.height = Math.round(Scene.canvas.height * .8); slow = 0; }
}
function render(t, now) {
  if (!show) {
    Scene.draw(camera(ambient.az + now / 90000, 16 * D2R, 80 * D2R), now / 1000);
    return ctx.drawImage(Scene.canvas, 0, 0, W, H);
  }
  const cam = free ? camera(free.az, free.alt, free.fov) : filmCamera(t), p = show.p, n = show.night;
  Scene.draw(cam, now / 1000);
  ctx.drawImage(Scene.canvas, 0, 0, W, H);
  if (showLines) constellations(cam, n.m, free ? 160 : 860, free ? 1600 : 1380);
  people(cam, show.home);
  if (free) { // looking around on your own: name what is in view
    for (const b of n.planets) { const at = onScreen(cam, b.d); if (at) text(b.name, at.y - 52, 38, { font: 'TNSans', italic: false, x: at.x, colour: '#e8e4f5' }); }
    if (p.star) { const at = onScreen(cam, horizontal(n.m, p.star.v)); shine(at, .9, now); ring(at, p.star.name, 1); }
    return;
  }
  const hook = beat(t, .2, 4.6);
  text('POV: it’s', 380, 68, { alpha: hook });
  text(fmtDate(p), 500, 122, { italic: false, weight: 600, alpha: hook });
  text(`${p.clock} · ${p.city}`, 615, 50, { font: 'TNSans', italic: false, alpha: hook });
  text(show.two ? 'Look up, you two.' : 'Look up.', 740, 80, { alpha: beat(t, 2.4, 4.8) });
  text('This is the sky you had.', 330, 76, { alpha: beat(t, 5.4, 7.8) });
  for (const b of show.beats) {
    const al = beat(t, b.from, b.to + .2);
    if (b.isStar) shine(onScreen(cam, b.d), al, now);
    if (b.label) ring(onScreen(cam, b.d), b.label, al);
    text(b.words, 1500, 66, { alpha: al });
    text(b.sub, 1590, 58, { alpha: al, colour: GOLD });
  }
  const end = span(t, show.end, show.end + .8);
  text(show.title, 360, 100, { alpha: end });
  text(`${fmtDate(p)} · ${p.city}`, 470, 46, { font: 'TNSans', italic: false, alpha: end });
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
// a quiet bed, and a chime each time the view arrives somewhere
function score(show) {
  const cues = [], chord = (t, notes, g = .08, long = 4) => notes.forEach((f, i) => cues.push({ t: t + i * .12, f, g, long }));
  for (let t = .1; t < DURATION() - 2; t += 3) chord(t, [146.83, 220, 293.66], .045, 5);
  chord(.8, [587.33, 880]);
  chord(4.2, [SCALE[3], SCALE[5], SCALE[7], SCALE[8], SCALE[10]], .07, 3);
  show.beats.forEach(b => chord(b.from + .3, [440, 587.33, 739.99]));
  chord(show.end, [293.66, 369.99, 440, 587.33, 880], .11);
  return cues.sort((x, y) => x.t - y.t);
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

/* ---------- loop ---------- */
const still = matchMedia('(prefers-reduced-motion: reduce)');
let ambient = { az: Math.PI };
function loop(now) {
  let t = 0;
  if (show) {
    t = clamp((now - started) / 1000, 0, DURATION());
    while (cue < show.cues.length && show.cues[cue].t <= t) { const c = show.cues[cue++]; if (t - c.t < .5 && !free) note(c.f, c.g, c.long); }
    if (t >= DURATION() && !free && !rec) look();
  }
  pace(now); render(t, now);
  requestAnimationFrame(loop);
}
function play() { cue = 0; free = null; stopTilt(); started = performance.now(); mode(); }

/* ---------- looking around yourself ---------- */
function look(from) {
  const s = show.stops.at(-1);
  free = from || { az: s.az, alt: s.alt, fov: 80 * D2R };
  mode();
  say('Drag to look around', 2600);
}
let drag = null;
cv.addEventListener('pointerdown', e => {
  if (!show || rec) return;
  if (!free) { const c = filmCamera(clamp((performance.now() - started) / 1000, 0, DURATION())); look({ az: c.az, alt: c.alt, fov: c.fov }); }
  drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (!drag || !free) return;
  const k = free.fov / cv.getBoundingClientRect().height;
  stopTilt();
  free.az -= (e.clientX - drag.x) * k; free.alt = clamp(free.alt + (e.clientY - drag.y) * k, -20 * D2R, 88 * D2R);
  drag = { x: e.clientX, y: e.clientY };
});
['pointerup', 'pointercancel'].forEach(n => cv.addEventListener(n, () => { drag = null; }));
let tilting = false, offset = null;
function onTilt(e) {
  if (!free || e.alpha === null || e.beta === null) return;
  const a = e.alpha * D2R, b = e.beta * D2R, g = e.gamma * D2R;
  // where the back of the phone points: east, north, up
  const east = -(Math.cos(a) * Math.sin(g) + Math.cos(g) * Math.sin(a) * Math.sin(b));
  const north = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.cos(g) * Math.sin(b));
  const az = Math.atan2(east, north), alt = Math.asin(clamp(-Math.cos(b) * Math.cos(g), -1, 1));
  const iosNorth = e.webkitCompassHeading;
  if (offset === null) offset = e.absolute || iosNorth !== undefined ? (iosNorth !== undefined ? iosNorth * D2R - az : 0) : free.az - az;
  free.az = az + offset; free.alt = clamp(alt, -20 * D2R, 88 * D2R);
  tilting = true;
}
const tiltEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
function stopTilt() { removeEventListener(tiltEvent, onTilt); offset = null; tilting = false; $('#tilt').setAttribute('aria-pressed', 'false'); }
$('#tilt').addEventListener('click', async () => {
  if ($('#tilt').getAttribute('aria-pressed') === 'true') return stopTilt();
  try { if (window.DeviceOrientationEvent?.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') throw 0; }
  catch { return say('Motion access was not allowed. Drag to look around.'); }
  if (!free) look();
  addEventListener(tiltEvent, onTilt); $('#tilt').setAttribute('aria-pressed', 'true');
  say('Hold your phone up and turn around', 3500);
  setTimeout(() => { if (!tilting && $('#tilt').getAttribute('aria-pressed') === 'true') { stopTilt(); say('No motion sensor here. Drag to look around.'); } }, 1500);
});

/* ---------- form ---------- */
const form = $('#f');
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
form.querySelector('[name=date]').max = today;
function read() {
  const get = n => form.querySelector(`[name=${n}]`), date = get('date').value, clock = get('time').value || '21:00', input = get('city');
  const c = input.city || find(input.value)[0];
  if (!date || date < '1900-01-01' || date > today) throw [get('date'), 'Pick a date between 1900 and today.'];
  if (!c) throw [input, 'Choose a city from the list.'];
  const [city, cc, lat, lon, z] = c, zone = CITIES.zones[z];
  return { city, cc, lat, lon, zone, clock, at: zonedTime(date, clock, zone), who: get('who').value.trim(), with: get('with').value.trim() };
}
form.addEventListener('submit', async e => {
  e.preventDefault(); $('#err').textContent = '';
  const btn = form.querySelector('.main'); btn.disabled = true; btn.textContent = 'Going there…';
  try { await enter(); }
  catch (err) { console.error(err); $('#err').textContent = `Could not open the sky: ${String(err.message || err).slice(0, 140)}`; }
  finally { btn.disabled = false; btn.textContent = 'Take me there'; }
});
async function enter() {
  let p;
  try { p = read(); }
  catch (err) { if (!Array.isArray(err)) throw err; $('#err').textContent = err[1]; err[0].focus(); return; }
  try { initAudio(); } catch (err) { console.warn(err); audio = null; } // sound is optional
  // never let a slow font hold the door shut
  await Promise.race([Promise.all(['italic 60px TNSerif', '600 60px TNSerif', '30px TNSans'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 1500))]).catch(() => {});
  p.star = birthStar(horizon(p.at, p), p.at, Date.now());
  const night = nightAt(p);
  const line = form.querySelector('[name=line]').value.trim();
  const title = line || (p.who && p.with ? `${p.who} & ${p.with}` : p.who ? `${p.who}’s night` : 'That night');
  show = { p, night, title, two: !!p.with, ...plan(p, night) };
  show.cues = score(show);
  document.body.classList.remove('form'); $('#panel').hidden = true; $('#share').hidden = true;
  scrollTo(0, 0); play();
  if (still.matches) look();
}
function mode() { // which buttons suit this moment
  $('#bar').hidden = !show; $('#lines').hidden = !show;
  $('#tilt').hidden = !show || !free || !('DeviceOrientationEvent' in window) || !matchMedia('(pointer: coarse)').matches;
  $('#replay').textContent = free ? 'Replay' : 'Restart';
}
$('#lines').addEventListener('click', e => { showLines = !showLines; e.target.setAttribute('aria-pressed', String(showLines)); });
$('#edit').addEventListener('click', () => { if (rec) return; stopTilt(); show = null; free = null; document.body.classList.add('form'); $('#panel').hidden = false; $('#bar').hidden = true; $('#lines').hidden = true; say(''); });
$('#replay').addEventListener('click', () => { if (!rec) { initAudio(); play(); } });

/* ---------- save and share ---------- */
let rec = null, lastFile = null;
function keep(file) {
  lastFile = file;
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  $('#share').hidden = !navigator.canShare?.({ files: [file] });
}
const locked = on => ['#replay', '#photo', '#edit', '#tilt'].forEach(s => { $(s).disabled = on; });
$('#reel').addEventListener('click', () => {
  if (rec) { rec.cancelled = true; return rec.stop(); }
  const type = ['video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(x => window.MediaRecorder && MediaRecorder.isTypeSupported(x));
  if (!type || !cv.captureStream) return say('This browser cannot record. Tap Restart and use your screen recorder.', 6000);
  initAudio(); play();
  const stream = cv.captureStream(30); audio?.tap?.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  const parts = [], btn = $('#reel');
  rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6 });
  let left = Math.ceil(DURATION()) + 1; btn.textContent = `Stop · ${left}s`; locked(true); $('#share').hidden = true; say('Recording. Keep this screen open.', 3000);
  const tick = setInterval(() => { left--; btn.textContent = `Stop · ${Math.max(0, left)}s`; if (left <= 0) rec?.stop(); }, 1000);
  rec.ondataavailable = e => parts.push(e.data);
  rec.onstop = () => {
    const cancelled = rec.cancelled; clearInterval(tick); rec = null; btn.textContent = 'Save video'; locked(false);
    if (cancelled) return say('Recording cancelled.');
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
    keep(new File(parts, `that-night.${ext}`, { type: `video/${ext}` }));
    say(ext === 'mp4' ? 'Video saved.' : 'Saved as WebM. Instagram may need MP4: use your screen recorder instead.', 6000);
  };
  rec.start(1000);
});
$('#photo').addEventListener('click', () => {
  render(clamp((performance.now() - started) / 1000, 0, DURATION()), performance.now());
  cv.toBlob(b => { if (!b) return say('Could not save the photo on this device.'); keep(new File([b], 'that-night.png', { type: 'image/png' })); say('Photo saved.'); });
});
$('#share').addEventListener('click', () => navigator.share({ files: [lastFile] }).catch(() => {}));
addEventListener('visibilitychange', () => { if (document.hidden && rec) { rec.cancelled = true; rec.stop(); } });

if (!Scene) { form.querySelector('.main').disabled = true; $('#err').textContent = `This phone could not draw the sky. ${window.sceneError || 'WebGL is not available.'}`; }
else { // behind the form: tonight, from your part of the world
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, z = CITIES.zones.indexOf(zone), c = CITIES.list.find(x => x[4] === z);
  const d = new Date(); d.setHours(22, 0, 0, 0);
  const n = nightAt({ lat: c ? c[2] : 20.3, lon: c ? c[3] : 85.8, at: d.getTime() });
  if (n.core[2] > 0) ambient.az = azOf(n.core);
  requestAnimationFrame(loop);
}
