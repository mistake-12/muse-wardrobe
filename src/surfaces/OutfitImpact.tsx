import { ArrowRight, ChevronRight, Ruler, WashingMachine } from 'lucide-react';
import { fitLimits, sampleName } from '../../packages/domain/wardrobe-fit.mjs';
import type { ApiGarment, ApiSlots, Draft, Scene, SlotName } from '../api/client';
import { sceneLabels, slots } from '../api/viewModels';
import type { BodyMeasurements, FitProfile } from '../types/muse2';
import { GarmentThumb } from './GarmentThumb';
import './wardrobe-tools.css';

export type WardrobeContext = {
  items: ApiGarment[];
  images: Map<string, string>;
  drafts: Draft[];
  profile?: FitProfile;
  styling?: Record<string, unknown>;
  onView: (scene: Scene) => void;
};

export const careStageName = { waiting: '待洗', sent: '送护中', returned: '待归柜' };
export const slotLabels = { coat: '外套', top: '上衣', bottom: '下装', shoes: '鞋履', bag: '包' };
export function garmentName(g?: ApiGarment) {
  const sample = sampleName(g);
  return sample === '灰褐长裤' ? '灰褐阔腿裤' : sample || g?.name || '';
}
export const bodyWire = (body: BodyMeasurements) => ({
  height_cm: body.heightCm ?? null,
  shoulder_cm: body.shoulderCm ?? null,
  waist_cm: body.waistCm ?? null,
  hip_cm: body.hipCm ?? null,
  chest_cm: body.chestCm ?? null,
  weight_kg: body.weightKg ?? null,
  inseam_cm: body.inseamCm ?? null,
  arm_length_cm: body.armLengthCm ?? null,
});

export function sizeReason(g: ApiGarment, body: BodyMeasurements) {
  const limits = fitLimits(g);
  const measured = bodyWire(body);
  const fields = [
    ['waist_cm', '腰围'],
    ['hip_cm', '臀围'],
    ['shoulder_cm', '肩宽'],
  ] as const;
  for (const [k, label] of fields) {
    const maximum = limits[k];
    if (maximum != null && (measured[k] ?? 0) > maximum)
      return label + '超过' + (sampleName(g) ? '示例' : '') + '上限 ' + maximum + ' cm';
  }
  return '尺寸需核对';
}

export function changedSlots(before: ApiSlots, after: ApiSlots) {
  return slots.filter((k) => before[k]?.ref_id !== after[k]?.ref_id);
}

export function TodayChanges({
  context,
  onCare,
  onBody,
}: {
  context: WardrobeContext;
  onCare: (id: string) => void;
  onBody: () => void;
}) {
  const {
    drafts: [draft],
    items,
    profile,
  } = context;
  return (
    <div className="mw-changes" aria-label="搭配调整" aria-live="polite">
      {slots.map((slot) => {
        const g = items.find((item) => item.id === draft.preferred_slots?.[slot]?.ref_id);
        if (!g || g.id === draft.slots[slot]?.ref_id) return null;
        const other = items.find((item) => item.id === draft.slots[slot]?.ref_id);
        const size = g.lifecycle_state !== 'care' && g.lifecycle_state !== 'archived';
        const reason = size
          ? sizeReason(g, profile?.bodyMeasurements ?? {})
          : g.lifecycle_state === 'archived'
            ? '已收纳'
            : careStageName[g.care_progress?.stage ?? 'waiting'];
        return (
          <button
            type="button"
            key={slot}
            data-replaced={slot}
            onClick={() => (size ? onBody() : onCare(g.id))}
          >
            {size ? <Ruler size={16} /> : <WashingMachine size={16} />}
            <span>
              <strong>{other ? '改穿' + garmentName(other) : slotLabels[slot] + '待补充'}</strong>
              <small>
                {garmentName(g)} · {reason}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        );
      })}
    </div>
  );
}

export function SwapPreview({
  context,
  draft,
  before,
  after,
  slot,
  detail,
  pending,
}: {
  context: WardrobeContext;
  draft: Draft;
  before: ApiSlots;
  after: ApiSlots;
  slot: SlotName;
  detail: string;
  pending?: string;
}) {
  const { items, images, onView } = context;
  const from = items.find((g) => g.id === before[slot]?.ref_id);
  const to = items.find((g) => g.id === after[slot]?.ref_id);
  return (
    <div className="mw-swap" data-slot={slot} aria-live="polite">
      <div className="mw-swap-line">
        <span>
          {sceneLabels[draft.scene]} · {detail}
        </span>
        {pending ? (
          <span>{pending}</span>
        ) : (
          <button type="button" onClick={() => onView(draft.scene)}>
            查看搭配 <ChevronRight size={13} />
          </button>
        )}
      </div>
      <div className="mw-swap-pieces">
        {[from, to].map((g, i) => (
          <div key={i}>
            {g && <GarmentThumb src={images.get(g.id)} alt={garmentName(g)} />}
            <span>{g ? garmentName(g) : slotLabels[slot] + '待补充'}</span>
          </div>
        ))}
        <ArrowRight size={16} />
      </div>
    </div>
  );
}
