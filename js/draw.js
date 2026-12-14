// =============================================
// draw.js - 유닛, 몬스터, 이펙트 그리기 (게임 ui.js와 도감 docs/gallery.html이 같이 씀)
// 여기 함수들은 ctx, canvas, TILE, PX_FONT, selectedUnit 같은 이름을 부르는 쪽(ui.js 또는 도감)에서 정해 둔다.
// game.js의 상태(game.monsters 등)와 함수(isBoss, getAbility 등)도 부르는 쪽 것을 쓴다.
// =============================================

// 픽셀 문양 Canvas (한 번 만들어 두고 재사용)
const iconCanvases = {};
function getIconCanvas(name) {
  if (!iconCanvases[name]) iconCanvases[name] = Sprites.makeIcon(name);
  return iconCanvases[name];
}

// 문양을 가운데(x, y) 기준으로 그리기 (size: 화면 픽셀, 12의 배수가 가장 선명)
function drawIconAt(name, x, y, size) {
  ctx.drawImage(getIconCanvas(name), Math.round(x - size / 2), Math.round(y - size / 2), size, size);
}

// 작은 픽셀 별 (기절, 반짝임)
function drawPixelStar(x, y, s, color = "#ffe066") {
  x = Math.round(x);
  y = Math.round(y);
  ctx.fillStyle = "#2a1d2e";
  ctx.fillRect(x - s * 1.5, y - s * 0.5 - 1, s * 3, s + 2);
  ctx.fillRect(x - s * 0.5 - 1, y - s * 1.5, s + 2, s * 3);
  ctx.fillStyle = color;
  ctx.fillRect(x - s * 1.5 + 1, y - s * 0.5, s * 3 - 2, s);
  ctx.fillRect(x - s * 0.5, y - s * 1.5 + 1, s, s * 3 - 2);
}

// 유닛마다 고정된 난수 (숨쉬기 박자가 서로 다르게)
const unitSeeds = new WeakMap();
function getUnitSeed(unit) {
  if (!unitSeeds.has(unit)) unitSeeds.set(unit, Math.random() * 10);
  return unitSeeds.get(unit);
}

// 유닛 하나 그리기. x, y는 픽셀(칸 가운데), scale은 1명일 때 1, 2명일 때 작게
function drawUnitIcon(unit, x, y, scale) {
  const grade = BALANCE.grades[unit.grade];
  const s = scale < 1 ? 2 : 3;               // 픽셀 확대 배수
  const feetY = y + (s === 3 ? 19 : 14);
  const now = performance.now();
  const seed = getUnitSeed(unit);
  const pose = getUnitPose(unit, now);
  pose.gray = unit.disabledTime > 0;

  Sprites.drawUnit(ctx, unit, grade.color, x, feetY, s, now, pose, seed);

  const headY = feetY - 17 * s;

  // 버프 받는 유닛: 머리 위 초록 화살표가 깜빡임
  if (unit.buff > 0 && Math.floor(now / 400) % 2 === 0) {
    ctx.fillStyle = "#2a1d2e";
    ctx.fillRect(x + 4 * s - 1, headY - 1, 3 * s + 2, 2 * s + 2);
    ctx.fillStyle = "#5cd65c";
    ctx.fillRect(x + 5 * s, headY, s, s);
    ctx.fillRect(x + 4 * s, headY + s, 3 * s, s);
  }

  // 공격 불가 상태: 원인별 문양 (얼림 얼음, 저주 해골, 화염 불)
  if (unit.disabledTime > 0) {
    const look = DISABLED_LOOKS[unit.disabledKind] || DISABLED_LOOKS.freeze;
    if (unit.disabledKind === "freeze") {
      // 얼음 덩어리
      ctx.fillStyle = "rgba(190, 235, 255, 0.55)";
      ctx.fillRect(x - 6 * s, feetY - 15 * s, 12 * s, 15 * s);
      ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
      ctx.fillRect(x - 5 * s, feetY - 14 * s, s, 5 * s);
      ctx.strokeStyle = "#2f8fd8";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 6 * s, feetY - 15 * s, 12 * s, 15 * s);
    }
    const bob = Math.round(Math.sin(now / 200) * 2);
    drawIconAt(look.icon, x + 5 * s, headY + bob, s === 3 ? 24 : 18);
  }

  // 선택된 유닛은 흰 모서리 표시
  if (unit === selectedUnit) {
    const l = Math.round(x - 7 * s), r = Math.round(x + 7 * s), t = Math.round(feetY - 17 * s), b = Math.round(feetY + 2 * s);
    const k = 3 * s;
    ctx.fillStyle = "#ffffff";
    for (const [cx, cy, dx, dy] of [[l, t, 1, 1], [r, t, -1, 1], [l, b, 1, -1], [r, b, -1, -1]]) {
      ctx.fillRect(dx > 0 ? cx : cx - k, dy > 0 ? cy : cy - 3, k, 3);
      ctx.fillRect(dx > 0 ? cx : cx - 3, dy > 0 ? cy : cy - k, 3, k);
    }
  }
}

// 공격 불가 원인별 모양 (얼음 거인 얼림, 리치 저주, 드래곤 화염)
const DISABLED_LOOKS = {
  freeze: { color: "#8fd8ff", icon: "eternalWinter", name: "얼림" },
  curse:  { color: "#c89bff", icon: "skull", name: "저주" },
  burn:   { color: "#ff8a3a", icon: "flame", name: "화염" },
};

// 몬스터 색 상태: 시간 정지 회색, 얼림/둔화 파랑, 보스 분노 빨강
function getMonsterState(m) {
  if (m.timeStopTime > 0) return "stop";
  if (m.freezeTime > 0 || getSlowAmount(m) > 0) return "slow";
  if (isBoss(m) && isBossEnraged(m)) return "rage";
  return "";
}

// 보스가 체력이 낮아 분노(빨라짐) 또는 갑옷(받는 피해 감소)이 켜졌는지
function isBossEnraged(m) {
  return getDamageTakenMul(m) < 1 || getMonsterSpeed(m) > m.speed * (1 - getSlowAmount(m)) + 1e-9;
}

// 체력바: 진한 테두리 + 빨간 칸
function drawHpBar(x, y, w, h, ratio) {
  x = Math.round(x);
  y = Math.round(y);
  ctx.fillStyle = "#2a1d2e";
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = "#7a2a2a";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = ratio > 0.3 ? "#ff5a5a" : "#ffb347";
  ctx.fillRect(x, y, Math.max(0, Math.round(w * ratio)), h);
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.fillRect(x, y, Math.max(0, Math.round(w * ratio)), Math.max(1, Math.floor(h / 3)));
}

// 몬스터마다 보이기만 하는 값: 나온 웨이브의 장(그림), 위아래로 비켜 그리는 거리(칸)
// 판정 위치(m.x, m.y)는 그대로다
const monsterLooks = new WeakMap();
let monsterScatterOn = true; // 도감 시연에서는 끈다

function getMonsterLook(m) {
  let look = monsterLooks.get(m);
  if (!look) {
    const scatter = monsterScatterOn && !isBoss(m) ? (Math.random() * 2 - 1) * BALANCE.effects.chapter.scatter : 0;
    look = { chapter: getChapter(game.wave || 1), dy: scatter };
    monsterLooks.set(m, look);
  }
  return look;
}

