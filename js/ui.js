// =============================================
// ui.js - 버튼, 정보 표시, 화면 그리기, 마우스 조작
// =============================================

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const TILE = BALANCE.map.tileSize;
canvas.width = BALANCE.map.cols * TILE;
canvas.height = BALANCE.map.rows * TILE;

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

function drawMap() {
  const { cols, rows } = BALANCE.map;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isPath = pathTiles.has(c + "," + r);
      // 풀밭은 체크무늬, 길은 흙색
      if (isPath) {
        ctx.fillStyle = "#b8925a";
      } else {
        ctx.fillStyle = (c + r) % 2 === 0 ? "#3d6b3a" : "#386336";
      }
      ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
    }
  }

  // 입구 / 출구 표시
  const path = BALANCE.map.path;
  const entry = path[0];
  const exit = path[path.length - 1];
  drawLabel("입구", 0, entry.row, "#4fa3ff");
  drawLabel("출구", cols - 1, exit.row, "#ff5a5a");
}

function drawLabel(text, col, row, color) {
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.6;
  ctx.fillRect(col * TILE, row * TILE, TILE, TILE);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#fff";
  ctx.font = "bold 14px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, (col + 0.5) * TILE, (row + 0.5) * TILE);
}

// 드래그 결과별 칸 테두리 색: 이동 초록, 합성 노랑, 불가 빨강
const DROP_COLORS = { move: "#7ad46a", merge: "#ffd76a", invalid: "#ff6b6b" };

// 배치 칸: 어두운 사각형 + 테두리. 드래그 중이면 놓을 칸을 결과 색으로 표시
function drawSlots() {
  const pad = 3;
  const target = getDragTarget();
  const hoverSlot = drag ? null : getSlotUnderMouse();

  for (const slot of game.slots) {
    const x = slot.col * TILE + pad;
    const y = slot.row * TILE + pad;
    const size = TILE - pad * 2;

    ctx.fillStyle = "#2c3550";
    ctx.fillRect(x, y, size, size);

    ctx.lineWidth = 2;
    ctx.strokeStyle = "#8a93b8";
    if (target && target.slot === slot && DROP_COLORS[target.result.action]) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = DROP_COLORS[target.result.action];
    } else if (slot === hoverSlot) {
      ctx.strokeStyle = "#ffd76a";
    }
    ctx.strokeRect(x, y, size, size);
  }
}

// 유닛 하나의 사거리 원 (맵 전체 사거리면 화면 테두리)
function drawRange(slot, unit) {
  const range = getUnitStats(unit).range;
  if (!isFinite(range)) {
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(255, 215, 106, 0.8)";
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
    return;
  }
  const pos = getUnitPos(slot, slot.units.indexOf(unit));
  ctx.beginPath();
  ctx.arc(pos.x * TILE, pos.y * TILE, range * TILE, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 215, 106, 0.15)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 215, 106, 0.8)";
  ctx.stroke();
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

// 유닛 아이콘: 종류 색 원 + 등급 색 테두리 + 이름 첫 글자
// x, y는 픽셀, scale은 1명일 때 1, 2명일 때 작게
function drawUnitIcon(unit, x, y, scale) {
  const data = getUnitData(unit);
  const grade = BALANCE.grades[unit.grade];
  const isMythic = unit.grade === "mythic";
  const radius = TILE * (isMythic ? 0.38 : 0.32) * scale;

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = data.color;
  ctx.fill();
  ctx.lineWidth = (isMythic ? 5 : 4) * Math.max(scale, 0.75);
  ctx.strokeStyle = grade.color;
  ctx.stroke();

  ctx.font = "bold " + Math.round(15 * Math.max(scale, 0.8)) + "px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.strokeText(data.symbol, x, y + 1); // 밝은 색 유닛에서도 글자가 보이게 외곽선
  ctx.fillStyle = "#fff";
  ctx.fillText(data.symbol, x, y + 1);

  // 선택된 유닛은 흰 링
  if (unit === selectedUnit) {
    ctx.beginPath();
    ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }
}

