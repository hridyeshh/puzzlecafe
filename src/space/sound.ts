// What is heard out there. Nothing carries a sound in space: the ship's own comes through its hull, the air's only where there
// is air, a pulsar's is its radio at its real rate, and by a black hole a clock ticks once for each day gone by at home. Over
// that an organ plays, making up its music as it goes from the chords below (ours, no tune of anyone's). All synthesised, as
// in ../audio.ts, whose way out it shares.
import { noise } from '../audio.ts';

/** A chord: its bass, and five notes over it from low to high. MIDI numbers: 69 is the A that orchestras tune to. */
type Chord = [bass: number, ...over: [number, number, number, number, number]];
const CALM: Chord[] = [
  [38, 57, 62, 64, 65, 69], // D minor, its ninth on top
  [34, 57, 60, 62, 65, 69], // B flat
  [41, 57, 60, 65, 67, 72], // F
  [40, 55, 60, 62, 64, 67], // C over E
  [43, 58, 62, 65, 69, 74], // G minor
  [33, 57, 62, 65, 69, 74], // D minor over A
  [34, 58, 62, 65, 69, 74], // B flat
  [33, 55, 57, 62, 64, 69], // A, waiting to come home
];
const HOPE: Chord[] = [
  [41, 60, 65, 67, 69, 72], // F
  [40, 60, 64, 67, 72, 74], // C over E
  [38, 57, 62, 65, 69, 72], // D minor
  [34, 58, 62, 65, 70, 72], // B flat
  [33, 60, 65, 69, 72, 77], // F over A
  [31, 58, 62, 65, 70, 74], // G minor
  [36, 60, 65, 67, 72, 77], // C, held up
  [36, 60, 64, 67, 72, 76], // C
];
const DEEP: Chord[] = [
  [26, 50, 57, 62, 63, 69], // D, and the note beside it that will not settle
  [26, 50, 58, 62, 64, 70],
  [26, 49, 57, 61, 64, 69],
  [26, 50, 57, 62, 65, 69],
];
/** Which of a chord's five the pattern takes, ten to a bar. */
const LINE = [0, 2, 1, 3, 2, 4, 3, 2, 1, 3];

/** `beat` s from one note of the pattern to the next, `some` (0–1) of them played, `up` semitones higher; `bars` to a chord; and how loud its bass, the chord and the pattern are. */
interface Mood {
  chords: Chord[];
  beat: number;
  some: number;
  up: number;
  bars: number;
  bass: number;
  chord: number;
  line: number;
}
const MOODS = {
  still: { chords: CALM, beat: 0.6, some: 0, up: 0, bars: 1, bass: 0, chord: 0, line: 0 }, // nothing at all
  low: { chords: CALM, beat: 0.8, some: 0.2, up: 12, bars: 2, bass: 0.02, chord: 0.05, line: 0.016 }, // near the ground: mostly its own wind
  round: { chords: CALM, beat: 0.62, some: 0.4, up: 12, bars: 1, bass: 0.045, chord: 0.085, line: 0.026 },
  way: { chords: CALM, beat: 0.27, some: 1, up: 0, bars: 2, bass: 0.055, chord: 0.05, line: 0.034 },
  rise: { chords: HOPE, beat: 0.25, some: 1, up: 0, bars: 2, bass: 0.09, chord: 0.1, line: 0.045 }, // from the pad to orbit; a star's end
  hole: { chords: DEEP, beat: 1.3, some: 0, up: 0, bars: 1, bass: 0.12, chord: 0.05, line: 0 },
  fall: { chords: CALM, beat: 0.19, some: 1, up: 12, bars: 2, bass: 0.11, chord: 0.1, line: 0.045 },
  inside: { chords: CALM, beat: 0.52, some: 0.3, up: 24, bars: 2, bass: 0, chord: 0, line: 0.04 },
  shelves: { chords: HOPE, beat: 0.7, some: 0.3, up: 12, bars: 1, bass: 0.03, chord: 0.055, line: 0.018 },
} satisfies Record<string, Mood>;
export type Feel = keyof typeof MOODS;

