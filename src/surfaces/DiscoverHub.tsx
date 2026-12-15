import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  Compass,
  ExternalLink,
  Heart,
  Layers,
  Ruler,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  formatFenYuan,
  type DiscoverFeedItem,
  type DiscoverSubTab,
  type InspirationHotspot,
  type MuseProduct,
} from '../types/muse2.ts';
import { safeExternalUrl } from '../generative/index.ts';
import {
  DISCOVER_STYLE_CHANNELS,
  SHOP_FILTER_CHIPS,
  rankDiscoverFeed,
  type DataProvenance,
} from './muse2Fixtures.ts';
import { GarmentThumb } from './GarmentThumb.tsx';

const SUB_TABS: ReadonlyArray<{ id: DiscoverSubTab; label: string }> = [
  { id: 'for_you', label: '为你推荐' },
  { id: 'seasonal', label: '当季流行' },
  { id: 'styles', label: '风格频道' },
  { id: 'shop', label: '逛商品' },
  { id: 'saved', label: '收藏' },
];

const SAVED_BUCKETS = [
  { id: 'all', label: '全部收藏' },
  { id: 'inspiration', label: '灵感笔记' },
  { id: 'wishlist_product', label: '心愿商品' },
  { id: 'to_try_outfit', label: '待尝试搭配' },
] as const;

export interface DiscoverHubProps {
  feedItems: DiscoverFeedItem[];
  products: MuseProduct[];
  provenance: DataProvenance;
  savedIds: string[];
  onToggleSaved: (itemId: string) => void;
  onOpenProductGain: (product: MuseProduct) => void;
  onOpenFittingRoom: (product?: MuseProduct) => void;
  onOpenSizeConsultant: (product: MuseProduct) => void;
  onAskLumi: (prompt: string) => void;
  onReplicateWardrobe: (item: DiscoverFeedItem) => void;
}

