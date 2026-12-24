"use strict";
/* ============================================================
   ONLINE PLAY (host-authoritative)
   One player hosts: their browser runs the whole game. Friends open a link (?join=CODE), enter a name and play from
   their own seat. A guest's browser only draws the table from snapshots the host sends (one snapshot PER SEAT, with every
   card that seat may not see replaced by a placeholder) and sends back what the player clicks; the host checks every
   message (right seat, right moment, sane arguments) before running it.
   Transport: PeerJS (browser-to-browser WebRTC, free public signalling server). Add ?net=local to the URL to test with
   several tabs of one browser instead (BroadcastChannel).
   The lobby / join screens live in ui/src/online.js; they talk to this file through NET.ui (callbacks) and the netXxx
   functions below. With NET.role === null (the bots, the tests, the RL harnesses) every hook here passes straight through.
   ============================================================ */
const NET={role:null,code:null,seat:null,name:'',tok:null,started:false,status:'',ui:{},
  members:[],byConn:{},seatTok:{},botSeats:{},asks:{},askN:0,manip:null,conns:{},peer:null,lt:null,info:null,capacity:3,
  lastSent:{},snapN:{},snapGot:null,alias:{},snapT:null,hbT:null,chunks:{},cn:0,rawLog:null,debugRaw:false,
  GRACE_MS:20000,AWAY_MS:10000,HB_MS:2000,CONNECT_MS:20000,LOBBY_AWAY_MS:6000};
const NET_LOCAL=/[?&]net=local\b/.test(location.search);
const PEERJS_URL='https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const NET_ALPHA='ABCDEFGHJKMNPQRSTUVWXYZ23456789';       // no 0 O 1 I L
const NET_CODE_LEN=6;
const isRemote=p=>!!(p&&NET.role==='host'&&NET.seatTok[p.idx]);
window.NETSTATE=NET;

/* ---------- small helpers ---------- */
function netCode(){let s='';const a=new Uint32Array(NET_CODE_LEN);(crypto&&crypto.getRandomValues)?crypto.getRandomValues(a):a.forEach((_,i)=>a[i]=Math.floor(Math.random()*4e9));for(let i=0;i<NET_CODE_LEN;i++)s+=NET_ALPHA[a[i]%NET_ALPHA.length];return s}
function netCleanCode(s){s=String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return s}
function netValidCode(s){return s.length===NET_CODE_LEN&&[...s].every(ch=>NET_ALPHA.includes(ch))}
const netId=code=>'race-game-'+String(code).toLowerCase();
function netToken(){let t=null;try{t=sessionStorage.getItem('race.netTok')}catch(e){}if(!t||t.length<12){const a=new Uint8Array(12);(crypto&&crypto.getRandomValues)?crypto.getRandomValues(a):a.forEach((_,i)=>a[i]=Math.floor(Math.random()*256));t=[...a].map(b=>b.toString(36).padStart(2,'0')).join('');try{sessionStorage.setItem('race.netTok',t)}catch(e){}}return t}
// Names from peers are untrusted: letters, digits, space, dot, dash, underscore only, at most 16 characters.
function netCleanName(s,fallback){s=String(s==null?'':s);try{s=s.normalize('NFKC')}catch(e){}s=s.replace(/[^\p{L}\p{N} _.-]/gu,'').replace(/\s+/g,' ').trim().slice(0,16);return s||fallback||'Friend'}
function netUi(fn,...a){try{if(NET.ui&&NET.ui[fn])NET.ui[fn](...a)}catch(e){console.error('NET.ui.'+fn,e)}}
function netStatus(s){NET.status=s;netUi('status',s)}

/* ---------- transport ---------- */
function loadPeerJS(){return new Promise((res,rej)=>{if(window.Peer)return res();const s=document.createElement('script');s.src=PEERJS_URL;s.onload=()=>window.Peer?res():rej(new Error('Could not load PeerJS'));s.onerror=()=>rej(new Error('Could not load PeerJS'));document.head.append(s)})}
// local test transport: every tab on one BroadcastChannel, messages addressed by id
function localTransport(myId){const ch=new BroadcastChannel('race-net');const handlers={};
  ch.onmessage=e=>{const m=e.data;if(!m||m.to!==myId)return;(handlers[m.kind]||(()=>{}))(m)};
  return {ch,on:(k,f)=>handlers[k]=f,post:(to,kind,data)=>ch.postMessage({to,from:myId,kind,data}),close:()=>{try{ch.close()}catch(e){}}}}
// Every message goes over the wire as a JSON string, cut into ~12 KB pieces when large (data channels dislike big messages).
function netRawSend(to,s){
  if(NET_LOCAL){if(NET.lt)NET.lt.post(to,'msg',s);return}
  const c=NET.role==='host'?NET.conns[to]:NET.host;if(c&&c.open){try{c.send(s)}catch(e){console.error('send',e)}}
}
function netTx(to,msg){
  let s;try{s=JSON.stringify(msg)}catch(e){console.error('netTx',e);return}
  const N=7000;if(s.length<=N){netRawSend(to,s);return}
  const id=(++NET.cn)+'';const n=Math.ceil(s.length/N);
  for(let i=0;i<n;i++)netRawSend(to,JSON.stringify({t:'chunk',id,n,i,d:s.slice(i*N,(i+1)*N)}));
}
function netRx(from,raw,cb){
  let m=raw;if(typeof raw==='string'){try{m=JSON.parse(raw)}catch(e){return}}
  if(NET.debugRaw&&NET.role==='guest'){(NET.rawLog=NET.rawLog||[]).push(typeof raw==='string'?raw:JSON.stringify(raw))}
  if(!m||typeof m!=='object')return;
  if(m.t==='chunk'){if(typeof m.d!=='string'||!Number.isInteger(m.n)||!Number.isInteger(m.i)||m.n>400||m.i<0||m.i>=m.n)return;const k=from+'|'+m.id;const e=NET.chunks[k]||(NET.chunks[k]={n:m.n,p:[],c:0});if(e.p[m.i]===undefined){e.p[m.i]=m.d;e.c++}if(e.c===e.n){delete NET.chunks[k];let full;try{full=JSON.parse(e.p.join(''))}catch(er){return}if(full&&typeof full==='object')cb(from,full)}return}
  cb(from,m);
}
function netSend(connId,msg){if(connId!=null)netTx(connId,msg)}
function netBroadcast(msg){for(const m of NET.members)if(m.conn&&m.state==='connected')netSend(m.conn,msg)}

/* ============================================================
   HOST
   ============================================================ */
