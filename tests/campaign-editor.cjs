#!/usr/bin/env node
// The campaign editor, used with the mouse: a story built from scratch (choices, lines, win and lose, effects, conditions,
// random shop slot, an uploaded picture), undo and redo, reload, export and import, delete, warnings, 100 boxes, "Save to
// game files", the list of campaigns, turn limits and pictures on pages. It runs a vite dev server on a copy of the game in the temp folder, so no real file is written.
// Usage: node tests/campaign-editor.cjs [screenshot folder]
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http')
const { chromium } = require('../../cardtests/pw.cjs')
const UI = path.resolve(__dirname, '..'), MAIN = path.resolve(UI, '..')
const shots = process.argv[2] ? path.resolve(process.argv[2]) : null
if (shots) fs.mkdirSync(shots, { recursive: true })
const KEY = 'race.campaign.edit'   // the single copy from before there was a list
const RECORD = 'race.campaign.c.'    // one browser copy for each campaign
const REAL_ROUNDS = path.join(UI, 'src', 'campaign', 'rounds.json')

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } return ok }

// a copy of just what the dev server needs
function copyGame() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'race-editor-'))
  const manifest = JSON.parse(fs.readFileSync(path.join(MAIN, 'core-manifest.json'), 'utf8'))
  const put = (rel) => { const to = path.join(tmp, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(path.join(MAIN, rel), to, { recursive: true }) }
  for (const f of ['core-manifest.json', manifest.core, ...manifest.scripts, 'data', 'icons']) put(f)
  for (const f of ['index.html', 'vite.config.js', 'package.json', 'src', 'public', 'bot', 'tools']) if (fs.existsSync(path.join(UI, f))) put(path.join('ui', f))
  for (const d of ['cards', 'audio']) fs.symlinkSync(path.join(MAIN, d), path.join(tmp, d), 'junction')
  fs.symlinkSync(path.join(UI, 'node_modules'), path.join(tmp, 'ui', 'node_modules'), 'junction')
  // the story these checks know is Jim's draft, whatever rounds.json holds today
  const src = path.join(tmp, 'ui', 'src', 'campaign')
  // without its second deck, so the deck checks start from one deck
  const story = JSON.parse(fs.readFileSync(path.join(src, 'drafts', 'jims-story.json'), 'utf8')).data
  story.decks = []
  for (const n of Object.values(story.nodes)) if (n.playerDeck) n.playerDeck = 'main'
  fs.writeFileSync(path.join(src, 'rounds.json'), JSON.stringify(story))
  return tmp
}

let pg, base
const errors = []
const $ = s => pg.locator(s)
const box = id => $(`.ce-box[data-id="${id}"]`)
const saved = async () => { await pg.waitForFunction(() => !/Saving/.test(document.querySelector('.ce-status')?.textContent || ''), null, { timeout: 10000 }) }
// the open campaign as this browser has it: its copy, else its file
const data = async () => {
  await saved()
  return pg.evaluate(async record => {
    const id = localStorage.getItem('race.campaign.open') || 'my-campaign', r = JSON.parse(localStorage.getItem(record + id))
    if (r && !r.trashed) return r.data
    const list = await (await fetch('__campaign/list')).json()
    return id === 'my-campaign' ? list.players.data : list.drafts.find(d => d.id === id).data
  }, RECORD)
}
const records = () => pg.evaluate(p => Object.keys(localStorage).filter(k => k.startsWith(p)).sort(), RECORD)
// a campaign file without its name, for comparing
const bare = text => { const d = JSON.parse(text); delete d.name; delete d.id; return JSON.stringify(d) }
const ids = async () => pg.evaluate(() => [...document.querySelectorAll('.ce-box')].map(b => b.dataset.id))
const selected = () => pg.evaluate(() => document.querySelector('.ce-box.sel')?.dataset.id || null)
const center = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
async function drag(from, to, steps = 12) {
  await pg.mouse.move(from.x, from.y); await pg.mouse.down()
  await pg.mouse.move(to.x, to.y, { steps }); await pg.mouse.up()
}
// a point of bare map (nothing but the background under it)
async function emptySpot() {
  const p = await pg.evaluate(() => {
    const map = document.querySelector('.ce-map'), r = map.getBoundingClientRect()
    const free = (x, y) => { for (const [dx, dy] of [[0, 0], [-45, 0], [45, 0], [0, -35], [0, 35]]) { const e = document.elementFromPoint(x + dx, y + dy); if (!e || !(e === map || e.closest('.ce-world')) || e.closest('.ce-box,.ce-edge')) return false } return true }
    for (let y = r.bottom - 150; y > r.top + 80; y -= 40) for (let x = r.right - 90; x > r.left + 60; x -= 60) if (free(x, y)) return { x, y }
    return null
  })
  if (p) return p
  await $('[data-a="zoom-out"]').click()
  return emptySpot()
}
const titleBar = id => box(id).locator('.ce-bhead')
const dot = (id, key) => box(id).locator(`.ce-out[data-key="${key}"] .ce-dot`)
async function select(id) { await titleBar(id).click(); await pg.waitForFunction(i => document.querySelector('.ce-box.sel')?.dataset.id === i, id) }
async function dropNew(id, key, type) {
  const before = await ids()
  await drag(await center(dot(id, key)), await emptySpot())
  await $(`.ce-menu [data-a="new-${type}"]`).click()
  const after = await ids()
  return after.find(x => !before.includes(x))
}
async function connectDrag(id, key, to) { await drag(await center(dot(id, key)), await center(titleBar(to))) }
const open = async () => { await pg.keyboard.press('Control+Shift+D'); await $('#dbg-panel [data-a="campaign"]').click(); await $('#ce').waitFor() }
const bring = async file => {
  await pg.evaluate(() => { document.querySelector('.ce-toast').textContent = '' })
  await $('input[data-a="import-file"]').setInputFiles(file)
  await pg.waitForFunction(() => /Imported|Not imported/.test(document.querySelector('.ce-toast').textContent), null, { timeout: 30000 })
}
const download = async () => { const [d] = await Promise.all([pg.waitForEvent('download'), $('.ce-top [data-a="export"]').click()]); return fs.readFileSync(await d.path(), 'utf8') }
const post = (body, headers, at = 'save', method = 'POST') => new Promise((done, no) => {
  const u = new URL(base)
  const req = http.request({ host: u.hostname, port: u.port, path: '/__campaign/' + at, method, headers: { 'Content-Type': 'application/json', Origin: `http://${u.host}`, ...headers } },
    res => { let t = ''; res.on('data', c => { t += c }); res.on('end', () => done({ status: res.statusCode, body: t })) })
  req.on('error', no); req.end(body)
})

