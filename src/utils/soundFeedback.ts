let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, durationMs: number, delayMs = 0, type: OscillatorType = 'sine'): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const start = ctx.currentTime + delayMs / 1000;
    gain.gain.setValueAtTime(0.14, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationMs / 1000);
  } catch {
    // ignore audio errors
  }
}

export function playScanSound(kind: 'success' | 'locked' | 'unknown' | 'error'): void {
  if (kind === 'success') {
    playTone(1050, 90);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(45);
    }
  } else if (kind === 'unknown') {
    playTone(620, 100);
    playTone(780, 120, 110);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([60, 40, 60]);
    }
  } else if (kind === 'locked') {
    playTone(320, 140, 0, 'square');
    playTone(240, 180, 160, 'square');
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([120, 60, 120]);
    }
  } else {
    playTone(220, 220, 0, 'sawtooth');
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(180);
    }
  }
}
