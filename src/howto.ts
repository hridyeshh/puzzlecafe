// How to play: a game's rules in a few small pictures, shown the first time that game opens in this browser and again
// from the ? in its bar. The pictures are drawn here in the boards' own look (ink, the line grey, sudoku's blue,
// killer's red), so they need no art files.
import { kept } from './progress.ts';

const INK = '#1e1e1b', LINE = '#c9c6bd', BLUE = '#2f62d8', BLUE_BG = '#dce6fb', RED = '#c2410c';

const svg = (w: number, h: number, body: string) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`;
const t = (x: number, y: number, s: string | number, size = 13, fill = INK) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="600" text-anchor="middle" dominant-baseline="central">${s}</text>`;
const sq = (x: number, y: number, s: number, fill: string, stroke = LINE) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${fill}" stroke="${stroke}"/>`;
const X = (x: number, y: number, s: number, color = INK) =>
  `<path d="M${x + s * 0.3} ${y + s * 0.3}l${s * 0.4} ${s * 0.4}m0 -${s * 0.4}l-${s * 0.4} ${s * 0.4}" stroke="${color}" stroke-width="1.6" stroke-linecap="round"/>`;

/** A 3×3 sudoku box ('.' a blank); the cell at hi (if any) is the one just filled, with fill. */
const box = (vals: string, hi = -1, fill = '') => svg(70, 70, `<rect x="2" y="2" width="66" height="66" fill="#fff"/>
  ${hi < 0 ? '' : `<rect x="${2 + (hi % 3) * 22}" y="${2 + Math.floor(hi / 3) * 22}" width="22" height="22" fill="${BLUE_BG}"/>`}
  <path d="M24 2v66M46 2v66M2 24h66M2 46h66" stroke="${LINE}"/><rect x="2" y="2" width="66" height="66" fill="none" stroke="${INK}" stroke-width="2"/>
  ${[...vals].map((v, i) => t(13 + (i % 3) * 22, 13 + Math.floor(i / 3) * 22, i === hi ? fill : v, 13, i === hi ? BLUE : INK)).join('')}`);

/** One square with pencil notes. */
const notes = svg(70, 70, `<rect x="12" y="12" width="46" height="46" fill="#fff" stroke="${INK}" stroke-width="2"/>
  ${[[1, 0], [3, 2], [7, 6]].map(([n, i]) => t(20 + (i % 3) * 15, 20 + Math.floor(i / 3) * 15, n, 10, '#56554f')).join('')}`);

/** A row of nonogram squares after its clue: 1 filled, x crossed, . empty. */
const run = (clue: string, cells: string) => svg(116, 30, `${t(14, 15, clue)}${[...cells].map((c, i) => {
  const x = 30 + i * 17;
  return sq(x, 6, 17, c === '1' ? INK : '#fff') + (c === 'x' ? X(x, 6, 17) : '');
}).join('')}`);

const HEART = ['.1.1.', '11111', '11111', '.111.', '..1..'];
const heart = svg(70, 70, HEART.map((row, y) => [...row].map((c, x) => sq(10 + x * 10, 10 + y * 10, 10, c === '1' ? INK : '#fff')).join('')).join(''));

const island = (x: number, y: number, n: number, r = 11) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="2"/>${t(x, y, n, r > 9 ? 12 : 10)}`;
const bridge = (d: string, color = '#56554f', dash = '') =>
  `<path d="${d}" stroke="${color}" stroke-width="3" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;

/** A word ladder's rungs; changed[r] is the letter that changed from the rung above. */
const rungs = (words: string[], changed: number[]) => svg(76, 92, words.map((w, r) => [...w].map((ch, i) => {
  const x = 6 + i * 16, y = 2 + r * 18, end = r === 0 || r === words.length - 1, hi = i === changed[r];
  return `<rect x="${x}" y="${y}" width="15" height="16" rx="3" fill="${end ? INK : hi ? BLUE_BG : '#fff'}" stroke="${end ? INK : LINE}"/>${t(x + 7.5, y + 8, ch, 10, end ? '#fff' : hi ? BLUE : INK)}`;
}).join('')).join(''));

/** A kakuro black square with its across sum (above the diagonal) and down sum (below), 0 for none. */
const clueSq = (x: number, y: number, a = 0, d = 0) => `<rect x="${x}" y="${y}" width="24" height="24" fill="${INK}"/>
  <path d="M${x} ${y}l24 24" stroke="#5e5d57"/>${a ? t(x + 17, y + 7.5, a, 8, '#fff') : ''}${d ? t(x + 7, y + 16.5, d, 8, '#fff') : ''}`;
