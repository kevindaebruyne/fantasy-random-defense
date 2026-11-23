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

  // 버프 받는 유닛: 초록 테두리가 반짝임
  if (unit.buff > 0) {
    const pulse = 0.45 + 0.45 * Math.sin(performance.now() / 150);
    ctx.beginPath();
    ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(140, 255, 140, " + pulse + ")";
    ctx.stroke();
  }

  ctx.font = "bold " + Math.round(15 * Math.max(scale, 0.8)) + "px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.6)";
  ctx.strokeText(data.symbol, x, y + 1); // 밝은 색 유닛에서도 글자가 보이게 외곽선
  ctx.fillStyle = "#fff";
  ctx.fillText(data.symbol, x, y + 1);

  // 공격 불가 상태: 회색으로 덮고 원인별 색 테두리 + 표시
  if (unit.disabledTime > 0) {
    const look = DISABLED_LOOKS[unit.disabledKind] || DISABLED_LOOKS.freeze;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(90, 90, 90, 0.6)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = look.color;
    ctx.stroke();
    ctx.font = Math.round(14 * Math.max(scale, 0.8)) + "px sans-serif";
    ctx.fillText(look.icon, x + radius * 0.75, y - radius * 0.75);
  }

  // 선택된 유닛은 흰 링
  if (unit === selectedUnit) {
    ctx.beginPath();
    ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }
}

// 공격 불가 원인별 모양 (얼음 거인 얼림, 리치 저주, 드래곤 화염)
const DISABLED_LOOKS = {
  freeze: { color: "#8fd8ff", icon: "❄", name: "얼림" },
  curse:  { color: "#c89bff", icon: "💀", name: "저주" },
  burn:   { color: "#ff8a3a", icon: "🔥", name: "화염" },
};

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

// 불길: 바닥에 깜빡이는 주황 원 (남은 시간이 줄수록 흐려짐)
function drawFires() {
  for (const f of game.fires) {
    const flicker = 0.75 + 0.25 * Math.sin(performance.now() / 70 + f.x * 7);
    ctx.globalAlpha = 0.45 * (f.time / f.maxTime) * flicker + 0.1;
    ctx.beginPath();
    ctx.arc(f.x * TILE, f.y * TILE, f.radius * TILE, 0, Math.PI * 2);
    ctx.fillStyle = "#ff6a1f";
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// 노란 별 (기절 표시)
function drawStar(cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = "#ffe14a";
  ctx.fill();
}

// 몬스터 모양 경로 만들기 (원 / 사각형 / 마름모)
function traceShape(shape, px, py, r) {
  ctx.beginPath();
  if (shape === "square") {
    ctx.rect(px - r * 0.9, py - r * 0.9, r * 1.8, r * 1.8);
  } else if (shape === "diamond") {
    ctx.moveTo(px, py - r * 1.15);
    ctx.lineTo(px + r * 1.15, py);
    ctx.lineTo(px, py + r * 1.15);
    ctx.lineTo(px - r * 1.15, py);
    ctx.closePath();
  } else {
    ctx.arc(px, py, r, 0, Math.PI * 2);
  }
}

function drawMonsters() {
  const now = performance.now();
  for (const m of game.monsters) {
    const type = getMonsterData(m);
    const px = m.x * TILE;
    const py = m.y * TILE;
    const radius = type.radius * TILE;
    const slowed = getSlowAmount(m) > 0;
    const frozen = m.freezeTime > 0;
    const boss = isBoss(m);

    // 보스: 빨간 바깥 링 (체력이 낮아 분노/갑옷이 켜지면 깜빡임)
    if (boss) {
      ctx.beginPath();
      ctx.arc(px, py, radius + 5, 0, Math.PI * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = getDamageTakenMul(m) < 1 || getMonsterSpeed(m) > m.speed
        ? "rgba(255, 60, 60, " + (0.5 + 0.5 * Math.sin(now / 100)) + ")"
        : "#ff3c3c";
      ctx.stroke();
    }

    // 몸체: 얼림 = 하얀 하늘색, 둔화 = 파란색
    traceShape(type.shape, px, py, radius);
    ctx.fillStyle = frozen ? "#d4f4ff" : slowed ? "#4a8fe8" : type.color;
    ctx.fill();
    ctx.lineWidth = frozen ? 3 : 2;
    ctx.strokeStyle = frozen ? "#6fd0e8" : slowed ? "#1f4fa0" : "#1b1d2a";
    ctx.stroke();

    // 엘리트: 금색 테두리
    if (m.type === "elite") {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffd76a";
      traceShape(type.shape, px, py, radius + 3);
      ctx.stroke();
    }

    // 감전: 몸 주변에 노란 지지직 선
    if (m.shockTime > 0) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fff36a";
      for (let i = 0; i < 3; i++) {
        const a = now / 60 + i * 2.1;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(a) * radius * 0.6, py + Math.sin(a) * radius * 0.6);
        ctx.lineTo(px + Math.cos(a + 0.4) * radius * 1.4, py + Math.sin(a + 0.4) * radius * 1.4);
        ctx.stroke();
      }
    }

    // 체력바
    const barW = TILE * 0.7;
    const barH = 5;
    const barX = px - barW / 2;
    const barY = py - radius - 9;
    ctx.fillStyle = "#400";
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = "#e33";
    ctx.fillRect(barX, barY, barW * (m.hp / m.maxHp), barH);

    // 화상 (아스칼): 주황 테두리가 일렁임
    if (m.burnTime > 0) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "rgba(255, 120, 30, " + (0.6 + 0.4 * Math.sin(now / 60)) + ")";
      traceShape(type.shape, px, py, radius + 2);
      ctx.stroke();
    }

    // 시간 정지 (크로노아): 보라 링 + 모래시계
    if (m.timeStopTime > 0) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#b89bff";
      ctx.beginPath();
      ctx.arc(px, py, radius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = "12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("⏳", px + radius, py + radius);
    }

    // 기절: 체력바 위에 별 2개가 빙글빙글
    if (m.stunTime > 0) {
      for (let i = 0; i < 2; i++) {
        const a = now / 200 + i * Math.PI;
        drawStar(px + Math.cos(a) * 9, barY - 7 + Math.sin(a) * 3, 5);
      }
    }
  }
}