function drawMonsters() {
  const now = performance.now();
  // 아래쪽(화면 y가 큰) 몬스터가 위에 보이도록 y 순서로 그림
  const list = game.monsters.map((m) => ({ m, look: getMonsterLook(m) }));
  list.sort((a, b) => a.m.y + a.look.dy - (b.m.y + b.look.dy));
  for (const { m, look } of list) {
    const px = m.x * TILE;
    const py = (m.y + look.dy) * TILE;
    const boss = isBoss(m);
    const s = Sprites.getMonsterScale(m.type);
    const state = getMonsterVisualState(m, now);
    const moving = !isStopped(m);

    const headY = Sprites.drawMonster(ctx, m, px, py, now, state, moving, look.chapter);
    const bodyW = (boss ? 16 : 12) * s;
    const feetY = py + (boss ? 16 : 9);

    // 얼림: 얼음 덩어리
    if (m.freezeTime > 0) {
      const top = headY + s;
      ctx.fillStyle = "rgba(200, 240, 255, 0.55)";
      ctx.fillRect(px - bodyW / 2 - 2, top, bodyW + 4, feetY - top);
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fillRect(px - bodyW / 2 + 2, top + 3, 3, Math.min(14, feetY - top - 6));
      ctx.fillRect(px + bodyW / 2 - 6, top + 3, 3, 3);
      ctx.strokeStyle = "#2f8fd8";
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.round(px - bodyW / 2 - 2), Math.round(top), bodyW + 4, Math.round(feetY - top));
    }

    // 화상 (아스칼): 발밑에 작은 불꽃
    if (m.burnTime > 0) {
      const flick = Math.floor(now / 120) % 2;
      drawIconAt("flame", px - bodyW / 4, feetY - 8 - flick * 2, 18);
      drawIconAt("flame", px + bodyW / 4, feetY - 10 + flick * 2, 18);
    }

    // 체력바 (보스는 크게)
    const barW = boss ? 64 : Math.max(24, Math.round(bodyW * 0.8));
    const barH = boss ? 6 : 3;
    const barY = headY - barH - 6;
    drawHpBar(px - barW / 2, barY, barW, barH, m.hp / m.maxHp);

    // 기절: 머리 위에 별이 빙글빙글
    if (m.stunTime > 0) {
      for (let i = 0; i < 3; i++) {
        const a = now / 220 + (i * Math.PI * 2) / 3;
        drawPixelStar(px + Math.cos(a) * 11, barY - 8 + Math.sin(a) * 3, 3);
      }
    }
  }
}

// =============================================
// 이펙트: 공격 모션, 파편, 피해 숫자, 스킬 연출 (그림만, 게임 판정과 무관)
// game.js의 emitVfx 알림을 받아서 그린다
// =============================================

// 너무 많아지면 오래된 것부터 지움 (느려지지 않게)
const FX_LIMITS = { particles: 320, numbers: 36, shapes: 100 };
const fx = { particles: [], numbers: [], shapes: [], clock: 0, last: 0 };

const unitAttackAt = new WeakMap();   // 유닛 → { t: 공격한 시각, dir: 바라보는 방향 }
const monsterFlashUntil = new WeakMap(); // 몬스터 → 하얗게 깜빡임이 끝나는 시각
const tickDamage = new WeakMap();     // 몬스터 → 화상/불길 피해 모아 두기
let pendingCrit = null;               // 다음 명중이 치명타인 몬스터

// 몬스터 종류별 파편 색
const MONSTER_BITS = { goblinChief: "#7fbf3a", iceGiant: "#9fd8ff", lich: "#5b3f8f", dragon: "#d6433a" };

function addParticle(p) {
  if (fx.particles.length >= FX_LIMITS.particles) fx.particles.shift();
  p.age = 0;
  fx.particles.push(p);
}

function addShape(s) {
  if (fx.shapes.length >= FX_LIMITS.shapes) fx.shapes.shift();
  s.age = 0;
  fx.shapes.push(s);
}

// 사방으로 튀는 파편 (color가 배열이면 번갈아)
function burst(x, y, color, n, speed = 120, opts = {}) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.35 + Math.random() * 0.8);
    addParticle({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - (opts.up || 0),
      g: opts.g !== undefined ? opts.g : 260,
      life: (opts.life || 0.45) * (0.7 + Math.random() * 0.6),
      size: opts.size || 4,
      color: Array.isArray(color) ? color[i % color.length] : color,
      kind: opts.kind || "sq",
    });
  }
}

// 큰 숫자는 짧게 (12345 → 12k)
function shortNum(n) {
  n = Math.max(1, Math.round(n));
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e4) return Math.round(n / 1e3) + "k";
  return String(n);
}

function addNumber(x, y, text, color, big = false) {
  if (fx.numbers.length >= FX_LIMITS.numbers) fx.numbers.shift();
  fx.numbers.push({ x: x + (Math.random() - 0.5) * 14, y, text, color, big, age: 0, life: big ? 0.9 : 0.65 });
}

// game.js의 emitVfx 알림을 받아 이펙트를 만든다 (ui.js가 vfxHandler로 연결, 도감도 직접 부름)
function handleVfx(type, d) {
  switch (type) {
    case "attack":
      unitAttackAt.set(d.unit, { t: fx.clock, dir: d.target.x >= d.x ? 1 : -1 });
      break;
    case "hit":
      onHitFx(d);
      break;
    case "crit":
      pendingCrit = d.m;
      break;
    case "kill":
      onKillFx(d.m);
      break;
    case "impact":
      onImpactFx(d.p);
      break;
    case "castleHit":
      onCastleHit(d.kind);
      break;
    case "bossWarning":
      showBossWarning(d.wave, d.name);
      break;
    case "bossSummon": {
      // 고블린 족장 졸개 소환: 연기 뭉게뭉게
      const x = d.m.x * TILE, y = d.m.y * TILE;
      burst(x, y, ["#e8e0d0", "#c8c0b0", "#ffffff"], 16, 70, { kind: "smoke", g: -30, life: 0.9, size: 10 });
      break;
    }
    case "soul":
      // 리치 영혼 흡수: 초록 영혼이 보스에게 날아감
      addShape({ type: "bolt", kind: "soul", x1: d.x * TILE, y1: d.y * TILE, target: d.boss, life: 0.5 });
      break;
    case "bossFreeze":
      addShape({ type: "bolt", kind: "ice", x1: d.boss.x * TILE, y1: d.boss.y * TILE - 20, x2: d.x * TILE, y2: d.y * TILE, life: 0.35 });
      break;
    case "bossCurse":
      addShape({ type: "bolt", kind: "curse", x1: d.boss.x * TILE, y1: d.boss.y * TILE - 30, x2: d.x * TILE, y2: d.y * TILE, life: 0.5 });
      break;
    case "dragonBreath":
      addShape({ type: "fireStream", boss: d.boss, row: d.row, life: 0.5 });
      break;
    case "timeStop": {
      const slot = findSlotOfUnit(d.unit);
      const pos = slot ? getUnitPos(slot, slot.units.indexOf(d.unit)) : { x: BALANCE.map.cols / 2, y: BALANCE.map.rows / 2 };
      addShape({ type: "clockwave", x: pos.x * TILE, y: pos.y * TILE, life: 1.1 });
      break;
    }
  }
}

function onHitFx(d) {
  const m = d.m;
  const x = m.x * TILE;
  const y = m.y * TILE - 18;
  // 화상/불길: 매 프레임 조금씩이라 모아서 0.4초마다 표시
  if (d.tick) {
    const acc = tickDamage.get(m) || { sum: 0, t: fx.clock };
    acc.sum += d.amount;
    if (fx.clock - acc.t >= 0.4 && acc.sum >= 1) {
      addNumber(x, y, shortNum(acc.sum), "#ffb347");
      acc.sum = 0;
      acc.t = fx.clock;
    }
    tickDamage.set(m, acc);
    return;
  }
  monsterFlashUntil.set(m, fx.clock + 0.09);
  if (pendingCrit === m) {
    pendingCrit = null;
    addNumber(x, y - 6, shortNum(d.amount) + "!", "#ffa41b", true);
    burst(x, y + 10, ["#fff36a", "#ffffff"], 8, 140, { kind: "star", g: 0, life: 0.4, size: 3 });
  } else {
    addNumber(x, y, shortNum(d.amount), "#ffffff");
  }
}

