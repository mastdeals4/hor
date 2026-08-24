import fs from 'node:fs/promises';

const dup = JSON.parse(await fs.readFile('/tmp/hor-live/duplicate_groups.json', 'utf8')).rows;
const products = JSON.parse(await fs.readFile('/tmp/hor-live/products.json', 'utf8')).rows;
const stock = JSON.parse(await fs.readFile('/tmp/hor-live/godown_stock.json', 'utf8')).rows;
const units = JSON.parse(await fs.readFile('/tmp/hor-live/product_units.json', 'utf8')).rows;
const dcs = JSON.parse(await fs.readFile('/tmp/hor-live/delivery_challans.json', 'utf8')).rows;
const dcItems = JSON.parse(await fs.readFile('/tmp/hor-live/delivery_challan_items.json', 'utf8')).rows;
const sos = JSON.parse(await fs.readFile('/tmp/hor-live/sales_orders.json', 'utf8')).rows;
const soItems = JSON.parse(await fs.readFile('/tmp/hor-live/sales_order_items.json', 'utf8')).rows;
const movements = JSON.parse(await fs.readFile('/tmp/hor-live/stock_movements.json', 'utf8')).rows;
const purchaseEntries = JSON.parse(await fs.readFile('/tmp/hor-live/purchase_entries.json', 'utf8')).rows;
const invoices = JSON.parse(await fs.readFile('/tmp/hor-live/invoices.json', 'utf8')).rows;
const salesOrders = JSON.parse(await fs.readFile('/tmp/hor-live/sales_orders.json', 'utf8')).rows;
const deliveryChallans = JSON.parse(await fs.readFile('/tmp/hor-live/delivery_challans.json', 'utf8')).rows;

const productById = new Map(products.map(p => [p.id, p]));
const stockByProduct = new Map();
const stockByKey = new Map();
for (const row of stock) {
  const amount = Number(row.quantity || 0);
  stockByProduct.set(row.product_id, (stockByProduct.get(row.product_id) || 0) + amount);
  stockByKey.set(`${row.product_id}|${row.godown_id || ''}|${row.variant_id || ''}`, (stockByKey.get(`${row.product_id}|${row.godown_id || ''}|${row.variant_id || ''}`) || 0) + amount);
}
const pieceRows = new Map();
for (const u of units) {
  if (u.status !== 'in_stock') continue;
  const a = pieceRows.get(u.product_id) || [];
  a.push(u);
  pieceRows.set(u.product_id, a);
}
const docById = new Map([...purchaseEntries, ...invoices, ...salesOrders, ...deliveryChallans].map(d => [d.id, d]));
const compactDoc = d => d ? ({ id: d.id, number: d.entry_number || d.invoice_number || d.so_number || d.challan_number || null, date: d.entry_date || d.invoice_date || d.so_date || d.challan_date || null, status: d.status || d.delivery_status || null, customer_name: d.customer_name || null, supplier_name: d.supplier_name || null }) : null;

const anomalies = [];
for (let i = 0; i < dup.length; i++) {
  const g = dup[i];
  const sameDocument = g.movements?.map(m => m.reference_number || '').filter(Boolean);
  anomalies.push({
    anomaly_id: `DUP-${String(i + 1).padStart(2, '0')}`,
    category: 'DUPLICATE_MOVEMENT_GROUP',
    classification: 'REQUIRES_REVIEW',
    confidence: 'HIGH that repeated-looking rows exist; LOW that any row is erroneous',
    product: g.product_name,
    product_id: g.product_id,
    variant_id: g.variant_id,
    godown: g.godown_name,
    godown_id: g.godown_id,
    movement_type: g.movement_type,
    quantity: Number(g.quantity),
    reference_type: g.reference_type,
    reference_id: g.reference_id,
    count: g.cnt,
    movement_ids: (g.movements || []).map(m => m.id),
    dates: { first: g.first_at, last: g.last_at },
    related_documents: [compactDoc(docById.get(g.reference_id)), ...(g.movements || []).map(m => compactDoc(docById.get(m.reference_id))).filter(Boolean)].filter(Boolean),
    evidence: `Exact grouping across reference, product, variant, godown, movement type and quantity; ${g.cnt} rows. Current cache/godown reconciliation does not prove an over-post.`,
    current_stock: stockByKey.get(`${g.product_id}|${g.godown_id || ''}|${g.variant_id || ''}`) ?? null,
    expected_stock: null,
    difference: null,
    proposed_correction: 'Do not delete rows. If document review proves an over-post, post one signed reverse adjustment through the existing stock kernel using a new operation key.',
    correction_movement: null,
  });
}

