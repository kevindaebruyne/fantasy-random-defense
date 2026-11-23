// =============================================
// ui.js - 버튼, 정보 표시, 화면 그리기
// =============================================

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const TILE = BALANCE.map.tileSize;
canvas.width = BALANCE.map.cols * TILE;
canvas.height = BALANCE.map.rows * TILE;

// 마우스가 올라가 있는 칸 (없으면 null)
let hoverTile = null;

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

// 배치 칸: 어두운 사각형 + 테두리, 마우스를 올린 빈 칸은 밝게
function drawSlots() {
  const pad = 3;
  for (const slot of game.slots) {
    const x = slot.col * TILE + pad;
    const y = slot.row * TILE + pad;
    const size = TILE - pad * 2;
    const isHover = hoverTile && hoverTile.col === slot.col && hoverTile.row === slot.row;
    const isEmpty = slot.units.length === 0;

    ctx.fillStyle = isHover && isEmpty ? "#5a6a8a" : "#2c3550";
    ctx.fillRect(x, y, size, size);
    ctx.lineWidth = 2;
    ctx.strokeStyle = isHover ? "#ffd76a" : "#8a93b8";
    ctx.strokeRect(x, y, size, size);
  }
}

// 마우스를 올린 칸에 유닛이 있으면 사거리 원 표시
function drawHoverRange() {
  if (!hoverTile) return;
  const slot = getSlotAt(hoverTile.col, hoverTile.row);
  if (!slot || slot.units.length === 0) return;

  const range = getUnitStats(slot.units[0]).range;
  ctx.beginPath();
  ctx.arc((slot.col + 0.5) * TILE, (slot.row + 0.5) * TILE, range * TILE, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 215, 106, 0.15)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 215, 106, 0.8)";
  ctx.stroke();
}

// 유닛: 유닛 색 원 + 등급 색 테두리 + 글자
function drawUnits() {
  for (const slot of game.slots) {
    for (const unit of slot.units) {
      const type = BALANCE.units[unit.type];
      const grade = BALANCE.grades[unit.grade];
      const px = (slot.col + 0.5) * TILE;
      const py = (slot.row + 0.5) * TILE;

      ctx.beginPath();
      ctx.arc(px, py, TILE * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = type.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = grade.color;
      ctx.stroke();

      ctx.fillStyle = "#fff";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(type.symbol, px, py + 1);
    }
  }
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

// 화살: 날아가는 방향으로 짧은 선
function drawProjectiles() {
  const len = TILE * 0.35;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#fff3c4";
  for (const p of game.projectiles) {
    const px = p.x * TILE;
    const py = p.y * TILE;
    ctx.beginPath();
    ctx.moveTo(px - Math.cos(p.angle) * len, py - Math.sin(p.angle) * len);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
}

function drawGameOver() {
  ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#ff5a5a";
  ctx.font = "bold 48px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("패배", canvas.width / 2, canvas.height / 2 - 20);
  ctx.fillStyle = "#f0e6d2";
  ctx.font = "20px sans-serif";
  ctx.fillText("'다시 시작'을 눌러 주세요", canvas.width / 2, canvas.height / 2 + 30);
}

// 매 프레임 화면 전체를 다시 그린다
function render() {
  drawMap();
  drawSlots();
  drawHoverRange();
  drawUnits();
  drawMonsters();
  drawProjectiles();
  if (game.isGameOver) drawGameOver();
  updateHud();
}

// ---------- 마우스 ----------

// 마우스 위치 → 칸 좌표
function getTileFromMouse(e) {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (canvas.height / rect.height);
  return { col: Math.floor(x / TILE), row: Math.floor(y / TILE) };
}

canvas.addEventListener("mousemove", (e) => {
  hoverTile = getTileFromMouse(e);
  const slot = getSlotAt(hoverTile.col, hoverTile.row);
  canvas.style.cursor = slot && slot.units.length === 0 ? "pointer" : "default";
});

canvas.addEventListener("mouseleave", () => {
  hoverTile = null;
  canvas.style.cursor = "default";
});

canvas.addEventListener("click", (e) => {
  const tile = getTileFromMouse(e);
  if (placeTestArcher(tile.col, tile.row)) {
    canvas.style.cursor = "default";
  }
});

// ---------- 정보 표시 / 버튼 ----------

const elLife = document.getElementById("life");
const elWave = document.getElementById("wave");
const elRemaining = document.getElementById("remaining");
const btnWave = document.getElementById("btnWave");
const btnRestart = document.getElementById("btnRestart");

function updateHud() {
  elLife.textContent = game.life;
  elWave.textContent = game.wave;
  elRemaining.textContent = game.monsters.length + game.spawnQueue;
  btnWave.disabled = game.isGameOver || isWaveRunning();
}

btnWave.addEventListener("click", startWave);
btnRestart.addEventListener("click", resetGame);
