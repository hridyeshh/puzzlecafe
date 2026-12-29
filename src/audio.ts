// Sound, all synthesised: an engine that climbs through gears, wind and tyres with speed, waves near the sea, a nitro
// whoosh, and in chase mode the sirens and the helicopter.
// The graph is built at load, behind the landing page, because starting an AudioContext blocks for ~130 ms; browsers
// only let it play after a gesture, so it resumes on the first key or click.

export function createAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let engineA: OscillatorNode;
  let engineB: OscillatorNode;
  let engineTone: BiquadFilterNode;
  let engineGain: GainNode;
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
  let bird = 0; // when the next one calls
  let humGain: GainNode;
  let radioGain: GainNode;
  let muted = false;
  let station = -1; // the radio: -1 off, else an index into STATIONS
  let beat = 0; // the radio's next step and when it sounds
  let due = 0;

  function noise(c: AudioContext, brown: boolean) {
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

  function build() {
    const c = (ctx = new AudioContext());
    master = c.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(c.destination);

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
    engineTone.connect(engineGain).connect(master);
    engineA.start();
    engineB.start();

    windTone = c.createBiquadFilter();
    windTone.type = 'bandpass';
    windTone.Q.value = 0.6;
    windGain = c.createGain();
    windGain.gain.value = 0;
    const white = noise(c, false);
    white.connect(windTone).connect(windGain).connect(master);
    // Rain: the same hiss, high-passed, louder as it rains.
    const rainTone = c.createBiquadFilter();
    rainTone.type = 'highpass';
    rainTone.frequency.value = 1800;
    rainGain = c.createGain();
    rainGain.gain.value = 0;
    white.connect(rainTone).connect(rainGain).connect(master);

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
    noise(c, true).connect(surf).connect(swell).connect(waveGain).connect(master);

    // Running water: the same noise without its lows and its swell; a waterfall is that, louder.
    const rapids = c.createBiquadFilter();
    rapids.type = 'bandpass';
    rapids.frequency.value = 750;
    rapids.Q.value = 0.35;
    streamGain = c.createGain();
    streamGain.gain.value = 0;
    noise(c, true).connect(rapids).connect(streamGain).connect(master);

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
    siren.connect(sirenTone).connect(sirenGain).connect(master);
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
    noise(c, true).connect(thump).connect(chop).connect(rotorGain).connect(master);
    // Nitro: a rushing hiss.
    const rush = c.createBiquadFilter();
    rush.type = 'bandpass';
    rush.frequency.value = 900;
    rush.Q.value = 0.8;
    nitroGain = c.createGain();
    nitroGain.gain.value = 0;
    white.connect(rush).connect(nitroGain).connect(master);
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
    cricket.connect(chirp).connect(cricketGain).connect(master);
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
    white.connect(rasp).connect(throb).connect(cicadaGain).connect(master);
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
    humGain.connect(master);
    mains.start();
    // The radio: notes go through a soft echo.
    radioGain = c.createGain();
    radioGain.gain.value = 0.5;
    const echo = c.createDelay(1);
    echo.delayTime.value = 0.38;
    const feedback = c.createGain();
    feedback.gain.value = 0.35;
    radioGain.connect(master);
    radioGain.connect(echo).connect(feedback).connect(echo);
    feedback.connect(master);
  }
  build();

  // The radio plays itself: each station is a scale, a tempo and a voice; a slow pad under a wandering melody. Notes
  // are scheduled a little ahead of the clock, a few at a time.
  const STATIONS = [
    { name: 'Coast FM', scale: [0, 2, 4, 7, 9], root: 220, step: 0.42, wave: 'triangle' as OscillatorType },
    { name: 'Night Drive', scale: [0, 3, 5, 7, 10], root: 174.6, step: 0.3, wave: 'sawtooth' as OscillatorType },
    { name: 'Raga Radio', scale: [0, 1, 4, 5, 7, 8, 11], root: 196, step: 0.5, wave: 'sine' as OscillatorType },
  ];
  function note(c: AudioContext, at: number, hz: number, long: number, level: number, wave: OscillatorType) {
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
    o.connect(tone).connect(g).connect(radioGain);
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
    /** Where the car is, each 0–1: `dark` (night, out of town: crickets), `town` (inside a city: its hum) and `wild` (in
     * the rainforest: cicadas and birds). */
    ambience(dark: number, town: number, wild = 0) {
      if (!ctx) return;
      cicadaGain.gain.setTargetAtTime(wild * 0.05, ctx.currentTime, 2);
      if (wild > 0.4 && ctx.currentTime > bird) {
        // A bird: a few whistled notes, each sliding up or down.
        const [pitch, notes, side] = [1500 + Math.random() * 1900, 2 + Math.floor(Math.random() * 4), Math.random() * 1.6 - 0.8];
        const [call, voice, pan] = [ctx.createOscillator(), ctx.createGain(), ctx.createStereoPanner()];
        voice.gain.value = 0;
        pan.pan.value = side;
        let t = ctx.currentTime + 0.05;
        for (let i = 0; i < notes; i++) {
          const long = 0.09 + Math.random() * 0.16;
          call.frequency.setValueAtTime(pitch * (0.9 + Math.random() * 0.25), t);
          call.frequency.exponentialRampToValueAtTime(pitch * (0.8 + Math.random() * 0.6), t + long);
          voice.gain.setTargetAtTime(0.022 * wild, t, 0.015);
          voice.gain.setTargetAtTime(0, t + long * 0.7, 0.03);
          t += long + 0.05;
        }
        call.connect(voice).connect(pan).connect(master);
        call.start();
        call.stop(t + 0.3);
        bird = t + 1 + Math.random() * 6;
      }
      cricketGain.gain.setTargetAtTime(dark * 0.012, ctx.currentTime, 1.5);
      humGain.gain.setTargetAtTime(town * 0.22, ctx.currentTime, 1.5);
    },
    get muted() {
      return muted;
    },
    toggle() {
      muted = !muted;
      if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.1);
    },
    /** `speed` m/s, `throttle` 0–1, `sea` 0–1 how near the water is, `rain` 0–1. */
    update(speed: number, throttle: number, sea: number, rain: number, stream = 0) {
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
      windGain.gain.setTargetAtTime(Math.min((v / 35) ** 2, 1) * 0.12, t, 0.2);
      waveGain.gain.setTargetAtTime(sea * 0.35, t, 0.5);
      rainGain.gain.setTargetAtTime(rain * 0.08, t, 1);
      streamGain.gain.setTargetAtTime(stream * 1.1, t, 0.4);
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
