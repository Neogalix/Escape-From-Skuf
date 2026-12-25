(function () {
'use strict';

/* ==================== DOM ==================== */
const canvas      = document.getElementById('game');
const ctx         = canvas.getContext('2d');
const goldEl      = document.getElementById('gold');
const timeEl      = document.getElementById('time');
const totalEl     = document.getElementById('total');
const buffsEl     = document.getElementById('buffs');
const overlay     = document.getElementById('overlay');
const panelEl     = document.getElementById('panel');
const titleEl     = document.getElementById('title');
const subEl       = document.getElementById('subtitle');
const rulesEl     = document.getElementById('rules');
const resultEl    = document.getElementById('result');
const startBtn    = document.getElementById('startBtn');
const menuTotalEl = document.getElementById('menuTotal');
const menuBestEl  = document.getElementById('menuBest');
const shopList    = document.getElementById('shopList');

/* ==================== КОНСТАНТЫ ==================== */
const PLAYER_SPEED = 272;
const TAU = Math.PI * 2;

const LS_KEY_TOTAL  = 'skuf_burgers_total';
const LS_KEY_BEST   = 'skuf_burgers_best';
const LS_KEY_BOUGHT = 'skuf_burgers_bought';

/* Хитбоксы подбора */
const COIN_PICKUP_PAD    = 11;
const BOOSTER_PICKUP_PAD = 14;

/* Визуальные размеры */
const COIN_RADIUS    = 14;
const BOOSTER_RADIUS = 18;
const COIN_GLOW_R    = 40;
const BOOSTER_GLOW_R = 46;
const BOOSTER_ICON_S = 15;

/* Частота появления бустеров на карте */
const BOOSTER_INITIAL_DELAY = 1.8;
const BOOSTER_MIN_INTERVAL  = 3.2;
const BOOSTER_MAX_INTERVAL  = 5.6;
const BOOSTER_MAX_ON_FIELD  = 3;
const BOOSTER_LIFETIME      = 18;

/* Двойной клик: окно между кликами (мс) */
const DOUBLE_CLICK_WINDOW = 450;

/* Минимальная дистанция между монетами */
const COIN_MIN_SPACING = 50;

/* ==================== СОХРАНЯЕМОЕ СОСТОЯНИЕ ==================== */
const persistent = {
  totalGold: 0,
  bestGold: 0,
  purchased: {}
};

function loadPersistent() {
  try {
    persistent.totalGold = parseInt(localStorage.getItem(LS_KEY_TOTAL) || '0', 10) || 0;
    persistent.bestGold  = parseInt(localStorage.getItem(LS_KEY_BEST)  || '0', 10) || 0;
    const raw = localStorage.getItem(LS_KEY_BOUGHT);
    const p = raw ? JSON.parse(raw) : {};
    persistent.purchased = (p && typeof p === 'object') ? p : {};
  } catch (e) {
    persistent.totalGold = 0;
    persistent.bestGold = 0;
    persistent.purchased = {};
  }
}

function savePersistent() {
  try {
    localStorage.setItem(LS_KEY_TOTAL, String(persistent.totalGold));
    localStorage.setItem(LS_KEY_BEST, String(persistent.bestGold));
    localStorage.setItem(LS_KEY_BOUGHT, JSON.stringify(persistent.purchased));
  } catch (e) { /* ничего */ }
}

loadPersistent();

/* ==================== МАГАЗИН ==================== */
const SHOP_ITEMS = [
  {
    id: 'speed',
    name: 'Скорость +25%',
    desc: 'Действует весь забег',
    price: 50,
    icon: '⚡',
    color: '#00e5ff'
  },
  {
    id: 'shield',
    name: 'Щит на старте',
    desc: '6 секунд неуязвимости',
    price: 35,
    icon: '🛡',
    color: '#ffd34d'
  },
  {
    id: 'freeze',
    name: 'Заморозка скуфа',
    desc: 'Стоит 3 секунды на старте',
    price: 30,
    icon: '❄️',
    color: '#7dd3fc'
  },
  {
    id: 'magnet',
    name: 'Магнит для бургеров',
    desc: 'Притягивает бургеры рядом',
    price: 40,
    icon: '🧲',
    color: '#c084fc'
  }
];

function renderShop() {
  shopList.innerHTML = '';
  SHOP_ITEMS.forEach(function (item) {
    const owned = !!persistent.purchased[item.id];
    const canAfford = persistent.totalGold >= item.price;

    const el = document.createElement('div');
    el.dataset.id = item.id;
    el.className = 'shop-item' + (owned ? ' owned' : '') + (!owned && !canAfford ? ' locked' : '');
    el.title = owned ? 'Уже куплено' : 'Двойной клик для покупки';

    let actionHTML;
    if (owned) {
      actionHTML = '<div class="shop-owned">✓ КУПЛЕНО</div>';
    } else {
      actionHTML = '<div class="shop-price">' + item.price + ' 🍔</div>';
    }

    el.innerHTML =
      '<div class="shop-icon" style="border-color:' + item.color + ';color:' + item.color + '">' + item.icon + '</div>' +
      '<div class="shop-info">' +
        '<div class="shop-name">' + item.name + '</div>' +
        '<div class="shop-desc">' + item.desc + '</div>' +
      '</div>' +
      actionHTML;

    if (!owned) {
      let lastClick = 0;
      let armTimer = null;

      el.addEventListener('click', function () {
        /* Недоступный по цене — сразу даём обратную связь */
        if (persistent.totalGold < item.price) {
          el.classList.add('shake');
          setTimeout(function () { el.classList.remove('shake'); }, 320);
          beep(200, 0.15, 'square', 0.03);
          return;
        }

        const now = performance.now();

        if (lastClick && now - lastClick < DOUBLE_CLICK_WINDOW) {
          lastClick = 0;
          el.classList.remove('armed');
          if (armTimer) { clearTimeout(armTimer); armTimer = null; }
          buyItem(item.id);
        } else {
          lastClick = now;
          el.classList.add('armed');
          if (armTimer) clearTimeout(armTimer);
          armTimer = setTimeout(function () {
            el.classList.remove('armed');
            lastClick = 0;
            armTimer = null;
          }, DOUBLE_CLICK_WINDOW);
        }
      });
    }

    shopList.appendChild(el);
  });
}

function buyItem(id) {
  const item = SHOP_ITEMS.find(function (i) { return i.id === id; });
  if (!item || persistent.purchased[id]) return;

  if (persistent.totalGold < item.price) {
    const el = shopList.querySelector('[data-id="' + id + '"]');
    if (el) {
      el.classList.add('shake');
      setTimeout(function () { el.classList.remove('shake'); }, 320);
    }
    beep(200, 0.15, 'square', 0.03);
    return;
  }

  persistent.totalGold -= item.price;
  persistent.purchased[id] = true;
  savePersistent();
  renderShop();
  updateMenuStats();
  updateHUD(true);

  beep(900, 0.08, 'triangle', 0.05);
  setTimeout(function () { beep(1300, 0.1, 'triangle', 0.04); }, 60);
}

function updateMenuStats() {
  menuTotalEl.textContent = persistent.totalGold;
  menuBestEl.textContent  = persistent.bestGold;
}

/* ==================== БУСТЕРЫ НА КАРТЕ ==================== */
const BOOSTER_TYPES = ['speed', 'freeze', 'shield', 'teleport'];
const BOOSTER_CFG = {
  speed:    { color: '#00e5ff', glow: 'rgba(0, 229, 255, 0.55)',   dur: 5.0 },
  freeze:   { color: '#7dd3fc', glow: 'rgba(125, 211, 252, 0.55)', dur: 3.5 },
  shield:   { color: '#ffd34d', glow: 'rgba(255, 211, 77, 0.55)',  dur: 3.5 },
  teleport: { color: '#c084fc', glow: 'rgba(192, 132, 252, 0.55)', dur: 0   }
};

/* ==================== РАЗМЕРЫ ==================== */
let W = 0, H = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width  = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.style.width  = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function onResize() {
  resize();
  if (S.player) clampArena(S.player);
  if (S.skuf)   clampArena(S.skuf);
  for (const o of S.obstacles) {
    o.x = Math.min(o.x, Math.max(0, W - o.w));
    o.y = Math.min(o.y, Math.max(0, H - o.h));
  }
}

window.addEventListener('resize', onResize);

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', onResize);
}

/* ==================== ЗВУК ==================== */
let actx = null;
function beep(freq, dur, type, vol) {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.05, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.connect(g);
    g.connect(actx.destination);
    o.start();
    o.stop(actx.currentTime + dur);
  } catch (e) { /* тишина */ }
}

