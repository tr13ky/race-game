"use strict";
/* ============================================================
   ONLINE PLAY (host-authoritative)
   One player hosts: their browser runs the whole game. Friends join with a
   4-letter code; their browsers only show the table (snapshots from the host)
   and send back what they click. Transport: PeerJS (browser-to-browser WebRTC,
   free public signalling server). Add ?net=local to the URL to test with
   two tabs of the same browser instead (BroadcastChannel).
   ============================================================ */
const NET={role:null,code:null,seat:null,name:'',peer:null,conns:{},guests:[],seatPeer:{},asks:{},askN:0,snapT:null,lastSnap:0,status:''};
const NET_LOCAL=/[?&]net=local\b/.test(location.search);
const PEERJS_URL='https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const isRemote=p=>!!(p&&NET.role==='host'&&NET.seatPeer[p.idx]);

/* ---------- transport ---------- */
function loadPeerJS(){return new Promise((res,rej)=>{if(window.Peer)return res();const s=document.createElement('script');s.src=PEERJS_URL;s.onload=()=>res();s.onerror=()=>rej(new Error('Could not load PeerJS'));document.head.append(s)})}
function netCode(){const L='ABCDEFGHJKLMNPQRSTUVWXYZ';return Array.from({length:4},()=>L[Math.floor(Math.random()*L.length)]).join('')}
const netId=code=>'race-game-'+code.toLowerCase();
// local test transport: every tab on one BroadcastChannel, messages addressed by id
function localTransport(myId){const ch=new BroadcastChannel('race-net');const handlers={};
  ch.onmessage=e=>{const m=e.data;if(m.to!==myId)return;(handlers[m.kind]||(()=>{}))(m)};
  return {ch,on:(k,f)=>handlers[k]=f,post:(to,kind,data)=>ch.postMessage({to,from:myId,kind,data})}}

function netSend(peerId,msg){
  if(NET_LOCAL){NET.lt.post(peerId,'msg',msg);return}
  const c=NET.conns[peerId];if(c&&c.open)c.send(msg);
}
function netBroadcast(msg){for(const g of NET.guests)netSend(g.id,msg)}