// Start hosting. Resolves with the game code once the host can be reached; rejects with a plain-language Error.
async function netHostStart(name){
  netReset();NET.role='host';NET.name=netCleanName(name,'Host');NET.members=[];NET.byConn={};NET.seatTok={};NET.botSeats={};NET.started=false;
  if(NET_LOCAL){
    NET.code=netCode();NET.lt=localTransport(netId(NET.code));
    NET.lt.on('msg',m=>netRx(m.from,m.data,netHostRecv));
    NET.hbT=setInterval(netHostBeat,NET.HB_MS);netStartHostUnload();return NET.code;
  }
  try{await loadPeerJS()}catch(e){netReset();throw new Error('Could not load the online library. Check your internet connection and try again.')}
  for(let attempt=0;attempt<5;attempt++){
    const code=netCode();
    const ok=await new Promise(res=>{
      let done=false;const fin=v=>{if(!done){done=true;clearTimeout(tm);res(v)}};
      const tm=setTimeout(()=>{try{peer.destroy()}catch(e){}fin('timeout')},15000);
      const peer=new Peer(netId(code));
      peer.on('open',()=>{NET.peer=peer;NET.code=code;fin('open')});
      peer.on('error',e=>{if(!done){try{peer.destroy()}catch(er){}fin(e.type==='unavailable-id'?'retry':'error:'+e.type)}else if(NET.peer===peer)netStatus('Connection problem: '+e.type)});
      peer.on('disconnected',()=>{if(NET.peer===peer&&!peer.destroyed)setTimeout(()=>{try{peer.reconnect()}catch(e){}},1500)});
      peer.on('connection',c=>{
        c.on('open',()=>{NET.conns[c.peer]=c});
        c.on('data',d=>netRx(c.peer,d,netHostRecv));
        c.on('close',()=>netConnClosed(c.peer));c.on('error',()=>{});
      });
    });
    if(ok==='open'){NET.hbT=setInterval(netHostBeat,NET.HB_MS);netStartHostUnload();return NET.code}
    if(ok==='retry')continue;
    netReset();throw new Error(ok==='timeout'?'Could not reach the matchmaking server. Check your internet connection (some networks block it) and try again.':'Could not start an online game ('+ok.replace('error:','')+'). Try again in a moment.');
  }
  netReset();throw new Error('Could not get a free game code. Try again.');
}
function netReset(){
  clearInterval(NET.hbT);NET.hbT=null;clearTimeout(NET.snapT);NET.snapT=null;clearInterval(NET.gHb);NET.gHb=null;clearTimeout(NET.gRetry);NET.gRetry=null;clearTimeout(NET.gTimeout);NET.gTimeout=null;
  for(const m of NET.members)clearTimeout(m.timer);
  try{if(NET.peer)NET.peer.destroy()}catch(e){}try{if(NET.lt)NET.lt.close()}catch(e){}
  Object.assign(NET,{role:null,code:null,seat:null,peer:null,lt:null,host:null,members:[],byConn:{},seatTok:{},botSeats:{},asks:{},manip:null,vote:null,conns:{},lastSent:{},snapN:{},snapGot:null,alias:{},started:false,chunks:{},info:null,gstate:null,lastHost:0,away:[]});
}
let _unloadHooked=false;
function netStartHostUnload(){
  if(_unloadHooked)return;_unloadHooked=true;
  addEventListener('beforeunload',e=>{
    if(NET.role==='host'&&NET.started&&NET.members.length&&G&&!G.over){e.preventDefault();e.returnValue='';return ''}
  });
  addEventListener('pagehide',()=>{if(NET.role==='host')netBroadcast({t:'closed'})});
}
// The lobby screen tells us the current settings; we add the friends and tell everyone.
function netPublishLobby(info){
  if(NET.role!=='host')return;
  NET.info=info;NET.capacity=Math.max(1,(info&&info.players?info.players:2)-1);
  netBroadcast(netLobbyMsg());netUi('lobby',netLobbyMsg());
}
function netLobbyMsg(){
  const info=NET.info||{players:2,seats:[]};const seats=[];
  seats.push({kind:'host',name:NET.name});
  for(let i=1;i<info.players;i++){const m=NET.members[i-1];
    if(m)seats.push({kind:'friend',name:m.name,state:m.state});
    else{const c=(info.seats||[])[i];seats.push(c&&c.kind==='bot'?{kind:'bot',level:c.level,name:c.name||c.level}:{kind:'open'})}}
  return {t:'lobby',code:NET.code,hostName:NET.name,players:info.players,vp:info.vp,pool:info.pool,seats,friends:NET.members.map(m=>({name:m.name,state:m.state})),started:NET.started}
}
function netMember(conn){return NET.byConn[conn]||null}
function netHostRecv(conn,m){
  if(!m||typeof m!=='object'||typeof m.t!=='string')return;
  if(m.t==='hello')return netHostHello(conn,m);
  const mem=netMember(conn);if(!mem)return;
  mem.lastSeen=Date.now();
  if(mem.state==='away'||mem.state==='gone')netMemberReturn(mem);
  switch(m.t){
    case 'ping':case 'pong':return;
    case 'resync':if(mem.seat!=null&&NET.started){NET.lastSent[mem.seat]=null;netSnapNow(mem.seat)}return;
    case 'bye':return netMemberAway(mem,'left');
    case 'ans':return netHostAns(mem,m);
    case 'manip':return netHostManip(mem,m);
    case 'act':return netHostAct(mem,m);
  }
}
function netReject(conn,reason){netSend(conn,{t:'reject',reason})}
function netHostHello(conn,m){
  const tok=typeof m.tok==='string'&&/^[\w-]{8,64}$/.test(m.tok)?m.tok:null;if(!tok)return;
  let mem=NET.members.find(x=>x.tok===tok);
  if(mem){// the same guest again (reload, dropped connection)
    if(mem.conn&&mem.conn!==conn)delete NET.byConn[mem.conn];
    mem.conn=conn;NET.byConn[conn]=mem;mem.lastSeen=Date.now();
    if(m.name&&!NET.started)mem.name=netCleanName(m.name,mem.name);
    netSend(conn,{t:'welcome',code:NET.code,hostName:NET.name,started:NET.started,seat:mem.seat,name:mem.name});
    netMemberReturn(mem);
    return;
  }
  if(NET.started)return netReject(conn,'started');
  if(NET.members.length>=NET.capacity)return netReject(conn,'full');
  const names=NET.members.map(x=>x.name).concat(NET.name);let name=netCleanName(m.name,'Friend'),base=name,k=2;while(names.includes(name))name=base.slice(0,13)+' '+(k++);
  mem={tok,name,conn,seat:null,state:'connected',lastSeen:Date.now(),timer:null};NET.members.push(mem);NET.byConn[conn]=mem;
  netSend(conn,{t:'welcome',code:NET.code,hostName:NET.name,started:false,seat:null,name:name});
  netBroadcast(netLobbyMsg());netUi('lobby',netLobbyMsg());netStatus(name+' joined.');
}
function netConnClosed(conn){delete NET.conns[conn];const mem=netMember(conn);if(mem&&mem.conn===conn)netMemberAway(mem,'closed')}
function netHostBeat(){
  if(NET.role!=='host')return;const now=Date.now();
  for(const mem of NET.members){if(mem.state==='connected'&&now-mem.lastSeen>NET.AWAY_MS)netMemberAway(mem,'silent')}
  for(const mem of NET.members)if(mem.state==='connected')netSend(mem.conn,{t:'hb',n:NET.snapN[mem.seat]||0});
  if(NET.started){netNotice();if(G&&!G.sim)netSnapAll()}   // safety net: anything that changed without a render still reaches the guests within a beat (identical snapshots are not re-sent)
}
function netMemberAway(mem,why){
  if(mem.state!=='connected')return;
  mem.state='away';mem.awayAt=Date.now();clearTimeout(mem.timer);
  if(!NET.started){// in the lobby a seat is only held for a few seconds (a page reload comes right back)
    mem.timer=setTimeout(()=>{if(mem.state==='away'){NET.members=NET.members.filter(x=>x!==mem);delete NET.byConn[mem.conn];netBroadcast(netLobbyMsg());netUi('lobby',netLobbyMsg());netStatus(mem.name+' left.')}},NET.LOBBY_AWAY_MS);
    netBroadcast(netLobbyMsg());netUi('lobby',netLobbyMsg());return;
  }
  mem.timer=setTimeout(()=>netTakeover(mem),NET.GRACE_MS);
  netNotice();
}
function netNotice(){
  const now=Date.now();const away=NET.members.filter(m=>m.state==='away'&&NET.started).map(m=>({name:m.name,ms:Math.max(0,NET.GRACE_MS-(now-m.awayAt))}));
  const key=JSON.stringify(away.map(a=>a.name));
  NET.away=away;netUi('notice',away);
  if(key!==NET.noticeKey||away.length){NET.noticeKey=key;netBroadcast({t:'notice',away})}
}
function netMemberReturn(mem){
  const was=mem.state;clearTimeout(mem.timer);mem.timer=null;mem.state='connected';mem.lastSeen=Date.now();
  if(!NET.started){netBroadcast(netLobbyMsg());netUi('lobby',netLobbyMsg());return}
  if(was==='gone')netReclaim(mem);
  netResync(mem);netNotice();
}
function netResync(mem){
  netSend(mem.conn,{t:'start',seat:mem.seat});NET.lastSent[mem.seat]=null;netSnapNow(mem.seat);
  for(const a of Object.values(NET.asks))if(a.seat===mem.seat)netSendAsk(a);
}
/* A guest gone for good: a Medium bot takes the seat and everything that waited for that player is answered. */
function netTakeover(mem){
  if(mem.state!=='away'||!G)return;
  mem.state='gone';const s=mem.seat;if(s==null){NET.members=NET.members.filter(x=>x!==mem);return}
  const p=G.players[s];if(!p||G.over){netNotice();return}
  delete NET.seatTok[s];NET.botSeats[mem.tok]=s;
  p.ai=makeAI('medium');log(`${p.name} disconnected. An AI (Medium) takes over their seat.`);
  netResolveSeat(s);
  netNotice();render();
}
function netResolveSeat(s){
  const p=G.players[s];
  Object.values(NET.asks).filter(a=>a.seat===s).forEach(a=>{delete NET.asks[a.id];a.res(a.fallback)});
  if(NET.manip&&NET.manip.seat===s){const mm=NET.manip;NET.manip=null;window.__chooseText='';mm.res('__manip')}
  {const vo=netVoteOpen(s);if(vo){const u=vo.ui;vo.res(netVoteClamp(u,{cand:s,amt:u.amt,locs:u.plan,store:u.fist},s))}}   // they were still voting: cast the suggested split
  if(G.resp&&G.resp.seat===s){window.__fromGuest=true;try{respPass()}finally{window.__fromGuest=false}}
  if(G.target&&G.actor===s||G.target&&decider()&&decider().idx===s){
    const t=G.target;window.__fromGuest=true;
    try{
      if(t.kind==='yesno')pickTarget(false);
      else if(t.cancel||t.optional)pickTarget(null);
      else if(t.kind==='district')pickTarget(typeof aiPickDistrict==='function'?aiPickDistrict(p,t.title,[...t.ok],null):[...t.ok][0]);
      else if(t.kind==='player'){const i=[...t.okP][0];pickTarget(G.players[i])}
      else if(t.kind==='corp'){const k=Object.keys(t.okC)[0];pickTarget(t.okC[k])}
      else if(t.kind==='card'){const ok=[...t.ok].map(findCard).filter(Boolean);if(ok.length)pickTarget(typeof aiPickCard==='function'?aiPickCard(p,t.title,ok,false,null):ok[0]);else if(t.corpVals){const k=Object.keys(t.okC)[0];pickTarget(t.corpVals?t.corpVals[t.okC[k]]:t.okC[k])}else pickTarget(null)}
      else pickTarget(null)
    }catch(e){console.error('takeover target',e)}finally{window.__fromGuest=false}
  }
  // a human step that was open for this seat now belongs to the bot
  const ui0=G.ui;if(ui0&&ui0.mode&&ui0.mode!=='idle'&&ui0.p===s&&typeof aiStep==='function'){
    let tries=0;const iv=setInterval(()=>{
      if(!G||G.over||G.ui!==ui0||!G.players[s].ai){clearInterval(iv);return}
      if(G.busy||G.target||G.resp||Object.keys(NET.asks).length||NET.manip){if(++tries>300)clearInterval(iv);return}
      clearInterval(iv);const mode=ui0.mode;
      aiStep(mode,G.players[s]).catch(e=>{console.error('AI error',e);if(G&&G.ui===ui0)endStep(mode==='vote'?{cand:s,amt:ui0.fist||0}:null)});
    },400);
  }
}
/* A guest whose seat was taken by a bot comes back: they get the seat again at the next moment the bot is not in the middle of something. */
function netReclaim(mem){
  const s=mem.seat;if(s==null||!G||G.over)return;
  mem.state='connected';mem.reclaim=true;
  const iv=setInterval(()=>{
    if(!G||G.over||NET.role!=='host'||!mem.reclaim){clearInterval(iv);return}
    const busyHere=(G.ui&&G.ui.mode&&G.ui.mode!=='idle'&&G.ui.p===s)||G.actor===s||(G.target&&decider()&&decider().idx===s)||(G.resp&&G.resp.seat===s)||G.busy;
    if(busyHere)return;
    clearInterval(iv);mem.reclaim=false;const p=G.players[s];delete p.ai;NET.seatTok[s]=mem.tok;delete NET.botSeats[mem.tok];
    log(`${p.name} is back and takes their seat again.`);NET.lastSent[s]=null;netResync(mem);render();
  },300);
}