/* ==================== ИГРОВОЕ СОСТОЯНИЕ ==================== */
const S = {
  running: false,
  over: false,
  time: 0,
  gold: 0,
  goldAcc: 0,
  wasRecord: false,
  player: null,
  skuf: null,
  obstacles: [],
  coins: [],
  boosters: [],
  particles: [],
  popups: [],
  shake: 0,
  flash: 0,
  coinTimer: 0,
  boosterTimer: BOOSTER_INITIAL_DELAY,
  keys: new Set(),
  pointer: { active: false, x: 0, y: 0 }
};

let overTimer = null;

/* ==================== ГЕОМЕТРИЯ ==================== */
function circleRectHit(cx, cy, r, o) {
  const nx = Math.max(o.x, Math.min(cx, o.x + o.w));
  const ny = Math.max(o.y, Math.min(cy, o.y + o.h));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

function resolveObstacles(e) {
  for (const o of S.obstacles) {
    const nx = Math.max(o.x, Math.min(e.x, o.x + o.w));
    const ny = Math.max(o.y, Math.min(e.y, o.y + o.h));
    let dx = e.x - nx, dy = e.y - ny;
    const d2 = dx * dx + dy * dy;
    if (d2 > e.r * e.r) continue;

    const d = Math.sqrt(d2);
    if (d < 0.0001) {
      const l = e.x - o.x, r = o.x + o.w - e.x;
      const t = e.y - o.y, b = o.y + o.h - e.y;
      const m = Math.min(l, r, t, b);
      if (m === l)      e.x = o.x - e.r;
      else if (m === r) e.x = o.x + o.w + e.r;
      else if (m === t) e.y = o.y - e.r;
      else              e.y = o.y + o.h + e.r;
    } else {
      const pen = e.r - d;
      e.x += dx / d * pen;
      e.y += dy / d * pen;
    }
  }
}

function clampArena(e) {
  e.x = Math.max(e.r, Math.min(W - e.r, e.x));
  e.y = Math.max(e.r, Math.min(H - e.r, e.y));
}

function freePoint(x, y, r) {
  if (x < r || x > W - r || y < r || y > H - r) return false;
  for (const o of S.obstacles) if (circleRectHit(x, y, r, o)) return false;
  return true;
}

/* ==================== ЧАСТИЦЫ И ВСПЛЫВАШКИ ==================== */
function burst(x, y, count, color, speed) {
  speed = speed || 170;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU;
    const sp = speed * (0.2 + Math.random() * 0.8);
    S.particles.push({
      x: x, y: y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.35 + Math.random() * 0.55,
      max: 0.9,
      r: 2 + Math.random() * 3.5,
      color: color
    });
  }
}

function addPopup(x, y, text, color) {
  S.popups.push({ x: x, y: y, text: text, color: color, life: 0.95, max: 0.95 });
}

