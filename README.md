# 판타지 랜덤 디펜스

웹프로그래밍 기말과제로 만든 랜덤 타워디펜스 게임입니다. 골드로 유닛을 랜덤 소환해 길 옆 칸에 놓고, 같은 캐릭터 3명을 모아 합성하면서 40웨이브(10웨이브마다 보스)를 버티면 클리어입니다. 라이브러리 없이 HTML, CSS, JavaScript와 Canvas로 만들었고, `index.html`을 더블클릭하면 인터넷 없이도 실행됩니다.

## 공개 주소

- [https://kevindaebruyne.github.io/fantasy-random-defense/](https://kevindaebruyne.github.io/fantasy-random-defense/)

## 페이지

| 페이지 | 파일 | 내용 |
| --- | --- | --- |
| 게임 (첫 화면) | [index.html](index.html) | Canvas 게임 화면, 생명력·골드·웨이브 상단 바, 소환·강화·다음 웨이브 버튼, 유닛 정보창과 플레이 가이드 |
| 도감 | [gallery.html](gallery.html) | 유닛 7종 × 4등급과 신화 5종, 장별 몬스터 16종, 보스 4종, 장별 배경과 장 전환 연출, 증강 카드, 이펙트 시연 |
| 소개 | [about.html](about.html) | 게임 소개, 조작법 표, 만든 사람(프로필 그림, 역할), 사용 기술 |

세 페이지 모두 `<header>`(제목 + `<nav>` 메뉴) → `<main>` → `<footer>` 구조이고, 같은 `style.css`를 씁니다. 메뉴에서 지금 보고 있는 페이지는 노란색으로 강조하고 `aria-current="page"`를 붙였습니다.

![세 페이지가 nav 메뉴로 서로 이어진 사이트맵](images/site-map.svg)

## 기능

### 1. 랜덤 소환 (등급 확률)

소환 버튼을 누르면 20골드를 내고 랜덤 유닛 1명을 받습니다. 등급 확률은 일반 65%, 희귀 25%, 영웅 8%, 전설 1.5%, 신화 0.5%이고, 10웨이브까지는 초반 확률(일반 78%, 희귀 18%, 영웅 3.5%, 전설 0.4%, 신화 0.1%)을 씁니다. 등급을 뽑은 다음 그 등급 안에서 유닛 종류를 무작위로 고릅니다. 시작 골드는 100입니다.

등급 확률표에서 등급 하나를 뽑는 코드입니다.

```js
// js/game.js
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
```

### 2. 배치와 자동 합성

맵에는 길 옆에 배치 칸 20개가 있고, 한 칸에는 같은 캐릭터(종류와 등급이 같은 유닛)만 2명까지 들어갑니다. 소환한 유닛은 빈 칸 → 같은 캐릭터가 1명 있는 칸 → 같은 캐릭터가 2명 있는 칸 순서로 자리를 찾고, 2명 있는 칸에 3번째가 들어오면 바로 합성됩니다. 합성하면 3명이 사라지고 한 단계 위 등급의 랜덤 유닛 1명이 나옵니다. 전설과 신화는 더 합성되지 않습니다.

유닛을 칸에 넣으면 이동·합성·불가 중 무엇이 되는지 정하는 코드입니다.

```js
// js/game.js
function getSlotFit(slot, unit) {
  const others = slot.units;
  if (others.length === 0) return { action: "move" };
  if (!isSameCharacter(others[0], unit)) {
    return { action: "invalid", reason: "같은 캐릭터(종류와 등급이 같은 유닛)만 한 칸에 둘 수 있습니다" };
  }
  if (others.length < BALANCE.placement.maxPerSlot) return { action: "move" };
  // ...
  return { action: "merge" };
}
```

### 3. 드래그 이동과 맞바꾸기

웨이브 사이 준비 시간에는 유닛을 마우스로 끌어 다른 칸에 놓을 수 있습니다. 빈 칸이면 이동, 같은 캐릭터 2명이 있는 칸이면 합성, 다른 캐릭터가 있는 칸이면 두 칸의 유닛을 통째로 맞바꿉니다. 웨이브가 진행 중일 때는 끌기를 막고 "전투 중에는 이동할 수 없어요"라고 알려 줍니다. 마우스 위치는 `getBoundingClientRect()`로 캔버스 안의 칸 좌표로 바꿉니다.

유닛을 놓을 칸에 따라 결과를 미리 판정하는 코드입니다.

```js
// js/game.js
function getDropResult(fromSlot, unit, toSlot) {
  if (isGameEnded()) return { action: "invalid", reason: "게임이 끝났습니다" };
  if (game.augmentChoice) return { action: "invalid", reason: "증강을 먼저 선택하세요" };
  if (fromSlot === toSlot) return { action: "none" };
  if (toSlot.units.length > 0 && !isSameCharacter(toSlot.units[0], unit)) return { action: "swap" };
  return getSlotFit(toSlot, unit);
}
```

### 4. 웨이브 진행 (체력 증가, 생명력)

"다음 웨이브" 버튼을 누르면 몬스터 30마리가 0.6초 간격으로 나옵니다 (5, 15, 25, 35웨이브는 엘리트 1마리 추가). 몬스터 체력은 1웨이브 35에서 웨이브마다 1.225배씩 늘고, 1~5웨이브는 2배, 6~9웨이브는 1.7배를 더 곱합니다. 몬스터가 출구에 닿으면 생명력이 줄고(일반 1, 엘리트 3, 보스 10), 시작 생명력 20이 0이 되면 게임 오버입니다. 웨이브를 깨면 생명력 1을 회복하고(최대 생명력까지), 다음 웨이브 몫의 골드를 받습니다 (2~10웨이브 30, 11~25웨이브 50, 26~40웨이브 60).

웨이브 번호로 그 웨이브 몬스터의 기본 체력을 계산하는 코드입니다.

```js
// js/game.js
function getWaveHp(wave) {
  const w = BALANCE.wave;
  const entry = w.earlyHpMult.find((e) => wave >= e.from && wave <= e.to);
  const early = entry ? entry.mult : 1;
  return Math.round(w.baseHp * Math.pow(w.hpGrowth, wave - 1) * early);
}
```

### 5. 유닛 7종 특수 능력

유닛은 사거리 안의 몬스터를 자동으로 공격하고, 종류마다 특수 능력이 있습니다. 궁수는 영웅 2발·전설 3발로 여러 몬스터를 동시에 쏘고, 기사는 맞은 몬스터를 0.3초(영웅 이상 0.6초) 기절시킵니다. 버퍼는 주변 3칸 유닛의 공격력과 공격 속도를 올리고, 번개술사는 3마리(영웅 5, 전설 8)에게 연쇄로 맞힙니다. 저격수는 보스에게 추가 피해를 주고, 폭탄병은 범위 폭발, 얼음술사는 이동 속도를 20%(영웅 30%, 전설 40%) 늦춥니다.

유닛이 공격할 대상을 찾고, 궁수는 여러 발, 번개술사는 연쇄 번개로 공격하는 부분입니다.

```js
// js/game.js
    const stats = getUnitStats(unit);
    const ability = getAbility(unit);
    const shots = ability.shots || 1; // 궁수만 여러 발
    const targets = findTargets(x, y, stats.range, shots);
    // ...
    if (unit.type === "lightning" && unit.grade !== "mythic") {
      castChainLightning(unit, x, y, targets[0], stats.damage);
    } else {
      for (const target of targets) fireProjectile(unit, x, y, target, stats);
    }
```

### 6. 보스전 4종

10, 20, 30, 40웨이브에는 보스 1마리와 졸개 5마리가 나오고, 등장할 때 화면에 WARNING 띠가 지나갑니다. 고블린 족장은 체력 50%와 25%에서 졸개 7마리를 부르고, 얼음 거인은 둔화·얼림에 면역이며 10초마다 3칸 안의 유닛 하나를 3초 얼립니다. 리치는 2칸 안에서 몬스터가 죽으면 체력을 회복하고 받는 피해가 줄며, 15초마다 유닛 하나를 5초 저주합니다. 고대 드래곤은 체력 50% 이하에서 받는 피해가 절반이 되고, 20초마다 유닛이 있는 가로 한 줄을 3초 동안 공격 불가로 만들며, 20% 이하에서 2배 빨라집니다. 보스를 90초 안에 못 잡으면 바로 출구로 가서 생명력이 10 줄어듭니다.

보스 제한 시간이 끝나면 출구로 보내는 코드입니다.

```js
// js/game.js
  // 제한 시간이 끝나면 바로 출구로
  game.bossTimer -= dt;
  if (game.bossTimer <= 0) {
    game.bossTimer = 0;
    pushEvent("제한 시간 종료! " + data.name + "이(가) 출구로 돌진합니다", "#ff5a5a", BALANCE.messages.boss);
    monsterEscaped(boss);
    return;
  }
```

### 7. 골드, 강화, 판매

강화는 등급별로 하고, 한 번 할 때마다 그 등급 유닛 전체(이미 있는 유닛과 앞으로 나올 유닛)의 공격력이 10%씩 오릅니다. 비용은 50골드에서 시작해 레벨마다 30골드씩 늘고 최대 20레벨입니다. 유닛을 누른 뒤 S 키나 판매 버튼을 누르면 등급별 가격(일반 10, 희귀 30, 영웅 100, 전설 350, 신화 600골드)에 팝니다.

강화 비용을 계산하고 강화하는 코드입니다.

```js
// js/game.js
function getUpgradeCost(gradeKey) {
  const base = BALANCE.upgrade.baseCost + getUpgradeLevel(gradeKey) * BALANCE.upgrade.costPerLevel;
  return Math.round(base * mulAug("upgradeCostMul"));
}
// ...
function upgradeGrade(gradeKey) {
  if (!canUpgrade(gradeKey)) return 0;
  game.gold -= getUpgradeCost(gradeKey);
  game.upgrades[gradeKey] += 1;
  return game.upgrades[gradeKey];
}
```

### 8. 증강 선택

10, 20, 30웨이브 보스를 잡고 웨이브가 끝나면 게임이 멈추고 증강 카드 3장이 나옵니다. 카드 등급은 실버 50%, 골드 35%, 프리즘 15%로 정해지고, 등급마다 10개씩 모두 30개의 증강이 있습니다. 새로고침은 1번 할 수 있고, 30웨이브까지 프리즘이 한 번도 안 나왔으면 프리즘이 확정으로 나옵니다. 고른 증강은 오른쪽 목록에 쌓입니다.

증강 선택 화면을 여는 코드입니다.

```js
// js/game.js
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
```

### 9. 장 전환

10웨이브마다 장이 바뀝니다 (1장 고블린의 숲, 2장 얼어붙은 설원, 3장 저주받은 묘지, 4장 불타는 화산). 다음 장의 첫 웨이브 준비 시간이 되면 새 배경이 왼쪽에서 오른쪽으로 2.4초 동안 덮이고, 가운데에 장 이름 띠가 나오며, 몬스터 그림과 배경음악도 그 장의 것으로 바뀝니다.

장이 바뀌었는지 확인하고 전환 연출과 소리를 시작하는 코드입니다.

```js
// js/ui.js
  const target = getTargetChapter();
  if (target !== chapterView.current) {
    if (chapterSnap || target !== chapterView.current + 1) {
      snapChapterView(chapterView, target);
    } else {
      startChapterTransition(chapterView, target);
      Sound.play("chapter_" + target);
      Sound.setNextFade(BALANCE.BGM.chapterFade); // 장 곡으로 바뀔 때만 1.2초 동안 줄었다 커짐
    }
  }
```

### 10. 소리 (Web Audio)

효과음과 배경음악은 소리 파일 없이 Web Audio API로 코드에서 만듭니다. 오실레이터로 음 하나를 만들고 게인으로 크기를 줄여 효과음을 내고, 배경음악은 `balance.js`에 적은 음표 문자열을 순서대로 연주합니다. 상단 바의 버튼으로 전체 소리와 음악만 따로 끄고 켤 수 있고, 볼륨 막대로 크기를 바꿉니다. 브라우저는 클릭한 뒤에만 소리를 허용해서 "게임 시작"을 누를 때 소리를 켭니다.

음 하나를 만드는 함수입니다.

```js
// js/sound.js
  function tone(freq, dur, { type = "sine", vol = 0.3, delay = 0, slideTo = null, attack = 0.005 } = {}) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    // ...
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    return dur + delay;
  }
```

## 화면

![1웨이브 준비 시간. 유닛 3명을 놓았고 아래 정보창에 플레이 가이드가 보입니다](screenshots/start.png)

![소환 버튼을 누른 순간. 빈 칸 위로 파란 빛기둥이 내려옵니다](screenshots/summon.png)

![1장 고블린의 숲 9웨이브. 몬스터가 길을 따라 몰려오고 유닛 여러 명이 공격합니다](screenshots/battle.png)

![10웨이브 시작. 화면 가운데에 WARNING 띠와 "고블린 족장 등장!" 문구가 나옵니다](screenshots/boss-warning.png)

![고블린 족장과 졸개들. 위쪽에 보스 체력 막대와 남은 시간이 보입니다](screenshots/boss.png)

![보스를 잡은 뒤 증강 카드 3장을 고르는 화면](screenshots/augment.png)

![11웨이브 준비 시간. 설원 배경이 덮이면서 "2장 · 얼어붙은 설원" 띠가 나옵니다](screenshots/chapter2.png)

![게임 오버 화면. 도달 웨이브, 남은 생명력, 남은 유닛이 보입니다](screenshots/game-over.png)

![도감 페이지. 유닛을 등급별로 모아 보여 줍니다](screenshots/gallery.png)

![소개 페이지. 게임 소개, 조작법, 만든 사람, 사용 기술이 있습니다](screenshots/about.png)

## 이번에 배운 것

- Canvas에 `requestAnimationFrame`으로 매 프레임 화면 전체를 다시 그리는 방법과, 프레임 사이 시간(dt)으로 움직임을 계산하는 방법
- 마우스 좌표를 `getBoundingClientRect()`로 캔버스 안 좌표로 바꾸는 방법 (페이지에 머리말이 생겨 캔버스 위치가 바뀌어도 맞음)
- 숫자와 데이터를 `balance.js` 한 파일에 모으고, 로직은 그 데이터를 읽게 만들면 밸런스를 고치기 쉽다는 것
- Web Audio API의 오실레이터와 게인으로 소리 파일 없이 효과음과 음악을 만드는 방법
- `header`, `nav`, `main`, `footer` 같은 의미 있는 태그로 여러 페이지의 뼈대를 맞추고, 지금 페이지를 `aria-current`로 표시하는 방법
- GitHub Pages는 파일 이름의 대소문자를 구분해서, 경로를 실제 파일 이름과 똑같이 써야 한다는 것

처음에는 자동 시뮬레이션으로 클리어율을 맞춰서 난이도를 정했는데, 직접 해 보니 너무 쉬웠습니다. 그래서 여러 번 직접 플레이하면서 몬스터 체력과 웨이브 골드를 다시 고쳤습니다. 숫자만 보고 정한 난이도와 실제로 해 본 느낌이 다를 수 있다는 것을 알게 되었습니다.

기획, 규칙과 밸런스 결정, 플레이 테스트는 직접 했고, 코드는 Claude(AI)의 도움을 받아 작성했습니다.

글꼴: 갈무리11 (SIL Open Font License, assets/fonts/OFL.txt)
