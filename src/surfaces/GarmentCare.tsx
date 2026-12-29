import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Info,
  Shirt,
  Store,
  WashingMachine,
} from 'lucide-react';
import type { ApiGarment, CareAction, CareShop } from '../api/client';
import { sceneLabels, slots } from '../api/viewModels';
import { fitsBody, planOutfit, sampleName } from '../../packages/domain/wardrobe-fit.mjs';
import { GarmentThumb } from './GarmentThumb';
import { WearCare } from './WearCare';
import { wearCycle, type WearChange } from './wearCareState';
import {
  bodyWire,
  careStageName,
  garmentName,
  SwapPreview,
  type WardrobeContext,
} from './OutfitImpact';

const shops = { wutong: '梧桐洗护', yunshan: '云杉衣物护理' };
const guides = {
  knit: [
    '针织护理',
    '洗衣网袋、平铺晾衣网',
    '核对洗标，确认可水洗后再选择洗护方式。',
    39,
    2,
    10,
    '柔软针织',
  ],
  coat: [
    '西装精护',
    '宽肩衣架、软毛衣刷',
    '先按洗标确认护理方法，局部污渍可请专业人员判断。',
    69,
    3,
    20,
    '外套',
  ],
  denim: ['长裤洗护', '洗衣网袋、裤架', '按洗标确认洗涤方式，注意深浅色分开。', 35, 2, 10, '长裤'],
  leather: [
    '皮具清洁',
    '软布、皮革专用刷',
    '先核对材质和护理说明，再决定是否适合自行清洁。',
    79,
    3,
    20,
    '皮具',
  ],
  general: [
    '日常护理',
    '软布、衣架',
    '核对材质和洗标，无法确认时先咨询专业人员。',
    35,
    2,
    10,
    '日常衣物',
  ],
} as const;
function careGuide(item: ApiGarment) {
  const text = [item.name, item.garment_kind, item.material].join(' ');
  if (/针织|毛衣|开衫|knit|sweater/i.test(text)) return guides.knit;
  if (/皮革|皮质|皮包|皮鞋|乐福鞋|leather/i.test(text) || sampleName(item) === '棕色手提包')
    return guides.leather;
  if (/牛仔|长裤|阔腿裤|denim|trouser|jeans/i.test(text)) return guides.denim;
  if (/西装|西服|blazer/i.test(text)) return guides.coat;
  return guides.general;
}

type Props = {
  context: WardrobeContext;
  selectedId?: string;
  onSelect: (id: string) => void;
  onUpdate: (item: ApiGarment, action: CareAction, shop?: CareShop) => Promise<void>;
  onWearChange: (item: ApiGarment, change: WearChange) => Promise<void>;
};
const steps = { wait: '标为待洗', send: '模拟送护', collect: '模拟取回', return: '确认归柜' };
const stepsDone = {
  wait: '已标为待洗',
  send: '已模拟送护',
  collect: '已取回，请检查衣物',
  return: '已归柜，重新参与搭配',
};

export function GarmentCare(props: Props) {
  const {
    context: {
      items,
      drafts: [current],
    },
  } = props;
  if (!items.length) return <p className="m2-subtitle">先在衣橱里添加单品，再为它选择养护方式。</p>;
  const pending = items.filter((g) => g.lifecycle_state === 'care');
  const worn = ['top', ...slots.filter((k) => k !== 'top')]
    .map((k) => items.find((g) => g.id === current?.slots[k as keyof typeof current.slots]?.ref_id))
    .filter((g): g is ApiGarment => !!g);
  const due = items.filter((g) => wearCycle(g)?.due);
  const ordered = [...new Set([...pending, ...due, ...worn, ...items])];
  const item = ordered.find((g) => g.id === props.selectedId) ?? ordered[0];
  return <CareSelection {...props} key={item.id} item={item} ordered={ordered} />;
}

