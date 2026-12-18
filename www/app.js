// UI for Al Wahab Frozen. All data lives in one object (S) saved to IndexedDB on this phone.
let S;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = n => 'Rs ' + Math.round(+n || 0).toLocaleString('en-PK');
const rs2 = n => 'Rs ' + (+n || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const num = n => (+n || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const fmtD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' }) : '';
const opt = (v, label, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(label)}</option>`;
const P = id => L.byId(S.products, id), C = id => L.byId(S.customers, id), W = id => L.byId(S.wallets, id);
const thumb = (p, px = 48) => p?.img ? `<img src="${p.img}" alt="" class="th" style="width:${px}px;height:${px}px">`
  : `<span class="th" style="width:${px}px;height:${px}px;font-size:${px * .42}px;background:hsl(${[...(p?.name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) * 47 % 360} 55% 42%)">${esc((p?.name || '?').trim()[0].toUpperCase())}</span>`;
// photo -> small square-ish JPEG data URL (keeps storage + backups light)
const shrink = (file, max = 320) => new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(file);
  im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', .8)); };
  im.onerror = () => rej(Error('Could not read that image')); im.src = u; });
const ver = n => +n ? `v1.${n}` : 'dev'; // cloud build N is shown as version 1.N
const pname = p => p ? `${p.name} (${p.pack})` : '?';
const EXP_CATS = ['Raw materials', 'Rent', 'Electricity', 'Gas', 'Salaries', 'Delivery', 'Fuel', 'Packaging (misc)', 'Repairs', 'Other'];
const IN_CATS = ['Opening balance', 'Capital', 'Other income'];

// ---------- storage ----------
const DB = {
  open: () => new Promise((res, rej) => { const r = indexedDB.open('alwahab', 2);
    r.onupgradeneeded = () => { for (const n of ['kv', 'audio']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }),
  async tx(store, mode, fn) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); },
  getAudio(id) { return this.tx('audio', 'readonly', s => s.get(id)); },
  putAudio(id, blob) { return this.tx('audio', 'readwrite', s => s.put(blob, id)); },
  delAudio(id) { return this.tx('audio', 'readwrite', s => s.delete(id)); },
  async get() { const d = await this.open(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get('state'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
  async put(v) { const d = await this.open(); return new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, 'state'); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
};
const save = () => DB.put(JSON.parse(JSON.stringify(S))).catch(e => toast('Could not save: ' + e.message, true));

function toast(msg, err) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), err ? 4000 : 2500);
}
function act(fn) { try { fn(); save(); render(); } catch (e) { toast(e.message, true); } }

// ---------- bottom sheet form ----------
function sheet(title, body, onSave, saveLabel = 'Save') {
  closeSheet();
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<form class="sheet"><div class="between"><h3>${esc(title)}</h3><button type="button" class="btn alt sm" data-close>✕</button></div>${body}
    ${onSave ? `<div class="btns" style="margin-top:16px"><button class="btn" style="flex:1">${esc(saveLabel)}</button></div>` : ''}</form>`;
  const f = bg.querySelector('form');
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-close]')) closeSheet(); });
  f.addEventListener('submit', e => {
    e.preventDefault();
    try { const keep = onSave(new FormData(f), f); if (keep === true) return; if (keep?.then) { keep.then(k => { if (k !== true) { closeSheet(); save(); render(); } }, err => toast(err.message, true)); return; } closeSheet(); save(); render(); }
    catch (err) { toast(err.message, true); }
  });
  document.body.appendChild(bg);
  return f;
}
const closeSheet = () => document.querySelectorAll('.sheet-bg').forEach(x => x.remove());
const need = (v, msg) => { if (v === '' || v == null) throw Error(msg); return v; };

// ---------- routing (hash, so the phone's back button works) ----------
const TABS = [['orders', '🧾', 'Orders'], ['stock', '📦', 'Stock'], ['money', '💰', 'Money'], ['more', '☰', 'More']];
const ui = { of: 'open', rep: 'month' };
const go = h => { location.hash = h; };
window.addEventListener('hashchange', () => { closeSheet(); render(); });

function render() {
  const [view, id] = (location.hash.slice(1) || 'orders').split('/');
  const tab = TABS.find(t => t[0] === view) ? view : { order: 'orders', product: 'stock', customer: 'more', customers: 'more', products: 'stock', reports: 'more', status: 'more', backup: 'more', settings: 'more', wallet: 'money' }[view] || 'orders';
  $('#nav').innerHTML = TABS.map(([k, i, l]) => `<button class="${k === tab ? 'on' : ''}" data-go="#${k}"><b>${i}</b>${l}</button>`).join('');
  $('#back').hidden = !!TABS.find(t => t[0] === view) || !location.hash;
  const v = V[view] || V.orders;
  const [title, html] = v(id);
  $('#title').textContent = title;
  $('#main').innerHTML = (ui.update ? `<div class="card" style="border-color:var(--ok);background:#eefaf2"><div class="between"><b>⬆ New version ${ver(ui.update.n)} is ready</b><span class="mute">you have ${ver(window.APP_BUILD)}</span></div>
    ${ui.update.notes ? `<div class="mute">${esc(ui.update.notes)}</div>` : ''}<div class="btns" style="margin-top:8px"><button class="btn ok" data-act="installUpdate">Download & install</button><button class="btn alt" data-act="laterUpdate">Later</button></div>
    <div class="mute" style="margin-top:8px">Download slow or blocked? Try ${MIRRORS.map((m, i) => `<button class="chip" style="padding:3px 10px" data-act="installUpdate" data-m="${i}">mirror ${i + 1}</button>`).join(' · ')}</div></div>` : '') + html;
  window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
  const a = e.target.closest('[data-act]'); if (a && A[a.dataset.act]) A[a.dataset.act](a.dataset, a);
});
$('#back').onclick = () => history.back();

const V = {}, A = {};
const statusTag = s => `<span class="tag ${s}">${{ new: 'New', packed: 'Packed', out: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' }[s]}</span>`;
const empty = t => `<div class="empty">${t}</div>`;

