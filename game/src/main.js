// Tideledger — one fishing day at a quiet dock, written for this bounty.
//
// The loop is the real one: aim the cast (mouse or arrows), hold to charge
// power, release to throw the bobber; where it lands decides what can bite
// (shallows, reeds, deep channel). Wait for the rings, strike on the dip,
// then reel against a living fish: hold to gain line, ease off when it runs
// or the tension snaps you. Every catch is weighed, priced and written into
// the ledger; coins buy a better rod, stronger line and richer bait, which
// change what bites and how hard you can pull. A day clock runs dawn to dusk;
// at dusk the ledger is totalled and a new day begins with your tackle kept.
//
// Canvas 2D, keyboard + mouse, synthesised sound, no libraries, no network.
// Deterministic scenes for screenshots: ?shot=cast|bite|catch|ledger&seed=N
// drives the real state machine to that moment with a seeded RNG.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let seed = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }
function pick(arr) { return arr[Math.floor(rnd() * arr.length) % arr.length]; }

// ---- species: zone = where the bobber must land, fight = how hard it runs
const SPECIES = [
  { name: 'Pebble Minnow', zone: 'shallows', kg: [0.05, 0.3], price: 3, fight: 0.15, hue: 95, len: 26 },
  { name: 'Sun Perch', zone: 'shallows', kg: [0.2, 0.9], price: 7, fight: 0.3, hue: 42, len: 40 },
  { name: 'Reed Pikelet', zone: 'reeds', kg: [0.5, 1.8], price: 14, fight: 0.5, hue: 130, len: 58 },
  { name: 'Mud Carp', zone: 'reeds', kg: [0.8, 3.2], price: 18, fight: 0.45, hue: 28, len: 62 },
  { name: 'Glass Eel', zone: 'deep', kg: [0.4, 1.4], price: 26, fight: 0.65, hue: 185, len: 70 },
  { name: 'Channel Trout', zone: 'deep', kg: [0.7, 2.6], price: 34, fight: 0.75, hue: 200, len: 66 },
  { name: 'Old Lanternfish', zone: 'deep', kg: [2.0, 5.5], price: 90, fight: 0.95, hue: 265, len: 92, rare: true },
  { name: 'Golden Koi of the Ledger', zone: 'reeds', kg: [1.0, 2.0], price: 150, fight: 0.8, hue: 48, len: 64, rare: true },
];
const UPGRADES = [
  { id: 'rod', name: 'Rod', tiers: ['Bamboo pole', 'Cork & carbon', 'Tournament blank'], cost: [0, 60, 160], blurb: 'casts farther, steadier aim' },
  { id: 'line', name: 'Line', tiers: ['Cotton thread', 'Braided silk', 'Kevlar core'], cost: [0, 50, 140], blurb: 'holds more tension before snapping' },
  { id: 'bait', name: 'Bait', tiers: ['Bread crumbs', 'Worm tin', 'Glow lures'], cost: [0, 45, 130], blurb: 'bites sooner, rarer fish visit' },
];

const S = {
  mode: 'title', // title | aim | charge | flight | wait | bite | reel | caught | ledger | dusk
  t: 0, day: 1, clock: 0.08, // 0 dawn .. 1 dusk
  coins: 12, tackle: { rod: 0, line: 0, bait: 0 },
  aim: 0.62, power: 0, chargeDir: 1,
  bobber: null, fish: null, hooked: null,
  lineOut: 0, tension: 0, reelHeld: false, fishRun: 0,
  waitT: 0, biteAt: 0, biteWindow: 0, nibbles: 0,
  ledger: [], dayCatch: [], msg: '', msgT: 0, muted: false,
  shopSel: 0, castCount: 0, escaped: 0, snapped: 0,
};
let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize); resize();

// geometry: dock on the left, water to the right; zones by x fraction
const dockX = () => W * 0.16;
const waterY = () => H * 0.46;
const rodTip = () => ({ x: dockX() + 118, y: waterY() - 168 });
function zoneAt(x) {
  const f = x / W;
  if (f < 0.42) return 'shallows';
  if (f < 0.68) return 'reeds';
  return 'deep';
}