/* ---------- hosting ---------- */
async function netHost(){
  NET.role='host';NET.code=netCode();NET.guests=[];NET.seatPeer={};
  netStatus('Starting…');
  const onHello=(id,m)=>{if(NET.guests.some(g=>g.id===id))return;const name=String(m.name||'Friend').replace(/[^\w .'-]/g,'').slice(0,20)||'Friend';NET.guests.push({id,name});netLobby();netStatus(`${name} joined.`)};
  const onMsg=(id,m)=>{if(!m||typeof m!=='object')return;if(m.t==='hello')onHello(id,m);else netHostMsg(id,m)};
  const onClose=id=>{const g=NET.guests.find(x=>x.id===id);NET.guests=NET.guests.filter(x=>x.id!==id);delete NET.conns[id];
    const seat=Object.keys(NET.seatPeer).find(k=>NET.seatPeer[k]===id);
    if(seat!=null&&G&&!G.over){const p=G.players[+seat];delete NET.seatPeer[seat];p.ai=makeAI('medium');log(`${p.name} disconnected. An AI (Medium) takes over their seat.`);
      Object.values(NET.asks).filter(a=>a.seat===+seat).forEach(a=>{delete NET.asks[a.id];a.res(a.fallback)});
      if(G.target&&G.actor===+seat){const t=G.target;window.__fromGuest=true;try{if(t.kind==='yesno')pickTarget(false);else if(t.cancel)pickTarget(null);else if(t.kind==='district')pickTarget([...t.ok][0])}finally{window.__fromGuest=false}}render()}
    netLobby();if(g)netStatus(`${g.name} left.`)};
  if(NET_LOCAL){const myId=netId(NET.code);NET.lt=localTransport(myId);NET.lt.on('msg',m=>onMsg(m.from,m.data));NET.lt.on('bye',m=>onClose(m.from));netLobby();return}
  try{await loadPeerJS()}catch(e){netStatus('Could not load the online library. Check your internet connection.');return}
  NET.peer=new Peer(netId(NET.code));
  NET.peer.on('open',()=>netLobby());
  NET.peer.on('error',e=>{if(e.type==='unavailable-id'){NET.peer.destroy();netHost()}else netStatus('Connection problem: '+e.type)});
  NET.peer.on('connection',c=>{c.on('open',()=>{NET.conns[c.peer]=c});c.on('data',m=>onMsg(c.peer,m));c.on('close',()=>onClose(c.peer))});
}
function netLobby(){
  const box=$('#netBox');if(!box||NET.role!=='host')return;
  box.innerHTML=`<p>Game code: <b style="font-size:20px;letter-spacing:3px">${NET.code}</b> <span class="muted">Friends open this page, press "Join online game" and type the code.</span></p>
   <p>${NET.guests.length?'Connected: '+NET.guests.map(g=>esc(g.name)).join(', '):'<span class="muted">No friends connected yet.</span>'}</p>
   <p class="muted">Set a seat to "Online friend" for each friend (they fill those seats in the order they joined), then press Start game.</p><p class="muted" id="netStat">${esc(NET.status)}</p>`;
  netBroadcast({t:'lobby',names:NET.guests.map(g=>g.name)});
}
function netStatus(s){NET.status=s;const e=$('#netStat');if(e)e.textContent=s;else if($('#netBox')&&NET.role!=='host')$('#netBox').innerHTML=`<p>${esc(s)}</p>`}

// called from the Start button: returns false if online seats can't be filled yet
function netAssignSeats(kinds,names){
  NET.seatPeer={};const online=kinds.map((k,i)=>k==='online'?i:-1).filter(i=>i>=0);
  if(!online.length)return true;
  if(NET.role!=='host'){alert('Press "Host online game" first, then share the code with your friends.');return false}
  if(NET.guests.length<online.length){alert(`${online.length} seat(s) are set to "Online friend" but only ${NET.guests.length} friend(s) have joined.`);return false}
  online.forEach((s,k)=>{const g=NET.guests[k];NET.seatPeer[s]=g.id;names[s]=g.name});
  return true;
}
function netStartGuests(){if(NET.role!=='host')return;for(const [s,id] of Object.entries(NET.seatPeer))netSend(id,{t:'start',seat:+s});netSnapSoon()}

/* ---------- host: snapshots ---------- */
function snapshot(){
  const seen=new WeakSet();
  return JSON.stringify(G,function(k,v){
    if(typeof v==='function')return undefined;
    if(k&&k.startsWith('__'))return undefined;
    if(k==='pending'||k==='popQ'||k==='onOver'||k==='done'||k==='res')return undefined;
    if(k==='log'&&Array.isArray(v))return v.slice(-80);
    if(v instanceof Set)return {S$:[...v]};
    if(v&&typeof v==='object'){if(seen.has(v)&&!Array.isArray(v)&&v.uid==null)return undefined;seen.add(v)}
    if(k==='ai'&&v)return {level:v.level};
    return v;
  });
}
function netSnapSoon(){if(NET.role!=='host'||!G||G.sim||!NET.guests.length)return;if(NET.snapT)return;
  NET.snapT=setTimeout(()=>{NET.snapT=null;try{netBroadcast({t:'snap',g:snapshot()})}catch(e){console.error('snapshot',e)}},80)}

/* ---------- host: remote decisions ---------- */
function netAsk(p,title,options,html,fallback){
  return new Promise(res=>{const id=++NET.askN;NET.asks[id]={id,seat:p.idx,options,res,fallback};
    netSend(NET.seatPeer[p.idx],{t:'ask',id,title:String(title),html:String(html||''),options:options.map(o=>({label:String(o.label),disabled:!!o.disabled,primary:!!o.primary}))});
    netSnapSoon()});
}
const NET_ACTS=['layTo','endStep','cardClick','buyClick','slotClick','tgtCard','pickTarget','tgtClassified','corpClick','quickAct','shopRefreshStart','shopRefreshGo','shopRefreshCancel','pileCardClick','playerTools','tgtPlayer','tgtCorp','tgtList','doneBuying'];
function netHostMsg(id,m){
  const seat=+Object.keys(NET.seatPeer).find(k=>NET.seatPeer[k]===id);if(isNaN(seat)||!G)return;
  if(m.t==='ans'){const a=NET.asks[m.id];if(!a||a.seat!==seat)return;const o=a.options[m.i|0];if(!o||o.disabled)return;delete NET.asks[m.id];a.res(o.value==='__text'?{__text:String(m.txt||'').slice(0,60)}:o.value);return}
  if(m.t==='act'){
    if(!NET_ACTS.includes(m.fn)||!Array.isArray(m.args))return;
    const d=decider();const myStep=G.ui&&G.ui.mode&&G.ui.mode!=='idle'&&G.ui.p===seat;const myTarget=G.target&&d&&d.idx===seat;
    if(!myStep&&!myTarget)return;
    if(['tgtCard','pickTarget','tgtClassified','tgtPlayer','tgtCorp','tgtList'].includes(m.fn)&&!myTarget)return;
    if(m.sel!=null&&G.ui)G.ui.sel=m.sel;
    if(m.ui&&G.ui&&typeof m.ui==='object'){if(m.ui.cand!=null)G.ui.cand=m.ui.cand}
    const args=m.args.map(a=>a&&typeof a==='object'&&a.uid!=null&&Object.keys(a).length===1?findCard(a.uid):a);
    window.__fromGuest=true;try{window[m.fn](...args)}catch(e){console.error('remote act',e)}finally{window.__fromGuest=false}
    netSnapSoon();
  }
}

/* ---------- guest ---------- */
async function netJoin(){
  const code=(prompt('Game code from your friend:')||'').trim().toUpperCase().replace(/[^A-Z]/g,'');if(code.length!==4)return;
  const name=(prompt('Your name:',$('#nm0')?$('#nm0').value:'Friend')||'Friend').trim().slice(0,20);
  NET.role='guest';NET.code=code;NET.name=name;netStatus('Connecting…');
  const onMsg=m=>{if(m&&typeof m==='object')netGuestMsg(m)};
  if(NET_LOCAL){const myId='g'+Math.random().toString(36).slice(2,8);NET.myId=myId;NET.lt=localTransport(myId);NET.lt.on('msg',m=>onMsg(m.data));
    NET.lt.post(netId(code),'msg',{t:'hello',name});addEventListener('beforeunload',()=>NET.lt.post(netId(code),'bye',{}));netStatus('Connected. Waiting for the host to start…');return}
  try{await loadPeerJS()}catch(e){netStatus('Could not load the online library. Check your internet connection.');return}
  NET.peer=new Peer();
  NET.peer.on('error',e=>netStatus(e.type==='peer-unavailable'?'No game with that code. Check the code and try again.':'Connection problem: '+e.type));
  NET.peer.on('open',()=>{const c=NET.peer.connect(netId(code),{reliable:true,serialization:'json'});NET.host=c;
    c.on('open',()=>{c.send({t:'hello',name});netStatus('Connected. Waiting for the host to start…')});
    c.on('data',onMsg);c.on('close',()=>{netStatus('The host closed the game.');if(G)log('Disconnected from the host.')})});
}
function guestSend(msg){if(NET_LOCAL)NET.lt.post(netId(NET.code),'msg',msg);else if(NET.host&&NET.host.open)NET.host.send(msg)}
function netGuestMsg(m){
  if(m.t==='lobby'){netStatus(`Connected. Players here: ${(m.names||[]).join(', ')}. Waiting for the host to start…`);return}
  if(m.t==='start'){NET.seat=m.seat|0;$('#setup').hidden=true;$('#game').hidden=false;return}
  if(m.t==='snap'){let g;try{g=JSON.parse(m.g,(k,v)=>v&&typeof v==='object'&&Array.isArray(v.S$)?new Set(v.S$):v)}catch(e){return}
    const sel=G&&G.ui?G.ui.sel:null;g.pending=[];g.popQ=[];g.sim=false;g.netGuest=true;g.busy=false;if(g.ui&&g.ui.p===NET.seat&&sel!=null&&g.ui.sel==null)g.ui.sel=sel;
    G=g;$('#setup').hidden=true;$('#game').hidden=false;render();return}
  if(m.t==='ask'){const opts=(m.options||[]).map((o,i)=>({label:safeHTML(o.label),disabled:o.disabled,primary:o.primary,value:i}));
    if(typeof AUTOPASS!=='undefined'&&NET.seat!=null&&AUTOPASS[NET.seat]&&/with a Classified card\?/.test(String(m.title))){const pi=opts.findIndex(o=>/^\s*Pass\s*$/.test(String(o.label).replace(/<[^>]*>/g,'')));if(pi>=0){guestSend({t:'ans',id:m.id,i:pi,txt:''});return}}
    _netChoose(safeHTML(m.title),opts,{html:safeHTML(m.html)}).then(i=>guestSend({t:'ans',id:m.id,i,txt:String(window.__chooseText||'').slice(0,60)}));return}
  if(m.t==='info'){_netChoose(safeHTML(m.title),[{label:'OK',value:1,primary:true}],{html:safeHTML(m.html)})}
}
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

/* ---------- hooks ---------- */
// On a guest screen nobody decides locally: answers come from the host's questions only
const _netDecider=decider;
decider=function(){if(NET.role==='guest'&&G&&G.netGuest)return null;return _netDecider()};
const _netChoose=choose;
choose=function(title,options,opts){const p=decider();
  if(NET.role==='host'&&/wins RACE/.test(title))netBroadcast({t:'info',title,html:(opts&&opts.html)||''});
  if(isRemote(p)&&!(opts&&opts.pick)&&!/Pass to|wins RACE/.test(title)){const prim=options.find(o=>o.primary&&!o.disabled)||options.find(o=>!o.disabled)||options[0];return netAsk(p,title,options,opts&&opts.html,prim&&prim.value)}
  return _netChoose(title,options,opts)};
const _netHandoff=handoff;
handoff=async function(p,msg){if(isRemote(p)){const h=homeSeat();if(h!=null)G.seat=h;render();return}return _netHandoff(p,msg)};
const _netKeep=chooseKeep;
chooseKeep=async function(p){if(!isRemote(p))return _netKeep(p);const out=[];for(const c of p.hand.slice()){const d=await netAsk(p,`Skip discarding: discard <b>${esc(def(c).name)}</b> for $1?`,[{label:'Discard',value:true},{label:'Keep for next turn',value:false,primary:true}],'',false);if(d)out.push(c)}return out};
const _netHome=homeSeat;
homeSeat=function(){if(NET.role==='guest'&&G&&G.netGuest)return NET.seat;if(!G||!G.players)return null;if(NET.role==='host'){const h=G.players.filter(p=>!p.ai&&!isRemote(p));return h.length===1?h[0].idx:null}return _netHome()};
const _netRender=render;
render=function(){_netRender();if(G&&NET.role==='host')netSnapSoon()};
// guest: every game action goes to the host instead of running here
function netGuestWrap(){for(const fn of NET_ACTS){const orig=window[fn];if(typeof orig!=='function')continue;
  window[fn]=function(...args){if(!(NET.role==='guest'&&G&&G.netGuest))return orig.apply(this,args);
    if(fn==='pickTarget'||fn==='tgtCard'){/* also clear locally so the click feels instant */}
    guestSend({t:'act',fn,args:args.map(a=>a&&typeof a==='object'&&a.uid!=null?{uid:a.uid}:a),sel:G.ui&&G.ui.sel!=null?G.ui.sel:null,ui:G.ui?{cand:G.ui.cand}:null})}}
  const _busy=busy;busy=async function(fn){if(NET.role==='guest'&&G&&G.netGuest){return fn()}return _busy(fn)}}
netGuestWrap();

/* ---------- setup screen ---------- */
(function(){
  const row=document.createElement('div');row.className='row';row.innerHTML=`<button id="netHostB">Host online game</button><button id="netJoinB">Join online game</button>`;
  const box=document.createElement('div');box.id='netBox';
  const st=$('#start').closest('.row');st.after(row);row.after(box);
  $('#netHostB').onclick=()=>{if(NET.role)return;netHost();[...document.querySelectorAll('[id^=who]')].forEach((s,i)=>{if(i>0&&!s.value.startsWith('online'))s.value='online'})};
  $('#netJoinB').onclick=()=>{if(NET.role)return;netJoin()};
})();
