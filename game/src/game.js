// Lantern Skies — Mail Run
// An original dawn-archipelago flight game: thread lantern rings, drop mail
// sacks on island docks, and land back on the home strip. Chase and cockpit
// views over a projected sea-and-islands world; every sound is synthesized.
'use strict';

const $ = (id) => document.getElementById(id);
const canvas = $('sky');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';

function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
let rngState = hashSeed(params.get('seed') || 'lantern-skies');
function rnd() {
  rngState ^= rngState << 13; rngState ^= rngState >>> 17; rngState ^= rngState << 5;
  return ((rngState >>> 0) % 100000) / 100000;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
const DEG = 180 / Math.PI;

// ---------------------------------------------------------------- world ----
// Coordinates are kilometres: x east, y north. Home strip sits at the origin.
const ISLANDS = [
  { name: 'Home Isle',   x: 0,    y: 0,    r: 1.15, h: 0.30, tone: 0, home: true },
  { name: 'Gullrock',    x: 2.6,  y: 3.4,  r: 0.95, h: 0.52, tone: 1, dock: true },
  { name: 'Pine Cay',    x: -3.4, y: 4.6,  r: 1.25, h: 0.66, tone: 2, dock: true },
  { name: 'Lantern Pt',  x: 4.8,  y: 7.2,  r: 0.80, h: 0.44, tone: 3, light: true },
  { name: 'Mistral',     x: -1.2, y: 8.6,  r: 1.45, h: 0.85, tone: 1, dock: true },
  { name: 'Coral Shelf', x: 6.4,  y: 2.2,  r: 0.70, h: 0.20, tone: 4 },
  { name: 'Widow Peak',  x: -6.2, y: 1.4,  r: 1.05, h: 0.95, tone: 2 },
  { name: 'Saltmarsh',   x: 1.8,  y: -3.8, r: 1.30, h: 0.26, tone: 3, dock: true },
  { name: 'Ember Isle',  x: -4.6, y: -3.2, r: 0.90, h: 0.58, tone: 0 },
  { name: 'Far Beacon',  x: 0.6,  y: 12.4, r: 0.85, h: 0.48, tone: 4, light: true, dock: true },
  { name: 'Tern Rocks',  x: 8.2,  y: 9.6,  r: 0.65, h: 0.38, tone: 1 },
  { name: 'Low Sorrow',  x: -8.4, y: 8.8,  r: 1.10, h: 0.40, tone: 3 },
];
const TONES = [
  ['#3f7d4e', '#2c5c39', '#e8d9a0'],
  ['#4c8a52', '#35663d', '#efdfae'],
  ['#35705c', '#265244', '#e2d29b'],
  ['#6b9455', '#4c6e3e', '#f0e2b2'],
  ['#5d9b7a', '#41755a', '#f4e7ba'],
];

// Three sorties: rings (x, y, altitude ft), then a dock drop, then home.
const SORTIES = [
  {
    title: 'First light to Gullrock',
    brief: 'Thread 3 lantern rings, drop the mail at Gullrock dock, land home.',
    rings: [[0.9, 1.6, 820], [1.9, 2.7, 980], [2.6, 3.9, 760]],
    dock: 'Gullrock', wind: 4, birds: 1, storms: 0, fuel: 82,
  },
  {
    title: 'Pines and a crosswind',
    brief: 'Four rings west to Pine Cay. Mind the gulls — and the fuel.',
    rings: [[-1.1, 1.8, 900], [-2.4, 3.2, 1150], [-3.6, 4.1, 820], [-3.1, 5.6, 1040]],
    dock: 'Pine Cay', wind: 9, birds: 2, storms: 1, fuel: 78,
  },
  {
    title: 'The far beacon run',
    brief: 'Five rings to Far Beacon through storm light. Bring her home.',
    rings: [[1.4, 2.4, 980], [3.4, 5.2, 1240], [4.8, 7.6, 900], [2.6, 10.2, 1180], [0.7, 11.6, 840]],
    dock: 'Far Beacon', wind: 13, birds: 3, storms: 2, fuel: 86,
  },
];
const DIFF = {
  calm:   { label: 'Calm morning', windMul: 0.45, fuelMul: 0.8,  scoreMul: 1 },
  breeze: { label: 'Sea breeze',   windMul: 1.0,  fuelMul: 1.0,  scoreMul: 1.25 },
  gale:   { label: 'Gale run',     windMul: 1.7,  fuelMul: 1.2,  scoreMul: 1.6 },
};

// ---------------------------------------------------------------- state ----
const G = {
  screen: 'title', // title | flying | paused | done
  diff: 'breeze',
  sortie: 0, score: 0, time: 0, ringsGot: 0, landings: [],
  plane: null, targets: [], targetIdx: 0,
  birds: [], storms: [], sacks: [], particles: [], clouds: [],
  toastUntil: 0, shake: 0, view: 'chase', muted: false,
  message: '', best: Number(localStorage.getItem('lantern-skies-best') || 0),
};
const keys = new Set();
const mouse = { x: 0, y: 0, active: false };

function freshPlane() {
  return {
    x: 0, y: -1.5, alt: 820, heading: 0.35, speed: 96,
    pitch: 0.02, roll: 0, throttle: 0.55, fuel: 82, hull: 100,
    vspeed: 0, prop: 0, stall: false, onGround: false,
  };
}
function makeClouds() {
  G.clouds = [];
  for (let i = 0; i < 46; i++) {
    G.clouds.push({ x: (rnd() - 0.5) * 26, y: rnd() * 24 - 6, alt: 1500 + rnd() * 1600, s: 0.7 + rnd() * 1.5, drift: 0.5 + rnd() });
  }
}
function startSortie(n, keepScore) {
  const s = SORTIES[n];
  G.sortie = n;
  if (!keepScore) { G.score = 0; G.time = 0; G.ringsGot = 0; G.landings = []; }
  G.plane = freshPlane();
  G.plane.fuel = s.fuel;
  G.targets = s.rings.map(([x, y, alt], i) => ({ kind: 'ring', x, y, alt, label: `Ring ${i + 1}`, done: false }));
  const dock = ISLANDS.find((i) => i.name === s.dock);
  G.targets.push({ kind: 'dock', x: dock.x, y: dock.y, alt: 420, label: `${s.dock} dock — fly low to drop`, done: false });
  G.targets.push({ kind: 'land', x: 0, y: 0, alt: 0, label: 'Home strip', done: false });
  G.targetIdx = 0;
  G.birds = [];
  for (let i = 0; i < s.birds; i++) {
    G.birds.push({ x: (rnd() - 0.5) * 8, y: 2 + rnd() * 7, alt: 700 + rnd() * 500, heading: rnd() * TAU, t: rnd() * 9 });
  }
  G.storms = [];
  for (let i = 0; i < s.storms; i++) {
    G.storms.push({ x: (rnd() - 0.5) * 9, y: 3 + rnd() * 7, alt: 1050, r: 1.1 + rnd() * 0.7 });
  }
  G.sacks = []; G.particles = [];
  G.screen = 'flying';
  $('overlay').classList.add('hidden');
  for (const id of ['hudTop', 'gauges', 'bars', 'compass', 'helpBar']) $(id).classList.remove('hidden');
  $('routeLab').textContent = `Dawn Mail Route · Sortie ${n + 1} of 3 · ${DIFF[G.diff].label}`;
  $('missionLab').textContent = s.title;
  $('subLab').textContent = s.brief;
  toast(`Sortie ${n + 1} — ${s.title}`);
  syncHud(true);
}
function toast(text, secs = 2.6) {
  $('toast').textContent = text;
  $('toast').style.opacity = '1';
  G.toastUntil = performance.now() + secs * 1000;
}

// ---------------------------------------------------------------- audio ----
let audio = null, engineOsc = null, engineGain = null;
function ensureAudio() {
  if (audio || SHOT) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator(); engineOsc.type = 'sawtooth'; engineOsc.frequency.value = 62;
    const filter = audio.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 320;
    engineGain = audio.createGain(); engineGain.gain.value = 0.0;
    engineOsc.connect(filter).connect(engineGain).connect(audio.destination);
    engineOsc.start();
  } catch { audio = null; }
}
function chime(freq = 880, dur = 0.22, type = 'sine', gain = 0.12) {
  if (!audio || G.muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
}
function thud() { chime(72, 0.35, 'triangle', 0.22); }

// ------------------------------------------------------------- simulation --
function currentTarget() { return G.targets[G.targetIdx] || null; }

function step(dt) {
  const p = G.plane; if (!p) return;
  G.time += dt;
  const diff = DIFF[G.diff], sortie = SORTIES[G.sortie];

  // Controls: arrows / A,D bank; up/down pitch; W/S throttle; mouse steers.
  let rollIn = 0, pitchIn = 0;
  if (keys.has('ArrowLeft') || keys.has('a')) rollIn -= 1;
  if (keys.has('ArrowRight') || keys.has('d')) rollIn += 1;
  if (keys.has('ArrowUp')) pitchIn += 1;
  if (keys.has('ArrowDown')) pitchIn -= 1;
  if (mouse.active && !rollIn && !pitchIn) { rollIn = clamp(mouse.x * 1.6, -1, 1); pitchIn = clamp(-mouse.y * 1.4, -1, 1); }
  if (keys.has('w') || keys.has('Shift')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has('s') || keys.has('Control')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  const flare = keys.has(' ');

  p.roll = lerp(p.roll, rollIn * 0.85, 1 - Math.exp(-dt * 4.2));
  p.pitch = lerp(p.pitch, pitchIn * 0.34 + (flare ? 0.16 : 0), 1 - Math.exp(-dt * 3.4));

  // Flight model: throttle vs drag and gravity along the flight path.
  const thrust = p.fuel > 0 ? p.throttle * 52 : 0;
  const drag = 0.0016 * p.speed * p.speed + (flare ? 9 : 0) + Math.abs(p.roll) * 3.2;
  p.speed = clamp(p.speed + (thrust - drag - Math.sin(p.pitch) * 46) * dt, 28, 196);
  p.stall = p.speed < 56 && p.alt > 30;
  if (p.stall) { p.pitch = lerp(p.pitch, -0.30, dt * 1.6); G.shake = Math.max(G.shake, 0.35); }
  if (p.speed > 172) { G.shake = Math.max(G.shake, 0.3); p.hull -= dt * 1.1; }

  p.heading += Math.sin(p.roll) * (p.speed / 96) * 0.62 * dt;
  const climb = Math.sin(p.pitch) * p.speed * 78 - (p.stall ? 1100 : 0);
  p.vspeed = lerp(p.vspeed, climb, 1 - Math.exp(-dt * 2.4));
  p.alt += p.vspeed * dt / 60;

  const wind = sortie.wind * diff.windMul;
  const gust = Math.sin(G.time * 0.7 + p.y) * wind * 0.35;
  const kmh = p.speed * 1.852;
  p.x += (Math.sin(p.heading) * kmh + wind + gust) * dt / 3600 * 3.2;
  p.y += Math.cos(p.heading) * kmh * dt / 3600 * 3.2;
  p.prop += dt * (14 + p.throttle * 46);

  p.fuel = clamp(p.fuel - dt * (0.30 + p.throttle * 0.85) * diff.fuelMul, 0, 100);
  if (p.fuel <= 0 && p.alt > 60) toast('Fuel dry — glide her home!', 2.2);

  // Birds wander; storms buffet.
  for (const b of G.birds) {
    b.t += dt; b.heading += Math.sin(b.t * 0.6) * dt * 0.5;
    b.x += Math.sin(b.heading) * dt * 0.09; b.y += Math.cos(b.heading) * dt * 0.09;
    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d < 0.16 && Math.abs(b.alt - p.alt) < 120) {
      p.hull -= 9; G.shake = 1; thud(); toast('Gull strike! Hull −9');
      b.x += 1.2; b.alt += 260; burst(p.x, p.y, p.alt, '#ffffff', 14);
    }
  }
  for (const s of G.storms) {
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < s.r && Math.abs(s.alt - p.alt) < 650) {
      G.shake = Math.max(G.shake, 0.8); p.roll += Math.sin(G.time * 9) * dt * 0.7; p.hull -= dt * 1.6;
    }
  }

  // Targets.
  const t = currentTarget();
  if (t) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (t.kind === 'ring' && d < 0.20 && Math.abs(p.alt - t.alt) < 150) {
      const centre = 1 - Math.abs(p.alt - t.alt) / 150;
      const pts = Math.round((100 + centre * 60) * diff.scoreMul);
      G.score += pts; G.ringsGot++; p.fuel = clamp(p.fuel + 4, 0, 100);
      burst(t.x, t.y, t.alt, '#ffd166', 26); chime(880); setTimeout(() => chime(1318, 0.3), 90);
      toast(`Ring threaded! +${pts} · fuel +4`);
      t.done = true; G.targetIdx++;
    } else if (t.kind === 'dock' && d < 0.42 && p.alt < 720 && p.alt > 130) {
      const pts = Math.round(250 * diff.scoreMul);
      G.score += pts;
      G.sacks.push({ x: p.x, y: p.y, alt: p.alt, vx: Math.sin(p.heading) * 0.05, vy: Math.cos(p.heading) * 0.05, landed: false });
      chime(659); toast(`Mail away over ${SORTIES[G.sortie].dock}! +${pts}`);
      t.done = true; G.targetIdx++;
    } else if (t.kind === 'land') {
      checkLanding(dt);
    }
  }

  // Mail sacks fall with a little parachute sway.
  for (const s of G.sacks) {
    if (s.landed) continue;
    s.alt -= dt * 260; s.x += s.vx * dt + Math.sin(G.time * 3 + s.y) * dt * 0.02; s.y += s.vy * dt;
    if (s.alt <= 40) { s.alt = 40; s.landed = true; burst(s.x, s.y, 60, '#ffe3a3', 10); }
  }
  for (const pt of G.particles) { pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.alt += pt.va * dt; }
  G.particles = G.particles.filter((pt) => pt.life > 0);

  // Terrain / sea contact outside a landing.
  if (p.alt <= 6 && G.screen === 'flying') {
    const overIsland = ISLANDS.some((i) => Math.hypot(i.x - p.x, i.y - p.y) < i.r * 0.82);
    const onStrip = Math.abs(p.x) < 0.24 && Math.abs(p.y) < 0.98;
    if (!onStrip) {
      p.hull -= overIsland ? 46 : 30; G.shake = 1.4; thud();
      if (p.hull <= 0 || p.speed > 105) return finish(false, overIsland
        ? 'She clipped the island and broke up. The mail is soggy, the pilot is sheepish.'
        : 'A heavy splashdown. The gulls applaud; the postmaster does not.');
      p.alt = 90; p.speed = Math.max(p.speed, 78); p.pitch = 0.18;
      toast(overIsland ? 'Scraped the treetops! Hull badly bent.' : 'Skipped off the sea! Climb, climb!');
    }
  }
  if (p.hull <= 0) return finish(false, 'The old girl has had enough — hull gone, route unfinished.');
  if (p.alt > 3400) { p.alt = 3400; toast('Thin air up here — come back down to the route.'); }
  G.shake = Math.max(0, G.shake - dt * 1.8);
}

