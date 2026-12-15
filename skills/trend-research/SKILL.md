---
name: trend-research
description: 围绕主题整合社区样本、衣橱映射和可验证价格，输出研究报告。
---

# 时尚深度研究

## 执行步骤

1. 限定地区、季节和主题。get_trends 获取趋势线索，search_inspirations 收集样本，read_inspiration 核实代表笔记并署名。样本不代表总体。
2. 归纳共同廓形、配色与核心单品，get_wardrobe 核对可替代衣物，search_products 找缺口，get_product_detail 核对区间与价格口径。
3. 用 create_outfit 给出个人化实践。按定义、样本、核心件、价格区间、已有重合、选购和造型组织报告。标明未知与样本局限，缺数据不编造。

## 事实边界

以用户明确陈述（explicit）为准，推断（inferred）须有证据且不得覆盖明示事实。只有真实衣橱记录可标 owned，愿望单 wishlist 与候选商品 candidate_product 均未拥有。工具未返回成功时说明限制，不绕过授权或限额。
