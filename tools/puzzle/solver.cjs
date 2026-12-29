'use strict'
// Exhaustive "win this turn" solver on the real engine, loaded headlessly in a Node vm (single thread).
const fs = require('fs'), vm = require('vm'), path = require('path'), os = require('os')
const ROOT = path.resolve(__dirname, '../../..')

function dom() {   // inert stand-in for every DOM object the engine touches at load time
  const store = {}
  return new Proxy(function () {}, {
    get(t, k) { if (k in store) return store[k]; if (k === Symbol.toPrimitive) return () => ''; if (k === 'hidden') return true; if (k === 'length') return 0; if (k === 'then') return undefined; if (k === 'querySelectorAll') return () => []; return store[k] = dom() },
    set(t, k, v) { store[k] = v; return true }, apply() { return dom() },
  })
}

const ENGINE_FILES = ['core.js', 'data/card-text.js', 'data/rules.js', 'data/policies.js', 'data/keywords.js', 'data/conditions.js', 'engine.js']
os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL)
// The game files are classic scripts sharing one global scope: run them in this process's own global scope (much faster than a vm context).
const ls = { getItem: () => null, setItem() {}, removeItem() {} }
const stubs = { setTimeout: () => 0, clearTimeout() {}, localStorage: ls, sessionStorage: ls, addEventListener() {}, innerWidth: 1200, innerHeight: 800, document: dom(), Audio: function () { return dom() }, Image: function () { return dom() } }
for (const [k, v] of Object.entries(stubs)) Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true })
globalThis.window = globalThis
const ctx = globalThis
const run = code => vm.runInThisContext(code)
for (const f of ENGINE_FILES) vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f })
vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'position.js'), 'utf8'), { filename: 'position.js' })

// ---- headless harness inside the engine context: silence drawing, turn every prompt into a "decision" ----
run(`
globalThis.__pixiRender=function(){};
render=renderLog=sfxLog=sfxPlay=speak=botTalk=popBonusToast=popTagClear=toggleDrawer=hideZoom=hintDone=fxNote=function(){};
aiTargetPause=()=>null; chooseKeep=async p=>p.hand.slice();
log=function(m){G.log.unshift(m);if(G.log.length>60)G.log.length=40};
const H={ask:null,flags:new Set(),live:false};
choose=function(title,options,o){return new Promise(res=>{H.ask={title:String(title).replace(/<[^>]*>/g,''),options,res,actor:G.actor}})};
{const real=shuffle;shuffle=function(a){if(H.live&&a.length>1)H.flags.add('random order used (shuffle)');return real(a)}}
{const real=manipulate;manipulate=async function(p,n){if(H.live&&n>0&&(p.deck.length+p.discard.length))H.flags.add('looks at deck cards (manipulate)');return real(p,n)}}
{const real=drawCards;drawCards=function(p,n){const before=p.hand.length;const k=real(p,n);if(H.live&&G.phase!=='Upkeep'&&k)H.flags.add('draws a card');return k}}
`)