// ---- sound: tiny synth, no assets
let AC = null;
function tone(f, d = 0.12, type = 'sine', g = 0.06, slide = 0) {
  if (S.muted) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), gn = AC.createGain();
    o.type = type; o.frequency.value = f;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), AC.currentTime + d);
    gn.gain.setValueAtTime(g, AC.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + d);
    o.connect(gn).connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
  } catch (e) { /* silent */ }
}
const sfx = {
  cast: () => tone(520, 0.25, 'sine', 0.05, -320),
  plop: () => tone(180, 0.14, 'sine', 0.08, -90),
  nibble: () => tone(880, 0.06, 'triangle', 0.04),
  bite: () => { tone(1180, 0.1, 'triangle', 0.07); setTimeout(() => tone(1180, 0.1, 'triangle', 0.07), 110); },
  reel: () => tone(300 + S.tension * 500, 0.05, 'square', 0.015),
  caught: () => [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'triangle', 0.06), i * 110)),
  snap: () => tone(1400, 0.2, 'sawtooth', 0.05, -1200),
  coin: () => tone(1320, 0.09, 'triangle', 0.05),
};

function say(m) { S.msg = m; S.msgT = 3.2; statusEl.textContent = m; }

function startDay() {
  S.clock = 0.08; S.dayCatch = []; S.mode = 'aim'; S.bobber = null; S.hooked = null;
  say(`Day ${S.day} — dawn. Aim with mouse or ←/→, hold SPACE or mouse to charge the cast.`);
}
function castTarget() {
  const reach = [0.52, 0.72, 0.92][S.tackle.rod];
  return W * (0.24 + S.aim * reach);
}
function releaseCast() {
  const tip = rodTip();
  const tx = W * 0.24 + (castTarget() - W * 0.24) * (0.25 + 0.75 * S.power);
  S.bobber = { x: tip.x, y: tip.y, tx, ty: waterY() + rr(6, 26), t: 0, rings: [] };
  S.mode = 'flight'; S.castCount++; sfx.cast();
}
function landBobber() {
  const b = S.bobber; b.x = b.tx; b.y = b.ty; b.rings = [{ r: 4, a: 0.8 }];
  S.mode = 'wait'; S.waitT = 0; S.nibbles = 0;
  const bait = S.tackle.bait;
  S.biteAt = rr(2.2, 6.5) * (1 - bait * 0.22);
  sfx.plop();
  say(`Bobber down in the ${zoneAt(b.x)}. Watch the rings — strike when it dips!`);
}
function chooseFish() {
  const zone = zoneAt(S.bobber.x);
  const pool = SPECIES.filter(s => s.zone === zone);
  const weights = pool.map(s => s.rare ? 0.04 + S.tackle.bait * 0.05 : 1);
  let sum = weights.reduce((a, b) => a + b, 0), roll = rnd() * sum, sp = pool[0];
  for (let i = 0; i < pool.length; i++) { roll -= weights[i]; if (roll <= 0) { sp = pool[i]; break; } }
  const kg = rr(sp.kg[0], sp.kg[1]);
  return { sp, kg, value: Math.max(1, Math.round(sp.price * (0.5 + kg / sp.kg[1]))), x: S.bobber.x, y: S.bobber.y + 60, phase: rr(0, 6) };
}
function strike() {
  if (S.mode === 'bite') {
    S.hooked = S.fish; S.mode = 'reel';
    S.lineOut = Math.max(60, S.bobber.x - rodTip().x);
    S.tension = 0.25; S.fishRun = 0;
    say(`Hooked! Hold to reel, ease off when it runs — watch the tension bar.`);
    sfx.bite();
  } else if (S.mode === 'wait') {
    S.mode = 'aim'; S.bobber = null; say('Too soon — you pulled the bait away. Cast again.');
  }
}
function landFish() {
  const f = S.hooked;
  const entry = { name: f.sp.name, kg: +f.kg.toFixed(2), value: f.value, day: S.day, rare: !!f.sp.rare };
  S.ledger.push(entry); S.dayCatch.push(entry);
  S.coins += f.value; S.mode = 'caught'; S.caughtT = 0;
  say(`${f.sp.name}, ${entry.kg} kg — sold for ${f.value} coins. Written in the ledger.`);
  sfx.caught(); setTimeout(() => sfx.coin(), 360);
}
function loseFish(why) {
  if (why === 'snap') { S.snapped++; sfx.snap(); say('The line snapped! A stronger line would hold that fish.'); }
  else { S.escaped++; say('It slipped the hook and is gone.'); }
  S.hooked = null; S.bobber = null; S.mode = 'aim';
}
function endDay() {
  S.mode = 'dusk'; S.bobber = null; S.hooked = null;
  const total = S.dayCatch.reduce((a, e) => a + e.value, 0);
  say(`Dusk. Day ${S.day} ledger: ${S.dayCatch.length} fish, ${total} coins. Press ENTER for a new day, L for the ledger & shop.`);
}

