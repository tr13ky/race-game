// Online play screens: host lobby, join screen, guest waiting room, and the connection banner during a game.
// The networking itself is net.js (shared classic script): NET (window.NETSTATE) and the netXxx functions. This file only draws.
// Hosting and joining need WebRTC, which the claude.ai artifact copy does not have; there "Play online" is a plain link to the website.
export const ONLINE_URL = 'https://tr13ky.github.io/race-game/play/'

const NAME_KEY = 'race.onlineName'
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const NET = () => window.NETSTATE
const fn = n => window[n]
const isLocal = () => /[?&]net=local\b/.test(location.search)
import { LEVELS, botName } from './bots.js'

export function onlineSupported() {
  const h = location.hostname
  if (/(^|\.)claude\.ai$/i.test(h) || /(^|\.)claudeusercontent\.com$/i.test(h)) return false
  try { if (window.top !== window.self) void window.top.location.href } catch (e) { return false }     // inside a cross-origin frame
  if (isLocal()) return typeof BroadcastChannel !== 'undefined'
  return typeof RTCPeerConnection !== 'undefined'
}
export const linkFor = code => location.href.split(/[?#]/)[0] + '?' + (isLocal() ? 'net=local&' : '') + 'join=' + code
const savedName = () => { try { return localStorage.getItem(NAME_KEY) || '' } catch (e) { return '' } }
const saveName = n => { try { localStorage.setItem(NAME_KEY, n) } catch (e) { /* ignore */ } }
const cleanName = s => String(s || '').replace(/[^\p{L}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16)

// ---- the two buttons on the start screen ----
export function onlineButtons(box, RACE, ctx) {
  const row = document.createElement('div'); row.className = 'ol-start'
  if (onlineSupported()) {
    row.innerHTML = `<button type="button" class="ol-btn" id="ui-online">Play online</button><button type="button" class="ol-btn" id="ui-joincode">Join with a code</button>`
    box.append(row)
    row.querySelector('#ui-online').onclick = () => hostName(RACE, ctx)
    row.querySelector('#ui-joincode').onclick = () => joinScreen(RACE, ctx, '')
  } else {
    row.innerHTML = `<a class="ol-btn" id="ui-online" href="${ONLINE_URL}" target="_blank" rel="noopener">Play online</a><div class="ol-note">Online play opens on the website, in a new tab.</div>`
    box.append(row)
  }
}

const root = () => document.getElementById('ui-setup')
function screen(html) {
  const el = root(); el.hidden = false
  el.innerHTML = `<div class="box ol-box">${html}</div>`
  return el.querySelector('.box')
}
function leaveToStart(ctx) {
  const N = NET(); if (N && N.role) fn('netReset')()
  N.ui = {}
  hideBanner()
  ctx.back()
}

// ---- host: name, then lobby ----
function hostName(RACE, ctx) {
  const b = screen(`<h1>RACE</h1><div class="sub">Play online with friends</div>
    <div class="row"><label for="ol-name">Your name</label><input id="ol-name" maxlength="16" value="${esc(savedName())}" placeholder="Your name" autocomplete="off"></div>
    <div class="ol-hint">You host the game: friends join with a link. Keep this tab open while you play.</div>
    <div class="ol-msg" id="ol-err" hidden></div>
    <button class="start" id="ol-go">Create game</button><button class="ol-link2" id="ol-back" type="button">Back</button>`)
  const name = b.querySelector('#ol-name'); name.focus(); name.select()
  const go = async () => {
    const n = cleanName(name.value) || 'Host'; saveName(n)
    const btn = b.querySelector('#ol-go'), err = b.querySelector('#ol-err'); btn.disabled = true; btn.textContent = 'Creating the game...'; err.hidden = true
    try { const code = await fn('netHostStart')(n); lobby(RACE, ctx, code) }
    catch (e) { btn.disabled = false; btn.textContent = 'Create game'; err.hidden = false; err.textContent = e.message || 'Could not start an online game.' }
  }
  b.querySelector('#ol-go').onclick = go
  name.onkeydown = e => { if (e.key === 'Enter') go() }
  b.querySelector('#ol-back').onclick = () => ctx.back()
}

function lobby(RACE, ctx, code) {
  const N = NET(), link = linkFor(code)
  const S = { players: 2, lv: [null, 'open', 'open', 'open'], vp: RACE.VP_DEFAULT || 15, pool: 'auto' }
  const b = screen(`<h1>RACE</h1><div class="sub">Online game - you are the host</div>
    <div class="ol-linkrow"><input id="ol-link" readonly value="${esc(link)}" aria-label="Game link"><button type="button" class="ol-btn" id="ol-copy">Copy link</button></div>
    <div class="ol-codeline">Code <b>${esc(code)}</b> <span class="ol-hint" id="ol-copied"></span></div>
    <div class="row"><label for="ol-np">Players</label><select id="ol-np"><option>2</option><option>3</option><option>4</option></select></div>
    <div id="ol-seats"></div>
    <div class="row"><label for="ol-vp">Points to win</label><input id="ol-vp" type="number" min="1" max="99" value="${S.vp}" style="width:70px"></div>
    <div class="row"><label for="ol-pool">Cards</label><select id="ol-pool"><option value="auto" selected>Automatic cards only</option><option value="all">Include non-automatic cards</option></select></div>
    <div class="ol-hint" id="ol-hint"></div>
    <button class="start" id="ol-start" disabled>Start game</button><button class="ol-link2" id="ol-cancel" type="button">Close this game</button>`)
  const q = s => b.querySelector(s)
  const friends = () => (N.members || []).map(m => ({ name: m.name, state: m.state }))
  let sig = ''
  const info = () => ({ players: S.players, vp: S.vp, pool: S.pool, seats: S.lv.map((l, i) => (i > 0 && l && l !== 'open') ? { kind: 'bot', level: l, name: botName(l) } : { kind: 'open' }) })
  const publish = () => fn('netPublishLobby')(info())
  const drawSeats = () => {
    const F = friends(), n = S.players
    if (F.length + 1 > n) { S.players = F.length + 1; q('#ol-np').value = S.players }
    for (const o of q('#ol-np').options) o.disabled = +o.value < F.length + 1
    const s2 = JSON.stringify([S.players, F, S.lv.slice(0, S.players)])
    if (s2 !== sig) {
      sig = s2
      q('#ol-seats').innerHTML = Array.from({ length: S.players }, (_, i) => {
        const dot = `<b style="background:${RACE.PCOLORS[i]}"></b>`
        if (i === 0) return `<div class="row ol-seat"><label>${dot} Seat 1</label><span>${esc(N.name)} (you)</span></div>`
        const f = F[i - 1]
        if (f) return `<div class="row ol-seat"><label>${dot} Seat ${i + 1}</label><span class="ol-friend">${esc(f.name)} <i class="ol-st ${f.state === 'connected' ? 'ok' : 'wait'}">${f.state === 'connected' ? 'joined' : 'reconnecting...'}</i></span></div>`
        return `<div class="row ol-seat"><label>${dot} Seat ${i + 1}</label><select data-seat="${i}"><option value="open" ${S.lv[i] === 'open' ? 'selected' : ''}>Open (a friend joins)</option>${LEVELS.map(([v, l]) => `<option value="${v}" ${S.lv[i] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`
      }).join('')
      b.querySelectorAll('[data-seat]').forEach(sel => { sel.onchange = () => { S.lv[+sel.dataset.seat] = sel.value; drawSeats(); publish() } })
    }
    const open = []; for (let i = F.length + 1; i < S.players; i++) if (S.lv[i] === 'open') open.push(i + 1)
    const live = F.filter(f => f.state === 'connected').length
    const ok = F.length >= 1 && live === F.length && !open.length
    q('#ol-start').disabled = !ok
    q('#ol-hint').textContent = !F.length ? 'Waiting for a friend to open the link...' : live < F.length ? 'A friend is reconnecting...' : open.length ? `Seat ${open.join(', ')} ${open.length > 1 ? 'are' : 'is'} still Open: choose a bot, or wait for another friend.` : 'Everyone is here. Start when you are ready.'
  }
  N.ui = { lobby: () => { drawSeats() }, status() { }, notice: showNotice }
  q('#ol-np').onchange = () => { S.players = +q('#ol-np').value; drawSeats(); publish() }
  q('#ol-vp').onchange = () => { S.vp = Math.max(1, Math.min(99, +q('#ol-vp').value || RACE.VP_DEFAULT || 15)); q('#ol-vp').value = S.vp; publish() }
  q('#ol-pool').onchange = () => { S.pool = q('#ol-pool').value; publish() }
  q('#ol-copy').onclick = async () => {
    const inp = q('#ol-link'), msg = q('#ol-copied')
    let ok = false
    try { await navigator.clipboard.writeText(link); ok = true } catch (e) { /* fall back below */ }
    if (!ok) { inp.focus(); inp.select(); try { ok = document.execCommand('copy') } catch (e) { ok = false } }
    msg.textContent = ok ? 'Link copied.' : 'Press Ctrl+C to copy the selected link.'
    if (!ok) { inp.focus(); inp.select() }
  }
  q('#ol-link').onfocus = () => q('#ol-link').select()
  q('#ol-cancel').onclick = () => leaveToStart(ctx)
  q('#ol-start').onclick = () => {
    const F = fn('netBeginGame')()
    if (!F.length) return
    const n = S.players, kinds = [], names = [], seen = {}
    for (let i = 0; i < n; i++) {
      if (i === 0) { kinds.push(''); names.push(N.name); continue }
      if (F[i - 1]) { kinds.push(''); names.push(F[i - 1].name); continue }
      const k = S.lv[i] === 'open' ? 'medium' : S.lv[i]; kinds.push(k)
      names.push(botName(k, seen))
    }
    const ai = kinds.map(k => k ? RACE.makeAI(k) : null)
    const avatars = kinds.map((k, i) => RACE.defaultAvatarFor ? RACE.defaultAvatarFor(k, i) : 'obama')
    root().hidden = true
    RACE.newGame(names, false, { ai, avatars, pool: S.pool, vp: S.vp })
    fn('netAfterStart')()
    ctx.onStart && ctx.onStart()
  }
  publish(); drawSeats()
}

// ---- guest: join screen (link or code) and the waiting room ----
export function joinScreen(RACE, ctx, code, msg) {
  const fixed = !!code
  let again = null; try { again = sessionStorage.getItem('race.netJoined') } catch (e) { /* ignore */ }
  if (fixed && !msg && again === code && savedName()) return guestFlow(RACE, ctx, code, cleanName(savedName()) || 'Friend')   // page reload: rejoin with the same token, no questions
  const b = screen(`<h1>RACE</h1><div class="sub">${fixed ? 'Join <b>' + esc(code) + '</b>' : 'Join an online game'}</div>
    ${msg ? `<div class="ol-msg">${esc(msg)}</div>` : ''}
    ${fixed ? '' : `<div class="row"><label for="ol-code">Game code</label><input id="ol-code" maxlength="6" placeholder="ABC234" autocomplete="off" style="text-transform:uppercase;letter-spacing:3px;width:110px"></div>`}
    <div class="row"><label for="ol-name">Your name</label><input id="ol-name" maxlength="16" value="${esc(savedName())}" placeholder="Your name" autocomplete="off"></div>
    <div class="ol-msg" id="ol-err" hidden></div>
    <button class="start" id="ol-go">${fixed ? 'Join ' + esc(code) : 'Join game'}</button><button class="ol-link2" id="ol-back" type="button">Back</button>`)
  const name = b.querySelector('#ol-name'), cin = b.querySelector('#ol-code'), err = b.querySelector('#ol-err')
  ;(cin || name).focus()
  const go = () => {
    const c = fixed ? code : fn('netCleanCode')(cin.value)
    if (!fn('netValidCode')(c)) { err.hidden = false; err.textContent = 'That code is not right. Game codes have 6 letters and numbers.'; return }
    const n = cleanName(name.value) || 'Friend'; saveName(n)
    guestFlow(RACE, ctx, c, n)
  }
  b.querySelector('#ol-go').onclick = go
  ;[name, cin].forEach(i => i && (i.onkeydown = e => { if (e.key === 'Enter') go() }))
  b.querySelector('#ol-back').onclick = () => { if (fixed) location.href = location.href.split(/[?#]/)[0] + (isLocal() ? '?net=local' : ''); else ctx.back() }
}

const FAIL = {
  notfound: ['No game with that code', 'Check the code (or ask your friend for a fresh link). The host has to keep their tab open.'],
  started: ['That game has already started', 'Ask the host to start a new game, or use the same browser tab you first joined with.'],
  full: ['That game is full', 'All the seats are taken. Ask the host to make room.'],
  failed: ['Could not connect', 'Online play connects browsers directly, and some networks (school, work, some phones and VPNs) block that. Try another network, or ask the host to try again.'],
  version: ['Different game versions', 'You and the host are on different versions of the game. Both of you: reload the page, then the host starts a new game.'],
  hostleft: ['The host left the game', 'The game ended because the host closed it or lost their connection.'],
}
function guestFlow(RACE, ctx, code, name) {
  const N = NET()
  const wait = (title, body, extra = '') => screen(`<h1>RACE</h1><div class="sub">${esc(title)}</div><div class="ol-msg ol-plain">${body}</div>${extra}<button class="ol-link2" id="ol-leave" type="button">Leave</button>`)
  const drawLobby = m => {
    const seats = (m && m.seats) || []
    const b = wait('Waiting for the host to start', `<b>${esc(m && m.hostName || N.hostName || 'The host')}</b> will start the game when everyone is here.`,
      `<div class="ol-seatlist">${seats.map((s, i) => `<div class="row ol-seat"><label><b style="background:${RACE.PCOLORS[i]}"></b> Seat ${i + 1}</label><span>${s.kind === 'host' ? esc(s.name) + ' (host)' : s.kind === 'friend' ? esc(s.name) + (s.name === N.name ? ' (you)' : '') : s.kind === 'bot' ? esc(s.name || 'Bot') : '<i>Open</i>'}</span></div>`).join('')}</div>`)
    b.querySelector('#ol-leave').onclick = () => { try { sessionStorage.removeItem('race.netJoined') } catch (e) { /* ignore */ } location.href = location.href.split(/[?#]/)[0] + (isLocal() ? '?net=local' : '') }
  }
  const failScreen = s => {
    const [t, d] = FAIL[s] || FAIL.failed
    const b = screen(`<h1>RACE</h1><div class="sub">${esc(t)}</div><div class="ol-msg ol-plain">${esc(d)}</div><button class="start" id="ol-retry">${s === 'notfound' || s === 'failed' ? 'Try again' : 'Back to the start'}</button>`)
    b.querySelector('#ol-retry').onclick = () => { if (s === 'notfound' || s === 'failed') { fn('netReset')(); guestFlow(RACE, ctx, code, name) } else location.href = location.href.split(/[?#]/)[0] + (isLocal() ? '?net=local' : '') }
  }
  N.ui = {
    state(s) {
      if (s === 'lobby' || s === 'playing') { try { sessionStorage.setItem('race.netJoined', code) } catch (e) { /* ignore */ } }
      if (FAIL[s]) { try { sessionStorage.removeItem('race.netJoined') } catch (e) { /* ignore */ } }
      if (s === 'connecting') {
        const b = wait('Connecting to ' + code, 'Connecting to the game. This can take a few seconds...')
        b.querySelector('#ol-leave').onclick = () => { try { sessionStorage.removeItem('race.netJoined') } catch (e) { /* ignore */ } fn('netReset')(); location.href = location.href.split(/[?#]/)[0] + (isLocal() ? '?net=local' : '') }
      } else if (s === 'lobby') drawLobby(N.lobby)
      else if (s === 'playing') { root().hidden = true; hideBanner(); showNotice(N.away || []) }
      else if (s === 'lost') showBanner('Connection to the host lost. Trying to reconnect...')
      else if (FAIL[s]) { if (s === 'hostleft' && N.started) hostLeftOverlay(); else failScreen(s) }
    },
    lobby(m) { if (N.gstate === 'lobby') drawLobby(m) },
    notice: showNotice,
  }
  fn('netJoinStart')(code, name)
}
function hostLeftOverlay() {
  showBanner('The host left the game.', true)
}

// ---- banner: who is disconnected, connection lost, host left ----
let banner = null, bannerT = null, bannerAway = null
function ensureBanner() {
  if (banner) return banner
  banner = document.createElement('div'); banner.id = 'ol-banner'; banner.hidden = true; banner.setAttribute('role', 'status'); document.body.append(banner); return banner
}
export function showBanner(text, sticky) {
  const el = ensureBanner(); el.textContent = text; el.hidden = !text; el.classList.toggle('bad', !!sticky)
  if (sticky) { el.innerHTML = esc(text) + ' <a href="' + esc(location.href.split(/[?#]/)[0] + (isLocal() ? '?net=local' : '')) + '">Back to the start</a>' }
}
function hideBanner() { if (banner) banner.hidden = true; clearInterval(bannerT); bannerAway = null }
function showNotice(away) {
  clearInterval(bannerT)
  if (!away || !away.length) { bannerAway = null; if (banner && !banner.classList.contains('bad')) banner.hidden = true; return }
  const t0 = Date.now()
  const draw = () => {
    const s = away.map(a => `${a.name} disconnected. Waiting ${Math.max(0, Math.ceil((a.ms - (Date.now() - t0)) / 1000))}s for them to come back, then a bot takes the seat.`).join(' ')
    showBanner(s)
  }
  draw(); bannerT = setInterval(draw, 1000)
}