/* ---------- host: snapshots, one per seat ---------- */
let NET_PH=null;
function netPH(){if(NET_PH&&CARDS[NET_PH])return NET_PH;NET_PH=Object.keys(CARDS).find(k=>CARDS[k].name==='Card Back')||STARTER_IDS[0];return NET_PH}
function netAliases(seat){return NET.alias[seat]||(NET.alias[seat]={fwd:new Map(),back:new Map()})}
function netAliasOf(seat,uid){const A=netAliases(seat);let a=A.fwd.get(uid);if(a==null){do{a=1000000+Math.floor(Math.random()*9000000)}while(A.back.has(a));A.fwd.set(uid,a);A.back.set(a,uid)}return a}
const netUnalias=(seat,u)=>{const A=NET.alias[seat];return A&&A.back.has(u)?A.back.get(u):u};
const NET_SORT=new Map();function netSortKey(u){let k=NET_SORT.get(u);if(k==null){k=Math.random();NET_SORT.set(u,k)}return k}
function netKnownTop(c,seat){return c.__publicTop!=null||(c.__knownTop!=null&&c.__knownTopBy===seat)||(c.rev&&(c.rev.all||(c.rev.to||[]).includes(seat)))}
function netFilterLog(lines,seat){
  const me=G.players[seat]?G.players[seat].name:'';
  return lines.map(l=>{if(typeof l!=='string')return l;const m=/^(.* reveals )(.+?)( to (.+?)\.)$/.exec(l);if(m&&m[4]!==me&&!l.includes('reveals Classified'))return m[1]+'a card'+m[3];return l});
}
function snapshotFor(seat){
  const PH=netPH(),hid=new Set(),hidUid=new Map();
  const hide=c=>{hid.add(c);hidUid.set(c.uid,netAliasOf(seat,c.uid))};
  for(const p of G.players){
    for(const z of ['hand','classified','deck'])for(const c of p[z])if(!canSee(c,seat))hide(c);
  }
  for(const d of G.districts)for(const c of d.cards)if(!c.faceUp&&!canSee(c,seat))hide(c);
  const A=u=>hidUid.has(u)?hidUid.get(u):u;
  const g=Object.assign({},G);
  for(const k of ['pending','popQ','onOver','oppPat','testMode','campaign'])delete g[k];
  g.log=netFilterLog((G.log||[]).slice(0,80),seat);
  g.shopDeck=(G.shopDeck||[]).map(()=>PH);
  g.policyDeck=(G.policyDeck||[]).map(()=>({}));
  g.players=G.players.map(p=>{const q=Object.assign({},p);
    q.ai=p.ai?{level:p.ai.level}:undefined;
    if(p.idx===seat){// your own deck: the cards you have, but not their order (except what you legitimately know is on top)
      const d=p.deck.slice();let k=d.length;while(k>0&&netKnownTop(d[k-1],seat))k--;
      const rest=d.slice(0,k).sort((x,y)=>netSortKey(x.uid)-netSortKey(y.uid)),top=d.slice(k);
      q.deck=rest.concat(top);
    }
    return q});
  const ui=G.ui;g.ui=ui&&ui.p===seat?ui:(ui?{mode:ui.mode,p:ui.p}:ui);
  if(NET.vote&&NET.vote.g===G&&(G.voteWait||[]).length){const vo=netVoteOpen(seat);g.ui=vo?{mode:'vote',p:seat,...vo.ui}:{mode:'idle'}}
  const actor=G.actor!=null?G.actor:(ui&&ui.p);
  if(G.target){const t=G.target;
    if(actor===seat){g.target=Object.assign({},t);if(t.ok instanceof Set&&t.kind==='card')g.target.ok=new Set([...t.ok].map(A))   // only card targets hold card ids: a District's number must never be swapped for a card alias
      if(t.src!=null&&typeof t.src==='number')g.target.src=A(t.src)}
    else g.target={kind:'wait',title:t.title,ok:new Set(),okP:new Set(),okC:{},cancel:false,optional:false}}
  if(G.resp){const r=G.resp;g.resp=r.seat===seat?r:{seat:r.seat,src:r.src,ids:[],armed:null}}
  if(G.manip){const m=G.manip;g.manip=m.p===seat?m:{p:m.p,n:m.n,cards:m.cards.map((c,i)=>({i}))}}
  if(G.stack)g.stack=G.stack.map(e=>Object.assign({},e,{src:typeof e.src==='number'?A(e.src):e.src,tg:(e.tg||[]).map(k=>typeof k==='number'?A(k):k)}));
  const seen=new WeakSet();
  return JSON.stringify(g,function(k,v){
    if(typeof v==='function')return undefined;
    if(typeof k==='string'&&k.startsWith('__'))return undefined;
    if(k==='res'||k==='done')return undefined;
    if(v instanceof Set)return {S$:[...v]};
    if(v&&typeof v==='object'){
      if(hid.has(v))return {uid:hidUid.get(v.uid),owner:v.owner,id:PH,faceUp:false,atkMod:0,votes:0,silenced:false,activated:false,fresh:false,keep:false};
      if(seen.has(v)&&!Array.isArray(v)&&v.uid==null)return undefined;seen.add(v)}
    return v;
  });
}
function netSnapSoon(delay){
  if(NET.role!=='host'||!G||G.sim||!NET.started)return;
  if(NET.snapT)return;
  NET.snapT=setTimeout(()=>{NET.snapT=null;netSnapAll()},delay==null?40:delay);
}
function netSnapAll(){for(const m of NET.members)if(m.state==='connected'&&m.seat!=null)netSnapNow(m.seat)}
function netSnapNow(seat){
  const m=NET.members.find(x=>x.seat===seat);if(!m||m.state!=='connected'||!G)return;
  try{const s=snapshotFor(seat);if(NET.lastSent[seat]===s)return;NET.lastSent[seat]=s;NET.snapN[seat]=(NET.snapN[seat]||0)+1;netSend(m.conn,{t:'snap',n:NET.snapN[seat],g:s})}catch(e){console.error('snapshot',e)}
}

