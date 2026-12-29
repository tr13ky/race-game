// The editor's list of campaigns. The one players get is rounds.json; the others are drafts, files which only the dev server
// hands out (/__campaign, vite.config.js), and campaigns that exist only in this browser. Each has its own browser copy
// (data.js, RECORD), so switching never mixes or loses anything. Without the dev server: the players' one and the browser's.
// No DOM, so tests can run it in node with their own server.
import * as D from './data.js'

export const OPEN = 'race.campaign.open'
export const UNSAVED = 'Unsaved campaign'

// One request to the dev server, waited for: nothing the person does can slip in between.
export function devServer(action, body) {
  const x = new XMLHttpRequest()
  x.open(body === undefined ? 'GET' : 'POST', `__campaign/${action}`, false)
  if (body !== undefined) x.setRequestHeader('Content-Type', 'application/json')
  let out
  try { x.send(body === undefined ? null : body) } catch (e) { throw new Error('the dev server did not answer.') }
  try { out = JSON.parse(x.responseText) } catch (e) { out = null }
  if (x.status !== 200 || !out?.ok) throw new Error(out?.error || `the dev server said ${x.status}`)
  return out
}

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/
export const slug = name => {
  const s = String(name).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '') || 'campaign'
  return RESERVED.test(s) ? s + '-c' : s
}