/* ==================== ГЕНЕРАЦИЯ УРОВНЯ ==================== */
function buildObstacles() {
  S.obstacles = [];
  const target = Math.max(3, Math.min(8, Math.floor((W * H) / 110000)));
  const cx = W / 2, cy = H / 2;
  const K = S.skuf;
  let tries = 0;

  while (S.obstacles.length < target && tries < 600) {
    tries++;
    const w = Math.min(W * 0.22, 55 + Math.random() * 85);
    const h = Math.min(H * 0.22, 55 + Math.random() * 85);
    const x = 30 + Math.random() * Math.max(1, W - 60 - w);
    const y = 30 + Math.random() * Math.max(1, H - 60 - h);

    if (x < cx + 130 && x + w > cx - 130 && y < cy + 130 && y + h > cy - 130) continue;
    if (K && x < K.x + 95 && x + w > K.x - 95 && y < K.y + 95 && y + h > K.y - 95) continue;

    let ok = true;
    for (const o of S.obstacles) {
      if (x < o.x + o.w + 40 && x + w + 40 > o.x &&
          y < o.y + o.h + 40 && y + h + 40 > o.y) { ok = false; break; }
    }
    if (ok) S.obstacles.push({ x: x, y: y, w: w, h: h });
  }
}

function spawnCoin() {
  for (let i = 0; i < 50; i++) {
    const x = 45 + Math.random() * (W - 90);
    const y = 45 + Math.random() * (H - 90);
    if (!freePoint(x, y, COIN_RADIUS + 16)) continue;

    const K = S.skuf;
    if (K && Math.hypot(x - K.x, y - K.y) < 140) continue;

    let bad = false;
    for (const c of S.coins) {
      if (Math.hypot(x - c.x, y - c.y) < COIN_MIN_SPACING) { bad = true; break; }
    }
    if (bad) continue;

    S.coins.push({ x: x, y: y, r: COIN_RADIUS, life: 9, t: Math.random() * 6 });
    return;
  }
}

function spawnBooster() {
  for (let i = 0; i < 90; i++) {
    const x = 55 + Math.random() * (W - 110);
    const y = 55 + Math.random() * (H - 110);
    if (!freePoint(x, y, BOOSTER_RADIUS + 16)) continue;

    const K = S.skuf;
    if (K && Math.hypot(x - K.x, y - K.y) < 180) continue;

    let bad = false;
    for (const c of S.coins) {
      if (Math.hypot(x - c.x, y - c.y) < 48) { bad = true; break; }
    }
    if (!bad) {
      for (const b of S.boosters) {
        if (Math.hypot(x - b.x, y - b.y) < 64) { bad = true; break; }
      }
    }
    if (bad) continue;

    const type = BOOSTER_TYPES[Math.floor(Math.random() * BOOSTER_TYPES.length)];
    S.boosters.push({
      x: x, y: y, r: BOOSTER_RADIUS, type: type,
      life: BOOSTER_LIFETIME, t: Math.random() * 6
    });
    return;
  }
}

/* ==================== СТАРТ ИГРЫ ==================== */
function startGame() {
  if (S.running) return;

  /* Отменяем отложенный показ экрана смерти, если игрок успел перезапустить */
  if (overTimer) { clearTimeout(overTimer); overTimer = null; }

  resize();

  const shopActive = {};
  SHOP_ITEMS.forEach(function (item) {
    if (persistent.purchased[item.id]) shopActive[item.id] = true;
  });
  persistent.purchased = {};
  savePersistent();

  S.running = true;
  S.over = false;
  S.time = 0;
  S.gold = 0;
  S.goldAcc = 0;
  S.shake = 0;
  S.flash = 0;
  S.coinTimer = 2.4;
  S.boosterTimer = BOOSTER_INITIAL_DELAY;
  S.wasRecord = false;
  S.particles.length = 0;
  S.popups.length = 0;
  S.coins.length = 0;
  S.boosters.length = 0;
  S.pointer.active = false;

  const cx = W / 2, cy = H / 2;

  S.player = {
    x: cx, y: cy, r: 13, angle: 0,
    speedBoost: 0, shield: 0,
    speedMul: 1, magnet: false, shopSpeed: false
  };

  const a = Math.random() * TAU;
  const dist = Math.min(W, H) * 0.42;
  S.skuf = {
    x: cx + Math.cos(a) * dist,
    y: cy + Math.sin(a) * dist,
    r: 22,
    state: 'chase',
    stateT: 0,
    chargeTimer: 12,
    dashDir: { x: 0, y: 0 },
    speed: 168,
    frozen: 0
  };
  clampArena(S.skuf);

  if (shopActive.speed) {
    S.player.speedMul = 1.25;
    S.player.shopSpeed = true;
  }
  if (shopActive.shield) {
    S.player.shield = 6;
  }
  if (shopActive.freeze) {
    S.skuf.frozen = 3;
  }
  if (shopActive.magnet) {
    S.player.magnet = true;
  }

  buildObstacles();
  resolveObstacles(S.skuf);
  clampArena(S.skuf);

  spawnBooster();
  spawnBooster();

  rulesEl.style.display = '';
  resultEl.style.display = 'none';
  titleEl.textContent = 'ПОБЕГ ОТ СКУФА';
  titleEl.className = '';
  subEl.textContent = 'Убегай от скуфа. Собирай бургеры.';

  overlay.classList.add('hidden');
  updateHUD(true);
  beep(520, 0.09, 'triangle', 0.05);
  beep(780, 0.12, 'triangle', 0.05);
}

/* ==================== ОБНОВЛЕНИЕ ==================== */
function update(dt) {
  S.time += dt;

  const P = S.player;
  if (P.speedBoost > 0) P.speedBoost = Math.max(0, P.speedBoost - dt);
  if (P.shield > 0)     P.shield     = Math.max(0, P.shield - dt);

  /* Бургеры за выживание */
  S.goldAcc += dt;
  if (S.goldAcc >= 1) {
    const n = Math.floor(S.goldAcc);
    S.goldAcc -= n;
    S.gold += n;
    addPopup(P.x, P.y - 26, '+' + n, '#ffb347');
    beep(680, 0.05, 'sine', 0.028);
  }

  updatePlayer(dt);
  updateSkuf(dt);
  updateCoins(dt);
  updateBoosters(dt);

  const K = S.skuf;
  const dx = P.x - K.x, dy = P.y - K.y;
  const dist2 = dx * dx + dy * dy;
  const rr = P.r + K.r;

  if (dist2 < rr * rr) {
    if (P.shield > 0) {
      const d = Math.sqrt(dist2) || 1;
      const push = 300 * dt;
      K.x -= dx / d * push;
      K.y -= dy / d * push;
      resolveObstacles(K);
      clampArena(K);

      if (K.state === 'dash') {
        K.state = 'chase';
        K.chargeTimer = 8 + Math.random() * 3;
      }

      if (Math.random() < dt * 40) {
        S.particles.push({
          x: P.x + (Math.random() - 0.5) * P.r,
          y: P.y + (Math.random() - 0.5) * P.r,
          vx: (Math.random() - 0.5) * 110,
          vy: (Math.random() - 0.5) * 110,
          life: 0.3, max: 0.3, r: 2.5,
          color: '#ffd34d'
        });
      }
    } else {
      die();
    }
  }

  updateHUD(false);
}

