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
const shrink = file => new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(file);
  im.onload = () => { const k = Math.min(1, 320 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', .8)); };
  im.onerror = () => rej(Error('Could not read that image')); im.src = u; });
const pname = p => p ? `${p.name} (${p.pack})` : '?';
const EXP_CATS = ['Raw materials', 'Rent', 'Electricity', 'Gas', 'Salaries', 'Delivery', 'Fuel', 'Packaging (misc)', 'Repairs', 'Other'];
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
const TABS = [['orders', '🧾', 'Orders'], ['stock', '📦', 'Stock'], ['money', '💰', 'Money'], ['more', '☰', 'More']];
const ui = { of: 'open', rep: 'month' };
const go = h => { location.hash = h; };
window.addEventListener('hashchange', () => { closeSheet(); render(); });

function render() {
  const [view, id] = (location.hash.slice(1) || 'orders').split('/');
  const tab = TABS.find(t => t[0] === view) ? view : { order: 'orders', product: 'stock', customer: 'more', customers: 'more', products: 'stock', reports: 'more', backup: 'more', settings: 'more', wallet: 'money' }[view] || 'orders';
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
    <div class="two"><div><label>Delivery date</label><input type="date" name="due" value="${o?.due || L.today()}"></div><div><label>Delivery charge (customer pays)</label><input type="number" name="delivery" inputmode="decimal" value="${o ? o.delivery || 0 : S.settings.defaultDelivery ?? 50}"></div></div>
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

// ================= STOCK =================
V.stock = () => ['Stock', `
  <div class="list">${S.products.map(p => `<div class="card" data-go="#product/${p.id}"><div class="between"><span class="row">${thumb(p)}<span><b>${esc(p.name)}</b> <span class="mute">${esc(p.pack)}</span></span></span>
    <span class="big ${p.stock <= (p.lowAt || 0) ? 'neg' : ''}">${p.stock}</span></div>${p.stock <= (p.lowAt || 0) ? '<div class="neg mute">Low stock</div>' : ''}${p.retail > 0 ? '' : '<div class="warn mute">Price not set — tap to set</div>'}${p.cost > 0 ? '' : '<div class="warn mute">Cost per pack not set</div>'}</div>`).join('') || empty('No products')}</div>
  <div class="btns"><button class="btn" style="flex:1" data-act="addPacks">＋ Add packs made</button><button class="btn alt" data-act="productForm">＋ Product</button></div>`];
V.products = V.stock;

V.product = id => {
  const p = P(id); if (!p) return ['Product', empty('Not found')];
  const c = +p.cost || 0, oh = +S.settings.overheadPerPack || 0, full = c + oh, tm = +S.settings.targetMargin || 0;
  return [p.name, `
    ${p.img ? `<img src="${p.img}" alt="" style="width:100%;max-height:260px;object-fit:cover;border-radius:12px;margin-bottom:10px">` : ''}<div class="card"><div class="between"><div class="row">${p.img ? '' : thumb(p, 56)}<div><b>${esc(pname(p))}</b><div class="mute">Low-stock alert at ${p.lowAt}</div></div></div><span class="big">${p.stock}</span></div>
      <div class="btns" style="margin-top:8px"><button class="btn sm" data-act="addPacks" data-id="${p.id}">＋ Add packs made</button><button class="btn alt sm" data-act="productForm" data-id="${p.id}">Edit</button><button class="btn alt sm" data-act="adjust" data-id="${p.id}">Adjust stock</button></div></div>
    <h2>Costing (per pack)</h2>
    <div class="card">${c ? `<div class="between"><span>Cost per pack</span><span>${rs2(c)}</span></div>
      ${oh ? `<div class="between"><span>Overhead (Settings)</span><span>${rs2(oh)}</span></div><div class="between"><b>Full cost</b><b>${rs2(full)}</b></div>` : ''}<hr style="border:0;border-top:1px solid var(--line)">
      <div class="between"><span>Retail ${rs(p.retail)}</span><span class="${p.retail > full ? 'pos' : 'neg'}">profit ${rs2(p.retail - full)} · ${L.margin(p.retail, full)}%</span></div>
      <div class="between"><span>Bulk ${rs(p.bulk)}</span><span class="${p.bulk > full ? 'pos' : 'neg'}">profit ${rs2(p.bulk - full)} · ${L.margin(p.bulk, full)}%</span></div>
      <div class="mute" style="margin-top:6px">For a ${tm}% margin, charge at least <b>${rs(L.priceForMargin(full, tm))}</b></div>`
      : `<p class="mute">Set this product's cost per pack (Edit) to see profit and margin.</p>`}</div>`];
};
A.productForm = d => {
  const p = d.id ? P(d.id) : null;
  let img = p?.img || '';
  const f = sheet(p ? 'Edit product' : 'New product', `
    <label>Photo</label><div class="row"><span id="pimg">${thumb({ ...p, img }, 72)}</span>
      <div class="grow"><input type="file" name="photo" accept="image/*"><button type="button" class="btn alt sm" data-noimg style="margin-top:6px">Remove photo</button></div></div>
    <div class="two"><div><label>Name</label><input name="name" value="${esc(p?.name)}" placeholder="e.g. Shami Kabab"></div><div><label>Pack</label><input name="pack" value="${esc(p?.pack)}" placeholder="e.g. 12 pcs"></div></div>
    <div class="two"><div><label>Retail price</label><input type="number" name="retail" inputmode="decimal" value="${p?.retail || ''}"></div><div><label>Bulk price</label><input type="number" name="bulk" inputmode="decimal" value="${p?.bulk || ''}"></div></div>
    <div class="two"><div><label>Cost per pack (your cost)</label><input type="number" step="any" name="cost" inputmode="decimal" value="${p?.cost || ''}"></div><div><label>Low-stock alert at</label><input type="number" name="lowAt" value="${p?.lowAt ?? 5}"></div></div>`,
  fd => {
    const x = { name: need(fd.get('name').trim(), 'Enter a name'), pack: fd.get('pack').trim(), retail: +need(fd.get('retail'), 'Enter retail price'), bulk: +fd.get('bulk') || +fd.get('retail'), cost: +fd.get('cost') || 0, lowAt: +fd.get('lowAt') || 0, img };
    if (p) Object.assign(p, x); else { const n = { id: L.nid(S), stock: 0, ...x }; S.products.push(n); toast('Product added'); go('#product/' + n.id); }
  });
  const show = () => { f.querySelector('#pimg').innerHTML = thumb({ name: f.name.value || p?.name, img }, 72); };
  f.photo.addEventListener('change', async () => { const file = f.photo.files[0]; if (!file) return; try { img = await shrink(file); show(); } catch (e) { toast(e.message, true); } });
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
V.more = () => ['More', `<div class="list">${[['#customers', '👥 Customers'], ['#stock', '🧊 Products & prices'], ['#reports', '📊 Reports'], ['#backup', '💾 Backup & restore'], ['#settings', '⚙️ Settings']]
  .map(([h, l]) => `<div class="card" data-go="${h}"><b>${l}</b></div>`).join('')}</div>
  <div class="card" data-act="checkUpdate"><b>⬆ Check for updates</b><div class="mute">This is build ${window.APP_BUILD || 0}</div></div>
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
    <p class="mute">Profit uses each pack's cost per pack at the time it was delivered. Raw materials spending isn't subtracted again, since each pack's cost already includes it.</p>`];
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
    <label>Default delivery charge for new orders (Rs)</label><input type="number" name="defaultDelivery" value="${S.settings.defaultDelivery ?? 50}">
    <p class="mute">Overhead per pack = monthly fixed costs (rent, freezer electricity, salaries) ÷ packs you make a month. Used for pricing only.</p>
    <button class="btn" style="margin-top:12px">Save settings</button></form>
  <h2>Wallets</h2><div class="card">${S.wallets.map(w => `<div class="between" style="padding:4px 0"><span>${esc(w.name)}</span><button class="btn alt sm" data-act="walletForm" data-id="${w.id}">Rename</button></div>`).join('')}
    <button class="btn alt sm" style="margin-top:8px" data-act="walletForm">＋ Wallet</button></div>`];
document.addEventListener('submit', e => {
  if (e.target.id !== 'setf') return; e.preventDefault();
  const fd = new FormData(e.target);
  act(() => Object.assign(S.settings, { bizName: fd.get('bizName').trim() || 'My Business', phone: fd.get('phone').trim(), overheadPerPack: +fd.get('overheadPerPack') || 0, targetMargin: Math.min(95, +fd.get('targetMargin') || 0), defaultDelivery: Math.max(0, +fd.get('defaultDelivery') || 0) }));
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
  else S.products.forEach(p => { if (p.cost == null) p.cost = L.recipeCost(S, p.id); }); // older installs: keep the cost their recipe gave
  navigator.storage?.persist?.();
  render();
  if (window.Capacitor?.isNativePlatform?.()) {
    checkUpdate(false); // quietly, once per app start
    const g = S.settings.drive; // automatic Drive backup, at most once a day
    if (g && g.last !== L.today()) driveBackup(false).catch(e => { S.settings.drive.err = e.message; save(); });
  }
})();
