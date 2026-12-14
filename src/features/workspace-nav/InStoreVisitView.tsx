import { useMemo, useState, type FormEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Plus,
  ShoppingBag,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  INITIAL_IN_STORE_CANDIDATES,
  createInStoreCandidate,
  promoteInStoreCandidateToOwned,
  type FitFeelRating,
  type InStoreCandidateItem,
  type MobilityRating,
} from './phaseLogic.ts';

export interface InStoreVisitViewProps {
  initialCandidates?: readonly InStoreCandidateItem[];
  onConfirmPurchased?: (candidate: InStoreCandidateItem) => void;
  onCompareInLumi?: (candidate: InStoreCandidateItem) => void;
}

const MOBILITY_LABEL: Record<MobilityRating, string> = {
  free: '抬手舒展',
  slightly_snug: '略微牵拉',
  restricted: '明显受限',
};

const FIT_FEEL_LABEL: Record<FitFeelRating, string> = {
  ideal: '肩腰合身',
  narrow_shoulder: '肩部偏窄',
  roomy: '宽松余量',
};

/**
 * A17 / S15: Physical In-Store Visit Capture & Multi-Store Comparison.
 * Supports hangtag/photo capture, SKU & price verification, mobility/comfort notes,
 * side-by-side store comparison, and enforces that unpurchased captures remain strictly `candidate_only`.
 */
