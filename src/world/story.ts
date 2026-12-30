// Each city's story, told in the background by the city itself: a broadcast, a tide desk, a tram conductor. Fragments
// are tied to places, not time, so driving finds them and nothing is missed by looking away. Pure: which fragment a
// place gives is decided here; story.ts shows it as subtitles.
import type { City } from './cities.ts';
import { riverAt } from './cities.ts';

/** Where in a city a fragment is heard. */
type Where = 'arrive' | 'middle' | 'water' | 'landmark' | 'outskirts';

export interface Fragment {
  id: string;
  city: string; // a theme's id
  where: Where;
  title: string; // for the journal
  lines: [voice: string, text: string][]; // who speaks (shown over the subtitle) and what they say; a second voice cuts in
}

const f = (city: string, where: Where, title: string, ...lines: [string, string][]): Fragment => ({ id: `${city}/${where}`, city, where, title, lines });

export const FRAGMENTS: Fragment[] = [
  f('prakashi', 'arrive', 'The city of light', ['State broadcast', 'Citizens. The river is clean. The lamps are lit for you. Prakashi is the city of light.'], ['Pirate signal', 'Of light, yes. Ask who pays for the oil. Ask why the lamps never go out.']),
  f('prakashi', 'water', 'Sixty thousand lamps', ['State broadcast', 'Tonight sixty thousand lamps were set afloat in gratitude.'], ['Pirate signal', 'One lamp for every name they took off the rolls. Count them. We did.']),
  f('prakashi', 'middle', 'Look up', ['State broadcast', 'The yantra watches over the old city. Look up, and be calm.'], ['Pirate signal', 'It is not watching over you. It is watching. They hung it the year the temples went into scaffolding, and the scaffolding never came down.']),
  f('prakashi', 'landmark', 'The real version', ['Pirate signal', 'You drove all the way to a tower, so here is the real version. The barrages hold the river still so the lights look good from the palaces. Downstream it is dry. Tell someone on the coast.'], ['State broadcast', 'Signal restored. The river is clean.']),
  f('prakashi', 'outskirts', 'Where the lamps stop', ['Pirate signal', 'Out here the houses are low and the lamps are real ones, with wicks. This is where we broadcast from. Not this house. Keep driving.']),

  f('indrapuri', 'arrive', 'Clean air, fourth year', ['Indrapuri Public Radio', 'Good morning, Indrapuri. The air is clean, fourth year running. The canopy on Ring Road Two flowered overnight.']),
  f('indrapuri', 'middle', 'Ministries first', ['Indrapuri Public Radio', 'They told us a capital cannot be a forest. So we planted the ministries first.']),
  f('indrapuri', 'landmark', 'The old dome', ['Indrapuri Public Radio', 'The old dome was a tomb, then a ruin, then a car park. Now the bats are back, and nobody has the heart to move them.']),
  f('indrapuri', 'outskirts', 'The city stops on purpose', ['Indrapuri Public Radio', 'Past the ring road the fields begin. The city stops here on purpose. That was the hardest law to pass.']),

  f('saptadweep', 'arrive', 'Tide desk', ['Tide desk', 'Saptadweep tide desk. High water is at the old ground floor, as usual. Please use the upper roads.']),
  f('saptadweep', 'water', 'Seven islands', ['Tide desk', 'Seven islands, the old maps said. Then one. Now seven again, counted from the rooftops.']),
  f('saptadweep', 'middle', 'The fourth floor', ['A shopkeeper', 'We stopped fighting the rain the year the trains went up on stilts. My shop is on the fourth floor. The first three belong to the fish.']),
  f('saptadweep', 'outskirts', 'Look back once', ['Tide desk', 'If you are leaving by the sea link, look back once. The neon looks better doubled.']),

  f('gulabgarh', 'arrive', 'Why it is pink', ['The tower keeper', 'Gulabgarh. The walls are pink because a king once wanted to impress a guest. The guest never came. We kept the paint.']),
  f('gulabgarh', 'landmark', 'The poet', ['The tower keeper', 'Eleven thousand mirrors, and one of them is always out of line. We call that one the poet.']),
  f('gulabgarh', 'middle', 'Still days', ['The tower keeper', 'The wind towers are older than the grid. On still days the whole city holds its breath and waits.']),
  f('gulabgarh', 'outskirts', 'The stepwells', ['The tower keeper', 'The stepwells are full again. Nobody alive remembers that. We went down the steps just to hear the echo.']),

  f('sutanuti', 'arrive', 'For the river', ['Sutanuti Tramways', 'Sutanuti Tramways. This car is for the river. It is always for the river.']),
  f('sutanuti', 'water', 'What holds the bridge up', ['Sutanuti Tramways', 'They built the bridge without a single nut or bolt, the old men say. The fog holds it up.']),
  f('sutanuti', 'middle', 'Dusk all day', ['A passenger', 'It has been dusk here since the mills shut. Nobody complained, so nobody fixed it.']),
  f('sutanuti', 'outskirts', 'Last stop', ['Sutanuti Tramways', 'Last stop. Mind the gap between the city and whatever comes after it.']),

  f('udyanapuri', 'arrive', 'Skyway control', ['Skyway control', 'Skyway control. Lanes one through six are flowing. Ground level is unmonitored. Enjoy that.']),
  f('udyanapuri', 'middle', 'The rain trees', ['A gardener', 'When the jam moved upstairs, the rain trees took the roads back in a single monsoon.']),
  f('udyanapuri', 'landmark', 'The glasshouse', ['A gardener', 'The glasshouse grew one orchid for a century. Now it has four hundred, and a waiting list.']),
  f('udyanapuri', 'outskirts', 'The only car', ['Skyway control', 'You are the only car on the ground tonight. The drones have noticed. They think you are a festival.']),

  f('himmarg', 'arrive', 'Himmarg post', ['Himmarg post', 'Himmarg post. The air is thin up here. If your engine sounds tired, it is. So is everyone.']),
  f('himmarg', 'landmark', 'What the flags are for', ['A monk', 'The flags do not carry prayers to anyone. The wind reads them. That is enough.']),
  f('himmarg', 'middle', 'The lake', ['Himmarg post', 'The lake froze in a day once. The fish are still facing the way they were swimming.']),
  f('himmarg', 'outskirts', 'The road goes on', ['Himmarg post', 'The road goes on. It always does. Close the gate behind you; the yaks have opinions.']),

  f('kayalpuram', 'arrive', 'You smell it first', ['Harbour master', 'Kayalpuram harbour. You will smell us before you see us. Today it is cardamom, with rain behind it.']),
  f('kayalpuram', 'water', 'Six men to a net', ['A net keeper', 'Six men to a net, and stones to balance it. The cranes across the water lift more in a minute than we do in a year. They have never once caught a fish.']),
  f('kayalpuram', 'middle', 'Paid in pepper', ['Harbour master', 'Everything on this street was paid for in pepper. The houses, the church bells, the grudges.']),
  f('kayalpuram', 'landmark', 'Two spires', ['A net keeper', 'It was the pilots who asked for the second spire. Line the two up and you are in the channel. The priest took it for devotion, and nobody has corrected him.']),
  f('kayalpuram', 'outskirts', 'The gates', ['Harbour master', 'The gates at both ends keep the sea out of the rice. We open them one week a year, and the lagoon remembers what it is.']),

  f('kurinji', 'arrive', 'Hill exchange', ['Hill exchange', 'Kurinji exchange. The line is clear, the road may not be. That is cloud, not smoke. Take the bends slowly.']),
  f('kurinji', 'middle', 'Five flowers old', ['A tea taster', 'The flower we are named after opens once in twelve years. Everyone here can tell you their age in flowers. I am five.']),
  f('kurinji', 'landmark', 'Eleven minutes', ['Hill exchange', 'The church clock has been eleven minutes slow since the day it was hung. The whole town runs by it, so it is right.']),
  f('kurinji', 'outskirts', 'Two leaves and a bud', ['A tea taster', 'Two leaves and a bud, all the way down the hill. The mist does half the work. We have never agreed what to pay it.']),

  f('lavanpur', 'arrive', 'The lake ahead', ['The salt office', 'Lavanpur. Please do not trust the lake ahead of you. It has been ahead of everyone since the town was built.']),
  f('lavanpur', 'middle', 'Mirrors in the cloth', ['A weaver', 'We sew small mirrors into everything. Out there a person is a speck, and a speck that flashes gets found.']),
  f('lavanpur', 'landmark', 'Every Sunday', ['The salt office', 'The old king wound that clock himself, every Sunday. When he died it stopped, and for a year the town came late to things, out of respect.']),
  f('lavanpur', 'outskirts', 'The brighter side', ['A weaver', 'Come back at full moon. The ground is brighter than the sky, and you will feel you have parked on the wrong one.']),
];

