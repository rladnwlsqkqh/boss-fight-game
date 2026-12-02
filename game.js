'use strict';
// VEX-9 보스전 — 오리지널 탄막 회피 + 턴제 보스전
const W = 640, H = 480;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const FONT = 'monospace';
const font = px => `bold ${px}px ${FONT}`;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- 화면 크기 맞춤 ----------
function fit() {
  const pad = document.getElementById('pad');
  const padH = getComputedStyle(pad).display === 'none' ? 0 : pad.offsetHeight;
  const availW = window.innerWidth, availH = window.innerHeight - padH;
  const s = Math.min(availW / W, availH / H);
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
}
addEventListener('resize', fit);
fit();

// ---------- 입력 ----------
const keys = {}, pressed = {};
const MAP = {
  ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right',
  ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down',
  z: 'ok', Z: 'ok', Enter: 'ok', ' ': 'ok', x: 'back', X: 'back', Shift: 'back', Escape: 'back'
};
addEventListener('keydown', e => {
  const k = MAP[e.key]; if (!k) return;
  e.preventDefault(); audio.unlock();
  if (!keys[k]) pressed[k] = true;
  keys[k] = true;
});
addEventListener('keyup', e => { const k = MAP[e.key]; if (k) keys[k] = false; });
document.querySelectorAll('[data-k]').forEach(b => {
  const k = b.dataset.k;
  const on = e => { e.preventDefault(); audio.unlock(); if (!keys[k]) pressed[k] = true; keys[k] = true; };
  const off = e => { e.preventDefault(); keys[k] = false; };
  b.addEventListener('pointerdown', on);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, off));
});
cv.addEventListener('pointerdown', () => { audio.unlock(); if (G.phase === 'title' || G.phase === 'end' || G.phase === 'dead') pressed.ok = true; });
const take = k => { const v = pressed[k]; pressed[k] = false; return v; };

// ---------- 사운드 (전부 코드로 합성) ----------
const audio = {
  ac: null,
  unlock() {
    if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
    if (this.ac && this.ac.state === 'suspended') this.ac.resume();
  },
  tone(f, d, type = 'square', vol = .08, slide = 0, when = 0) {
    const ac = this.ac; if (!ac) return;
    const t = when || ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + d);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d + .02);
  }
};
const sfx = {
  move: () => audio.tone(660, .05, 'square', .05),
  select: () => audio.tone(880, .08, 'square', .06),
  text: () => audio.tone(rand(280, 340), .03, 'square', .025),
  hurt: () => audio.tone(240, .2, 'sawtooth', .12, -160),
  hit: () => audio.tone(130, .3, 'square', .15, -90),
  laser: () => audio.tone(950, .35, 'sawtooth', .05, -750),
  warn: () => audio.tone(1300, .06, 'triangle', .04),
  jump: () => audio.tone(420, .08, 'square', .035, 300),
  heal: () => { audio.tone(523, .1, 'square', .06); setTimeout(() => audio.tone(784, .16, 'square', .06), 90); },
  mode: () => audio.tone(200, .25, 'triangle', .1, 200),
  shatter: () => { audio.tone(500, .1, 'square', .1, -300); setTimeout(() => audio.tone(300, .4, 'sawtooth', .1, -250), 300); }
};
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
const music = {
  on: false, step: 0, next: 0, fast: false,
  bass: [40, 40, 52, 40, 43, 43, 55, 43, 38, 38, 50, 38, 45, 45, 57, 47],
  lead: [64, 0, 67, 71, 0, 69, 67, 0, 62, 0, 66, 69, 71, 0, 69, 66,
    64, 0, 67, 71, 0, 74, 72, 71, 69, 0, 67, 66, 64, 0, 0, 0],
  start() { this.on = true; this.step = 0; this.next = audio.ac ? audio.ac.currentTime + .1 : 0; },
  stop() { this.on = false; },
  update() {
    const ac = audio.ac; if (!this.on || !ac) return;
    const len = this.fast ? .12 : .15;
    if (this.next < ac.currentTime) this.next = ac.currentTime + .02;
    while (this.next < ac.currentTime + .12) {
      const t = this.next, i = this.step;
      audio.tone(midi(this.bass[i % 16]), len * .9, 'triangle', .09, 0, t);
      const l = this.lead[i % 32];
      if (l) audio.tone(midi(l + (this.fast ? 12 : 0)), len * .8, 'square', .025, 0, t);
      if (i % 4 === 0) audio.tone(90, .06, 'sine', .12, -50, t);
      if (i % 4 === 2) audio.tone(3000, .02, 'square', .015, 0, t);
      this.next += len; this.step++;
    }
  }
};

// ---------- 게임 상태 ----------
const BOX_BOTTOM = 388;
let G;
function newGame() {
  G = {
    phase: 'title', t: 0, hp: 60, maxHp: 60, burn: 0, burnT: 0, turn: 0, shake: 0,
    boss: { hp: 1500, max: 1500, calm: 0, shakeT: 0, phase2: false, fade: 1, dmg: null, showBar: 0 },
    items: [
      { n: '태엽 쿠키', h: 25 }, { n: '태엽 쿠키', h: 25 }, { n: '전기 사탕', h: 15 },
      { n: '전기 사탕', h: 15 }, { n: '구리 파이', h: 40 }, { n: '구리 파이', h: 40 }
    ],
    menuSel: 0, sub: null, subSel: 0,
    text: '', shown: 0, next: null,
    bubble: '', bShown: 0, bNext: null,
    aim: null, slashT: 0, attack: null, bullets: [],
    player: { x: 320, y: 320, r: 5, vy: 0, ground: false, iframes: 0, mode: 'free', flash: 0 },
    box: { x: 40, y: 253, w: 560, h: 135, tw: 560, th: 135 },
    deadT: 0, endType: null
  };
}
newGame();
const shake = v => { G.shake = Math.max(G.shake, v); };
const bb = () => ({ x: 320 - G.box.tw / 2, y: BOX_BOTTOM - G.box.th, w: G.box.tw, h: G.box.th });

