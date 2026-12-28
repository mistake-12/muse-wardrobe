import { useState } from 'react';
import { Check, ChevronDown, PencilLine, RotateCcw, Ruler } from 'lucide-react';
import {
  fitLimits,
  fitsBody,
  planOutfit,
  sampleName,
} from '../../packages/domain/wardrobe-fit.mjs';
import { sceneLabels, slots } from '../api/viewModels';
import type { BodyMeasurements, FitProfile } from '../types/muse2';
import { DressForm, type Measurements } from './DressForm';
import {
  bodyWire,
  changedSlots,
  garmentName,
  sizeReason,
  SwapPreview,
  type WardrobeContext,
} from './OutfitImpact';

const fields = [
  ['heightCm', '身高', 130, 210],
  ['shoulderCm', '肩宽', 28, 60],
  ['waistCm', '腰围', 45, 130],
  ['hipCm', '臀围', 60, 150],
] as const;
const example = { heightCm: 165, shoulderCm: 38, waistCm: 68, hipCm: 92 };
const preferences = {
  unspecified: '暂未设置',
  slim: '修身利落',
  fitted: '标准合身',
  regular: '常规留余量',
  relaxed: '偏宽松',
  oversized: '大廓形',
};
function dimensions(b?: BodyMeasurements | null): Measurements {
  return Object.fromEntries(fields.map(([k]) => [k, b?.[k] ?? example[k]])) as Measurements;
}
function different(a: Measurements, b: Measurements) {
  return fields.some(([k]) => a[k] !== b[k]);
}
function additional(b: BodyMeasurements) {
  return { weightKg: b.weightKg ?? null, chestCm: b.chestCm ?? null };
}
function extraChanged(a: BodyMeasurements, b: BodyMeasurements) {
  return (
    (a.weightKg ?? null) !== (b.weightKg ?? null) || (a.chestCm ?? null) !== (b.chestCm ?? null)
  );
}
type SaveBody = (
  value: BodyMeasurements,
  preference: FitProfile['fitPreference'],
) => void | Promise<void | boolean>;

export function BodySummary({ profile, onEdit }: { profile?: FitProfile; onEdit: () => void }) {
  const saved = profile?.bodyMeasurements;
  const hasData = fields.some(([k]) => saved?.[k] != null);
  return (
    <button type="button" className="mw-summary" onClick={onEdit} aria-label="调整身材档案">
      <span className="mw-summary-art">
        <DressForm value={dimensions(saved)} />
      </span>
      <span className="mw-summary-copy">
        <span className="mw-summary-title">
          身材档案
          <span>
            <PencilLine size={14} />
            {hasData ? '调整' : '设置'}
          </span>
        </span>
        {hasData ? (
          <span className="mw-metrics">
            {fields.map(([key, label]) => (
              <span key={key}>
                {label} <b>{saved?.[key] ?? '—'}</b>
                {saved?.[key] != null && ' cm'}
              </span>
            ))}
          </span>
        ) : (
          <span className="mw-summary-desc">调整身高、肩宽、腰围和臀围，看看哪些衣物更合身。</span>
        )}
      </span>
    </button>
  );
}