// server: devServer, or null where there is none. prepare: called on campaign data that has no places on a map yet.
export function openLibrary({ server = null, prepare = () => {} } = {}) {
  const ls = () => globalThis.localStorage
  const get = k => { try { return ls().getItem(k) } catch (e) { return null } }
  let players = { data: D.loadShipped(), changed: null }, drafts = [], listed = !server, problem = null

  function refresh() {
    if (!server) return
    try {
      const out = server('list')
      D.setShipped(out.players.data)
      players = out.players; drafts = out.drafts; listed = true; problem = null
    } catch (e) { problem = e.message }
  }
  const playersId = () => D.playersId()
  const fileOf = id => (id === playersId() ? players : drafts.find(d => d.id === id) || null)
  const fileName = id => D.campaignName(id === playersId() ? players.data : drafts.find(d => d.id === id))
  // a saved file as the editor reads it
  function read(raw) {
    const data = D.migrate(raw)
    const places = new Set(Object.values(data.nodes).map(n => `${n.x},${n.y}`))
    if (raw.v !== 2 || places.size < Object.keys(data.nodes).length) prepare(data)
    return data
  }
  const recordIds = () => {
    const out = []
    try { for (let i = 0; i < ls().length; i++) { const k = ls().key(i); if (k.startsWith(D.RECORD)) out.push(k.slice(D.RECORD.length)) } } catch (e) { /* blocked */ }
    return out.filter(D.cleanId).sort()
  }
  const put = (id, data, base, more) => ls().setItem(D.RECORD + id, JSON.stringify({ data, base, at: Date.now(), ...more }))
  const forget = id => { try { ls().removeItem(D.RECORD + id) } catch (e) { /* blocked */ } }

  const taken = () => new Set([playersId(), D.DEFAULT_ID, ...drafts.map(d => d.id), ...recordIds()])
  function newId(name) {
    const used = taken(), stem = slug(name)
    let id = stem
    for (let n = 2; used.has(id); n++) id = `${stem}-${n}`
    return id
  }
  function freeName(name) {
    const used = new Set(entries().map(e => e.name)), stem = String(name).trim().slice(0, 36) || 'Campaign'
    let out = stem
    for (let n = 2; used.has(out); n++) out = `${stem} ${n}`
    return out
  }

  // [{ id, name, data, players, file, edited, changed }], the players' one first
  function entries() {
    const out = [], seen = new Set()
    const add = (id, file) => {
      seen.add(id)
      const r = D.readRecord(id), own = !!r && !r.trashed && r.base === D.stamp(file.data)
      const data = own ? r.data : read(file.data)
      data.name = fileName(id)
      if (file.data.id) data.id = file.data.id; else delete data.id
      out.push({ id, name: data.name, data, players: id === playersId(), file: true, edited: own, changed: own ? r.at : file.changed })
    }
    add(playersId(), players)
    for (const d of drafts) if (!seen.has(d.id)) add(d.id, d)
    for (const id of recordIds()) {
      if (seen.has(id)) continue
      const r = D.readRecord(id)
      if (r && !r.trashed) out.push({ id, name: D.campaignName(r.data), data: r.data, players: false, file: false, edited: true, changed: r.at })
    }
    return out
  }
  const entry = id => entries().find(e => e.id === id) || null

  // a campaign that is only in this browser
  function keep(data, name) {
    const d = D.clone(data)
    delete d.id; d.name = freeName(name)
    const same = entries().find(e => !e.file && D.stamp(e.data) === D.stamp(d))
    if (same) return same.id
    const id = newId(d.name)
    put(id, d, null)
    return id
  }
  // A browser copy made on a file that has changed since cannot be told apart from another campaign: it moves to an entry
  // of its own, and the file is shown under the old name. Copies that no longer differ from their file are dropped.
  function sort() {
    if (!listed) return
    for (const id of recordIds()) {
      const r = D.readRecord(id), file = fileOf(id)
      if (!r || r.trashed) continue
      try {
        if (!file) { if (r.base !== null) put(id, r.data, null) } else if (D.stamp(r.data) === D.stamp(file.data)) forget(id)
        else if (r.base !== D.stamp(file.data)) { keep(r.data, UNSAVED); forget(id) }
      } catch (e) { /* no room: it stays as it is */ }
    }
  }
  // Once: the single browser copy from before there was a list, and the versions put aside then. It goes to the campaign it
  // was made on; if that cannot be told it becomes "Unsaved campaign". The old keys stay where they are.
  function takeOver() {
    if (!listed || get(D.MOVED)) return
    let kept = []
    try { kept = JSON.parse(get(D.KEPT)) || [] } catch (e) { kept = [] }
    const old = [{ text: get(D.KEY), base: get(D.KEY + '.base') }, ...(Array.isArray(kept) ? kept : [])]
    const files = () => [[playersId(), players.data], ...drafts.map(d => [d.id, d.data])]
    try {
      for (const { text, base } of old) {
        let raw = null
        try { raw = JSON.parse(text) } catch (e) { continue }
        const data = raw && D.migrate(raw)
        if (!data) continue
        const mine = D.fingerprint(data)
        if (mine === base || D.isShipped(mine) || files().some(([, d]) => D.fingerprint(d) === mine)) continue
        if (raw.v !== 2) prepare(data)
        const home = base && files().find(([, d]) => D.fingerprint(d) === base)
        if (home && !get(D.RECORD + home[0])) put(home[0], data, D.stamp(home[1]))
        else keep(data, UNSAVED)
      }
      ls().setItem(D.MOVED, '1')
    } catch (e) { /* no room or blocked: tried again next time, and the old copy is still read */ }
  }

  // autosave of one campaign. false: this browser could not keep it
  function save(id, data) {
    try {
      const file = fileOf(id)
      if (file && D.stamp(data) === D.stamp(file.data)) ls().removeItem(D.RECORD + id)
      else put(id, data, file ? D.stamp(file.data) : null)
      return true
    } catch (e) { return false }
  }

  const need = () => { if (!server) throw new Error('This needs the game running on this computer.') }
  // a new entry, as a file when there is a dev server
  function create(name, data) {
    const d = D.clone(data)
    delete d.id; d.name = freeName(name)
    if (!server) { const id = newId(d.name); put(id, d, null); return id }
    const out = server('create?id=' + newId(d.name), D.exportJson(d))
    refresh()
    return out.id
  }
  // Writes the open campaign to its own file (a browser-only one gets a draft file). Returns { data, pictures }.
  function saveFile(id, data) {
    need()
    const out = server('save?id=' + id, D.exportJson(data))
    forget(id)
    if (out.id !== id) forget(out.id)
    refresh()
    return { id: out.id, pictures: out.pictures, data: entry(out.id).data }
  }
  function rename(id, name) {
    const e = entry(id), to = String(name).trim().slice(0, 40)
    if (!e || !to || to === e.name) return false
    if (entries().some(x => x.id !== id && x.name === to)) throw new Error('There is already a campaign with that name.')
    if (e.file) {
      need()
      server('rename', JSON.stringify({ id, name: to }))
      refresh()
    } else {
      const r = D.readRecord(id)
      put(id, { ...r.data, name: to }, null)
    }
    return true
  }
  // Returns a function that brings it back.
  function remove(id) {
    const e = entry(id)
    if (!e || e.players) throw new Error('Players get this one. Give players another first.')
    if (e.file) { need(); server('delete', JSON.stringify({ id })); refresh() }
    const r = D.readRecord(id)
    const mark = trashed => { if (r) put(id, r.raw, r.base, trashed ? { trashed: true } : undefined) }
    mark(true)
    return () => {
      if (e.file) { server('restore', JSON.stringify({ id })); refresh() }
      mark(false)
    }
  }
  // "Give players this one": it becomes rounds.json, and the one players had becomes a draft. Nothing is lost.
  function give(id) {
    need()
    const e = entry(id), was = playersId()
    if (!e || e.players) return false
    const out = server('use?id=' + id, D.exportJson(e.data))
    // the browser copy of the old one goes with it
    const old = D.readRecord(was)
    forget(id)
    if (old && out.was !== was) { put(out.was, old.raw, old.base); forget(was) }
    refresh()
    return true
  }

  refresh(); takeOver(); sort()
  return {
    entries, entry, save, create, saveFile, rename, remove, give, keep, playersId,
    canWrite: !!server,
    get problem() { return problem },
    // the campaign as last saved in its file, or null for a browser-only one
    saved: id => { const f = fileOf(id); if (!f) return null; const d = read(f.data); d.name = fileName(id); return d },
    get open() { const id = get(OPEN); return id && entry(id) ? id : playersId() },
    set open(id) { try { ls().setItem(OPEN, id) } catch (e) { /* blocked */ } },
  }
}
