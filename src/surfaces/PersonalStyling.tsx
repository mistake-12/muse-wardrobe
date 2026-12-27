import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BriefcaseBusiness,
  Check,
  MapPin,
  PencilLine,
  PersonStanding,
  Thermometer,
  Wallet,
} from 'lucide-react';
import { hasStyling, parseStylingNumbers } from '../personalStyling';
import type { BodyFocus, MuseGarment, StylingPreferences, StyleProfile } from '../types/muse2';
import { GarmentThumb } from './GarmentThumb';
import { MuseSheet } from './MuseSheet';
import './personalStyling.css';

const scenes = {
  daily: '轻松日常',
  commute: '上班通勤',
  meeting: '正式会面',
  weekend: '周末休闲',
  date: '约会聚餐',
  travel: '旅行出游',
};
const focusLabels = {
  petite: '小个子显高',
  tall: '高个子加长',
  shoulders: '肩背留量',
  waist: '腰腹舒适',
  hips: '胯腿宽松',
};
const climates = { humid: '湿热', rainy: '多雨', dry: '干燥', windy: '多风' };
const thermal = { cold_sensitive: '偏怕冷', neutral: '体感适中', heat_sensitive: '偏怕热' };

function Choices<Key extends string>({
  labels,
  selected,
  onToggle,
  max = 1,
}: {
  labels: Record<Key, string>;
  selected: Key[];
  onToggle: (key: Key) => void;
  max?: number;
}) {
  return (
    <div className="ps-choices">
      {(Object.keys(labels) as Key[]).map((key) => (
        <button
          type="button"
          key={key}
          aria-pressed={selected.includes(key)}
          disabled={max > 1 && selected.length >= max && !selected.includes(key)}
          onClick={() => onToggle(key)}
        >
          {labels[key]}
        </button>
      ))}
    </div>
  );
}

type EditorProps = {
  profile: StyleProfile;
  demo?: boolean;
  onSave: (value: StylingPreferences, expectedRevision: number) => Promise<void>;
};

function StylingEditor({
  profile,
  demo,
  onSave,
  onClose,
}: EditorProps & { onClose: () => void }) {
  const [revision] = useState(profile.revision);
  const [draft, setDraft] = useState<StylingPreferences>(profile.baseProfile);
  const [temp, setTemp] = useState(String(draft.usualTempC ?? ''));
  const [yuan, setYuan] = useState(
    draft.budgetMaxFen == null ? '' : String(draft.budgetMaxFen / 100),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const focus = draft.bodyFocus ?? [];
  const toggleFocus = (key: BodyFocus) => {
    const next = focus.includes(key)
      ? focus.filter((v) => v !== key)
      : [
          ...focus.filter(
            (v) => !(key === 'petite' && v === 'tall') && !(key === 'tall' && v === 'petite'),
          ),
          key,
        ];
    setDraft({ ...draft, bodyFocus: next });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const numbers = parseStylingNumbers(temp, yuan);
      await onSave(
        {
          defaultScene: draft.defaultScene,
          bodyFocus: focus.length ? focus : undefined,
          city: draft.city?.trim() || undefined,
          climate: draft.climate,
          thermalPreference: draft.thermalPreference,
          ...numbers,
        },
        revision,
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请稍后重试。');
    } finally {
      setBusy(false);
    }
  };
  return (
    <MuseSheet
      open
      fullHeight
      title="个人穿搭模型"
      subtitle={demo ? '演示模式 · 仅本次体验有效' : '均可选填，点选中的选项即可取消'}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="ps-editor" onSubmit={submit} noValidate>
        <fieldset>
          <legend>
            <BriefcaseBusiness />
            常用场景
          </legend>
          <Choices
            labels={scenes}
            selected={draft.defaultScene ? [draft.defaultScene] : []}
            onToggle={(key) =>
              setDraft({ ...draft, defaultScene: draft.defaultScene === key ? undefined : key })
            }
          />
        </fieldset>
        <fieldset>
          <legend>
            <PersonStanding />
            身材与版型<small>最多 3 项</small>
          </legend>
          <Choices labels={focusLabels} selected={focus} max={3} onToggle={toggleFocus} />
        </fieldset>
        <fieldset>
          <legend>
            <MapPin />
            常住地与气候
          </legend>
          <input
            aria-label="常住城市或地区"
            autoComplete="off"
            maxLength={60}
            placeholder="城市或地区，如上海"
            value={draft.city ?? ''}
            onChange={(e) => setDraft({ ...draft, city: e.target.value })}
          />
          <Choices
            labels={climates}
            selected={draft.climate ? [draft.climate] : []}
            onToggle={(key) =>
              setDraft({ ...draft, climate: draft.climate === key ? undefined : key })
            }
          />
        </fieldset>
        <fieldset>
          <legend>
            <Thermometer />
            气温与体感
          </legend>
          <label className="ps-field">
            常穿环境
            <input
              aria-label="常穿环境气温"
              type="number"
              placeholder="选填"
              value={temp}
              onChange={(e) => setTemp(e.target.value)}
              min={-60}
              max={60}
              step={1}
            />
            °C
          </label>
          <Choices
            labels={thermal}
            selected={draft.thermalPreference ? [draft.thermalPreference] : []}
            onToggle={(key) =>
              setDraft({
                ...draft,
                thermalPreference: draft.thermalPreference === key ? undefined : key,
              })
            }
          />
          <p>填平时的温度。有当次气温时，优先按当次搭配。</p>
        </fieldset>
        <fieldset>
          <legend>
            <Wallet />
            添购预算
          </legend>
          <label className="ps-field">
            每套最多
            <input
              aria-label="每套添购预算"
              inputMode="decimal"
              value={yuan}
              placeholder="不设上限"
              onChange={(e) => setYuan(e.target.value)}
            />
            元
          </label>
          <p>填 0 只用已有衣物。单次预算更低时以它为准。</p>
        </fieldset>
        <div className="ps-submit">
          {error && <p role="alert">{error}</p>}
          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft({});
                setTemp('');
                setYuan('');
                setError('');
              }}
            >
              清空选项
            </button>
            <button className="m2-btn wine" disabled={busy} type="submit">
              <Check size={16} />
              {busy ? '正在保存…' : '保存穿搭模型'}
            </button>
          </div>
        </div>
      </form>
    </MuseSheet>
  );
}