// ================= ORDERS =================
V.orders = () => {
  const f = ui.of;
  let list = S.orders.filter(o => f === 'all' || (f === 'open' ? L.OPEN.includes(o.status) : o.status === f));
  list = f === 'open' ? list.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id) : list.sort((a, b) => b.id - a.id);
  const chips = [['open', 'Open'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled'], ['all', 'All']]
    .map(([k, l]) => `<button class="chip ${k === f ? 'on' : ''}" data-act="ofilter" data-k="${k}">${l}</button>`).join('');
  const t = L.today();
  return [S.settings.bizName, `${hero()}${playerCard()}<div class="btns" style="margin-bottom:12px"><button class="btn gold" style="flex:1" data-act="newOrder">＋ New order</button><button class="btn wa" data-act="waOrderNew">📋 From WhatsApp</button></div>${quietCard()}
    <div class="chips">${chips}</div>
    <div class="list">${list.map(o => {
      const c = C(o.customerId);
      return `<div class="card" data-go="#order/${o.id}"><div class="between"><b>#${o.no} · ${esc(c?.name)}</b>${statusTag(o.status)}</div>
      <div class="mute">${o.status === 'delivered' ? 'Delivered ' + fmtD(o.deliveredOn) : 'Due ' + fmtD(o.due)}${L.OPEN.includes(o.status) && o.due < t ? ' <b class="neg">· late</b>' : ''}${c?.type === 'bulk' ? ' · bulk' : ''}</div>
      <div class="between"><span class="mute">${o.items.map(i => `${i.qty}× ${esc(P(i.productId)?.name)}`).join(', ')}</span><b>${rs(L.orderTotal(o))}</b></div></div>`;
    }).join('') || empty('No orders here yet.')}</div>`];
};
const QUOTES = ['Every order delivered is a promise kept.', 'Small sales every day build a big business.', 'Quality you can taste, profit you can count.',
  'Consistency beats intensity. Keep going!', 'Your hard work today feeds families tomorrow.', 'What gets measured gets managed.', 'One more happy customer today.',
  'Start where you are. Use what you have. Do what you can.', 'Honest trade brings barakah.', 'Great businesses are built one pack at a time.'];
function hero() {
  const t = L.today(), r = L.report(S, t, t), open = S.orders.filter(o => L.OPEN.includes(o.status)).length, goal = +S.settings.dailyTarget || 0;
  const pct = goal ? Math.min(100, Math.round(r.sales / goal * 100)) : 0, day = Math.floor(Date.now() / 864e5);
  return `<div class="hero"><div class="bism">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div><div class="biz">${esc(S.settings.bizName)}</div>
    <div class="stats"><div class="stat"><span>Today's sales</span><b>${rs(r.sales)}</b></div><div class="stat"><span>Today's profit</span><b>${rs(r.gross)}</b></div><div class="stat"><span>Open orders</span><b>${open}</b></div></div>
    ${goal ? `<div class="goal"><div class="between" style="font-size:12px;color:#c9d6e6;margin-bottom:5px"><span>Daily goal ${rs(goal)}</span><b style="color:var(--gold2)">${pct}%${pct >= 100 ? ' 🎉' : ''}</b></div><div class="track"><div class="fill" style="width:${pct}%"></div></div></div>`
      : `<div class="goal" style="text-align:center"><button class="btn sm" style="background:rgba(255,255,255,.14);box-shadow:none" data-go="#settings">🎯 Set a daily sales goal</button></div>`}
    <div class="quote">“${QUOTES[day % QUOTES.length]}”</div></div>`;
}
// ---------- Quran player: Surah Rahman & Baqarah with Urdu translation as MP3 (archive.org), the YouTube versions as video, + your own saved MP3s ----------
const URDU = [['55', 'Surah Ar-Rahman', 'الرحمن', 'https://archive.org/download/HolyQuranWithUrduTranslation/055s-Rahman.mp3'],
  ['2', 'Surah Al-Baqarah', 'البقرة', 'https://archive.org/download/HolyQuranWithUrduTranslation/002s-Baqarah.mp3']]; // archive.org "Holy Quran with Urdu Translation" 
const YT = [['rdF2aV1YwCM', 'Surah Ar-Rahman', 'الرحمن', 'With Urdu translation · Quran For Kids'], ['De8PxXD2nCQ', 'Surah Al-Baqarah', 'البقرة', 'With Urdu translation · The Quran DVD']];
const audio = new Audio(); audio.preload = 'none';
const pl = { err: '', loaded: '', yt: '' }; // loaded: saved track now in the audio element; yt: video now in the dock
const plPrefs = () => { const p = S.settings.player ||= { track: 'ur:55', repeat: false }; if (!/^(ur|yt|my):/.test(p.track || '') || p.track === 'yt:' + YT[0][0] && !p.chosenVideo) p.track = 'ur:55'; return p; };
const myTracks = () => S.settings.myTracks ||= [];
const mmss = t => isFinite(t) ? `${Math.floor(t / 3600) ? Math.floor(t / 3600) + ':' + String(Math.floor(t % 3600 / 60)).padStart(2, '0') : Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00';
function plInfo(key = plPrefs().track) {
  const [kind, id] = key.split(':'), ar = n => `<span style="font-family:'Noto Naskh Arabic',serif">${n}</span>`;
  if (kind === 'my') { const m = myTracks().find(x => x.id === +id); return m ? { title: esc(m.name), sub: m.kind === 'file' ? 'Saved on this phone · plays offline' : 'Your link', my: m } : null; }
  if (kind === 'ur') { const u = URDU.find(x => x[0] === id) || URDU[0]; return { title: `${u[1]} ${ar(u[2])}`, sub: 'With Urdu translation', url: u[3] }; }
  const y = YT.find(x => x[0] === id) || YT[0];
  return { title: `${y[1]} ${ar(y[2])}`, sub: y[3], yt: y[0] };
}
function playerCard() {
  const p = plPrefs(), info = plInfo() || plInfo(p.track = 'ur:55'), playing = info.yt ? pl.yt === info.yt : !audio.paused;
  return `<div class="card player"><div class="row"><button class="pbtn" data-act="plToggle" aria-label="${playing ? 'Stop' : 'Play'}">${playing ? (info.yt ? '■' : '❚❚') : '▶'}</button>
    <div class="grow"><div style="font-weight:700">${info.title}</div><div class="mute">${esc(info.sub)}${pl.err ? ` · <span class="neg">${esc(pl.err)}</span>` : ''}</div>
      ${info.yt ? `<div class="mute" style="font-size:11.5px;margin-top:6px">${playing ? 'Playing in the player at the bottom — keeps going while you use the app.' : 'Tap ▶ to play (needs internet).'}</div>`
      : `<div class="ptrack" data-act="plSeek"><div class="pfill" id="pfill" style="width:${audio.duration ? audio.currentTime / audio.duration * 100 : 0}%"></div></div>
      <div class="between mute" style="font-size:11.5px"><span id="pcur">${mmss(audio.currentTime)}</span><span id="pdur">${mmss(audio.duration)}</span></div>`}</div></div>
    <select data-pl="track" style="margin-top:8px;padding:8px"><optgroup label="With Urdu translation (MP3)">${URDU.map(x => opt('ur:' + x[0], `${x[1]} — Urdu`, p.track)).join('')}</optgroup>
      <optgroup label="YouTube video">${YT.map(x => opt('yt:' + x[0], `${x[1]} — Urdu (video)`, p.track)).join('')}</optgroup>
      ${myTracks().length ? `<optgroup label="My recitations">${myTracks().map(m => opt('my:' + m.id, m.name, p.track)).join('')}</optgroup>` : ''}</select>
    <div class="btns" style="margin-top:8px"><button class="btn alt sm" data-act="plRepeat">${p.repeat ? '🔁 Repeat: on' : '🔁 Repeat: off'}</button>
      <button class="btn alt sm" data-act="plAdd">＋ Add my recitation</button>${p.track.startsWith('my:') ? `<button class="btn danger sm" data-act="plRemove">Remove</button>` : ''}</div></div>`;
}
const plRefresh = () => { if ((location.hash.slice(1) || 'orders') === 'orders') { const c = $('.player'); if (c) c.outerHTML = playerCard(); } };
// the YouTube player sits in a dock above the tab bar, outside the page content, so it keeps playing across screens
function ytDock(id) {
  let d = $('#ytdock');
  if (!id) { d?.remove(); pl.yt = ''; document.body.classList.remove('docked'); return; }
  const y = YT.find(x => x[0] === id), rep = plPrefs().repeat ? `&loop=1&playlist=${id}` : '';
  if (!d) { d = document.createElement('div'); d.id = 'ytdock'; document.body.appendChild(d); }
  d.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1${rep}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="${esc(y[1])}"></iframe>
    <div class="grow" style="min-width:0"><b style="font-size:13.5px">${esc(y[1])}</b><div class="mute" style="font-size:11.5px">Urdu translation</div>
      <a class="mute" style="font-size:11.5px" href="https://www.youtube.com/watch?v=${id}" target="_blank">Open in YouTube</a></div>
    <button class="btn alt sm" data-act="plStop" aria-label="Close player">✕</button>`;
  pl.yt = id; document.body.classList.add('docked');
}
async function plLoad() { // put the chosen saved track into the audio element (files come from IndexedDB)
  const p = plPrefs(), info = plInfo(); if (!info?.my && !info?.url) return false;
  if (pl.loaded === p.track) return true;
  if (info.url) audio.src = info.url;
  else if (info.my.kind === 'file') { const blob = await DB.getAudio(info.my.id); if (!blob) { pl.err = 'File missing — add it again'; return false; } audio.src = URL.createObjectURL(blob); }
  else audio.src = info.my.url;
  pl.loaded = p.track; return true;
}
async function plPlay() {
  pl.err = ''; const info = plInfo();
  if (info?.yt) { audio.pause(); ytDock(info.yt); plRefresh(); return; }
  ytDock(null);
  if (await plLoad()) audio.play().catch(() => { pl.err = 'Could not play'; plRefresh(); });
  plRefresh();
}
A.plStop = () => { ytDock(null); plRefresh(); };
A.plToggle = () => { const info = plInfo(); if (info?.yt) { if (pl.yt === info.yt) A.plStop(); else plPlay(); } else if (audio.paused) plPlay(); else audio.pause(); };
A.plRepeat = () => { const p = plPrefs(); p.repeat = !p.repeat; save(); if (pl.yt) ytDock(pl.yt); plRefresh(); };
A.plSeek = (d, el) => { if (!audio.duration) return; const r = el.getBoundingClientRect(); audio.currentTime = (window.event.clientX - r.left) / r.width * audio.duration; };
A.plAdd = () => {
  const f = sheet('Add my recitation', `<p class="mute">Save an MP3 from your phone. It stays in the app and plays without internet. Or paste a link to an MP3.</p>
    <label>Name</label><input name="name" placeholder="e.g. Surah Rahman — PTV (Urdu)">
    <label>MP3 file from this phone</label><label class="btn alt" style="margin:0;color:var(--pri);text-align:center">🎵 Choose MP3 file<input type="file" name="file" accept="audio/*" hidden></label><div id="fname" class="mute" style="margin-top:6px"></div>
    <label>…or MP3 link</label><input name="url" inputmode="url" placeholder="https://…mp3">`, async (fd, form) => {
    const file = form.file.files[0], url = fd.get('url').trim();
    if (!file && !/^https?:\/\//.test(url)) throw Error('Choose an MP3 file or paste a link');
    const m = { id: L.nid(S), name: fd.get('name').trim() || (file ? file.name.replace(/\.[^.]+$/, '') : 'My recitation'), kind: file ? 'file' : 'url', url: file ? '' : url };
    if (file) { try { await DB.putAudio(m.id, file); } catch (e) { toast('Could not save the file: ' + e.message, true); return; } }
    myTracks().push(m); plPrefs().track = 'my:' + m.id; save(); closeSheet(); toast('Saved to My recitations'); plPlay(); render();
    return true;
  }, 'Save');
  f.file.addEventListener('change', () => { const x = f.file.files[0]; if (!x) return; f.querySelector('#fname').textContent = `${x.name} · ${(x.size / 1048576).toFixed(1)} MB`; if (!f.name.value) f.name.value = x.name.replace(/\.[^.]+$/, ''); });
};
A.plRemove = () => {
  const p = plPrefs(), m = plInfo()?.my; if (!m || !confirm(`Remove "${m.name}" from My recitations?`)) return;
  audio.pause(); pl.loaded = ''; S.settings.myTracks = myTracks().filter(x => x !== m); DB.delAudio(m.id).catch(() => {}); p.track = 'ur:55'; save(); render();
};
document.addEventListener('change', e => {
  const k = e.target.dataset?.pl; if (!k) return;
  const p = plPrefs(); p[k] = e.target.value; p.chosenVideo = p.track.startsWith('yt:'); save(); if (pl.yt || !audio.paused) plPlay(); else plRefresh();
});
['play', 'pause', 'loadedmetadata'].forEach(ev => audio.addEventListener(ev, plRefresh));
audio.addEventListener('timeupdate', () => { const f = $('#pfill'); if (!f) return;
  f.style.width = (audio.duration ? audio.currentTime / audio.duration * 100 : 0) + '%'; $('#pcur').textContent = mmss(audio.currentTime); $('#pdur').textContent = mmss(audio.duration); });
audio.addEventListener('error', () => { if (audio.src) { pl.err = 'Could not load — check internet'; pl.loaded = ''; plRefresh(); } });
audio.addEventListener('ended', () => { if (plPrefs().repeat) { audio.currentTime = 0; audio.play(); } else plRefresh(); });

A.ofilter = d => { ui.of = d.k; render(); };
A.newOrder = () => orderForm();
A.waOrderNew = () => orderForm(null, null, true);
function quietCard() {
  const q = L.quietCustomers(S, L.today()); if (!q.length) return '';
  return `<div class="card" style="border-color:#fde68a;background:#fffbeb"><div class="between"><b>😴 Haven't ordered lately</b><span class="tag" style="background:#fef3c7;color:#92400e">${q.length}</span></div>
    <div class="mute" style="margin-bottom:4px">Regulars who usually order often. A friendly message brings them back.</div>
    ${q.slice(0, ui.quietAll ? 50 : 3).map(x => `<div class="between" style="padding:8px 0;border-top:1px solid #fde68a"><div data-go="#customer/${x.c.id}" style="cursor:pointer"><b>${esc(x.c.name)}</b>
      <div class="mute">Last order ${x.since} days ago · usually every ${x.gap} day${x.gap > 1 ? 's' : ''}</div></div>
      <div class="btns" style="flex-wrap:nowrap"><button class="btn wa sm" data-act="nudge" data-c="${x.c.id}">Message</button><button class="btn alt sm" data-act="snooze" data-c="${x.c.id}" title="Hide for 2 weeks">✕</button></div></div>`).join('')}
    ${q.length > 3 && !ui.quietAll ? `<button class="chip" data-act="quietAll">Show all ${q.length}</button>` : ''}</div>`;
}
A.quietAll = () => { ui.quietAll = true; render(); };
A.snooze = d => act(() => { C(d.c).snoozeUntil = L.addDays(L.today(), 14); });
A.nudge = d => {
  const c = C(d.c), last = S.orders.filter(o => o.customerId === c.id && o.status === 'delivered').sort((a, b) => b.id - a.id)[0];
  const usual = last ? last.items.map(i => `${i.qty}× ${P(i.productId)?.name}`).join(', ') : '';
  openWA(c.phone, `Assalam o Alaikum ${c.name}! 😊\nHope you're well. Fresh stock is ready at *${S.settings.bizName}*.${usual ? `\nShall we deliver your usual — ${usual}?` : ''}\nJust reply and we'll bring it today, In sha Allah.`);
  c.snoozeUntil = L.addDays(L.today(), 7); save(); render();
};

function orderForm(o, again, paste) { // again: a past order to repeat; paste: open the WhatsApp box
  if (!S.products.length) return toast('Add a product first (Stock → Products)', true);
  const cur = o ? Object.fromEntries(o.items.map(i => [i.productId, i])) : {};
  const f = sheet(o ? `Edit order #${o.no}` : 'New order', `
    ${o ? '' : `<div class="card" style="margin:8px 0 4px;padding:10px;background:#f0fdf4;border-color:#bbf7d0"><div class="between"><b>📋 Order from WhatsApp</b><button type="button" class="chip" data-wa-toggle>${paste ? 'Hide' : 'Paste message'}</button></div>
      <div id="wabox" ${paste ? '' : 'hidden'}><textarea name="watext" rows="4" placeholder="Paste the customer's message, e.g.&#10;2 shami, 1 aloo paratha, 3 fries&#10;0300 1234567" style="margin-top:8px"></textarea>
      <button type="button" class="btn wa sm" data-wa-fill style="margin-top:8px">Fill order</button><div id="wares" class="mute" style="margin-top:6px"></div></div></div>`}
    <label>Customer — type phone number or name</label>
    <input name="cq" inputmode="search" autocomplete="off" placeholder="03xx xxxxxxx or name" value="${o ? esc(C(o.customerId)?.name) : ''}">
    <input type="hidden" name="customerId" value="${o?.customerId || ''}"><div id="csug"></div>
    <div id="nc" hidden><div class="two"><div><label>Name</label><input name="cname"></div><div><label>Phone</label><input name="cphone" inputmode="tel"></div></div>
      <label>Address</label><input name="caddr"><label>Type</label><select name="ctype">${opt('retail', 'Household (retail price)')}${opt('bulk', 'Bulk buyer (bulk price)')}</select></div>
    <label>Items</label><div class="grid">${S.products.map(p => `<div class="tile" data-p="${p.id}"><div class="row">${thumb(p, 44)}<b class="grow">${esc(p.name)}</b></div><div class="mute">${esc(p.pack)} · <span class="pr"></span> · stock ${p.stock}</div>
      <div class="step"><button type="button" data-d="-1">−</button><input name="q_${p.id}" type="number" min="0" inputmode="numeric" value="${cur[p.id]?.qty || 0}"><button type="button" data-d="1">＋</button></div></div>`).join('')}</div>
    <div class="two"><div><label>Delivery date</label><input type="date" name="due" value="${o?.due || L.today()}"></div><div><label>Delivery charge (customer pays)</label><input type="number" name="delivery" inputmode="decimal" value="${o ? o.delivery || 0 : S.settings.defaultDelivery ?? 50}"></div></div>
    <div id="dnote" style="margin-top:6px"></div>
    <div class="two"><div><label>Discount</label><input type="number" name="discount" inputmode="decimal" value="${o?.discount || 0}"></div><div><label>Rider fee (you pay)</label><input type="number" name="riderCost" inputmode="decimal" value="${o?.riderCost || 0}"></div></div>
    <label>Note</label><input name="note" value="${esc(o?.note)}">
    <div class="card" style="margin-top:12px"><div class="between"><span>Total</span><span class="big" id="otot">Rs 0</span></div></div>`,
  fd => {
    let cid = fd.get('customerId');
    need(cid, 'Pick a customer');
    let added = null;
    if (cid === 'new') {
      const phone = fd.get('cphone').trim(), dup = phone && S.customers.find(c => L.phoneKey(c.phone) === L.phoneKey(phone));
      if (dup) throw Error(`${dup.name} already has this number. Type it in the customer box to pick them.`);
      added = { id: L.nid(S), name: need(fd.get('cname').trim(), 'Enter the customer name'), phone, address: fd.get('caddr').trim(), type: fd.get('ctype') };
      S.customers.push(added); cid = added.id;
    }
    try {
    const isBulk = C(cid).type === 'bulk';
    const items = S.products.map(p => ({ productId: p.id, qty: Math.max(0, Math.floor(+fd.get('q_' + p.id) || 0)),
      price: o && cur[p.id] && +o.customerId === +cid ? cur[p.id].price : (isBulk ? p.bulk : p.retail) }));
    const data = { customerId: +cid, items, due: fd.get('due'), delivery: fd.get('delivery'), discount: fd.get('discount'), riderCost: fd.get('riderCost'), note: fd.get('note') };
    if (o) { const x = L.newOrder({ ...S, orders: [], seq: 0 }, data); Object.assign(o, { items: x.items, due: x.due, delivery: x.delivery, discount: x.discount, riderCost: x.riderCost, note: x.note, customerId: x.customerId }); toast('Order updated'); }
    else { const x = L.newOrder(S, data); toast(`Order #${x.no} saved`); go('#order/' + x.id); }
    } catch (e) { if (added) S.customers = S.customers.filter(c => c !== added); throw e; }
  }, o ? 'Save changes' : 'Save order');
  let typedDelivery = !!o; // an existing order keeps its own charge
  const freeOver = +(S.settings.freeDeliveryOver ?? 3000) || 0, baseDelivery = +(S.settings.defaultDelivery ?? 50) || 0;
  const upd = () => {
    const cid = f.customerId.value, bulk = cid === 'new' ? f.ctype.value === 'bulk' : C(cid)?.type === 'bulk';
    f.querySelector('#nc').hidden = cid !== 'new';
    let t = 0;
    f.querySelectorAll('.tile').forEach(el => {
      const p = P(el.dataset.p), q = +f['q_' + p.id].value || 0, pr = bulk ? p.bulk : p.retail;
      el.querySelector('.pr').textContent = pr ? rs(pr) : 'no price'; el.classList.toggle('has', q > 0); t += q * pr;
    });
    const free = freeOver > 0 && t >= freeOver;
    if (!typedDelivery) f.delivery.value = free ? 0 : baseDelivery;
    f.querySelector('#dnote').innerHTML = free && +f.delivery.value === 0 ? `<span class="tag profit">🎁 Free delivery (order over ${rs(freeOver)})</span>`
      : freeOver > 0 && t > 0 && !typedDelivery ? `<span class="mute">Free delivery from ${rs(freeOver)} — ${rs(freeOver - t)} more</span>` : '';
    f.querySelector('#otot').textContent = rs(t + (+f.delivery.value || 0) - (+f.discount.value || 0));
  };
  f.delivery.addEventListener('input', () => { typedDelivery = true; });
  // customer search: phone digits or name, from previous records
  const sug = f.querySelector('#csug');
  const pick = c => { f.customerId.value = c.id; f.cq.value = `${c.name}${c.phone ? ' · ' + c.phone : ''}`; showPicked(); upd(); };
  const showPicked = () => { const c = C(f.customerId.value); if (!c) return;
    const b = L.customerBalance(S, c.id);
    sug.innerHTML = `<div class="card" style="margin:8px 0 0;border-color:#bbf7d0;background:#f0fdf4"><div class="between"><b>✓ ${esc(c.name)}</b><span class="tag">${c.type === 'bulk' ? 'bulk price' : 'household'}</span></div>
      <div class="mute">${esc(c.phone)}${c.address ? ' · ' + esc(c.address) : ''}</div>${b > 0 ? `<div class="neg mute">Owes ${rs(b)} from before</div>` : ''}</div>`; };
  const search = () => {
    const q = f.cq.value.trim(); f.customerId.value = '';
    if (!q) { sug.innerHTML = ''; upd(); return; }
    const found = L.findCustomers(S, q).slice(0, 5), digits = L.phoneKey(q), isPhone = /^[\d\s+()-]+$/.test(q);
    if (isPhone && digits.length >= 10 && found.length === 1 && L.phoneKey(found[0].phone) === digits) return pick(found[0]); // full number known: pick it
    sug.innerHTML = found.map(c => `<div class="card" data-cpick="${c.id}" style="margin:8px 0 0;padding:10px 12px;cursor:pointer"><div class="between"><b>${esc(c.name)}</b><span class="mute">${esc(c.phone)}</span></div>${c.address ? `<div class="mute">${esc(c.address)}</div>` : ''}</div>`).join('')
      + `<div class="card" data-cnew style="margin:8px 0 0;padding:10px 12px;cursor:pointer;border-style:dashed"><b>＋ New customer</b> <span class="mute">${esc(q)}</span></div>`;
    upd();
  };
  f.cq.addEventListener('input', search);
  sug.addEventListener('click', e => {
    const c = e.target.closest('[data-cpick]'); if (c) return pick(C(c.dataset.cpick));
    if (e.target.closest('[data-cnew]')) {
      const q = f.cq.value.trim(), isPhone = /^[\d\s+()-]+$/.test(q);
      f.customerId.value = 'new'; f.cphone.value = isPhone ? q : ''; f.cname.value = isPhone ? '' : q; sug.innerHTML = ''; upd();
      (isPhone ? f.cname : f.cphone).focus();
    }
  });
  if (o) showPicked();
  f.querySelector('[data-wa-toggle]')?.addEventListener('click', e => { const b = f.querySelector('#wabox'); b.hidden = !b.hidden; e.target.textContent = b.hidden ? 'Paste message' : 'Hide'; if (!b.hidden) f.watext.focus(); });
  f.querySelector('[data-wa-fill]')?.addEventListener('click', () => {
    const r = L.parseOrderText(S, f.watext.value), res = f.querySelector('#wares');
    if (!r.items.length && !r.phone) { res.innerHTML = '<span class="neg">Couldn\'t find any of your products in that message.</span>'; return; }
    S.products.forEach(p => { f['q_' + p.id].value = 0; });
    r.items.forEach(i => { f['q_' + i.productId].value = i.qty; });
    if (r.phone && !f.customerId.value) { const known = S.customers.find(c => L.phoneKey(c.phone) === r.phone); if (known) pick(known); else { f.cq.value = r.phone; search(); } }
    res.innerHTML = `<span class="pos">✓ Filled ${r.items.map(i => `${i.qty}× ${esc(P(i.productId).name)}`).join(', ') || 'customer'}</span>`
      + (r.unknown.length ? `<div class="warn">Couldn't read: ${r.unknown.map(esc).join(' · ')}</div>` : '') + '<div>Check the items below, then save.</div>';
    upd();
  });
  if (again) { again.items.forEach(i => { if (f['q_' + i.productId]) f['q_' + i.productId].value = i.qty; }); pick(C(again.customerId)); }
  f.addEventListener('input', upd);
  f.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b) return; const i = b.parentNode.querySelector('input'); i.value = Math.max(0, (+i.value || 0) + +b.dataset.d); upd(); });
  upd();
}

