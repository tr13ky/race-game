import { defineConfig } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')          // the game repo (read-only)
const STATIC_DIRS = ['cards', 'icons', 'audio'] // served at the site root so legacy relative paths work
const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css' }

const MANIFEST = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'core-manifest.json'), 'utf8'))

// The shared game code lives in the repo root (core.js + the scripts listed in core-manifest.json), read at request time
// so the rules, cards and bots never drift from this UI. The legacy markup and CSS now belong to ui/src (legacy-markup.html,
// legacy.css) and are bundled by main.js.
function legacyFile(url) {
  const m = MANIFEST()
  switch (url) {
    case 'core.js': return [fs.readFileSync(path.join(ROOT, m.core), 'utf8'), 'text/javascript']
    case 'manifest.json': return [JSON.stringify({ scripts: m.scripts }), 'application/json']
    case 'bridge.js': return [fs.readFileSync(path.join(HERE, 'src', 'bridge.js'), 'utf8'), 'text/javascript']
  }
  // the champion bot ships with the UI (ui/bot), so the training run's own data/rl-weights.js is never touched
  if (url === 'data/rl-weights.js' && fs.existsSync(path.join(HERE, 'bot', 'rl-weights.js'))) return [fs.readFileSync(path.join(HERE, 'bot', 'rl-weights.js'), 'utf8'), 'text/javascript']
  if (m.scripts.includes(url)) return [fs.readFileSync(path.join(ROOT, url), 'utf8'), 'text/javascript']
  return null
}

function safeJoin(base, rel) {
  const full = path.resolve(base, rel)
  return full.startsWith(base + path.sep) ? full : null
}

function legacyPlugin() {
  let outDir = 'dist'
  return {
    name: 'race-legacy',
    configResolved(cfg) { outDir = path.resolve(cfg.root, cfg.build.outDir) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url || '').split('?')[0])
        let m = url.match(/^\/legacy\/(.+)$/)
        if (m) {
          const f = legacyFile(m[1])
          if (!f) { res.statusCode = 404; return res.end('not found') }
          res.setHeader('Content-Type', f[1] + '; charset=utf-8'); res.setHeader('Cache-Control', 'no-store')
          return res.end(f[0])
        }
        m = url.match(/^\/(cards|icons|audio)\/(.+)$/)
        if (m) {
          const full = safeJoin(path.join(ROOT, m[1]), m[2])
          if (full && fs.existsSync(full) && fs.statSync(full).isFile()) {
            res.setHeader('Content-Type', MIME[path.extname(full).toLowerCase()] || 'application/octet-stream')
            return fs.createReadStream(full).pipe(res)
          }
          res.statusCode = 404; return res.end('not found')
        }
        next()
      })
    },
    closeBundle() {
      const ld = path.join(outDir, 'legacy'); fs.mkdirSync(ld, { recursive: true })
      const p = MANIFEST()
      for (const n of ['core.js', 'manifest.json', 'bridge.js']) fs.writeFileSync(path.join(ld, n), legacyFile(n)[0])
      for (const s of p.scripts) { fs.mkdirSync(path.dirname(path.join(ld, s)), { recursive: true }); fs.writeFileSync(path.join(ld, s), legacyFile(s)[0]) }
      for (const d of STATIC_DIRS) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(outDir, d), { recursive: true })
    },
  }
}

// Dev server only: the campaign editor's files. The campaign players get is src/campaign/rounds.json; the others are
// src/campaign/drafts/<id>.json = {id, name, data}. Drafts are only ever served here, never built into the site.
// It answers this computer and this page only, and an id can name nothing but one file in that folder.
const CAMPAIGN = path.join(HERE, 'src', 'campaign')
const PICTURES = path.join(ROOT, 'icons', 'campaign')
const LOCAL = ['127.0.0.1', '::1', '::ffff:127.0.0.1']
const SAVE_LIMIT = 12 * 1024 * 1024      // the whole request: pictures still inside it
const JSON_LIMIT = 1024 * 1024           // a campaign file once the pictures are files
const PICTURE_LIMIT = 200 * 1024
const MAGIC = {
  webp: b => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  jpeg: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: b => b.length > 8 && b.toString('latin1', 1, 4) === 'PNG',
}

