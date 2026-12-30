// Classic script, loaded LAST (after core.js + the external game scripts) so it shares their global lexical scope.
// 1) renders go through Pixi, 2) exposes what the ES-module UI needs as window.RACE.
(function () {
  try { if (typeof RL_SYNERGY !== 'undefined' && typeof rlSetSynergy === 'function') rlSetSynergy(RL_SYNERGY) } catch (e) { console.error('synergy', e) }
  // More trained bots beside 'rl' (ui/bot/rl-weights.js): the same bot, each with its own net and best gene (none: no gene).
  // window.EXTRA_NETS holds the ones that loaded (botworker.js and its worker use it). A net that does not load is reported;
  // its level then makes a plain heuristic bot, never the 'rl' net.
  window.EXTRA_NETS = {}
  ;[['lincoln', function () { return RL_WEIGHTS_LINCOLN }], ['gemini31', function () { return RL_WEIGHTS_GEMINI31 }, 'bot'],
    ['gemini150', function () { return RL_WEIGHTS_GEMINI150 }, 'bot']].forEach(function (row) {
    var level = row[0], avatar = row[2]
    try {
      if (avatar) {
        var avatarBefore = defaultAvatarFor
        defaultAvatarFor = function (ai, idx) { return (typeof ai === 'string' ? ai : ai && ai.level) === level ? avatar : avatarBefore(ai, idx) }
      }
      var weights = row[1](), net = rlLoad(weights)
      if (!net) throw new Error('rl.js cannot read these weights')
      var gene = weights.meta && weights.meta.bestGene && weights.meta.bestGene.apply ? weights.meta.bestGene : null
      var mkBefore = makeAI
      makeAI = function (l, w) {
        if (l !== level) return mkBefore(l, w)
        var a = mkBefore('rl', w); a.level = level; a.net = net; a.gene = gene; return a
      }
      window.EXTRA_NETS[level] = net
    } catch (e) { console.error(level + ' bot', e) }
  })
  var legacyRenderFn = render
  window.legacyRender = legacyRenderFn
  var names = ['newGame', 'makeAI', 'laySelect', 'layTo', 'layUndo', 'endStep', 'quickAct', 'actEntries', 'corpClick', 'corpReady', 'doneActivating',
    'commitVotes', 'doneBuying', 'buyClick', 'pickTarget', 'tgtCard', 'tgtPlayer', 'tgtCorp', 'tgtPile', 'tgtInPile', 'tgtOkCard', 'tgtMine', 'curP',
    'viewerMayAct', 'def', 'atkOf', 'hasCant', 'districtOf', 'polYield', 'corpCap', 'clsAutoPass', 'toggleAutoPass', 'baseAtk', 'votesOn', 'controller', 'power', 'PFAC', 'renderAvatarSVG', 'avatarStateFor', 'AVATAR_LIST', 'defaultAvatarFor',
    'BOT_NAMES', 'VP_DEFAULT', 'PCOLORS', 'isUnit', 'inPlay', 'canSee', 'staysEntrenched', 'canPlayHere', 'toggleDrawer', 'openPile', 'cardsAt',
    'homeSeat', 'showCard', 'cardClick', 'openCardMenu', 'findCard', 'vpWin', 'PILE_NAME', 'esc', 'hidePview', 'pviewOpen', 'hideZoom', 'CARD_TEXT', 'voteAdj', 'voteUpd', 'voteRead', 'canZoneAct', 'zoneActOK', 'zoneActs', 'cond', 'busy', 'applyTool', 'stepText', 'choose', 'respArm', 'respPlay', 'respPass', 'respMine', 'setPref', 'PREF', 'openSettings']
  var R = {}
  names.forEach(function (n) {
    try { var v = (0, eval)(n); R[n] = v } catch (e) {
      try { R[n] = eval(n) } catch (e2) { R[n] = undefined }
    }
  })
  // direct eval can see global lexical bindings (let/const) from earlier classic scripts
  names.forEach(function (n) { if (R[n] === undefined) { try { R[n] = eval(n) } catch (e) {} } })
  Object.defineProperty(R, 'G', { get: function () { return G } })
  R.legacyRender = legacyRenderFn
  R.net = window.NETSTATE || { role: null }   // online state (net.js); role is null for a normal game
  R.refreshLegacy = function () { // the parts of the old render() that still matter (hidden DOM: prompts, shop drawer, log, vote panel)
    if (!G || G.sim) return
    if (!G.target && pviewOpen() && document.querySelector('#pview').dataset.tgt) hidePview()
    renderBanner(); renderMe(); renderShop(); renderLog()
  }
  window.RACE = R
  dockPos = function () { document.documentElement.style.setProperty('--dock', (window.__dock || 190) + 'px') }
  render = function () {
    if (!G || G.sim) return
    var h = homeSeat(); if (h != null) { G.seat = h; G.viewer = h }
    setTimeout(autoPassCheck, 0)
    R.refreshLegacy()
    if (window.__pixiRender) window.__pixiRender()
    if (window.netAfterRender) window.netAfterRender()   // online host: send the new state to the guests (net.js)
  }
})()
