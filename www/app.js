// UI for Al Wahab Frozen. All data lives in one object (S) saved to IndexedDB on this phone.
let S;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = n => 'Rs ' + Math.round(+n || 0).toLocaleString('en-PK');
const rs2 = n => 'Rs ' + (+n || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const num = n => (+n || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const fmtD = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit' }) : '';
const opt = (v, label, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(label)}</option>`;
const P = id => L.byId(S.products, id), C = id => L.byId(S.customers, id), M = id => L.byId(S.materials, id), R = id => L.byId(S.recipes, id), W = id => L.byId(S.wallets, id);
const thumb = (p, px = 48) => p?.img ? `<img src="${p.img}" alt="" class="th" style="width:${px}px;height:${px}px">`
  : `<span class="th" style="width:${px}px;height:${px}px;font-size:${px * .42}px;background:hsl(${[...(p?.name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) * 47 % 360} 55% 42%)">${esc((p?.name || '?').trim()[0].toUpperCase())}</span>`;
// photo -> small square-ish JPEG data URL (keeps storage + backups light)
const shrink = file => new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(file);
  im.onload = () => { const k = Math.min(1, 320 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', .8)); };
  im.onerror = () => rej(Error('Could not read that image')); im.src = u; });
const pname = p => p ? `${p.name} (${p.pack})` : '?';
const EXP_CATS = ['Rent', 'Electricity', 'Gas', 'Salaries', 'Delivery', 'Fuel', 'Packaging (misc)', 'Repairs', 'Other'];
const IN_CATS = ['Opening balance', 'Capital', 'Other income'];

// ---------- storage ----------
const DB = {
  open: () => new Promise((res, rej) => { const r = indexedDB.open('alwahab', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }),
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
    try { const keep = onSave(new FormData(f), f); if (keep === true) return; closeSheet(); save(); render(); }
    catch (err) { toast(err.message, true); }
  });
  document.body.appendChild(bg);
  return f;
}
const closeSheet = () => document.querySelectorAll('.sheet-bg').forEach(x => x.remove());
const need = (v, msg) => { if (v === '' || v == null) throw Error(msg); return v; };

// ---------- routing (hash, so the phone's back button works) ----------
const TABS = [['orders', '🧾', 'Orders'], ['make', '🍳', 'Make'], ['stock', '📦', 'Stock'], ['money', '💰', 'Money'], ['more', '☰', 'More']];
const ui = { of: 'open', rep: 'month' };
const go = h => { location.hash = h; };
window.addEventListener('hashchange', () => { closeSheet(); render(); });

function render() {
  const [view, id] = (location.hash.slice(1) || 'orders').split('/');
  const tab = TABS.find(t => t[0] === view) ? view : { order: 'orders', product: 'stock', material: 'stock', customer: 'more', customers: 'more', products: 'stock', recipes: 'more', recipe: 'more', reports: 'more', backup: 'more', settings: 'more', wallet: 'money' }[view] || 'orders';
  $('#nav').innerHTML = TABS.map(([k, i, l]) => `<button class="${k === tab ? 'on' : ''}" data-go="#${k}"><b>${i}</b>${l}</button>`).join('');
  $('#back').hidden = !!TABS.find(t => t[0] === view) || !location.hash;
  const v = V[view] || V.orders;
  const [title, html] = v(id);
  $('#title').textContent = title;
  $('#main').innerHTML = (ui.update ? `<div class="card" style="border-color:var(--ok);background:#eefaf2"><div class="between"><b>⬆ Update available — build ${ui.update.n}</b><span class="mute">you have ${window.APP_BUILD || 0}</span></div>
    ${ui.update.notes ? `<div class="mute">${esc(ui.update.notes)}</div>` : ''}<div class="btns" style="margin-top:8px"><button class="btn ok" data-act="installUpdate">Download & install</button><button class="btn alt" data-act="laterUpdate">Later</button></div></div>` : '') + html;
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
  return [S.settings.bizName, `<div class="btns" style="margin-bottom:10px"><button class="btn" style="flex:1" data-act="newOrder">＋ New order</button></div>
    <div class="chips">${chips}</div>
    <div class="list">${list.map(o => {
      const c = C(o.customerId);
      return `<div class="card" data-go="#order/${o.id}"><div class="between"><b>#${o.no} · ${esc(c?.name)}</b>${statusTag(o.status)}</div>
      <div class="mute">${o.status === 'delivered' ? 'Delivered ' + fmtD(o.deliveredOn) : 'Due ' + fmtD(o.due)}${L.OPEN.includes(o.status) && o.due < t ? ' <b class="neg">· late</b>' : ''}${c?.type === 'bulk' ? ' · bulk' : ''}</div>
      <div class="between"><span class="mute">${o.items.map(i => `${i.qty}× ${esc(P(i.productId)?.name)}`).join(', ')}</span><b>${rs(L.orderTotal(o))}</b></div></div>`;
    }).join('') || empty('No orders here yet.')}</div>`];
};
A.ofilter = d => { ui.of = d.k; render(); };
A.newOrder = () => orderForm();

function orderForm(o) {
  if (!S.products.length) return toast('Add a product first (Stock → Products)', true);
  const cur = o ? Object.fromEntries(o.items.map(i => [i.productId, i])) : {};
  const f = sheet(o ? `Edit order #${o.no}` : 'New order', `
    <label>Customer</label><select name="customerId">${opt('', '— pick customer —')}${S.customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => opt(c.id, `${c.name}${c.type === 'bulk' ? ' (bulk)' : ''}`, o?.customerId)).join('')}${opt('new', '＋ New customer…')}</select>
    <div id="nc" hidden><div class="two"><div><label>Name</label><input name="cname"></div><div><label>Phone</label><input name="cphone" inputmode="tel"></div></div>
      <label>Address</label><input name="caddr"><label>Type</label><select name="ctype">${opt('retail', 'Household (retail price)')}${opt('bulk', 'Bulk buyer (bulk price)')}</select></div>
    <label>Items</label><div class="grid">${S.products.map(p => `<div class="tile" data-p="${p.id}"><div class="row">${thumb(p, 44)}<b class="grow">${esc(p.name)}</b></div><div class="mute">${esc(p.pack)} · <span class="pr"></span> · stock ${p.stock}</div>
      <div class="step"><button type="button" data-d="-1">−</button><input name="q_${p.id}" type="number" min="0" inputmode="numeric" value="${cur[p.id]?.qty || 0}"><button type="button" data-d="1">＋</button></div></div>`).join('')}</div>
    <div class="two"><div><label>Delivery date</label><input type="date" name="due" value="${o?.due || L.today()}"></div><div><label>Delivery charge (customer pays)</label><input type="number" name="delivery" inputmode="decimal" value="${o?.delivery || 0}"></div></div>
    <div class="two"><div><label>Discount</label><input type="number" name="discount" inputmode="decimal" value="${o?.discount || 0}"></div><div><label>Rider fee (you pay)</label><input type="number" name="riderCost" inputmode="decimal" value="${o?.riderCost || 0}"></div></div>
    <label>Note</label><input name="note" value="${esc(o?.note)}">
    <div class="card" style="margin-top:12px"><div class="between"><span>Total</span><span class="big" id="otot">Rs 0</span></div></div>`,
  fd => {
    let cid = fd.get('customerId');
    need(cid, 'Pick a customer');
    if (cid === 'new') {
      const c = { id: L.nid(S), name: need(fd.get('cname').trim(), 'Enter the customer name'), phone: fd.get('cphone').trim(), address: fd.get('caddr').trim(), type: fd.get('ctype') };
      S.customers.push(c); cid = c.id;
    }
    const isBulk = C(cid).type === 'bulk';
    const items = S.products.map(p => ({ productId: p.id, qty: Math.max(0, Math.floor(+fd.get('q_' + p.id) || 0)),
      price: o && cur[p.id] && +o.customerId === +cid ? cur[p.id].price : (isBulk ? p.bulk : p.retail) }));
    const data = { customerId: +cid, items, due: fd.get('due'), delivery: fd.get('delivery'), discount: fd.get('discount'), riderCost: fd.get('riderCost'), note: fd.get('note') };
    if (o) { const x = L.newOrder({ ...S, orders: [], seq: 0 }, data); Object.assign(o, { items: x.items, due: x.due, delivery: x.delivery, discount: x.discount, riderCost: x.riderCost, note: x.note, customerId: x.customerId }); toast('Order updated'); }
    else { const x = L.newOrder(S, data); toast(`Order #${x.no} saved`); go('#order/' + x.id); }
  }, o ? 'Save changes' : 'Save order');
  const upd = () => {
    const cid = f.customerId.value, bulk = cid === 'new' ? f.ctype.value === 'bulk' : C(cid)?.type === 'bulk';
    f.querySelector('#nc').hidden = cid !== 'new';
    let t = 0;
    f.querySelectorAll('.tile').forEach(el => {
      const p = P(el.dataset.p), q = +f['q_' + p.id].value || 0, pr = bulk ? p.bulk : p.retail;
      el.querySelector('.pr').textContent = pr ? rs(pr) : 'no price'; el.classList.toggle('has', q > 0); t += q * pr;
    });
    f.querySelector('#otot').textContent = rs(t + (+f.delivery.value || 0) - (+f.discount.value || 0));
  };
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
    </div>`];
};
A.ostatus = d => { if (d.s === 'cancelled' && !confirm('Cancel this order?')) return; act(() => { L.byId(S.orders, d.id).status = d.s; }); };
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

// ================= MAKE (production) =================
V.make = () => {
  const pl = L.plan(S), soon = L.addDays(L.today(), S.settings.lowDays || 7);
  const expiring = S.batches.filter(b => b.left > 0 && b.expiry <= soon).sort((a, b) => a.expiry < b.expiry ? -1 : 1);
  const recent = S.batches.slice().sort((a, b) => b.id - a.id).slice(0, 30);
  return ['Production', `
    <div class="btns" style="margin-bottom:10px"><button class="btn" style="flex:1" data-act="makeBatch">＋ Make a batch</button></div>
    ${expiring.length ? `<h2 class="warn">⚠ Expiring soon — sell these first</h2><div class="card"><table>${expiring.map(b => `<tr><td>${esc(P(b.productId)?.name)}<div class="mute">${esc(b.code)}</div></td><td class="n">${b.left} packs</td><td class="n ${b.expiry < L.today() ? 'neg' : 'warn'}">${fmtD(b.expiry)}</td></tr>`).join('')}</table></div>` : ''}
    <h2>Plan from open orders</h2>
    ${pl.rows.length ? `<div class="card"><table><tr><th>Product</th><th class="n">Ordered</th><th class="n">In stock</th><th class="n">To make</th><th></th></tr>
      ${pl.rows.map(x => `<tr><td>${esc(pname(x.p))}</td><td class="n">${x.need}</td><td class="n">${x.stock}</td><td class="n ${x.short ? 'neg' : 'pos'}">${x.short ? x.short + (x.r ? `<div class="mute">${x.batches} batch${x.batches > 1 ? 'es' : ''}</div>` : '<div class="neg">no recipe</div>') : '✓'}</td>
        <td class="n">${x.batches ? `<button class="btn sm" data-act="makeBatch" data-r="${x.r.id}" data-n="${x.batches}">Make</button>` : ''}</td></tr>`).join('')}</table>
      ${pl.buy.length ? `<h2 class="neg" style="margin-top:12px">Buy before making</h2><table>${pl.buy.map(x => `<tr><td>${esc(x.m.name)}</td><td class="n">${num(x.short)} ${esc(x.m.unit)}</td><td class="n mute">≈ ${rs(x.short * x.m.price)}</td></tr>`).join('')}</table>` : ''}</div>`
      : empty('No open orders waiting for stock.')}
    <h2>Recent batches</h2>
    ${recent.length ? `<div class="card"><table><tr><th>Batch</th><th class="n">Made</th><th class="n">Left</th><th class="n">Expiry</th></tr>
      ${recent.map(b => `<tr><td>${esc(P(b.productId)?.name)}<div class="mute">${esc(b.code)} · ${fmtD(b.date)}</div></td><td class="n">${b.packs}</td><td class="n">${b.left}</td><td class="n">${fmtD(b.expiry)}</td></tr>`).join('')}</table></div>` : empty('No batches yet.')}`];
};
A.makeBatch = d => {
  const prs = S.recipes.filter(r => r.kind === 'product');
  if (!prs.length) return toast('Add a product recipe first (More → Recipes)', true);
  const f = sheet('Make a batch', `
    <label>What are you making?</label><select name="recipeId">${prs.map(r => opt(r.id, `${pname(P(r.productId))} — ${r.yieldQty} packs per batch`, d.r)).join('')}</select>
    <div class="two"><div><label>Number of batches</label><input type="number" name="count" min="0.1" step="any" inputmode="decimal" value="${d.n || 1}"></div><div><label>Date made</label><input type="date" name="date" value="${L.today()}"></div></div>
    <div id="prev"></div>`, fd => {
    const b = L.makeBatch(S, fd.get('recipeId'), +fd.get('count'), fd.get('date'));
    toast(`Made ${b.packs} packs · batch ${b.code} · expires ${fmtD(b.expiry)}`);
  }, 'Save batch');
  const u = () => {
    const r = R(f.recipeId.value), n = +f.count.value || 0, packs = Math.round(r.yieldQty * n), need = L.needs(S, r, packs), cpp = L.packCost(S, r.productId);
    f.querySelector('#prev').innerHTML = `<div class="card" style="margin-top:12px"><div class="between"><span>Packs out</span><b>${packs}</b></div>
      <div class="between"><span>Cost per pack</span><span>${rs2(cpp)}</span></div><div class="between"><span>Batch cost</span><b>${rs(cpp * packs)}</b></div>
      <table style="margin-top:8px"><tr><th>Uses</th><th class="n">Qty</th><th class="n">In stock</th></tr>${Object.entries(need).map(([mid, q]) => { const m = M(mid); return m ? `<tr><td>${esc(m.name)}</td><td class="n">${num(q)} ${esc(m.unit)}</td><td class="n ${m.stock < q ? 'neg' : ''}">${num(m.stock)}</td></tr>` : ''; }).join('')}</table>
      <p class="mute">Red = not enough in stock. You can still save; stock goes negative until you record the purchase.</p></div>`;
  };
  f.addEventListener('input', u); u();
};

// ================= STOCK =================
V.stock = () => ['Stock', `
  <h2>Frozen packs</h2><div class="list">${S.products.map(p => `<div class="card" data-go="#product/${p.id}"><div class="between"><span class="row">${thumb(p)}<span><b>${esc(p.name)}</b> <span class="mute">${esc(p.pack)}</span></span></span>
    <span class="big ${p.stock <= (p.lowAt || 0) ? 'neg' : ''}">${p.stock}</span></div>${p.stock <= (p.lowAt || 0) ? '<div class="neg mute">Low stock</div>' : ''}${p.retail > 0 ? '' : '<div class="warn mute">Price not set — tap to set</div>'}</div>`).join('') || empty('No products')}</div>
  <div class="btns"><button class="btn alt" data-act="productForm">＋ Product</button></div>
  <h2>Raw materials</h2>
  <div class="btns" style="margin-bottom:10px"><button class="btn" style="flex:1" data-act="buy">＋ Record purchase</button><button class="btn alt" data-act="materialForm">＋ Material</button></div>
  <div class="card"><table><tr><th>Material</th><th class="n">Stock</th><th class="n">Price</th></tr>
    ${S.materials.map(m => `<tr data-go="#material/${m.id}"><td>${esc(m.name)}</td><td class="n ${m.stock < 0 ? 'neg' : ''}">${num(m.stock)} ${esc(m.unit)}</td><td class="n">${rs2(m.price)}/${esc(m.unit)}</td></tr>`).join('')}</table></div>`];
V.products = V.stock;

V.product = id => {
  const p = P(id); if (!p) return ['Product', empty('Not found')];
  const r = L.productRecipe(S, p.id), c = L.packCost(S, p.id), oh = +S.settings.overheadPerPack || 0, full = c + oh, tm = +S.settings.targetMargin || 0;
  const batches = S.batches.filter(b => b.productId === p.id && b.left > 0);
  return [p.name, `
    ${p.img ? `<img src="${p.img}" alt="" style="width:100%;max-height:260px;object-fit:cover;border-radius:12px;margin-bottom:10px">` : ""}<div class="card"><div class="between"><div class="row">${p.img ? "" : thumb(p, 56)}<div><b>${esc(pname(p))}</b><div class="mute">Shelf life ${p.shelfDays} days · low-stock alert at ${p.lowAt}</div></div></div><span class="big">${p.stock}</span></div>
      <div class="btns" style="margin-top:8px"><button class="btn alt sm" data-act="productForm" data-id="${p.id}">Edit</button><button class="btn alt sm" data-act="adjust" data-k="p" data-id="${p.id}">Adjust stock</button></div></div>
    <h2>Costing (per pack)</h2>
    <div class="card">${r ? `<div class="between"><span>Materials + packing</span><span>${rs2(c)}</span></div>
      ${oh ? `<div class="between"><span>Overhead (Settings)</span><span>${rs2(oh)}</span></div>` : ''}
      <div class="between"><b>Full cost</b><b>${rs2(full)}</b></div><hr style="border:0;border-top:1px solid var(--line)">
      <div class="between"><span>Retail ${rs(p.retail)}</span><span class="${p.retail > full ? 'pos' : 'neg'}">profit ${rs2(p.retail - full)} · ${L.margin(p.retail, full)}%</span></div>
      <div class="between"><span>Bulk ${rs(p.bulk)}</span><span class="${p.bulk > full ? 'pos' : 'neg'}">profit ${rs2(p.bulk - full)} · ${L.margin(p.bulk, full)}%</span></div>
      <div class="mute" style="margin-top:6px">For a ${tm}% margin, charge at least <b>${rs(L.priceForMargin(full, tm))}</b></div>
      <div class="btns" style="margin-top:8px"><button class="btn alt sm" data-go="#recipe/${r.id}">Open recipe</button></div>`
      : `<p class="mute">No recipe yet, so cost is unknown.</p><button class="btn sm" data-act="recipeForm" data-pid="${p.id}">＋ Add recipe</button>`}</div>
    ${batches.length ? `<h2>Batches in freezer</h2><div class="card"><table>${batches.map(b => `<tr><td>${esc(b.code)}</td><td class="n">${b.left} packs</td><td class="n">exp ${fmtD(b.expiry)}</td></tr>`).join('')}</table></div>` : ''}`];
};
A.productForm = d => {
  const p = d.id ? P(d.id) : null;
  let img = p?.img || '';
  const f = sheet(p ? 'Edit product' : 'New product', `
    <label>Photo</label><div class="row"><span id="pimg">${thumb({ ...p, img }, 72)}</span>
      <div class="grow"><input type="file" name="photo" accept="image/*"><button type="button" class="btn alt sm" data-noimg style="margin-top:6px">Remove photo</button></div></div>
    <div class="two"><div><label>Name</label><input name="name" value="${esc(p?.name)}" placeholder="e.g. Shami Kabab"></div><div><label>Pack</label><input name="pack" value="${esc(p?.pack)}" placeholder="e.g. 12 pcs"></div></div>
    <div class="two"><div><label>Retail price</label><input type="number" name="retail" inputmode="decimal" value="${p?.retail ?? ''}"></div><div><label>Bulk price</label><input type="number" name="bulk" inputmode="decimal" value="${p?.bulk ?? ''}"></div></div>
    <div class="two"><div><label>Shelf life (days)</label><input type="number" name="shelfDays" value="${p?.shelfDays ?? 90}"></div><div><label>Low-stock alert at</label><input type="number" name="lowAt" value="${p?.lowAt ?? 5}"></div></div>`,
  fd => {
    const x = { name: need(fd.get('name').trim(), 'Enter a name'), pack: fd.get('pack').trim(), retail: +need(fd.get('retail'), 'Enter retail price'), bulk: +fd.get('bulk') || +fd.get('retail'), shelfDays: +fd.get('shelfDays') || 90, lowAt: +fd.get('lowAt') || 0, img };
    if (p) Object.assign(p, x); else { const n = { id: L.nid(S), stock: 0, ...x }; S.products.push(n); toast('Product added — now add its recipe'); go('#product/' + n.id); }
  });
  const show = () => { f.querySelector('#pimg').innerHTML = thumb({ name: f.name.value || p?.name, img }, 72); };
  f.photo.addEventListener('change', async () => { const file = f.photo.files[0]; if (!file) return; try { img = await shrink(file); show(); } catch (e) { toast(e.message, true); } });
  f.querySelector('[data-noimg]').onclick = () => { img = ''; f.photo.value = ''; show(); };
};
A.adjust = d => {
  const x = d.k === 'p' ? P(d.id) : M(d.id);
  sheet(`Adjust stock: ${x.name}`, `<p class="mute">Use after a physical count, or for damaged/expired stock.</p><label>Actual stock now${d.k === 'm' ? ` (${esc(x.unit)})` : ' (packs)'}</label><input type="number" step="any" name="v" value="${x.stock}">`,
    fd => { x.stock = +need(fd.get('v'), 'Enter the count'); });
};

V.material = id => {
  const m = M(id); if (!m) return ['Material', empty('Not found')];
  const buys = S.txns.filter(t => t.materialId === m.id).sort((a, b) => b.id - a.id);
  const used = S.recipes.filter(r => r.items.some(i => i.ref === 'm' && i.id === m.id));
  return [m.name, `<div class="card"><div class="between"><b>${esc(m.name)}</b><span>${rs2(m.price)} / ${esc(m.unit)}</span></div><div class="mute">In stock: ${num(m.stock)} ${esc(m.unit)}</div>
    <div class="btns" style="margin-top:8px"><button class="btn sm" data-act="buy" data-id="${m.id}">＋ Purchase</button><button class="btn alt sm" data-act="materialForm" data-id="${m.id}">Edit</button><button class="btn alt sm" data-act="adjust" data-k="m" data-id="${m.id}">Adjust stock</button></div></div>
    <h2>Price history</h2>${buys.length ? `<div class="card"><table><tr><th>Date</th><th class="n">Qty</th><th class="n">Paid</th><th class="n">Rate</th></tr>${buys.map(t => `<tr><td>${fmtD(t.date)}</td><td class="n">${num(t.qty)}</td><td class="n">${rs(t.amount)}</td><td class="n">${rs2(t.amount / t.qty)}</td></tr>`).join('')}</table></div>` : empty('No purchases recorded yet.')}
    <h2>Used in</h2><div class="card">${used.map(r => `<div data-go="#recipe/${r.id}" style="padding:4px 0">${esc(r.name)}</div>`).join('') || '<span class="mute">Not used in any recipe</span>'}</div>`];
};
A.materialForm = d => {
  const m = d.id ? M(d.id) : null;
  sheet(m ? 'Edit material' : 'New material', `<label>Name</label><input name="name" value="${esc(m?.name)}" placeholder="e.g. Green chilli">
    <div class="two"><div><label>Unit</label><input name="unit" value="${esc(m?.unit || 'kg')}" placeholder="kg / litre / pc"></div><div><label>Price per unit</label><input type="number" step="any" name="price" inputmode="decimal" value="${m?.price ?? ''}"></div></div>
    ${m ? '' : '<label>Stock now</label><input type="number" step="any" name="stock" value="0">'}`,
  fd => {
    const x = { name: need(fd.get('name').trim(), 'Enter a name'), unit: fd.get('unit').trim() || 'kg', price: +fd.get('price') || 0 };
    if (m) Object.assign(m, x); else S.materials.push({ id: L.nid(S), stock: +fd.get('stock') || 0, ...x });
  });
};
A.buy = d => {
  if (!S.materials.length) return toast('Add a material first', true);
  const f = sheet('Record purchase', `<label>Material</label><select name="m">${S.materials.map(m => opt(m.id, `${m.name} (${m.unit})`, d.id)).join('')}</select>
    <div class="two"><div><label>Quantity <span id="u"></span></label><input type="number" step="any" name="qty" inputmode="decimal"></div><div><label>Total paid (Rs)</label><input type="number" step="any" name="amount" inputmode="decimal"></div></div>
    <div class="two"><div><label>Paid from</label><select name="w">${S.wallets.map(w => opt(w.id, w.name)).join('')}</select></div><div><label>Date</label><input type="date" name="date" value="${L.today()}"></div></div><p class="mute" id="rate"></p>`,
  fd => { L.purchase(S, fd.get('m'), fd.get('qty'), fd.get('amount'), fd.get('w'), fd.get('date')); toast('Purchase saved · costs updated'); });
  const u = () => { const m = M(f.m.value); f.querySelector('#u').textContent = `(${m.unit})`; const q = +f.qty.value, a = +f.amount.value;
    f.querySelector('#rate').textContent = q > 0 && a > 0 ? `Rate ${rs2(a / q)}/${m.unit} (was ${rs2(m.price)})` : ''; };
  f.addEventListener('input', u); u();
};

// ================= RECIPES =================
V.recipes = () => {
  const row = r => `<div class="card" data-go="#recipe/${r.id}"><div class="between"><b>${esc(r.name)}</b><span>${rs2(L.unitCost(S, r))}/${r.kind === 'product' ? 'pack' : esc(r.unit || 'kg')}</span></div>
    <div class="mute">${r.kind === 'product' ? `${r.yieldQty} packs per batch` : `makes ${r.yieldQty} ${esc(r.unit || 'kg')}`} · ${r.items.length} ingredients</div></div>`;
  return ['Recipes', `<div class="btns" style="margin-bottom:10px"><button class="btn" style="flex:1" data-act="recipeForm">＋ New recipe</button></div>
    <p class="mute">Product recipes turn materials into packs. Prep recipes (mixes, marinades) are used inside other recipes; change one and every product using it updates.</p>
    <h2>Product recipes</h2><div class="list">${S.recipes.filter(r => r.kind === 'product').map(row).join('') || empty('None')}</div>
    <h2>Prep recipes (mixes)</h2><div class="list">${S.recipes.filter(r => r.kind === 'prep').map(row).join('') || empty('None')}</div>`];
};
V.recipe = id => {
  const r = R(id); if (!r) return ['Recipe', empty('Not found')];
  const lines = r.items.map(i => { const x = i.ref === 'm' ? M(i.id) : R(i.id); const u = i.ref === 'm' ? x?.price : L.unitCost(S, x);
    return { name: x?.name || '(deleted)', unit: i.ref === 'm' ? x?.unit : (x?.unit || 'kg'), qty: i.qty, cost: (u || 0) * i.qty, prep: i.ref === 'r', rid: i.id }; });
  const total = lines.reduce((a, l) => a + l.cost, 0);
  return [r.name, `<div class="card"><b>${esc(r.name)}</b><div class="mute">${r.kind === 'product' ? `Product: ${esc(pname(P(r.productId)))} · ${r.yieldQty} packs per batch` : `Prep recipe · makes ${r.yieldQty} ${esc(r.unit || 'kg')}`}</div>
      <div class="btns" style="margin-top:8px"><button class="btn alt sm" data-act="recipeForm" data-id="${r.id}">Edit recipe</button>${r.kind === 'product' ? `<button class="btn sm" data-act="makeBatch" data-r="${r.id}">Make batch</button>` : ''}</div></div>
    <div class="card"><table><tr><th>Ingredient (per batch)</th><th class="n">Qty</th><th class="n">Cost</th></tr>
      ${lines.map(l => `<tr${l.prep ? ` data-go="#recipe/${l.rid}"` : ''}><td>${esc(l.name)}${l.prep ? ' <span class="tag">mix</span>' : ''}</td><td class="n">${num(l.qty)} ${esc(l.unit)}</td><td class="n">${rs2(l.cost)}</td></tr>`).join('')}
      <tr><td colspan="2"><b>Batch cost</b></td><td class="n"><b>${rs2(total)}</b></td></tr>
      <tr><td colspan="2">Per ${r.kind === 'product' ? 'pack' : esc(r.unit || 'kg')}</td><td class="n"><b>${rs2(total / r.yieldQty)}</b></td></tr></table></div>`];
};
A.recipeForm = d => {
  const r = d.id ? R(d.id) : null;
  const ingOpts = sel => S.materials.map(m => opt('m:' + m.id, `${m.name} (${m.unit})`, sel)).join('') +
    S.recipes.filter(x => x.kind === 'prep' && x.id !== r?.id).map(x => opt('r:' + x.id, `🥣 ${x.name} (${x.unit || 'kg'})`, sel)).join('');
  const rowH = (sel = '', q = '') => `<div class="row ing" style="margin-top:6px"><select class="grow" name="ing">${ingOpts(sel)}</select><input name="iq" type="number" step="any" inputmode="decimal" style="width:90px" placeholder="qty" value="${q}"><button type="button" class="btn alt sm" data-rm>✕</button></div>`;
  const f = sheet(r ? 'Edit recipe' : 'New recipe', `
    <label>Type</label><select name="kind">${opt('product', 'Product recipe (makes packs)', r?.kind || (d.pid ? 'product' : ''))}${opt('prep', 'Prep recipe (mix / marinade)', r?.kind)}</select>
    <div id="kp"><label>Product</label><select name="productId">${S.products.map(p => opt(p.id, pname(p), r?.productId ?? d.pid)).join('')}</select></div>
    <label>Name</label><input name="name" value="${esc(r?.name)}" placeholder="e.g. Paratha batch">
    <div class="two"><div><label id="yl">Packs per batch</label><input type="number" step="any" name="yieldQty" inputmode="decimal" value="${r?.yieldQty ?? ''}"></div><div id="ku"><label>Unit</label><input name="unit" value="${esc(r?.unit || 'kg')}"></div></div>
    <label>Ingredients for one batch (include packing bags and labels)</label><div id="ings">${(r?.items || [{}]).map(i => rowH(i.ref ? `${i.ref}:${i.id}` : '', i.qty ?? '')).join('')}</div>
    <button type="button" class="btn alt sm" style="margin-top:8px" data-add>＋ Ingredient</button>
    ${r ? `<button type="button" class="btn bad sm" style="margin-top:8px;float:right" data-del>Delete recipe</button>` : ''}`,
  (fd, form) => {
    const kind = fd.get('kind'), items = [...form.querySelectorAll('.ing')].map(el => { const [ref, id] = el.querySelector('select').value.split(':'); return { ref, id: +id, qty: +el.querySelector('input').value }; }).filter(i => i.qty > 0);
    if (!items.length) throw Error('Add at least one ingredient with a quantity');
    const x = { kind, name: need(fd.get('name').trim(), 'Enter a name'), yieldQty: +fd.get('yieldQty'), items, unit: fd.get('unit').trim() || 'kg', productId: kind === 'product' ? +fd.get('productId') : undefined };
    if (!(x.yieldQty > 0)) throw Error('Yield must be more than 0');
    if (kind === 'product' && S.recipes.some(o => o.kind === 'product' && o.productId === x.productId && o.id !== r?.id)) throw Error('That product already has a recipe — edit that one');
    if (r) Object.assign(r, x); else { const n = { id: L.nid(S), ...x }; S.recipes.push(n); go('#recipe/' + n.id); }
  });
  const u = () => { const prod = f.kind.value === 'product'; f.querySelector('#kp').hidden = !prod; f.querySelector('#ku').hidden = prod; f.querySelector('#yl').textContent = prod ? 'Packs per batch' : 'Batch makes (qty)'; };
  f.kind.addEventListener('change', u); u();
  f.addEventListener('click', e => {
    if (e.target.closest('[data-add]')) f.querySelector('#ings').insertAdjacentHTML('beforeend', rowH());
    if (e.target.closest('[data-rm]')) e.target.closest('.ing').remove();
    if (e.target.closest('[data-del]')) {
      if (S.recipes.some(x => x.items.some(i => i.ref === 'r' && i.id === r.id))) return toast('Another recipe uses this mix — remove it there first', true);
      if (confirm('Delete this recipe?')) { S.recipes = S.recipes.filter(x => x.id !== r.id); closeSheet(); save(); history.back(); }
    }
  });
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
  if (t.cat === 'Purchase') return toast('Purchases changed stock and prices; fix them with Adjust stock / Edit material instead', true);
  if (t.orderId) return toast('This came from an order delivery and cannot be deleted here', true);
  if (confirm(`Delete this ${t.cat} of ${rs(t.amount)}?`)) act(() => { S.txns = S.txns.filter(x => x.id !== t.id); });
};

// ================= MORE =================
V.more = () => ['More', `<div class="list">${[['#customers', '👥 Customers'], ['#recipes', '🥣 Recipes & costing'], ['#stock', '🧊 Products & prices'], ['#reports', '📊 Reports'], ['#backup', '💾 Backup & restore'], ['#settings', '⚙️ Settings']]
  .map(([h, l]) => `<div class="card" data-go="${h}"><b>${l}</b></div>`).join('')}</div>
  <div class="card" data-act="checkUpdate"><b>⬆ Check for updates</b><div class="mute">This is build ${window.APP_BUILD || 0}</div></div>
  <p class="mute">Last backup: ${S.settings.lastBackup ? fmtD(S.settings.lastBackup) : '<b class="neg">never</b>'}</p>`];

V.customers = () => ['Customers', `<div class="btns" style="margin-bottom:10px"><button class="btn" style="flex:1" data-act="customerForm">＋ New customer</button></div>
  <div class="list">${S.customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => { const b = L.customerBalance(S, c.id);
    return `<div class="card" data-go="#customer/${c.id}"><div class="between"><b>${esc(c.name)}</b>${c.type === 'bulk' ? '<span class="tag">bulk</span>' : ''}</div><div class="between"><span class="mute">${esc(c.phone)}</span>${b > 0 ? `<span class="neg">owes ${rs(b)}</span>` : b < 0 ? `<span class="pos">advance ${rs(-b)}</span>` : ''}</div></div>`; }).join('') || empty('No customers yet.')}</div>`];
V.customer = id => {
  const c = C(id); if (!c) return ['Customer', empty('Not found')];
  const b = L.customerBalance(S, c.id), os = S.orders.filter(o => o.customerId === c.id).sort((a, b) => b.id - a.id), pays = S.txns.filter(t => t.customerId === c.id && t.type === 'in').sort((a, b) => b.id - a.id);
  return [c.name, `<div class="card"><div class="between"><b>${esc(c.name)}</b><span class="tag">${c.type === 'bulk' ? 'bulk' : 'household'}</span></div><div class="mute">${esc(c.phone)}${c.address ? ' · ' + esc(c.address) : ''}</div>
      <div class="between" style="margin-top:8px"><span>Balance</span><span class="big ${b > 0 ? 'neg' : ''}">${rs(b)}</span></div>
      <div class="btns" style="margin-top:8px"><button class="btn sm" data-act="receive" data-c="${c.id}">Receive</button><button class="btn wa sm" data-act="remind" data-c="${c.id}">Remind</button>
      ${c.phone ? `<a class="btn alt sm" href="tel:${esc(c.phone)}" style="text-decoration:none">Call</a>` : ''}<button class="btn alt sm" data-act="customerForm" data-id="${c.id}">Edit</button><button class="btn alt sm" data-act="reorder" data-id="${c.id}">Repeat last order</button></div></div>
    <h2>Orders</h2><div class="list">${os.map(o => `<div class="card" data-go="#order/${o.id}"><div class="between"><span>#${o.no} · ${fmtD(o.status === 'delivered' ? o.deliveredOn : o.due)}</span>${statusTag(o.status)}</div><div class="between"><span class="mute">${o.items.map(i => `${i.qty}× ${esc(P(i.productId)?.name)}`).join(', ')}</span><b>${rs(L.orderTotal(o))}</b></div></div>`).join('') || empty('No orders')}</div>
    <h2>Payments</h2>${pays.length ? `<div class="card"><table>${pays.map(t => `<tr><td>${fmtD(t.date)} <span class="mute">${esc(t.cat)}${t.note ? ' · ' + esc(t.note) : ''}</span></td><td class="n pos">${rs(t.amount)}</td></tr>`).join('')}</table></div>` : empty('No payments')}`];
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
  orderForm(); const f = $('.sheet');
  f.customerId.value = d.id; last.items.forEach(i => { if (f['q_' + i.productId]) f['q_' + i.productId].value = i.qty; });
  f.delivery.value = last.delivery; f.riderCost.value = last.riderCost; f.dispatchEvent(new Event('input'));
};

V.reports = () => {
  const t = L.today(), m0 = t.slice(0, 8) + '01', pm = new Date(m0 + 'T00:00:00Z'); pm.setUTCMonth(pm.getUTCMonth() - 1);
  const pm0 = pm.toISOString().slice(0, 10), pmEnd = L.addDays(m0, -1);
  const ranges = { today: ['Today', t, t], week: ['Last 7 days', L.addDays(t, -6), t], month: ['This month', m0, t], last: ['Last month', pm0, pmEnd], all: ['All time', '0000', '9999'] };
  const [, from, to] = ranges[ui.rep], r = L.report(S, from, to);
  const items = Object.entries(r.items).sort((a, b) => b[1].profit - a[1].profit);
  return ['Reports', `<div class="chips">${Object.entries(ranges).map(([k, [l]]) => `<button class="chip ${k === ui.rep ? 'on' : ''}" data-act="rep" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="kpi"><div class="card"><div class="mute">Sales (${r.orders} orders)</div><div class="big">${rs(r.sales)}</div></div>
      <div class="card"><div class="mute">Net profit</div><div class="big ${r.net >= 0 ? 'pos' : 'neg'}">${rs(r.net)}</div></div></div>
    <div class="card" style="margin-top:10px"><div class="between"><span>Sales</span><span>${rs(r.sales)}</span></div>
      <div class="between"><span>− Cost of goods sold</span><span>${rs(r.cogs)}</span></div><div class="between"><b>Gross profit</b><b>${rs(r.gross)}</b></div>
      ${Object.entries(r.exp).map(([k, v]) => `<div class="between mute"><span>− ${esc(k)}</span><span>${rs(v)}</span></div>`).join('')}
      <div class="between"><b>Net profit</b><b class="${r.net >= 0 ? 'pos' : 'neg'}">${rs(r.net)}</b></div></div>
    <h2>By product</h2>${items.length ? `<div class="card"><table><tr><th>Product</th><th class="n">Packs</th><th class="n">Sales</th><th class="n">Profit</th></tr>
      ${items.map(([pid, x]) => `<tr><td>${esc(P(pid)?.name)}</td><td class="n">${x.qty}</td><td class="n">${num(x.sales)}</td><td class="n ${x.profit >= 0 ? 'pos' : 'neg'}">${num(x.profit)}</td></tr>`).join('')}</table></div>` : empty('No deliveries in this period.')}
    <h2>Cash flow</h2><div class="card"><div class="between"><span>Raw materials bought</span><span>${rs(r.purchases)}</span></div>
      <div class="between"><span>Received from customers</span><span>${rs(r.received)}</span></div><div class="between"><span>Khata outstanding (today)</span><b class="neg">${rs(r.receivable)}</b></div></div>
    <p class="mute">Profit uses the material cost of each pack at the time it was delivered. Material purchases are stock, so they're not counted as expenses.</p>`];
};
A.rep = d => { ui.rep = d.k; render(); };

