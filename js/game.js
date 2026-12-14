// =============================================
// game.js - 게임 로직 (웨이브, 이동, 공격, 소환, 합성)
// 1단계: 몬스터가 입구에서 출구로 이동, 출구 도달 시 생명력 감소
// 2단계: 배치 칸 + 궁수가 사거리 안 몬스터 공격
// 3단계: 웨이브 1~40 진행 + 웨이브별 고정 골드
// 4단계: 랜덤 소환 (등급 확률, 유닛 7종 + 신화 5종)
// 5단계: 배치 규칙 (같은 캐릭터 2명) + 드래그 이동/합성 + 판매
// 6단계: 유닛 특수 능력 (다중 사격, 기절, 버프, 연쇄, 보스 피해/치명타, 범위/불길, 둔화/얼림)
// 7단계: 몬스터 종류 (빠른, 방어형, 엘리트) + 보스 4종 (제한 시간, 특수 능력)
// 8단계: 등급별 강화 (레벨당 그 등급 공격력 +10%)
// 9단계: 신화 5종 능력 (브레스/화상, 시간 정지, 처치 보너스, 전체 버프/보호막, 즉사)
// 10단계: 증강 시스템 (보스 처치 후 3장 중 선택, 새로고침, 프리즘 보정, 증강 30개)
// 11단계: 효과음 요청 (pushSfx) - 소리는 sound.js, 그림은 sprites.js
// =============================================

// 한 칸에 2명이 있을 때 두 유닛이 칸 중앙에서 좌우로 떨어진 거리 (칸)
const SLOT_PAIR_OFFSET = 0.22;

// 보이는 효과 알림: ui.js가 vfxHandler를 정해 두면 공격/명중/처치 순간을 알려 준다
// (그림만 그리는 용도라 게임 판정에는 영향이 없다. 시뮬레이션에서는 아무것도 안 함)
let vfxHandler = null;
function emitVfx(type, data) {
  if (vfxHandler) vfxHandler(type, data);
}

// 게임 상태 전체를 담는 객체
const game = {
  life: 0,
  gold: 0,
  wave: 0,           // 마지막으로 시작한 웨이브 번호 (0 = 아직 시작 전)
  waveActive: false, // 웨이브 진행 중인지
  slots: [],         // 배치 칸 (칸마다 유닛 목록을 가진다)
  upgrades: {},      // 등급별 강화 레벨 { common: 0, rare: 0, ... }
  monsters: [],      // 맵 위에 있는 몬스터
  projectiles: [],   // 날아가는 투사체
  fires: [],         // 바닥의 불길 (전설 폭탄병)
  effects: [],       // 화면 효과 (번개 선, 폭발 원, 글자)
  spawnQueue: [],    // 아직 나오지 않은 몬스터 종류 목록 (앞에서부터 나옴)
  spawnTimer: 0,     // 다음 몬스터 등장까지 남은 시간
  minionQueue: [],   // 고블린 족장이 부른, 아직 나오지 않은 졸개 [{ type, from: 보스 }]
  minionTimer: 0,    // 다음 졸개 등장까지 남은 시간
  boss: null,        // 이번 웨이브 보스 (없으면 null)
  bossTimer: 0,      // 보스 제한 시간 남은 초
  finalBossKilled: false, // 마지막 웨이브 보스를 잡았는지 (클리어 조건)
  shieldsUsed: 0,    // 이번 웨이브에 쓴 세라피나 보호막 수
  maxLife: 0,        // 최대 생명력 (시작 생명력 + 단단한 성벽)
  augments: [],      // 고른 증강 id 목록
  debugInvincible: false, // 개발자 패널 무적 (다시 시작해도 유지)
  augmentChoice: null, // 증강 선택 중이면 { tier, cards: [id], rerollsLeft } (이때 게임은 멈춤)
  pendingAugment: false, // 이번 웨이브에 보스를 잡아서, 웨이브가 끝나면 증강 선택을 열지
  prismOffered: false, // 프리즘 증강이 한 번이라도 나왔는지 (프리즘 보정용)
  lastSellCopy: null,  // 마지막 판매에서 연금술사로 받은 결과
  sfx: [],           // 재생할 효과음 이름 목록 (ui.js가 꺼내서 sound.js로 재생)
  events: [],        // 화면에 띄울 알림 [{ text, color, duration }] (ui.js가 꺼내 감)
  isGameOver: false,
  gameOverReason: "",
  isCleared: false,
};

// 게임을 처음 상태로 되돌린다
function resetGame() {
  game.life = BALANCE.player.startLife;
  game.maxLife = BALANCE.player.startLife;
  game.gold = BALANCE.gold.startGold;
  game.wave = 0;
  game.waveActive = false;
  game.slots = BALANCE.map.slots.map((s) => ({ col: s.col, row: s.row, units: [] }));
  game.upgrades = {};
  for (const key of Object.keys(BALANCE.grades)) game.upgrades[key] = 0;
  game.monsters = [];
  game.projectiles = [];
  game.fires = [];
  game.effects = [];
  game.spawnQueue = [];
  game.spawnTimer = 0;
  game.minionQueue = [];
  game.minionTimer = 0;
  game.boss = null;
  game.bossTimer = 0;
  game.finalBossKilled = false;
  game.shieldsUsed = 0;
  game.augments = [];
  game.augmentChoice = null;
  game.pendingAugment = false;
  game.prismOffered = false;
  game.lastSellCopy = null;
  game.events = [];
  game.sfx = [];
  game.isGameOver = false;
  game.gameOverReason = "";
  game.isCleared = false;
}

// 게임이 끝났는지 (패배 또는 클리어)
function isGameEnded() {
  return game.isGameOver || game.isCleared;
}

// 플레이어가 조작할 수 있는지 (게임 진행 중 + 증강 선택 중이 아님)
function canAct() {
  return !isGameEnded() && !game.augmentChoice;
}

// 화면 알림 추가 (ui.js가 매 프레임 꺼내서 표시)
// 효과음 요청 (게임 로직은 소리를 직접 내지 않고 이름만 쌓는다)
function pushSfx(name) {
  game.sfx.push(name);
}

function pushEvent(text, color = "#f0e6d2", duration = BALANCE.messages.normal) {
  game.events.push({ text, color, duration });
}