function updatePlayer(dt) {
  const P = S.player;
  let mx = 0, my = 0;
  const k = S.keys;

  if (k.has('KeyA') || k.has('ArrowLeft'))  mx -= 1;
  if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
  if (k.has('KeyW') || k.has('ArrowUp'))    my -= 1;
  if (k.has('KeyS') || k.has('ArrowDown'))  my += 1;

  if (mx === 0 && my === 0 && S.pointer.active) {
    const dx = S.pointer.x - P.x;
    const dy = S.pointer.y - P.y;
    const d = Math.hypot(dx, dy);
    if (d > 8) { mx = dx / d; my = dy / d; }
  }

  if (mx !== 0 || my !== 0) {
    const len = Math.hypot(mx, my);
    mx /= len; my /= len;
    P.angle = Math.atan2(my, mx);

    const baseSpeed = PLAYER_SPEED * (P.speedMul || 1);
    const speed = baseSpeed * (P.speedBoost > 0 ? 1.8 : 1);

    P.x += mx * speed * dt;
    P.y += my * speed * dt;

    if (Math.random() < dt * 14) {
      let trailColor = 'rgba(90, 200, 170, 0.55)';
      if (P.speedBoost > 0) trailColor = 'rgba(0, 229, 255, 0.65)';
      else if (P.shopSpeed) trailColor = 'rgba(0, 200, 220, 0.55)';

      S.particles.push({
        x: P.x - mx * P.r, y: P.y - my * P.r,
        vx: -mx * 30 + (Math.random() - 0.5) * 40,
        vy: -my * 30 + (Math.random() - 0.5) * 40,
        life: 0.35, max: 0.35, r: 2.2,
        color: trailColor
      });
    }
  }

  resolveObstacles(P);
  clampArena(P);
}

function steerMove(K, tx, ty, dist) {
  const base = Math.atan2(ty - K.y, tx - K.x);
  const offsets = [0, 0.3, -0.3, 0.65, -0.65, 1.0, -1.0, 1.45, -1.45, 1.95, -1.95];
  let chosen = base;
  const probe = K.r * 3;

  for (const o of offsets) {
    const a = base + o;
    const px = K.x + Math.cos(a) * probe;
    const py = K.y + Math.sin(a) * probe;
    if (freePoint(px, py, K.r * 0.5)) { chosen = a; break; }
  }

  K.x += Math.cos(chosen) * dist;
  K.y += Math.sin(chosen) * dist;
}

function updateSkuf(dt) {
  const K = S.skuf;
  const P = S.player;

  if (K.frozen > 0) {
    K.frozen -= dt;
    K.state = 'chase';
    K.chargeTimer = Math.max(K.chargeTimer, 8);

    if (Math.random() < dt * 18) {
      S.particles.push({
        x: K.x + (Math.random() - 0.5) * K.r * 2,
        y: K.y + (Math.random() - 0.5) * K.r * 2,
        vx: (Math.random() - 0.5) * 30,
        vy: -20 - Math.random() * 30,
        life: 0.55, max: 0.55, r: 2.5 + Math.random() * 2,
        color: 'rgba(125, 211, 252, 0.8)'
      });
    }
    return;
  }

  if (K.state === 'chase') {
    K.chargeTimer -= dt;
    K.speed = Math.min(335, 168 + S.time * 6.2);
    steerMove(K, P.x, P.y, K.speed * dt);

    if (K.chargeTimer <= 0) {
      K.state = 'windup';
      K.stateT = 0.85;
      const dx = P.x - K.x, dy = P.y - K.y;
      const d = Math.hypot(dx, dy) || 1;
      K.dashDir = { x: dx / d, y: dy / d };
      S.shake = Math.max(S.shake, 6);
      S.flash = Math.max(S.flash, 0.35);
      beep(190, 0.3, 'sawtooth', 0.05);
    }
  } else if (K.state === 'windup') {
    K.stateT -= dt;
    if (Math.random() < dt * 26) {
      const a = Math.random() * TAU;
      S.particles.push({
        x: K.x + Math.cos(a) * K.r * 1.6,
        y: K.y + Math.sin(a) * K.r * 1.6,
        vx: -Math.cos(a) * 90, vy: -Math.sin(a) * 90,
        life: 0.35, max: 0.35, r: 3.5, color: '#ff8a3d'
      });
    }
    if (K.stateT <= 0) {
      K.state = 'dash';
      K.stateT = 0.5;
      beep(420, 0.12, 'sawtooth', 0.05);
    }
  } else if (K.state === 'dash') {
    K.stateT -= dt;
    const sp = 660;
    const nx = K.x + K.dashDir.x * sp * dt;
    const ny = K.y + K.dashDir.y * sp * dt;

    let blocked = (nx < K.r || nx > W - K.r || ny < K.r || ny > H - K.r);
    if (!blocked) {
      for (const o of S.obstacles) {
        if (circleRectHit(nx, ny, K.r, o)) { blocked = true; break; }
      }
    }

    if (blocked) {
      K.state = 'chase';
      K.chargeTimer = 9 + Math.random() * 4;
      S.shake = 18;
      burst(K.x, K.y, 20, '#ff5544', 220);
      beep(120, 0.2, 'square', 0.06);
    } else {
      K.x = nx;
      K.y = ny;
      if (Math.random() < dt * 90) {
        S.particles.push({
          x: K.x, y: K.y,
          vx: (Math.random() - 0.5) * 60,
          vy: (Math.random() - 0.5) * 60,
          life: 0.45, max: 0.45, r: 5 + Math.random() * 4,
          color: 'rgba(255,80,50,0.75)'
        });
      }
      if (K.stateT <= 0) {
        K.state = 'chase';
        K.chargeTimer = 9 + Math.random() * 4;
      }
    }
  }

  resolveObstacles(K);
  clampArena(K);
}