function checkLanding() {
  const p = G.plane;
  const aligned = Math.abs(angDiff(p.heading, 0)) < 0.42 || Math.abs(angDiff(p.heading, Math.PI)) < 0.42;
  if (p.alt <= 48 && Math.abs(p.x) < 0.24 && Math.abs(p.y) < 0.98) {
    if (!aligned || p.speed > 106 || p.vspeed < -560) {
      p.hull -= 34; G.shake = 1.4; thud();
      if (p.hull <= 0) return finish(false, 'A cartwheel on the home strip. Nobody frames that photograph.');
      p.alt = 150; p.speed = Math.max(p.speed, 88); p.pitch = 0.2;
      toast(!aligned ? 'Crosswise to the strip! Go around.' : 'Too hot and heavy! Go around, slower.');
      return;
    }
    const smooth = clamp(1 - Math.abs(p.vspeed) / 520, 0, 1);
    const pts = Math.round((260 + smooth * 340) * DIFF[G.diff].scoreMul);
    G.score += pts;
    G.landings.push(smooth > 0.82 ? 'greased' : smooth > 0.55 ? 'firm' : 'bounced');
    chime(523, 0.3); setTimeout(() => chime(784, 0.4), 140);
    burst(p.x, p.y, 30, '#a7f3d0', 22);
    if (G.sortie < 2) {
      toast(`Touchdown (${G.landings.at(-1)}) +${pts} — refuelled, next sortie!`, 3.4);
      const score = G.score, time = G.time, rings = G.ringsGot, landings = G.landings;
      startSortie(G.sortie + 1, true);
      G.score = score; G.time = time; G.ringsGot = rings; G.landings = landings;
    } else {
      finish(true, `Route complete: ${G.ringsGot} rings, three mail drops, landings ${G.landings.join(', ')}.`);
    }
  }
}