// 칸 위의 유닛들 (드래그 중인 유닛은 제자리에 흐리게)
function drawUnits() {
  for (const slot of game.slots) {
    const scale = slot.units.length === 2 ? 0.62 : 1;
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

function drawMonsters() {
  for (const m of game.monsters) {
    const type = BALANCE.monsters[m.type];
    const px = m.x * TILE;
    const py = m.y * TILE;
    const radius = type.radius * TILE;

    // 몸체
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = type.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#1b1d2a";
    ctx.stroke();

    // 체력바
    const barW = TILE * 0.7;
    const barH = 5;
    const barX = px - barW / 2;
    const barY = py - radius - 9;
    ctx.fillStyle = "#400";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = "#e33";
    ctx.fillRect(barX, barY, barW * (m.hp / m.maxHp), barH);
  }
}

// 투사체: 날아가는 방향으로 짧은 선 (쏜 유닛의 색)
function drawProjectiles() {
  const len = TILE * 0.35;
  ctx.lineWidth = 3;
  for (const p of game.projectiles) {
    const px = p.x * TILE;
    const py = p.y * TILE;
    ctx.strokeStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(px - Math.cos(p.angle) * len, py - Math.sin(p.angle) * len);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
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
    title: grade.name + " " + getUnitDisplayName(unit),
    detail: "공격력 " + stats.damage + " · 공속 " + stats.attackSpeed + " · 사거리 " + range,
    color: grade.color,
  };
}

function flushTooltip() {
  if (!pendingTooltip) return;
  const t = pendingTooltip;
  pendingTooltip = null;

  ctx.font = "bold 13px sans-serif";
  const w = Math.max(ctx.measureText(t.title).width, ctx.measureText(t.detail).width) + 16;
  const h = 40;
  // 화면 밖으로 나가지 않게 위치 조정
  const x = Math.min(Math.max(t.x - w / 2, 2), canvas.width - w - 2);
  const y = t.y - h < 2 ? t.y + TILE + 8 : t.y - h;

  ctx.fillStyle = "rgba(20, 22, 34, 0.92)";
  ctx.fillRect(x, y, w, h);
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.color;
  ctx.strokeRect(x, y, w, h);

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = t.color;
  ctx.fillText(t.title, x + 8, y + 5);
  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#f0e6d2";
  ctx.fillText(t.detail, x + 8, y + 22);
}

// 게임 끝 화면 (패배 / 클리어)
function drawEndScreen(title, titleColor, subText) {
  ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = titleColor;
  ctx.font = "bold 48px sans-serif";
  ctx.fillText(title, canvas.width / 2, canvas.height / 2 - 40);
  ctx.fillStyle = "#f0e6d2";
  ctx.font = "20px sans-serif";
  ctx.fillText(subText, canvas.width / 2, canvas.height / 2 + 10);
  ctx.fillText("'다시 시작'을 눌러 주세요", canvas.width / 2, canvas.height / 2 + 45);
}

// 매 프레임 화면 전체를 다시 그린다
function render() {
  drawMap();
  drawSlots();
  drawRanges();
  drawUnits();
  drawMonsters();
  drawProjectiles();
  drawDraggedUnit();
  flushTooltip();
  if (game.isGameOver) {
    drawEndScreen("게임 오버", "#ff5a5a", "웨이브 " + game.wave + "에서 패배했습니다");
  } else if (game.isCleared) {
    drawEndScreen("클리어!", "#ffd76a", BALANCE.wave.totalWaves + "웨이브를 모두 막아냈습니다 (생명력 " + game.life + ")");
  }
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
  if (isGameEnded() || !mouse) return;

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
    const grade = BALANCE.grades[result.newUnit.grade];
    showMessage("합성! " + grade.name + " " + getUnitDisplayName(result.newUnit), grade.color);
  } else if (result.action === "invalid") {
    showMessage(result.reason);
  }
});

// Esc: 드래그 취소 + 선택 해제
window.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  drag = null;
  selectUnit(null);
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
const btnSimulate = document.getElementById("btnSimulate");
const btnSell = document.getElementById("btnSell");
const btnCloseInfo = document.getElementById("btnCloseInfo");

document.getElementById("totalWaves").textContent = BALANCE.wave.totalWaves;
document.getElementById("slotsTotal").textContent = BALANCE.map.slots.length;
btnSummon.textContent = "소환 (" + BALANCE.gold.summonCost + "골드)";