function onKillFx(m) {
  const x = m.x * TILE;
  const y = (m.y + getMonsterLook(m).dy) * TILE;
  const color = isBoss(m) ? MONSTER_BITS[m.type] : Sprites.getMonsterColor(m.type, getMonsterLook(m).chapter);
  if (isBoss(m)) {
    burst(x, y, [color, "#ffffff", "#ffd23f"], 40, 220, { life: 0.9, size: 6 });
    addShape({ type: "ring", x, y, color: "#ffffff", r0: 10, r1: 140, life: 0.6, width: 8 });
    addShape({ type: "flash", x, y, color: "#ffffff", size: 120, life: 0.3 });
  } else {
    burst(x, y, [color, color, "#ffffff"], 11, 130, { up: 60, life: 0.5 });
  }
}

function onImpactFx(p) {
  const t = p.target;
  const x = t.x * TILE;
  const y = t.y * TILE;
  const grade = p.unit.grade;
  if (p.isMythic) {
    switch (p.unitType) {
      case "askal": burst(x, y, ["#ff7a1f", "#ffd23f"], 10, 150, { up: 40 }); break;
      case "leonhart":
        addShape({ type: "slash", x, y, r: 34, color: "#9fe3ff", life: 0.22, width: 8 });
        addShape({ type: "slash", x, y, r: 26, color: "#ffffff", life: 0.22, width: 4, flip: true });
        burst(x, y, ["#ffffff", "#9fe3ff"], 8, 160, { kind: "star", g: 0, size: 3 });
        break;
      case "seraphina":
        addShape({ type: "pillar", x, y, life: 0.4 });
        burst(x, y, ["#fff1a8", "#ffffff"], 8, 90, { kind: "star", g: -60, size: 3, life: 0.6 });
        break;
      case "nox":
        addShape({ type: "vortex", x, y, r: 22, life: 0.35 });
        break;
      case "chronoa":
        burst(x, y, ["#b8a6ff", "#fff4c2"], 7, 110, { kind: "star", g: 0, size: 3 });
        break;
    }
    return;
  }
  switch (p.unitType) {
    case "archer":
      burst(x, y, "#fff6c0", 3, 80, { size: 3, life: 0.25 });
      break;
    case "knight": {
      const big = grade === "legendary";
      addShape({ type: "slash", x, y, r: big ? 30 : 22, color: big ? "#ffd23f" : "#ffffff", life: 0.2, width: big ? 7 : 5 });
      if (big) addShape({ type: "ring", x: p.originX * TILE, y: p.originY * TILE, color: "#ffd23f", r0: 8, r1: p.range * TILE, life: 0.35, width: 4 });
      break;
    }
    case "buffer":
      burst(x, y, "#ffd84a", 4, 70, { kind: "star", g: 0, size: 3, life: 0.3 });
      break;
    case "sniper":
      addShape({ type: "line", x1: p.originX * TILE, y1: p.originY * TILE, x2: x, y2: y, color: grade === "legendary" ? "#ffd23f" : "#ffe9a8", life: 0.14 });
      burst(x, y, ["#ffd27a", "#ffffff"], 5, 120, { size: 3, life: 0.3 });
      break;
    case "bomber":
      burst(x, y, ["#3a3a4a", "#ff8c2a", "#ffd23f", "#8a6f45"], 14, 170, { up: 80, life: 0.55 });
      if (grade === "legendary") burst(x, y, ["#ff7a1f", "#ffe066"], 8, 60, { g: -80, life: 0.7, size: 5 });
      break;
    case "ice":
      burst(x, y, ["#cdf2ff", "#ffffff", "#6fc3ff"], 8, 110, { life: 0.35, size: 3 });
      break;
  }
}

// ---------- 소환 / 합성 / 강화 / 증강 반짝임 ----------

function slotCenterPx(slot) {
  return { x: (slot.col + 0.5) * TILE, y: (slot.row + 0.5) * TILE };
}

function fxSummon(slot, gradeKey) {
  if (!slot) return;
  const { x, y } = slotCenterPx(slot);
  const color = BALANCE.grades[gradeKey].color;
  const big = gradeKey === "legendary" || gradeKey === "mythic";
  addShape({ type: "beam", x, y, color, life: big ? 0.8 : 0.5, width: big ? 30 : 20 });
  burst(x, y + 10, [color, "#ffffff"], big ? 22 : 10, big ? 140 : 90, { kind: "star", g: -40, size: 3, life: 0.7 });
}

function fxMerge(slot, gradeKey) {
  if (!slot) return;
  const { x, y } = slotCenterPx(slot);
  const color = BALANCE.grades[gradeKey].color;
  addShape({ type: "flash", x, y, color: "#ffffff", size: 70, life: 0.3 });
  addShape({ type: "ring", x, y, color, r0: 8, r1: 80, life: 0.5, width: 6 });
  addShape({ type: "ring", x, y, color: "#ffffff", r0: 4, r1: 50, life: 0.4, width: 3 });
  addShape({ type: "beam", x, y, color, life: 0.7, width: 34 });
  burst(x, y, [color, "#ffffff", "#ffd23f"], 26, 200, { kind: "star", g: 60, size: 4, life: 0.8 });
  addNumber(x, y - 30, "합성!", color, true);
}

function fxUpgrade(gradeKey) {
  const color = BALANCE.grades[gradeKey].color;
  for (const slot of game.slots) {
    slot.units.forEach((u, i) => {
      if (u.grade !== gradeKey) return;
      const p = getUnitPos(slot, i);
      burst(p.x * TILE, p.y * TILE + 10, [color, "#ffffff"], 6, 70, { kind: "star", g: -90, size: 3, life: 0.7 });
      addShape({ type: "ring", x: p.x * TILE, y: p.y * TILE, color, r0: 4, r1: 30, life: 0.4, width: 3 });
    });
  }
}

function fxAugment() {
  const colors = ["#ff9ac1", "#6fc3ff", "#ffe066", "#b8a6ff", "#8fdc6a", "#ffffff"];
  for (let i = 0; i < 46; i++) {
    addParticle({ x: Math.random() * canvas.width, y: -10 - Math.random() * 120, vx: (Math.random() - 0.5) * 40, vy: 120 + Math.random() * 120, g: 40, life: 1.6 + Math.random() * 0.6, size: 4, color: colors[i % colors.length], kind: i % 3 ? "sq" : "star" });
  }
  addShape({ type: "flash", x: canvas.width / 2, y: canvas.height / 2, color: "#ffffff", size: canvas.width * 2, life: 0.25 });
}

// ---------- 공격 모션 / 몬스터 깜빡임 ----------

// 공격하면 0.22초 동안 살짝 튀어 오르고 앞으로 기울어진다 (기사는 더 크게 기울임)
function getUnitPose(unit) {
  const a = unitAttackAt.get(unit);
  if (!a) return {};
  const t = (fx.clock - a.t) / 0.22;
  if (t < 0 || t > 1) return {};
  const k = Math.sin(t * Math.PI);
  const melee = unit.type === "knight" || (unit.grade === "mythic" && unit.type === "leonhart");
  return { hop: k * (melee ? 1 : 2.5), lean: a.dir * k * (melee ? 0.28 : 0.1) };
}

// 몬스터 색 상태: 맞으면 하얗게, 감전이면 노랗게 깜빡임, 그 외 상태 색
function getMonsterVisualState(m, now) {
  if ((monsterFlashUntil.get(m) || -1) > fx.clock) return "flash";
  if (m.shockTime > 0 && Math.floor(now / 90) % 2 === 0) return "shock";
  return getMonsterState(m);
}

// ---------- 버퍼 파동 (바닥, 유닛보다 먼저) ----------

function drawBufferPulses() {
  ctx.lineWidth = 4;
  for (const slot of game.slots) {
    slot.units.forEach((u, i) => {
      if (u.type !== "buffer" || u.grade === "mythic" || u.disabledTime > 0) return;
      const range = getAbility(u).buffRange * TILE;
      const p = getUnitPos(slot, i);
      const phase = ((fx.clock + getUnitSeed(u)) % 2) / 2;
      ctx.strokeStyle = "rgba(255, 216, 74, " + (0.75 * (1 - phase)) + ")";
      ctx.beginPath();
      ctx.arc(p.x * TILE, p.y * TILE, Math.max(1, range * phase), 0, Math.PI * 2);
      ctx.stroke();
    });
  }
}

