// Pure business logic (no DOM). Used by app.js in the browser and by test.js in node.
const L = (() => {
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const byId = (arr, id) => arr.find(x => x.id === +id);
  const nid = s => (s.seq = (s.seq || 0) + 1);
  const r2 = n => Math.round(n * 100) / 100;

  // ---------- costing ----------
  const packCost = (s, pid) => r2(+(byId(s.products, pid)?.cost) || 0); // you set cost per pack on the product
  const margin = (price, cost) => price > 0 ? r2((price - cost) / price * 100) : 0;
  const priceForMargin = (cost, pct) => pct < 100 ? Math.ceil(cost / (1 - pct / 100) / 10) * 10 : 0; // rounded up to Rs 10

  // only for installs made before recipes were removed: their recipe's cost becomes the product's cost per pack
  function unitCost(s, recipe, depth = 0) {
    if (!recipe || depth > 8 || !(recipe.yieldQty > 0)) return 0;
    let t = 0;
    for (const it of recipe.items) t += it.ref === 'm' ? (byId(s.materials || [], it.id)?.price || 0) * it.qty : unitCost(s, byId(s.recipes, it.id), depth + 1) * it.qty;
    return t / recipe.yieldQty;
  }
  const recipeCost = (s, pid) => r2(unitCost(s, (s.recipes || []).find(r => r.kind === 'product' && r.productId === +pid)));

  // ---------- money ----------
  function addTxn(s, t) {
    t.amount = r2(+t.amount);
    if (!(t.amount > 0)) throw Error('Amount must be more than 0');
    if (!byId(s.wallets, t.walletId)) throw Error('Pick a wallet');
    if (t.type === 'transfer' && (!byId(s.wallets, t.toWalletId) || +t.toWalletId === +t.walletId)) throw Error('Pick a different wallet to transfer to');
    const x = { id: nid(s), date: t.date || today(), ...t, walletId: +t.walletId };
    if (x.toWalletId) x.toWalletId = +x.toWalletId;
    s.txns.push(x);
    return x;
  }
  const walletBalance = (s, wid) => r2(s.txns.reduce((a, t) =>
    a + (t.walletId === wid ? (t.type === 'in' ? t.amount : -t.amount) : 0) + (t.type === 'transfer' && t.toWalletId === wid ? t.amount : 0), 0));

  // ---------- orders ----------
  const orderTotal = o => r2(o.items.reduce((t, i) => t + i.qty * i.price, 0) + (+o.delivery || 0) - (+o.discount || 0));
  const orderPaid = (s, o) => r2(s.txns.filter(t => t.orderId === o.id && t.type === 'in').reduce((a, t) => a + t.amount, 0));
  const orderCost = o => r2(o.items.reduce((t, i) => t + i.qty * (i.cost || 0), 0) + (+o.riderCost || 0));

  function newOrder(s, o) {
    const c = byId(s.customers, o.customerId);
    if (!c) throw Error('Pick a customer');
    const items = o.items.filter(i => i.qty > 0).map(i => {
      const p = byId(s.products, i.productId);
      const price = +(i.price ?? (c.type === 'bulk' ? p.bulk : p.retail));
      if (!(price > 0)) throw Error(`Set a price for ${p.name} first (Stock → ${p.name} → Edit)`);
      return { productId: p.id, qty: +i.qty, price };
    });
    if (!items.length) throw Error('Add at least one item');
    const x = {
      id: nid(s), no: s.orders.reduce((m, o) => Math.max(m, o.no), 0) + 1, date: o.date || today(), due: o.due || o.date || today(),
      customerId: c.id, items, delivery: +o.delivery || 0, discount: +o.discount || 0, riderCost: +o.riderCost || 0,
      note: o.note || '', status: 'new',
    };
    s.orders.push(x);
    return x;
  }

  // delivered: stock leaves, cost is frozen, rider fee + payment recorded, rest goes to khata
  function deliver(s, orderId, paid, walletId, date = today()) {
    const o = byId(s.orders, orderId);
    if (!o || o.status === 'delivered' || o.status === 'cancelled') throw Error('This order cannot be delivered');
    paid = +paid || 0;
    if (paid < 0 || paid > orderTotal(o)) throw Error('Amount received must be between 0 and the order total');
    if ((paid > 0 || o.riderCost > 0) && !byId(s.wallets, walletId)) throw Error('Pick a wallet');
    for (const i of o.items) {
      const p = byId(s.products, i.productId);
      i.cost = packCost(s, i.productId);
      p.stock -= i.qty;
    }
    o.status = 'delivered'; o.deliveredOn = date;
    if (paid > 0) addTxn(s, { type: 'in', cat: 'Order payment', walletId, amount: paid, orderId: o.id, customerId: o.customerId, date, note: `Order #${o.no}` });
    if (o.riderCost > 0) addTxn(s, { type: 'out', cat: 'Delivery', walletId, amount: o.riderCost, orderId: o.id, date, note: `Rider fee, order #${o.no}` });
    return o;
  }

  // delete an order; a delivered one puts its packs back and removes its payment and rider-fee entries
  function deleteOrder(s, orderId) {
    const o = byId(s.orders, orderId);
    if (!o) throw Error('Order not found');
    if (o.status === 'delivered') for (const i of o.items) { const p = byId(s.products, i.productId); if (p) p.stock += i.qty; }
    s.txns = s.txns.filter(t => t.orderId !== o.id);
    s.orders = s.orders.filter(x => x.id !== o.id);
  }
  function deleteCustomer(s, cid) {
    if (s.orders.some(o => o.customerId === +cid)) throw Error('This customer has orders. Delete their orders first.');
    if (s.txns.some(t => t.customerId === +cid)) throw Error('This customer has payments recorded. Delete those first (Money → tap the payment).');
    s.customers = s.customers.filter(c => c.id !== +cid);
  }
  function deleteProduct(s, pid) {
    if (s.orders.some(o => o.items.some(i => i.productId === +pid))) throw Error('This product is in past orders, so it can\'t be deleted. You can rename it instead.');
    s.products = s.products.filter(p => p.id !== +pid);
  }
  // what the customer owes: delivered order totals minus everything they paid
  const customerBalance = (s, cid) => r2(
    s.orders.filter(o => o.customerId === cid && o.status === 'delivered').reduce((a, o) => a + orderTotal(o), 0) -
    s.txns.filter(t => t.customerId === cid && t.type === 'in').reduce((a, t) => a + t.amount, 0));

  // ---------- reports ----------
  const OPEN = ['new', 'packed', 'out'];

  // money spent on raw materials is already inside each pack's cost, so it's not subtracted from profit again
  const STOCK_CATS = ['Raw materials', 'Purchase'];
  function report(s, from, to) {
    const inR = d => d >= from && d <= to;
    const orders = s.orders.filter(o => o.status === 'delivered' && inR(o.deliveredOn));
    const sales = r2(orders.reduce((a, o) => a + orderTotal(o), 0));
    const cogs = r2(orders.reduce((a, o) => a + o.items.reduce((b, i) => b + i.qty * i.cost, 0), 0));
    const exp = {};
    for (const t of s.txns) if (t.type === 'out' && !STOCK_CATS.includes(t.cat) && inR(t.date)) exp[t.cat] = r2((exp[t.cat] || 0) + t.amount);
    const expenses = r2(Object.values(exp).reduce((a, b) => a + b, 0));
    const items = {};
    for (const o of orders) for (const i of o.items) {
      const x = items[i.productId] ||= { qty: 0, sales: 0, profit: 0 };
      x.qty += i.qty; x.sales = r2(x.sales + i.qty * i.price); x.profit = r2(x.profit + i.qty * (i.price - i.cost));
    }
    const purchases = r2(s.txns.filter(t => STOCK_CATS.includes(t.cat) && inR(t.date)).reduce((a, t) => a + t.amount, 0));
    const received = r2(s.txns.filter(t => t.type === 'in' && t.customerId && inR(t.date)).reduce((a, t) => a + t.amount, 0));
    const receivable = r2(s.customers.reduce((a, c) => a + Math.max(0, customerBalance(s, c.id)), 0));
    const customers = {};
    for (const o of orders) { const x = customers[o.customerId] ||= { orders: 0, sales: 0 }; x.orders++; x.sales = r2(x.sales + orderTotal(o)); }
    return { orders: orders.length, sales, cogs, gross: r2(sales - cogs), exp, expenses, net: r2(sales - cogs - expenses), items, purchases, received, receivable,
      customers, avgOrder: orders.length ? r2(sales / orders.length) : 0, margin: sales ? r2((sales - cogs - expenses) / sales * 100) : 0 };
  }

  // sales and gross profit per day (short ranges) or per month (long ranges), for the chart
  function series(s, from, to) {
    const days = Math.round((new Date(to + 'T00:00:00Z') - new Date(from + 'T00:00:00Z')) / 864e5) + 1, byMonth = days > 62;
    const keys = [];
    if (byMonth) { for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addDays(m + '-28', 5).slice(0, 7)) keys.push(m); }
    else for (let d = from; d <= to; d = addDays(d, 1)) keys.push(d);
    const map = Object.fromEntries(keys.map(k => [k, { key: k, sales: 0, profit: 0 }]));
    for (const o of s.orders) {
      if (o.status !== 'delivered' || o.deliveredOn < from || o.deliveredOn > to) continue;
      const x = map[byMonth ? o.deliveredOn.slice(0, 7) : o.deliveredOn]; if (!x) continue;
      x.sales = r2(x.sales + orderTotal(o)); x.profit = r2(x.profit + orderTotal(o) - o.items.reduce((a, i) => a + i.qty * i.cost, 0));
    }
    return { byMonth, points: keys.map(k => map[k]) };
  }
  const pctChange = (now, before) => before ? r2((now - before) / Math.abs(before) * 100) : null;

  // ISO week name, e.g. '2026-W51' (weeks start Monday; the week belongs to the year of its Thursday)
  function isoWeek(d) {
    const x = new Date(d + 'T00:00:00Z'), day = (x.getUTCDay() + 6) % 7;
    x.setUTCDate(x.getUTCDate() - day + 3);
    const y = x.getUTCFullYear(), w = 1 + Math.floor((x - Date.UTC(y, 0, 1)) / 864e5 / 7);
    return `${y}-W${String(w).padStart(2, '0')}`;
  }
  // one month's report as CSV (opens in Excel / Google Sheets)
  function reportCsv(s, from, to) {
    const month = to ? `${from} to ${to}` : from;
    if (!to) { to = from + '-31'; from = from + '-01'; } // a month like '2026-12'
    const r = report(s, from, to), q = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
    const rows = [[`${s.settings.bizName} — ${month}`, ''], ['Orders delivered', r.orders], ['Sales', r.sales], ['Cost of goods sold', r.cogs], ['Gross profit', r.gross],
      ...Object.entries(r.exp).map(([k, v]) => ['Expense: ' + k, v]), ['Net profit', r.net], ['Raw materials bought', r.purchases],
      ['Received from customers', r.received], ['Khata outstanding (at backup time)', r.receivable], [], ['Product', 'Packs', 'Sales', 'Profit'],
      ...Object.entries(r.items).map(([pid, x]) => [byId(s.products, pid)?.name || '?', x.qty, x.sales, x.profit])];
    return rows.map(r => r.map(q).join(',')).join('\n');
  }

  // phone digits in one form: 0300 1234567, +92 300 1234567 and 923001234567 all become 03001234567
  const phoneKey = ph => { const d = String(ph || '').replace(/\D/g, ''); return d.startsWith('92') ? '0' + d.slice(2) : d; };
  // customers matching what's typed: phone digits (3+) or part of the name; best matches first
  function findCustomers(s, q) {
    q = String(q || '').trim(); if (!q) return [];
    const digits = phoneKey(q), byPhone = /^[\d\s+()-]+$/.test(q) && digits.length >= 3, ql = q.toLowerCase();
    return s.customers.map(c => {
      const pk = phoneKey(c.phone), name = (c.name || '').toLowerCase();
      const score = byPhone ? (pk === digits ? 3 : pk.startsWith(digits) || pk.endsWith(digits) ? 2 : pk.includes(digits) ? 1 : 0)
        : (name.startsWith(ql) ? 3 : name.split(/\s+/).some(w => w.startsWith(ql)) ? 2 : name.includes(ql) ? 1 : 0);
      return { c, score };
    }).filter(x => x.score).sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name)).map(x => x.c);
  }

  // ---------- order from a WhatsApp message ----------
  // "2 shami, 1 aloo paratha\nfries x3" -> items. Numbers can be before or after the item; Urdu digits and ek/do/teen work too.
  const SYN = { kebab: 'kabab', kabob: 'kabab', kebabs: 'kabab', kababs: 'kabab', nugget: 'nuggets', chips: 'fries', fry: 'fries', patties: 'patty', pattys: 'patty',
    burger: 'patty', cheez: 'cheese', alu: 'aloo', alo: 'aloo', potato: 'aloo', plain: 'sada', simple: 'sada', chkn: 'chicken', chk: 'chicken', parathas: 'paratha', prathas: 'paratha', paratha: 'paratha', pratha: 'paratha', parotha: 'paratha' };
  const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chay: 6, chey: 6, saat: 7, aath: 8, nau: 9, das: 10, dozen: 12, darjan: 12 };
  const FILLER = new Set(['salam', 'assalam', 'asalam', 'aoa', 'alaikum', 'alaykum', 'walaikum', 'o', 'hi', 'hello', 'sir', 'ji', 'jee', 'x', 'pack', 'packs', 'packet', 'packets', 'pkt', 'pkts', 'pc', 'pcs', 'piece', 'pieces', 'box', 'boxes', 'please', 'plz', 'pls', 'and', 'aur', 'or', 'bhai', 'bhejo', 'bhej', 'dein', 'de', 'dena', 'chahiye', 'need', 'want', 'send', 'order', 'of', 'the', 'a', 'kg', 'g', 'gm', 'grams', 'family']);
  const tokens = str => String(str).toLowerCase().replace(/[٠-٩۰-۹]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d) + 1 ? '٠١٢٣٤٥٦٧٨٩'.indexOf(d) : '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
    .replace(/(\d)\s*x\b/g, '$1 ').replace(/\bx\s*(\d)/g, ' $1').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).map(t => SYN[t] || t);
  const tokMatch = (t, p) => t === p || (t.length >= 4 && p.startsWith(t)) || (p.length >= 4 && t.startsWith(p));
  function parseOrderText(s, text) {
    const raw = String(text || ''), phoneM = raw.replace(/[\s-]/g, '').match(/(\+?92|0)3\d{9}/);
    const lines = raw.split(/\n|,|;|\+|&|\band\b|\baur\b/i).map(x => x.trim()).filter(Boolean);
    const prodToks = s.products.map(p => ({ p, toks: tokens(p.name) }));
    const qty = {}, unknown = [];
    for (const line of lines) {
      if (/(\+?92|0)3\d{2}[\s-]?\d{7}/.test(line.replace(/\s/g, ''))) continue; // the phone number line
      const tk = tokens(line); let n = null; const words = [];
      for (const t of tk) { if (/^\d+$/.test(t) && n == null && +t < 1000) n = +t; else if (WORDNUM[t] && n == null) n = WORDNUM[t]; else if (!FILLER.has(t) && !/^\d+$/.test(t)) words.push(t); }
      if (!words.length) continue;
      let best = null;
      for (const { p, toks } of prodToks) {
        const hit = toks.filter(pt => words.some(w => tokMatch(w, pt))).length;
        if (!hit) continue;
        const sc = [hit, -(toks.length - hit)];
        if (!best || sc[0] > best.sc[0] || (sc[0] === best.sc[0] && sc[1] > best.sc[1])) best = { p, sc };
      }
      if (best) qty[best.p.id] = (qty[best.p.id] || 0) + (n || 1); else unknown.push(line);
    }
    return { items: Object.entries(qty).map(([pid, q]) => ({ productId: +pid, qty: q })), unknown, phone: phoneM ? phoneKey(phoneM[0]) : '' };
  }

  // ---------- customers who stopped ordering ----------
  // regulars (2+ orders, usually every ≤ 14 days) whose last order is overdue: at least 14 days and twice their usual gap
  function quietCustomers(s, today) {
    const days = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
    return s.customers.map(c => {
      const ds = s.orders.filter(o => o.customerId === c.id && o.status === 'delivered').map(o => o.deliveredOn).sort();
      if (ds.length < 2 || (c.snoozeUntil && c.snoozeUntil > today)) return null;
      const gap = days(ds[0], ds.at(-1)) / (ds.length - 1), since = days(ds.at(-1), today);
      return gap <= 14 && since >= Math.max(14, 2 * gap) ? { c, since, gap: Math.max(1, Math.round(gap)), last: ds.at(-1) } : null;
    }).filter(Boolean).sort((a, b) => b.since - a.since);
  }

  // ---------- misc ----------
  function waLink(phone, text) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '92' + d.slice(1); // Pakistani 03xx -> 923xx
    return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
  }

  function seed() {
    const s = { v: 1, seq: 100, settings: { bizName: 'Al Wahab Frozen Foods', phone: '', overheadPerPack: 0, targetMargin: 35, defaultDelivery: 50 },
      wallets: [], products: [], customers: [], orders: [], txns: [] };
    ['Cash', 'Bank', 'JazzCash / Easypaisa', 'Rider cash (to settle)'].forEach((name, i) => s.wallets.push({ id: i + 1, name }));
    ['Sada Paratha', 'Aloo Paratha', 'Chicken Paratha', 'Chicken Cheese Paratha'].forEach(n => s.products.push([n, '12 pcs']));
    [['Shami Kabab', '12 pcs'], ['Chapli Kabab', '6 pcs'], ['Nuggets', '500 g'], ['Chicken Patty', '6 pcs'], ['Frozen Fries', '1 kg']].forEach(x => s.products.push(x));
    // prices and cost start at 0 = not set yet
    s.products = s.products.map(([name, pack], i) => ({ id: 51 + i, name, pack, retail: 0, bulk: 0, cost: 0, stock: 0, lowAt: 5 }));
    return s;
  }

  return { today, addDays, byId, nid, r2, packCost, recipeCost, margin, priceForMargin,
    addTxn, walletBalance, orderTotal, orderPaid, orderCost, newOrder, deliver, deleteOrder, deleteCustomer, deleteProduct, customerBalance, OPEN, phoneKey, findCustomers, parseOrderText, quietCustomers, report, series, pctChange, isoWeek, reportCsv, waLink, seed };
})();
if (typeof module !== 'undefined') module.exports = L;
