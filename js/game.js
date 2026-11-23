// =============================================
// game.js - 게임 로직 (웨이브, 이동, 공격, 소환, 합성)
// 1단계: 몬스터가 입구에서 출구로 이동, 출구 도달 시 생명력 감소
// 2단계: 배치 칸 + 궁수가 사거리 안 몬스터 공격
// 3단계: 웨이브 1~40 진행 + 웨이브별 고정 골드
// 4단계: 랜덤 소환 (등급 확률, 유닛 7종 + 신화 5종)
// 5단계: 배치 규칙 (같은 등급 2명) + 드래그 이동/합성 + 판매
// 6단계: 유닛 특수 능력 (다중 사격, 기절, 버프, 연쇄, 보스 피해/치명타, 범위/불길, 둔화/얼림)
// =============================================

// 한 칸에 2명이 있을 때 두 유닛이 칸 중앙에서 좌우로 떨어진 거리 (칸)
const SLOT_PAIR_OFFSET = 0.22;

// 게임 상태 전체를 담는 객체
const game = {
  life: 0,
  gold: 0,
  wave: 0,           // 마지막으로 시작한 웨이브 번호 (0 = 아직 시작 전)
  waveActive: false, // 웨이브 진행 중인지
  slots: [],         // 배치 칸 (칸마다 유닛 목록을 가진다)
  monsters: [],      // 맵 위에 있는 몬스터
  projectiles: [],   // 날아가는 투사체
  fires: [],         // 바닥의 불길 (전설 폭탄병)
  effects: [],       // 화면 효과 (번개 선, 폭발 원, 글자)
  spawnQueue: 0,     // 아직 나오지 않은 몬스터 수
  spawnTimer: 0,     // 다음 몬스터 등장까지 남은 시간
  isGameOver: false,
  isCleared: false,
};

// 게임을 처음 상태로 되돌린다
function resetGame() {
  game.life = BALANCE.player.startLife;
  game.gold = BALANCE.gold.startGold;
  game.wave = 0;
  game.waveActive = false;
  game.slots = BALANCE.map.slots.map((s) => ({ col: s.col, row: s.row, units: [] }));
  game.monsters = [];
  game.projectiles = [];
  game.fires = [];
  game.effects = [];
  game.spawnQueue = 0;
  game.spawnTimer = 0;
  game.isGameOver = false;
  game.isCleared = false;
}

// 게임이 끝났는지 (패배 또는 클리어)
function isGameEnded() {
  return game.isGameOver || game.isCleared;
}

// ---------- 웨이브 ----------

// 웨이브 번호에 따른 일반 몬스터 체력: 기본 체력 × 1.14^(웨이브 - 1)
function getWaveHp(wave) {
  return Math.round(BALANCE.wave.baseHp * Math.pow(BALANCE.wave.hpGrowth, wave - 1));
}

// 웨이브 시작 시 받는 고정 골드
function getWaveGold(wave) {
  const entry = BALANCE.gold.waveGold.find((g) => wave >= g.from && wave <= g.to);
  return entry ? entry.gold : 0;
}

// 다음 웨이브를 시작할 수 있는지
function canStartNextWave() {
  return !isGameEnded() && !game.waveActive && game.wave < BALANCE.wave.totalWaves;
}

// 다음 웨이브 시작: 웨이브 골드 지급 + 몬스터 출발
function startNextWave() {
  if (!canStartNextWave()) return;
  game.wave += 1;
  game.waveActive = true;
  game.gold += getWaveGold(game.wave);
  game.spawnQueue = BALANCE.wave.monsterCount;
  game.spawnTimer = 0; // 첫 몬스터는 바로 등장
}

// 몬스터가 다 나왔고 맵 위에도 없으면 웨이브 종료
function checkWaveEnd() {
  if (!game.waveActive) return;
  if (game.spawnQueue > 0 || game.monsters.length > 0) return;

  game.waveActive = false;
  if (game.wave >= BALANCE.wave.totalWaves && game.life > 0) {
    game.isCleared = true;
  }
}

// ---------- 몬스터 ----------

