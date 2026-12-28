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
  { id: 'three-is-company', title: 'Three Is Company', difficulty: 1, goal: 'Win this turn: you need 2 more points.', hint: 'Count the units, then think about when you are allowed to answer.',
    setup: { vp: 10, cls: 'prophecy', d: [{ me: 'blonde blonde blonde blonde' }, { me: 'rust-belt-worker dark-money' }, { them: 'freedom-fighter freedom-fighter freedom-fighter freedom-fighter' }] } },
  { id: 'who-goes-first', title: 'Who Goes First', difficulty: 1, goal: PRES, hint: 'Some cards help only the friends who arrive after them.',
    requires: ['handPlay'],
    setup: { vp: 10, hand: 'fox assassination-attempt', d: [{ me: 'wiki-leaks', them: 'freedom-fighter' }, { me: 'rust-belt-worker' }, { them: 'voter voter voter' }] } },
  { id: 'moving-day', title: 'Moving Day', difficulty: 2, goal: 'Win this turn: you need 2 more points.', hint: 'One card too many can be just as bad as one too few.',
    setup: { vp: 10, cls: 'prophecy', d: [{ me: 'hawk blonde blonde blonde' }, { me: 'hoa' }, { them: 'voter voter voter voter voter voter freedom-fighter' }] } },
  { id: 'missing-third', title: 'The Missing Third', difficulty: 2, goal: 'Win this turn: you need 2 more points.', hint: 'Bring someone in, and keep a reason to speak afterwards.',
    requires: ['handPlay'],
    setup: { vp: 10, cls: 'prophecy', hand: 'fox', d: [{ me: 'blonde blonde' }, { me: 'wiki-leaks dark-money' }, { them: 'freedom-fighter freedom-fighter freedom-fighter freedom-fighter' }] } },
  { id: 'unpaid-intern', title: 'Unpaid Intern', difficulty: 2, goal: PRES, hint: 'Losing a worker can be a way to hire a better one.',
    requires: ['shopBuy'],
    setup: { vp: 10, shop: ['freedom-fighter', 'blonde', 'tv-ad'], d: [{ me: 'intern hoa dark-money' }, { me: 'state-assigned-body' }, { them: VOTERS3 }] } },
  { id: 'next-day-delivery', title: 'Next Day Delivery', difficulty: 2, goal: 'Win this turn: you need 2 more points.', hint: 'Where does a new purchase go, and who can fetch it from there?',
    requires: ['shopBuy'],
    setup: { vp: 10, shop: ['freedom-fighter', 'prophecy', 'tv-ad'], d: [{ me: 'prophecy blonde blonde' }, { me: 'intern state-assigned-body hoa dark-money', them: 'voter voter voter voter voter voter freedom-fighter' }, {  }] } },
  { id: 'encore', title: 'Encore', difficulty: 3, goal: PRES, hint: 'Sometimes you have to take your own card away to use it again.',
    requires: ['handPlay'],
    setup: { vp: 10, d: [{ me: 'popstar ufo moon feminist' }, { them: 'hawk' }, { them: 'voter voter voter freedom-fighter' }] } },
  { id: 'one-more-round', title: 'One More Round', difficulty: 3, goal: 'Win this turn: you need 3 more points.', hint: 'One good thing can be done twice, if you do it in the right order.',
    setup: { vp: 9, cls: 'prophecy', d: [{ me: 'blonde blonde blonde blonde' }, { me: 'rust-belt-worker alcohol' }, { them: 'voter voter voter voter freedom-fighter' }] } },
  { id: 'hired-and-fired', title: 'Hired and Fired', difficulty: 3, goal: 'Win this turn: you need 3 more points, and the President gets 2.', hint: 'What you buy goes straight to your hand, so who can use it there?',
    requires: ['shopBuy', 'handPlay'],
    setup: { vp: 9, hand: 'assassination-attempt', shop: ['tv-ad', 'fox'], d: [{ me: 'intern rust-belt-worker', them: 'voter' }, { them: 'voter voter' }, { me: 'wiki-leaks inside-trader', them: 'fox' }] } },
  { id: 'world-tour', title: 'World Tour', difficulty: 3, goal: PRES, hint: 'Shop for talent, then give the crowd time to grow.',
    requires: ['shopBuy', 'handPlay'],
    setup: { vp: 10, money: 2, shop: ['popstar', 'fox'], d: [{ me: 'intern hoa dark-money' }, { me: 'moon feminist inside-trader' }, { them: 'voter voter freedom-fighter' }] } }
]
