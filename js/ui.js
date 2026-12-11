// =============================================
// ui.js - 버튼, 정보 표시, 화면 그리기, 마우스 조작
// =============================================

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const TILE = BALANCE.map.tileSize;
canvas.width = BALANCE.map.cols * TILE;
canvas.height = BALANCE.map.rows * TILE;
ctx.imageSmoothingEnabled = false; // 픽셀 그림이 흐려지지 않게

// 캔버스 글자도 갈무리 픽셀 폰트 (굵게는 쓰지 않음: 픽셀 폰트가 뭉개짐)
const PX_FONT = "Galmuri11, sans-serif";

// HTML 안의 <canvas data-icon="이름"> 에 픽셀 문양을 그린다
for (const el of document.querySelectorAll("canvas[data-icon]")) Sprites.paintIcon(el, el.dataset.icon);
Sprites.preload(); // 유닛/몬스터 그림을 미리 만들어 둠

// 버튼 안 문양 바꾸기 (바뀔 때만 다시 그림)
function setButtonIcon(button, name) {
  const icon = button.querySelector("canvas.icon");
  if (icon.dataset.icon === name) return;
  icon.dataset.icon = name;
  Sprites.paintIcon(icon, name);
}

// 마우스 위치 (칸 단위 소수 좌표, 캔버스 밖이면 null)
let mouse = null;
// 드래그 중인 유닛: { fromSlot, unit, startX, startY, active } (active = 실제로 끌기 시작함)
let drag = null;
// 클릭해서 선택한 유닛 (정보창에 표시)
let selectedUnit = null;

// 마우스를 이만큼(칸) 움직여야 클릭이 아니라 드래그로 본다
const DRAG_THRESHOLD = 0.15;

// 길이 지나가는 칸 목록을 미리 계산해 둔다 ("col,row" 문자열 집합)
const pathTiles = buildPathTiles();

function buildPathTiles() {
  const tiles = new Set();
  const path = BALANCE.map.path;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const stepC = Math.sign(b.col - a.col);
    const stepR = Math.sign(b.row - a.row);
    let c = a.col;
    let r = a.row;
    tiles.add(c + "," + r);
    while (c !== b.col || r !== b.row) {
      c += stepC;
      r += stepR;
      tiles.add(c + "," + r);
    }
  }
  return tiles;
}

// ---------- 마우스 위치로 찾기 ----------

function getSlotUnderMouse() {
  if (!mouse) return null;
  return getSlotAt(Math.floor(mouse.x), Math.floor(mouse.y));
}

// 마우스 아래 유닛: { slot, unit } (2명인 칸은 왼쪽/오른쪽 절반으로 구분)
function getUnitUnderMouse() {
  const slot = getSlotUnderMouse();
  if (!slot || slot.units.length === 0) return null;
  const index = slot.units.length === 2 && mouse.x - slot.col >= 0.5 ? 1 : 0;
  return { slot, unit: slot.units[index] };
}

// 드래그 중일 때 놓을 칸과 그 결과 (없으면 null)
function getDragTarget() {
  if (!drag || !drag.active) return null;
  const slot = getSlotUnderMouse();
  if (!slot) return null;
  return { slot, result: getDropResult(drag.fromSlot, drag.unit, slot) };
}

// ---------- 그리기 ----------

// 배경: 한 번 그려 둔 픽셀 배경을 복사 + 동굴 눈/성 깃발만 매 프레임
function drawMap() {
  const { cols, rows } = BALANCE.map;
  ctx.drawImage(Sprites.getBackground(TILE, cols, rows, pathTiles), 0, 0);
  Sprites.drawMapAnim(ctx, TILE, cols, performance.now());
}

// 드래그 결과별 칸 테두리 색: 이동 초록, 합성 노랑, 불가 빨강
const DROP_COLORS = { move: "#5cd65c", merge: "#ffd23f", invalid: "#ff4d4d" };

// 배치 칸 받침은 배경에 있음. 드래그 중이면 놓을 칸을 결과 색으로, 마우스를 올린 칸은 흰색으로
function drawSlots() {
  const target = getDragTarget();
  const hoverSlot = drag ? null : getSlotUnderMouse();

  for (const slot of game.slots) {
    let color = null;
    if (target && target.slot === slot && DROP_COLORS[target.result.action]) color = DROP_COLORS[target.result.action];
    else if (slot === hoverSlot) color = "#ffffff";
    if (color) Sprites.drawSlotHighlight(ctx, slot.col * TILE, slot.row * TILE, TILE, color);
  }
}

// 유닛 하나의 사거리 원 (맵 전체 사거리면 화면 테두리)
function drawRange(slot, unit) {
  const range = getUnitStats(unit).range;
  if (!isFinite(range)) {
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(255, 164, 27, 0.8)";
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
    return;
  }
  const pos = getUnitPos(slot, slot.units.indexOf(unit));
  ctx.beginPath();
  ctx.arc(pos.x * TILE, pos.y * TILE, range * TILE, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 244, 214, 0.25)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = "rgba(59, 42, 26, 0.7)";
  ctx.stroke();
  ctx.setLineDash([]);
}

// 선택한 유닛과 마우스를 올린 유닛의 사거리 (드래그 중에는 숨김)
function drawRanges() {
  if (drag && drag.active) return;

  const selectedSlot = selectedUnit ? findSlotOfUnit(selectedUnit) : null;
  if (selectedSlot) drawRange(selectedSlot, selectedUnit);

  const hover = getUnitUnderMouse();
  if (hover) {
    if (hover.unit !== selectedUnit) drawRange(hover.slot, hover.unit);
    setTooltip(hover.slot, hover.unit);
  }
}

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