// every picture field of the campaign: data URLs become files (collected, not yet written), other values must be game paths
function takePictures(data) {
  const files = new Map()
  const take = (holder, key, where) => {
    const v = holder[key]
    if (v === undefined || v === null || v === '') return
    const m = typeof v === 'string' && /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+=*)$/.exec(v)
    if (m) {
      const bytes = Buffer.from(m[2], 'base64')
      if (!MAGIC[m[1]](bytes)) throw new Error(`${where} is not a real ${m[1]} file.`)
      if (bytes.length > PICTURE_LIMIT) throw new Error(`${where} is too large.`)
      const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`
      files.set(name, bytes)
      holder[key] = `icons/campaign/${name}`
    } else if (typeof v !== 'string' || !/^(icons|cards)\/[\w\-./]+$/.test(v) || v.includes('..')) throw new Error(`${where} is not one of the game's pictures.`)
  }
  const pages = (list, where) => (list || []).forEach((p, i) => { if (p && typeof p === 'object') take(p, 'image', `${where}: the picture on page ${i + 1}`) })
  pages(data.story?.opening, 'The opening')
  for (const [id, n] of Object.entries(data.nodes)) {
    const where = `"${n.title || id}"`
    for (const key of ['image', 'portrait']) take(n, key, `${where}: the picture`)
    pages(n.text, where); pages(n.intro, where)
  }
  for (const [id, r] of Object.entries(data.rooms || {})) take(r, 'picture', `The room "${r.name || id}": the picture`)
  for (const p of data.desktop?.pages || []) take(p, 'image', `The internet page "${p.title || p.id}": the picture`)
  return files
}

// a whole file or nothing: written beside it, then moved into place
function writeWhole(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file + '.tmp', text)
  fs.renameSync(file + '.tmp', file)
}