V.order = id => {
  const o = L.byId(S.orders, id); if (!o) return ['Order', empty('Order not found')];
  const c = C(o.customerId), tot = L.orderTotal(o), paid = L.orderPaid(S, o), done = o.status === 'delivered';
  const next = { new: ['packed', 'Mark packed'], packed: ['out', 'Out for delivery'] }[o.status];
  const cost = o.items.reduce((a, i) => a + i.qty * (done ? i.cost : L.packCost(S, i.productId)), 0) + (+o.riderCost || 0);
  return [`Order #${o.no}`, `
    <div class="card"><div class="between"><b>${esc(c?.name)}</b>${statusTag(o.status)}</div>
      <div class="mute">${esc(c?.phone)}${c?.address ? ' · ' + esc(c.address) : ''}</div>
      <div class="mute">Ordered ${fmtD(o.date)} · ${done ? 'Delivered ' + fmtD(o.deliveredOn) : 'Due ' + fmtD(o.due)}</div>${o.note ? `<div style="margin-top:4px">📝 ${esc(o.note)}</div>` : ''}</div>
    <div class="card"><table><tr><th>Item</th><th class="n">Qty</th><th class="n">Price</th><th class="n">Amount</th></tr>
      ${o.items.map(i => `<tr><td>${esc(pname(P(i.productId)))}</td><td class="n">${i.qty}</td><td class="n">${num(i.price)}</td><td class="n">${num(i.qty * i.price)}</td></tr>`).join('')}
      ${o.delivery ? `<tr><td colspan="3">Delivery charge</td><td class="n">${num(o.delivery)}</td></tr>` : ''}
      ${o.discount ? `<tr><td colspan="3">Discount</td><td class="n">−${num(o.discount)}</td></tr>` : ''}
      <tr><td colspan="3"><b>Total</b></td><td class="n"><b>${rs(tot)}</b></td></tr></table></div>
    <div class="card"><div class="between"><span>${done ? 'Cost' : 'Estimated cost'} (items + rider)</span><span>${rs(cost)}</span></div>
      <div class="between"><span>${done ? 'Profit' : 'Estimated profit'}</span><b class="${tot - cost >= 0 ? 'pos' : 'neg'}">${rs(tot - cost)}</b></div>
      ${done ? `<div class="between"><span>Received at delivery</span><span>${rs(paid)}</span></div>` : ''}</div>
    <div class="btns">
      ${next ? `<button class="btn alt" data-act="ostatus" data-id="${o.id}" data-s="${next[0]}">${next[1]}</button>` : ''}
      ${L.OPEN.includes(o.status) ? `<button class="btn ok" data-act="deliver" data-id="${o.id}">✓ Delivered</button><button class="btn alt" data-act="editOrder" data-id="${o.id}">Edit</button>` : ''}
      <button class="btn wa" data-act="waOrder" data-id="${o.id}">WhatsApp invoice</button>
      ${L.OPEN.includes(o.status) ? `<button class="btn bad" data-act="ostatus" data-id="${o.id}" data-s="cancelled">Cancel order</button>` : ''}
    </div><div class="btns" style="margin-top:18px;justify-content:center"><button class="btn danger sm" data-act="delOrder" data-id="${o.id}">🗑 Delete order</button></div>`];
};
A.ostatus = d => { if (d.s === 'cancelled' && !confirm('Cancel this order?')) return; act(() => { L.byId(S.orders, d.id).status = d.s; }); };
A.delOrder = d => {
  const o = L.byId(S.orders, d.id);
  if (!confirm(o.status === 'delivered' ? `Delete order #${o.no}? Its packs go back into stock and its payment (and rider fee) are removed from Money.` : `Delete order #${o.no}?`)) return;
  act(() => L.deleteOrder(S, o.id)); toast('Order deleted'); history.back();
};
A.editOrder = d => orderForm(L.byId(S.orders, d.id));
A.deliver = d => {
  const o = L.byId(S.orders, d.id), tot = L.orderTotal(o), rider = S.wallets.find(w => /rider/i.test(w.name));
  const f = sheet(`Deliver order #${o.no}`, `<p class="mute">Stock leaves the freezer now. Whatever isn't received goes to ${esc(C(o.customerId)?.name)}'s khata.</p>
    <label>Amount received now</label><input type="number" name="paid" inputmode="decimal" value="${tot}">
    <label>Received into</label><select name="walletId">${S.wallets.map(w => opt(w.id, w.name, rider?.id)).join('')}</select>
    ${o.riderCost ? `<p class="mute">Rider fee ${rs(o.riderCost)} is paid out of this wallet.</p>` : ''}
    <label>Date</label><input type="date" name="date" value="${L.today()}">
    <p id="kh" class="mute"></p>`, fd => {
    const short = o.items.filter(i => P(i.productId).stock < i.qty);
    if (short.length && !confirm(`Not enough stock for ${short.map(i => P(i.productId).name).join(', ')}. Deliver anyway (stock goes negative)?`)) return true;
    L.deliver(S, o.id, fd.get('paid'), fd.get('walletId'), fd.get('date'));
    toast('Delivered');
  }, 'Confirm delivery');
  const u = () => { const r = tot - (+f.paid.value || 0); f.querySelector('#kh').textContent = r > 0 ? `${rs(r)} will go to khata.` : ''; };
  f.addEventListener('input', u); u();
};
function invoiceText(o) {
  const c = C(o.customerId), bal = L.customerBalance(S, c.id);
  return [`*${S.settings.bizName}*`, `Order #${o.no} · ${fmtD(o.status === 'delivered' ? o.deliveredOn : o.due)}`, '',
    ...o.items.map(i => `${pname(P(i.productId))} × ${i.qty} @ ${num(i.price)} = ${num(i.qty * i.price)}`),
    ...(o.delivery ? [`Delivery: ${num(o.delivery)}`] : []), ...(o.discount ? [`Discount: −${num(o.discount)}`] : []),
    `*Total: ${rs(L.orderTotal(o))}*`,
    ...(o.status === 'delivered' ? [`Received: ${rs(L.orderPaid(S, o))}`, ...(bal > 0 ? [`Your total balance due: ${rs(bal)}`] : [])] : []),
    '', 'Thank you!' + (S.settings.phone ? ` · ${S.settings.phone}` : '')].join('\n');
}
const openWA = (phone, text) => { if (!String(phone || '').replace(/\D/g, '')) return toast('This customer has no phone number', true); window.open(L.waLink(phone, text), '_blank'); };
A.waOrder = d => { const o = L.byId(S.orders, d.id); openWA(C(o.customerId)?.phone, invoiceText(o)); };

