// Self-check for the money / costing / stock logic:  node test.js
const assert = require('assert');
const L = require('./www/logic.js');
const s = L.seed();
const P = n => s.products.find(p => p.name === n);
const M = n => s.materials.find(m => m.name.startsWith(n));
assert.strictEqual(s.products.length, 9);

// costing through a prep recipe: shami pack = 6 kg shami mix / 10 packs + bag + label
const mixKg = (3.5 * 1000 + 1.5 * 300 + 0.5 * 120 + 0.2 * 1600 + 0.3 * 300 + 6 * 32) / 6;
const sh = P('Shami Kabab');
assert.strictEqual(L.packCost(s, sh.id), L.r2(mixKg * 6 / 10 + 10 + 2));
assert.strictEqual(L.priceForMargin(100, 35), 160); // 153.8 -> rounded up to Rs 10

// purchase updates stock, latest price and Cash
L.addTxn(s, { type: 'in', cat: 'Opening balance', walletId: 1, amount: 100000 });
L.purchase(s, M('Chicken boneless').id, 10, 9000, 1);
assert.strictEqual(M('Chicken boneless').price, 900);
assert.strictEqual(L.walletBalance(s, 1), 91000);

// production: 1 shami batch = 10 packs, uses 3.5 kg boneless via the mix
const sr = L.productRecipe(s, sh.id);
const b1 = L.makeBatch(s, sr.id, 1, '2026-12-01');
const b2 = L.makeBatch(s, sr.id, 1, '2026-12-02');
assert.strictEqual(sh.stock, 20);
assert.strictEqual(M('Chicken boneless').stock, 3);
assert.strictEqual(b1.expiry, '2027-03-01');
assert.strictEqual(b1.code, '261201-SHA1');

// no price yet -> order refused
s.customers.push({ id: 900, name: 'Shop A', phone: '0300 1234567', type: 'bulk' });
assert.throws(() => L.newOrder(s, { customerId: 900, items: [{ productId: sh.id, qty: 1 }] }), /Set a price/);
sh.retail = 1100; sh.bulk = 980;

// order: bulk customer gets bulk price; deliver with part payment -> khata
const o = L.newOrder(s, { customerId: 900, items: [{ productId: sh.id, qty: 12 }, { productId: P('Nuggets').id, qty: 0 }], delivery: 200, riderCost: 150 });
assert.strictEqual(o.items.length, 1);
assert.strictEqual(L.orderTotal(o), 12 * 980 + 200);
L.deliver(s, o.id, 5000, 4, '2026-12-03');
assert.strictEqual(sh.stock, 8);
assert.strictEqual(b1.left, 0); assert.strictEqual(b2.left, 8); // oldest batch first
assert.strictEqual(L.customerBalance(s, 900), 12 * 980 + 200 - 5000);
assert.strictEqual(L.walletBalance(s, 4), 5000 - 150);
assert.throws(() => L.deliver(s, o.id, 0, 1)); // can't deliver twice

// customer pays the rest later, rider cash settled into Cash
L.addTxn(s, { type: 'in', cat: 'Customer payment', walletId: 1, amount: L.customerBalance(s, 900), customerId: 900 });
assert.strictEqual(L.customerBalance(s, 900), 0);
L.addTxn(s, { type: 'transfer', walletId: 4, toWalletId: 1, amount: 4850 });
assert.strictEqual(L.walletBalance(s, 4), 0);

// report: purchases are stock, not expense; rider fee is an expense
const r = L.report(s, '2026-12-01', '2026-12-31');
assert.strictEqual(r.sales, 12 * 980 + 200);
assert.strictEqual(r.expenses, 150);
assert.strictEqual(r.net, L.r2(r.sales - r.cogs - 150));
assert.strictEqual(r.receivable, 0);

// plan: an order bigger than stock asks for batches and flags missing materials
L.newOrder(s, { customerId: 900, items: [{ productId: sh.id, qty: 25 }] });
const pl = L.plan(s);
assert.strictEqual(pl.rows[0].short, 17); assert.strictEqual(pl.rows[0].batches, 2);
assert.ok(pl.buy.some(x => x.m.name === 'Chicken boneless' && x.short === 4));

// every seeded product has a recipe with a positive cost
for (const p of s.products) assert.ok(L.packCost(s, p.id) > 0, p.name);
assert.strictEqual(L.waLink('0300-1234567', 'hi'), 'https://wa.me/923001234567?text=hi');
console.log('all logic checks passed');
console.log(s.products.map(p => `${p.name} (${p.pack}): cost Rs ${L.packCost(s, p.id)}`).join('\n'));
