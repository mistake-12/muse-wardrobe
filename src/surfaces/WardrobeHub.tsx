import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowUpRight,
  Camera,
  Check,
  Layers,
  Plus,
  Ruler,
  Search,
  Shirt,
  Sparkles,
  Tag,
  WashingMachine,
} from 'lucide-react';
import {
  GARMENT_LIFECYCLE_LABELS,
  GARMENT_LIFECYCLE_STATES,
  formatFenYuan,
  type GarmentCategory,
  type GarmentLifecycleState,
  type MuseGarment,
  type MuseProduct,
  type WardrobeDiagnosisData,
} from '../types/muse2.ts';
import {
  BATCH_INTAKE_PRESETS,
  CATEGORY_LABELS,
  type DataProvenance,
} from './muse2Fixtures.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import { MuseSheet } from './MuseSheet.tsx';

type WardrobeView = 'closet' | 'diagnosis' | 'lifecycle';

export interface WardrobeHubProps {
  garments: MuseGarment[];
  products: MuseProduct[];
  diagnosis: WardrobeDiagnosisData;
  referenceGarmentCount: number;
  provenance: DataProvenance;
  onAddSingle: () => void;
  onBatchIntake: (items: Array<Omit<MuseGarment, 'id' | 'revision'>>) => void;
  onUpdateLifecycle: (garmentId: string, state: GarmentLifecycleState, wearDelta?: number) => void;
  onChooseForToday: (garment: MuseGarment) => void;
  onOpenSizeArchive: () => void;
  onRecordFitFeedback: (garment: MuseGarment) => void;
  onOpenProductGain: (product: MuseProduct) => void;
  onAskLumi: (prompt: string) => void;
}

