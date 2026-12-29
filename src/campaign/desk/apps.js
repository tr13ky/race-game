// The one place that reads data.desktop (added by the data side): which of the internet and bot chat icons the desktop
// has now, and the internet's pages. { apps:[{id:'internet'|'chat', if}] } and pages [{id,title,image,body,if,effects}].
// A campaign without it has neither icon.
import { cond } from '../story.js'

export function desktopApps(data, state) {
  const d = data?.desktop
  if (!Array.isArray(d?.apps)) return { internet: false, chat: false, pages: [] }
  const on = id => d.apps.some(a => a?.id === id && cond(state, a.if))
  const pages = [d.internet, d.pages, d.internet?.pages, data.internet].find(Array.isArray) || []
  return { internet: on('internet'), chat: on('chat'), pages: pages.filter(p => p && cond(state, p.if)) }
}