function burst(x, y, alt, colour, n) {
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x, y, alt, colour, life: 0.7 + rnd() * 0.8,
      vx: (rnd() - 0.5) * 0.22, vy: (rnd() - 0.5) * 0.22, va: (rnd() - 0.3) * 260,
    });
  }
}

function finish(won, text) {
  G.screen = 'done';
  if (engineGain) engineGain.gain.value = 0;
  const mins = Math.floor(G.time / 60), secs = String(Math.floor(G.time % 60)).padStart(2, '0');
  if (won && G.score > G.best) { G.best = G.score; localStorage.setItem('lantern-skies-best', String(G.best)); }
  $('cardKicker').textContent = won ? 'The postmaster is pleased' : 'Route unfinished';
  $('cardTitle').textContent = won ? 'Mail Delivered' : 'Down She Goes';
  $('cardSub').textContent = `Score ${G.score} · ${G.ringsGot} rings · ${mins}:${secs} · best ${G.best}`;
  $('cardBody').textContent = text;
  $('diffRow').classList.remove('hidden');
  $('startBtn').innerHTML = '✈ &nbsp;Fly the route again';
  $('overlay').classList.remove('hidden');
  document.body.dataset.state = JSON.stringify({ screen: 'done', won, score: G.score });
}

// -------------------------------------------------------------- rendering --
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize); resize();