function updateCoins(dt) {
  const P = S.player;

  for (let i = S.coins.length - 1; i >= 0; i--) {
    const c = S.coins[i];
    c.t += dt;
    c.life -= dt;
    if (c.life <= 0) { S.coins.splice(i, 1); continue; }

    if (P.magnet) {
      const mx = P.x - c.x, my = P.y - c.y;
      const md = Math.hypot(mx, my);
      if (md < 130 && md > 1) {
        const pull = 320 * dt;
        c.x += mx / md * pull;
        c.y += my / md * pull;
      }
    }

    const dx = P.x - c.x, dy = P.y - c.y;
    const rr = P.r + c.r + COIN_PICKUP_PAD;
    if (dx * dx + dy * dy < rr * rr) {
      S.gold += 5;
      addPopup(c.x, c.y - 14, '+5', '#ffb347');
      burst(c.x, c.y, 14, '#ffb347', 140);
      beep(1150, 0.09, 'square', 0.035);
      S.coins.splice(i, 1);
    }
  }

  S.coinTimer -= dt;
  if (S.coinTimer <= 0 && S.coins.length < 4) {
    spawnCoin();
    S.coinTimer = 2.6 + Math.random() * 2.4;
  }
}

function updateBoosters(dt) {
  const P = S.player;

  for (let i = S.boosters.length - 1; i >= 0; i--) {
    const b = S.boosters[i];
    b.t += dt;
    b.life -= dt;
    if (b.life <= 0) { S.boosters.splice(i, 1); continue; }

    const dx = P.x - b.x, dy = P.y - b.y;
    const rr = P.r + b.r + BOOSTER_PICKUP_PAD;
    if (dx * dx + dy * dy < rr * rr) {
      applyBooster(b.type);
      S.boosters.splice(i, 1);
    }
  }

  S.boosterTimer -= dt;
  if (S.boosterTimer <= 0 && S.boosters.length < BOOSTER_MAX_ON_FIELD) {
    spawnBooster();
    S.boosterTimer = BOOSTER_MIN_INTERVAL +
      Math.random() * (BOOSTER_MAX_INTERVAL - BOOSTER_MIN_INTERVAL);
  }
}

/* ==================== ПРИМЕНЕНИЕ БУСТЕРА ====================
   Таймеры СКЛАДЫВАЮТСЯ, а не обновляются:
   если было 3 сек и подобрал 5-секундный — станет 8 сек. */
function applyBooster(type) {
  const P = S.player;
  const K = S.skuf;
  const cfg = BOOSTER_CFG[type];

  burst(P.x, P.y, 18, cfg.color, 180);
  beep(880, 0.1, 'triangle', 0.04);
  setTimeout(function () { beep(1200, 0.1, 'triangle', 0.03); }, 60);

  if (type === 'speed') {
    P.speedBoost += cfg.dur;
    addPopup(P.x, P.y - 32, '+' + cfg.dur + 'с СКОРОСТЬ', cfg.color);
  } else if (type === 'shield') {
    P.shield += cfg.dur;
    addPopup(P.x, P.y - 32, '+' + cfg.dur + 'с ЩИТ', cfg.color);
  } else if (type === 'freeze') {
    K.frozen += cfg.dur;
    K.state = 'chase';
    K.chargeTimer = Math.max(K.chargeTimer, 8);
    addPopup(K.x, K.y - 38, '+' + cfg.dur + 'с ЗАМОРОЗКА', cfg.color);
    burst(K.x, K.y, 26, cfg.color, 150);
  } else if (type === 'teleport') {
    let best = null, bestDist = 0;
    for (let i = 0; i < 50; i++) {
      const x = 60 + Math.random() * (W - 120);
      const y = 60 + Math.random() * (H - 120);
      if (!freePoint(x, y, P.r)) continue;
      const d = Math.hypot(x - K.x, y - K.y);
      if (d > bestDist) { bestDist = d; best = { x: x, y: y }; }
    }
    if (best) {
      burst(P.x, P.y, 30, cfg.color, 220);
      P.x = best.x;
      P.y = best.y;
      P.shield += 1.5;
      burst(P.x, P.y, 30, cfg.color, 220);
      addPopup(P.x, P.y - 32, 'ТЕЛЕПОРТ +1.5с ЩИТ', cfg.color);
    }
  }
}

function updateFX(dt) {
  S.shake = Math.max(0, S.shake - dt * 45);
  S.flash = Math.max(0, S.flash - dt * 2.6);

  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const drag = Math.pow(0.12, dt);
    p.vx *= drag;
    p.vy *= drag;
    p.life -= dt;
    if (p.life <= 0) S.particles.splice(i, 1);
  }

  for (let i = S.popups.length - 1; i >= 0; i--) {
    const p = S.popups[i];
    p.y -= 46 * dt;
    p.life -= dt;
    if (p.life <= 0) S.popups.splice(i, 1);
  }
}

/* ==================== СМЕРТЬ ==================== */
function die() {
  if (S.over) return;
  S.running = false;
  S.over = true;
  S.shake = 28;
  S.flash = 1;

  const P = S.player;
  burst(P.x, P.y, 55, '#2ee6a8', 260);
  burst(P.x, P.y, 28, '#ffffff', 320);
  burst(P.x, P.y, 18, '#ffb347', 200);

  /* Убираем всё, что «замерло» бы в воздухе во время анимации смерти */
  S.coins.length = 0;
  S.boosters.length = 0;

  beep(320, 0.45, 'sawtooth', 0.08);
  setTimeout(function () { beep(150, 0.75, 'square', 0.06); }, 90);

  persistent.totalGold += S.gold;
  const prevBest = persistent.bestGold;
  S.wasRecord = S.gold > prevBest && S.gold > 0;
  if (S.gold > persistent.bestGold) {
    persistent.bestGold = S.gold;
  }
  savePersistent();
  updateHUD(true);

  overTimer = setTimeout(showGameOver, 780);
}