// ---------- 탄막 ----------
function circRect(cx, cy, r, x, y, w, h) {
  const nx = clamp(cx, x, x + w), ny = clamp(cy, y, y + h);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}
class Block {
  constructor(o) { Object.assign(this, { vx: 0, vy: 0, life: 5, t: 0, clip: true, nut: false }, o); }
  update(dt) { this.x += this.vx * dt; this.y += this.vy * dt; this.t += dt; if (this.t > this.life) this.dead = true; }
  draw() {
    ctx.fillStyle = '#fff'; ctx.fillRect(this.x, this.y, this.w, this.h);
    ctx.fillStyle = '#000';
    if (this.nut) {
      ctx.beginPath(); ctx.arc(this.x + this.w / 2, this.y + this.h / 2, this.w / 4, 0, 7); ctx.fill();
    } else if (this.w < this.h) {
      for (let y = this.y + 8; y < this.y + this.h - 4; y += 16) ctx.fillRect(this.x + 3, y, this.w - 6, 3);
    }
  }
  hits(p) { return circRect(p.x, p.y, p.r, this.x, this.y, this.w, this.h); }
}
class Laser {
  constructor(o) { Object.assign(this, { warn: .7, fire: .35, width: 26, t: 0, clip: false }, o); sfx.warn(); }
  update(dt) {
    const b = this.t; this.t += dt;
    if (b < this.warn && this.t >= this.warn) { sfx.laser(); shake(4); }
    if (this.t > this.warn + this.fire) this.dead = true;
  }
  scale() {
    if (this.t < this.warn) return 0;
    const k = this.t - this.warn;
    if (k < .05) return k / .05;
    return clamp((this.fire - k) / .2, 0, 1);
  }
  draw() {
    const b = G.box, h = this.dir === 'h';
    const a0 = h ? b.x - 30 : b.y - 30, a1 = h ? b.x + b.w + 30 : b.y + b.h + 30;
    // 드론
    ctx.fillStyle = '#ff4d4d';
    for (const e of [a0, a1]) {
      ctx.save(); ctx.translate(h ? e : this.pos, h ? this.pos : e); ctx.rotate(G.t * 4);
      ctx.fillRect(-9, -9, 18, 18); ctx.fillStyle = '#000'; ctx.fillRect(-4, -4, 8, 8); ctx.restore();
      ctx.fillStyle = '#ff4d4d';
    }
    if (this.t < this.warn) {
      if (Math.floor(this.t * 16) % 2) return;
      ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath();
      if (h) { ctx.moveTo(a0, this.pos); ctx.lineTo(a1, this.pos); } else { ctx.moveTo(this.pos, a0); ctx.lineTo(this.pos, a1); }
      ctx.stroke(); ctx.setLineDash([]);
      return;
    }
    const w = this.width * this.scale();
    ctx.fillStyle = 'rgba(120,230,255,.5)';
    if (h) ctx.fillRect(a0, this.pos - w / 2 - 4, a1 - a0, w + 8); else ctx.fillRect(this.pos - w / 2 - 4, a0, w + 8, a1 - a0);
    ctx.fillStyle = '#fff';
    if (h) ctx.fillRect(a0, this.pos - w / 2, a1 - a0, w); else ctx.fillRect(this.pos - w / 2, a0, w, a1 - a0);
  }
  hits(p) {
    const s = this.scale(); if (s < .3) return false;
    const d = this.dir === 'h' ? Math.abs(p.y - this.pos) : Math.abs(p.x - this.pos);
    return d < this.width * s / 2 + p.r - 1;
  }
}
class Saw {
  constructor(o) { Object.assign(this, { r: 13, t: 0, life: 8, clip: true }, o); }
  update(dt) {
    const b = G.box; this.t += dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.x < b.x + this.r) { this.x = b.x + this.r; this.vx = Math.abs(this.vx); }
    if (this.x > b.x + b.w - this.r) { this.x = b.x + b.w - this.r; this.vx = -Math.abs(this.vx); }
    if (this.y < b.y + this.r) { this.y = b.y + this.r; this.vy = Math.abs(this.vy); }
    if (this.y > b.y + b.h - this.r) { this.y = b.y + b.h - this.r; this.vy = -Math.abs(this.vy); }
    if (this.t > this.life) this.dead = true;
  }
  draw() {
    const appear = clamp(this.t / .3, 0, 1);
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(this.t * 10); ctx.globalAlpha = appear;
    drawGear(0, 0, this.r, 8, '#fff', '#000');
    ctx.restore();
  }
  hits(p) { return this.t > .3 && Math.hypot(p.x - this.x, p.y - this.y) < this.r + p.r - 3; }
}
class Spike {
  constructor(o) { Object.assign(this, { t: 0, warn: .55, hold: .45, clip: true }, o); sfx.warn(); }
  cur() {
    const k = this.t - this.warn;
    if (k < 0) return 0;
    if (k < .08) return this.h * k / .08;
    if (k < .08 + this.hold) return this.h;
    return this.h * clamp(1 - (k - .08 - this.hold) / .15, 0, 1);
  }
  update(dt) {
    const b = this.t; this.t += dt;
    if (b < this.warn && this.t >= this.warn) { sfx.hit(); shake(3); }
    if (this.t > this.warn + .08 + this.hold + .15) this.dead = true;
  }
  draw() {
    const bot = G.box.y + G.box.h;
    if (this.t < this.warn) {
      ctx.strokeStyle = Math.floor(this.t * 14) % 2 ? '#ff4d4d' : '#ffd800'; ctx.lineWidth = 2;
      ctx.strokeRect(this.x + 1, bot - this.h, this.w - 2, this.h - 2);
      return;
    }
    const c = this.cur(), n = Math.max(1, Math.round(this.w / 12)), sw = this.w / n;
    ctx.fillStyle = '#fff'; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      ctx.moveTo(this.x + i * sw, bot); ctx.lineTo(this.x + i * sw + sw / 2, bot - c); ctx.lineTo(this.x + (i + 1) * sw, bot);
    }
    ctx.fill();
  }
  hits(p) {
    const c = this.cur(); if (c < 6) return false;
    const bot = G.box.y + G.box.h;
    return circRect(p.x, p.y, p.r, this.x + 3, bot - c + 6, this.w - 6, c - 6);
  }
}

