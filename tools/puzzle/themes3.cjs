'use strict'
// Third batch: Florida Man, Clockwork Elves and Classified Wiki Leaks.
const F = (id, d, use, more = {}) => ({ id, d, board: [], use, ...more })
module.exports = [
  F('floridaProphecy', ['prophecy blonde', 'hoa', 'hawk'], ['hoa', 'hawk'], { discard: 'florida-man', vp: [11], them: ['', 'voter voter freedom-fighter freedom-fighter', 'voter voter freedom-fighter'] }),
  F('floridaFraud', ['voter-fraud', 'hoa', 'fox'], ['hoa', 'voter-fraud'], { discard: 'florida-man' }),
  F('floridaRifle', ['semi-auto-assault-rifle', 'rust-belt-worker', 'lobbyist'], ['rust-belt-worker', 'lobbyist'], { hand: 'florida-man' }),
  F('elvesAnunnaki', ['clockwork-elves', 'hawk'], ['clockwork-elves', 'anunnaki'], { hand: 'anunnaki blonde', requires: ['handPlay'] }),
  F('elvesFighter', ['clockwork-elves', 'voter'], ['clockwork-elves', 'freedom-fighter'], { hand: 'freedom-fighter fox', pres: 1, requires: ['handPlay'] }),
  F('elvesCommander', ['clockwork-elves', 'assassinate'], ['clockwork-elves', 'supreme-commander'], { hand: 'supreme-commander hawk', vp: [11], requires: ['handPlay'] }),
  F('elvesLobby', ['clockwork-elves', 'dark-money'], ['clockwork-elves', 'lobbyist'], { hand: 'lobbyist blonde', requires: ['handPlay'] }),
  F('elvesMolotov', ['clockwork-elves', 'hawk'], ['clockwork-elves', 'molotov-cocktail'], { hand: 'molotov-cocktail fox', requires: ['handPlay'] }),
  F('cWiki', ['voter-fraud', 'fox'], ['wiki-leaks', 'voter-fraud'], { cls: 'wiki-leaks', hand: 'hawk blonde', requires: ['handPlay'] })
]
// Florida Man and Elves again, with other partners
module.exports.push(
  F('floridaRattler', ['rust-belt-worker', 'dd', 'blonde'], ['rust-belt-worker', 'dd'], { hand: 'florida-man' }),
  F('floridaUnalive', ['hoa', 'unalive-vest', 'blonde'], ['hoa', 'unalive-vest'], { discard: 'florida-man' }),
  F('floridaLobby2', ['ai', 'dd'], ['ai', 'dd'], { hand: 'florida-man' }),
  F('elvesRattler', ['clockwork-elves', 'master-debater'], ['clockwork-elves', 'baby-rattler'], { hand: 'baby-rattler blonde', requires: ['handPlay'] }),
  F('elvesBusiness', ['clockwork-elves', 'hawk'], ['clockwork-elves', 'dd'], { hand: 'dd fox', requires: ['handPlay'] })
)