// 화면 효과: 번개 선, 폭발 원, 글자
function drawEffects() {
  for (const e of game.effects) {
    const t = e.time / e.maxTime; // 1 → 0으로 줄어듦
    ctx.globalAlpha = t;

    if (e.type === "lightning") {
      // 점과 점 사이를 지그재그로 이어 번개처럼
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#fff36a";
      ctx.beginPath();
      ctx.moveTo(e.points[0].x * TILE, e.points[0].y * TILE);
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1];
        const b = e.points[i];
        const mx = (a.x + b.x) / 2 + (Math.random() - 0.5) * 0.3;
        const my = (a.y + b.y) / 2 + (Math.random() - 0.5) * 0.3;
        ctx.lineTo(mx * TILE, my * TILE);
        ctx.lineTo(b.x * TILE, b.y * TILE);
      }
      ctx.stroke();
    } else if (e.type === "explosion") {
      // 커지면서 사라지는 원
      const r = e.radius * TILE * (1.1 - t * 0.4);
      ctx.beginPath();
      ctx.arc(e.x * TILE, e.y * TILE, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 140, 50, 0.35)";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#ffb14a";
      ctx.stroke();
    } else if (e.type === "breath") {
      // 아스칼 브레스: 길을 따라 굵은 불꽃 띠
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const [width, color] of [[TILE * 0.9, "rgba(255, 90, 20, 0.55)"], [TILE * 0.45, "rgba(255, 220, 120, 0.8)"]]) {
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.beginPath();
        for (let d = e.from; d <= e.to + 0.001; d += 0.25) {
          const pt = getPathPoint(Math.min(d, e.to));
          if (d === e.from) ctx.moveTo(pt.x * TILE, pt.y * TILE);
          else ctx.lineTo(pt.x * TILE, pt.y * TILE);
        }
        ctx.stroke();
      }
      ctx.lineCap = "butt";
      ctx.lineJoin = "miter";
    } else if (e.type === "execute") {
      // 녹스 즉사: 보라색 어둠이 빨려 들어가듯 줄어드는 원
      ctx.beginPath();
      ctx.arc(e.x * TILE, e.y * TILE, TILE * (0.2 + 0.6 * t), 0, Math.PI * 2);
      ctx.fillStyle = "rgba(60, 0, 90, 0.7)";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#c070ff";
      ctx.stroke();
    } else if (e.type === "timeStop") {
      // 크로노아 시간 정지: 화면 전체가 보랏빛 (화면 효과는 아래 drawTimeStopTint에서)
    } else if (e.type === "rowFire") {
      // 드래곤 화염 숨결: 가로 한 줄 전체가 불타오름
      const y = e.row * TILE;
      const grad = ctx.createLinearGradient(0, y, 0, y + TILE);
      grad.addColorStop(0, "rgba(255, 200, 60, 0.2)");
      grad.addColorStop(0.5, "rgba(255, 90, 20, 0.75)");
      grad.addColorStop(1, "rgba(255, 200, 60, 0.2)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, canvas.width, TILE);
    } else if (e.type === "text") {
      // 위로 떠오르는 글자
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.7)";
      const ty = (e.y - (1 - t) * 0.5) * TILE;
      ctx.strokeText(e.text, e.x * TILE, ty);
      ctx.fillStyle = e.color;
      ctx.fillText(e.text, e.x * TILE, ty);
    }
    ctx.globalAlpha = 1;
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
      return a.buffRange + "칸 안 유닛 공격력·공속 +" + pct(a.buffBonus);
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

