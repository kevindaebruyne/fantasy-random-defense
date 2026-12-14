// =============================================
// balance.js - 모든 숫자와 데이터를 모아 두는 곳
// 밸런스 조정은 이 파일만 수정한다.
// =============================================

// 개발자 패널(유닛/보스 소환, 웨이브 이동, 골드, 무적, 증강 열기)을 보이게 하려면 true
const DEBUG = false;

const BALANCE = {
  // ---------- 맵 ----------
  map: {
    cols: 18,       // 가로 칸 수
    rows: 10,       // 세로 칸 수
    tileSize: 48,   // 한 칸의 픽셀 크기

    // 몬스터가 지나가는 길 (칸 좌표, 꺾이는 지점만 적는다)
    // 첫 점은 화면 왼쪽 밖(입구), 마지막 점은 화면 오른쪽 밖(출구)
    path: [
      { col: -1, row: 1 },
      { col: 3,  row: 1 },
      { col: 3,  row: 7 },
      { col: 8,  row: 7 },
      { col: 8,  row: 2 },
      { col: 13, row: 2 },
      { col: 13, row: 8 },
      { col: 18, row: 8 },
    ],

    // 유닛 배치 칸 (길 바로 옆, 첫 맵은 20칸)
    slots: [
      { col: 2,  row: 2 },
      { col: 4,  row: 3 },
      { col: 2,  row: 5 },
      { col: 4,  row: 5 },
      { col: 5,  row: 6 },
      { col: 7,  row: 6 },
      { col: 6,  row: 8 },
      { col: 7,  row: 4 },
      { col: 9,  row: 4 },
      { col: 10, row: 1 },
      { col: 11, row: 3 },
      { col: 12, row: 5 },
      { col: 14, row: 4 },
      { col: 14, row: 6 },
      { col: 15, row: 7 },
      { col: 16, row: 9 },
      { col: 4,  row: 1 },
      { col: 2,  row: 7 },
      { col: 9,  row: 6 },
      { col: 12, row: 7 },
    ],
  },

  // ---------- 플레이어 ----------
  player: {
    startLife: 20,        // 시작 생명력 = 처음 최대 생명력
    waveClearHeal: 1,     // 웨이브 클리어 시 회복하는 생명력 (최대 생명력을 넘지 않음)
  },

  // ---------- 골드 ----------
  gold: {
    startGold: 100,       // 웨이브 1 시작 전 골드 (1웨이브는 웨이브 골드가 없어서 이것만으로 치름)
    summonCost: 20,       // 소환 비용
    // 웨이브별 고정 골드 (from ~ to 웨이브). N웨이브를 클리어하면 (N+1)웨이브 값을 받는다 (40웨이브 클리어는 없음)
    // 조정: 직접 플레이 시 쉬워서 절반으로 (60/100/120 → 30/50/60), 1웨이브는 0
    waveGold: [
      { from: 1,  to: 1,  gold: 0 },
      { from: 2,  to: 10, gold: 30 },
      { from: 11, to: 25, gold: 50 },
      { from: 26, to: 40, gold: 60 },
    ],
  },

  // ---------- 등급별 강화 ----------
  // 비용 = baseCost + 현재 레벨 × costPerLevel (1강 50, 2강 80, 3강 110 ...)
  upgrade: {
    maxLevel: 20,
    baseCost: 50,
    costPerLevel: 30,
    damagePerLevel: 0.10,  // 레벨당 그 등급 유닛 전체 공격력 증가
  },

  // ---------- 배치 / 합성 ----------
  placement: {
    maxPerSlot: 2,   // 한 칸에 같은 캐릭터(종류 + 등급) 최대 인원 (여기에 1명 더 들어오면 합성)
    swapSlideTime: 0.15, // 두 칸 맞바꾸기: 유닛이 서로의 자리로 미끄러지는 시간(초, 보이기만 함)
  },

  // ---------- 유닛 등급 ----------
  // chance: 소환 확률(%), statMul: 공격력 배율 (일반 기준), color: 테두리 색
  // sellPrice: 판매 가격, mergeInto: 합성 결과 등급 (null = 합성 안 됨)
  // 신화는 배율 대신 mythicUnits의 고유 능력치를 쓴다
  grades: {
    common:    { name: "일반", chance: 65,  statMul: 1,  color: "#b0b0b0", sellPrice: 10,  mergeInto: "rare" },
    rare:      { name: "희귀", chance: 25,  statMul: 3,  color: "#3d8bff", sellPrice: 30,  mergeInto: "epic" },
    epic:      { name: "영웅", chance: 8,   statMul: 10, color: "#b04dff", sellPrice: 100, mergeInto: "legendary" },
    legendary: { name: "전설", chance: 1.5, statMul: 35, color: "#ff9a1f", sellPrice: 350, mergeInto: null },
    mythic:    { name: "신화", chance: 0.5, statMul: 0,  color: "#ff2b2b", sellPrice: 600, mergeInto: null },
  },

  // 초반 소환 확률(%): 진행 중인(준비 시간이면 다음) 웨이브가 earlyUntilWave 이하일 때 grades의 chance 대신 사용
  // (초반 난이도 조정: 10웨이브 보스전이 끝날 때까지 초반 확률, 11웨이브 준비 시간부터 기본 확률)
  earlySummon: {
    earlyUntilWave: 10,
    chances: { common: 78, rare: 18, epic: 3.5, legendary: 0.4, mythic: 0.1 },
  },

  // ---------- 유닛 7종 (일반 등급 기준 능력치) ----------
  // damage: 공격력, attackSpeed: 초당 공격 횟수, range: 사거리(칸)
  // legendaryName: 전설 등급일 때 이름, symbol: 유닛 안에 표시할 글자
  //
  // ability: 특수 능력. normal = 일반·희귀, epic = 영웅, legendary = 전설
  //   궁수     shots: 화살 수 (화살마다 다른 몬스터), attackSpeedBonus: 공속 증가
  //   기사     stun: 기절 시간(초), stunAll: 사거리 안 몬스터 전부 기절 (범위 = 기사 사거리)
  //   버퍼     buffRange: 버프 범위(칸), buffBonus: 공격력·공속 증가 (여러 버퍼면 더함, 상한은 아래 buffer.stackCap)
  //            버퍼는 희귀 값(rare)이 따로 있다 (다른 유닛은 희귀 = normal)
  //   번개술사 chain: 연쇄 수(첫 대상 포함), chainRange: 다음 대상까지 최대 거리(칸), shock: 감전(정지) 시간
  //   저격수   bossBonus: 보스 추가 피해, critChance: 치명타 확률, critMul: 치명타 배율
  //   폭탄병   splash: 폭발 반지름(칸), fireDuration: 불길 지속(초), fireDpsRatio: 불길 초당 피해 (공격력 대비)
  //   얼음술사 slow: 이동속도 감소, slowDuration: 둔화 시간(초) (더하지 않고 가장 센 것만, 다시 맞으면 시간 갱신)
  //            freezeChance: 얼림 확률, freezeDuration: 얼림 시간(초)
  units: {
    archer: {
      name: "궁수", legendaryName: "바람의 명궁", damage: 10, attackSpeed: 1.5, range: 3, color: "#3f8fd8", symbol: "궁",
      ability: {
        normal:    { shots: 1 },
        epic:      { shots: 2 },
        legendary: { shots: 3, attackSpeedBonus: 0.5 },
      },
    },
    knight: {
      name: "기사", legendaryName: "성기사", damage: 20, attackSpeed: 0.8, range: 1.5, color: "#8a8f9e", symbol: "기",
      ability: {
        normal:    { stun: 0.3 },
        epic:      { stun: 0.6 },
        legendary: { stun: 0.6, stunAll: true },
      },
    },
    buffer: {
      name: "버퍼", legendaryName: "대현자", damage: 5, attackSpeed: 1.0, range: 3, color: "#3fae6a", symbol: "버",
      ability: {
        normal:    { buffRange: 3, buffBonus: 0.10 },
        rare:      { buffRange: 3, buffBonus: 0.15 },
        epic:      { buffRange: 3, buffBonus: 0.25 },
        legendary: { buffRange: 3, buffBonus: 0.40 },
      },
    },
    lightning: {
      name: "번개술사", legendaryName: "뇌신", damage: 8, attackSpeed: 1.0, range: 3, color: "#d8c23f", symbol: "번",
      ability: {
        normal:    { chain: 3, chainRange: 2 },
        epic:      { chain: 5, chainRange: 2 },
        legendary: { chain: 8, chainRange: 2, shock: 0.5 },
      },
    },
    sniper: {
      name: "저격수", legendaryName: "매의 눈", damage: 50, attackSpeed: 0.4, range: 5, color: "#6b5a3f", symbol: "저",
      ability: {
        normal:    { bossBonus: 0.5 },
        epic:      { bossBonus: 1.0 },
        legendary: { bossBonus: 1.0, critChance: 0.3, critMul: 3 },
      },
    },
    bomber: {
      name: "폭탄병", legendaryName: "화염 술사", damage: 12, attackSpeed: 0.7, range: 2.5, color: "#d8603f", symbol: "폭",
      ability: {
        normal:    { splash: 1 },
        epic:      { splash: 1.5 },
        legendary: { splash: 1.5, fireDuration: 3, fireDpsRatio: 0.3 },
      },
    },
    ice: {
      name: "얼음술사", legendaryName: "서리 여왕", damage: 6, attackSpeed: 1.0, range: 2.5, color: "#6fd0e8", symbol: "얼",
      ability: {
        normal:    { slow: 0.2, slowDuration: 2 },
        epic:      { slow: 0.3, slowDuration: 2 },
        legendary: { slow: 0.4, slowDuration: 2, freezeChance: 0.1, freezeDuration: 1 },
      },
    },
  },

  // ---------- 버퍼 버프 중첩 ----------
  // 여러 버퍼의 범위 안에 있으면 버프를 더한다. 버퍼끼리 더한 값의 상한 (1.0 = +100%)
  // 세라피나 전체 버프, 증강(전장의 함성, 대마법사의 서 등)은 이 상한과 별개로 적용
  buffer: {
    stackCap: 1.0,
  },

  // ---------- 신화 유닛 5종 (고유 능력치, 등급 배율 없음) ----------
  // ability:
  //   아스칼     breathLength: 브레스 구간 길이(칸, 대상 앞뒤로 절반씩), burnDuration: 화상 시간, burnDpsRatio: 화상 초당 피해 (공격력 대비)
  //   크로노아   stopInterval: 시간 정지 주기(초), stopDuration: 정지 시간, bossStopDuration: 보스 정지 시간 (면역 무시)
  //   레온하르트 killBonus: 처치당 공격력 증가, maxKillBonus: 최대 증가량
  //   세라피나   allDamageBonus: 전체 유닛 공격력 증가 (여러 명이어도 한 번만), lifeShieldPerWave: 웨이브마다 막는 생명력 감소 횟수
  //   녹스       executeBelow: 이 체력 비율 이하면 즉사 (보스 제외)
  mythicUnits: {
    askal: {
      name: "용기사 아스칼", damage: 2000, attackSpeed: 0.5, range: 4, color: "#a02828", symbol: "용",
      ability: { breathLength: 3, burnDuration: 3, burnDpsRatio: 0.2 },
    },
    chronoa: {
      name: "시간의 마녀 크로노아", damage: 800, attackSpeed: 1.0, range: 4, color: "#5a3fa0", symbol: "시",
      ability: { stopInterval: 10, stopDuration: 2, bossStopDuration: 1 },
    },
    leonhart: {
      name: "검성 레온하르트", damage: 1200, attackSpeed: 1.2, range: 2, color: "#c8c8d8", symbol: "검",
      ability: { killBonus: 5, maxKillBonus: 3000 },
    },
    seraphina: {
      name: "성녀 세라피나", damage: 600, attackSpeed: 1.0, range: 3, color: "#f0d870", symbol: "성",
      ability: { allDamageBonus: 0.3, lifeShieldPerWave: 1 },
    },
    nox: {
      name: "공허의 군주 녹스", damage: 1000, attackSpeed: 1.0, range: 4, color: "#2a1a3a", symbol: "공",
      ability: { executeBelow: 0.1 },
    },
  },

  // ---------- 증강 ----------
  // 10, 20, 30웨이브 보스 처치 시 3장 중 1장 선택 (3장 모두 같은 등급)
  augments: {
    tierChance: { silver: 50, gold: 35, prism: 15 },  // 등급 확률(%)
    tiers: {
      silver: { name: "실버",   color: "#c8d0dc" },
      gold:   { name: "골드",   color: "#ffc83a" },
      prism:  { name: "프리즘", color: "#e070ff" },
    },
    choiceCount: 3,            // 카드 수
    rerolls: 1,                // 선택할 때마다 전체 새로고침 횟수
    prismGuaranteeWave: 30,    // 이 웨이브까지 프리즘이 한 번도 안 나왔으면 프리즘 확정

    // effect 키 설명
    //   즉시: gold(골드), life(생명력), grantUnit(그 등급 랜덤 유닛 1명), halveLife(현재 생명력 절반, 내림, 최소 1)
    //   공격력: allDamage(전체), unitDamage{종류: 값}, gradeDamage{등급: 값}, mythicDamage(신화), bossDamage(보스에게 주는 피해)
    //   유닛 능력: slowBonus(얼음 둔화 +), stunBonus(기사 기절 +초), splashBonus(폭탄 범위 +칸), chainBonus(번개 연쇄 +),
    //             bufferMul(버퍼 효과 배율), critChanceBonus/critMul(저격수 치명타), iceFreezeChance/iceFreezeDuration(얼음 얼림),
    //             mythicCooldownMul(신화 특수 능력 쿨타임 배율)
    //   경제: waveGold(웨이브 골드 +), waveGoldMul(웨이브 골드 배율), summonCost(소환 비용), upgradeCostMul(강화 비용 배율),
    //         sellPriceMul(판매 가격 배율)
    //   확률: rareUpChance(희귀 이상 +%p, 원래 비율대로 나눔), setChance{등급: %}, mythicChanceMul(신화 확률 배율)
    //         → 늘어난 만큼 일반 확률에서 뺀다
    //   합성/판매: mergeRefundChance(재료 1명 돌려받음), doubleMergeChance(두 단계 상승), sellCopyChance(같은 등급 1명 획득)
    //   기타: bossLifeDamage(보스 출구 도달 시 생명력 감소), monsterSpeedMul(몬스터 이동 속도 배율)
    list: [
      // ----- 실버 -----
      { id: "mercenary",      tier: "silver", name: "용병 계약",        desc: "즉시 100골드",                         effect: { gold: 100 } },
      { id: "wall",           tier: "silver", name: "단단한 성벽",      desc: "생명력 +5 (최대 생명력도 +5)",          effect: { life: 5 } },
      { id: "sharpArrows",    tier: "silver", name: "날카로운 화살",    desc: "궁수 공격력 +20%",                     effect: { unitDamage: { archer: 0.2 } } },
      { id: "frostBoost",     tier: "silver", name: "서리 강화",        desc: "얼음술사 둔화 효과 +10%",              effect: { slowBonus: 0.1 } },
      { id: "steelArmor",     tier: "silver", name: "강철 갑옷",        desc: "기사 기절 시간 +0.2초",                effect: { stunBonus: 0.2 } },
      { id: "gunpowder",      tier: "silver", name: "화약 상자",        desc: "폭탄병 폭발 범위 +0.5칸",              effect: { splashBonus: 0.5 } },
      { id: "smithDiscount",  tier: "silver", name: "대장장이의 할인",  desc: "강화 비용 -15%",                       effect: { upgradeCostMul: 0.85 } },
      { id: "luckyCoin",      tier: "silver", name: "행운의 동전",      desc: "희귀 이상 소환 확률 +5%",              effect: { rareUpChance: 5 } },
      { id: "apprentice",     tier: "silver", name: "견습 마법사",      desc: "일반 등급 유닛 공격력 +30%",           effect: { gradeDamage: { common: 0.3 } } },
      { id: "firstAid",       tier: "silver", name: "응급 처치",        desc: "보스가 출구에 닿았을 때 생명력 감소 -10 → -5", effect: { bossLifeDamage: 5 } },
      // ----- 골드 -----
      { id: "royalGrant",     tier: "gold",   name: "왕실 지원금",      desc: "웨이브 골드 영구 +15",                 effect: { waveGold: 15 } },
      { id: "cheapSummon",    tier: "gold",   name: "할인 소환",        desc: "소환 비용 20 → 17",                    effect: { summonCost: 17 } },
      { id: "storm",          tier: "gold",   name: "폭풍의 부름",      desc: "번개술사 연쇄 +2마리",                 effect: { chainBonus: 2 } },
      { id: "warCry",         tier: "gold",   name: "전장의 함성",      desc: "버퍼 효과 2배",                        effect: { bufferMul: 2 } },
      { id: "sniperTraining", tier: "gold",   name: "저격 훈련",        desc: "저격수 치명타 확률 +15% (피해 3배)",   effect: { critChanceBonus: 0.15, critMul: 3 } },
      { id: "eternalWinter",  tier: "gold",   name: "영원한 겨울",      desc: "모든 얼음술사 공격에 10% 확률로 1초 얼림", effect: { iceFreezeChance: 0.1, iceFreezeDuration: 1 } },
      { id: "bossHunter",     tier: "gold",   name: "보스 사냥꾼",      desc: "보스에게 주는 피해 +25%",              effect: { bossDamage: 0.25 } },
      { id: "heroCall",       tier: "gold",   name: "영웅의 부름",      desc: "영웅 등급 랜덤 유닛 1명 즉시 획득",    effect: { grantUnit: "epic" } },
      { id: "goblinMerchant", tier: "gold",   name: "고블린 상인",      desc: "유닛 판매 가격 +50%",                  effect: { sellPriceMul: 1.5 } },
      { id: "skilledMerge",   tier: "gold",   name: "숙련된 합성",      desc: "합성할 때 10% 확률로 재료 1명을 돌려받음", effect: { mergeRefundChance: 0.1 } },
      // ----- 프리즘 -----
      { id: "blessing",       tier: "prism",  name: "신의 축복",        desc: "신화 유닛 1명 즉시 획득 (랜덤)",       effect: { grantUnit: "mythic" } },
      { id: "legendReturn",   tier: "prism",  name: "전설의 귀환",      desc: "전설 등급 랜덤 유닛 1명 즉시 획득",    effect: { grantUnit: "legendary" } },
      { id: "doubleMerge",    tier: "prism",  name: "이중 합성",        desc: "합성할 때 20% 확률로 두 단계 상승 (최대 전설)", effect: { doubleMergeChance: 0.2 } },
      { id: "fateDice",       tier: "prism",  name: "운명의 주사위",    desc: "전설 확률 1.5% → 3%, 신화 확률 0.5% → 1% (영구)", effect: { setChance: { legendary: 3, mythic: 1 } } },
      { id: "archmage",       tier: "prism",  name: "대마법사의 서",    desc: "모든 유닛 공격력 +25%",                effect: { allDamage: 0.25 } },
      { id: "timeWarp",       tier: "prism",  name: "시간 왜곡",        desc: "모든 몬스터 이동 속도 영구 -15%",      effect: { monsterSpeedMul: 0.85 } },
      { id: "awaken",         tier: "prism",  name: "각성",             desc: "신화 유닛 공격력 +50%, 특수 능력 쿨타임 -30%", effect: { mythicDamage: 0.5, mythicCooldownMul: 0.7 } },
      { id: "alchemist",      tier: "prism",  name: "연금술사",         desc: "유닛을 팔 때 15% 확률로 같은 등급 랜덤 유닛 1명 획득", effect: { sellCopyChance: 0.15 } },
      { id: "gambler",        tier: "prism",  name: "도박사의 계약",    desc: "웨이브 골드 영구 -20, 대신 신화 확률 3배", effect: { waveGold: -20, mythicChanceMul: 3 } },
      { id: "goldenHand",     tier: "prism",  name: "황금의 손",        desc: "웨이브 골드 2배, 대신 현재 생명력 절반 (최대 생명력은 그대로)", effect: { waveGoldMul: 2, halveLife: true } },
    ],
  },

  // ---------- 디버그 ----------
  debug: {
    summonSimCount: 1000, // 소환 확률 시뮬레이션 횟수
    goldAmount: 1000,     // DEBUG 골드 버튼으로 받는 골드
  },

  // ---------- 효과 표시 시간 (초, 화면용) ----------
  effects: {
    lightning: 0.18,  // 번개 선
    explosion: 0.3,   // 폭발 원
    text: 0.7,        // "치명타!" 같은 글자
    rowFire: 0.8,     // 드래곤 화염 숨결 (가로 한 줄)
    breath: 0.45,     // 아스칼 브레스 (길 구간)
    execute: 0.5,     // 녹스 즉사 표시
    mythicFlash: 0.5, // 신화 등장 시 화면 번쩍임
    mythicBanner: 2.5,// 신화 등장 큰 문구
    // 보스 등장 경고 (WARNING 띠): 보기만 하는 연출, 게임 판정과 관계없음
    bossWarning: {
      duration: 2.5,      // 전체 표시 시간 (초, 펼치기/접기 포함)
      textBlink: 0.15,    // WARNING 글자 빨강/흰색 바뀌는 간격 (초)
      borderBlink: 0.25,  // 화면 테두리 빨강 깜빡임 간격 (초)
      foldSteps: 4,       // 펼치기/접기 단계 수 (픽셀 느낌으로 끊어서 움직임)
      foldTime: 0.25,     // 펼치기(또는 접기)에 걸리는 시간 (초)
    },
    // 출구의 성: 생명력 비율로 금이 감 (보이기만 함, 생명력 규칙과 관계없음)
    castle: {
      scale: 4,                    // 성 격자 한 칸의 픽셀 크기
      crackAt: [0.75, 0.5, 0.25],  // 현재/최대 생명력이 이 값 이하가 될 때마다 균열 1단계씩 (75% 초과 0단계 … 25% 이하 3단계)
      shake: { normal: 0.18, elite: 0.3, boss: 0.5 }, // 몬스터가 들어왔을 때 흔들리는 시간 (초)
      shakePx: 3,                  // 흔들림 크기 (픽셀)
      flashTime: 0.15,             // 빨갛게 번쩍이는 시간 (초)
      debris: { normal: 6, elite: 10, boss: 18, stageUp: 16, heal: 10 }, // 튀는 돌 조각 / 회복 반짝이 수
      smokeMax: 12,                // 3단계 연기 파편 최대 개수
      smokeRate: 3,                // 3단계 연기: 초당 생기는 수
    },
    // 장(챕터) 연출: 보기만 하는 연출, 게임 판정과 관계없음 (장 데이터는 아래 CHAPTERS)
    chapter: {
      transitionTime: 2.4,  // 새 배경이 왼쪽에서 오른쪽으로 덮이는 시간 (초)
      bannerTime: 3.2,      // 가운데 장 이름 띠 표시 시간 (초)
      flashAlpha: 0.25,     // 시작할 때 흰 번쩍임 진하기
      flashTime: 0.5,       // 흰 번쩍임이 사라지는 시간 (초)
      oldFadeTime: 1.5,     // 이전 장 주변 효과가 사라지는 시간 (초)
      scatter: 0.25,        // 몬스터를 위아래로 흩어 그리는 정도 (±칸, 보이기만 함)
      maxAmbient: 120,      // 주변 효과 파편 최대 개수
      waveAmp: 24,          // 경계선 물결 크기 (픽셀)
      noteStart: 0.55,      // 효과음: "휙" 소리 뒤 짧은 음이 시작하는 시각 (초)
      noteGap: 0.16,        // 효과음: 짧은 음 사이 간격 (초)
      whooshTime: 1.3,      // 효과음: "휙" 소리 길이 (초)
      whooshFrom: 250,      // 효과음: "휙" 시작 높이 (Hz)
      whooshTo: 2400,       // 효과음: "휙" 끝 높이 (Hz)
    },
  },

  // ---------- 애니메이션 (보이기만 함: 공격 시점, 피해, 사거리, 몬스터 위치 판정과 관계없음) ----------
  // 시간은 초, 거리는 화면 픽셀, 배율은 1 = 원래 크기
  ANIM: {
    // 숨쉬기: 세로 1 ± amountY, 가로 1 ∓ amountX (sin(시간 × speed))
    breath: { speed: 3, amountY: 0.035, amountX: 0.025, bossMul: 0.5 },
    // 유닛 공격: 움츠리기(공격 직전) → 튀어나가기(공격 순간부터)
    attack: {
      crouchTime: 0.09,  // 다음 공격까지 이만큼 남았고 사거리 안에 적이 있으면 움츠림
      crouchSx: 1.12, crouchSy: 0.88, crouchBack: 2,
      lungeTime: 0.18,   // 공격 자세 그림을 보여 주는 시간
      lungeSx: 0.92, lungeSy: 1.1, lungeForward: 3,
      knightSlashR: 28, knightSlashWidth: 7, // 기사 베기 호 (반지름, 두께)
      sniperSmoke: 3,    // 저격수 총구 연기 수
      lightningSparks: 5,// 번개술사 지팡이 끝 불꽃 수
    },
    // 몬스터 걷기: 그림 2장을 바꾸는 간격 (초)
    walk: { normal: 0.16, fast: 0.09, tank: 0.2, golem: 0.24, bat: 0.1 },
    hop: 3, golemHop: 1.5,          // 통통 튀는 높이
    landSx: 1.08, landSy: 0.92,     // 땅에 닿을 때 찌그러짐
    batBob: 3,                      // 박쥐 위아래 흔들림
    stun: { shake: 1.5, star: 4, spin: 0.22 }, // 기절: 좌우 떨림, 별 크기, 별 도는 속도(값이 작을수록 빠름)
    slowAlpha: 0.45,                // 둔화: 하늘색 실루엣 진하기
    freezeAlpha: 0.85,              // 얼림: 하늘색으로 덮는 진하기
    // 맞았을 때: 흰 번쩍 + 찌그러짐 + 보이는 위치만 뒤로 밀림 (보스는 번쩍만)
    hit: { time: 0.08, sx: 1.08, sy: 0.9, push: 3, bigPush: 6, bigDamage: 40, maxPush: 8, returnSpeed: 40 },
    // 죽을 때 (몬스터는 게임에서 바로 빠지고 연출만 따로 재생)
    death: {
      flatTime: 0.28, flatSx: 1.6, flatSy: 0.1, flatWhite: 0.06, flatBits: 10,
      white: 0.08,                  // 뼈/부서짐 흰색 시간
      bones: 7, boneLife: 0.9, spin: 0.07,
      smokeTime: 0.5, smokeRise: 24, smokePuffs: 12,
      rocks: 10, rockLife: 0.8,
      maxCorpses: 40,               // 동시에 재생하는 죽는 연출 최대 수
    },
    // 소환 연출
    summon: { beamTime: 0.6, dropStart: 0.2, landAt: 0.42, dropHeight: 70, wobbleEnd: 0.75, wobbleSy: 0.7, beamWidth: 30, sparks: 10, ringSize: 70 },
    // 합성 연출
    merge: { pullTime: 0.5, from: [[-70, -30], [70, -30], [0, -80]], wobbleTime: 0.6, sparks: 18, whiteSparks: 8, flashSize: 90, blink: 0.06 },
  },

  // ---------- 알림 문구 표시 시간 (초) ----------
  messages: {
    normal: 1.5,
    boss: 3,          // 보스 등장/처치/돌진 같은 중요한 알림
    battleMove: 1.5,  // 전투 중 유닛을 끌려고 할 때 알림 표시 시간 (초)
    waveClear: 1.5,   // "웨이브 클리어! +OOG" 알림 표시 시간 (초)
    battleMoveText: "전투 중에는 이동할 수 없어요",
  },

  // ---------- 투사체 ----------
  projectile: {
    speed: 12, // 투사체 속도 (칸/초)
  },

  // ---------- 몬스터 종류 ----------
  // hpMul: 웨이브 체력에 곱하는 배율, speed: 초당 이동 칸 수, lifeDamage: 출구 도달 시 생명력 감소
  // shape: 그리는 모양 (circle 원, square 사각형, diamond 마름모)
  monsters: {
    normal: { name: "일반",        hpMul: 1,   speed: 1,   lifeDamage: 1, color: "#7bc96f", radius: 0.3,  shape: "circle" },
    fast:   { name: "빠른 몬스터", hpMul: 0.6, speed: 2,   lifeDamage: 1, color: "#ffd84a", radius: 0.22, shape: "circle" },
    tank:   { name: "방어형",      hpMul: 2,   speed: 0.7, lifeDamage: 1, color: "#9a9a9a", radius: 0.38, shape: "square" },
    elite:  { name: "엘리트",      hpMul: 10,  speed: 0.8, lifeDamage: 3, color: "#a04dff", radius: 0.42, shape: "diamond" },
  },

  // ---------- 보스 ----------
  // hpMul: 그 웨이브 일반 몬스터 체력의 배율 (12단계 조정: 모두 60 → 40/45/22/6, 뒤 웨이브일수록 기본 체력이 크게 올라서 배율은 낮춤)
  // isBoss: 저격수 보스 추가 피해 등에 사용
  // immuneSlow / immuneFreeze: 둔화 / 얼림 면역
  bosses: {
    goblinChief: {
      name: "고블린 족장", hpMul: 50, speed: 0.35, lifeDamage: 10, color: "#4f8a2a", radius: 0.5, shape: "circle", isBoss: true,
      // 체력이 summonAt 비율이 될 때마다 summonType 몬스터 summonCount마리 소환 (초반 난이도 조정: 배율 40 → 50, 졸개 5 → 7)
      // summonInterval: 졸개가 보스 위치에서 1마리씩 나오는 간격 (초, 게임 시간)
      ability: { summonAt: [0.5, 0.25], summonCount: 7, summonType: "normal", summonInterval: 0.35 },
    },
    iceGiant: {
      name: "얼음 거인", hpMul: 45, speed: 0.35, lifeDamage: 10, color: "#8fd8ff", radius: 0.5, shape: "circle", isBoss: true,
      immuneSlow: true, immuneFreeze: true,
      // freezeInterval초마다 freezeRange칸 안 유닛 하나를 freezeDuration초간 얼림 (공격 불가)
      ability: { freezeInterval: 10, freezeRange: 3, freezeDuration: 3 },
    },
    lich: {
      name: "리치", hpMul: 22, speed: 0.35, lifeDamage: 10, color: "#6a3fa0", radius: 0.5, shape: "circle", isBoss: true,
      // 영혼 흡수: absorbRange칸 안에서 몬스터가 죽으면 최대 체력 absorbHeal 회복 + 받는 피해 absorbArmor 감소 (최대 maxArmor)
      // 저주: curseInterval초마다 랜덤 유닛 하나 curseDuration초간 공격 불가
      ability: { absorbRange: 2, absorbHeal: 0.05, absorbArmor: 0.05, maxArmor: 0.5, curseInterval: 15, curseDuration: 5 },
    },
    dragon: {
      name: "고대 드래곤", hpMul: 6, speed: 0.35, lifeDamage: 10, color: "#c0392b", radius: 0.55, shape: "circle", isBoss: true,
      // 비늘 갑옷: 체력 armorBelow 이하에서 받는 피해 armorReduction 감소
      // 화염 숨결: breathInterval초마다 배치 칸 가로 한 줄 유닛 breathDuration초간 공격 불가
      // 분노: 체력 enrageBelow 이하에서 이동속도 enrageSpeedMul배
      ability: { armorBelow: 0.5, armorReduction: 0.5, breathInterval: 20, breathDuration: 3, enrageBelow: 0.2, enrageSpeedMul: 2 },
    },
  },

  boss: {
    waves: { 10: "goblinChief", 20: "iceGiant", 30: "lich", 40: "dragon" },
    timeLimit: 90,        // 이 시간 안에 못 잡으면 보스가 바로 출구로 감 (초)
    minionCount: 5,       // 보스 웨이브에 함께 나오는 졸개 수 (12단계 조정: 10 → 5)
    minionType: "normal",
  },

  // ---------- 웨이브 ----------
  wave: {
    totalWaves: 40,       // 이 웨이브 보스를 잡으면 클리어
    spawnInterval: 0.6,   // 몬스터 등장 간격 (초) (0.8 → 0.6)
    baseHp: 35,           // 1웨이브 일반 몬스터 체력
    hpGrowth: 1.225,      // 웨이브마다 체력 배율 (12단계 조정: 1.14 → 1.225)
    // 초반 몬스터 체력 추가 배율 (초반 난이도 조정: ×1.4 → 구간별). 목록에 없는 웨이브는 ×1 (10웨이브 보스 웨이브 제외)
    earlyHpMult: [
      { from: 1, to: 5, mult: 2.0 },
      { from: 6, to: 9, mult: 1.7 },
    ],

    // 웨이브 구간별 몬스터 구성 (보스 웨이브 제외)
    composition: [
      { from: 1, to: 1,  monsters: { normal: 30 } },
      { from: 2, to: 2,  monsters: { normal: 24, fast: 6 } },
      { from: 3, to: 5,  monsters: { normal: 18, fast: 8, tank: 4 } },
      { from: 6, to: 40, monsters: { normal: 15, fast: 8, tank: 7 } },
    ],
    eliteWaves: [5, 15, 25, 35],  // 엘리트가 추가되는 웨이브
    eliteCount: 1,
  },
  // ---------- 배경음악 (소리는 sound.js가 이 악보로 만든다) ----------
  // 악보: 한 칸 = 8분음표. "D5" = 음 이름 + 옥타브, "-" = 앞 음을 이어서 냄
  // 성부(voices)는 동시에 재생하고, 길이가 다르면 각자 반복. 북(drums): K 작은북, T 큰북, s 스네어, h 찰랑, X 큰북+심벌
  BGM: {
    musicScale: 0.5,      // 음악 음량 배율 (효과음보다 작게)
    fadeTime: 0.5,        // 곡이 바뀔 때 줄어드는/커지는 시간 (초)
    pauseFade: 0.05,      // 일시정지할 때 소리를 끄는 시간 (초)
    lookahead: 0.1,       // 스케줄러가 앞을 내다보는 시간 (초)
    tickMs: 25,           // 스케줄러가 도는 간격 (밀리초)
    chapterFade: 1.2,     // 장이 바뀌어 곡이 바뀔 때만 줄어드는/커지는 시간 (초). 장별 곡은 CHAPTERS의 music
    songs: {
      title: {
        name: "성문 앞 아침", bpm: 100, loop: true,
        voices: [
          { inst: "flute", vol: 0.13, notes: "D5 - - E5 F5 G5 A5 - - G5 F5 E5 D5 - E5 F5 - C5 D5 - - - - - F5 - G5 A5 - B5 C6 - B5 A5 G5 F5 E5 - F5 G5 - E5 D5 - - - - -" },
          { inst: "harp", vol: 0.10, notes: "D3 A3 D4 A3 F4 A3 A2 E3 A3 E3 C4 E3 D3 A3 D4 A3 F4 A3 D3 A3 D4 A3 F4 A3 F2 C3 F3 C3 A3 C3 C3 G3 C4 G3 E4 G3 A2 E3 A3 E3 C4 E3 D3 A3 D4 A3 F4 A3" },
          { inst: "drone", vol: 0.05, notes: "D2 - - - - - ".repeat(8) },
        ],
        drums: "",
      },
      early: {
        name: "기사단의 행진", bpm: 176, loop: true,
        voices: [
          { inst: "shawm", vol: 0.12, notes: "G4 - B4 D5 - B4 C5 - E5 D5 - B4 A4 - B4 C5 - A4 G4 - F4 G4 - - D5 - G5 F5 - D5 E5 - C5 D5 - B4 C5 - A4 B4 - G4 A4 - F4 G4 - -" },
          { inst: "lute", vol: 0.14, notes: "G2 - - D3 - - C3 - - G2 - - D3 - - A2 - - G2 - - D3 - - G2 - - D3 - - C3 - - G2 - - F2 - - C3 - - G2 - - D3 - -" },
          { inst: "drone", vol: 0.04, notes: "G2 - - - - - ".repeat(8) },
        ],
        drums: "K - h s - h",
      },
      late: {
        name: "그림자 숲", bpm: 140, loop: true,
        voices: [
          { inst: "shawm", vol: 0.11, notes: "A4 - C5 E5 D5 C5 B4 - G4 - B4 D5 C5 B4 A4 - F4 - A4 C5 B4 A4 G4 - A4 - E5 - A5 - - - C5 - B4 A4 G4 - A4 - E4 - G4 A4 B4 - G4 - F4 - G4 A4 C5 - B4 - A4 - - - - - - -" },
          { inst: "lute", vol: 0.12, notes: "A2 E3 A3 E3 A2 E3 A3 E3 G2 D3 G3 D3 G2 D3 G3 D3 F2 C3 F3 C3 F2 C3 F3 C3 E2 B2 E3 B2 E2 B2 E3 B2 A2 E3 A3 E3 A2 E3 A3 E3 C3 G3 C4 G3 C3 G3 C4 G3 F2 C3 F3 C3 G2 D3 G3 D3 A2 E3 A3 E3 A2 E3 A3 E3" },
          { inst: "drone", vol: 0.04, notes: "A1 - - - - - - - ".repeat(8) },
        ],
        drums: "K - h - s - h h",
      },
      // 2장 곡: 한 바퀴 32박 (4/4박자 8마디), 반짝임은 마디 화음 Dm Dm Gm A Dm Gm A Dm을 8분음표로
      frost: {
        name: "얼어붙은 설원", bpm: 84, loop: true,
        voices: [
          { inst: "tri", vol: 0.13, notes: "A4 - D5 - F5 - E5 - D5 - - - A4 - - - A#4 - D5 - G5 - F5 - E5 - - - - - R - A4 - D5 - F5 - A5 - G5 - - - F5 - E5 - F5 - E5 - D5 - C#5 - D5 - - - - - - -" },
          { inst: "sine", vol: 0.16, notes: "D3 - - - A2 - - - D3 - - - F3 - - - G2 - - - A#2 - - - A2 - - - C#3 - - - D3 - - - A2 - - - A#2 - - - G2 - - - A2 - - - A2 - - - D3 - - - - - - -" },
          { inst: "bell", vol: 0.025, notes: "D6 F6 A6 F6 D6 F6 A6 F6 D6 F6 A6 F6 D6 F6 A6 F6 D6 G6 A#6 G6 D6 G6 A#6 G6 C#6 E6 A6 E6 C#6 E6 A6 E6 D6 F6 A6 F6 D6 F6 A6 F6 D6 G6 A#6 G6 D6 G6 A#6 G6 C#6 E6 A6 E6 C#6 E6 A6 E6 D6 F6 A6 F6 D6 F6 A6 F6" },
        ],
        drums: "",
      },
      // 4장 곡: 한 바퀴 32박, 베이스는 마디 근음 E E C D E E F E를 8분음표로 (옥타브 2 2 3 2 2 2 3 2)
      fire: {
        name: "불타는 화산", bpm: 132, loop: true,
        voices: [
          { inst: "square", vol: 0.06, notes: "E4 - G4 - B4 - A4 G4 F#4 - E4 - B3 - - - C5 - B4 - A4 - G4 - A4 - F#4 - D4 - - - E4 E4 G4 - B4 - E5 - D5 - B4 - G4 - B4 - C5 - B4 A4 F4 - A4 - G#4 - F4 - E4 - - -" },
          { inst: "sawLow", vol: 0.08, notes: "E2 E2 E3 E2 E2 E2 E3 E2 E2 E2 E3 E2 E2 E2 E3 E2 C2 C2 C3 C2 C2 C2 C3 C2 D2 D2 D3 D2 D2 D2 D3 D2 E2 E2 E3 E2 E2 E2 E3 E2 E2 E2 E3 E2 E2 E2 E3 E2 F2 F2 F3 F2 F2 F2 F3 F2 E2 E2 E3 E2 E2 E2 E3 E2" },
        ],
        drums: "B - n -",
      },
      boss: {
        name: "검은 성의 군주", bpm: 96, loop: true,
        voices: [
          { inst: "brass", vol: 0.08, notes: "E4 - - - F4 - E4 - D4 - - - E4 - - - G4 - - - F4 - E4 - F4 - - - E4 - - - B4 - - - C5 - B4 - A4 - - - G4 - F4 - G4 - A4 - B4 - C5 - B4 - - - - - - -" },
          { inst: "brass", vol: 0.07, notes: "E3 - - - F3 - E3 - D3 - - - E3 - - - G3 - - - F3 - E3 - F3 - - - E3 - - - B3 - - - C4 - B3 - A3 - - - G3 - F3 - G3 - A3 - B3 - C4 - B3 - - - - - - -" },
          { inst: "organ", vol: 0.06, notes: "E2 - - - - - - - E2 - - - - - - - E2 - - - - - - - E2 - - - - - - - E2 - - - - - - - F2 - - - - - - - D2 - - - - - - - E2 - - - - - - -" },
          { inst: "pulse", vol: 0.20, notes: "E2 E2 - E2 E2 - E2 E2 E2 E2 - E2 E2 - E2 E2 E2 E2 - E2 E2 - E2 E2 E2 E2 - E2 E2 - E2 E2 E2 E2 - E2 E2 - E2 E2 F2 F2 - F2 F2 - F2 F2 D2 D2 - D2 D2 - D2 D2 E2 E2 - E2 E2 - E2 E2" },
        ],
        drums: "X - - T T - s - T - - T T - s - T - - T T - s - T - - T T - s - X - - T T - s - T - - T T - s - T - - T T - s - T - T T T T s s",
      },
      augment: {
        name: "수도원의 별빛", bpm: 70, loop: true,
        voices: [
          { inst: "flute", vol: 0.12, notes: "C5 - - - A4 - - - B4 - - - C5 - - - D5 - C5 - A4 - G4 - F4 - - - - - - -" },
          { inst: "harp", vol: 0.09, notes: "F3 C4 F4 A4 C5 A4 F4 C4 G3 D4 G4 B4 D5 B4 G4 D4 D3 A3 D4 F4 A4 F4 D4 A3 F3 C4 F4 A4 C5 A4 F4 C4" },
          { inst: "drone", vol: 0.05, notes: "F2 - - - - - - - ".repeat(4) },
        ],
        drums: "",
      },
      win: {
        name: "개선 팡파르", bpm: 200, loop: false,
        voices: [
          { inst: "brass", vol: 0.09, notes: "C5 - C5 C5 G5 - - - E5 - G5 - C6 - - - - - - - - - - -" },
          { inst: "brass", vol: 0.07, notes: "C4 - C4 C4 E4 - - - C4 - E4 - G4 - - - - - - - - - - -" },
          { inst: "drone", vol: 0.05, notes: "C2 - - - - - - - G2 - - - C2 - - - - - - - - - - -" },
        ],
        drums: "s s s s K - - - s - K - X - - - - - - - - - - -",
      },
      lose: {
        name: "무너진 성벽", bpm: 76, loop: false,
        voices: [
          { inst: "flute", vol: 0.12, notes: "A4 - G4 - F4 - E4 - F4 - E4 - D4 - - - - - - - - - - -" },
          { inst: "lute", vol: 0.13, notes: "D3 - - - A2 - - - A#2 - - - A2 - - - D2 - - - - - - -" },
          { inst: "drone", vol: 0.05, notes: "D2" + " -".repeat(23) },
        ],
        drums: "T" + " -".repeat(23),
      },
    },
  },
};