function setGameOver(reason) {
  if (!game.isGameOver) pushSfx("gameOver");
  game.life = Math.max(0, game.life);
  game.isGameOver = true;
  game.gameOverReason = reason;
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// 배열을 무작위 순서로 섞는다 (원본을 바꿈)
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ---------- 웨이브 ----------

// 웨이브 번호에 따른 일반 몬스터 체력: 기본 체력 × 성장률^(웨이브 - 1)
// 초반은 earlyHpMult 구간 배율을 더 곱한다 (보스 웨이브인 10웨이브는 구간에 없음)
function getWaveHp(wave) {
  const w = BALANCE.wave;
  const entry = w.earlyHpMult.find((e) => wave >= e.from && wave <= e.to);
  const early = entry ? entry.mult : 1;
  return Math.round(w.baseHp * Math.pow(w.hpGrowth, wave - 1) * early);
}

// 웨이브 시작 시 받는 고정 골드: (구간 골드 + 증강 추가) × 증강 배율, 최소 0
// 구간 골드가 0인 웨이브(1웨이브)는 증강과 관계없이 0
function getWaveGold(wave) {
  const entry = BALANCE.gold.waveGold.find((g) => wave >= g.from && wave <= g.to);
  const base = entry ? entry.gold : 0;
  if (base <= 0) return 0;
  return Math.max(0, Math.round((base + sumAug("waveGold")) * mulAug("waveGoldMul")));
}

// 그 웨이브의 보스 종류 (보스 웨이브가 아니면 null)
function getBossKey(wave) {
  return BALANCE.boss.waves[wave] || null;
}

// 웨이브에 나올 몬스터 종류 목록 (나오는 순서대로)
// 보스 웨이브: 보스 1 + 졸개 / 그 외: 구간별 구성을 섞고, 엘리트는 가운데쯤
function buildSpawnList(wave) {
  const bossKey = getBossKey(wave);
  if (bossKey) {
    const list = [bossKey];
    for (let i = 0; i < BALANCE.boss.minionCount; i++) list.push(BALANCE.boss.minionType);
    return list;
  }

  const comp = BALANCE.wave.composition.find((c) => wave >= c.from && wave <= c.to);
  const list = [];
  for (const [type, count] of Object.entries(comp.monsters)) {
    for (let i = 0; i < count; i++) list.push(type);
  }
  shuffle(list);

  if (BALANCE.wave.eliteWaves.includes(wave)) {
    for (let i = 0; i < BALANCE.wave.eliteCount; i++) {
      list.splice(Math.floor(list.length / 2), 0, "elite");
    }
  }
  return list;
}

// 다음 웨이브를 시작할 수 있는지
function canStartNextWave() {
  return canAct() && !game.waveActive && game.wave < BALANCE.wave.totalWaves;
}

// 다음 웨이브 시작: 몬스터 출발 (웨이브 골드는 웨이브가 끝날 때 checkWaveEnd에서 지급)
function startNextWave() {
  if (!canStartNextWave()) return;
  game.wave += 1;
  game.waveActive = true;
  game.pendingAugment = false;
  game.spawnQueue = buildSpawnList(game.wave);
  game.spawnTimer = 0; // 첫 몬스터는 바로 등장
  game.minionQueue = [];
  game.minionTimer = 0;
  game.boss = null;
  game.shieldsUsed = 0; // 세라피나 보호막은 웨이브마다 다시 채워짐
}

// 남은 몬스터 수: 맵 위 + 아직 안 나온 몬스터 + 아직 안 나온 졸개
function getRemainingMonsterCount() {
  return game.monsters.length + game.spawnQueue.length + game.minionQueue.length;
}

// 몬스터가 다 나왔고(대기 중 졸개 포함) 맵 위에도 없으면 웨이브 종료
function checkWaveEnd() {
  if (!game.waveActive) return;
  if (getRemainingMonsterCount() > 0) return;

  // waveActive를 먼저 끄므로 한 웨이브에 한 번만 여기까지 온다 (골드 중복 지급 없음)
  game.waveActive = false;
  game.boss = null;

  // 웨이브 클리어 골드: N웨이브가 끝나면 (N+1)웨이브 골드 (40웨이브는 다음이 없어 0)
  // 생명력 회복: 최대 생명력까지, 마지막 웨이브(게임 클리어)는 회복 없음
  // 게임 오버면 updateGame이 여기 오기 전에 멈추므로 둘 다 없다
  if (game.life > 0) {
    const gold = getWaveGold(game.wave + 1);
    let heal = 0;
    if (game.wave < BALANCE.wave.totalWaves) {
      heal = Math.max(0, Math.min(BALANCE.player.waveClearHeal, game.maxLife - game.life));
      game.life += heal;
    }
    if (gold > 0) game.gold += gold;
    if (gold > 0 || heal > 0) {
      pushSfx("sell");
      let text = "웨이브 클리어!";
      if (gold > 0) text += " +" + gold + "G";
      if (heal > 0) text += " ♥+" + heal;
      pushEvent(text, "#ffd76a", BALANCE.messages.waveClear);
    }
  }

  // 보스를 잡은 웨이브: 골드를 준 다음 증강 선택
  if (game.pendingAugment) {
    game.pendingAugment = false;
    openAugmentChoice();
  }

  if (game.wave >= BALANCE.wave.totalWaves && game.life > 0) {
    // 마지막 웨이브에 보스가 있으면 보스를 잡아야 클리어
    if (!getBossKey(game.wave) || game.finalBossKilled) {
      game.isCleared = true;
      pushSfx("clear");
    } else {
      setGameOver(BALANCE.bosses[getBossKey(game.wave)].name + "을(를) 처치하지 못했습니다");
    }
  }
}

// ---------- 몬스터 ----------

// 몬스터 종류 데이터 (일반 몬스터 또는 보스)
function getMonsterData(m) {
  return BALANCE.monsters[m.type] || BALANCE.bosses[m.type];
}

// 몬스터 1마리 생성. from이 있으면 그 몬스터 자리에서 출발 (고블린 족장의 졸개 소환)
// hpWave: 체력 기준 웨이브 (보통은 지금 웨이브, 개발자 모드 보스 소환은 원래 보스 웨이브)
function spawnMonster(typeKey, from = null, hpWave = game.wave) {
  const data = BALANCE.monsters[typeKey] || BALANCE.bosses[typeKey];
  const start = BALANCE.map.path[0];
  const hp = Math.round(getWaveHp(hpWave) * data.hpMul);

  const m = {
    type: typeKey,
    x: from ? from.x : start.col + 0.5,   // 칸 좌표 (칸 중앙 = +0.5)
    y: from ? from.y : start.row + 0.5,
    targetIndex: from ? from.targetIndex : 1, // 지금 향하고 있는 길 지점 번호
    progress: from ? from.progress : 0,       // 지금까지 이동한 거리 (클수록 출구에 가까움)
    speed: data.speed,
    hp: hp,
    maxHp: hp,
    reachedExit: false,
    gone: false,          // 죽었거나 출구로 나가서 사라질 몬스터
    // 상태 이상 (남은 시간, 초)
    stunTime: 0,          // 기절 (기사)
    shockTime: 0,         // 감전 (전설 번개술사)
    freezeTime: 0,        // 얼림 (전설 얼음술사)
    timeStopTime: 0,      // 시간 정지 (크로노아, 면역 무시)
    slows: [],            // 둔화 목록 [{ amount, time }] - 가장 강한 것 하나만 적용
    burnTime: 0,          // 화상 (아스칼) 남은 시간
    burnDps: 0,           // 화상 초당 피해
    burnSource: null,     // 화상을 건 유닛 (처치 기록용)
  };

  if (data.isBoss) setupBoss(m, data, hpWave);
  game.monsters.push(m);
  return m;
}

function isBoss(m) {
  return getMonsterData(m).isBoss === true;
}

// 기절/감전/얼림/시간 정지 중이면 멈춤
function isStopped(m) {
  return m.stunTime > 0 || m.shockTime > 0 || m.freezeTime > 0 || m.timeStopTime > 0;
}

// 지금 적용 중인 둔화 (여러 개면 가장 강한 것)
function getSlowAmount(m) {
  return m.slows.reduce((max, s) => Math.max(max, s.amount), 0);
}

function getMonsterSpeed(m) {
  if (isStopped(m)) return 0;
  let speed = m.speed * (1 - getSlowAmount(m));
  // 고대 드래곤 분노: 체력이 낮으면 빨라짐
  const a = getMonsterData(m).ability;
  if (a && a.enrageBelow && m.hp / m.maxHp <= a.enrageBelow) speed *= a.enrageSpeedMul;
  return speed * mulAug("monsterSpeedMul"); // 시간 왜곡 증강
}

// 상태 이상 시간 줄이기
function updateMonsterStatus(m, dt) {
  m.stunTime = Math.max(0, m.stunTime - dt);
  m.shockTime = Math.max(0, m.shockTime - dt);
  m.freezeTime = Math.max(0, m.freezeTime - dt);
  m.timeStopTime = Math.max(0, m.timeStopTime - dt);
  for (const s of m.slows) s.time -= dt;
  m.slows = m.slows.filter((s) => s.time > 0);

  // 화상: 남은 시간만큼만 초당 피해
  if (m.burnTime > 0) {
    const burn = Math.min(dt, m.burnTime);
    m.burnTime -= dt;
    dealDamage(m, m.burnDps * burn, m.burnSource, true);
  }
}

// 화상 걸기: 더 강한 화상이면 교체, 같거나 약하면 시간만 갱신
function applyBurn(m, dps, duration, source) {
  if (dps >= m.burnDps || m.burnTime <= 0) {
    m.burnDps = dps;
    m.burnSource = source;
  }
  m.burnTime = Math.max(m.burnTime, duration);
}

// 둔화 걸기: 여러 개가 걸려도 더하지 않고 getSlowAmount가 가장 센 것 하나만 적용
// 같은 세기의 둔화를 다시 맞으면 지속 시간만 새로 갱신 (센 둔화가 끝나면 남아 있던 약한 둔화가 적용됨)
function applySlow(m, amount, duration) {
  if (getMonsterData(m).immuneSlow) return; // 얼음 거인: 둔화 면역
  const same = m.slows.find((s) => s.amount === amount);
  if (same) same.time = duration;
  else m.slows.push({ amount, time: duration });
}

// 얼림 걸기 (얼림 면역이면 무시)
function applyFreeze(m, duration) {
  if (getMonsterData(m).immuneFreeze) return; // 얼음 거인: 얼림 면역
  m.freezeTime = Math.max(m.freezeTime, duration);
}

// 받는 피해 배율 (리치 영혼 흡수 방어력, 드래곤 비늘 갑옷)
function getDamageTakenMul(m) {
  let mul = 1;
  if (m.armor) mul *= 1 - m.armor;
  const a = getMonsterData(m).ability;
  if (a && a.armorBelow && m.hp / m.maxHp <= a.armorBelow) mul *= 1 - a.armorReduction;
  return mul;
}

// 피해 주기: 체력이 0 이하면 처치
// source: 피해를 준 유닛 (레온하르트 처치 보너스용, 없으면 null)
// tick: 화상/불길처럼 매 프레임 조금씩 들어가는 피해 (화면 숫자 표시용)
function dealDamage(m, amount, source = null, tick = false) {
  if (m.gone) return;
  if (isBoss(m)) amount *= 1 + sumAug("bossDamage"); // 보스 사냥꾼 증강
  const dealt = amount * getDamageTakenMul(m);
  m.hp -= dealt;
  emitVfx("hit", { m, amount: dealt, tick });
  if (m.hp <= 0) {
    killMonster(m, source);
  } else if (isBoss(m)) {
    checkBossHpTriggers(m);
  }
}

// 바로 처치 (녹스 즉사 등)
function killMonster(m, source = null) {
  if (m.gone) return;
  m.hp = 0;
  m.gone = true;
  emitVfx("kill", { m });
  onMonsterKilled(m, source);
}

// 몬스터가 출구에 도달: 생명력 감소 후 사라짐 (세라피나 보호막이 있으면 막음)
function monsterEscaped(m) {
  if (m.gone) return;
  const data = getMonsterData(m);
  m.gone = true;
  if (isBoss(m)) m.escaped = true;

  // 생명력 감소량 (응급 처치 증강이면 보스는 줄어듦)
  let lifeDamage = data.lifeDamage;
  if (isBoss(m)) {
    const reduced = getAugmentEffects().filter((e) => e.bossLifeDamage !== undefined).map((e) => e.bossLifeDamage);
    if (reduced.length > 0) lifeDamage = Math.min(lifeDamage, ...reduced);
  }

  // 개발자 모드 무적: 생명력이 줄지 않음
  if (game.debugInvincible) {
    addEffect({ type: "text", text: "무적", x: m.x - 0.5, y: m.y - 0.6, color: "#a8acc4", time: BALANCE.effects.text });
    return;
  }

  if (isShieldReady()) {
    game.shieldsUsed += 1;
    pushSfx("shield");
    addEffect({ type: "text", text: "🛡️ 보호막!", x: m.x - 0.5, y: m.y - 0.6, color: "#fff3a0", time: BALANCE.effects.text * 2 });
    pushEvent("성녀의 보호막이 생명력 -" + lifeDamage + "을(를) 막았습니다", "#fff3a0", BALANCE.messages.boss);
    return;
  }

  game.life -= lifeDamage;
  // 성 피해 소리와 흔들림 (보이고 들리기만 함): 보스(제한 시간 직행 포함) / 엘리트 / 그 외
  const hitKind = isBoss(m) ? "boss" : m.type === "elite" ? "elite" : "normal";
  pushSfx("castleHit_" + hitKind);
  emitVfx("castleHit", { kind: hitKind });
  if (isBoss(m)) {
    pushEvent(data.name + "이(가) 출구에 도달했습니다! 생명력 -" + lifeDamage, "#ff5a5a", BALANCE.messages.boss);
  }
}

// ---------- 보스 ----------

// 보스 등장 시 준비: 제한 시간, 능력 타이머
// wave: 경고 문구에 쓸 웨이브 번호 (개발자 모드 소환은 원래 보스 웨이브)
function setupBoss(m, data, wave) {
  const a = data.ability;
  m.summonsDone = 0;                         // 고블린 족장: 이미 소환한 횟수
  m.armor = 0;                               // 리치: 영혼 흡수로 쌓인 피해 감소
  m.skillTimer = a.freezeInterval || a.curseInterval || a.breathInterval || 0; // 주기 능력 타이머
  game.boss = m;
  game.bossTimer = BALANCE.boss.timeLimit;
  pushSfx("bossWarning");
  emitVfx("bossWarning", { wave, name: data.name });
  pushEvent("보스 등장: " + data.name + "!", data.color, BALANCE.messages.boss);
}

// 고블린 족장: 체력이 정해진 비율 아래로 내려갈 때마다 졸개 소환
// 졸개는 바로 만들지 않고 minionQueue에 넣어 summonInterval초마다 1마리씩 나오게 한다 (updateMinionQueue)
function checkBossHpTriggers(m) {
  const a = getMonsterData(m).ability;
  if (!a.summonAt) return;
  while (m.summonsDone < a.summonAt.length && m.hp / m.maxHp <= a.summonAt[m.summonsDone]) {
    if (game.minionQueue.length === 0) game.minionTimer = 0; // 대기 중 졸개가 없으면 첫 졸개는 바로
    for (let i = 0; i < a.summonCount; i++) game.minionQueue.push({ type: a.summonType, from: m });
    m.summonsDone += 1;
    emitVfx("bossSummon", { m });
    addEffect({ type: "text", text: "졸개 소환!", x: m.x, y: m.y - 0.7, color: "#9be36a", time: BALANCE.effects.text });
    pushEvent(getMonsterData(m).name + "이(가) 졸개 " + a.summonCount + "마리를 불렀습니다!", "#9be36a");
  }
}

// 대기 중 졸개를 간격마다 1마리씩 등장시킴 (보스가 죽었으면 보스가 죽은 자리에서)
function updateMinionQueue(dt) {
  if (game.minionQueue.length === 0) return;
  game.minionTimer -= dt;
  while (game.minionQueue.length > 0 && game.minionTimer <= 0) {
    const q = game.minionQueue.shift();
    spawnMonster(q.type, q.from);
    game.minionTimer += getMonsterData(q.from).ability.summonInterval;
  }
}

// 몬스터가 죽었을 때: 레온하르트 처치 보너스, 보스 처치 처리, 리치 영혼 흡수
function onMonsterKilled(m, source = null) {
  pushSfx(isBoss(m) ? "bossDefeat" : "kill");
  // 레온하르트: 처치할 때마다 공격력 증가 (최대치까지)
  if (source && source.grade === "mythic" && source.type === "leonhart") {
    const a = getAbility(source);
    source.killBonus = Math.min(a.maxKillBonus, (source.killBonus || 0) + a.killBonus);
  }

  if (isBoss(m)) {
    const data = getMonsterData(m);
    if (game.wave >= BALANCE.wave.totalWaves) {
      game.finalBossKilled = true;
      pushEvent(data.name + " 처치!", "#ffd76a", BALANCE.messages.boss);
    } else {
      // 증강 선택은 웨이브가 끝나 골드를 받은 뒤 (checkWaveEnd). 웨이브 밖(개발자 소환)이면 바로
      if (game.waveActive) {
        pushEvent(data.name + " 처치! 웨이브가 끝나면 증강을 선택합니다", "#ffd76a", BALANCE.messages.boss);
        game.pendingAugment = true;
      } else {
        pushEvent(data.name + " 처치! 증강을 선택하세요", "#ffd76a", BALANCE.messages.boss);
        openAugmentChoice();
      }
    }
    return;
  }

  // 리치 영혼 흡수: 근처에서 몬스터가 죽으면 회복 + 피해 감소
  const boss = game.boss;
  if (!boss || boss.gone) return;
  const a = getMonsterData(boss).ability;
  if (!a.absorbRange) return;
  if (Math.hypot(m.x - boss.x, m.y - boss.y) > a.absorbRange) return;

  boss.hp = Math.min(boss.maxHp, boss.hp + boss.maxHp * a.absorbHeal);
  boss.armor = Math.min(a.maxArmor, boss.armor + a.absorbArmor);
  emitVfx("soul", { x: m.x, y: m.y, boss });
  addEffect({ type: "text", text: "영혼 흡수", x: boss.x, y: boss.y - 0.7, color: "#c89bff", time: BALANCE.effects.text });
}

// 유닛 공격 불가 걸기 (얼음 거인 얼림, 리치 저주, 드래곤 화염)
function disableUnit(unit, duration, kind) {
  if (duration >= (unit.disabledTime || 0)) {
    unit.disabledTime = duration;
    unit.disabledKind = kind;
  }
}

// 보스 제한 시간과 주기 능력
function updateBoss(dt) {
  const boss = game.boss;
  if (!boss || boss.gone) return;
  const data = getMonsterData(boss);
  const a = data.ability;

  // 제한 시간이 끝나면 바로 출구로
  game.bossTimer -= dt;
  if (game.bossTimer <= 0) {
    game.bossTimer = 0;
    pushEvent("제한 시간 종료! " + data.name + "이(가) 출구로 돌진합니다", "#ff5a5a", BALANCE.messages.boss);
    monsterEscaped(boss);
    return;
  }

  if (!boss.skillTimer) return;
  boss.skillTimer -= dt;
  if (boss.skillTimer > 0) return;

  // 얼음 거인: 주변 유닛 하나 얼림 (범위 안에 없으면 들어올 때까지 대기)
  if (a.freezeInterval) {
    const near = getAllPlacedUnits().filter((p) => Math.hypot(p.x - boss.x, p.y - boss.y) <= a.freezeRange);
    if (near.length === 0) return;
    const target = pickRandom(near);
    disableUnit(target.unit, a.freezeDuration, "freeze");
    emitVfx("bossFreeze", { boss, x: target.x, y: target.y });
    addEffect({ type: "text", text: "얼림!", x: target.x, y: target.y - 0.5, color: "#8fd8ff", time: BALANCE.effects.text });
    boss.skillTimer = a.freezeInterval;
  }

  // 리치: 랜덤 유닛 하나 저주
  if (a.curseInterval) {
    const all = getAllPlacedUnits();
    if (all.length === 0) return;
    const target = pickRandom(all);
    disableUnit(target.unit, a.curseDuration, "curse");
    emitVfx("bossCurse", { boss, x: target.x, y: target.y });
    addEffect({ type: "text", text: "저주!", x: target.x, y: target.y - 0.5, color: "#c89bff", time: BALANCE.effects.text });
    boss.skillTimer = a.curseInterval;
  }

  // 고대 드래곤: 배치 칸 가로 한 줄 화염 (유닛이 있는 줄 중에서)
  if (a.breathInterval) {
    const occupiedRows = [...new Set(game.slots.filter((s) => s.units.length > 0).map((s) => s.row))];
    if (occupiedRows.length === 0) return;
    const row = pickRandom(occupiedRows);
    for (const slot of game.slots) {
      if (slot.row !== row) continue;
      for (const unit of slot.units) disableUnit(unit, a.breathDuration, "burn");
    }
    addEffect({ type: "rowFire", row, time: BALANCE.effects.rowFire });
    emitVfx("dragonBreath", { boss, row });
    pushEvent(data.name + "의 화염 숨결!", "#ff8a3a");
    boss.skillTimer = a.breathInterval;
  }
}

// ---------- 증강 ----------

function getAugment(id) {
  return BALANCE.augments.list.find((a) => a.id === id);
}

// 고른 증강들의 효과 목록
function getAugmentEffects() {
  return game.augments.map((id) => getAugment(id).effect);
}

// 고른 증강들의 효과 값 더하기 / 곱하기 / 가장 큰 값 (없으면 0 / 1 / 0)
function sumAug(key) {
  return getAugmentEffects().reduce((sum, e) => sum + (typeof e[key] === "number" ? e[key] : 0), 0);
}
function mulAug(key) {
  return getAugmentEffects().reduce((mul, e) => mul * (typeof e[key] === "number" ? e[key] : 1), 1);
}
function maxAug(key) {
  return getAugmentEffects().reduce((max, e) => Math.max(max, typeof e[key] === "number" ? e[key] : 0), 0);
}

// 유닛 공격력 증강 합 (전체 + 종류별 + 등급별 + 신화)
function getAugmentDamageBonus(unit) {
  let bonus = 0;
  for (const e of getAugmentEffects()) {
    if (e.allDamage) bonus += e.allDamage;
    if (e.unitDamage && unit.grade !== "mythic" && e.unitDamage[unit.type]) bonus += e.unitDamage[unit.type];
    if (e.gradeDamage && e.gradeDamage[unit.grade]) bonus += e.gradeDamage[unit.grade];
    if (e.mythicDamage && unit.grade === "mythic") bonus += e.mythicDamage;
  }
  return bonus;
}

// 증강 등급 뽑기 (실버/골드/프리즘). 정해진 웨이브까지 프리즘이 한 번도 없었으면 프리즘 확정
function rollAugmentTier() {
  const cfg = BALANCE.augments;
  if (!game.prismOffered && game.wave >= cfg.prismGuaranteeWave) return "prism";
  const entries = Object.entries(cfg.tierChance);
  const total = entries.reduce((s, [, c]) => s + c, 0);
  let roll = Math.random() * total;
  for (const [tier, c] of entries) {
    roll -= c;
    if (roll < 0) return tier;
  }
  return entries[entries.length - 1][0];
}

// 그 등급에서 카드 뽑기: 이미 고른 증강과 exclude(방금 본 카드)는 빼고 무작위
// 후보가 모자라면 방금 본 카드로 채움 (이미 고른 증강은 절대 안 나옴)
function drawAugmentCards(tier, exclude = []) {
  const count = BALANCE.augments.choiceCount;
  const available = BALANCE.augments.list.filter((a) => a.tier === tier && !game.augments.includes(a.id));
  const fresh = shuffle(available.filter((a) => !exclude.includes(a.id)));
  const seen = shuffle(available.filter((a) => exclude.includes(a.id)));
  return [...fresh, ...seen].slice(0, count).map((a) => a.id);
}

// 증강 선택 화면 열기 (게임이 멈춤)
function openAugmentChoice() {
  const tier = rollAugmentTier();
  if (tier === "prism") game.prismOffered = true;
  pushSfx("augmentOpen");
  game.augmentChoice = {
    tier,
    cards: drawAugmentCards(tier),
    rerollsLeft: BALANCE.augments.rerolls,
  };
}

// 전체 새로고침: 등급은 그대로, 방금 본 3장은 빼고 다시 뽑기
function rerollAugments() {
  const choice = game.augmentChoice;
  if (!choice || choice.rerollsLeft <= 0) return false;
  choice.cards = drawAugmentCards(choice.tier, choice.cards);
  choice.rerollsLeft -= 1;
  pushSfx("reroll");
  return true;
}

// 증강 고르기: 효과 적용 후 선택 화면 닫기 (게임 재개)
function chooseAugment(id) {
  const choice = game.augmentChoice;
  if (!choice || !choice.cards.includes(id)) return false;
  game.augments.push(id);
  pushSfx("augmentPick");
  game.augmentChoice = null;
  applyInstantAugment(getAugment(id));
  return true;
}

// 고르는 즉시 일어나는 효과 (골드, 생명력, 유닛 획득, 생명력 절반)
// 나머지 효과는 getUnitStats, getAbility 등에서 고른 증강 목록을 보고 계산한다
function applyInstantAugment(aug) {
  const e = aug.effect;
  const tierColor = BALANCE.augments.tiers[aug.tier].color;
  if (e.gold) game.gold += e.gold;
  if (e.life) {
    game.life += e.life;
    game.maxLife += e.life; // 단단한 성벽: 최대 생명력도 같이 늘어남
  }
  if (e.halveLife) game.life = Math.max(1, Math.floor(game.life / 2));
  if (e.grantUnit) {
    const r = grantRandomUnit(e.grantUnit);
    const name = BALANCE.grades[r.unit.grade].name + " " + getUnitDisplayName(r.unit);
    if (r.slot && r.merged) {
      const m = r.merged;
      pushEvent(aug.name + ": " + name + " 획득 → 합성! " + BALANCE.grades[m.newUnit.grade].name + " " + getUnitDisplayName(m.newUnit), tierColor);
    } else if (r.slot) {
      if (r.unit.grade !== "mythic") pushEvent(aug.name + ": " + name + " 획득!", tierColor);
    } else {
      pushEvent(aug.name + ": 자리가 없어 " + name + " 대신 " + r.gold + "골드 획득", tierColor);
    }
    return;
  }
  pushEvent("증강 획득: " + aug.name, tierColor);
}

// ---------- 테스트용 (DEBUG) ----------

// 증강 선택 화면 바로 열기
function debugOpenAugment() {
  if (!canAct()) return false;
  openAugmentChoice();
  return true;
}

// 원하는 웨이브로 이동: 다음에 시작하는 웨이브가 wave가 된다 (지금 웨이브 몬스터는 정리)
function debugJumpToWave(wave) {
  if (!canAct()) return false;
  wave = Math.floor(wave);
  if (!(wave >= 1 && wave <= BALANCE.wave.totalWaves)) return false;
  game.wave = wave - 1;
  game.waveActive = false;
  game.pendingAugment = false;
  game.monsters = [];
  game.projectiles = [];
  game.fires = [];
  game.spawnQueue = [];
  game.minionQueue = [];
  game.boss = null;
  return true;
}

function debugAddGold() {
  game.gold += BALANCE.debug.goldAmount;
}

// 고른 유닛 무료 소환 (자리 찾기는 일반 소환과 같음). 결과: null (불가) | { unit, slot, merged } (slot이 null이면 자리 없음)
function debugSummonUnit(typeKey, gradeKey) {
  if (!canAct()) return null;
  const unit = createUnit(typeKey, gradeKey);
  const slot = findPlaceSlot(unit);
  if (!slot) return { unit, slot: null, merged: null };
  const merged = placeNewUnit(slot, unit);
  if (gradeKey === "mythic") announceMythic(unit);
  return { unit, slot, merged };
}

// 보스 바로 등장 (체력은 원래 그 보스 웨이브 기준)
function debugSpawnBoss(bossKey) {
  if (!canAct()) return null;
  const bossWave = Number(Object.keys(BALANCE.boss.waves).find((w) => BALANCE.boss.waves[w] === bossKey));
  return spawnMonster(bossKey, null, bossWave);
}

// ---------- 신화 ----------

// 신화 등장 알림 (ui.js가 화면 번쩍임 + 큰 문구로 표시)
function announceMythic(unit) {
  pushSfx("summon_mythic");
  game.events.push({
    text: "신화 등장! " + getUnitData(unit).name,
    color: BALANCE.grades.mythic.color,
    duration: BALANCE.effects.mythicBanner,
    big: true,
  });
}

// 배치된 신화 중 그 종류가 있는지
function hasMythic(typeKey) {
  return game.slots.some((s) => s.units.some((u) => u.grade === "mythic" && u.type === typeKey));
}

// 세라피나: 전체 유닛 공격력 증가 (여러 명이어도 한 번만)
function getSeraphinaBonus() {
  return hasMythic("seraphina") ? BALANCE.mythicUnits.seraphina.ability.allDamageBonus : 0;
}

// 세라피나 보호막: 이번 웨이브에 남은 횟수
function getShieldsLeft() {
  if (!hasMythic("seraphina")) return 0;
  return Math.max(0, BALANCE.mythicUnits.seraphina.ability.lifeShieldPerWave - (game.shieldsUsed || 0));
}

function isShieldReady() {
  return getShieldsLeft() > 0;
}

// 길 위 진행 거리 → 좌표 (아스칼 브레스 범위 그리기용)
function getPathPoint(progress) {
  const path = BALANCE.map.path;
  let left = Math.max(0, progress);
  for (let i = 0; i < path.length - 1; i++) {
    const ax = path[i].col + 0.5, ay = path[i].row + 0.5;
    const bx = path[i + 1].col + 0.5, by = path[i + 1].row + 0.5;
    const len = Math.hypot(bx - ax, by - ay);
    if (left <= len) return { x: ax + (bx - ax) * (left / len), y: ay + (by - ay) * (left / len) };
    left -= len;
  }
  const last = path[path.length - 1];
  return { x: last.col + 0.5, y: last.row + 0.5 };
}

// 아스칼: 대상 앞뒤 길 구간의 모든 몬스터에게 피해 + 화상
function castDragonBreath(p) {
  const a = p.ability;
  const half = a.breathLength / 2;
  const from = p.target.progress - half;
  const to = p.target.progress + half;
  const victims = game.monsters.filter((m) => !m.gone && m.progress >= from && m.progress <= to);
  for (const m of victims) {
    dealDamage(m, p.damage, p.unit);
    if (!m.gone) applyBurn(m, p.damage * a.burnDpsRatio, a.burnDuration, p.unit);
  }
  addEffect({ type: "breath", from, to, time: BALANCE.effects.breath });
}

// 크로노아: 맵 전체 몬스터 정지 (보스는 짧게, 면역 무시)
function castTimeStop(unit) {
  const a = getAbility(unit);
  for (const m of game.monsters) {
    if (m.gone) continue;
    const duration = isBoss(m) ? a.bossStopDuration : a.stopDuration;
    m.timeStopTime = Math.max(m.timeStopTime, duration);
  }
  addEffect({ type: "timeStop", time: a.stopDuration });
  emitVfx("timeStop", { unit });
  pushSfx("timeStop");
  pushEvent("시간 정지!", BALANCE.mythicUnits.chronoa.color);
}

// 녹스: 맞은 몬스터 체력이 기준 이하면 즉사 (보스 제외)
function tryExecute(p) {
  const m = p.target;
  if (m.gone || isBoss(m)) return;
  if (m.hp / m.maxHp > p.ability.executeBelow) return;
  addEffect({ type: "execute", x: m.x, y: m.y, time: BALANCE.effects.execute });
  addEffect({ type: "text", text: "즉사!", x: m.x, y: m.y - 0.5, color: "#c070ff", time: BALANCE.effects.text });
  pushSfx("execute");
  killMonster(m, p.unit);
}

// 몬스터 1마리를 dt초만큼 길을 따라 이동시킨다
function moveMonster(m, dt) {
  const path = BALANCE.map.path;
  let moveLeft = getMonsterSpeed(m) * dt; // 이번 프레임에 움직일 거리 (칸)

  // 꺾이는 지점을 지나쳐도 남은 거리만큼 계속 이동
  while (moveLeft > 0 && m.targetIndex < path.length) {
    const tx = path[m.targetIndex].col + 0.5;
    const ty = path[m.targetIndex].row + 0.5;
    const dx = tx - m.x;
    const dy = ty - m.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= moveLeft) {
      m.x = tx;
      m.y = ty;
      m.progress += dist;
      moveLeft -= dist;
      m.targetIndex += 1;
    } else {
      m.x += (dx / dist) * moveLeft;
      m.y += (dy / dist) * moveLeft;
      m.progress += moveLeft;
      moveLeft = 0;
    }
  }

  // 마지막 지점까지 도착하면 출구 도달
  if (m.targetIndex >= path.length) {
    m.reachedExit = true;
  }
}