// ================= STOCK =================
const profitOf = p => { const full = (+p.cost || 0) + (+S.settings.overheadPerPack || 0); return { full, retail: p.retail - full, bulk: p.bulk - full }; };
const profitTag = p => !(p.cost > 0 && p.retail > 0) ? '' : (x => `<span class="tag ${x >= 0 ? 'profit' : 'loss'}">${x >= 0 ? 'Profit' : 'Loss'} ${rs(Math.abs(x))}/pack</span>`)(profitOf(p).retail);
V.stock = () => ['Stock', `
  <div class="btns" style="margin-bottom:12px"><button class="btn gold" style="flex:1" data-act="addPacks">＋ Add packs made</button><button class="btn alt" data-act="productForm">＋ Product</button></div>
  <div class="btns" style="margin-bottom:12px"><button class="btn wa" style="flex:1" data-act="priceList">📤 Share price list</button><button class="btn wa" style="flex:1" data-go="#status">📲 Status maker</button></div>
  <div class="list">${S.products.map(p => `<div class="card" data-go="#product/${p.id}"><div class="between"><span class="row">${thumb(p, 52)}<span><b>${esc(p.name)}</b> <span class="mute">${esc(p.pack)}</span>
      <div style="margin-top:4px">${p.retail > 0 ? `<span class="mute">${rs(p.retail)}</span> ` : ''}${profitTag(p)}</div></span></span>
    <span style="text-align:right"><span class="big ${p.stock <= (p.lowAt || 0) ? 'neg' : ''}">${p.stock}</span><div class="mute">packs</div></span></div>
    ${p.stock <= (p.lowAt || 0) ? '<div class="neg mute" style="margin-top:6px">⚠ Low stock</div>' : ''}${p.retail > 0 && p.cost > 0 ? '' : '<div class="warn mute" style="margin-top:6px">Tap to set price and cost</div>'}</div>`).join('') || empty('No products')}</div>`];
V.products = V.stock;

// ---------- price list: an image with photos (for WhatsApp status) or a text message ----------
const plItems = bulk => S.products.filter(p => (bulk ? p.bulk : p.retail) > 0);
function priceText(bulk, offer = '') {
  const free = +(S.settings.freeDeliveryOver ?? 3000) || 0;
  return [`*${S.settings.bizName}*`, `${bulk ? 'Wholesale' : ''} Price list${bulk ? ' (shops & bulk)' : ''} 🧊`.trim(), '',
    ...plItems(bulk).map(p => `• ${p.name} (${p.pack}) — *${rs(bulk ? p.bulk : p.retail)}*`), '', ...(offer ? [`🎉 *${offer}*`, ''] : []),
    free ? `🚚 Free delivery on orders of ${rs(free)} or more` : '', `📞 Order on WhatsApp${S.settings.phone ? ': ' + S.settings.phone : ''}`].filter((x, i, a) => x || a[i - 1]).join('\n');
}
async function priceImage(bulk, offer = '') {
  const items = plItems(bulk), W = 1080, row = 150, top = 300, H = top + items.length * row + 190 + (offer ? 110 : 0), c = document.createElement('canvas');
  c.width = W; c.height = H; const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#0b2545'); bg.addColorStop(1, '#13406b'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.fillStyle = '#f3dfa2'; g.font = '56px "Noto Naskh Arabic", serif'; g.fillText('بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ', W / 2, 95);
  g.fillStyle = '#fff'; g.font = '700 58px system-ui, sans-serif'; g.fillText(S.settings.bizName, W / 2, 185);
  g.fillStyle = '#c9d6e6'; g.font = '34px system-ui, sans-serif'; g.fillText(bulk ? 'Wholesale price list' : 'Price list', W / 2, 240);
  const img = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  for (const [k, p] of items.entries()) {
    const y = top + k * row;
    g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.roundRect(50, y, W - 100, row - 20, 26); g.fill();
    const pic = p.img && await img(p.img);
    g.save(); g.beginPath(); g.roundRect(70, y + 10, 110, 110, 20); g.clip();
    if (pic) { const sc = Math.max(110 / pic.width, 110 / pic.height); g.drawImage(pic, 125 - pic.width * sc / 2, y + 65 - pic.height * sc / 2, pic.width * sc, pic.height * sc); }
    else { g.fillStyle = '#c8a24a'; g.fillRect(70, y + 10, 110, 110); g.fillStyle = '#fff'; g.font = '700 54px system-ui'; g.fillText(p.name[0].toUpperCase(), 125, y + 85); }
    g.restore();
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '600 42px system-ui, sans-serif'; g.fillText(p.name, 210, y + 62);
    g.fillStyle = '#c9d6e6'; g.font = '32px system-ui, sans-serif'; g.fillText(p.pack, 210, y + 105);
    g.textAlign = 'right'; g.fillStyle = '#f3dfa2'; g.font = '700 48px system-ui, sans-serif'; g.fillText(rs(bulk ? p.bulk : p.retail), W - 80, y + 82); g.textAlign = 'center';
  }
  let fy = top + items.length * row + 50;
  if (offer) { g.fillStyle = '#c8a24a'; g.beginPath(); g.roundRect(50, fy - 40, W - 100, 86, 22); g.fill(); g.fillStyle = '#0b2545'; g.font = '700 38px system-ui, sans-serif';
    let t = '🎉 ' + offer; while (g.measureText(t).width > W - 140 && t.length > 4) t = t.slice(0, -2) + '…'; g.fillText(t, W / 2, fy + 14); fy += 110; }
  const free = +(S.settings.freeDeliveryOver ?? 3000) || 0;
  g.fillStyle = '#fff'; g.font = '600 36px system-ui, sans-serif'; if (free) g.fillText(`🚚 Free delivery on ${rs(free)}+`, W / 2, fy);
  g.fillStyle = '#c9d6e6'; g.font = '34px system-ui, sans-serif'; g.fillText(`Order on WhatsApp${S.settings.phone ? ': ' + S.settings.phone : ''}`, W / 2, fy + 60);
  return c.toDataURL('image/jpeg', .9);
}
A.priceList = () => {
  const f = sheet('Share price list', `<div class="chips"><button type="button" class="chip on" data-pt="0">Household prices</button><button type="button" class="chip" data-pt="1">Bulk / shop prices</button></div>
    <label style="margin-top:0">Offer to add (optional)</label><input name="offer" placeholder="e.g. Buy 3 kabab packs, get 1 paratha free!" value="${esc(S.settings.lastOffer || '')}">
    <img id="plimg" alt="Price list preview" style="width:100%;border-radius:14px;box-shadow:var(--sh);min-height:120px;background:#0b2545">
    <div class="btns" style="margin-top:12px"><button type="button" class="btn wa" data-share="img">📷 Share image (status)</button><button type="button" class="btn alt" data-share="text">💬 Send as text</button></div>
    ${S.settings.phone ? '' : '<p class="mute">Tip: add your phone number in Settings so it shows on the list.</p>'}`);
  let bulk = false;
  const draw = async () => { f.querySelectorAll('[data-pt]').forEach(b => b.classList.toggle('on', +b.dataset.pt === +bulk)); f.querySelector('#plimg').src = await priceImage(bulk, f.offer.value.trim()); };
  f.offer.addEventListener('input', () => { S.settings.lastOffer = f.offer.value.trim(); save(); clearTimeout(f._t); f._t = setTimeout(draw, 300); });
  f.addEventListener('click', async e => {
    const t = e.target.closest('[data-pt]'); if (t) { bulk = t.dataset.pt === '1'; draw(); }
    const sh = e.target.closest('[data-share]')?.dataset.share;
    if (sh === 'text') window.open('https://wa.me/?text=' + encodeURIComponent(priceText(bulk, f.offer.value.trim())), '_blank');
    if (sh === 'img') try { await shareImage(`AlWahab-price-list${bulk ? '-bulk' : ''}.jpg`, f.querySelector('#plimg').src, priceText(bulk, f.offer.value.trim())); } catch (err) { toast('Could not share: ' + err.message, true); }
  });
  if (!plItems(false).length) toast('Set prices on your products first', true);
  draw();
};

const profitBox = (retail, bulk, cost) => {
  const oh = +S.settings.overheadPerPack || 0, full = cost + oh, pr = retail - full, pb = bulk - full;
  if (!(cost > 0)) return `<div class="profitbox"><span class="mute">Enter your cost per pack to see your profit.</span></div>`;
  return `<div class="profitbox ${pr < 0 || pb < 0 ? 'loss' : ''}"><div class="between"><span>Profit per pack — household</span><b class="${pr >= 0 ? 'pos' : 'neg'}" style="font-size:18px">${rs2(pr)}</b></div>
    <div class="mute" style="text-align:right">${retail ? L.margin(retail, full) + '% margin' : 'set a price'}</div>
    <div class="between" style="margin-top:6px"><span>Profit per pack — bulk</span><b class="${pb >= 0 ? 'pos' : 'neg'}" style="font-size:18px">${rs2(pb)}</b></div>
    <div class="mute" style="text-align:right">${bulk ? L.margin(bulk, full) + '% margin' : 'set a price'}</div>
    ${oh ? `<div class="mute">Includes overhead ${rs2(oh)}/pack from Settings.</div>` : ''}</div>`;
};
V.product = id => {
  const p = P(id); if (!p) return ['Product', empty('Not found')];
  const tm = +S.settings.targetMargin || 0, full = profitOf(p).full;
  const sold = S.orders.filter(o => o.status === 'delivered').flatMap(o => o.items).filter(i => i.productId === p.id);
  const soldQty = sold.reduce((a, i) => a + i.qty, 0), earned = sold.reduce((a, i) => a + i.qty * (i.price - i.cost), 0);
  return [p.name, `
    ${p.img ? `<img src="${p.img}" alt="" style="width:100%;max-height:240px;object-fit:cover;border-radius:18px;margin-bottom:12px;box-shadow:var(--sh)">` : ''}
    <div class="card"><div class="between"><div class="row">${p.img ? '' : thumb(p, 56)}<div><b style="font-size:17px">${esc(p.name)}</b><div class="mute">${esc(p.pack)} · low-stock alert at ${p.lowAt}</div></div></div>
      <div style="text-align:right"><span class="big">${p.stock}</span><div class="mute">in stock</div></div></div>
      <div class="btns" style="margin-top:12px"><button class="btn gold sm" data-act="addPacks" data-id="${p.id}">＋ Add packs made</button><button class="btn alt sm" data-act="productForm" data-id="${p.id}">✎ Edit price & cost</button><button class="btn alt sm" data-act="adjust" data-id="${p.id}">Adjust stock</button></div></div>
    <h2>Price, cost & profit</h2>
    <div class="card"><div class="kpi" style="grid-template-columns:repeat(3,1fr)">
        <div><div class="mute">Household</div><b>${p.retail ? rs(p.retail) : '—'}</b></div><div><div class="mute">Bulk</div><b>${p.bulk ? rs(p.bulk) : '—'}</b></div><div><div class="mute">Cost per pack</div><b>${p.cost ? rs2(p.cost) : '—'}</b></div></div>
      ${profitBox(p.retail, p.bulk, +p.cost || 0)}
      ${p.cost > 0 && tm ? `<div class="mute" style="margin-top:8px">For a ${tm}% margin, charge at least <b>${rs(L.priceForMargin(full, tm))}</b>.</div>` : ''}</div>
    ${soldQty ? `<h2>All-time</h2><div class="card kpi"><div><div class="mute">Packs sold</div><b class="big">${soldQty}</b></div><div><div class="mute">Profit earned</div><b class="big pos">${rs(earned)}</b></div></div>` : ''}`];
};
A.productForm = d => {
  const p = d.id ? P(d.id) : null;
  let img = p?.img || '';
  const f = sheet(p ? 'Edit product' : 'New product', `
    <label>Photo</label><div class="row"><span id="pimg">${thumb({ ...p, img }, 72)}</span>
      <div class="grow btns"><label class="btn alt sm" style="margin:0;color:var(--pri)">📷 Choose photo<input type="file" name="photo" accept="image/*" hidden></label><button type="button" class="btn alt sm" data-noimg>Remove</button></div></div>
    <div class="two"><div><label>Name</label><input name="name" value="${esc(p?.name)}" placeholder="e.g. Shami Kabab"></div><div><label>Pack</label><input name="pack" value="${esc(p?.pack)}" placeholder="e.g. 12 pcs"></div></div>
    <div class="two"><div><label>Retail price</label><input type="number" name="retail" inputmode="decimal" value="${p?.retail || ''}"></div><div><label>Bulk price</label><input type="number" name="bulk" inputmode="decimal" value="${p?.bulk || ''}"></div></div>
    <div class="two"><div><label>Cost per pack (your cost)</label><input type="number" step="any" name="cost" inputmode="decimal" value="${p?.cost || ''}"></div><div><label>Low-stock alert at</label><input type="number" name="lowAt" value="${p?.lowAt ?? 5}"></div></div>
    <div id="pbox"></div>${p ? `<div class="btns" style="margin-top:14px;justify-content:center"><button type="button" class="btn danger sm" data-delp>🗑 Delete product</button></div>` : ''}`,
  fd => {
    const x = { name: need(fd.get('name').trim(), 'Enter a name'), pack: fd.get('pack').trim(), retail: +need(fd.get('retail'), 'Enter retail price'), bulk: +fd.get('bulk') || +fd.get('retail'), cost: +fd.get('cost') || 0, lowAt: +fd.get('lowAt') || 0, img };
    if (p) Object.assign(p, x); else { const n = { id: L.nid(S), stock: 0, ...x }; S.products.push(n); toast('Product added'); go('#product/' + n.id); }
  });
  const show = () => { f.querySelector('#pimg').innerHTML = thumb({ name: f.name.value || p?.name, img }, 72); };
  const live = () => { f.querySelector('#pbox').innerHTML = profitBox(+f.retail.value || 0, +f.bulk.value || +f.retail.value || 0, +f.cost.value || 0); };
  f.addEventListener('input', live); live();
  f.querySelector('[data-delp]')?.addEventListener('click', () => {
    try { if (!confirm(`Delete ${p.name}?`)) return; L.deleteProduct(S, p.id); closeSheet(); save(); toast('Product deleted'); go('#stock'); }
    catch (e) { toast(e.message, true); }
  });
  f.photo.addEventListener('change', async () => { const file = f.photo.files[0]; if (!file) return; try { img = await shrink(file, 900); show(); } catch (e) { toast(e.message, true); } });
  f.querySelector('[data-noimg]').onclick = () => { img = ''; f.photo.value = ''; show(); };
};
A.addPacks = d => {
  if (!S.products.length) return toast('Add a product first', true);
  sheet('Add packs made', `<label>Product</label><select name="p">${S.products.map(p => opt(p.id, `${pname(p)} — in stock ${p.stock}`, d.id)).join('')}</select>
    <label>Packs made</label><input type="number" name="n" min="1" inputmode="numeric">`,
  fd => { const p = P(fd.get('p')), n = Math.floor(+fd.get('n')); if (!(n > 0)) throw Error('Enter how many packs'); p.stock += n; toast(`${p.name}: +${n} packs (now ${p.stock})`); }, 'Add to stock');
};
A.adjust = d => {
  const x = P(d.id);
  sheet(`Adjust stock: ${x.name}`, `<p class="mute">Use after a physical count, or for damaged/expired stock.</p><label>Actual stock now (packs)</label><input type="number" name="v" value="${x.stock}">`,
    fd => { x.stock = Math.floor(+need(fd.get('v'), 'Enter the count')); });
};

