import type { FoodKind } from "./engine";

let context: AudioContext | null = null;

function notes(list: [frequency: number, at: number, length: number][]) {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    for (const [frequency, at, length] of list) {
      const start = context.currentTime + at;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + length);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + length);
    }
  } catch {
    /* El sonido es opcional. */
  }
}

export const playFood = (kind: FoodKind) =>
  notes(
    {
      normal: [[440, 0, 0.09]],
      gold: [
        [523, 0, 0.08],
        [659, 0.07, 0.08],
        [784, 0.14, 0.14],
      ],
      slow: [
        [392, 0, 0.12],
        [294, 0.1, 0.18],
      ],
      shield: [
        [330, 0, 0.1],
        [494, 0.08, 0.16],
      ],
    }[kind] as [number, number, number][],
  );
export const playBump = () => notes([[180, 0, 0.12]]);
export const playEnd = () =>
  notes([
    [294, 0, 0.14],
    [233, 0.13, 0.14],
    [175, 0.26, 0.28],
  ]);