// Project a world point into screen space relative to the plane.
// Returns null behind the camera. fwd/right are kilometres.
function project(x, y, alt, W, H) {
  const p = G.plane;
  const dx = x - p.x, dy = y - p.y;
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading);
  const fwd = dx * sin + dy * cos;
  const right = dx * cos - dy * sin;
  if (fwd < 0.12) return null;
  const focal = H * 1.05;
  const horizon = H * (0.46 + p.pitch * 0.85);
  return {
    x: W / 2 + (right / fwd) * focal,
    y: horizon - ((alt - p.alt) / 3280 / fwd) * focal,
    scale: focal / fwd, fwd, right,
  };
}

function drawSky(W, H) {
  const p = G.plane;
  const horizon = H * (0.46 + p.pitch * 0.85);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.25);
  sky.addColorStop(0, '#274b7a'); sky.addColorStop(0.45, '#7fa8c9');
  sky.addColorStop(0.78, '#f6c177'); sky.addColorStop(1, '#ffe3ae');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

  // Sun low over the water, bearing fixed to the east.
  const sunBearing = angDiff(Math.PI / 2, p.heading);
  const sunX = W / 2 + Math.tan(clamp(sunBearing, -1.1, 1.1)) * H * 0.9;
  const sunY = horizon - H * 0.16;
  const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.42);
  glow.addColorStop(0, 'rgba(255,240,200,0.95)'); glow.addColorStop(0.18, 'rgba(255,205,120,0.55)');
  glow.addColorStop(1, 'rgba(255,190,100,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, horizon + 4);
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath(); ctx.arc(sunX, sunY, H * 0.035, 0, TAU); ctx.fill();

  // Distant headland silhouettes, two parallax layers.
  for (const [par, colour, base, amp] of [[0.35, 'rgba(70,100,140,0.55)', 0.015, 0.055], [0.6, 'rgba(52,84,110,0.75)', 0.03, 0.04]]) {
    ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(0, horizon + 2);
    for (let x = 0; x <= W; x += 16) {
      const a = p.heading * par + x / W * 2.4;
      const hgt = base + amp * (0.5 + 0.5 * Math.sin(a * 3.1)) * (0.6 + 0.4 * Math.sin(a * 7.7 + 2));
      ctx.lineTo(x, horizon - hgt * H);
    }
    ctx.lineTo(W, horizon + 2); ctx.closePath(); ctx.fill();
  }

  // Sea.
  const sea = ctx.createLinearGradient(0, horizon, 0, H);
  sea.addColorStop(0, '#e9b87e'); sea.addColorStop(0.12, '#5d8fb4');
  sea.addColorStop(0.45, '#2e6391'); sea.addColorStop(1, '#173f63');
  ctx.fillStyle = sea; ctx.fillRect(0, horizon, W, H - horizon);

  // Sun glitter path + moving wave flecks (world-anchored, so they stream by).
  ctx.save(); ctx.beginPath(); ctx.rect(0, horizon, W, H - horizon); ctx.clip();
  for (let i = 0; i < 130; i++) {
    const wx = Math.floor(p.x * 2) / 2 + ((i * 37) % 23) - 11;
    const wy = Math.floor(p.y * 2) / 2 + ((i * 53) % 29) - 4;
    const q = project(wx + ((i * 13) % 10) / 14, wy + ((i * 7) % 10) / 14, 0, W, H);
    if (!q || q.y < horizon || q.y > H) continue;
    const wdt = clamp(q.scale * 0.05, 1, 46);
    const nearSun = clamp(1 - Math.abs(q.x - sunX) / (W * 0.4), 0, 1);
    ctx.fillStyle = nearSun > 0.55 ? `rgba(255,220,150,${0.25 + nearSun * 0.5})` : 'rgba(210,235,255,0.28)';
    ctx.fillRect(q.x - wdt / 2, q.y, wdt, Math.max(1, wdt * 0.07));
  }
  ctx.restore();
  return horizon;
}

