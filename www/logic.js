// Pure business logic (no DOM). Used by app.js in the browser and by test.js in node.
const L = (() => {
  const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const byId = (arr, id) => arr.find(x => x.id === +id);
  const nid = s => (s.seq = (s.seq || 0) + 1);
  const r2 = n => Math.round(n * 100) / 100;

  // ---------- costing ----------
  // cost of ONE unit of the recipe's output (1 pack for product recipes, 1 kg/unit for prep recipes)
  function unitCost(s, recipe, depth = 0) {
    if (!recipe || depth > 8 || !(recipe.yieldQty > 0)) return 0;
    let t = 0;
    for (const it of recipe.items) {
      if (it.ref === 'm') { const m = byId(s.materials, it.id); if (m) t += m.price * it.qty; }
      else t += unitCost(s, byId(s.recipes, it.id), depth + 1) * it.qty;
    }
    return t / recipe.yieldQty;
  }
  const productRecipe = (s, pid) => s.recipes.find(r => r.kind === 'product' && r.productId === +pid);
  const packCost = (s, pid) => r2(unitCost(s, productRecipe(s, pid)));
  const margin = (price, cost) => price > 0 ? r2((price - cost) / price * 100) : 0;
  const priceForMargin = (cost, pct) => pct < 100 ? Math.ceil(cost / (1 - pct / 100) / 10) * 10 : 0; // rounded up to Rs 10

  // raw materials needed for `units` of a recipe's output, prep recipes expanded
  function needs(s, recipe, units, out = {}, depth = 0) {
    if (!recipe || depth > 8 || !(recipe.yieldQty > 0)) return out;
    const f = units / recipe.yieldQty;
    for (const it of recipe.items) {
      if (it.ref === 'm') out[it.id] = r2((out[it.id] || 0) + it.qty * f);
      else needs(s, byId(s.recipes, it.id), it.qty * f, out, depth + 1);
    }
    return out;
  }
  const shortages = (s, need) => Object.entries(need)
    .map(([id, q]) => { const m = byId(s.materials, id); return { m, need: q, short: r2(q - (m ? m.stock : 0)) }; })
    .filter(x => x.m && x.short > 0);

  // ---------- production ----------
  function makeBatch(s, recipeId, count, date = today()) {
    const r = byId(s.recipes, recipeId);
    if (!r || r.kind !== 'product') throw Error('Pick a product recipe');
    if (!(count > 0)) throw Error('Batch count must be more than 0');
    const p = byId(s.products, r.productId);
    if (!p) throw Error('This recipe is not linked to a product');
    const packs = Math.round(r.yieldQty * count);
    for (const [mid, q] of Object.entries(needs(s, r, packs))) { const m = byId(s.materials, mid); if (m) m.stock = r2(m.stock - q); }
    p.stock += packs;
    const n = s.batches.filter(b => b.date === date && b.productId === p.id).length + 1;
    const b = {
      id: nid(s), date, recipeId: r.id, productId: p.id, count, packs, left: packs,
      cost: r2(packCost(s, p.id) * packs),
      code: date.replace(/-/g, '').slice(2) + '-' + (p.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'P') + n,
      expiry: addDays(date, p.shelfDays || 90),
    };
    s.batches.push(b);
    return b;
  }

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

  function purchase(s, materialId, qty, amount, walletId, date) {
    const m = byId(s.materials, materialId);
    if (!m) throw Error('Pick a material');
    qty = +qty; if (!(qty > 0)) throw Error('Quantity must be more than 0');
    const t = addTxn(s, { type: 'out', cat: 'Purchase', walletId, amount, materialId: m.id, qty, date, note: `${qty} ${m.unit} ${m.name}` });
    m.stock = r2(m.stock + qty);
    m.price = r2(t.amount / qty);
    return t;
  }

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
      id: nid(s), no: s.orders.length + 1, date: o.date || today(), due: o.due || o.date || today(),
      customerId: c.id, items, delivery: +o.delivery || 0, discount: +o.discount || 0, riderCost: +o.riderCost || 0,
      note: o.note || '', status: 'new',
    };
    s.orders.push(x);
    return x;
  }

  // delivered: stock leaves (oldest batch first), cost is frozen, rider fee + payment recorded, rest goes to khata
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
      let q = i.qty;
      for (const b of s.batches.filter(b => b.productId === p.id && b.left > 0).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)) {
        const t = Math.min(q, b.left); b.left -= t; q -= t; if (!q) break;
      }
    }
    o.status = 'delivered'; o.deliveredOn = date;
    if (paid > 0) addTxn(s, { type: 'in', cat: 'Order payment', walletId, amount: paid, orderId: o.id, customerId: o.customerId, date, note: `Order #${o.no}` });
    if (o.riderCost > 0) addTxn(s, { type: 'out', cat: 'Delivery', walletId, amount: o.riderCost, orderId: o.id, date, note: `Rider fee, order #${o.no}` });
    return o;
  }

  // what the customer owes: delivered order totals minus everything they paid
  const customerBalance = (s, cid) => r2(
    s.orders.filter(o => o.customerId === cid && o.status === 'delivered').reduce((a, o) => a + orderTotal(o), 0) -
    s.txns.filter(t => t.customerId === cid && t.type === 'in').reduce((a, t) => a + t.amount, 0));

  // ---------- planning ----------
  const OPEN = ['new', 'packed', 'out'];
  function plan(s) {
    const need = {};
    for (const o of s.orders.filter(o => OPEN.includes(o.status))) for (const i of o.items) need[i.productId] = (need[i.productId] || 0) + i.qty;
    const rows = Object.entries(need).map(([pid, q]) => {
      const p = byId(s.products, pid), r = productRecipe(s, pid);
      const short = Math.max(0, q - p.stock);
      const batches = r && short ? Math.ceil(short / r.yieldQty) : 0;
      return { p, r, need: q, stock: p.stock, short, batches };
    });
    const mats = {};
    for (const x of rows) if (x.batches) needs(s, x.r, x.batches * x.r.yieldQty, mats);
    return { rows, mats, buy: shortages(s, mats) };
  }

  // ---------- reports ----------
  function report(s, from, to) {
    const inR = d => d >= from && d <= to;
    const orders = s.orders.filter(o => o.status === 'delivered' && inR(o.deliveredOn));
    const sales = r2(orders.reduce((a, o) => a + orderTotal(o), 0));
    const cogs = r2(orders.reduce((a, o) => a + o.items.reduce((b, i) => b + i.qty * i.cost, 0), 0));
    const exp = {};
    for (const t of s.txns) if (t.type === 'out' && t.cat !== 'Purchase' && inR(t.date)) exp[t.cat] = r2((exp[t.cat] || 0) + t.amount);
    const expenses = r2(Object.values(exp).reduce((a, b) => a + b, 0));
    const items = {};
    for (const o of orders) for (const i of o.items) {
      const x = items[i.productId] ||= { qty: 0, sales: 0, profit: 0 };
      x.qty += i.qty; x.sales = r2(x.sales + i.qty * i.price); x.profit = r2(x.profit + i.qty * (i.price - i.cost));
    }
    const purchases = r2(s.txns.filter(t => t.cat === 'Purchase' && inR(t.date)).reduce((a, t) => a + t.amount, 0));
    const received = r2(s.txns.filter(t => t.type === 'in' && t.customerId && inR(t.date)).reduce((a, t) => a + t.amount, 0));
    const receivable = r2(s.customers.reduce((a, c) => a + Math.max(0, customerBalance(s, c.id)), 0));
    return { orders: orders.length, sales, cogs, gross: r2(sales - cogs), exp, expenses, net: r2(sales - cogs - expenses), items, purchases, received, receivable };
  }

  // ---------- misc ----------
  function waLink(phone, text) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '92' + d.slice(1); // Pakistani 03xx -> 923xx
    return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
  }

  function seed() {
    const s = { v: 1, seq: 100, settings: { bizName: 'Al Wahab Frozen Foods', phone: '', overheadPerPack: 0, targetMargin: 35, lowDays: 7 },
      wallets: [], materials: [], recipes: [], products: [], batches: [], customers: [], orders: [], txns: [] };
    ['Cash', 'Bank', 'JazzCash / Easypaisa', 'Rider cash (to settle)'].forEach((name, i) => s.wallets.push({ id: i + 1, name }));
    // SAMPLE material prices (Rs) and recipe quantities — edit to your real ones
    const mats = [['Flour (maida/atta)', 'kg', 130], ['Ghee / banaspati', 'kg', 520], ['Salt', 'kg', 60], ['Potato', 'kg', 90],
      ['Chicken boneless', 'kg', 1000], ['Chicken mince', 'kg', 850], ['Mozzarella cheese', 'kg', 2400], ['Spice mix', 'kg', 1600],
      ['Onion', 'kg', 120], ['Tomato', 'kg', 150], ['Herbs (coriander, green chilli)', 'kg', 300], ['Chana dal', 'kg', 300],
      ['Eggs', 'pc', 32], ['Breadcrumbs', 'kg', 450], ['Cooking oil', 'litre', 520], ['Butter paper sheet', 'pc', 1.5],
      ['Packing bag', 'pc', 10], ['Label sticker', 'pc', 2]];
    mats.forEach(([name, unit, price], i) => s.materials.push({ id: 11 + i, name, unit, price, stock: 0 }));
    const m = n => s.materials.find(x => x.name.startsWith(n)).id;
    const its = list => list.map(([n, qty]) => typeof n === 'number' ? { ref: 'r', id: n, qty } : { ref: 'm', id: m(n), qty });
    [[31, 'Aloo filling', 6, [['Potato', 6.5], ['Spice mix', 0.1], ['Herbs', 0.3], ['Salt', 0.06]]],
     [32, 'Chicken filling', 6, [['Chicken mince', 5.5], ['Onion', 0.6], ['Spice mix', 0.15], ['Herbs', 0.3]]],
     [33, 'Shami mix', 6, [['Chicken boneless', 3.5], ['Chana dal', 1.5], ['Onion', 0.5], ['Spice mix', 0.2], ['Herbs', 0.3], ['Eggs', 6]]],
     [34, 'Chapli mix', 6, [['Chicken mince', 4.8], ['Onion', 0.6], ['Tomato', 0.5], ['Spice mix', 0.25], ['Herbs', 0.3], ['Eggs', 4]]],
     [35, 'Nugget mix', 5.5, [['Chicken boneless', 5], ['Spice mix', 0.2], ['Eggs', 6], ['Breadcrumbs', 1]]],
     [36, 'Patty mix', 6, [['Chicken mince', 5], ['Onion', 0.5], ['Spice mix', 0.25], ['Eggs', 4], ['Breadcrumbs', 0.5]]]]
      .forEach(([id, name, yieldQty, list]) => s.recipes.push({ id, kind: 'prep', name, unit: 'kg', yieldQty, items: its(list) }));
    const dough = [['Flour', 6], ['Ghee', 1.8], ['Salt', 0.06], ['Butter paper', 120]];
    const pack = [['Packing bag', 10], ['Label sticker', 10]];
    // [name, pack, shelf days, ingredients for 10 packs]; prices start at 0 = not set yet
    [['Sada Paratha', '12 pcs', 60, [['Flour', 6.6], ['Ghee', 1.8], ['Salt', 0.07], ['Butter paper', 120]]],
     ['Aloo Paratha', '12 pcs', 60, [...dough, [31, 6]]],
     ['Chicken Paratha', '12 pcs', 60, [...dough, [32, 6]]],
     ['Chicken Cheese Paratha', '12 pcs', 60, [...dough, [32, 4.8], ['Mozzarella', 1.8]]],
     ['Shami Kabab', '12 pcs', 90, [[33, 6]]],
     ['Chapli Kabab', '6 pcs', 90, [[34, 6]]],
     ['Nuggets', '500 g', 90, [[35, 5], ['Cooking oil', 0.3]]],
     ['Chicken Patty', '6 pcs', 90, [[36, 5], ['Breadcrumbs', 0.5]]],
     ['Frozen Fries', '1 kg', 120, [['Potato', 14], ['Cooking oil', 0.5], ['Salt', 0.05]]]]
      .forEach(([name, packLabel, shelfDays, list], i) => {
        const pid = 51 + i;
        s.products.push({ id: pid, name, pack: packLabel, retail: 0, bulk: 0, stock: 0, shelfDays, lowAt: 5 });
        s.recipes.push({ id: 61 + i, kind: 'product', name: `${name} (${packLabel})`, productId: pid, yieldQty: 10, items: its([...list, ...pack]) });
      });
    return s;
  }

  return { today, addDays, byId, nid, r2, unitCost, productRecipe, packCost, margin, priceForMargin, needs, shortages, makeBatch,
    addTxn, walletBalance, purchase, orderTotal, orderPaid, orderCost, newOrder, deliver, customerBalance, OPEN, plan, report, waLink, seed };
})();
if (typeof module !== 'undefined') module.exports = L;
