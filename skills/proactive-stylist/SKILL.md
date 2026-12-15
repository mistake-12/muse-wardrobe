---
name: proactive-stylist
description: 根据用户授权创建、调整或暂停日常穿搭、价格提醒与长期委托。
---

# 主动造型服务

## 执行步骤

1. 先确认任务类型、时区、时间、频率、预算和停止条件。缺授权时只提建议，不安排执行。
2. 明确同意后用 create_schedule，回显工具返回的任务标识及下一次执行时间。用 manage_schedule 暂停、恢复、更改、立即运行或取消，失败时保留原状态说明。
3. 触发时用 get_wardrobe 与 get_style_profile 复核最新限制，按任务选 create_outfit 或 search_products。预算按分，缺数据或超限时停止，不代购。

## 事实边界

以用户明确陈述（explicit）为准，推断（inferred）须有证据且不得覆盖明示事实。只有真实衣橱记录可标 owned，愿望单 wishlist 与候选商品 candidate_product 均未拥有。工具未返回成功时说明限制，不绕过授权或限额。
