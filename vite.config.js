import { defineConfig } from 'vite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')          // the game repo (read-only)
const STATIC_DIRS = ['cards', 'icons', 'audio'] // served at the site root so legacy relative paths work
const MIME = { '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css' }

const readIndex = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')

// Everything below is derived from ../index.html at request time, so the original game never drifts from this UI.
function legacyParts() {
  const html = readIndex()
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n')
  const inline = html.match(/<script>([\s\S]*?)<\/script>/)
  const core = inline ? inline[1] : ''
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)].map(m => m[1])
  const body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/) || [0, ''])[1]
  const markup = body.replace(/<script[\s\S]*?<\/script>/g, '')
  return { styles, core, scripts, markup }
}

function legacyFile(url) {
  const p = legacyParts()
  switch (url) {
    case 'core.js': return [p.core, 'text/javascript']
    case 'markup.html': return [p.markup, 'text/html']
    case 'style.css': return [p.styles, 'text/css']
    case 'manifest.json': return [JSON.stringify({ scripts: p.scripts }), 'application/json']
    case 'bridge.js': return [fs.readFileSync(path.join(HERE, 'src', 'bridge.js'), 'utf8'), 'text/javascript']
  }
  // external classic scripts, only those listed in index.html
  if (p.scripts.includes(url)) return [fs.readFileSync(path.join(ROOT, url), 'utf8'), 'text/javascript']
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
      const p = legacyParts()
      for (const n of ['core.js', 'markup.html', 'style.css', 'manifest.json', 'bridge.js']) fs.writeFileSync(path.join(ld, n), legacyFile(n)[0])
      for (const s of p.scripts) { fs.mkdirSync(path.dirname(path.join(ld, s)), { recursive: true }); fs.copyFileSync(path.join(ROOT, s), path.join(ld, s)) }
      for (const d of STATIC_DIRS) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(outDir, d), { recursive: true })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [legacyPlugin()],
  server: { fs: { allow: ['..'] }, host: '127.0.0.1' },
  build: { chunkSizeWarningLimit: 1500 },
})