/* ---------- host: starting ---------- */
// Called by the lobby when Start is pressed. Gives every friend a seat (join order, seats 2, 3, ...) and returns them.
function netBeginGame(){
  if(NET.role!=='host')return [];
  NET.members=NET.members.filter(m=>m.state==='connected');
  NET.members.forEach((m,i)=>{m.seat=i+1;NET.seatTok[i+1]=m.tok});
  NET.started=true;AUTOPASS_RESET();
  return NET.members.map(m=>({seat:m.seat,name:m.name,tok:m.tok}));
}
function AUTOPASS_RESET(){for(const k of Object.keys(AUTOPASS))delete AUTOPASS[k]}
function netAfterStart(){
  if(NET.role!=='host')return;
  for(const m of NET.members)netSend(m.conn,{t:'start',seat:m.seat});
  NET.lastSent={};netSnapSoon(0);netNotice();
}

/* ---------- host: remote decisions (modal prompts) ---------- */
function netSendAsk(a){netSend(NET.members.find(m=>m.seat===a.seat)?.conn,{t:'ask',id:a.id,title:String(a.title),html:String(a.html||''),options:a.options.map(o=>({label:String(o.label),disabled:!!o.disabled,primary:!!o.primary}))})}
function netAsk(p,title,options,html,fallback){
  return new Promise(res=>{const id=++NET.askN;const a=NET.asks[id]={id,seat:p.idx,options,res,fallback,title,html};
    const mem=NET.members.find(m=>m.seat===p.idx);if(mem&&mem.state==='connected')netSendAsk(a);
    netSnapSoon()});
}
function netHostAns(mem,m){
  const a=NET.asks[m.id];if(!a||a.seat!==mem.seat)return;
  const o=a.options[m.i];if(!Number.isInteger(m.i)||!o||o.disabled)return;
  delete NET.asks[m.id];
  if(o.value==='__text'){a.res({__text:String(m.txt==null?'':m.txt).replace(/[\u0000-\u001f<>]/g,'').slice(0,60)});return}
  a.res(o.value);netSnapSoon();
}
function netHostManip(mem,m){
  const mm=NET.manip;if(!mm||mm.seat!==mem.seat||!G||!G.manip||G.manip.p!==mem.seat)return;
  const n=G.manip.cards.length,ok=i=>Number.isInteger(i)&&i>=0&&i<n;
  const disc=[...new Set((Array.isArray(m.discard)?m.discard:[]).filter(ok))],keep=[...new Set((Array.isArray(m.keep)?m.keep:[]).filter(i=>ok(i)&&!disc.includes(i)))];
  NET.manip=null;window.__chooseText=JSON.stringify({discard:disc,keep});mm.res('__manip');netSnapSoon();
}
/* ---------- host: everybody votes at the same time ----------
   The election asks one player after another (step('vote',p)). Online, the first question to a person opens the vote for every person at once;
   the election then collects the answers in its own order and shows the result when all are in. Bots decide before or after the people do. */
