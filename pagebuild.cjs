// Shared page builder for the test and rl harnesses (replaces the old index.html).
// Builds the same document the old page was: legacy.css + legacy markup (from ui/src), then core.js, then the
// game scripts in core-manifest.json order. Nothing here is drawn; render() in core.js only refreshes prompts/drawers.
//   buildHtml(repo, {base})  -> html string. {base:true} adds <base href=repo/> so scripts/images resolve from the repo
//                              (use it for a page written into a temp dir); without it paths are relative to the page.
//   pageUrl(repo)            -> file:// URL of a generated page in the OS temp dir (one per process), for rl harnesses.
const fs = require('fs'), path = require('path'), os = require('os'), url = require('url');
const HERE = __dirname;
function buildHtml(repo, opts) {
  opts = opts || {};
  const man = JSON.parse(fs.readFileSync(path.join(HERE, 'core-manifest.json'), 'utf8'));
  const css = fs.readFileSync(path.join(HERE, 'ui', 'src', 'legacy.css'), 'utf8');
  const markup = fs.readFileSync(path.join(HERE, 'ui', 'src', 'legacy-markup.html'), 'utf8');
  const base = opts.base ? '<base href="' + url.pathToFileURL(path.resolve(repo)).href.replace(/\/?$/, '/') + '">' : '';
  const tags = [man.core].concat(man.scripts).map(s => '<script src="' + s + '"></script>').join('\n');
  return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8">' + base + '<title>RACE harness</title><style>\n' + css + '\n</style></head>\n<body>\n' + markup + '\n' + tags + '\n</body></html>\n';
}
let cached = {};
function pageUrl(repo) {
  const key = path.resolve(repo);
  if (!cached[key]) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'racepage-'));
    const f = path.join(d, 'race-prototype.html');
    fs.writeFileSync(f, buildHtml(key, { base: true }));
    cached[key] = url.pathToFileURL(f).href;
  }
  return cached[key];
}
module.exports = { buildHtml, pageUrl };
if (require.main === module) { // node pagebuild.cjs <repo> <out.html> [--base]
  const a = process.argv.slice(2);
  fs.writeFileSync(a[1], buildHtml(a[0], { base: a.includes('--base') }));
}