// ---------- 불길 (폭탄병 전설 화염 술사) ----------

function drawFires() {
  const now = performance.now();
  for (const f of game.fires) {
    const fade = Math.min(1, f.time / f.maxTime + 0.3);
    const cx = f.x * TILE, cy = f.y * TILE, r = f.radius * TILE;
    ctx.globalAlpha = 0.3 * fade;
    Sprites.pixelDisc(ctx, Math.round(cx / 4), Math.round(cy / 4), Math.round(r / 4), "#ff6a1f", 4);
    ctx.globalAlpha = fade;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + f.x;
      const d = r * (0.25 + 0.5 * ((i * 37) % 10) / 10);
      const flick = Math.floor(now / 110 + i) % 2;
      drawIconAt("flame", cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7 - flick * 3, flick ? 24 : 18);
    }
    ctx.globalAlpha = 1;
  }
}

// ---------- 투사체 ----------

function drawProjectiles() {
  for (const p of game.projectiles) {
    const x = Math.round(p.x * TILE);
    const y = Math.round(p.y * TILE);
    const grade = p.unit.grade;
    const kind = p.isMythic ? p.unitType : p.unitType;
    ctx.save();
    switch (kind) {
      case "archer": {
        ctx.translate(x, y);
        ctx.rotate(p.angle);
        const gold = grade === "legendary";
        ctx.fillStyle = "#2a1d2e";
        ctx.fillRect(-13, -2, 20, 4);
        ctx.fillStyle = gold ? "#c9a227" : "#8b5a2b";
        ctx.fillRect(-12, -1, 18, 2);
        ctx.fillStyle = gold ? "#fff6c0" : "#e8eef5";
        ctx.fillRect(5, -3, 5, 6);
        ctx.fillStyle = gold ? "#bff5ee" : "#ff4d4d";
        ctx.fillRect(-14, -4, 4, 2);
        ctx.fillRect(-14, 2, 4, 2);
        break;
      }
      case "knight":
      case "leonhart":
        break; // 근접 공격: 투사체 대신 베기 궤적
      case "sniper": {
        const len = 34;
        ctx.strokeStyle = grade === "legendary" ? "#ffd23f" : "#ffe9a8";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(p.angle) * len, y - Math.sin(p.angle) * len);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x - 2, y - 2, 4, 4);
        break;
      }
      case "bomber": {
        // 포물선: 출발점에서 목표까지 간 비율로 높이 계산
        const done = Math.hypot(p.x - p.originX, p.y - p.originY);
        const left = Math.hypot(p.target.x - p.x, p.target.y - p.y);
        const prog = done / Math.max(0.001, done + left);
        const h = Math.sin(prog * Math.PI) * TILE * 0.9;
        ctx.fillStyle = "rgba(42, 29, 46, 0.25)";
        ctx.fillRect(x - 5, y + 4, 10, 3);
        const by = Math.round(y - h);
        ctx.fillStyle = "#2a1d2e";
        ctx.fillRect(x - 6, by - 5, 12, 12);
        ctx.fillStyle = grade === "legendary" ? "#a02020" : "#3a3a4a";
        ctx.fillRect(x - 5, by - 4, 10, 10);
        ctx.fillStyle = "#7a7a92";
        ctx.fillRect(x - 3, by - 2, 3, 3);
        ctx.fillStyle = Math.floor(performance.now() / 60) % 2 ? "#ffb347" : "#ffe066";
        ctx.fillRect(x + 3, by - 9, 4, 4);
        break;
      }
      case "ice": {
        ctx.fillStyle = "rgba(160, 225, 255, 0.5)";
        ctx.fillRect(x - Math.cos(p.angle) * 10 - 3, y - Math.sin(p.angle) * 10 - 3, 6, 6);
        ctx.fillStyle = "#2a1d2e";
        ctx.fillRect(x - 6, y - 6, 12, 12);
        ctx.fillStyle = "#6fd0ff";
        ctx.fillRect(x - 5, y - 5, 10, 10);
        ctx.fillStyle = "#e0f6ff";
        ctx.fillRect(x - 3, y - 3, 5, 5);
        break;
      }
      case "askal": {
        if (Math.random() < 0.5) addParticle({ x, y, vx: 0, vy: -20, g: -40, life: 0.3, size: 4, color: Math.random() < 0.5 ? "#ff7a1f" : "#ffd23f", kind: "sq" });
        ctx.fillStyle = "#2a1d2e";
        ctx.fillRect(x - 8, y - 8, 16, 16);
        ctx.fillStyle = "#ff7a1f";
        ctx.fillRect(x - 7, y - 7, 14, 14);
        ctx.fillStyle = "#ffe066";
        ctx.fillRect(x - 4, y - 4, 8, 8);
        break;
      }
      default: {
        // 버퍼, 크로노아, 세라피나, 녹스: 색 구슬
        const colors = { buffer: ["#ffd84a", "#ffffff"], chronoa: ["#b8a6ff", "#fff4c2"], seraphina: ["#ffe066", "#ffffff"], nox: ["#5a2a8a", "#d9a6ff"] };
        const [c1, c2] = colors[kind] || [p.color, "#ffffff"];
        ctx.fillStyle = "#2a1d2e";
        ctx.fillRect(x - 6, y - 6, 12, 12);
        ctx.fillStyle = c1;
        ctx.fillRect(x - 5, y - 5, 10, 10);
        ctx.fillStyle = c2;
        ctx.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    ctx.restore();
  }
}

// ---------- game.js 화면 효과 (번개, 폭발, 브레스, 즉사, 화염 숨결, 글자) ----------