// ================= MONEY =================
V.money = () => {
  const owed = S.customers.map(c => ({ c, b: L.customerBalance(S, c.id) })).filter(x => x.b > 0).sort((a, b) => b.b - a.b);
  const recent = S.txns.slice().sort((a, b) => b.date < a.date ? -1 : b.date > a.date ? 1 : b.id - a.id).slice(0, 40);
  return ['Money', `
    <div class="kpi">${S.wallets.map(w => { const b = L.walletBalance(S, w.id); return `<div class="card" data-go="#wallet/${w.id}"><div class="mute">${esc(w.name)}</div><div class="big ${b < 0 ? 'neg' : ''}">${rs(b)}</div></div>`; }).join('')}</div>
    <div class="btns" style="margin:10px 0"><button class="btn bad" data-act="txn" data-t="out">− Expense</button><button class="btn ok" data-act="txn" data-t="in">＋ Income</button>
      <button class="btn alt" data-act="txn" data-t="transfer">⇄ Transfer</button><button class="btn" data-act="receive">Receive from customer</button></div>
    ${S.txns.length ? '' : '<p class="mute">Start by entering what is in each wallet today: ＋ Income → Opening balance.</p>'}
    <h2>Khata — customers owe you ${rs(owed.reduce((a, x) => a + x.b, 0))}</h2>
    ${owed.length ? `<div class="card"><table>${owed.map(x => `<tr><td data-go="#customer/${x.c.id}"><b>${esc(x.c.name)}</b><div class="mute">${esc(x.c.phone)}</div></td><td class="n"><b>${rs(x.b)}</b></td>
      <td class="n"><button class="btn sm" data-act="receive" data-c="${x.c.id}">Receive</button> <button class="btn wa sm" data-act="remind" data-c="${x.c.id}">Remind</button></td></tr>`).join('')}</table></div>` : empty('Nobody owes you anything right now.')}
    <h2>Recent transactions</h2>${txnTable(recent)}`];
};
function txnTable(list, wid) {
  if (!list.length) return empty('No transactions yet.');
  return `<div class="card"><table>${list.map(t => {
    const sign = t.type === 'transfer' ? (wid && t.toWalletId === +wid ? 1 : wid ? -1 : 0) : t.type === 'in' ? 1 : -1;
    const what = t.type === 'transfer' ? `${W(t.walletId)?.name} → ${W(t.toWalletId)?.name}` : `${t.cat}${t.customerId && !t.orderId ? ' · ' + (C(t.customerId)?.name || '') : ''}`;
    return `<tr data-act="txnDel" data-id="${t.id}"><td>${esc(what)}<div class="mute">${fmtD(t.date)}${t.note ? ' · ' + esc(t.note) : ''}${wid ? '' : ' · ' + esc(W(t.walletId)?.name)}</div></td>
      <td class="n ${sign > 0 ? 'pos' : sign < 0 ? 'neg' : ''}">${sign > 0 ? '+' : sign < 0 ? '−' : ''}${rs(t.amount)}</td></tr>`;
  }).join('')}</table><p class="mute">Tap a row to delete a mistake.</p></div>`;
}
V.wallet = id => { const w = W(id); if (!w) return ['Wallet', empty('Not found')];
  return [w.name, `<div class="card"><div class="mute">Balance</div><div class="big">${rs(L.walletBalance(S, w.id))}</div></div>
    ${txnTable(S.txns.filter(t => t.walletId === w.id || t.toWalletId === w.id).sort((a, b) => b.date < a.date ? -1 : b.date > a.date ? 1 : b.id - a.id), w.id)}`]; };
A.txn = d => {
  const t = d.t, cats = t === 'out' ? EXP_CATS : IN_CATS;
  sheet({ out: 'Expense', in: 'Income', transfer: 'Transfer between wallets' }[t], `
    ${t === 'transfer' ? `<div class="two"><div><label>From</label><select name="w">${S.wallets.map(w => opt(w.id, w.name, S.wallets.find(x => /rider/i.test(x.name))?.id)).join('')}</select></div><div><label>To</label><select name="to">${S.wallets.map(w => opt(w.id, w.name, 1)).join('')}</select></div></div>
      <p class="mute">Settling rider cash = transfer from “Rider cash” to Cash.</p>`
    : `<label>Category</label><select name="cat">${cats.map(c => opt(c, c)).join('')}</select><label>${t === 'out' ? 'Paid from' : 'Received into'}</label><select name="w">${S.wallets.map(w => opt(w.id, w.name)).join('')}</select>`}
    <div class="two"><div><label>Amount (Rs)</label><input type="number" step="any" name="amount" inputmode="decimal"></div><div><label>Date</label><input type="date" name="date" value="${L.today()}"></div></div>
    <label>Note</label><input name="note">`,
  fd => { L.addTxn(S, { type: t, cat: fd.get('cat') || 'Transfer', walletId: fd.get('w'), toWalletId: fd.get('to') || undefined, amount: fd.get('amount'), date: fd.get('date'), note: fd.get('note') }); toast('Saved'); });
};
A.receive = d => {
  if (!S.customers.length) return toast('No customers yet', true);
  const f = sheet('Receive payment', `<label>Customer</label><select name="c">${S.customers.map(c => opt(c.id, `${c.name} — owes ${rs(L.customerBalance(S, c.id))}`, d.c)).join('')}</select>
    <div class="two"><div><label>Amount (Rs)</label><input type="number" step="any" name="amount" inputmode="decimal"></div><div><label>Date</label><input type="date" name="date" value="${L.today()}"></div></div>
    <label>Received into</label><select name="w">${S.wallets.map(w => opt(w.id, w.name)).join('')}</select><label>Note</label><input name="note">`,
  fd => { L.addTxn(S, { type: 'in', cat: 'Customer payment', customerId: +fd.get('c'), walletId: fd.get('w'), amount: fd.get('amount'), date: fd.get('date'), note: fd.get('note') }); toast('Payment saved'); });
  const u = () => { if (!f.amount.value) f.amount.placeholder = Math.max(0, L.customerBalance(S, +f.c.value)); };
  f.c.addEventListener('change', u); u();
};
A.remind = d => { const c = C(d.c), b = L.customerBalance(S, c.id);
  openWA(c.phone, `Assalam o Alaikum ${c.name},\nYour balance with *${S.settings.bizName}* is *${rs(b)}*.\nPlease clear it at your earliest. Thank you!`); };
A.txnDel = d => {
  const t = L.byId(S.txns, d.id);
  if (t.orderId) return toast('This came from an order delivery and cannot be deleted here', true);
  if (confirm(`Delete this ${t.cat} of ${rs(t.amount)}?`)) act(() => { S.txns = S.txns.filter(x => x.id !== t.id); });
};

// ================= MORE =================
V.more = () => ['More', `<div class="list">${[['#status', '📲 WhatsApp status maker'], ['#customers', '👥 Customers'], ['#stock', '🧊 Products & prices'], ['#reports', '📊 Reports'], ['#backup', '💾 Backup & restore'], ['#settings', '⚙️ Settings']]
  .map(([h, l]) => `<div class="card" data-go="${h}"><b>${l}</b></div>`).join('')}</div>
  <div class="card" data-act="checkUpdate"><b>⬆ Check for updates</b><div class="mute">You have version ${ver(window.APP_BUILD)}</div></div>
  <p class="mute">${S.settings.drive ? `Google Drive backup: ${S.settings.drive.last ? fmtD(S.settings.drive.last) : 'not yet'}` : `Last backup: ${S.settings.lastBackup ? fmtD(S.settings.lastBackup) : '<b class="neg">never — connect Google Drive in Backup</b>'}`}</p>`];

V.customers = () => ['Customers', `<div class="btns" style="margin-bottom:10px"><button class="btn" style="flex:1" data-act="customerForm">＋ New customer</button></div>
  <div class="list">${S.customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => { const b = L.customerBalance(S, c.id);
    return `<div class="card" data-go="#customer/${c.id}"><div class="between"><b>${esc(c.name)}</b>${c.type === 'bulk' ? '<span class="tag">bulk</span>' : ''}</div><div class="between"><span class="mute">${esc(c.phone)}</span>${b > 0 ? `<span class="neg">owes ${rs(b)}</span>` : b < 0 ? `<span class="pos">advance ${rs(-b)}</span>` : ''}</div></div>`; }).join('') || empty('No customers yet.')}</div>`];
