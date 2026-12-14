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

// ---------- 장(챕터): 10웨이브마다 배경과 몬스터 그림이 바뀜 (보이기만 함) ----------

const chapterView = makeChapterView(1); // 그리기는 draw.js의 장 연출 함수
let chapterSnap = true; // true면 다음 장 변화는 연출 없이 바로 (새 게임, 개발자 웨이브 이동)
let chapterLast = 0;

// 지금 보여야 하는 장: 웨이브 중이면 그 웨이브, 준비 시간이면 다음 웨이브의 장
// 증강 선택 창이 열려 있으면 닫힐 때까지 그대로
function getTargetChapter() {
  if (game.augmentChoice) return chapterView.current;
  const wave = game.waveActive ? game.wave : Math.min(game.wave + 1, BALANCE.wave.totalWaves);
  return getChapter(wave);
}

// 매 프레임: 장이 바뀌었으면 전환 연출 시작 (다음 장으로 넘어갈 때만), 시간 진행 (일시정지면 멈춤)
function updateChapter() {
  const now = performance.now();
  const rdt = chapterLast ? Math.min(0.05, (now - chapterLast) / 1000) : 0;
  chapterLast = now;
  const target = getTargetChapter();
  if (target !== chapterView.current) {
    if (chapterSnap || target !== chapterView.current + 1) {
      snapChapterView(chapterView, target);
    } else {
      startChapterTransition(chapterView, target);
      Sound.play("chapter_" + target);
      Sound.setNextFade(BALANCE.BGM.chapterFade); // 장 곡으로 바뀔 때만 1.2초 동안 줄었다 커짐
    }
  }
  chapterSnap = false;
  updateChapterView(chapterView, uiState.paused ? 0 : rdt, canvas.width, canvas.height);
}

// 배경: 장별로 한 번 그려 둔 픽셀 배경을 복사 + 동굴 눈/성 깃발만 매 프레임
function drawMap() {
  updateChapter();
  drawChapterMap(chapterView, pathTiles);
  Sprites.drawMapAnim(ctx, TILE, BALANCE.map.cols, performance.now());
}

// 드래그 결과별 칸 테두리 색: 이동 초록, 합성 노랑, 맞바꾸기 하늘색, 불가 빨강
const DROP_COLORS = { move: "#5cd65c", merge: "#ffd23f", swap: "#6fc3ff", invalid: "#ff4d4d" };

// 맞바꾸기 연출: { start, from: Map(유닛 → 원래 자리 좌표) } (보이기만 함, 실제 위치는 이미 바뀜)
let swapAnim = null;

// 두 칸 유닛들의 지금 자리를 기억해 둔다 (맞바꾸기 직전에 부름)
function rememberSwapFrom(slotA, slotB) {
  const from = new Map();
  for (const slot of [slotA, slotB]) {
    slot.units.forEach((unit, index) => from.set(unit, getUnitPos(slot, index)));
  }
  return from;
}

// 유닛을 그릴 위치: 맞바꾸기 연출 중이면 원래 자리에서 새 자리로 미끄러짐
function getUnitDrawPos(slot, unit, index) {
  const pos = getUnitPos(slot, index);
  if (!swapAnim) return pos;
  const t = (performance.now() - swapAnim.start) / 1000 / BALANCE.placement.swapSlideTime;
  if (t >= 1) {
    swapAnim = null;
    return pos;
  }
  const from = swapAnim.from.get(unit);
  if (!from) return pos;
  const e = 1 - (1 - t) * (1 - t); // 끝에서 부드럽게 멈춤
  return { x: from.x + (pos.x - from.x) * e, y: from.y + (pos.y - from.y) * e };
}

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