function drawEffects() {
  const now = performance.now();
  for (const e of game.effects) {
    const t = e.time / e.maxTime; // 1 → 0으로 줄어듦
    const first = !e.fxDone;
    e.fxDone = true;

    if (e.type === "lightning") {
      // 지그재그 번개 (매 프레임 모양이 바뀌어 지지직)
      const pts = e.points.map((p) => [p.x * TILE, p.y * TILE]);
      if (first) for (let i = 1; i < pts.length; i++) burst(pts[i][0], pts[i][1], ["#fff36a", "#ffffff"], 5, 110, { g: 0, size: 3, life: 0.25 });
      ctx.globalAlpha = Math.min(1, t * 1.5);
      ctx.lineCap = "square";
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1] - 10);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = i === 1 ? [pts[0][0], pts[0][1] - 10] : pts[i - 1];
        const [bx, by] = pts[i];
        for (let j = 1; j <= 4; j++) {
          const k = j / 4;
          const jit = j < 4 ? 16 : 0;
          ctx.lineTo(ax + (bx - ax) * k + (Math.random() - 0.5) * jit, ay + (by - ay) * k + (Math.random() - 0.5) * jit);
        }
      }
      ctx.strokeStyle = "#fff8a0";
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = "#ffd23f";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.lineCap = "butt";
    } else if (e.type === "explosion") {
      // 픽셀 폭발: 커지는 동그라미 3겹
      const cx = Math.round(e.x * TILE / 4);
      const cy = Math.round(e.y * TILE / 4);
      const r = (e.radius * TILE / 4) * (0.45 + 0.6 * (1 - t));
      ctx.globalAlpha = t;
      Sprites.pixelDisc(ctx, cx, cy, Math.round(r), "#ff8c2a", 4);
      Sprites.pixelDisc(ctx, cx, cy, Math.round(r * 0.7), "#ffd23f", 4);
      if (t > 0.5) Sprites.pixelDisc(ctx, cx, cy, Math.round(r * 0.35), "#ffffff", 4);
    } else if (e.type === "breath") {
      // 아스칼 브레스: 길을 따라 불길
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = TILE * 0.8;
      ctx.strokeStyle = "rgba(255, 106, 31, 0.45)";
      ctx.beginPath();
      for (let d = e.from; d <= e.to + 0.001; d += 0.25) {
        const pt = getPathPoint(Math.min(d, e.to));
        if (d === e.from) ctx.moveTo(pt.x * TILE, pt.y * TILE);
        else ctx.lineTo(pt.x * TILE, pt.y * TILE);
      }
      ctx.stroke();
      ctx.lineCap = "butt";
      ctx.lineJoin = "miter";
      let i = 0;
      for (let d = e.from; d <= e.to; d += 0.4, i++) {
        const pt = getPathPoint(d);
        const flick = Math.floor(now / 90 + i) % 2;
        drawIconAt("flame", pt.x * TILE + ((i * 13) % 9) - 4, pt.y * TILE - 4 - flick * 4, flick ? 30 : 24);
        if (first && i % 2 === 0) burst(pt.x * TILE, pt.y * TILE, ["#ff7a1f", "#ffd23f"], 2, 70, { g: -120, life: 0.6 });
      }
    } else if (e.type === "execute") {
      // 녹스 즉사: 보라 소용돌이
      if (first) addShape({ type: "vortex", x: e.x * TILE, y: e.y * TILE, r: 34, life: 0.5 });
    } else if (e.type === "rowFire") {
      // 드래곤 화염 숨결: 배치 칸 한 줄 전체에 불
      const y = e.row * TILE;
      ctx.globalAlpha = Math.min(1, t * 1.5);
      ctx.fillStyle = "rgba(255, 106, 31, 0.35)";
      ctx.fillRect(0, y + 4, canvas.width, TILE - 8);
      for (let x = 12, i = 0; x < canvas.width; x += 26, i++) {
        const flick = Math.floor(now / 100 + i) % 2;
        drawIconAt("flame", x, y + TILE / 2 + 2 - flick * 4, flick ? 36 : 30);
        if (first && i % 3 === 0) burst(x, y + TILE / 2, ["#ff7a1f", "#ffd23f", "#ffffff"], 3, 90, { g: -150, life: 0.7 });
      }
    } else if (e.type === "text") {
      // 위로 떠오르는 글자 (진한 테두리)
      ctx.globalAlpha = Math.min(1, t * 2);
      ctx.font = "14px " + PX_FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const ty = Math.round((e.y - (1 - t) * 0.5) * TILE);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#2a1d2e";
      ctx.strokeText(e.text, e.x * TILE, ty);
      ctx.fillStyle = e.color;
      ctx.fillText(e.text, e.x * TILE, ty);
    }
    ctx.globalAlpha = 1;
  }
}

// ---------- 파편, 모양, 숫자 그리기 ----------

function drawFx(dt) {
  // 파편
  for (const p of fx.particles) {
    p.age += dt;
    p.vy += p.g * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  fx.particles = fx.particles.filter((p) => p.age < p.life);
  for (const p of fx.particles) {
    const k = p.age / p.life;
    const x = Math.round(p.x), y = Math.round(p.y);
    if (p.kind === "smoke") {
      const s = Math.round(p.size * (0.6 + k));
      ctx.globalAlpha = 0.7 * (1 - k);
      ctx.fillStyle = p.color;
      ctx.fillRect(x - s / 2, y - s / 2, s, s);
    } else if (p.kind === "star") {
      ctx.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
      ctx.fillStyle = p.color;
      const s = p.size;
      ctx.fillRect(x - s, y, s * 3, s);
      ctx.fillRect(x, y - s, s, s * 3);
    } else {
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      ctx.fillStyle = p.color;
      ctx.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
    }
  }
  ctx.globalAlpha = 1;

  // 모양 (베기, 고리, 빛 기둥, 소용돌이, 날아가는 마법)
  for (const s of fx.shapes) s.age += dt;
  fx.shapes = fx.shapes.filter((s) => {
    if (s.age < s.life) return true;
    if (s.type === "bolt") boltArrive(s);
    return false;
  });
  for (const s of fx.shapes) drawShape(s, s.age / s.life);
  ctx.globalAlpha = 1;

  // 피해 숫자 (위로 떠오름)
  for (const n of fx.numbers) n.age += dt;
  fx.numbers = fx.numbers.filter((n) => n.age < n.life);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const n of fx.numbers) {
    const k = n.age / n.life;
    const pop = n.big ? 1 + 0.5 * Math.max(0, 1 - k * 5) : 1;
    ctx.font = Math.round((n.big ? 22 : 13) * pop) + "px " + PX_FONT;
    ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    const y = Math.round(n.y - k * (n.big ? 34 : 26));
    ctx.lineWidth = n.big ? 5 : 4;
    ctx.strokeStyle = "#2a1d2e";
    ctx.strokeText(n.text, n.x, y);
    ctx.fillStyle = n.color;
    ctx.fillText(n.text, n.x, y);
  }
  ctx.globalAlpha = 1;
}

// 날아간 마법이 도착: 도착 지점에 파편
function boltArrive(s) {
  const x2 = s.target ? s.target.x * TILE : s.x2;
  const y2 = s.target ? s.target.y * TILE : s.y2;
  const colors = { ice: ["#cdf2ff", "#ffffff", "#6fc3ff"], curse: ["#c77dff", "#5b3f8f"], soul: ["#5dff8a", "#b8ffcc"] };
  burst(x2, y2, colors[s.kind], 10, 110, { g: 0, life: 0.4, size: 4 });
}