// 크로노아 시간 정지 중: 화면 전체에 보랏빛 + 가운데 큰 시계
function drawTimeStopTint() {
  const e = game.effects.find((fx) => fx.type === "timeStop");
  if (!e) return;
  const t = e.time / e.maxTime;
  ctx.fillStyle = "rgba(110, 80, 200, " + (0.12 + 0.18 * t) + ")";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 0.25 * t;
  ctx.font = "120px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("⏳", canvas.width / 2, canvas.height / 2);
  ctx.globalAlpha = 1;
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
  ctx.fillStyle = "rgba(10, 5, 15, 0.7)";
  ctx.fillRect(0, canvas.height / 2 - 45, canvas.width, 90);
  ctx.font = "bold " + Math.round(40 * (0.7 + 0.3 * pop)) + "px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = mythicBanner.color;
  ctx.shadowBlur = 25;
  ctx.fillStyle = "#fff";
  ctx.fillText(mythicBanner.text, canvas.width / 2, canvas.height / 2);
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = mythicBanner.color;
  ctx.strokeText(mythicBanner.text, canvas.width / 2, canvas.height / 2);
  ctx.globalAlpha = 1;
}

// 화면 위 보스 체력바 + 남은 시간
function drawBossBar() {
  const boss = game.boss;
  if (!boss || boss.gone) return;
  const data = getMonsterData(boss);

  const w = canvas.width * 0.5;
  const h = 14;
  const x = (canvas.width - w) / 2;
  const y = 24;

  // 배경 판
  ctx.fillStyle = "rgba(15, 16, 26, 0.85)";
  ctx.fillRect(x - 10, 4, w + 20, 44);

  // 이름 / 남은 시간
  ctx.font = "bold 13px sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = data.color;
  ctx.fillText("👑 " + data.name, x, 14);

  // 상태 표시: 피해 감소, 분노
  const notes = [];
  const reduction = 1 - getDamageTakenMul(boss);
  if (reduction > 0.001) notes.push("받는 피해 -" + Math.round(reduction * 100) + "%");
  if (getMonsterSpeed(boss) > boss.speed * (1 - getSlowAmount(boss)) + 1e-9) notes.push("분노!");
  if (notes.length > 0) {
    ctx.fillStyle = "#ff8a8a";
    ctx.fillText(notes.join(" · "), x + ctx.measureText("👑 " + data.name).width + 12, 14);
  }

  const secs = Math.ceil(game.bossTimer);
  ctx.textAlign = "right";
  ctx.fillStyle = secs <= 15 ? (Math.floor(performance.now() / 300) % 2 ? "#ff5a5a" : "#ffffff") : "#f0e6d2";
  ctx.fillText("⏱ " + secs + "초", x + w, 14);

  // 체력바
  ctx.fillStyle = "#400";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#e33";
  ctx.fillRect(x, y, w * (boss.hp / boss.maxHp), h);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#000";
  ctx.strokeRect(x, y, w, h);
  ctx.font = "bold 11px sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  ctx.fillText(Math.ceil(boss.hp).toLocaleString() + " / " + boss.maxHp.toLocaleString(), x + w / 2, y + h / 2 + 1);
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
  drawFires();
  drawMonsters();
  drawProjectiles();
  drawEffects();
  drawTimeStopTint();
  drawBossBar();
  drawMythicBanner();
  drawDraggedUnit();
  flushTooltip();
  if (game.isGameOver) {
    drawEndScreen("게임 오버", "#ff5a5a", game.gameOverReason);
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
  if (!canAct() || !mouse) return;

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
    let text = (result.doubled ? "이중 합성! " : "합성! ") + grade.name + " " + getUnitDisplayName(result.newUnit);
    if (result.refund) text += " · 재료 반환: " + describeGrant(result.refund);
    showMessage(text, grade.color, result.doubled || result.refund ? BALANCE.messages.boss : BALANCE.messages.normal);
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
const btnDebugBoss = document.getElementById("btnDebugBoss");
const btnDebugGold = document.getElementById("btnDebugGold");
const btnDebugMythic = document.getElementById("btnDebugMythic");
const btnDebugAugment = document.getElementById("btnDebugAugment");
const elAugmentOverlay = document.getElementById("augmentOverlay");
const elAugmentTitle = document.getElementById("augmentTitle");
const elAugmentCards = document.getElementById("augmentCards");
const elAugmentItems = document.getElementById("augmentItems");
const btnReroll = document.getElementById("btnReroll");
const elShieldStat = document.getElementById("shieldStat");
const elShield = document.getElementById("shield");

document.getElementById("totalWaves").textContent = BALANCE.wave.totalWaves;
document.getElementById("slotsTotal").textContent = BALANCE.map.slots.length;
btnSummon.textContent = "소환 (" + getSummonCost() + "골드)";

// 테스트용 버튼은 DEBUG가 true일 때만 보임
btnDebugAugment.hidden = !DEBUG;
btnDebugBoss.hidden = !DEBUG;
btnDebugGold.hidden = !DEBUG;
btnDebugMythic.hidden = !DEBUG;
btnDebugGold.textContent = "골드 +" + BALANCE.debug.goldAmount;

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
    '<span class="ability">능력: ' + getAbilityText(selectedUnit) + "</span>";
  btnSell.textContent = "판매 (+" + price + "골드)";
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
  btnDebugMythic.disabled = isGameEnded() || getEmptySlots().length === 0;
  btnSummon.disabled = !canSummon();
  const summonText = "소환 (" + getSummonCost() + "골드)";
  if (btnSummon.textContent !== summonText) btnSummon.textContent = summonText;
  updateUpgradePanel();
  btnSell.disabled = !canAct();
  btnDebugAugment.disabled = !canAct();
  renderAugmentOverlay();
  renderAugmentList();
  btnDebugBoss.disabled = isGameEnded() || game.wave >= BALANCE.wave.totalWaves;
  flushGameEvents();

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
      const newLevel = upgradeGrade(key);
      if (newLevel > 0) showMessage(grade.name + " 강화 Lv." + newLevel + "!", grade.color);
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
    card.button.disabled = !canUpgrade(key);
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
    if (game.lastSellCopy) {
      showMessage(name + " 판매 +" + price + "골드 · 연금술사: " + describeGrant(game.lastSellCopy), "#e070ff", BALANCE.messages.boss);
    } else {
      showMessage(name + " 판매 +" + price + "골드", "#ffd76a");
    }
    selectUnit(null);
  }
});

