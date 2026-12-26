'use strict'
// The puzzles as written. "setup" is what was laid this turn (see bake.cjs). d = Capital, Heartland, Coast.
const VOTERS3 = 'voter voter voter'
const WALL6 = 'voter voter voter voter voter voter freedom-fighter'
const FF4 = 'freedom-fighter freedom-fighter freedom-fighter freedom-fighter'
const PRES = 'Win this turn: you need 2 more points, and the President gets 2.'
const ONE = 'Win this turn: you need 1 more point.'

module.exports = [
  { id: 'second-act', title: 'Second Act', difficulty: 1, goal: PRES, hint: 'The star may need to make two entrances.',
    requires: ['handPlay'],
    setup: { vp: 10, hand: 'popstar fox blonde', d: [{ me: 'moon feminist' }, {}, { them: 'voter voter voter voter freedom-fighter' }] } },
  { id: 'three-is-company', title: 'Three Is Company', difficulty: 1, goal: ONE, hint: 'Count the units, then think about when you are allowed to answer.',
    setup: { vp: 11, cls: 'prophecy', d: [{ me: 'blonde blonde blonde blonde' }, { me: 'rust-belt-worker dark-money' }, { them: FF4 }] } },
  { id: 'who-goes-first', title: 'Who Goes First', difficulty: 1, goal: PRES, hint: 'Some cards help only the friends who arrive after them.',
    requires: ['handPlay'],
    setup: { vp: 10, hand: 'fox assassination-attempt', d: [{ me: 'wiki-leaks' }, { me: 'rust-belt-worker' }, { them: VOTERS3 }] } },
  { id: 'moving-day', title: 'Moving Day', difficulty: 2, goal: ONE, hint: 'One card too many can be just as bad as one too few.',
    setup: { vp: 11, cls: 'prophecy', d: [{ me: 'hawk blonde blonde blonde' }, { me: 'hoa' }, { them: WALL6 }] } },
  { id: 'missing-third', title: 'The Missing Third', difficulty: 2, goal: ONE, hint: 'Bring someone in, and keep a reason to speak afterwards.',
    requires: ['handPlay'],
    setup: { vp: 11, cls: 'prophecy', hand: 'fox', d: [{ me: 'blonde blonde' }, { me: 'wiki-leaks dark-money' }, { them: FF4 }] } },
  { id: 'unpaid-intern', title: 'Unpaid Intern', difficulty: 2, goal: PRES, hint: 'Losing a worker can be a way to hire a better one.',
    requires: ['shopBuy'],
    setup: { vp: 10, shop: ['freedom-fighter', 'blonde', 'tv-ad'], d: [{ me: 'intern hoa dark-money' }, { me: 'state-assigned-body' }, { them: VOTERS3 }] } },
  { id: 'next-day-delivery', title: 'Next Day Delivery', difficulty: 2, goal: ONE, hint: 'Where does a new purchase go, and who can fetch it from there?',
    requires: ['shopBuy'],
    setup: { vp: 11, shop: ['freedom-fighter', 'prophecy', 'tv-ad'], d: [{ me: 'prophecy blonde blonde' }, { me: 'intern state-assigned-body hoa dark-money' }, { them: WALL6 }] } },
  { id: 'encore', title: 'Encore', difficulty: 3, goal: PRES, hint: 'Sometimes you have to take your own card away to use it again.',
    requires: ['handPlay'],
    setup: { vp: 10, d: [{ me: 'popstar ufo moon feminist' }, {}, { them: 'voter voter voter freedom-fighter' }] } },
  { id: 'one-more-round', title: 'One More Round', difficulty: 3, goal: 'Win this turn: you need 2 more points.', hint: 'One good thing can be done twice, if you do it in the right order.',
    setup: { vp: 10, cls: 'prophecy', d: [{ me: 'blonde blonde blonde blonde' }, { me: 'rust-belt-worker alcohol' }, { them: 'voter voter voter voter freedom-fighter' }] } },
  { id: 'hired-and-fired', title: 'Hired and Fired', difficulty: 3, goal: PRES, hint: 'What you buy goes straight to your hand, so who can use it there?',
    requires: ['shopBuy', 'handPlay'],
    setup: { vp: 10, hand: 'assassination-attempt', shop: ['fox', 'tv-ad'], d: [{ me: 'intern rust-belt-worker' }, { me: 'wiki-leaks inside-trader' }, { them: VOTERS3 }] } },
  { id: 'world-tour', title: 'World Tour', difficulty: 3, goal: PRES, hint: 'Shop for talent, then give the crowd time to grow.',
    requires: ['shopBuy', 'handPlay'],
    setup: { vp: 10, money: 2, shop: ['popstar', 'fox'], d: [{ me: 'intern hoa dark-money' }, { me: 'moon feminist inside-trader' }, { them: 'voter voter freedom-fighter' }] } }
]