function drawShape(s, k) {
  const a = 1 - k;
  switch (s.type) {
    case "slash": {
      // 초승달 베기 궤적
      ctx.globalAlpha = a;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      const start = s.flip ? 0.6 + k * 4 : -2.4 + k * 4;
      ctx.arc(s.x, s.y - 6, s.r, start, start + 1.7, !!s.flip);
      ctx.stroke();
      break;
    }
    case "ring": {
      ctx.globalAlpha = a;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r0 + (s.r1 - s.r0) * k, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "flash": {
      ctx.globalAlpha = 0.7 * a;
      ctx.fillStyle = s.color;
      const size = s.size * (0.5 + k * 0.5);
      ctx.fillRect(s.x - size / 2, s.y - size / 2, size, size);
      break;
    }
    case "beam": {
      // 소환/합성: 아래에서 위로 솟는 빛 기둥
      const w = Math.round(s.width * (1 - k * 0.7));
      ctx.globalAlpha = 0.55 * a;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x - w / 2, s.y - 70, w, 92);
      ctx.globalAlpha = 0.9 * a;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(s.x - w / 6, s.y - 70, Math.max(2, w / 3), 92);
      break;
    }
    case "pillar": {
      // 세라피나: 하늘에서 내려오는 빛 기둥
      const w = Math.round(24 * (1 - k * 0.6));
      const top = Math.round(s.y - 260 * Math.min(1, k * 4 + 0.2));
      ctx.globalAlpha = 0.5 * a;
      ctx.fillStyle = "#fff1a8";
      ctx.fillRect(s.x - w, top, w * 2, s.y + 10 - top);
      ctx.globalAlpha = a;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(s.x - w / 3, top, (w * 2) / 3, s.y + 10 - top);
      break;
    }
    case "vortex": {
      // 녹스: 안으로 빨려 들어가는 보라 소용돌이
      ctx.globalAlpha = a;
      for (let arm = 0; arm < 3; arm++) {
        for (let i = 0; i < 6; i++) {
          const ang = k * 9 + arm * 2.09 + i * 0.5;
          const r = s.r * (1 - k * 0.7) * (1 - i / 7);
          ctx.fillStyle = i % 2 ? "#c77dff" : "#5b2a8a";
          ctx.fillRect(Math.round(s.x + Math.cos(ang) * r) - 3, Math.round(s.y + Math.sin(ang) * r * 0.7) - 3, 6, 6);
        }
      }
      ctx.fillStyle = "#1e1428";
      ctx.fillRect(s.x - 4, s.y - 4, 8, 8);
      break;
    }
    case "line": {
      ctx.globalAlpha = a;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
      break;
    }
    case "bolt": {
      // 보스 마법 / 영혼이 날아감
      const x2 = s.target ? s.target.x * TILE : s.x2;
      const y2 = s.target ? s.target.y * TILE : s.y2;
      const x = s.x1 + (x2 - s.x1) * k;
      const y = s.y1 + (y2 - s.y1) * k - Math.sin(k * Math.PI) * 30;
      ctx.globalAlpha = 1;
      if (s.kind === "curse") drawIconAt("skull", x, y, 24);
      else if (s.kind === "ice") drawIconAt("eternalWinter", x, y, 24);
      else {
        ctx.fillStyle = "#5dff8a";
        ctx.fillRect(Math.round(x) - 6, Math.round(y) - 6, 12, 12);
        ctx.fillStyle = "#e0ffe8";
        ctx.fillRect(Math.round(x) - 3, Math.round(y) - 3, 6, 6);
      }
      if (Math.random() < 0.6) addParticle({ x, y, vx: 0, vy: 0, g: 0, life: 0.25, size: 4, color: s.kind === "curse" ? "#c77dff" : s.kind === "ice" ? "#cdf2ff" : "#5dff8a", kind: "sq" });
      break;
    }
    case "fireStream": {
      // 드래곤이 배치 칸 줄로 불을 내뿜음
      if (s.boss.gone) break;
      const bx = s.boss.x * TILE, by = s.boss.y * TILE;
      const ty = (s.row + 0.5) * TILE;
      ctx.globalAlpha = a;
      for (let i = 0; i < 8; i++) {
        const q = (i + k * 8) / 8 % 1;
        const x = bx + (canvas.width / 2 - bx) * q;
        const y = by + (ty - by) * q;
        drawIconAt("flame", x, y, 24 + q * 18);
      }
      break;
    }
    case "clockwave": {
      // 크로노아: 시계 모양 파동이 화면으로 퍼짐
      ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        const q = k - i * 0.15;
        if (q <= 0) continue;
        const r = q * 520;
        ctx.globalAlpha = Math.max(0, 1 - q) * 0.8;
        ctx.strokeStyle = i % 2 ? "#fff4c2" : "#b8a6ff";
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.stroke();
        // 시계 눈금 12개
        ctx.fillStyle = "#fff4c2";
        for (let j = 0; j < 12; j++) {
          const ang = (j / 12) * Math.PI * 2;
          ctx.fillRect(Math.round(s.x + Math.cos(ang) * r) - 3, Math.round(s.y + Math.sin(ang) * r) - 3, 6, 6);
        }
      }
      break;
    }
  }
}

// 크로노아 시간 정지 중: 화면이 푸르스름한 회색 + 가운데 멈춘 큰 시계
function drawTimeStopTint() {
  const e = game.effects.find((f) => f.type === "timeStop");
  if (!e) return;
  const t = e.time / e.maxTime;
  ctx.fillStyle = "rgba(80, 70, 150, " + (0.1 + 0.12 * t) + ")";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cx = canvas.width / 2, cy = canvas.height / 2, R = 80;
  ctx.globalAlpha = 0.18 + 0.25 * t;
  ctx.strokeStyle = "#fff4c2";
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#fff4c2";
  for (let j = 0; j < 12; j++) {
    const ang = (j / 12) * Math.PI * 2;
    ctx.fillRect(Math.round(cx + Math.cos(ang) * (R - 16)) - 4, Math.round(cy + Math.sin(ang) * (R - 16)) - 4, 8, 8);
  }
  // 바늘: 멈춘 채로 살짝 떨림
  const twitch = Math.sin(performance.now() / 60) * 0.04;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(-1.2) * R * 0.5, cy + Math.sin(-1.2) * R * 0.5);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(0.4 + twitch) * R * 0.75, cy + Math.sin(0.4 + twitch) * R * 0.75);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function fmt(n) {
  return Math.round(n * 100) / 100;
}

function pct(n) {
  return Math.round(n * 100) + "%";
}

// 특수 능력 설명 (balance.js 수치로 만든다)
function getAbilityText(unit) {
  const a = getAbility(unit);
  if (unit.grade === "mythic") {
    switch (unit.type) {
      case "askal":
        return "길 " + a.breathLength + "칸 브레스, " + a.burnDuration + "초 화상 (초당 " + pct(a.burnDpsRatio) + ")";
      case "chronoa":
        return a.stopInterval + "초마다 전체 몬스터 " + a.stopDuration + "초 정지 (보스 " + a.bossStopDuration + "초)";
      case "leonhart":
        return "처치마다 공격력 +" + a.killBonus + " (최대 +" + a.maxKillBonus + ")";
      case "seraphina":
        return "전체 유닛 공격력 +" + pct(a.allDamageBonus) + ", 웨이브마다 생명력 감소 " + a.lifeShieldPerWave + "회 막음";
      case "nox":
        return "체력 " + pct(a.executeBelow) + " 이하 몬스터 즉사 (보스 제외)";
    }
    return "";
  }
  switch (unit.type) {
    case "archer":
      return "화살 " + a.shots + "발" + (a.attackSpeedBonus ? ", 공속 +" + pct(a.attackSpeedBonus) : "");
    case "knight":
      return (a.stunAll ? "사거리 안 몬스터 전부 " : "") + "기절 " + a.stun + "초";
    case "buffer":
      return a.buffRange + "칸 안 유닛 공격력·공속 +" + pct(a.buffBonus * mulAug("bufferMul")) + " (여러 버퍼 합산, 최대 +" + pct(BALANCE.buffer.stackCap * mulAug("bufferMul")) + ")";
    case "lightning":
      return a.chain + "마리 연쇄" + (a.shock ? ", 감전 " + a.shock + "초" : "");
    case "sniper":
      return "보스 피해 +" + pct(a.bossBonus) + (a.critChance ? ", 치명타 " + pct(a.critChance) + " (" + a.critMul + "배)" : "");
    case "bomber":
      return "폭발 범위 " + a.splash + "칸" + (a.fireDuration ? ", 불길 " + a.fireDuration + "초 (초당 " + pct(a.fireDpsRatio) + ")" : "");
    case "ice":
      return a.slowDuration + "초간 이동속도 -" + pct(a.slow) + (a.freezeChance ? ", " + pct(a.freezeChance) + " 확률로 " + a.freezeDuration + "초 얼림" : "");
  }
  return "";
}


// 증강 선택 카드 한 장 (등급 이름, 문양, 이름, 효과). 모양은 style.css의 .aug-card
function makeAugmentCard(aug) {
  const tier = BALANCE.augments.tiers[aug.tier];
  const card = document.createElement("div");
  card.className = "aug-card tier-" + aug.tier;
  card.innerHTML =
    '<div class="aug-tier">' + tier.name + "</div>" +
    '<div class="aug-name">' + aug.name + "</div>" +
    '<div class="aug-desc">' + aug.desc + "</div>";
  card.insertBefore(Sprites.makeIcon(aug.id), card.children[1]);
  return card;
}

// =============================================
// 장(챕터) 배경과 연출: 보기만 하는 것, 게임 판정과 관계없음
// view: { current, from, t, clock, ambient, spawnAcc } (ui.js와 도감이 각자 하나씩 가짐)
// =============================================

function makeChapterView(chapter = 1) {
  return { current: chapter, from: chapter, t: -1, clock: 0, ambient: [], spawnAcc: 0, sparkAcc: 0 };
}

function getChapterData(id) {
  return CHAPTERS.find((c) => c.id === id) || CHAPTERS[0];
}

// 바로 그 장으로 (연출 없음): 새 게임, 개발자 웨이브 이동
function snapChapterView(view, chapter) {
  view.current = chapter;
  view.from = chapter;
  view.t = -1;
  view.ambient.length = 0;
}

