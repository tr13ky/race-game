'use strict'
// family = kind of trick (neighbouring days never share one)
module.exports = {
  families: { 'second-act': 'popstar', 'three-is-company': 'prophecy', 'who-goes-first': 'booster', 'moving-day': 'prophecy', 'missing-third': 'prophecy',
    'unpaid-intern': 'shop', 'next-day-delivery': 'prophecy', encore: 'popstar', 'one-more-round': 'prophecy', 'hired-and-fired': 'booster', 'world-tour': 'popstar' },
  found: {
    activist: { id: 'open-mic', title: 'Open Mic', difficulty: 2, family: 'granted', hint: 'Everyone gets one say, so think about who speaks last.' },
    anunnaki: { id: 'landing-party', title: 'Landing Party', difficulty: 3, family: 'takeover', hint: 'Some visitors only arrive when the room holds the right number.' },
    rifle: { id: 'clear-shot', title: 'Clear Shot', difficulty: 2, family: 'control', hint: 'Use the ground you hold before you leave it.' },
    fraud: { id: 'recount', title: 'Recount', difficulty: 3, family: 'control', hint: 'Own the room before any ballot goes missing.' },
    rifle3: { id: 'reinforcements', title: 'Reinforcements', difficulty: 1, family: 'control', hint: 'One more body in the right place changes what you may do.' },
    moonHawk: { id: 'night-flight', title: 'Night Flight', difficulty: 3, family: 'votes', hint: 'The newcomer has a job to do before the fraud does.' },
    sabIntern: { id: 'temp-agency', title: 'Temp Agency', difficulty: 3, family: 'shop', hint: 'Hire first, and hand out the raise only when everyone has shown up.' },
    cBusiness: { id: 'business-trip', title: 'Business Trip', difficulty: 2, family: 'votes', hint: 'Silence one ballot, then make room for the next step.' },
    cLobby: { id: 'cash-up-front', title: 'Cash Up Front', difficulty: 1, family: 'money', hint: 'Nobody lobbies for free.' },
    migrant: { id: 'way-back-in', title: 'The Way Back In', difficulty: 2, family: 'discard', hint: 'The discard pile is not the end of the road.' },
    elvesLobby: { id: 'night-shift', title: 'Clockwork Lobby', difficulty: 2, family: 'money', hint: 'Make sure the newcomer can afford to speak.' },
    cProtest: { id: 'street-theatre', title: 'Street Theatre', difficulty: 3, family: 'votes', hint: 'A late arrival can still change who is in charge.' }
  }
}
