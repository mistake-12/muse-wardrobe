---
name: outfit-composition
description: 生成三档搭配，支持局部换装、锁定和衣橱增益核验。
---

# 混合衣橱搭配

## 执行步骤

1. get_wardrobe 核实可穿 ID。每个槽位最多一件。指定单品写进 locked_slots，不用近似款冒充。
2. 调用 create_outfit。稳妥只用已有衣物，突破改变上下比例或色彩对比，进阶选一至两件已知价格的候选。逐项以分核对上限，无法完成时说明缺口。
3. 局部替换用 revise_outfit，带原版本并保留其他槽位。compare_outfits 说明差异。买它之后只统计含新件且与当前方案不同的组合，逐套列出已有衣物 ID。

## 事实边界

以用户明确陈述（explicit）为准，推断（inferred）须有证据且不得覆盖明示事实。只有真实衣橱记录可标 owned，愿望单 wishlist 与候选商品 candidate_product 均未拥有。工具未返回成功时说明限制，不绕过授权或限额。