function FitImpact({
  context,
  value,
  changed,
  preference,
}: {
  context: WardrobeContext;
  value: Measurements;
  changed: boolean;
  preference: FitProfile['fitPreference'];
}) {
  const { items, drafts } = context;
  const body = bodyWire(value);
  const rerank = preference !== context.profile?.fitPreference;
  const preview = changed || rerank;
  for (const draft of drafts) {
    const before = preview ? draft.slots : { ...draft.slots, ...draft.preferred_slots };
    const after = preview
      ? planOutfit(draft, items, body, { styling: context.styling, preference, rerank }).slots
      : draft.slots;
    const affected = changedSlots(before, after).filter((k) => {
      const from = items.find((g) => g.id === before[k]?.ref_id);
      return (
        (from &&
          from.lifecycle_state !== 'care' &&
          from.lifecycle_state !== 'archived' &&
          !fitsBody(from, body)) ||
        (rerank && draft.preferred_slots?.[k]) ||
        (changed && draft.preferred_slots?.[k]?.ref_id === after[k]?.ref_id && !!after[k])
      );
    });
    if (!affected.length) continue;
    return affected.map((slot) => {
      const first = items.find((g) => g.id === before[slot]?.ref_id);
      const detail =
        first && !fitsBody(first, body)
          ? sizeReason(first, value)
          : after[slot]?.ref_id === draft.preferred_slots?.[slot]?.ref_id
            ? '恢复原单品'
            : '按版型偏好调整';
      return (
        <SwapPreview
          key={slot}
          context={context}
          draft={draft}
          before={before}
          after={after}
          slot={slot}
          detail={detail}
          pending={preview ? '保存后生效' : undefined}
        />
      );
    });
  }
  const active = drafts[0];
  const limited = slots
    .map((k) => items.find((g) => g.id === active?.slots[k]?.ref_id))
    .find((g) => g && fitLimits(g).waist_cm);
  if (limited && active)
    return (
      <p className="mw-hint">
        <Check size={14} />
        {sceneLabels[active.scene]} · {garmentName(limited)}腰围
        {sampleName(limited) ? '示例' : '参考'}上限 {fitLimits(limited).waist_cm} cm
      </p>
    );
  return null;
}

