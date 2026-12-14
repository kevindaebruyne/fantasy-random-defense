// =============================================
// sprites.js - 그림 (픽셀아트를 코드로 그린다)
// 문자열 격자(글자 하나 = 픽셀 하나)로 장별 배경, 유닛, 장별 몬스터, 보스, 문양을 만들고
// 처음 한 번만 작은 Canvas에 그려 둔 뒤(캐싱) 매 프레임에는 확대 복사만 한다.
// assets 폴더에 같은 이름의 PNG(예: assets/archer.png)가 있으면 그 그림을 쓴다.
// =============================================

const Sprites = (() => {
  const INK = "#2a1d2e"; // 모든 그림의 테두리 색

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

  // 작은 Canvas 만들기 (픽셀이 흐려지지 않게)
  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    return { c, g };
  }

  // 사각형 목록 그리기: [x, y, 폭, 높이, 색] (색이 "k"면 테두리 색)
  function drawRects(g, list, px, py, s) {
    for (const [x, y, w, h, col] of list) {
      g.fillStyle = col === "k" ? INK : col;
      g.fillRect(px + x * s, py + y * s, w * s, h * s);
    }
  }

  // 픽셀 원 (반지름 r, 가운데 cx, cy) - 오라, 바위, 폭발 등에 사용
  function pixelDisc(g, cx, cy, r, color, s = 1) {
    g.fillStyle = color;
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy) + 0.3);
      g.fillRect((cx - half) * s, (cy + dy) * s, (half * 2 + 1) * s, s);
    }
  }

  // ---------- 색 계산 (상태별 색 바꾸기) ----------

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex([r, g, b]) {
    return "#" + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1);
  }
  function mix(hex, target, t) {
    const a = hexToRgb(hex);
    const b = hexToRgb(target);
    return rgbToHex(a.map((v, i) => v + (b[i] - v) * t));
  }
  function gray(hex) {
    const [r, g, b] = hexToRgb(hex);
    const v = r * 0.3 + g * 0.55 + b * 0.15;
    return rgbToHex([v, v, v * 1.05 > 255 ? 255 : v * 1.05]);
  }

  // 상태별 팔레트: flash 하얗게(맞음), slow 파랗게(둔화), stop 회색(시간 정지), rage 붉게(분노), shock 노랗게(감전)
  function tintPalette(palette, state) {
    if (!state) return palette;
    const out = {};
    for (const [key, col] of Object.entries(palette)) {
      if (key === "k" || !col || col[0] !== "#") { out[key] = col; continue; }
      if (state === "flash") out[key] = "#ffffff";
      else if (state === "slow") out[key] = mix(col, "#6fc8ff", 0.5);
      else if (state === "stop") out[key] = gray(col);
      else if (state === "rage") out[key] = mix(col, "#ff2a2a", 0.4);
      else if (state === "shock") out[key] = mix(col, "#fff36a", 0.6);
      else if (state === "hurt") out[key] = mix(col, "#ff2a2a", 0.5);
      else out[key] = col;
    }
    return out;
  }
  function tintRects(list, state) {
    if (!state) return list;
    return list.map(([x, y, w, h, col]) => [x, y, w, h, col === "k" ? "k" : tintPalette({ c: col }, state).c]);
  }

  // ---------- assets 폴더의 PNG (있으면 코드 그림 대신 사용) ----------

  const images = {};
  function loadImages(keys, base) {
    for (const key of keys) {
      const img = new Image();
      img.onload = () => (images[key] = img);
      img.onerror = () => {}; // 파일이 없으면 코드 그림을 쓴다
      img.src = base + key + ".png";
    }
  }

  // PNG를 발밑(feetY) 기준으로 그리기
  function drawImageAt(g, img, x, feetY, size) {
    const h = size;
    const w = (img.width / img.height) * h;
    g.drawImage(img, Math.round(x - w / 2), Math.round(feetY - h), Math.round(w), Math.round(h));
  }

  // =============================================
  // 배경: 장마다 색과 장식이 다르다 (길 모양, 배치 칸, 입구 동굴은 같음. 출구 성은 drawCastle로 따로)
  // 12 x 12 "큰 픽셀"로 한 칸을 그린 뒤 4배로 확대 (처음에 4장 모두 한 번만 그려 둠)
  // =============================================

  const AP = 12; // 한 칸의 큰 픽셀 수
  const backgroundCache = {}; // 장 번호 → 완성된 배경 Canvas
  const lavaSpots = {};       // 장 번호 → 용암 웅덩이 [큰 픽셀 x, y, 반지름] (밝아졌다 어두워졌다)
  const campfires = {};       // 장 번호 → 모닥불 [큰 픽셀 x, y] (불꽃·연기는 매 프레임 draw.js에서)

  // 장 번호의 배경 (처음 부를 때 4장 모두 만들어 둔다)
  function getBackground(T, cols, rows, pathTiles, chapter = 1) {
    if (!backgroundCache[chapter]) {
      for (const ch of CHAPTERS) {
        if (!backgroundCache[ch.id]) backgroundCache[ch.id] = buildBackground(T, cols, rows, pathTiles, ch);
      }
    }
    return backgroundCache[chapter] || backgroundCache[CHAPTERS[0].id];
  }

  function getLavaSpots(chapter) {
    return lavaSpots[chapter] || [];
  }

  function getCampfire(chapter) {
    return campfires[chapter] || null;
  }

  function buildBackground(T, cols, rows, pathTiles, ch) {
    const W = cols * AP;
    const H = rows * AP;
    const { c: art, g } = makeCanvas(W, H);
    const rand = seededRandom(20261124 + ch.id * 7919);
    const bg = ch.bg;
    const isPath = (c, r) => pathTiles.has(c + "," + r);
    const slotSet = new Set(BALANCE.map.slots.map((s) => s.col + "," + s.row));
    const exitRow = BALANCE.map.path[BALANCE.map.path.length - 1].row;
    const entryRow = BALANCE.map.path[0].row;
    // 성과 동굴이 차지하는 칸 (장식을 놓지 않음). 성은 배경이 아니라 매 프레임 따로 그림 (drawCastle)
    const reserved = (c, r) => (c >= cols - 2 && (r === exitRow || r === exitRow - 1)) || (c === 0 && Math.abs(r - entryRow) <= 1);
    lavaSpots[ch.id] = [];

    // 바탕 + 점
    g.fillStyle = bg.base;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < W * H * 0.18; i++) {
      g.fillStyle = rand() < 0.5 ? bg.dot1 : bg.dot2;
      g.fillRect(Math.floor(rand() * W), Math.floor(rand() * H), 1, 1);
    }
    // 1장: 풀잎 (2픽셀 세로)
    if (ch.id === 1) {
      for (let i = 0; i < W * H * 0.01; i++) {
        const x = Math.floor(rand() * W);
        const y = Math.floor(rand() * H);
        g.fillStyle = "#447c32";
        g.fillRect(x, y, 1, 2);
        g.fillStyle = "#6b8a3a";
        g.fillRect(x + 1, y + 1, 1, 1);
      }
    }
    const pathEdgePixels = []; // 1장: 길 테두리 풀 덩이 후보

    // 길 (바탕과 닿는 쪽은 진한 테두리)
    for (const key of pathTiles) {
      const [c, r] = key.split(",").map(Number);
      if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
      const x0 = c * AP;
      const y0 = r * AP;
      g.fillStyle = bg.path;
      g.fillRect(x0, y0, AP, AP);
      for (let i = 0; i < 14; i++) {
        g.fillStyle = rand() < 0.6 ? bg.pathDot1 : bg.pathDot2;
        g.fillRect(x0 + Math.floor(rand() * AP), y0 + Math.floor(rand() * AP), rand() < 0.3 ? 2 : 1, 1);
      }
      g.fillStyle = bg.pathEdge;
      const edges = [];
      if (!isPath(c, r - 1)) edges.push([x0, y0, AP, 1]);
      if (!isPath(c, r + 1)) edges.push([x0, y0 + AP - 1, AP, 1]);
      if (!isPath(c - 1, r)) edges.push([x0, y0, 1, AP]);
      if (!isPath(c + 1, r)) edges.push([x0 + AP - 1, y0, 1, AP]);
      for (const e of edges) g.fillRect(...e);
      // 안쪽 모서리 점
      if (!isPath(c - 1, r - 1)) g.fillRect(x0, y0, 1, 1);
      if (!isPath(c + 1, r - 1)) g.fillRect(x0 + AP - 1, y0, 1, 1);
      if (!isPath(c - 1, r + 1)) g.fillRect(x0, y0 + AP - 1, 1, 1);
      if (!isPath(c + 1, r + 1)) g.fillRect(x0 + AP - 1, y0 + AP - 1, 1, 1);
      // 길 위 작은 자갈
      if (rand() < 0.5) {
        const sx = x0 + 2 + Math.floor(rand() * (AP - 5));
        const sy = y0 + 2 + Math.floor(rand() * (AP - 5));
        g.fillStyle = bg.pathDot2;
        g.fillRect(sx, sy, 2, 1);
        g.fillStyle = bg.pathDot1;
        g.fillRect(sx, sy + 1, 2, 1);
      }
      // 2장: 길 테두리에 흰 눈 / 4장: 길 테두리에 용암 금
      for (const [ex, ey, ew, eh] of edges) {
        const horizontal = ew > eh;
        for (let i = 0; i < AP; i++) {
          const px = horizontal ? ex + i : ex;
          const py = horizontal ? ey : ey + i;
          if (ch.id === 1 && i % 4 === 2) pathEdgePixels.push([px, py]);
          if (ch.id === 2 && rand() < 0.55) {
            g.fillStyle = "#ffffff";
            g.fillRect(px, py, 1, 1);
          } else if (ch.id === 4 && rand() < 0.18) {
            g.fillStyle = rand() < 0.6 ? "#ff8c2a" : "#ffe066";
            g.fillRect(px, py, 1, 1);
          }
        }
      }
    }

    // 바탕 칸: 장마다 다른 장식 (길, 배치 칸, 동굴, 성 칸은 피함, 장식은 칸 안에만 그림)
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (isPath(c, r) || slotSet.has(c + "," + r) || reserved(c, r)) continue;
        decorateTile(g, ch, c * AP, r * AP, rand);
      }
    }

    // 1장: 숲 장식 (그늘, 독버섯, 큰 나무, 수풀, 바위, 야영지, 풀 덩이)
    if (ch.id === 1) decorateForest(g, ch, W, H, rand, isPath, slotSet, reserved, pathEdgePixels);

    // 배치 칸: 나무 테두리 + 밝은 돌판
    for (const s of BALANCE.map.slots) drawSlotPad(g, s.col * AP, s.row * AP, bg.dot1);

    drawCave(g, 0, entryRow * AP, bg.pathEdge);

    // 4배 확대해서 최종 배경으로
    const { c: canvas, g: big } = makeCanvas(cols * T, rows * T);
    big.drawImage(art, 0, 0, cols * T, rows * T);
    if (ch.id === 1) forestOverlay(big, T, cols, rows, pathTiles, rand);
    return canvas;
  }

  // 작은 점들 (꽃, 눈송이, 불씨 자국 등)
  function drawSpecks(g, ch, x0, y0, rand, n) {
    for (let i = 0; i < n; i++) {
      const fx = x0 + 2 + Math.floor(rand() * (AP - 4));
      const fy = y0 + 2 + Math.floor(rand() * (AP - 4));
      const col = ch.bg.specks[Math.floor(rand() * ch.bg.specks.length)];
      g.fillStyle = col;
      g.fillRect(fx, fy, 1, 1);
    }
  }

  // 장식 격자들 (글자 하나 = 큰 픽셀 하나)
  const PINE = ["....k....", "...kWk...", "..kWWWk..", "..kPPPk..", ".kWWWWWk.", ".kPPpPPk.", "kWWWWWWWk", "kPPPpPPPk", "kkkkkkkkk", "....T....", "....T...."];
  const TOMB = ["..kkk..", ".kSSSk.", "kSSkSSk", "kSkkkSk", "kSSkSSk", "kSSkSSk", "kSSSSSk", "kkkkkkk"];
  const CROSS = ["..kkk..", "..kSk..", "kkkSkkk", "kSSSSSk", "kkkSkkk", "..kSk..", "..kSk..", ".kkkkk."];
  const DEAD_TREE = ["k...k..k.", ".k..k.k..", "..k.kk...", "k..kk..kk", ".kkkk.k..", "...kkk...", "...kk....", "...kk....", "..kkkk..."];

  function decorateTile(g, ch, x0, y0, rand) {
    const roll = rand();
    const ox = (w) => x0 + Math.floor(rand() * (AP - w + 1)); // 칸 안에서 가로 위치
    const oy = (h) => y0 + Math.floor(rand() * (AP - h + 1));
    const shadow = (x, y, w) => { g.fillStyle = "rgba(42, 29, 46, 0.18)"; g.fillRect(x, y, w, 1); };

    if (ch.id === 1) {
      // 큰 장식은 decorateForest에서 (여기는 풀잎·낙엽 점만)
      drawSpecks(g, ch, x0, y0, rand, roll < 0.3 ? 1 + Math.floor(rand() * 2) : 0);
    } else if (ch.id === 2) {
      if (roll < 0.1) {
        const x = ox(9), y = y0 + 1;
        shadow(x + 2, y + 11, 5);
        drawGrid(g, PINE, { k: "#1e3a2e", W: "#ffffff", P: "#2f6b4a", p: "#3f8a5e", T: "#6b4a2b" }, x, y, 1);
        return;
      }
      if (roll < 0.17) {
        const cx = x0 + 4 + Math.floor(rand() * 4), cy = y0 + 5 + Math.floor(rand() * 3);
        const rr = 2 + Math.floor(rand() * 2);
        pixelDisc(g, cx, cy, rr + 1, "#5a8fb8");
        pixelDisc(g, cx, cy, rr, "#9fd8ff");
        pixelDisc(g, cx - 1, cy - 1, Math.max(1, rr - 1), "#e0f6ff");
        g.fillStyle = "#ffffff";
        g.fillRect(cx - 1, cy - rr, 1, 1);
        return;
      }
      drawSpecks(g, ch, x0, y0, rand, rand() < 0.5 ? 1 + Math.floor(rand() * 2) : 0);
    } else if (ch.id === 3) {
      if (roll < 0.09) {
        const x = ox(7), y = oy(9);
        shadow(x, y + 8, 7);
        drawGrid(g, rand() < 0.5 ? TOMB : CROSS, { k: "#3a2f45", S: "#a8a2b8" }, x, y, 1);
        return;
      }
      if (roll < 0.14) {
        drawGrid(g, DEAD_TREE, { k: "#3a2a35" }, ox(9), y0 + 2, 1);
        return;
      }
      if (roll < 0.22) {
        // 보라 버섯 1~3개
        const n = 1 + Math.floor(rand() * 3);
        for (let i = 0; i < n; i++) {
          const x = x0 + 2 + Math.floor(rand() * (AP - 5));
          const y = y0 + 3 + Math.floor(rand() * (AP - 6));
          g.fillStyle = "#e8dcc8";
          g.fillRect(x + 1, y + 2, 1, 2);
          g.fillStyle = "#9a5bd0";
          g.fillRect(x, y, 3, 2);
          g.fillStyle = "#d9b8ff";
          g.fillRect(x + 1, y, 1, 1);
        }
        return;
      }
      drawSpecks(g, ch, x0, y0, rand, rand() < 0.4 ? 1 : 0);
    } else {
      if (roll < 0.09) {
        // 용암 웅덩이 (밝기는 매 프레임 바뀜: getLavaSpots)
        const rr = 2 + Math.floor(rand() * 2);
        const cx = x0 + rr + 1 + Math.floor(rand() * (AP - rr * 2 - 2));
        const cy = y0 + rr + 1 + Math.floor(rand() * (AP - rr * 2 - 2));
        pixelDisc(g, cx, cy, rr + 1, "#3a1a14");
        pixelDisc(g, cx, cy, rr, "#ff8c2a");
        pixelDisc(g, cx, cy, Math.max(0, rr - 1), "#ffe066");
        lavaSpots[ch.id].push([cx, cy, rr]);
        return;
      }
      if (roll < 0.18) {
        const cx = x0 + 4 + Math.floor(rand() * 4), cy = y0 + 5 + Math.floor(rand() * 3);
        const rr = 2 + Math.floor(rand() * 2);
        pixelDisc(g, cx, cy, rr + 1, INK);
        pixelDisc(g, cx, cy, rr, "#2a1a1a");
        pixelDisc(g, cx - 1, cy - 1, Math.max(1, rr - 2), "#4a3434");
        return;
      }
      drawSpecks(g, ch, x0, y0, rand, rand() < 0.45 ? 1 : 0);
    }
  }

  // ---------- 1장 고블린의 숲 ----------
  const FOREST = { trunk: "#3a2414", trunkIn: "#5a3a1a", leafEdge: "#1f3d1f", leaf: "#2f5a2a", leafLit: "#3f7a34" };

  // 큰 나무: 잎 덩이 가운데 (cx, cy), 반지름 r (큰 픽셀). 줄기는 잎 아래로 4칸
  function drawBigTree(g, cx, cy, r) {
    const F = FOREST;
    g.fillStyle = "rgba(20, 40, 20, 0.3)"; // 발밑 그림자
    g.fillRect(cx - 4, cy + r + 4, 9, 1);
    g.fillStyle = F.trunk;
    g.fillRect(cx - 2, cy, 5, r + 5);
    g.fillRect(cx - 3, cy + r + 4, 7, 1);
    g.fillStyle = F.trunkIn;
    g.fillRect(cx - 1, cy, 2, r + 4);
    // 잎 덩이: 원 3개를 겹쳐 울퉁불퉁하게
    const h = Math.max(2, Math.floor(r / 2));
    const lumps = [[cx, cy - 1, r], [cx - h, cy + 1, r - 2], [cx + h, cy + 1, r - 2]];
    for (const [x, y, rr] of lumps) pixelDisc(g, x, y, rr + 1, F.leafEdge);
    for (const [x, y, rr] of lumps) pixelDisc(g, x, y, rr, F.leaf);
    // 밝은 잎: 왼쪽 위 계단 모서리 (밝은 원 위에 어두운 원을 오른쪽 아래로 비켜 덮음)
    pixelDisc(g, cx - 1, cy - 2, r - 1, F.leafLit);
    pixelDisc(g, cx + 1, cy - 1, r - 1, F.leaf);
    pixelDisc(g, cx - h - 1, cy, r - 3, F.leafLit);
    pixelDisc(g, cx - h, cy + 1, r - 3, F.leaf);
  }

  // 이끼 낀 바위
  function drawMossRock(g, cx, cy, r) {
    pixelDisc(g, cx, cy, r + 1, "#2a2a24");
    pixelDisc(g, cx, cy, r, "#3a3a34");
    pixelDisc(g, cx - 1, cy - 1, Math.max(1, r - 1), "#6a6a60");
    pixelDisc(g, cx + 1, cy + 1, Math.max(1, r - 1), "#3a3a34");
    g.fillStyle = FOREST.leafLit; // 이끼
    g.fillRect(cx - r + 1, cy - r, r, 1);
    g.fillRect(cx - r, cy - r + 1, 2, 1);
    g.fillStyle = FOREST.leaf;
    g.fillRect(cx, cy - r, 2, 1);
  }

  // 빨간 독버섯 (x, y: 갓 왼쪽 위)
  function drawToadstool(g, x, y) {
    g.fillStyle = "#e8e0cc";
    g.fillRect(x + 1, y + 2, 2, 2);
    g.fillStyle = "#8a1f1f";
    g.fillRect(x, y + 2, 4, 1);
    g.fillStyle = "#d63a3a";
    g.fillRect(x + 1, y, 2, 1);
    g.fillRect(x, y + 1, 4, 1);
    g.fillStyle = "#ffffff";
    g.fillRect(x + 1, y + 1, 1, 1);
    g.fillRect(x + 2, y, 1, 1);
  }

  // 고블린 야영지 (x, y: 영역 왼쪽 위, 36 x 34 큰 픽셀). 모닥불 위치를 돌려줌
  function drawGoblinCamp(g, x, y) {
    // 천막 (뾰족한 삼각형): 왼쪽 밝은 천, 오른쪽 어두운 천, 가운데 입구
    const tx = x + 25, ty = y + 4, th = 14;
    for (let i = 0; i <= th; i++) {
      const half = Math.floor(i * 0.6);
      g.fillStyle = "#3a2414";
      g.fillRect(tx - half - 1, ty + i, half * 2 + 3, 1);
      if (i > 0 && i < th) {
        g.fillStyle = "#a8743a";
        g.fillRect(tx - half, ty + i, half, 1);
        g.fillStyle = "#8a5a2b";
        g.fillRect(tx, ty + i, half + 1, 1);
      }
    }
    g.fillStyle = "#3a2414"; // 천막 기둥 끝
    g.fillRect(tx, ty - 2, 1, 2);
    for (let i = 0; i < 6; i++) { // 입구
      const half = Math.floor(i * 0.5);
      g.fillStyle = "#2a1810";
      g.fillRect(tx - half, ty + th - 6 + i, half * 2 + 1, 1);
    }
    // 해골 토템: 막대 + 해골 + 빨간 천
    const kx = x + 3, ky = y + 3;
    g.fillStyle = "#3a2414";
    g.fillRect(kx + 1, ky + 3, 2, 13);
    g.fillStyle = "#5a3a1a";
    g.fillRect(kx + 1, ky + 3, 1, 13);
    g.fillStyle = "#2a1d2e";
    g.fillRect(kx - 1, ky - 1, 6, 5);
    g.fillStyle = "#e8e0cc";
    g.fillRect(kx, ky, 4, 3);
    g.fillRect(kx + 1, ky + 3, 2, 1);
    g.fillStyle = "#2a1810";
    g.fillRect(kx, ky + 1, 1, 1);
    g.fillRect(kx + 3, ky + 1, 1, 1);
    g.fillStyle = "#d63a3a";
    g.fillRect(kx + 3, ky + 5, 2, 3);
    g.fillRect(kx + 4, ky + 8, 1, 1);
    // 모닥불 자리: 돌 고리 + 장작 (불꽃은 매 프레임)
    const fx = x + 11, fy = y + 21;
    const stones = [[-3, 0], [3, 0], [-2, 2], [2, 2], [0, 3], [-2, -2], [2, -2]];
    for (const [dx, dy] of stones) {
      g.fillStyle = "#3a3a34";
      g.fillRect(fx + dx - 1, fy + dy, 2, 1);
      g.fillStyle = "#6a6a60";
      g.fillRect(fx + dx - 1, fy + dy - 1, 2, 1);
    }
    g.fillStyle = "#3a2414";
    g.fillRect(fx - 2, fy + 1, 5, 1);
    g.fillStyle = "#5a3a1a";
    g.fillRect(fx - 1, fy, 3, 1);
    // 끝이 뾰족한 나무 울타리 6개 + 가로대
    const ry = y + 27;
    g.fillStyle = "#3a2414";
    g.fillRect(x + 4, ry + 3, 31, 1);
    for (let i = 0; i < 6; i++) {
      const sx = x + 4 + i * 6;
      g.fillStyle = "#3a2414";
      g.fillRect(sx, ry, 2, 7);
      g.fillRect(sx, ry - 1, 1, 1);
      g.fillStyle = "#5a3a1a";
      g.fillRect(sx + 1, ry + 1, 1, 5);
    }
    return [fx, fy];
  }

  function decorateForest(g, ch, W, H, rand, isPath, slotSet, reserved, pathEdgePixels) {
    const blocked = (c, r, useReserved) => isPath(c, r) || slotSet.has(c + "," + r) || (useReserved && reserved(c, r));
    // 사각형(큰 픽셀)이 길·배치 칸에 닿지 않는지 (맵 밖은 비어 있다고 봄)
    const free = (x, y, w, h, useReserved = true) => {
      for (let r = Math.floor(Math.max(0, y) / AP); r <= Math.floor(Math.min(H - 1, y + h - 1) / AP); r++) {
        for (let c = Math.floor(Math.max(0, x) / AP); c <= Math.floor(Math.min(W - 1, x + w - 1) / AP); c++) {
          if (blocked(c, r, useReserved)) return false;
        }
      }
      return true;
    };
    const treeFree = (cx, cy, r, useReserved = true) => free(cx - r - 3, cy - r - 2, r * 2 + 7, r * 2 + 8, useReserved);
    const camp = { x: 180, y: 24, w: 36, h: 36 };
    const inCamp = (x, y) => x > camp.x - 4 && y > camp.y - 4 && y < camp.y + camp.h;

    // 나무 그늘 10~14개
    let n = 0;
    for (let tries = 0; n < 12 && tries < 200; tries++) {
      const w = 6 + Math.floor(rand() * 7), h = 3 + Math.floor(rand() * 3);
      const x = Math.floor(rand() * (W - w)), y = 14 + Math.floor(rand() * (H - h - 20));
      if (!free(x, y, w, h) || inCamp(x, y)) continue;
      g.fillStyle = "rgba(20, 40, 20, 0.18)";
      g.fillRect(x, y, w, h);
      g.fillRect(x + 1, y - 1, w - 2, 1);
      n++;
    }
    // 빨간 독버섯 5개
    n = 0;
    for (let tries = 0; n < 5 && tries < 200; tries++) {
      const x = Math.floor(rand() * (W - 6)), y = 20 + Math.floor(rand() * (H - 32));
      if (!free(x - 1, y - 1, 6, 6) || inCamp(x, y)) continue;
      drawToadstool(g, x, y);
      n++;
    }
    // 길 테두리 풀 덩이
    for (let i = 0; i < 8 && pathEdgePixels.length; i++) {
      const [px, py] = pathEdgePixels[Math.floor(rand() * pathEdgePixels.length)];
      g.fillStyle = FOREST.leaf;
      g.fillRect(px - 1, py, 3, 1);
      g.fillRect(px, py - 1, 1, 1);
      g.fillStyle = FOREST.leafEdge;
      g.fillRect(px - 1, py + 1, 3, 1);
    }

    // 고블린 야영지 (오른쪽 위 빈 자리)
    if (free(camp.x, camp.y, camp.w, camp.h)) campfires[ch.id] = drawGoblinCamp(g, camp.x, camp.y);

    // 빈 곳의 큰 나무와 이끼 바위
    for (const [cx, cy, r] of [[12, 95, 7], [120, 99, 8], [10, 57, 7], [70, 34, 6]]) {
      if (treeFree(cx, cy, r)) drawBigTree(g, cx, cy, r);
    }
    for (const [cx, cy, r] of [[128, 58, 3], [198, 76, 3], [32, 110, 2], [100, 112, 2]]) {
      if (free(cx - r - 1, cy - r - 1, r * 2 + 3, r * 2 + 3)) drawMossRock(g, cx, cy, r);
    }

    // 아래쪽 가장자리 수풀 (4 큰 픽셀 = 16px 단위)
    for (let x = 0; x < W; x += 4) {
      if (!free(x, H - 6, 4, 6)) continue;
      const h = 3 + Math.floor(rand() * 3);
      g.fillStyle = FOREST.leafEdge;
      g.fillRect(x, H - h, 4, h);
      g.fillRect(x + 1, H - h - 1, 2, 1);
      g.fillStyle = FOREST.leaf;
      g.fillRect(x + 1, H - h, 2, 1);
    }

    // 위쪽 가장자리 큰 나무 두 줄 (뒷줄은 화면 밖으로 잘림, 앞줄은 비켜서 겹침)
    for (let x = 4; x < W + 8; x += 10 + Math.floor(rand() * 3)) {
      const r = 7 + Math.floor(rand() * 2);
      const cy = -3 + Math.floor(rand() * 2);
      if (treeFree(x, cy, r, false)) drawBigTree(g, x, cy, r);
    }
    for (let x = 9; x < W + 4; x += 11 + Math.floor(rand() * 3)) {
      const r = 6 + Math.floor(rand() * 2);
      const cy = 7 + Math.floor(rand() * 2);
      if (treeFree(x, cy, r)) drawBigTree(g, x, cy, r);
      else if (treeFree(x, 1, 5)) drawBigTree(g, x, 1, 5);
    }
  }

  // 4배 확대한 뒤 그리는 것 (실제 픽셀 단위): 길 위 발자국, 맨 위 어두운 그늘
  function forestOverlay(g, T, cols, rows, pathTiles, rand) {
    const inside = [...pathTiles].map((k) => k.split(",").map(Number)).filter(([c, r]) => c >= 1 && c < cols - 2 && r >= 0 && r < rows);
    const count = 10 + Math.floor(rand() * 5);
    g.fillStyle = "#5a4024";
    for (let i = 0; i < count && inside.length; i++) {
      const [c, r] = inside[Math.floor(rand() * inside.length)];
      const x = c * T + 10 + Math.floor(rand() * (T - 24));
      const y = r * T + 10 + Math.floor(rand() * (T - 22));
      g.fillRect(x, y, 6, 4);
      g.fillRect(x + (rand() < 0.5 ? -3 : 7), y - 2, 2, 2);
    }
    const grad = g.createLinearGradient(0, 0, 0, 90);
    grad.addColorStop(0, "rgba(10, 25, 10, 0.35)");
    grad.addColorStop(1, "rgba(10, 25, 10, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, cols * T, 90);
  }

  // 배치 칸 받침 (12 x 12 칸 안에 10 x 10), shadowColor: 아래 그림자 색 (장마다 다름)
  function drawSlotPad(g, x, y, shadowColor) {
    g.fillStyle = shadowColor; // 아래 그림자
    g.fillRect(x + 2, y + 11, 9, 1);
    g.fillStyle = "#8a6f45";
    g.fillRect(x + 2, y + 1, 8, 10);
    g.fillRect(x + 1, y + 2, 10, 8);
    g.fillStyle = "#c7b38a";
    g.fillRect(x + 2, y + 2, 8, 8);
    g.fillStyle = "#ddd0ac"; // 위쪽 밝은 줄
    g.fillRect(x + 2, y + 2, 8, 1);
    g.fillStyle = "#a8956c"; // 돌판 금
    g.fillRect(x + 2, y + 6, 3, 1);
    g.fillRect(x + 7, y + 5, 3, 1);
    g.fillRect(x + 6, y + 8, 2, 1);
  }

  // 입구 동굴: 바위 언덕 + 어두운 구멍 (왼쪽 끝), edgeColor: 길 테두리 색
  function drawCave(g, x, rowY, edgeColor) {
    const cy = rowY + 6;
    const rocks = [[3, cy - 9, 5], [8, cy - 8, 3], [2, cy + 9, 5], [8, cy + 8, 3], [-1, cy, 7]];
    for (const [rx, ry, rr] of rocks) {
      pixelDisc(g, x + rx, ry, rr + 1, INK);
      pixelDisc(g, x + rx, ry, rr, "#9a9488");
      pixelDisc(g, x + rx - 1, ry - 1, Math.max(1, rr - 2), "#bdb6a8");
    }
    // 동굴 입구 (아치)
    g.fillStyle = INK;
    g.fillRect(x, cy - 5, 5, 11);
    g.fillRect(x + 5, cy - 4, 1, 9);
    g.fillRect(x + 6, cy - 2, 1, 6);
    g.fillStyle = "#1a1020";
    g.fillRect(x, cy - 4, 4, 9);
    // 길이 동굴로 이어지게
    g.fillStyle = edgeColor;
    g.fillRect(x, cy + 5, 7, 1);
  }

  // 매 프레임: 동굴 속 눈 깜빡임
  function drawMapAnim(g, T, cols, now) {
    const s = T / AP;
    const entryRow = BALANCE.map.path[0].row;
    // 동굴 속 빨간 눈 (가끔 깜빡임)
    if (Math.floor(now / 160) % 25 !== 0) {
      g.fillStyle = "#ff4d4d";
      const ey = (entryRow * AP + 5) * s;
      g.fillRect(1 * s, ey, s, s);
      g.fillRect(3 * s, ey, s, s);
    }
  }

  // =============================================
  // 출구의 성 (16 x 15 격자): 생명력이 줄면 금이 가고 조각이 떨어져 나감 (보이기만 함)
  // =============================================

  const CASTLE = ["..pFF........pFF", "..pFF........pFF", "..p..........p..", "k.k.k......k.k.k", "kSkSk......kSkSk", "kSSSkkkkkkkkSSSk", "kSSSkSkSkSkkSSSk", "kSwSkSsSSsSkSwSk", "kSwSkSSSSSSkSwSk", "kSSSSSSkkSSSSSSk", "kSSSSSkDDkSSSSSk", "ksSSSkDDDDkSSsSk", "kSSSSkDDDDkSSSSk", "kSSsSkDDDDkSsSSk", "kkkkkkkkkkkkkkkk"];
  const CASTLE_PAL = { k: INK, S: "#d8d0c0", s: "#b8ae9a", w: "#4a3a5a", D: "#8a5a2b", F: "#ff4d4d", p: "#6b4a2b" };
  // 균열 단계별 금 [열, 행] (단계가 올라가면 앞 단계 것도 같이 그림)
  const CASTLE_CRACKS = [[], [[2, 9], [3, 10], [3, 11], [12, 8], [13, 9]], [[6, 7], [7, 8], [1, 12], [2, 13], [14, 11], [13, 12], [13, 13]],
    [[4, 9], [4, 10], [3, 12], [9, 7], [9, 8], [10, 9], [12, 10], [12, 11], [2, 5], [2, 6], [13, 5]]];
  // 떨어져 나간 조각 [행, 열] (빈칸이 됨)
  const CASTLE_GONE = [[], [], [[3, 4], [4, 3], [1, 4]], [[11, 3], [12, 4], [0, 15], [1, 14]]];
  const CASTLE_PAD = 1;
  const castleCache = {};

  // stage: 균열 0~3, frame: 깃발 펄럭임 0/1, state: "" 또는 "hurt"(빨갛게)
  function getCastleSprite(stage, frame, state) {
    const key = stage + "|" + frame + "|" + state;
    if (castleCache[key]) return castleCache[key];
    const rows = CASTLE.map((r) => r.split(""));
    for (let st = 0; st <= stage; st++) for (const [r, c] of CASTLE_GONE[st]) rows[r][c] = ".";
    // 깃발 끝이 펄럭임: 위 칸 끝을 한 칸 아래·오른쪽으로
    const flutter = [];
    if (frame === 1) {
      for (const col of [4, 15]) {
        if (rows[0][col] === "F" && rows[1][col] === "F") {
          rows[0][col] = ".";
          flutter.push(col + 1);
        }
      }
    }
    const pal = tintPalette(CASTLE_PAL, state);
    const { c, g } = makeCanvas(CASTLE[0].length + CASTLE_PAD * 2, CASTLE.length + CASTLE_PAD * 2);
    drawGrid(g, rows.map((r) => r.join("")), pal, CASTLE_PAD, CASTLE_PAD, 1);
    g.fillStyle = pal.F;
    for (const col of flutter) g.fillRect(CASTLE_PAD + col, CASTLE_PAD + 1, 1, 1);
    g.fillStyle = INK;
    for (let st = 0; st <= stage; st++) {
      for (const [col, row] of CASTLE_CRACKS[st]) if (rows[row][col] !== ".") g.fillRect(CASTLE_PAD + col, CASTLE_PAD + row, 1, 1);
    }
    castleCache[key] = c;
    return c;
  }

  // 성 그리기: 격자 왼쪽 x, 격자 아래 끝 bottomY, 한 칸 크기 s
  function drawCastle(g, x, bottomY, s, stage, frame, state = "") {
    const sprite = getCastleSprite(stage, frame, state);
    const top = bottomY - CASTLE.length * s;
    g.drawImage(sprite, Math.round(x - CASTLE_PAD * s), Math.round(top - CASTLE_PAD * s), sprite.width * s, sprite.height * s);
  }

  // 배치 칸 강조 테두리 (마우스 올림 / 드래그 결과 색)
  function drawSlotHighlight(g, x, y, size, color) {
    const s = 4;
    g.fillStyle = color;
    g.fillRect(x + s, y, size - s * 2, s);
    g.fillRect(x + s, y + size - s, size - s * 2, s);
    g.fillRect(x, y + s, s, size - s * 2);
    g.fillRect(x + size - s, y + s, s, size - s * 2);
  }

  // =============================================
  // 유닛: 12 x 14 사람 격자 + 종류/등급별 색과 장식
  // H 머리(모자), F 얼굴, E 눈, B 몸, L 다리
  // =============================================

  const HUM = ["...kkkkkk...", "..kHHHHHHk..", ".kHHHHHHHHk.", ".kHHHHHHHHk.", ".kHFFFFFFHk.", ".kFFEFFEFFk.", ".kFFFFFFFFk.", "..kFFFFFFk..", "..kkBBBBkk..", ".kBBBBBBBBk.", ".kBBBBBBBBk.", "..kBBBBBBk..", "..kLLkkLLk..", "..kkk..kkk.."];
  const SKIN = "#f6cfa6";

  // 등급별 모습: base(일반) → rare(색만 화려하게) → epic(장식 추가) → legendary(다른 모습)
  // back: 몸 뒤에 그리는 사각형, front: 몸 앞에 그리는 사각형 [x, y, 폭, 높이, 색]
  const UNIT_LOOKS = {
    archer: {
      common: { H: "#3f9e4d", B: "#5cb85c", L: "#6b4a2b", front: [[12, 5, 1, 8, "#8b5a2b"], [11, 6, 1, 6, "#f5f5f5"], [11, 4, 1, 1, "#8b5a2b"], [11, 13, 1, 1, "#8b5a2b"]] },
      rare: { H: "#2fbf52", B: "#4fd96a", L: "#7a5230", front: [[2, 10, 8, 1, "#ffd23f"]] },
      epic: { back: [[-1, 8, 2, 5, "#2f7a3a"], [11, 8, 2, 5, "#2f7a3a"]], front: [[9, -1, 1, 2, "#ff4d4d"], [10, -2, 1, 2, "#ff4d4d"], [10, 0, 1, 1, "#ffb3a8"]] },
      legendary: { H: "#f2f2f2", F: SKIN, E: "#2bb5a0", B: "#2bb5a0", L: "#1e6a5e", back: [[-2, 7, 3, 7, "#bff5ee"], [11, 7, 3, 7, "#bff5ee"]],
        front: [[2, 3, 8, 1, "#ffd23f"], [5, 2, 2, 1, "#ffd23f"], [13, 2, 1, 12, "#ffd23f"], [12, 1, 1, 2, "#ffd23f"], [12, 13, 1, 2, "#ffd23f"], [11, 3, 1, 10, "#e0fff8"], [3, 9, 6, 1, "#ffd23f"]] },
    },
    knight: {
      common: { H: "#b8c4d0", B: "#8fa3b8", L: "#555566", front: [[12, 3, 1, 7, "#eef3f8"], [11, 9, 3, 1, "#c9a227"], [12, 10, 1, 2, "#6b4a2b"], [-1, 8, 3, 4, "#c9a227"], [0, 9, 1, 2, "#e05050"], [2, 4, 8, 1, "#8a96a8"]] },
      rare: { H: "#d0dceb", B: "#4f8ae0", L: "#4a5a7a", front: [[-1, 8, 3, 4, "#4aa3ff"], [0, 9, 1, 2, "#ffffff"]] },
      epic: { back: [[-1, 7, 2, 6, "#c0392b"], [11, 7, 2, 6, "#c0392b"]], front: [[5, -2, 2, 2, "#ff4d4d"], [6, -3, 2, 1, "#ff4d4d"], [4, -1, 1, 1, "#ff4d4d"]] },
      legendary: { H: "#ffe9a0", B: "#f4f4f4", L: "#c9a227", back: [[-3, 6, 3, 3, "#ffffff"], [12, 6, 3, 3, "#ffffff"], [-2, 9, 2, 2, "#ffffff"], [12, 9, 2, 2, "#ffffff"]],
        front: [[2, 4, 8, 1, "#c9a227"], [5, 9, 2, 3, "#ffd23f"], [4, 10, 4, 1, "#ffd23f"], [12, -1, 2, 10, "#fffbe0"], [12, -1, 1, 10, "#ffffff"], [11, 9, 4, 1, "#ffd23f"], [12, 10, 2, 2, "#8b5a2b"], [4, -1, 4, 1, "#ffd23f"], [3, 0, 1, 1, "#ffd23f"], [8, 0, 1, 1, "#ffd23f"]] },
    },
    buffer: {
      common: { H: "#f4d35e", B: "#e88bb5", L: "#7a4a6a", front: [[12, 2, 1, 11, "#8b5a2b"], [11, 0, 3, 3, "#ffd84a"], [12, 1, 1, 1, "#ffffff"]] },
      rare: { H: "#ffe066", B: "#ff6fb5", L: "#8a3a6a", front: [[11, 0, 3, 3, "#7dff9a"], [12, 1, 1, 1, "#ffffff"], [5, 9, 2, 2, "#ffffff"]] },
      epic: { back: [[-1, 8, 2, 5, "#ffd6f0"], [11, 8, 2, 5, "#ffd6f0"]], front: [[2, 0, 1, 1, "#ff9ac1"], [5, -1, 2, 1, "#ffffff"], [9, 0, 1, 1, "#ff9ac1"], [3, 0, 2, 1, "#5cb85c"], [7, 0, 2, 1, "#5cb85c"]] },
      legendary: { H: "#ffffff", B: "#7a5cff", L: "#4a3a9a", back: [[-1, 9, 2, 5, "#5a3fd0"], [11, 9, 2, 5, "#5a3fd0"]],
        front: [[3, 7, 6, 3, "#ffffff"], [4, 10, 4, 1, "#ffffff"], [12, -2, 1, 16, "#c9a227"], [11, -4, 3, 3, "#9fffe0"], [12, -3, 1, 1, "#ffffff"], [2, 1, 8, 1, "#ffd23f"]] },
    },
    lightning: {
      common: { H: "#5a4fcf", B: "#6d5ce8", L: "#3a2f8f", back: [[4, -2, 4, 2, "k"], [5, -3, 2, 1, "k"]], front: [[5, -2, 2, 2, "#5a4fcf"], [12, 3, 1, 10, "#6b4a2b"], [11, 1, 3, 3, "#ffe066"]] },
      rare: { H: "#4a6cff", B: "#5a8cff", L: "#2f4fbf", front: [[5, -2, 2, 2, "#4a6cff"], [11, 1, 3, 3, "#fff36a"], [12, 2, 1, 1, "#ffffff"]] },
      epic: { back: [[-1, 8, 2, 5, "#2c2c74"], [11, 8, 2, 5, "#2c2c74"]], front: [[3, 2, 1, 1, "#ffe066"], [8, 1, 1, 1, "#ffe066"], [6, -3, 1, 1, "#ffe066"]] },
      legendary: { H: "#ffe066", E: "#4aa3ff", B: "#2a2a5a", L: "#1a1a3a", back: [[1, -2, 1, 3, "#ffe066"], [4, -3, 1, 4, "#ffe066"], [7, -3, 1, 4, "#ffe066"], [10, -2, 1, 3, "#ffe066"], [-1, 8, 2, 6, "#ffe066"], [11, 8, 2, 6, "#ffe066"]],
        front: [[5, 9, 2, 1, "#ffe066"], [4, 10, 2, 1, "#ffe066"], [12, 0, 2, 3, "#fff36a"], [13, 3, 1, 2, "#fff36a"], [12, 5, 2, 2, "#fff36a"], [12, 7, 1, 6, "#c9a227"]] },
    },
    sniper: {
      common: { H: "#4a5a3a", B: "#6b7a4a", L: "#3a3a2a", front: [[7, 9, 8, 1, "#555555"], [14, 8, 1, 1, "#555555"], [7, 10, 2, 1, "#6b4a2b"]] },
      rare: { H: "#3a6a3a", B: "#5a8a4a", L: "#2a3a2a", front: [[10, 8, 2, 1, "#4aa3ff"]] },
      epic: { back: [[-1, 8, 2, 5, "#2a3a2a"], [11, 8, 2, 5, "#2a3a2a"]], front: [[1, 4, 10, 1, "#ff4d4d"], [0, 5, 1, 2, "#ff4d4d"]] },
      legendary: { H: "#8b5a2b", E: "#ffd23f", B: "#6b4a2b", L: "#3a2a1a", back: [[-2, 7, 3, 6, "#f2e6c9"], [11, 7, 3, 6, "#f2e6c9"]],
        front: [[1, -1, 1, 3, "#f2e6c9"], [10, -1, 1, 3, "#f2e6c9"], [0, 0, 1, 2, "#c9a227"], [11, 0, 1, 2, "#c9a227"], [5, 9, 11, 1, "#c9a227"], [15, 8, 1, 1, "#c9a227"], [10, 8, 3, 1, "#ff4d4d"], [5, 10, 2, 1, "#8b5a2b"]] },
    },
    bomber: {
      common: { H: "#d9534f", B: "#c47a3a", L: "#5a3a1a", front: [[11, 9, 3, 3, "#333333"], [12, 8, 1, 1, "#888888"], [13, 7, 1, 1, "#ffb347"]] },
      rare: { H: "#ff5a3a", B: "#e08a3a", L: "#6a3a1a", front: [[3, 4, 2, 1, "#6fc3ff"], [7, 4, 2, 1, "#6fc3ff"]] },
      epic: { back: [[-1, 8, 2, 5, "#8a3a1a"], [11, 8, 2, 5, "#8a3a1a"]], front: [[2, 9, 1, 1, "#333333"], [4, 10, 1, 1, "#333333"], [6, 11, 1, 1, "#333333"], [3, -1, 6, 1, "#5d6878"], [2, 0, 1, 1, "#5d6878"], [9, 0, 1, 1, "#5d6878"]] },
      legendary: { H: "#ff7a1f", E: "#ffe066", B: "#a02020", L: "#5a1010", back: [[3, -2, 1, 3, "#ffb347"], [5, -3, 2, 4, "#ffe066"], [8, -2, 1, 3, "#ffb347"], [-1, 8, 2, 6, "#ff7a1f"], [11, 8, 2, 6, "#ff7a1f"]],
        front: [[11, 6, 4, 4, "#ff7a1f"], [12, 7, 2, 2, "#ffe066"], [12, 5, 1, 1, "#ffb347"], [2, 9, 8, 1, "#ffb347"]] },
    },
    ice: {
      common: { H: "#a8e0ff", B: "#5bb8f0", L: "#2f6f9f", front: [[12, 3, 1, 10, "#9fd8ff"], [11, 1, 3, 2, "#e0f6ff"], [12, 0, 1, 1, "#ffffff"]] },
      rare: { H: "#d6f2ff", B: "#3fa0ff", L: "#1f5f9f", front: [[5, 9, 2, 2, "#e0f6ff"]] },
      epic: { back: [[-1, 8, 2, 5, "#bfe8ff"], [11, 8, 2, 5, "#bfe8ff"]], front: [[3, 0, 1, 1, "#ffffff"], [5, -1, 2, 1, "#ffffff"], [8, 0, 1, 1, "#ffffff"]] },
      legendary: { H: "#ffffff", E: "#2f8fd8", B: "#7ad0ff", L: "#3a8fd8", back: [[0, 4, 2, 8, "#ffffff"], [10, 4, 2, 8, "#ffffff"], [-1, 10, 2, 4, "#bfe8ff"], [11, 10, 2, 4, "#bfe8ff"]],
        front: [[3, -1, 1, 2, "#9fe8ff"], [5, -2, 2, 3, "#9fe8ff"], [8, -1, 1, 2, "#9fe8ff"], [6, -2, 1, 1, "#ffffff"], [12, 2, 1, 12, "#e0f6ff"], [11, -1, 3, 3, "#9fe8ff"], [12, 0, 1, 1, "#ffffff"], [2, 11, 8, 1, "#ffffff"]] },
    },
  };

  // 신화 5종 (참고 파일의 모습)
  const MYTHIC_LOOKS = {
    askal: { H: "#c0392b", B: "#a93226", L: "#5a1a14", aura: "#ff7a3a", back: [[-3, 6, 3, 4, "#e8553a"], [12, 6, 3, 4, "#e8553a"], [-4, 7, 1, 2, "#ff9a6b"], [15, 7, 1, 2, "#ff9a6b"]], front: [[2, -2, 1, 2, "#f2e6c9"], [9, -2, 1, 2, "#f2e6c9"], [13, -1, 1, 14, "#c9a227"], [12, -2, 3, 2, "#e8eef5"], [13, -3, 1, 1, "#e8eef5"]] },
    chronoa: { H: "#2c2c54", B: "#6c5ce7", L: "#2c2c54", aura: "#b8a6ff", back: [], front: [[4, -3, 4, 2, "#2c2c54"], [5, -4, 2, 1, "#2c2c54"], [6, -5, 1, 1, "#2c2c54"], [1, -1, 10, 1, "#2c2c54"], [12, 4, 1, 9, "#c9a227"], [11, 1, 3, 3, "#fff4c2"], [12, 2, 1, 1, "#2c2c54"]] },
    leonhart: { H: "#e8eef5", B: "#2f5fa8", L: "#1e3a66", aura: "#9fe3ff", back: [], front: [[12, -3, 2, 14, "#e8f4ff"], [12, -3, 1, 14, "#ffffff"], [10, 10, 6, 1, "#c9a227"], [12, 11, 2, 2, "#6b4a2b"]] },
    seraphina: { H: "#ffd84a", B: "#ffffff", L: "#e8d7a8", aura: "#fff1a8", back: [[-3, 5, 3, 6, "#ffffff"], [12, 5, 3, 6, "#ffffff"], [-4, 6, 1, 4, "#e8eef5"], [15, 6, 1, 4, "#e8eef5"]], front: [[3, -3, 6, 1, "#ffe066"], [2, -2, 1, 1, "#ffe066"], [9, -2, 1, 1, "#ffe066"], [4, 10, 4, 1, "#ffd84a"]] },
    nox: { H: "#1e1428", F: "#3a2a4a", E: "#d9a6ff", B: "#2b1d3a", L: "#120c1a", aura: "#c77dff", back: [[-2, 8, 2, 5, "#2b1d3a"], [12, 8, 2, 5, "#2b1d3a"]], front: [[12, 7, 3, 3, "#120c1a"], [13, 8, 1, 1, "#c77dff"]] },
  };

  // 공격 자세: 몸 앞 덧그림(front)만 바꾼다
  // common: 일반 등급 front 대신, rare/epic: 그 등급 층의 front 대신 (없으면 원래 것), legendary/mythic: 전체 front 대신
  const UNIT_ATTACK = {
    archer: {
      common: [[13, 5, 1, 8, "#8b5a2b"], [12, 6, 1, 1, "#f5f5f5"], [11, 7, 1, 1, "#f5f5f5"], [10, 8, 1, 1, "#f5f5f5"], [11, 9, 1, 1, "#f5f5f5"], [12, 10, 1, 2, "#f5f5f5"], [10, 8, 6, 1, "#6b4a2b"], [15, 8, 1, 1, "#eeeeee"]],
      legendary: [[2, 3, 8, 1, "#ffd23f"], [5, 2, 2, 1, "#ffd23f"], [3, 9, 6, 1, "#ffd23f"], [14, 2, 1, 12, "#ffd23f"], [13, 1, 1, 2, "#ffd23f"], [13, 13, 1, 2, "#ffd23f"],
        [13, 3, 1, 2, "#e0fff8"], [12, 5, 1, 2, "#e0fff8"], [11, 7, 1, 2, "#e0fff8"], [12, 9, 1, 2, "#e0fff8"], [13, 11, 1, 2, "#e0fff8"], [10, 8, 7, 1, "#c9a227"], [16, 7, 1, 3, "#fff6c0"]],
    },
    knight: {
      common: [[13, 8, 7, 1, "#eef3f8"], [12, 7, 1, 3, "#c9a227"], [11, 8, 1, 1, "#6b4a2b"], [-1, 8, 3, 4, "#c9a227"], [0, 9, 1, 2, "#e05050"], [2, 4, 8, 1, "#8a96a8"]],
      legendary: [[2, 4, 8, 1, "#c9a227"], [5, 9, 2, 3, "#ffd23f"], [4, 10, 4, 1, "#ffd23f"], [4, -1, 4, 1, "#ffd23f"], [3, 0, 1, 1, "#ffd23f"], [8, 0, 1, 1, "#ffd23f"],
        [13, 7, 9, 2, "#fffbe0"], [13, 7, 9, 1, "#ffffff"], [12, 6, 1, 4, "#ffd23f"], [10, 7, 2, 2, "#8b5a2b"]],
    },
    buffer: {
      common: [[12, -1, 1, 11, "#8b5a2b"], [10, -5, 5, 5, "#fff6b0"], [11, -4, 3, 3, "#ffd84a"], [12, -3, 1, 1, "#ffffff"]],
      rare: [[11, -4, 3, 3, "#7dff9a"], [12, -3, 1, 1, "#ffffff"], [5, 9, 2, 2, "#ffffff"]],
      legendary: [[3, 7, 6, 3, "#ffffff"], [4, 10, 4, 1, "#ffffff"], [2, 1, 8, 1, "#ffd23f"], [12, -5, 1, 15, "#c9a227"], [10, -9, 5, 5, "#e0fff6"], [11, -8, 3, 3, "#9fffe0"], [12, -7, 1, 1, "#ffffff"]],
    },
    lightning: {
      common: [[5, -2, 2, 2, "#5a4fcf"], [12, 0, 1, 10, "#6b4a2b"], [10, -3, 5, 4, "#fff8a0"], [11, -2, 3, 3, "#ffe066"]],
      rare: [[5, -2, 2, 2, "#4a6cff"], [11, -2, 3, 3, "#fff36a"], [12, -1, 1, 1, "#ffffff"]],
      legendary: [[5, 9, 2, 1, "#ffe066"], [4, 10, 2, 1, "#ffe066"], [12, 3, 1, 10, "#c9a227"], [10, -4, 5, 6, "#fff8a0"], [12, -4, 2, 3, "#ffe066"], [13, -1, 1, 2, "#ffe066"], [12, 0, 1, 1, "#ffffff"]],
    },
    sniper: {
      common: [[6, 9, 8, 1, "#555555"], [13, 8, 1, 1, "#555555"], [6, 10, 2, 1, "#6b4a2b"], [14, 8, 3, 3, "#ffe066"], [17, 9, 1, 1, "#ffffff"]],
      rare: [[9, 8, 2, 1, "#4aa3ff"]],
      legendary: [[1, -1, 1, 3, "#f2e6c9"], [10, -1, 1, 3, "#f2e6c9"], [0, 0, 1, 2, "#c9a227"], [11, 0, 1, 2, "#c9a227"], [4, 9, 11, 1, "#c9a227"], [14, 8, 1, 1, "#c9a227"], [9, 8, 3, 1, "#ff4d4d"], [4, 10, 2, 1, "#8b5a2b"], [15, 8, 3, 3, "#ffe066"], [18, 9, 1, 1, "#ffffff"]],
    },
    bomber: {
      common: [[11, 3, 1, 6, SKIN], [10, 2, 3, 2, SKIN]],
      legendary: [[2, 9, 8, 1, "#ffb347"], [11, 3, 1, 6, SKIN], [10, 2, 3, 2, SKIN], [11, 0, 1, 1, "#ffb347"], [13, 1, 1, 1, "#ffe066"]],
    },
    ice: {
      common: [[12, 0, 1, 10, "#9fd8ff"], [10, -3, 5, 4, "#e0f6ff"], [11, -2, 3, 2, "#9fd8ff"], [12, -3, 1, 1, "#ffffff"]],
      legendary: [[3, -1, 1, 2, "#9fe8ff"], [5, -2, 2, 3, "#9fe8ff"], [8, -1, 1, 2, "#9fe8ff"], [6, -2, 1, 1, "#ffffff"], [2, 11, 8, 1, "#ffffff"],
        [12, -1, 1, 12, "#e0f6ff"], [10, -5, 5, 5, "#ffffff"], [11, -4, 3, 3, "#9fe8ff"], [12, -3, 1, 1, "#ffffff"]],
    },
    // 신화
    askal: { mythic: [[2, -2, 1, 2, "#f2e6c9"], [9, -2, 1, 2, "#f2e6c9"], [11, 8, 10, 1, "#c9a227"], [21, 7, 2, 3, "#e8eef5"], [23, 8, 1, 1, "#e8eef5"]] },
    chronoa: { mythic: [[4, -3, 4, 2, "#2c2c54"], [5, -4, 2, 1, "#2c2c54"], [6, -5, 1, 1, "#2c2c54"], [1, -1, 10, 1, "#2c2c54"], [12, 0, 1, 10, "#c9a227"], [10, -4, 5, 5, "#fffbe6"], [11, -3, 3, 3, "#fff4c2"], [12, -2, 1, 1, "#2c2c54"]] },
    leonhart: { mythic: [[13, 7, 10, 2, "#e8f4ff"], [13, 7, 10, 1, "#ffffff"], [12, 5, 1, 5, "#c9a227"], [10, 7, 2, 2, "#6b4a2b"]] },
    seraphina: { mythic: [[3, -3, 6, 1, "#ffe066"], [2, -2, 1, 1, "#ffe066"], [9, -2, 1, 1, "#ffe066"], [4, 10, 4, 1, "#ffd84a"], [11, 3, 1, 6, SKIN], [10, 1, 3, 2, SKIN], [9, -2, 5, 3, "#fff1a8"], [10, -1, 3, 1, "#ffffff"]] },
    nox: { mythic: [[11, 2, 1, 6, "#3a2a4a"], [10, -2, 5, 5, "#c77dff"], [11, -1, 3, 3, "#120c1a"], [12, 0, 1, 1, "#f0d0ff"]] },
  };

  // 공격 자세의 무기 끝 (사람 격자 칸 [x, y]): 화살, 마법, 폭탄이 여기서 나간다
  const UNIT_TIPS = {
    archer: [15, 8], knight: [19, 8], buffer: [12, -3], lightning: [12, -1], sniper: [17, 9], bomber: [11, 2], ice: [12, -2],
    askal: [22, 8], chronoa: [12, -2], leonhart: [21, 7], seraphina: [11, -1], nox: [12, 0],
  };
  const UNIT_TIPS_LEGENDARY = { archer: [16, 8], knight: [21, 7], buffer: [12, -7], lightning: [12, -2], sniper: [18, 9], bomber: [11, 2], ice: [12, -3] };

  function getUnitTip(type, grade) {
    const t = (grade === "legendary" && UNIT_TIPS_LEGENDARY[type]) || UNIT_TIPS[type] || [12, 6];
    return { x: t[0], y: t[1] };
  }

  // 등급 순서대로 모습을 합친다 (영웅은 희귀 + 장식, 전설은 따로). attack: 공격 자세
  function getUnitLook(type, grade, attack = false) {
    const atk = attack ? UNIT_ATTACK[type] || {} : {};
    if (grade === "mythic") {
      const base = MYTHIC_LOOKS[type];
      return base && atk.mythic ? Object.assign({}, base, { front: atk.mythic }) : base;
    }
    const set = UNIT_LOOKS[type];
    if (grade === "legendary") return atk.legendary ? Object.assign({}, set.legendary, { front: atk.legendary }) : set.legendary;
    const look = Object.assign({}, set.common);
    look.back = [...(set.common.back || [])];
    look.front = [...(atk.common || set.common.front || [])];
    const layers = grade === "rare" ? ["rare"] : grade === "epic" ? ["rare", "epic"] : [];
    for (const name of layers) {
      const layer = set[name];
      for (const k of ["H", "F", "E", "B", "L"]) if (layer[k]) look[k] = layer[k];
      look.back.push(...(layer.back || []));
      look.front.push(...(atk[name] || layer.front || []));
    }
    return look;
  }

  // 그림 → 같은 모양의 한 색 실루엣 (맞았을 때 번쩍, 둔화, 합성 연출)
  function makeSilhouette(src, color) {
    const { c, g } = makeCanvas(src.width, src.height);
    g.drawImage(src, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, src.width, src.height);
    return c;
  }
  const SKY = "#9fdfff";

  // 유닛 그림 캐시: 36 x 36 Canvas, 사람 격자는 (12, 10)에서 시작 (장식, 공격 자세 무기가 위/옆으로 나갈 자리)
  // variant: "" 기본, "atk" 공격 자세, "white" 흰 실루엣
  const UNIT_BOX = 36;
  const UNIT_OX = 12;
  const UNIT_OY = 10;
  const unitCache = {};

  function getUnitSprite(type, grade, variant = "") {
    const key = type + "|" + grade + "|" + variant;
    if (unitCache[key]) return unitCache[key];
    let c;
    if (variant === "white") {
      c = makeSilhouette(getUnitSprite(type, grade, ""), "#ffffff");
    } else {
      const look = getUnitLook(type, grade, variant === "atk");
      const made = makeCanvas(UNIT_BOX, UNIT_BOX);
      c = made.c;
      const g = made.g;
      if (look) {
        drawRects(g, look.back || [], UNIT_OX, UNIT_OY, 1);
        drawGrid(g, HUM, { k: INK, H: look.H, F: look.F || SKIN, E: look.E || INK, B: look.B, L: look.L }, UNIT_OX, UNIT_OY, 1);
        drawRects(g, look.front || [], UNIT_OX, UNIT_OY, 1);
      }
    }
    unitCache[key] = c;
    return c;
  }

  // 오라 캐시 (색별 픽셀 원)
  const auraCache = {};
  function getAura(color) {
    if (auraCache[color]) return auraCache[color];
    const { c, g } = makeCanvas(25, 25);
    g.globalAlpha = 0.35;
    pixelDisc(g, 12, 12, 12, color);
    g.globalAlpha = 0.45;
    pixelDisc(g, 12, 12, 9, color);
    auraCache[color] = c;
    return c;
  }

  // 위로 올라가는 빛 알갱이 (상태 없이 시간으로 계산)
  function drawRisingMotes(g, x, feetY, s, color, now, seed, count) {
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const p = ((now / 1400 + i / count + seed * 0.37) % 1 + 1) % 1;
      const ox = Math.sin(seed * 7.1 + i * 2.3) * 7 * s;
      const sway = Math.sin(now / 300 + i) * s;
      g.globalAlpha = 1 - p;
      const size = p < 0.5 ? s : Math.max(1, s / 2);
      g.fillRect(Math.round(x + ox + sway), Math.round(feetY - p * 22 * s), size, size);
    }
    g.globalAlpha = 1;
  }

  // 유닛 몸만 그리기: "발 가운데"(x, feetY)를 기준으로 가로 sx, 세로 sy 배율
  // pose: { sx, sy, dx: 옆으로 이동, lift: 위로 뜨기, atk: 공격 자세, white: 흰 실루엣, alpha, gray }
  function drawUnitBody(g, type, grade, x, feetY, s, pose = {}) {
    const img = images[type];
    g.save();
    g.translate(Math.round(x + (pose.dx || 0)), Math.round(feetY - (pose.lift || 0)));
    g.scale(pose.sx || 1, pose.sy || 1);
    if (pose.alpha !== undefined) g.globalAlpha *= pose.alpha;
    if (pose.gray) g.filter = "grayscale(1) brightness(0.9)";
    if (img && !pose.white) {
      drawImageAt(g, img, 0, 0, 16 * s);
    } else {
      // 격자 가운데(6)를 x에, 발밑(14번째 줄)을 feetY에 맞춘다
      const sprite = getUnitSprite(type, grade, pose.white ? "white" : pose.atk ? "atk" : "");
      g.drawImage(sprite, -(UNIT_OX + 6) * s, -(UNIT_OY + 14) * s, UNIT_BOX * s, UNIT_BOX * s);
    }
    g.restore();
  }

  // 유닛 그리기
  // x: 가운데, feetY: 발밑, s: 확대 배수(1명 3, 2명 2)
  // pose: drawUnitBody와 같음 (+ hideBody: 몸은 안 그림, noAura: 오라 안 그림)
  function drawUnit(g, unit, gradeColor, x, feetY, s, now, pose = {}, seed = 0) {
    const isMythic = unit.grade === "mythic";
    const look = getUnitLook(unit.type, unit.grade);

    // 그림자
    g.fillStyle = "rgba(42, 29, 46, 0.22)";
    g.fillRect(Math.round(x - 5 * s), Math.round(feetY - s), 10 * s, 2 * s);

    // 전설: 은은한 등급 색 오라, 신화: 고유 색 오라 + 빛 알갱이
    if ((unit.grade === "legendary" || isMythic) && !pose.noAura) {
      const auraColor = isMythic ? look.aura : gradeColor;
      const pulse = 0.55 + 0.35 * Math.sin(now / 260 + seed);
      const size = (isMythic ? 25 : 21) * s;
      g.globalAlpha = pulse * (isMythic ? 1 : 0.8);
      g.drawImage(getAura(auraColor), Math.round(x - size / 2), Math.round(feetY - 8 * s - size / 2), size, size);
      g.globalAlpha = 1;
      if (isMythic) drawRisingMotes(g, x, feetY, s, auraColor, now, seed, 5);
    }

    // 크로노아: 빙글 도는 시계 테두리
    if (isMythic && unit.type === "chronoa" && !pose.noAura) {
      g.save();
      g.translate(x, feetY - 8 * s);
      g.rotate(now / 1000);
      g.strokeStyle = "rgba(255, 244, 194, 0.8)";
      g.lineWidth = s;
      g.strokeRect(-11 * s, -11 * s, 22 * s, 22 * s);
      g.restore();
    }

    // 몸 (PNG가 있으면 그 그림)
    if (!pose.hideBody) drawUnitBody(g, unit.type, unit.grade, x, feetY, s, pose);

    // 발밑 등급 색 줄
    g.fillStyle = INK;
    g.fillRect(Math.round(x - 5 * s), Math.round(feetY + s * 0.5), 10 * s, s + 2);
    g.fillStyle = gradeColor;
    g.fillRect(Math.round(x - 5 * s) + 1, Math.round(feetY + s * 0.5) + 1, 10 * s - 2, s);
  }

  // =============================================
  // 몬스터: 장마다 다른 그림 (CHAPTERS의 monsters[종류].sprite = 아래 MONSTER_LOOKS 키)
  // 크기(확대 배수)는 종류별로 같다: 엘리트가 가장 큼
  // =============================================

  const MONSTER_SCALE = { normal: 3, fast: 2, tank: 3, elite: 4 };

  // 격자 (글자 하나 = 픽셀 하나, k 테두리)
  const GOB = ["............", "...kkkkkk...", "kk.kGGGGk.kk", "kGkGGGGGGkGk", ".kGGwkGwkGk.", "..kGGGGGGk..", "..kGGkkGGk..", "...kkGGkk...", "..kBBBBBBk..", ".kGkBBBBkGk.", "..kBBBBBBk..", "..kLk..kLk.."];
  const WOLF = ["........k.k.", ".......kWkWk", "k.....kWWWWk", "kk...kWWWeWk", ".kkkkWWWWWkk", ".kWWWWWWWWk.", ".kWWWWWWWWk.", ".kWkkWkkWWk.", ".kk.kk.kkk.."];
  const BAT = ["kk..k..k..kk", "kWk.kkkk.kWk", "kWWkBrBrkWWk", "kWWWBBBBWWWk", ".kWWkBBkWWk.", "..kk.kk.kk.."];
  const GOLEM = ["...kkkkkk...", "..kRRRRRRk..", "..kReRReRk..", "..kRRRRRRk..", "kkkkRRRRkkkk", "kRRkRRRRkRRk", "kRRRRrRRRRRk", "kRRkRRRRkRRk", ".kkkRRrRkkk.", "...kRRRRk...", "..kRRkkRRk..", "..kkk..kkk.."];
  const SKEL = ["...kkkkkk...", "..kSSSSSSk..", "..kSkSSkSk..", "..kSSSSSSk..", "...kSkSkk...", "....kSSk....", "..kkSkkSkk..", ".kSkSSSSkSk.", "..kkSkkSkk..", "...kSSSSk...", "..kSk..kSk..", "..kk....kk.."];
  const YETI = ["....kkkk....", "..kkWWWWkk..", ".kWWWWWWWWk.", ".kWbebbebWk.", ".kWbbbbbbWk.", ".kWWbkkbWWk.", "kWWWWWWWWWWk", "kWkWWWWWWkWk", "kWkWWWWWWkWk", ".k.kWWWWk.k.", "...kWWkWWk..", "...kkk.kkk.."];

  // 걷기 2번째 그림: 격자에서 바꾸는 줄 { 행 번호: 새 줄 } (박쥐는 날개 내린 그림 전체)
  const BAT_DOWN = ["....kkkk....", "..kkBrBrkk..", ".kWWBBBBWWk.", "kWWWkBBkWWWk", "kWWk.kk.kWWk", "kk........kk"];
  const WALK_ROWS = new Map([
    [GOB, { 11: "...kLkkLk..." }],
    [WOLF, { 7: ".kkWkkWkWk..", 8: "kk..kk..kk.." }],
    [SKEL, { 10: "...kSkkSk...", 11: "...kk..kk..." }],
    [YETI, { 10: "..kWWk.kWWk.", 11: "..kkk...kkk." }],
    [GOLEM, { 10: "...kRRRRk...", 11: "...kkkkkk..." }],
  ]);
  function getFrameRows(rows, frame) {
    if (frame !== 1) return rows;
    if (rows === BAT) return BAT_DOWN;
    const patch = WALK_ROWS.get(rows);
    return patch ? rows.map((r, i) => patch[i] || r) : rows;
  }

  // 죽는 연출 종류: flat 납작, bone 뼈, smoke 연기, crumble 부서짐
  function getDeathKind(key) {
    const rows = (MONSTER_LOOKS[key] || {}).rows;
    if (rows === SKEL) return "bone";
    if (rows === BAT) return "smoke";
    if (rows === GOLEM) return "crumble";
    return "flat";
  }

  // rows: 격자, pal: 색, extra: 덧그림 [x, y, 폭, 높이, 색], fly: 떠서 날아감, aura: 뒤에 기운
  const MONSTER_LOOKS = {
    // 1장 고블린의 숲
    goblinSoldier: { rows: GOB, pal: { G: "#7fbf3a", w: "#fff", B: "#8a5a2b", L: "#5a3a1a" }, extra: [[11, 5, 1, 4, "#d0d8e0"], [11, 9, 1, 1, "#6b4a2b"]] },
    wildWolf: { rows: WOLF, pal: { W: "#a08a70", e: "#ffd23f" } },
    goblinShield: { rows: GOB, pal: { G: "#6aa832", w: "#fff", B: "#5a6a7a", L: "#3a3a3a" }, extra: [[3, 0, 6, 2, "#8a96a8"], [5, -1, 2, 1, "#8a96a8"], [-1, 7, 4, 4, "#8a5a2b"], [0, 8, 2, 2, "#c9a227"]] },
    ogre: { rows: GOB, pal: { G: "#a3a84e", w: "#ffe066", B: "#6b4a2b", L: "#3a2a1a" }, extra: [[11, 4, 2, 7, "#7a4a22"], [10, 2, 4, 3, "#5a3a1a"]] },
    // 2장 얼어붙은 설원
    yetiCub: { rows: YETI, pal: { W: "#ffffff", b: "#7fb8e6", e: "#2a1d2e" } },
    frostWolf: { rows: WOLF, pal: { W: "#e0f0ff", e: "#2f8fd8" } },
    iceGolem: { rows: GOLEM, pal: { R: "#9fd8ff", r: "#ffffff", e: "#2f6fd8" } },
    yetiChief: { rows: YETI, pal: { W: "#f4faff", b: "#4a7fb0", e: "#ff4d4d" }, extra: [[11, 2, 2, 8, "#9fd8ff"], [11, 2, 1, 8, "#e0f6ff"]] },
    // 3장 저주받은 묘지
    skeleton: { rows: SKEL, pal: { S: "#efe8d8" }, extra: [[11, 1, 1, 10, "#8b5a2b"], [11, 0, 1, 1, "#d0d8e0"]] },
    vampireBat: { rows: BAT, pal: { W: "#5b3f8f", B: "#3e2a66", r: "#5dff8a" }, fly: true },
    skeletonKnight: { rows: SKEL, pal: { S: "#d8d0c0" }, extra: [[2, 0, 8, 2, "#6b6b7a"], [5, -1, 2, 1, "#ff4d4d"], [-1, 6, 4, 5, "#5b3f8f"], [0, 7, 2, 3, "#c9a227"], [11, 4, 1, 6, "#d0d8e0"]] },
    wraithLord: { rows: SKEL, pal: { S: "#d9c9ff" }, extra: [[3, -1, 6, 1, "#c9a227"], [3, -2, 1, 1, "#c9a227"], [6, -2, 1, 1, "#c9a227"], [8, -2, 1, 1, "#c9a227"]], aura: "rgba(93, 255, 138, 0.2)" },
    // 4장 불타는 화산
    fireImp: { rows: GOB, pal: { G: "#e8553a", w: "#ffe066", B: "#5a1a14", L: "#2a1010" }, extra: [[3, 0, 1, 1, "#f2e6c9"], [8, 0, 1, 1, "#f2e6c9"], [2, -1, 1, 1, "#f2e6c9"], [9, -1, 1, 1, "#f2e6c9"]] },
    flameBat: { rows: BAT, pal: { W: "#ff7a3a", B: "#7a1f1a", r: "#ffe066" }, fly: true },
    lavaGolem: { rows: GOLEM, pal: { R: "#4a3434", r: "#ff8c2a", e: "#ffe066" } },
    wyvernling: { rows: BAT, pal: { W: "#d6433a", B: "#7a1f1a", r: "#ffe066" }, fly: true },
  };

  // 보스 4종 (16 x 16, 참고 파일의 그림)
  const BOSS_LOOKS = {
    goblinChief: { s: 4, rows: [".....Y.YY.Y.....", ".....YYRYYY.....", "....kkkkkkkk....", "kk.kGGGGGGGGk.kk", "kGkGGGGGGGGGGkGk", ".kGGGwkGGwkGGGk.", "..kGGGGGGGGGGk..", "..kGGwGwwGwGGk..", "...kGGGGGGGGk...", "..kkBBBBBBBBkk..", ".kGkBBBbbBBBkGk.", ".kGkBBBBBBBBkGk.", "..kkBBBBBBBBkk..", "...kBBBkkBBBk...", "...kLLk..kLLk...", "...kkk....kkk..."], pal: { Y: "#ffd23f", R: "#ff4d4d", G: "#7fbf3a", w: "#ffffff", B: "#8a5a2b", b: "#c9a227", L: "#5a3a1a" } },
    iceGiant: { s: 4, rows: ["...W...W...W....", "..kWk.kWk.kWk...", ".kIIIkIIIkIIIk..", ".kIIIIIIIIIIIk..", ".kIIcwIIIcwIIk..", ".kIIIIIIIIIIIk..", "kkIIIkkkkkIIIkk.", "kIIIIIIIIIIIIIk.", "kIiIIIIIIIIIiIk.", "kIiIIIIIIIIIiIk.", "kIIkIIIIIIIkIIk.", ".kkkIIIIIIIkkk..", "...kIIIkIIIk....", "...kIIIkIIIk....", "..kkIIIkIIIkk...", "..kkkkk.kkkkk..."], pal: { W: "#ffffff", I: "#9fd8ff", i: "#d9f3ff", c: "#2f8fd8", w: "#ffffff" } },
    lich: { s: 4, rows: [".....kkkkkk.....", "....kPPPPPPk....", "...kPPssssPPk...", "...kPsgssgsPk...", "...kPssssssPk...", "...kPsksksPPk...", "..kPPPssssPPPk..", ".kPPPPPPPPPPPPk.", "kPPpPPPPPPPPpPPk", "kPPpPPPGGPPPpPPk", ".kPpPPPPPPPPpPk.", ".kPPPPPPPPPPPPk.", "..kPPPPPPPPPPk..", "..kpPpPpPpPpPk..", "...kpkpkpkpkk...", "................"], pal: { P: "#5b3f8f", p: "#3e2a66", s: "#efe8d8", g: "#5dff8a", G: "#5dff8a" } },
    dragon: { s: 4, rows: ["...k........k...", "...kHk....kHk...", "....kHkkkkHk....", "kk..kRRRRRRk..kk", "kWk.kRyRRyRk.kWk", "kWWkkRRRRRRkkWWk", "kWWWkRrRRrRkWWWk", "kWWWWkRRRRkWWWWk", ".kWWkRRRRRRkWWk.", "..kkRRbbbbRRkk..", "...kRRbbbbRRk...", "...kRRbbbbRRk...", "..kRRRRbbRRRRk..", "..kRkRRRRRRkRk..", "..kkk.kRRk.kkk..", ".......kk......."], pal: { H: "#f2e6c9", R: "#d6433a", y: "#ffe066", r: "#7a1f1a", W: "#ff9a6b", b: "#ffd39a" } },
  };

  // 몬스터 그림 키: 보스는 종류 그대로, 일반 몬스터는 장 + 종류로 정한다
  function getMonsterLookKey(type, chapter = 1) {
    if (BOSS_LOOKS[type]) return type;
    const ch = CHAPTERS.find((c) => c.id === chapter) || CHAPTERS[0];
    const entry = ch.monsters[type] || ch.monsters.normal;
    return entry.sprite;
  }

  // 그 그림의 대표 색 (처치 파편 색)
  function getMonsterColor(type, chapter = 1) {
    const look = BOSS_LOOKS[type] || MONSTER_LOOKS[getMonsterLookKey(type, chapter)];
    const pal = look.pal;
    return pal.G || pal.W || pal.R || pal.S || pal.I || pal.P || Object.values(pal)[0];
  }

  // 몬스터 그림 캐시 (그림 키 + 걷기 그림 + 상태별). 격자 둘레에 여유 4칸
  // state: "" / "stop" / "rage" / "shock" (색 바꾼 그림), "white" / "sky" (한 색 실루엣)
  const PAD = 4;
  const monsterCache = {};
  function getMonsterSprite(key, state, frame = 0) {
    const cacheKey = key + "|" + frame + "|" + (state || "");
    if (monsterCache[cacheKey]) return monsterCache[cacheKey];
    let c;
    if (state === "white" || state === "sky") {
      c = makeSilhouette(getMonsterSprite(key, "", frame), state === "white" ? "#ffffff" : SKY);
    } else {
      const look = BOSS_LOOKS[key] || MONSTER_LOOKS[key];
      const rows = getFrameRows(look.rows, frame);
      const pal = Object.assign({ k: INK }, look.pal);
      const made = makeCanvas(rows[0].length + PAD * 2, rows.length + PAD * 2);
      c = made.c;
      drawGrid(made.g, rows, tintPalette(pal, state), PAD, PAD, 1);
      if (look.extra) drawRects(made.g, tintRects(look.extra, state), PAD, PAD, 1);
    }
    monsterCache[cacheKey] = c;
    return c;
  }

  function getMonsterScale(type) {
    return BOSS_LOOKS[type] ? BOSS_LOOKS[type].s : MONSTER_SCALE[type] || MONSTER_SCALE.normal;
  }

  // 걷기 그림 바꾸는 간격 (초): 골렘, 박쥐, 늑대는 그림으로, 나머지는 종류로 (엘리트는 일반과 같음)
  function getWalkInterval(type, key) {
    const w = BALANCE.ANIM.walk;
    const rows = MONSTER_LOOKS[key] ? MONSTER_LOOKS[key].rows : null;
    if (rows === GOLEM) return w.golem;
    if (rows === BAT) return w.bat;
    if (rows === WOLF) return w.fast;
    return type === "tank" ? w.tank : w.normal;
  }

  // 몬스터마다 걷기 박자가 다르게 (보이기만 하는 값)
  const walkSeeds = new WeakMap();
  function getWalkSeed(m) {
    if (!walkSeeds.has(m)) walkSeeds.set(m, Math.random() * 10);
    return walkSeeds.get(m);
  }

  // 몬스터 몸만 그리기: "발 가운데"(x, feetY) 기준으로 sx, sy 배율 (죽는 연출도 같이 씀)
  // state: getMonsterSprite와 같음, alpha: 진하기
  function drawMonsterBody(g, key, frame, s, x, feetY, sx, sy, state = "", alpha = 1) {
    const look = BOSS_LOOKS[key] || MONSTER_LOOKS[key];
    const w = look.rows[0].length * s;
    const h = look.rows.length * s;
    g.save();
    g.translate(Math.round(x), Math.round(feetY));
    g.scale(sx, sy);
    g.globalAlpha *= alpha;
    const img = images[key];
    if (img && state !== "white" && state !== "sky") {
      drawImageAt(g, img, 0, 0, h);
    } else {
      const sprite = getMonsterSprite(key, state, frame);
      g.drawImage(sprite, -w / 2 - PAD * s, -h - PAD * s, sprite.width * s, sprite.height * s);
    }
    g.restore();
  }

  // 몬스터 그리기. 반환: 머리 위 y (체력바 위치)
  // state: "" / "stop" / "rage" / "shock" (색), chapter: 몬스터가 나온 웨이브의 장
  // fx: { hit: 맞아서 번쩍, overlay: 하늘색 덮기 진하기(둔화/얼림), stunned: 기절 }
  function drawMonster(g, m, x, y, now, state, moving, chapter = 1, fx = {}) {
    const A = BALANCE.ANIM;
    const boss = BOSS_LOOKS[m.type];
    const key = getMonsterLookKey(m.type, chapter);
    const look = boss || MONSTER_LOOKS[key];
    const s = getMonsterScale(m.type);
    const rows = look.rows;
    const w = rows[0].length * s;
    const h = rows.length * s;
    const seed = getWalkSeed(m);
    const t = now / 1000 + seed;
    let hop = 0, sx = 1, sy = 1, dx = 0, frame = 0;

    if (boss) {
      // 보스: 숨쉬기만 (크기 변화는 절반)
      const b = Math.sin(t * A.breath.speed);
      sy = 1 + b * A.breath.amountY * A.breath.bossMul;
      sx = 1 - b * A.breath.amountX * A.breath.bossMul;
    } else {
      const interval = getWalkInterval(m.type, key);
      const steps = t / interval;
      if (moving) frame = Math.floor(steps) % 2;
      if (look.fly) {
        hop = 10 + (moving ? Math.sin(t * Math.PI / interval / 2) * A.batBob : 0);
      } else if (moving) {
        // 한 걸음마다 한 번 튀고, 땅에 닿을 때 찌그러짐
        const up = Math.sin((steps % 1) * Math.PI);
        hop = up * (rows === GOLEM ? A.golemHop : A.hop);
        const land = Math.max(0, 1 - up / 0.35);
        sx = 1 + (A.landSx - 1) * land;
        sy = 1 + (A.landSy - 1) * land;
      }
      if (fx.stunned) {
        frame = 0;
        dx = Math.sin(now / 25) > 0 ? A.stun.shake : -A.stun.shake;
      }
      if (fx.hit) {
        sx *= A.hit.sx;
        sy *= A.hit.sy;
      }
    }
    const feetY = y + (boss ? 16 : 9);

    // 그림자 (땅에 그대로)
    g.fillStyle = "rgba(42, 29, 46, 0.2)";
    const shadowW = look.fly ? w * 0.6 : w - s * 4;
    g.fillRect(Math.round(x - shadowW / 2), Math.round(feetY - s * 0.5), Math.round(shadowW), Math.max(3, s));

    const left = Math.round(x - w / 2);
    const top = Math.round(feetY - h - hop);

    // 망령 군주: 뒤에 반투명 기운
    if (look.aura && state !== "stop") {
      g.fillStyle = look.aura;
      const r = 8;
      const cx = left + w / 2;
      const cy = top + h / 2;
      for (let dy = -r; dy <= r; dy++) {
        const half = Math.floor(Math.sqrt(r * r - dy * dy) + 0.3);
        g.fillRect(Math.round(cx - half * s), Math.round(cy + dy * s), (half * 2 + 1) * s, s);
      }
    }

    // 드래곤 날개 (퍼덕임)
    if (m.type === "dragon") {
      const up = Math.sin(now / 160) > 0 ? -2 : 0;
      const wingCol = fx.hit ? "#ffffff" : state === "rage" ? "#ff5a3a" : state === "stop" ? "#aaaaaa" : "#ff9a6b";
      drawRects(g, [[-4, 5 + up, 4, 8, "k"], [-3, 6 + up, 3, 6, wingCol], [16, 5 + up, 4, 8, "k"], [16, 6 + up, 3, 6, wingCol]], left, top, s);
    }

    // 몸 + 덧그림 (맞으면 흰 실루엣, 둔화/얼림이면 하늘색 실루엣)
    const bx = x + dx, by = feetY - hop;
    drawMonsterBody(g, key, frame, s, bx, by, sx, sy, fx.hit ? "white" : state);
    if (!fx.hit && fx.overlay > 0) drawMonsterBody(g, key, frame, s, bx, by, sx, sy, "sky", fx.overlay);

    // 보스 장식 (매 프레임 움직임)
    if (m.type === "goblinChief") {
      const sw = Math.sin(now / 250) > 0.7 ? -2 : 0;
      drawRects(g, [[14, 6 + sw, 2, 9, "#7a4a22"], [13, 4 + sw, 4, 3, "#5a3a1a"], [13, 4 + sw, 4, 1, "k"]], left, top, s);
    } else if (m.type === "lich") {
      drawRects(g, [[-2, 2, 1, 13, "#6b4a2b"]], left, top, s);
      const glow = Math.sin(now / 200) * 0.5 + 0.5;
      g.fillStyle = "rgba(93, 255, 138, " + (0.3 + glow * 0.5) + ")";
      g.fillRect(left - 4 * s, top - 1 * s, 5 * s, 5 * s);
      g.fillStyle = "#b8ffcc";
      g.fillRect(left - 3 * s, top, 3 * s, 3 * s);
    } else if (m.type === "iceGiant") {
      g.fillStyle = "#ffffff";
      for (let i = 0; i < 5; i++) {
        const p = (now / 1600 + i / 5) % 1;
        g.globalAlpha = 1 - p;
        g.fillRect(Math.round(x + Math.sin(i * 2.7) * w * 0.6), Math.round(top + p * h), s, s);
      }
      g.globalAlpha = 1;
    } else if (m.type === "fast" && moving && !look.fly) {
      // 빠른 몬스터(늑대): 뒤에 속도선
      g.fillStyle = "rgba(255, 255, 255, 0.7)";
      g.fillRect(Math.round(left - 4 * s), top + 5 * s, 3 * s, s);
      g.fillRect(Math.round(left - 3 * s), top + 7 * s, 2 * s, s);
    }
    return top - (boss ? 2 : 1) * s;
  }

  // 죽는 연출에 필요한 그림 정보: 그림 키, 크기, 몸 색, 테두리 색, 날기, 지금 걷기 그림
  function getMonsterDeathInfo(m, chapter, now) {
    const key = getMonsterLookKey(m.type, chapter);
    const look = MONSTER_LOOKS[key];
    const pal = look.pal;
    const t = now / 1000 + getWalkSeed(m);
    return {
      key, kind: getDeathKind(key), s: getMonsterScale(m.type), fly: !!look.fly,
      w: look.rows[0].length, h: look.rows.length,
      body: pal.G || pal.W || pal.R || pal.S || Object.values(pal)[0], edge: INK,
      frame: Math.floor(t / getWalkInterval(m.type, key)) % 2,
    };
  }

  // 그림 미리 만들기 + PNG 불러오기 (게임 시작 때 한 번)
  // base: assets 폴더 경로 (도감 docs/gallery.html은 "../assets/")
  function preload(base = "assets/") {
    const keys = [...Object.keys(UNIT_LOOKS), ...Object.keys(MYTHIC_LOOKS), ...Object.keys(MONSTER_LOOKS), ...Object.keys(BOSS_LOOKS)];
    loadImages(keys, base);
    // 유닛: 기본 + 공격 자세 + 흰 실루엣, 몬스터: 걷기 2장 × (기본 + 흰 실루엣 + 하늘색 실루엣)
    const unitList = [];
    for (const type of Object.keys(UNIT_LOOKS)) for (const grade of ["common", "rare", "epic", "legendary"]) unitList.push([type, grade]);
    for (const type of Object.keys(MYTHIC_LOOKS)) unitList.push([type, "mythic"]);
    for (const [type, grade] of unitList) for (const v of ["", "atk", "white"]) getUnitSprite(type, grade, v);
    for (const key of Object.keys(MONSTER_LOOKS)) for (const f of [0, 1]) for (const st of ["", "white", "sky"]) getMonsterSprite(key, st, f);
    for (const key of Object.keys(BOSS_LOOKS)) for (const st of ["", "white", "sky"]) getMonsterSprite(key, st, 0);
  }

  // ---------- 픽셀 문양 (12x12 문자열 격자, 증강 30종 + 화면 아이콘) ----------
  // 글자 하나 = 픽셀 하나. "." 은 빈칸, k 는 진한 테두리, 나머지는 팔레트 색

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
    music: [["............", "....kkkkk...", "....kkkkk...", "....k...k...", "....k...k...", "....k...k...", "....k...k...", "...kk..kk...", "..kkk.kkk...", "..kkk.kkk...", "...k...k....", "............"], {}],
    musicOff: [["............", "..kkkkk.....", "..kkkkk.....", "..k...k.....", "..k...k.R..R", "..k...k..RR.", "..k...k..RR.", ".kk..kk.R..R", "kkk.kkk.....", "kkk.kkk.....", ".k...k......", "............"], { R: "#ff4d4d" }],
    guideMove: [[".....kk.....", "....kBBk....", "...kBBBBk...", "..k.kBBk.k..", ".kBkkBBkkBk.", "kBBBBBBBBBBk", "kBBBBBBBBBBk", ".kBkkBBkkBk.", "..k.kBBk.k..", "...kBBBBk...", "....kBBk....", ".....kk....."], { B: "#6fc3ff" }],
    guideUpgrade: [[".....kk.....", "....kGGk....", "...kGWGGk...", "..kGWGGGGk..", ".kGWGGGGGGk.", "kGGGGGGGGGGk", "kkkkGGGGkkkk", "...kGGGgk...", "...kGGGgk...", "...kGGGgk...", "...kggggk...", "...kkkkkk..."], { G: "#5dd87a", g: "#2e8a3e", W: "#c8ffd8" }],
    flame: [[".....k......", "....kOk.....", "....kOOk....", "...kOOOk.k..", "..kOOYOOkOk.", "..kOYYOOOOk.", ".kOOYYYOOOk.", ".kOYYWYYOOk.", ".kOYWWWYYOk.", ".kOYYWWYYOk.", "..kOYYYYOk..", "...kkkkkk..."], { O: "#ff7a1f", Y: "#ffd23f", W: "#fff6c0" }],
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

  return {
    getBackground, getLavaSpots, getCampfire, drawMapAnim, drawCastle, drawSlotHighlight, drawUnit, drawUnitBody, getUnitTip, drawMonster, drawMonsterBody, getMonsterDeathInfo, getMonsterScale, getMonsterLookKey, getMonsterColor, preload,
    drawGrid, drawRects, pixelDisc, paintIcon, makeIcon,
  };
})();