export function WardrobeHub({
  garments,
  products,
  diagnosis,
  referenceGarmentCount,
  provenance,
  onAddSingle,
  onBatchIntake,
  onUpdateLifecycle,
  onChooseForToday,
  onOpenSizeArchive,
  onRecordFitFeedback,
  onOpenProductGain,
  onAskLumi,
}: WardrobeHubProps) {
  const [view, setView] = useState<WardrobeView>('closet');
  const [category, setCategory] = useState<'all' | GarmentCategory>('all');
  const [lifecycleFilter, setLifecycleFilter] = useState<'all' | GarmentLifecycleState>('all');
  const [search, setSearch] = useState('');
  const [batchOpen, setBatchOpen] = useState(false);
  const [selectedBatchIdx, setSelectedBatchIdx] = useState<number[]>([0, 1, 2]);
  const [batchPhotoLabel, setBatchPhotoLabel] = useState('秋季挂衣架示例照片（识别出 3 件候选）');
  const [selectedGarment, setSelectedGarment] = useState<MuseGarment | null>(null);

  const filteredGarments = useMemo(
    () =>
      garments.filter((g) => {
        if (category !== 'all' && g.category !== category) return false;
        if (lifecycleFilter !== 'all' && g.lifecycleState !== lifecycleFilter) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          return `${g.name} ${g.color || ''} ${g.material || ''} ${g.brand || ''}`
            .toLowerCase()
            .includes(q);
        }
        return true;
      }),
    [garments, category, lifecycleFilter, search],
  );

  const toggleBatchIdx = (idx: number) =>
    setSelectedBatchIdx((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx],
    );

  const confirmBatchIntake = () => {
    const chosen = BATCH_INTAKE_PRESETS.filter((_, idx) => selectedBatchIdx.includes(idx));
    if (!chosen.length) return;
    onBatchIntake(chosen);
    setBatchOpen(false);
  };

  const lifecycleBadgeClass = (state: GarmentLifecycleState) =>
    state === 'active'
      ? 'sage'
      : state === 'care'
        ? 'amber'
        : state === 'idle'
          ? 'wine'
          : '';

  const activeGarmentDetail = selectedGarment
    ? garments.find((g) => g.id === selectedGarment.id) || selectedGarment
    : null;

  return (
    <div className="m2-surface">
      <header className="m2-masthead">
        <div>
          <span className="m2-eyebrow">WARDROBE · 数字衣橱与健康诊断</span>
          <h1 className="m2-title">我的衣橱</h1>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="m2-btn sm secondary"
            onClick={() => setBatchOpen(true)}
          >
            <Camera size={13} />
            批量录入
          </button>
          <button
            type="button"
            className="m2-btn sm primary"
            aria-label="添加单件衣物"
            onClick={onAddSingle}
          >
            <Plus size={14} />
            录衣
          </button>
        </div>
      </header>

      {/* Quick Entry to Size Profile + Summary Metrics */}
      <div className="m2-card featured" style={{ padding: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, textAlign: 'center' }}>
          <div>
            <strong className="m2-tabular" style={{ fontSize: 19, display: 'block' }}>{diagnosis.totalGarments}</strong>
            <span style={{ fontSize: 10, color: 'var(--m2-muted)' }}>总单品</span>
          </div>
          <div>
            <strong className="m2-tabular" style={{ fontSize: 19, display: 'block', color: 'var(--m2-sage)' }}>{diagnosis.activeCount}</strong>
            <span style={{ fontSize: 10, color: 'var(--m2-muted)' }}>当前可穿</span>
          </div>
          <div>
            <strong className="m2-tabular" style={{ fontSize: 19, display: 'block', color: 'var(--m2-amber)' }}>{diagnosis.careCount}</strong>
            <span style={{ fontSize: 10, color: 'var(--m2-muted)' }}>洗护中</span>
          </div>
          <div>
            <strong className="m2-tabular" style={{ fontSize: 19, display: 'block', color: 'var(--m2-wine)' }}>{diagnosis.idleCount}</strong>
            <span style={{ fontSize: 10, color: 'var(--m2-muted)' }}>闲置待活</span>
          </div>
        </div>
        <div className="m2-btn-row stretch" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="m2-btn sm secondary"
            onClick={onOpenSizeArchive}
          >
            <Ruler size={13} />
            尺码档案 ({referenceGarmentCount} 件参考衣)
          </button>
          <button
            type="button"
            className="m2-btn sm wine"
            onClick={() => setView('diagnosis')}
          >
            <Activity size={13} />
            AI 衣橱诊断
          </button>
        </div>
      </div>

      {/* Sub-view Switcher */}
      <div className="m2-rail" role="tablist" aria-label="衣橱视图">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'closet'}
          className={`m2-pill wine-active${view === 'closet' ? ' active' : ''}`}
          onClick={() => setView('closet')}
        >
          <Shirt size={12} />
          数字衣橱 ({garments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'diagnosis'}
          className={`m2-pill wine-active${view === 'diagnosis' ? ' active' : ''}`}
          onClick={() => setView('diagnosis')}
        >
          <Activity size={12} />
          AI 衣橱体检 &amp; ¥300 方案
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'lifecycle'}
          className={`m2-pill wine-active${view === 'lifecycle' ? ' active' : ''}`}
          onClick={() => setView('lifecycle')}
        >
          <WashingMachine size={12} />
          生命周期与护理
        </button>
      </div>

      {view === 'closet' && (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'var(--m2-stone)',
              border: '1px solid var(--m2-line)',
              borderRadius: 12,
              padding: '0 12px',
              margin: '6px 0 10px',
            }}
          >
            <Search size={15} style={{ color: 'var(--m2-muted)' }} />
            <input
              aria-label="搜索衣橱单品"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索衣物名、颜色、材质或品牌…"
              style={{
                border: 0,
                background: 'transparent',
                minHeight: 40,
                width: '100%',
                fontSize: 16,
                outline: 'none',
              }}
            />
          </div>

          <div className="m2-rail" aria-label="按品类筛选">
            <button
              type="button"
              className={`m2-pill${category === 'all' ? ' active' : ''}`}
              onClick={() => setCategory('all')}
            >
              全部品类
            </button>
            {(Object.keys(CATEGORY_LABELS) as GarmentCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`m2-pill${category === cat ? ' active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="m2-wardrobe-grid" style={{ marginTop: 8 }}>
            {filteredGarments.map((g) => (
              <article className="m2-garment-card" key={g.id}>
                <button
                  type="button"
                  style={{ width: '100%', padding: 0, position: 'relative' }}
                  aria-label={`查看 ${g.name} 详情与生命周期`}
                  onClick={() => setSelectedGarment(g)}
                >
                  <GarmentThumb src={g.imageUrl} alt={g.name} />
                  <span
                    className={`m2-badge ${lifecycleBadgeClass(g.lifecycleState)}`}
                    style={{ position: 'absolute', left: 6, top: 6 }}
                  >
                    {GARMENT_LIFECYCLE_LABELS[g.lifecycleState]}
                  </span>
                </button>
                <strong style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {g.name}
                </strong>
                <div className="m2-garment-meta">
                  <span>{g.color || '基础色'} · {g.labelSize || 'OS'}</span>
                  <span className="m2-tabular">实穿 {g.wearCount} 次</span>
                </div>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button
                    type="button"
                    className="m2-btn sm secondary"
                    style={{ flex: 1 }}
                    disabled={g.lifecycleState === 'care' || g.lifecycleState === 'archived'}
                    onClick={() => onChooseForToday(g)}
                  >
                    换到今日
                  </button>
                  <button
                    type="button"
                    className="m2-btn sm ghost"
                    aria-label={`记录穿着 ${g.name}`}
                    onClick={() => onUpdateLifecycle(g.id, 'active', 1)}
                  >
                    +1穿
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {view === 'diagnosis' && (
        <div style={{ marginTop: 8 }}>
          <div className="m2-provenance-strip">
            <span>
              <strong>AI 衣橱诊断体检</strong> · {provenance === 'live' ? '云端实时分析' : '本地衣橱规则计算'}
            </span>
            <span className="m2-badge wine m2-tabular">
              当前约 {diagnosis.budgetUpgradePlan.currentCombinations} 套组合
            </span>
          </div>

          {/* Category Balance */}
          <section className="m2-card paper">
            <div className="m2-card-head">
              <h3>品类结构均衡度</h3>
              <span className="m2-badge">共 {diagnosis.totalGarments} 件</span>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {diagnosis.categoryBalance.map((row) => (
                <div key={row.category}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                    <span>
                      <strong>{row.label}</strong> · {row.count} 件
                    </span>
                    <span className={`m2-badge ${row.status === 'gap' ? 'wine' : row.status === 'surplus' ? 'amber' : 'sage'}`}>
                      {row.status === 'gap' ? '存在缺口' : row.status === 'surplus' ? '偏多' : '均衡'}
                    </span>
                  </div>
                  <div className="m2-bar-track">
                    <div
                      className={`m2-bar-fill ${row.status === 'gap' ? 'wine' : 'sage'}`}
                      style={{ width: `${Math.min(100, row.count * 24)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Duplicate Warnings & Hard-to-Style Items */}
          <section className="m2-card paper">
            <h3 style={{ fontSize: 15, margin: '0 0 10px' }}>重复购买预警 &amp; 难搭/闲置单品</h3>
            {diagnosis.duplicateWarnings.map((dup) => (
              <div className="m2-alert-bar" key={dup.label}>
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ display: 'block' }}>{dup.label}</strong>
                  <span>{dup.advice}</span>
                </div>
              </div>
            ))}
            {diagnosis.hardToStyleItems.map((item) => (
              <div
                key={item.garmentId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 0',
                  borderBottom: '1px solid var(--m2-line)',
                }}
              >
                <div style={{ flex: 1 }}>
                  <strong style={{ fontSize: 12, display: 'block' }}>{item.name}</strong>
                  <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>{item.reason}</small>
                </div>
                <button
                  type="button"
                  className="m2-btn sm soft"
                  onClick={() =>
                    onAskLumi(`帮我激活衣橱里长期闲置的「${item.name}」，结合我现有的中性单品给 2 套不挑人的穿法。`)
                  }
                >
                  激活它
                </button>
              </div>
            ))}
          </section>

          {/* ¥300 Budget Maximization Upgrade Plan */}
          <section className="m2-card featured" aria-label="¥300预算最大化提升搭配空间">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">PRIORITY UPGRADE PLAN · 预算最大化</span>
                <h3>「{formatFenYuan(diagnosis.budgetUpgradePlan.budgetCapFen)} 预算最大化提升搭配空间」</h3>
              </div>
              <span className="m2-badge wine m2-tabular">
                {diagnosis.budgetUpgradePlan.currentCombinations} → {diagnosis.budgetUpgradePlan.projectedCombinations} 套
              </span>
            </div>
            <p className="m2-subtitle" style={{ marginTop: 0, marginBottom: 12 }}>
              缺失基础款：{diagnosis.missingBasics.join(' · ')}
            </p>
            <div style={{ display: 'grid', gap: 10 }}>
              {diagnosis.budgetUpgradePlan.priorityBuys.map((buy, idx) => {
                const matchedProd = products.find((p) => p.id === buy.productId);
                return (
                  <div className="m2-card paper" key={buy.title} style={{ padding: 12, marginBottom: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>
                        优先级 0{idx + 1} · {buy.title}
                      </strong>
                      <span className="m2-badge wine m2-tabular">
                        {formatFenYuan(buy.estimatedPriceFen)} · +{buy.unlockedOutfits} 套
                      </span>
                    </div>
                    <p className="m2-subtitle" style={{ marginTop: 5 }}>{buy.rationale}</p>
                    <div className="m2-btn-row" style={{ marginTop: 8 }}>
                      {matchedProd && (
                        <button
                          type="button"
                          className="m2-btn sm soft"
                          onClick={() => onOpenProductGain(matchedProd)}
                        >
                          查看买它之后 <ArrowUpRight size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="m2-btn sm secondary"
                        onClick={() =>
                          onAskLumi(`帮我评估预算方案里的「${buy.title}」（${formatFenYuan(buy.estimatedPriceFen)}），展示它和现有衣橱的具体搭配。`)
                        }
                      >
                        <Sparkles size={11} />
                        问 Lumi
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {view === 'lifecycle' && (
        <div style={{ marginTop: 8 }}>
          <div className="m2-rail" aria-label="生命周期筛选">
            <button
              type="button"
              className={`m2-pill${lifecycleFilter === 'all' ? ' active' : ''}`}
              onClick={() => setLifecycleFilter('all')}
            >
              全部状态
            </button>
            {GARMENT_LIFECYCLE_STATES.map((st) => (
              <button
                key={st}
                type="button"
                className={`m2-pill${lifecycleFilter === st ? ' active' : ''}`}
                onClick={() => setLifecycleFilter(st)}
              >
                {GARMENT_LIFECYCLE_LABELS[st]}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gap: 10, marginTop: 8 }}>
            {filteredGarments.map((g) => (
              <article className="m2-card paper" key={g.id} style={{ padding: 12, marginBottom: 0 }}>
                <div style={{ display: 'flex', gap: 11, alignItems: 'center' }}>
                  <div style={{ width: 58, height: 58, flexShrink: 0 }}>
                    <GarmentThumb src={g.imageUrl} alt={g.name} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <strong style={{ fontSize: 13 }}>{g.name}</strong>
                      <span className={`m2-badge ${lifecycleBadgeClass(g.lifecycleState)}`}>
                        {GARMENT_LIFECYCLE_LABELS[g.lifecycleState]}
                      </span>
                    </div>
                    <small style={{ display: 'block', fontSize: 11, color: 'var(--m2-muted)', marginTop: 3 }}>
                      实穿 <b className="m2-tabular">{g.wearCount}</b> 次 · {g.material || '待补充材质'}
                      {g.purchasePriceFen && g.wearCount > 0
                        ? ` · 单次成本 ¥${(g.purchasePriceFen / 100 / g.wearCount).toFixed(1)}`
                        : ''}
                    </small>
                    {g.careAlert && (
                      <small style={{ display: 'block', fontSize: 10, color: 'var(--m2-amber)', marginTop: 3 }}>
                        护理/状态提醒：{g.careAlert}
                      </small>
                    )}
                  </div>
                </div>
                <div className="m2-btn-row" style={{ marginTop: 10 }}>
                  {GARMENT_LIFECYCLE_STATES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`m2-btn sm ${g.lifecycleState === st ? 'primary' : 'secondary'}`}
                      onClick={() => onUpdateLifecycle(g.id, st)}
                    >
                      {st === 'archived' && <Archive size={11} />}
                      {GARMENT_LIFECYCLE_LABELS[st]}
                    </button>
                  ))}
                  {g.lifecycleState === 'idle' && (
                    <button
                      type="button"
                      className="m2-btn sm soft"
                      onClick={() =>
                        onAskLumi(`帮我把闲置的「${g.name}」激活成 2 套通勤或周末穿搭。`)
                      }
                    >
                      <Sparkles size={11} />
                      闲置激活
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Batch Closet Intake Sheet */}
      <MuseSheet
        open={batchOpen}
        title="批量录入衣橱"
        subtitle="拍摄衣柜或平铺多件单品，识别后由你逐件核对入库"
        onClose={() => setBatchOpen(false)}
      >
        <div className="m2-card" style={{ padding: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="m2-badge wine">
              <Layers size={11} />
              识别预览 · 需人工确认
            </span>
            <label className="m2-btn sm secondary" style={{ cursor: 'pointer' }}>
              <Camera size={12} />
              选择衣柜照片
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setBatchPhotoLabel(`已读取「${f.name}」· 示例识别出 3 件候选单品`);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <p className="m2-subtitle" style={{ marginTop: 8 }}>{batchPhotoLabel}</p>
        </div>

        <div style={{ display: 'grid', gap: 9 }}>
          {BATCH_INTAKE_PRESETS.map((cand, idx) => {
            const checked = selectedBatchIdx.includes(idx);
            return (
              <button
                key={cand.name}
                type="button"
                onClick={() => toggleBatchIdx(idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 11,
                  padding: 10,
                  borderRadius: 14,
                  border: `1.5px solid ${checked ? 'var(--m2-wine)' : 'var(--m2-line)'}`,
                  background: checked ? 'var(--m2-wine-soft)' : 'var(--m2-paper)',
                  textAlign: 'left',
                }}
              >
                <div style={{ width: 52, height: 52, flexShrink: 0 }}>
                  <GarmentThumb src={cand.imageUrl} alt={cand.name} />
                </div>
                <div style={{ flex: 1 }}>
                  <strong style={{ display: 'block', fontSize: 13 }}>{cand.name}</strong>
                  <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>
                    {CATEGORY_LABELS[cand.category]} · {cand.color} · {cand.material}
                  </small>
                </div>
                <span className={`m2-milestone-dot${checked ? ' done' : ''}`} style={{ marginTop: 0 }}>
                  <Check size={12} />
                </span>
              </button>
            );
          })}
        </div>

        <div className="m2-btn-row" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="m2-btn full primary"
            disabled={!selectedBatchIdx.length}
            onClick={confirmBatchIntake}
          >
            <Check size={15} />
            确认入库选中的 {selectedBatchIdx.length} 件单品
          </button>
        </div>
      </MuseSheet>

      {/* Single Garment Detail Drawer */}
      <MuseSheet
        open={Boolean(activeGarmentDetail)}
        title={activeGarmentDetail?.name || '衣物档案'}
        subtitle={
          activeGarmentDetail
            ? `${CATEGORY_LABELS[activeGarmentDetail.category]} · ${activeGarmentDetail.brand || '私人衣橱'} · 尺码 ${activeGarmentDetail.labelSize || '未记录'}`
            : ''
        }
        onClose={() => setSelectedGarment(null)}
      >
        {activeGarmentDetail && (
          <div>
            <div style={{ height: 200, marginBottom: 14 }}>
              <GarmentThumb src={activeGarmentDetail.imageUrl} alt={activeGarmentDetail.name} />
            </div>
            <div className="m2-briefing-meta">
              <span className={`m2-badge ${lifecycleBadgeClass(activeGarmentDetail.lifecycleState)}`}>
                {GARMENT_LIFECYCLE_LABELS[activeGarmentDetail.lifecycleState]}
              </span>
              <span className="m2-badge">
                <Tag size={11} />
                实穿 {activeGarmentDetail.wearCount} 次
              </span>
              {activeGarmentDetail.isReferenceGarment && (
                <span className="m2-badge wine">已设为尺码参考衣</span>
              )}
            </div>
            {activeGarmentDetail.fitNotes && (
              <p className="m2-subtitle" style={{ color: 'var(--m2-ink-soft)' }}>
                版型备注：{activeGarmentDetail.fitNotes}
              </p>
            )}
            {activeGarmentDetail.washNotes && (
              <p className="m2-subtitle">洗护备注：{activeGarmentDetail.washNotes}</p>
            )}
            {activeGarmentDetail.category !== 'bag' && <button type="button" className="m2-btn secondary full" onClick={() => { onRecordFitFeedback(activeGarmentDetail); setSelectedGarment(null); }}>记录实穿反馈</button>}
            <div className="m2-btn-row stretch" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="m2-btn primary"
                disabled={
                  activeGarmentDetail.lifecycleState === 'care' ||
                  activeGarmentDetail.lifecycleState === 'archived'
                }
                onClick={() => {
                  onChooseForToday(activeGarmentDetail);
                  setSelectedGarment(null);
                }}
              >
                用到今日搭配
              </button>
              <button
                type="button"
                className="m2-btn secondary"
                onClick={() => {
                  onAskLumi(`请围绕我已有的「${activeGarmentDetail.name}」，搭配出 2 套不同场合的新穿法。`);
                  setSelectedGarment(null);
                }}
              >
                让 Lumi 帮它搭
              </button>
            </div>
          </div>
        )}
      </MuseSheet>
    </div>
  );
}