const gemstoneIds = [
  '2ccef55c-2d5b-4c64-b3a6-a161c2f669b1',
  '9282652e-3e42-4ebb-9c4d-d5e7ae602a29',
  'e23afa0e-84e9-4c54-aed5-9d4fdb53b1b3',
];
for (const id of gemstoneIds) {
  const p = productById.get(id);
  const pieces = pieceRows.get(id) || [];
  const qty = stockByProduct.get(id) ?? 0;
  anomalies.push({
    anomaly_id: `GEM-${gemstoneIds.indexOf(id) + 1}`,
    category: 'GEMSTONE_PIECE_QUANTITY_MISMATCH',
    classification: 'REQUIRES_REVIEW',
    confidence: 'HIGH mismatch confirmed; LOW on intended physical state',
    product: p?.name || null,
    product_id: id,
    godown: 'Main Warehouse',
    godown_id: 'b719b338-75f2-4065-b225-e7b5d593e926',
    current_stock: qty,
    piece_count: pieces.length,
    piece_difference: pieces.length - qty,
    piece_ids: pieces.map(u => u.id),
    pieces: pieces.map(u => ({ id: u.id, status: u.status, godown_id: u.godown_id, weight: u.weight, weight_unit: u.weight_unit, created_at: u.created_at, sold_at: u.sold_at, sold_reference_id: u.sold_reference_id, sold_reference_type: u.sold_reference_type })),
    related_movements: movements.filter(m => m.product_id === id).map(m => ({ id: m.id, movement_type: m.movement_type, quantity: m.quantity, godown_id: m.godown_id, reference_type: m.reference_type, reference_id: m.reference_id, reference_number: m.reference_number, created_at: m.created_at, related_document: compactDoc(docById.get(m.reference_id)) })),
    evidence: `godown_stock aggregate is ${qty}; ${pieces.length} product_units rows are status=in_stock. Piece identity/status/godown cannot be reconciled from counts alone.`,
    expected_stock: null,
    difference: null,
    proposed_correction: 'Do not delete or relabel pieces and do not force stock to the piece count. Review each piece against purchase receive, DC, return and sale history, then use an approved auditable adjustment if required.',
    correction_movement: null,
  });
}

anomalies.push({
  anomaly_id: 'VAR-01', category: 'VARIANT_SHAPE_ANOMALY', classification: 'REQUIRES_REVIEW',
  confidence: 'HIGH on shape/zero quantity; MEDIUM on harmlessness',
  stock_row_id: 'ab268985-5e43-4409-a5c1-aeffa41eccca', product: 'Iron Round Helix', product_id: '58b6fa1e-c686-4af1-88b2-7576f6f13479',
  godown: 'Main Warehouse', godown_id: 'b719b338-75f2-4065-b225-e7b5d593e926', variant_id: null, current_stock: 0,
  evidence: 'Product type is variant but godown_stock.variant_id is NULL; quantity is 0 and no linked movement was identified.',
  expected_stock: 0, difference: 0,
  proposed_correction: 'Leave untouched pending confirmation that this is a legacy zero-quantity placeholder; do not delete or reclassify automatically.', correction_movement: null,
});

const dc = dcs.find(d => d.challan_number === 'DC/2606/009');
const dcLines = dcItems.filter(i => i.delivery_challan_id === dc?.id);
const so = sos.find(s => s.id === dc?.sales_order_id);
for (const line of dcLines) {
  anomalies.push({
    anomaly_id: `DC-${line.id}`,
    category: 'DC_MISSING_GODOWN', classification: 'REQUIRES_REVIEW',
    confidence: 'HIGH that godown is NULL; LOW on intended warehouse',
    dc_number: dc?.challan_number, dc_id: dc?.id, dc_status: dc?.status, dc_date: dc?.challan_date,
    so_number: so?.so_number || null, so_id: so?.id || dc?.sales_order_id || null,
    dc_item_id: line.id, product: line.product_name, product_id: line.product_id, variant_id: line.variant_id, quantity: Number(line.quantity),
    current_godown: null, correct_godown: null,
    related_so_lines: soItems.filter(i => i.sales_order_id === so?.id && i.product_id === line.product_id).map(i => ({ id: i.id, godown_id: i.godown_id, variant_id: i.variant_id, quantity: i.quantity })),
    related_movements: movements.filter(m => m.product_id === line.product_id && (m.reference_id === dc?.id || m.reference_type === 'delivery_challan')).map(m => ({ id: m.id, godown_id: m.godown_id, variant_id: m.variant_id, quantity: m.quantity, movement_type: m.movement_type, reference_id: m.reference_id, created_at: m.created_at })),
    evidence: 'Invoiced non-cancelled DC line has NULL godown. Retained joins do not prove the originating warehouse; selecting a default would invent location history.',
    current_stock: null, expected_stock: null, difference: null,
    proposed_correction: 'Obtain dispatch/operator evidence. If a warehouse is proven, prepare a reversible location-attributed correction; do not fill the field by inference.', correction_movement: null,
  });
}