// 칸 위의 유닛들 (드래그 중인 유닛은 제자리에 흐리게)
function drawUnits() {
  for (const slot of game.slots) {
    const scale = slot.units.length === 2 ? 0.58 : 1;
    slot.units.forEach((unit, index) => {
      const pos = getUnitPos(slot, index);
      const isDragged = drag && drag.active && drag.unit === unit;
      ctx.globalAlpha = isDragged ? 0.3 : 1;
      drawUnitIcon(unit, pos.x * TILE, pos.y * TILE, scale);
      ctx.globalAlpha = 1;
    });
  }
}

// 드래그 중인 유닛을 마우스 위치에 그린다
function drawDraggedUnit() {
  if (!drag || !drag.active || !mouse) return;
  drawUnitIcon(drag.unit, mouse.x * TILE, mouse.y * TILE, 1);
}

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

function drawMonsters() {
  const now = performance.now();
  for (const m of game.monsters) {
    const px = m.x * TILE;
    const py = m.y * TILE;
    const boss = isBoss(m);
    const s = Sprites.getMonsterScale(m.type);
    const state = getMonsterVisualState(m, now);
    const moving = !isStopped(m);

    const headY = Sprites.drawMonster(ctx, m, px, py, now, state, moving);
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
const MONSTER_BITS = { normal: "#6ccf5a", fast: "#ff7a6b", tank: "#8a96a8", elite: "#a04dff", goblinChief: "#7fbf3a", iceGiant: "#9fd8ff", lich: "#5b3f8f", dragon: "#d6433a" };

// 이펙트 시계: 일시정지면 멈추고 2배속이면 2배로 흐른다
function advanceFxClock() {
  const now = performance.now();
  const rdt = fx.last ? Math.min(0.05, (now - fx.last) / 1000) : 0;
  fx.last = now;
  const dt = isGameRunning() ? rdt * uiState.speed : 0;
  fx.clock += dt;
  return dt;
}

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

// ---------- game.js 알림 받기 ----------

vfxHandler = function (type, d) {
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
};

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
  const y = m.y * TILE;
  const color = MONSTER_BITS[m.type] || "#6ccf5a";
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

// 유닛 위 말풍선 "등급 이름 / 공격력 · 공속 · 사거리"
// 다른 그림 위에 보여야 하므로 내용만 기억해 두고 render 마지막에 그린다
let pendingTooltip = null;
function setTooltip(slot, unit) {
  const grade = BALANCE.grades[unit.grade];
  const stats = getUnitStats(unit);
  const range = isFinite(stats.range) ? stats.range + "칸" : "맵 전체";
  pendingTooltip = {
    x: (slot.col + 0.5) * TILE,
    y: slot.row * TILE - 4,
    title: grade.name + " " + getUnitDisplayName(unit) + " - " + getAbilityText(unit),
    detail: "공격력 " + fmt(stats.damage) + " · 공속 " + fmt(stats.attackSpeed) + " · 사거리 " + range,
    color: grade.color,
  };
}

// 소수점 둘째 자리까지만 (10.000001 → 10)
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

function flushTooltip() {
  if (!pendingTooltip) return;
  const t = pendingTooltip;
  pendingTooltip = null;

  ctx.font = "13px " + PX_FONT;
  const w = Math.max(ctx.measureText(t.title).width, ctx.measureText(t.detail).width) + 16;
  const h = 40;
  // 화면 밖으로 나가지 않게 위치 조정
  const x = Math.min(Math.max(t.x - w / 2, 2), canvas.width - w - 2);
  const y = t.y - h < 2 ? t.y + TILE + 8 : t.y - h;

  ctx.fillStyle = "rgba(42, 29, 46, 0.94)";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = t.color;
  ctx.fillRect(x, y, w, 3);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = t.color;
  ctx.fillText(t.title, x + 8, y + 5);
  ctx.font = "12px " + PX_FONT;
  ctx.fillStyle = "#f0e6d2";
  ctx.fillText(t.detail, x + 8, y + 22);
}

// 신화 등장: 화면이 하얗게 번쩍인 뒤 큰 문구가 잠깐 떠 있음
let mythicBanner = null; // { text, color, start, duration }
function showMythicBanner(text, color, duration) {
  mythicBanner = { text, color, start: performance.now(), duration: duration * 1000 };
}

function drawMythicBanner() {
  if (!mythicBanner) return;
  const elapsed = performance.now() - mythicBanner.start;
  if (elapsed > mythicBanner.duration) {
    mythicBanner = null;
    return;
  }

  // 번쩍임 (처음 잠깐)
  const flashMs = BALANCE.effects.mythicFlash * 1000;
  if (elapsed < flashMs) {
    ctx.fillStyle = "rgba(255, 255, 255, " + 0.8 * (1 - elapsed / flashMs) + ")";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // 큰 문구 (마지막 0.5초 동안 흐려짐)
  const fadeOut = Math.min(1, (mythicBanner.duration - elapsed) / 500);
  const pop = Math.min(1, elapsed / 200); // 처음에 커지면서 등장
  ctx.globalAlpha = fadeOut;
  // 진한 띠 + 위아래 색 줄
  const by = Math.round(canvas.height / 2 - 42);
  ctx.fillStyle = "rgba(42, 29, 46, 0.88)";
  ctx.fillRect(0, by, canvas.width, 84);
  ctx.fillStyle = mythicBanner.color;
  ctx.fillRect(0, by, canvas.width, 4);
  ctx.fillRect(0, by + 80, canvas.width, 4);
  ctx.font = Math.round(36 * (0.7 + 0.3 * pop)) + "px " + PX_FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#2a1d2e";
  ctx.strokeText(mythicBanner.text, canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = Math.floor(elapsed / 120) % 2 ? "#ffffff" : mythicBanner.color;
  ctx.fillText(mythicBanner.text, canvas.width / 2, canvas.height / 2);
  // 반짝이는 별
  for (let i = 0; i < 6; i++) {
    const sx = canvas.width / 2 + Math.cos(elapsed / 300 + i) * (260 + i * 10);
    const sy = canvas.height / 2 + Math.sin(elapsed / 200 + i * 2) * 30;
    drawPixelStar(sx, sy, 3, i % 2 ? "#ffffff" : mythicBanner.color);
  }
  ctx.globalAlpha = 1;
}

// 보스 등장 경고: 가운데 WARNING 띠 + 화면 테두리 빨간 깜빡임 (보기만 하는 연출)
let bossWarning = null; // { sub, start }
function showBossWarning(wave, name) {
  bossWarning = { sub: "웨이브 " + wave + " · " + name + " 등장!", start: performance.now() };
}

// 노랑/검정 빗금 경고선 (y부터 높이 h)
function drawHazardStripe(y, h) {
  ctx.fillStyle = "#1a1418";
  ctx.fillRect(0, y, canvas.width, h);
  ctx.fillStyle = "#ffd23f";
  const w = 12; // 빗금 한 칸 너비 (픽셀 느낌으로 2px 계단)
  for (let row = 0; row < h; row += 2) {
    for (let x = -w * 2 - row; x < canvas.width; x += w * 2) {
      ctx.fillRect(x, y + row, w, Math.min(2, h - row));
    }
  }
}

function drawBossWarning() {
  if (!bossWarning) return;
  const cfg = BALANCE.effects.bossWarning;
  const elapsed = (performance.now() - bossWarning.start) / 1000;
  if (elapsed > cfg.duration) {
    bossWarning = null;
    return;
  }

  // 화면 테두리 빨간 깜빡임
  if (Math.floor(elapsed / cfg.borderBlink) % 2 === 0) {
    ctx.fillStyle = "#ff4d4d";
    const b = 6;
    ctx.fillRect(0, 0, canvas.width, b);
    ctx.fillRect(0, canvas.height - b, canvas.width, b);
    ctx.fillRect(0, 0, b, canvas.height);
    ctx.fillRect(canvas.width - b, 0, b, canvas.height);
  }

  // 펼치기/접기: 몇 단계로 끊어서 (0 → 1)
  const open = Math.min(elapsed, cfg.duration - elapsed) / cfg.foldTime;
  const step = Math.min(cfg.foldSteps, Math.floor(open * cfg.foldSteps) + 1);
  const ratio = step / cfg.foldSteps;

  const fullH = 116;
  const h = Math.max(4, Math.round(fullH * ratio / 2) * 2);
  const cy = Math.round(canvas.height / 2);
  const top = cy - h / 2;
  ctx.fillStyle = "#2a1d2e";
  ctx.fillRect(0, top, canvas.width, h);

  // 위아래: 빨간 테두리 + 노랑/검정 줄무늬
  const border = 4, stripe = 10;
  ctx.fillStyle = "#ff4d4d";
  ctx.fillRect(0, top - border, canvas.width, border);
  ctx.fillRect(0, top + h, canvas.width, border);
  drawHazardStripe(top - border - stripe, stripe);
  drawHazardStripe(top + h + border, stripe);

  // 다 펼쳐졌을 때만 글자
  if (ratio < 1) return;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "44px " + PX_FONT;
  ctx.fillStyle = Math.floor(elapsed / cfg.textBlink) % 2 ? "#ffffff" : "#ff4d4d";
  ctx.fillText("WARNING", canvas.width / 2, cy - 14);
  ctx.font = "16px " + PX_FONT;
  ctx.fillStyle = "#ffd98a";
  ctx.fillText(bossWarning.sub, canvas.width / 2, cy + 30);
}

// 화면 위 보스 체력바 (크게) + 남은 시간
function drawBossBar() {
  const boss = game.boss;
  if (!boss || boss.gone) return;
  const data = getMonsterData(boss);

  const w = Math.round(canvas.width * 0.56);
  const h = 14;
  const x = Math.round((canvas.width - w) / 2);
  const y = 30;

  // 판: 진한 테두리 + 크림색 (계단 모서리)
  const px = x - 12, py = 4, pw = w + 24, ph = 50;
  ctx.fillStyle = "#3b2a1a";
  ctx.fillRect(px + 4, py, pw - 8, ph);
  ctx.fillRect(px, py + 4, pw, ph - 8);
  ctx.fillStyle = "#fff4d6";
  ctx.fillRect(px + 4, py + 3, pw - 8, ph - 6);
  ctx.fillRect(px + 3, py + 4, pw - 6, ph - 8);

  // 왕관 + 이름 / 상태 / 남은 시간
  drawIconAt("royalGrant", x + 9, 17, 18);
  ctx.font = "13px " + PX_FONT;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = "#3b2a1a";
  ctx.fillText(data.name, x + 22, 17);

  const notes = [];
  const reduction = 1 - getDamageTakenMul(boss);
  if (reduction > 0.001) notes.push("받는 피해 -" + Math.round(reduction * 100) + "%");
  if (getMonsterSpeed(boss) > boss.speed * (1 - getSlowAmount(boss)) + 1e-9) notes.push("분노!");
  if (notes.length > 0) {
    ctx.fillStyle = "#d03030";
    ctx.fillText(notes.join(" · "), x + 30 + ctx.measureText(data.name).width, 17);
  }

  const secs = Math.ceil(game.bossTimer);
  ctx.textAlign = "right";
  ctx.fillStyle = secs <= 15 && Math.floor(performance.now() / 300) % 2 ? "#ff4d4d" : "#3b2a1a";
  ctx.fillText("남은 시간 " + secs + "초", x + w, 17);

  // 체력바 (10칸 눈금)
  drawHpBar(x, y, w, h, boss.hp / boss.maxHp);
  ctx.fillStyle = "rgba(42, 29, 46, 0.35)";
  for (let i = 1; i < 10; i++) ctx.fillRect(x + Math.round((w * i) / 10), y, 2, h);
  ctx.font = "11px " + PX_FONT;
  ctx.textAlign = "center";
  ctx.fillStyle = "#2a1d2e";
  const hpText = Math.ceil(boss.hp).toLocaleString() + " / " + boss.maxHp.toLocaleString();
  ctx.fillText(hpText, x + w / 2 + 1, y + h / 2 + 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(hpText, x + w / 2, y + h / 2 + 1);
}

// ---------- 화면 상태: 시작 전 / 일시정지 / 속도 (main.js가 읽음) ----------
const uiState = {
  started: false,  // 시작 화면에서 "게임 시작"을 눌렀는지
  paused: false,   // 일시정지
  speed: 1,        // 게임 속도 배수 (1배 / 2배)
};
const SPEEDS = [1, 2];

// 지금 게임이 흘러가야 하는지 (main.js의 게임 루프에서 사용)
function isGameRunning() {
  return uiState.started && !uiState.paused;
}

// 플레이어가 버튼/마우스로 조작할 수 있는지 (시작 후, 일시정지 아님, 증강 선택 중 아님, 게임 진행 중)
function canInteract() {
  return isGameRunning() && canAct();
}

// 매 프레임 화면 전체를 다시 그린다
function render() {
  const fxDt = advanceFxClock();
  drawMap();
  drawSlots();
  drawRanges();
  drawBufferPulses();
  drawUnits();
  drawFires();
  drawMonsters();
  drawProjectiles();
  drawEffects();
  drawFx(fxDt);
  drawTimeStopTint();
  drawBossBar();
  drawMythicBanner();
  drawBossWarning();
  drawDraggedUnit();
  flushTooltip();
  updateHud();
}

// ---------- 마우스: 클릭 = 선택, 드래그 = 이동/합성 ----------

// 마우스 위치 → 칸 단위 소수 좌표 (캔버스 밖이면 null)
function getMousePos(e) {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (canvas.width / rect.width) / TILE;
  const y = (e.clientY - rect.top) * (canvas.height / rect.height) / TILE;
  const inside = x >= 0 && y >= 0 && x < BALANCE.map.cols && y < BALANCE.map.rows;
  return inside ? { x, y } : null;
}

canvas.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  e.preventDefault(); // 드래그할 때 글자가 선택되지 않게
  mouse = getMousePos(e);
  if (!canInteract() || !mouse) return;

  const hit = getUnitUnderMouse();
  if (hit) {
    drag = { fromSlot: hit.slot, unit: hit.unit, startX: mouse.x, startY: mouse.y, active: false };
  } else {
    selectUnit(null); // 빈 곳 클릭 → 선택 해제
  }
});

// 캔버스 밖으로 끌고 나가도 추적하도록 window에서 받는다
window.addEventListener("mousemove", (e) => {
  mouse = getMousePos(e);
  if (drag && !drag.active && mouse) {
    if (Math.hypot(mouse.x - drag.startX, mouse.y - drag.startY) > DRAG_THRESHOLD) {
      drag.active = true;
    }
  }
  canvas.style.cursor = drag && drag.active ? "grabbing" : getUnitUnderMouse() ? "grab" : "default";
});

window.addEventListener("mouseup", () => {
  if (!drag) return;
  const d = drag;
  drag = null;

  // 거의 안 움직였으면 클릭 → 유닛 선택
  if (!d.active) {
    selectUnit(d.unit);
    return;
  }

  const toSlot = getSlotUnderMouse();
  if (!toSlot) return; // 칸이 아닌 곳에 놓으면 취소

  const result = moveUnit(d.fromSlot, d.unit, toSlot);
  if (result.action === "merge") {
    fxMerge(findSlotOfUnit(result.newUnit), result.newUnit.grade);
    const grade = BALANCE.grades[result.newUnit.grade];
    let text = (result.doubled ? "이중 합성! " : "합성! ") + grade.name + " " + getUnitDisplayName(result.newUnit);
    if (result.refund) text += " · 재료 반환: " + describeGrant(result.refund);
    showMessage(text, grade.color, result.doubled || result.refund ? BALANCE.messages.boss : BALANCE.messages.normal);
    Sound.play(result.newUnit.grade === "legendary" ? "summon_legendary" : "merge");
  } else if (result.action === "move") {
    Sound.play("click");
  } else if (result.action === "invalid") {
    showMessage(result.reason);
    Sound.play("error");
  }
});

// 글자 입력칸에 입력 중인지 (개발자 패널 등)
function isTyping(e) {
  const t = e.target;
  return !!t && (t.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName));
}

// Esc: 드래그 취소 + 선택 해제 / P: 일시정지 / S: 선택한 유닛 판매
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    drag = null;
    selectUnit(null);
  } else if (e.key === "p" || e.key === "P") {
    togglePause();
  } else if (e.code === "KeyS") {
    // 한글 입력 상태에서도 되도록 key 대신 code로 확인
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e)) return;
    if (!selectedUnit || !elAugmentOverlay.hidden) return;
    e.preventDefault();
    sellSelectedUnit();
  }
});

