"use strict";
/* ============================================================
   24x24 PIXEL-ART AVATARS WITH CRUDE MULTI-STATE ANIMATIONS
   States: idle, acting, winning, hurt
   ============================================================ */
const AVATAR_LIST = [
  { id: 'obama',    name: 'Commander',  role: 'Champion / Smooth' },
  { id: 'trump',    name: 'Mogul',      role: 'Combover Boss' },
  { id: 'biden',    name: 'Aviator',    role: 'Shades & Suit' },
  { id: 'bernie',   name: 'Mittens',    role: 'Fiery Senator' },
  { id: 'techbro',  name: 'Tech Bro',   role: 'AR Visor' },
  { id: 'tinfoil',  name: 'Truther',    role: 'Tinfoil Hat' },
  { id: 'bot',      name: 'Deep Bot',   role: 'Cyber Agent' },
  { id: 'rebel',    name: 'Rebel',      role: 'Street Beanie' },
  { id: 'lincoln',  name: 'Honest Abe', role: 'Stovepipe Hat' }
];

const AVATAR_PALETTE = {
  '.': null,
  'k': '#110d16', // outline black
  'w': '#f4f1fa', // white / highlight
  's': '#f0c49a', // light skin
  'd': '#d49a6a', // mid skin shadow
  'm': '#8d5534', // brown skin
  'n': '#6b3e24', // dark brown skin shadow
  'o': '#f09c5a', // spray-tan orange skin
  'h': '#e5e7eb', // silver/white hair
  'g': '#9ca3af', // gray hair/metal
  'y': '#f5c542', // blonde/gold hair
  'b': '#2b2433', // dark hair/suit
  'u': '#1e3a8a', // navy suit
  'l': '#3b82f6', // bright blue
  'r': '#dc2626', // red tie / beanie
  'p': '#7c3aed', // purple hoodie
  'c': '#22d3ee', // cyan visor / glow
  'e': '#34d399', // green accent
  't': '#cbd5e1', // tinfoil light
  'z': '#64748b'  // tinfoil dark
};

