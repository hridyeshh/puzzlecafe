// What the journal (J) and the map say of a place in the travel log: a line on each. Pure: from the stamp and the world.
import type { Shelf } from './space/fourth.ts';
import { type Stamp, stamps } from './travel.ts';
import type { Mark } from './world/landmarks.ts';
import type { World } from './world/world.ts';

/** The places found in this world, oldest first, and what was met by chance: the log is of the world everyone shares (seed 1). */
export const places = (world: World): Stamp[] => (world.seed === 1 ? stamps().filter((s) => s.kind !== 'today') : []);

const CITIES: Record<string, string> = {
  prakashi: 'Lamps on the water every evening, and steps down to meet them.',
  indrapuri: 'Forests standing on end, and roundabouts wide enough to have their own weather.',
  saptadweep: 'The sea came in, and was given streets.',
  gulabgarh: 'A pink city that saves up the sun and spends it after dark.',
  sutanuti: 'Fog, trams, and neon you can read through both.',
  udyanapuri: 'The traffic has gone up into the sky. The road is yours.',
  himmarg: 'Where the road gives out and the flags begin.',
  kayalpuram: 'Pepper on the wind a mile before the water.',
  kurinji: 'A town in the clouds, running eleven minutes slow.',
  lavanpur: 'White walls on white ground. Do not trust the lake ahead.',
};
const LANDMARKS: Record<Mark, string[]> = {
  fort: ['It has watched this road since the road was a track.', 'Four walls, one gate and a great deal of wind.', 'Nobody has laid siege to it for some time. It is ready.'],
  lighthouse: ['One lamp, turning, for ships that mostly know the way.', 'It has not missed a night.'],
  windfarm: ['They turn to face whatever comes.', 'A slow crowd on a hill, all looking the same way.'],
  observatory: ['Shut all day. It is waiting for the dark.', 'Up here because there is less air to look through.'],
  telescopes: ['Dishes, all tilted at the same piece of sky.', 'They listen. Nobody has said anything yet.'],
  monastery: ['Built where it was hardest to build, which was the point.', 'You see it long before you reach it.'],
  solar: ['A field of mirrors, all holding the same sun.'],
  kiln: ['One chimney, and bricks drying in rows.', 'Half the villages about here came out of this field.'],
  mill: ['The last shift went home and left the gate open.', 'Quiet now. It must have been very loud.'],
  station: ['A hotel, a big wheel that has stopped, and two lamps that somebody still lights.', 'People came up here to be cool. Then they stopped coming.'],
  palace: ['One causeway in. The water does the rest of the guarding.', 'A palace with a lake for a garden wall.'],
  temple: ['The forest took it back slowly, and then kept it.', 'Roots in the doorways, and birds where the roof was.'],
  stepwell: ['Down and down in squares, to where it is cool.'],
  mast: ['Only a mast.'],
  tea: ['Rows combed round the hill like a thumbprint.', 'Two leaves and a bud, and then the next bush.'],
};
const OTHERS: Partial<Record<Stamp['kind'], string[]>> = {
  today: ['The day’s drive ended here.'],
  waterfall: ['The river goes over all at once.', 'Spray on the windscreen, and not a cloud about.', 'It was falling long before there was a road to see it from.', 'Cold air on the road, and then the reason for it.'],
  pass: ['The road runs out of mountain here and has to come down again.', 'Two valleys, and one place to see them both from.', 'A low gear, thin air, and then the whole far side at once.'],
  cafe: ['You stopped, which is the whole idea.', 'The same cup as everywhere, and never the same window.', 'Engine off. Somebody had left a book open.'],
  lake: ['Still enough to hold the whole sky.'],
  glacier: ['It is moving too, only slower than you.'],
  airport: ['Everyone here is on the way to somewhere. The runway is open to cars.'],
  launch: ['The road ends here. The rest of the way is up.'],
  balloons: ['They go up before the sun does, and nobody steers.'],
  train: ['You got there first. The train did not seem to mind.'],
  fair: ['Lights, a wheel, sugar in the air. By morning it is a field again.'],
  tunnel: ['Fish over the roof, and the road dry under the wheels.'],
  skyway: ['Up round one tower and down round the other, with the whole city underneath.'],
  salt: ['White to the edge of the world. After rain you drive on the sky.', 'Nothing grows here, so nothing is in the way.'],
};

const sentence = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}.`;

/** A line on what `s` stamps, the same each time; '' if there is nothing to say of it. */
export function lineOf(world: World, s: Stamp): string {
  const f = world.fields;
  if (s.kind === 'city') return CITIES[f.cities.find((c) => c.name === s.name)?.kind ?? ''] ?? '';
  if (s.kind === 'landscape') {
    const o = f.wonders.list.find((w) => w.name === s.name);
    return o ? `${sentence(o.tag)} After ${o.after}.` : '';
  }
  if (s.kind === 'space') return s.of || 'Farther out than any road goes.';
  if (s.kind === 'island') return sentence(f.isles.list.find((i) => i.name === s.name)?.tag ?? 'an island');
  const lines = (s.kind === 'landmark' ? LANDMARKS[s.of as Mark] : OTHERS[s.kind]) ?? [''];
  return lines[Math.abs(Math.round(s.x) * 7 + Math.round(s.z)) % lines.length];
}

/** The log as the shelves past a black hole have it (space/fourth.ts): where the ship left from and when, then what was found, newest first; and the cities on the map while that is little. */
export function shelvesOf(world: World, site: { name: string; x: number; z: number }, day: string, hour: number): Shelf[] {
  const found = places(world).filter((s) => s.kind !== 'space' && s.kind !== 'launch').reverse().map((s): Shelf => ({ name: s.name, note: lineOf(world, s), day: s.day, x: s.x, z: s.z }));
  const known: Shelf[] = [{ name: 'Where you set out', note: 'The coast road, and no idea yet how far it went.', day, ...world.spawn() }, ...world.fields.cities.map((c) => ({ name: c.name, note: CITIES[c.kind] ?? '', day, x: c.x, z: c.z }))];
  const list = [{ name: site.name, note: OTHERS.launch![0], day, hour, x: site.x, z: site.z }, ...found];
  if (list.length < 12) list.push(...known.filter((c) => !found.some((s) => s.name === c.name)));
  return list.slice(0, 64); // as many as there is room for on the page of names (space/tesseract.ts)
}