// ---------- 정보 표시 / 버튼 ----------

const elLife = document.getElementById("life");
const elGold = document.getElementById("gold");
const elWave = document.getElementById("wave");
const elSlotsUsed = document.getElementById("slotsUsed");
const elRemaining = document.getElementById("remaining");
const elMessage = document.getElementById("message");
const elInfoContent = document.getElementById("infoContent");
const btnSummon = document.getElementById("btnSummon");
const btnWave = document.getElementById("btnWave");
const btnRestart = document.getElementById("btnRestart");
const btnSell = document.getElementById("btnSell");
const btnCloseInfo = document.getElementById("btnCloseInfo");
const elAugmentOverlay = document.getElementById("augmentOverlay");
const elAugmentTitle = document.getElementById("augmentTitle");
const elAugmentCards = document.getElementById("augmentCards");
const elAugmentItems = document.getElementById("augmentItems");
const btnReroll = document.getElementById("btnReroll");
const elShieldStat = document.getElementById("shieldStat");
const elShield = document.getElementById("shield");
const elStartScreen = document.getElementById("startScreen");
const elPauseScreen = document.getElementById("pauseScreen");
const elEndScreen = document.getElementById("endScreen");
const elEndIcon = document.getElementById("endIcon");
const elEndTitle = document.getElementById("endTitle");
const elEndReason = document.getElementById("endReason");
const elEndStats = document.getElementById("endStats");
const elEndAugments = document.getElementById("endAugments");
const btnStart = document.getElementById("btnStart");
const btnResume = document.getElementById("btnResume");
const btnEndRestart = document.getElementById("btnEndRestart");
const btnPause = document.getElementById("btnPause");
const btnSpeed = document.getElementById("btnSpeed");
const btnMute = document.getElementById("btnMute");
const elVolume = document.getElementById("volume");

