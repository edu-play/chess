/**
 * Pure Web Audio API chess sound synthesizer.
 * Zero external audio files; safely unlocks on the first user gesture.
 */

let soundEnabled = true;
let audioCtx = null;
let unlockBound = false;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!audioCtx) {
    try {
      audioCtx = new AudioContextClass();
    } catch {
      return null;
    }
  }

  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  return audioCtx;
}

function bindUnlockListeners() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;

  const unlock = () => {
    if (soundEnabled) {
      getAudioContext();
    }
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };

  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
}

bindUnlockListeners();

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
}

export function getSoundEnabled() {
  return soundEnabled;
}

/**
 * Play a filtered noise burst (used for wooden piece tap / capture snap).
 */
function playNoiseBurst(ctx, startTime, duration, freq, q, gainValue) {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.28));
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, startTime);
  filter.Q.setValueAtTime(q, startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainValue, startTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  source.start(startTime);
  source.stop(startTime + duration + 0.01);
}

/**
 * Play a shaped tone oscillator.
 */
function playTone(ctx, startTime, duration, startFreq, endFreq, type, peakGain) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, startTime);
  if (endFreq && endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
  }

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

function triggerHaptic(type) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    switch (type) {
      case 'move':
        navigator.vibrate(8);
        break;
      case 'capture':
        navigator.vibrate(18);
        break;
      case 'castle':
        navigator.vibrate([10, 40, 12]);
        break;
      case 'check':
        navigator.vibrate([15, 35, 18]);
        break;
      case 'promote':
      case 'correct':
        navigator.vibrate([12, 30, 18]);
        break;
      case 'brilliant':
        navigator.vibrate([14, 28, 14, 28, 24]);
        break;
      case 'wrong':
        navigator.vibrate([28, 40, 28]);
        break;
      case 'gameOver':
        navigator.vibrate([20, 40, 35]);
        break;
      default:
        break;
    }
  } catch {
    // Ignore restricted vibration APIs
  }
}

/**
 * Play synthesized chess audio cue (with gentle mobile haptic feedback).
 * @param {'move'|'capture'|'check'|'castle'|'promote'|'gameOver'|'correct'|'wrong'|'brilliant'} type
 */
export function playMoveSound(type = 'move') {
  triggerHaptic(type);
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  try {
    switch (type) {
      case 'move':
        playTone(ctx, now, 0.075, 220, 95, 'triangle', 0.2);
        playNoiseBurst(ctx, now, 0.045, 780, 1.4, 0.14);
        break;

      case 'capture':
        playTone(ctx, now, 0.085, 260, 82, 'triangle', 0.24);
        playNoiseBurst(ctx, now, 0.065, 1150, 1.0, 0.24);
        playTone(ctx, now + 0.02, 0.055, 140, 68, 'sine', 0.14);
        break;

      case 'castle':
        // Double wooden piece placement
        playTone(ctx, now, 0.065, 210, 92, 'triangle', 0.18);
        playNoiseBurst(ctx, now, 0.04, 720, 1.4, 0.12);
        playTone(ctx, now + 0.095, 0.07, 250, 105, 'triangle', 0.19);
        playNoiseBurst(ctx, now + 0.095, 0.045, 860, 1.3, 0.13);
        break;

      case 'check':
        playTone(ctx, now, 0.075, 230, 95, 'triangle', 0.2);
        playNoiseBurst(ctx, now, 0.04, 900, 1.2, 0.14);
        playTone(ctx, now + 0.02, 0.22, 660, 620, 'sine', 0.12);
        playTone(ctx, now + 0.075, 0.24, 988, 932, 'triangle', 0.09);
        break;

      case 'promote':
        playTone(ctx, now, 0.07, 220, 100, 'triangle', 0.16);
        playTone(ctx, now + 0.04, 0.16, 523.25, 523.25, 'triangle', 0.13);
        playTone(ctx, now + 0.11, 0.18, 659.25, 659.25, 'triangle', 0.13);
        playTone(ctx, now + 0.18, 0.28, 783.99, 783.99, 'sine', 0.14);
        break;

      case 'correct':
        playTone(ctx, now, 0.15, 523.25, 523.25, 'sine', 0.13);
        playTone(ctx, now + 0.085, 0.24, 659.25, 659.25, 'triangle', 0.13);
        playTone(ctx, now + 0.17, 0.34, 783.99, 783.99, 'sine', 0.12);
        break;

      case 'wrong':
        playTone(ctx, now, 0.15, 220, 190, 'sawtooth', 0.08);
        playTone(ctx, now + 0.12, 0.22, 165, 130, 'sawtooth', 0.085);
        playNoiseBurst(ctx, now, 0.08, 420, 1.5, 0.07);
        break;

      case 'brilliant':
        // Sparkling emerald arpeggio
        playTone(ctx, now, 0.22, 587.33, 587.33, 'sine', 0.11);
        playTone(ctx, now + 0.06, 0.24, 783.99, 783.99, 'sine', 0.11);
        playTone(ctx, now + 0.12, 0.28, 987.77, 987.77, 'triangle', 0.1);
        playTone(ctx, now + 0.18, 0.48, 1174.66, 1174.66, 'sine', 0.12);
        playTone(ctx, now + 0.22, 0.46, 1567.98, 1567.98, 'sine', 0.06);
        break;

      case 'gameOver':
        playTone(ctx, now, 0.24, 523.25, 523.25, 'triangle', 0.13);
        playTone(ctx, now + 0.14, 0.24, 392.0, 392.0, 'triangle', 0.12);
        playTone(ctx, now + 0.28, 0.52, 329.63, 329.63, 'sine', 0.13);
        playTone(ctx, now + 0.28, 0.52, 261.63, 261.63, 'sine', 0.1);
        break;

      default:
        playTone(ctx, now, 0.07, 210, 95, 'triangle', 0.16);
        playNoiseBurst(ctx, now, 0.04, 760, 1.4, 0.11);
        break;
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export default {
  playMoveSound,
  setSoundEnabled,
  getSoundEnabled,
};
