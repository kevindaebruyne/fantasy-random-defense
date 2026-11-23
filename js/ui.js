// =============================================
// ui.js - 버튼, 정보 표시, 화면 그리기
// =============================================

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const TILE = BALANCE.map.tileSize;
canvas.width = BALANCE.map.cols * TILE;
canvas.height = BALANCE.map.rows * TILE;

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
  drawMonsters();
  if (game.isGameOver) drawGameOver();
  updateHud();
}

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
