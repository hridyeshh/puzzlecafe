// Makes every piece's shape off the main thread, once, as the game loads: the biggest take a tenth of a second each.
import { pieceOf } from './pieces.ts';
import { KINDS } from './world/things.ts';

for (const kind of KINDS) {
  const { shape, lamps, beacons, vents } = pieceOf(kind);
  const arrays = Object.entries(shape.attributes).map(([name, a]) => [name, a.array as Float32Array<ArrayBuffer>, a.itemSize] as const);
  (self as unknown as Worker).postMessage({ kind, arrays, lamps, beacons, vents }, arrays.map(([, a]) => a.buffer));
}