const river = { across: 0, past: 0 };

/**
 * The fragment heard at (x, z) in city `c`, not yet in `heard`: arriving inside the ring; near the middle; by the water
 * (a river city: on the riverfront or over the river); beside one of `marks` (its landmarks; in Prakashi its broadcast
 * towers); and, once it has spoken at least twice, out in its outskirts. Null if this place has nothing new.
 */
export function fragmentAt(c: City, marks: { x: number; z: number; r: number }[], x: number, z: number, heard: { has(id: string): boolean }): Fragment | null {
  const d = Math.hypot(x - c.x, z - c.z);
  if (d > c.ring) return null;
  const mine = FRAGMENTS.filter((o) => o.city === c.kind);
  const told = mine.filter((o) => heard.has(o.id)).length;
  riverAt(c, x, z, river);
  const here: Record<Where, boolean> = {
    arrive: true,
    middle: d < 320,
    water: c.river && river.past < 0 && river.across > -c.half && river.across < c.half + 110,
    landmark: marks.some((m) => Math.hypot(x - m.x, z - m.z) < m.r + 80),
    outskirts: told >= 2 && d > 0.72 * c.ring,
  };
  // The arrival comes first; after it, whichever place this is.
  return mine.find((o) => !heard.has(o.id) && here[o.where] && (o.where === 'arrive' || heard.has(`${c.kind}/arrive`))) ?? null;
}
