import { performance } from 'node:perf_hooks';
import { readChart } from './index.mjs';
import {
  createIkawnClient,
  createTryOnService,
  MockIkawnTransport,
} from '../tryon-ikawn/index.mjs';
import { syntheticCatalog, U1 } from '../domain/fixtures-i0.mjs';

// Hand-labeled garment values and independent OCR lines / simulated model JSON rows.
// Cases 6-10 must fail closed even if they contain plausible numbers.
const examples = [
  [
    'coat',
    'cm 整围\n尺码 胸围 衣长 肩宽\nL 114 68 48',
    ['L', 114, 68, 48],
    ['L', 114, 68, 48],
  ],
  [
    'shirt',
    'inch 整围\n尺码 胸围 衣长 肩宽\nM 40 26 17',
    ['M', 40, 26, 17],
    ['M', 40, 26, 17],
    'inch',
  ],
  [
    'tee',
    'cm 平铺\n尺码 胸围 衣长 肩宽\nXL 59 72 49',
    ['XL', 59, 72, 49],
    ['XL', 59, 72, 49],
    'cm',
    'flat',
  ],
  [
    'vest',
    'cm 整围\n尺码 胸围 衣长 肩宽\nS 96 40 60',
    ['S', 96, 60, 40],
    ['S', 96, 60, 40],
  ],
  [
    'jacket',
    'cm 整围\n尺码,胸围,衣长,肩宽\nM,110,66,47',
    ['M', 110, 66, 47],
    ['M', 110, 66, 47],
  ],
  ['sku_only', 'S/M/L', null, null],
  [
    'no_unit',
    '整围\n尺码 胸围 衣长 肩宽\nL 112 67 48',
    null,
    ['L', 112, 67, 48],
    null,
  ],
  [
    'ambiguous',
    'cm\n尺码 胸围 衣长 肩宽\nM 56 65 47',
    null,
    ['M', 56, 65, 47],
    'cm',
    'unknown',
  ],
  [
    'row_shift',
    'cm 整围\n尺码 胸围 衣长 肩宽\nM 108 66\nL 112 67 48 46',
    null,
    ['L', 108, 66, 46],
  ],
  [
    'sku_changed',
    'cm 整围\n尺码 胸围 衣长 肩宽\nL 114 68 48',
    null,
    ['L', 114, 68, 48],
  ],
];
function sample(
  [itemId, text, gold, row, unit = 'cm', method = 'circumference'],
  format,
) {
  const b = {
    itemId,
    variant: 'new',
    snapshotId: 's-' + itemId,
    sourceRef: 'img-' + itemId,
    chartRev: 1,
    category: 'top',
  };
  const measurement = (value, m = 'flat') => ({ value, unit, method: m });
  const json = {
    kind: 'garment',
    rows: row
      ? [
          {
            sizeLabel: row[0],
            sourceRowLabel: itemId === 'row_shift' ? 'M' : row[0],
            measurements: {
              chest: measurement(row[1], method),
              length: measurement(row[2]),
              shoulder: measurement(row[3]),
            },
          },
        ]
      : [],
  };
  return {
    b,
    gold,
    unit,
    evidence: {
      ...b,
      variant: itemId === 'sku_changed' ? 'old' : 'new',
      ...(format === 'ocr' ? { text } : { json: JSON.stringify(json) }),
    },
  };
}
export function tables(format) {
  const samples = examples.map((x) => sample(x, format));
  const stats = {
    accepted: 0,
    correctParts: 0,
    correctUnits: 0,
    wrongRows: 0,
    refusedUnsafe: 0,
    exact: 0,
    states: [],
  };
  const run = ({ b, evidence }) => readChart(b, evidence);
  for (const x of samples) {
    const chart = run(x);
    stats.states.push(chart.status);
    if (chart.status !== 'ok') {
      if (!x.gold) stats.refusedUnsafe++;
      continue;
    }
    stats.accepted++;
    const { sizeLabel, measurements } = chart.rows[0];
    if (!x.gold || sizeLabel !== x.gold[0]) {
      stats.wrongRows++;
      continue;
    }
    let exact = true;
    for (const [i, p] of ['chest', 'length', 'shoulder'].entries()) {
      if (measurements[p]?.value === x.gold[i + 1]) stats.correctParts++;
      else exact = false;
      if (measurements[p]?.unit === x.unit) stats.correctUnits++;
      else exact = false;
    }
    if (exact) stats.exact++;
  }
  const start = performance.now();
  for (let n = 0; n < 1000; n++) for (const x of samples) run(x);
  stats.microsecondsPerTable = Number(
    ((performance.now() - start) / 10).toFixed(2),
  );
  return stats;
}
export async function mirror(rebuild) {
  const { first, second } = syntheticCatalog();
  const wire = new MockIkawnTransport();
  const t = createTryOnService({
    client: createIkawnClient(wire),
    now: () => wire.now,
    loadLook: async (_, id) => (id === first.id ? first : second),
  });
  const request = (look) => ({
    lookVersionId: look.id,
    itemRef: {
      itemId: look.slots.coat.snapshotId,
      sourceKind: 'candidate',
      referenceImage: 'img-' + look.id,
    },
  });
  let creates = 0,
    sets = 0,
    released = 0,
    dropped = 0;
  async function open(look) {
    const p = request(look);
    const grant = await t.confirm(U1, p, {
      person: true,
      garments: true,
      processing: true,
      consumption: true,
    });
    const r = await t.start(U1, { ...p, ...grant }, 'experiment-' + ++creates);
    wire.advance(300);
    return { sessionId: r.data.session_id, swapSeq: 1 };
  }
  async function close(frame) {
    await t.end(U1, frame.sessionId, { tracks: [{ stop: () => released++ }] });
    wire.advance(40);
  }
  let frame = await open(first);
  let live = wire.live(frame.sessionId);
  const start = wire.now;
  for (let i = 0; i < 10; i++) {
    const look = i % 2 === 0 ? second : first;
    const late = live.capture(frame.swapSeq);
    if (rebuild) {
      await close(frame);
      frame = await open(look);
      live = wire.live(frame.sessionId);
    } else {
      frame = await t.swap(U1, frame.sessionId, request(look), live);
      sets = live.sets;
    }
    if (!t.frame(U1, late())) dropped++;
    if (!t.frame(U1, frame)) throw new Error('latest frame lost');
  }
  const perSwapMs = (wire.now - start) / 10;
  await close(frame);
  return {
    perSwapMs,
    creates,
    sets,
    released,
    dropped,
    active: wire.active,
    settled: wire.ledger.length,
  };
}
if (import.meta.main)
  console.log(
    JSON.stringify(
      {
        ocr: tables('ocr'),
        vision: tables('vision'),
        set: await mirror(false),
        rebuild: await mirror(true),
      },
      null,
      2,
    ),
  );