// 버튼 옆에 잠깐 안내 문구 표시
let messageTimer = null;
function showMessage(text, color = "#ff6b6b") {
  elMessage.textContent = text;
  elMessage.style.color = color;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (elMessage.textContent = ""), 1500);
}

// 유닛 선택 / 해제 후 정보창 다시 그리기
function selectUnit(unit) {
  selectedUnit = unit;
  renderInfoPanel();
}

// 정보창: 이름, 등급, 공격력, 공속, 사거리, 판매 가격 (글자는 모두 balance.js 데이터)
function renderInfoPanel() {
  if (!selectedUnit) {
    elInfoContent.innerHTML = '<span class="muted">유닛 클릭: 정보 보기 · 드래그: 다른 칸으로 이동 (같은 등급 2명 칸에 놓으면 합성)</span>';
    btnSell.hidden = true;
    btnCloseInfo.hidden = true;
    return;
  }

  const grade = BALANCE.grades[selectedUnit.grade];
  const stats = getUnitStats(selectedUnit);
  const range = isFinite(stats.range) ? stats.range + "칸" : "맵 전체";
  const price = getSellPrice(selectedUnit);

  elInfoContent.innerHTML =
    '<span class="info-name" style="color:' + grade.color + '">' + getUnitDisplayName(selectedUnit) + "</span>" +
    '<span>등급 <b style="color:' + grade.color + '">' + grade.name + "</b></span>" +
    "<span>공격력 <b>" + stats.damage + "</b></span>" +
    "<span>공속 <b>" + stats.attackSpeed + "</b>/초</span>" +
    "<span>사거리 <b>" + range + "</b></span>" +
    "<span>판매 가격 <b>" + price + "골드</b></span>";
  btnSell.textContent = "판매 (+" + price + "골드)";
  btnSell.hidden = false;
  btnCloseInfo.hidden = false;
}

function updateHud() {
  // 선택한 유닛이 합성/판매로 사라졌으면 정보창 닫기
  if (selectedUnit && !findSlotOfUnit(selectedUnit)) selectUnit(null);

  elLife.textContent = game.life;
  elGold.textContent = game.gold;
  elWave.textContent = game.wave;
  elSlotsUsed.textContent = game.slots.length - getEmptySlots().length;
  elRemaining.textContent = game.monsters.length + game.spawnQueue;
  btnSummon.disabled = !canSummon();
  btnSell.disabled = isGameEnded();

  // 웨이브 버튼: 진행 중이면 비활성, 아니면 다음 웨이브 번호와 받을 골드 표시
  btnWave.disabled = !canStartNextWave();
  if (game.waveActive) {
    btnWave.textContent = "웨이브 " + game.wave + " 진행 중...";
  } else if (canStartNextWave()) {
    const next = game.wave + 1;
    btnWave.textContent = "다음 웨이브 (" + next + ") +" + getWaveGold(next) + "골드";
  } else {
    btnWave.textContent = "다음 웨이브";
  }
}

btnSummon.addEventListener("click", () => {
  const result = summonUnit();
  if (!result) return;
  const grade = BALANCE.grades[result.unit.grade];
  const name = grade.name + " " + getUnitDisplayName(result.unit);
  if (result.slot) {
    showMessage(name + " 소환!", grade.color);
  } else {
    showMessage(name + "을(를) 놓을 칸이 없어 소환이 취소되었습니다 (골드 그대로)");
  }
});

btnSell.addEventListener("click", () => {
  if (!selectedUnit) return;
  const grade = BALANCE.grades[selectedUnit.grade];
  const name = grade.name + " " + getUnitDisplayName(selectedUnit);
  const price = sellUnit(selectedUnit);
  if (price > 0) {
    showMessage(name + " 판매 +" + price + "골드", "#ffd76a");
    selectUnit(null);
  }
});

btnCloseInfo.addEventListener("click", () => selectUnit(null));

btnSimulate.addEventListener("click", () => {
  simulateSummons();
  showMessage("콘솔(F12)에 결과를 출력했습니다", "#a8acc4");
});

btnWave.addEventListener("click", startNextWave);
btnRestart.addEventListener("click", () => {
  resetGame();
  drag = null;
  selectUnit(null);
  elMessage.textContent = "";
});

renderInfoPanel();
