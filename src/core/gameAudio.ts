const MUTE_KEY = 'syrtis.games.muted.v1';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function loadGamesMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveGamesMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors.
  }
}

export type GameSfxType = 'move' | 'merge' | 'score' | 'flip' | 'match' | 'win' | 'lose' | 'flag' | 'hit';

export function playGameSfx(type: GameSfxType, muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const tone = (freq: number, dur: number, vol: number, wave: OscillatorType = 'sine', delay = 0) => {
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + delay);
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(vol, now + delay + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    } catch {
      // Non-fatal audio playback error.
    }
  };

  switch (type) {
    case 'move':
      tone(220, 0.045, 0.035, 'triangle');
      break;
    case 'merge':
      tone(340, 0.075, 0.05, 'triangle');
      tone(510, 0.09, 0.04, 'sine', 0.035);
      break;
    case 'score':
      tone(523.25, 0.07, 0.055, 'sine');
      tone(659.25, 0.09, 0.05, 'sine', 0.045);
      break;
    case 'flip':
      tone(290, 0.04, 0.03, 'triangle');
      break;
    case 'match':
      tone(440, 0.08, 0.045, 'sine');
      tone(587.33, 0.12, 0.045, 'sine', 0.06);
      break;
    case 'flag':
      tone(380, 0.05, 0.04, 'triangle');
      break;
    case 'hit':
      tone(420, 0.045, 0.045, 'square');
      break;
    case 'win':
      tone(523.25, 0.12, 0.055, 'triangle', 0);
      tone(659.25, 0.12, 0.055, 'triangle', 0.08);
      tone(783.99, 0.16, 0.06, 'triangle', 0.16);
      tone(1046.5, 0.28, 0.065, 'sine', 0.25);
      break;
    case 'lose':
      tone(260, 0.14, 0.05, 'sawtooth', 0);
      tone(195, 0.22, 0.05, 'triangle', 0.09);
      break;
  }
}