// ---------- 배치 칸과 유닛 ----------

// 해당 칸 좌표의 배치 칸을 찾는다 (없으면 null)
function getSlotAt(col, row) {
  return game.slots.find((s) => s.col === col && s.row === row) || null;
}

function createUnit(typeKey, gradeKey) {
  // buff: 버퍼에게 받는 공격력·공속 증가 (매 프레임 다시 계산)
  // disabledTime / disabledKind: 공격 불가 남은 시간과 원인 ("freeze" 얼림, "curse" 저주, "burn" 화염)
  // killBonus: 레온하르트 처치 보너스, skillTimer: 크로노아 시간 정지까지 남은 시간
  const unit = { type: typeKey, grade: gradeKey, cooldown: 0, buff: 0, disabledTime: 0, disabledKind: null, killBonus: 0, skillTimer: 0 };
  unit.skillTimer = getAbility(unit).stopInterval || 0;
  return unit;
}

// 유닛의 특수 능력 수치 (일반·희귀 = normal, 영웅 = epic, 전설 = legendary, 신화 = 종류별 고유 능력)
// 증강으로 바뀐 수치까지 반영한 사본을 돌려준다 (원본 balance.js 데이터는 바꾸지 않음)
function getAbility(unit) {
  let base;
  if (unit.grade === "mythic") {
    base = BALANCE.mythicUnits[unit.type].ability;
  } else {
    const tiers = BALANCE.units[unit.type].ability;
    // 희귀는 rare 값이 있으면 그것, 없으면 일반과 같은 normal
    base = unit.grade === "legendary" ? tiers.legendary : unit.grade === "epic" ? tiers.epic
      : unit.grade === "rare" && tiers.rare ? tiers.rare : tiers.normal;
  }
  if (game.augments.length === 0) return base;

  const a = { ...base };
  if (unit.grade === "mythic") {
    if (a.stopInterval) a.stopInterval *= mulAug("mythicCooldownMul");
    return a;
  }
  switch (unit.type) {
    case "ice": {
      a.slow += sumAug("slowBonus");
      const extraFreeze = sumAug("iceFreezeChance");
      if (extraFreeze > 0) {
        a.freezeChance = (a.freezeChance || 0) + extraFreeze;
        a.freezeDuration = a.freezeDuration || maxAug("iceFreezeDuration");
      }
      break;
    }
    case "knight":
      a.stun += sumAug("stunBonus");
      break;
    case "bomber":
      a.splash += sumAug("splashBonus");
      break;
    case "lightning":
      a.chain += sumAug("chainBonus");
      break;
    // 버퍼: 전장의 함성(bufferMul)은 여러 버퍼를 더하고 상한을 적용한 뒤 updateBuffs에서 곱한다
    case "sniper": {
      const extraCrit = sumAug("critChanceBonus");
      if (extraCrit > 0) {
        a.critChance = (a.critChance || 0) + extraCrit;
        a.critMul = a.critMul || maxAug("critMul");
      }
      break;
    }
  }
  return a;
}