function netVoteOpen(seat){const V=NET.vote;return V&&G&&V.g===G&&V.open[seat]||null}
function netVoteClamp(u,v,seat){
  v=v&&typeof v==='object'?v:{};const fist=u.fist||0;
  const amt=Math.max(0,Math.min(fist,intIn(v.amt,0,1e9)?v.amt:0));let rem=fist-amt;const locs=[];
  if(Array.isArray(v.locs))for(const i of v.locs.slice(0,6))if(intIn(i,0,G.districts.length-1)&&!locs.includes(i)&&(u.locs||[]).includes(i)&&rem>=2){locs.push(i);rem-=2}
  const store=u.canStore?Math.max(0,Math.min(rem,intIn(v.store,0,1e9)?v.store:0)):0;
  const cand=G.players.length===2?seat:(intIn(v.cand,0,G.players.length-1)?v.cand:seat);
  return {cand,amt,locs,store};
}
// what one player may do with their votes (the same numbers election() works out for them)
function netVoteInfo(p){
  const fist=(G.fist&&G.fist[p.idx])||0,locs=G.districts.map((_,i)=>controller(i)===p.idx?i:-1).filter(i=>i>=0),amt=Math.max(0,fist-2*locs.length);
  return {fist,cand:p.idx,amt,locs,canStore:G.districts.flatMap(d=>d.cards).some(c=>c.owner===p.idx&&c.faceUp&&staysEntrenched(c)),plan:locs.slice(0,Math.floor((fist-amt)/2)),store:0};
}
function netVoteStart(){
  const V=NET.vote={g:G,round:G.round,open:{},ans:{}},people=G.players.filter(p=>!p.ai);
  G.voteWait=people.map(p=>p.idx);
  const close=(p,v)=>{delete V.open[p.idx];if(V.g.voteWait)V.g.voteWait=V.g.voteWait.filter(i=>i!==p.idx);if(V.g===G)render();return v};
  for(const p of people)if(isRemote(p))V.ans[p.idx]=new Promise(res=>{V.open[p.idx]={ui:netVoteInfo(p),res}}).then(v=>close(p,v));
  for(const p of people)if(!isRemote(p))V.ans[p.idx]=_netStep('vote',p,netVoteInfo(p)).then(v=>close(p,v));
  V.all=Promise.all(Object.values(V.ans));netSnapSoon(0);return V;
}