function CareSelection({
  context,
  item,
  ordered,
  onSelect,
  onUpdate,
  onWearChange,
}: Props & { item: ApiGarment; ordered: ApiGarment[] }) {
  const [method, setMethod] = useState<'home' | 'store'>('home');
  const [shop, setShop] = useState<CareShop>('wutong');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState('');
  const rail = useRef<HTMLDivElement>(null);
  const { items, drafts, images, profile } = context;
  const [service, tools, advice, price, days, extra, material] = careGuide(item);
  const cycle = wearCycle(item);
  const stage = item.lifecycle_state === 'care' ? (item.care_progress?.stage ?? 'waiting') : null;
  const archived = item.lifecycle_state === 'archived';
  const inStore = stage === 'sent' || stage === 'returned';
  const professional = inStore || method === 'store';
  const selected = item.care_progress?.shop ?? shop;
  const body = bodyWire(profile?.bodyMeasurements ?? {});
  const fits = fitsBody(item, body);
  const status = stage
    ? careStageName[stage]
    : archived
      ? '已收纳'
      : !fits
        ? '尺寸待核对'
        : item.lifecycle_state === 'idle'
          ? '闲置'
          : '可穿';
  const action: CareAction =
    stage === 'sent'
      ? 'collect'
      : stage === 'returned'
        ? 'return'
        : professional
          ? 'send'
          : stage
            ? 'return'
            : 'wait';
  const slot = item.category;
  const draft = drafts.find(
    (d) => d.preferred_slots?.[slot]?.ref_id === item.id || d.slots[slot]?.ref_id === item.id,
  );
  const displaced = draft?.preferred_slots?.[slot]?.ref_id === item.id;
  const active = draft?.slots[slot]?.ref_id === item.id;
  const next =
    draft && active && !archived && !stage
      ? planOutfit(
          draft,
          items.map((g) => (g.id === item.id ? { ...g, lifecycle_state: 'care' } : g)),
          body,
          { styling: context.styling, preference: profile?.fitPreference },
        ).slots
      : undefined;
  const isPreview = Boolean(next && !note);
  useEffect(() => {
    const strip = rail.current;
    const button = strip?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (strip && button)
      strip.scrollLeft = button.offsetLeft - (strip.clientWidth - button.clientWidth) / 2;
  }, [item.id, stage]);

  async function advance() {
    if (busy || archived) return;
    setBusy(true);
    setNote('');
    setFailure('');
    try {
      await onUpdate(item, action, action === 'send' ? selected : undefined);
      if (action === 'return') setMethod('home');
      setNote(action === 'return' && !fits ? '已归柜，尺寸仍需核对' : stepsDone[action]);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '更新失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function saveWear(change: WearChange) {
    if (busy) return;
    setBusy(true);
    setNote('');
    setFailure('');
    try {
      await onWearChange(item, change);
      return true;
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '未能更新，请重试。');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mw-care" aria-label="衣物养护" data-store={professional}>
      <div className="mw-garment-rail" ref={rail} aria-label="选择养护单品">
        {ordered.map((g) => (
          <button
            type="button"
            key={g.id}
            disabled={busy}
            aria-label={garmentName(g)}
            aria-pressed={g.id === item.id}
            onClick={() => onSelect(g.id)}
          >
            <GarmentThumb src={images.get(g.id)} alt="" />
            {(g.lifecycle_state === 'care' || wearCycle(g)?.due) && <span />}
          </button>
        ))}
      </div>
      <div className="mw-care-hero">
        <GarmentThumb src={images.get(item.id)} alt={garmentName(item)} />
        <div>
          <span className={'m2-badge ' + (stage || !fits ? 'amber' : archived ? '' : 'sage')}>
            {status}
          </span>
          <label className="mw-garment-name">
            <span>{garmentName(item)}</span>
            <ChevronDown size={15} />
            <select
              value={item.id}
              disabled={busy}
              aria-label="养护单品"
              onChange={(e) => onSelect(e.target.value)}
            >
              {ordered.map((g) => (
                <option key={g.id} value={g.id}>
                  {garmentName(g)}
                </option>
              ))}
            </select>
          </label>
          <small>
            {item.material || material} · {service}
          </small>
        </div>
      </div>
      {cycle && <WearCare cycle={cycle} busy={busy} onSave={saveWear} />}
      {!inStore && (
        <div className="m2-fit-seg mw-method" role="group" aria-label="养护方式">
          <button
            type="button"
            aria-pressed={!professional}
            className={!professional ? 'active' : ''}
            disabled={busy}
            onClick={() => setMethod('home')}
          >
            <WashingMachine size={15} />
            自己打理
          </button>
          <button
            type="button"
            aria-pressed={professional}
            className={professional ? 'active' : ''}
            disabled={busy}
            onClick={() => setMethod('store')}
          >
            <Store size={15} />
            专业送护
          </button>
        </div>
      )}
      {professional ? (
        <div className="mw-quote">
          {inStore && <strong>{stage === 'sent' ? '门店护理中' : '衣物已取回'}</strong>}
          <div role="group" aria-label="示例商家">
            {(Object.keys(shops) as CareShop[])
              .filter((k) => !inStore || k === selected)
              .map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={busy || inStore}
                  aria-pressed={selected === k}
                  onClick={() => setShop(k)}
                >
                  <span className="mw-radio">
                    {selected === k && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span>
                    {shops[k]}
                    <small>
                      <Clock3 size={12} />
                      预计 {days - (k === 'yunshan' ? 1 : 0)} 天取回
                    </small>
                  </span>
                  <b>¥{price + (k === 'yunshan' ? extra : 0)}</b>
                </button>
              ))}
          </div>
          <p className="mw-hint">
            <Info size={13} />
            商家、报价和时效均为模拟，不会下单或扣费。
          </p>
        </div>
      ) : (
        <div className="mw-advice">
          <div>
            <Shirt size={16} />
            <div>
              <strong>{tools}</strong>
              <p>{item.wash_notes || advice}</p>
            </div>
          </div>
          {stage === 'waiting' && <p>洗好后检查衣物是否干燥、完好，再确认归柜。</p>}
        </div>
      )}
      {failure && (
        <p role="alert" className="mw-error">
          {failure}
        </p>
      )}
      <button
        type="button"
        className="m2-btn full wine mw-main-action"
        onClick={advance}
        disabled={busy || archived}
      >
        {busy
          ? '更新中…'
          : archived
            ? '先在状态管理中移出收纳'
            : stage === 'waiting' && !professional
              ? '已洗好，确认归柜'
              : steps[action]}
      </button>
      {note && (
        <p role="status" className="mw-note">
          <CheckCircle2 size={14} />
          {note}
        </p>
      )}
      {draft && (displaced || isPreview) ? (
        <SwapPreview
          context={context}
          draft={draft}
          before={displaced ? draft.preferred_slots! : draft.slots}
          after={displaced ? draft.slots : next!}
          slot={slot}
          pending={isPreview ? '预览' : undefined}
          detail={
            isPreview
              ? professional
                ? '送护后的搭配'
                : '待洗后的搭配'
              : stage
                ? '已暂停推荐'
                : archived
                  ? '已收纳'
                  : '尺寸待核对'
          }
        />
      ) : (
        <p className="mw-hint">
          {draft && active ? (
            <button type="button" className="mw-link" onClick={() => context.onView(draft.scene)}>
              查看「{sceneLabels[draft.scene]}」搭配
            </button>
          ) : stage ? (
            '正在养护的单品会暂停推荐，确认归柜后恢复。'
          ) : (
            '待洗和送护中的单品会暂停推荐。'
          )}
        </p>
      )}
    </section>
  );
}
