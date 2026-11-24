// =============================================
// tools/simulate.js - 화면 없이 게임을 자동으로 여러 판 돌리는 밸런스 시뮬레이션
//
// 실행: node tools/simulate.js [판 수] [시작 씨앗]
//   예) node tools/simulate.js 100
//
// 게임 코드(js/balance.js, js/game.js)를 그대로 불러와서 돌리므로 실제 게임과 규칙이 같다.
// 판마다 정해진 씨앗으로 난수를 만들어, 숫자를 바꾼 전/후를 같은 운으로 비교할 수 있다.
// CPU 코어 수만큼 나눠서 동시에 돌린다.
//
// 자동 플레이 방식
//   - 웨이브 시작 → 받은 골드로 소환할 수 있는 만큼 소환
//   - 소환된 유닛은 게임 규칙대로 자리를 찾음 (빈 칸 → 같은 캐릭터 1명 칸 → 같은 캐릭터 2명 칸에서 합성)
//   - 합성할 수 있으면 합성 (같은 캐릭터 1명짜리 칸끼리는 한 칸으로 모아 자리를 만듦)
//   - 소환할 칸이 없으면 남는 골드로 강화 (공격력이 가장 많이 오르는 등급부터)
//   - 증강은 3장 중 랜덤 선택, 새로고침은 안 씀
// =============================================

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const os = require("os");
const { fork } = require("child_process");

const JS_DIR = path.join(__dirname, "..", "js");
const DT = 1 / 20;                // 시뮬레이션 한 걸음 (초)
const WAVE_TIME_LIMIT = 600;      // 한 웨이브가 이 시간(초)을 넘으면 멈춘 것으로 보고 중단

// ---------- 게임 코드 불러오기 (판마다 새로) ----------

const source = ["balance.js", "game.js"].map((f) => fs.readFileSync(path.join(JS_DIR, f), "utf8")).join("\n");
const script = new vm.Script(source + "\n;({ BALANCE, game, api: { resetGame, startNextWave, updateGame, summonUnit, canSummon, moveUnit, getDropResult, upgradeGrade, canUpgrade, getUpgradeCost, chooseAugment, getUnitStats, isGameEnded, getSummonCost } })");

// 같은 씨앗이면 같은 난수가 나오는 함수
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

// 숫자를 잠깐 바꿔서 시험할 때: SIM_OVERRIDE='{"wave":{"hpGrowth":1.16}}' node tools/simulate.js
// (balance.js 파일은 바뀌지 않는다. 정한 값은 balance.js에 직접 넣는다)
const OVERRIDE = process.env.SIM_OVERRIDE ? JSON.parse(process.env.SIM_OVERRIDE) : null;

function deepMerge(target, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === "object" && !Array.isArray(v) && target[k] && typeof target[k] === "object") deepMerge(target[k], v);
    else target[k] = v;
  }
}

function loadGame(seed) {
  const random = seededRandom(seed);
  const math = Object.create(Math);
  math.random = random;
  const context = vm.createContext({ Math: math, console });
  const loaded = script.runInContext(context);
  if (OVERRIDE) deepMerge(loaded.BALANCE, OVERRIDE);
  return { ...loaded, random };
}

// ---------- 자동 플레이 ----------

// 같은 캐릭터 = 같은 종류 + 같은 등급
const sameChar = (a, b) => a.type === b.type && a.grade === b.grade;

// 합성 한 번 시도: 같은 캐릭터 2명 칸이 있고, 다른 칸에 같은 캐릭터가 있으면 끌어다 합성
// 1명짜리 칸에서 가져오는 걸 먼저 (빈 칸이 생기도록)
function tryMerge(G) {
  const { game, api } = G;
  const fullSlots = game.slots.filter((s) => s.units.length === 2);
  for (const to of fullSlots) {
    const sources = game.slots
      .filter((s) => s !== to && s.units.length > 0 && sameChar(s.units[0], to.units[0]))
      .sort((a, b) => a.units.length - b.units.length);
    for (const from of sources) {
      if (api.getDropResult(from, from.units[0], to).action === "merge") {
        api.moveUnit(from, from.units[0], to);
        return true;
      }
    }
  }
  return false;
}