V.customer = id => {
  const c = C(id); if (!c) return ['Customer', empty('Not found')];
  const b = L.customerBalance(S, c.id), os = S.orders.filter(o => o.customerId === c.id).sort((a, b) => b.id - a.id), pays = S.txns.filter(t => t.customerId === c.id && t.type === 'in').sort((a, b) => b.id - a.id);
  return [c.name, `<div class="card"><div class="between"><b>${esc(c.name)}</b><span class="tag">${c.type === 'bulk' ? 'bulk' : 'household'}</span></div><div class="mute">${esc(c.phone)}${c.address ? ' · ' + esc(c.address) : ''}</div>
      <div class="between" style="margin-top:8px"><span>Balance</span><span class="big ${b > 0 ? 'neg' : ''}">${rs(b)}</span></div>
      <div class="btns" style="margin-top:8px"><button class="btn sm" data-act="receive" data-c="${c.id}">Receive</button><button class="btn wa sm" data-act="remind" data-c="${c.id}">Remind</button>
      ${c.phone ? `<a class="btn alt sm" href="tel:${esc(c.phone)}" style="text-decoration:none">Call</a>` : ''}<button class="btn alt sm" data-act="customerForm" data-id="${c.id}">Edit</button><button class="btn danger sm" data-act="delCustomer" data-id="${c.id}">🗑 Delete</button><button class="btn alt sm" data-act="reorder" data-id="${c.id}">Repeat last order</button></div></div>
    <h2>Orders</h2><div class="list">${os.map(o => `<div class="card" data-go="#order/${o.id}"><div class="between"><span>#${o.no} · ${fmtD(o.status === 'delivered' ? o.deliveredOn : o.due)}</span>${statusTag(o.status)}</div><div class="between"><span class="mute">${o.items.map(i => `${i.qty}× ${esc(P(i.productId)?.name)}`).join(', ')}</span><b>${rs(L.orderTotal(o))}</b></div></div>`).join('') || empty('No orders')}</div>
    <h2>Payments</h2>${pays.length ? `<div class="card"><table>${pays.map(t => `<tr><td>${fmtD(t.date)} <span class="mute">${esc(t.cat)}${t.note ? ' · ' + esc(t.note) : ''}</span></td><td class="n pos">${rs(t.amount)}</td></tr>`).join('')}</table></div>` : empty('No payments')}`];
};
A.delCustomer = d => {
  try { if (!confirm(`Delete ${C(d.id).name}?`)) return; L.deleteCustomer(S, d.id); save(); toast('Customer deleted'); history.back(); }
  catch (e) { toast(e.message, true); }
};
A.customerForm = d => {
  const c = d.id ? C(d.id) : null;
  sheet(c ? 'Edit customer' : 'New customer', `<label>Name</label><input name="name" value="${esc(c?.name)}"><label>Phone (WhatsApp)</label><input name="phone" inputmode="tel" value="${esc(c?.phone)}" placeholder="03xx xxxxxxx">
    <label>Address</label><input name="address" value="${esc(c?.address)}"><label>Type</label><select name="type">${opt('retail', 'Household (retail price)', c?.type)}${opt('bulk', 'Bulk buyer (bulk price)', c?.type)}</select>`,
  fd => { const x = { name: need(fd.get('name').trim(), 'Enter a name'), phone: fd.get('phone').trim(), address: fd.get('address').trim(), type: fd.get('type') };
    if (c) Object.assign(c, x); else S.customers.push({ id: L.nid(S), ...x }); });
};
A.reorder = d => {
  const last = S.orders.filter(o => o.customerId === +d.id && o.status !== 'cancelled').sort((a, b) => b.id - a.id)[0];
  if (!last) return toast('No previous order', true);
  orderForm(null, last);
};

function repRange(k) {
  const t = L.today(), m0 = t.slice(0, 8) + '01', pm = new Date(m0 + 'T00:00:00Z'); pm.setUTCMonth(pm.getUTCMonth() - 1);
  const pm0 = pm.toISOString().slice(0, 10), y0 = t.slice(0, 4) + '-01-01', first = S.orders.map(o => o.deliveredOn).filter(Boolean).sort()[0] || t;
  return { today: ['Today', t, t], week: ['7 days', L.addDays(t, -6), t], month: ['This month', m0, t], last: ['Last month', pm0, L.addDays(m0, -1)],
    year: ['This year', y0, t], all: ['All time', first < t ? first : t, t] }[k];
}
const prevRange = (from, to) => { const n = Math.round((new Date(to + 'T00:00:00Z') - new Date(from + 'T00:00:00Z')) / 864e5) + 1; return [L.addDays(from, -n), L.addDays(from, -1)]; };
const delta = (now, before, label) => { const c = L.pctChange(now, before); return c == null || Math.abs(c) > 999 ? '' : `<span class="delta ${c < 0 ? 'down' : ''}">${c >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(c))}% ${label}</span>`; };
const hbars = (rows, cls = '') => { const max = Math.max(...rows.map(r => r.v), 1);
  return rows.map(r => `<div class="hbar"><div class="between"><span>${esc(r.name)}</span><span class="mute">${r.note}</span></div><div class="t"><div class="f ${cls}" style="width:${Math.max(2, r.v / max * 100)}%"></div></div></div>`).join(''); };
V.reports = () => {
  const [lbl, from, to] = repRange(ui.rep), r = L.report(S, from, to), [pf, pt] = prevRange(from, to), pr = ui.rep === 'all' ? null : L.report(S, pf, pt);
  const vs = { today: 'vs yesterday', week: 'vs previous 7 days', month: 'vs previous period', last: 'vs month before', year: 'vs previous period' }[ui.rep] || '';
  const se = L.series(S, from, to), maxS = Math.max(...se.points.map(x => x.sales), 1), every = Math.ceil(se.points.length / 10);
  const lab = k => se.byMonth ? new Date(k + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short' }) : String(+k.slice(8));
  const items = Object.entries(r.items).map(([pid, x]) => ({ name: P(pid)?.name || '?', v: x.sales, note: `${x.qty} packs · profit ${rs(x.profit)}` })).sort((a, b) => b.v - a.v);
  const custs = Object.entries(r.customers).map(([cid, x]) => ({ name: C(cid)?.name || '?', v: x.sales, note: `${x.orders} order${x.orders > 1 ? 's' : ''} · ${rs(x.sales)}` })).sort((a, b) => b.v - a.v).slice(0, 5);
  const exps = Object.entries(r.exp).map(([k, v]) => ({ name: k, v, note: rs(v) })).sort((a, b) => b.v - a.v);
  return ['Reports', `<div class="chips">${['today', 'week', 'month', 'last', 'year', 'all'].map(k => `<button class="chip ${k === ui.rep ? 'on' : ''}" data-act="rep" data-k="${k}">${repRange(k)[0]}</button>`).join('')}</div>
    <div class="hero" style="padding:16px"><div class="between" style="position:relative;z-index:1"><span style="color:#c9d6e6;font-size:13px">Net profit · ${lbl}</span>${pr ? delta(r.net, pr.net, vs).replace('class="delta', 'style="background:rgba(255,255,255,.15);color:#fff" class="delta') : ''}</div>
      <div style="font-size:32px;font-weight:800;margin:4px 0 2px;position:relative;z-index:1;color:${r.net < 0 ? '#fca5a5' : '#fff'}">${rs(r.net)}</div>
      <div style="color:#c9d6e6;font-size:13px;position:relative;z-index:1">${r.sales ? `${r.margin}% of sales kept as profit` : 'No deliveries yet in this period'}${r.net > 0 ? ' · Alhamdulillah' : ''}</div></div>
    <div class="kpi">
      <div class="card"><div class="mute">Sales</div><div class="big">${rs(r.sales)}</div>${pr ? delta(r.sales, pr.sales, '') : ''}</div>
      <div class="card"><div class="mute">Orders delivered</div><div class="big">${r.orders}</div>${pr ? delta(r.orders, pr.orders, '') : ''}</div>
      <div class="card"><div class="mute">Average order</div><div class="big">${rs(r.avgOrder)}</div></div>
      <div class="card"><div class="mute">Gross profit</div><div class="big pos">${rs(r.gross)}</div></div>
      <div class="card"><div class="mute">Cash received</div><div class="big">${rs(r.received)}</div></div>
      <div class="card"><div class="mute">Khata outstanding</div><div class="big ${r.receivable ? 'neg' : ''}">${rs(r.receivable)}</div></div></div>
    ${ui.rep === 'today' ? '' : `<h2>Sales ${se.byMonth ? 'by month' : 'by day'}</h2><div class="card"><div class="bars">${se.points.map((x, i) => `<div class="b" title="${x.key}: ${rs(x.sales)}"><div class="s" style="height:${x.sales / maxS * 100}%"></div><div class="l">${i % every ? '&nbsp;' : lab(x.key)}</div></div>`).join('')}</div>
      <div class="between mute" style="margin-top:8px"><span>Best: ${(b => b.sales ? `${se.byMonth ? lab(b.key) : fmtD(b.key)} · ${rs(b.sales)}` : '—')(se.points.reduce((a, x) => x.sales > a.sales ? x : a, se.points[0]))}</span><span>Total ${rs(r.sales)}</span></div></div>`}
    <h2>Best-selling products</h2><div class="card">${items.length ? hbars(items) : '<span class="mute">No sales yet.</span>'}</div>
    <h2>Top customers</h2><div class="card">${custs.length ? hbars(custs, 'g') : '<span class="mute">No sales yet.</span>'}</div>
    <h2>Profit & loss</h2><div class="card"><table>
      <tr><td>Sales</td><td class="n">${rs(r.sales)}</td></tr><tr><td>− Cost of packs sold</td><td class="n">${rs(r.cogs)}</td></tr>
      <tr><td><b>Gross profit</b></td><td class="n"><b>${rs(r.gross)}</b></td></tr>
      ${Object.entries(r.exp).map(([k, v]) => `<tr><td class="mute">− ${esc(k)}</td><td class="n mute">${rs(v)}</td></tr>`).join('')}
      <tr><td><b>Net profit</b></td><td class="n"><b class="${r.net >= 0 ? 'pos' : 'neg'}">${rs(r.net)}</b></td></tr></table></div>
    ${exps.length ? `<h2>Where the money went</h2><div class="card">${hbars(exps, 'r')}</div>` : ''}
    <h2>Cash flow</h2><div class="card"><div class="between"><span>Received from customers</span><b>${rs(r.received)}</b></div>
      <div class="between"><span>Raw materials bought</span><b>${rs(r.purchases)}</b></div><div class="between"><span>Other expenses</span><b>${rs(r.expenses)}</b></div></div>
    <div class="btns"><button class="btn wa" data-act="repShare">Share summary on WhatsApp</button><button class="btn alt" data-act="repCsv">⬇ Report file (Excel)</button></div>
    <p class="mute">Profit uses each pack's cost at the time it was delivered. Raw materials spending isn't subtracted again, since each pack's cost already includes it.</p>`];
};
A.repShare = () => {
  const [lbl, from, to] = repRange(ui.rep), r = L.report(S, from, to);
  const top = Object.entries(r.items).sort((a, b) => b[1].sales - a[1].sales).slice(0, 3).map(([pid, x]) => `• ${P(pid)?.name}: ${x.qty} packs`).join('\n');
  window.open('https://wa.me/?text=' + encodeURIComponent(`*${S.settings.bizName} — ${lbl}*\n(${fmtD(from)} to ${fmtD(to)})\n\nSales: ${rs(r.sales)}\nOrders: ${r.orders}\nGross profit: ${rs(r.gross)}\nExpenses: ${rs(r.expenses)}\n*Net profit: ${rs(r.net)}*\nKhata outstanding: ${rs(r.receivable)}${top ? '\n\nTop products:\n' + top : ''}`), '_blank');
};
A.repCsv = async () => {
  const [, from, to] = repRange(ui.rep);
  try { await shareFile(`AlWahab-report-${from}_to_${to}.csv`, L.reportCsv(S, from, to), 'text/csv'); } catch (e) { toast('Could not export: ' + e.message, true); }
};
A.rep = d => { ui.rep = d.k; render(); };

V.backup = () => {
  const g = S.settings.drive;
  return ['Backup & restore', `
  <div class="card"><b>☁ Google Drive — automatic</b>
    ${g ? `<p class="mute">Connected as <b>${esc(g.email || 'your Google account')}</b>. Once a day, when you open the app, it saves this week's and this month's backup plus a monthly report (CSV) to the <b>Al Wahab Backups</b> folder in your Drive. The last 8 weekly backups and every monthly one are kept.</p>
      <p>Last Drive backup: ${g.last ? `<b>${fmtD(g.last)}</b>` : '<b class="neg">not yet</b>'}${g.err ? `<br><span class="neg">Last try failed: ${esc(g.err)}</span>` : ''}</p>
      <div class="btns"><button class="btn" data-act="driveNow">⬆ Back up now</button><button class="btn alt" data-act="driveRestore">⬇ Restore from Drive</button><button class="btn alt" data-act="driveOff">Disconnect</button></div>`
    : `<p class="mute">Connect once, and the app backs itself up to your Google Drive every day you use it: weekly and monthly copies, plus a monthly report.</p>
      <button class="btn" data-act="driveOn">Connect Google Drive</button>`}</div>
  <div class="card"><b>Backup file</b><p class="mute">Save a copy anywhere you like (Downloads, WhatsApp to yourself…).</p><button class="btn alt" data-act="exportData">⬆ Export backup</button></div>
  <div class="card"><b>Restore from a file</b><p class="mute">Replaces everything on this phone with a backup file.</p><input type="file" id="imp" accept=".json,application/json"></div>`];
};