// ---------- 공격 패턴 ----------
function A(w, h, mode, dur) {
  const a = { w, h, mode, dur, t: 0, ev: [] };
  a.at = (t, fn) => a.ev.push({ t, fn });
  a.every = (s, e, i, fn) => { let k = 0; for (let t = s; t < e; t += i) { const n = k++; a.at(t, () => fn(n)); } };
  return a;
}
function atkRain(L, s, dur = 6.5) {
  const a = A(220, 150, 'free', dur);
  a.every(.6, dur - .5, Math.max(.12, .28 - L * .02), () => {
    const b = bb();
    G.bullets.push(new Block({ x: b.x + 4 + Math.random() * (b.w - 22), y: b.y - 20, w: 14, h: 14, vy: rand(130, 190) * s, nut: true }));
  });
  return a;
}
function atkGates(L, s) {
  const a = A(280, 150, 'free', 7);
  a.every(.6, 6, Math.max(.5, .9 - L * .04), n => {
    const b = bb(), gap = Math.max(40, 56 - L * 2);
    const gy = b.y + 8 + Math.random() * (b.h - 16 - gap);
    const fromLeft = L > 2 && n % 2 === 1;
    const x = fromLeft ? b.x - 16 : b.x + b.w, vx = (fromLeft ? 1 : -1) * 170 * s;
    G.bullets.push(new Block({ x, y: b.y - 10, w: 14, h: gy - (b.y - 10), vx }),
      new Block({ x, y: gy + gap, w: 14, h: b.y + b.h + 10 - (gy + gap), vx }));
  });
  return a;
}
function atkPillars(L, s) {
  const a = A(320, 130, 'grav', 7);
  a.every(.7, 6.2, Math.max(.5, .75 - L * .03), n => {
    const b = bb();
    if (L > 1 && n % 3 === 2) {
      G.bullets.push(new Block({ x: b.x + b.w, y: b.y - 10, w: 12, h: b.h - 34 + 10, vx: -200 * s }));
    } else {
      const hgt = rand(16, 26 + Math.min(16, L * 2));
      G.bullets.push(new Block({ x: b.x + b.w, y: b.y + b.h - hgt, w: 12, h: hgt + 10, vx: -200 * s }));
    }
  });
  return a;
}
function atkLasers(L, s, dur = 6.5) {
  const a = A(220, 170, 'free', dur);
  a.every(.6, dur - 1, Math.max(.42, .8 - L * .04), n => {
    const b = bb(), cnt = L > 3 && n % 2 ? 2 : 1;
    for (let i = 0; i < cnt; i++) {
      const h = Math.random() < .5, aim = Math.random() < .5;
      const pos = h ? (aim ? G.player.y : rand(b.y + 15, b.y + b.h - 15)) : (aim ? G.player.x : rand(b.x + 15, b.x + b.w - 15));
      G.bullets.push(new Laser({ dir: h ? 'h' : 'v', pos, warn: Math.max(.45, .75 - L * .03) }));
    }
  });
  return a;
}
function atkSaws(L, s) {
  const a = A(240, 170, 'free', 7);
  const n = 2 + Math.min(3, Math.floor(L / 2));
  for (let i = 0; i < n; i++) a.at(.6 + i * .7, () => {
    const b = bb(), p = G.player;
    const x = p.x < 320 ? b.x + b.w - 20 : b.x + 20, y = p.y < b.y + b.h / 2 ? b.y + b.h - 20 : b.y + 20;
    const ang = Math.atan2(p.y - y, p.x - x) + rand(-.6, .6), sp = (110 + L * 8) * s;
    G.bullets.push(new Saw({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp }));
  });
  return a;
}
function atkSlam(L, s) {
  const a = A(340, 120, 'grav', 7);
  a.at(.3, () => { G.player.vy = 700; shake(6); sfx.hit(); });
  a.every(.9, 6.3, Math.max(.55, .9 - L * .04), n => {
    const b = bb(), w = 36, h = Math.min(44, 32 + L * 2);
    G.bullets.push(new Spike({ x: clamp(G.player.x - w / 2, b.x, b.x + b.w - w), w, h }));
    if (L > 2 && n % 2) G.bullets.push(new Spike({ x: rand(b.x, b.x + b.w - w), w, h: 32 }));
  });
  return a;
}
function combo(a, b) { a.ev.push(...b.ev); a.dur = Math.max(a.dur, b.dur); return a; }
const BASE = [atkRain, atkGates, atkPillars, atkLasers, atkSaws, atkSlam];
const COMBOS = [
  (L, s) => combo(atkLasers(L - 2, s), atkRain(Math.max(0, L - 5), s * .8)),
  (L, s) => combo(atkGates(L, s), atkSaws(0, s * .8)),
  (L, s) => combo(atkSlam(L - 2, s), atkRain(0, s * .6))
];
function buildAttack() {
  const i = G.turn, p2 = G.boss.phase2;
  const L = Math.floor(i / 2) + (p2 ? 3 : 0), s = Math.min(1.5, 1 + L * .04);
  if (!p2) return BASE[i % BASE.length](L, s);
  const pool = BASE.concat(COMBOS);
  return pool[Math.floor(Math.random() * pool.length)](L, s);
}