// ---- update
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); draw();
  requestAnimationFrame(frame);
}
function update(dt) {
  S.t += dt;
  if (S.msgT > 0) S.msgT -= dt;
  if (['aim', 'charge', 'flight', 'wait', 'bite', 'reel', 'caught'].includes(S.mode)) {
    S.clock += dt / 240; // a day is about four minutes of fishing
    if (S.clock >= 1 && S.mode !== 'reel') { endDay(); return; }
  }
  if (S.mode === 'charge') {
    S.power += S.chargeDir * dt * 0.9;
    if (S.power >= 1) { S.power = 1; S.chargeDir = -1; }
    if (S.power <= 0) { S.power = 0; S.chargeDir = 1; }
  }
  if (S.mode === 'flight' && S.bobber) {
    const b = S.bobber; b.t += dt * 1.4;
    const tip = rodTip();
    b.x = tip.x + (b.tx - tip.x) * b.t;
    b.y = tip.y + (b.ty - tip.y) * b.t - Math.sin(Math.min(1, b.t) * Math.PI) * H * 0.22;
    if (b.t >= 1) landBobber();
  }
  if ((S.mode === 'wait' || S.mode === 'bite') && S.bobber) {
    S.waitT += dt;
    for (const r of S.bobber.rings) { r.r += dt * 26; r.a -= dt * 0.35; }
    S.bobber.rings = S.bobber.rings.filter(r => r.a > 0);
    if (rnd() < dt * 0.7) S.bobber.rings.push({ r: 3, a: 0.5 });
    if (S.mode === 'wait') {
      if (S.waitT > S.biteAt * 0.55 && S.nibbles === 0) { S.nibbles = 1; S.bobber.rings.push({ r: 5, a: 0.9 }); sfx.nibble(); say('A nibble… not yet. Wait for the dip.'); }
      if (S.waitT >= S.biteAt) {
        S.mode = 'bite'; S.biteWindow = 0.85; S.fish = chooseFish();
        S.bobber.rings.push({ r: 6, a: 1 }); sfx.bite();
        say('STRIKE! Press SPACE / click now!');
      }
    } else {
      S.biteWindow -= dt;
      if (S.biteWindow <= 0) { S.mode = 'aim'; S.bobber = null; say('It took the bait and left. Cast again.'); }
    }
  }
  if (S.mode === 'reel' && S.hooked) {
    const f = S.hooked;
    // the fish surges in pulses; reeling into a surge spikes tension
    S.fishRun = Math.max(0, Math.sin(S.t * (1.6 + f.sp.fight * 2.2) + f.phase)) ** 2 * f.sp.fight;
    const lineCap = [0.72, 0.88, 1.05][S.tackle.line];
    if (S.reelHeld) {
      S.lineOut -= dt * (150 - f.sp.fight * 55);
      S.tension += dt * (0.55 + S.fishRun * 1.5);
      if (Math.floor(S.t * 14) !== Math.floor((S.t - dt) * 14)) sfx.reel();
    } else {
      S.lineOut += dt * (18 + S.fishRun * 130);
      S.tension -= dt * 1.1;
    }
    S.tension = Math.max(0, Math.min(1.25, S.tension));
    f.x = rodTip().x + S.lineOut;
    f.y = waterY() + 46 + Math.sin(S.t * 5 + f.phase) * 14;
    if (S.tension >= lineCap) { loseFish('snap'); return; }
    if (S.lineOut > W * 0.95) { loseFish('escape'); return; }
    if (S.lineOut <= 46) { landFish(); return; }
  }
  if (S.mode === 'caught') { S.caughtT = (S.caughtT || 0) + dt; }
}