// 같은 캐릭터 1명짜리 칸 두 개를 한 칸으로 모아 빈 칸 만들기 (신화도 같은 신화끼리 모음)
function tryConsolidate(G) {
  const { game, api } = G;
  const singles = game.slots.filter((s) => s.units.length === 1);
  for (let i = 0; i < singles.length; i++) {
    for (let j = i + 1; j < singles.length; j++) {
      if (!sameChar(singles[i].units[0], singles[j].units[0])) continue;
      if (api.getDropResult(singles[j], singles[j].units[0], singles[i]).action === "move") {
        api.moveUnit(singles[j], singles[j].units[0], singles[i]);
        return true;
      }
    }
  }
  return false;
}

// 강화할 등급 고르기: (그 등급 유닛들의 기본 공격력 합 × 10%) / 비용 이 가장 큰 등급
function pickUpgrade(G) {
  const { game, api, BALANCE } = G;
  let best = null;
  let bestScore = 0;
  for (const grade of Object.keys(BALANCE.grades)) {
    if (!api.canUpgrade(grade)) continue;
    let power = 0;
    for (const s of game.slots) for (const u of s.units) if (u.grade === grade) power += api.getUnitStats(u).damage;
    const score = power / api.getUpgradeCost(grade);
    if (score > bestScore) { bestScore = score; best = grade; }
  }
  return best;
}

// 골드를 다 쓸 때까지: 소환 → 합성/정리 → (칸이 없으면) 강화
function spendGold(G) {
  const { api } = G;
  for (let guard = 0; guard < 500; guard++) {
    if (tryMerge(G) || tryConsolidate(G)) continue;
    if (api.canSummon()) {
      const r = api.summonUnit();
      if (r && r.slot) continue;     // 소환 성공
      // 뽑힌 유닛이 들어갈 자리가 없음 (소환 취소, 골드 그대로) → 아래 강화로
    }
    const grade = pickUpgrade(G);
    if (grade && api.upgradeGrade(grade)) continue;
    break;
  }
}

// 증강 선택 화면이 열려 있으면 랜덤으로 하나 고르기
function chooseRandomAugment(G) {
  const choice = G.game.augmentChoice;
  if (!choice) return;
  const id = choice.cards[Math.floor(G.random() * choice.cards.length)];
  G.api.chooseAugment(id);
  spendGold(G); // 증강으로 골드/유닛을 받았을 수 있음
}

// 한 판 플레이. 결과: { cleared, wave, bossResults: { 웨이브: "killed" | "escaped" }, augments }
function playGame(seed) {
  const G = loadGame(seed);
  const { game, api, BALANCE } = G;
  api.resetGame();
  const bossResults = {};

  while (!api.isGameEnded()) {
    chooseRandomAugment(G);
    api.startNextWave();
    spendGold(G);

    let boss = null;
    let t = 0;
    while (game.waveActive && !api.isGameEnded()) {
      api.updateGame(DT);
      t += DT;
      if (game.boss) boss = game.boss;
      if (game.augmentChoice) chooseRandomAugment(G);
      if (t > WAVE_TIME_LIMIT) throw new Error("wave " + game.wave + " stuck (seed " + seed + ")");
    }
    if (BALANCE.boss.waves[game.wave]) {
      bossResults[game.wave] = boss && boss.hp <= 0 && !boss.escaped ? "killed" : "escaped";
    }
  }

  return { seed, cleared: game.isCleared, wave: game.wave, life: game.life, bossResults, augments: [...game.augments] };
}

// ---------- 결과 표 ----------