/* ---------- host: remote actions, checked ---------- */
const intIn=(v,lo,hi)=>typeof v==='number'&&Number.isInteger(v)&&v>=lo&&v<=hi;
const netStepOf=(seat,mode)=>!!(G&&G.ui&&G.ui.mode&&G.ui.mode!=='idle'&&G.ui.p===seat&&(!mode||(Array.isArray(mode)?mode.includes(G.ui.mode):G.ui.mode===mode)));
function netTargetOf(seat){const t=G&&G.target;if(!t)return null;const d=decider();return d&&d.idx===seat?t:null}
const NET_ACT_TOOL=/^(act|act:\d{1,2}|grant:\d{1,2}|zact:\d{1,2})$/;
// A guest's screen takes the answered thing away at once. If the host refuses the click, send the real state again so it comes back.
function netHostAct(mem,m){
  if(netHostActRun(mem,m)||mem.seat==null||!NET.started)return;
  NET.lastSent[mem.seat]=null;netSnapSoon();
}
function netHostActRun(mem,m){
  const seat=mem.seat;if(seat==null||!G||G.over||G.sim||NET.seatTok[seat]!==mem.tok)return;
  const fn=m.fn,a=Array.isArray(m.args)?m.args.slice(0,4):[];
  const p=G.players[seat];
  const cardArg=v=>{if(!(v&&typeof v==='object'&&intIn(v.uid,0,1e9)))return null;const c=findCard(netUnalias(seat,v.uid));return c||null};
  const uidArg=v=>{const u=typeof v==='object'&&v?v.uid:v;if(!intIn(u,0,1e9))return null;return netUnalias(seat,u)};
  let run=null;
  if(typeof fn!=='string'||!Object.prototype.hasOwnProperty.call(NET_FN,fn))return;
  switch(fn){
    case 'layTo':{if(!netStepOf(seat,'lay')||G.busy||G.target)return;const t=a[0];if(!(t==='classified'||intIn(t,0,G.districts.length-1)))return;
      const sel=m.sel==null?null:netUnalias(seat,m.sel);if(!intIn(sel,0,1e9)||!p.hand.some(c=>c.uid===sel))return;G.ui.sel=sel;run=()=>layTo(t);break}
    case 'layUndo':{if(!netStepOf(seat,'lay')||G.busy||G.target)return;const u=uidArg(a[0]);if(u==null)return;const c=findCard(u);if(!c||c.owner!==seat)return;run=()=>layUndo(u);break}
    case 'endStep':{const vo=netVoteOpen(seat);
      // a "Done" that was meant for an earlier step (it crossed with that step ending by itself, or a double click) must not end the next one, or vote 0
      if(m.step!=null&&m.step!==(vo?'vote':G.ui&&G.ui.mode))return;
      if((vo||netStepOf(seat,'vote'))&&!(a[0]&&typeof a[0]==='object'))return;
      if(vo){const v=netVoteClamp(vo.ui,a[0],seat);run=()=>vo.res(v);break}
      if(!netStepOf(seat)||G.busy||G.target)return;const mode=G.ui.mode;
      if(mode==='lay'||mode==='activate'){run=()=>endStep();break}
      if(mode==='buy'){if(a[0]!=null)return;run=()=>endStep(null);break}
      if(mode==='vote'){const v=netVoteClamp(G.ui,a[0],seat);run=()=>endStep(v);break}
      return}
    case 'doneBuying':{if(!netStepOf(seat,'buy')||G.busy||G.target)return;run=()=>doneBuying();break}
    case 'buyClick':{if(!netStepOf(seat,'buy')||G.busy||G.target)return;if(!intIn(a[0],0,G.shop.length-1))return;run=()=>buyClick(a[0]);break}
    case 'slotClick':{if(!netStepOf(seat,'buy')||G.busy||G.target)return;const d=a[0],i=a[1];if(!intIn(d,0,G.districts.length-1)||!intIn(i,0,20)||G.districts[d].slot==null||G.districts[d].slot[i]==null)return;run=()=>slotClick(d,i);break}
    case 'shopRefreshStart':case 'shopRefreshGo':case 'shopRefreshCancel':{if(!netStepOf(seat,'buy')||G.busy||G.target)return;run=()=>window[fn]();break}
    case 'quickAct':{if(!netStepOf(seat,'activate')||G.busy||G.target)return;const u=uidArg(a[0]);if(u==null)return;const c=findCard(u);if(!c||c.owner!==seat)return;
      const k=a[1];if(!(k==null||intIn(k,0,20)||(typeof k==='string'&&/^g\d{1,2}$/.test(k))))return;run=()=>quickAct(u,k);break}
    case 'applyTool':{if(!netStepOf(seat,'activate')||G.busy||G.target)return;const u=uidArg(a[0]);if(u==null)return;const c=findCard(u);if(!c||c.owner!==seat)return;
      if(typeof a[1]!=='string'||!NET_ACT_TOOL.test(a[1]))return;const v=a[1];run=()=>busy(()=>applyTool(c,v));break}
    case 'corpClick':{if(!netStepOf(seat,'activate')||G.busy||G.target)return;if(!intIn(a[0],0,G.districts.length-1)||!intIn(a[1],0,5))return;run=()=>corpClick(a[0],a[1],!!a[2]);break}
    case 'pickTarget':{const t=netTargetOf(seat);if(!t)return;const v=a[0];
      if(v===null){if(!(t.cancel||t.optional))return;run=()=>pickTarget(null);break}
      if(typeof v==='boolean'){if(t.kind!=='yesno')return;run=()=>pickTarget(v);break}
      if(typeof v==='number'){if(t.kind!=='district'||!t.ok.has(v))return;run=()=>pickTarget(v);break}
      const c=cardArg(v);if(!c||t.kind!=='card'||!t.ok.has(c.uid))return;run=()=>pickTarget(c);break}
    case 'tgtCard':{const t=netTargetOf(seat);if(!t)return;const u=uidArg(a[0]);if(u==null)return;run=()=>tgtCard(u);break}
    case 'tgtPlayer':{const t=netTargetOf(seat);if(!t||!intIn(a[0],0,G.players.length-1))return;run=()=>tgtPlayer(a[0]);break}
    case 'tgtCorp':{const t=netTargetOf(seat);if(!t||!intIn(a[0],0,G.districts.length-1)||!intIn(a[1],0,5))return;run=()=>tgtCorp(a[0],a[1]);break}
    case 'respArm':{if(!G.resp||G.resp.seat!==seat)return;const u=uidArg(a[0]);if(u==null)return;run=()=>respArm(u);break}
    case 'respPlay':{if(!G.resp||G.resp.seat!==seat||!intIn(a[0],0,G.districts.length-1))return;const u=a[1]==null?null:uidArg(a[1]);run=()=>respPlay(a[0],u);break}
    case 'respPass':{if(!G.resp||G.resp.seat!==seat)return;run=()=>respPass();break}
    case 'toggleAutoPass':{const on=!!a[0];AUTOPASS[seat]=on;run=()=>{if(on&&G.resp&&G.resp.seat===seat)respPass();render()};break}
  }
  if(!run)return;
  window.__fromGuest=true;try{run()}catch(e){console.error('remote act',fn,e)}finally{window.__fromGuest=false}
  NET.lastSent[seat]=null;netSnapSoon(0);return true;
}
const NET_FN={layTo:1,layUndo:1,endStep:1,doneBuying:1,buyClick:1,slotClick:1,shopRefreshStart:1,shopRefreshGo:1,shopRefreshCancel:1,quickAct:1,applyTool:1,corpClick:1,pickTarget:1,tgtCard:1,tgtPlayer:1,tgtCorp:1,respArm:1,respPlay:1,respPass:1,toggleAutoPass:1};

/* ============================================================
   GUEST
   ============================================================ */