const stripTags = s => String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
ctx.__strip = stripTags
run(`
const SKIP=new Set(['uid','zgen','__from','__sil','__new','__publicTop','__knownTop','__knownTopBy','__actPick','c']);
function sig(c){const o={};for(const k of Object.keys(c).sort()){if(SKIP.has(k))continue;const v=c[k];if(v===0||v===false||v==null||(Array.isArray(v)&&!v.length)||(typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length))continue;o[k]=v}return JSON.stringify(o)}
function stateKey(){
  const P=G.players.map(p=>[p.vp,p.vpStart,p.pop,p.money,p.net,p.popStart,p.upop,!!p.upHit,!!p.downHit,!!p.hit10,p.bank,!!p.skipDiscard,!!p.corpChoice,p.hand.map(sig).sort(),p.deck.map(sig),p.discard.map(sig).sort(),p.purged.map(sig).sort(),p.classified.map(sig).sort()]);
  const D=G.districts.map(d=>[d.policy.id,d.cards.map(sig),d.corps.map(k=>[k.owner,k.used,k.onceR||0])]);
  return JSON.stringify([G.phase,G.ui.mode,!!G.ui.classifiedPlayed,G.president,G.noTgtUnits,G.xUsed,G.overthrew,P,D])}
const where=c=>{const d=districtOf(c);if(d>=0)return G.districts[d].name;const p=G.players[c.owner];return p.hand.includes(c)?'hand':p.discard.includes(c)?'discard':p.purged.includes(c)?'purge pile':p.classified.includes(c)?'Classified':'deck'};
function nameOf(c){const extra=[];if(inPlay(c)){if(isUnit(c)&&c.atkMod)extra.push((c.atkMod>0?'+':'')+c.atkMod+' attack');if(c.votes)extra.push(c.votes+' vote')}
  return (c.owner?"Rival's ":'')+def(c).name+' ('+where(c)+(extra.length?', '+extra.join(', '):'')+')'}
function corpName(d,i){return (G.districts[d].corps[i].owner?"Rival's":'your')+' corporation in '+G.districts[d].name}

// The decision the engine is waiting on right now, or null. Options: {label, run(), kind}
function decision(){
  const uniq=list=>{const seen=new Set();return list.filter(o=>{const k=o.key||o.label;if(seen.has(k))return false;seen.add(k);return true})};
  const mine=(isOpp,n,t)=>{if(isOpp&&n>1)H.flags.add('the rival gets a choice: '+t)};
  if(G.resp){const r=G.resp,q=G.players[r.seat];const list=[{label:'pass',kind:'pass',run(){respPass()}}],seen=new Set();
    for(const u of r.ids){const c=findCard(u);if(!c)continue;for(let d=0;d<3;d++){if(!canPlayHere(q,d))continue;const key=sig(c)+d;if(seen.has(key))continue;seen.add(key);
      list.push({label:'play Classified '+def(c).name+' to '+G.districts[d].name,kind:'cls',card:c.id,d,run(){respPlay(d,u)}})}}
    mine(r.seat!==0,list.length,'response window');
    return {stable:false,type:'resp',options:list}}
  if(H.ask){const a=H.ask;H.back=a.options.some(o=>o.value==='__back');
    // '__back' (Cancel on an Activate's first target) only returns to the state before the Activate, so it is not searched (cancel.cjs checks
    // that). 'None' (value null) is a real choice and is searched: the step does nothing and the ability counts as used.
    let opts=a.options.filter(o=>!o.disabled&&o.value!=='__back'&&!(o.value===null&&strip2(o.label)==='Cancel'));
    if(!H.allRival&&/leftover vote|^Rival: you have [0-9]+ held vote/.test(a.title))opts=opts.slice(0,1);
    mine(/^Rival/.test(a.title),opts.length,a.title);
    const memo=/which card is played/.test(a.title)&&!G.pending.length&&!G.popQ.length?'hand:'+a.title:null;
    return {stable:false,memo,rival:/^Rival/.test(a.title),type:'choose',title:a.title,options:uniq(opts.map(o=>{const v=o.value;const lab=v&&v.uid!=null?nameOf(v):v&&v.idx!=null&&v.hand?v.name:strip2(o.label);
      const out={label:'choose: '+lab,key:v&&v.uid!=null?sig(v)+where(v):lab,run(){H.ask=null;a.res(v)}};
      if(/which card is played\\?/.test(a.title)&&v&&v.uid!=null&&G.players[0].hand.includes(v)){out.label='from hand, play '+def(v).name;out.kind='hand';out.card=v.id}
      if(a.title==='Buy which card?'&&v!=null){out.label='buy '+lab;out.kind='buy';out.card=G.shop[v]}
      return out}))}}
  if(G.target){const t=G.target;let list=[];const pick=v=>()=>{G.target=null;t.res(v)};
    if(t.kind==='yesno'){list=[{label:'yes',run:pick(true)},{label:'no',run:pick(false)}]}
    else{
      if(t.kind==='district')for(const i of t.ok)list.push({label:'to '+G.districts[i].name,run:pick(i)});
      if(t.kind==='player')for(const i of t.okP)list.push({label:'player: '+G.players[i].name,run:pick(G.players[i])});
      if(t.kind==='card')for(const u of t.ok){const c=findCard(u);if(c)list.push({label:'target: '+nameOf(c),key:sig(c)+where(c),run:pick(c)})}
      if(t.okC)for(const k in t.okC){const [d,i]=k.split(',').map(Number);const n=t.okC[k];list.push({label:'target: '+corpName(d,i),run:pick(t.corpVals?t.corpVals[n]:n)})}
      if(t.optional)list.push({label:'no target',run:pick(null)});
    }
    mine(/^Rival/.test(strip2(t.title)),list.length,strip2(t.title));
    H.back=!!t.back;
    return {stable:false,type:'target',title:strip2(t.title),options:uniq(list)}}
  H.back=false;
  if(!G.ui||!G.ui.done||G.busy)return null;
  const p=curP(),u=G.ui;
  if(u.mode==='lay'){const list=[];
    p.hand.forEach(c=>{for(let d=0;d<3;d++)if(canPlayHere(p,d))list.push({label:'play '+def(c).name+' to '+G.districts[d].name,key:sig(c)+d,kind:'lay',card:c.id,d,run(){u.sel=c.uid;layTo(d)}});
      if(!u.classifiedPlayed&&p.classified.length<2&&!hasCant(c,'classify'))list.push({label:'classify '+def(c).name,key:sig(c)+'x',kind:'lay',card:c.id,run(){u.sel=c.uid;layTo('classified')}})});
    list.push({label:'done laying',kind:'done',run(){endStep()}});
    return {stable:true,type:'lay',options:uniq(list)}}
  if(u.mode==='activate'){const list=[];
    const watch=allInPlay().some(c=>(def(c).rule.abilities||[]).some(a=>a.event==='activated'));
    G.districts.forEach((D,d)=>D.cards.forEach(c=>{if(c.owner!==p.idx||!c.faceUp||c.silenced)return;
      const es=actEntries(c,true),own=es.filter(e=>e.by==null);
      es.forEach(e=>{if(e.used)return;const v=e.by?'grant:'+String(e.key).slice(1):(own.length>1?'act:'+e.key:'act');
        list.push({label:'activate '+nameOf(c)+(e.by?' using '+e.by:own.length>1?' ['+strip2(e.text)+']':''),key:sig(c)+d+v,kind:'act',card:c.id,run(){busy(()=>applyTool(c,v))}})});
      if(watch&&!def(c).act&&!c.activated)list.push({label:'mark '+nameOf(c)+' activated',key:sig(c)+d+'m',kind:'act',card:c.id,run(){busy(()=>applyTool(c,'act'))}})}));
    [...p.hand,...p.discard,...p.purged,...p.classified].forEach(c=>{if(canZoneAct(c,p))zoneActs(c).forEach((a,i)=>{if(zoneActOK(c,a,p))list.push({label:'activate '+nameOf(c),key:sig(c)+where(c)+i,kind:'act',card:c.id,run(){busy(()=>applyTool(c,'zact:'+i))}})})});
    G.districts.forEach((D,d)=>D.corps.forEach((k,i)=>{if(k.owner===p.idx&&!k.used){const menu=grantedActs([D.policy.f]).length>0;list.push({label:'activate '+corpName(d,i),kind:'act',card:'corp',run(){corpClick(d,i,menu)}})}}));
    list.push({label:'done activating',kind:'done',run(){endStep()}});
    return {stable:true,type:'activate',options:uniq(list)}}
  if(u.mode==='vote'){const list=[];const ctl=u.locs||[];
    for(let amt=u.fist;amt>=0;amt--)for(let m=0;m<(1<<ctl.length);m++){const locs=ctl.filter((_,i)=>m>>i&1);if(amt+localCost()*locs.length>u.fist)continue;
      list.push({label:'vote: '+amt+' for President'+(locs.length?', local election in '+locs.map(i=>G.districts[i].name).join(' and '):''),kind:'vote',amt,locs,run(){endStep({cand:0,amt,locs,store:0})}})}
    return {stable:false,type:'vote',def:{amt:u.amt,locs:u.plan},options:list}}
  return null;
}
`.replace(/strip2\(/g, '__strip('))

const fnRandUsed = run("() => { if (H.live) H.flags.add('random number used') }")
function seed(n) { let s = (n >>> 0) || 1; ctx.__rand = () => { fnRandUsed(); s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296 }; run('Math.random=__rand') }

const fnDecision = run('decision'), fnKey = run('stateKey'), fnOpen = run('(function(p,e,b){H.ask=null;H.live=false;RacePuzzle.load(p,{onEnd:e,beforeReveal:b});H.live=true})')
const tick = () => new Promise(r => setImmediate(r))
let result = null
async function next() {   // run the engine until it needs a decision or the turn is over
  for (let i = 0; i < 50; i++) {
    if (result) return { done: true, won: result.won }
    const d = fnDecision()
    if (d) return d
    await tick()
  }
  throw new Error('engine stalled: ' + run('JSON.stringify([G.phase,G.ui.mode,G.busy,!!G.target,G.log.slice(0,6)])'))
}
function start(puzzle, rng = 1, beforeReveal) {
  seed(rng); result = null
  fnOpen(puzzle, r => { result = r }, beforeReveal)
}
const flags = () => [...run('[...H.flags]')]
const clearFlags = () => run('H.flags.clear()')

// follow a path of option indexes from a fresh load
async function goto(puzzle, p, rng) { start(puzzle, rng); let d = await next(); for (const i of p) { d.options[i].run(); d = await next() } return d }

// Exhaustive search. Returns {complete, total, wins, line:[labels], root:[[label,wins]]}.
// filter(d, trail) -> allowed option indexes, accept(trail) -> does a won line count (both for restricted searches).
async function solve(puzzle, { maxNodes = 600000, maxMs = 420000, filter = null, accept = null, stateOf = null } = {}) {
  const memo = new Map(), t0 = Date.now(); let nodes = 0, reached = false; const deadFirst = new Set()
  class Cap extends Error {}
  async function dfs(p, trail, d) {
    if (++nodes > maxNodes || Date.now() - t0 > maxMs || p.length > 80) throw new Cap()
    if (d.done) { const ok = !accept || accept(trail); if (ok) reached = true; return { total: 1, wins: d.won && ok ? 1 : 0, best: d.won && ok ? [] : null } }
    const key = d.stable || d.memo ? fnKey() + (d.memo || '') + (stateOf ? stateOf(trail) : '') : null
    if (key && memo.has(key)) return memo.get(key)
    const opts = filter ? filter(d, trail) : d.options.map((o, i) => i)
    let total = 0, wins = 0, best = null, fresh = true; const kids = []
    for (const i of opts) {
      let e = d
      if (!fresh) e = await goto(puzzle, p, 1)
      fresh = false
      const { label, kind } = e.options[i]
      e.options[i].run()
      const child = await next()
      const nt = [...trail, { label, kind, type: e.type }]
      const r = await dfs([...p, i], nt, child)
      // a first move, with its targets, after which the turn can no longer be won
      if (!r.wins && !child.done && child.type === 'activate' && nt.filter(isMove).length === 1) deadFirst.add(nt.filter(t => t.type !== 'vote').map(t => t.label).join(' > '))
      total += r.total; wins += r.wins; kids.push([label, r.wins])
      if (r.best && (!best || r.best.length + 1 < best.length)) best = [label, ...r.best]
    }
    const out = { total, wins, best, kids }
    if (key) memo.set(key, out)
    return out
  }
  try {
    const d = await goto(puzzle, [], 1)
    const r = await dfs([], [], d)
    return { complete: true, total: r.total, wins: r.wins, line: r.best, root: r.kids || [], deadFirst: [...deadFirst], reached, nodes, ms: Date.now() - t0 }
  } catch (e) {
    if (!(e instanceof Cap)) throw e
    return { complete: false, nodes, ms: Date.now() - t0 }
  }
}

const isMove = o => o.kind === 'act' || o.kind === 'cls' || o.kind === 'hand'

// Replay a solution given as labels. moves = your activations and Classified plays, each with its follow-up choices.
async function replay(puzzle, labels, rng = 1) {
  start(puzzle, rng); let d = await next(); const moves = []
  for (const l of labels) {
    if (d.done) return { won: d.won, legal: false, error: 'turn over before "' + l + '"', moves }
    const o = d.options.find(o => o.label === l)
    if (!o) return { won: false, legal: false, error: `"${l}" is not offered; offered: ${d.options.map(o => o.label).join(' | ')}`, moves }
    if (isMove(o)) moves.push({ label: l, kind: o.kind, sub: [] })
    else if (!o.kind && d.type !== 'vote' && moves.length) moves[moves.length - 1].sub.push(l)
    o.run(); d = await next()
  }
  return { won: !!(d.done && d.won), legal: true, finished: !!d.done, moves }
}

// A move's identity without the card's current state (District, votes, attack), which changes with the order of play.
const bare = l => l.replace(/\s*\([^()]*\)/g, '')
// Can any line that makes exactly these moves, in this order (any targets, any votes), win?  {legal, wins}
async function tryOrder(puzzle, moves) {
  const made = trail => trail.filter(isMove).length
  const filter = (d, trail) => {
    const n = made(trail), want = moves[n]
    const at = f => d.options.map((o, i) => (f(o) ? i : -1)).filter(i => i >= 0)
    if (d.type === 'resp') return want && want.kind === 'cls' ? at(o => o.kind === 'pass' || bare(o.label) === bare(want.label)) : at(o => o.kind === 'pass')
    if (d.type === 'activate') {
      if (want && want.kind === 'act') return at(o => o.kind === 'act' && bare(o.label) === bare(want.label))
      return at(o => o.kind === 'done')      // nothing left, or only Classified cards that may still answer a Phase End ability
    }
    if (d.options.some(o => o.kind === 'hand')) return want && want.kind === 'hand' ? at(o => o.label === want.label) : at(o => o.kind !== 'hand')
    return d.options.map((o, i) => i)
  }
  const r = await solve(puzzle, { filter, accept: t => made(t) === moves.length, stateOf: t => '#' + made(t), maxMs: 90000 })
  return { legal: !!r.reached, wins: r.wins || 0, complete: r.complete }
}

// Winning lines when one kind of choice ('buy' a shop card mid-turn, or 'hand' = play a card from hand) is never taken.
async function without(puzzle, kind) {
  const r = await solve(puzzle, { filter: d => d.options.map((o, i) => (o.kind === kind ? -1 : i)).filter(i => i >= 0) })
  return { complete: r.complete, wins: r.wins || 0 }
}

// Greedy play: activate left to right across the Districts, first choice every time. Classified cards: never played ('hold'),
// or each played the first moment it is allowed, into the first District ('rush').
async function greedy(puzzle, style) {
  start(puzzle, 1); let d = await next(), steps = 0; const made = []
  while (!d.done && steps++ < 80) {
    let o
    if (d.type === 'resp') o = (style === 'rush' && d.options.find(o => o.kind === 'cls')) || d.options.find(o => o.kind === 'pass')
    else if (d.type === 'vote') o = d.options.find(o => o.amt === d.def.amt && o.locs.join() === (d.def.locs || []).join()) || d.options[0]
    else o = d.options[0]
    made.push(o.label); o.run(); d = await next()
  }
  return { won: !!d.won, line: made }
}

// The rival's votes: the live game always commits them all for the rival. Here the solution is replayed against EVERY way the
// rival could use them: how many to commit, which local elections to take, what to store, and where held and leftover votes go.
run("(()=>{H.rivalCommits=(info)=>{const out=[],locs=info.locs||[];for(let amt=info.fist;amt>=0;amt--)for(let m=0;m<(1<<locs.length);m++){const l=locs.filter((_,i)=>m>>i&1);const rest=info.fist-amt-localCost()*l.length;if(rest<0)continue;for(let st=0;st<=(info.canStore?rest:0);st++)out.push({cand:1,amt,locs:l,store:st})}return out}})()")
const fnWrap = run("(()=>{const inner=step;step=async(ph,p,info)=>{if(ph==='vote'&&p.idx===1&&H.pickRival)return H.pickRival(H.rivalCommits(info));return inner(ph,p,info)}})")
async function everyRival(puzzle, labels, { max = 600 } = {}) {
  let prefix = [], lines = 0
  try {
    for (;;) {
      if (++lines > max) return { complete: false, lines }
      const sizes = [], took = []
      const pick = n => { const k = took.length, c = prefix[k] || 0; sizes.push(n); took.push(c); return c }
      start(puzzle, 1); fnWrap()
      ctx.__pick = list => list[pick(list.length)]; run('H.pickRival=__pick;H.allRival=true')
      let d = await next(), i = 0, steps = 0
      while (!d.done && steps++ < 200) {
        let o
        if (d.rival) { if (d.options[0].label === labels[i]) i++; o = d.options[pick(d.options.length)] }
        else { const want = labels[i++]; o = d.options.find(o => o.label === want); if (!o) return { complete: true, lines, wins: false, error: 'line breaks at "' + labels[i - 1] + '" offered ' + d.type + ' ' + d.title + ': ' + d.options.map(o => o.label).join(' | ') } }
        o.run(); d = await next()
      }
      if (!d.won) return { complete: true, lines, wins: false, error: 'rival choices ' + took.join(',') + ' stop the win' }
      let k = sizes.length - 1
      while (k >= 0 && took[k] + 1 >= sizes[k]) k--
      if (k < 0) return { complete: true, lines, wins: true }
      prefix = [...took.slice(0, k), took[k] + 1]
    }
  } finally { run('H.pickRival=null;H.allRival=false') }
}

module.exports = { everyRival, bare,  ctx, run, solve, replay, tryOrder, without, greedy, goto, flags, clearFlags, start, next }