document.getElementById("totalWaves").textContent = BALANCE.wave.totalWaves;
document.getElementById("slotsTotal").textContent = BALANCE.map.slots.length;
btnSummon.textContent = "소환 (" + getSummonCost() + "골드)";


// 버튼 옆에 잠깐 안내 문구 표시 (duration: 초)
let messageTimer = null;
function showMessage(text, color = "#ff6b6b", duration = BALANCE.messages.normal) {
  elMessage.textContent = text;
  elMessage.style.color = color;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (elMessage.textContent = ""), duration * 1000);
}

// game.js가 쌓아 둔 알림을 꺼내서 표시 (한 프레임에 여러 개면 마지막 것이 보임)
// big: 신화 등장처럼 화면 가운데 크게 띄우는 알림
function flushGameEvents() {
  while (game.events.length > 0) {
    const e = game.events.shift();
    if (e.big) showMythicBanner(e.text, e.color, e.duration);
    else showMessage(e.text, e.color, e.duration);
  }
}

// 유닛 선택 / 해제 후 정보창 다시 그리기
function selectUnit(unit) {
  selectedUnit = unit;
  renderInfoPanel();
}

// 정보창 내용을 바꾸는 값들 (버프, 공격 불가, 강화 레벨). 이 값이 달라지면 정보창을 다시 그린다
function getInfoKey(unit) {
  if (!unit) return "";
  return [unit.buff, unit.disabledTime > 0, getUpgradeLevel(unit.grade), unit.killBonus, getSeraphinaBonus(), game.augments.length].join("|");
}
let shownInfoKey = "";

