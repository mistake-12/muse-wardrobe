// Map immutable catalog records to src/features/dynamic-cards/types.ts. The raw body and image
// lists stay server-side. Preview rights are supplied per authorized note, never inferred from URLs.
export function cardEntity(card, entityId, canPreview = () => false) {
  if (card.kind === 'ProductCard') {
    const cross = card.budgetStatus === 'range_exceeds_budget';
    return {
      kind: card.kind,
      entityId,
      title: card.title,
      platform: 'taobao',
      itemId: card.itemId,
      skuId: card.skuId,
      productTitle: card.title,
      imageUrl: card.images[0] ?? null,
      priceMinor: card.priceMinor,
      priceShow: card.priceShow,
      currency: 'CNY',
      priceBasis: cross
        ? 'range_cross_budget'
        : card.priceBasis === 'page'
          ? 'page'
          : 'unknown',
      inBudgetRange:
        !card.budgetStatus || card.budgetStatus === 'unknown_price'
          ? null
          : card.budgetStatus === 'strict_match',
      shopName: card.shop,
      realSalesText: card.realSales,
      p4pLabel: card.promotion ? '推广' : null,
      isSponsored: card.promotion === true,
      fetchedAt: card.fetchedAt,
      expiresAt: card.expiresAt,
      sourceRef: card.sourceRef,
      provider: 'justoneapi',
      adapterVersion: 'taobao-search-v2',
      matchedOwnedGarments: [],
      owned: false,
    };
  }
  if (card.kind === 'ReportCard') {
    const s = card.sampleSummary;
    return {
      kind: card.kind,
      entityId,
      title: '穿搭样本观察',
      reportKind: 'trend_research',
      timeWindowLabel: card.timeWindow,
      sampleSize: s.dedupNotesCount,
      deduplicatedAuthorCount: s.uniqueAuthorCount,
      coverageLabel: '小红书检索样本',
      metricDenominator: '独立作者 ' + s.uniqueAuthorCount + ' 位',
      keyConclusions: card.keyFindings.map(
        (x) => x.term + ' ' + x.count + '/' + x.denominator,
      ),
      representativeLooks: [],
      evidenceSummary: [
        {
          label: '合作笔记',
          value: s.sponsoredCount + '/' + s.dedupNotesCount,
          sourceNote: '小红书返回标识',
        },
        {
          label: '推广商品',
          value: s.promotedCount + '/' + s.uniqueProductCount,
          sourceNote: '淘宝返回标识',
        },
        {
          label: '页面价格区间',
          value:
            card.priceBand === 'unavailable'
              ? '暂无可比价'
              : card.priceBand.minMinor / 100 +
                '–' +
                card.priceBand.maxMinor / 100 +
                ' 元',
          sourceNote: '淘宝同口径样本 ' + card.denominators.price + ' 件',
        },
      ],
      limitations: card.limitationsAndBias,
      nextStepLabel: card.nextStep.variable + ' · ' + card.nextStep.action,
      sourceRefs: card.sourceRefs,
    };
  }
  const { styleElements: e, scope } = card;
  const preview = card.cover && canPreview(card) === true;
  const time = card.publishedAt;
  const date =
    time == null
      ? null
      : new Date(
          /^\d+$/.test(time)
            ? Number(time) * (Number(time) < 1e11 ? 1000 : 1)
            : time,
        );
  return {
    kind: 'InspirationCard',
    entityId,
    title: card.title || '穿搭参考',
    platform: 'xiaohongshu',
    noteId: card.noteRef,
    noteType: card.video ? 'VIDEO_NOTE' : 'NORMAL_NOTE',
    authorRef: {
      userId: card.authorRef ?? '',
      nickname: card.author || '作者未提供',
    },
    noteTitle: card.title,
    summary: Object.values(e).flat().join(' · ') || '请查看原文',
    coverImageUrl: preview ? card.cover : null,
    imageRights: preview
      ? 'authorized_preview'
      : card.refreshRequiresConsent
        ? 'broken_or_expired'
        : 'link_only_no_repost',
    postedAt:
      date && Number.isFinite(date.getTime()) ? date.toISOString() : null,
    retrievedAt: card.fetchedAt,
    expiresAt: card.expiresAt,
    timeFilterWindow:
      scope.timeWindow === 'unspecified' ? 'ALL' : scope.timeWindow,
    sortBasis: scope.sortType ?? 'general',
    metrics: {
      likedCountText: card.interactions.likes,
      collectedCountText: card.interactions.collections,
      sampleScopeNote: scope.coverage,
    },
    analysisBasis: card.analysisBasis,
    extractedElements: {
      palette: e.palette,
      silhouette: e.silhouette.join('、'),
      layering: e.layering.join('、'),
      occasion: e.occasion.join('、'),
    },
    untrustedContentIsolated: true,
    sourceRef: card.sourceRef,
    sponsored: card.sponsored,
    riskNotice: card.sponsored ? '合作笔记' : undefined,
  };
}