// 몬스터 1마리 생성 (길의 첫 지점에서 출발)
function spawnMonster(typeKey) {
  const type = BALANCE.monsters[typeKey];
  const start = BALANCE.map.path[0];
  const hp = Math.round(getWaveHp(game.wave) * type.hpMul);

  game.monsters.push({
    type: typeKey,
    x: start.col + 0.5,   // 칸 좌표 (칸 중앙 = +0.5)
    y: start.row + 0.5,
    targetIndex: 1,       // 지금 향하고 있는 길 지점 번호
    progress: 0,          // 지금까지 이동한 거리 (클수록 출구에 가까움)
    speed: type.speed,
    hp: hp,
    maxHp: hp,
    reachedExit: false,
    gone: false,          // 죽었거나 출구로 나가서 사라질 몬스터
    // 상태 이상 (남은 시간, 초)
    stunTime: 0,          // 기절 (기사)
    shockTime: 0,         // 감전 (전설 번개술사)
    freezeTime: 0,        // 얼림 (전설 얼음술사)
    slows: [],            // 둔화 목록 [{ amount, time }] - 가장 강한 것 하나만 적용
  });
}

function isBoss(m) {
  return BALANCE.monsters[m.type].isBoss === true;
}

// 기절/감전/얼림 중이면 멈춤
function isStopped(m) {
  return m.stunTime > 0 || m.shockTime > 0 || m.freezeTime > 0;
}

// 지금 적용 중인 둔화 (여러 개면 가장 강한 것)
function getSlowAmount(m) {
  return m.slows.reduce((max, s) => Math.max(max, s.amount), 0);
}

function getMonsterSpeed(m) {
  if (isStopped(m)) return 0;
  return m.speed * (1 - getSlowAmount(m));
}

// 상태 이상 시간 줄이기
function updateMonsterStatus(m, dt) {
  m.stunTime = Math.max(0, m.stunTime - dt);
  m.shockTime = Math.max(0, m.shockTime - dt);
  m.freezeTime = Math.max(0, m.freezeTime - dt);
  for (const s of m.slows) s.time -= dt;
  m.slows = m.slows.filter((s) => s.time > 0);
}

// 둔화 걸기: 같은 세기의 둔화는 시간만 갱신, 적용은 getSlowAmount가 가장 강한 것만
function applySlow(m, amount, duration) {
  const same = m.slows.find((s) => s.amount === amount);
  if (same) same.time = Math.max(same.time, duration);
  else m.slows.push({ amount, time: duration });
}

// 피해 주기: 체력이 0 이하면 사라질 몬스터로 표시
function dealDamage(m, amount) {
  if (m.gone) return;
  m.hp -= amount;
  if (m.hp <= 0) {
    m.hp = 0;
    m.gone = true;
  }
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
  return { type: typeKey, grade: gradeKey, cooldown: 0, buff: 0 };
}

