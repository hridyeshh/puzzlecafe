// Touch controls for phones and tablets: a steering pad under the left thumb (drag sideways), brake and gas under the
// right, and a row of small buttons for what the keyboard does. The drive is cruise-first: it starts in autodrive, the
// arrows pick the next turn, and touching the pad or a pedal takes over.
import type { Intent } from './physics.ts';

/** Press a key as the keyboard would, so every handler that listens for it hears the button too. */
const press = (code: string) => dispatchEvent(new KeyboardEvent('keydown', { code }));

export function createTouch(takeOver: () => void) {
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'touchpad';
  root.innerHTML =
    '<div class="keys"><button data-key="KeyQ">Auto</button><button data-turn="-1" aria-label="Next turn left">←</button><button data-turn="1" aria-label="Next turn right">→</button>' +
    '<button data-key="KeyM">Map</button><button data-key="KeyC">View</button><button data-key="KeyE">Radio</button><button data-key="KeyB">Cars</button></div>' +
    '<div class="steer" aria-label="Steer: drag left and right"><i></i></div>' +
    '<div class="pedals"><button class="nitro" aria-label="Nitro">N₂O</button><button class="brake" aria-label="Brake">Brake</button><button class="gas" aria-label="Accelerate">Gas</button></div>';
  let steer = 0;
  let turn = 0;
  let turnUntil = 0;
  const held = { gas: false, brake: false, nitro: false };

  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-key]')) b.addEventListener('click', () => press(b.dataset.key!));
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-turn]')) {
    b.addEventListener('click', () => {
      turn = Number(b.dataset.turn);
      turnUntil = performance.now() + 20_000; // the next junction within 20 s
    });
  }
  for (const name of ['gas', 'brake', 'nitro'] as const) {
    const b = root.querySelector<HTMLButtonElement>(`.${name}`)!;
    const set = (on: boolean) => (e: PointerEvent) => {
      e.preventDefault();
      held[name] = on;
      b.classList.toggle('down', on);
      if (on && name !== 'nitro') takeOver();
    };
    b.addEventListener('pointerdown', set(true));
    for (const up of ['pointerup', 'pointercancel', 'pointerleave'] as const) b.addEventListener(up, set(false));
  }
  // The steering pad: where the thumb goes down is straight ahead; 70 px either way is full lock.
  const pad = root.querySelector<HTMLElement>('.steer')!;
  const knob = pad.firstElementChild as HTMLElement;
  let from: number | null = null;
  pad.addEventListener('pointerdown', (e) => {
    from = e.clientX;
    pad.setPointerCapture(e.pointerId);
    takeOver();
  });
  pad.addEventListener('pointermove', (e) => {
    if (from === null) return;
    steer = Math.max(-1, Math.min(1, (from - e.clientX) / 70)); // + steers left
    knob.style.translate = `${-steer * 46}px`;
  });
  for (const up of ['pointerup', 'pointercancel'] as const) {
    pad.addEventListener(up, () => {
      from = null;
      steer = 0;
      knob.style.translate = '0px';
    });
  }

  return {
    /** What the thumbs ask of the car. */
    intent: (): Intent => ({ steer, throttle: held.gas ? 1 : 0, brake: held.brake ? 1 : 0, boost: held.nitro ? 1 : 0 }),
    /** The way picked for autodrive's next junction: -1 left, 1 right, 0 none. */
    get turn() {
      return performance.now() < turnUntil ? turn : 0;
    },
  };
}