// 유닛의 종류 데이터 (신화는 mythicUnits, 나머지는 units에서)
function getUnitData(unit) {
  return unit.grade === "mythic" ? BALANCE.mythicUnits[unit.type] : BALANCE.units[unit.type];
}

// 화면에 보일 이름 (전설은 전설 이름)
function getUnitDisplayName(unit) {
  const data = getUnitData(unit);
  if (unit.grade === "legendary") return data.legendaryName;
  return data.name;
}

// 유닛의 실제 능력치
// 공격력: (기본 + 레온하르트 처치 보너스) × 등급 배율(신화는 1) × (1 + 강화) × (1 + 버프) × (1 + 세라피나) × (1 + 증강)
// 공속:   기본 × (1 + 능력 공속 증가) × (1 + 버프)
// upgradeBonus / seraphinaBonus / augmentBonus: 정보창 표시용
function getUnitStats(unit) {
  const data = getUnitData(unit);
  const ability = getAbility(unit);
  const mul = unit.grade === "mythic" ? 1 : BALANCE.grades[unit.grade].statMul;
  const upgradeBonus = getUpgradeBonus(unit.grade);
  const seraphinaBonus = getSeraphinaBonus();
  const augmentBonus = getAugmentDamageBonus(unit);
  const buff = unit.buff || 0;
  return {
    damage: (data.damage + (unit.killBonus || 0)) * mul * (1 + upgradeBonus) * (1 + buff) * (1 + seraphinaBonus) * (1 + augmentBonus),
    attackSpeed: data.attackSpeed * (1 + (ability.attackSpeedBonus || 0)) * (1 + buff),
    range: data.range,
    upgradeBonus,
    seraphinaBonus,
    augmentBonus,
  };
}

