// Classic script, loaded LAST (after core.js + the external game scripts) so it shares their global lexical scope.
// 1) renders go through Pixi, 2) exposes what the ES-module UI needs as window.RACE.
(function () {
  try { if (typeof RL_SYNERGY !== 'undefined' && typeof rlSetSynergy === 'function') rlSetSynergy(RL_SYNERGY) } catch (e) { console.error('synergy', e) }
  // ABE LINCOLN: a second trained bot (ui/bot/rl-weights.js, RL_WEIGHTS_LINCOLN). Same as the 'rl' bot, but with its own net and best gene.
  try {
    if (typeof RL_WEIGHTS_LINCOLN !== 'undefined' && typeof rlLoad === 'function') {
      var lincolnNet = rlLoad(RL_WEIGHTS_LINCOLN), lincolnGene = RL_WEIGHTS_LINCOLN.meta && RL_WEIGHTS_LINCOLN.meta.bestGene && RL_WEIGHTS_LINCOLN.meta.bestGene.apply ? RL_WEIGHTS_LINCOLN.meta.bestGene : null
      var mkBeforeLincoln = makeAI
      makeAI = function (level, w) {
        if (level !== 'lincoln' || !lincolnNet) return mkBeforeLincoln(level, w)
        var a = mkBeforeLincoln('rl', w); a.level = 'lincoln'; a.net = lincolnNet; a.gene = lincolnGene; return a
      }
    }
  } catch (e) { console.error('lincoln bot', e) }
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
