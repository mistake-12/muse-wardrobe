import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  Layers,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  type DiscoverFeedItem,
  type DiscoverSubTab,
  type MuseGarment,
  type MuseProduct,
} from '../types/muse2.ts';
import {
  DISCOVER_STYLE_CHANNELS,
  SHOP_FILTER_CHIPS,
  rankDiscoverFeed,
  type DataProvenance,
} from './muse2Fixtures.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import { MuseSheet } from './MuseSheet.tsx';

const SUB_TABS: ReadonlyArray<{ id: DiscoverSubTab; label: string }> = [
  { id: 'for_you', label: '推荐' },
  { id: 'seasonal', label: '本季' },
  { id: 'styles', label: '风格' },
  { id: 'shop', label: '单品' },
  { id: 'saved', label: '收藏' },
];

const SAVED_BUCKETS = [
  { id: 'all', label: '全部' },
  { id: 'inspiration', label: '穿搭' },
  { id: 'wishlist_product', label: '单品' },
] as const;

export interface DiscoverHubProps {
  feedItems: DiscoverFeedItem[];
  garments?: MuseGarment[];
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
  garments = [],
  products,
  savedIds,
  onToggleSaved,
  onOpenProductGain,
  onOpenFittingRoom,
  onAskLumi,
  onReplicateWardrobe,
}: DiscoverHubProps) {
  const [subTab, setSubTab] = useState<DiscoverSubTab>('for_you');
  const [explorationRatio, setExplorationRatio] = useState(0.5);
  const [styleChannelId, setStyleChannelId] = useState<string>('all');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [savedBucket, setSavedBucket] = useState<'all' | 'inspiration' | 'wishlist_product' | 'to_try_outfit'>('all');
  const [activePost, setActivePost] = useState<DiscoverFeedItem | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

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

  const openPostDetail = (item: DiscoverFeedItem) => {
    setActivePhotoIndex(0);
    setActivePost(item);
  };

  const resolveReplicaImage = (entry: { refId: string; label: string; source: string; imageUrl?: string }) => {
    if (entry.imageUrl) return entry.imageUrl;
    const cleanLabel = entry.label.replace(/^体验\s*·\s*/, '');
    if (entry.source === 'owned') {
      const g = garments.find(
        (x) => x.id === entry.refId || x.name === entry.label || x.name === cleanLabel,
      );
      if (g?.imageUrl) return g.imageUrl;
    }
    const p = products.find((x) => x.id === entry.refId || x.externalId === entry.refId);
    return p?.imageUrls[0] || '';
  };

  const renderCommunityCard = (item: DiscoverFeedItem) => {
    const inspo = item.inspiration!;
    const isSaved = savedIds.includes(item.id);
    const photoCount = inspo.images?.length || (inspo.coverUrl ? 1 : 0);

    return (
      <article className="m2-fusion-card" key={item.id} aria-label={inspo.title}>
        <div
          className="m2-hotspot-stage"
          role="button"
          tabIndex={0}
          aria-label={`查看社区穿搭详情：${inspo.title}`}
          onClick={() => openPostDetail(item)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openPostDetail(item);
            }
          }}
          style={{ cursor: 'pointer' }}
        >
          <img
            src={inspo.coverUrl || '/images/editorial.jpg'}
            alt={inspo.title}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
          <div className="m2-hotspot-overlay-top" style={{ justifyContent: 'flex-end' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {photoCount > 1 && (
                <span
                  className="m2-badge"
                  style={{ background: 'rgba(24,22,24,0.62)', color: '#fff', borderColor: 'transparent' }}
                >
                  {photoCount} 图
                </span>
              )}
              <button
                type="button"
                className={`m2-icon-btn${isSaved ? ' active' : ''}`}
                style={{ width: 32, height: 32, minWidth: 32 }}
                aria-label={isSaved ? '取消收藏' : '收藏穿搭'}
                aria-pressed={isSaved}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSaved(item.id);
                }}
              >
                <Heart size={14} fill={isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          <div className="m2-hotspot-overlay-bottom">
            <h3>{inspo.title}</h3>
          </div>
        </div>

        <div className="m2-fusion-body">
          {inspo.matchedOwnedCount > 0 && (
            <div className="m2-alert-bar sage" style={{ marginTop: 0, marginBottom: 10 }}>
              <Shirt size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                你衣橱里已有 <strong>{inspo.matchedOwnedCount} 件</strong> 相似单品可直接复刻
              </span>
            </div>
          )}

          <div className="m2-btn-row stretch" style={{ marginTop: 0 }}>
            <button
              type="button"
              className="m2-btn wine"
              onClick={() => onReplicateWardrobe(item)}
            >
              <Layers size={13} />
              用衣橱复刻
            </button>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => openPostDetail(item)}
            >
              看详情
            </button>
          </div>
        </div>
      </article>
    );
  };

  /** Minimalist clothing-first card: large unobstructed photo + concise name + fit cue, zero price/button clutter */
  const renderProductCard = (item: DiscoverFeedItem) => {
    const prod = item.product!;
    const isSaved = savedIds.includes(item.id);
    const matchCount = prod.wardrobeGain.matchedGarmentCount;

    return (
      <article className="m2-product-card" key={item.id} style={{ cursor: 'pointer' }}>
        <div
          className="m2-product-media"
          style={{ aspectRatio: '4 / 5', background: 'var(--m2-stone)' }}
        >
          <button
            type="button"
            style={{ width: '100%', height: '100%', padding: 0 }}
            aria-label={`查看 ${prod.title}`}
            onClick={() => onOpenProductGain(prod)}
          >
            <GarmentThumb src={prod.imageUrls[0]} alt={prod.title} cover />
          </button>
          <button
            type="button"
            className={`m2-icon-btn${isSaved ? ' active' : ''}`}
            style={{
              position: 'absolute',
              right: 8,
              top: 8,
              width: 30,
              height: 30,
              minWidth: 30,
              background: 'rgba(255,255,255,0.9)',
            }}
            aria-label={isSaved ? '取消收藏' : '收藏单品'}
            aria-pressed={isSaved}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSaved(item.id);
            }}
          >
            <Heart size={13} fill={isSaved ? 'currentColor' : 'none'} />
          </button>
        </div>

        <button
          type="button"
          className="m2-product-body"
          style={{ textAlign: 'left', width: '100%', padding: '10px 11px 12px', gap: 4 }}
          onClick={() => onOpenProductGain(prod)}
        >
          <span className="m2-product-title" style={{ fontSize: 13, lineHeight: 1.35 }}>
            {prod.title}
          </span>
          <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>
            {matchCount > 0 ? `可与你衣橱 ${matchCount} 件搭配` : '适合日常与通勤风格'}
          </small>
        </button>
      </article>
    );
  };

  const fusionResults = ranked.items.filter((i) => i.kind === 'fusion_look' && i.inspiration);
  const productResults = ranked.items.filter((i) => i.kind === 'product' && i.product);

  const detailInspo = activePost?.inspiration ?? null;
  const detailImages = detailInspo
    ? (detailInspo.images && detailInspo.images.length > 0
        ? detailInspo.images
        : detailInspo.coverUrl
          ? [detailInspo.coverUrl]
          : [])
    : [];
  const currentDetailImg = detailImages[activePhotoIndex] || detailImages[0] || '/images/editorial.jpg';

  return (
    <div className="m2-surface">
      <header className="m2-masthead">
        <div style={{ minWidth: 0 }}>
          <h1 className="m2-title" style={{ fontSize: 23, margin: 0 }}>
            穿搭社区
          </h1>
          <p className="m2-subtitle" style={{ marginTop: 2 }}>
            精选真实穿搭与合身单品灵感
          </p>
        </div>
      </header>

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

      {/* Compact, consumer-friendly exploration slider (no algorithm debug weights) */}
      {subTab !== 'saved' && subTab !== 'shop' && (
        <section className="m2-slider-box" aria-label="风格探索滑块" style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <SlidersHorizontal size={13} style={{ color: 'var(--m2-wine)' }} />
              <strong style={{ fontSize: 12 }}>今天想看点什么风格？</strong>
            </div>
            <span style={{ fontSize: 11, color: 'var(--m2-wine)', fontWeight: 600 }}>
              {explorationRatio <= 0.25 ? '熟悉风格' : explorationRatio >= 0.75 ? '大胆尝试' : '平衡推荐'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(explorationRatio * 100)}
            aria-label="风格探索偏好"
            className="m2-slider-input"
            onChange={(e) => setExplorationRatio(Number(e.target.value) / 100)}
          />
          <div className="m2-slider-labels">
            <button type="button" onClick={() => setExplorationRatio(0)}>
              贴合现有风格
            </button>
            <button type="button" onClick={() => setExplorationRatio(0.5)}>
              平衡
            </button>
            <button type="button" onClick={() => setExplorationRatio(1)}>
              新鲜灵感
            </button>
          </div>
        </section>
      )}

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
        <div className="m2-rail" aria-label="单品筛选" style={{ marginBottom: 12 }}>
          {SHOP_FILTER_CHIPS.filter((c) => c.id !== 'budget').map((chip) => (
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

      {subTab === 'seasonal' && (
        <div className="m2-card featured" style={{ marginBottom: 14 }}>
          <div className="m2-card-head" style={{ marginBottom: 6 }}>
            <div>
              <h3>本季热门：利落毛呢外套 · 暖色针织叠穿 · 垂感西裤</h3>
            </div>
            <button
              type="button"
              className="m2-btn sm wine"
              onClick={() => onAskLumi('结合我的衣橱，推荐本季最适合我的三套叠穿灵感')}
            >
              问 Lumi
            </button>
          </div>
          <p className="m2-subtitle" style={{ marginTop: 0 }}>
            优先挑选能直接和你衣橱现有衣物混搭的本季造型。
          </p>
        </div>
      )}

      {subTab === 'shop' ? (
        <div className="m2-product-grid">
          {products.filter((p) => ['830948926355', '1080652879579'].includes(p.externalId)).map((p) => <article className="m2-product-card" key={'size-sample-' + p.id}>
            <button type="button" onClick={() => onOpenProductGain(p)} style={{ border: 0, padding: 0, background: 'transparent', width: '100%', textAlign: 'left', cursor: 'pointer' }}>
              <img src={p.imageUrls[0]} alt={p.title} style={{ width: '100%', aspectRatio: '4/5', objectFit: 'contain' }} />
              <strong style={{ display: 'block', padding: '12px' }}>{p.title}</strong>
            </button>
            <p className="m2-subtitle" style={{ padding: '0 12px' }}>打开尺码顾问自动获取商家尺码表</p>
            <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block', padding: '12px' }}>前往天猫商品页 ↗</a>
          </article>)}
          {ranked.items.filter((i) => i.product && !['830948926355', '1080652879579'].includes(i.product.externalId)).map(renderProductCard)}
        </div>
      ) : (
        <>
          {fusionResults.map((item) => renderCommunityCard(item))}
          {productResults.length > 0 && (
            <>
              <div className="m2-section-bar">
                <h2>适合你衣橱的单品</h2>
                <button type="button" onClick={() => setSubTab('shop')}>
                  查看全部 <ArrowUpRight size={13} />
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
          <strong style={{ display: 'block', fontSize: 14 }}>
            {subTab === 'saved' ? '还没有收藏内容' : '当前筛选下暂无内容'}
          </strong>
          <p className="m2-subtitle">
            {subTab === 'saved'
              ? '浏览社区穿搭或单品时点击爱心，就能保存在这里随时查看。'
              : '切换其他风格或返回推荐查看更多穿搭。'}
          </p>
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
              去逛推荐
            </button>
          </div>
        </div>
      )}

      {/* Native In-App Community Post Detail Sheet (multi-photo + full text + wardrobe match) */}
      <MuseSheet
        open={Boolean(activePost && detailInspo)}
        onClose={() => setActivePost(null)}
        title={detailInspo?.authorName || '社区穿搭'}
        subtitle={detailInspo?.metricsRangeLabel || 'MUSE 穿搭社区'}
      >
        {activePost && detailInspo && (
          <div style={{ display: 'grid', gap: 14 }}>
            {/* Multi-photo Viewer */}
            <div
              style={{
                position: 'relative',
                borderRadius: 16,
                overflow: 'hidden',
                background: 'var(--m2-stone)',
                aspectRatio: '3 / 4',
              }}
            >
              <img
                src={currentDetailImg}
                alt={detailInspo.title}
                referrerPolicy="no-referrer"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
              {detailImages.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="上一张"
                    onClick={() =>
                      setActivePhotoIndex((prev) => (prev - 1 + detailImages.length) % detailImages.length)
                    }
                    className="m2-icon-btn"
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 32,
                      height: 32,
                      minWidth: 32,
                      background: 'rgba(255,255,255,0.88)',
                    }}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="下一张"
                    onClick={() => setActivePhotoIndex((prev) => (prev + 1) % detailImages.length)}
                    className="m2-icon-btn"
                    style={{
                      position: 'absolute',
                      right: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 32,
                      height: 32,
                      minWidth: 32,
                      background: 'rgba(255,255,255,0.88)',
                    }}
                  >
                    <ChevronRight size={16} />
                  </button>
                  <span
                    className="m2-badge"
                    style={{
                      position: 'absolute',
                      right: 10,
                      bottom: 10,
                      background: 'rgba(24,22,24,0.68)',
                      color: '#fff',
                      borderColor: 'transparent',
                    }}
                  >
                    {activePhotoIndex + 1} / {detailImages.length}
                  </span>
                </>
              )}
            </div>

            {detailImages.length > 1 && (
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
                {detailImages.map((imgUrl, idx) => (
                  <button
                    key={imgUrl + idx}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    style={{
                      flex: 'none',
                      width: 54,
                      height: 68,
                      borderRadius: 10,
                      overflow: 'hidden',
                      padding: 0,
                      border: idx === activePhotoIndex ? '2px solid var(--m2-wine)' : '1px solid var(--m2-line)',
                      background: 'var(--m2-stone)',
                    }}
                  >
                    <img
                      src={imgUrl}
                      alt={`图 ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </button>
                ))}
              </div>
            )}

            {/* Full Post Title & Text */}
            <div>
              <h2 style={{ fontSize: 18, lineHeight: 1.4, margin: '0 0 8px', color: 'var(--m2-ink)' }}>
                {detailInspo.title}
              </h2>
              <p
                style={{
                  fontSize: 14,
                  lineHeight: 1.75,
                  color: 'var(--m2-ink-soft)',
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {detailInspo.summary}
              </p>
              {detailInspo.styleTags.filter((tag) => !/^[a-z0-9_-]+$/i.test(tag)).length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                  {detailInspo.styleTags
                    .filter((tag) => !/^[a-z0-9_-]+$/i.test(tag))
                    .map((tag) => (
                      <span key={tag} className="m2-badge">
                        #{tag}
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* Matched Wardrobe & Recommended Items (fixed thumbnail size, real images only) */}
            {(() => {
              const resolvedItems = detailInspo.mixedReplicaItems
                .map((entry) => ({ ...entry, resolvedImg: resolveReplicaImage(entry) }))
                .filter((entry) => Boolean(entry.resolvedImg));
              if (resolvedItems.length === 0) return null;
              return (
                <div className="m2-card paper" style={{ marginBottom: 0 }}>
                  <strong style={{ display: 'block', fontSize: 13, marginBottom: 10 }}>
                    可复刻单品参考
                  </strong>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {resolvedItems.slice(0, 4).map((entry, idx) => (
                      <div
                        key={`${activePost.id}-detail-item-${idx}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 12,
                          background: '#ffffff',
                          border: '1px solid #eceae6',
                        }}
                      >
                        <div
                          style={{
                            width: 50,
                            height: 50,
                            borderRadius: 10,
                            overflow: 'hidden',
                            background: '#f5f3ef',
                            flexShrink: 0,
                          }}
                        >
                          <img
                            src={entry.resolvedImg}
                            alt={entry.label}
                            referrerPolicy="no-referrer"
                            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                          />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <strong
                            style={{
                              display: 'block',
                              fontSize: 13,
                              color: '#1f1e20',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {entry.label.replace(/^体验\s*·\s*/, '')}
                          </strong>
                          <small
                            style={{
                              display: 'block',
                              marginTop: 2,
                              fontSize: 11,
                              color: entry.source === 'owned' ? 'var(--m2-sage)' : 'var(--m2-wine)',
                            }}
                          >
                            {entry.source === 'owned' ? '衣橱已有同类型单品' : '相似单品灵感'}
                          </small>
                        </div>
                        {entry.source === 'taobao' && (
                          <button
                            type="button"
                            className="m2-btn sm secondary"
                            style={{ flexShrink: 0 }}
                            onClick={() => {
                              const prod = findProductById(entry.refId);
                              setActivePost(null);
                              onOpenProductGain(prod);
                            }}
                          >
                            查看
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="m2-btn-row stretch" style={{ paddingTop: 4 }}>
              <button
                type="button"
                className="m2-btn wine"
                onClick={() => {
                  const target = activePost;
                  setActivePost(null);
                  onReplicateWardrobe(target);
                }}
              >
                <Layers size={14} />
                用我的衣橱复刻
              </button>
              <button
                type="button"
                className="m2-btn soft"
                onClick={() => {
                  const prod = activePost.product || products[0];
                  setActivePost(null);
                  onOpenFittingRoom(prod);
                }}
              >
                <Sparkles size={14} />
                去试穿看看
              </button>
            </div>
          </div>
        )}
      </MuseSheet>
    </div>
  );
}