// ---------- 등급별 강화 ----------

function getUpgradeLevel(gradeKey) {
  return game.upgrades[gradeKey] || 0;
}

// 그 등급의 강화 공격력 증가 비율 (레벨 × 10%)
function getUpgradeBonus(gradeKey) {
  return getUpgradeLevel(gradeKey) * BALANCE.upgrade.damagePerLevel;
}

// 다음 강화 비용: (50 + 현재 레벨 × 30) × 증강 할인 (반올림)
function getUpgradeCost(gradeKey) {
  const base = BALANCE.upgrade.baseCost + getUpgradeLevel(gradeKey) * BALANCE.upgrade.costPerLevel;
  return Math.round(base * mulAug("upgradeCostMul"));
}

function isUpgradeMaxed(gradeKey) {
  return getUpgradeLevel(gradeKey) >= BALANCE.upgrade.maxLevel;
}

function canUpgrade(gradeKey) {
  return canAct() && !isUpgradeMaxed(gradeKey) && game.gold >= getUpgradeCost(gradeKey);
}

// 강화: 골드를 쓰고 레벨 +1. 성공하면 새 레벨, 실패하면 0
// 레벨은 등급에 붙어 있어서 이미 있는 유닛과 앞으로 나올 유닛 모두 적용된다
function upgradeGrade(gradeKey) {
  if (!canUpgrade(gradeKey)) return 0;
  game.gold -= getUpgradeCost(gradeKey);
  game.upgrades[gradeKey] += 1;
  return game.upgrades[gradeKey];
}

