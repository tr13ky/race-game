/* Modular Voice Lines Player & Soundboard for RACE.
   Requires data/voice-lines.js (VOICE_LINES, SPECIAL_VOICE_LINES). */
(function () {
  let VOICE_TIMER = null;
  let VOICE_AUDIO = null;
  let BGM_AUDIO = null;
  const BGM_TRACKS = [
    { file: 'audio/bgm/race-theme.wav', name: 'Campaign Chill (CC0)' },
    { file: 'audio/bgm/boom-bap-capitol.wav', name: 'Boom-Bap Capitol (Rap Beat, CC0)' },
    { file: 'audio/bgm/trap-campaign.wav', name: 'Trap Campaign (Rap Beat, CC0)' },
    { file: 'audio/bgm/lofi-filibuster.wav', name: 'Lo-Fi Filibuster (Jazz-Rap, CC0)' },
    { file: 'audio/bgm/mozart-eine-kleine.wav', name: 'Mozart: Eine kleine Nachtmusik (PD)' },
    { file: 'audio/bgm/stars-and-stripes.wav', name: 'Sousa: Stars & Stripes Forever (PD)' },
    { file: 'audio/bgm/yankee-doodle-battle.wav', name: 'American Heritage Medley (PD)' },
    { file: 'audio/bgm/country-heartland.wav', name: 'Country Heartland (CC0)' },
    { file: 'audio/bgm/pop-primaries.wav', name: 'Pop Primaries (CC0)' },
    { file: 'audio/bgm/rock-overthrow.wav', name: 'Rock: Overthrow Riff (CC0)' },
    { file: 'audio/bgm/synthwave-election.wav', name: 'Synthwave: Midnight Tally (CC0)' },
    { file: 'audio/bgm/jazz-smoke-room.wav', name: 'Jazz: Backroom Swing (CC0)' },
    { file: 'audio/bgm/joplin-entertainer.wav', name: 'Joplin: The Entertainer (PD)' },
    { file: 'audio/bgm/beethoven-ode-to-joy.wav', name: 'Beethoven: Ode to Joy (PD)' }
  ];
  let BGM_IDX = Math.max(0, parseInt(localStorage.getItem('race_bgm_idx') || '0', 10)) % BGM_TRACKS.length;
  let BGM_LOOPS = 0;

  function voiceAutoOn() {
    return localStorage.getItem('race_voice_auto') !== '0';
  }

  function bgmOn() {
    return localStorage.getItem('race_bgm_on') !== '0';
  }

  function playBgmTrack(idx) {
    BGM_IDX = ((idx % BGM_TRACKS.length) + BGM_TRACKS.length) % BGM_TRACKS.length;
    localStorage.setItem('race_bgm_idx', String(BGM_IDX));
    BGM_LOOPS = 0;
    if (!BGM_AUDIO) {
      BGM_AUDIO = new Audio();
      BGM_AUDIO.volume = 0.06; // very quiet background music
      BGM_AUDIO.addEventListener('ended', () => {
        if (!bgmOn()) return;
        BGM_LOOPS++;
        if (BGM_LOOPS >= 2) {
          playBgmTrack(BGM_IDX + 1);
        } else {
          BGM_AUDIO.currentTime = 0;
          BGM_AUDIO.play().catch(() => {});
        }
      });
    }
    BGM_AUDIO.src = BGM_TRACKS[BGM_IDX].file;
    if (bgmOn()) BGM_AUDIO.play().catch(() => {});
    const lbl = document.getElementById('vBgmTrack');
    if (lbl) lbl.value = String(BGM_IDX);
  }

  function startBgm() {
    if (!bgmOn()) return;
    if (!BGM_AUDIO || !BGM_AUDIO.src) {
      playBgmTrack(BGM_IDX);
    } else if (BGM_AUDIO.paused) {
      BGM_AUDIO.play().catch(() => {});
    }
  }

  function stopBgm() {
    if (BGM_AUDIO) {
      BGM_AUDIO.pause();
    }
  }

  document.addEventListener('pointerdown', startBgm, { passive: true });

  function showVoiceToast(label, quote, speaker) {
    const t = document.getElementById('voiceToast');
    if (!t) return;
    t.innerHTML = `<b style="color:var(--gold)">${esc(label)}</b>${speaker ? ` · <span>${esc(speaker)}</span>` : ''}<div style="margin-top:2px">"${esc(quote)}"</div>`;
    t.hidden = false;
    clearTimeout(VOICE_TIMER);
    VOICE_TIMER = setTimeout(() => { t.hidden = true; }, 5500);
  }

  function stopVoiceLine() {
    if (VOICE_AUDIO) {
      VOICE_AUDIO.pause();
      VOICE_AUDIO.currentTime = 0;
      VOICE_AUDIO = null;
    }
    const t = document.getElementById('voiceToast');
    if (t) t.hidden = true;
  }

  function speakVoiceLine(quote, speaker, label, audioPath) {
    if (!audioPath) return;
    if (label) showVoiceToast(label, quote, speaker);
    if (VOICE_AUDIO) {
      VOICE_AUDIO.pause();
      VOICE_AUDIO = null;
    }
    const a = new Audio(audioPath);
    VOICE_AUDIO = a;
    a.play().catch(() => {});
    clearTimeout(VOICE_TIMER);
    VOICE_TIMER = setTimeout(() => { stopVoiceLine(); }, 5000);
  }

  function playCardSfx(name) {
    if (!voiceAutoOn() || typeof CARD_SFX === 'undefined' || typeof G === 'undefined' || !G) return false;
    const sfx = CARD_SFX[name];
    if (!sfx || !sfx.audio) return false;
    const a = new Audio(sfx.audio);
    a.volume = 0.65;
    a.play().catch(() => {});
    return true;
  }

  function playCardVoice(name, ownerIdx) {
    playCardSfx(name);
    if (!voiceAutoOn() || typeof VOICE_LINES === 'undefined' || typeof G === 'undefined' || !G) return;
    if (G.bubble && G.bubble.until > Date.now()) return;
    if (G.voiceRound != null && G.round - G.voiceRound < 2) return;
    if (!G.voiceShownCards) G.voiceShownCards = new Set();
    const ckey = (ownerIdx != null ? ownerIdx : 'x') + ':' + name;
    if (G.voiceShownCards.has(ckey)) return;
    if (Math.random() >= 0.08) return;
    const owner = ownerIdx != null ? G.players[ownerIdx] : null;
    const quips = owner && typeof AVATAR_QUIPS !== 'undefined' && AVATAR_QUIPS[owner.avatar];
    const list = VOICE_LINES[name];
    if (!G.voiceUsed) G.voiceUsed = new Set();
    const avail = list ? list.filter(x => x.audio && !G.voiceUsed.has(x.audio)) : [];
    G.voiceShownCards.add(ckey);
    G.voiceRound = G.round;
    // Prefer an avatar-matched quip / bubble anchored top-left of that player's avatar
    if (avail.length && (!quips || Math.random() < 0.5)) {
      const pick = avail[Math.floor(Math.random() * avail.length)];
      G.voiceUsed.add(pick.audio);
      if (VOICE_AUDIO) { VOICE_AUDIO.pause(); VOICE_AUDIO.currentTime = 0; }
      VOICE_AUDIO = new Audio(pick.audio);
      VOICE_AUDIO.play().catch(() => {});
      if (owner && typeof showAvatarBubble === 'function') {
        const shortQ = pick.quote.length > 72 ? pick.quote.slice(0, 69) + '…' : pick.quote;
        showAvatarBubble(owner.idx, shortQ);
      }
    } else if (owner && quips && quips.length && typeof showAvatarBubble === 'function') {
      showAvatarBubble(owner.idx, quips[Math.floor(Math.random() * quips.length)]);
    }
  }

  function renderVoiceList() {
    const q = (document.getElementById('vSearch')?.value || '').trim().toLowerCase();
    const body = document.getElementById('vBody');
    if (!body) return;
    const specLabels = {
      voteForMeOrAintBlack: "If You Don't Vote For Me, You Ain't Black",
      weOwnTheFinishLine: 'We Own the Finish Line',
      trumpWinning: 'Trump Winning Lines',
      bothSidesAreEvil: 'Voters Saying Both Sides Are Evil'
    };
    const mkItem = (entry, label, kind, key, idx) =>
      `<div class="vitem"><div><b>${esc(entry.speaker)}</b> <span class="muted">(${esc(entry.source)})</span><div>"${esc(entry.quote)}"</div></div><button data-vplay="${kind}" data-vkey="${esc(key)}" data-vidx="${idx}" data-vlabel="${esc(label)}">Play</button></div>`;

    let html = '<h4 style="margin:6px 0 4px;color:var(--gold)">Requested Theme Cues</h4>';
    for (const [k, list] of Object.entries(typeof SPECIAL_VOICE_LINES !== 'undefined' ? SPECIAL_VOICE_LINES : {})) {
      const title = specLabels[k] || k;
      const hits = list.map((x, i) => [x, i]).filter(([x]) => !q || title.toLowerCase().includes(q) || x.quote.toLowerCase().includes(q) || x.speaker.toLowerCase().includes(q));
      if (hits.length) html += `<div class="vrow"><b>${esc(title)}</b>${hits.map(([x, i]) => mkItem(x, title, 'special', k, i)).join('')}</div>`;
    }

    html += '<h4 style="margin:12px 0 4px;color:var(--gold)">Card Sound Effects (CC0)</h4>';
    for (const [card, sfx] of Object.entries(typeof CARD_SFX !== 'undefined' ? CARD_SFX : {}).sort((a, b) => a[0].localeCompare(b[0]))) {
      if (!q || card.toLowerCase().includes(q) || sfx.desc.toLowerCase().includes(q)) {
        html += `<div class="vrow"><b>${esc(card)}</b><div class="vitem"><div><b>SFX</b> <span class="muted">(${esc(sfx.desc)})</span></div><button data-vsfx="${esc(card)}">Play</button></div></div>`;
      }
    }

    html += '<h4 style="margin:12px 0 4px;color:var(--gold)">Card Voice Lines</h4>';
    for (const [card, list] of Object.entries(typeof VOICE_LINES !== 'undefined' ? VOICE_LINES : {}).sort((a, b) => a[0].localeCompare(b[0]))) {
      const hits = list.map((x, i) => [x, i]).filter(([x]) => !q || card.toLowerCase().includes(q) || x.quote.toLowerCase().includes(q) || x.speaker.toLowerCase().includes(q));
      if (hits.length) html += `<div class="vrow"><b>${esc(card)}</b>${hits.map(([x, i]) => mkItem(x, card, 'card', card, i)).join('')}</div>`;
    }

    body.innerHTML = html;
    body.onclick = e => {
      const sb = e.target.closest('button[data-vsfx]');
      if (sb && typeof CARD_SFX !== 'undefined' && CARD_SFX[sb.dataset.vsfx]) {
        const a = new Audio(CARD_SFX[sb.dataset.vsfx].audio);
        a.volume = 0.65;
        a.play().catch(() => {});
        return;
      }
      const b = e.target.closest('button[data-vplay]');
      if (!b) return;
      const src = b.dataset.vplay === 'special' ? SPECIAL_VOICE_LINES : VOICE_LINES;
      const entry = src?.[b.dataset.vkey]?.[+b.dataset.vidx];
      if (entry) speakVoiceLine(entry.quote, entry.speaker, b.dataset.vlabel, entry.audio);
    };
  }

  function openVoices() {
    const m = document.getElementById('modal');
    if (!m) return;
    m.className = 'center';
    m.hidden = false;
    m.innerHTML = `<div class="box" style="width:min(820px,95vw)">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
        <h3 style="margin:0;flex:1">Voice Lines Soundboard</h3>
        <button id="vStopBtn">Stop audio</button>
        <button class="primary" id="vCloseBtn">Close</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
        <input id="vSearch" type="text" placeholder="Search card, speaker, or quote..." style="flex:1;min-width:200px;background:#14111a;color:var(--text);border:1px solid var(--line);border-radius:6px;padding:6px 8px">
        <label class="ck"><input id="vAuto" type="checkbox" ${voiceAutoOn() ? 'checked' : ''}> Speak on reveal (10% / round)</label>
        <label class="ck"><input id="vBgm" type="checkbox" ${bgmOn() ? 'checked' : ''}> Quiet music</label>
        <select id="vBgmTrack" style="background:#14111a;color:var(--text);border:1px solid var(--line);border-radius:6px;padding:4px 6px">${BGM_TRACKS.map((t, i) => `<option value="${i}" ${i === BGM_IDX ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        <button id="vBgmNext">Next track</button>
      </div>
      <div id="vBody"></div>
    </div>`;
    document.getElementById('vStopBtn').onclick = stopVoiceLine;
    document.getElementById('vCloseBtn').onclick = () => {
      stopVoiceLine();
      m.hidden = true;
      m.innerHTML = '';
    };
    document.getElementById('vAuto').onchange = e => localStorage.setItem('race_voice_auto', e.target.checked ? '1' : '0');
    document.getElementById('vBgm').onchange = e => {
      localStorage.setItem('race_bgm_on', e.target.checked ? '1' : '0');
      if (e.target.checked) startBgm(); else stopBgm();
    };
    document.getElementById('vBgmTrack').onchange = e => playBgmTrack(+e.target.value);
    document.getElementById('vBgmNext').onclick = () => playBgmTrack(BGM_IDX + 1);
    document.getElementById('vSearch').oninput = renderVoiceList;
    renderVoiceList();
  }

  window.stopVoiceLine = stopVoiceLine;
  window.speakVoiceLine = speakVoiceLine;
  window.playCardVoice = playCardVoice;
  window.openVoices = openVoices;
})();