// ---------- 대사 ----------
const LINES = [
  '이 탑의 문은\n닫혀 있다.\n돌아가라.',
  '경고 2회째.\n태엽은 아직\n충분하다.',
  '…끈질기군.\n중력 장치를\n가동한다.',
  '레이저 드론\n출격.\n피할 수 있나?',
  '톱니는\n멈추지 않는다.',
  '바닥을\n조심해라.',
  '왜 아직\n서 있는 거지?',
  '계산이\n맞지 않는다…'
];
const LINES2 = [
  '과부하 모드.\n이제 봐주지\n않는다.',
  '시간이…\n빨라진다.',
  '너도… 지쳤겠지.\n나도 그렇다.',
  '멈출 수 없다.\n멈추는 법을\n모른다.'
];
const FLAVOR = [
  '톱니 도는 소리가 탑을 울린다.',
  'VEX-9의 눈이 붉게 깜박인다.',
  '기름 냄새가 난다.',
  'VEX-9가 관절을 삐걱거린다.',
  '어딘가에서 종이 한 번 울린다.'
];

// ---------- 흐름 ----------
function say(str, next) { G.phase = 'text'; G.text = str; G.shown = 0; G.next = next; }
function bossSay(str, next) { G.phase = 'bubble'; G.bubble = str; G.bShown = 0; G.bNext = next; }
function toMenu(flavor) {
  G.phase = 'menu'; G.box.tw = 560; G.box.th = 135; G.text = flavor; G.shown = 0;
  G.player.mode = 'free';
}
function bossTurn() {
  const ln = G.boss.phase2 ? LINES2[G.turn % LINES2.length] : LINES[G.turn % LINES.length];
  bossSay(ln, startDodge);
}
function startDodge() {
  const a = buildAttack();
  a.ev.sort((x, y) => x.t - y.t);
  G.attack = a; G.bullets = [];
  G.box.tw = a.w; G.box.th = a.h;
  const p = G.player;
  if (p.mode !== a.mode && a.mode === 'grav') { sfx.mode(); p.flash = .4; }
  p.mode = a.mode; p.x = 320; p.y = BOX_BOTTOM - a.h / 2; p.vy = 0; p.iframes = 0;
  G.phase = 'dodge';
}
function endDodge() {
  G.bullets = []; G.turn++;
  const f = G.boss.calm >= 3 ? 'VEX-9가 더 이상 싸우고 싶지 않아 보인다.' : FLAVOR[Math.floor(Math.random() * FLAVOR.length)];
  toMenu(f);
}
function hurt() {
  const p = G.player; if (p.iframes > 0) return;
  p.iframes = .45; G.hp -= 3; G.burn = Math.min(G.burn + 3, 30);
  sfx.hurt(); shake(5);
  if (G.hp <= 0) { G.hp = 0; G.phase = 'dead'; G.deadT = 0; music.stop(); sfx.shatter(); }
}
function strike(dmg) {
  G.phase = 'slash'; G.slashT = 0; G.aim.dmg = dmg; G.boss.showBar = 2;
}

