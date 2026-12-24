// Startup must survive dropped downloads. node tests/load-retry.cjs <vite build folder>
const http = require('http'), fs = require('fs'), path = require('path'); const { chromium } = require('../cardtests/pw.cjs')
const dir = path.resolve(process.argv[2] || 'ui/dist'), T = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml' }
let bad = 0; const n = {}
http.createServer((q, r) => { const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
  if (!fs.existsSync(f)) { r.statusCode = 404; return r.end() } r.setHeader('Content-Type', T[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r) }).listen(0, '127.0.0.1', async function () {
  const base = `http://127.0.0.1:${this.address().port}/?join=ABCDE`, b = await chromium.launch()
  const run = async (name, d, want) => { for (const k in n) delete n[k]
    const c = await b.newContext(), p = await c.newPage(), t = Date.now()
    // fail inside the browser: Chrome silently repeats a request whose socket was cut, which would hide the fault
    await p.route(/\.js(\?|$)|manifest\.json/, r => { const u = new URL(r.request().url()).pathname; n[u] = (n[u] || 0) + 1; return d(u, n[u]) ? r.abort('connectionreset') : r.continue() })
    await p.goto(base).catch(() => {})
    const ok = await p.waitForFunction(w => w === 'ready' ? window.__ready && /join/i.test(document.querySelector('#ui-setup').innerText) : /reload/i.test(document.body.innerText) && !/ at .*:\d+/.test(document.body.innerText), want, { timeout: 25000 }).then(() => true, () => false)
    if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, ((Date.now() - t) / 1000).toFixed(1) + 's', ok ? '' : (await p.evaluate(() => document.body.innerText)).slice(0, 300))
    if (process.argv[3] && want !== 'ready') await p.screenshot({ path: path.join(process.argv[3], name.replace(/\W+/g, '-') + '.png') }); await c.close() }
  const js = /\/legacy\/.+/
  await run('nothing dropped', () => false, 'ready')
  await run('rl.js dropped once', (p, i) => p === '/legacy/rl.js' && i === 1, 'ready')
  await run('every game file dropped once', (p, i) => js.test(p) && i === 1, 'ready')
  await run('rl.js dropped 4 times', (p, i) => p === '/legacy/rl.js' && i < 5, 'ready')
  await run('main script dropped once', (p, i) => /assets\/index-.*js$/.test(p) && i === 1, 'ready')
  await run('rl.js never arrives', p => p === '/legacy/rl.js', 'message')
  await run('main script never arrives', p => /assets\/index-.*js$/.test(p), 'message')
  await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0) })
