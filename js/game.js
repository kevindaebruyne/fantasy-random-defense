// =============================================
// game.js - 게임 로직 (웨이브, 이동, 공격, 소환, 합성)
// 1단계: 몬스터가 입구에서 출구로 이동, 출구 도달 시 생명력 감소
// 2단계: 배치 칸 + 궁수가 사거리 안 몬스터 공격
// 3단계: 웨이브 1~40 진행 + 웨이브별 고정 골드
// =============================================

// 게임 상태 전체를 담는 객체
const game = {
  life: 0,
  gold: 0,
  wave: 0,           // 마지막으로 시작한 웨이브 번호 (0 = 아직 시작 전)
  waveActive: false, // 웨이브 진행 중인지
  slots: [],         // 배치 칸 (칸마다 유닛 목록을 가진다)
  monsters: [],      // 맵 위에 있는 몬스터
  projectiles: [],   // 날아가는 화살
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
  });
}

// 몬스터 1마리를 dt초만큼 길을 따라 이동시킨다
function moveMonster(m, dt) {
  const path = BALANCE.map.path;
  let moveLeft = m.speed * dt; // 이번 프레임에 움직일 거리 (칸)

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
  return { type: typeKey, grade: gradeKey, cooldown: 0 };
}

// 유닛의 실제 능력치 (기본 능력치 × 등급 배율)
function getUnitStats(unit) {
  const base = BALANCE.units[unit.type];
  const grade = BALANCE.grades[unit.grade];
  return {
    damage: base.damage * grade.statMul,
    attackSpeed: base.attackSpeed,
    range: base.range,
  };
}

// 테스트용: 빈 배치 칸에 일반 궁수 1명 배치, 20골드 소모 (4~5단계에서 소환/배치 규칙으로 바뀐다)
// 결과: "ok" | "noSlot" (빈 배치 칸이 아님) | "noGold" (골드 부족) | "ended" (게임 끝)
function placeTestArcher(col, row) {
  if (isGameEnded()) return "ended";
  const slot = getSlotAt(col, row);
  if (!slot || slot.units.length > 0) return "noSlot";
  if (game.gold < BALANCE.gold.summonCost) return "noGold";

  game.gold -= BALANCE.gold.summonCost;
  slot.units.push(createUnit("archer", "common"));
  return "ok";
}

// (x, y)에서 사거리 안에 있는 몬스터 중 출구에 가장 가까운 몬스터
function findTarget(x, y, range) {
  let best = null;
  for (const m of game.monsters) {
    if (m.gone) continue;
    if (Math.hypot(m.x - x, m.y - y) > range) continue;
    if (!best || m.progress > best.progress) best = m;
  }
  return best;
}

// 모든 유닛: 공격 대기시간이 끝났으면 화살 발사
function updateUnits(dt) {
  for (const slot of game.slots) {
    const ux = slot.col + 0.5;
    const uy = slot.row + 0.5;

    for (const unit of slot.units) {
      unit.cooldown -= dt;
      if (unit.cooldown > 0) continue;

      const stats = getUnitStats(unit);
      const target = findTarget(ux, uy, stats.range);
      if (!target) {
        unit.cooldown = 0; // 적이 들어오면 바로 쏠 수 있게 대기
        continue;
      }

      game.projectiles.push({
        x: ux,
        y: uy,
        target: target,
        damage: stats.damage,
        speed: BALANCE.projectile.arrowSpeed,
        angle: 0,
        done: false,
      });
      unit.cooldown += 1 / stats.attackSpeed;
    }
  }
}

// 화살 이동, 맞으면 피해
function updateProjectiles(dt) {
  for (const p of game.projectiles) {
    // 목표가 이미 사라졌으면 화살도 사라짐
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
      p.target.hp -= p.damage;
      if (p.target.hp <= 0) {
        p.target.hp = 0;
        p.target.gone = true;
      }
      p.done = true;
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
  }
  game.projectiles = game.projectiles.filter((p) => !p.done);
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

  // 2) 몬스터 이동, 출구 도달 시 생명력 감소
  for (const m of game.monsters) {
    moveMonster(m, dt);
    if (m.reachedExit && !m.gone) {
      game.life -= BALANCE.monsters[m.type].lifeDamage;
      m.gone = true;
    }
  }

  // 3) 유닛 공격, 화살 이동
  updateUnits(dt);
  updateProjectiles(dt);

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
