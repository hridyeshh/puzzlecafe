// Our own 5×5 crosswords, one a day in turn (crosswordgrid.ts). The grids were filled offline from everyday words (ENABLE,
// public domain, kept to the 10,000 commonest); the clues are hand-written. Each grid: five rows, '#' a black square.
import type { Puzzle } from './crosswordgrid.ts';

const g = (rows: string, clues: Record<string, string>): Puzzle => ({ rows: rows.split(' '), clues });

export const CROSSWORDS: Puzzle[] = [
  g('##sub those roles apart per##', {
    sub: 'Hero sandwich, or a stand-in player', those: 'Not these', roles: 'Parts in a play', apart: 'In pieces', per: 'For each',
    solar: 'Kind of panel on a sunny roof', user: 'Person behind an account', best: 'Top of the class', trap: 'Mouse catcher', hope: 'It springs eternal, they say',
  }),
  g('#mar# money arise names #let#', {
    mar: 'Spoil, as a shiny finish', money: 'What a wallet holds', arise: 'Get up', names: 'Things on a guest list', let: 'Allow',
    moral: 'Lesson at the end of a fable', anime: 'Japanese animation style', reset: 'Start over', man: 'Isle of ___, in the Irish Sea', yes: 'Word of agreement',
  }),
  g('fee## large array gnome ##red', {
    fee: 'Price for a service', large: 'One size up from medium', array: 'Impressive display', gnome: 'Garden figure in a pointy hat', red: 'Colour of a stop sign',
    flag: 'It flies over a castle', earn: 'Make, as a salary', error: 'Mistake', game: 'Something played, like this', eyed: 'Looked at closely',
  }),
  g('#get# heart anger delay #set#', {
    get: 'Understand, as a joke', heart: 'Valentine shape', anger: 'Rage', delay: 'Cause of a late departure', set: 'Ready, ___, go!',
    genes: 'What you inherit from your parents', eagle: 'Bird on many flags', treat: 'A little something sweet', had: 'Owned', try: 'Give it a go',
  }),
  g('##pop alone waste actor yes##', {
    pop: 'Sound of a bursting balloon', alone: 'By yourself', waste: 'Throw away, as time', actor: 'Film star', yes: 'Opposite of no',
    posts: 'Shares online', onto: 'Wise to, as a trick', peer: 'Look closely', away: 'Not at home', lace: 'Shoe string',
  }),
  g('ten## ocean where nodes ##sat', {
    ten: 'A perfect score', ocean: 'The Pacific, for one', where: 'Question about a place', nodes: 'Points in a network', sat: 'Took a seat',
    town: 'Small city', echo: 'Sound that comes back', needs: 'Must-haves', area: 'Length times width', nest: "Bird's home",
  }),
  g('##ram image nodes crash her##', {
    ram: 'Male sheep', image: 'Picture', nodes: 'Knots in a network diagram', crash: 'Computer freeze', her: 'Not him',
    radar: 'Palindrome that spots planes', ages: 'A long, long time', mesh: 'Net fabric', inch: 'Small step forward', more: '"Please, sir, I want some ___"',
  }),
  g('##tab share liked ideas pen##', {
    tab: 'Page in a browser', share: 'Split fairly', liked: 'Gave a thumbs-up', ideas: 'Results of a brainstorm', pen: 'Writing tool',
    taken: 'Not available', area: 'Region', beds: 'Garden plots', slip: 'Lose your footing', hide: 'Play ___-and-seek',
  }),
  g('##air macro arrow teens has##', {
    air: 'What we breathe', macro: 'Opposite of micro', arrow: "Cupid's shot", teens: 'Ages 13 to 19', has: 'Owns',
    acres: 'Farm measures', iron: 'Press, as a shirt', rows: 'Lines of seats', math: 'Subject full of sums', area: 'Square metres measure it',
  }),
  g('#dash force angel sound tree#', {
    dash: 'Short sprint', force: '"May the ___ be with you"', angel: 'Halo wearer', sound: 'Noise', tree: 'Oak or elm',
    donor: 'Blood giver', argue: 'Disagree out loud', scene: 'Part of an act', held: 'Kept in your hands', fast: 'Quick',
  }),
  g('##spa award noted trips inn##', {
    spa: 'Place for a massage', award: 'Trophy', noted: 'Wrote down', trips: 'Journeys', inn: 'Roadside hotel',
    satin: 'Smooth, shiny fabric', prep: 'Get ready, for short', adds: 'Sums up', anti: 'Against', worn: 'Used, as clothes',
  }),
  g('act## quite ultra atlas ##eye', {
    act: 'Part of a play', quite: 'Rather', ultra: 'Extreme, as a prefix', atlas: 'Book of maps', eye: 'Organ of sight',
    aqua: 'Blue-green colour', cult: '___ classic (a film with devoted fans)', title: 'Name of a book', tray: 'Serving platter', ease: 'Comfort',
  }),
  g('##pro salad award faces eye##', {
    pro: 'Expert, or the opposite of con', salad: 'Bowl of greens', award: 'Prize', faces: 'Looks toward', eye: "A hurricane's calm centre",
    place: 'Spot', rare: 'Like a barely cooked steak', odds: 'Chances', safe: 'Out of danger', away: 'On holiday, say',
  }),
  g('wed## rural arena posts ##sit', {
    wed: 'Get married', rural: 'Of the countryside', arena: 'Stadium', posts: 'Fence uprights', sit: 'Command to a dog',
    wrap: 'Gift paper, or a rolled-up sandwich', euro: 'Money in Paris', dress: 'Gown', anti: 'Opposed', last: 'Final',
  }),
  g('##one panel alias store son##', {
    one: 'Single', panel: 'Group of judges', alias: 'Assumed name', store: 'Shop', son: "A daughter's brother",
    onion: 'It can make you cry in the kitchen', near: 'Close by', else: 'Otherwise', pass: 'Hand over, as the salt', alto: 'Singing voice below soprano',
  }),
  g('##now grove rates agent bed##', {
    now: 'At this moment', grove: 'Orchard of olive trees', rates: 'Prices per hour', agent: 'Secret ___', bed: 'Where you sleep',
    noted: 'Famous', oven: 'Place to bake bread', west: 'Where the sun sets', grab: 'Snatch', rage: 'Fury',
  }),
  g('##saw stage later oxide win##', {
    saw: "Carpenter's tool", stage: 'Where actors perform', later: 'See you ___!', oxide: 'Rust is one', win: 'Come first',
    satin: 'Glossy fabric', aged: 'Like a fine cheese', were: 'Was, for more than one', slow: 'Not fast', taxi: 'Yellow cab',
  }),
  g('shot# polar alike seven #sent', {
    shot: 'Attempt at goal', polar: '___ bear', alike: 'Similar', seven: 'Days in a week', sent: 'Mailed',
    spas: 'Health resorts', holes: 'A golf course has 18', olive: 'Martini garnish', taken: 'Already claimed', rent: 'Monthly payment for a flat',
  }),
  g('##tag sauce orbit needs gas##', {
    tag: 'Playground chasing game', sauce: 'Ketchup or mayo', orbit: 'Path around the sun', needs: 'Requires', gas: 'Car fuel, in America',
    tubes: 'Toothpaste holders', acid: 'Lemon juice is one', gets: 'Understands', song: 'Something to sing', area: 'Neighbourhood',
  }),
];
