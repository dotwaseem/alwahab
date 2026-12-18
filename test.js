// Self-check for the money / costing / stock logic:  node test.js
const assert = require('assert');
const L = require('./www/logic.js');
const s = L.seed();
const P = n => s.products.find(p => p.name === n);
assert.strictEqual(s.products.length, 9);
assert.strictEqual(P('Chapli Kabab').pack, '6 pcs');

const sh = P('Shami Kabab');
assert.strictEqual(L.packCost(s, sh.id), 0);
assert.strictEqual(L.priceForMargin(100, 35), 160); // 153.8 -> rounded up to Rs 10

// no price yet -> order refused
s.customers.push({ id: 900, name: 'Shop A', phone: '0300 1234567', type: 'bulk' });
assert.throws(() => L.newOrder(s, { customerId: 900, items: [{ productId: sh.id, qty: 1 }] }), /Set a price/);
Object.assign(sh, { retail: 1100, bulk: 980, cost: 450, stock: 20 });

// raw materials: cash goes out, but not counted again in profit
L.addTxn(s, { type: 'in', cat: 'Opening balance', walletId: 1, amount: 100000 });
L.addTxn(s, { type: 'out', cat: 'Raw materials', walletId: 1, amount: 9000, date: '2026-12-02' });
assert.strictEqual(L.walletBalance(s, 1), 91000);

// order: bulk price; deliver with part payment -> khata; cost frozen at delivery
const o = L.newOrder(s, { customerId: 900, items: [{ productId: sh.id, qty: 12 }, { productId: P('Nuggets').id, qty: 0 }], delivery: 200, riderCost: 150 });
assert.strictEqual(o.items.length, 1);
assert.strictEqual(L.orderTotal(o), 12 * 980 + 200);
L.deliver(s, o.id, 5000, 4, '2026-12-03');
sh.cost = 999; // later cost change must not rewrite past profit
assert.strictEqual(sh.stock, 8);
assert.strictEqual(o.items[0].cost, 450);
assert.strictEqual(L.customerBalance(s, 900), 12 * 980 + 200 - 5000);
assert.strictEqual(L.walletBalance(s, 4), 5000 - 150);
assert.throws(() => L.deliver(s, o.id, 0, 1)); // can't deliver twice

// customer pays the rest, rider cash settled into Cash
L.addTxn(s, { type: 'in', cat: 'Customer payment', walletId: 1, amount: L.customerBalance(s, 900), customerId: 900 });
assert.strictEqual(L.customerBalance(s, 900), 0);
L.addTxn(s, { type: 'transfer', walletId: 4, toWalletId: 1, amount: 4850 });
assert.strictEqual(L.walletBalance(s, 4), 0);

// report
const r = L.report(s, '2026-12-01', '2026-12-31');
assert.strictEqual(r.sales, 12 * 980 + 200);
assert.strictEqual(r.cogs, 12 * 450);
assert.strictEqual(r.expenses, 150);           // rider fee only; raw materials excluded
assert.strictEqual(r.purchases, 9000);
assert.strictEqual(r.net, r.sales - r.cogs - 150);

// older installs: recipe cost carries over as cost per pack
const old = { products: [{ id: 1 }], materials: [{ id: 2, price: 100 }], recipes: [{ kind: 'product', productId: 1, yieldQty: 10, items: [{ ref: 'm', id: 2, qty: 5 }] }] };
assert.strictEqual(L.recipeCost(old, 1), 50);
assert.strictEqual(L.waLink('0300-1234567', 'hi'), 'https://wa.me/923001234567?text=hi');
// week names for weekly Drive backups
assert.strictEqual(L.isoWeek('2026-12-19'), '2026-W51');
assert.strictEqual(L.isoWeek('2027-01-01'), '2026-W53'); // Friday -> still 2026's week 53
assert.strictEqual(L.isoWeek('2026-01-01'), '2026-W01');
assert.strictEqual(L.isoWeek('2024-12-30'), '2025-W01');
const csv = L.reportCsv(s, '2026-12');
assert.ok(csv.includes('Net profit,' + r.net) && csv.includes('Shami Kabab,12,11760,6360'), csv);
console.log('all logic checks passed');