V.backup = () => ['Backup & restore', `<div class="card"><b>Your data lives only on this phone.</b><p class="mute">If the phone is lost or the app is uninstalled, it's gone. Export a backup every few days and send it to yourself on WhatsApp or Google Drive.</p>
    <button class="btn" data-act="exportData">⬆ Export backup</button></div>
  <div class="card"><b>Restore</b><p class="mute">Replaces everything on this phone with a backup file.</p><input type="file" id="imp" accept=".json,application/json"></div>`];
A.exportData = async () => {
  const json = JSON.stringify(S), name = `alwahab-backup-${L.today()}.json`, Cap = window.Capacitor;
  try {
    if (Cap?.isNativePlatform?.() && Cap.nativePromise) { // no bundler, so call the native plugins through the bridge directly
      const r = await Cap.nativePromise('Filesystem', 'writeFile', { path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
      await Cap.nativePromise('Share', 'share', { title: name, files: [r.uri] });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name; a.click();
    }
    S.settings.lastBackup = L.today(); save(); toast('Backup exported');
  } catch (e) { toast('Export failed: ' + e.message, true); }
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
    <p class="mute">Overhead per pack = monthly fixed costs (rent, freezer electricity, salaries) ÷ packs you make a month. Used for pricing only.</p>
    <label>Warn about expiry this many days ahead</label><input type="number" name="lowDays" value="${S.settings.lowDays || 7}">
    <button class="btn" style="margin-top:12px">Save settings</button></form>
  <h2>Wallets</h2><div class="card">${S.wallets.map(w => `<div class="between" style="padding:4px 0"><span>${esc(w.name)}</span><button class="btn alt sm" data-act="walletForm" data-id="${w.id}">Rename</button></div>`).join('')}
    <button class="btn alt sm" style="margin-top:8px" data-act="walletForm">＋ Wallet</button></div>`];
document.addEventListener('submit', e => {
  if (e.target.id !== 'setf') return; e.preventDefault();
  const fd = new FormData(e.target);
  act(() => Object.assign(S.settings, { bizName: fd.get('bizName').trim() || 'My Business', phone: fd.get('phone').trim(), overheadPerPack: +fd.get('overheadPerPack') || 0, targetMargin: Math.min(95, +fd.get('targetMargin') || 0), lowDays: +fd.get('lowDays') || 7 }));
  toast('Settings saved');
});
A.walletForm = d => { const w = d.id ? W(d.id) : null;
  sheet(w ? 'Rename wallet' : 'New wallet', `<label>Name</label><input name="name" value="${esc(w?.name)}">`, fd => { const name = need(fd.get('name').trim(), 'Enter a name'); if (w) w.name = name; else S.wallets.push({ id: L.nid(S), name }); }); };

// ---------- app updates: newest GitHub Release of the public repo ----------
const REPO = 'dotwaseem/alwahab';
async function checkUpdate(manual) {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw Error('GitHub answered ' + r.status);
    const rel = await r.json(), n = +String(rel.tag_name || '').replace(/\D/g, ''), apk = (rel.assets || []).find(a => /\.apk$/.test(a.name));
    if (apk && n > (window.APP_BUILD || 0)) { ui.update = { n, url: apk.browser_download_url, notes: rel.body || '' }; render(); }
    else if (manual) toast(`You have the latest version (build ${window.APP_BUILD || 0})`);
  } catch (e) { if (manual) toast('Could not check for updates: ' + e.message, true); }
}
A.checkUpdate = () => checkUpdate(true);
A.installUpdate = () => { window.open(ui.update.url, '_blank'); toast('Downloading… then tap the file to install. Your data stays.'); };
A.laterUpdate = () => { ui.update = null; render(); };

// ---------- start ----------
(async () => {
  try { S = await DB.get(); } catch (e) { toast('Could not open storage: ' + e.message, true); }
  if (!S) { S = L.seed(); await save(); }
  navigator.storage?.persist?.();
  render();
  if (window.Capacitor?.isNativePlatform?.()) checkUpdate(false); // quietly, once per app start
})();