export function InStoreVisitView({
  initialCandidates = INITIAL_IN_STORE_CANDIDATES,
  onConfirmPurchased,
  onCompareInLumi,
}: InStoreVisitViewProps) {
  const [candidates, setCandidates] = useState<InStoreCandidateItem[]>(() => [
    ...initialCandidates,
  ]);
  const [compareIds, setCompareIds] = useState<string[]>(() =>
    initialCandidates.slice(0, 3).map((c) => c.id),
  );
  const [pendingPromoteId, setPendingPromoteId] = useState<string | null>(null);

  // Capture form state
  const [storeName, setStoreName] = useState('');
  const [brand, setBrand] = useState('');
  const [itemName, setItemName] = useState('');
  const [skuCode, setSkuCode] = useState('');
  const [sizeTried, setSizeTried] = useState('L');
  const [tagPriceYuan, setTagPriceYuan] = useState('279');
  const [fabricNote, setFabricNote] = useState('聚酯纤维混纺 / 微垂感');
  const [mobility, setMobility] = useState<MobilityRating>('free');
  const [fitFeel, setFitFeel] = useState<FitFeelRating>('roomy');
  const [comfortScore, setComfortScore] = useState(4);
  const [lightingNote, setLightingNote] = useState('门店自然窗光，颜色偏暖');
  const [comfortNotes, setComfortNotes] = useState('');
  const [photoLabel, setPhotoLabel] = useState<string | null>(null);

  const comparedItems = useMemo(
    () => candidates.filter((item) => compareIds.includes(item.id)),
    [candidates, compareIds],
  );

  const candidateOnlyCount = candidates.filter(
    (c) => c.ownershipState === 'candidate_only',
  ).length;

  const handleQuickFillHangtag = () => {
    setStoreName('来福士 MUJI 门店');
    setBrand('MUJI');
    setItemName('米灰法兰绒短款衬衫外套');
    setSkuCode('MJ-4550583-102');
    setSizeTried('L');
    setTagPriceYuan('298');
    setFabricNote('100% 有机棉拉绒');
    setMobility('free');
    setFitFeel('roomy');
    setComfortScore(5);
    setLightingNote('暖白灯下微泛米调');
    setComfortNotes('抬手轻松，叠穿米白针织不紧绷，走动轻便。');
    setPhotoLabel('hangtag-muji-102.jpg（吊牌已识别待确认）');
  };

  const handleAddCapture = (event: FormEvent) => {
    event.preventDefault();
    if (!itemName.trim() && !skuCode.trim()) return;
    const created = createInStoreCandidate({
      storeName,
      brand,
      itemName,
      skuCode,
      sizeTried,
      tagPriceYuan: Number(tagPriceYuan) || 0,
      fabricNote,
      mobility,
      fitFeel,
      comfortScore,
      lightingNote,
      comfortNotes,
      pairedHomeGarments: ['黑西裤', '米白针织', '乐福鞋'],
    });
    setCandidates((prev) => [created, ...prev]);
    setCompareIds((prev) => [created.id, ...prev].slice(0, 3));
    setStoreName('');
    setBrand('');
    setItemName('');
    setSkuCode('');
    setComfortNotes('');
    setPhotoLabel(null);
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id].slice(-3),
    );
  };

  const handleConfirmPurchase = (candidate: InStoreCandidateItem) => {
    setCandidates((prev) =>
      promoteInStoreCandidateToOwned(prev, candidate.id, true),
    );
    setPendingPromoteId(null);
    onConfirmPurchased?.({
      ...candidate,
      ownershipState: 'confirmed_purchased',
    });
  };

  return (
    <section
      className="wn-module"
      aria-labelledby="wn-instore-heading"
      data-feature="in-store-visit"
    >
      <header className="wn-module__header">
        <div>
          <span className="wn-eyebrow">A17 · S15 · 线下逛店与多店对照</span>
          <h2 id="wn-instore-heading" className="wn-module__title">
            拍吊牌记体感，未买绝不混入衣橱
          </h2>
          <p className="wn-module__lead">
            在试衣间记录款号、价格、抬手活动感与灯光色差，跨门店并排对照家中可搭单品；所有未购试穿都严格标记为「未购 · 仅留候选」。
          </p>
        </div>
        <div className="wn-kpi-cluster">
          <div className="wn-kpi">
            <span>仅留候选</span>
            <strong className="wn-tabular">{candidateOnlyCount} 件</strong>
          </div>
          <div className="wn-kpi">
            <span>参与对照</span>
            <strong className="wn-tabular">{comparedItems.length} 家店</strong>
          </div>
        </div>
      </header>

      {/* Capture Form */}
      <form className="wn-card wn-capture-form" onSubmit={handleAddCapture}>
        <div className="wn-subpanel__head">
          <div>
            <h3>
              <Camera size={16} aria-hidden="true" />
              <span>新增试衣间拍照 / 吊牌记录</span>
            </h3>
            <p className="wn-helper-text">
              保存后仅落入候选区，绝不自动写入已拥有衣橱或修改今日穿搭。
            </p>
          </div>
          <button
            type="button"
            className="wn-btn wn-btn--secondary"
            onClick={handleQuickFillHangtag}
          >
            <Tag size={14} aria-hidden="true" />
            <span>模拟识别吊牌</span>
          </button>
        </div>

        <div className="wn-form-grid">
          <label className="wn-field">
            <span>门店位置</span>
            <input
              type="text"
              value={storeName}
              placeholder="例如：静安嘉里 COS 门店"
              onChange={(e) => setStoreName(e.target.value)}
            />
          </label>
          <label className="wn-field">
            <span>品牌</span>
            <input
              type="text"
              value={brand}
              placeholder="例如：MUJI / COS"
              onChange={(e) => setBrand(e.target.value)}
            />
          </label>
          <label className="wn-field">
            <span>单品名称</span>
            <input
              type="text"
              value={itemName}
              placeholder="例如：米灰短款通勤外套"
              onChange={(e) => setItemName(e.target.value)}
              required
            />
          </label>
          <label className="wn-field">
            <span>吊牌款号（SKU）</span>
            <input
              type="text"
              value={skuCode}
              placeholder="核对款号，如 MJ-4550583-102"
              onChange={(e) => setSkuCode(e.target.value)}
            />
          </label>
          <label className="wn-field">
            <span>吊牌价（元）</span>
            <input
              type="number"
              min={0}
              value={tagPriceYuan}
              onChange={(e) => setTagPriceYuan(e.target.value)}
            />
          </label>
          <label className="wn-field">
            <span>试穿尺码</span>
            <input
              type="text"
              value={sizeTried}
              onChange={(e) => setSizeTried(e.target.value)}
            />
          </label>
          <label className="wn-field">
            <span>抬手与步行活动感</span>
            <select
              value={mobility}
              onChange={(e) => setMobility(e.target.value as MobilityRating)}
            >
              <option value="free">抬手舒展（无牵拉）</option>
              <option value="slightly_snug">略微牵拉（厚内搭偏紧）</option>
              <option value="restricted">明显受限（影响步行摆臂）</option>
            </select>
          </label>
          <label className="wn-field">
            <span>肩宽与版型体感</span>
            <select
              value={fitFeel}
              onChange={(e) => setFitFeel(e.target.value as FitFeelRating)}
            >
              <option value="roomy">宽松余量（契合偏好）</option>
              <option value="ideal">肩腰合身</option>
              <option value="narrow_shoulder">肩部偏窄（触发通勤避雷）</option>
            </select>
          </label>
          <label className="wn-field">
            <span>综合舒适度（1–5 分）</span>
            <select
              value={comfortScore}
              onChange={(e) => setComfortScore(Number(e.target.value))}
            >
              <option value={5}>5 分 · 久走无感负担</option>
              <option value={4}>4 分 · 日常舒适</option>
              <option value={3}>3 分 · 一般可接受</option>
              <option value={2}>2 分 · 有明显紧绷/不适</option>
              <option value={1}>1 分 · 不推荐久穿</option>
            </select>
          </label>
          <label className="wn-field">
            <span>材质 / 灯光备注</span>
            <input
              type="text"
              value={lightingNote}
              onChange={(e) => setLightingNote(e.target.value)}
            />
          </label>
        </div>

        <label className="wn-field wn-field--full">
          <span>试穿松紧与舒适度笔记</span>
          <textarea
            rows={2}
            value={comfortNotes}
            placeholder="记录肩部松紧、坐下是否起皱、内搭米白针织后活动感…"
            onChange={(e) => setComfortNotes(e.target.value)}
          />
        </label>

        <div className="wn-capture-form__foot">
          <div className="wn-capture-photo-meta">
            <label className="wn-file-chip">
              <Camera size={14} aria-hidden="true" />
              <span>{photoLabel ?? '附加试衣/吊牌图（本地预览）'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setPhotoLabel(`${file.name}（本地待核对）`);
                }}
              />
            </label>
            <span className="wn-badge wn-badge--candidate">
              默认状态：未购 · 仅留候选
            </span>
          </div>
          <button type="submit" className="wn-btn wn-btn--primary">
            <Plus size={15} aria-hidden="true" />
            <span>记入线下候选（不入衣橱）</span>
          </button>
        </div>
      </form>

      {/* Multi-Store Comparison Matrix */}
      <section className="wn-card wn-subpanel" aria-labelledby="wn-store-compare-title">
        <div className="wn-subpanel__head">
          <div>
            <h3 id="wn-store-compare-title">
              <ClipboardCheck size={16} aria-hidden="true" />
              <span>多店候选并排对照（最多 3 件）</span>
            </h3>
            <p className="wn-helper-text">
              对照价格、活动感、肩部体感以及可组合的家中已有单品。
            </p>
          </div>
        </div>

        <div className="wn-table-wrap">
          <table className="wn-table">
            <thead>
              <tr>
                <th>门店与单品</th>
                <th>款号 / 价格</th>
                <th>活动感 & 舒适度</th>
                <th>可搭家中已有单品</th>
                <th>归属状态</th>
              </tr>
            </thead>
            <tbody>
              {comparedItems.map((item) => (
                <tr key={`cmp-${item.id}`}>
                  <td>
                    <strong>{item.itemName}</strong>
                    <div className="wn-table-sub">
                      {item.storeName} · {item.sizeTried} 码
                    </div>
                  </td>
                  <td className="wn-tabular">
                    <strong>¥{item.tagPriceYuan}</strong>
                    <div className="wn-table-sub">{item.skuCode}</div>
                  </td>
                  <td>
                    <span>
                      {MOBILITY_LABEL[item.mobility]} · {FIT_FEEL_LABEL[item.fitFeel]}
                    </span>
                    <div className="wn-table-sub">舒适 {item.comfortScore}/5</div>
                  </td>
                  <td>
                    <span className="wn-tabular">
                      {item.pairedHomeGarments.length} 件可搭：
                      {item.pairedHomeGarments.join(' / ')}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`wn-badge ${
                        item.ownershipState === 'confirmed_purchased'
                          ? 'wn-badge--owned'
                          : 'wn-badge--candidate'
                      }`}
                    >
                      {item.ownershipState === 'confirmed_purchased'
                        ? '已确认购入'
                        : '未购 · 仅留候选'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Candidate Cards List */}
      <div className="wn-store-grid">
        {candidates.map((item) => {
          const inCompare = compareIds.includes(item.id);
          const isPurchased = item.ownershipState === 'confirmed_purchased';
          const confirmingThis = pendingPromoteId === item.id;

          return (
            <article
              key={item.id}
              className={`wn-card wn-store-card${isPurchased ? '' : ' wn-store-card--candidate'}`}
            >
              <div className="wn-store-card__top">
                <span className="wn-store-loc">
                  <MapPin size={13} aria-hidden="true" />
                  <span>{item.storeName}</span>
                </span>
                <span
                  className={`wn-badge ${isPurchased ? 'wn-badge--owned' : 'wn-badge--candidate'}`}
                >
                  {isPurchased ? '已购入衣橱' : '未购 · 仅留候选'}
                </span>
              </div>

              <div className="wn-store-card__title-row">
                <div>
                  <h3>{item.itemName}</h3>
                  <small>
                    {item.brand} · 款号 {item.skuCode} · 试穿 {item.sizeTried} 码
                    {item.hangtagVerified ? ' · 吊牌已核对' : ' · 待核对吊牌'}
                  </small>
                </div>
                <strong className="wn-price-lg wn-tabular">
                  ¥{item.tagPriceYuan}
                </strong>
              </div>

              <div className="wn-tag-row">
                <span className="wn-tag">{MOBILITY_LABEL[item.mobility]}</span>
                <span className="wn-tag">{FIT_FEEL_LABEL[item.fitFeel]}</span>
                <span className="wn-tag wn-tabular">
                  舒适 {item.comfortScore}/5
                </span>
                <span className="wn-tag">{item.fabricNote}</span>
              </div>

              <p className="wn-store-card__note">
                体感：{item.comfortNotes}（灯光：{item.lightingNote}）
              </p>

              <p className="wn-store-card__pair">
                <Sparkles size={13} aria-hidden="true" />
                <span>
                  家中组合：{item.pairedHomeGarments.join(' + ')}
                </span>
              </p>

              <div className="wn-store-card__actions">
                <button
                  type="button"
                  className={`wn-btn ${inCompare ? 'wn-btn--secondary' : 'wn-btn--ghost'}`}
                  aria-pressed={inCompare}
                  onClick={() => toggleCompare(item.id)}
                >
                  {inCompare ? '已加入多店对比' : '加入对比'}
                </button>

                {onCompareInLumi && (
                  <button
                    type="button"
                    className="wn-btn wn-btn--ghost"
                    onClick={() => onCompareInLumi(item)}
                  >
                    带入 Lumi 搭家中衣橱
                  </button>
                )}

                {!isPurchased && !confirmingThis && (
                  <button
                    type="button"
                    className="wn-btn wn-btn--secondary"
                    onClick={() => setPendingPromoteId(item.id)}
                  >
                    <ShoppingBag size={14} aria-hidden="true" />
                    <span>我已买下</span>
                  </button>
                )}

                {!isPurchased && confirmingThis && (
                  <div className="wn-confirm-inline">
                    <button
                      type="button"
                      className="wn-btn wn-btn--primary"
                      onClick={() => handleConfirmPurchase(item)}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      <span>确认转入已拥有衣橱</span>
                    </button>
                    <button
                      type="button"
                      className="wn-btn wn-btn--ghost"
                      onClick={() => setPendingPromoteId(null)}
                    >
                      仍留候选
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