// ---------- 소환 ----------

// 지금 초반 확률표를 쓰는지: 진행 중인 웨이브(준비 시간이면 다음 웨이브) 번호가 earlyUntilWave 이하
function isEarlySummonPhase() {
  const wave = game.waveActive ? game.wave : game.wave + 1;
  return wave <= BALANCE.earlySummon.earlyUntilWave;
}

// 증강 적용 전 기본 확률표 {등급: %} (초반이면 초반 확률, 아니면 grades의 chance)
function getBaseSummonChances() {
  if (isEarlySummonPhase()) return { ...BALANCE.earlySummon.chances };
  const chances = {};
  for (const [key, g] of Object.entries(BALANCE.grades)) chances[key] = g.chance;
  return chances;
}

// 지금 소환 확률표 {등급: %} - 증강으로 늘어난 만큼 일반 확률에서 뺀다
// 순서: 운명의 주사위(값 지정) → 도박사의 계약(신화 배율) → 행운의 동전(희귀 이상 +%p, 원래 비율대로 나눔)
function getSummonChances() {
  const chances = getBaseSummonChances();

  for (const e of getAugmentEffects()) {
    if (e.setChance) Object.assign(chances, e.setChance);
  }
  chances.mythic *= mulAug("mythicChanceMul");

  const rareUp = sumAug("rareUpChance");
  if (rareUp > 0) {
    const upper = Object.keys(chances).filter((k) => k !== "common");
    const upperTotal = upper.reduce((s, k) => s + chances[k], 0);
    for (const k of upper) chances[k] += rareUp * (chances[k] / upperTotal);
  }

  const others = Object.keys(chances).filter((k) => k !== "common").reduce((s, k) => s + chances[k], 0);
  chances.common = Math.max(0, 100 - others);
  return chances;
}

// 확률표에 따라 등급 하나를 뽑는다
function rollGrade() {
  const entries = Object.entries(getSummonChances());
  const total = entries.reduce((sum, [, c]) => sum + c, 0);
  let roll = Math.random() * total;
  for (const [key, c] of entries) {
    roll -= c;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0]; // 소수점 오차 대비
}

// 소환 비용 (할인 소환 증강이면 그 값)
function getSummonCost() {
  const costs = getAugmentEffects().filter((e) => e.summonCost !== undefined).map((e) => e.summonCost);
  return costs.length > 0 ? Math.min(...costs) : BALANCE.gold.summonCost;
}

// 등급에 맞는 유닛 종류를 랜덤으로 뽑는다
function rollUnitType(gradeKey) {
  const pool = gradeKey === "mythic" ? BALANCE.mythicUnits : BALANCE.units;
  return pickRandom(Object.keys(pool));
}

function getEmptySlots() {
  return game.slots.filter((s) => s.units.length === 0);
}

// 같은 캐릭터 = 같은 종류 + 같은 등급 (이런 유닛끼리만 한 칸에 들어간다)
function isSameCharacter(a, b) {
  return a.type === b.type && a.grade === b.grade;
}

// 이 등급이 합성될 수 있는지 (전설, 신화는 안 됨)
function canMergeGrade(gradeKey) {
  return !!BALANCE.grades[gradeKey].mergeInto;
}

// 유닛을 이 칸에 넣으면 어떻게 되는지
// action: "move" (들어감) | "merge" (합성) | "invalid" (못 들어감, reason에 이유)
function getSlotFit(slot, unit) {
  const others = slot.units;
  if (others.length === 0) return { action: "move" };
  if (!isSameCharacter(others[0], unit)) {
    return { action: "invalid", reason: "같은 캐릭터(종류와 등급이 같은 유닛)만 한 칸에 둘 수 있습니다" };
  }
  if (others.length < BALANCE.placement.maxPerSlot) return { action: "move" };
  if (!canMergeGrade(unit.grade)) {
    return { action: "invalid", reason: BALANCE.grades[unit.grade].name + " 등급은 더 이상 합성되지 않습니다" };
  }
  return { action: "merge" };
}

// 새로 받은 유닛(소환, 증강 보상)이 들어갈 칸 (없으면 null)
// 순서: (1) 빈 칸 → (2) 같은 캐릭터가 덜 찬 칸 → (3) 같은 캐릭터가 꽉 찬 칸 (들어가면서 합성)
function findPlaceSlot(unit) {
  const empty = getEmptySlots();
  if (empty.length > 0) return pickRandom(empty);
  const same = game.slots.filter((s) => s.units.length > 0 && isSameCharacter(s.units[0], unit));
  const partial = same.filter((s) => s.units.length < BALANCE.placement.maxPerSlot);
  if (partial.length > 0) return pickRandom(partial);
  if (canMergeGrade(unit.grade) && same.length > 0) return pickRandom(same);
  return null;
}

// 합성: 칸에 있는 유닛들 + 들어온 유닛 → 다음 등급 랜덤 유닛 1명 (칸에는 새 유닛만 남음)
// 결과: { newUnit, doubled (이중 합성), refund (숙련된 합성으로 돌려받은 재료, grantUnit 결과) }
function mergeIntoSlot(slot, unit) {
  const materials = [...slot.units, unit];
  const result = {};

  // 이중 합성: 확률로 한 단계 더 (최대 전설 = 더 합성 안 되는 등급에서 멈춤)
  let nextGrade = BALANCE.grades[unit.grade].mergeInto;
  const doubleChance = sumAug("doubleMergeChance");
  if (doubleChance > 0 && canMergeGrade(nextGrade) && Math.random() < doubleChance) {
    nextGrade = BALANCE.grades[nextGrade].mergeInto;
    result.doubled = true;
  }

  const newUnit = createUnit(rollUnitType(nextGrade), nextGrade);
  slot.units = [newUnit];
  result.newUnit = newUnit;

  // 숙련된 합성: 확률로 재료 1명을 돌려받음 (받는 자리도 같은 순서로 찾음)
  const refundChance = sumAug("mergeRefundChance");
  if (refundChance > 0 && Math.random() < refundChance) {
    const material = pickRandom(materials);
    result.refund = grantUnit(createUnit(material.type, material.grade));
  }
  return result;
}

// 새 유닛을 칸에 넣기 (들어가거나 합성). 결과: 합성이면 mergeIntoSlot 결과, 아니면 null
function placeNewUnit(slot, unit) {
  if (getSlotFit(slot, unit).action === "merge") return mergeIntoSlot(slot, unit);
  slot.units.push(unit);
  return null;
}

// 소환 버튼을 누를 수 있는지: 게임 진행 중 + 골드 충분
// (자리는 뽑힌 유닛에 따라 달라서, 소환한 뒤에 찾고 없으면 취소)
function canSummon() {
  return canAct() && game.gold >= getSummonCost();
}