/** A small playing card, its rank and suit in the top left. */
const card = (x: number, y: number, r: string, s: string, isRed: boolean) => `<rect x="${x}" y="${y}" width="30" height="38" rx="4" fill="#fff" stroke="${LINE}"/>
  ${t(x + 8, y + 9, r, 10, isRed ? '#c8452f' : INK)}${t(x + 21, y + 27, s, 13, isRed ? '#c8452f' : INK)}`;
const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="2.2" fill="${INK}"/>`;

const pill = (x: number, w: number, s: string, dark: boolean) =>
  `<rect x="${x}" y="3" width="${w}" height="24" rx="12" fill="${dark ? INK : '#fff'}" stroke="${dark ? INK : LINE}"/>${t(x + w / 2, 15, s, 11, dark ? '#fff' : INK)}`;

const SUDOKU_RULE = 'Every row, every column and every 3×3 box holds 1 to 9, each number once.';
const NOTES = 'Not sure yet? Turn on <b>Notes</b> (or press N) to pencil in small candidates.';

const HOW: Record<string, { title: string; steps: [pic: string, text: string][] }> = {
  sudoku: { title: 'Sudoku', steps: [
    [box('53.678912', 2, '4'), `${SUDOKU_RULE} Tap a square, then a number.`],
    [notes, NOTES],
  ] },
  killer: { title: 'Killer Sudoku', steps: [
    [svg(70, 40, `${sq(5, 5, 30, '#fff')}${sq(35, 5, 30, '#fff')}<rect x="8" y="8" width="54" height="24" fill="none" stroke="${RED}" stroke-width="1.5" stroke-dasharray="3 2"/>
      ${t(13, 14, 9, 8, RED)}${t(20, 22, 4)}${t(50, 22, 5)}`), 'The squares inside a dashed cage add up to its small number.'],
    [box('816374925'), `No number repeats in a cage. ${SUDOKU_RULE}`],
    [notes, NOTES],
  ] },
  nonogram: { title: 'Nonogram', steps: [
    [run('3\u20021', '11101'), 'The numbers beside a row (or above a column) are its runs of filled squares, in order, with a gap between runs.'],
    [run('2', 'x11xx'), 'Cross out squares you know are empty: <b>Cross</b> mode, or a right click.'],
    [heart, 'Fill every run and today’s picture appears.'],
  ] },
  bridges: { title: 'Bridges', steps: [
    [svg(100, 80, `${bridge('M27 13H73')}${bridge('M27 19H73')}${bridge('M16 27V53')}${island(16, 16, 3)}${island(84, 16, 2)}${island(16, 64, 1)}`),
      'Each island takes as many bridges as its number, one or two to any neighbour.'],
    [svg(100, 90, `${bridge('M50 24V66')}${bridge('M24 45H76', RED, '4 4')}${island(50, 13, 1)}${island(50, 77, 1)}${island(13, 45, 1)}${island(87, 45, 1)}
      <circle cx="50" cy="45" r="8" fill="#fff"/>${X(42, 37, 16, RED)}`),
      'Bridges run straight and never cross. In the end every island joins one group.'],
    [svg(80, 84, [0, 1, 2].map((n) => {
      const y = 14 + n * 28;
      return (n === 1 ? bridge(`M19 ${y}H61`) : n === 2 ? bridge(`M19 ${y - 3}H61`) + bridge(`M19 ${y + 3}H61`) : '') + island(10, y, 2, 9) + island(70, y, 2, 9);
    }).join('')), 'Tap the water between two islands, or drag from one toward the other, for none, one or two bridges.'],
  ] },
  crossword: { title: 'Crossword', steps: [
    [svg(76, 76, `${[...'catoxeten'].map((ch, i) => {
      const x = 4 + (i % 3) * 23, y = 4 + Math.floor(i / 3) * 23;
      return `${sq(x, y, 23, i === 4 ? INK : i < 3 ? '#fce4ec' : '#fff', INK)}${i === 4 ? '' : t(x + 11.5, y + 13, ch.toUpperCase(), 12)}`;
    }).join('')}${t(9, 9, 1, 7, '#56554f')}`),
      'Every row and column across or down answers its clue. Tap a square and type.'],
    [svg(110, 30, `${pill(2, 50, 'Check', false)}${pill(58, 50, 'Reveal', true)}`),
      'Tap the square again (or press Space) to turn between across and down. Stuck? <b>Check</b> marks wrong squares, <b>Reveal</b> fills one in.'],
  ] },
  loop: { title: 'Loop', steps: [
    [svg(82, 82, `<path d="M8 8H52V30H30V52H8Z" fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
      ${Array.from({ length: 16 }, (_, i) => dot(8 + (i % 4) * 22, 8 + Math.floor(i / 4) * 22)).join('')}${t(41, 19, 3)}${t(19, 41, 3)}${t(41, 41, 2)}${t(63, 63, 0)}`),
      'Draw one closed loop along the dotted lines, with no branches and no crossings. Each number says how many sides of its square the loop runs along.'],
    [svg(110, 30, `<path d="M6 15H30" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>${X(46, 7, 16, '#7c7b75')}${[6, 30, 42, 66, 78, 102].map((x) => dot(x, 15)).join('')}`),
      'Tap a side for a line, again for a cross (sure it stays empty), again to clear. A number turns grey once its sides are all drawn.'],
  ] },
  kakuro: { title: 'Kakuro', steps: [
    [svg(76, 76, `${clueSq(2, 2)}${clueSq(26, 2, 0, 4)}${clueSq(50, 2, 0, 3)}${clueSq(2, 26, 3)}${clueSq(2, 50, 4)}
      ${sq(26, 26, 24, '#fff', INK)}${sq(50, 26, 24, '#fff', INK)}${sq(26, 50, 24, '#fff', INK)}${sq(50, 50, 24, BLUE_BG, INK)}
      ${t(38, 38, 1)}${t(62, 38, 2)}${t(38, 62, 3)}${t(62, 62, '?', 13, BLUE)}`),
      'Fill the white squares with 1 to 9. Each run adds up to the sum before it: across sums sit above the diagonal, down sums below it.'],
    [svg(110, 30, `${pill(2, 50, '3 in 2', false)}${pill(58, 50, '1 + 2', true)}`),
      'No digit twice in a run, so some sums can only be made one way. A sum turns grey once its run is full and adds up.'],
    [notes, NOTES],
  ] },
  solitaire: { title: 'Solitaire', steps: [
    [svg(70, 80, `${card(20, 4, '9', '♣︎', false)}${card(20, 22, '8', '♥︎', true)}${card(20, 40, '7', '♠︎', false)}`),
      'Build the seven piles down, red on black and black on red. Only a king goes into an empty pile.'],
    [svg(110, 50, `${card(6, 6, 'A', '♦︎', true)}${card(40, 6, '2', '♦︎', true)}${card(74, 6, '3', '♦︎', true)}`),
      'Bring every card home to the four piles at the top, one suit each, from ace up to king. Tap the stock for a new card.'],
    [svg(110, 30, `${pill(2, 50, 'Tap', true)}${pill(58, 50, 'Drag', false)}`),
      'Tap a card to send it to its best place, or drag it where you want. Undo takes a move back.'],
  ] },
  ladder: { title: 'Word Ladder', steps: [
    [rungs(['COLD', 'CORD', 'CARD', 'WARD', 'WARM'], [-1, 2, 1, 0, 3]),
      'Climb from the top word to the bottom one, changing one letter at a time. Every rung must be a real word.'],
    [svg(110, 30, `${pill(2, 50, 'Par 4', false)}${pill(58, 50, 'Hint', true)}`),
      '<b>Par</b> is the fewest steps it can take. Stuck? <b>Hint</b> climbs one rung for you.'],
  ] },
};

/** True while a how-to is open: the games' clocks wait. */
export const helping = () => !!document.querySelector('.howto[open]');

/** Puts the ? at the end of the game's bar, and the first time this game opens here, shows how to play it. */
export function howTo(id: string, bar: Element) {
  const how = HOW[id];
  if (!how) return;
  const d = document.createElement('dialog');
  d.className = 'modal howto';
  d.setAttribute('aria-labelledby', 'howto-title');
  d.innerHTML = `<div><p class="label">How to play</p><h2 id="howto-title">${how.title}</h2>
    <ol>${how.steps.map(([pic, text]) => `<li>${pic}<p>${text}</p></li>`).join('')}</ol>
    <div class="acts"><button type="button">Got it</button></div><p class="small" hidden>It's here again under the ? at the top.</p></div>`;
  document.body.append(d);
  const again = d.querySelector('.small') as HTMLElement;
  d.querySelector('button')!.addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => e.target === d && d.close()); // the backdrop
  d.addEventListener('keydown', (e) => e.stopPropagation()); // the game's keys (and Esc back to today) wait behind it
  bar.insertAdjacentHTML('beforeend', '<button type="button" class="help" aria-label="How to play">?</button>');
  bar.querySelector('.help')!.addEventListener('click', () => {
    again.hidden = true;
    d.showModal();
  });
  const seen = `puzzlecafe.howto.${id}`;
  if (kept(seen)) return;
  kept(seen, '1');
  again.hidden = false;
  d.showModal();
}
