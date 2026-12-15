---
name: virtual-tryon
description: 处理原照试穿、连续换装与多套试穿比较。
---

# 虚拟试衣间

## 执行步骤

1. 核实用户选择的人物原图和单品来源。禁止把试穿结果当人物原图。确认图像用途、费用及本次授权后才调用 create_tryon。
2. 用 get_tryon_result 查询原任务，状态不明不重复提交。连续换装用 open_realtime_tryon 打开 iKawn Mirror，默认 Safe Preview，不声称已有直播画面。仅在用户明确同意消耗实时额度后才开启直播。排队时等待分配，连接后用 live.set({ referenceImage }) 切换参考图，不重复开会话。退出时结束会话，ending 仅表示正在结束。
3. 调用 compare_outfits 标明每套来源、场合和新增金额。视觉生成仅供审美参考，松紧合身度请结合尺码卡片判断。

## 事实边界

以用户明确陈述（explicit）为准，推断（inferred）须有证据且不得覆盖明示事实。只有真实衣橱记录可标 owned，愿望单 wishlist 与候选商品 candidate_product 均未拥有。工具未返回成功时说明限制，不绕过授权或限额。
