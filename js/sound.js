// =============================================
// sound.js - 효과음 (Web Audio API로 코드에서 소리를 만든다, 소리 파일 없음)
// 11단계: 소환/합성/강화/판매/공격/처치/생명력/보스/증강/게임 오버/클리어
// =============================================

const Sound = (() => {
  // 공격 소리는 동시에 이 개수까지만 (너무 시끄럽지 않게)
  const MAX_ATTACK_VOICES = 4;
  // 같은 소리를 너무 자주 내지 않게 하는 최소 간격 (초)
  const MIN_GAP = { attack: 0.05, kill: 0.06, hurt: 0.1 };

  let ctx = null;        // AudioContext (처음 쓸 때 만든다: 브라우저는 클릭 이후에만 소리를 허용)
  let master = null;     // 전체 볼륨
  let volume = 0.6;      // 0 ~ 1
  let muted = false;
  let activeAttacks = 0; // 지금 울리고 있는 공격 소리 수
  const lastPlayed = {}; // 소리 종류별 마지막 재생 시각

  // 저장된 설정 불러오기 (저장소를 못 쓰는 환경이면 기본값)
  try {
    const saved = JSON.parse(localStorage.getItem("td-sound") || "null");
    if (saved) {
      volume = typeof saved.volume === "number" ? saved.volume : volume;
      muted = !!saved.muted;
    }
  } catch (e) { /* 무시 */ }

  function save() {
    try { localStorage.setItem("td-sound", JSON.stringify({ volume, muted })); } catch (e) { /* 무시 */ }
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    applyVolume();
    return ctx;
  }

  function applyVolume() {
    if (master) master.gain.value = muted ? 0 : volume * 0.5;
  }

  // 사용자가 클릭했을 때 불러서 소리를 켠다 (시작 버튼 등)
  function unlock() {
    const c = ensureContext();
    if (c && c.state === "suspended") c.resume();
  }

  // ---------- 소리 재료 ----------

  // 음 하나: 주파수 freq에서 (slideTo가 있으면 그쪽으로 미끄러지며) dur초
  function tone(freq, dur, { type = "sine", vol = 0.3, delay = 0, slideTo = null, attack = 0.005 } = {}) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    return dur + delay;
  }

  // 잡음: 필터로 높은/낮은 소리를 골라 "쉭", "쾅" 같은 소리
  function noise(dur, { vol = 0.3, delay = 0, filter = "lowpass", freq = 1000, slideTo = null, q = 1 } = {}) {
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(gain).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
    return dur + delay;
  }

  // 음 여러 개를 차례로 (아르페지오)
  function arpeggio(freqs, step, opts) {
    let end = 0;
    freqs.forEach((f, i) => { end = Math.max(end, tone(f, opts.dur || 0.25, { ...opts, delay: (opts.delay || 0) + i * step })); });
    return end;
  }

  // ---------- 소리 목록 ----------

  const SOUNDS = {
    // 소환 (등급이 높을수록 음이 많고 밝아짐)
    summon_common:    () => tone(520, 0.12, { type: "triangle", vol: 0.25 }),
    summon_rare:      () => arpeggio([520, 780], 0.07, { type: "triangle", vol: 0.25, dur: 0.18 }),
    summon_epic:      () => arpeggio([523, 659, 784], 0.07, { type: "triangle", vol: 0.28, dur: 0.25 }),
    summon_legendary: () => {
      arpeggio([523, 659, 784, 1047], 0.08, { type: "square", vol: 0.12, dur: 0.3 });
      return tone(1568, 0.6, { type: "sine", vol: 0.12, delay: 0.32 });
    },
    // 신화: 낮은 울림 + 큰 화음 + 반짝이는 소리
    summon_mythic: () => {
      tone(65, 1.4, { type: "sawtooth", vol: 0.2, slideTo: 130 });
      [261, 329, 392, 523, 659].forEach((f) => tone(f, 1.6, { type: "triangle", vol: 0.1, delay: 0.15, attack: 0.08 }));
      for (let i = 0; i < 8; i++) tone(1500 + i * 220, 0.15, { type: "sine", vol: 0.08, delay: 0.3 + i * 0.06 });
      return noise(1.2, { vol: 0.12, filter: "highpass", freq: 3000, slideTo: 9000, delay: 0.1 });
    },

    merge: () => {
      tone(300, 0.3, { type: "sawtooth", vol: 0.1, slideTo: 900 });
      return arpeggio([880, 1175], 0.08, { type: "sine", vol: 0.2, dur: 0.3, delay: 0.25 });
    },
    upgrade: () => {
      noise(0.08, { vol: 0.35, filter: "bandpass", freq: 2500, q: 4 }); // 망치 "깡"
      tone(1200, 0.4, { type: "square", vol: 0.06 });
      return tone(660, 0.3, { type: "triangle", vol: 0.2, delay: 0.1, slideTo: 990 });
    },
    // 판매: 동전 "띠링" (높은 음 두 개가 빠르게, 살짝 쇳소리)
    sell: () => {
      tone(1976, 0.08, { type: "square", vol: 0.06 });
      tone(1976, 0.08, { type: "sine", vol: 0.18 });
      tone(2637, 0.3, { type: "square", vol: 0.05, delay: 0.07 });
      return tone(2637, 0.3, { type: "sine", vol: 0.18, delay: 0.07 });
    },

    // 공격 (짧고 작게)
    attack_archer:    () => tone(700, 0.08, { type: "triangle", vol: 0.08, slideTo: 300 }),
    attack_knight:    () => noise(0.09, { vol: 0.12, filter: "bandpass", freq: 1800, slideTo: 600, q: 2 }),
    attack_buffer:    () => tone(880, 0.1, { type: "sine", vol: 0.05 }),
    attack_lightning: () => noise(0.12, { vol: 0.1, filter: "highpass", freq: 2500 }),
    attack_sniper:    () => noise(0.12, { vol: 0.18, filter: "lowpass", freq: 3000, slideTo: 200 }),
    attack_bomber:    () => noise(0.25, { vol: 0.2, filter: "lowpass", freq: 600, slideTo: 80 }),
    attack_ice:       () => tone(1600, 0.1, { type: "sine", vol: 0.06, slideTo: 2400 }),
    attack_mythic_askal: () => noise(0.4, { vol: 0.2, filter: "lowpass", freq: 900, slideTo: 150 }),
    attack_mythic:    () => tone(440, 0.15, { type: "sawtooth", vol: 0.05, slideTo: 880 }),

    kill: () => tone(400, 0.07, { type: "square", vol: 0.04, slideTo: 150 }),
    hurt: () => {
      tone(110, 0.25, { type: "sawtooth", vol: 0.2, slideTo: 55 });
      return noise(0.15, { vol: 0.15, filter: "lowpass", freq: 400 });
    },
    shield: () => arpeggio([988, 1319], 0.06, { type: "sine", vol: 0.15, dur: 0.3 }),

    // 보스 등장 경고: 사이렌 (높낮이가 오르내리는 소리 3번) + 낮은 북소리
    bossWarning: () => {
      const cycle = 0.6;
      for (let i = 0; i < 3; i++) {
        const t = i * cycle;
        tone(440, cycle / 2, { type: "sawtooth", vol: 0.1, delay: t, slideTo: 880, attack: 0.03 });
        tone(880, cycle / 2, { type: "sawtooth", vol: 0.1, delay: t + cycle / 2, slideTo: 440, attack: 0.01 });
        noise(0.3, { vol: 0.3, filter: "lowpass", freq: 180, delay: t });
      }
      return cycle * 3;
    },
    bossDefeat: () => arpeggio([392, 523, 659, 784], 0.1, { type: "triangle", vol: 0.2, dur: 0.4 }),
    timeStop: () => tone(1200, 0.6, { type: "sine", vol: 0.12, slideTo: 300 }),
    execute: () => tone(200, 0.3, { type: "sawtooth", vol: 0.1, slideTo: 60 }),

    augmentOpen: () => {
      for (let i = 0; i < 6; i++) tone(1047 + i * 180, 0.4, { type: "sine", vol: 0.07, delay: i * 0.05 });
      return 0.7;
    },
    augmentPick: () => arpeggio([784, 1047, 1319], 0.06, { type: "triangle", vol: 0.2, dur: 0.35 }),
    // 새로고침: 카드를 촤라락 섞는 소리 (짧은 "탁" 소리 여러 개 + 마지막에 카드를 모으는 "톡")
    reroll: () => {
      noise(0.35, { vol: 0.06, filter: "bandpass", freq: 1800, slideTo: 3500, q: 1 }); // 스치는 소리
      for (let i = 0; i < 9; i++) {
        noise(0.03, { vol: 0.22, filter: "bandpass", freq: 2500 + Math.random() * 1500, q: 4, delay: i * 0.032 });
      }
      return noise(0.06, { vol: 0.25, filter: "lowpass", freq: 900, delay: 0.34 });
    },

    gameOver: () => arpeggio([392, 349, 311, 262], 0.28, { type: "triangle", vol: 0.25, dur: 0.6 }),
    clear: () => {
      arpeggio([523, 659, 784, 1047], 0.13, { type: "square", vol: 0.1, dur: 0.3 });
      [523, 659, 784, 1047].forEach((f) => tone(f, 1.4, { type: "triangle", vol: 0.1, delay: 0.6, attack: 0.05 }));
      return 2;
    },
    click: () => tone(660, 0.05, { type: "triangle", vol: 0.08 }),
    error: () => tone(180, 0.15, { type: "square", vol: 0.08 }),
  };

  // 소리 재생 (이름이 없거나 소리를 낼 수 없으면 조용히 무시)
  function play(name) {
    if (muted || !SOUNDS[name]) return;
    const c = ensureContext();
    if (!c || c.state !== "running") return;

    const isAttack = name.startsWith("attack_");
    const groupKey = isAttack ? "attack" : name;
    const gap = MIN_GAP[groupKey] || 0;
    const now = c.currentTime;
    if (gap && lastPlayed[groupKey] !== undefined && now - lastPlayed[groupKey] < gap) return;
    if (isAttack && activeAttacks >= MAX_ATTACK_VOICES) return;
    lastPlayed[groupKey] = now;

    const length = SOUNDS[name]() || 0.2;
    if (isAttack) {
      activeAttacks += 1;
      setTimeout(() => { activeAttacks = Math.max(0, activeAttacks - 1); }, length * 1000);
    }
  }

  return {
    play,
    unlock,
    getVolume: () => volume,
    isMuted: () => muted,
    setVolume(v) { volume = Math.min(1, Math.max(0, v)); applyVolume(); save(); },
    setMuted(m) { muted = !!m; applyVolume(); save(); },
    names: Object.keys(SOUNDS),
  };
})();