// ---------- 업데이트 ----------
function typeTick(dt, key) {
  const full = key === 'b' ? G.bubble : G.text;
  const prop = key === 'b' ? 'bShown' : 'shown';
  if (G[prop] < full.length) {
    const before = Math.floor(G[prop]);
    G[prop] = Math.min(full.length, G[prop] + dt * 40);
    if (Math.floor(G[prop]) !== before && full[before] !== ' ' && full[before] !== '\n' && Math.floor(G[prop]) % 2 === 0) sfx.text();
  }
  return G[prop] >= full.length;
}
function updateBox(dt) {
  const b = G.box, k = Math.min(1, dt * 12);
  b.w += (b.tw - b.w) * k; b.h += (b.th - b.h) * k;
  if (Math.abs(b.w - b.tw) < .5) b.w = b.tw;
  if (Math.abs(b.h - b.th) < .5) b.h = b.th;
  b.x = 320 - b.w / 2; b.y = BOX_BOTTOM - b.h;
}
function updatePlayer(dt) {
  const p = G.player, b = G.box;
  const L = b.x + 5 + p.r, R = b.x + b.w - 5 - p.r, T = b.y + 5 + p.r, B = b.y + b.h - 5 - p.r;
  const dx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const sp = keys.back ? 80 : 150;
  p.x += dx * sp * dt;
  if (p.mode === 'free') {
    const dy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    p.y += dy * sp * dt;
  } else {
    if (keys.up && p.ground) { p.vy = -320; p.ground = false; sfx.jump(); }
    if (!keys.up && p.vy < -100) p.vy = -100;
    p.vy += 900 * dt; p.y += p.vy * dt;
    p.ground = false;
    if (p.y >= B) { p.y = B; p.vy = 0; p.ground = true; }
    if (p.y < T) { p.y = T; if (p.vy < 0) p.vy = 0; }
  }
  p.x = clamp(p.x, L, R); p.y = clamp(p.y, T, B);
  p.iframes = Math.max(0, p.iframes - dt);
}
function update(dt) {
  G.t += dt; music.update();
  G.shake = Math.max(0, G.shake - dt * 30);
  G.player.flash = Math.max(0, G.player.flash - dt);
  G.boss.shakeT = Math.max(0, G.boss.shakeT - dt);
  G.boss.showBar = Math.max(0, G.boss.showBar - dt);
  if (G.boss.dmg) { G.boss.dmg.t += dt; if (G.boss.dmg.t > 1.4) G.boss.dmg = null; }
  updateBox(dt);
  // 과열(지속 피해)
  if (G.burn > 0 && G.phase !== 'dead') {
    G.burnT += dt;
    while (G.burnT >= .25 && G.burn > 0) { G.burnT -= .25; G.burn--; if (G.hp > 1) G.hp--; }
  } else G.burnT = 0;

  switch (G.phase) {
    case 'title':
      if (take('ok')) { audio.unlock(); newGame(); music.start(); toMenu('VEX-9가 앞을 막아선다.'); sfx.select(); }
      break;
    case 'menu': {
      typeTick(dt);
      if (take('left')) { G.menuSel = (G.menuSel + 3) % 4; sfx.move(); }
      if (take('right')) { G.menuSel = (G.menuSel + 1) % 4; sfx.move(); }
      if (take('ok')) {
        sfx.select();
        const s = G.menuSel;
        if (s === 0) { G.phase = 'aim'; G.aim = { x: G.box.x + 10, done: false }; G.text = ''; }
        else if (s === 1) { G.sub = 'act'; G.subSel = 0; G.phase = 'sub'; }
        else if (s === 2) { if (G.items.length) { G.sub = 'item'; G.subSel = 0; G.phase = 'sub'; } }
        else { G.sub = 'spare'; G.subSel = 0; G.phase = 'sub'; }
      }
      break;
    }
    case 'sub': {
      const list = subList(), n = list.length;
      if (take('back')) { G.phase = 'menu'; break; }
      if (take('right') && G.subSel % 2 === 0 && G.subSel + 1 < n) { G.subSel++; sfx.move(); }
      if (take('left') && G.subSel % 2 === 1) { G.subSel--; sfx.move(); }
      if (take('down') && G.subSel + 2 < n) { G.subSel += 2; sfx.move(); }
      if (take('up') && G.subSel - 2 >= 0) { G.subSel -= 2; sfx.move(); }
      if (take('ok')) { sfx.select(); chooseSub(); }
      break;
    }
    case 'aim': {
      const b = G.box;
      G.aim.x += 480 * dt;
      if (G.aim.x > b.x + b.w - 8) { G.aim.miss = true; strike(0); break; }
      if (take('ok')) {
        const acc = 1 - Math.abs(G.aim.x - 320) / (b.w / 2);
        strike(Math.round(20 + 180 * acc * acc));
      }
      break;
    }
    case 'slash': {
      const before = G.slashT; G.slashT += dt;
      if (before < .5 && G.slashT >= .5) {
        const d = G.aim.dmg;
        G.boss.hp = Math.max(0, G.boss.hp - d);
        G.boss.dmg = { v: d ? d : '빗나감', t: 0 };
        if (d) { G.boss.shakeT = .5; sfx.hit(); }
      }
      if (G.slashT >= 1.5) {
        if (G.boss.hp <= 0) {
          music.stop();
          bossSay('…태엽이…\n다 풀렸…다…', () => { G.endType = 'destroy'; G.phase = 'end'; G.endT = 0; });
        } else if (!G.boss.phase2 && G.boss.hp <= G.boss.max / 2) {
          G.boss.phase2 = true; music.fast = true;
          bossSay('경고. 출력\n한계 해제.\n과부하 모드.', startDodge);
        } else bossTurn();
      }
      break;
    }
    case 'text':
      if (typeTick(dt) && take('ok')) G.next();
      else if (take('ok')) G.shown = G.text.length;
      break;
    case 'bubble':
      if (typeTick(dt, 'b') && take('ok')) G.bNext();
      else if (take('ok')) G.bShown = G.bubble.length;
      break;
    case 'dodge': {
      const a = G.attack; a.t += dt;
      while (a.ev.length && a.ev[0].t <= a.t) a.ev.shift().fn();
      updatePlayer(dt);
      for (const b of G.bullets) { b.update(dt); if (!b.dead && b.hits(G.player)) hurt(); }
      if (G.phase !== 'dodge') break;
      G.bullets = G.bullets.filter(b => !b.dead);
      if (a.t >= a.dur) endDodge();
      break;
    }
    case 'dead':
      G.deadT += dt;
      if (G.deadT > 1.5 && take('ok')) { newGame(); G.phase = 'title'; }
      break;
    case 'end':
      G.endT += dt;
      if (G.endT > 1 && take('ok')) { newGame(); G.phase = 'title'; }
      break;
  }
}
function subList() {
  if (G.sub === 'act') return ['살펴보기', '말 걸기'];
  if (G.sub === 'item') return G.items.map(i => i.n);
  return ['놓아주기'];
}
function chooseSub() {
  const i = G.subSel;
  if (G.sub === 'act') {
    if (i === 0) say('VEX-9 - 공격력 9 방어력 9\n낡은 시계탑을 지키는 경비 로봇.\n태엽이 풀릴 때까지 멈추지 않는다.', bossTurn);
    else {
      G.boss.calm++;
      const t = [
        '',
        '시계탑에 대해 물었다.\nVEX-9의 눈빛이 잠시 흔들린다.',
        '탑의 주인이 누구였는지 물었다.\n톱니 소리가 느려진다.',
        '이제 쉬어도 된다고 말했다.\nVEX-9가 무기를 내릴지 고민한다.'
      ];
      say(t[G.boss.calm] || 'VEX-9는 이미 네 말을 듣고 있다.', bossTurn);
    }
  } else if (G.sub === 'item') {
    const it = G.items.splice(i, 1)[0];
    G.hp = Math.min(G.maxHp, G.hp + it.h); G.burn = 0; sfx.heal();
    say(`${it.n}을(를) 먹었다.\nHP가 ${it.h} 회복됐다.`, bossTurn);
  } else {
    if (G.boss.calm >= 3) {
      music.stop();
      bossSay('…고맙다.\n이제야… 쉴 수\n있겠군.', () => { G.endType = 'spare'; G.phase = 'end'; G.endT = 0; });
    } else say('VEX-9는 아직 멈출 생각이 없다.', bossTurn);
  }
}