/** All there is to hear in a frame. */
interface Heard {
  mood: Feel;
  engine: number; // 0–1: how hard it pushes
  jets: boolean; // the small ones, that turn it
  wheels: number; // m/s that the car's go round at
  bears: number; // 0–1: how hard they are pressed to the ground
  rocket: number; // 0–1: a launch, seen from outside
  air: number; // Pa: how hard the air presses on it
  burn: number; // 0–1: how much of that glows
  inside: boolean; // the eye is in the ship, not out by it
  mouth: number; // 0–1: how near a wormhole's
  tide: number; // g: how much harder its nose is pulled than its tail
  days: number; // gone by at home, if a black hole makes them run; else NaN
  beam: { every: number; phase: number } | null; // a pulsar: s to a turn, and how much of one since its beam went over
  shelf: { place: number; hour: number } | null; // which, and where along it
}
const QUIET: Heard = { mood: 'still', engine: 0, jets: false, wheels: 0, bears: 0, rocket: 0, air: 0, burn: 0, inside: false, mouth: 0, tide: 0, days: NaN, beam: null, shelf: null };

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function createSound(ctx: BaseAudioContext, to: AudioNode) {
  const gain = (v: number, into: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = v;
    g.connect(into);
    return g;
  };
  const filter = (type: BiquadFilterType, hz: number, q: number, into: AudioNode) => {
    const f = ctx.createBiquadFilter();
    [f.type, f.frequency.value, f.Q.value] = [type, hz, q];
    f.connect(into);
    return f;
  };
  const tone = (type: OscillatorType, hz: number, into: AudioNode) => {
    const o = ctx.createOscillator();
    [o.type, o.frequency.value] = [type, hz];
    o.connect(into);
    o.start();
    return o;
  };
  const buffer = (long: number, sides: number, fill: (at: number, i: number, side: number) => number) => {
    const b = ctx.createBuffer(sides, Math.max(1, Math.round(long * ctx.sampleRate)), ctx.sampleRate);
    for (let side = 0; side < sides; side++) {
      const d = b.getChannelData(side);
      for (let i = 0; i < d.length; i++) d[i] = fill(i / ctx.sampleRate, i, side);
    }
    return b;
  };
  const bus = gain(0, to); // it falls quiet by itself as soon as no frame asks for it: a hidden tab, or the drive
  const [white, brown] = [noise(ctx, false), noise(ctx, true)];

  // The ship: a rumble with a note in it, through the hull.
  const hull = filter('lowpass', 300, 0.4, bus);
  const engine = gain(0, hull);
  brown.connect(engine);
  const hum = gain(0, hull);
  for (const hz of [43.6, 65.6]) tone('sawtooth', hz, hum);
  const jets = gain(0, bus);
  white.connect(filter('bandpass', 1900, 0.8, jets));
  // The car: a motor in each wheel, that sings higher the faster it goes, and the ground under them. Both come up through its frame.
  const motors = gain(0, bus);
  const sings = [1, 2.98].map((k) => ({ k, o: tone('triangle', 60, gain(k > 1 ? 0.3 : 1, motors)) }));
  const roll = gain(0, bus);
  const ground = filter('lowpass', 120, 0.6, roll);
  brown.connect(ground);
  // The air: a rush that rises with speed, and a roar when it burns.
  const rush = gain(0, bus);
  const wind = filter('bandpass', 400, 0.5, rush);
  white.connect(wind);
  const fire = gain(0, bus);
  brown.connect(filter('lowpass', 260, 0.7, fire));
  // A launch from outside: so loud that the tops of the waves break, which is the crackle.
  const rocket = gain(0, bus);
  const crack = ctx.createWaveShaper();
  crack.curve = Float32Array.from({ length: 257 }, (_, k) => {
    const x = k / 128 - 1;
    return x > 0.12 ? 0.12 + (x - 0.12) * 3.4 : x;
  });
  crack.connect(filter('lowpass', 1500, 0.3, rocket));
  brown.connect(crack);
  // A wormhole's mouth: two notes a hair apart that beat, and a shimmer.
  const mouth = gain(0, bus);
  const sheen = filter('bandpass', 600, 6, gain(2.2, mouth));
  white.connect(sheen);
  const wells = [tone('sine', 55, mouth), tone('sine', 55.7, mouth), tone('triangle', 82.6, gain(0.3, mouth))];

  // The organ stands in a hall of stone, five seconds deep.
  const music = gain(1, bus);
  const hall = ctx.createConvolver();
  let dull = 0;
  hall.buffer = buffer(5, 2, (at) => {
    dull += (Math.random() * 2 - 1 - dull) * (0.55 * Math.exp(-at * 0.9) + 0.04); // the high notes die first
    return dull * Math.exp(-at * 1.25);
  });
  music.connect(gain(0.45, bus));
  music.connect(hall).connect(gain(1.15, bus));
  // One pipe of each length to a key: sixteen foot, eight, four and so on; the first is an octave under the note.
  const ranks = [0, 0.32, 1, 0.1, 0.5, 0.03, 0.2, 0, 0.26, 0, 0.05, 0, 0.09, 0, 0, 0, 0.08];
  const pipes = ctx.createPeriodicWave(new Float32Array(ranks.length), Float32Array.from(ranks));
  function pipe(at: number, midi: number, long: number, level: number, slow: number, into: AudioNode) {
    const g = gain(0, into);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + slow);
    g.gain.setValueAtTime(level, at + Math.max(slow, long));
    g.gain.setTargetAtTime(0, at + Math.max(slow, long), slow * 0.6 + 0.04);
    for (const cents of [-3.5, 3.5]) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(pipes);
      o.frequency.value = hertz(midi) / 2;
      o.detune.value = cents;
      o.connect(g);
      o.start(at);
      o.stop(at + Math.max(slow, long) + slow * 4 + 0.4);
    }
  }
  let feel: Feel = 'still';
  let voice = gain(1, music); // of this mood: the last one's dies away as the next comes in
  let [due, step] = [0, 0]; // when the pattern's next note sounds, and how many have
  function play(t: number, now: Feel) {
    if (now !== feel) {
      voice.gain.setTargetAtTime(0, t, now === 'still' ? 0.25 : 1);
      const old = voice;
      setTimeout(() => old.disconnect(), 12_000);
      voice = gain(1, music);
      feel = now;
      step = 0;
      due = t + 0.1;
    }
    const m: Mood = MOODS[feel];
    if (due < t) due = t + 0.05;
    for (; due < t + 0.35; due += m.beat, step++) {
      const [bar, at] = [Math.floor(step / LINE.length), step % LINE.length];
      const [bass, ...over] = m.chords[Math.floor(bar / m.bars) % m.chords.length];
      if (at === 0 && bar % m.bars === 0) {
        const long = m.beat * LINE.length * m.bars;
        const slow = Math.min(2.2, long / 4);
        if (m.bass) pipe(due, bass, long, m.bass / 2, slow * 0.6, voice);
        if (m.chord) for (const n of over.slice(0, 4)) pipe(due, n, long, m.chord / 8, slow, voice);
      }
      if (m.line && (step * 7 + (bar >> 1) * 3) % 10 < m.some * 10) pipe(due, over[LINE[at]] + m.up, m.beat * 1.5, (m.line / 2) * (at % 5 ? 0.72 : 1), 0.03, voice);
    }
  }

  // A plucked string: noise going round and round in a delay as long as one swing, a little duller each time.
  const swing = Math.round(ctx.sampleRate / 220);
  const loop = new Float32Array(swing).map(() => Math.random() * 2 - 1);
  const string = buffer(2.6, 1, (_, i) => {
    const k = i % swing;
    const v = loop[k];
    loop[k] = (v * 0.5 + loop[(k + 1) % swing] * 0.5) * 0.9975;
    return v;
  });
  const once = (b: AudioBuffer, rate: number, level: number, into: AudioNode, at = ctx.currentTime) => {
    const source = ctx.createBufferSource();
    source.buffer = b;
    source.playbackRate.value = rate;
    source.connect(gain(level, into));
    source.start(at);
  };
  const click = buffer(0.09, 1, (at) => (Math.random() * 2 - 1) * Math.exp(-at * 420) * 0.6 + Math.sin(at * 2 * Math.PI * 190) * Math.exp(-at * 70)); // a clock's
  const thud = buffer(0.7, 1, (at) => Math.sin(2 * Math.PI * (38 * at + 5 * (1 - Math.exp(-at * 14)))) * Math.exp(-at * 7) + (Math.random() * 2 - 1) * Math.exp(-at * 60) * 0.25);

  let beam: { source: AudioBufferSourceNode; every: number; from: number } | null = null;
  /** A pulsar as a radio hears it: a rush of noise each time one of its poles comes by. */
  function radio(t: number, b: Heard['beam']) {
    if (beam && b?.every !== beam.every) {
      beam.source.stop(t + 0.1);
      beam = null;
    }
    if (!b) return;
    // In step with what is seen, if it turns slowly enough for that to be seen.
    const off = beam ? ((((t - beam.from) / b.every - b.phase) % 1) + 1.5) % 1 - 0.5 : 0;
    if (beam && (b.every < 0.2 || Math.abs(off) * b.every < 0.05)) return;
    beam?.source.stop(t);
    const turns = Math.max(1, Math.round(1.4 / b.every));
    const source = ctx.createBufferSource();
    source.buffer = buffer(turns * b.every, 1, (at) => {
      const p = (at / b.every) % 1;
      const by = (q: number) => Math.exp(-(((p - q) / 0.017) ** 2));
      return (Math.random() * 2 - 1) * (by(0) + by(1) + 0.45 * by(0.5));
    });
    source.loop = true;
    source.connect(filter('bandpass', 1400, 0.35, gain(0.16, bus)));
    source.start(t, b.phase * b.every);
    beam = { source, every: b.every, from: t - b.phase * b.every };
  }

  let [day, ticked, groan, shelf, hour] = [NaN, 0, 0, -1, NaN];
  let [used, last] = [0, 0]; // how hard the engine has been pushing for a while, and when that was asked
  return {
    /** Whether the organ plays. */
    music: true,
    /** Once a frame: what there is; the rest is quiet. */
    hear(given: Partial<Heard>) {
      const s: Heard = { ...QUIET, ...given };
      const t = ctx.currentTime;
      const go = (p: AudioParam, v: number, quick = 0.12) => p.setTargetAtTime(v, t, quick);
      bus.gain.cancelScheduledValues(t);
      go(bus.gain, 1, 0.1);
      bus.gain.setTargetAtTime(0, t + 0.6, 0.25);
      // From outside, with no air between, only what the ship's own frame brings.
      const carried = Math.min(1, s.air / 40);
      const near = s.inside ? 1 : 0.55 + 0.45 * carried;
      go(hull.frequency, s.inside ? 340 : 170 + 500 * carried, 0.3);
      // An engine that goes on and on is heard less and less, as it is by anyone who lives with one.
      used += (s.engine - used) * (1 - Math.exp(-Math.min(1, t - last) / 4));
      last = t;
      const loud = Math.max(0, s.engine - 0.68 * used) * near;
      go(engine.gain, loud * 1.5, 0.18);
      go(hum.gain, loud * 0.05, 0.18);
      go(jets.gain, s.jets ? 0.022 * near : 0, 0.04);
      const pace = Math.abs(s.wheels);
      go(motors.gain, 0.016 * Math.min(1, pace / 2) * near, 0.1);
      for (const { k, o } of sings) go(o.frequency, (52 + 9 * Math.min(pace, 90)) * k, 0.06);
      go(roll.gain, Math.min(1, pace / 14) * s.bears * 0.42 * near, 0.06);
      go(ground.frequency, 90 + 9 * Math.min(pace, 60), 0.1);
      const press = Math.min(1, Math.max(0, Math.log10(Math.max(1, s.air)) / 4.4)); // 25,000 Pa is as hard as it gets
      go(rush.gain, press ** 1.6 * 0.24, 0.2);
      go(wind.frequency, 240 + 900 * press ** 2, 0.2);
      go(fire.gain, s.burn * 1.1, 0.2);
      go(rocket.gain, s.rocket * 0.65, 0.12);
      go(mouth.gain, s.mouth * 0.13, 0.25);
      go(sheen.frequency, 420 + 2600 * s.mouth ** 2, 0.25);
      wells.forEach((o, k) => go(o.detune, 500 * s.mouth ** 2 * (k + 1), 0.3));
      play(t, this.music ? s.mood : 'still');
      radio(t, s.beam);
      // A clock of home's days, for as long as each can be told from the next.
      const now = Math.floor(s.days);
      if (now > day && t - ticked > 0.16) once(click, 1, 0.3, bus);
      if (now > day) ticked = t;
      day = now;
      // Its frame complains as the tide pulls at it.
      if (s.tide > 0.35 && t > groan) {
        const g = gain(0, filter('bandpass', 300 + Math.random() * 160, 7, bus));
        const o = tone('sawtooth', 58 + Math.random() * 22, g);
        const long = 0.8 + Math.random() * 1.4;
        o.frequency.exponentialRampToValueAtTime(41, t + long);
        g.gain.setTargetAtTime(Math.min(0.5, 0.12 + s.tide * 0.09), t, 0.09);
        g.gain.setTargetAtTime(0, t + long * 0.6, 0.16);
        o.stop(t + long + 0.8);
        groan = t + 1.2 + Math.random() * 5 / Math.min(4, s.tide + 0.4);
      }
      // On the shelves time itself is played: a note for every three hours gone by, low at night and high at noon.
      if (s.shelf) {
        const { place } = s.shelf;
        const at = Math.floor(s.shelf.hour / 3);
        if (place !== shelf && shelf >= 0) once(string, 0.5, 0.2, music);
        else if (at !== hour && t - ticked > 0.07) {
          const high = Math.round(4 - 4 * Math.cos(((((at % 8) + 8) % 8) / 8) * 2 * Math.PI));
          once(string, 2 ** ([0, 2, 3, 5, 7, 10, 12, 14, 15][high] / 12) * (hertz(62) / 220), 0.13, music);
          ticked = t;
        }
        [shelf, hour] = [place, at];
      } else shelf = -1;
    },
    /** Something set down, or let go: felt through the frame. */
    knock: (level: number) => once(thud, 1, level, bus),
    /** A clock's tick: the count before a launch. */
    tick: () => once(click, 1.4, 0.35, bus),
    /** Two soft notes: look at the warning. */
    warn() {
      for (const [k, midi] of [81, 76].entries()) {
        const at = ctx.currentTime + 0.02 + k * 0.16;
        const g = gain(0, bus);
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.09, at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
        const o = ctx.createOscillator();
        o.frequency.value = hertz(midi);
        o.connect(g);
        o.start(at);
        o.stop(at + 0.35);
      }
    },
  };
}
export type Sound = ReturnType<typeof createSound>;
