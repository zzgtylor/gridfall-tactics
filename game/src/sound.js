// sound.js — all sound is synthesized with WebAudio, no audio files. The
// context is created lazily on the first user gesture (browsers require it),
// and every effect is a short oscillator blip.

let ctx = null;
let muted = false;

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function ensureCtx() {
  if (!ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    } catch {
      ctx = null;
    }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function blip(freq, dur, type, gain, when = 0) {
  if (muted) return;
  const ac = ensureCtx();
  if (!ac) return;
  const t = ac.currentTime + when;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playMove() { blip(320, 0.08, 'sine', 0.05); }
export function playSelect() { blip(520, 0.05, 'sine', 0.04); }
export function playHit() { blip(180, 0.15, 'square', 0.06); blip(90, 0.2, 'sawtooth', 0.05, 0.02); }
export function playMiss() { blip(220, 0.12, 'sine', 0.04); blip(160, 0.16, 'sine', 0.04, 0.08); }
export function playHeal() { blip(660, 0.12, 'sine', 0.05); blip(880, 0.16, 'sine', 0.05, 0.09); }
export function playAbility() { blip(440, 0.1, 'triangle', 0.06); blip(660, 0.12, 'triangle', 0.06, 0.07); blip(880, 0.18, 'triangle', 0.06, 0.14); }
export function playWin() { [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.22, 'triangle', 0.06, i * 0.12)); }
export function playLose() { [392, 330, 262, 196].forEach((f, i) => blip(f, 0.25, 'sine', 0.06, i * 0.14)); }
export function playTurn() { blip(440, 0.07, 'sine', 0.04); }