function drawIsland(isl, W, H) {
  const q = project(isl.x, isl.y, 0, W, H);
  if (!q || q.fwd > 22) return;
  const [grass, shade, sand] = TONES[isl.tone];
  const rw = isl.r * q.scale, peak = isl.h * q.scale * 0.62;
  if (rw < 3) return;
  // Sandy shore, then the green mound with a lit and a shaded face.
  ctx.fillStyle = sand;
  ctx.beginPath(); ctx.ellipse(q.x, q.y, rw * 1.08, rw * 0.20, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(q.x - rw, q.y);
  ctx.quadraticCurveTo(q.x - rw * 0.35, q.y - peak * 1.25, q.x + rw * 0.12, q.y - peak);
  ctx.quadraticCurveTo(q.x + rw * 0.7, q.y - peak * 0.55, q.x + rw, q.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = grass;
  ctx.beginPath();
  ctx.moveTo(q.x - rw, q.y);
  ctx.quadraticCurveTo(q.x - rw * 0.35, q.y - peak * 1.25, q.x + rw * 0.12, q.y - peak);
  ctx.quadraticCurveTo(q.x + rw * 0.05, q.y - peak * 0.4, q.x - rw * 0.1, q.y);
  ctx.closePath(); ctx.fill();
  // Pine specks.
  if (rw > 46) {
    ctx.fillStyle = 'rgba(20,60,38,0.85)';
    const n = Math.min(26, Math.floor(rw / 9));
    for (let i = 0; i < n; i++) {
      const fx = ((i * 41) % 97) / 97 - 0.5, fy = ((i * 29) % 89) / 89;
      const px = q.x + fx * rw * 1.5, py = q.y - peak * (1 - Math.abs(fx) * 1.5) * (0.35 + fy * 0.6);
      const s = clamp(rw * 0.035, 2, 13);
      ctx.beginPath(); ctx.moveTo(px, py - s * 1.8); ctx.lineTo(px - s * 0.55, py); ctx.lineTo(px + s * 0.55, py); ctx.closePath(); ctx.fill();
    }
  }
  // Village roofs near the shore.
  if (rw > 70) {
    for (let i = 0; i < 5; i++) {
      const hx = q.x + (i - 2) * rw * 0.17, hy = q.y - rw * 0.045 - (i % 2) * rw * 0.03;
      const s = clamp(rw * 0.045, 3, 18);
      ctx.fillStyle = '#f3e6c8'; ctx.fillRect(hx - s / 2, hy - s * 0.7, s, s * 0.7);
      ctx.fillStyle = '#b4502e';
      ctx.beginPath(); ctx.moveTo(hx - s * 0.62, hy - s * 0.7); ctx.lineTo(hx, hy - s * 1.25); ctx.lineTo(hx + s * 0.62, hy - s * 0.7); ctx.closePath(); ctx.fill();
    }
  }
  if (isl.light && rw > 30) {
    const lx = q.x + rw * 0.42, ly = q.y - peak * 0.52, s = clamp(rw * 0.16, 6, 54);
    ctx.fillStyle = '#f7f2e2'; ctx.fillRect(lx - s * 0.14, ly - s, s * 0.28, s);
    ctx.fillStyle = '#c0392b'; ctx.fillRect(lx - s * 0.14, ly - s * 0.72, s * 0.28, s * 0.2);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(lx, ly - s * 1.06, s * 0.13, 0, TAU); ctx.fill();
    const beam = ctx.createRadialGradient(lx, ly - s, 2, lx, ly - s, s * 2.4);
    beam.addColorStop(0, 'rgba(255,220,140,0.5)'); beam.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = beam; ctx.beginPath(); ctx.arc(lx, ly - s, s * 2.4, 0, TAU); ctx.fill();
  }
  if (isl.home) drawRunway(W, H);
  if (rw > 90) {
    ctx.fillStyle = 'rgba(255,247,230,0.92)';
    ctx.font = `italic ${clamp(rw * 0.07, 11, 19)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.fillText(isl.name, q.x, q.y + rw * 0.24 + 14);
  }
}

function drawRunway(W, H) {
  // Home strip: a north–south ribbon with threshold bars and edge lanterns.
  const corners = [[-0.12, -0.88], [0.12, -0.88], [0.12, 0.88], [-0.12, 0.88]]
    .map(([x, y]) => project(x, y, 12, W, H));
  if (corners.some((c) => !c)) return;
  ctx.fillStyle = '#4a4f57';
  ctx.beginPath();
  corners.forEach((c, i) => i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y));
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const y = -0.8 + i * 0.16;
    const a = project(0, y, 14, W, H), b = project(0, y + 0.07, 14, W, H);
    if (!a || !b) continue;
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = clamp(a.scale * 0.012, 1, 7);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (let i = 0; i <= 6; i++) {
    for (const sx of [-0.16, 0.16]) {
      const q = project(sx, -0.88 + i * 0.3, 26, W, H);
      if (!q) continue;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(q.x, q.y, clamp(q.scale * 0.014, 1.5, 6), 0, TAU); ctx.fill();
    }
  }
}

function drawRing(t, W, H, active) {
  const q = project(t.x, t.y, t.alt, W, H);
  if (!q) return;
  const r = clamp(0.15 * q.scale, 7, H * 0.21);
  const pulse = 1 + Math.sin(performance.now() / 280) * 0.045;
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.strokeStyle = active ? '#ffd166' : 'rgba(255,209,102,0.4)';
  ctx.lineWidth = clamp(r * 0.09, 2.5, 15);
  ctx.shadowColor = 'rgba(255,190,80,0.9)'; ctx.shadowBlur = active ? 26 : 8;
  ctx.beginPath(); ctx.arc(0, 0, r * pulse, 0, TAU); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,247,220,0.95)'; ctx.lineWidth = clamp(r * 0.028, 1, 4);
  ctx.beginPath(); ctx.arc(0, 0, r * pulse, 0, TAU); ctx.stroke();
  // Lanterns hung around the hoop.
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + performance.now() / 4000;
    const lx = Math.cos(a) * r * pulse, ly = Math.sin(a) * r * pulse;
    ctx.fillStyle = '#ff9d45';
    ctx.beginPath(); ctx.arc(lx, ly, clamp(r * 0.075, 2, 11), 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(lx, ly, clamp(r * 0.034, 1, 5), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawCloud(c, W, H, dark) {
  const q = project(c.x, c.y, c.alt, W, H);
  if (!q || q.fwd > 24) return;
  const r = clamp(c.s * q.scale * 0.34, 6, W * 0.16);
  ctx.fillStyle = dark ? 'rgba(62,72,92,0.88)' : 'rgba(255,244,224,0.68)';
  for (const [ox, oy, s] of [[0, 0, 1], [-0.75, 0.14, 0.66], [0.75, 0.12, 0.72], [-0.3, -0.24, 0.6], [0.38, -0.2, 0.62]]) {
    ctx.beginPath(); ctx.ellipse(q.x + ox * r, q.y + oy * r * 0.5, r * s, r * s * 0.42, 0, 0, TAU); ctx.fill();
  }
  if (!dark) {
    ctx.fillStyle = 'rgba(255,205,150,0.5)';
    ctx.beginPath(); ctx.ellipse(q.x, q.y + r * 0.3, r * 0.95, r * 0.2, 0, 0, TAU); ctx.fill();
  }
}

function drawBirds(W, H) {
  ctx.strokeStyle = 'rgba(30,45,65,0.9)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const b of G.birds) {
    for (let i = 0; i < 5; i++) {
      const q = project(b.x + (i - 2) * 0.07, b.y + Math.abs(i - 2) * 0.05, b.alt + Math.sin(b.t * 6 + i) * 22, W, H);
      if (!q) continue;
      const s = clamp(q.scale * 0.035, 2, 17), flap = Math.sin(b.t * 11 + i * 1.3) * s * 0.55;
      ctx.beginPath();
      ctx.moveTo(q.x - s, q.y - flap); ctx.quadraticCurveTo(q.x - s * 0.3, q.y + s * 0.25, q.x, q.y);
      ctx.quadraticCurveTo(q.x + s * 0.3, q.y + s * 0.25, q.x + s, q.y - flap);
      ctx.stroke();
    }
  }
}

function drawPlane(W, H) {
  const p = G.plane;
  // Shadow on the sea far below.
  const sh = project(p.x + 0.05, p.y + 0.03, 0, W, H);
  if (sh && p.alt < 2200) {
    ctx.fillStyle = `rgba(8,30,50,${clamp(0.34 - p.alt / 7000, 0.05, 0.3)})`;
    ctx.beginPath(); ctx.ellipse(sh.x, sh.y, W * 0.055, H * 0.014, -p.roll * 0.6, 0, TAU); ctx.fill();
  }
  const cx = W / 2, cy = H * 0.665 + Math.sin(performance.now() / 640) * 3;
  const s = H / 720;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(p.roll * 0.82); ctx.scale(s, s);
  // Wings (slight dihedral), cream with red tips and roundels.
  for (const dir of [-1, 1]) {
    ctx.fillStyle = '#f4e8cf';
    ctx.beginPath();
    ctx.moveTo(dir * 26, -6); ctx.lineTo(dir * 252, -34); ctx.lineTo(dir * 262, -12); ctx.lineTo(dir * 40, 26);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(dir * 214, -29); ctx.lineTo(dir * 252, -34); ctx.lineTo(dir * 262, -12); ctx.lineTo(dir * 222, -6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#274b7a';
    ctx.beginPath(); ctx.arc(dir * 168, -13, 17, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(dir * 168, -13, 8, 0, TAU); ctx.fill();
    // Wing struts.
    ctx.strokeStyle = 'rgba(90,60,40,0.8)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(dir * 30, 34); ctx.lineTo(dir * 128, -14); ctx.stroke();
    // Lantern on each wingtip.
    const lg = ctx.createRadialGradient(dir * 258, -22, 1, dir * 258, -22, 30);
    lg.addColorStop(0, 'rgba(255,220,140,0.95)'); lg.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(dir * 258, -22, 30, 0, TAU); ctx.fill();
  }
  // Fuselage, seen from behind-above: red spine tapering to the tail.
  const body = ctx.createLinearGradient(0, -118, 0, 118);
  body.addColorStop(0, '#e0533a'); body.addColorStop(0.55, '#c0392b'); body.addColorStop(1, '#8e2a20');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -126);
  ctx.quadraticCurveTo(34, -96, 30, -28);
  ctx.quadraticCurveTo(26, 52, 13, 104);
  ctx.lineTo(-13, 104);
  ctx.quadraticCurveTo(-26, 52, -30, -28);
  ctx.quadraticCurveTo(-34, -96, 0, -126);
  ctx.closePath(); ctx.fill();
  // Cream cheatline + mail sack behind the cockpit.
  ctx.fillStyle = '#f4e8cf'; ctx.fillRect(-29, 6, 58, 9);
  ctx.fillStyle = '#d9b878';
  ctx.beginPath(); ctx.ellipse(0, 44, 19, 24, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#8a6a35'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-13, 28); ctx.quadraticCurveTo(0, 38, 13, 28); ctx.stroke();
  ctx.fillStyle = '#7a4a21'; ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('✉', 0, 52);
  // Cockpit glass with the pilot's scarf streaming.
  ctx.fillStyle = '#bfe6f5';
  ctx.beginPath(); ctx.ellipse(0, -58, 19, 30, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-6, -70, 7, 15, -0.3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#6b4226'; ctx.beginPath(); ctx.arc(0, -46, 10, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(4, -40);
  ctx.quadraticCurveTo(30 + Math.sin(performance.now() / 180) * 7, -18, 24, 8); ctx.stroke();
  // Tailplane + fin.
  ctx.fillStyle = '#f4e8cf';
  ctx.beginPath();
  ctx.moveTo(-86, 108); ctx.lineTo(86, 108); ctx.lineTo(70, 128); ctx.lineTo(-70, 128);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.beginPath(); ctx.moveTo(0, 66); ctx.lineTo(7, 126); ctx.lineTo(-7, 126); ctx.closePath(); ctx.fill();
  // Propeller blur ahead of the nose.
  ctx.fillStyle = 'rgba(240,240,235,0.20)';
  ctx.beginPath(); ctx.ellipse(0, -132, 74, 13, Math.sin(p.prop) * 0.22, 0, TAU); ctx.fill();
  ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.arc(0, -130, 8, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawCockpit(W, H) {
  const p = G.plane, s = H / 720;
  ctx.save(); ctx.translate(W / 2, H); ctx.scale(s, s);
  // Dashboard cowl.
  ctx.fillStyle = '#3a2a1c';
  ctx.beginPath();
  ctx.moveTo(-640, 0); ctx.quadraticCurveTo(-420, -215, 0, -228);
  ctx.quadraticCurveTo(420, -215, 640, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#54402a';
  ctx.beginPath();
  ctx.moveTo(-640, 0); ctx.quadraticCurveTo(-420, -215, 0, -228);
  ctx.quadraticCurveTo(420, -215, 640, 0); ctx.lineTo(640, -26);
  ctx.quadraticCurveTo(420, -238, 0, -250); ctx.quadraticCurveTo(-420, -238, -640, -26);
  ctx.closePath(); ctx.fill();
  // Nose + prop.
  ctx.fillStyle = '#c0392b';
  ctx.beginPath(); ctx.ellipse(0, -252, 62, 34, 0, Math.PI, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(240,240,235,0.20)';
  ctx.beginPath(); ctx.ellipse(0, -286, 190, 22, Math.sin(p.prop) * 0.16, 0, TAU); ctx.fill();
  // Lit instruments: altimeter, airspeed, compass, fuel, vertical speed.
  const dials = [
    [-300, 'ALT', p.alt / 3400, `${Math.round(p.alt)}`],
    [-150, 'KNOTS', p.speed / 200, `${Math.round(p.speed)}`],
    [0, 'HDG', ((p.heading * DEG) % 360) / 360, `${String(Math.round(((p.heading * DEG) % 360 + 360) % 360)).padStart(3, '0')}°`],
    [150, 'FUEL', p.fuel / 100, `${Math.round(p.fuel)}`],
    [300, 'CLIMB', clamp(p.vspeed / 1400 + 0.5, 0, 1), `${p.vspeed >= 0 ? '+' : ''}${Math.round(p.vspeed)}`],
  ];
  for (const [dx, label, frac, text] of dials) {
    const cy = -118, r = 62;
    ctx.fillStyle = '#101820'; ctx.beginPath(); ctx.arc(dx, cy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 5; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      ctx.strokeStyle = '#e8f2ff'; ctx.lineWidth = i % 5 ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(dx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(dx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      ctx.stroke();
    }
    const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(dx, cy); ctx.lineTo(dx + Math.cos(na) * (r - 16), cy + Math.sin(na) * (r - 16)); ctx.stroke();
    ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(label, dx, cy + 34);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px Courier New, monospace';
    ctx.fillText(text, dx, cy - 26);
  }
  // Bank indicator arc above the compass dial.
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, -118, 76, Math.PI * 1.18, Math.PI * 1.82); ctx.stroke();
  ctx.save(); ctx.translate(0, -118); ctx.rotate(p.roll);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.moveTo(0, -86); ctx.lineTo(9, -68); ctx.lineTo(-9, -68); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawTargetArrow(W, H) {
  const t = currentTarget(); if (!t || G.screen !== 'flying') return;
  const p = G.plane;
  const bearing = Math.atan2(t.x - p.x, t.y - p.y);
  const rel = angDiff(bearing, p.heading);
  const q = project(t.x, t.y, t.alt, W, H);
  const onScreen = q && q.x > 30 && q.x < W - 30 && q.y > 30 && q.y < H - 30;
  if (onScreen && t.kind !== 'land') return;
  const cx = W / 2 + Math.sin(rel) * W * 0.34;
  const cy = H * 0.30 - clamp((t.alt - p.alt) / 1600, -1, 1) * H * 0.14;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
  ctx.fillStyle = '#ffd166'; ctx.shadowColor = 'rgba(255,190,80,0.9)'; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(15, 12); ctx.lineTo(0, 4); ctx.lineTo(-15, 12); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function render() {
  const W = canvas.width, H = canvas.height;
  if (!G.plane) G.plane = freshPlane();
  ctx.save();
  if (G.shake > 0.02) {
    ctx.translate((rnd() - 0.5) * G.shake * 14, (rnd() - 0.5) * G.shake * 11);
  }
  // Roll the whole world a little against the bank.
  ctx.translate(W / 2, H * 0.46); ctx.rotate(-G.plane.roll * 0.34); ctx.translate(-W / 2, -H * 0.46);
  drawSky(W, H);
  const sorted = [...ISLANDS].sort((a, b) =>
    Math.hypot(b.x - G.plane.x, b.y - G.plane.y) - Math.hypot(a.x - G.plane.x, a.y - G.plane.y));
  for (const isl of sorted) drawIsland(isl, W, H);
  for (const c of G.clouds) drawCloud(c, W, H, false);
  for (const s of G.storms) drawCloud({ x: s.x, y: s.y, alt: s.alt, s: s.r * 1.5 }, W, H, true);
  G.targets.forEach((t, i) => { if (t.kind === 'ring' && !t.done) drawRing(t, W, H, i === G.targetIdx); });
  drawBirds(W, H);
  for (const s of G.sacks) {
    const q = project(s.x, s.y, s.alt, W, H); if (!q) continue;
    const r = clamp(q.scale * 0.03, 2, 20);
    ctx.fillStyle = '#d9b878'; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill();
    if (!s.landed) {
      ctx.fillStyle = '#e0533a';
      ctx.beginPath(); ctx.arc(q.x, q.y - r * 1.7, r * 1.5, Math.PI, TAU); ctx.fill();
    }
  }
  for (const pt of G.particles) {
    const q = project(pt.x, pt.y, pt.alt, W, H); if (!q) continue;
    ctx.fillStyle = pt.colour; ctx.globalAlpha = clamp(pt.life, 0, 1);
    ctx.beginPath(); ctx.arc(q.x, q.y, clamp(q.scale * 0.016, 1.5, 7), 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  drawTargetArrow(W, H);
  if (G.view === 'cockpit' && G.screen !== 'title') drawCockpit(W, H);
  else drawPlane(W, H);
  if (G.plane.stall && G.screen === 'flying') {
    ctx.fillStyle = '#ff6b5e'; ctx.font = `bold ${H * 0.038}px Georgia, serif`; ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — nose down, add throttle', W / 2, H * 0.2);
  }
}

// ------------------------------------------------------------------- HUD ---
const CARDS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
let hudTick = 0;
function syncHud(force) {
  if (!force && (++hudTick % 4)) return;
  const p = G.plane; if (!p) return;
  const hdg = ((p.heading * DEG) % 360 + 360) % 360;
  $('gAlt').textContent = Math.max(0, Math.round(p.alt));
  $('gSpd').textContent = Math.round(p.speed);
  $('gHdg').textContent = `${String(Math.round(hdg)).padStart(3, '0')}°`;
  $('gHdgCard').textContent = CARDS[Math.round(hdg / 45) % 8];
  $('gScore').textContent = G.score;
  $('gTime').textContent = `${Math.floor(G.time / 60)}:${String(Math.floor(G.time % 60)).padStart(2, '0')}`;
  $('fuelFill').style.width = `${p.fuel}%`; $('fuelNum').textContent = Math.round(p.fuel);
  $('hullFill').style.width = `${clamp(p.hull, 0, 100)}%`; $('hullNum').textContent = Math.round(clamp(p.hull, 0, 100));
  $('thrFill').style.width = `${p.throttle * 100}%`; $('thrNum').textContent = `${Math.round(p.throttle * 100)}%`;
  const strip = [];
  for (let i = -3; i <= 3; i++) {
    const card = CARDS[((Math.round(hdg / 45) + i) % 8 + 8) % 8];
    strip.push(i === 0 ? `<b>▲${card}</b>` : card);
  }
  $('compassStrip').innerHTML = strip.join(' · ');
  const t = currentTarget();
  if (t) {
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    const altNote = t.kind === 'ring' ? ` · ring at ${t.alt} ft` : t.kind === 'dock' ? ' · drop below 720 ft' : ` · glidepath ≈ ${Math.round(d * 170)} ft · slow & aligned`;
    $('targetLab').textContent = `◆ ${t.label} · ${d.toFixed(1)} km${altNote}`;
  }
  if (performance.now() > G.toastUntil) $('toast').style.opacity = '0';
  document.body.dataset.state = JSON.stringify({
    screen: G.screen, sortie: G.sortie, score: G.score, target: G.targetIdx,
    alt: Math.round(p.alt), speed: Math.round(p.speed), fuel: Math.round(p.fuel),
    hull: Math.round(p.hull), x: +p.x.toFixed(2), y: +p.y.toFixed(2),
  });
}

// ----------------------------------------------------------------- input ---
addEventListener('keydown', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  keys.add(k === ' ' ? ' ' : k);
  if (k === 'm') { G.muted = !G.muted; toast(G.muted ? 'Sound off' : 'Sound on', 1.2); }
  if (k === 'c' && G.screen === 'flying') {
    G.view = G.view === 'chase' ? 'cockpit' : 'chase';
    toast(G.view === 'cockpit' ? 'Cockpit view — instruments lit' : 'Chase view', 1.4);
  }
  if ((k === 'p' || k === 'Escape') && (G.screen === 'flying' || G.screen === 'paused')) {
    G.screen = G.screen === 'flying' ? 'paused' : 'flying';
    toast(G.screen === 'paused' ? 'Paused — P to resume' : 'Back in the air', 1.6);
  }
  if (k === 'Enter' && G.screen !== 'flying') $('startBtn').click();
});
addEventListener('keyup', (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('mousemove', (e) => {
  mouse.x = (e.clientX / innerWidth - 0.5) * 2;
  mouse.y = (e.clientY / innerHeight - 0.5) * 2;
  mouse.active = Math.abs(mouse.x) > 0.14 || Math.abs(mouse.y) > 0.14;
});
addEventListener('mouseleave', () => { mouse.active = false; });
canvas.addEventListener('click', () => { if (G.screen === 'flying') ensureAudio(); });

document.querySelectorAll('#diffRow button').forEach((b) => {
  b.addEventListener('click', () => {
    G.diff = b.dataset.diff;
    document.querySelectorAll('#diffRow button').forEach((x) => x.classList.toggle('sel', x === b));
    chime(740, 0.12);
  });
});
$('startBtn').addEventListener('click', () => {
  ensureAudio(); if (audio && audio.state === 'suspended') audio.resume();
  makeClouds();
  startSortie(0, false);
});

// ------------------------------------------------------------------ loop ---
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  if (G.screen === 'flying') {
    step(dt);
    if (engineOsc && !G.muted) {
      engineOsc.frequency.value = 48 + G.plane.throttle * 58 + G.plane.speed * 0.12;
      engineGain.gain.value = 0.028 + G.plane.throttle * 0.03;
    } else if (engineGain) engineGain.gain.value = 0;
  } else if (G.screen === 'title') {
    // Slow dawn drift behind the title card.
    const p = G.plane;
    p.heading = 0.35 + Math.sin(now / 9000) * 0.22;
    p.alt = 860 + Math.sin(now / 5200) * 90;
    p.roll = Math.sin(now / 7000) * 0.16;
    p.prop += dt * 40;
    p.x = Math.sin(now / 26000) * 0.8; p.y = -3.4 + Math.cos(now / 31000) * 0.7;
  }
  render();
  if (G.screen === 'flying' || G.screen === 'paused') syncHud(false);
}

// -------------------------------------------------------- screenshot staging
makeClouds();
G.plane = freshPlane();
if (SHOT === 'title') {
  G.screen = 'title';
} else if (SHOT === 'play' || SHOT === 'cockpit' || SHOT === 'landing') {
  startSortie(0, false);
  const p = G.plane;
  if (SHOT === 'landing') {
    G.targets.forEach((t) => { if (t.kind !== 'land') t.done = true; });
    G.targetIdx = G.targets.length - 1;
    Object.assign(p, { x: 0, y: -2.7, alt: 330, heading: 0.01, speed: 76, pitch: -0.05, roll: 0.02, throttle: 0.36, fuel: 46 });
    $('missionLab').textContent = 'Final approach — home strip';
    $('subLab').textContent = 'Slow, level, aligned with the lanterns. Flare with Space.';
    toast('Final approach — 74 knots, strip ahead', 30);
  } else {
    Object.assign(p, { x: 0.05, y: -0.25, alt: 845, heading: 0.44, speed: 99, pitch: 0.04, roll: -0.16, throttle: 0.48, fuel: 74 });
    G.score = 320; G.time = 74;
    toast('Ring ahead — thread the lanterns!', 30);
    if (SHOT === 'cockpit') G.view = 'cockpit';
  }
  syncHud(true);
}
window.__lantern = { G, startSortie, step, SORTIES, ISLANDS };
requestAnimationFrame(frame);