// 정보창: 이름, 등급, 공격력, 공속, 사거리, 판매 가격, 능력 (글자는 모두 balance.js 데이터)
function renderInfoPanel() {
  shownInfoKey = getInfoKey(selectedUnit);
  if (!selectedUnit) {
    elInfoContent.innerHTML = '<span class="muted">유닛 클릭: 정보 보기 · 드래그: 다른 칸으로 이동 (같은 캐릭터 2명 칸에 놓으면 합성) · S: 판매</span>';
    btnSell.hidden = true;
    btnCloseInfo.hidden = true;
    return;
  }

  const grade = BALANCE.grades[selectedUnit.grade];
  const stats = getUnitStats(selectedUnit);
  const range = isFinite(stats.range) ? stats.range + "칸" : "맵 전체";
  const price = getSellPrice(selectedUnit);

  elInfoContent.innerHTML =
    '<div class="info-stats">' +
    '<span class="info-name grade-text" style="--grade-color:' + grade.color + '">' + getUnitDisplayName(selectedUnit) + "</span>" +
    '<span>등급 <b class="grade-text" style="--grade-color:' + grade.color + '">' + grade.name + "</b></span>" +
    "<span>공격력 <b>" + fmt(stats.damage) + "</b>" +
    (stats.upgradeBonus > 0 ? ' <span class="upgraded">(+' + pct(stats.upgradeBonus) + " 강화)</span>" : "") +
    (stats.augmentBonus > 0 ? ' <span class="augmented">(+' + pct(stats.augmentBonus) + " 증강)</span>" : "") + "</span>" +
    (selectedUnit.killBonus > 0 ? '<span class="killbonus">처치 보너스 +' + selectedUnit.killBonus + "</span>" : "") +
    (stats.seraphinaBonus > 0 ? '<span class="blessed">성녀의 축복 +' + pct(stats.seraphinaBonus) + "</span>" : "") +
    "<span>공속 <b>" + fmt(stats.attackSpeed) + "</b>/초</span>" +
    "<span>사거리 <b>" + range + "</b></span>" +
    (selectedUnit.buff > 0 ? '<span class="buffed">버프 +' + pct(selectedUnit.buff) + "</span>" : "") +
    (selectedUnit.disabledTime > 0 ? '<span class="disabled">' + (DISABLED_LOOKS[selectedUnit.disabledKind] || DISABLED_LOOKS.freeze).name + " (공격 불가)</span>" : "") +
    "<span>판매 가격 <b>" + price + "골드</b></span>" +
    "</div>" +
    '<div class="ability">능력: ' + getAbilityText(selectedUnit) + "</div>";
  btnSell.innerHTML = "판매 (+" + price + '골드) <span class="key-hint">S</span>';
  btnSell.hidden = false;
  btnCloseInfo.hidden = false;
}

