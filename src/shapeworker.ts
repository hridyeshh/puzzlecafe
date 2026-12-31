// Makes pieces' shapes off the main thread, for the kinds it is sent (things.ts): the biggest take a tenth of a second each.
import { pieceOf } from './pieces.ts';
import type { Kind } from './world/things.ts';

self.onmessage = (e: MessageEvent<Kind[]>) => {
  for (const kind of e.data) {
    const { shape, lamps, beacons, vents } = pieceOf(kind);
    const arrays = Object.entries(shape.attributes).map(([name, a]) => [name, a.array as Float32Array<ArrayBuffer>, a.itemSize] as const);
    (self as unknown as Worker).postMessage({ kind, arrays, lamps, beacons, vents }, arrays.map(([, a]) => a.buffer));
  }
};