btnCloseInfo.addEventListener("click", () => selectUnit(null));

btnSimulate.addEventListener("click", () => {
  simulateSummons();
  showMessage("콘솔(F12)에 결과를 출력했습니다", "#a8acc4");
});

btnWave.addEventListener("click", startNextWave);
btnDebugBoss.addEventListener("click", () => {
  if (debugSkipToNextBoss()) {
    showMessage("다음 웨이브가 보스 웨이브(" + (game.wave + 1) + ")입니다", "#a8acc4");
  }
});

btnDebugMythic.addEventListener("click", () => {
  if (!debugSummonMythic()) showMessage("빈 칸이 없습니다");
});

btnDebugAugment.addEventListener("click", () => debugOpenAugment());

// ---------- 증강 ----------

// 증강 보상으로 받은 유닛 설명 ("희귀 궁수" 또는 "빈 칸이 없어 30골드")
function describeGrant(r) {
  const name = BALANCE.grades[r.unit.grade].name + " " + getUnitDisplayName(r.unit);
  return r.slot ? name + " 획득" : "빈 칸이 없어 " + name + " 대신 " + r.gold + "골드";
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
    card.style.setProperty("--tier-color", tier.color);
    card.innerHTML =
      '<div class="aug-tier">' + tier.name + "</div>" +
      '<div class="aug-name">' + aug.name + "</div>" +
      '<div class="aug-desc">' + aug.desc + "</div>";
    card.addEventListener("click", () => chooseAugment(id));
    elAugmentCards.appendChild(card);
  }

  btnReroll.textContent = "새로고침 (" + choice.rerollsLeft + "회 남음)";
  btnReroll.disabled = choice.rerollsLeft <= 0;
}

btnReroll.addEventListener("click", () => rerollAugments());

// 화면 옆 고른 증강 목록 (마우스를 올리면 효과 설명)
let shownAugmentKey = null;
function renderAugmentList() {
  const key = game.augments.join(",");
  if (key === shownAugmentKey) return;
  shownAugmentKey = key;

  elAugmentItems.innerHTML = "";
  if (game.augments.length === 0) {
    elAugmentItems.innerHTML = '<span class="muted">아직 없음</span>';
    return;
  }
  for (const id of game.augments) {
    const aug = getAugment(id);
    const chip = document.createElement("div");
    chip.className = "aug-chip";
    chip.style.setProperty("--tier-color", BALANCE.augments.tiers[aug.tier].color);
    chip.textContent = aug.name;
    chip.title = "[" + BALANCE.augments.tiers[aug.tier].name + "] " + aug.desc;
    elAugmentItems.appendChild(chip);
  }
}

btnDebugGold.addEventListener("click", () => {
  debugAddGold();
  showMessage("골드 +" + BALANCE.debug.goldAmount, "#ffd76a");
});

btnRestart.addEventListener("click", () => {
  resetGame();
  drag = null;
  selectUnit(null);
  elMessage.textContent = "";
});

renderInfoPanel();