// ---------- 그리기 ----------
function drawGear(x, y, r, teeth, fill, hole) {
  ctx.fillStyle = fill; ctx.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = i / (teeth * 2) * Math.PI * 2, rr = i % 2 ? r * .78 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.fill();
  ctx.fillStyle = hole; ctx.beginPath(); ctx.arc(x, y, r * .3, 0, 7); ctx.fill();
}
function drawBoss(cx, cy) {
  const B = G.boss;
  const sp = B.phase2 ? 4 : 2;
  const bob = Math.sin(G.t * sp) * 3;
  const sx = B.shakeT > 0 ? Math.sin(G.t * 80) * 10 * B.shakeT : 0;
  ctx.save(); ctx.translate(cx + sx, cy + bob); ctx.globalAlpha = B.fade;
  const body = '#d8d8e0', dark = '#55556a';
  // 다리 받침
  ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(-40, 50); ctx.lineTo(40, 50); ctx.lineTo(28, 72); ctx.lineTo(-28, 72); ctx.fill();
  // 팔
  const arm = G.phase === 'dodge' ? Math.sin(G.t * 6) * .4 - .5 : Math.sin(G.t * 1.5) * .1;
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(s * 52, -10); ctx.rotate(s * arm);
    ctx.fillStyle = dark; ctx.fillRect(-7, 0, 14, 46);
    ctx.fillStyle = body; ctx.fillRect(-10, 42, 20, 14);
    ctx.restore();
    ctx.save(); ctx.translate(s * 50, -14); ctx.rotate(G.t * (B.phase2 ? 5 : 2) * s);
    drawGear(0, 0, 16, 8, '#b5b5c0', '#000'); ctx.restore();
  }
  // 몸통
  ctx.fillStyle = body; ctx.fillRect(-42, -30, 84, 82);
  ctx.fillStyle = '#000'; ctx.fillRect(-26, -16, 52, 44);
  ctx.save(); ctx.translate(0, 6); ctx.rotate(-G.t * (B.phase2 ? 4 : 1.5));
  drawGear(0, 0, 18, 10, B.phase2 ? '#ff9b2e' : '#ffd800', '#000'); ctx.restore();
  // 머리
  ctx.fillStyle = body; ctx.fillRect(-30, -76, 60, 42);
  ctx.fillStyle = '#000'; ctx.fillRect(-24, -64, 48, 14);
  const ex = Math.sin(G.t * (B.phase2 ? 3 : 1.2)) * 16;
  ctx.fillStyle = B.phase2 ? '#ff9b2e' : '#ff3b3b';
  ctx.fillRect(ex - 5, -62, 10, 10);
  // 안테나
  ctx.fillStyle = dark; ctx.fillRect(-2, -92, 4, 16);
  ctx.fillStyle = Math.floor(G.t * 2) % 2 ? '#ff3b3b' : '#550000';
  ctx.beginPath(); ctx.arc(0, -94, 5, 0, 7); ctx.fill();
  ctx.restore();
}
function wrapLines(str, maxW) {
  const out = [];
  for (const para of str.split('\n')) {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
    }
    out.push(line);
  }
  return out;
}
function drawCore(x, y, mode, alpha = 1) {
  ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha;
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = mode === 'grav' ? '#3b7bff' : '#ff2a2a';
  ctx.fillRect(-6, -6, 12, 12);
  ctx.fillStyle = '#fff'; ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
}
function drawHUD() {
  ctx.font = font(16); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
  const y = 407;
  ctx.fillText('당신   LV 1', 40, y);
  ctx.fillText('HP', 220, y);
  const bw = G.maxHp * 1.6;
  ctx.fillStyle = '#c01010'; ctx.fillRect(250, y - 9, bw, 18);
  ctx.fillStyle = '#ffd800'; ctx.fillRect(250, y - 9, bw * G.hp / G.maxHp, 18);
  if (G.burn > 0) {
    const bw2 = bw * Math.min(G.burn, G.hp) / G.maxHp;
    ctx.fillStyle = '#e33bff'; ctx.fillRect(250 + bw * G.hp / G.maxHp - bw2, y - 9, bw2, 18);
    ctx.fillStyle = '#e33bff'; ctx.fillText('과열', 260 + bw, y);
  }
  ctx.fillStyle = G.burn > 0 ? '#e33bff' : '#fff';
  ctx.fillText(`${String(G.hp).padStart(2, ' ')} / ${G.maxHp}`, 310 + bw, y);
}
const MENU = ['공격', '대화', '아이템', '놓아주기'];
function drawMenu() {
  for (let i = 0; i < 4; i++) {
    const x = 32 + i * 148, y = 428, sel = (G.phase === 'menu' || G.phase === 'sub') && G.menuSel === i;
    ctx.strokeStyle = sel ? '#ffd800' : '#ff8a1f'; ctx.lineWidth = 3;
    ctx.strokeRect(x, y, 132, 40);
    ctx.fillStyle = sel ? '#ffd800' : '#ff8a1f'; ctx.font = font(18); ctx.textAlign = 'center';
    ctx.fillText(MENU[i], x + 74, y + 21);
    if (sel && G.phase === 'menu') drawCore(x + 18, y + 20, 'free');
    else { // 아이콘
      ctx.save(); ctx.translate(x + 18, y + 20);
      if (i === 0) { ctx.fillRect(-2, -10, 4, 16); ctx.fillRect(-7, 4, 14, 3); }
      if (i === 1) { ctx.beginPath(); ctx.arc(0, -1, 8, 0, 7); ctx.fill(); ctx.fillStyle = '#000'; ctx.fillRect(-4, -3, 8, 2); }
      if (i === 2) { ctx.fillRect(-7, -6, 14, 12); ctx.fillStyle = '#000'; ctx.fillRect(-4, -3, 8, 6); }
      if (i === 3) { ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -9); ctx.lineTo(8, 0); ctx.lineTo(0, 9); ctx.fill(); }
      ctx.restore();
    }
    ctx.textAlign = 'left';
  }
}
function drawBoxText(str, shown) {
  const b = G.box;
  ctx.font = font(18); ctx.fillStyle = '#fff'; ctx.textBaseline = 'top';
  const lines = wrapLines(str.slice(0, Math.floor(shown)), b.w - 70);
  lines.forEach((l, i) => ctx.fillText((i === 0 ? '* ' : '  ') + l, b.x + 22, b.y + 20 + i * 28));
  ctx.textBaseline = 'middle';
}
function drawBubble() {
  const x = 400, y = 40, w = 200, h = 104;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 10) : ctx.rect(x, y, w, h); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y + 40); ctx.lineTo(x - 16, y + 52); ctx.lineTo(x, y + 60); ctx.fill();
  ctx.fillStyle = '#000'; ctx.font = font(16); ctx.textBaseline = 'top';
  wrapLines(G.bubble.slice(0, Math.floor(G.bShown)), w - 24).forEach((l, i) => ctx.fillText(l, x + 12, y + 12 + i * 22));
  ctx.textBaseline = 'middle';
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle';
  if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake), rand(-G.shake, G.shake));

  if (G.phase === 'title') return drawTitle();

  if (G.phase === 'dead') return drawDead();
  if (G.phase === 'end') return drawEnd();

  // 보스
  drawBoss(320, 140);
  ctx.font = font(14); ctx.fillStyle = G.boss.calm >= 3 ? '#ffd800' : '#888'; ctx.textAlign = 'center';
  ctx.fillText('VEX-9', 320, 236); ctx.textAlign = 'left';
  if (G.boss.showBar > 0) {
    const bw = 200, x = 220, y = 22;
    ctx.fillStyle = '#404040'; ctx.fillRect(x, y, bw, 12);
    ctx.fillStyle = '#3bff6a'; ctx.fillRect(x, y, bw * G.boss.hp / G.boss.max, 12);
  }
  if (G.boss.dmg) {
    const d = G.boss.dmg, yy = 60 - Math.sin(Math.min(1, d.t * 3) * Math.PI) * 18;
    ctx.font = font(26); ctx.textAlign = 'center'; ctx.fillStyle = typeof d.v === 'number' ? '#ff3b3b' : '#aaa';
    ctx.fillText(String(d.v), 320, yy); ctx.textAlign = 'left';
  }
  if (G.phase === 'bubble') drawBubble();

  // 상자
  const b = G.box;
  ctx.fillStyle = '#000'; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.strokeRect(b.x, b.y, b.w, b.h);

  if (G.phase === 'menu') drawBoxText(G.text, G.shown);
  if (G.phase === 'text') drawBoxText(G.text, G.shown);
  if (G.phase === 'sub') {
    const list = subList();
    ctx.font = font(18); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    list.forEach((s, i) => {
      const x = b.x + 50 + (i % 2) * 250, y = b.y + 30 + Math.floor(i / 2) * 32;
      ctx.fillStyle = G.sub === 'spare' && G.boss.calm >= 3 ? '#ffd800' : '#fff';
      ctx.fillText('* ' + s, x, y);
      if (i === G.subSel) drawCore(x - 20, y, 'free');
    });
  }
  if (G.phase === 'aim' || G.phase === 'slash') drawAim();

  if (G.phase === 'dodge') {
    ctx.save(); ctx.beginPath(); ctx.rect(b.x + 3, b.y + 3, b.w - 6, b.h - 6); ctx.clip();
    for (const bl of G.bullets) if (bl.clip) bl.draw();
    ctx.restore();
    for (const bl of G.bullets) if (!bl.clip) bl.draw();
    const p = G.player;
    const blink = p.iframes > 0 && Math.floor(G.t * 20) % 2;
    if (!blink) drawCore(p.x, p.y, p.mode);
    if (p.flash > 0) { ctx.strokeStyle = '#3b7bff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, 30 * (1 - p.flash / .4) + 8, 0, 7); ctx.stroke(); }
  }
  drawHUD();
  drawMenu();
}
function drawAim() {
  const b = G.box;
  // 과녁
  const cx = 320, cy = b.y + b.h / 2;
  for (let i = 6; i >= 1; i--) {
    ctx.fillStyle = i % 2 ? '#1a3a1a' : '#2f6b2f';
    ctx.beginPath(); ctx.ellipse(cx, cy, (b.w / 2 - 12) * i / 6, (b.h / 2 - 12) * i / 6, 0, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#ffd800'; ctx.fillRect(cx - 1, b.y + 8, 2, b.h - 16);
  const x = G.aim.x;
  const flick = G.phase === 'slash' && Math.floor(G.t * 16) % 2;
  ctx.fillStyle = flick ? '#000' : '#fff'; ctx.fillRect(x - 5, b.y + 6, 10, b.h - 12);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.strokeRect(x - 5, b.y + 6, 10, b.h - 12);
  if (G.phase === 'slash' && G.slashT < .5 && G.aim.dmg) {
    const k = G.slashT / .5;
    ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(280, 70); ctx.lineTo(280 + 80 * k, 70 + 120 * k); ctx.stroke();
  }
}
function drawTitle() {
  drawBoss(320, 170);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.font = font(36); ctx.fillText('VEX-9', 320, 300);
  ctx.font = font(16); ctx.fillStyle = '#aaa'; ctx.fillText('시계탑의 경비 로봇', 320, 335);
  if (Math.floor(G.t * 2) % 2) { ctx.fillStyle = '#ffd800'; ctx.font = font(18); ctx.fillText('Z 또는 화면을 눌러 시작', 320, 385); }
  ctx.fillStyle = '#666'; ctx.font = font(13);
  ctx.fillText('방향키/WASD 이동 · Z 확인 · X 취소(회피 중 누르면 천천히)', 320, 440);
  ctx.textAlign = 'left';
}
function drawDead() {
  const k = G.deadT;
  ctx.textAlign = 'center';
  if (k < 1) {
    const s = k < .4 ? 0 : (k - .4) * 60;
    drawCore(G.player.x - s, G.player.y, 'free'); drawCore(G.player.x + s, G.player.y + s * .5, 'free');
  } else {
    ctx.fillStyle = '#fff'; ctx.font = font(40); ctx.globalAlpha = Math.min(1, k - 1);
    ctx.fillText('코어 파괴', 320, 200);
    ctx.font = font(18); ctx.fillText('아직 포기하기엔 이르다.', 320, 260);
    if (k > 1.5) { ctx.fillStyle = '#ffd800'; ctx.fillText('Z: 다시 도전', 320, 330); }
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
}
function drawEnd() {
  ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, G.endT);
  if (G.endType === 'spare') {
    G.boss.fade = 1; drawBoss(320, 150);
    ctx.fillStyle = '#ffd800'; ctx.font = font(32); ctx.fillText('평화 엔딩', 320, 290);
    ctx.fillStyle = '#fff'; ctx.font = font(16);
    ctx.fillText('VEX-9는 탑 꼭대기에서 처음으로 잠들었다.', 320, 330);
  } else {
    ctx.fillStyle = '#fff'; ctx.font = font(32); ctx.fillText('승리', 320, 200);
    ctx.font = font(16); ctx.fillText('시계탑의 종이 더 이상 울리지 않는다.', 320, 245);
  }
  ctx.fillStyle = '#aaa'; ctx.font = font(15); ctx.fillText(`버틴 턴 수: ${G.turn}`, 320, 370);
  if (G.endT > 1) { ctx.fillStyle = '#ffd800'; ctx.font = font(18); ctx.fillText('Z: 처음으로', 320, 410); }
  ctx.globalAlpha = 1; ctx.textAlign = 'left';
}

// ---------- 루프 ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  update(dt); render();
  for (const k in pressed) pressed[k] = false;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__G = () => G; // 디버그용