function updateHud() {
  // 선택한 유닛이 합성/판매로 사라졌으면 정보창 닫기, 버프가 바뀌었으면 다시 그리기
  if (selectedUnit && !findSlotOfUnit(selectedUnit)) selectUnit(null);
  if (selectedUnit && getInfoKey(selectedUnit) !== shownInfoKey) renderInfoPanel();

  elLife.textContent = game.life;
  elGold.textContent = game.gold;
  elWave.textContent = game.wave;
  elSlotsUsed.textContent = game.slots.length - getEmptySlots().length;
  elRemaining.textContent = game.monsters.length + game.spawnQueue.length;

  // 세라피나 보호막: 세라피나가 있을 때만 표시
  const hasShield = hasMythic("seraphina");
  elShieldStat.hidden = !hasShield;
  if (hasShield) {
    const left = getShieldsLeft();
    elShield.textContent = left > 0 ? "준비 (" + left + ")" : "사용됨";
    elShieldStat.classList.toggle("used", left === 0);
  }
  const interact = isGameRunning();   // 시작 전이거나 일시정지면 버튼도 잠금
  btnSummon.disabled = !interact || !canSummon();
  const summonText = "소환 (" + getSummonCost() + "골드)";
  if (btnSummon.textContent !== summonText) btnSummon.textContent = summonText;
  updateUpgradePanel();
  btnSell.disabled = !canInteract();
  renderAugmentOverlay();
  renderAugmentList();
  flushGameEvents();
  flushSounds();
  renderScreens();

  // 웨이브 버튼: 진행 중이면 비활성, 아니면 다음 웨이브 번호와 받을 골드 표시
  btnWave.disabled = !interact || !canStartNextWave();
  if (game.waveActive) {
    btnWave.textContent = "웨이브 " + game.wave + " 진행 중...";
  } else if (canStartNextWave()) {
    const next = game.wave + 1;
    btnWave.textContent = "다음 웨이브 (" + next + ") +" + getWaveGold(next) + "골드";
  } else {
    btnWave.textContent = "다음 웨이브";
  }
}

// ---------- 등급별 강화 패널 ----------

// 등급마다 칸 하나: 등급 이름, 현재 레벨, 강화 버튼 (balance.js의 grades 순서대로 만든다)
const upgradeCards = {};
(function buildUpgradePanel() {
  const panel = document.getElementById("upgradePanel");
  for (const [key, grade] of Object.entries(BALANCE.grades)) {
    const card = document.createElement("div");
    card.className = "upgrade-card";
    card.style.setProperty("--grade-color", grade.color);

    const title = document.createElement("div");
    title.className = "upgrade-title";
    title.textContent = grade.name + " ";
    const level = document.createElement("span");
    level.className = "upgrade-level";
    title.appendChild(level);

    const button = document.createElement("button");
    button.addEventListener("click", () => {
      if (!isGameRunning()) return;
      const newLevel = upgradeGrade(key);
      if (newLevel > 0) {
        fxUpgrade(key);
        showMessage(grade.name + " 강화 Lv." + newLevel + "!", grade.color);
        Sound.play("upgrade");
      }
    });

    card.appendChild(title);
    card.appendChild(button);
    panel.appendChild(card);
    upgradeCards[key] = { level, button };
  }
})();

// 매 프레임: 레벨, 다음 비용, 버튼 활성 여부 갱신 (바뀔 때만 글자를 바꿈)
function updateUpgradePanel() {
  for (const [key, card] of Object.entries(upgradeCards)) {
    const levelText = "Lv." + getUpgradeLevel(key) + " (+" + pct(getUpgradeBonus(key)) + ")";
    const buttonText = isUpgradeMaxed(key) ? "최대 강화" : "강화 " + getUpgradeCost(key) + "골드";
    if (card.level.textContent !== levelText) card.level.textContent = levelText;
    if (card.button.textContent !== buttonText) card.button.textContent = buttonText;
    card.button.disabled = !isGameRunning() || !canUpgrade(key);
  }
}

btnSummon.addEventListener("click", () => {
  if (!isGameRunning()) return;
  const result = summonUnit();
  if (!result) return;
  const grade = BALANCE.grades[result.unit.grade];
  const name = grade.name + " " + getUnitDisplayName(result.unit);
  if (result.slot && result.merged) {
    // 같은 캐릭터 2명 칸에 들어가면서 합성됨
    const m = result.merged;
    fxMerge(findSlotOfUnit(m.newUnit), m.newUnit.grade);
    const newGrade = BALANCE.grades[m.newUnit.grade];
    let text = name + " 소환 → " + (m.doubled ? "이중 합성! " : "합성! ") + newGrade.name + " " + getUnitDisplayName(m.newUnit);
    if (m.refund) text += " · 재료 반환: " + describeGrant(m.refund);
    showMessage(text, newGrade.color, m.doubled || m.refund ? BALANCE.messages.boss : BALANCE.messages.normal);
    Sound.play(m.newUnit.grade === "legendary" ? "summon_legendary" : "merge");
  } else if (result.slot) {
    fxSummon(result.slot, result.unit.grade);
    showMessage(name + " 소환!", grade.color);
    // 신화 소리는 game.js의 신화 등장 알림에서 나옴
    if (result.unit.grade !== "mythic") Sound.play("summon_" + result.unit.grade);
  } else {
    showMessage("자리 없음 (" + name + ", 골드 반환)");
    Sound.play("error");
  }
});

// 선택한 유닛 판매 (판매 버튼, S 키 공통). 소리는 game.js sellUnit이 낸다
function sellSelectedUnit() {
  if (!selectedUnit || !isGameRunning()) return;
  const grade = BALANCE.grades[selectedUnit.grade];
  const name = grade.name + " " + getUnitDisplayName(selectedUnit);
  const price = sellUnit(selectedUnit);
  if (price > 0) {
    if (game.lastSellCopy) {
      showMessage(name + " 판매 +" + price + "골드 · 연금술사: " + describeGrant(game.lastSellCopy), "#e070ff", BALANCE.messages.boss);
    } else {
      showMessage(name + " 판매 +" + price + "골드", "#ffd76a");
    }
    selectUnit(null);
  }
}
btnSell.addEventListener("click", sellSelectedUnit);

