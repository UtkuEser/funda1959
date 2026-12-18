/**
 * The new-order chime: three soft bell notes rising (E5 – G♯5 – B5), each a
 * sine with a quiet inharmonic overtone, a gentle attack and a long decay,
 * through a short synthetic room reverb. About 2 s; made entirely with the
 * Web Audio API (no audio file, nothing copyrighted). Client-only.
 */

const NOTES = [
  { at: 0, freq: 659.25, gain: 0.55 },
  { at: 0.2, freq: 830.61, gain: 0.5 },
  { at: 0.4, freq: 987.77, gain: 0.62 },
];
export const CHIME_SECONDS = 2.1;

/** a decaying stereo noise burst: a small, warm room */
function impulse(ctx: BaseAudioContext, seconds = 1.6): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, length, ctx.sampleRate);
  // a fixed pseudo-random sequence: the same reverb every time
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      lp = lp * 0.72 + rand() * 0.28; // soften the highs
      data[i] = lp * Math.pow(1 - i / length, 3.2);
    }
  }
  return buf;
}

/** Schedules the chime on `ctx` starting at `when`; `volume` 0–1. */
export function scheduleChime(ctx: BaseAudioContext, volume: number, when = ctx.currentTime + 0.02): void {
  const master = ctx.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume)) * 0.7;

  // a gentle low cut and high cut so it is clear but never shrill
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 220;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 5200;

  const dry = ctx.createGain();
  dry.gain.value = 0.8;
  const wet = ctx.createGain();
  wet.gain.value = 0.32;
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx);

  hp.connect(lp);
  lp.connect(dry).connect(master);
  lp.connect(reverb).connect(wet).connect(master);
  master.connect(ctx.destination);

  for (const n of NOTES) {
    const t = when + n.at;
    const decay = 1.7;
    for (const [ratio, level, type] of [
      [1, 1, "sine"],
      [2.0, 0.16, "sine"],
      [2.76, 0.07, "sine"], // the bell's inharmonic partial, very low
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = n.freq * ratio;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(n.gain * level, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + decay / Math.sqrt(ratio) + 0.1);
      osc.connect(env).connect(hp);
      osc.start(t);
      osc.stop(t + decay + 0.2);
    }
  }
}