// 유닛 하나의 사거리 원
function drawRange(slot, unit) {
  const range = getUnitStats(unit).range;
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

// 칸 위의 유닛들 (드래그 중인 유닛은 제자리에 흐리게)
function drawUnits() {
  for (const slot of game.slots) {
    const scale = slot.units.length === 2 ? 0.58 : 1;
    slot.units.forEach((unit, index) => {
      const pos = getUnitDrawPos(slot, unit, index);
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

// 이펙트 시계: 일시정지면 멈추고 2배속이면 2배로 흐른다
function advanceFxClock() {
  const now = performance.now();
  const rdt = fx.last ? Math.min(0.05, (now - fx.last) / 1000) : 0;
  fx.last = now;
  const dt = isGameRunning() ? rdt * uiState.speed : 0;
  fx.clock += dt;
  return dt;
}

// ---------- game.js 알림 받기 ----------

vfxHandler = handleVfx; // 그리는 쪽 내용은 draw.js의 handleVfx

// 유닛 위 말풍선 "등급 이름 / 공격력 · 공속 · 사거리"
// 다른 그림 위에 보여야 하므로 내용만 기억해 두고 render 마지막에 그린다
let pendingTooltip = null;
function setTooltip(slot, unit) {
  const grade = BALANCE.grades[unit.grade];
  const stats = getUnitStats(unit);
  const range = stats.range + "칸";
  pendingTooltip = {
    x: (slot.col + 0.5) * TILE,
    y: slot.row * TILE - 4,
    title: grade.name + " " + getUnitDisplayName(unit) + " - " + getAbilityText(unit),
    detail: "공격력 " + fmt(stats.damage) + " · 공속 " + fmt(stats.attackSpeed) + " · 사거리 " + range,
    color: grade.color,
  };
}

// 소수점 둘째 자리까지만 (10.000001 → 10)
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

// 전투 중(웨이브 진행 중, 보스전 포함)인지: 이때는 유닛을 드래그로 옮길 수 없다
function isInBattle() {
  return game.waveActive;
}

// 웨이브가 시작되는 순간 끌고 있던 유닛은 원래 자리로 (moveUnit 전이라 취소만 하면 됨)
function cancelDragInBattle() {
  if (drag && drag.active && isInBattle()) {
    drag = null;
    showMessage(BALANCE.messages.battleMoveText, undefined, BALANCE.messages.battleMove);
  }
}

// 매 프레임 화면 전체를 다시 그린다
function render() {
  cancelDragInBattle();
  const fxDt = advanceFxClock();
  drawMap();
  updateCastleView(fxDt, game.maxLife > 0 ? game.life / game.maxLife : 1);
  drawCastleView(performance.now());
  drawSlots();
  drawRanges();
  drawBufferPulses();
  drawUnits();
  drawFires();
  drawMonsters();
  drawProjectiles();
  drawAmbient(chapterView);
  drawEffects();
  drawFx(fxDt);
  drawTimeStopTint();
  drawBossBar();
  drawMythicBanner();
  drawBossWarning();
  drawChapterOverlay(chapterView);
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
      if (isInBattle()) {
        // 전투 중: 끌기는 막고, 누른 유닛은 선택만 한다
        selectUnit(drag.unit);
        drag = null;
        showMessage(BALANCE.messages.battleMoveText, undefined, BALANCE.messages.battleMove);
        Sound.play("error");
      } else {
        drag.active = true;
      }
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

  const swapFrom = rememberSwapFrom(d.fromSlot, toSlot);
  const result = moveUnit(d.fromSlot, d.unit, toSlot);
  if (result.action === "swap") {
    swapAnim = { start: performance.now(), from: swapFrom };
    Sound.play("swap");
  } else if (result.action === "merge") {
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
const btnMusic = document.getElementById("btnMusic");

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
  if (!unit) return "guide|" + getSummonCost();
  return [unit.buff, unit.disabledTime > 0, getUpgradeLevel(unit.grade), unit.killBonus, getSeraphinaBonus(), game.augments.length].join("|");
}
let shownInfoKey = "";

// 유닛을 고르지 않았을 때 정보창: 간단한 플레이 가이드 (숫자는 balance.js / 증강 반영 값)
function renderGuide() {
  const lines = [
    ["coin", "소환", getSummonCost() + "골드로 랜덤 유닛을 뽑아요. 골드는 웨이브를 깰 때마다 들어와요."],
    ["skilledMerge", "합성", "한 칸에는 같은 캐릭터만 2명까지 들어가요. 3번째가 오면 한 단계 위 등급으로 합성돼요."],
    ["guideMove", "이동", "웨이브 사이 준비 시간에만 드래그로 옮길 수 있어요. 다른 캐릭터 칸에 놓으면 자리가 바뀌어요."],
    ["guideUpgrade", "강화·판매", "강화 버튼은 그 등급 유닛 전체 공격력 +" + pct(BALANCE.upgrade.damagePerLevel) + ". 유닛을 누르고 S 키를 누르면 판매해요."],
    ["royalGrant", "보스", Math.min(...Object.keys(BALANCE.boss.waves).map(Number)) + "웨이브마다 보스가 나와요. 잡으면 증강 카드를 하나 골라요."],
  ];
  const list = document.createElement("ul");
  list.className = "guide";
  for (const [icon, word, text] of lines) {
    const li = document.createElement("li");
    li.appendChild(Sprites.makeIcon(icon));
    const b = document.createElement("b");
    b.textContent = word;
    li.append(b, " - " + text);
    list.appendChild(li);
  }
  elInfoContent.replaceChildren(list);
}

// 정보창: 이름, 등급, 공격력, 공속, 사거리, 판매 가격, 능력 (글자는 모두 balance.js 데이터)
function renderInfoPanel() {
  shownInfoKey = getInfoKey(selectedUnit);
  if (!selectedUnit) {
    renderGuide();
    btnSell.hidden = true;
    btnCloseInfo.hidden = true;
    return;
  }

  const grade = BALANCE.grades[selectedUnit.grade];
  const stats = getUnitStats(selectedUnit);
  const range = stats.range + "칸";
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
  if (getInfoKey(selectedUnit) !== shownInfoKey) renderInfoPanel();

  elLife.textContent = game.life + "/" + game.maxLife;
  elGold.textContent = game.gold;
  elWave.textContent = game.wave;
  elSlotsUsed.textContent = game.slots.length - getEmptySlots().length;
  elRemaining.textContent = getRemainingMonsterCount();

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
  Sound.setMusic(getMusicTrack(), uiState.paused && uiState.started && !isGameEnded());

  // 웨이브 버튼: 진행 중이면 비활성, 아니면 다음 웨이브 번호와 그 웨이브 클리어 시 받을 골드 표시
  btnWave.disabled = !interact || !canStartNextWave();
  if (game.waveActive) {
    btnWave.textContent = "웨이브 " + game.wave + " 진행 중...";
  } else if (canStartNextWave()) {
    const next = game.wave + 1;
    const clearGold = getWaveGold(next + 1);
    btnWave.textContent = "다음 웨이브 (" + next + ")" + (clearGold > 0 ? " 클리어 +" + clearGold + "골드" : "");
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
      chapterSnap = true;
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
    const tableName = isEarlySummonPhase() ? "초반 확률" : "기본 확률";
    showMessage("콘솔(F12)에 결과를 출력했습니다 (" + tableName + ")", "#a8acc4");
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
    const card = makeAugmentCard(getAugment(id));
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
  chapterSnap = true;
  resetCastleView();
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
  setButtonIcon(btnMusic, Sound.isMusicOn() ? "music" : "musicOff");
  btnMusic.title = Sound.isMusicOn() ? "음악 끄기" : "음악 켜기";
  elVolume.value = Math.round(Sound.getVolume() * 100);
}

btnMute.addEventListener("click", () => {
  Sound.unlock();
  Sound.setMuted(!Sound.isMuted());
  updateSoundButtons();
  Sound.play("click");
});

// 음악만 켜기/끄기 (효과음은 그대로)
btnMusic.addEventListener("click", () => {
  Sound.unlock();
  Sound.setMusicOn(!Sound.isMusicOn());
  updateSoundButtons();
  Sound.play("click");
});

// 지금 틀어야 하는 배경음악 (곡 데이터는 balance.js의 BGM)
// 보스 곡은 WARNING 연출이 끝난 뒤부터, 보스를 잡으면 원래 구간 곡으로
let musicBoss = null;
let musicBossSince = 0;
function getMusicTrack() {
  if (!uiState.started) return "title";
  if (game.isCleared) return "win";
  if (game.isGameOver) return "lose";
  if (game.augmentChoice) return "augment";
  const boss = game.boss;
  if (boss && !boss.gone) {
    if (boss !== musicBoss) {
      musicBoss = boss;
      musicBossSince = performance.now();
    }
    if ((performance.now() - musicBossSince) / 1000 >= BALANCE.effects.bossWarning.duration) return "boss";
  }
  // 장별 곡: 장 전환 연출이 시작될 때 같이 바뀜 (개발자 웨이브 이동, 새 게임은 바로)
  return getChapterData(chapterView.current).music;
}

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