;(async () => {
  const realBefore = fs.readFileSync(REAL_ROUNDS)
  const realPictures = () => (fs.existsSync(path.join(MAIN, 'icons', 'campaign')) ? fs.readdirSync(path.join(MAIN, 'icons', 'campaign')).sort().join() : '')
  const picturesBefore = realPictures()
  const tmp = copyGame()
  const vite = await import(require('url').pathToFileURL(path.join(UI, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href)
  const root = path.join(tmp, 'ui')
  process.chdir(root)
  const server = await vite.createServer({ root, configFile: path.join(root, 'vite.config.js'), cacheDir: path.join(tmp, '.vite'), logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: [tmp, MAIN] } } })
  await server.listen()
  base = `http://127.0.0.1:${server.httpServer.address().port}/`
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true })
  await ctx.addInitScript(() => localStorage.setItem('race.campaign.nofilm', '1'))
  pg = await ctx.newPage()
  pg.on('pageerror', e => errors.push(String(e.stack || e)))
  pg.on('console', m => { if (m.type() === 'error' && !/status of (403|422)/.test(m.text())) errors.push(m.text() + ' ' + (m.location().url || '')) })
  const ready = () => pg.waitForFunction('window.__ready', null, { timeout: 180000 })
  const shoot = async name => { if (shots) { await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(shots, name + '.png') }) } }
  try {
    await pg.goto(base); await ready()

    // ---- the first look: today's campaign as a neat chain ----
    await open()
    const first = await download()
    const shipped = JSON.parse(first)
    check('opens on the shipped campaign as boxes', (await ids()).length === Object.keys(shipped.nodes).length && shipped.v === 2, (await ids()).length)
    const places = Object.values(shipped.nodes).map(n => [n.x, n.y])
    check('no two boxes overlap', places.every((a, i) => places.every((b, j) => i === j || Math.abs(a[0] - b[0]) >= 250 || Math.abs(a[1] - b[1]) >= 130)))
    check('every fight has its win line', await $('.ce-edge.k-win').count() === Object.values(shipped.nodes).filter(n => n.type === 'fight').length)
    check('nothing is stored before a change', !(await records()).length && await pg.evaluate(k => localStorage.getItem(k), KEY) === null)

    // ---- start from scratch, with undo ----
    await $('[data-a="scratch"]').click(); await $('[data-a="confirm"]').click()
    check('start from scratch: one scene', (await ids()).join() === 'scene-1')
    await $('.ce-toolbar [data-a="undo"]').click()
    check('undo brings the campaign back', (await ids()).length === Object.keys(shipped.nodes).length)
    await $('.ce-toolbar [data-a="redo"]').click()
    check('redo empties it again', (await ids()).join() === 'scene-1')

    // ---- a scene with two choices ----
    await select('scene-1')
    await $('.ce-title').fill('The offer')
    await $('textarea[data-page="0"]').fill('A stranger offers you a job.')
    for (const [i, t] of [[0, 'Take the job'], [1, 'Say no']]) {
      await $('[data-a="add-choice"]').click()
      await $(`input[data-choicetext="${i}"]`).fill(t)
    }
    let d = await data()
    check('the scene has two choices', d.nodes['scene-1'].choices.map(c => c.text).join('|') === 'Take the job|Say no', d.nodes['scene-1'].choices)
    check('the box shows both choices', /Take the job/.test(await box('scene-1').innerText()) && /Say no/.test(await box('scene-1').innerText()))

    // ---- drop a line on empty space: new fights ----
    const f1 = await dropNew('scene-1', 'choice:0', 'fight')
    const f2 = await dropNew('scene-1', 'choice:1', 'fight')
    d = await data()
    check('dropping on empty space made two connected fights', d.nodes[f1]?.type === 'fight' && d.nodes[f2]?.type === 'fight' && d.nodes['scene-1'].choices[0].to === f1 && d.nodes['scene-1'].choices[1].to === f2, [f1, f2])

    // ---- win and lose paths ----
    const end = await dropNew(f1, 'win', 'end')
    await $('.ce-toolbar [data-a="fit"]').click()
    await connectDrag(f1, 'lose', f2)
    d = await data()
    check('win leads to the new ending', d.nodes[f1].win.to === end && d.nodes[end].type === 'end')
    check('dragging the lose dot onto a box sends a loss there', d.nodes[f1].lose.mode === 'go' && d.nodes[f1].lose.to === f2, d.nodes[f1].lose)
    check('green and red lines', await $(`.ce-edge.k-win[data-from="${f1}"]`).count() === 1 && await $(`.ce-edge.k-lose[data-from="${f1}"]`).count() === 1)
    await connectDrag(f2, 'win', end)
    check('two ways into one box', (await data()).nodes[f2].win.to === end)

    // click a line to remove it, undo from the message
    const mid = await pg.evaluate(([from, key]) => {
      const g = document.querySelector(`.ce-edge[data-from="${from}"][data-key="${key}"]`)
      const path = g.querySelector('.hit'), len = path.getTotalLength(), m = path.getScreenCTM()
      for (let i = 50; i < 95; i += 3) {
        const p = path.getPointAtLength(len * (i % 90) / 100).matrixTransform(m)
        if (document.elementFromPoint(p.x, p.y)?.closest('.ce-edge') === g) return { x: p.x, y: p.y }
      }
      return null
    }, [f2, 'win'])
    check('a line can be pointed at', !!mid)
    await pg.mouse.move(mid.x, mid.y)
    check('hovering a line says what it does', await $('.ce-tip').isVisible() && /Win/.test(await $('.ce-tip').innerText()))
    await pg.mouse.down(); await pg.mouse.up()
    check('clicking a line removes it', (await data()).nodes[f2].win.to === null)
    await $('[data-a="toast-undo"]').click()
    check('and Undo puts it back', (await data()).nodes[f2].win.to === end)

    // letting go on nothing in particular changes nothing
    const before = JSON.stringify(await data())
    await drag(await center(dot(f2, 'win')), await center($('.ce-status')))
    check('letting go outside the map changes nothing', JSON.stringify(await data()) === before && !(await $('.ce-menu').count()))

    // moving a box
    const was = (await data()).nodes[end]
    const at = await center(titleBar(end))
    await drag(at, { x: at.x + 40, y: at.y + 60 })
    d = await data()
    check('a box can be dragged somewhere else', d.nodes[end].x > was.x && d.nodes[end].y > was.y)

    // ---- an effect and a condition ----
    await select('scene-1')
    const choice = $('.ce-card[data-choice="0"]')
    await choice.locator('[data-a="add-effect"]').selectOption('points')
    await choice.locator('[data-effect="points"] select').selectOption('Fascist')
    await choice.locator('[data-effect="points"] input').fill('2')
    await choice.locator('[data-a="add-cond"]').click()
    await choice.locator('[data-cond] select').first().selectOption('losses')
    await choice.locator('[data-cond] input').fill('3')
    d = await data()
    const c0 = d.nodes['scene-1'].choices[0]
    check('the effect is stored', JSON.stringify(c0.effects) === '[{"points":{"faction":"Fascist","n":2}}]', c0.effects)
    check('the condition is stored', c0.if?.what === 'losses' && c0.if.op === '>=' && c0.if.value === 3, c0.if)
    await choice.locator('[data-a="more-cond"]').click()
    check('a second check makes "all of these"', (await data()).nodes['scene-1'].choices[0].if.all?.length === 2)
    check('the line says it is conditional', /\(if\)/.test(await box('scene-1').innerText()))

    // ---- a random shop slot that follows the path ----
    await $('.ce-toolbar [data-a="fit"]').click()
    await select(f1)
    await $('[data-sec="shop"]').click()
    await $('[data-path="shop"] [data-a="add-random"]').click()
    await $('[data-path="shop"] [data-a="path"]').check()
    d = await data()
    check('the shop slot follows the path', d.nodes[f1].shop[0]?.card.random.path === true && d.nodes[f1].shop[0].card.random.faction === undefined, d.nodes[f1].shop)
    await $('[data-path="shop"] [data-a="add-card"]').click()
    await $('.ce-cell[data-card="intern"]').click()
    await $('.ce-modal [data-a="done"]').click()
    check('a card from the picker goes on sale', (await data()).nodes[f1].shop[1]?.card === 'intern')

    // ---- upload a picture ----
    const png = Buffer.from((await pg.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1200
      const g = c.getContext('2d'), im = g.createImageData(c.width, c.height)
      let s = 1
      for (let i = 0; i < im.data.length; i += 4) { s = (s * 16807) % 2147483647; const x = (i / 4) % 1600; im.data[i] = x / 7; im.data[i + 1] = (s % 90) + 60; im.data[i + 2] = 200 - x / 12; im.data[i + 3] = 255 }
      g.putImageData(im, 0, 0)
      return c.toDataURL('image/png')
    })).split(',')[1], 'base64')
    await select('scene-1')
    await $('.ce-side [data-a="picture"]').first().click()
    await $('.ce-modal [data-a="file"]').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: png })
    await pg.waitForFunction(() => !document.querySelector('.ce-modal'), null, { timeout: 30000 })
    d = await data()
    const picture = d.nodes['scene-1'].image
    const size = await pg.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); return [i.naturalWidth, i.naturalHeight] }, picture)
    check('an uploaded picture is shrunk to webp', picture.startsWith('data:image/webp') && picture.length < 170000 && Math.max(...size) <= 900, { bytes: picture.length, size })
    check('the box shows the picture', await box('scene-1').locator('.ce-bpic img').count() === 1)

    // ---- undo everything, redo everything ----
    const made = await data()
    const press = async (a, key) => { let n = 0; await pg.locator('.ce-map').focus(); while (await $(`.ce-toolbar [data-a="${a}"]`).isEnabled() && n < 200) { await pg.keyboard.press(key); n++ } return n }
    const undone = await press('undo', 'Control+z')
    check('undo goes all the way back to the start', undone > 10 && JSON.stringify((await data()).nodes) === JSON.stringify(shipped.nodes), undone)
    const redone = await press('redo', 'Control+y')
    check('redo brings every step back', redone === undone && JSON.stringify(await data()) === JSON.stringify(made), [undone, redone])

    // ---- reload keeps it ----
    await pg.reload(); await ready(); await open()
    check('a reload keeps the work', JSON.stringify(await data()) === JSON.stringify(made) && (await ids()).length === Object.keys(made.nodes).length)

    // ---- export, then import ----
    const file = await download()
    await $('[data-a="scratch"]').click(); await $('[data-a="confirm"]').click()
    await bring({ name: 'story.json', mimeType: 'application/json', buffer: Buffer.from(file) })
    // the copy's uploaded picture is a file of the game now
    const imported = JSON.parse(await download())
    check('import adds a campaign that is the same', /story|campaign/i.test(imported.name) && imported.name !== JSON.parse(file).name && /^icons\/campaign\//.test(imported.nodes['scene-1'].image)
      && bare(JSON.stringify({ ...imported, nodes: { ...imported.nodes, 'scene-1': { ...imported.nodes['scene-1'], image: JSON.parse(file).nodes['scene-1'].image } } })) === bare(file), imported.name)
    const second = await download()
    await bring({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"v":2}') })
    const refused = await pg.waitForFunction(() => /Not imported/.test(document.querySelector('.ce-toast').textContent), null, { timeout: 5000 }).then(() => true, () => false)
    check('a broken file is refused and nothing changes', refused && await download() === second)

    // ---- the "goes to" dropdown and the lines say the same thing ----
    await $('.ce-toolbar [data-a="fit"]').click()
    await select(f2)
    await $('.ce-side select[data-goto="win"]').selectOption('')
    check('choosing "nowhere" removes the line', (await data()).nodes[f2].win.to === null && !(await $(`.ce-edge[data-from="${f2}"][data-key="win"]`).count()))
    const had = await ids()
    await $('.ce-side select[data-goto="win"]').selectOption({ label: '+ New box\u2026' })
    await $('.ce-modal [data-a="new-scene"]').click()
    const fresh = (await ids()).find(x => !had.includes(x))
    check('"New box..." makes it, connects it and stays on this box', (await data()).nodes[f2].win.to === fresh && await selected() === f2 && await $('.ce-side select[data-goto="win"]').inputValue() === fresh)
    await $('.ce-toolbar [data-a="undo"]').click(); await $('.ce-toolbar [data-a="undo"]').click()
    check('both undone', (await data()).nodes[f2].win.to === end && !(await ids()).includes(fresh))

    // ---- a full browser store never loses work silently ----
    await pg.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k.startsWith('race.campaign.c.')) throw new DOMException('full', 'QuotaExceededError'); return window.__set.call(this, k, v) } })
    await $('.ce-side .ce-title').fill('Not stored')
    const warned = await $('.ce-banner').waitFor({ timeout: 5000 }).then(() => true, () => false)
    check('it says so and offers Export', warned && /NOT saved/.test(await $('.ce-status').innerText()) && /export/i.test(await $('.ce-banner').innerText()) && JSON.parse(await download()).nodes[f2].title === 'Not stored')
    await pg.evaluate(() => { Storage.prototype.setItem = window.__set })
    await $('.ce-toolbar [data-a="undo"]').click()
    await saved()
    check('and saves again once it can', !(await $('.ce-banner').isVisible()))
    await $('.ce-side .ce-x').first().click()

    // ---- delete a connected box ----
    await $('.ce-toolbar [data-a="fit"]').click()
    await select(f2)
    await pg.locator('.ce-map').focus(); await pg.keyboard.press('Delete')
    d = await data()
    check('the box and every line to it are gone', !d.nodes[f2] && d.nodes['scene-1'].choices[1].to === null && d.nodes[f1].lose.to === null && d.nodes[f1].lose.mode === 'retry' && !(await $(`.ce-edge[data-to="${f2}"]`).count()))
    await $('[data-a="toast-undo"]').click()
    d = await data()
    check('Undo brings the box and its lines back', !!d.nodes[f2] && d.nodes['scene-1'].choices[1].to === f2 && d.nodes[f1].lose.to === f2)
    await select(f2); await $('.ce-side [data-a="duplicate"]').click()
    check('duplicate adds a copy', (await ids()).length === Object.keys(d.nodes).length + 1)
    await $('.ce-side [data-a="delete"]').click()

    // ---- warnings jump to the box ----
    await $('.ce-toolbar [data-a="add-scene"]').click()
    const lonely = await selected()
    await $('.ce-side .ce-x').first().click()
    await $('.ce-toolbar [data-a="zoom-in"], [data-a="zoom-in"]').first().click()
    await $('[data-a="warnings"]').click()
    const warn = $(`.ce-side .ce-problem[data-node="${lonely}"]`).first()
    check('a warning for the unreachable box', await warn.count() === 1)
    await warn.click()
    const seen = await box(lonely).boundingBox()
    check('clicking it goes to the box', await selected() === lonely && !!seen && seen.x >= 0 && seen.x + seen.width <= 1280 && seen.y >= 0 && seen.y < 720)
    check('the box has a mark', await box(lonely).locator('.ce-bwarn').count() === 1)

    // ---- play from here and back ----
    await $('.ce-toolbar [data-a="fit"]').click()
    await select(f1)
    await $('.ce-side [data-a="play-from"]').click()
    await $('.ce-modal [data-test="Fascist"]').fill('4')
    const view = await pg.locator('.ce-world').getAttribute('style')
    const hook = await pg.evaluate(() => typeof window.__campaignPlayFrom === 'function')
    if (check('the game offers "play from a box"', hook)) {
      await $('.ce-modal [data-a="start-test"]').click()
      await pg.waitForSelector('#cg', { timeout: 30000 })
      check('the test run opens', !(await $('#ce').count()))
      await pg.evaluate(id => window.__campaignEditor({ node: id }), f1)
      check('back to the editor on the same box and place', await selected() === f1 && await pg.locator('.ce-world').getAttribute('style') === view)
      await $('.ce-top [data-a="close"]').click()
      // the campaign screen has its own button on this computer
      const headerButton = $('#cg [data-a="campaign-editor"]')
      check('the campaign screen has a Campaign editor button', await headerButton.count() === 1)
      await $('#cg .cg-burger').click(); await headerButton.click()
      check('which opens the editor', await $('#ce').count() === 1)
      await $('.ce-top [data-a="close"]').click()
      await pg.reload(); await ready(); await open()
    } else await $('.ce-modal .ce-x').click()

    // ---- a puzzle box ----
    const BUILTIN = JSON.parse(fs.readFileSync(path.join(UI, 'src', 'puzzles.json'), 'utf8')).puzzles[0]
    const untouched = () => pg.evaluate(() => ['race.puzzle', 'race.puzzle.draft', 'race.puzzle.custom', 'race.puzzleDb', 'race.collection', 'race.campaign'].map(k => localStorage.getItem(k)).join('|'))
    const outsideBefore = await untouched()
    const inPuzzle = () => pg.waitForFunction(() => window.RACE && RACE.G && RACE.G.puzzle && RACE.G.ui.mode === 'activate' && !RACE.G.busy && document.getElementById('dp-panel'), null, { timeout: 90000 })
    const node = async id => (await data()).nodes[id]
    await $('.ce-toolbar [data-a="fit"]').click()
    const prior = await ids()
    await $('.ce-toolbar [data-a="add-puzzle"]').click()
    const pid = (await ids()).find(x => !prior.includes(x))
    check('+ Puzzle adds a box of its own kind', (await node(pid)).type === 'puzzle' && (await selected()) === pid && /No puzzle chosen yet/.test(await box(pid).innerText()))
    check('validate asks for a puzzle', /no puzzle yet/.test(await $('.ce-side .ce-problems').innerText()))
    await $('.ce-side [data-a="canSkip"]').uncheck()
    check('with no limit and no giving up, the fail dot is greyed and says why', await box(pid).locator('.ce-out[data-key="lose"][aria-disabled="true"]').count() === 1 && /cannot be failed/.test(await box(pid).locator('.ce-out[data-key="lose"]').getAttribute('title')) && /cannot happen/.test(await $('.ce-side').innerText()))
    await $('.ce-side [data-a="canSkip"]').check()
    check('allowing to give up brings it back', await box(pid).locator('.ce-out[data-key="lose"][aria-disabled]').count() === 0)

    await $('.ce-side [data-a="choose-puzzle"]').click()
    const rows = await $('.ce-pzrow').count()
    check('the list has the built-in puzzles with previews', rows >= 5 && await $('.ce-pzrow').first().locator('img').count() > 0, rows)
    await $(`.ce-pzrow[data-puzzle="${BUILTIN.id}"] [data-a="use-puzzle"]`).click()
    let n = await node(pid)
    check('a built-in one is picked', n.puzzle.from === 'builtin' && n.puzzle.id === BUILTIN.id && (await box(pid).innerText()).includes(BUILTIN.title), n.puzzle)
    const goTo = async (key, to) => $(`.ce-side select[data-goto="${key}"]`).selectOption(to)
    await goTo('win', end); await goTo('lose', f2)
    n = await node(pid)
    check('solved and failed lead their own ways', n.win.to === end && n.lose.to === f2 && n.lose.mode === 'go')

    // a new one, made in the puzzle maker
    await $('.ce-side [data-a="new-puzzle"]').click()
    await $('#pe').waitFor()
    check('the puzzle maker opens for the box', !(await $('#ce').count()) && await $('#pe .pe-use').count() === 1 && !(await $('#pe .pe-publish').count()))
    await $('#pe .pe-title').fill('Box board')
    await $('#pe .pe-zone[data-zone="hand"] .pe-add').click()
    await $('#pe .pe-pick[data-card="popstar"]').click(); await $('#pe .pe-picker-foot .pe-done').click()
    await $('#pe .pe-test').click(); await inPuzzle()
    await pg.evaluate(() => (0, eval)('gameWon(RACE.G.players[0])'))
    await $('#dp-over .dp-edit').waitFor()
    await Promise.all([pg.waitForEvent('load'), $('#dp-over .dp-edit').click()]); await ready()
    await $('#pe').waitFor()
    check('testing comes back to the maker, with the board and the win', await $('#pe .pe-title').inputValue() === 'Box board' && await $('#pe .pe-card[data-card="popstar"]').count() === 1 && /You won this board/.test(await $('#pe .pe-status').innerText()))
    await $('#pe .pe-use').click()
    await $('#ce').waitFor()
    n = await node(pid)
    check('"Use in campaign" returns to the same box with the puzzle attached', await selected() === pid && n.puzzle.from === 'custom' && n.puzzle.name === 'Box board' && n.puzzle.solved === true && n.puzzle.position.players[0].hand.join() === 'popstar' && n.win.to === end, n.puzzle)
    check("the player's own draft, records and campaign save are not touched", await untouched() === outsideBefore)

    await $('.ce-side [data-a="edit-puzzle"]').click(); await $('#pe').waitFor()
    check('Edit opens what the box holds', await $('#pe .pe-title').inputValue() === 'Box board' && await $('#pe .pe-card[data-card="popstar"]').count() === 1)
    await $('#pe .pe-back').click(); await $('#ce').waitFor()
    check('Back to campaign leaves the box as it was', await selected() === pid && JSON.stringify((await node(pid)).puzzle) === JSON.stringify(n.puzzle))
    await $('.ce-side [data-a="try-puzzle"]').click(); await inPuzzle()
    check('"Try it" plays it', /Box board/.test(await $('#dp-panel').innerText()))
    await Promise.all([pg.waitForEvent('load'), $('#dp-panel .dp-quit').click()]); await ready()
    await $('#ce').waitFor()
    check('and Leave comes back to the box', await selected() === pid)

    // export and import keep it
    const withPuzzle = await download()
    await $('[data-a="scratch"]').click(); await $('[data-a="confirm"]').click()
    await bring({ name: 'puzzle.json', mimeType: 'application/json', buffer: Buffer.from(withPuzzle) })
    check('export and import keep the puzzle box', JSON.stringify((await node(pid)).puzzle) === JSON.stringify(n.puzzle) && (await node(pid)).win.to === end)

    // for the pictures: a built-in one that the story leads to, on the map and in its panel
    await select('scene-1'); await goTo('choice:1', pid)
    await select(pid)
    await $('.ce-side [data-a="choose-puzzle"]').click()
    await shoot('build-puzzle-list')
    await $(`.ce-pzrow[data-puzzle="${BUILTIN.id}"] [data-a="use-puzzle"]`).click()
    await $('.ce-side .ce-phead .ce-x').click()
    await $('.ce-toolbar [data-a="tidy"]').click()
    await $('.ce-toolbar [data-a="fit"]').click()
    await pg.waitForTimeout(6500)
    await shoot('build-puzzle-map')
    await select(pid)
    await shoot('build-puzzle-panel')

    // ---- an edit made with the old editor ----
    const ladder = JSON.parse(fs.readFileSync(path.join(UI, 'tests', 'campaign-v1.json'), 'utf8'))
    const gameDir = path.join(tmp, 'ui', 'src', 'campaign'), draftDir = path.join(gameDir, 'drafts'), playersFile = path.join(gameDir, 'rounds.json')
    const original = fs.readFileSync(playersFile)
    const startWith = async (text, more = {}) => {
      if (await $('#ce').count()) await $('.ce-top [data-a="close"]').click()
      for (const f of fs.readdirSync(draftDir)) if (!['jims-story.json', 'ten-presidents.json'].includes(f)) fs.rmSync(path.join(draftDir, f), { recursive: true, force: true })
      fs.writeFileSync(playersFile, original)
      await pg.evaluate(([k, t, m]) => { for (const key of Object.keys(localStorage)) if (key.startsWith('race.campaign')) localStorage.removeItem(key); if (t) localStorage.setItem(k, t); for (const [a, b] of Object.entries(m)) localStorage.setItem(a, b) }, [KEY, text, more])
      await pg.evaluate(() => sessionStorage.clear())
      await pg.reload(); await ready(); await open()
    }
    const kept = () => pg.evaluate(k => localStorage.getItem(k), KEY)
    const openList = () => $('.ce-top [data-a="campaigns"]').click()
    const row = name => $('.ce-camprow').filter({ has: pg.locator(`.ce-row > b:text-is("${name}")`) })
    const listed = () => pg.evaluate(() => [...document.querySelectorAll('.ce-camprow .ce-row > b')].map(b => b.textContent).join('|'))
    const current = () => $('.ce-top [data-a="campaigns"] b').innerText()
    const answerName = async name => { await $('.ce-modal [data-a="name"]').fill(name); await $('.ce-modal [data-a="confirm"]').click() }
    const file_ = f => JSON.parse(fs.readFileSync(f, 'utf8'))

    const v1 = JSON.parse(JSON.stringify(ladder))
    v1.rounds[0].lesson = 'My own lesson'; v1.rounds.splice(3)
    const own = JSON.stringify(v1)
    await startWith(own)
    check('a leftover copy from before becomes "Unsaved campaign" and is kept', await kept() === own && !(await $('.ce-versions').count()) && await current() === 'My campaign', await current())
    await openList()
    check('the list: the players\' one, the drafts, the unsaved one', await listed() === "My campaign|Jim's story (built by Claude)|Ten presidents|Unsaved campaign", await listed())
    check('with its box count, last change and badge', new RegExp(Object.keys(shipped.nodes).length + ' boxes').test(await row('My campaign').innerText()) && /changed \d/.test(await row('My campaign').innerText()) && await $('.ce-badge').count() === 1 && await row('My campaign').locator('.ce-badge').innerText() === 'Players get this one')
    check('the players\' one cannot be deleted or given again', !(await row('My campaign').locator('[data-a="camp-delete"], [data-a="camp-give"]').count()))
    await shoot('list-open')
    await row('Unsaved campaign').locator('[data-a="camp-open"]').click()
    check('an old list of rounds opens as a map', (await ids()).length === 4 && /My own lesson/.test(await $('.ce-boxes').innerText()), await ids())
    await openList(); await row('My campaign').locator('[data-a="camp-open"]').click()

    // made on the game file: it belongs to that campaign
    await startWith(null)
    const stampBase = await pg.evaluate(async () => { const D = await import('/src/campaign/data.js'); return D.fingerprint(D.loadShipped()) })
    const edited = JSON.parse(original); edited.lives = 9
    await startWith(JSON.stringify(edited), { [KEY + '.base']: stampBase })
    check('a copy made on the players\' campaign belongs to it', (await data()).lives === 9 && (await records()).join() === RECORD + 'my-campaign' && await current() === 'My campaign', await records())

    // ---- new, duplicate, rename, delete and undo ----
    await startWith(null)
    await openList(); await $('[data-a="camp-new"]').click(); await answerName('Night story')
    check('New: an empty campaign with a file of its own, open', await current() === 'Night story' && (await ids()).join() === 'scene-1' && file_(path.join(draftDir, 'night-story.json')).name === 'Night story')
    await select('scene-1'); await $('.ce-title').fill('Only in Night story')
    await openList(); await row('My campaign').locator('[data-a="camp-open"]').click()
    await select('intro'); await $('.ce-title').fill('Only in mine')
    await openList(); await row('Night story').locator('[data-a="camp-open"]').click()
    const night = await data()
    await openList(); await row('My campaign').locator('[data-a="camp-open"]').click()
    const minehas = await data()
    check("two campaigns' edits never mix", night.nodes['scene-1'].title === 'Only in Night story' && !night.nodes.intro && minehas.nodes.intro.title === 'Only in mine' && !minehas.nodes['scene-1'] && (await records()).length === 2, await records())
    await openList()
    check('the list says what is not saved yet', /changes not saved/.test(await row('Night story').innerText()))
    await row('Night story').locator('[data-a="camp-duplicate"]').click()
    check('Duplicate copies it, edits and all', /Night story \(copy\)/.test(await listed()) && file_(path.join(draftDir, 'night-story-copy.json')).data.nodes['scene-1'].title === 'Only in Night story', await listed())
    await row('Night story (copy)').locator('[data-a="camp-rename"]').click(); await answerName('Day story')
    check('Rename', /Day story/.test(await listed()) && file_(path.join(draftDir, 'night-story-copy.json')).name === 'Day story')
    await row('Day story').locator('[data-a="camp-delete"]').click()
    const trashed = path.join(draftDir, '.trash', 'night-story-copy.json')
    check('Delete moves it to the trash folder', fs.existsSync(trashed) && !fs.existsSync(path.join(draftDir, 'night-story-copy.json')))
    await $('[data-a="toast-undo"]').click()
    await openList()
    check('and Undo brings it back', /Day story/.test(await listed()) && !fs.existsSync(trashed))

    // ---- give players this one ----
    const had0 = fs.readFileSync(playersFile)
    await row('Night story').locator('[data-a="camp-give"]').click()
    const sure = await $('.ce-modal').last().innerText()
    check('it says plainly what it does', /In your local game now, on the live site the next time you say ship/.test(sure), sure)
    await $('.ce-modal [data-a="confirm"]').click()
    const now = file_(playersFile), old = file_(path.join(draftDir, 'my-campaign.json'))
    check('it is rounds.json now', now.name === 'Night story' && now.id === 'night-story' && now.nodes['scene-1'].title === 'Only in Night story' && !fs.existsSync(path.join(draftDir, 'night-story.json')), now.name)
    check('and the one players had is a draft, whole', old.name === 'My campaign' && bare(JSON.stringify(old.data)) === bare(had0.toString()))
    await openList()
    check('the badge moved, both are kept', await row('Night story').locator('.ce-badge').count() === 1 && await row('My campaign').locator('.ce-badge').count() === 0 && await listed() === "Night story|Day story|Jim's story (built by Claude)|My campaign|Ten presidents", await listed())
    await row('My campaign').locator('[data-a="camp-open"]').click()
    check('the old one kept its unsaved changes', (await data()).nodes.intro.title === 'Only in mine')
    check('New campaign and Play now use the new one', await pg.evaluate(async () => { const D = await import('/src/campaign/data.js'); return D.loadCampaign({ CARDS: (0, eval)('CARDS') }).nodes['scene-1']?.title }) === 'Only in Night story')
    await openList(); await row('My campaign').locator('[data-a="camp-give"]').click(); await $('.ce-modal [data-a="confirm"]').click()
    check('and it can be swapped back', file_(playersFile).name === 'My campaign' && file_(playersFile).nodes.intro.title === 'Only in mine' && file_(path.join(draftDir, 'night-story.json')).name === 'Night story')

    // ---- what the server refuses ----
    const listing = () => fs.readdirSync(draftDir).sort().join() + fs.readFileSync(playersFile)
    const asItWas = listing(), good0 = fs.readFileSync(playersFile, 'utf8')
    const statuses = []
    for (const id of ['../x', '..%2Fx', 'a/b', 'A', '.trash', 'x'.repeat(80)]) {
      statuses.push((await post(good0, {}, 'create?id=' + id)).status, (await post(good0, {}, 'save?id=' + id)).status, (await post(good0, {}, 'use?id=' + id)).status,
        (await post(JSON.stringify({ id }), {}, 'delete')).status, (await post(JSON.stringify({ id }), {}, 'restore')).status, (await post(JSON.stringify({ id, name: 'x' }), {}, 'rename')).status)
    }
    check('bad ids are refused, and nothing changes', statuses.every(x => x === 400) && listing() === asItWas, statuses)
    const others = []
    for (const at of ['save', 'create?id=zz', 'use?id=night-story', 'delete', 'rename', 'restore']) {
      others.push((await post(good0, { Origin: 'http://example.com' }, at)).status, (await post(good0, { Origin: '' }, at)).status, (await post(good0, { Host: 'example.com' }, at)).status)
    }
    others.push((await post('', { Origin: 'http://example.com' }, 'list', 'GET')).status, (await post('', { 'Sec-Fetch-Site': 'cross-site' }, 'list', 'GET')).status)
    check('other origins and hosts are refused', others.every(x => x === 403) && listing() === asItWas, others)

    // ---- turn limit and a picture on a page ----
    await startWith(null)
    await select('washington')
    const turns = $('.ce-turns input[type="checkbox"]')
    check('a fight says "Win in 8 turns", and the box too', (await $('.ce-turns output').innerText()) === '8' && /8 turns/.test(await box('washington').textContent()))
    await $('.ce-turns [aria-label="Less turns to win in"]').click()
    check('it can be changed', (await data()).nodes.washington.turns === 7 && /7 turns/.test(await box('washington').textContent()))
    await turns.check()
    check('or have no limit', (await data()).nodes.washington.turns === 0 && !/turns/.test(await box('washington').textContent()))
    await turns.uncheck()
    check('and back', (await data()).nodes.washington.turns === 8)
    await shoot('turns-setting')
    await select('intro')
    await $('[data-a="add-page"]').click()
    await $('textarea[data-page="1"]').fill('A page with its own picture.')
    await $('[data-a="page-picture"]').nth(1).click()
    check('the three pictures of Jim are under "Story pictures"', /Story pictures/.test(await $('.ce-modal').textContent()) && await $('.ce-modal [data-src^="icons/campaign/jim-"]').count() >= 3)
    await $('.ce-modal [data-src="icons/campaign/jim-votes.webp"]').click()
    let pd = (await data()).nodes.intro.text
    check('one page gets a picture of its own', typeof pd[0] === 'string' && pd[1].image === 'icons/campaign/jim-votes.webp' && pd[1].text === 'A page with its own picture.' && await $('.ce-pagepic img').count() === 1, pd)
    await $('textarea[data-page="1"]').fill('Typing keeps the picture.')
    pd = (await data()).nodes.intro.text
    check('typing keeps it', pd[1].image === 'icons/campaign/jim-votes.webp' && pd[1].text === 'Typing keeps the picture.')
    await startWith(null)

    // ---- 100 boxes ----
    const many = JSON.parse(first)
    const fight = Object.values(many.nodes).find(n => n.type === 'fight')
    many.nodes = {}
    for (let i = 0; i < 100; i++) many.nodes['b' + i] = { ...fight, title: 'Box ' + i, x: (i % 10) * 350, y: Math.floor(i / 10) * 190, win: { to: i < 99 ? 'b' + (i + 1) : null, effects: [] }, lose: { mode: 'go', to: 'b' + ((i + 11) % 100), effects: [] } }
    many.start.node = 'b0'
    await bring({ name: 'many.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(many)) })
    check('100 boxes are on the map', (await ids()).length === 100 && await $('.ce-edge').count() === 199, [(await ids()).length, await $('.ce-edge').count(), await $('.ce-toast').textContent()])
    await $('.ce-toolbar [data-a="fit"]').click()
    const frames = () => pg.evaluate(() => { window.__frames = []; let last = performance.now(); const tick = t => { if (!window.__frames) return; window.__frames.push(t - last); last = t; requestAnimationFrame(tick) }; requestAnimationFrame(tick) })
    const stats = () => pg.evaluate(() => { const f = window.__frames.slice(2).sort((a, b) => a - b); window.__frames = null; return { n: f.length, median: Math.round(f[f.length >> 1]), p95: Math.round(f[Math.floor(f.length * 0.95)]) } })
    const spot = await emptySpot()
    await frames()
    await pg.mouse.move(spot.x, spot.y); await pg.mouse.down()
    for (let i = 0; i < 60; i++) await pg.mouse.move(spot.x - 4 * (i % 30), spot.y - 2 * (i % 30))
    await pg.mouse.up()
    for (let i = 0; i < 30; i++) await pg.mouse.wheel(0, i < 15 ? -80 : 80)
    const pan = await stats()
    check('panning and zooming 100 boxes stays smooth', pan.n > 10 && pan.median <= 40 && pan.p95 <= 120, pan)
    await $('.ce-toolbar [data-a="fit"]').click()
    await frames()
    const moved = await center(box('b55'))
    await pg.mouse.move(moved.x, moved.y); await pg.mouse.down()
    for (let i = 1; i < 40; i++) await pg.mouse.move(moved.x + i * 2, moved.y + i)
    await pg.mouse.up()
    const dragging = await stats()
    check('dragging a box among 100 stays smooth', dragging.median <= 40 && dragging.p95 <= 250, dragging)

    // ---- save to game files (into the copy) ----
    await startWith(null)
    const gameFile = playersFile
    await select('intro')
    await $('.ce-title').fill('The offer')
    await $('.ce-side [data-a="picture"]').first().click()
    await $('.ce-modal [data-a="file"]').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: png })
    await pg.waitForFunction(() => !document.querySelector('.ce-modal'), null, { timeout: 30000 })
    await saved()
    await $('[data-a="write"]').click()
    await pg.waitForFunction(() => /game files|Not saved/.test(document.querySelector('.ce-toast').textContent), null, { timeout: 30000 })
    const said = await $('.ce-toast').innerText()
    const written = JSON.parse(fs.readFileSync(gameFile, 'utf8'))
    const stored = written.nodes.intro?.image || ''
    check('Save to game files writes the campaign', /Saved to the game files/.test(said) && written.v === 2 && written.nodes.intro.title === 'The offer', said)
    check('the uploaded picture became a file', /^icons\/campaign\/[0-9a-f]{16}\.webp$/.test(stored) && fs.existsSync(path.join(tmp, stored)) && fs.readFileSync(path.join(tmp, stored)).toString('latin1', 8, 12) === 'WEBP', stored)
    check('the editor now uses the file, and keeps no copy of its own', (await data()).nodes.intro.image === stored && !(await records()).length, await records())
    check('the picture is served', (await pg.evaluate(async u => (await fetch(u)).status, stored)) === 200)
    // a draft is saved to its own file
    await openList(); await row('Ten presidents').locator('[data-a="camp-open"]').click()
    await select('washington'); await $('.ce-title').fill('First up')
    await saved()
    const playersNow = fs.readFileSync(gameFile, 'utf8')
    await $('[data-a="write"]').click()
    check('a draft is written to its own file, not the players\'', file_(path.join(draftDir, 'ten-presidents.json')).data.nodes.washington.title === 'First up' && fs.readFileSync(gameFile, 'utf8') === playersNow && !(await records()).length)
    await openList(); await row('My campaign').locator('[data-a="camp-open"]').click()
    const good = fs.readFileSync(gameFile, 'utf8')
    check('another site cannot save', (await post(good, { Origin: 'http://example.com' })).status === 403)
    const broken = JSON.parse(good); broken.nodes.washington.deck = []
    check('a campaign with an error is not written', (await post(JSON.stringify(broken))).status === 422 && fs.readFileSync(gameFile, 'utf8') === good)
    const sneaky = JSON.parse(good); sneaky.nodes.intro.image = 'data:image/webp;base64,' + Buffer.from('<script>x</script>').toString('base64')
    check('a file that is not a picture is refused', (await post(JSON.stringify(sneaky))).status === 400 && fs.readFileSync(gameFile, 'utf8') === good)
    fs.writeFileSync(gameFile, original)
    check('the copy is restored byte for byte', fs.readFileSync(gameFile).equals(original))
    check('the real game files were never touched', fs.readFileSync(REAL_ROUNDS).equals(realBefore) && realPictures() === picturesBefore)

    // ---- the player's decks ----
    const settings = () => $('.ce-top [data-a="settings"]').click()
    const answer = async name => { await $('.ce-modal [data-a="name"]').fill(name); await $('.ce-modal [data-a="confirm"]').click() }
    await settings()
    check('with one deck there is nothing extra to set', await $('.ce-pdeck').count() === 1 && !(await $('[data-a="delete-deck"]').count()))
    await $('[data-a="add-deck"]').click(); await answer('Today')
    let dd = await data()
    check('a new deck starts as a copy of the main one', dd.decks.length === 1 && dd.decks[0].name === 'Today' && JSON.stringify(dd.decks[0].cards) === JSON.stringify(dd.start.deck), dd.decks)
    const deckId = dd.decks[0].id
    await $(`.ce-pdeck[data-deck="${deckId}"] [data-a="add-card"]`).click()
    await $('.ce-cell[data-card="intern"]').click(); await $('.ce-modal [data-a="done"]').click()
    check('its cards are picked like the starting deck', (await data()).decks[0].cards.includes('intern') && !(await data()).start.deck.includes('intern'))
    if (shots) { await $('[data-path="decks"]').evaluate(e => e.scrollIntoView({ block: 'start' })); await pg.screenshot({ path: path.join(shots, 'decks-settings.png') }) }
    await $('.ce-toolbar [data-a="fit"]').click()
    await select('washington')
    await $('[data-a="player-deck"]').selectOption(deckId)
    check('a fight uses it, and its box says so', (await data()).nodes.washington.playerDeck === deckId && /Today/.test(await box('washington').innerText()), await box('washington').innerText())
    const win = $('.ce-card.win')
    await win.locator('[data-a="add-effect"]').selectOption('purge')
    await win.locator('[data-effect="purge"] .ce-deckpick').selectOption(deckId)
    check('a change can name a deck', (await data()).nodes.washington.win.effects.some(e => e.purge && e.deck === deckId), (await data()).nodes.washington.win.effects)
    if (shots) await pg.screenshot({ path: path.join(shots, 'decks-fight-panel.png') })
    await $('.ce-phead [data-a="play-from"]').click()
    check('the test panel shows which deck', /Deck for this fight: Today/.test(await $('.ce-modal').textContent()), await $('.ce-modal').textContent())
    await pg.keyboard.press('Escape')
    const file2 = await download()
    await settings()
    await $(`.ce-pdeck[data-deck="${deckId}"] [data-a="delete-deck"]`).click()
    check('deleting a deck in use asks where its fights should go', /Which deck/.test(await $('.ce-modal').innerText()) && await $('[data-a="deck-instead"]').inputValue() === 'main')
    await $('.ce-modal [data-a="confirm"]').click()
    dd = await data()
    check('and they go to the main deck', dd.decks.length === 0 && dd.nodes.washington.playerDeck === 'main' && dd.nodes.washington.win.effects.every(e => !e.purge || e.deck === 'main'), dd.nodes.washington)
    await $('.ce-toolbar [data-a="undo"]').click()
    dd = await data()
    check('undo brings the deck and its fights back', dd.decks.length === 1 && dd.nodes.washington.playerDeck === deckId)
    await $(`.ce-pdeck[data-deck="${deckId}"] [data-a="delete-deck"]`).click(); await $('.ce-modal [data-a="confirm"]').click()
    await bring({ name: 'decks.json', mimeType: 'application/json', buffer: Buffer.from(file2) })
    dd = await data()
    check('export and import keep the decks', dd.decks[0]?.name === 'Today' && dd.decks[0].cards.includes('intern') && dd.nodes.washington.playerDeck === deckId && bare(await download()) === bare(file2))

    // ---- reset, and the big screen ----
    const asSaved = await download()
    await $('.ce-toolbar [data-a="add-scene"]').click()
    await $('[data-a="reset"]').click(); await $('.ce-modal [data-a="confirm"]').click()
    check('reset returns to the campaign as last saved in its file', await download() === asSaved)
    await pg.setViewportSize({ width: 1920, height: 1080 })
    await select((await ids())[0])
    const fits = await pg.evaluate(() => [...document.querySelectorAll('.ce-top button, .ce-toolbar button, .ce-side .ce-phead button')].every(b => { const r = b.getBoundingClientRect(); return !r.width || (r.right <= innerWidth && r.bottom <= innerHeight) }))
    check('every button is on screen at 1920x1080', fits)
    if (shots) await pg.screenshot({ path: path.join(shots, 'editor-test-1920.png') })
    // ---- rooms ----
    await pg.setViewportSize({ width: 1280, height: 720 })
    await $('.ce-toolbar [data-a="scratch"]').click(); await $('[data-a="confirm"]').click()
    await $('.ce-toolbar [data-a="add-room"]').click()
    const room = 'room:room-1'
    let rd = await data()
    check('"+ Room" adds a room to the map', rd.rooms?.['room-1'] && (await ids()).includes(room) && await box(room).evaluate(e => e.classList.contains('t-room')), await ids())
    await $('.ce-phead input.ce-title').fill('Bedroom')
    await $('[data-path="room"] [data-a="picture"]').click(); await $('.ce-pic[data-src="icons/campaign/jim-attack.webp"]').click()
    check('it has a name and a picture', (await data()).rooms['room-1'].name === 'Bedroom' && (await data()).rooms['room-1'].picture === 'icons/campaign/jim-attack.webp')
    await pg.waitForFunction(() => document.querySelector('.ce-board img')?.naturalWidth > 0)
    const board = async () => { await $('.ce-board').evaluate(e => e.scrollIntoView({ block: 'nearest' })); return $('.ce-board').boundingBox() }
    const on = (b, x, y) => ({ x: b.x + b.width * x, y: b.y + b.height * y })
    const things = async () => (await data()).rooms['room-1'].objects
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.02)
    let b = await board(); await drag(on(b, 0.08, 0.1), on(b, 0.36, 0.45))
    b = await board(); await drag(on(b, 0.55, 0.2), on(b, 0.8, 0.5))
    let o = await things()
    check('two things are drawn on the picture with the mouse', o.length === 2 && near(o[0].box, [0.08, 0.1, 0.28, 0.35]) && near(o[1].box, [0.55, 0.2, 0.25, 0.3]), o.map(x => x.box))
    b = await board(); await drag(on(b, 0.22, 0.27), on(b, 0.22, 0.47))
    o = await things()
    check('a thing is moved by dragging it', near(o[0].box, [0.08, 0.3, 0.28, 0.35]), o[0].box)
    b = await board(); const grip = await center($(`.ce-rect[data-thing="${o[1].id}"] .ce-grip`)); await drag(grip, { x: grip.x + b.width * 0.1, y: grip.y + b.height * 0.1 })
    o = await things()
    check('and resized by its corner', near(o[1].box, [0.55, 0.2, 0.35, 0.4]), o[1].box)
    await $('.ce-toolbar [data-a="undo"]').click()
    check('undo takes the resize back', near((await things())[1].box, [0.55, 0.2, 0.25, 0.3]))
    await $('.ce-toolbar [data-a="redo"]').click()
    check('redo does it again', near((await things())[1].box, [0.55, 0.2, 0.35, 0.4]))
    const [pc, machine] = o.map(x => x.id)
    const card = id => $(`.ce-thing[data-thing="${id}"]`)
    await card(pc).locator('input.ce-label').fill('Computer')
    await card(pc).locator('[data-a="kind"]').selectOption('computer')
    await card(machine).locator('input.ce-label').fill('Machine')
    check('labels show on the picture', (await $(`.ce-rect[data-thing="${machine}"] b`).textContent()) === 'Machine')
    check('a thing can lead to a built-in screen', (await card(pc).locator('[data-goto] option').allTextContents()).includes('Screen: The internet'))
    // one thing leads to a new fight
    await card(machine).locator('[data-goto]').selectOption('\u0000new')
    await $('.ce-modal [data-a="new-fight"]').click()
    o = await things()
    check('a thing is connected to a fight', o[1].to === 'fight-1' && (await data()).nodes['fight-1']?.type === 'fight', o[1])
    // the other to the scene, which unlocks something and leads back into the room
    await card(pc).locator('[data-goto]').selectOption('scene-1')
    await card(pc).locator('[data-a="once"]').check()
    await $('.ce-toolbar [data-a="fit"]').click()
    await connectDrag('scene-1', 'next', room)
    rd = await data()
    check('a box is connected back into the room by dragging', rd.nodes['scene-1'].next.to === room && (await things())[0].to === 'scene-1' && (await things())[0].once, rd.nodes['scene-1'].next)
    await select('scene-1')
    await $('.ce-side [data-a="add-effect"]').selectOption('flag')
    await $('.ce-modal [data-a="name"]').fill('online'); await $('.ce-modal [data-a="confirm"]').click()
    check('a box unlocks something, named once', (await data()).nodes['scene-1'].next.effects.some(e => e.flag === 'online'), (await data()).nodes['scene-1'].next)
    await $('.ce-side [data-style="terminal"]').click()
    await $('.ce-side textarea[data-page="0"]').fill('A test page.')
    await $('.ce-side input[data-speaker="0"]').fill('Test bot')
    rd = await data()
    check('a scene can be shown as a terminal, a page by its own speaker', rd.nodes['scene-1'].style === 'terminal' && rd.nodes['scene-1'].text[0].speaker === 'Test bot', rd.nodes['scene-1'])
    await select(room)
    await card(machine).locator('[data-a="add-cond"]').click()
    await card(machine).locator('[aria-label="What to check"]').selectOption('flag:online')
    o = await things()
    check('a thing can be locked until then', o[1].if?.what === 'flag:online' && o[1].if.value === 1 && await card(machine).locator('[aria-label="Unlocked or not"]').inputValue() === '1', o[1].if)
    await card(machine).locator('[data-a="hide"]').check()
    await $('.ce-toolbar [data-a="undo"]').click()
    check('undo takes back "hide it"', (await things())[1].hide === false)
    check('nothing to warn about the unlock', !(await data()).rooms['room-1'].objects.some(x => !x.to) && !/Nothing unlocks/.test(await $('.ce-side').innerText()))
    // start in the room
    await $('.ce-phead [data-a="set-start"]').click()
    check('the story can start in a room', (await data()).start.node === room)
    check('the map shows the lines of the room', await $(`.ce-edge[data-from="${room}"]`).count() === 2 && await $(`.ce-edge[data-to="${room}"]`).count() === 1)
    await $('.ce-toolbar [data-a="tidy"]').click()
    await $('.ce-phead .ce-x').click()
    await $('.ce-toolbar [data-a="fit"]').click()
    await pg.evaluate(() => { document.querySelector('.ce-toast').hidden = true })
    await shoot('rooms-map')
    await select(room)
    await $('[data-path="room"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
    await shoot('rooms-panel')
    const roomsNow = JSON.stringify((await data()).rooms)
    await pg.reload(); await ready(); await open()
    check('the room is still there after a reload', JSON.stringify((await data()).rooms) === roomsNow && await box(room).count() === 1)
    const file3 = await download()
    await select(room); await $('.ce-phead [data-a="delete"]').click()
    check('deleting the room cuts the lines to it', !(await data()).rooms && (await data()).nodes['scene-1'].next.to === null)
    await $('.ce-toolbar [data-a="undo"]').click()
    check('undo brings it back', JSON.stringify((await data()).rooms) === roomsNow && (await data()).nodes['scene-1'].next.to === room)
    await bring({ name: 'rooms.json', mimeType: 'application/json', buffer: Buffer.from(file3) })
    check('export and import keep the room', JSON.stringify((await data()).rooms) === roomsNow && bare(await download()) === bare(file3))
    await select(room)
    await $('.ce-phead [data-a="play-from"]').click()
    check('the test panel can switch unlocks on', await $('.ce-modal input[data-flag="online"]').count() === 1)
    await $('.ce-modal [data-a="start-test"]').click()
    await $('.cg-roomview').waitFor()
    const thingsOn = () => pg.$$eval('.cg-thing', l => l.map(x => x.querySelector('b').textContent + (x.disabled ? ' (locked)' : '')).join())
    check('play from the room: one thing locked', await thingsOn() === 'Computer,Machine (locked)', await thingsOn())
    await shoot('rooms-play')
    await $('.cg-thing:has-text("Computer")').click(); await $('.cg-scene').waitFor()
    await $('.cg-story .cg-next').click(); await $('.cg-roomview').waitFor()
    check('the computer unlocks the machine and is used up', await thingsOn() === 'Machine', await thingsOn())
    await $('#cg-strip .cg-back').click(); await $('#ce').waitFor()
    check('and back to the editor on the room', await selected() === room, await selected())

    // ---- Jim's computer ----
    await $('.ce-toolbar [data-a="scratch"]').click(); await $('[data-a="confirm"]').click()
    await $('.ce-toolbar [data-a="add-room"]').click()
    await $('.ce-phead input.ce-title').fill('Bedroom')
    const desk = async () => (await data()).desktop
    const panelButton = $('.ce-toolbar [data-a="computer"]')
    await panelButton.click()
    check('the panel offers to turn the computer on', await $('.ce-side [data-a="desk-on"]').count() === 1 && !(await desk()))
    await $('.ce-side [data-a="desk-on"]').click()
    const order = async () => (await desk()).apps.map(a => a.id).join()
    check('turned on: webcam (there is a room), prompt and map', await order() === 'webcam,prompt,map', await order())
    const appCard = id => $(`.ce-app[data-app="${id}"]`)
    await appCard('internet').locator('input[type="checkbox"]').first().check()
    await appCard('chat').locator('input[type="checkbox"]').first().check()
    await appCard('chat').locator('button[aria-label="Move Bot chat up"]').click()
    check('apps are ticked and put in order', await order() === 'webcam,prompt,map,chat,internet', await order())
    await $('.ce-side [data-path="apps"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
    await drag(await center(appCard('chat').locator('.ce-appname + small')), await center(appCard('prompt').locator('.ce-appname + small')))
    check('and dragged', await order() === 'webcam,chat,prompt,map,internet', await order())
    const dragged = await order()
    const addPage = async title => {
      await $('.ce-side [data-a="add-netpage"]').click()
      if (title) await $('.ce-modal [data-a="name"]').fill(title)
      await $('.ce-modal [data-a="confirm"]').click()
    }
    await addPage()
    const pageCard = i => $('.ce-side .ce-card[data-page]').nth(i)
    await pageCard(0).locator('input.ce-wide').first().fill('How to get online')
    await pageCard(0).locator('textarea').fill('Placeholder first paragraph.\n\nPlaceholder second paragraph.')
    await pageCard(0).locator('[data-a="picture"]').click(); await $('.ce-pic[data-src="icons/campaign/jim-votes.webp"]').click()
    await pageCard(0).locator('[data-a="add-effect"]').selectOption('flag')
    await $('.ce-modal [data-a="name"]').fill('online'); await $('.ce-modal [data-a="confirm"]').click()
    let dk = await desk()
    check('a page has a title, a picture, paragraphs and an unlock', dk.pages[0].title === 'How to get online' && dk.pages[0].image === 'icons/campaign/jim-votes.webp' && dk.pages[0].body.length === 2 && dk.pages[0].effects[0].flag === 'online', dk.pages)
    check('purging is not offered on a page', !(await pageCard(0).locator('[data-a="add-effect"] option').allTextContents()).some(t => /Purge/.test(t)))
    await addPage()
    await pageCard(1).locator('input.ce-wide').first().fill('Placeholder second page')
    await pageCard(1).locator('textarea').fill('Placeholder words.')
    await pageCard(1).locator('[data-a="add-cond"]').click()
    await pageCard(1).locator('[aria-label="What to check"]').selectOption('flag:online')
    await pageCard(1).locator('[data-a="picture"]').click(); await $('.ce-modal [data-a="file"]').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: png })
    await pg.waitForFunction(() => !document.querySelector('.ce-modal'), null, { timeout: 30000 })
    check('a second page, with "only if" and an uploaded picture', (await desk()).pages[1].if?.what === 'flag:online' && (await desk()).pages[1].image.startsWith('data:image/'))
    await $('.ce-side [data-a="add-chat"]').click()
    const chatCard = $('.ce-side .ce-card[data-chat]')
    await chatCard.locator('input.ce-wide').fill('Placeholder friend')
    await chatCard.locator('[data-a="chat-to"]').selectOption('\u0000new')
    dk = await desk()
    const chatTo = dk.apps.find(a => a.id === 'chat').chats[0].to
    const withScene = await data()
    check('a conversation with a new chat scene', withScene.nodes[chatTo]?.type === 'scene' && withScene.nodes[chatTo].style === 'chat' && await chatCard.count() === 1, [chatTo, withScene.nodes[chatTo]])
    check('the map marks the scene "chat" and does not say nothing leads to it', await box(chatTo).locator('.ce-flag', { hasText: 'chat' }).count() === 1 && !/Nothing leads to/.test(await $('.ce-side').innerText()) && !await box(chatTo).locator('.ce-bwarn.error').count())
    await chatCard.locator('[data-a="once"]').check()
    await chatCard.getByText('Open', { exact: true }).click()
    await $('.ce-side textarea[data-page="0"]').fill('Placeholder line from a friend.')
    check('what is said is written on the scene', (await data()).nodes[chatTo].text[0] === 'Placeholder line from a friend.')
    // undo, redo
    const full = JSON.stringify(await desk())
    const step = async a => { await $(`.ce-toolbar [data-a="${a}"]`).click() }
    await panelButton.click()
    await step('undo'); await step('undo'); await step('undo')
    check('undo takes back the last steps', JSON.stringify(await desk()) !== full)
    await step('redo'); await step('redo'); await step('redo')
    check('and redo brings them again', JSON.stringify(await desk()) === full && (await data()).nodes[chatTo].text[0] === 'Placeholder line from a friend.')
    await pg.reload(); await ready(); await open()
    check('the computer is still there after a reload', JSON.stringify(await desk()) === full && await order() === dragged)
    const file4 = await download()
    await panelButton.click()
    await $('.ce-side [data-a="desk-off"]').click()
    check('"Turn off" removes it and leaves the scene', !('desktop' in await data()) && !!(await data()).nodes[chatTo])
    await step('undo')
    check('undo turns it back on, with everything', JSON.stringify(await desk()) === full)
    await bring({ name: 'computer.json', mimeType: 'application/json', buffer: Buffer.from(file4) })
    // the imported copy is a file at once, so its uploaded picture is one too
    const nodata = d => JSON.stringify(d).replace(/"(data:image[^"]*|icons\/campaign\/[0-9a-f]{16}\.webp)"/g, '"uploaded"')
    const nowPic = (await desk()).pages[1].image
    check('export and import keep the computer', nodata(await desk()) === nodata(JSON.parse(full)), await desk())
    check('saving a page picture to the game files makes it a file', /^icons\/campaign\/[0-9a-f]{16}\.webp$/.test(nowPic) && fs.existsSync(path.join(tmp, nowPic)), nowPic)
    // pictures for the report: the panel with two pages and a chat, and the map with the chat scene
    await $('.ce-toolbar [data-a="tidy"]').click()
    await panelButton.click()
    await pg.evaluate(() => { document.querySelector('.ce-toast').hidden = true })
    await shoot('desktop-panel')
    check('the toolbar with "Jim\'s computer" stays on two rows at 1280 wide', await $('.ce-toolbar').evaluate(e => e.getBoundingClientRect().height < 100), await $('.ce-toolbar').evaluate(e => e.getBoundingClientRect().height))
    if (shots) for (const [name, at] of [['page1', '.ce-card[data-page] >> nth=0'], ['page2', '.ce-card[data-page] >> nth=1'], ['chats', '[data-path="chats"]']]) { await $('.ce-side ' + at).evaluate(e => e.scrollIntoView({ block: name === 'chats' ? 'end' : 'start' })); await shoot('desktop-panel-' + name) }
    await $('.ce-side .ce-x').click()
    await $('.ce-toolbar [data-a="fit"]').click()
    await pg.evaluate(() => { document.querySelector('.ce-toast').hidden = true })
    await shoot('desktop-map')
    // play from here, starting at the computer
    await select((await ids()).find(x => x.startsWith('room:')))
    await $('.ce-phead [data-a="play-from"]').click()
    await $('.ce-modal [data-a="at-computer"]').check()
    await $('.ce-modal [data-a="start-test"]').click()
    await $('.cgd .kicon[data-app=chat]').waitFor()
    check("the test panel can open Jim's computer", await $('.cgd .kicon:visible').count() === 5, await $('.cgd .kicon:visible').count())
    await pg.keyboard.press('Escape')
    await $('#cg-strip .cg-back').click(); await $('#ce').waitFor()

    // ---- the internet: searches, links, "Try it", copying ----
    {
      if (!await $('.ce-side [data-a="add-netpage"]').count()) await panelButton.click()
      const net = async () => (await desk())
      const titles = async ids => { const d = await net(); return ids.map(id => d.pages.find(p => p.id === id)?.title).join('|') }
      const before = await net()
      await $('.ce-side [data-a="add-search"]').click()
      const card = $('.ce-side .ce-card[data-search]').last()
      const word = card.locator('input[data-f^="desk:word:"]')
      await word.fill('zebra'); await word.press('Enter')
      await word.fill('stripy horse'); await card.locator('[data-a="add-word"]').click()
      check('a search: words are added with Enter or "Add" and shown as chips', await card.locator('.ce-chip').count() === 2 && (await net()).searches.at(-1).words.join() === 'zebra,stripy horse', (await net()).searches)
      await card.locator('[data-a="add-link"]').selectOption(before.pages[0].id)
      await card.locator('[data-a="add-link"]').selectOption('\u0000new')
      check('a new page made from a search is not asked for a second search', await $('.ce-modal [data-a="with-search"]').count() === 0)
      await $('.ce-modal [data-a="name"]').fill('Zebra'); await $('.ce-modal [data-a="name"]').press('Enter')
      let d = await net()
      check('links are added in order, one to a new page', await titles(d.searches.at(-1).results) === 'How to get online|Zebra', d.searches.at(-1))
      await card.locator('button[aria-label^="Move link 2"][aria-label$="up"]').click()
      check('and put in another order', await titles((await net()).searches.at(-1).results) === 'Zebra|How to get online')
      await addPage('Okapi')
      d = await net()
      const okapi = d.pages.at(-1)
      check('a new page comes with a search for its title', okapi.title === 'Okapi' && d.searches.at(-1).words.join() === 'okapi' && d.searches.at(-1).results.join() === okapi.id, d.searches)
      const mine = $(`.ce-side .ce-card[data-page="${okapi.id}"]`)
      await mine.locator(`textarea`).fill('Placeholder about the okapi, which is not a Zebra.')
      await mine.locator('[data-a="add-heading"]').click()
      await pg.keyboard.type('Where it lives')
      await mine.locator('textarea').press('End'); await mine.locator('textarea').press('Enter'); await mine.locator('textarea').press('Enter'); await pg.keyboard.type('Placeholder forest.')
      await mine.locator(`input[aria-label^="Small note"]`).fill('Not to be confused with Zebra.')
      await mine.locator('[data-a="add-link"]').selectOption({ label: 'Zebra' })
      await mine.locator('[data-a="add-fact"]').click()
      await mine.locator('input[aria-label^="Name of fact 1"]').fill('Legs'); await mine.locator('input[aria-label^="Value of fact 1"]').fill('4')
      d = await net()
      const made = d.pages.at(-1), zebra = d.pages.find(p => p.title === 'Zebra')
      check('a page has a heading, a note, links and facts', made.body.join('/') === 'Placeholder about the okapi, which is not a Zebra./# Where it lives/Placeholder forest.' && made.note === 'Not to be confused with Zebra.' && made.links.join() === zebra.id && made.facts[0].name === 'Legs' && made.facts[0].value === '4', made)
      check('each page says how it can be reached', /Found by: zebra; linked from: Okapi/.test(await $(`.ce-side .ce-card[data-page="${zebra.id}"] .ce-reach`).textContent()) && /Found by: okapi/.test(await mine.locator('.ce-reach').textContent()), await $('.ce-side .ce-reach').allTextContents())
      await addPage()
      await $('.ce-side .ce-card[data-page]').last().locator('input.ce-wide').first().fill('Lost page')
      await panelButton.click(); await panelButton.click()
      check('and which the player cannot find', /can't find this page/.test(await $('.ce-side .ce-card[data-page]').last().locator('.ce-reach').textContent()), await $('.ce-side .ce-reach').allTextContents())
      await $('.ce-side .ce-card[data-page]').last().locator('[data-a="remove-netpage"]').click()
      await $('.ce-side [data-sec="website"]').click()
      await $('.ce-side input[aria-label="Website name"]').fill('Testpedia')
      check('the website has a name of its own', (await net()).site.name === 'Testpedia' && (await net()).site.tagline === 'The encyclopedia any bot can edit', (await net()).site)
      await $('.ce-side [data-a="try-net"]').click()
      await $('.ce-try .cgn-start input').waitFor()
      await $('.ce-try .cgn-start input').fill('stripy horse'); await $('.ce-try .cgn-start input').press('Enter')
      check('"Try it" searches the internet on its own', (await $('.ce-try .cgn-hit').allTextContents()).join('|') === 'Zebra|How to get online' && await $('.ce-try .cgn-head b').textContent() === 'Testpedia', await $('.ce-try .cgn-hit').allTextContents())
      await $('.ce-try .cgn-hit').first().click()
      check('and opens what it finds', await $('.ce-try .cgn-article h1').textContent() === 'Zebra')
      await shoot('internet-try')
      await pg.keyboard.press('Escape')
      const mineNow = await net()
      await $('.ce-side [data-a="copy-pages"]').click()
      await $('.ce-modal [data-campaign="jims-story"]').click()
      d = await net()
      const jimNet = d.pages.filter(p => ['CPAC', 'CPAP machine', 'Sleep apnea'].includes(p.title))
      const cpac = d.searches.find(x => x.words.includes('cpac'))
      check('pages are copied from another campaign, with searches, links and pictures, and nothing here changes', d.pages.length === mineNow.pages.length + 7 && d.searches.length === mineNow.searches.length + 6 && JSON.stringify(d.pages.slice(0, mineNow.pages.length)) === JSON.stringify(mineNow.pages) && jimNet.find(p => p.title === 'CPAP machine').image === 'icons/campaign/cpap-machine.svg'
        && await titles(cpac.results) === 'CPAC|CPAP machine' && await titles(jimNet.find(p => p.title === 'CPAC').links) === 'CPAP machine', d.searches)
      await $('.ce-side [data-a="copy-pages"]').click(); await $('.ce-modal [data-campaign="jims-story"]').click()
      check('copying again adds nothing twice', (await net()).pages.length === d.pages.length && (await net()).searches.length === d.searches.length)
      const all = JSON.stringify(await net())
      await step('undo')
      check('undo takes the copy back', (await net()).pages.length === mineNow.pages.length)
      await step('redo')
      check('and redo brings it again', JSON.stringify(await net()) === all)
      await pg.reload(); await ready(); await open()
      check('searches and pages are kept over a reload', JSON.stringify(await net()) === all)
      const file5 = await download()
      await bring({ name: 'net.json', mimeType: 'application/json', buffer: Buffer.from(file5) })
      const nodata = x => JSON.stringify(x).replace(/"(data:image[^"]*|icons\/campaign\/[0-9a-f]{16}\.webp)"/g, '"uploaded"')
      check('and by export and import', nodata(await net()) === nodata(JSON.parse(all)), await net())
      if (!await $('.ce-side [data-a="add-netpage"]').count()) await panelButton.click()
      await pg.evaluate(() => { document.querySelector('.ce-toast').hidden = true })
      await $('.ce-side [data-path="searches"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
      await shoot('internet-searches')
      await $('.ce-side .ce-card[data-page="page-cpap"]').evaluate(e => e.scrollIntoView({ block: 'start' }))
      await shoot('internet-pages')
    }

    check('no page errors', !errors.length, errors.slice(0, 5))
  } catch (e) {
    check('the test ran to the end', false, String(e.stack || e).slice(0, 1500))
    if (shots) await pg.screenshot({ path: path.join(shots, 'editor-test-failed.png') }).catch(() => {})
    if (errors.length) console.log(errors.slice(0, 5))
  }
  await browser.close()
  await server.close()
  // links first, so nothing is ever removed through them
  for (const l of ['cards', 'audio', path.join('ui', 'node_modules')]) try { fs.unlinkSync(path.join(tmp, l)) } catch (e) { /* gone */ }
  process.chdir(os.tmpdir())
  try { fs.rmSync(tmp, { recursive: true, force: true }) } catch (e) { /* left in the temp folder */ }
  console.log(`campaign-editor: ${pass} ok, fail ${fail}`)
  process.exit(fail ? 1 : 0)
})()
