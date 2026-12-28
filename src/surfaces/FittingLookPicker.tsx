import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, ChevronDown, Plus, RotateCcw, X } from 'lucide-react';
import type { GarmentCategory } from '../types/muse2.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import {
  fitLabels, fitSlots, optionKey, replacePiece, selectLook, wornPieces,
  type FitLook, type FitPiece, type FitSelection,
} from './fittingLook.ts';

export function FittingBadge({ selection }: { selection: FitSelection }) {
  const pieces = wornPieces(selection);
  if (!pieces.length) return null;
  if (selection.scope === 'single') return (
    <div className="m2-fitting-garment-pip">
      <GarmentThumb src={pieces[0].imageUrl} alt={pieces[0].name} />
      <small>{pieces[0].name}</small>
    </div>
  );
  return (
    <div className="m2-fitting-outfit-pip" aria-label={`当前整套共 ${pieces.length} 件单品`}>
      <div className="m2-fitting-outfit-pip-thumbs">
        {pieces.slice(0, 3).map(p => (
          <div className="m2-fitting-outfit-pip-thumb" key={p.slot}>
            <GarmentThumb src={p.imageUrl} alt={p.name} />
          </div>
        ))}
      </div>
      <small>整套 {pieces.length} 件</small>
    </div>
  );
}

interface PickerProps {
  selection: FitSelection;
  choices: FitLook[];
  catalog: FitPiece[];
  disabled: boolean;
  onChange: (next: FitSelection) => void;
}

export function FittingLookPicker({ selection, choices, catalog, disabled, onChange }: PickerProps) {
  const { look, scope, slot } = selection;
  const [panel, setPanel] = useState<GarmentCategory | 'looks' | null>(null);
  const drawer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (panel) drawer.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [panel]);
  const single = scope === 'single';
  const key = optionKey(look);
  const original = choices[0];
  const chosen = look.items.find(p => p.slot === panel);
  const candidates = panel && panel !== 'looks'
    ? [chosen, ...catalog, ...choices.flatMap(c => c.items)]
        .filter((p): p is FitPiece => p?.slot === panel)
        .filter((p, i, all) => all.findIndex(item => item.refId === p.refId || (p.imageUrl && item.imageUrl === p.imageUrl)) === i)
    : [];

  return (
    <section className="m2-fit-selector" aria-label="试穿搭配" aria-busy={disabled}>
      <div className="m2-fit-preview-head">
        <span>{single ? '单件试穿 · ' + fitLabels[slot] : '本次试穿搭配（' + look.items.length + ' 件）'}</span>
        <div className="m2-fit-tools">
          {single ? (
            <button type="button" disabled={disabled} onClick={() => onChange({ ...selection, scope: 'outfit' })}>穿回整套</button>
          ) : original && key !== optionKey(original) && (
            <button type="button" disabled={disabled} onClick={() => { onChange(selectLook(original)); setPanel(null); }}>
              <RotateCcw size={12} />还原
            </button>
          )}
          <button type="button" disabled={disabled} aria-expanded={panel === 'looks'}
            onClick={() => setPanel(panel === 'looks' ? null : 'looks')}>
            <ArrowLeftRight size={13} />换套装
          </button>
        </div>
      </div>
      <div className="m2-fit-layers" role="group" aria-label="按部位更换单品">
        {fitSlots.map(s => {
          const item = look.items.find(p => p.slot === s);
          return (
            <button type="button" key={s} disabled={disabled}
              className={`m2-fit-layer${panel === s ? ' editing' : ''}${single && slot === s ? ' wearing' : ''}`}
              aria-expanded={panel === s} aria-label={`更换${fitLabels[s]}，${item?.name || '未选'}`}
              onClick={() => setPanel(panel === s ? null : s)}>
              <span className="m2-fit-layer-thumb">
                {item ? <GarmentThumb src={item.imageUrl} alt={item.name} /> : <Plus size={17} />}
              </span>
              <strong>{fitLabels[s]}<ChevronDown size={11} /></strong>
              <small>{item?.name || '添加'}</small>
            </button>
          );
        })}
      </div>
      {panel === 'looks' ? (
        <div className="m2-fit-drawer" ref={drawer}>
          <div className="m2-fit-drawer-head">
            <strong>选择整套搭配</strong>
            <button type="button" aria-label="收起套装" onClick={() => setPanel(null)}><X size={15} /></button>
          </div>
          <div className="m2-fit-looks" aria-label="可试穿套装">
            {choices.map(option => {
              const active = single === Boolean(option.photo?.singleSlot) && key === optionKey(option);
              return (
                <button type="button" key={optionKey(option)} disabled={disabled} aria-pressed={active}
                  onClick={() => { onChange(selectLook(option)); setPanel(null); }}>
                  <span className="m2-fit-look-thumbs">
                    {option.photo?.imageUrl ? <GarmentThumb src={option.photo.imageUrl} alt="照片试穿成图" /> :
                      option.items.slice(0, 3).map(item => <GarmentThumb key={item.slot} src={item.imageUrl} alt="" />)}
                  </span>
                  <span><strong>{option.title}</strong><small>{option.items.length} 件 · {option.items.map(p => p.name).join(' / ')}</small></span>
                  {active && <Check size={15} />}
                </button>
              );
            })}
            {choices.length < 2 && <small>还没有其他套装，可从上方逐件搭配。</small>}
          </div>
        </div>
      ) : panel ? (
        <div className="m2-fit-drawer" ref={drawer}>
          <div className="m2-fit-drawer-head">
            <strong>更换{fitLabels[panel]}</strong>
            {chosen && !(single && slot === panel) &&
              <button type="button" disabled={disabled}
                onClick={() => onChange({ ...selection, slot: panel, scope: 'single' })}>
                只试{fitLabels[panel]}
              </button>}
            <button type="button" aria-label="收起单品" onClick={() => setPanel(null)}><X size={15} /></button>
          </div>
          <div className="m2-fit-garment-rail" aria-label={`可替换的${fitLabels[panel]}`} key={panel}>
            {candidates.map(p => {
              const active = chosen?.refId === p.refId && (!single || slot === panel);
              return (
                <button type="button" key={p.refId} aria-pressed={active} disabled={disabled}
                  className={`m2-fit-garment-card${active ? ' active' : ''}`}
                  onClick={() => onChange(replacePiece(selection, p))}>
                  <div className="m2-fit-garment-thumb">
                    <GarmentThumb src={p.imageUrl} alt="" />
                  </div>
                  <strong>{p.name}</strong>
                  <span>{active ? '已选' : p.source === 'owned' ? '衣橱' : '推荐'}</span>
                </button>
              );
            })}
            {candidates.length === 0 && <small>还没有可选的{fitLabels[panel]}。</small>}
          </div>
        </div>
      ) : null}
    </section>
  );
}