function summarize(results, BALANCE) {
  const n = results.length;
  const cleared = results.filter((r) => r.cleared).length;
  const avgWave = results.reduce((s, r) => s + r.wave, 0) / n;
  const sortedWaves = results.map((r) => r.wave).sort((a, b) => a - b);
  const median = sortedWaves[Math.floor(n / 2)];

  // 웨이브 구간별 게임 오버 수
  const buckets = [[1, 5], [6, 10], [11, 15], [16, 20], [21, 25], [26, 30], [31, 35], [36, 39], [40, 40]];
  const overByBucket = buckets.map(([a, b]) => ({
    구간: a === b ? a + "웨이브" : a + "~" + b + "웨이브",
    "게임 오버": results.filter((r) => !r.cleared && r.wave >= a && r.wave <= b).length,
  }));

  // 보스별: 도달한 판 중 놓친 비율
  const bossRows = Object.entries(BALANCE.boss.waves).map(([wave, key]) => {
    const reached = results.filter((r) => r.bossResults[wave]);
    const escaped = reached.filter((r) => r.bossResults[wave] === "escaped").length;
    return {
      보스: wave + "웨이브 " + BALANCE.bosses[key].name,
      도달: reached.length,
      놓침: escaped,
      "실패율(%)": reached.length ? Math.round((escaped / reached.length) * 1000) / 10 : "-",
    };
  });

  return { n, cleared, clearRate: (cleared / n) * 100, avgWave, median, overByBucket, bossRows,
    earlyOver: results.filter((r) => !r.cleared && r.wave <= 5).length };
}

function printSummary(s) {
  console.log("\n===== 시뮬레이션 결과 (" + s.n + "판) =====");
  console.table([{
    "클리어율(%)": Math.round(s.clearRate * 10) / 10,
    클리어: s.cleared,
    "평균 도달 웨이브": Math.round(s.avgWave * 10) / 10,
    "중간값 웨이브": s.median,
    "1~5웨이브 게임 오버": s.earlyOver,
  }]);
  console.log("웨이브 구간별 게임 오버 수");
  console.table(s.overByBucket);
  console.log("보스별 실패율 (그 보스까지 간 판 중 놓친 비율)");
  console.table(s.bossRows);
}

// ---------- 여러 코어로 나눠 돌리기 ----------

function runParallel(games, firstSeed) {
  const workers = Math.max(1, Math.min(os.cpus().length, games));
  const seeds = Array.from({ length: games }, (_, i) => firstSeed + i);
  const chunks = Array.from({ length: workers }, (_, w) => seeds.filter((_, i) => i % workers === w));
  return Promise.all(chunks.map((chunk) => new Promise((resolve, reject) => {
    const child = fork(__filename, ["--worker"], { stdio: ["inherit", "inherit", "inherit", "ipc"] });
    child.on("message", (msg) => (msg.error ? reject(new Error(msg.error)) : resolve(msg.results)));
    child.on("error", reject);
    child.send(chunk);
  }))).then((parts) => parts.flat().sort((a, b) => a.seed - b.seed));
}

if (process.argv.includes("--worker")) {
  process.on("message", (chunk) => {
    try {
      process.send({ results: chunk.map(playGame) }, () => process.exit(0));
    } catch (e) {
      process.send({ error: e.stack }, () => process.exit(1));
    }
  });
} else if (require.main === module) {
  const games = Number(process.argv[2]) || 100;
  const firstSeed = Number(process.argv[3]) || 1;
  const started = Date.now();
  runParallel(games, firstSeed).then((results) => {
    const { BALANCE } = loadGame(0);
    const summary = summarize(results, BALANCE);
    printSummary(summary);
    console.log("걸린 시간: " + ((Date.now() - started) / 1000).toFixed(1) + "초");
    if (process.env.SIM_JSON) fs.writeFileSync(process.env.SIM_JSON, JSON.stringify({ summary, results }, null, 1));
  }).catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { playGame, summarize };