export function BodyEditor({
  profile,
  context,
  onSave,
  onClose,
}: {
  profile: FitProfile;
  context?: WardrobeContext;
  onSave: SaveBody;
  onClose?: () => void;
}) {
  const saved = dimensions(profile.bodyMeasurements);
  const prior = profile.previousBodyMeasurements;
  const previous =
    prior && fields.some(([key]) => prior[key] != null) ? dimensions(prior) : undefined;
  const [draft, setDraft] = useState(saved);
  const [extras, setExtras] = useState(() => additional(profile.bodyMeasurements));
  const [preference, setPreference] = useState(profile.fitPreference);
  const [focus, setFocus] = useState<keyof Measurements>('waistCm');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState('');
  const incomplete = fields.some(([k]) => profile.bodyMeasurements[k] == null);
  const changed = different(draft, saved);
  const dirty =
    changed ||
    preference !== profile.fitPreference ||
    extraChanged(extras, profile.bodyMeasurements);
  const error = fields.find(
    ([k, , lo, hi]) =>
      draft[k] !== saved[k] && (!Number.isInteger(draft[k]) || draft[k] < lo || draft[k] > hi),
  );
  const extraError =
    (extras.weightKg != null && (extras.weightKg < 25 || extras.weightKg > 250)) ||
    (extras.chestCm != null && (extras.chestCm < 50 || extras.chestCm > 180));
  const value = error ? saved : draft;
  const compare = changed ? saved : previous;
  const visibleDelta = compare && different(value, compare);
  const diffKey =
    compare &&
    (value[focus] !== compare[focus] ? focus : fields.find(([k]) => compare[k] !== value[k])?.[0]);
  const canRestore =
    dirty ||
    !!(
      previous &&
      prior &&
      (different(saved, previous) || extraChanged(profile.bodyMeasurements, prior))
    );
  function resetMessages() {
    setNote('');
    setFailure('');
  }
  function setField(key: keyof Measurements, n: number) {
    setDraft((old) => ({ ...old, [key]: n }));
    setFocus(key);
    resetMessages();
  }
  async function save() {
    if (error || extraError || busy) return;
    setBusy(true);
    resetMessages();
    try {
      const success = await onSave(
        { ...profile.bodyMeasurements, ...extras, ...draft },
        preference,
      );
      if (success !== false) setNote('已保存，搭配已同步');
      else setFailure('保存失败，请重试。');
    } catch (e) {
      setFailure(e instanceof Error ? e.message : '保存失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mw-body" aria-label="身材档案">
      <div className="mw-body-title">
        <h2>
          <Ruler size={17} />
          身材档案
        </h2>
        {note && (
          <p className="mw-note" role="status">
            {note}
          </p>
        )}
        {onClose && (
          <button type="button" disabled={busy} className="mw-link" onClick={onClose}>
            {dirty ? '取消' : '收起'}
          </button>
        )}
      </div>
      <div className="mw-body-grid">
        <div className="mw-form">
          <DressForm value={value} previous={compare} focus={focus} />
          <small>
            {visibleDelta && diffKey && compare ? (
              <>
                {fields.find(([k]) => k === diffKey)?.[1]} {compare[diffKey]} → {value[diffKey]}
              </>
            ) : incomplete ? (
              '示例人台'
            ) : (
              '身材比例示意'
            )}
          </small>
        </div>
        <fieldset disabled={busy}>
          {fields.map(([key, label, lo, hi]) => (
            <div key={key} className={focus === key ? 'is-active' : ''}>
              <span>
                {label}
                <span>
                  <input
                    type="number"
                    min={lo}
                    max={hi}
                    step={1}
                    inputMode="numeric"
                    aria-label={label + '厘米'}
                    aria-invalid={error?.[0] === key}
                    value={Number.isFinite(draft[key]) ? draft[key] : ''}
                    onFocus={() => setFocus(key)}
                    onChange={(e) => setField(key, e.target.valueAsNumber)}
                  />{' '}
                  cm
                </span>
              </span>
              <input
                type="range"
                min={lo}
                max={hi}
                step={1}
                aria-label={label + '调节'}
                value={Math.max(lo, Math.min(hi, value[key]))}
                onFocus={() => setFocus(key)}
                onChange={(e) => setField(key, e.target.valueAsNumber)}
              />
            </div>
          ))}
        </fieldset>
      </div>
      <p className="mw-help">
        {incomplete
          ? '缺少的尺寸已用示例值预览，请核对后再保存。'
          : visibleDelta
            ? '虚线为上次尺寸，实际松紧请以试穿为准。'
            : '尺寸用于选衣参考，实际松紧请以试穿为准。'}
      </p>
      <details className="mw-extra">
        <summary>
          体重、胸围与版型偏好
          <ChevronDown size={14} />
        </summary>
        <fieldset disabled={busy}>
          {(
            [
              ['weightKg', '体重 (kg)', 25, 250],
              ['chestCm', '胸围 (cm)', 50, 180],
            ] as const
          ).map(([key, label, lo, hi]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                min={lo}
                max={hi}
                step={0.1}
                inputMode="decimal"
                placeholder="选填"
                value={extras[key] ?? ''}
                onChange={(e) => {
                  resetMessages();
                  setExtras({
                    ...extras,
                    [key]: e.target.value === '' ? null : e.target.valueAsNumber,
                  });
                }}
              />
            </label>
          ))}
          <label>
            松紧偏好
            <select
              value={preference}
              onChange={(e) => {
                setPreference(e.target.value as FitProfile['fitPreference']);
                resetMessages();
              }}
            >
              {Object.entries(preferences).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
      </details>
      {!error && context && (
        <FitImpact context={context} value={value} changed={changed} preference={preference} />
      )}
      {(error || extraError || failure) && (
        <p role="alert" className="mw-error">
          {error
            ? error[1] + '应为 ' + error[2] + '–' + error[3] + ' cm 的整数。'
            : extraError
              ? '请核对体重（25–250 kg）和胸围（50–180 cm）。'
              : failure}
        </p>
      )}
      <div className="mw-fit-actions">
        <button
          type="button"
          className="m2-btn secondary"
          disabled={busy || !canRestore}
          onClick={() => {
            resetMessages();
            if (dirty) {
              setDraft(saved);
              setPreference(profile.fitPreference);
              setExtras(additional(profile.bodyMeasurements));
            } else if (previous && prior) {
              setDraft(previous);
              setExtras(additional(prior));
              setNote('已载入上一版，保存后生效');
            }
          }}
        >
          <RotateCcw size={14} />
          {dirty ? '撤销调整' : '恢复上一版'}
        </button>
        <button
          type="button"
          className="m2-btn wine"
          disabled={busy || !!error || extraError || (!dirty && !incomplete)}
          onClick={save}
        >
          {busy ? '保存中…' : '保存尺寸'}
        </button>
      </div>
    </section>
  );
}