// 24x24 base pixel maps (top 18 rows head/face, bottom 6 rows shoulders/collar)
const AVATAR_GRIDS = {
  lincoln: [
    '......kkkkkkkkkkkk......',
    '......kbbbbbbbbbbk......',
    '......kbbbbbbbbbbk......',
    '......kbbbbbbbbbbk......',
    '....kkkkkkkkkkkkkkkk....',
    '.....kbbssssssssbbk.....',
    '.....kbssssssssssbk.....',
    '.....ksskkssssskksk.....',
    '.....ksswkssssskwsk.....',
    '.....ksssssddssssssk....',
    '.....kbsssssdsssssbk....',
    '.....kbbsskkkkssbbbk....',
    '.....kbbbbbbbbbbbbbk....',
    '......kbbbbbbbbbbbk.....',
    '.......kbbbbbbbbbk......',
    '........kkkkkkkkk.......',
    '.....kkbbbwwwwbbbkk.....',
    '....kbbbbbwkkwbbbbbk....',
    '...kbbbbbbwkkwbbbbbbk...',
    '..kbbbbbbbwwwwbbbbbbbk..',
    '..kbbbbbbbbbbbbbbbbbbk..',
    '..kbbbbbbbbbbbbbbbbbbk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  obama: [
    '........................',
    '........kkkkkkkk........',
    '.......kbbbbbbbbk.......',
    '......kbbbbbbbbbbk......',
    '.....kbbbbbbbbbbbbk.....',
    '.....kbmmmmmmmmmmbk.....',
    '.....kmmmmmmmmmmmmk.....',
    '....ksmmmkmmmmkmmmms....',
    '....ksmmwkmmmmkwmmms....',
    '....ksmmmmmmmmmmmmms....',
    '.....kmmmmmnnmmmmmk.....',
    '.....kmmmmmmmmmmmmk.....',
    '.....kmmmkkkkkkmmmk.....',
    '......kmmmmmmmmmmk......',
    '.......kmmnnnnmmk.......',
    '........kkkkkkkk........',
    '.....kkbuuwwwwuubkk.....',
    '....kbuuuuwrrwuuuuuk....',
    '...kbuuuuuwrrwuuuuuuk...',
    '..kbuuuuuuwwwwuuuuuuuk..',
    '..kbuuuuuuuuuuuuuuuuuk..',
    '..kbuuuuuuuuuuuuuuuuuk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  trump: [
    '........................',
    '.......kkkkkkkkkk.......',
    '.....kkyyyyyyyyyyyk.....',
    '....kyyyyyyyyyyyyyyk....',
    '...kyyyyyyyyyykkkkyyk...',
    '....kkyyoooooooookkk....',
    '.....kooooooooooook.....',
    '....ksookkoooookkoos....',
    '....ksoowkoooookwoos....',
    '....koooooooooooooook...',
    '.....koooooddooooook....',
    '.....koooooooooooook....',
    '.....kooookkkkkooook....',
    '......koooooooooook.....',
    '.......koooooooook......',
    '........kkkkkkkk........',
    '.....kkuuuwwwwuuukk.....',
    '....kuuuuuwrrwuuuuuk....',
    '...kuuuuuuwrrwuuuuuuk...',
    '..kuuuuuuuwrrwuuuuuuuk..',
    '..kuuuuuuuwrrwuuuuuuuk..',
    '..kuuuuuuuwrrwuuuuuuuk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  biden: [
    '........................',
    '.......kkkkkkkkkk.......',
    '......khhhhhhhhhhk......',
    '.....khhhhhhhhhhhhk.....',
    '.....khhsssssssshhk.....',
    '.....kssssssssssssk.....',
    '....ksskkkkkkkkkkkss....',
    '....ksskcckssskcckss....',
    '....ksskkkkssskkkkss....',
    '....kssssssssssssssk....',
    '.....ksssssddsssssk.....',
    '.....kssssssssssssk.....',
    '.....kssswwwwwwsssk.....',
    '......kssssssssssk......',
    '.......kssddddssk.......',
    '........kkkkkkkk........',
    '.....kkbuuwwwwuubkk.....',
    '....kbuuuuwllwuuuuuk....',
    '...kbuuuuuwllwuuuuuuk...',
    '..kbuuuuuuwwwwuuuuuuuk..',
    '..kbuuuuuuuuuuuuuuuuuk..',
    '..kbuuuuuuuuuuuuuuuuuk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  bernie: [
    '........................',
    '.....kkk........kkk.....',
    '....khhhkhhhhhhkhhhk....',
    '...khhhhhhhhhhhhhhhhk...',
    '...khhksssssssssskhhk...',
    '....kksssssssssssskk....',
    '...ksskkkkksskkkkkssk...',
    '...ksskwsswksskwsswkss..',
    '...ksskkkkksskkkkkssk...',
    '....kssssssssssssssk....',
    '.....ksssssddsssssk.....',
    '.....ksshhhhhhhhssk.....',
    '.....ksshhkkkkhhssk.....',
    '......kssssssssssk......',
    '.......kssssssssk.......',
    '........kkkkkkkk........',
    '.....kkuuuuuuuuuuukk....',
    '....kuuuuullllbuuuuuk...',
    '...kuuuulllllllbuuuuuk..',
    '..kuuuuuuuuuuuuuuuuuuuk.',
    '..kuuuuuuuuuuuuuuuuuuuk.',
    '..kuuuuuuuuuuuuuuuuuuuk.',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  techbro: [
    '........................',
    '.......kkkkkkkkkk.......',
    '......kbbbbbbbbbbk......',
    '.....kbbbbbbbbbbbbk.....',
    '.....kbssssssssssbk.....',
    '.....kssssssssssssk.....',
    '....kskkkkkkkkkkkksk....',
    '....kskccccccccccksk....',
    '....kskccccccccwcksk....',
    '....kskkkkkkkkkkkksk....',
    '.....ksssssddsssssk.....',
    '.....kssssssssssssk.....',
    '.....ksssskkkkssssk.....',
    '......kssssssssssk......',
    '.......kssddddssk.......',
    '........kkkkkkkk........',
    '....kkppppppppppppkk....',
    '...kppppppwwwwppppppk...',
    '..kppppppwppppwppppppk..',
    '..kppppppwppppwppppppk..',
    '..kppppppppppppppppppk..',
    '..kppppppppppppppppppk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  tinfoil: [
    '...........kk...........',
    '..........kttk..........',
    '.........kttttk.........',
    '.......kkttzzttkk.......',
    '......kttttzzttttk......',
    '.....kzzzzzzzzzzzzk.....',
    '.....kssssssssssssk.....',
    '....ksskwksssskwkssk....',
    '....ksskcksssskckssk....',
    '....kssssssssssssssk....',
    '.....ksssssddsssssk.....',
    '.....kssssssssssssk.....',
    '.....kssskkkkkksssk.....',
    '......kssssssssssk......',
    '.......kssddddssk.......',
    '........kkkkkkkk........',
    '.....kkbbbbbbbbbbkk.....',
    '....kbbbzzwwwwzzbbbk....',
    '...kbbbbzzwrrwzzbbbbk...',
    '..kbbbbbzzwwwwzzbbbbbk..',
    '..kbbbbbbbbbbbbbbbbbbk..',
    '..kbbbbbbbbbbbbbbbbbbk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  bot: [
    '...........kk...........',
    '...........kc...........',
    '...........kk...........',
    '.....kkkkkkkkkkkkkk.....',
    '....kggggggggggggggk....',
    '....kgzzzzzzzzzzzzgk....',
    '....kgzkkkkkkkkkkzgk....',
    '....kgzkcccccccckzgk....',
    '....kgzkcwwccwwckzgk....',
    '....kgzkkkkkkkkkkzgk....',
    '....kgzzzzzzzzzzzzgk....',
    '....kgzkkkkkkkkkkzgk....',
    '....kgzkcecececekzgk....',
    '....kgzkkkkkkkkkkzgk....',
    '....kggggggggggggggk....',
    '.....kkkkkkkkkkkkkk.....',
    '.....kkzzzzzzzzzzkk.....',
    '....kzzzzzzcczzzzzzk....',
    '...kzzzzzzcccczzzzzzk...',
    '..kzzzzzzzzcczzzzzzzzk..',
    '..kzzzzzzzzzzzzzzzzzzk..',
    '..kzzzzzzzzzzzzzzzzzzk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ],
  rebel: [
    '........................',
    '........kkkkkkkk........',
    '.......krrrrrrrrk.......',
    '......krrrrrrrrrrk......',
    '.....krrrrrrrrrrrrk.....',
    '.....kbbbbbbbbbbbbk.....',
    '.....kssssssssssssk.....',
    '....kssksksssskskssk....',
    '....ksskwksssskwkssk....',
    '....kssssssssssssssk....',
    '.....ksssssddsssssk.....',
    '....krrrrrrrrrrrrrrk....',
    '....krrkrrrrrrrrkrrk....',
    '.....kkrrrrrrrrrrkk.....',
    '.......krrrrrrrrk.......',
    '........kkkkkkkk........',
    '.....kkbbbbbbbbbbkk.....',
    '....kbbbbbbllbbbbbbk....',
    '...kbbbbbbllllbbbbbbk...',
    '..kbbbbbbbbbbbbbbbbbbk..',
    '..kbbbbbbbbbbbbbbbbbbk..',
    '..kbbbbbbbbbbbbbbbbbbk..',
    '..kkkkkkkkkkkkkkkkkkkk..',
    '........................'
  ]
};

function _gridRects(grid, extra = '') {
  let rects = '';
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      const fill = AVATAR_PALETTE[ch];
      if (!fill) { x++; continue; }
      let w = 1;
      while (x + w < row.length && row[x + w] === ch) w++;
      rects += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${fill}"/>`;
      x += w;
    }
  }
  return rects + extra;
}