// 장 전환 시작: 이전 장 주변 효과는 천천히 사라짐
function startChapterTransition(view, chapter) {
  view.from = view.current;
  view.current = chapter;
  view.t = 0;
  for (const p of view.ambient) if (p.fade === undefined) p.fade = BALANCE.effects.chapter.oldFadeTime;
}

// 부드럽게 빨라졌다 느려짐
function easeInOut(k) {
  return k * k * (3 - 2 * k);
}

// 전환 중 경계선 x 위치 (y 줄마다 물결, 4픽셀 계단). 전환이 아니면 null
function getChapterEdge(view, W) {
  const cfg = BALANCE.effects.chapter;
  if (view.t < 0 || view.t >= cfg.transitionTime) return null;
  const p = easeInOut(view.t / cfg.transitionTime);
  const A = cfg.waveAmp;
  const t = view.t;
  return (y) => {
    const wave = A * (0.6 * Math.sin(y / 37 + t * 5) + 0.4 * Math.sin(y / 13 - t * 3));
    return Math.round((p * (W + A * 2) - A + wave) / 4) * 4;
  };
}

// 매 프레임 시간 진행 (dt: 일시정지면 0)
function updateChapterView(view, dt, W, H) {
  const cfg = BALANCE.effects.chapter;
  view.clock += dt;
  if (view.t >= 0) {
    view.t += dt;
    if (view.t > Math.max(cfg.transitionTime, cfg.bannerTime, cfg.flashTime)) view.t = -1;
  }
  updateAmbient(view, dt, W, H);
}

// ---------- 주변 효과 (꽃잎, 눈, 안개, 불씨) ----------

const AMBIENT_RATE = { petals: 6, snow: 10, fog: 4, embers: 9 }; // 초당 생기는 수 (fog는 초록 불씨 수)

function rnd(a, b) {
  return a + Math.random() * (b - a);
}
function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function spawnAmbient(view, kind, W, H, inside = false) {
  const p = { kind, age: 0, life: 60, phase: Math.random() * 6.28, size: 4 };
  if (kind === "petals") {
    Object.assign(p, { x: rnd(-40, W), y: inside ? rnd(0, H) : -6, vx: rnd(6, 14), vy: rnd(22, 38), sway: 14, color: pick(["#ff9ac1", "#ffd6e8", "#ffffff"]) });
  } else if (kind === "snow") {
    Object.assign(p, { x: rnd(0, W + 40), y: inside ? rnd(0, H) : -4, vx: rnd(-8, -2), vy: rnd(28, 55), sway: 6, color: pick(["#ffffff", "#ffffff", "#e0f6ff"]) });
  } else if (kind === "fogBand") {
    const w = Math.round(rnd(160, 280) / 4) * 4;
    Object.assign(p, { x: inside ? rnd(-w, W) : -w, y: Math.round(rnd(0, H - 40) / 4) * 4, w, h: Math.round(rnd(24, 40) / 4) * 4, vx: rnd(8, 16), vy: 0, sway: 0, alpha: rnd(0.1, 0.16), color: "#e8e0ff" });
  } else if (kind === "greenEmber") {
    Object.assign(p, { x: rnd(0, W), y: H + 4, vx: 0, vy: rnd(-34, -18), sway: 8, life: rnd(5, 8), color: pick(["#5dff8a", "#b8ffcc"]) });
  } else if (kind === "ember") {
    Object.assign(p, { x: rnd(0, W), y: H + 4, vx: rnd(-5, 5), vy: rnd(-60, -30), sway: 10, life: rnd(3, 6), color: pick(["#ff8c2a", "#ffe066", "#ff5a3a"]) });
  } else if (kind === "spark") {
    Object.assign(p, { vx: rnd(30, 140), vy: rnd(-70, 70), sway: 0, life: rnd(0.3, 0.6) });
  }
  view.ambient.push(p);
  return p;
}

function updateAmbient(view, dt, W, H) {
  if (dt <= 0) return;
  const cfg = BALANCE.effects.chapter;
  const ch = getChapterData(view.current);
  const max = cfg.maxAmbient;

  // 지금 장의 효과 만들기
  const live = view.ambient.filter((p) => p.fade === undefined);
  if (ch.ambient === "fog" && live.filter((p) => p.kind === "fogBand").length < 5 && view.ambient.length < max) {
    spawnAmbient(view, "fogBand", W, H, true); // 화면 안 아무 곳에서 천천히 나타남
  }
  view.spawnAcc += dt * AMBIENT_RATE[ch.ambient];
  while (view.spawnAcc >= 1) {
    view.spawnAcc -= 1;
    if (view.ambient.length >= max) continue;
    const kind = { petals: "petals", snow: "snow", fog: "greenEmber", embers: "ember" }[ch.ambient];
    spawnAmbient(view, kind, W, H);
  }

  // 전환 경계선에서 튀는 작은 파편
  const edge = getChapterEdge(view, W);
  if (edge) {
    view.sparkAcc += dt * 40;
    while (view.sparkAcc >= 1) {
      view.sparkAcc -= 1;
      if (view.ambient.length >= max) continue;
      const y = Math.round(rnd(0, H) / 4) * 4;
      const p = spawnAmbient(view, "spark", W, H);
      p.x = edge(y);
      p.y = y;
      p.color = Math.random() < 0.6 ? ch.glow : "#ffffff";
    }
  }

  for (const p of view.ambient) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.fade !== undefined) p.fade -= dt;
  }
  view.ambient = view.ambient.filter((p) => p.age < p.life && (p.fade === undefined || p.fade > 0) &&
    p.y < H + 10 && p.y > -12 && p.x < W + 60 + (p.w || 0) && p.x > -80 - (p.w || 0));
}

function drawAmbient(view) {
  const cfg = BALANCE.effects.chapter;
  for (const p of view.ambient) {
    let a = Math.min(1, p.age / (p.kind === "fogBand" ? 3 : 0.4));
    if (p.life < 60) a = Math.min(a, (p.life - p.age) / (p.life * 0.3));
    if (p.fade !== undefined) a *= Math.max(0, p.fade / cfg.oldFadeTime);
    if (a <= 0) continue;
    const sx = p.sway ? Math.sin(p.age * 2 + p.phase) * p.sway : 0;
    const x = Math.round((p.x + sx) / 2) * 2;
    const y = Math.round(p.y / 2) * 2;
    ctx.fillStyle = p.color;
    if (p.kind === "fogBand") {
      ctx.globalAlpha = a * p.alpha;
      ctx.fillRect(x + 8, y, p.w - 16, p.h);
      ctx.fillRect(x, y + 4, p.w, p.h - 8);
    } else if (p.kind === "petals") {
      ctx.globalAlpha = a;
      const flat = Math.sin(p.age * 5 + p.phase) > 0; // 뒤집히며 펄럭임
      ctx.fillRect(x, y, flat ? 6 : 4, flat ? 2 : 4);
    } else {
      // 불씨는 깜빡임
      const flick = p.kind === "ember" || p.kind === "greenEmber" ? 0.6 + 0.4 * Math.sin(p.age * 12 + p.phase) : 1;
      ctx.globalAlpha = a * flick;
      ctx.fillRect(x, y, p.size, p.size);
    }
  }
  ctx.globalAlpha = 1;
}

// ---------- 배경 그리기 (전환 중이면 새 배경이 왼쪽부터 덮음) ----------

