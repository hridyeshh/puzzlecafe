// Sound, synthesised but for the birds: an engine that climbs through gears, wind and tyres with speed, waves near the
// sea, a nitro whoosh, a plane coming in, and in chase mode the sirens and the helicopter. The birds are CC0 recordings
// (art-src/sounds), each fetched the first time it is to call.
// The graph is built at load, behind the landing page, because starting an AudioContext blocks for ~130 ms; browsers
// only let it play after a gesture, so it resumes on the first key or click.

import type { Call } from './birds.ts';
import { EARTH, SETTS } from './world/roads.ts';

/** Two seconds of it, round and round: `brown` is deep, like surf. */
export function noise(c: BaseAudioContext, brown: boolean) {
  const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = brown ? (last + 0.02 * white) / 1.02 : white; // brown noise is a leaky walk: deep, like surf
    data[i] = brown ? last * 3.5 : white;
  }
  const source = c.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start();
  return source;
}

export function createAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let land: GainNode; // all that is heard on the drive
  let engineA: OscillatorNode;
  let engineB: OscillatorNode;
  let engineTone: BiquadFilterNode;
  let engineGain: GainNode;
  let caveGain: GainNode;
  let crunchGain: GainNode;
  let drumGain: GainNode;
  let drumming: OscillatorNode;
  let windTone: BiquadFilterNode;
  let windGain: GainNode;
  let waveGain: GainNode;
  let streamGain: GainNode;
  let rainGain: GainNode;
  let sweep: OscillatorNode;
  let sirenGain: GainNode;
  let rotorGain: GainNode;
  let nitroGain: GainNode;
  let cricketGain: GainNode;
  let cicadaGain: GainNode;
  let jetGain: GainNode;
  let trainGain: GainNode;
  let trainPan: StereoPannerNode;
  let clack = 0; // s until the train's wheels next cross a joint
  let fairGain: GainNode;
  let tune = 0; // the fair organ's next beat, and when it sounds
  let tuneAt = 0;
  let whineGain: GainNode;
  let roar: BiquadFilterNode;
  let whine: BiquadFilterNode;
  let jetPan: StereoPannerNode;
  let hiss: AudioBuffer;
  const clips = new Map<Call, AudioBuffer | null>(); // null: on its way, or it failed
  let humGain: GainNode;
  let radioGain: GainNode;
  let muted = false;
  let station = -1; // the radio: -1 off, else an index into STATIONS
  let beat = 0; // the radio's next step and when it sounds
  let due = 0;

  function build() {
    const c = (ctx = new AudioContext());
    master = c.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(c.destination);
    land = c.createGain();
    land.connect(master);

    engineA = c.createOscillator();
    engineA.type = 'sawtooth';
    engineB = c.createOscillator();
    engineB.type = 'square';
    engineTone = c.createBiquadFilter();
    engineTone.type = 'lowpass';
    engineGain = c.createGain();
    engineGain.gain.value = 0;
    engineA.connect(engineTone);
    engineB.connect(engineTone);
    engineTone.connect(engineGain).connect(land);
    engineA.start();
    engineB.start();
    // In a tunnel the engine comes back off the walls, duller each time.
    caveGain = c.createGain();
    caveGain.gain.value = 0;
    const [there, dull, back] = [c.createDelay(0.5), c.createBiquadFilter(), c.createGain()];
    there.delayTime.value = 0.11;
    dull.type = 'lowpass';
    dull.frequency.value = 900;
    back.gain.value = 0.62;
    engineGain.connect(caveGain).connect(there).connect(dull).connect(back).connect(there);
    dull.connect(land);

    windTone = c.createBiquadFilter();
    windTone.type = 'bandpass';
    windTone.Q.value = 0.6;
    windGain = c.createGain();
    windGain.gain.value = 0;
    const white = noise(c, false);
    hiss = white.buffer!;
    white.connect(windTone).connect(windGain).connect(land);
    // Tyres on loose earth: the same hiss, low and rough. On cut stones: deep noise let through once a stone.
    const crunch = c.createBiquadFilter();
    crunch.type = 'bandpass';
    crunch.frequency.value = 620;
    crunch.Q.value = 0.4;
    crunchGain = c.createGain();
    crunchGain.gain.value = 0;
    white.connect(crunch).connect(crunchGain).connect(land);
    const thud = c.createBiquadFilter();
    thud.type = 'lowpass';
    thud.frequency.value = 210;
    const beatGain = c.createGain();
    beatGain.gain.value = 0.3;
    drumming = c.createOscillator();
    drumming.type = 'triangle';
    const swing = c.createGain();
    swing.gain.value = 0.3;
    drumming.connect(swing).connect(beatGain.gain);
    drumming.start();
    drumGain = c.createGain();
    drumGain.gain.value = 0;
    noise(c, true).connect(thud).connect(beatGain).connect(drumGain).connect(land);
    // Rain: the same hiss, high-passed, louder as it rains.
    const rainTone = c.createBiquadFilter();
    rainTone.type = 'highpass';
    rainTone.frequency.value = 1800;
    rainGain = c.createGain();
    rainGain.gain.value = 0;
    white.connect(rainTone).connect(rainGain).connect(land);

    // Waves: brown noise, low-passed, swelling slowly.
    const surf = c.createBiquadFilter();
    surf.type = 'lowpass';
    surf.frequency.value = 500;
    waveGain = c.createGain();
    waveGain.gain.value = 0;
    const swell = c.createGain();
    swell.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.09;
    const depth = c.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    noise(c, true).connect(surf).connect(swell).connect(waveGain).connect(land);

    // Running water: the same noise without its lows and its swell; a waterfall is that, louder.
    const rapids = c.createBiquadFilter();
    rapids.type = 'bandpass';
    rapids.frequency.value = 750;
    rapids.Q.value = 0.35;
    streamGain = c.createGain();
    streamGain.gain.value = 0;
    noise(c, true).connect(rapids).connect(streamGain).connect(land);

    // Siren: a sawtooth swept up and down by a slow wail, or a fast yelp up close.
    const siren = c.createOscillator();
    siren.type = 'sawtooth';
    siren.frequency.value = 950;
    sweep = c.createOscillator();
    sweep.type = 'triangle';
    sweep.frequency.value = 0.25;
    const range = c.createGain();
    range.gain.value = 380;
    sweep.connect(range).connect(siren.frequency);
    const sirenTone = c.createBiquadFilter();
    sirenTone.type = 'lowpass';
    sirenTone.frequency.value = 2400;
    sirenGain = c.createGain();
    sirenGain.gain.value = 0;
    siren.connect(sirenTone).connect(sirenGain).connect(land);
    siren.start();
    sweep.start();
    // Helicopter: a deep rumble chopped by the blades, 18 times a second.
    const thump = c.createBiquadFilter();
    thump.type = 'lowpass';
    thump.frequency.value = 220;
    const chop = c.createGain();
    chop.gain.value = 0.5;
    const blades = c.createOscillator();
    blades.type = 'square';
    blades.frequency.value = 18;
    const depth2 = c.createGain();
    depth2.gain.value = 0.5;
    blades.connect(depth2).connect(chop.gain);
    blades.start();
    rotorGain = c.createGain();
    rotorGain.gain.value = 0;
    noise(c, true).connect(thump).connect(chop).connect(rotorGain).connect(land);
    // Nitro: a rushing hiss.
    const rush = c.createBiquadFilter();
    rush.type = 'bandpass';
    rush.frequency.value = 900;
    rush.Q.value = 0.8;
    nitroGain = c.createGain();
    nitroGain.gain.value = 0;
    white.connect(rush).connect(nitroGain).connect(land);
    // Ambience. Crickets at night: a high tone chirping, in bursts. A city's hum: mains and far traffic.
    const cricket = c.createOscillator();
    cricket.frequency.value = 4300;
    const chirp = c.createGain();
    chirp.gain.value = 0;
    const trill = c.createOscillator();
    trill.type = 'square';
    trill.frequency.value = 31;
    const bursts = c.createOscillator();
    bursts.type = 'square';
    bursts.frequency.value = 0.9;
    const burstDepth = c.createGain();
    burstDepth.gain.value = 0.25;
    const trillDepth = c.createGain();
    trillDepth.gain.value = 0.25;
    trill.connect(trillDepth).connect(chirp.gain);
    bursts.connect(burstDepth).connect(chirp.gain);
    cricketGain = c.createGain();
    cricketGain.gain.value = 0;
    cricket.connect(chirp).connect(cricketGain).connect(land);
    for (const o of [cricket, trill, bursts]) o.start();
    // Cicadas: a thin band of hiss that throbs.
    const rasp = c.createBiquadFilter();
    rasp.type = 'bandpass';
    rasp.frequency.value = 5200;
    rasp.Q.value = 7;
    const throb = c.createGain();
    throb.gain.value = 0.6;
    const beats = c.createOscillator();
    beats.frequency.value = 23;
    const beatDepth = c.createGain();
    beatDepth.gain.value = 0.4;
    beats.connect(beatDepth).connect(throb.gain);
    beats.start();
    cicadaGain = c.createGain();
    cicadaGain.gain.value = 0;
    white.connect(rasp).connect(throb).connect(cicadaGain).connect(land);
    // A plane low overhead: a deep roar, and the turbines' whine ahead of it.
    roar = c.createBiquadFilter();
    roar.type = 'lowpass';
    whine = c.createBiquadFilter();
    whine.type = 'bandpass';
    whine.Q.value = 5;
    jetGain = c.createGain();
    whineGain = c.createGain();
    jetGain.gain.value = whineGain.gain.value = 0;
    jetPan = c.createStereoPanner();
    noise(c, true).connect(roar).connect(jetGain).connect(jetPan);
    white.connect(whine).connect(whineGain).connect(jetPan);
    jetPan.connect(land);
    trainGain = c.createGain();
    trainGain.gain.value = 0;
    trainPan = c.createStereoPanner();
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 210;
    noise(c, true).connect(low).connect(trainGain).connect(trainPan).connect(land);
    fairGain = c.createGain();
    fairGain.gain.value = 0;
    fairGain.connect(land);
    const mains = c.createOscillator();
    mains.frequency.value = 100;
    const rumble = c.createBiquadFilter();
    rumble.type = 'lowpass';
    rumble.frequency.value = 140;
    humGain = c.createGain();
    humGain.gain.value = 0;
    const mainsLevel = c.createGain();
    mainsLevel.gain.value = 0.12;
    mains.connect(mainsLevel).connect(humGain);
    noise(c, true).connect(rumble).connect(humGain);
    humGain.connect(land);
    mains.start();
    // The radio: notes go through a soft echo.
    radioGain = c.createGain();
    radioGain.gain.value = 0.5;
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.38;
    const feedback = c.createGain();
    feedback.gain.value = 0.35;
    radioGain.connect(land);
    radioGain.connect(echo).connect(feedback).connect(echo);
    feedback.connect(land);
  }
  build();

  // The radio plays itself: each station is a scale, a tempo and a voice; a slow pad under a wandering melody. Notes
  // are scheduled a little ahead of the clock, a few at a time.
  const STATIONS = [
    { name: 'Coast FM', scale: [0, 2, 4, 7, 9], root: 220, step: 0.42, wave: 'triangle' as OscillatorType },
    { name: 'Night Drive', scale: [0, 3, 5, 7, 10], root: 174.6, step: 0.3, wave: 'sawtooth' as OscillatorType },
    { name: 'Raga Radio', scale: [0, 1, 4, 5, 7, 8, 11], root: 196, step: 0.5, wave: 'sine' as OscillatorType },
  ];
  function note(c: AudioContext, at: number, hz: number, long: number, level: number, wave: OscillatorType, to: AudioNode = radioGain) {
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.value = hz;
    const tone = c.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 1400;
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + Math.min(0.08, long / 4));
    g.gain.exponentialRampToValueAtTime(0.0008, at + long);
    o.connect(tone).connect(g).connect(to);
    o.start(at);
    o.stop(at + long + 0.05);
  }
  setInterval(() => {
    if (!ctx || station < 0 || ctx.state !== 'running') return;
    const s = STATIONS[station];
    if (due < ctx.currentTime) due = ctx.currentTime + 0.1;
    while (due < ctx.currentTime + 0.6) {
      const hz = (degree: number) => s.root * 2 ** ((s.scale[((degree % s.scale.length) + s.scale.length) % s.scale.length] + 12 * Math.floor(degree / s.scale.length)) / 12);
      // The melody wanders by steps, resting now and then; every sixteenth step a chord changes under it.
      const walk = Math.round(Math.sin(beat * 0.37) * 3 + Math.sin(beat * 0.11) * 4);
      if (beat % 2 === 0 ? Math.random() < 0.8 : Math.random() < 0.3) note(ctx, due, hz(walk + s.scale.length), s.step * 2.5, 0.05, s.wave);
      if (beat % 16 === 0) for (const d of [0, 2, 4]) note(ctx, due, hz(d + (Math.floor(beat / 16) % 4) - s.scale.length), s.step * 17, 0.03, 'sine');
      beat++;
      due += s.step;
    }
  }, 200);
  /** One recording, `side` −1 to 1 (left to right), at `level`, `after` s from now; the first time it only sends for it. */
  function call(name: Call, side: number, level: number, after = 0) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const clip = clips.get(name);
    if (clip === undefined) {
      const c = ctx;
      clips.set(name, null);
      fetch(`/sounds/${name}.m4a`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${name}: ${r.status}`))))
        .then((b) => c.decodeAudioData(b))
        .then((b) => clips.set(name, b))
        .catch((e) => console.warn('no birdsong:', e)); // the drive goes on without it
    }
    if (!clip) return;
    const [source, far, gain, pan] = [ctx.createBufferSource(), ctx.createBiquadFilter(), ctx.createGain(), ctx.createStereoPanner()];
    source.buffer = clip;
    source.playbackRate.value = 0.95 + Math.random() * 0.1; // no two birds alike
    far.type = 'lowpass';
    far.frequency.value = 2500 + Math.min(1, level * 5) * 9000; // the air takes the highs of one far off
    gain.gain.value = level;
    pan.pan.value = side;
    source.connect(far).connect(gain).connect(pan).connect(land);
    source.start(ctx.currentTime + after);
  }
  const resume = () => void ctx?.resume();
  addEventListener('keydown', resume, { once: true });
  addEventListener('pointerdown', resume, { once: true });

  return {
    /** The radio's next station (after the last, off); its name. */
    radio(): string {
      station = station + 1 >= STATIONS.length ? -1 : station + 1;
      beat = 0;
      return station < 0 ? 'Radio off' : `Radio: ${STATIONS[station].name}`;
    },
    /** Once a second, where the car is: `dark` (0–1: night, out of town: crickets), `town` (inside a city: its hum), `wild`
     * (in the rainforest: cicadas), and how many times a minute each bird calls (birds.ts). */
    ambience(dark: number, town: number, wild: number, birds: Partial<Record<Call, number>>) {
      if (!ctx) return;
      cicadaGain.gain.setTargetAtTime(wild * 0.05, ctx.currentTime, 2);
      // Each bird calls at random, about as often as it should: from somewhere to one side, nearer or farther.
      for (const [name, rate] of Object.entries(birds) as [Call, number][]) {
        if (Math.random() < rate / 60) call(name, Math.random() * 1.6 - 0.8, 0.05 + 0.2 * Math.random() ** 2, Math.random());
      }
      cricketGain.gain.setTargetAtTime(dark * 0.012, ctx.currentTime, 1.5);
      humGain.gain.setTargetAtTime(town * 0.22, ctx.currentTime, 1.5);
    },
    call,
    /** A flock takes off, `side` −1 to 1, at `level`: a clatter of wings that thins as they go. */
    flutter(side: number, level: number) {
      if (!ctx || ctx.state !== 'running') return;
      const [source, tone, beat, pan] = [ctx.createBufferSource(), ctx.createBiquadFilter(), ctx.createGain(), ctx.createStereoPanner()];
      source.buffer = hiss;
      tone.type = 'bandpass';
      tone.frequency.value = 1100;
      tone.Q.value = 0.7;
      pan.pan.value = side;
      const now = ctx.currentTime;
      beat.gain.value = 0;
      for (let t = 0; t < 1.9; t += 0.028 + Math.random() * 0.035) {
        beat.gain.setTargetAtTime(level * (1 - t / 1.9) ** 1.5 * (0.4 + 0.6 * Math.random()), now + t, 0.004);
        beat.gain.setTargetAtTime(0, now + t + 0.012, 0.012);
      }
      source.connect(tone).connect(beat).connect(pan).connect(land);
      source.start(now, Math.random() * 0.05);
      source.stop(now + 2);
    },
    /** The train going by at `speed` m/s, `dt` s on: `level` 0–1 and `side` −1 to 1. Its wheels cross a joint every 13 m, twice. */
    train(dt: number, level: number, speed: number, side: number) {
      if (!ctx) return;
      const t = ctx.currentTime;
      trainGain.gain.setTargetAtTime(level * 1.3 * Math.min(1, speed / 20), t, 0.2);
      trainPan.pan.setTargetAtTime(side, t, 0.2);
      if (level < 0.05 || speed < 3 || (clack -= dt) > 0) return;
      clack = 13 / speed;
      for (const after of [0, 2.4 / speed]) note(ctx, t + after, 95, 0.07, level * 0.5, 'square', trainPan);
    },
    /** The train's horn: two notes, long and then longer. */
    horn(level: number, side: number) {
      if (!ctx || ctx.state !== 'running') return;
      const pan = ctx.createStereoPanner();
      pan.pan.value = side;
      pan.connect(land);
      for (const [after, long] of [[0.05, 0.9], [1.15, 1.7]]) for (const hz of [311, 370, 466]) note(ctx, ctx.currentTime + after, hz, long, level * 0.1, 'sawtooth', pan);
    },
    /** The fair's organ, a waltz of its own: `level` 0–1. */
    organ(level: number) {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      fairGain.gain.setTargetAtTime(level * 3.5, t, 0.4); // over the engine
      if (level < 0.01) return;
      if (tuneAt < t) tuneAt = t + 0.05;
      const [beat, scale] = [0.3, [0, 2, 4, 5, 7, 9, 11]];
      const hz = (degree: number) => 261.6 * 2 ** ((scale[((degree % 7) + 7) % 7] + 12 * Math.floor(degree / 7)) / 12);
      for (; tuneAt < t + 0.3; tune++, tuneAt += beat) {
        const bar = Math.floor(tune / 3);
        const chord = [0, 0, 4, 4, 3, 0, 4, 0][bar % 8]; // I I V V IV I V I
        if (tune % 3 === 0) note(ctx, tuneAt, hz(chord - 7), beat * 1.1, 0.12, 'triangle', fairGain);
        else for (const d of [0, 2, 4]) note(ctx, tuneAt, hz(chord + d - 7 * +(chord > 2)), beat * 0.5, 0.035, 'square', fairGain);
        const run = [4, 2, 4, 7, 4, 2, 6, 4, 1, 4, 6, 8, 5, 3, 5, 7, 4, 2, 1, 4, 6, 7, 7, 4]; // eight bars of melody
        note(ctx, tuneAt, hz(run[tune % 24] + 7), beat * (tune % 24 === 22 ? 1.8 : 0.9), 0.06, 'square', fairGain);
      }
    },
    /** The plane coming in: `level` 0–1, `pitch` (over 1 as it comes on, under as it goes) and `side` −1 to 1. */
    jet(level: number, pitch: number, side: number) {
      if (!ctx) return;
      const t = ctx.currentTime;
      jetGain.gain.setTargetAtTime(level * 1.5, t, 0.15);
      whineGain.gain.setTargetAtTime(level * level * (pitch > 1 ? 0.16 : 0.06), t, 0.2);
      roar.frequency.setTargetAtTime((260 + 900 * level) * pitch, t, 0.15);
      whine.frequency.setTargetAtTime(2300 * pitch, t, 0.15);
      jetPan.pan.setTargetAtTime(side, t, 0.1);
    },
    /** Where the ship's own sounds go (space/sound.ts): past the drive's. */
    get out() {
      return { ctx: ctx!, to: master };
    },
    /** How much of the drive is heard, 0–1: nothing of it from space. */
    drive(level: number) {
      if (ctx) land.gain.setTargetAtTime(level, ctx.currentTime, 0.5);
    },
    get muted() {
      return muted;
    },
    toggle() {
      muted = !muted;
      if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.1);
    },
    /** `speed` m/s, `throttle` 0–1, `sea` 0–1 how near the water is, `rain` 0–1, `stream` 0–1 how near running water is,
     * `closed` 0–1 how far inside a tunnel, `under` what the car drives on (world.underfoot). */
    update(speed: number, throttle: number, sea: number, rain: number, stream = 0, closed = 0, under = 0) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const v = Math.abs(speed);
      // Five gears of ~9 m/s: the engine note climbs through each and drops at the shift.
      const gear = Math.min(4, Math.floor(v / 9));
      const rev = (v - gear * 9) / 9;
      const pitch = 38 + rev * 55 + gear * 6;
      engineA.frequency.setTargetAtTime(pitch, t, 0.05);
      engineB.frequency.setTargetAtTime(pitch / 2, t, 0.05);
      engineTone.frequency.setTargetAtTime(300 + throttle * 900 + rev * 300, t, 0.08);
      engineGain.gain.setTargetAtTime(0.05 + throttle * 0.07 + Math.min(v / 40, 1) * 0.03, t, 0.1);
      windTone.frequency.setTargetAtTime(500 + v * 25, t, 0.2);
      // The tyres: a crunch on earth and grass, a drumming on cut stones, one beat to each course of them.
      const quick = Math.min(1, v / 14);
      crunchGain.gain.setTargetAtTime(quick * (under === EARTH ? 0.16 : under < 0 ? 0.07 : 0), t, 0.08);
      drumGain.gain.setTargetAtTime(under === SETTS ? quick * 1.3 : 0, t, 0.05);
      drumming.frequency.setTargetAtTime(Math.min(70, 1 + v / 0.34), t, 0.05);
      caveGain.gain.setTargetAtTime(closed * 0.8, t, 0.15);
      const out = 1 - 0.92 * closed; // what comes in from outside
      windGain.gain.setTargetAtTime(Math.min((v / 35) ** 2, 1) * 0.12, t, 0.2);
      waveGain.gain.setTargetAtTime(sea * 0.35 * out, t, 0.5);
      rainGain.gain.setTargetAtTime(rain * 0.08 * out, t, closed > 0 ? 0.25 : 1);
      streamGain.gain.setTargetAtTime(stream * 1.1 * out, t, 0.4);
    },
    /** Chase mode and nitro, each 0–1: how near the nearest police car and the helicopter are, and the boost. */
    chase(siren: number, rotor: number, nitro: number) {
      if (!ctx) return;
      const t = ctx.currentTime;
      sirenGain.gain.setTargetAtTime(siren * 0.05, t, 0.3);
      sweep.frequency.setTargetAtTime(siren > 0.85 ? 2.6 : 0.25, t, 0.4);
      rotorGain.gain.setTargetAtTime(rotor * 0.7, t, 0.3);
      nitroGain.gain.setTargetAtTime(nitro * 0.12, t, 0.08);
    },
  };
}