// 유닛 1명을 받아서 배치 (증강 보상 등). 놓을 칸이 없으면 판매 가격만큼 골드로 지급
// 결과: { unit, slot, gold, merged } (slot이 null이면 골드로 받음, merged는 들어가면서 합성된 경우)
function grantUnit(unit) {
  const slot = findPlaceSlot(unit);
  if (!slot) {
    const gold = getSellPrice(unit);
    game.gold += gold;
    return { unit, slot: null, gold, merged: null };
  }
  const merged = placeNewUnit(slot, unit);
  if (unit.grade === "mythic") announceMythic(unit);
  return { unit, slot, gold: 0, merged };
}

// 그 등급의 랜덤 유닛 1명 받기
function grantRandomUnit(gradeKey) {
  return grantUnit(createUnit(rollUnitType(gradeKey), gradeKey));
}

// 소환: 등급/종류 뽑기 → 넣을 칸 찾기 → 골드 소모 후 배치
// 결과: null (소환 불가) | { unit, slot, merged } (slot이 null이면 자리가 없어 취소, 골드는 쓰지 않음)
function summonUnit() {
  if (!canSummon()) return null;

  const gradeKey = rollGrade();
  const unit = createUnit(rollUnitType(gradeKey), gradeKey);
  const slot = findPlaceSlot(unit);
  if (!slot) return { unit, slot: null, merged: null };

  game.gold -= getSummonCost();
  const merged = placeNewUnit(slot, unit);
  if (gradeKey === "mythic") announceMythic(unit);
  return { unit, slot, merged };
}

// ---------- 이동 / 합성 / 판매 ----------

// 유닛이 들어 있는 칸 (없으면 null)
function findSlotOfUnit(unit) {
  return game.slots.find((s) => s.units.includes(unit)) || null;
}

function removeFromSlot(slot, unit) {
  slot.units = slot.units.filter((u) => u !== unit);
}

// 유닛을 다른 칸에 놓으면 어떻게 되는지 미리 판정
// action: "none" (제자리) | "move" (이동) | "merge" (합성) | "swap" (다른 캐릭터 칸과 맞바꿈) | "invalid" (불가, reason에 이유)
function getDropResult(fromSlot, unit, toSlot) {
  if (isGameEnded()) return { action: "invalid", reason: "게임이 끝났습니다" };
  if (game.augmentChoice) return { action: "invalid", reason: "증강을 먼저 선택하세요" };
  if (fromSlot === toSlot) return { action: "none" };
  if (toSlot.units.length > 0 && !isSameCharacter(toSlot.units[0], unit)) return { action: "swap" };
  return getSlotFit(toSlot, unit);
}

// 유닛을 다른 칸으로 옮긴다. 같은 캐릭터가 꽉 찬 칸이면 합성 → 다음 등급 랜덤 유닛 1명
// 결과는 getDropResult와 같고, 합성이면 newUnit에 새 유닛이 들어 있다
// 증강: doubled (이중 합성으로 두 단계 상승), refund (숙련된 합성으로 돌려받은 재료, grantUnit 결과)
function moveUnit(fromSlot, unit, toSlot) {
  const result = getDropResult(fromSlot, unit, toSlot);

  if (result.action === "move") {
    removeFromSlot(fromSlot, unit);
    toSlot.units.push(unit);
  } else if (result.action === "merge") {
    removeFromSlot(fromSlot, unit);
    Object.assign(result, mergeIntoSlot(toSlot, unit));
  } else if (result.action === "swap") {
    // 두 칸의 유닛 1~2명을 통째로 맞바꿈 (위치·사거리·버프는 매 프레임 칸 기준으로 다시 계산됨)
    const temp = fromSlot.units;
    fromSlot.units = toSlot.units;
    toSlot.units = temp;
  }
  return result;
}

// 판매 가격 (고블린 상인 증강이면 배율, 반올림)
function getSellPrice(unit) {
  return Math.round(BALANCE.grades[unit.grade].sellPrice * mulAug("sellPriceMul"));
}

// 판매: 칸에서 빼고 골드 지급
// 결과: 받은 골드 (실패하면 0). 연금술사 증강으로 유닛을 받으면 game.lastSellCopy에 grantUnit 결과
function sellUnit(unit) {
  game.lastSellCopy = null;
  if (!canAct()) return 0;
  const slot = findSlotOfUnit(unit);
  if (!slot) return 0;

  removeFromSlot(slot, unit);
  const price = getSellPrice(unit);
  game.gold += price;
  pushSfx("sell"); // 판매는 모두 이 함수를 거치므로 동전 소리도 여기서

  // 연금술사: 확률로 같은 등급 랜덤 유닛 1명 (칸이 없으면 판매 가격만큼 골드)
  const copyChance = sumAug("sellCopyChance");
  if (copyChance > 0 && Math.random() < copyChance) {
    game.lastSellCopy = grantRandomUnit(unit.grade);
  }
  return price;
}

// 칸 안에서 유닛의 위치 (1명이면 칸 중앙, 2명이면 좌우로 나란히)
function getUnitPos(slot, index) {
  const cx = slot.col + 0.5;
  const cy = slot.row + 0.5;
  if (slot.units.length < 2) return { x: cx, y: cy };
  return { x: cx + (index === 0 ? -SLOT_PAIR_OFFSET : SLOT_PAIR_OFFSET), y: cy };
}

// 확인용: 소환 확률을 n번 시뮬레이션해서 콘솔에 표로 출력 (게임 상태는 바뀌지 않음)
function simulateSummons(n = BALANCE.debug.summonSimCount) {
  const gradeCount = {};
  const typeCount = {};
  for (const key of Object.keys(BALANCE.grades)) gradeCount[key] = 0;

  for (let i = 0; i < n; i++) {
    const gradeKey = rollGrade();
    gradeCount[gradeKey] += 1;
    const typeKey = rollUnitType(gradeKey);
    const pool = gradeKey === "mythic" ? BALANCE.mythicUnits : BALANCE.units;
    const name = pool[typeKey].name;
    typeCount[name] = (typeCount[name] || 0) + 1;
  }

  const chances = getSummonChances(); // 증강이 반영된 지금 확률
  const tableName = isEarlySummonPhase() ? "초반 확률" : "기본 확률";
  console.log("===== 소환 확률 시뮬레이션 (" + n + "번, " + tableName + ") =====");
  console.table(Object.entries(BALANCE.grades).map(([key, g]) => ({
    등급: g.name,
    횟수: gradeCount[key],
    "실제(%)": (gradeCount[key] / n * 100).toFixed(1),
    "설정(%)": Math.round(chances[key] * 100) / 100,
  })));
  console.table(Object.entries(typeCount).map(([name, count]) => ({ 유닛: name, 횟수: count })));
  return gradeCount;
}

// ---------- 전투 ----------

// (x, y)에서 반지름 안에 있는 살아 있는 몬스터들
function monstersInRange(x, y, range) {
  return game.monsters.filter((m) => !m.gone && Math.hypot(m.x - x, m.y - y) <= range);
}

// 사거리 안 몬스터 중 출구에 가까운 순서로 최대 count마리
function findTargets(x, y, range, count) {
  return monstersInRange(x, y, range)
    .sort((a, b) => b.progress - a.progress)
    .slice(0, count);
}

function addEffect(effect) {
  effect.maxTime = effect.time;
  game.effects.push(effect);
}

// 모든 유닛의 위치 목록 [{ slot, unit, x, y }]
function getAllPlacedUnits() {
  const list = [];
  for (const slot of game.slots) {
    slot.units.forEach((unit, index) => {
      const pos = getUnitPos(slot, index);
      list.push({ slot, unit, x: pos.x, y: pos.y });
    });
  }
  return list;
}

// 버퍼 버프 계산: 범위 안 다른 유닛에게 공격력·공속 증가
// 여러 버퍼의 범위 안이면 더한다 (상한 BALANCE.buffer.stackCap). 그 뒤 전장의 함성 배율을 곱한다
function updateBuffs() {
  const placed = getAllPlacedUnits();
  for (const p of placed) p.unit.buff = 0;

  for (const b of placed) {
    if (b.unit.type !== "buffer" || b.unit.grade === "mythic") continue;
    const ability = getAbility(b.unit);
    for (const o of placed) {
      if (o === b) continue;
      if (Math.hypot(o.x - b.x, o.y - b.y) > ability.buffRange) continue;
      o.unit.buff += ability.buffBonus;
    }
  }

  const bufferMul = mulAug("bufferMul");
  for (const p of placed) {
    if (p.unit.buff > 0) p.unit.buff = Math.min(p.unit.buff, BALANCE.buffer.stackCap) * bufferMul;
  }
}