function avatarStateFor(p) {
  if (!G || !p) return 'idle';
  if (p.avMood && (p.avMoodUntil || 0) > Date.now()) return p.avMood;
  if (G.ui && G.ui.mode !== 'idle' && G.ui.p === p.idx) return 'acting';
  const maxVP = Math.max(...G.players.map(q => q.vp || 0));
  if (p.vp >= maxVP && p.vp > 0 && (G.president === p.idx || p.vp >= (G.vpWin || 12) - 3)) return 'winning';
  if ((p.pop || 0) <= -4 || (maxVP - (p.vp || 0) >= 4)) return 'hurt';
  if (G.president === p.idx) return 'winning';
  return 'idle';
}

const AVATAR_QUIPS = {
  lincoln: ["Four score and seven votes ago…", "A house divided cannot stand.", "Honest odds, friend."],
  obama:   ["Let me be clear…", "Don't boo—vote!", "Fired up, ready to go!"],
  trump:   ["Tremendous play. Huge!", "Nobody wins like me.", "Stop the count!"],
  biden:   ["Here's the deal, folks.", "No malarkey!", "We own the finish line."],
  bernie:  ["Once again asking for votes!", "The top 1% of districts!", "Not me, us."],
  techbro: ["Disrupting democracy.", "To the moon!", "AI says I win."],
  tinfoil: ["Follow the dark money!", "Look into it…", "They're watching!"],
  bot:     ["OPTIMAL PLAY COMPUTED.", "0101-VOTE-LOCKED.", "BEEP. WINNING."],
  rebel:   ["Power to the street!", "Burn the script!", "No kings here!"]
};

