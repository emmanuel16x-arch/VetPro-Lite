/**
 * Motor de audio sintético offline con Web Audio API.
 * No depende de archivos MP3/WAV externos.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  frequency: number,
  durationMs: number,
  startTimeOffsetSec = 0,
  type: OscillatorType = 'sine',
  gainPeak = 0.18
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + startTimeOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, now + durationMs / 1000);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

/** Pitido corto agudo al leer chip RFID o asignar ID */
export function playRfidBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(1320, 85, 0, 'triangle', 0.16);
}

/** Doble tono ascendente al guardar un animal exitosamente */
export function playSaveSuccessBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(880, 90, 0, 'sine', 0.16);
  playTone(1318.5, 130, 0.095, 'sine', 0.18);
}

/** Doble pitido grave de alerta (duplicado o conflicto de disparo) */
export function playDuplicateAlertBeep(enabled: boolean): void {
  if (!enabled) return;
  playTone(330, 130, 0, 'square', 0.12);
  playTone(260, 170, 0.15, 'square', 0.14);
}