// 투사체 1개 발사 (맞았을 때 효과는 applyHit에서)
// originX/Y, range: 쏜 위치와 사거리 (기사 전설의 "사거리 안 전부 기절"에 사용)
function fireProjectile(unit, x, y, target, stats) {
  game.projectiles.push({
    x, y, target,
    damage: stats.damage,
    originX: x,
    originY: y,
    range: stats.range,
    unit,                 // 쏜 유닛 (처치 기록용)
    unitType: unit.type,
    ability: getAbility(unit),
    isMythic: unit.grade === "mythic",
    speed: BALANCE.projectile.speed,
    color: getUnitData(unit).color,
    angle: Math.atan2(target.y - y, target.x - x),
    done: false,
  });
}

// 번개술사: 첫 대상에서 가까운 몬스터로 연쇄 (같은 몬스터는 한 번만), 바로 피해
function castChainLightning(unit, x, y, first, damage) {
  const ability = getAbility(unit);
  const hit = [first];
  let current = first;
  while (hit.length < ability.chain) {
    let next = null;
    let nextDist = Infinity;
    for (const m of game.monsters) {
      if (m.gone || hit.includes(m)) continue;
      const d = Math.hypot(m.x - current.x, m.y - current.y);
      if (d <= ability.chainRange && d < nextDist) {
        next = m;
        nextDist = d;
      }
    }
    if (!next) break;
    hit.push(next);
    current = next;
  }

  // 효과 선: 유닛 → 첫 대상 → 다음 대상 ... (피해 주기 전에 위치를 기록)
  addEffect({ type: "lightning", points: [{ x, y }, ...hit.map((m) => ({ x: m.x, y: m.y }))], time: BALANCE.effects.lightning });

  for (const m of hit) {
    dealDamage(m, damage, unit);
    if (ability.shock) m.shockTime = Math.max(m.shockTime, ability.shock);
  }
}

// 투사체가 맞았을 때: 종류별 특수 효과
function applyHit(p) {
  const target = p.target;
  const a = p.ability;
  emitVfx("impact", { p });

  // 신화: 아스칼 브레스, 녹스 즉사, 나머지는 단일 피해 (크로노아/세라피나 능력은 공격과 별개)
  if (p.isMythic) {
    if (p.unitType === "askal") {
      castDragonBreath(p);
    } else {
      dealDamage(target, p.damage, p.unit);
      if (p.unitType === "nox") tryExecute(p);
    }
    return;
  }

  switch (p.unitType) {
    case "knight": {
      dealDamage(target, p.damage, p.unit);
      // 전설: 사거리 안 몬스터 전부 기절 / 그 외: 맞은 몬스터만
      const stunned = a.stunAll ? monstersInRange(p.originX, p.originY, p.range) : [target];
      for (const m of stunned) m.stunTime = Math.max(m.stunTime, a.stun);
      break;
    }

    case "sniper": {
      let damage = p.damage;
      if (isBoss(target)) damage *= 1 + a.bossBonus;
      if (a.critChance && Math.random() < a.critChance) {
        damage *= a.critMul;
        emitVfx("crit", { m: target });
        addEffect({ type: "text", text: "치명타!", x: target.x, y: target.y - 0.5, color: "#ff5a5a", time: BALANCE.effects.text });
      }
      dealDamage(target, damage, p.unit);
      break;
    }

    case "bomber": {
      const cx = target.x;
      const cy = target.y;
      for (const m of monstersInRange(cx, cy, a.splash)) dealDamage(m, p.damage, p.unit);
      addEffect({ type: "explosion", x: cx, y: cy, radius: a.splash, time: BALANCE.effects.explosion });
      if (a.fireDuration) {
        game.fires.push({ x: cx, y: cy, radius: a.splash, dps: p.damage * a.fireDpsRatio, time: a.fireDuration, maxTime: a.fireDuration, source: p.unit });
      }
      break;
    }

    case "ice": {
      dealDamage(target, p.damage, p.unit);
      applySlow(target, a.slow, a.slowDuration);
      if (a.freezeChance && Math.random() < a.freezeChance) {
        applyFreeze(target, a.freezeDuration);
      }
      break;
    }

    default: // 궁수, 버퍼: 단일 피해
      dealDamage(target, p.damage, p.unit);
  }
}

// 모든 유닛: 공격 대기시간이 끝났으면 공격
function updateUnits(dt) {
  for (const { unit, x, y } of getAllPlacedUnits()) {
    // 공격 불가 상태 (얼림/저주/화염): 시간만 줄이고 공격하지 않음
    if (unit.disabledTime > 0) {
      unit.disabledTime = Math.max(0, unit.disabledTime - dt);
      if (unit.disabledTime === 0) unit.disabledKind = null;
      continue;
    }

    // 크로노아: 주기마다 시간 정지 (몬스터가 없으면 나올 때까지 대기)
    if (unit.grade === "mythic" && unit.type === "chronoa") {
      unit.skillTimer = Math.max(0, unit.skillTimer - dt);
      if (unit.skillTimer === 0 && game.monsters.some((m) => !m.gone)) {
        castTimeStop(unit);
        unit.skillTimer = getAbility(unit).stopInterval;
      }
    }

    unit.cooldown -= dt;
    if (unit.cooldown > 0) continue;

    const stats = getUnitStats(unit);
    const ability = getAbility(unit);
    const shots = ability.shots || 1; // 궁수만 여러 발
    const targets = findTargets(x, y, stats.range, shots);
    if (targets.length === 0) {
      unit.cooldown = 0; // 적이 들어오면 바로 공격할 수 있게 대기
      continue;
    }

    if (unit.type === "lightning" && unit.grade !== "mythic") {
      castChainLightning(unit, x, y, targets[0], stats.damage);
    } else {
      for (const target of targets) fireProjectile(unit, x, y, target, stats);
    }
    emitVfx("attack", { unit, x, y, target: targets[0] });
    // 공격 소리 (신화는 아스칼만 따로, 나머지 신화는 공통 소리)
    pushSfx(unit.grade !== "mythic" ? "attack_" + unit.type : unit.type === "askal" ? "attack_mythic_askal" : "attack_mythic");
    unit.cooldown += 1 / stats.attackSpeed;
  }
}

// 투사체 이동, 맞으면 applyHit
function updateProjectiles(dt) {
  for (const p of game.projectiles) {
    // 목표가 이미 사라졌으면 투사체도 사라짐
    if (p.target.gone) {
      p.done = true;
      continue;
    }

    const dx = p.target.x - p.x;
    const dy = p.target.y - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;
    p.angle = Math.atan2(dy, dx);

    if (dist <= step) {
      applyHit(p);
      p.done = true;
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
  }
  game.projectiles = game.projectiles.filter((p) => !p.done);
}

// 불길: 범위 안 몬스터에게 초당 피해
function updateFires(dt) {
  for (const f of game.fires) {
    const burn = Math.min(dt, f.time); // 남은 시간보다 더 태우지 않게
    for (const m of monstersInRange(f.x, f.y, f.radius)) dealDamage(m, f.dps * burn, f.source, true);
    f.time -= dt;
  }
  game.fires = game.fires.filter((f) => f.time > 0);
}

// 화면 효과 시간 줄이기
function updateEffects(dt) {
  for (const e of game.effects) e.time -= dt;
  game.effects = game.effects.filter((e) => e.time > 0);
}

// ---------- 매 프레임 ----------

// 매 프레임 호출: dt = 지난 프레임부터 흐른 시간(초)
function updateGame(dt) {
  if (isGameEnded()) return;
  if (game.augmentChoice) return; // 증강 선택 중에는 멈춤

  // 1) 몬스터 등장 (목록 앞에서부터)
  if (game.spawnQueue.length > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnMonster(game.spawnQueue.shift());
      game.spawnTimer += BALANCE.wave.spawnInterval;
    }
  }
  updateMinionQueue(dt); // 고블린 족장 졸개

  // 2) 상태 이상 시간 감소, 몬스터 이동, 출구 도달 시 생명력 감소
  for (const m of game.monsters) {
    updateMonsterStatus(m, dt);
    moveMonster(m, dt);
    if (m.reachedExit) monsterEscaped(m);
  }

  // 보스 제한 시간과 능력
  updateBoss(dt);

  // 3) 버프 계산 → 유닛 공격 → 투사체 이동 → 불길 피해
  updateBuffs();
  updateUnits(dt);
  updateProjectiles(dt);
  updateFires(dt);
  updateEffects(dt);

  // 4) 죽었거나 나간 몬스터 제거
  game.monsters = game.monsters.filter((m) => !m.gone);

  // 5) 패배 판정
  if (game.life <= 0) {
    setGameOver("웨이브 " + game.wave + "에서 패배했습니다");
    return;
  }

  // 6) 웨이브 종료 / 클리어 판정
  checkWaveEnd();
}