// ---------- Google Drive (drive.file: the app only sees files it created) ----------
const GOOGLE_WEB_CLIENT_ID = '769904399223-r9gkrls9oa192fmj0dv584bh24r7e0kh.apps.googleusercontent.com'; // the "Web application" OAuth client ID from Google Cloud Console
const DRIVE_FOLDER = 'Al Wahab Backups', GAPI = 'https://www.googleapis.com';
let gTok = null;
async function driveToken(interactive) {
  if (gTok && Date.now() - gTok.at < 40 * 60e3) return gTok.token;
  const Cap = window.Capacitor;
  if (!Cap?.isNativePlatform?.()) throw Error('Google Drive works in the phone app only');
  if (!GOOGLE_WEB_CLIENT_ID) throw Error('Google Drive is not set up in this build yet');
  await Cap.nativePromise('SocialLogin', 'initialize', { google: { webClientId: GOOGLE_WEB_CLIENT_ID } });
  const r = await Cap.nativePromise('SocialLogin', 'login', { provider: 'google', options: {
    scopes: ['https://www.googleapis.com/auth/drive.file'], ...(interactive ? {} : { filterByAuthorizedAccounts: true, autoSelectEnabled: true }) } });
  const res = r?.result || r || {}, token = res.accessToken?.token;
  if (!token) throw Error('Google did not give access to Drive');
  gTok = { token, at: Date.now(), email: res.profile?.email };
  return token;
}
async function gfetch(tok, path, opt = {}) {
  const r = await fetch(GAPI + path, { ...opt, headers: { Authorization: 'Bearer ' + tok, ...(opt.headers || {}) } });
  if (r.status === 401) gTok = null;
  if (!r.ok) throw Error(`Drive error ${r.status}`);
  return r.status === 204 ? null : (opt.raw ? r.text() : r.json());
}
async function driveFolder(tok) {
  const q = encodeURIComponent(`name='${DRIVE_FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const f = (await gfetch(tok, `/drive/v3/files?q=${q}&fields=files(id)`)).files[0];
  return f ? f.id : (await gfetch(tok, '/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).id;
}
const driveList = async (tok, fid) => (await gfetch(tok, `/drive/v3/files?q=${encodeURIComponent(`'${fid}' in parents and trashed=false`)}&fields=files(id,name,modifiedTime)&orderBy=name desc&pageSize=200`)).files;
async function drivePut(tok, fid, files, name, mime, text) {
  const ex = files.find(f => f.name === name);
  if (ex) return gfetch(tok, `/upload/drive/v3/files/${ex.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': mime }, body: text });
  const b = 'alwahab' + Date.now();
  return gfetch(tok, '/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` },
    body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [fid] })}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n${text}\r\n--${b}--` });
}
async function driveBackup(interactive) {
  const tok = await driveToken(interactive), fid = await driveFolder(tok), files = await driveList(tok, fid);
  const t = L.today(), week = `AlWahab-week-${L.isoWeek(t)}.json`, mo = t.slice(0, 7), json = JSON.stringify(S);
  await drivePut(tok, fid, files, week, 'application/json', json);
  await drivePut(tok, fid, files, `AlWahab-month-${mo}.json`, 'application/json', json);
  await drivePut(tok, fid, files, `AlWahab-report-${mo}.csv`, 'text/csv', L.reportCsv(S, mo));
  // keep the newest 8 weekly backups (names sort by date)
  const old = files.filter(f => /^AlWahab-week-/.test(f.name) && f.name !== week).sort((a, b) => b.name.localeCompare(a.name)).slice(7);
  for (const f of old) await gfetch(tok, `/drive/v3/files/${f.id}`, { method: 'DELETE' });
  S.settings.drive = { ...S.settings.drive, email: gTok.email || S.settings.drive?.email, last: t, err: '' };
  save();
}
A.driveOn = async () => {
  try { await driveBackup(true); toast('Google Drive connected · first backup saved'); render(); }
  catch (e) { toast('Could not connect: ' + e.message, true); }
};
A.driveNow = async () => {
  toast('Backing up to Drive…');
  try { await driveBackup(true); toast('Saved to Google Drive'); }
  catch (e) { S.settings.drive.err = e.message; save(); toast('Drive backup failed: ' + e.message, true); }
  render();
};
A.driveOff = () => { if (!confirm('Stop backing up to Google Drive? Backups already in Drive stay there.')) return;
  act(() => { delete S.settings.drive; gTok = null; }); window.Capacitor?.nativePromise?.('SocialLogin', 'logout', { provider: 'google' }).catch(() => {}); };
A.driveRestore = async () => {
  try {
    const tok = await driveToken(true), files = (await driveList(tok, await driveFolder(tok))).filter(f => /\.json$/.test(f.name));
    if (!files.length) return toast('No backups in Drive yet', true);
    const f = sheet('Restore from Google Drive', `<p class="mute">Pick a backup. Everything on this phone is replaced by it.</p>
      ${files.map(x => `<div class="card" data-pick="${esc(x.id)}" style="cursor:pointer"><b>${esc(x.name.replace(/^AlWahab-|\.json$/g, '').replace('-', ' '))}</b><div class="mute">saved ${new Date(x.modifiedTime).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div></div>`).join('')}`);
    f.addEventListener('click', async e => {
      const id = e.target.closest('[data-pick]')?.dataset.pick; if (!id) return;
      try {
        const d = JSON.parse(await gfetch(tok, `/drive/v3/files/${id}?alt=media`, { raw: true }));
        if (!Array.isArray(d.products) || !Array.isArray(d.orders)) throw Error('That file is not an Al Wahab backup');
        if (!confirm(`Replace all data on this phone with this backup (${d.orders.length} orders, ${d.txns.length} transactions)?`)) return;
        d.settings.drive = S.settings.drive; // stay connected
        S = d; closeSheet(); save(); toast('Restored from Google Drive'); go('#orders'); render();
      } catch (err) { toast(err.message, true); }
    });
  } catch (e) { toast('Could not open Drive: ' + e.message, true); }
};

// share a file through Android's share sheet (WhatsApp, Drive, Files…); downloads it in a browser
async function shareFile(name, text, mime) {
  const Cap = window.Capacitor;
  if (Cap?.isNativePlatform?.() && Cap.nativePromise) { // no bundler, so call the native plugins through the bridge directly
    const r = await Cap.nativePromise('Filesystem', 'writeFile', { path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    await Cap.nativePromise('Share', 'share', { title: name, files: [r.uri] });
  } else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; a.click(); }
}
async function shareImage(name, dataUrl, text) { // base64 image -> Android share sheet (WhatsApp, status…); download in a browser
  const Cap = window.Capacitor;
  if (Cap?.isNativePlatform?.() && Cap.nativePromise) {
    const r = await Cap.nativePromise('Filesystem', 'writeFile', { path: name, data: dataUrl.split(',')[1], directory: 'CACHE' });
    await Cap.nativePromise('Share', 'share', { title: name, text, files: [r.uri] });
  } else { const a = document.createElement('a'); a.href = dataUrl; a.download = name; a.click(); }
}
// ---------- WhatsApp status maker: photo + text posts, shared together to "My status" ----------
// WhatsApp lets apps share images but not post statuses on their own; sharing several images to "My status" posts them one after another.
const THEMES = { navy: ['#0b2545', '#f3dfa2', 'Navy & gold'], green: ['#14532d', '#bbf7d0', 'Fresh green'], red: ['#7f1d1d', '#fde68a', 'Sale red'], black: ['#111827', '#ffffff', 'Black'] };
const stPosts = () => S.settings.statuses ||= [];
const stCache = {}; // id -> rendered preview (data URL)
async function stPhoto(post) { // the post's own photo (IndexedDB) or its product's photo
  if (post.photo) { const b = await DB.getAudio('st' + post.id); if (b) return URL.createObjectURL(b); }
  return post.productId ? P(post.productId)?.img || '' : '';
}
async function stRender(post, scale = 1, photoSrc) { // photoSrc: an unsaved photo while editing
  const W = 1080 * scale, H = 1920 * scale, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const [bg, accent] = THEMES[post.theme] || THEMES.navy, src = photoSrc ?? await stPhoto(post);
  if (post.kind === 'menu') { // the price list, fitted onto a status-sized picture
    g.fillStyle = '#0b2545'; g.fillRect(0, 0, W, H);
    const m = await new Promise(async r => { const i = new Image(); i.onload = () => r(i); i.src = await priceImage(!!post.bulk); });
    const sc = Math.min(W / m.width, H / m.height); g.drawImage(m, (W - m.width * sc) / 2, (H - m.height * sc) / 2, m.width * sc, m.height * sc);
    return c.toDataURL('image/jpeg', scale < 1 ? .7 : .88);
  }
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const pic = src && await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  if (pic) { const sc = Math.max(W / pic.width, H / pic.height); g.drawImage(pic, (W - pic.width * sc) / 2, (H - pic.height * sc) / 2, pic.width * sc, pic.height * sc); } // full-screen photo
  if (pic) { const fade = g.createLinearGradient(0, H * .58, 0, H); fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(.5, bg + 'd9'); fade.addColorStop(1, bg); g.fillStyle = fade; g.fillRect(0, H * .58, W, H * .42); }
  else { // no photo: a soft glow with a gold badge, so the picture never looks empty
    const glow = g.createRadialGradient(W / 2, H * .33, 10 * scale, W / 2, H * .33, W * .75); glow.addColorStop(0, 'rgba(255,255,255,.16)'); glow.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `${60 * scale}px "Noto Naskh Arabic", serif`; g.textAlign = 'center'; g.fillText('بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ', W / 2, H * .12);
    g.beginPath(); g.arc(W / 2, H * .38, W * .22, 0, Math.PI * 2); g.fillStyle = accent; g.fill();
    g.fillStyle = bg; g.font = `800 ${W * .2}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.fillText(((post.title || S.settings.bizName).trim()[0] || '★').toUpperCase(), W / 2, H * .385); g.textBaseline = 'alphabetic';
  }
  const wrap = (text, font, max) => { g.font = font; const out = []; let line = ''; for (const w of String(text).split(/\s+/)) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
  g.textAlign = 'center'; let y = pic ? H * .8 : H * .74;
  g.fillStyle = accent; for (const l of wrap(post.title || '', `800 ${92 * scale}px system-ui, sans-serif`, W * .86).slice(0, 3)) { g.fillText(l, W / 2, y); y += 104 * scale; }
  g.fillStyle = '#fff'; y += 10 * scale; for (const l of wrap(post.sub || '', `500 ${52 * scale}px system-ui, sans-serif`, W * .84).slice(0, 3)) { g.fillText(l, W / 2, y); y += 66 * scale; }
  g.fillStyle = 'rgba(255,255,255,.75)'; g.font = `600 ${40 * scale}px system-ui, sans-serif`;
  g.fillText(`${S.settings.bizName}${S.settings.phone ? '  ·  ' + S.settings.phone : ''}`, W / 2, H - 90 * scale);
  return c.toDataURL('image/jpeg', scale < 1 ? .7 : .88);
}
const stPreview = async post => post.kind === 'menu' ? stRender(post, .3) : (stCache[post.id + ':' + post.v] ||= await stRender(post, .3)); // menus always show today's prices
V.status = () => {
  const posts = stPosts(), on = posts.filter(p => p.on !== false).length;
  setTimeout(async () => { for (const p of posts) { const im = document.querySelector(`[data-stimg="${p.id}"]`); if (im) im.src = await stPreview(p); } });
  return ['WhatsApp status', `
    <div class="card" style="background:#f0fdf4;border-color:#bbf7d0"><b>📲 Post your statuses in one go</b>
      <div class="mute">Make posts below, then tap <b>Post to WhatsApp Status</b> → choose <b>WhatsApp</b> → <b>My status</b> → <b>Send</b>. All ticked posts go up one after another.</div></div>
    <div class="btns" style="margin-bottom:12px"><button class="btn gold" style="flex:1" data-act="stEdit">＋ New post</button><button class="btn alt" data-act="stFromProducts">✨ From my products</button></div>
    <div class="btns" style="margin:-4px 0 12px"><button class="btn alt sm" data-act="stMenu">📋 Add menu (price list)</button><button class="btn alt sm" data-act="stMenu" data-bulk="1">📋 Add bulk menu</button><button class="btn alt sm" data-act="stEdit" data-offer="1">🎉 Add offer</button></div>
    ${posts.length ? `<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))">${posts.map((p, i) => `<div class="tile ${p.on !== false ? 'has' : ''}" style="padding:8px">
      <img data-stimg="${p.id}" alt="" style="width:100%;aspect-ratio:9/16;object-fit:cover;border-radius:10px;background:${(THEMES[p.theme] || THEMES.navy)[0]}" data-act="stEdit" data-id="${p.id}">
      <div class="between" style="margin-top:6px"><label style="margin:0;display:flex;gap:6px;align-items:center;color:var(--ink)"><input type="checkbox" data-ston="${p.id}" ${p.on !== false ? 'checked' : ''} style="width:auto"> Post</label>
        <span>${p.kind === 'menu' ? `<button class="chip" style="padding:3px 8px" data-act="stDel" data-id="${p.id}">🗑</button>` : ''}<button class="chip" style="padding:3px 8px" data-act="stMove" data-id="${p.id}" data-d="-1" ${i ? '' : 'disabled'}>↑</button><button class="chip" style="padding:3px 8px" data-act="stMove" data-id="${p.id}" data-d="1" ${i < posts.length - 1 ? '' : 'disabled'}>↓</button></span></div></div>`).join('')}</div>`
      : empty('No posts yet. Tap “New post”, or “From my products” to make one for each product with its photo and price.')}
    ${posts.length ? `<button class="btn wa" style="width:100%;margin-top:14px;padding:14px" data-act="stPost">📤 Post to WhatsApp Status (${on})</button>
      <p class="mute" style="text-align:center">Tap a picture to edit it. Untick to skip it this time.</p>` : ''}`];
};
document.addEventListener('change', e => { const id = e.target.dataset?.ston; if (!id) return; const p = stPosts().find(x => x.id === +id); p.on = e.target.checked; save(); render(); });
A.stMenu = d => { stPosts().push({ id: L.nid(S), v: 1, kind: 'menu', bulk: !!d.bulk, on: true }); save(); toast(d.bulk ? 'Bulk menu added' : 'Menu added'); render(); };
A.stDel = d => { if (!confirm('Remove this post?')) return; S.settings.statuses = stPosts().filter(x => x.id !== +d.id); save(); render(); };
A.stMove = d => { const a = stPosts(), i = a.findIndex(x => x.id === +d.id), j = i + +d.d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; save(); render(); };
A.stFromProducts = () => {
  const ps = S.products.filter(p => p.retail > 0); if (!ps.length) return toast('Set prices on your products first', true);
  const free = +(S.settings.freeDeliveryOver ?? 3000) || 0;
  ps.forEach(p => stPosts().push({ id: L.nid(S), v: 1, productId: p.id, title: p.name, sub: `${p.pack} · ${rs(p.retail)}${free ? ' · Free delivery on ' + rs(free) + '+' : ''} · Order on WhatsApp`, theme: 'navy', on: true }));
  save(); toast(`${ps.length} posts made — check them, then post`); render();
};
A.stEdit = d => {
  const p = d.id ? stPosts().find(x => x.id === +d.id) : d.offer ? { title: 'Special offer 🎉', sub: '', theme: 'red', isNew: true } : null; let photo = null, dropPhoto = false;
  if (p?.kind === 'menu') return toast('The menu post always shows your current prices. Untick it to skip, or delete it with the 🗑 below.');
  const f = sheet(p && !p.isNew ? 'Edit post' : d.offer ? 'New offer' : 'New post', `
    <img id="stprev" alt="Preview" style="width:55%;display:block;margin:0 auto;aspect-ratio:9/16;object-fit:cover;border-radius:14px;box-shadow:var(--sh);background:#0b2545">
    <div class="btns" style="margin-top:10px;justify-content:center"><label class="btn alt sm" style="margin:0;color:var(--pri)">📷 Choose photo<input type="file" name="ph" accept="image/*" hidden></label>
      <select name="productId" style="width:auto;padding:7px">${opt('', '…or a product photo')}${S.products.map(x => opt(x.id, x.name, p?.productId)).join('')}</select></div>
    <label>Headline</label><input name="title" value="${esc(p?.title)}" placeholder="e.g. Fresh Shami Kabab ready!">
    <label>Text</label><textarea name="sub" rows="2" placeholder="${d.offer ? 'e.g. Buy 3 Shami Kabab packs, get 1 Sada Paratha free — this week only!' : 'e.g. 12 pcs · Rs 1,100 · Free delivery on Rs 3,000+'}">${esc(p?.sub)}</textarea>
    <label>Colours</label><select name="theme">${Object.entries(THEMES).map(([k, t]) => opt(k, t[2], p?.theme || 'navy')).join('')}</select>
    ${p && !p.isNew ? `<div class="btns" style="margin-top:12px;justify-content:center"><button type="button" class="btn danger sm" data-stdel>🗑 Delete post</button></div>` : ''}`,
  async fd => {
    const isNew = !p || p.isNew, x = isNew ? { id: L.nid(S), on: true } : p; Object.assign(x, { title: fd.get('title').trim(), sub: fd.get('sub').trim(), theme: fd.get('theme'), productId: +fd.get('productId') || null, v: (x.v || 0) + 1 });
    if (!x.title && !x.sub && !photo && !x.photo && !x.productId) throw Error('Add a photo or some text');
    if (photo) { await DB.putAudio('st' + x.id, photo); x.photo = true; } else if (dropPhoto) x.photo = false;
    if (isNew) stPosts().push(x);
    toast('Post saved');
  }, 'Save post');
  const draft = () => ({ ...(p || {}), title: f.title.value, sub: f.sub.value, theme: f.theme.value, productId: +f.productId.value || null });
  const prev = async () => {
    const d = draft(), keepOwn = p?.photo && !dropPhoto && !d.productId, own = photo ? URL.createObjectURL(photo) : keepOwn ? await stPhoto(p) : undefined;
    f.querySelector('#stprev').src = await stRender({ ...d, photo: false }, .3, own ?? (d.productId ? undefined : ''));
  };
  f.addEventListener('input', prev);
  f.ph.addEventListener('change', async () => { const file = f.ph.files[0]; if (!file) return; const url = await shrink(file, 1080); photo = await (await fetch(url)).blob(); f.productId.value = ''; prev(); });
  f.productId.addEventListener('change', () => { if (f.productId.value) { photo = null; dropPhoto = true; } prev(); });
  f.querySelector('[data-stdel]')?.addEventListener('click', () => { if (!confirm('Delete this post?')) return; S.settings.statuses = stPosts().filter(x => x !== p); DB.delAudio('st' + p.id).catch(() => {}); closeSheet(); save(); render(); });
  prev();
};
A.stPost = async () => {
  const posts = stPosts().filter(p => p.on !== false); if (!posts.length) return toast('Tick at least one post', true);
  toast(`Preparing ${posts.length} image${posts.length > 1 ? 's' : ''}…`);
  try {
    const imgs = []; for (const p of posts) imgs.push(await stRender(p, 1));
    const Cap = window.Capacitor;
    if (Cap?.isNativePlatform?.() && Cap.nativePromise) {
      const files = []; for (const [i, d] of imgs.entries()) files.push((await Cap.nativePromise('Filesystem', 'writeFile', { path: `status-${i + 1}.jpg`, data: d.split(',')[1], directory: 'CACHE' })).uri);
      await Cap.nativePromise('Share', 'share', { title: 'Post to WhatsApp Status', files });
      toast('In WhatsApp choose “My status”, then Send');
    } else imgs.forEach((d, i) => { const a = document.createElement('a'); a.href = d; a.download = `status-${i + 1}.jpg`; a.click(); });
  } catch (e) { if (!/cancel/i.test(e.message)) toast('Could not share: ' + e.message, true); }
};
A.exportData = async () => {
  try { await shareFile(`alwahab-backup-${L.today()}.json`, JSON.stringify(S), 'application/json'); S.settings.lastBackup = L.today(); save(); toast('Backup exported'); }
  catch (e) { toast('Export failed: ' + e.message, true); }
};
document.addEventListener('change', e => {
  if (e.target.id !== 'imp' || !e.target.files[0]) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const d = JSON.parse(rd.result);
      if (!Array.isArray(d.products) || !Array.isArray(d.txns) || !Array.isArray(d.orders)) throw Error('This is not an Al Wahab backup file');
      if (!confirm(`Replace all data on this phone with this backup (${d.orders.length} orders, ${d.txns.length} transactions)?`)) return;
      S = d; save(); toast('Backup restored'); go('#orders');
    } catch (err) { toast(err.message, true); }
  };
  rd.readAsText(e.target.files[0]);
});

V.settings = () => ['Settings', `<form class="card" id="setf"><label>Business name</label><input name="bizName" value="${esc(S.settings.bizName)}">
    <label>Your phone (shown on invoices)</label><input name="phone" value="${esc(S.settings.phone)}">
    <div class="two"><div><label>Overhead per pack (Rs)</label><input type="number" step="any" name="overheadPerPack" value="${S.settings.overheadPerPack || 0}"></div><div><label>Target margin %</label><input type="number" name="targetMargin" value="${S.settings.targetMargin}"></div></div>
    <label>Update server (optional) — your proxy URL, used first when checking for new versions</label><input name="updateProxy" inputmode="url" value="${esc(S.settings.updateProxy || '')}" placeholder="https://yourdomain.com/alwahab/update.php">
    <label>Daily sales goal (Rs) — shown on the home screen</label><input type="number" name="dailyTarget" value="${S.settings.dailyTarget || ''}" placeholder="e.g. 15000">
    <label>Free delivery when the order is at least (Rs) — 0 = never free</label><input type="number" name="freeDeliveryOver" value="${S.settings.freeDeliveryOver ?? 3000}">
    <label>Default delivery charge for new orders (Rs)</label><input type="number" name="defaultDelivery" value="${S.settings.defaultDelivery ?? 50}">
    <p class="mute">Overhead per pack = monthly fixed costs (rent, freezer electricity, salaries) ÷ packs you make a month. Used for pricing only.</p>
    <button class="btn" style="margin-top:12px">Save settings</button></form>
  <h2>Wallets</h2><div class="card">${S.wallets.map(w => `<div class="between" style="padding:4px 0"><span>${esc(w.name)}</span><button class="btn alt sm" data-act="walletForm" data-id="${w.id}">Rename</button></div>`).join('')}
    <button class="btn alt sm" style="margin-top:8px" data-act="walletForm">＋ Wallet</button></div>`];
document.addEventListener('submit', e => {
  if (e.target.id !== 'setf') return; e.preventDefault();
  const fd = new FormData(e.target);
  act(() => Object.assign(S.settings, { bizName: fd.get('bizName').trim() || 'My Business', phone: fd.get('phone').trim(), overheadPerPack: +fd.get('overheadPerPack') || 0, targetMargin: Math.min(95, +fd.get('targetMargin') || 0), defaultDelivery: Math.max(0, +fd.get('defaultDelivery') || 0), dailyTarget: Math.max(0, +fd.get('dailyTarget') || 0), freeDeliveryOver: Math.max(0, +fd.get('freeDeliveryOver') || 0), updateProxy: fd.get('updateProxy').trim() }));
  toast('Settings saved');
});
A.walletForm = d => { const w = d.id ? W(d.id) : null;
  sheet(w ? 'Rename wallet' : 'New wallet', `<label>Name</label><input name="name" value="${esc(w?.name)}">`, fd => { const name = need(fd.get('name').trim(), 'Enter a name'); if (w) w.name = name; else S.wallets.push({ id: L.nid(S), name }); }); };

// ---------- app updates: newest GitHub Release of the public repo ----------
const REPO = 'dotwaseem/alwahab';
// Where the app looks for a newer version, in order. Each answers {build, notes, apk}.
// 1) your own proxy (Settings), 2) latest.json on GitHub's raw file server (no API limit), 3) public GitHub mirrors
// (gh-proxy.com, ghproxy.net, jsDelivr) for networks where GitHub is slow or blocked, 4) the GitHub API (60 checks/hour per network).
const MIRRORS = ['https://gh-proxy.com/', 'https://ghproxy.net/'];
const RAW_LATEST = `https://raw.githubusercontent.com/${REPO}/update/latest.json`;
const API_LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
const fromRelease = rel => { const apk = (rel.assets || []).find(a => /\.apk$/.test(a.name)); return { build: +String(rel.tag_name || '').replace(/\D/g, ''), notes: rel.body || '', apk: apk?.browser_download_url }; };
async function getJson(url) { // normal fetch first; inside the app, native HTTP as a fallback (no CORS limits)
  try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw Error('HTTP ' + r.status); return await r.json(); }
  catch (e) {
    const Cap = window.Capacitor; if (!Cap?.isNativePlatform?.()) throw e;
    const r = await Cap.nativePromise('CapacitorHttp', 'request', { url, method: 'GET', headers: { Accept: 'application/json' } });
    if (r.status >= 400) throw Error('HTTP ' + r.status);
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  }
}
async function latestVersion() {
  const proxy = (S.settings.updateProxy || '').trim(), errors = [];
  const sources = [...(proxy ? [[proxy, x => x.tag_name ? fromRelease(x) : x]] : []), [RAW_LATEST + '?t=' + Date.now(), x => x],
    ...MIRRORS.map(m => [m + RAW_LATEST, x => x]), [`https://cdn.jsdelivr.net/gh/${REPO}@update/latest.json`, x => x], [API_LATEST, fromRelease]];
  for (const [url, read] of sources) {
    try { const v = read(await getJson(url)); if (v.build > 0 && v.apk) return v; throw Error('no version in answer'); }
    catch (e) { errors.push(`${new URL(url).host}: ${e.message}`); }
  }
  throw Error(errors.join(' · '));
}
async function checkUpdate(manual) {
  try {
    const v = await latestVersion();
    if (v.build > (window.APP_BUILD || 0)) { ui.update = { n: v.build, url: v.apk, notes: v.notes }; render(); }
    else if (manual) toast(`You have the latest version (${ver(window.APP_BUILD)})`);
  } catch (e) { if (manual) toast('Could not check for updates — ' + e.message, true); }
}
A.checkUpdate = () => checkUpdate(true);
A.installUpdate = d => { window.open(d.m != null ? MIRRORS[d.m] + ui.update.url : ui.update.url, '_blank'); toast('Downloading… then tap the file to install. Your data stays.'); };
A.laterUpdate = () => { ui.update = null; render(); };

// ---------- start ----------
(async () => {
  try { S = await DB.get(); } catch (e) { toast('Could not open storage: ' + e.message, true); }
  if (!S) { S = L.seed(); await save(); }
  else S.products.forEach(p => { if (p.cost == null) p.cost = L.recipeCost(S, p.id); }); // older installs: keep the cost their recipe gave
  navigator.storage?.persist?.();
  render();
  if (window.Capacitor?.isNativePlatform?.()) {
    checkUpdate(false); // quietly, once per app start
    const g = S.settings.drive; // automatic Drive backup, at most once a day
    if (g && g.last !== L.today()) driveBackup(false).catch(e => { S.settings.drive.err = e.message; save(); });
  }
})();