function showGameOver() {
  overTimer = null;
  /* Защита от гонки: если забег уже перезапущен — не показываем экран смерти */
  if (S.running) return;

  titleEl.textContent = 'ТЕБЯ ПОЙМАЛИ!';
  titleEl.className = 'lose';
  subEl.textContent = 'Скуф догнал. Но ты продержался достойно.';
  rulesEl.style.display = 'none';

  resultEl.innerHTML =
    '<div class="res-line"><span>Заработано бургеров</span><b class="g">+' + S.gold + '</b></div>' +
    '<div class="res-line"><span>Время выживания</span><b>' + S.time.toFixed(1) + ' с</b></div>' +
    '<div class="res-line"><span>Всего бургеров</span><b class="g">' + persistent.totalGold + '</b></div>' +
    '<div class="res-line"><span>Рекорд бургеров</span><b>' + persistent.bestGold + '</b></div>' +
    (S.wasRecord ? '<div class="record">🏆 НОВЫЙ РЕКОРД!</div>' : '');
  resultEl.style.display = 'flex';

  updateMenuStats();
  renderShop();

  if (panelEl) panelEl.scrollTop = 0;

  startBtn.textContent = 'ЕЩЁ РАЗ';
  overlay.classList.remove('hidden');
}

/* ==================== HUD ==================== */
let lastGold = -1, lastTime = '', lastTotal = -1;

const buffNodes = new Map();

function setBuffs(list) {
  const wanted = new Set();
  for (let i = 0; i < list.length; i++) wanted.add(list[i].id);

  buffNodes.forEach(function (node, id) {
    if (!wanted.has(id)) {
      if (node.el.parentNode) node.el.parentNode.removeChild(node.el);
      buffNodes.delete(id);
    }
  });

  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    let node = buffNodes.get(b.id);

    if (!node) {
      const el = document.createElement('div');
      el.className = 'buff';
      el.style.borderColor = b.color;
      el.style.color = b.color;
      el.textContent = b.text;
      buffsEl.appendChild(el);
      buffNodes.set(b.id, { el: el, text: b.text });
    } else if (node.text !== b.text) {
      node.el.textContent = b.text;
      node.text = b.text;
    }
  }
}

function updateHUD(force) {
  if (force || S.gold !== lastGold) {
    goldEl.textContent = S.gold;
    lastGold = S.gold;
  }

  const t = S.time.toFixed(1);
  if (force || t !== lastTime) {
    timeEl.textContent = t;
    lastTime = t;
  }

  const projected = S.running ? (persistent.totalGold + S.gold) : persistent.totalGold;
  if (force || projected !== lastTotal) {
    totalEl.textContent = projected;
    lastTotal = projected;
  }

  const list = [];
  if (S.player && S.running) {
    if (S.player.shopSpeed) {
      list.push({ id: 'shopSpeed', text: '⚡ +25%', color: '#00e5ff' });
    }
    if (S.player.magnet) {
      list.push({ id: 'magnet', text: '🧲 МАГНИТ', color: '#c084fc' });
    }
    if (S.player.speedBoost > 0) {
      list.push({
        id: 'speedBoost',
        text: '⚡ ' + S.player.speedBoost.toFixed(1),
        color: '#00e5ff'
      });
    }
    if (S.player.shield > 0) {
      list.push({
        id: 'shield',
        text: '🛡 ' + S.player.shield.toFixed(1),
        color: '#ffd34d'
      });
    }
    if (S.skuf && S.skuf.frozen > 0) {
      list.push({
        id: 'frozen',
        text: '❄️ ' + S.skuf.frozen.toFixed(1),
        color: '#7dd3fc'
      });
    }
  }
  setBuffs(list);
}

/* ==================== РЕНДЕР ==================== */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

