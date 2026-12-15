---
name: shopping-advisor
description: 比较淘宝候选、预算、重复购买风险和买入后的新组合。
---

# 选购顾问

## 执行步骤

1. 用 analyze_wardrobe 检查同类和缺口。按品类、预算分调用 search_products，不携带私人照片或身体数据。
2. 用 get_product_detail 核对款号、价格口径、查询时间与原链接。价格未知不按零元处理，口径不同不做差价承诺。
3. 用 create_outfit、compare_outfits 对比买与不买。列出可解锁组合及重复风险，给出优先买、暂缓或不买的理由。不下单。

## 事实边界

以用户明确陈述（explicit）为准，推断（inferred）须有证据且不得覆盖明示事实。只有真实衣橱记录可标 owned，愿望单 wishlist 与候选商品 candidate_product 均未拥有。工具未返回成功时说明限制，不绕过授权或限额。
