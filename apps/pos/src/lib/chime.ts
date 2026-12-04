/** What the chime is for: a new kitchen ticket (KDS-27), an order ready to call (KDS-24), a lost link. */
export type ChimeKind = 'ticket' | 'ready' | 'alert';

const TONES: Record<ChimeKind, readonly number[]> = {
  ticket: [880, 1_175],
  ready: [660, 880, 1_320],
  alert: [440, 330, 440],
};

let context: AudioContext | null = null;

/**
 * Plays a short chime with the Web Audio API, so the kitchen and the counter need no sound file.
 * Browsers only allow sound after a tap on the page; before that, and where audio is missing
 * (tests), it does nothing.
 */
export function chime(kind: ChimeKind): void {
  if (typeof window.AudioContext !== 'function') {
    return;
  }
  try {
    context ??= new window.AudioContext();
    const start = context.currentTime;
    TONES[kind].forEach((frequency, index) => {
      if (!context) {
        return;
      }
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.2, start + index * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, start + index * 0.18 + 0.16);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + index * 0.18);
      oscillator.stop(start + index * 0.18 + 0.17);
    });
  } catch {
    // Sound is a help, never a requirement: a blocked audio context must not break the screen.
  }
}
