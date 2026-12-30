// The opening film, over the campaign screen: when a new campaign starts and from "Replay the opening". It is fetched only
// when it plays. It follows the game's sound settings, holds the music meanwhile, and never stands in the way: Skip, Esc
// and Enter end it, and a file that will not load or stops for four seconds is passed over.
const SRC = 'film/opening.mp4'
const STALL = 4000, FADE = 300
const OFF = 'race.campaign.nofilm'   // set to 1 by tests: no film at all

const game = name => { try { return (0, eval)(name) } catch (e) { return null } }
export function filmOff() { try { return localStorage.getItem(OFF) === '1' } catch (e) { return false } }
// whether a new campaign shows it by itself (Replay always does)
export const filmWanted = () => !filmOff()
// with reduced motion there is no crossfade: the film cuts to what is under it
const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Returns { done, skip, fade, stop }. done resolves with 'ended', 'skipped' or 'failed'; the last frame then stays up until
// fade() (a 300 ms crossfade to what is under it, or a cut with reduced motion; returns the ms it takes) or stop(). Call it from the player's click, so it may have sound.
export function playFilm(parent) {
  const root = document.createElement('div'); root.className = 'cg-film'
  root.setAttribute('role', 'group'); root.setAttribute('aria-label', 'The opening')
  const video = document.createElement('video'); video.playsInline = true; video.preload = 'auto'; video.disableRemotePlayback = true
  video.setAttribute('playsinline', ''); video.src = SRC
  const skipper = document.createElement('button'); skipper.type = 'button'; skipper.className = 'cg-filmskip'; skipper.textContent = 'Skip'
  root.append(video, skipper); parent.append(root)

  const pref = game('PREF') || {}
  const volume = pref.sfx === false ? 0 : Math.min(1, Math.max(0, (pref.vol ?? 40) / 100))
  video.volume = volume; video.muted = !volume

  let held = null, over = false, timer = 0, at = 0, moved = performance.now(), end
  const done = new Promise(r => { end = r })
  // the music waits, whenever it is (it may start on this very click)
  const hold = () => { const b = game('BGM'); if (b && !b.paused) { b.pause(); held = b } }
  const release = () => { if (held && game('PREF')?.bgm !== false) held.play().catch(() => {}); held = null }
  function finish(how) {
    if (over) return
    over = true; clearInterval(timer); video.pause(); skipper.hidden = true
    release()
    end(how)
  }
  const play = () => video.play().catch(e => {
    if (over) return
    // the browser refuses sound: play it silent
    if (e?.name === 'NotAllowedError' && !video.muted) { video.muted = true; play() } else finish('failed')
  })
  video.addEventListener('ended', () => finish('ended'))
  video.addEventListener('error', () => finish('failed'))
  video.addEventListener('playing', hold)
  skipper.addEventListener('click', () => finish('skipped'))
  timer = setInterval(() => {
    const now = performance.now()
    hold()
    if (document.hidden || video.currentTime !== at) { at = video.currentTime; moved = now }
    else if (now - moved > STALL) finish('failed')
    else if (video.paused && video.readyState > 2) play()   // a hidden tab paused it
  }, 250)
  hold(); play()
  skipper.focus({ preventScroll: true })

  return {
    done,
    skip: () => finish('skipped'),
    fade() {
      if (still()) { root.remove(); return 0 }
      root.classList.add('out')
      setTimeout(() => root.remove(), FADE)
      return FADE
    },
    stop() { finish('stopped'); root.remove() },
  }
}