// 유닛의 특수 능력 수치 (일반·희귀 = normal, 영웅 = epic, 전설 = legendary)
// 신화 능력은 9단계에서 추가하므로 지금은 빈 객체
function getAbility(unit) {
  if (unit.grade === "mythic") return {};
  const tiers = BALANCE.units[unit.type].ability;
  if (unit.grade === "legendary") return tiers.legendary;
  if (unit.grade === "epic") return tiers.epic;
  return tiers.normal;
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
// 공격력: 기본 × 등급 배율(신화는 고유 수치) × (1 + 버프)
// 공속:   기본 × (1 + 능력 공속 증가) × (1 + 버프)
function getUnitStats(unit) {
  const data = getUnitData(unit);
  const ability = getAbility(unit);
  const mul = unit.grade === "mythic" ? 1 : BALANCE.grades[unit.grade].statMul;
  const buff = unit.buff || 0;
  return {
    damage: data.damage * mul * (1 + buff),
    attackSpeed: data.attackSpeed * (1 + (ability.attackSpeedBonus || 0)) * (1 + buff),
    range: data.range,
  };
}

// ---------- 소환 ----------

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// 확률표(grades의 chance)에 따라 등급 하나를 뽑는다
function rollGrade() {
  const entries = Object.entries(BALANCE.grades);
  const total = entries.reduce((sum, [, g]) => sum + g.chance, 0);
  let roll = Math.random() * total;
  for (const [key, g] of entries) {
    roll -= g.chance;
    if (roll < 0) return key;
  }
  return entries[entries.length - 1][0]; // 소수점 오차 대비
}

// 등급에 맞는 유닛 종류를 랜덤으로 뽑는다
function rollUnitType(gradeKey) {
  const pool = gradeKey === "mythic" ? BALANCE.mythicUnits : BALANCE.units;
  return pickRandom(Object.keys(pool));
}

function getEmptySlots() {
  return game.slots.filter((s) => s.units.length === 0);
}

// 같은 등급 유닛이 들어갈 자리가 남은 칸 (신화 칸은 1명이면 꽉 찬 것)
function hasRoomForSameGrade(slot) {
  const n = slot.units.length;
  return n > 0 && n < BALANCE.placement.maxPerSlot && slot.units[0].grade !== "mythic";
}

// 소환된 유닛을 넣을 칸: 같은 등급이 덜 찬 칸 먼저, 없으면 빈 칸 (없으면 null)
function findSummonSlot(gradeKey) {
  if (gradeKey !== "mythic") {
    const partial = game.slots.filter((s) => hasRoomForSameGrade(s) && s.units[0].grade === gradeKey);
    if (partial.length > 0) return pickRandom(partial);
  }
  const empty = getEmptySlots();
  return empty.length > 0 ? pickRandom(empty) : null;
}

// 소환 버튼을 누를 수 있는지: 게임 진행 중 + 골드 충분 + 빈 칸이나 덜 찬 칸이 있음
function canSummon() {
  return !isGameEnded()
    && game.gold >= BALANCE.gold.summonCost
    && game.slots.some((s) => s.units.length === 0 || hasRoomForSameGrade(s));
}

// 소환: 등급/종류 뽑기 → 넣을 칸 찾기 → 골드 소모 후 배치
// 결과: null (소환 불가) | { unit, slot } (slot이 null이면 놓을 칸이 없어 취소, 골드는 쓰지 않음)
function summonUnit() {
  if (!canSummon()) return null;

  const gradeKey = rollGrade();
  const unit = createUnit(rollUnitType(gradeKey), gradeKey);
  const slot = findSummonSlot(gradeKey);
  if (!slot) return { unit, slot: null };

  game.gold -= BALANCE.gold.summonCost;
  slot.units.push(unit);
  return { unit, slot };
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
// action: "none" (제자리) | "move" (이동) | "merge" (합성) | "invalid" (불가, reason에 이유)
function getDropResult(fromSlot, unit, toSlot) {
  if (isGameEnded()) return { action: "invalid", reason: "게임이 끝났습니다" };
  if (fromSlot === toSlot) return { action: "none" };

  const others = toSlot.units;
  if (others.length === 0) return { action: "move" };
  if (unit.grade === "mythic" || others[0].grade === "mythic") {
    return { action: "invalid", reason: "신화는 한 칸에 1명만 둘 수 있습니다" };
  }
  if (others[0].grade !== unit.grade) {
    return { action: "invalid", reason: "다른 등급끼리는 같은 칸에 둘 수 없습니다" };
  }
  if (others.length < BALANCE.placement.maxPerSlot) return { action: "move" };

  const grade = BALANCE.grades[unit.grade];
  if (!grade.mergeInto) {
    return { action: "invalid", reason: grade.name + " 등급은 더 이상 합성되지 않습니다" };
  }
  return { action: "merge" };
}

// 유닛을 다른 칸으로 옮긴다. 같은 등급이 꽉 찬 칸이면 합성 → 다음 등급 랜덤 유닛 1명
// 결과는 getDropResult와 같고, 합성이면 newUnit에 새 유닛이 들어 있다
function moveUnit(fromSlot, unit, toSlot) {
  const result = getDropResult(fromSlot, unit, toSlot);

  if (result.action === "move") {
    removeFromSlot(fromSlot, unit);
    toSlot.units.push(unit);
  } else if (result.action === "merge") {
    removeFromSlot(fromSlot, unit);
    const nextGrade = BALANCE.grades[unit.grade].mergeInto;
    const newUnit = createUnit(rollUnitType(nextGrade), nextGrade);
    toSlot.units = [newUnit];
    result.newUnit = newUnit;
  }
  return result;
}

function getSellPrice(unit) {
  return BALANCE.grades[unit.grade].sellPrice;
}

// 판매: 칸에서 빼고 골드 지급. 받은 골드를 돌려준다 (실패하면 0)
function sellUnit(unit) {
  if (isGameEnded()) return 0;
  const slot = findSlotOfUnit(unit);
  if (!slot) return 0;

  removeFromSlot(slot, unit);
  const price = getSellPrice(unit);
  game.gold += price;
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

  console.log("===== 소환 확률 시뮬레이션 (" + n + "번) =====");
  console.table(Object.entries(BALANCE.grades).map(([key, g]) => ({
    등급: g.name,
    횟수: gradeCount[key],
    "실제(%)": (gradeCount[key] / n * 100).toFixed(1),
    "설정(%)": g.chance,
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

// 버퍼 버프 계산: 범위 안 다른 유닛에게 공격력·공속 증가 (여러 버퍼면 가장 큰 값 하나만)
function updateBuffs() {
  const placed = getAllPlacedUnits();
  for (const p of placed) p.unit.buff = 0;

  for (const b of placed) {
    if (b.unit.type !== "buffer" || b.unit.grade === "mythic") continue;
    const ability = getAbility(b.unit);
    for (const o of placed) {
      if (o === b) continue;
      if (Math.hypot(o.x - b.x, o.y - b.y) > ability.buffRange) continue;
      o.unit.buff = Math.max(o.unit.buff, ability.buffBonus);
    }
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
    dealDamage(m, damage);
    if (ability.shock) m.shockTime = Math.max(m.shockTime, ability.shock);
  }
}

// 투사체가 맞았을 때: 종류별 특수 효과
function applyHit(p) {
  const target = p.target;
  const a = p.ability;

  // 신화는 9단계 전까지 기본 공격만
  if (p.isMythic) {
    dealDamage(target, p.damage);
    return;
  }

  switch (p.unitType) {
    case "knight": {
      dealDamage(target, p.damage);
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
        addEffect({ type: "text", text: "치명타!", x: target.x, y: target.y - 0.5, color: "#ff5a5a", time: BALANCE.effects.text });
      }
      dealDamage(target, damage);
      break;
    }

    case "bomber": {
      const cx = target.x;
      const cy = target.y;
      for (const m of monstersInRange(cx, cy, a.splash)) dealDamage(m, p.damage);
      addEffect({ type: "explosion", x: cx, y: cy, radius: a.splash, time: BALANCE.effects.explosion });
      if (a.fireDuration) {
        game.fires.push({ x: cx, y: cy, radius: a.splash, dps: p.damage * a.fireDpsRatio, time: a.fireDuration, maxTime: a.fireDuration });
      }
      break;
    }

    case "ice": {
      dealDamage(target, p.damage);
      applySlow(target, a.slow, a.slowDuration);
      if (a.freezeChance && Math.random() < a.freezeChance) {
        target.freezeTime = Math.max(target.freezeTime, a.freezeDuration);
      }
      break;
    }

    default: // 궁수, 버퍼: 단일 피해
      dealDamage(target, p.damage);
  }
}

// 모든 유닛: 공격 대기시간이 끝났으면 공격
function updateUnits(dt) {
  for (const { unit, x, y } of getAllPlacedUnits()) {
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
    for (const m of monstersInRange(f.x, f.y, f.radius)) dealDamage(m, f.dps * burn);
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

  // 1) 몬스터 등장
  if (game.spawnQueue > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnMonster("normal");
      game.spawnQueue -= 1;
      game.spawnTimer += BALANCE.wave.spawnInterval;
    }
  }

  // 2) 상태 이상 시간 감소, 몬스터 이동, 출구 도달 시 생명력 감소
  for (const m of game.monsters) {
    updateMonsterStatus(m, dt);
    moveMonster(m, dt);
    if (m.reachedExit && !m.gone) {
      game.life -= BALANCE.monsters[m.type].lifeDamage;
      m.gone = true;
    }
  }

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
    game.life = 0;
    game.isGameOver = true;
    return;
  }

  // 6) 웨이브 종료 / 클리어 판정
  checkWaveEnd();
}