export type Suggestion = {
  pieces: MuseGarment[];
  onApply: () => void;
  reason?: string;
};

export function StylingLook({ pieces, onApply, reason }: Suggestion) {
  if (!pieces.length) return null;
  return (
    <div className="ps-look">
      <div className="ps-look-row">
        <strong>从你的衣橱搭一套</strong>
        <span>无需添购</span>
      </div>
      <div className="ps-items">
        {pieces.map((g) => (
          <GarmentThumb key={g.id} src={g.imageUrl} alt={g.name} />
        ))}
      </div>
      {reason && <p>{reason}</p>}
      <button type="button" className="ps-apply" onClick={onApply}>
        用到今日搭配 <ArrowRight size={15} />
      </button>
    </div>
  );
}

export function PersonalStyling(
  props: EditorProps & { suggestion?: Suggestion; emptyWardrobe: boolean },
) {
  const [open, setOpen] = useState(false);
  const p = props.profile.baseProfile;
  const filled = hasStyling(p);
  const context = [
    p.defaultScene && scenes[p.defaultScene],
    p.city,
    p.climate && climates[p.climate],
    p.usualTempC != null && p.usualTempC + '°C',
    p.thermalPreference && thermal[p.thermalPreference],
  ].filter(Boolean);
  const budget =
    p.budgetMaxFen === 0
      ? '只用衣橱'
      : p.budgetMaxFen != null
        ? '每套添购 ≤ ¥' + p.budgetMaxFen / 100
        : '';
  const fit = [...(p.bodyFocus ?? []).map((v) => focusLabels[v]), budget].filter(Boolean);
  return (
    <section className="ps-card" aria-label="个人穿搭模型">
      <div className="ps-heading">
        <h2>个人穿搭模型</h2>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={filled ? '编辑个人穿搭模型' : '设置个人穿搭模型'}
        >
          <PencilLine size={14} />
          {filled ? '编辑' : '设置'}
        </button>
      </div>
      {filled ? (
        <>
          {context.length > 0 && <p>{context.join(' · ')}</p>}
          {fit.length > 0 && <p>{fit.join(' · ')}</p>}
          {props.suggestion && <StylingLook {...props.suggestion} />}
          {props.emptyWardrobe && <p>添加衣物后，就能在这里看到适合你的搭配。</p>}
        </>
      ) : (
        <p>告诉 Lumi 常去的场合、身材特点、当地气候和预算，让每天的搭配更合适。</p>
      )}
      {open && <StylingEditor {...props} onClose={() => setOpen(false)} />}
    </section>
  );
}