function campaignFilesPlugin() {
  let dir = CAMPAIGN
  const fail = (code, message) => Object.assign(new Error(message), { code })
  return {
    name: 'race-campaign-files',
    apply: 'serve',
    // writing these files must not reload the page the editor is open in (a reload still gets the new rounds)
    hotUpdate({ file }) {
      const f = path.resolve(file)
      if (f === path.join(dir, 'rounds.json') || f.startsWith(path.join(dir, 'drafts') + path.sep)) return []
    },
    configureServer(server) {
      const ROUNDS = path.join(dir, 'rounds.json'), DRAFTS = path.join(dir, 'drafts'), TRASH = path.join(DRAFTS, '.trash')
      const load = () => server.ssrLoadModule('/src/campaign/data.js')
      const json = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
      const changed = file => fs.statSync(file).mtimeMs
      const draftFile = (D, id) => {
        if (!D.cleanId(id)) throw fail(400, 'that is not a campaign name the game can use')
        return path.join(DRAFTS, id + '.json')
      }
      const playersId = D => D.cleanId(json(ROUNDS).id) || D.DEFAULT_ID
      const freeId = (D, want, skip) => {
        const used = id => id !== skip && (id === playersId(D) || fs.existsSync(path.join(DRAFTS, id + '.json')) || fs.existsSync(path.join(TRASH, id + '.json')))
        let id = want
        for (let n = 2; used(id); n++) id = `${want.slice(0, 44)}-${n}`
        return id
      }
      function drafts(D) {
        if (!fs.existsSync(DRAFTS)) return []
        const out = []
        for (const f of fs.readdirSync(DRAFTS).sort()) {
          const id = f.replace(/\.json$/, '')
          if (!f.endsWith('.json') || !D.cleanId(id)) continue
          try {
            const d = json(path.join(DRAFTS, f))
            if (D.migrate(d.data)) out.push({ id, name: D.campaignName(d), data: d.data, changed: changed(path.join(DRAFTS, f)) })
          } catch (e) { console.warn(`campaign draft ${f} cannot be read: ${e.message}`) }
        }
        return out.sort((a, b) => a.name.localeCompare(b.name))
      }
      // the sent campaign, checked. strict: it must be playable (it is, or becomes, the players' one)
      function parse(D, body, strict) {
        const data = D.importJson(body)   // old-style files arrive as the new shape
        if (strict) {
          const CARDS = D.parseCards(fs.readFileSync(path.join(ROOT, MANIFEST().core), 'utf8'))
          const bad = D.validate(data, CARDS).find(p => p.level === 'error')
          if (bad) throw fail(422, (bad.node ? `"${data.nodes[bad.node]?.title || bad.node}": ` : '') + bad.msg)
        }
        return data
      }
      function write(D, file, data, wrap) {
        const files = takePictures(data)
        const text = D.exportJson(wrap ? { id: wrap.id, name: wrap.name, data } : data)
        if (Buffer.byteLength(text) > JSON_LIMIT) throw fail(413, 'the campaign is too large')
        if (files.size) fs.mkdirSync(PICTURES, { recursive: true })
        for (const [name, bytes] of files) fs.writeFileSync(path.join(PICTURES, name), bytes)
        writeWhole(file, text)
        return files.size
      }
      function saveDraft(D, id, data, name) {
        const wrap = { id, name: D.campaignName({ name: name ?? data.name }) }
        delete data.id; delete data.name
        return write(D, draftFile(D, id), data, wrap)
      }
      // the players' file keeps its own id and name, whatever was sent
      function savePlayers(D, data) {
        const was = json(ROUNDS)
        delete data.id; delete data.name
        if (was.id !== undefined) data.id = was.id
        if (was.name !== undefined) data.name = was.name
        return write(D, ROUNDS, data)
      }
      const exists = (D, id) => { const f = draftFile(D, id); if (!fs.existsSync(f)) throw fail(404, 'that campaign is not there any more'); return f }

      const actions = {
        list: D => ({ players: { data: json(ROUNDS), changed: changed(ROUNDS) }, drafts: drafts(D) }),
        // no id, or the players' own: rounds.json
        save(D, id, body) {
          const players = !id || id === playersId(D)
          if (!players) draftFile(D, id)
          const data = parse(D, body, players)
          const pictures = players ? savePlayers(D, data) : saveDraft(D, id, data)
          return { id: players ? playersId(D) : id, pictures, ...(pictures ? { data } : {}) }
        },
        create(D, id, body) {
          draftFile(D, id)
          const to = freeId(D, id)
          saveDraft(D, to, parse(D, body, false))
          return { id: to }
        },
        rename(D, _, body) {
          const { id, name } = JSON.parse(body)
          if (typeof name !== 'string' || !name.trim()) throw fail(400, 'a campaign needs a name')
          if (D.cleanId(id) && id === playersId(D)) {
            writeWhole(ROUNDS, D.exportJson({ ...json(ROUNDS), name: D.campaignName({ name }) }))
          } else {
            const f = exists(D, id)
            writeWhole(f, D.exportJson({ ...json(f), name: D.campaignName({ name }) }))
          }
          return { id }
        },
        delete(D, _, body) {
          const { id } = JSON.parse(body), f = exists(D, id)
          fs.mkdirSync(TRASH, { recursive: true })
          fs.renameSync(f, path.join(TRASH, id + '.json'))
          return { id }
        },
        restore(D, _, body) {
          const { id } = JSON.parse(body), f = draftFile(D, id), from = path.join(TRASH, id + '.json')
          if (!fs.existsSync(from) || fs.existsSync(f)) throw fail(409, 'that campaign cannot be brought back')
          fs.renameSync(from, f)
          return { id }
        },
        // "Give players this one". The old one is a draft before rounds.json is replaced, so a stop halfway loses nothing.
        use(D, id, body) {
          draftFile(D, id)
          const was = playersId(D)
          if (id === was) throw fail(409, 'players already get that one')
          const data = parse(D, body, true)
          const old = json(ROUNDS), out = freeId(D, was, was)
          const name = D.campaignName(old)
          const keep = { ...old }
          delete keep.id; delete keep.name
          writeWhole(path.join(DRAFTS, out + '.json'), D.exportJson({ id: out, name, data: keep }))
          const incoming = D.campaignName(data)
          delete data.id; delete data.name
          const pictures = write(D, ROUNDS, { ...data, id, name: incoming })
          fs.rmSync(draftFile(D, id), { force: true })
          return { id, was: out, pictures }
        },
      }

      server.middlewares.use('/__campaign', (req, res) => {
        const answer = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
        const url = new URL(req.url || '/', 'http://x'), action = url.pathname.slice(1), id = url.searchParams.get('id')
        const host = req.headers.host || '', origin = req.headers.origin, read = action === 'list'
        if (!Object.hasOwn(actions, action)) return answer(404, { error: 'no such thing' })
        if (req.method !== (read ? 'GET' : 'POST')) return answer(405, { error: read ? 'GET only' : 'POST only' })
        if (!LOCAL.includes(req.socket.remoteAddress) || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return answer(403, { error: 'only from this computer' })
        // a browser sends no Origin with a page's own GET
        const own = origin === `http://${host}` || origin === `https://${host}`
        const site = req.headers['sec-fetch-site']
        if (!(own || (read && origin === undefined)) || (site && site !== 'same-origin' && site !== 'none')) return answer(403, { error: 'only from the game page itself' })
        if (!read && !/^application\/json\b/.test(req.headers['content-type'] || '')) return answer(415, { error: 'JSON only' })
        const parts = []
        let size = 0
        req.on('data', c => { size += c.length; if (size <= SAVE_LIMIT) parts.push(c) })
        req.on('end', async () => {
          if (size > SAVE_LIMIT) return answer(413, { error: 'the file is too large' })
          try {
            const D = await load()
            answer(200, { ok: true, ...actions[action](D, id, Buffer.concat(parts).toString('utf8')) })
          } catch (e) { answer(typeof e.code === 'number' ? e.code : 400, { error: e.message }) }
        })
      })
    },
  }
}

// Which campaign players get. Normally src/campaign/rounds.json. CAMPAIGN_PLAYERS=<draft id> (release-prep --players) builds
// with drafts/<id>.json in its place; neither file is changed. The dev server, and so the editor, is left alone.
function playersCampaignPlugin() {
  const id = process.env.CAMPAIGN_PLAYERS
  const rounds = path.join(CAMPAIGN, 'rounds.json')
  return {
    name: 'race-players-campaign',
    apply: 'build',
    enforce: 'pre',
    load(file) {
      if (!id || path.resolve(file.split('?')[0]) !== rounds) return null
      return JSON.stringify(playersData(id))
    },
  }
}
// a draft file {id,name,data} as rounds.json is written
export function playersData(id) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`"${id}" is not the name of a campaign draft.`)
  const draft = JSON.parse(fs.readFileSync(path.join(CAMPAIGN, 'drafts', id + '.json'), 'utf8').replace(/^\uFEFF/, ''))
  return { ...draft.data, id: draft.id, name: draft.name }
}

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(Date.now().toString(36)) },   // see src/loader.js
  plugins: [playersCampaignPlugin(), legacyPlugin(), campaignFilesPlugin()],
  server: { fs: { allow: ['..'] }, host: '127.0.0.1' },
  build: { chunkSizeWarningLimit: 1500 },
})