// Join a game. Calls NET.ui.state(...) with: connecting, lobby, playing, lost, and the failures notfound, started, full, failed, hostleft.
function netJoinStart(code,name){
  netReset();NET.role='guest';NET.code=code;NET.name=netCleanName(name,'Friend');NET.tok=netToken();NET.gstate='connecting';NET.lastHost=Date.now();NET.everWelcomed=false;
  netGState('connecting');
  NET.gTimeout=setTimeout(()=>{if(!NET.everWelcomed&&NET.role==='guest'){netGuestFail('failed')}},NET.CONNECT_MS);
  netStartGuestUnload();
  NET.gHb=setInterval(netGuestBeat,NET.HB_MS);
  netGuestOpen();
}
function netGState(s,info){NET.gstate=s;netUi('state',s,info)}
function netGuestFail(s){clearTimeout(NET.gTimeout);clearTimeout(NET.gRetry);clearInterval(NET.gHb);NET.gHb=null;try{if(NET.peer)NET.peer.destroy()}catch(e){}NET.peer=null;NET.host=null;netGState(s)}
NET.hostConn=()=>NET_LOCAL?netId(NET.code):(NET.host&&NET.host.open?'x':null);
function guestSend(msg){if(NET.role!=='guest')return;if(NET_LOCAL)netTx(netId(NET.code),msg);else if(NET.host&&NET.host.open)netTx('x',msg)}
let _gUnload=false;
function netStartGuestUnload(){if(_gUnload)return;_gUnload=true;addEventListener('pagehide',()=>{if(NET.role==='guest')guestSend({t:'bye'})})}
function netGuestHello(){guestSend({t:'hello',tok:NET.tok,name:NET.name,v:1})}
function netGuestBeat(){
  if(NET.role!=='guest')return;
  if(NET.gstate==='connecting'&&NET_LOCAL){netGuestHello();return}
  if(NET.gstate==='lobby'||NET.gstate==='playing'||NET.gstate==='lost'){
    guestSend({t:'ping'});
    if(Date.now()-NET.lastHost>NET.AWAY_MS+2000){if(NET.gstate!=='lost'){netGState('lost');netGuestReopen()}else if(NET_LOCAL)netGuestHello()}
    if(NET.gstate==='lost'&&Date.now()-NET.lastHost>60000){netGuestFail('hostleft')}
  }
}
function netGuestReopen(){if(NET_LOCAL){netGuestHello();return}clearTimeout(NET.gRetry);NET.gRetry=setTimeout(()=>{if(NET.role==='guest'&&NET.gstate==='lost')netGuestOpen()},1500)}
function netGuestOpen(){
  if(NET_LOCAL){
    if(!NET.lt){const myId='g'+Math.random().toString(36).slice(2,10);NET.lt=localTransport(myId);NET.lt.on('msg',m=>netRx(m.from,m.data,netGuestRecv))}
    netGuestHello();return;
  }
  loadPeerJS().then(()=>{
    if(NET.role!=='guest')return;
    try{if(NET.peer)NET.peer.destroy()}catch(e){}
    const peer=NET.peer=new Peer();
    peer.on('error',e=>{
      if(NET.peer!==peer)return;
      if(e.type==='peer-unavailable'){if(!NET.everWelcomed)return netGuestFail('notfound');if(NET.gstate!=='lost'){netGState('lost')}netGuestReopen();return}
      if(!NET.everWelcomed&&e.type!=='network'&&e.type!=='socket-error'&&e.type!=='socket-closed'&&e.type!=='server-error')return netGuestFail('failed');
      if(NET.gstate==='playing'||NET.gstate==='lobby')netGState('lost');netGuestReopen();
    });
    peer.on('open',()=>{
      const c=peer.connect(netId(NET.code),{reliable:true,serialization:'raw'});NET.host=c;
      c.on('open',()=>{netGuestHello()});
      c.on('data',d=>netRx('host',d,netGuestRecv));
      c.on('close',()=>{if(NET.host!==c||NET.role!=='guest')return;if(NET.gstate==='playing'||NET.gstate==='lobby'){netGState('lost')}netGuestReopen()});
      c.on('error',()=>{});
    });
  }).catch(()=>{if(NET.role==='guest')netGuestFail('failed')});
}
function netGuestRecv(from,m){
  if(!m||typeof m!=='object'||typeof m.t!=='string')return;
  NET.lastHost=Date.now();
  switch(m.t){
    case 'welcome':{NET.everWelcomed=true;clearTimeout(NET.gTimeout);NET.hostName=m.hostName;if(typeof m.name==='string')NET.name=m.name;if(m.seat!=null)NET.seat=m.seat|0;
      if(m.started){NET.gstate='playing';netGState('playing')}else{netGState('lobby')}return}
    case 'reject':{const r=m.reason==='full'?'full':m.reason==='started'?'started':'failed';netGuestFail(r);return}
    case 'lobby':{NET.lobby=m;if(NET.gstate==='connecting'||NET.gstate==='lost')netGState('lobby');netUi('lobby',m);return}
    case 'start':{NET.seat=m.seat|0;NET.gstate='playing';netGState('playing');netShowGame();syncAutoPassToHost();return}
    case 'hb':if(NET.gstate==='lost'){netGState(NET.started?'playing':(G?'playing':'lobby'))}if(NET.gstate==='playing'&&typeof m.n==='number'&&m.n!==NET.snapGot&&Date.now()-(NET.resyncAt||0)>3000){NET.resyncAt=Date.now();guestSend({t:'resync'})}return;
    case 'notice':{NET.away=Array.isArray(m.away)?m.away:[];netUi('notice',NET.away);return}
    case 'closed':{netGuestFail('hostleft');return}
    case 'snap':{if(NET.gstate==='lost')netGState('playing');if(typeof m.n==='number')NET.snapGot=m.n;netApplySnap(m.g);return}
    case 'ask':return netGuestAsk(m);
  }
}
function netShowGame(){const s=$('#setup');if(s)s.hidden=true;const g=$('#game');if(g)g.hidden=false;NET.started=true}
function syncAutoPassToHost(){try{const me=G&&G.players?G.players[NET.seat]:null;guestSend({t:'act',fn:'toggleAutoPass',args:[me?clsAutoPass(me):(localStorage.getItem(AP_KEY)==='1')]})}catch(e){}}
function netApplySnap(str){
  let g;try{g=JSON.parse(str,(k,v)=>v&&typeof v==='object'&&Array.isArray(v.S$)&&Object.keys(v).length===1?new Set(v.S$):v)}catch(e){return}
  if(!g||!Array.isArray(g.players))return;
  const old=G&&G.netGuest?G:null;
  g.pending=[];g.popQ=[];g.sim=false;g.netGuest=true;
  if(old&&old.ui&&g.ui&&g.ui.mode===old.ui.mode&&g.ui.p===old.ui.p&&g.ui.p===NET.seat&&g.round===old.round&&g.phase===old.phase){
    // the part of this step that only this screen knows about: a half-filled vote panel, the selected hand card
    for(const k of ['amt','plan','store','cand','_fresh'])if(old.ui[k]!==undefined&&g.ui.mode==='vote')g.ui[k]=old.ui[k];
    if(g.ui.mode==='lay'&&old.ui.sel!=null&&((g.players[NET.seat]||{}).hand||[]).some(c=>c.uid===old.ui.sel))g.ui.sel=old.ui.sel;
  }
  // sounds from what is new in the log / state
  try{
    if(old&&old.log&&g.log){const top=old.log[0];let k=top==null?g.log.length:g.log.indexOf(top);if(k<0)k=Math.min(g.log.length,6);
      for(const l of g.log.slice(0,Math.min(k,8)).reverse()){sfxLog(l);if(/ buys /.test(l))sfxPlay('buy');else if(/ activates /.test(l))sfxPlay('act')}}
    if(old&&g.round!==old.round)sfxPlay('turn');
    if(g.over&&!(old&&old.over)){const w=g.players[g.winner];sfxPlay(w&&w.idx===NET.seat?'win':'lose')}
  }catch(e){}
  G=g;netShowGame();render();
}
function netGuestAsk(m){
  const opts=(m.options||[]).map((o,i)=>({label:safeHTML(o.label),disabled:!!o.disabled,primary:!!o.primary,value:i}));
  _netChoose(safeHTML(m.title),opts,{html:safeHTML(m.html)}).then(i=>guestSend({t:'ans',id:m.id,i,txt:String(window.__chooseText||'').slice(0,60)}));
}
// Manipulate: the guest answers from the real Manipulate window (ui/src/manip.js), not from a pop-up.
function netManipSend(ans){guestSend({t:'manip',discard:(ans&&ans.discard)||[],keep:(ans&&ans.keep)||[]})}
// Host text is untrusted: keep only simple formatting and our own icons/card images.
function safeHTML(s){
  const doc=new DOMParser().parseFromString(`<div>${String(s||'')}</div>`,'text/html');const out=document.createElement('div');
  const walk=(n,into)=>{for(const ch of n.childNodes){
    if(ch.nodeType===3){into.append(ch.textContent);continue}if(ch.nodeType!==1)continue;
    const tag=ch.tagName.toLowerCase();
    if(['b','i','br','p','span','small','div'].includes(tag)){const e=document.createElement(tag);const cls=ch.getAttribute('class');if(cls&&/^[\w -]+$/.test(cls))e.className=cls;walk(ch,e);into.append(e)}
    else if(tag==='input'&&ch.hasAttribute('data-ans')){const e=document.createElement('input');e.type='text';e.setAttribute('data-ans','1');e.setAttribute('list','cardNameList');{const nm=(ch.getAttribute('data-names')||'').replace(/[^\w .'!:,&|-]/g,'').slice(0,6000);if(nm)e.setAttribute('data-names',nm)}e.maxLength=60;e.autocomplete='off';e.placeholder=(ch.getAttribute('placeholder')||'').slice(0,60);into.append(e)}
    else if(tag==='img'){const src=ch.getAttribute('src')||'';if(/^(icons|cards)\/[\w.-]+$/.test(src)){const e=document.createElement('img');e.src=src;e.className=(ch.getAttribute('class')||'').replace(/[^\w -]/g,'');into.append(e)}}
    else walk(ch,into)}};
  walk(doc.body.firstChild,out);return out.innerHTML;
}

/* ============================================================
   HOOKS (all pass straight through when NET.role is null)
   ============================================================ */
// On a guest screen nobody decides locally: answers come from the host's questions only
const _netDecider=decider;
decider=function(){if(NET.role==='guest'&&G&&G.netGuest)return null;return _netDecider()};
const _netChoose=choose;
choose=function(title,options,opts){const p=decider();
  if(NET.role==='host'&&/wins RACE/.test(title)){netSnapSoon(0);return Promise.resolve(1)}   // online: the table's game-over screen is the result, nothing to click here
  if(isRemote(p)&&!(opts&&opts.pick)&&!/Pass to/.test(title)){
    if(options.length===1&&options[0].value==='__manip'){// Manipulate: the guest answers in the Manipulate window, the answer comes back as a 'manip' message
      return new Promise(res=>{NET.manip={seat:p.idx,res};render();netSnapSoon(0)})}
    const prim=options.find(o=>o.primary&&!o.disabled)||options.find(o=>!o.disabled)||options[0];return netAsk(p,title,options,opts&&opts.html,prim&&prim.value)}
  return _netChoose(title,options,opts)};
const _netHandoff=handoff;
handoff=async function(p,msg){if(isRemote(p)){const h=homeSeat();if(h!=null)G.seat=h;render();return}return _netHandoff(p,msg)};
const _netStep=step;
step=function(mode,p,extra){
  if(NET.role!=='host'||mode!=='vote'||!G||G.sim)return _netStep(mode,p,extra);
  let V=NET.vote;if(V&&(V.g!==G||V.round!==G.round))V=null;
  if(p.ai&&!(V&&V.ans[p.idx]))return V?V.all.then(()=>_netStep(mode,p,extra)):_netStep(mode,p,extra);   // a bot's turn must not take the open vote panel off the host's screen
  if(!V)V=netVoteStart();
  return V.ans[p.idx]||_netStep(mode,p,extra)};
const _netKeep=chooseKeep;
chooseKeep=async function(p){if(!isRemote(p))return _netKeep(p);const out=[];for(const c of p.hand.slice()){const d=await netAsk(p,`Skip discarding: discard <b>${esc(def(c).name)}</b> for $1?`,[{label:'Discard',value:true},{label:'Keep for next turn',value:false,primary:true}],'',false);if(d)out.push(c)}return out};
const _netHome=homeSeat;
homeSeat=function(){if(NET.role==='guest'&&G&&G.netGuest)return NET.seat;if(!G||!G.players)return null;if(NET.role==='host'){const h=G.players.filter(p=>!p.ai&&!isRemote(p));return h.length===1?h[0].idx:null}return _netHome()};
const _netRender=render;
render=function(){_netRender();if(G&&NET.role==='host')netSnapSoon()};
// the Pixi bridge replaces render(); it calls this after every render
window.netAfterRender=function(){if(NET.role==='host')netSnapSoon()};
// Classified response windows: a guest answers on the table like the host does (arm a card, click a District, or pass)
const _netRespUI=respUI;
respUI=function(q){if(NET.role==='host'&&isRemote(q)&&G&&!G.sim&&q&&!q.ai&&typeof window.__pixiRender==='function')return true;return _netRespUI(q)};
const _netRespMine=respMine;
respMine=function(){if(NET.role==='guest'&&G&&G.netGuest)return !!(G.resp&&G.resp.seat===NET.seat);return _netRespMine()};
// guests never run the engine's timers: the host does it all
const _netAutoPassCheck=autoPassCheck;
autoPassCheck=function(){if(NET.role==='guest'&&G&&G.netGuest)return;return _netAutoPassCheck()};
// game over: the table shows the result; "New game" must not tear the finished table down online
const _netToMain=toMain;
toMain=function(){if(NET.role)return;return _netToMain()};
const _netSandboxHand=sandboxHand;sandboxHand=function(i){if(NET.role==='guest')return;return _netSandboxHand(i)};
const _netPlayerTools=playerTools;playerTools=async function(){if(NET.role==='guest')return;return _netPlayerTools()};

/* guest: every game action goes to the host instead of running here */
const NET_FWD=['layTo','layUndo','endStep','doneBuying','buyClick','slotClick','quickAct','applyTool','corpClick','shopRefreshStart','shopRefreshGo','shopRefreshCancel','pickTarget','tgtCard','tgtPlayer','tgtCorp','respArm','respPlay','respPass'];
function netEnc(a){
  if(a==null||typeof a==='number'||typeof a==='boolean')return a;
  if(typeof a==='string')return a.slice(0,40);
  if(Array.isArray(a))return a.slice(0,8).map(netEnc);
  if(typeof a==='object'){if(a.uid!=null&&a.owner!==undefined)return {uid:a.uid};const o={};for(const k of Object.keys(a).slice(0,8)){if(typeof a[k]!=='function')o[k]=netEnc(a[k])}return o}
  return null;
}
function netGuestWrap(){
  for(const fn of NET_FWD){const orig=window[fn];if(typeof orig!=='function')continue;
    window[fn]=function(...args){
      if(!(NET.role==='guest'&&G&&G.netGuest))return orig.apply(this,args);
      if(G.over)return;
      const msg={t:'act',fn,args:args.map(netEnc)};
      if(fn==='layTo'){if(!G.ui||G.ui.mode!=='lay'||G.ui.sel==null)return;msg.sel=G.ui.sel}
      if(fn==='pickTarget'||fn==='tgtCard'||fn==='tgtPlayer'||fn==='tgtCorp'){if(!G.target)return}
      if(fn==='endStep'){if(!G.ui||G.ui.mode==='idle')return;msg.step=G.ui.mode}
      if(fn==='respArm'||fn==='respPlay'||fn==='respPass'){if(!G.resp)return}
      guestSend(msg);
      // feel instant: take the answered thing off this screen now; the next snapshot is the truth
      if(fn==='layTo'){G.ui.sel=null;render()}
      else if(fn==='pickTarget'||fn==='tgtCard'||fn==='tgtPlayer'||fn==='tgtCorp'){G.target=null;try{hidePview()}catch(e){}render()}
      else if(fn==='respPlay'||fn==='respPass'){G.resp=null;render()}
      else if(fn==='endStep'||fn==='doneBuying'){if(G.ui&&G.ui.mode!=='idle'){G.ui={mode:'idle'};render()}}
    }}
  const _busy=busy;busy=async function(fn){if(NET.role==='guest'&&G&&G.netGuest){return fn()}return _busy(fn)};
  const _tap=toggleAutoPass;
  toggleAutoPass=function(seat){if(!(NET.role==='guest'&&G&&G.netGuest))return _tap(seat);
    const s=NET.seat,p=G.players[s];if(!p)return;const on=!clsAutoPass(p);AUTOPASS[s]=on;try{localStorage.setItem(AP_KEY,on?'1':'0')}catch(e){}
    apToast('Auto-pass Classified: '+(on?'ON':'OFF'));guestSend({t:'act',fn:'toggleAutoPass',args:[on]});render()};
}
netGuestWrap();