export function DiscoverHub({
  feedItems,
  products,
  provenance,
  savedIds,
  onToggleSaved,
  onOpenProductGain,
  onOpenFittingRoom,
  onOpenSizeConsultant,
  onAskLumi,
  onReplicateWardrobe,
}: DiscoverHubProps) {
  const [subTab, setSubTab] = useState<DiscoverSubTab>('for_you');
  const [explorationRatio, setExplorationRatio] = useState(0.5);
  const [styleChannelId, setStyleChannelId] = useState<string>('all');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [savedBucket, setSavedBucket] = useState<'all' | 'inspiration' | 'wishlist_product' | 'to_try_outfit'>('all');
  const [selectedHotspots, setSelectedHotspots] = useState<Record<string, string>>({});

  const ranked = useMemo(
    () =>
      rankDiscoverFeed(feedItems, {
        explorationRatio,
        subTab,
        styleChannelId,
        shopFilter,
        savedIds,
        savedBucket,
      }),
    [feedItems, explorationRatio, subTab, styleChannelId, shopFilter, savedIds, savedBucket],
  );

  const findProductById = (id: string) => products.find((p) => p.id === id) || products[0];

  const explorationLabel =
    explorationRatio <= 0.25
      ? '稳妥贴合 · 优先你熟悉的风格与衣橱高匹配'
      : explorationRatio >= 0.75
        ? '大胆跨界 · 抬升社区新趋势与风格突破占比'
        : '平衡模式 · 25%风格 / 25%衣橱 / 15%季节 / 15%行为 / 10%热度 / 10%探索';

  const renderFusionCard = (item: DiscoverFeedItem, rankIndex: number) => {
    const inspo = item.inspiration!;
    const activeHotspotId = selectedHotspots[item.id] || inspo.hotspots[0]?.id;
    const activeHotspot: InspirationHotspot | undefined =
      inspo.hotspots.find((h) => h.id === activeHotspotId) || inspo.hotspots[0];
    const linkedProduct =
      activeHotspot?.matchedSource === 'taobao'
        ? findProductById(activeHotspot.refId)
        : item.product || findProductById(inspo.mixedReplicaItems.find((m) => m.source === 'taobao')?.refId || '');
    const isSaved = savedIds.includes(item.id);

    return (
      <article className="m2-fusion-card" key={item.id} aria-label={inspo.title}>
        <div className="m2-hotspot-stage">
          <img
            src={inspo.coverUrl || '/images/editorial.jpg'}
            alt={`${inspo.title} · 小红书参考穿搭`}
            loading="lazy"
          />
          <div className="m2-hotspot-overlay-top">
            <span className="m2-badge ink">
              #{rankIndex + 1} · 匹配 <span className="m2-tabular">{item.scores.totalScore}</span>
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              {(() => {
                const safeNoteHref = safeExternalUrl(inspo.noteUrl);
                return safeNoteHref ? (
                  <a
                    href={safeNoteHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                    className="m2-badge"
                    style={{ background: 'rgba(255,255,255,0.92)', textDecoration: 'none' }}
                  >
                    小红书 · {inspo.authorName}
                    <ExternalLink size={10} />
                  </a>
                ) : (
                  <span className="m2-badge" style={{ background: 'rgba(255,255,255,0.92)' }}>
                    小红书 · {inspo.authorName}
                  </span>
                );
              })()}
              <button
                type="button"
                className={`m2-icon-btn${isSaved ? ' active' : ''}`}
                style={{ width: 32, height: 32, minWidth: 32 }}
                aria-label={isSaved ? '取消收藏' : '收藏灵感'}
                aria-pressed={isSaved}
                onClick={() => onToggleSaved(item.id)}
              >
                <Heart size={14} fill={isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          {inspo.hotspots.map((hs) => {
            const active = hs.id === activeHotspot?.id;
            return (
              <button
                key={hs.id}
                type="button"
                className={`m2-hotspot-pin${hs.matchedSource === 'owned' ? ' owned' : ''}${active ? ' active' : ''}`}
                style={{ left: `${hs.xPercent}%`, top: `${hs.yPercent}%` }}
                aria-pressed={active}
                onClick={() =>
                  setSelectedHotspots((prev) => ({ ...prev, [item.id]: hs.id }))
                }
              >
                {hs.label}
              </button>
            );
          })}

          <div className="m2-hotspot-overlay-bottom">
            <span className="m2-badge" style={{ background: 'rgba(24,22,24,0.68)', color: '#fff', borderColor: 'transparent' }}>
              {inspo.metricsRangeLabel || '社区穿搭参考'}
            </span>
            <h3>{inspo.title}</h3>
          </div>
        </div>

        <div className="m2-fusion-body">
          {/* Owned Garment Match Banner */}
          <div className="m2-alert-bar sage" style={{ marginTop: 0 }}>
            <Shirt size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>你已拥有其中 {inspo.matchedOwnedCount} 件相似单品</strong> · 点击上方照片标点（○ 外套 / 内搭 / 裤子）切换查看来源
            </span>
          </div>

          {/* Active Hotspot Spotlight */}
          {activeHotspot && (
            <div className="m2-hotspot-detail-strip">
              <GarmentThumb src={activeHotspot.imageUrl} alt={activeHotspot.itemName} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className={`m2-badge ${activeHotspot.matchedSource === 'owned' ? 'sage' : 'wine'}`}>
                    {activeHotspot.matchedSource === 'owned' ? '已有单品 · ¥0' : `淘宝候选 · ${formatFenYuan(activeHotspot.priceFen)}`}
                  </span>
                  <small style={{ fontSize: 10, color: 'var(--m2-muted)' }}>{activeHotspot.label}</small>
                </div>
                <strong style={{ display: 'block', fontSize: 12, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {activeHotspot.itemName}
                </strong>
              </div>
              {activeHotspot.matchedSource === 'taobao' && linkedProduct && (
                <button
                  type="button"
                  className="m2-btn sm soft"
                  onClick={() => onOpenProductGain(linkedProduct)}
                >
                  买它之后
                </button>
              )}
            </div>
          )}

          {/* Mixed Item Strip (¥XXX 淘宝 + ¥0 已有) */}
          <div className="m2-mixed-strip" aria-label="混合复刻单品清单">
            {inspo.mixedReplicaItems.map((entry, idx) => (
              <button
                key={`${item.id}-mix-${idx}`}
                type="button"
                className={`m2-mixed-item${entry.source === 'owned' ? ' owned' : ''}`}
                onClick={() => {
                  if (entry.source === 'taobao') {
                    onOpenProductGain(findProductById(entry.refId));
                  }
                }}
              >
                <GarmentThumb src={entry.imageUrl} alt={entry.label} />
                <div>
                  <strong style={{ display: 'block', fontSize: 11 }}>{entry.label}</strong>
                  <span className="m2-tabular">
                    {entry.source === 'owned' ? '¥0 已有' : `${formatFenYuan(entry.priceFen)} 淘宝`}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {/* Wardrobe Gain Evidence Drawer Trigger */}
          {item.product && (
            <button
              type="button"
              className="m2-gain-trigger"
              onClick={() => onOpenProductGain(item.product!)}
            >
              <div>
                <span>
                  衣橱增益 · 可解锁 +{item.product.wardrobeGain.unlockedOutfitCount} 套可行新穿搭
                </span>
                <small>
                  可与现有 {item.product.wardrobeGain.matchedGarmentCount} 件单品组合 · 点击核验具体组合与「买它之后」
                </small>
              </div>
              <ArrowUpRight size={16} style={{ flexShrink: 0 }} />
            </button>
          )}

          {/* Primary Actions */}
          <div className="m2-btn-row stretch">
            <button
              type="button"
              className="m2-btn primary"
              onClick={() => onReplicateWardrobe(item)}
            >
              <Layers size={13} />
              用我的衣橱复刻
            </button>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => onOpenFittingRoom(linkedProduct)}
            >
              直接试穿
            </button>
            <button
              type="button"
              className="m2-btn ghost"
              onClick={() =>
                onAskLumi(
                  `我很喜欢小红书作者「${inspo.authorName}」的《${inspo.title}》，请结合我已有的 ${inspo.matchedOwnedCount} 件单品帮我做一份低预算复刻方案。`,
                )
              }
            >
              <Sparkles size={13} />
              交给 Lumi
            </button>
          </div>
        </div>
      </article>
    );
  };

  const renderProductCard = (item: DiscoverFeedItem) => {
    const prod = item.product!;
    const isSaved = savedIds.includes(item.id);

    return (
      <article className="m2-product-card" key={item.id}>
        <div className="m2-product-media">
          <button
            type="button"
            style={{ width: '100%', height: '100%', padding: 0 }}
            aria-label={`查看 ${prod.title} 衣橱增益`}
            onClick={() => onOpenProductGain(prod)}
          >
            <GarmentThumb src={prod.imageUrls[0]} alt={prod.title} />
          </button>
          <span
            className={`m2-badge ${prod.wardrobeGain.duplicateWarning ? 'amber' : 'wine'}`}
            style={{ position: 'absolute', left: 8, top: 8 }}
          >
            {prod.wardrobeGain.duplicateWarning
              ? '注意重复款'
              : `+${prod.wardrobeGain.unlockedOutfitCount} 套新穿搭`}
          </span>
          <button
            type="button"
            className={`m2-icon-btn${isSaved ? ' active' : ''}`}
            style={{ position: 'absolute', right: 8, top: 8, width: 30, height: 30, minWidth: 30 }}
            aria-label={isSaved ? '取消收藏商品' : '收藏心愿商品'}
            aria-pressed={isSaved}
            onClick={() => onToggleSaved(item.id)}
          >
            <Heart size={13} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
        </div>

        <div className="m2-product-body">
          <span className="m2-product-title">{prod.title}</span>
          <div className="m2-product-price">
            <strong className="m2-tabular">{formatFenYuan(prod.priceFen)}</strong>
            <small>{prod.shop.isTmall ? '天猫' : '淘宝'} · 未拥有</small>
          </div>
          <button
            type="button"
            className="m2-btn sm soft full"
            onClick={() => onOpenProductGain(prod)}
          >
            衣橱增益 · 买它之后
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="m2-btn sm secondary"
              style={{ flex: 1 }}
              onClick={() => onOpenSizeConsultant(prod)}
            >
              <Ruler size={11} />
              尺码
            </button>
            <button
              type="button"
              className="m2-btn sm primary"
              style={{ flex: 1 }}
              onClick={() => onOpenFittingRoom(prod)}
            >
              试穿
            </button>
          </div>
        </div>
      </article>
    );
  };

  const fusionResults = ranked.items.filter((i) => i.kind === 'fusion_look' && i.inspiration);
  const productResults = ranked.items.filter((i) => i.kind === 'product' && i.product);

  return (
    <div className="m2-surface">
      <header className="m2-masthead">
        <div style={{ minWidth: 0 }}>
          <span className="m2-eyebrow">DISCOVER · 风格灵感与衣橱增益</span>
          <h1 className="m2-title" style={{ fontSize: 22, whiteSpace: 'nowrap' }}>
            发现你的下一套灵感
          </h1>
        </div>
        <span className={`m2-badge ${provenance === 'live' ? 'sage' : ''}`}>
          <Compass size={11} />
          {provenance === 'live' ? 'JustOneAPI 联动' : '六因子演示流'}
        </span>
      </header>

      {/* 5 Sub-tabs matching MUSE 2.0 IA */}
      <div className="m2-rail" role="tablist" aria-label="发现分区">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            className={`m2-pill wine-active${subTab === t.id ? ' active' : ''}`}
            onClick={() => setSubTab(t.id)}
          >
            {t.id === 'seasonal' && <TrendingUp size={12} />}
            {t.id === 'saved' && <Bookmark size={12} />}
            {t.label}
          </button>
        ))}
      </div>

      {/* Interactive Exploration Slider ("今天想探索多远？") */}
      {subTab !== 'saved' && (
        <section className="m2-slider-box" aria-label="今天想探索多远滑块">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <SlidersHorizontal size={14} style={{ color: 'var(--m2-wine)' }} />
              <strong style={{ fontSize: 13 }}>今天想探索多远？</strong>
            </div>
            <span className="m2-badge wine m2-tabular">
              探索度 {Math.round(explorationRatio * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(explorationRatio * 100)}
            aria-label="今天想探索多远"
            className="m2-slider-input"
            onChange={(e) => setExplorationRatio(Number(e.target.value) / 100)}
          />
          <div className="m2-slider-labels">
            <button type="button" onClick={() => setExplorationRatio(0)}>
              熟悉自己的风格
            </button>
            <button type="button" onClick={() => setExplorationRatio(0.5)}>
              平衡 (50%)
            </button>
            <button type="button" onClick={() => setExplorationRatio(1)}>
              尝试全新风格
            </button>
          </div>
          <p className="m2-subtitle" style={{ marginTop: 6, fontSize: 11 }}>
            {explorationLabel}
          </p>
          <div className="m2-weights-grid m2-tabular" aria-label="六因子实时权重">
            <div className="m2-weight-pill">
              <span>风格匹配</span>
              <strong>{Math.round(ranked.weights.styleMatch * 100)}%</strong>
            </div>
            <div className="m2-weight-pill">
              <span>衣橱兼容</span>
              <strong>{Math.round(ranked.weights.wardrobeCompatibility * 100)}%</strong>
            </div>
            <div className="m2-weight-pill">
              <span>季节天气</span>
              <strong>{Math.round(ranked.weights.seasonWeather * 100)}%</strong>
            </div>
            <div className="m2-weight-pill">
              <span>历史偏好</span>
              <strong>{Math.round(ranked.weights.behaviorHistory * 100)}%</strong>
            </div>
            <div className="m2-weight-pill">
              <span>社区热度</span>
              <strong>{Math.round(ranked.weights.communityHeat * 100)}%</strong>
            </div>
            <div className="m2-weight-pill">
              <span>新鲜探索</span>
              <strong>{Math.round(ranked.weights.exploration * 100)}%</strong>
            </div>
          </div>
        </section>
      )}

      {/* Sub-tab secondary filters */}
      {subTab === 'styles' && (
        <div className="m2-rail" aria-label="风格频道筛选" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className={`m2-pill${styleChannelId === 'all' ? ' active' : ''}`}
            onClick={() => setStyleChannelId('all')}
          >
            全部风格
          </button>
          {DISCOVER_STYLE_CHANNELS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={`m2-pill${styleChannelId === ch.id ? ' active' : ''}`}
              onClick={() => setStyleChannelId(ch.id)}
            >
              {ch.label}
            </button>
          ))}
        </div>
      )}

      {subTab === 'shop' && (
        <div className="m2-rail" aria-label="逛商品筛选" style={{ marginBottom: 12 }}>
          {SHOP_FILTER_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={`m2-pill${shopFilter === chip.id ? ' active' : ''}`}
              onClick={() => setShopFilter(chip.id)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {subTab === 'saved' && (
        <div className="m2-rail" aria-label="收藏分类" style={{ marginBottom: 12 }}>
          {SAVED_BUCKETS.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`m2-pill${savedBucket === b.id ? ' active' : ''}`}
              onClick={() => setSavedBucket(b.id)}
            >
              {b.label}
            </button>
          ))}
        </div>
      )}

      {/* Seasonal Trend Callout */}
      {subTab === 'seasonal' && (
        <div className="m2-card featured" style={{ marginBottom: 14 }}>
          <div className="m2-card-head" style={{ marginBottom: 6 }}>
            <div>
              <span className="m2-eyebrow">SEASONAL TREND BRIEF · 当季流行</span>
              <h3>早秋三大趋势：深棕短皮衣 / 轻山系混搭 / 克制新中式</h3>
            </div>
            <button
              type="button"
              className="m2-btn sm wine"
              onClick={() => onAskLumi('做一份城市山系穿搭（Urban Outdoor）深度研究报告，告诉我怎么用现有衣橱切入')}
            >
              深度研究
            </button>
          </div>
          <p className="m2-subtitle" style={{ marginTop: 0 }}>
            基于社区高互动穿搭笔记与你衣橱 12 件单品交叉计算，优先展示“复用已有 ≥2 件”的高性价比切入点。
          </p>
        </div>
      )}

      {/* Main Content Results */}
      {subTab === 'shop' ? (
        <div className="m2-product-grid">{ranked.items.filter((i) => i.product).map(renderProductCard)}</div>
      ) : (
        <>
          {fusionResults.map((item, index) => renderFusionCard(item, index))}
          {productResults.length > 0 && (
            <>
              <div className="m2-section-bar">
                <h2>高衣橱增益单品推荐</h2>
                <button type="button" onClick={() => setSubTab('shop')}>
                  逛全部商品 <ArrowUpRight size={13} />
                </button>
              </div>
              <div className="m2-product-grid">
                {productResults.slice(0, subTab === 'saved' ? 8 : 4).map(renderProductCard)}
              </div>
            </>
          )}
        </>
      )}

      {ranked.items.length === 0 && (
        <div className="m2-card paper" style={{ textAlign: 'center', padding: 28 }}>
          <AlertCircle size={24} style={{ color: 'var(--m2-muted)', margin: '0 auto 8px' }} />
          <strong style={{ display: 'block', fontSize: 14 }}>当前筛选下暂无内容</strong>
          <p className="m2-subtitle">试试调大探索滑块，或切换回「为你推荐」查看全部灵感与商品。</p>
          <div className="m2-btn-row" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => {
                setSubTab('for_you');
                setStyleChannelId('all');
                setShopFilter('all');
                setSavedBucket('all');
              }}
            >
              重置筛选
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