function drawBackground() {
  ctx.fillStyle = '#0b0f16';
  ctx.fillRect(0, 0, W, H);

  const g = 62;
  ctx.strokeStyle = 'rgba(90, 140, 200, 0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= W; x += g) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
  for (let y = 0; y <= H; y += g) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
  ctx.stroke();

  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

function drawObstacles() {
  for (const o of S.obstacles) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(o.x + 4, o.y + 6, o.w, o.h, 12);
    ctx.fill();

    const grd = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    grd.addColorStop(0, '#22304a');
    grd.addColorStop(1, '#182337');
    ctx.fillStyle = grd;
    roundRect(o.x, o.y, o.w, o.h, 12);
    ctx.fill();

    ctx.strokeStyle = 'rgba(110, 165, 230, 0.32)';
    ctx.lineWidth = 2;
    roundRect(o.x, o.y, o.w, o.h, 12);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(160, 210, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(o.x + 10, o.y + 6);
    ctx.lineTo(o.x + o.w - 10, o.y + 6);
    ctx.stroke();
  }
}

function drawBurger(x, y, r) {
  ctx.fillStyle = '#c47a2c';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.42, r * 0.95, r * 0.36, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#6b3f22';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.12, r * 0.90, r * 0.26, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#ffcf4d';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.85, y - r * 0.02);
  ctx.lineTo(x + r * 0.85, y - r * 0.02);
  ctx.lineTo(x + r * 0.62, y + r * 0.16);
  ctx.lineTo(x - r * 0.62, y + r * 0.16);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#5fb85f';
  ctx.lineWidth = Math.max(2, r * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.8, y - r * 0.12);
  ctx.quadraticCurveTo(x, y - r * 0.30, x + r * 0.8, y - r * 0.12);
  ctx.stroke();

  const g = ctx.createLinearGradient(x, y - r * 0.9, x, y - r * 0.05);
  g.addColorStop(0, '#f7c97a');
  g.addColorStop(1, '#e09a3e');
  ctx.fillStyle = g;
  roundRect(x - r * 0.92, y - r * 0.85, r * 1.84, r * 0.78, r * 0.55);
  ctx.fill();

  ctx.fillStyle = '#fff3d0';
  const seeds = [
    [-0.45, -0.55], [0.00, -0.68], [0.42, -0.52],
    [-0.20, -0.38], [0.25, -0.35]
  ];
  for (const s of seeds) {
    ctx.beginPath();
    ctx.ellipse(x + s[0] * r, y + s[1] * r, r * 0.08, r * 0.05, s[0] * 2, 0, TAU);
    ctx.fill();
  }
}

function drawCoins() {
  for (const c of S.coins) {
    const bob = Math.sin(c.t * 5) * 3.5;
    const y = c.y + bob;
    const blink = c.life < 2 ? (Math.sin(c.life * 14) * 0.5 + 0.5) : 1;

    ctx.globalAlpha = 0.35 + blink * 0.65;

    const g = ctx.createRadialGradient(c.x, y, 0, c.x, y, COIN_GLOW_R);
    g.addColorStop(0, 'rgba(255, 180, 60, 0.55)');
    g.addColorStop(1, 'rgba(255, 180, 60, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, y, COIN_GLOW_R, 0, TAU);
    ctx.fill();

    drawBurger(c.x, y, c.r);

    ctx.globalAlpha = 1;
  }
}

function drawBoosterIcon(type, x, y, s) {
  const cfg = BOOSTER_CFG[type];
  const col = cfg.color;
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (type === 'speed') {
    ctx.beginPath();
    ctx.moveTo(x + s * 0.12, y - s * 0.55);
    ctx.lineTo(x - s * 0.18, y - s * 0.05);
    ctx.lineTo(x + s * 0.06, y - s * 0.05);
    ctx.lineTo(x - s * 0.12, y + s * 0.55);
    ctx.lineTo(x + s * 0.18, y + s * 0.05);
    ctx.lineTo(x - s * 0.06, y + s * 0.05);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'freeze') {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55);
      ctx.stroke();

      for (const off of [0.35, 0.7]) {
        const bx = x + Math.cos(a) * s * off * 0.55;
        const by = y + Math.sin(a) * s * off * 0.55;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(a + 0.7) * s * 0.20, by + Math.sin(a + 0.7) * s * 0.20);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(a - 0.7) * s * 0.20, by + Math.sin(a - 0.7) * s * 0.20);
        ctx.stroke();
      }
    }
  } else if (type === 'shield') {
    ctx.beginPath();
    ctx.moveTo(x, y - s * 0.55);
    ctx.lineTo(x + s * 0.42, y - s * 0.32);
    ctx.lineTo(x + s * 0.42, y + s * 0.12);
    ctx.quadraticCurveTo(x + s * 0.42, y + s * 0.48, x, y + s * 0.58);
    ctx.quadraticCurveTo(x - s * 0.42, y + s * 0.48, x - s * 0.42, y + s * 0.12);
    ctx.lineTo(x - s * 0.42, y - s * 0.32);
    ctx.closePath();
    ctx.stroke();
  } else if (type === 'teleport') {
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * s * 0.58, y + Math.sin(a) * s * 0.58);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, s * 0.18, 0, TAU);
    ctx.fill();
  }
}

function drawBoosters() {
  for (const b of S.boosters) {
    const cfg = BOOSTER_CFG[b.type];
    const bob = Math.sin(b.t * 4) * 4;
    const y = b.y + bob;
    const blink = b.life < 3 ? (Math.sin(b.life * 12) * 0.5 + 0.5) : 1;

    ctx.globalAlpha = 0.4 + blink * 0.6;

    const g = ctx.createRadialGradient(b.x, y, 0, b.x, y, BOOSTER_GLOW_R);
    g.addColorStop(0, cfg.glow);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, y, BOOSTER_GLOW_R, 0, TAU);
    ctx.fill();

    ctx.fillStyle = 'rgba(14, 20, 32, 0.88)';
    ctx.beginPath();
    ctx.arc(b.x, y, b.r, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = cfg.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(b.x, y, b.r, 0, TAU);
    ctx.stroke();

    drawBoosterIcon(b.type, b.x, y, BOOSTER_ICON_S);

    ctx.globalAlpha = 1;
  }
}

function drawFace(x, y, r, ang, angry) {
  const ex = Math.cos(ang), ey = Math.sin(ang);
  const px = -ey, py = ex;

  for (const s of [-1, 1]) {
    const cx = x + px * s * r * 0.42 + ex * r * 0.22;
    const cy = y + py * s * r * 0.42 + ey * r * 0.22;
    const er = r * 0.28;

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, er, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#12161f';
    ctx.beginPath();
    ctx.arc(cx + ex * er * 0.5, cy + ey * er * 0.5, er * 0.55, 0, TAU);
    ctx.fill();

    if (angry) {
      ctx.strokeStyle = '#5c0f16';
      ctx.lineWidth = Math.max(2, r * 0.15);
      ctx.lineCap = 'round';
      ctx.beginPath();
      const bx = cx + ex * r * 0.46;
      const by = cy + ey * r * 0.46;
      ctx.moveTo(bx - px * s * r * 0.22, by - py * s * r * 0.22);
      ctx.lineTo(bx + px * s * r * 0.30, by + py * s * r * 0.30);
      ctx.stroke();
    }
  }
}