btnCloseInfo.addEventListener("click", () => selectUnit(null));

btnWave.addEventListener("click", () => {
  if (!isGameRunning() || !canStartNextWave()) return;
  startNextWave();
  Sound.play("click");
});

// ---------- 개발자 패널 (DEBUG가 true일 때만) ----------

function setupDevPanel() {
  const panel = document.getElementById("devPanel");
  if (!DEBUG) {
    panel.remove(); // false면 완전히 숨김
    return;
  }
  panel.hidden = false;
  const $ = (id) => document.getElementById(id);
  const addOption = (select, value, text) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = text;
    select.appendChild(o);
  };

  // 유닛 종류: 7종 + 신화 5종 (신화를 고르면 등급은 신화로 고정)
  const typeSel = $("devUnitType");
  const gradeSel = $("devUnitGrade");
  for (const [key, u] of Object.entries(BALANCE.units)) addOption(typeSel, key, u.name);
  for (const [key, u] of Object.entries(BALANCE.mythicUnits)) addOption(typeSel, "mythic:" + key, "[신화] " + u.name);
  for (const [key, g] of Object.entries(BALANCE.grades)) if (key !== "mythic") addOption(gradeSel, key, g.name);
  typeSel.addEventListener("change", () => { gradeSel.disabled = typeSel.value.startsWith("mythic:"); });

  $("devSummon").addEventListener("click", () => {
    const isMythic = typeSel.value.startsWith("mythic:");
    const type = isMythic ? typeSel.value.slice(7) : typeSel.value;
    const r = debugSummonUnit(type, isMythic ? "mythic" : gradeSel.value);
    if (!r) return;
    if (r.slot && r.merged) fxMerge(findSlotOfUnit(r.merged.newUnit), r.merged.newUnit.grade);
    else if (r.slot) fxSummon(r.slot, r.unit.grade);
    if (!r.slot) showMessage("자리 없음");
    else if (r.merged) showMessage("소환 → 합성! " + BALANCE.grades[r.merged.newUnit.grade].name + " " + getUnitDisplayName(r.merged.newUnit), "#a8acc4");
    else showMessage(BALANCE.grades[r.unit.grade].name + " " + getUnitDisplayName(r.unit) + " 소환", "#a8acc4");
  });

  // 보스: 4종
  const bossSel = $("devBossType");
  for (const [wave, key] of Object.entries(BALANCE.boss.waves)) addOption(bossSel, key, wave + "웨이브 " + BALANCE.bosses[key].name);
  $("devSpawnBoss").addEventListener("click", () => debugSpawnBoss(bossSel.value));

  // 웨이브 이동
  const waveInput = $("devWave");
  waveInput.max = BALANCE.wave.totalWaves;
  $("devJumpWave").addEventListener("click", () => {
    if (debugJumpToWave(Number(waveInput.value))) {
      showMessage("다음 웨이브: " + (game.wave + 1) + " (\"다음 웨이브\" 버튼으로 시작)", "#a8acc4");
    } else {
      showMessage("1~" + BALANCE.wave.totalWaves + " 사이 숫자를 넣으세요");
    }
  });

  $("devGold").textContent = "골드 +" + BALANCE.debug.goldAmount;
  $("devGold").addEventListener("click", () => {
    debugAddGold();
    showMessage("골드 +" + BALANCE.debug.goldAmount, "#ffd76a");
  });

  const invincible = $("devInvincible");
  invincible.checked = !!game.debugInvincible;
  invincible.addEventListener("change", () => { game.debugInvincible = invincible.checked; });

  $("devAugment").addEventListener("click", () => debugOpenAugment());
  $("devSimulate").addEventListener("click", () => {
    simulateSummons();
    showMessage("콘솔(F12)에 결과를 출력했습니다", "#a8acc4");
  });
}
setupDevPanel();

// ---------- 증강 ----------

// 증강 보상으로 받은 유닛 설명 ("희귀 궁수" 또는 "빈 칸이 없어 30골드")
function describeGrant(r) {
  const name = BALANCE.grades[r.unit.grade].name + " " + getUnitDisplayName(r.unit);
  if (!r.slot) return "자리가 없어 " + name + " 대신 " + r.gold + "골드";
  if (r.merged) {
    const m = r.merged;
    return name + " 획득 → 합성! " + BALANCE.grades[m.newUnit.grade].name + " " + getUnitDisplayName(m.newUnit);
  }
  return name + " 획득";
}

// 증강 선택 화면: 선택 상태가 바뀔 때만 카드를 다시 만든다
let shownChoiceKey = "";
function renderAugmentOverlay() {
  const choice = game.augmentChoice;
  const key = choice ? choice.tier + "|" + choice.cards.join(",") + "|" + choice.rerollsLeft : "";
  if (key === shownChoiceKey) return;
  shownChoiceKey = key;

  elAugmentOverlay.hidden = !choice;
  if (!choice) return;

  // 선택 화면이 열리면 드래그/선택은 취소
  drag = null;
  selectUnit(null);

  const tier = BALANCE.augments.tiers[choice.tier];
  elAugmentTitle.textContent = tier.name + " 증강 선택";
  elAugmentTitle.style.color = tier.color;

  elAugmentCards.innerHTML = "";
  for (const id of choice.cards) {
    const aug = getAugment(id);
    const card = document.createElement("div");
    card.className = "aug-card tier-" + aug.tier;
    card.innerHTML =
      '<div class="aug-tier">' + tier.name + "</div>" +
      '<div class="aug-name">' + aug.name + "</div>" +
      '<div class="aug-desc">' + aug.desc + "</div>";
    card.insertBefore(Sprites.makeIcon(id), card.children[1]);
    card.addEventListener("click", () => {
      chooseAugment(id);
      fxAugment();
    });
    elAugmentCards.appendChild(card);
  }

  btnReroll.textContent = "새로고침 (" + choice.rerollsLeft + "회 남음)";
  btnReroll.disabled = choice.rerollsLeft <= 0;
}