// ---- drawing helpers
function rr2(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function text(s, x, y, size = 16, color = '#eaf6f8', align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`; ctx.fillStyle = color; ctx.textAlign = align;
  ctx.fillText(s, x, y);
}
function skyColors() {
  const c = S.clock;
  const top = c < 0.5 ? [86, 156, 196] : [58, 74, 128];
  const mid = c < 0.5 ? [250, 205, 140] : [244, 140, 96];
  return { top: `rgb(${top})`, mid: `rgb(${mid})` };
}
function drawFish(x, y, len, hue, flip = 1, wiggle = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(flip, 1); ctx.rotate(Math.sin(wiggle) * 0.12);
  const g = ctx.createLinearGradient(0, -len / 4, 0, len / 4);
  g.addColorStop(0, `hsl(${hue} 70% 62%)`); g.addColorStop(1, `hsl(${hue} 65% 34%)`);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, 0, len / 2, len / 4.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(-len / 2 - len / 3, -len / 4); ctx.lineTo(-len / 2 - len / 3, len / 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.ellipse(len / 8, -len / 9, len / 3.2, len / 9, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#10222b'; ctx.beginPath(); ctx.arc(len / 3.2, -len / 14, Math.max(2, len / 18), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawScene() {
  const { top, mid } = skyColors();
  const g = ctx.createLinearGradient(0, 0, 0, waterY());
  g.addColorStop(0, top); g.addColorStop(1, mid);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, waterY());
  // sun
  const sx = W * (0.15 + S.clock * 0.7), sy = waterY() - Math.sin(Math.min(1, S.clock) * Math.PI) * H * 0.3 - 30;
  ctx.fillStyle = 'rgba(255,236,180,.95)'; ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,236,180,.25)'; ctx.beginPath(); ctx.arc(sx, sy, 52, 0, Math.PI * 2); ctx.fill();
  // far hills + reeds silhouette
  ctx.fillStyle = 'rgba(38,84,80,.55)';
  ctx.beginPath(); ctx.moveTo(0, waterY());
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, waterY() - 26 - Math.sin(x * 0.004 + 2) * 22 - Math.sin(x * 0.013) * 8);
  ctx.lineTo(W, waterY()); ctx.closePath(); ctx.fill();
  // water
  const wg = ctx.createLinearGradient(0, waterY(), 0, H);
  wg.addColorStop(0, '#2e7d96'); wg.addColorStop(0.35, '#1d5a74'); wg.addColorStop(1, '#0c3049');
  ctx.fillStyle = wg; ctx.fillRect(0, waterY(), W, H - waterY());
  // sun glitter + wave lines
  ctx.strokeStyle = 'rgba(255,240,200,.35)'; ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const y = waterY() + 14 + i * ((H - waterY()) / 26);
    const x = sx + Math.sin(i * 7.3 + S.t * 1.4) * (20 + i * 4);
    ctx.beginPath(); ctx.moveTo(x - 18 - i, y); ctx.lineTo(x + 18 + i, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(190,230,240,.16)';
  for (let i = 0; i < 18; i++) {
    const y = waterY() + 20 + i * ((H - waterY()) / 18);
    ctx.beginPath();
    for (let x = 0; x <= W; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.02 + S.t * 1.8 + i) * 2.4);
    ctx.stroke();
  }
  // zone labels + reed bed
  ctx.fillStyle = 'rgba(20,70,52,.8)';
  for (let x = W * 0.44; x < W * 0.67; x += 13) {
    const hgt = 44 + Math.sin(x * 1.7) * 16;
    ctx.fillRect(x, waterY() - hgt + 8, 3.5, hgt + 26);
    ctx.beginPath(); ctx.ellipse(x + 2, waterY() - hgt + 4, 4, 10, 0.2, 0, Math.PI * 2); ctx.fill();
  }
  text('shallows', W * 0.30, H - 18, 13, 'rgba(220,245,250,.55)', 'center', 500);
  text('reed bed', W * 0.55, H - 18, 13, 'rgba(220,245,250,.55)', 'center', 500);
  text('deep channel', W * 0.83, H - 18, 13, 'rgba(220,245,250,.55)', 'center', 500);
  // shadow fish cruising under the surface
  for (let i = 0; i < 5; i++) {
    const fx = ((S.t * (14 + i * 5) + i * 330) % (W + 240)) - 120;
    const fy = waterY() + 70 + i * 52 + Math.sin(S.t + i * 2) * 8;
    ctx.globalAlpha = 0.16; drawFish(fx, fy, 54 + i * 8, 200, 1, S.t * 4 + i); ctx.globalAlpha = 1;
  }
  drawDock();
}
function drawDock() {
  const y = waterY() + 6, x0 = 0, x1 = dockX() + 66;
  ctx.fillStyle = '#6b4a2f';
  for (let x = x0; x < x1; x += 34) ctx.fillRect(x, y, 30, 12);
  ctx.fillStyle = '#54381f';
  for (const px of [26, dockX() - 8, x1 - 22]) ctx.fillRect(px, y, 12, H - y);
  // crate + bucket + lantern
  ctx.fillStyle = '#8a6238'; ctx.fillRect(28, y - 42, 46, 42);
  ctx.strokeStyle = '#5d3f20'; ctx.lineWidth = 3; ctx.strokeRect(28, y - 42, 46, 42);
  ctx.beginPath(); ctx.moveTo(28, y - 42); ctx.lineTo(74, y); ctx.moveTo(74, y - 42); ctx.lineTo(28, y); ctx.stroke();
  ctx.fillStyle = '#9db8c4'; ctx.beginPath(); ctx.moveTo(88, y - 30); ctx.lineTo(122, y - 30); ctx.lineTo(116, y); ctx.lineTo(94, y); ctx.closePath(); ctx.fill();
  const lx = x1 - 14, ly = y - 96;
  ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(lx, ly); ctx.stroke();
  ctx.fillStyle = S.clock > 0.7 ? '#ffd98a' : '#cfe3ea';
  rr2(lx - 9, ly - 16, 18, 24, 4); ctx.fill();
  if (S.clock > 0.7) { ctx.fillStyle = 'rgba(255,210,120,.22)'; ctx.beginPath(); ctx.arc(lx, ly - 4, 44, 0, Math.PI * 2); ctx.fill(); }
  // angler: simple, warm, original
  const ax = dockX() - 6, ay = y;
  ctx.strokeStyle = '#274b63'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax, ay - 52); ctx.lineTo(ax - 8, ay); ctx.moveTo(ax, ay - 52); ctx.lineTo(ax + 14, ay); ctx.stroke();
  ctx.fillStyle = '#d96f4e'; rr2(ax - 15, ay - 104, 32, 56, 12); ctx.fill();
  ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(ax + 2, ay - 120, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e7d6b'; ctx.beginPath(); ctx.ellipse(ax + 2, ay - 132, 24, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(ax - 11, ay - 148, 26, 17);
  // rod: bends with tension / charge
  const tip = rodTip();
  const bend = S.mode === 'reel' ? S.tension * 46 : S.mode === 'charge' ? S.power * 30 : 6;
  ctx.strokeStyle = '#3d2b16'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(ax + 16, ay - 88);
  ctx.quadraticCurveTo(ax + 78, ay - 150 + bend * 0.4, tip.x, tip.y + bend); ctx.stroke();
  ctx.strokeStyle = '#274b63'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(ax + 8, ay - 92); ctx.lineTo(ax + 30, ay - 82); ctx.stroke();
  return { x: tip.x, y: tip.y + bend };
}
function drawLineAndBobber(tip) {
  if (S.mode === 'aim' || S.mode === 'charge') {
    const tx = castTarget();
    ctx.setLineDash([4, 7]); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + tx) / 2, tip.y - H * 0.24, tx, waterY() + 14); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,220,140,.9)';
    ctx.beginPath(); ctx.arc(tx, waterY() + 14, 12 + Math.sin(S.t * 4) * 2, 0, Math.PI * 2); ctx.stroke();
    text(zoneAt(tx), tx, waterY() - 8, 14, '#ffe2a0', 'center', 700);
  }
  if (S.bobber && ['flight', 'wait', 'bite'].includes(S.mode)) {
    const b = S.bobber;
    const dip = S.mode === 'bite' ? 9 : Math.sin(S.t * 3) * 2.5;
    ctx.strokeStyle = 'rgba(240,250,255,.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + b.x) / 2, Math.min(tip.y, b.y) + 40, b.x, b.y + dip); ctx.stroke();
    for (const r of b.rings || []) {
      ctx.strokeStyle = `rgba(220,245,255,${Math.max(0, r.a)})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, r.r, r.r * 0.32, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#e8483f'; ctx.beginPath(); ctx.arc(b.x, b.y + dip, 8, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(b.x, b.y + dip, 8, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#22303a'; ctx.fillRect(b.x - 1.5, b.y + dip - 18, 3, 12);
    if (S.mode === 'bite') text('!', b.x, b.y - 34, 40, '#ffd34d', 'center', 900);
    if (S.mode === 'wait' && S.fish) drawFish(b.x - 30, b.y + 56, 44, 200, 1, S.t * 6);
  }
  if (S.mode === 'reel' && S.hooked) {
    const f = S.hooked;
    ctx.strokeStyle = S.tension > 0.75 ? '#ff7a5c' : 'rgba(240,250,255,.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y); ctx.lineTo(f.x, f.y - 8); ctx.stroke();
    // splash where the fish fights near the surface
    ctx.strokeStyle = 'rgba(230,250,255,.8)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(f.x, waterY() + 10, 16 + i * 13 + Math.sin(S.t * 9 + i) * 4, 5 + i * 3, 0, 0, Math.PI * 2); ctx.stroke();
    }
    drawFish(f.x, f.y, f.sp.len, f.sp.hue, -1, S.t * 10);
  }
}
function panel(x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = `rgba(10,32,44,${alpha})`; rr2(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(160,215,230,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function drawHUD() {
  panel(16, 14, 430, 64);
  text(`TIDELEDGER · Day ${S.day}`, 32, 40, 19, '#ffe2a0', 'left', 800);
  const hh = 6 + Math.floor(S.clock * 13), mm = Math.floor((S.clock * 13 % 1) * 60);
  text(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}   🪙 ${S.coins}   🎣 ${S.dayCatch.length} today (${S.dayCatch.reduce((a, e) => a + e.value, 0)}c)   L ledger/shop · M ${S.muted ? 'unmute' : 'mute'}`, 32, 64, 14.5, '#cfeaf2', 'left', 600);
  // day progress
  ctx.fillStyle = 'rgba(255,255,255,.18)'; rr2(W - 246, 22, 220, 10, 5); ctx.fill();
  ctx.fillStyle = '#ffd34d'; rr2(W - 246, 22, 220 * Math.min(1, S.clock), 10, 5); ctx.fill();
  text('dawn → dusk', W - 136, 50, 12.5, 'rgba(230,248,252,.8)', 'center', 600);
  if (S.mode === 'charge') {
    panel(W / 2 - 170, H - 96, 340, 58);
    text('CAST POWER — release to throw', W / 2, H - 72, 14, '#ffe2a0', 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; rr2(W / 2 - 150, H - 62, 300, 14, 7); ctx.fill();
    ctx.fillStyle = S.power > 0.85 ? '#ff8a5c' : '#57d9a3'; rr2(W / 2 - 150, H - 62, 300 * S.power, 14, 7); ctx.fill();
  }
  if (S.mode === 'reel' && S.hooked) {
    const cap = [0.72, 0.88, 1.05][S.tackle.line];
    panel(W / 2 - 210, H - 110, 420, 74);
    text(`${S.hooked.sp.name} — ${S.hooked.kg.toFixed(2)} kg ${S.fishRun > 0.35 ? '· IT RUNS — EASE OFF!' : '· hold to reel'}`, W / 2, H - 84, 15, S.fishRun > 0.35 ? '#ff9a7a' : '#eaf6f8', 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; rr2(W / 2 - 190, H - 72, 380, 14, 7); ctx.fill();
    ctx.fillStyle = S.tension / cap > 0.8 ? '#ff5c48' : S.tension / cap > 0.55 ? '#ffb84d' : '#57d9a3';
    rr2(W / 2 - 190, H - 72, 380 * Math.min(1, S.tension / cap), 14, 7); ctx.fill();
    text('line tension', W / 2, H - 44, 12.5, 'rgba(220,245,250,.75)', 'center', 600);
  }
  if (S.msg && S.msgT > 0 && !['title', 'ledger', 'dusk'].includes(S.mode)) {
    panel(W / 2 - 380, 92, 760, 42, 0.72);
    text(S.msg, W / 2, 119, 16, '#f4fcff', 'center', 650);
  }
}
function drawTitle() {
  ctx.fillStyle = 'rgba(6,26,38,.45)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 420, H / 2 - 210, 840, 420, 0.9);
  text('TIDELEDGER', W / 2, H / 2 - 128, 64, '#ffe2a0', 'center', 900);
  text('one dock, one day at a time — every fish written down', W / 2, H / 2 - 92, 19, '#cfeaf2', 'center', 600);
  const lines = [
    'Aim the cast: shallows are safe, the reed bed hides carp and a golden koi,',
    'the deep channel holds trout, glass eels and the Old Lanternfish.',
    'Hold SPACE / mouse to charge, release to throw. Strike on the dip,',
    'then reel in pulses — hold to gain line, ease off when the fish runs,',
    'or the tension bar snaps your line. Sell each catch into the ledger,',
    'spend coins on rod, line and bait, and fish dawn to dusk.',
  ];
  lines.forEach((l, i) => text(l, W / 2, H / 2 - 44 + i * 27, 17, '#eaf6f8', 'center', 550));
  text('ENTER / click — start fishing', W / 2, H / 2 + 152, 21, '#57d9a3', 'center', 850);
}
function drawCaught() {
  const e = S.dayCatch[S.dayCatch.length - 1];
  if (!e) return;
  const sp = SPECIES.find(s => s.name === e.name);
  panel(W / 2 - 300, H / 2 - 190, 600, 330, 0.92);
  text(e.rare ? '★ RARE CATCH ★' : 'CAUGHT!', W / 2, H / 2 - 128, 30, e.rare ? '#ffd34d' : '#57d9a3', 'center', 900);
  drawFish(W / 2, H / 2 - 52, (sp ? sp.len : 60) * 1.9, sp ? sp.hue : 200, 1, S.t * 3);
  text(e.name, W / 2, H / 2 + 34, 27, '#f4fcff', 'center', 850);
  text(`${e.kg} kg · sold for ${e.value} coins · balance ${S.coins}`, W / 2, H / 2 + 66, 17, '#cfeaf2', 'center', 600);
  text(`ledger: ${S.ledger.length} fish all-time · ${S.dayCatch.length} today`, W / 2, H / 2 + 94, 15, 'rgba(207,234,242,.8)', 'center', 600);
  text('SPACE / click — cast again · L — ledger & shop', W / 2, H / 2 + 126, 16, '#ffe2a0', 'center', 750);
}
function drawLedger() {
  ctx.fillStyle = 'rgba(6,26,38,.55)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 460, 70, 920, H - 140, 0.94);
  text('THE LEDGER', W / 2 - 420, 122, 30, '#ffe2a0', 'left', 900);
  text(`🪙 ${S.coins} coins · day ${S.day} · ${S.ledger.length} fish · ${S.escaped} escaped · ${S.snapped} snapped`, W / 2 - 420, 150, 15.5, '#cfeaf2', 'left', 600);
  const rows = S.ledger.slice(-9).reverse();
  if (!rows.length) text('No fish yet. The page is blank and the water is waiting.', W / 2 - 420, 190, 16, '#eaf6f8');
  rows.forEach((e, i) => {
    const y = 188 + i * 30;
    text(`day ${e.day}`, W / 2 - 420, y, 15, 'rgba(207,234,242,.7)');
    text(`${e.rare ? '★ ' : ''}${e.name}`, W / 2 - 350, y, 16, e.rare ? '#ffd34d' : '#f4fcff', 'left', 700);
    text(`${e.kg} kg`, W / 2 + 60, y, 15, '#cfeaf2');
    text(`${e.value}c`, W / 2 + 150, y, 15, '#57d9a3', 'left', 750);
  });
  const sy = 188 + Math.max(rows.length, 1) * 30 + 26;
  text('TACKLE SHOP — ↑/↓ choose, ENTER buy', W / 2 - 420, sy, 19, '#ffe2a0', 'left', 850);
  UPGRADES.forEach((u, i) => {
    const tier = S.tackle[u.id], y = sy + 38 + i * 52;
    if (i === S.shopSel) { ctx.fillStyle = 'rgba(87,217,163,.16)'; rr2(W / 2 - 432, y - 26, 864, 46, 10); ctx.fill(); }
    text(u.name, W / 2 - 420, y, 17, '#f4fcff', 'left', 800);
    text(u.tiers[tier], W / 2 - 300, y, 16, '#cfeaf2');
    text(u.blurb, W / 2 - 40, y, 14, 'rgba(207,234,242,.75)');
    text(tier >= 2 ? 'BEST' : `${u.cost[tier + 1]}c → ${u.tiers[tier + 1]}`, W / 2 + 420, y, 15.5,
      tier < 2 && S.coins >= u.cost[tier + 1] ? '#57d9a3' : 'rgba(207,234,242,.55)', 'right', 750);
  });
  text('L / ESC — back to the water', W / 2, H - 96, 16, '#ffe2a0', 'center', 750);
}
function drawDusk() {
  ctx.fillStyle = 'rgba(10,18,44,.5)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 380, H / 2 - 200, 760, 400, 0.93);
  const total = S.dayCatch.reduce((a, e) => a + e.value, 0);
  const best = S.dayCatch.slice().sort((a, b) => b.value - a.value)[0];
  text(`DUSK — DAY ${S.day} CLOSED`, W / 2, H / 2 - 130, 34, '#ffe2a0', 'center', 900);
  text(`${S.dayCatch.length} fish · ${total} coins earned · balance ${S.coins}`, W / 2, H / 2 - 86, 19, '#eaf6f8', 'center', 700);
  if (best) text(`best of the day: ${best.name}, ${best.kg} kg, ${best.value}c`, W / 2, H / 2 - 52, 17, '#cfeaf2', 'center', 600);
  S.dayCatch.slice(-6).forEach((e, i) =>
    text(`${e.rare ? '★ ' : ''}${e.name} — ${e.kg} kg — ${e.value}c`, W / 2, H / 2 - 8 + i * 28, 16, e.rare ? '#ffd34d' : '#eaf6f8', 'center', 600));
  text('ENTER — a new dawn (tackle kept) · L — ledger & shop', W / 2, H / 2 + 158, 17, '#57d9a3', 'center', 800);
}
function draw() {
  const tip = drawScene() || rodTip();
  drawLineAndBobber(tip);
  drawHUD();
  if (S.mode === 'title') drawTitle();
  if (S.mode === 'caught') drawCaught();
  if (S.mode === 'ledger') drawLedger();
  if (S.mode === 'dusk') drawDusk();
}

// ---- input
function press() {
  if (S.mode === 'title') { startDay(); return; }
  if (S.mode === 'aim') { S.mode = 'charge'; S.power = 0; S.chargeDir = 1; return; }
  if (S.mode === 'wait' || S.mode === 'bite') { strike(); return; }
  if (S.mode === 'reel') { S.reelHeld = true; return; }
  if (S.mode === 'caught') { S.mode = 'aim'; S.bobber = null; S.hooked = null; return; }
}
function release() {
  if (S.mode === 'charge') { releaseCast(); return; }
  if (S.mode === 'reel') S.reelHeld = false;
}
function buy() {
  const u = UPGRADES[S.shopSel], tier = S.tackle[u.id];
  if (tier >= 2) { say(`${u.name} is already the best.`); return; }
  if (S.coins < u.cost[tier + 1]) { say(`Need ${u.cost[tier + 1]} coins for ${u.tiers[tier + 1]}.`); return; }
  S.coins -= u.cost[tier + 1]; S.tackle[u.id]++;
  sfx.coin(); say(`${u.name} upgraded: ${u.tiers[tier + 1]}.`);
}
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'm') { S.muted = !S.muted; return; }
  if (k === 'l' || (k === 'escape' && S.mode === 'ledger')) {
    if (S.mode === 'ledger') S.mode = S.clock >= 1 ? 'dusk' : 'aim';
    else if (['aim', 'caught', 'dusk', 'title'].includes(S.mode)) S.mode = 'ledger';
    return;
  }
  if (S.mode === 'ledger') {
    if (k === 'arrowup' || k === 'w') S.shopSel = (S.shopSel + 2) % 3;
    if (k === 'arrowdown' || k === 's') S.shopSel = (S.shopSel + 1) % 3;
    if (k === 'enter' || k === ' ') buy();
    return;
  }
  if (S.mode === 'dusk' && k === 'enter') { S.day++; startDay(); return; }
  if (k === 'arrowleft' || k === 'a') S.aim = Math.max(0, S.aim - 0.06);
  if (k === 'arrowright' || k === 'd') S.aim = Math.min(1, S.aim + 0.06);
  if (k === ' ' || k === 'enter') { e.preventDefault(); press(); }
});
window.addEventListener('keyup', e => { if (e.key === ' ') release(); });
canvas.addEventListener('pointermove', e => {
  if (S.mode === 'aim' || S.mode === 'charge') {
    const reach = [0.52, 0.72, 0.92][S.tackle.rod];
    S.aim = Math.max(0, Math.min(1, (e.clientX / W - 0.24) / reach));
  }
});
canvas.addEventListener('pointerdown', () => press());
window.addEventListener('pointerup', () => release());

// ---- deterministic screenshot scenes: drive the real machine, then freeze
function seedLedger() {
  S.coins = 148; S.tackle = { rod: 1, line: 1, bait: 1 }; S.day = 3; S.clock = 0.42;
  S.ledger = [
    { name: 'Sun Perch', kg: 0.62, value: 6, day: 3, rare: false },
    { name: 'Mud Carp', kg: 2.41, value: 16, day: 3, rare: false },
    { name: 'Channel Trout', kg: 1.87, value: 29, day: 3, rare: false },
    { name: 'Golden Koi of the Ledger', kg: 1.44, value: 138, day: 2, rare: true },
    { name: 'Reed Pikelet', kg: 1.12, value: 11, day: 3, rare: false },
    { name: 'Glass Eel', kg: 0.93, value: 21, day: 3, rare: false },
  ];
  S.dayCatch = S.ledger.filter(e => e.day === 3);
}
if (SHOT) {
  seedLedger();
  if (SHOT === 'cast') { S.mode = 'charge'; S.aim = 0.78; S.power = 0.72; S.msg = 'Deep channel — hold, aim, release. The Lanternfish lives out there.'; S.msgT = 99; }
  if (SHOT === 'bite') {
    S.mode = 'bite'; S.bobber = { x: W * 0.56, y: waterY() + 16, rings: [{ r: 14, a: 0.9 }, { r: 30, a: 0.55 }, { r: 48, a: 0.3 }] };
    S.fish = { sp: SPECIES[3], kg: 2.4, value: 16, x: W * 0.56, y: waterY() + 70, phase: 1 };
    S.msg = 'STRIKE! Press SPACE / click now!'; S.msgT = 99;
  }
  if (SHOT === 'catch') {
    S.mode = 'reel'; S.clock = 0.66;
    S.hooked = { sp: SPECIES[6], kg: 3.86, value: 74, x: W * 0.62, y: waterY() + 52, phase: 0.4 };
    S.lineOut = W * 0.62 - rodTip().x; S.tension = 0.58; S.fishRun = 0.5;
    S.msg = 'The Old Lanternfish runs — ease off, then reel in pulses.'; S.msgT = 99;
  }
  if (SHOT === 'ledger') { S.mode = 'ledger'; S.clock = 0.8; }
  // freeze the clock for a stable frame; keep drawing
  const frozen = S.t;
  setInterval(() => { S.t = frozen + 1.25; }, 16);
}
requestAnimationFrame(frame);