function drawChapterMap(view, pathTiles) {
  const { cols, rows } = BALANCE.map;
  const W = cols * TILE;
  const H = rows * TILE;
  const cur = Sprites.getBackground(TILE, cols, rows, pathTiles, view.current);
  const edge = getChapterEdge(view, W);
  if (!edge) {
    ctx.drawImage(cur, 0, 0);
    drawLavaGlow(view, view.current, null);
    return;
  }
  ctx.drawImage(Sprites.getBackground(TILE, cols, rows, pathTiles, view.from), 0, 0);
  drawLavaGlow(view, view.from, (x, y) => x >= edge(y));
  for (let y = 0; y < H; y += 4) {
    const w = Math.max(0, Math.min(W, edge(y)));
    if (w > 0) ctx.drawImage(cur, 0, y, w, 4, 0, y, w, 4);
  }
  drawLavaGlow(view, view.current, (x, y) => x < edge(y));

  // 경계선 빛 줄
  const glow = getChapterData(view.current).glow;
  for (let y = 0; y < H; y += 4) {
    const x = edge(y);
    if (x < -8 || x > W + 8) continue;
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = glow;
    ctx.fillRect(x - 8, y, 16, 4);
    ctx.globalAlpha = 0.9;
    ctx.fillRect(x - 4, y, 8, 4);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 2, y, 4, 4);
  }
  ctx.globalAlpha = 1;
}

// 용암 웅덩이가 밝아졌다 어두워졌다 (show(x, y): 그 자리가 보이는지, 전환 중에만)
function drawLavaGlow(view, chapter, show) {
  const spots = Sprites.getLavaSpots(chapter);
  if (spots.length === 0) return;
  const s = TILE / 12;
  spots.forEach(([cx, cy, r], i) => {
    if (show && !show(cx * s, cy * s)) return;
    const k = Math.sin(view.clock * 2.2 + i * 1.7);
    ctx.globalAlpha = k > 0 ? k * 0.55 : -k * 0.35;
    Sprites.pixelDisc(ctx, cx, cy, Math.max(1, r - 1), k > 0 ? "#fff3a0" : "#7a1f1a", s);
  });
  ctx.globalAlpha = 1;
}

// ---------- 흰 번쩍임 + 가운데 장 이름 띠 (맨 위에 그림) ----------

function drawChapterOverlay(view) {
  if (view.t < 0) return;
  const cfg = BALANCE.effects.chapter;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const t = view.t;

  if (t < cfg.flashTime) {
    ctx.globalAlpha = cfg.flashAlpha * (1 - t / cfg.flashTime);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  if (t >= cfg.bannerTime) return;
  const k = Math.min(1, t / 0.3, (cfg.bannerTime - t) / 0.4);
  const bandH = Math.round((76 * k) / 4) * 4;
  if (bandH <= 0) return;
  const ch = getChapterData(view.current);
  const cy = Math.round(H / 2);
  const top = cy - bandH / 2;
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = "#3b2414";
  ctx.fillRect(0, top, W, bandH);
  ctx.globalAlpha = 1;
  ctx.fillStyle = ch.glow;
  ctx.fillRect(0, top, W, 4);
  ctx.fillRect(0, top + bandH - 4, W, 4);
  if (k < 0.7) return;
  ctx.globalAlpha = Math.min(1, (k - 0.7) / 0.3);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#2a1d2e";
  ctx.font = "26px " + PX_FONT;
  const line1 = ch.id + "장 · " + ch.name;
  ctx.strokeText(line1, W / 2, cy - 11);
  ctx.fillStyle = "#ffe9b0";
  ctx.fillText(line1, W / 2, cy - 11);
  ctx.font = "14px " + PX_FONT;
  ctx.lineWidth = 4;
  const line2 = ch.waves + " · 보스: " + ch.boss;
  ctx.strokeText(line2, W / 2, cy + 18);
  ctx.fillStyle = "#e8d5b0";
  ctx.fillText(line2, W / 2, cy + 18);
  ctx.globalAlpha = 1;
}

// =============================================
// 출구의 성: 생명력 비율로 금이 가고, 몬스터가 들어오면 흔들림 (보이기만 함, 생명력 규칙과 관계없음)
// =============================================

const castleView = { stage: 0, known: false, shakeT: 0, shakeDur: 0, flashT: 0, smoke: [], smokeAcc: 0 };

// 현재/최대 생명력 비율 → 균열 단계 0~3
function getCastleStage(ratio) {
  let stage = 0;
  for (const v of BALANCE.effects.castle.crackAt) if (ratio <= v) stage += 1;
  return stage;
}

// 성 자리: 오른쪽 끝, 아래 끝은 출구 길 칸의 아래 (배치 칸을 가리지 않음)
function getCastleBox() {
  const s = BALANCE.effects.castle.scale;
  const exitRow = BALANCE.map.path[BALANCE.map.path.length - 1].row;
  const w = 16 * s;
  const h = 15 * s;
  const bottom = (exitRow + 1) * TILE;
  return { x: BALANCE.map.cols * TILE - w, top: bottom - h, bottom, w, h, s };
}

function resetCastleView() {
  Object.assign(castleView, { stage: 0, known: false, shakeT: 0, shakeDur: 0, flashT: 0, smoke: [], smokeAcc: 0 });
}

// 몬스터가 들어옴: 흔들림 + 빨간 번쩍임 + 돌 조각 (kind: normal / elite / boss)
function onCastleHit(kind) {
  const cfg = BALANCE.effects.castle;
  castleView.shakeT = castleView.shakeDur = cfg.shake[kind];
  castleView.flashT = cfg.flashTime;
  const b = getCastleBox();
  burst(b.x + 8 * b.s, b.top + 11 * b.s, ["#d8d0c0", "#b8ae9a", "#8a5a2b"], cfg.debris[kind], 150, { up: 90, life: 0.6, size: 4 });
}

// 매 프레임 (dt: 일시정지면 0)
function updateCastleView(dt, ratio) {
  const cfg = BALANCE.effects.castle;
  const b = getCastleBox();
  const stage = getCastleStage(ratio);
  if (!castleView.known) {
    castleView.known = true;
    castleView.stage = stage;
  } else if (stage > castleView.stage) {
    // 금이 더 감: 조각이 더 많이 튐
    castleView.stage = stage;
    burst(b.x + b.w / 2, b.top + b.h / 2, ["#d8d0c0", "#b8ae9a", "#2a1d2e"], cfg.debris.stageUp, 190, { up: 110, life: 0.8, size: 5 });
  } else if (stage < castleView.stage) {
    // 회복으로 금이 줄어듦: 노란 반짝이가 올라감
    castleView.stage = stage;
    burst(b.x + b.w / 2, b.top + b.h / 2, ["#ffe066", "#fff6c0"], cfg.debris.heal, 60, { kind: "star", g: -80, life: 0.9, size: 2 });
  }
  castleView.shakeT = Math.max(0, castleView.shakeT - dt);
  castleView.flashT = Math.max(0, castleView.flashT - dt);

  // 3단계: 양쪽 탑 위로 회색 연기
  if (castleView.stage >= 3 && dt > 0) {
    castleView.smokeAcc += dt * cfg.smokeRate;
    while (castleView.smokeAcc >= 1) {
      castleView.smokeAcc -= 1;
      if (castleView.smoke.length >= cfg.smokeMax) continue;
      const col = Math.random() < 0.5 ? 2 : 13.5;
      castleView.smoke.push({ x: b.x + col * b.s, y: b.top + 3 * b.s, vx: rnd(-4, 4), vy: rnd(-16, -9), age: 0, life: rnd(2, 3.5), size: Math.round(rnd(6, 10)) });
    }
  }
  for (const p of castleView.smoke) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  castleView.smoke = castleView.smoke.filter((p) => p.age < p.life);
}

function drawCastleView(now) {
  const cfg = BALANCE.effects.castle;
  const b = getCastleBox();
  const v = castleView;
  const dx = v.shakeT > 0 ? Math.round(Math.sin(now / 22) * cfg.shakePx * (v.shakeT / v.shakeDur)) : 0;
  const frame = Math.floor(now / 300) % 2;
  Sprites.drawCastle(ctx, b.x + dx, b.bottom, b.s, v.stage, frame, v.flashT > 0 ? "hurt" : "");
  for (const p of v.smoke) {
    const k = p.age / p.life;
    const size = Math.round((p.size * (0.7 + k)) / 2) * 2;
    ctx.globalAlpha = 0.5 * (1 - k);
    ctx.fillStyle = "#8a8494";
    ctx.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size);
  }
  ctx.globalAlpha = 1;
}