// Election-win pose (victory, or ~30% angry_win). Quips go through the page's single bubble system (sayLine in core.js).
function triggerAvatarElectionWin(p, kind) {
  if (!G || G.sim || !p) return;
  p.avMood = Math.random() < 0.30 ? 'angry_win' : 'victory';
  p.avMoodUntil = Date.now() + 4500;
  if (typeof sayLine !== 'function' || typeof PREF !== 'undefined' && !PREF.chatter) return;
  if (p.avMood === 'angry_win' && kind !== 'game' && Math.random() < 0.5)
    sayLine(p, kind === 'pres' ? 'I won, AND I am furious!' : 'Took the district. Back off!', true);
  else if (!p.ai && Math.random() < 0.35) {
    const pool = AVATAR_QUIPS[p.avatar] || AVATAR_QUIPS.obama;
    sayLine(p, pool[Math.floor(Math.random() * pool.length)]);
  }
}

function defaultAvatarFor(aiOrKind, idx) {
  const lvl = typeof aiOrKind === 'string' ? aiOrKind : (aiOrKind && aiOrKind.level);
  if (lvl === 'rl') return 'obama';
  if (lvl === 'lincoln') return 'lincoln';
  if (lvl === 'hard') return 'trump';
  if (lvl === 'overthrow') return 'rebel';
  if (lvl === 'medium') return 'bernie';
  if (lvl === 'easy') return 'biden';
  return AVATAR_LIST[idx % AVATAR_LIST.length].id;
}