function drawPlayer() {
  const P = S.player;

  let glowColor = 'rgba(46, 230, 168, 0.40)';
  if (P.speedBoost > 0) glowColor = 'rgba(0, 229, 255, 0.55)';
  else if (P.shopSpeed) glowColor = 'rgba(0, 200, 220, 0.48)';
  else if (P.shield > 0) glowColor = 'rgba(255, 211, 77, 0.45)';

  const g = ctx.createRadialGradient(P.x, P.y, P.r * 0.4, P.x, P.y, P.r * 3.2);
  g.addColorStop(0, glowColor);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(P.x, P.y, P.r * 3.2, 0, TAU);
  ctx.fill();

  let c1 = '#7dffd6', c2 = '#20c896';
  if (P.speedBoost > 0) { c1 = '#8ff2ff'; c2 = '#00b8d4'; }
  else if (P.shopSpeed) { c1 = '#9af0e8'; c2 = '#12b5b0'; }

  const body = ctx.createRadialGradient(P.x - P.r * 0.35, P.y - P.r * 0.35, 1, P.x, P.y, P.r);
  body.addColorStop(0, c1);
  body.addColorStop(1, c2);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(P.x, P.y, P.r, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = 'rgba(6, 32, 43, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawFace(P.x, P.y, P.r, P.angle, false);

  if (P.shield > 0) {
    const pulse = 0.65 + 0.35 * Math.sin(S.time * 10);
    const alpha = Math.min(1, P.shield * 2) * pulse;

    ctx.strokeStyle = 'rgba(255, 211, 77, ' + alpha + ')';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(P.x, P.y, P.r + 9, 0, TAU);
    ctx.stroke();

    const sg = ctx.createRadialGradient(P.x, P.y, P.r, P.x, P.y, P.r + 20);
    sg.addColorStop(0, 'rgba(255, 211, 77, ' + (alpha * 0.35) + ')');
    sg.addColorStop(1, 'rgba(255, 211, 77, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(P.x, P.y, P.r + 20, 0, TAU);
    ctx.fill();
  }
}

function drawSkuf() {
  const K = S.skuf;
  const frozen = K.frozen > 0;

  let col = '#e63946';
  let glow = 'rgba(230, 57, 70, 0.35)';
  let scale = 1;

  if (frozen) {
    col = '#7dd3fc';
    glow = 'rgba(125, 211, 252, 0.7)';
  } else if (K.state === 'windup') {
    const p = 1 - K.stateT / 0.85;
    scale = 1 + Math.sin(p * Math.PI * 9) * 0.07 + p * 0.16;
    col = '#ff6b35';
    glow = 'rgba(255, 107, 53, 0.75)';
  } else if (K.state === 'dash') {
    col = '#ff2d2d';
    glow = 'rgba(255, 45, 45, 0.95)';
    scale = 1.12;
  }

  const r = K.r * scale;

  const g = ctx.createRadialGradient(K.x, K.y, r * 0.5, K.x, K.y, r * 2.8);
  g.addColorStop(0, glow);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(K.x, K.y, r * 2.8, 0, TAU);
  ctx.fill();

  const body = ctx.createRadialGradient(K.x - r * 0.35, K.y - r * 0.35, 2, K.x, K.y, r);
  body.addColorStop(0, col);
  body.addColorStop(1, frozen ? '#3b82b8' : (K.state === 'chase' ? '#a51e2a' : '#c22a12'));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(K.x, K.y, r, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const ang = Math.atan2(S.player.y - K.y, S.player.x - K.x);
  drawFace(K.x, K.y, r, ang, !frozen);

  if (frozen) {
    ctx.strokeStyle = 'rgba(200, 240, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + S.time * 0.5;
      const rr = r + 6;
      ctx.beginPath();
      ctx.moveTo(K.x + Math.cos(a) * rr, K.y + Math.sin(a) * rr);
      ctx.lineTo(K.x + Math.cos(a) * (rr + 9), K.y + Math.sin(a) * (rr + 9));
      ctx.stroke();
    }
  }
}

function drawParticles() {
  for (const p of S.particles) {
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * a, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPopups() {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of S.popups) {
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

function drawFlash() {
  if (S.flash > 0.01) {
    ctx.fillStyle = 'rgba(255, 60, 50, ' + (S.flash * 0.22) + ')';
    ctx.fillRect(0, 0, W, H);
  }
}

function render() {
  ctx.save();
  if (S.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
  }

  drawBackground();
  drawObstacles();
  drawCoins();
  drawBoosters();
  drawParticles();

  if (S.player && !S.over) drawPlayer();
  if (S.skuf && !S.over) drawSkuf();

  drawPopups();
  ctx.restore();
  drawFlash();
}

/* ==================== ЦИКЛ ==================== */
let last = performance.now();

function loop(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;

  if (S.running) update(dt);
  updateFX(dt);
  render();

  requestAnimationFrame(loop);
}

/* ==================== ВВОД ==================== */
window.addEventListener('keydown', function (e) {
  S.keys.add(e.code);
  if (e.code === 'Space') {
    e.preventDefault();
    if (!S.running) startGame();
  }
  if (e.code === 'ArrowUp' || e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    e.preventDefault();
  }
});

window.addEventListener('keyup', function (e) {
  S.keys.delete(e.code);
});

window.addEventListener('blur', function () {
  S.keys.clear();
  S.pointer.active = false;
});

canvas.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  S.pointer.active = true;
  S.pointer.x = e.clientX;
  S.pointer.y = e.clientY;
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (err) {} }
});

canvas.addEventListener('pointermove', function (e) {
  if (!S.pointer.active) return;
  S.pointer.x = e.clientX;
  S.pointer.y = e.clientY;
});

window.addEventListener('pointerup', function () { S.pointer.active = false; });
window.addEventListener('pointercancel', function () { S.pointer.active = false; });

let startPressTime = 0;

function onStartPress() {
  const now = performance.now();
  if (now - startPressTime < 300) return;
  startPressTime = now;

  if (actx && actx.state === 'suspended') {
    try { actx.resume(); } catch (e) {}
  }
  startGame();
}

startBtn.addEventListener('click', onStartPress);

startBtn.addEventListener('touchend', function (e) {
  e.preventDefault();
  onStartPress();
}, { passive: false });

/* ==================== ИНИЦИАЛИЗАЦИЯ ==================== */
resize();
updateMenuStats();
renderShop();
updateHUD(true);
requestAnimationFrame(loop);

})();