btnReroll.addEventListener("click", () => rerollAugments());

// 화면 옆 고른 증강 목록 (마우스를 올리면 효과 설명)
let shownAugmentKey = null;
let shownAugmentCount = 0;
function renderAugmentList() {
  const key = game.augments.join(",");
  if (key === shownAugmentKey) return;
  shownAugmentKey = key;

  const added = game.augments.length > shownAugmentCount;
  shownAugmentCount = game.augments.length;
  elAugmentItems.innerHTML = "";
  if (game.augments.length === 0) {
    elAugmentItems.innerHTML = '<span class="muted">아직 없음</span>';
    return;
  }
  for (const id of game.augments) {
    const aug = getAugment(id);
    const chip = makeAugmentChip(aug);
    chip.title = "[" + BALANCE.augments.tiers[aug.tier].name + "] " + aug.desc;
    elAugmentItems.appendChild(chip);
  }
  if (added) elAugmentItems.lastChild.classList.add("fresh"); // 새로 얻은 증강은 통통 튐
}

// 고른 증강 한 줄: 작은 문양 + 이름 (등급별 바탕색)
function makeAugmentChip(aug) {
  const chip = document.createElement("div");
  chip.className = "aug-chip tier-" + aug.tier;
  chip.appendChild(Sprites.makeIcon(aug.id));
  chip.appendChild(document.createTextNode(aug.name));
  return chip;
}

// 처음 상태로 다시 시작 (시작 화면은 건너뛰고 바로 게임)
function restartGame() {
  resetGame();
  drag = null;
  selectUnit(null);
  elMessage.textContent = "";
  mythicBanner = null;
  fx.particles.length = 0;
  fx.shapes.length = 0;
  fx.numbers.length = 0;
  uiState.paused = false;
  Sound.play("click");
}

btnRestart.addEventListener("click", restartGame);
btnEndRestart.addEventListener("click", restartGame);

// ---------- 시작 / 일시정지 / 속도 / 소리 ----------

btnStart.addEventListener("click", () => {
  Sound.unlock(); // 브라우저는 클릭한 뒤에만 소리를 허용
  uiState.started = true;
  Sound.play("augmentPick");
});

function togglePause() {
  if (!uiState.started || isGameEnded()) return;
  uiState.paused = !uiState.paused;
  if (uiState.paused) drag = null;
  Sound.play("click");
}

btnPause.addEventListener("click", togglePause);
btnResume.addEventListener("click", togglePause);

btnSpeed.addEventListener("click", () => {
  const i = SPEEDS.indexOf(uiState.speed);
  uiState.speed = SPEEDS[(i + 1) % SPEEDS.length];
  btnSpeed.textContent = uiState.speed + "배";
  Sound.play("click");
});

function updateSoundButtons() {
  setButtonIcon(btnMute, Sound.isMuted() ? "mute" : "sound");
  elVolume.value = Math.round(Sound.getVolume() * 100);
}

btnMute.addEventListener("click", () => {
  Sound.unlock();
  Sound.setMuted(!Sound.isMuted());
  updateSoundButtons();
  Sound.play("click");
});

elVolume.addEventListener("input", () => {
  Sound.unlock();
  Sound.setVolume(Number(elVolume.value) / 100);
  if (Sound.isMuted() && Number(elVolume.value) > 0) Sound.setMuted(false);
  updateSoundButtons();
});

// game.js가 쌓아 둔 효과음을 꺼내서 재생
function flushSounds() {
  while (game.sfx.length > 0) Sound.play(game.sfx.shift());
}

// 시작 / 일시정지 / 끝 화면 보이기 (끝 화면 내용은 끝났을 때 한 번만 만든다)
let shownEndKey = "";
function renderScreens() {
  elStartScreen.hidden = uiState.started;
  elPauseScreen.hidden = !(uiState.paused && uiState.started && !isGameEnded());
  setButtonIcon(btnPause, uiState.paused ? "play" : "pause");
  btnPause.disabled = !uiState.started || isGameEnded();

  const endKey = game.isCleared ? "clear" : game.isGameOver ? "over" : "";
  if (endKey === shownEndKey) return;
  shownEndKey = endKey;
  elEndScreen.hidden = !endKey;
  if (!endKey) return;

  const cleared = endKey === "clear";
  elEndScreen.classList.toggle("cleared", cleared);
  elEndScreen.classList.toggle("defeat", !cleared);
  elEndIcon.innerHTML = "";
  elEndIcon.appendChild(Sprites.makeIcon(cleared ? "royalGrant" : "skull"));
  elEndTitle.textContent = cleared ? "클리어!" : "게임 오버";
  elEndReason.textContent = cleared ? "고대 드래곤을 쓰러뜨리고 왕국을 지켜냈습니다" : game.gameOverReason;
  elEndStats.innerHTML =
    "<div><b>" + game.wave + "</b>도달 웨이브</div>" +
    "<div><b>" + game.life + "</b>남은 생명력</div>" +
    "<div><b>" + game.slots.reduce((n, s) => n + s.units.length, 0) + "</b>남은 유닛</div>";

  elEndAugments.innerHTML = "";
  if (game.augments.length === 0) {
    elEndAugments.innerHTML = '<span class="muted">없음</span>';
  }
  for (const id of game.augments) {
    const aug = getAugment(id);
    const chip = makeAugmentChip(aug);
    chip.title = aug.desc;
    elEndAugments.appendChild(chip);
  }
}

updateSoundButtons();
renderInfoPanel();
