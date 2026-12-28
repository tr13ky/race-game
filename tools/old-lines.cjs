#!/usr/bin/env node
// Before shipping new campaign lines: remember the ones that were out until now, so saves and editor copies that still
// hold them word for word get the new text (upgradeLines in src/campaign/data.js).
//   node tools/old-lines.cjs [commit ...]     (default HEAD: the last committed rounds.json)
// Appends one set per commit to src/campaign/old-lines.json. A commit already listed is replaced.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process')
const UI = path.resolve(__dirname, '..'), FILE = path.join(UI, 'src', 'campaign', 'old-lines.json')
const git = (...a) => execFileSync('git', ['-C', UI, ...a], { encoding: 'utf8', maxBuffer: 1 << 24 })

let sets = []
try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (Array.isArray(j)) sets = j } catch (e) { /* none yet */ }
for (const ref of process.argv.length > 2 ? process.argv.slice(2) : ['HEAD']) {
  const from = git('rev-parse', '--short=7', ref).trim()
  const data = JSON.parse(git('show', `${from}:src/campaign/rounds.json`))
  const rounds = {}
  for (const r of data.rounds) rounds[r.id] = Object.fromEntries(Object.entries(r.lines).filter(([, t]) => t))
  sets = sets.filter(s => s.from !== from)
  sets.push({ from, opening: data.story?.opening || [], rounds })
  console.log(`${from}: ${data.story?.opening.length || 0} opening pages, ${Object.values(rounds).reduce((n, r) => n + Object.keys(r).length, 0)} lines`)
}
fs.writeFileSync(FILE, JSON.stringify(sets, null, 1) + '\n')
