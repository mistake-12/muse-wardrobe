import { useState } from 'react';
import { BellRing, ChevronRight, Plus } from 'lucide-react';
import { GarmentThumb } from './GarmentThumb';
import { garmentName, type WardrobeContext } from './OutfitImpact';
import { thresholdValue, wearCycle, type WearChange } from './wearCareState';
import './wear-care.css';

export function CareReminder({
  context,
  onOpen,
}: {
  context: WardrobeContext;
  onOpen: (id: string) => void;
}) {
  const due = context.items.filter((g) => wearCycle(g)?.due);
  if (!due.length) return null;
  const garment = due[0];
  return (
    <aside className="mw-care-banner" aria-label="养护提醒" aria-live="polite">
      <button type="button" onClick={() => onOpen(garment.id)}>
        <GarmentThumb src={context.images.get(garment.id)} alt="" />
        <span>
          <strong>
            <BellRing size={14} /> Lumi 养护提醒{due.length > 1 && ' · ' + due.length + ' 件'}
          </strong>
          <span>
            {garmentName(garment)}已穿 {garment.wear_since_care} 次
          </span>
        </span>
        <b>
          查看养护 <ChevronRight size={15} />
        </b>
      </button>
    </aside>
  );
}

type Props = {
  cycle: NonNullable<ReturnType<typeof wearCycle>>;
  busy: boolean;
  onSave: (change: WearChange) => Promise<boolean | undefined>;
};

export function WearCare({ cycle, busy, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const { count, limit, progress, due, paused } = cycle;
  const [input, setInput] = useState(String(limit ?? 3));
  const threshold = thresholdValue(input);
  async function saveLimit(value: number | null) {
    if (await onSave({ care_wear_threshold: value })) setEditing(false);
  }

  return (
    <section className="mw-wear" aria-label="按实穿次数提醒养护" data-due={due}>
      <div className="mw-wear-title">
        <strong>
          <BellRing size={15} />
          {due ? 'Lumi 提醒你检查衣物' : '按实穿次数提醒养护'}
        </strong>
        <button
          type="button"
          disabled={busy}
          aria-expanded={editing}
          onClick={() => {
            setInput(String(limit ?? 3));
            setEditing(!editing);
          }}
        >
          {editing ? '取消' : limit ? '调整提醒' : '设置提醒'}
        </button>
      </div>
      {editing ? (
        <form
          className="mw-wear-controls"
          onSubmit={(event) => {
            event.preventDefault();
            if (threshold) void saveLimit(threshold);
          }}
        >
          <label>
            每穿
            <input
              type="text"
              aria-label="穿几次提醒养护"
              inputMode="numeric"
              value={input}
              maxLength={3}
              onChange={(event) => setInput(event.target.value)}
              onFocus={(event) => event.target.select()}
              disabled={busy}
            />
            次
          </label>
          {limit && (
            <button type="button" disabled={busy} onClick={() => void saveLimit(null)}>
              关闭提醒
            </button>
          )}
          <button type="submit" disabled={busy || !threshold}>
            保存
          </button>
          <small>
            {threshold
              ? '确认洗好归柜后重新计数，保留历史实穿记录。'
              : '请输入 1 到 100 之间的整数。'}
          </small>
        </form>
      ) : (
        <div className="mw-wear-count">
          <div role="status" aria-atomic="true">
            <span>
              {paused ? '本轮' : '洗后'}已穿 <b>{count}</b> 次
            </span>
            <span>
              {paused ? '归柜后重新计数' : limit ? '每 ' + limit + ' 次提醒' : '提醒未开启'}
            </span>
            {limit && (
              <div className="mw-wear-track">
                <div style={{ width: progress + '%' }} />
              </div>
            )}
          </div>
          {!paused && (
            <button
              type="button"
              disabled={busy}
              aria-label="确认实穿一次"
              onClick={() => void onSave({ lifecycle_state: 'active', increment_wear_count: true })}
            >
              <Plus size={14} /> 记录实穿
            </button>
          )}
        </div>
      )}
    </section>
  );
}