function renderAvatarSVG(id, state = 'idle', size = 56) {
  const avId = AVATAR_GRIDS[id] ? id : 'obama';
  const grid = AVATAR_GRIDS[avId];
  // Frame 1 & Frame 2 overlays for crude 2-frame pixel state animation
  let f1 = '', f2 = '';
  if (state === 'idle') {
    f2 = '<rect x="8" y="7" width="3" height="2" fill="#110d16" opacity=".45"/><rect x="13" y="7" width="3" height="2" fill="#110d16" opacity=".45"/>';
  } else if (state === 'acting') {
    f2 = '<rect x="10" y="12" width="4" height="2" fill="#110d16"/><rect x="11" y="12" width="2" height="1" fill="#dc2626"/><rect x="20" y="4" width="2" height="2" fill="#e0b83a"/>';
  } else if (state === 'winning') {
    f2 = '<rect x="10" y="0" width="1" height="2" fill="#e0b83a"/><rect x="13" y="0" width="1" height="2" fill="#e0b83a"/><rect x="9" y="1" width="6" height="1" fill="#e0b83a"/><rect x="20" y="2" width="2" height="2" fill="#f4f1fa"/>';
  } else if (state === 'victory') {
    // Raised victory fist + cheering open grin + pixel confetti
    const fist = '<rect x="20" y="10" width="3" height="3" fill="#e0b83a"/><rect x="21" y="13" width="2" height="5" fill="#1e3a8a"/><rect x="9" y="12" width="6" height="2" fill="#f4f1fa"/><rect x="10" y="13" width="4" height="1" fill="#110d16"/>';
    f1 = fist + '<rect x="2" y="2" width="2" height="2" fill="#e0b83a"/><rect x="20" y="3" width="2" height="2" fill="#34d399"/>';
    f2 = '<rect x="20" y="8" width="3" height="3" fill="#e0b83a"/><rect x="21" y="11" width="2" height="7" fill="#1e3a8a"/><rect x="9" y="12" width="6" height="2" fill="#f4f1fa"/><rect x="3" y="5" width="2" height="2" fill="#22d3ee"/><rect x="17" y="1" width="2" height="2" fill="#e0b83a"/>';
  } else if (state === 'angry_win') {
    // Occasional angry face + raised fist victory pose + red rage vein/steam
    const angryFace = '<rect x="6" y="6" width="4" height="1" fill="#110d16"/><rect x="8" y="7" width="3" height="1" fill="#dc2626"/><rect x="14" y="6" width="4" height="1" fill="#110d16"/><rect x="13" y="7" width="3" height="1" fill="#dc2626"/><rect x="9" y="12" width="6" height="2" fill="#110d16"/><rect x="10" y="12" width="1" height="2" fill="#f4f1fa"/><rect x="12" y="12" width="1" height="2" fill="#f4f1fa"/><rect x="14" y="12" width="1" height="2" fill="#f4f1fa"/>';
    f1 = angryFace + '<rect x="20" y="9" width="3" height="3" fill="#dc2626"/><rect x="21" y="12" width="2" height="6" fill="#110d16"/><rect x="19" y="2" width="3" height="1" fill="#dc2626"/><rect x="20" y="1" width="1" height="3" fill="#dc2626"/>';
    f2 = angryFace + '<rect x="20" y="7" width="3" height="3" fill="#dc2626"/><rect x="21" y="10" width="2" height="8" fill="#110d16"/><rect x="18" y="3" width="3" height="1" fill="#f5c542"/><rect x="19" y="2" width="1" height="3" fill="#f5c542"/>';
  } else if (state === 'hurt') {
    f2 = '<rect x="19" y="6" width="2" height="3" fill="#22d3ee"/><rect x="19" y="9" width="2" height="1" fill="#3b82f6"/><rect x="9" y="12" width="6" height="1" fill="#dc2626"/>';
  }
  const base = _gridRects(grid);
  return `<div class="avbox av-${state}" style="width:${size}px;height:${size}px" title="${AVATAR_LIST.find(a => a.id === avId)?.name || avId} (${state})">
    <svg class="avf avf1" viewBox="0 0 24 24" shape-rendering="crispEdges">${base}${f1}</svg>
    <svg class="avf avf2" viewBox="0 0 24 24" shape-rendering="crispEdges">${base}${f2}</svg>
  </div>`;
}