const report = {
  generated_at: new Date().toISOString(),
  project: 'gtyxjbpbsvzdqfiamnvh',
  read_only: true,
  mutation_performed: false,
  classification_rules: {
    CONFIRMED_DUPLICATE: 'Same operation/document is proven to have posted the same physical effect more than once.',
    LEGITIMATE_DUPLICATE: 'Repeated-looking rows are supported as separate valid historical events.',
    REQUIRES_REVIEW: 'Evidence is insufficient to safely classify or repair without business/operator evidence.',
  },
  summary: { duplicate_movement_groups: 41, gemstone_mismatches: 3, variant_anomalies: 1, dc_missing_godown_lines: 3, confirmed_duplicate: 0, legitimate_duplicate: 0, requires_review: anomalies.length },
  anomalies,
};

await fs.writeFile('docs/HOR_HISTORICAL_STOCK_RECONSTRUCTION.json', JSON.stringify(report, null, 2) + '\n');

const esc = v => String(v ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const lines = [];
lines.push('# HOR Historical Stock Movement Reconstruction / Audit');
lines.push('');
lines.push(`Generated: ${report.generated_at}  `);
lines.push('Project: `gtyxjbpbsvzdqfiamnvh`  ');
lines.push('Read-only: **YES** · Mutations performed: **NO**');
lines.push('');
lines.push('## Classification summary');
lines.push('');
lines.push('| Category | Count | CONFIRMED_DUPLICATE | LEGITIMATE_DUPLICATE | REQUIRES_REVIEW |');
lines.push('|---|---:|---:|---:|---:|');
lines.push(`| Duplicate movement groups | 41 | 0 | 0 | 41 |`);
lines.push(`| Gemstone mismatches | 3 | 0 | 0 | 3 |`);
lines.push(`| Variant anomaly | 1 | 0 | 0 | 1 |`);
lines.push(`| Missing-godown DC lines | 3 | 0 | 0 | 3 |`);
lines.push('');
lines.push('No correction was executed. No historical movement, stock, product-unit, DC or document row was changed.');
lines.push('');
lines.push('## Machine-readable companion');
lines.push('');
lines.push('See `docs/HOR_HISTORICAL_STOCK_RECONSTRUCTION.json`; it contains one object per anomaly, exact IDs, movement/document evidence, piece IDs, current/expected/difference fields, classification, confidence and proposed reversible correction.');
lines.push('');
lines.push('## Anomaly register');
lines.push('');
lines.push('| ID | Category | Classification | Product / document | Current | Expected | Difference | Confidence | Proposed correction |');
lines.push('|---|---|---|---|---:|---:|---:|---|---|');
for (const a of anomalies) {
  const subject = a.category === 'DUPLICATE_MOVEMENT_GROUP' ? `${a.product} (${a.product_id})` : a.category === 'DC_MISSING_GODOWN' ? `${a.dc_number} / ${a.product}` : `${a.product} (${a.product_id || a.stock_row_id || ''})`;
  const current = a.current_stock ?? (a.quantity ?? '');
  const expected = a.expected_stock ?? '';
  const diff = a.difference ?? a.piece_difference ?? '';
  lines.push(`| ${a.anomaly_id} | ${a.category} | ${a.classification} | ${esc(subject)} | ${esc(current)} | ${esc(expected)} | ${esc(diff)} | ${esc(a.confidence)} | ${esc(a.proposed_correction)} |`);
}
lines.push('');
lines.push('## Reconstruction conclusions');
lines.push('');
lines.push('- No group met the strict `CONFIRMED_DUPLICATE` standard: repeated-looking stock movements are not sufficient proof of an incorrect physical posting, especially where references, dates or manual stock-edit history differ.');
lines.push('- No group was classified `LEGITIMATE_DUPLICATE` because the available records do not establish the operator intent for every repeated row.');
lines.push('- All anomalies are therefore `REQUIRES_REVIEW`; this is conservative and preserves the authoritative `godown_stock.quantity` business rule.');
lines.push('- Any future confirmed correction must be a new, reversible, auditable movement through the existing stock kernel, never a deletion or rewrite of historical movements.');
await fs.writeFile('docs/HOR_HISTORICAL_STOCK_RECONSTRUCTION.md', lines.join('\n') + '\n');

console.log(JSON.stringify({anomalies: anomalies.length, duplicate_groups: dup.length, gemstones: 3, dc_lines: dcLines.length, output: ['docs/HOR_HISTORICAL_STOCK_RECONSTRUCTION.md','docs/HOR_HISTORICAL_STOCK_RECONSTRUCTION.json']}, null, 2));
