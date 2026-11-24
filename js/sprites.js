// =============================================
// sprites.js - 그림 (Canvas 도형으로 그리는 배경, 유닛, 몬스터. 이미지 파일 없음)
// 11단계: 풀밭/돌길/동굴/성문 배경, 유닛 12종 캐릭터, 몬스터 4종 + 보스 4종
// =============================================

const Sprites = (() => {
  // 같은 모양이 매번 나오도록 정해진 순서의 난수 (배경용)
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 배경 (한 번만 그려 두고 매 프레임 복사) ----------

  let backgroundCache = null;

  function getBackground(T, cols, rows, pathTiles) {
    if (backgroundCache) return backgroundCache;
    const canvas = document.createElement("canvas");
    canvas.width = cols * T;
    canvas.height = rows * T;
    const g = canvas.getContext("2d");
    const rand = seededRandom(20261123);

    // 풀밭: 칸마다 살짝 다른 초록 + 얼룩 + 풀잎 + 작은 꽃
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const shade = 0.9 + rand() * 0.15;
        g.fillStyle = "rgb(" + Math.round(58 * shade) + "," + Math.round(104 * shade) + "," + Math.round(52 * shade) + ")";
        g.fillRect(c * T, r * T, T, T);
      }
    }
    for (let i = 0; i < cols * rows * 3; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(30, 70, 30, 0.25)" : "rgba(120, 170, 80, 0.18)";
      g.beginPath();
      g.arc(rand() * cols * T, rand() * rows * T, 4 + rand() * 10, 0, Math.PI * 2);
      g.fill();
    }
    g.lineWidth = 1.2;
    for (let i = 0; i < cols * rows * 14; i++) {
      const x = rand() * cols * T;
      const y = rand() * rows * T;
      g.strokeStyle = rand() < 0.5 ? "rgba(140, 200, 90, 0.55)" : "rgba(25, 60, 25, 0.5)";
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 4);
      g.stroke();
    }
    for (let i = 0; i < 40; i++) {
      const x = rand() * cols * T;
      const y = rand() * rows * T;
      if (pathTiles.has(Math.floor(x / T) + "," + Math.floor(y / T))) continue;
      g.fillStyle = ["#f6e27a", "#f0f0f0", "#e88ad0", "#8ab4f0"][Math.floor(rand() * 4)];
      for (let p = 0; p < 4; p++) {
        g.beginPath();
        g.arc(x + Math.cos(p * Math.PI / 2) * 2, y + Math.sin(p * Math.PI / 2) * 2, 1.6, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#c08020";
      g.beginPath();
      g.arc(x, y, 1, 0, Math.PI * 2);
      g.fill();
    }

    // 돌길: 흙바닥 + 둥근 돌 + 가장자리 그림자
    for (const key of pathTiles) {
      const [c, r] = key.split(",").map(Number);
      if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
      g.fillStyle = "#8a7050";
      g.fillRect(c * T, r * T, T, T);
      for (let i = 0; i < 7; i++) {
        const sx = c * T + 4 + rand() * (T - 8);
        const sy = r * T + 4 + rand() * (T - 8);
        const sr = 5 + rand() * 6;
        const v = 140 + Math.floor(rand() * 40);
        g.fillStyle = "rgb(" + v + "," + (v - 10) + "," + (v - 25) + ")";
        g.beginPath();
        g.ellipse(sx, sy, sr, sr * 0.8, rand() * Math.PI, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "rgba(60, 45, 30, 0.6)";
        g.lineWidth = 1;
        g.stroke();
      }
    }
    // 길 가장자리: 풀밭과 닿는 쪽에 어두운 테두리
    g.strokeStyle = "rgba(40, 30, 15, 0.5)";
    g.lineWidth = 3;
    for (const key of pathTiles) {
      const [c, r] = key.split(",").map(Number);
      const sides = [[0, -1, c * T, r * T, (c + 1) * T, r * T], [0, 1, c * T, (r + 1) * T, (c + 1) * T, (r + 1) * T],
        [-1, 0, c * T, r * T, c * T, (r + 1) * T], [1, 0, (c + 1) * T, r * T, (c + 1) * T, (r + 1) * T]];
      for (const [dc, dr, x1, y1, x2, y2] of sides) {
        if (pathTiles.has((c + dc) + "," + (r + dr))) continue;
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      }
    }

    backgroundCache = canvas;
    return canvas;
  }

  // 입구 동굴: 바위 언덕 + 어두운 구멍
  function drawCave(g, T, row) {
    const cx = 0.25 * T;
    const cy = (row + 0.5) * T;
    // 바위 덩어리
    const rocks = [[-0.2, -0.9, 0.75], [0.35, -0.75, 0.55], [-0.1, 0.85, 0.7], [0.4, 0.7, 0.5], [-0.35, 0, 0.8]];
    for (const [dx, dy, rr] of rocks) {
      const grad = g.createRadialGradient(cx + dx * T - 6, cy + dy * T - 6, 2, cx + dx * T, cy + dy * T, rr * T);
      grad.addColorStop(0, "#8d8a85");
      grad.addColorStop(1, "#4a4540");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx + dx * T, cy + dy * T, rr * T, 0, Math.PI * 2);
      g.fill();
    }
    // 동굴 입구 (아치)
    g.fillStyle = "#0d0a0a";
    g.beginPath();
    g.ellipse(cx + 0.15 * T, cy + 0.1 * T, 0.42 * T, 0.5 * T, 0, 0, Math.PI * 2);
    g.fill();
    const glow = g.createRadialGradient(cx, cy, 2, cx, cy, 0.5 * T);
    glow.addColorStop(0, "rgba(200, 40, 40, 0.35)");
    glow.addColorStop(1, "rgba(200, 40, 40, 0)");
    g.fillStyle = glow;
    g.beginPath();
    g.arc(cx, cy, 0.5 * T, 0, Math.PI * 2);
    g.fill();
  }

  // 출구 성문: 돌벽 + 탑 2개 + 나무 문 + 깃발
  function drawCastleGate(g, T, cols, row, now) {
    const x = (cols - 1) * T;
    const top = (row - 1) * T + 6;
    const bottom = (row + 2) * T - 2;
    // 벽
    g.fillStyle = "#77706a";
    g.fillRect(x + 4, top + 14, T - 4, bottom - top - 14);
    // 벽돌 줄
    g.strokeStyle = "rgba(40, 35, 30, 0.5)";
    g.lineWidth = 1;
    for (let y = top + 22; y < bottom; y += 10) {
      g.beginPath();
      g.moveTo(x + 4, y);
      g.lineTo(x + T, y);
      g.stroke();
    }
    // 탑 (위아래)
    for (const ty of [top, bottom - 26]) {
      g.fillStyle = "#8a837c";
      g.fillRect(x + 2, ty, T - 2, 26);
      g.fillStyle = "#5a544e";
      for (let i = 0; i < 4; i++) g.fillRect(x + 4 + i * 11, ty - 5, 7, 6); // 성가퀴
    }
    // 문 (아치형 나무 문 + 쇠창살)
    const gy = row * T;
    g.fillStyle = "#2a1a0c";
    g.beginPath();
    g.moveTo(x + 4, gy + T);
    g.lineTo(x + 4, gy + 14);
    g.quadraticCurveTo(x + T / 2 + 2, gy - 6, x + T, gy + 14);
    g.lineTo(x + T, gy + T);
    g.fill();
    g.strokeStyle = "#a08040";
    g.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(x + 4 + i * 11, gy + 8);
      g.lineTo(x + 4 + i * 11, gy + T);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(x + 4, gy + 26);
    g.lineTo(x + T, gy + 26);
    g.stroke();
    // 깃발 (펄럭임)
    const wave = Math.sin(now / 250) * 3;
    g.strokeStyle = "#3a2a1a";
    g.beginPath();
    g.moveTo(x + T / 2, top - 4);
    g.lineTo(x + T / 2, top - 22);
    g.stroke();
    g.fillStyle = "#c03030";
    g.beginPath();
    g.moveTo(x + T / 2, top - 22);
    g.quadraticCurveTo(x + T / 2 - 8, top - 18 + wave, x + T / 2 - 16, top - 16 + wave);
    g.lineTo(x + T / 2, top - 12);
    g.fill();
  }

  // 배치 칸: 돌 받침대 + 희미한 마법진
  function drawSlotBase(g, x, y, size, borderColor, lineWidth) {
    const grad = g.createLinearGradient(x, y, x, y + size);
    grad.addColorStop(0, "#6c6a72");
    grad.addColorStop(1, "#45434c");
    g.fillStyle = grad;
    roundRect(g, x, y, size, size, 7);
    g.fill();
    g.strokeStyle = "rgba(200, 180, 255, 0.18)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x + size / 2, y + size / 2, size * 0.36, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const px = x + size / 2 + Math.cos(a) * size * 0.36;
      const py = y + size / 2 + Math.sin(a) * size * 0.36;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.stroke();
    g.strokeStyle = borderColor;
    g.lineWidth = lineWidth;
    roundRect(g, x, y, size, size, 7);
    g.stroke();
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // ---------- 작은 도형 도우미 ----------

  function circle(g, x, y, r, fill, stroke, lw = 1) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }

  function poly(g, points, fill, stroke, lw = 1) {
    g.beginPath();
    points.forEach(([px, py], i) => (i === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }

  function line(g, x1, y1, x2, y2, color, lw) {
    g.strokeStyle = color;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }

  // 사람 몸통 (로브) + 머리
  function body(g, x, y, s, robe, skin = "#f2c9a0") {
    poly(g, [[x - s * 0.55, y + s * 0.75], [x + s * 0.55, y + s * 0.75], [x + s * 0.28, y - s * 0.05], [x - s * 0.28, y - s * 0.05]], robe, "rgba(0,0,0,0.4)", 1);
    circle(g, x, y - s * 0.3, s * 0.3, skin, "rgba(0,0,0,0.35)", 1);
  }

  function eyes(g, x, y, s, color = "#222", gap = 0.11, size = 0.05) {
    circle(g, x - s * gap, y, s * size, color);
    circle(g, x + s * gap, y, s * size, color);
  }

  // ---------- 유닛 ----------

  // 유닛 종류별 캐릭터 (x, y = 중심, s = 크기 기준 반지름)
  const UNIT_DRAWERS = {
    archer(g, x, y, s, c) {
      body(g, x, y, s, c);
      poly(g, [[x - s * 0.36, y - s * 0.25], [x + s * 0.36, y - s * 0.25], [x, y - s * 0.78]], "#2f6a2f", "rgba(0,0,0,0.4)"); // 두건
      eyes(g, x, y - s * 0.28, s);
      g.strokeStyle = "#8a5a2a"; g.lineWidth = s * 0.1;
      g.beginPath(); g.arc(x + s * 0.35, y + s * 0.1, s * 0.5, -Math.PI / 2.2, Math.PI / 2.2); g.stroke(); // 활
      line(g, x + s * 0.52, y - s * 0.38, x + s * 0.52, y + s * 0.58, "#eee", 1);                     // 시위
    },
    knight(g, x, y, s, c) {
      body(g, x, y, s, "#9aa2b0");
      circle(g, x, y - s * 0.32, s * 0.33, "#c0c6d0", "#555", 1.5); // 투구
      line(g, x - s * 0.2, y - s * 0.3, x + s * 0.2, y - s * 0.3, "#222", s * 0.08); // 눈구멍
      poly(g, [[x - s * 0.75, y - s * 0.05], [x - s * 0.3, y - s * 0.05], [x - s * 0.3, y + s * 0.45], [x - s * 0.52, y + s * 0.65], [x - s * 0.75, y + s * 0.45]], "#3a5a9a", "#d8c070", 1.5); // 방패
      line(g, x + s * 0.5, y + s * 0.5, x + s * 0.5, y - s * 0.6, "#e8e8f0", s * 0.12); // 검
      line(g, x + s * 0.32, y + s * 0.25, x + s * 0.68, y + s * 0.25, "#a08040", s * 0.1);
    },
    buffer(g, x, y, s, c) {
      body(g, x, y, s, c);
      eyes(g, x, y - s * 0.28, s);
      line(g, x + s * 0.5, y + s * 0.75, x + s * 0.5, y - s * 0.55, "#7a5a3a", s * 0.1); // 지팡이
      const glow = 0.6 + 0.4 * Math.sin(performance.now() / 300);
      circle(g, x + s * 0.5, y - s * 0.62, s * 0.18, "rgba(170, 255, 140, " + glow + ")", "#4a8a3a", 1);
      line(g, x - s * 0.12, y + s * 0.32, x + s * 0.12, y + s * 0.32, "#fff", 2); // 가슴의 십자
      line(g, x, y + s * 0.2, x, y + s * 0.45, "#fff", 2);
    },
    lightning(g, x, y, s, c) {
      body(g, x, y, s, "#4a3a8a");
      poly(g, [[x - s * 0.42, y - s * 0.38], [x + s * 0.42, y - s * 0.38], [x + s * 0.1, y - s * 1.0]], c, "rgba(0,0,0,0.5)", 1); // 마법사 모자
      eyes(g, x, y - s * 0.22, s);
      poly(g, [[x + s * 0.55, y - s * 0.6], [x + s * 0.35, y - s * 0.05], [x + s * 0.55, y - s * 0.05], [x + s * 0.35, y + s * 0.55], [x + s * 0.8, y - s * 0.15], [x + s * 0.6, y - s * 0.15], [x + s * 0.8, y - s * 0.6]], "#ffe94a", "#a08000", 1); // 번개
    },
    sniper(g, x, y, s, c) {
      body(g, x, y, s, c);
      poly(g, [[x - s * 0.38, y - s * 0.15], [x + s * 0.38, y - s * 0.15], [x + s * 0.3, y - s * 0.62], [x - s * 0.3, y - s * 0.62]], "#4a3a28", "rgba(0,0,0,0.5)"); // 두건
      circle(g, x, y - s * 0.28, s * 0.2, "#f2c9a0");
      circle(g, x + s * 0.09, y - s * 0.3, s * 0.07, "#c03030"); // 조준하는 눈
      line(g, x - s * 0.5, y + s * 0.4, x + s * 0.85, y - s * 0.35, "#2a2a2a", s * 0.12); // 총
      line(g, x + s * 0.1, y + s * 0.05, x + s * 0.35, y - s * 0.08, "#555", s * 0.18); // 조준경
    },
    bomber(g, x, y, s, c) {
      body(g, x, y, s, c);
      circle(g, x, y - s * 0.32, s * 0.31, null, "#3a2a1a", s * 0.08); // 고글 끈
      circle(g, x - s * 0.12, y - s * 0.3, s * 0.09, "#9ad0ff", "#333", 1);
      circle(g, x + s * 0.12, y - s * 0.3, s * 0.09, "#9ad0ff", "#333", 1);
      circle(g, x + s * 0.5, y + s * 0.25, s * 0.3, "#222", "#000", 1); // 폭탄
      line(g, x + s * 0.6, y - s * 0.02, x + s * 0.72, y - s * 0.2, "#c8a060", 2);
      const spark = Math.sin(performance.now() / 80) > 0 ? "#ffd84a" : "#ff6a1f";
      circle(g, x + s * 0.74, y - s * 0.24, s * 0.09, spark);
    },
    ice(g, x, y, s, c) {
      body(g, x, y, s, "#3a7aa8");
      poly(g, [[x - s * 0.36, y - s * 0.3], [x + s * 0.36, y - s * 0.3], [x, y - s * 0.82]], "#d8f4ff", "rgba(0,0,0,0.35)"); // 흰 두건
      eyes(g, x, y - s * 0.25, s, "#1a4a7a");
      const fy = Math.sin(performance.now() / 400) * s * 0.08;
      poly(g, [[x + s * 0.6, y - s * 0.55 + fy], [x + s * 0.82, y - s * 0.2 + fy], [x + s * 0.6, y + s * 0.15 + fy], [x + s * 0.38, y - s * 0.2 + fy]], c, "#fff", 1.5); // 얼음 결정
    },

    // ----- 신화 -----
    askal(g, x, y, s, c) {
      poly(g, [[x - s * 0.2, y - s * 0.1], [x - s * 0.95, y - s * 0.6], [x - s * 0.7, y + s * 0.2]], "#7a1a1a", "#300", 1); // 날개
      poly(g, [[x + s * 0.2, y - s * 0.1], [x + s * 0.95, y - s * 0.6], [x + s * 0.7, y + s * 0.2]], "#7a1a1a", "#300", 1);
      body(g, x, y, s, c);
      circle(g, x, y - s * 0.32, s * 0.32, "#d0a040", "#604010", 1.5); // 황금 투구
      poly(g, [[x - s * 0.25, y - s * 0.55], [x - s * 0.4, y - s * 0.9], [x - s * 0.12, y - s * 0.6]], "#f0e0c0"); // 뿔
      poly(g, [[x + s * 0.25, y - s * 0.55], [x + s * 0.4, y - s * 0.9], [x + s * 0.12, y - s * 0.6]], "#f0e0c0");
      line(g, x - s * 0.15, y - s * 0.3, x + s * 0.15, y - s * 0.3, "#300", s * 0.08);
      line(g, x + s * 0.55, y + s * 0.75, x + s * 0.55, y - s * 0.85, "#c0c0c8", s * 0.1); // 창
      poly(g, [[x + s * 0.55, y - s * 1.0], [x + s * 0.45, y - s * 0.75], [x + s * 0.65, y - s * 0.75]], "#f0f0f0");
    },
    chronoa(g, x, y, s, c) {
      body(g, x, y, s, c);
      poly(g, [[x - s * 0.5, y - s * 0.4], [x + s * 0.5, y - s * 0.4], [x - s * 0.05, y - s * 1.05]], "#2a1a4a", "#b89bff", 1.5); // 마녀 모자
      eyes(g, x, y - s * 0.25, s, "#6a3aff");
      // 모래시계
      const hx = x + s * 0.58, hy = y + s * 0.05;
      poly(g, [[hx - s * 0.18, hy - s * 0.3], [hx + s * 0.18, hy - s * 0.3], [hx, hy], [hx + s * 0.18, hy + s * 0.3], [hx - s * 0.18, hy + s * 0.3], [hx, hy]], "rgba(230, 220, 255, 0.85)", "#d0a040", 1.5);
      poly(g, [[hx - s * 0.1, hy + s * 0.25], [hx + s * 0.1, hy + s * 0.25], [hx, hy + s * 0.08]], "#e8c060");
    },
    leonhart(g, x, y, s, c) {
      line(g, x - s * 0.55, y + s * 0.7, x + s * 0.45, y - s * 0.95, "#e8eef8", s * 0.2); // 거대한 검 (뒤)
      line(g, x - s * 0.62, y + s * 0.35, x - s * 0.3, y + s * 0.55, "#d0a040", s * 0.12);
      body(g, x, y, s, c);
      circle(g, x, y - s * 0.3, s * 0.3, "#f2c9a0", "rgba(0,0,0,0.35)", 1);
      poly(g, [[x - s * 0.3, y - s * 0.38], [x + s * 0.3, y - s * 0.38], [x + s * 0.2, y - s * 0.6], [x - s * 0.2, y - s * 0.6]], "#e8e0c8"); // 은발
      eyes(g, x, y - s * 0.28, s, "#3a5aaa");
      poly(g, [[x - s * 0.45, y + s * 0.05], [x + s * 0.45, y + s * 0.05], [x + s * 0.35, y + s * 0.3], [x - s * 0.35, y + s * 0.3]], "#a0a8b8"); // 갑옷
    },
    seraphina(g, x, y, s, c) {
      const flap = Math.sin(performance.now() / 350) * s * 0.08;
      poly(g, [[x - s * 0.15, y], [x - s * 0.95, y - s * 0.55 - flap], [x - s * 0.8, y + s * 0.35]], "rgba(255, 255, 255, 0.9)", "#d8c070", 1); // 날개
      poly(g, [[x + s * 0.15, y], [x + s * 0.95, y - s * 0.55 - flap], [x + s * 0.8, y + s * 0.35]], "rgba(255, 255, 255, 0.9)", "#d8c070", 1);
      body(g, x, y, s, "#fffbe8");
      poly(g, [[x - s * 0.32, y - s * 0.25], [x + s * 0.32, y - s * 0.25], [x + s * 0.4, y + s * 0.2], [x - s * 0.4, y + s * 0.2]], c); // 금발
      circle(g, x, y - s * 0.3, s * 0.26, "#f8dcc0");
      eyes(g, x, y - s * 0.3, s, "#3a6aaa");
      g.strokeStyle = "#ffe56a"; g.lineWidth = 2.5; // 후광
      g.beginPath(); g.ellipse(x, y - s * 0.72, s * 0.3, s * 0.09, 0, 0, Math.PI * 2); g.stroke();
    },
    nox(g, x, y, s, c) {
      const pulse = 0.35 + 0.2 * Math.sin(performance.now() / 250);
      circle(g, x, y, s * 0.95, "rgba(120, 40, 180, " + pulse + ")"); // 어둠의 기운
      poly(g, [[x - s * 0.6, y + s * 0.78], [x + s * 0.6, y + s * 0.78], [x + s * 0.35, y - s * 0.3], [x, y - s * 0.85], [x - s * 0.35, y - s * 0.3]], c, "#7a3aaa", 1.5); // 두건 망토
      circle(g, x, y - s * 0.25, s * 0.24, "#08040c");
      circle(g, x - s * 0.1, y - s * 0.27, s * 0.06, "#e070ff");
      circle(g, x + s * 0.1, y - s * 0.27, s * 0.06, "#e070ff");
    },
  };

  // 유닛 그리기: 받침 원 + 캐릭터 + 등급 색 테두리 + 이름 첫 글자 배지
  function drawUnit(g, unit, data, gradeColor, x, y, radius) {
    const isMythic = unit.grade === "mythic";
    // 받침 (등급 색이 은은하게)
    const grad = g.createRadialGradient(x, y - radius * 0.3, radius * 0.2, x, y, radius);
    grad.addColorStop(0, "rgba(40, 36, 52, 0.95)");
    grad.addColorStop(1, "rgba(20, 18, 28, 0.95)");
    circle(g, x, y, radius, grad);
    if (unit.grade === "legendary" || isMythic) {
      circle(g, x, y, radius, null, "rgba(255, 255, 255, " + (0.25 + 0.2 * Math.sin(performance.now() / 200)) + ")", 6);
    }

    // 캐릭터 (테두리 안에 들어가도록 클리핑)
    g.save();
    g.beginPath();
    g.arc(x, y, radius - 1, 0, Math.PI * 2);
    g.clip();
    const drawer = UNIT_DRAWERS[unit.type];
    if (drawer) drawer(g, x, y + radius * 0.08, radius * 0.82, data.color);
    g.restore();

    // 등급 테두리
    circle(g, x, y, radius, null, gradeColor, isMythic ? 4 : 3);

    // 이름 첫 글자 배지 (오른쪽 아래)
    const br = Math.max(6, radius * 0.38);
    const bx = x + radius * 0.72;
    const by = y + radius * 0.72;
    circle(g, bx, by, br, "#1a1410", gradeColor, 1.5);
    g.font = "bold " + Math.round(br * 1.25) + "px sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#fff";
    g.fillText(data.symbol, bx, by + 1);
  }

  // ---------- 몬스터 ----------

  const MONSTER_DRAWERS = {
    // 일반: 초록 고블린
    normal(g, x, y, r) {
      poly(g, [[x - r * 0.7, y - r * 0.2], [x - r * 1.25, y - r * 0.55], [x - r * 0.6, y + r * 0.1]], "#5aa04a"); // 귀
      poly(g, [[x + r * 0.7, y - r * 0.2], [x + r * 1.25, y - r * 0.55], [x + r * 0.6, y + r * 0.1]], "#5aa04a");
      circle(g, x, y, r, "#6dbb5a", "#2a4a20", 1.5);
      eyes(g, x, y - r * 0.15, r, "#ffe94a", 0.32, 0.17);
      eyes(g, x, y - r * 0.15, r, "#111", 0.32, 0.08);
      line(g, x - r * 0.3, y + r * 0.4, x + r * 0.3, y + r * 0.4, "#2a4a20", 1.5);
    },
    // 빠른: 작은 노란 늑대
    fast(g, x, y, r, now) {
      for (let i = 0; i < 3; i++) line(g, x - r * (1.3 + i * 0.25), y - r * 0.4 + i * r * 0.4, x - r * 0.9, y - r * 0.4 + i * r * 0.4, "rgba(255, 230, 120, 0.6)", 1.5); // 속도선
      poly(g, [[x - r * 0.5, y - r * 0.5], [x - r * 0.3, y - r * 1.2], [x, y - r * 0.6]], "#e8b830");
      poly(g, [[x + r * 0.5, y - r * 0.5], [x + r * 0.3, y - r * 1.2], [x, y - r * 0.6]], "#e8b830");
      g.fillStyle = "#ffd84a";
      g.beginPath(); g.ellipse(x, y, r * 1.15, r * 0.85, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#8a6a10"; g.lineWidth = 1.5; g.stroke();
      eyes(g, x + r * 0.2, y - r * 0.15, r, "#c02020", 0.28, 0.13);
      poly(g, [[x + r * 0.9, y + r * 0.05], [x + r * 1.35, y + r * 0.15], [x + r * 0.9, y + r * 0.35]], "#ffd84a", "#8a6a10", 1); // 주둥이
    },
    // 방어형: 회색 돌 골렘
    tank(g, x, y, r) {
      g.fillStyle = "#8f8f96";
      roundRect(g, x - r * 0.95, y - r * 0.95, r * 1.9, r * 1.9, r * 0.35);
      g.fill();
      g.strokeStyle = "#3a3a40"; g.lineWidth = 2; g.stroke();
      g.fillStyle = "#6e6e76";
      roundRect(g, x - r * 0.95, y + r * 0.15, r * 1.9, r * 0.35, 3); g.fill(); // 갑옷 띠
      line(g, x - r * 0.4, y - r * 0.8, x - r * 0.15, y - r * 0.35, "#4a4a50", 1.5); // 금
      line(g, x + r * 0.5, y + r * 0.55, x + r * 0.25, y + r * 0.85, "#4a4a50", 1.5);
      eyes(g, x, y - r * 0.3, r, "#5ad8ff", 0.35, 0.13);
    },
    // 엘리트: 보라 악마 (뿔)
    elite(g, x, y, r) {
      poly(g, [[x - r * 0.45, y - r * 0.7], [x - r * 0.75, y - r * 1.45], [x - r * 0.15, y - r * 0.9]], "#e8d8c0", "#3a2a1a", 1);
      poly(g, [[x + r * 0.45, y - r * 0.7], [x + r * 0.75, y - r * 1.45], [x + r * 0.15, y - r * 0.9]], "#e8d8c0", "#3a2a1a", 1);
      poly(g, [[x, y - r * 1.15], [x + r * 1.15, y], [x, y + r * 1.15], [x - r * 1.15, y]], "#a04dff", "#ffd76a", 2.5);
      eyes(g, x, y - r * 0.15, r, "#ff3030", 0.32, 0.14);
      poly(g, [[x - r * 0.35, y + r * 0.35], [x + r * 0.35, y + r * 0.35], [x, y + r * 0.6]], "#2a0a3a");
    },

    // ----- 보스 -----
    goblinChief(g, x, y, r) {
      MONSTER_DRAWERS.normal(g, x, y, r);
      poly(g, [[x - r * 0.55, y - r * 0.7], [x - r * 0.55, y - r * 1.25], [x - r * 0.27, y - r * 0.95], [x, y - r * 1.35], [x + r * 0.27, y - r * 0.95], [x + r * 0.55, y - r * 1.25], [x + r * 0.55, y - r * 0.7]], "#ffd040", "#8a6010", 1.5); // 왕관
      line(g, x + r * 0.8, y + r * 0.8, x + r * 1.15, y - r * 0.2, "#6a4a2a", r * 0.2); // 몽둥이
      circle(g, x + r * 1.18, y - r * 0.3, r * 0.25, "#7a5a3a", "#3a2a1a", 1.5);
    },
    iceGiant(g, x, y, r) {
      circle(g, x, y, r, "#a8e4ff", "#3a7aa8", 2);
      for (let i = -2; i <= 2; i++) {
        const bx = x + i * r * 0.38;
        poly(g, [[bx - r * 0.15, y - r * 0.8], [bx, y - r * (1.3 + (i % 2 === 0 ? 0.25 : 0))], [bx + r * 0.15, y - r * 0.8]], "#e8f8ff", "#5ab0e0", 1); // 얼음 가시
      }
      eyes(g, x, y - r * 0.2, r, "#1a3a8a", 0.3, 0.12);
      poly(g, [[x - r * 0.5, y + r * 0.15], [x + r * 0.5, y + r * 0.15], [x, y + r * 0.95]], "#f8fcff", "#a8d0e8", 1); // 수염
    },
    lich(g, x, y, r, now) {
      const glow = 0.5 + 0.5 * Math.sin(now / 200);
      poly(g, [[x - r * 1.1, y + r * 1.0], [x + r * 1.1, y + r * 1.0], [x + r * 0.55, y - r * 0.4], [x - r * 0.55, y - r * 0.4]], "#4a2a6a", "#2a0a3a", 2); // 로브
      circle(g, x, y - r * 0.45, r * 0.55, "#efe8d8", "#6a6050", 1.5); // 해골
      circle(g, x - r * 0.2, y - r * 0.5, r * 0.13, "rgba(120, 255, 160, " + glow + ")");
      circle(g, x + r * 0.2, y - r * 0.5, r * 0.13, "rgba(120, 255, 160, " + glow + ")");
      line(g, x - r * 0.2, y - r * 0.15, x + r * 0.2, y - r * 0.15, "#6a6050", 1.5);
      poly(g, [[x - r * 0.45, y - r * 0.85], [x - r * 0.3, y - r * 1.2], [x, y - r * 0.95], [x + r * 0.3, y - r * 1.2], [x + r * 0.45, y - r * 0.85]], "#8a6aaa", "#3a1a5a", 1); // 왕관
    },
    dragon(g, x, y, r, now) {
      const flap = Math.sin(now / 180) * r * 0.3;
      poly(g, [[x - r * 0.3, y - r * 0.2], [x - r * 1.6, y - r * 1.0 - flap], [x - r * 1.3, y + r * 0.1], [x - r * 1.5, y + r * 0.5 - flap * 0.5]], "#8a1a1a", "#3a0a0a", 1.5); // 날개
      poly(g, [[x + r * 0.3, y - r * 0.2], [x + r * 1.6, y - r * 1.0 - flap], [x + r * 1.3, y + r * 0.1], [x + r * 1.5, y + r * 0.5 - flap * 0.5]], "#8a1a1a", "#3a0a0a", 1.5);
      circle(g, x, y, r, "#c0392b", "#4a0a0a", 2);
      g.fillStyle = "#e8b070";
      g.beginPath(); g.ellipse(x, y + r * 0.3, r * 0.5, r * 0.55, 0, 0, Math.PI * 2); g.fill(); // 배
      poly(g, [[x - r * 0.4, y - r * 0.75], [x - r * 0.65, y - r * 1.35], [x - r * 0.15, y - r * 0.9]], "#f0e0c0");
      poly(g, [[x + r * 0.4, y - r * 0.75], [x + r * 0.65, y - r * 1.35], [x + r * 0.15, y - r * 0.9]], "#f0e0c0");
      eyes(g, x, y - r * 0.3, r, "#ffd030", 0.3, 0.13);
      eyes(g, x, y - r * 0.3, r, "#200", 0.3, 0.05);
    },
  };

  // 몬스터 그리기 (조금씩 위아래로 통통 튐)
  function drawMonster(g, m, data, x, y, r, now) {
    const bob = Math.sin(now / 180 + m.progress * 3) * r * 0.08;
    const drawer = MONSTER_DRAWERS[m.type] || MONSTER_DRAWERS.normal;
    // 그림자
    g.fillStyle = "rgba(0, 0, 0, 0.25)";
    g.beginPath();
    g.ellipse(x, y + r * 0.95, r * 0.9, r * 0.25, 0, 0, Math.PI * 2);
    g.fill();
    drawer(g, x, y + bob, r, now);
  }

  // ---------- 픽셀 문양 (12x12 문자열 격자, 증강 30종 + 화면 아이콘) ----------
  // 글자 하나 = 픽셀 하나. "." 은 빈칸, k 는 진한 테두리, 나머지는 팔레트 색

  const INK = "#2a1d2e";

  const ICONS = {
    // ----- 실버 증강 -----
    mercenary: [["....kkkk....", ".....kk.....", "....kTTk....", "...kBBBBk...", "..kBBBBBBk..", ".kBBBYYBBBk.", ".kBBYBBBBBk.", ".kBBBYYBBBk.", ".kBBBBBYBBk.", ".kBBBYYBBBk.", "..kBBBBBBk..", "...kkkkkk..."], { T: "#c9a227", B: "#b07a3a", Y: "#ffe066" }],
    wall: [["..kkkkkkkk..", ".kSSSSSSSSk.", ".kSSSRRSSSk.", ".kSSRRRRSSk.", ".kSSSRRSSSk.", ".kSSSSSSSSk.", "..kSSSSSSk..", "...kSSSSk...", "....kSSk....", ".....kk.....", "............", "............"], { S: "#b8c4d0", R: "#ff4d4d" }],
    sharpArrows: [["......kkkkk.", "......kSSSk.", ".......kSSk.", "......kBkSk.", ".....kBk.kk.", "....kBk.....", "...kBk......", ".kkBk.......", "kFFkk.......", "kFkFk.......", ".kFFk.......", "..kk........"], { S: "#d0d8e0", B: "#8b5a2b", F: "#ff4d4d" }],
    frostBoost: [[".....kk.....", "..kk.II.kk..", "..kIkIIkIk..", "...kIIIIk...", ".kk.kIIk.kk.", "kIIIIWWIIIIk", "kIIIIWWIIIIk", ".kk.kIIk.kk.", "...kIIIIk...", "..kIkIIkIk..", "..kk.II.kk..", ".....kk....."], { I: "#6fc3ff", W: "#ffffff" }],
    steelArmor: [["....kkk.....", "...kRRRk....", "...kkRkkk...", "..kSSSSSSk..", ".kSSSSSSSSk.", ".kSWSSSSSSk.", ".kkkkkkkkkk.", ".kSkSkSkSsk.", ".kSSSSSSSsk.", ".kSSSSSSSsk.", "..kSSSSSSk..", "...kkkkkk..."], { S: "#b8c4d0", s: "#7d8a99", W: "#ffffff", R: "#ff4d4d" }],
    gunpowder: [["........Y...", ".......YRY..", "........Fk..", "....kkkFk...", "..kkBBBkk...", ".kBbbBBBBk..", "kBbBBBBBBBk.", "kBbBBBBBBBk.", "kBBBBBBBBBk.", "kBBBBBBBBBk.", ".kBBBBBBBk..", "..kkkkkkk..."], { B: "#3a3a4a", b: "#7a7a92", F: "#c9a227", Y: "#ffb347", R: "#ff4d4d" }],
    smithDiscount: [["............", ".kkkkkkkkkk.", ".khhhhhhhhk.", ".kHHHHHHHHk.", ".kkkkWWkkkk.", "....kWWk....", "....kWWk..Y.", "....kWWk.YYY", "....kWWk..Y.", "....kWWk....", "....kWWk....", "....kkkk...."], { H: "#8a96a8", h: "#c3ccd8", W: "#8b5a2b", Y: "#ffd23f" }],
    luckyCoin: [["...kkkkkk...", "..kYYYYYYk..", ".kYYYGGYYYk.", "kYYYGGGGYYyk", "kYYGGGGGGYyk", "kYYGGGGGGYyk", "kYYYGGGGYYyk", "kYYYYkkYYYyk", ".kYYYkYYYyk.", "..kYYYYYyk..", "...kkkkkk...", "............"], { Y: "#ffd23f", y: "#c9a227", G: "#5cb85c" }],
    apprentice: [["........k...", ".......kYk..", ".....kkYYYkk", ".....kYYYYYk", "......kYYYk.", ".....kWkkYk.", "....kWk..k..", "...kWk......", "..kWk...P...", ".kWk...PPP..", ".kk.....P...", "............"], { W: "#8b5a2b", Y: "#ffe066", P: "#b06cff" }],
    firstAid: [[".kkkkkkkkkk.", "kWWWWWWWWWWk", "kWWWkkkkWWWk", "kWWWkRRkWWWk", "kWkkkRRkkkWk", "kWkRRRRRRkWk", "kWkRRRRRRkWk", "kWkkkRRkkkWk", "kWWWkRRkWWWk", "kWWWkkkkWWWk", "kWWWWWWWWWWk", ".kkkkkkkkkk."], { W: "#ffffff", R: "#ff4d4d" }],
    // ----- 골드 증강 -----
    royalGrant: [["............", "............", ".k...k...k..", "kYk.kYk.kYk.", "kYYkYYYkYYk.", "kYYYYRYYYYk.", "kYYYYYYYYYk.", "kYRYYBYYRYk.", "kYYYYYYYYYk.", "kkkkkkkkkkk.", "............", "............"], { Y: "#ffd23f", R: "#ff4d4d", B: "#4aa3ff" }],
    cheapSummon: [["......kkkkk.", ".....kTTTTk.", "....kTTTTTk.", "...kTTTTkTk.", "..kTTTTTTTk.", ".kTTTTTTTk..", "kTRRRRRTk...", "kTTTTTTk....", ".kTTTTk.....", "..kTTk......", "...kk.......", "............"], { T: "#ffd98a", R: "#ff4d4d" }],
    storm: [["......kkkk..", ".....kYYk...", "....kYYk....", "...kYYk.....", "..kYYYYYYk..", "...kkkYYk...", ".....kYYk...", "....kYYk....", "...kYYk.....", "...kYk......", "...kk.......", "............"], { Y: "#ffe066" }],
    warCry: [["........kk..", ".......kHk.Y", "......kHHk..", ".kk..kHHHkY.", ".kHkkHHHHk..", ".kHHBHHHHkYY", ".kHkkHHHHk..", ".kk..kHHHkY.", "......kHHk..", ".......kHk.Y", "........kk..", "............"], { H: "#f2e6c9", B: "#c9a227", Y: "#ff7a3a" }],
    sniperTraining: [["....kRRk....", "..kkkRRkkk..", ".kk..RR..kk.", ".k...RR...k.", "kk........kk", "RRRRR..RRRRR", "RRRRR..RRRRR", "kk........kk", ".k...RR...k.", ".kk..RR..kk.", "..kkkRRkkk..", "....kRRk...."], { R: "#ff4d4d" }],
    eternalWinter: [[".....kk.....", "....kWIk....", "...kWIIck...", "..kWIIIIck..", ".kWIIIIIIck.", "kWIIIIIIIIck", "kIIIIIIIIIck", ".kIIIIIIIck.", "..kIIIIIck..", "...kIIIck...", "....kIck....", ".....kk....."], { I: "#9fd8ff", W: "#ffffff", c: "#2f8fd8" }],
    bossHunter: [["...kkkkkk...", ".kkSSSSSSkk.", "kSSSSSSSSSSk", "kSSSSSSSSSSk", "kSkkkSSkkkSk", "kSkRkSSkRkSk", "kSkkkSSkkkSk", "kSSSSkkSSSSk", ".kkSSSSSSkk.", "..kSkSSkSk..", "..kkkkkkkk..", "............"], { S: "#efe8d8", R: "#ff4d4d" }],
    heroCall: [[".....kk.....", "....kPPk....", "....kPPk....", "kkkkkPPkkkkk", "kPPPPPPPPPPk", ".kPPPppPPPk.", "..kPPPPPPk..", "..kPPPPPPk..", ".kPPPkkPPPk.", ".kPPk..kPPk.", "kPkk....kkPk", "kk........kk"], { P: "#b06cff", p: "#e6d0ff" }],
    goblinMerchant: [["............", "...kkkkkk...", "k.kGGGGGGk.k", "kkGGGGGGGGkk", "kGGwkGGwkGGk", ".kGGGGGGGGk.", ".kGGkkkkGGk.", "..kGGGGGGk..", "...kkkkkk...", ".......kkkk.", "......kYYYYk", ".......kkkk."], { G: "#7fbf3a", w: "#ffffff", Y: "#ffd23f" }],
    skilledMerge: [[".kk..kk..kk.", "kBBkkBBkkBBk", ".kk..kk..kk.", "...k.kk.k...", "....kkkk....", "....kYYk....", "...kYYYYk...", "..kYYWYYYk..", ".kYYWYYYYYk.", "..kYYYYYYk..", "...kYYYYk...", "....kkkk...."], { B: "#4aa3ff", Y: "#ffd23f", W: "#ffffff" }],
    // ----- 프리즘 증강 -----
    blessing: [["............", "............", ".....kk.....", "....kYYk....", "kk..kYYk..kk", "kWWkYYYYkWWk", ".kWWYYYYWWk.", "..kWWYYWWk..", "..kWkYYkWk..", "...k.kk.k...", "............", "............"], { Y: "#ffd23f", W: "#ffffff" }],
    legendReturn: [[".kkkkkkkkkk.", "kkOoOOOOOOkk", "kOkOoOOOOkOk", "kOkOoOOOOkOk", ".kkOOOOOOkk.", "...kOOOOk...", "....kOOk....", "....kOOk....", "...kkOOkk...", "..kOOOOOOk..", "..kkkkkkkk..", "............"], { O: "#ffa41b", o: "#ffe0a0" }],
    doubleMerge: [[".....kk.....", "....kPPk....", "...kPPPPk...", "..kPPkkPPk..", ".kPPk..kPPk.", ".kkk.kk.kkk.", "....kPPk....", "...kPPPPk...", "..kPPkkPPk..", ".kPPk..kPPk.", ".kkk....kkk.", "............"], { P: "#e070ff" }],
    fateDice: [[".kkkkkkkkkk.", "kWWWWWWWWWWk", "kWkkWWWWkkWk", "kWkkWWWWkkWk", "kWWWWWWWWWWk", "kWWWWRRWWWWk", "kWWWWRRWWWWk", "kWWWWWWWWWWk", "kWkkWWWWkkWk", "kWkkWWWWkkWk", "kWWWWWWWWWWk", ".kkkkkkkkkk."], { W: "#ffffff", R: "#ff4d4d" }],
    archmage: [["............", ".kkkkkkkkkk.", "kBBBBBBBBBBk", "kBBBBYYBBBBk", "kBBBYYYYBBBk", "kBBBBYYBBBBk", "kBBBBBBBBBBk", "kBBBBBBBBBBk", "kkkkkkkkkkkk", "kPPPPPPPPPPk", ".kkkkkkkkkk.", "............"], { B: "#5a4fcf", Y: "#ffe066", P: "#f8e3b4" }],
    timeWarp: [[".kkkkkkkkkk.", ".kWWWWWWWWk.", "..kSSSSSSk..", "..kSSSSSSk..", "...kSSSSk...", "....kGGk....", "....kGGk....", "...kGGGGk...", "..kGGSSGGk..", "..kGSSSSGk..", ".kWWWWWWWWk.", ".kkkkkkkkkk."], { W: "#c9a227", S: "#ffe066", G: "#d9f3ff" }],
    awaken: [["..Y..YY..Y..", "............", "....kkkk....", "..kkWWWWkk..", ".kWWWkkWWWk.", "kWWWkRRkWWWk", "kWWWkRRkWWWk", ".kWWWkkWWWk.", "..kkWWWWkk..", "....kkkk....", "............", "..Y..YY..Y.."], { W: "#ffffff", R: "#c77dff", Y: "#ffd23f" }],
    alchemist: [["....kkkk....", "....kWWk....", "....kWWk....", "...kWWWWk...", "..kWWWWWWk..", ".kWWWWWWWWk.", "kGGGGGGGGGGk", "kGgGGGGGGGGk", "kGGGGGgGGGGk", "kGGGGGGGGGGk", ".kGGGGGGGGk.", "..kkkkkkkk.."], { W: "#e0f6ff", G: "#5dd87a", g: "#c8ffd8" }],
    gambler: [[".kkkkkkkkkk.", ".kWWWWWWWWk.", ".kWRRWWRRWk.", ".kRRRRRRRRk.", ".kRRRRRRRRk.", ".kWRRRRRRWk.", ".kWWRRRRWWk.", ".kWWWRRWWWk.", ".kWWWWWWWWk.", ".kWWWWWWWWk.", ".kWWWWWWWWk.", ".kkkkkkkkkk."], { W: "#ffffff", R: "#ff4d4d" }],
    goldenHand: [["...k.k.k....", "..kYkYkYk...", "..kYkYkYk.k.", "..kYkYkYkkYk", "..kYYYYYkYYk", ".kkYYYYYYYk.", "kYkYYYYYYYk.", "kYYYYYYYYk..", ".kYYYYYYYk..", "..kYYYYYk...", "..kyyyyyk...", "..kkkkkkk..."], { Y: "#ffd23f", y: "#c9a227" }],

    // ----- 화면 아이콘 -----
    heart: [["............", "..kk....kk..", ".kRRk..kRRk.", "kRWRRkkRRRRk", "kRWRRRRRRRRk", "kRRRRRRRRRRk", ".kRRRRRRRRk.", "..kRRRRRRk..", "...kRRRRk...", "....kRRk....", ".....kk.....", "............"], { R: "#ff4d4d", W: "#ffffff" }],
    coin: [["............", "...kkkkkk...", "..kYYYYYYk..", ".kYWYYYYYyk.", ".kYWYyyYYyk.", ".kYYYyyYYyk.", ".kYYYyyYYyk.", ".kYYYyyYYyk.", ".kYYYYYYYyk.", "..kyyyyyyk..", "...kkkkkk...", "............"], { Y: "#ffd23f", y: "#c9a227", W: "#fff6c0" }],
    flag: [[".kk.........", ".kWkkkkkk...", ".kWkRRRRRk..", ".kWkRRRRRRk.", ".kWkRRRRRRk.", ".kWkRRRRRk..", ".kWkkkkkk...", ".kWk........", ".kWk........", ".kWk........", "kkkkk.......", "............"], { W: "#c7b38a", R: "#ff4d4d" }],
    tower: [["............", ".kk.kkkk.kk.", ".kSkkSSkkSk.", ".kSSSSSSSSk.", "..kSSSSSSk..", "..kSSkkSSk..", "..kSkBBkSk..", "..kSkBBkSk..", "..kSSSSSSk..", "..kSSSSSSk..", ".kkkkkkkkkk.", "............"], { S: "#c3ccd8", B: "#6b4a2b" }],
    slime: [["............", "............", "....kkkk....", "..kkMMMMkk..", ".kMMmMMMMMk.", ".kMMMMMMMMk.", "kMMwkMMwkMMk", "kMMkkMMkkMMk", "kMMMMMMMMMMk", ".kMMMMMMMMk.", "..kkkkkkkk..", "............"], { M: "#6ccf5a", m: "#c4f5b0", w: "#ffffff" }],
    shield: [["..kkkkkkkk..", ".kSSSSSSSSk.", ".kSSSWWSSSk.", ".kSSWWWWSSk.", ".kSSSWWSSSk.", ".kSSSSSSSSk.", "..kSSSSSSk..", "...kSSSSk...", "....kSSk....", ".....kk.....", "............", "............"], { S: "#ffd23f", W: "#ffffff" }],
    sword: [["..........kk", ".........kWk", "........kWk.", ".......kWk..", "......kWk...", "..k..kWk....", "..kYkWk.....", "...kYk......", "..kBkYk.....", ".kBk..k.....", "kBk.........", "kk.........."], { W: "#e8eef5", Y: "#ffd23f", B: "#8b5a2b" }],
    skull: [["...kkkkkk...", ".kkSSSSSSkk.", "kSSSSSSSSSSk", "kSSSSSSSSSSk", "kSkkkSSkkkSk", "kSkkkSSkkkSk", "kSkkkSSkkkSk", "kSSSSkkSSSSk", ".kkSSSSSSkk.", "..kSkSSkSk..", "..kkkkkkkk..", "............"], { S: "#efe8d8" }],
    pause: [["............", "............", "..kkk..kkk..", "..kkk..kkk..", "..kkk..kkk..", "..kkk..kkk..", "..kkk..kkk..", "..kkk..kkk..", "..kkk..kkk..", "..kkk..kkk..", "............", "............"], {}],
    play: [["............", "............", "...kk.......", "...kkkk.....", "...kkkkkk...", "...kkkkkkkk.", "...kkkkkkkk.", "...kkkkkk...", "...kkkk.....", "...kk.......", "............", "............"], {}],
    sound: [["............", ".....k......", "....kk...k..", "...kkk....k.", "kkkkkk..k..k", "kkkkkk...k.k", "kkkkkk...k.k", "kkkkkk..k..k", "...kkk....k.", "....kk...k..", ".....k......", "............"], {}],
    mute: [["............", ".....k......", "....kk......", "...kkk......", "kkkkkk.R..R.", "kkkkkk..RR..", "kkkkkk..RR..", "kkkkkk.R..R.", "...kkk......", "....kk......", ".....k......", "............"], { R: "#ff4d4d" }],
  };

  // 문자열 격자 그리기: 글자 하나가 s x s 픽셀
  function drawGrid(g, rows, palette, px, py, s) {
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const color = palette[row[c]];
        if (!color) continue;
        g.fillStyle = color;
        g.fillRect(px + c * s, py + r * s, s, s);
      }
    }
  }

  // 문양 하나를 Canvas에 그린다 (Canvas 크기 = 격자 크기, 화면에서는 CSS로 확대)
  function paintIcon(canvas, name) {
    const icon = ICONS[name];
    if (!icon) return;
    const [rows, palette] = icon;
    canvas.width = rows[0].length;
    canvas.height = rows.length;
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid(g, rows, Object.assign({ k: INK }, palette), 0, 0, 1);
  }

  // 새 문양 Canvas 만들기 (className: CSS로 크기 지정)
  function makeIcon(name, className = "icon") {
    const canvas = document.createElement("canvas");
    canvas.className = className;
    paintIcon(canvas, name);
    return canvas;
  }

  return { getBackground, drawCave, drawCastleGate, drawSlotBase, drawUnit, drawMonster, roundRect, paintIcon, makeIcon, drawGrid };
})();
