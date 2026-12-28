"use client";
/** Alarm sounds, synthesised so that they work offline and need no files. */
export const SOUNDS = { anvil: "Anvil", bell: "Bell", pulse: "Pulse", rise: "Slow rise" } as const;
export type Sound = keyof typeof SOUNDS;

let ctx: AudioContext | null = null;
const audio = () => (ctx ??= new AudioContext());
/** Browsers allow sound only after an interaction, so call this from one. */
export const unlockAudio = () => { void audio().resume(); };
export const audioBlocked = () => audio().state !== "running";

function tone(out: AudioNode, at: number, freq: number, length: number, gain: number, type: OscillatorType = "sine") {
  const o = audio().createOscillator(); const g = audio().createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(out); o.start(at); o.stop(at + length + 0.05);
}
const PATTERN: Record<Sound, { every: number; play: (out: AudioNode, t: number, n: number) => void }> = {
  anvil: { every: 1.6, play: (o, t) => [0, 0.32, 0.64].forEach((d, i) => [[1180, 0.5], [2740, 0.28], [4390, 0.16]].forEach(([f, g]) => tone(o, t + d, f * (i === 2 ? 1.12 : 1), 0.7, g))) },
  bell: { every: 2, play: (o, t) => [[660, 0.5], [1320, 0.25], [1980, 0.12], [2640, 0.08]].forEach(([f, g]) => tone(o, t, f, 1.8, g)) },
  pulse: { every: 1, play: (o, t) => [0, 0.14, 0.28].forEach((d) => tone(o, t + d, 940, 0.1, 0.35, "square")) },
  rise: { every: 1.8, play: (o, t, n) => [523, 659, 784, 1047].forEach((f, i) => tone(o, t + i * 0.2, f, 0.5, Math.min(0.6, 0.12 + n * 0.05), "triangle")) },
};
/** Plays until the returned function is called, or for `rounds` rounds. */
export function play(sound: string, volume: number, rounds = Infinity) {
  const p = PATTERN[sound as Sound] ?? PATTERN.anvil;
  const master = audio().createGain();
  master.gain.value = (volume / 100) ** 1.5;
  master.connect(audio().destination);
  let n = 0;
  const round = () => { if (n >= rounds) return stop(); p.play(master, audio().currentTime + 0.02, n++); };
  const timer = setInterval(round, p.every * 1000);
  const stop = () => { clearInterval(timer); setTimeout(() => master.disconnect(), rounds === Infinity ? 0 : 2000); };
  void audio().resume().catch(() => {});
  round();
  return stop;
}