// =============================================
// 장(챕터): 10웨이브마다 맵 배경과 몬스터 그림이 바뀐다 (보이는 것만, 능력치는 같음)
// monsters: 몬스터 종류(normal/fast/tank/elite)별 이름과 그림 키 (sprites.js의 MONSTER_LOOKS)
// 보스 웨이브 졸개와 고블린 족장이 부르는 졸개는 그 장의 normal 그림을 쓴다
// bg: 바탕 / 점1 / 점2 / 작은 점들 / 길 테두리 / 길 / 길 점1 / 길 점2
// ambient: 주변 효과 (leaves 나뭇잎+모닥불 연기+빛줄기, snow 눈, fog 안개+초록 불씨, embers 불씨)
// ambientMax: 그 장의 주변 효과 파편 최대 개수 (없으면 BALANCE.effects.chapter.maxAmbient)
// music: 장 배경음악 (BGM.songs 키), glow: 장 전환 경계선 빛 색, sound: 장 전환 효과음 (파형, 음 높이 목록, 음량)
// =============================================
const CHAPTERS = [
  {
    id: 1, music: "early", name: "고블린의 숲", from: 1, to: 10, waves: "1~10웨이브", boss: "고블린 족장",
    monsters: {
      normal: { name: "고블린 졸병", sprite: "goblinSoldier" },
      fast:   { name: "들늑대",      sprite: "wildWolf" },
      tank:   { name: "고블린 방패병", sprite: "goblinShield" },
      elite:  { name: "오우거",      sprite: "ogre" },
    },
    bg: { base: "#4f8a3a", dot1: "#447c32", dot2: "#5c9a44", specks: ["#7fbf3a", "#c9a227", "#6b8a3a"], pathEdge: "#3a2414", path: "#8a6a3e", pathDot1: "#7a5a32", pathDot2: "#a07a4a" },
    ambient: "leaves", ambientMax: 40, glow: "#ffe066",
    sound: { type: "triangle", notes: [523, 659, 784, 1047], vol: 0.16 },
  },
  {
    id: 2, music: "frost", name: "얼어붙은 설원", from: 11, to: 20, waves: "11~20웨이브", boss: "얼음 거인",
    monsters: {
      normal: { name: "새끼 설인",   sprite: "yetiCub" },
      fast:   { name: "서리 늑대",   sprite: "frostWolf" },
      tank:   { name: "얼음 골렘",   sprite: "iceGolem" },
      elite:  { name: "설인 우두머리", sprite: "yetiChief" },
    },
    bg: { base: "#e6f3fb", dot1: "#d2e6f3", dot2: "#f6fbff", specks: ["#ffffff", "#bfe4ff", "#9fd8ff"], pathEdge: "#8fb8d8", path: "#cfe6f5", pathDot1: "#b8d6ec", pathDot2: "#e8f4fc" },
    ambient: "snow", glow: "#ffffff",
    sound: { type: "sine", notes: [587, 740, 880, 1175, 1480], vol: 0.16 },
  },
  {
    id: 3, music: "late", name: "저주받은 묘지", from: 21, to: 30, waves: "21~30웨이브", boss: "리치",
    monsters: {
      normal: { name: "해골 병사", sprite: "skeleton" },
      fast:   { name: "흡혈 박쥐", sprite: "vampireBat" },
      tank:   { name: "해골 기사", sprite: "skeletonKnight" },
      elite:  { name: "망령 군주", sprite: "wraithLord" },
    },
    bg: { base: "#7d6b9a", dot1: "#6c5a88", dot2: "#8e7cab", specks: ["#5dff8a", "#c9b8e8", "#3e2a66"], pathEdge: "#4a3c4e", path: "#a8957a", pathDot1: "#968268", pathDot2: "#b8a68a" },
    ambient: "fog", glow: "#5dff8a",
    sound: { type: "square", notes: [440, 415, 349, 330, 262], vol: 0.05 },
  },
  {
    id: 4, music: "fire", name: "불타는 화산", from: 31, to: 40, waves: "31~40웨이브", boss: "고대 드래곤",
    monsters: {
      normal: { name: "화염 임프", sprite: "fireImp" },
      fast:   { name: "불꽃 박쥐", sprite: "flameBat" },
      tank:   { name: "용암 골렘", sprite: "lavaGolem" },
      elite:  { name: "새끼 와이번", sprite: "wyvernling" },
    },
    bg: { base: "#7a3b2e", dot1: "#6a3024", dot2: "#8c4a36", specks: ["#ff8c2a", "#ffe066", "#3a2020"], pathEdge: "#3a1a14", path: "#b0886a", pathDot1: "#9a7458", pathDot2: "#c49a78" },
    ambient: "embers", glow: "#ff8c2a",
    sound: { type: "sawtooth", notes: [196, 247, 294, 392, 494], vol: 0.05 },
  },
];

// 웨이브 번호 → 장 번호 (1~4). 범위 밖이면 가장 가까운 장
function getChapter(wave) {
  if (!(wave >= CHAPTERS[0].from)) return CHAPTERS[0].id;
  for (const ch of CHAPTERS) if (wave <= ch.to) return ch.id;
  return CHAPTERS[CHAPTERS.length - 1].id;
}
