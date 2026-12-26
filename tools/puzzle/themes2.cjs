'use strict'
// Second batch: the board layout is mostly fixed (d), only the District order, the rival and the points are searched.
const F = (id, d, use, more = {}) => ({ id, d, board: [], use, ...more })
module.exports = [
  F('floridaProphecy', ['prophecy blonde', 'hoa hawk'], ['hoa', 'hawk'], { discard: 'florida-man', vp: [11] }),
  F('floridaLobby', ['rust-belt-worker', 'lobbyist'], ['rust-belt-worker', 'lobbyist'], { hand: 'florida-man' }),
  F('floridaAI', ['ai lobbyist'], ['ai', 'lobbyist'], { hand: 'florida-man' }),
  F('floridaBrat', ['brat dd'], ['brat', 'dd'], { hand: 'florida-man' }),
  F('bratBuy', ['brat feminist', 'lobbyist'], ['brat'], { hand: 'intern', shop: ['hawk', 'blonde'], money: [1, 2], requires: ['shopBuy'] }),
  F('godPop', ['god', 'feminist', 'dark-money'], ['god', 'feminist'], { purged: 'popstar' }),
  F('cartel', ['cartel', 'fox'], ['cartel', 'fox'], { discard: 'blonde hawk' }),
  F('cartelProphecy', ['cartel prophecy', 'hawk'], ['cartel', 'hawk'], { discard: 'blonde blonde', vp: [11] }),
  F('transition', ['transition dd', 'fox'], ['transition', 'dd'], { discard: 'hawk popstar' }),
  F('rustLobby', ['rust-belt-worker lobbyist blonde', 'dd'], ['rust-belt-worker', 'lobbyist'], {}),
  F('chimera', ['monkey-chimera rust-belt-worker', 'blonde dark-money'], ['monkey-chimera'], {}),
  F('thinktank', ['think-tank moon', 'blonde'], ['think-tank', 'moon'], { hand: 'blonde blonde fox', answers: ['Fascist'], requires: ['handPlay'] }),
  F('adreno', ['adrenochrome florida-man', 'dd'], ['adrenochrome'], {}),
  F('oldEnough', ['hoa', 'old-enough-to-vote fox', 'molotov-cocktail'], ['hoa'], {}),
  F('unaliveDebater', ['unalive-vest master-debater', 'dd'], ['unalive-vest'], {}),
  F('rattler', ['baby-rattler', 'master-debater hawk', 'dd'], ['baby-rattler'], {}),
  F('commander', ['assassinate hawk', 'hoa'], ['assassinate', 'supreme-commander'], { cls: 'supreme-commander', vp: [11] }),
  F('commander2', ['supreme-commander hawk', 'alcohol', 'assassinate'], ['alcohol'], { vp: [10] }),
  F('alien', ['alien state-assigned-body', 'popstar', 'feminist'], ['alien', 'state-assigned-body'], {}),
  F('redactPop', ['popstar redact', 'feminist', 'dark-money'], ['redact', 'feminist'], {}),
  F('molotov', ['molotov-cocktail fox', 'hawk'], ['molotov-cocktail'], {}),
  F('frogs', ['gay-frogs dd', 'fox hawk'], ['gay-frogs'], {}),
  F('tvad', ['tv-ad feminist', 'dark-money hawk'], ['hawk'], { pop: 0 }),
  F('migrant', ['rust-belt-worker seeing-stone', 'dd'], ['seeing-stone'], { discard: 'migrant-worker' })
]
