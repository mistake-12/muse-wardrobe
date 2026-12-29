import { randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  one,
  all,
  transaction,
  claimTask,
  fenced,
  renewLease,
  emitEvent,
  digest,
} from "../../packages/db/index.mjs";
import {
  AppError,
  publicTask,
  CATEGORIES,
  garmentRepository,
  validAsset,
  TERMINAL,
  fail,
  isGarmentWearable,
  requireUUID,
} from "../../packages/domain/index.mjs";
import {
  executeReadOnlyTool,
  pendingCustomCalls,
} from "../../server/reference/muse-tools.mjs";
import { collectPages } from "../../packages/qoder/client.mjs";
import { ensureForwardIdentity, bindForwardStore } from "../../packages/qoder/forward-bindings.mjs";
import { forwardDreamStep } from "../../packages/qoder/forward-dream.mjs";
import { manualForwardRun } from "./forward-schedule.mjs";
import { publicAgentEvent } from "../../packages/qoder/public-events.mjs";
import { PROMPT_VERSION } from "../../packages/seedream/index.mjs";
import { runInspirationTask } from "../../packages/inspiration/service.mjs";
import {
  inspirationToolNames,
  prepareInspirationTool,
} from "../../packages/inspiration/tools.mjs";
import { productInput } from "../../packages/products/domain.mjs";
import { garmentSignals } from "../../packages/products/garment-signals.mjs";
import { runDeepResearchWorkflow } from "../../packages/qoder/lumi-engine.mjs";
import { runDreamConsolidation } from "../../packages/qoder/memory-v2.mjs";
import {
  buildLumiReplyEnvelope,
  buildReportCard,
  buildTaskCard,
} from "../../packages/qoder/cards.mjs";
import {
  planTravelPacking,
  diagnoseWardrobe,
  runDailyOutfitBriefing,
  runWeeklyPersonalBuyer,
  evaluateDelegationWatch,
} from "../../packages/scheduler/index.mjs";
import {
  MUSE2_TOOL_NAMES,
  executeMuse2Tool,
  wardrobeFor,
  styleFor,
  feedbackFor,
  sizeResult,
  scheduleConfig,
  nextRun,
} from "./muse2-tools-executor.mjs";

import { withSearchBudget } from "../../packages/justoneapi/service.mjs";
const museTasks = new Set([
  "deep_research",
  "travel_packing",
  "dream_review",
  "wardrobe_diagnosis",
  "size_recommendation",
  "proactive_daily",
  "proactive_buyer",
  "long_term_delegation",
  "garment_extract",
]);
function isMuseTool(call, config) {
  return (
    MUSE2_TOOL_NAMES.has(call.name) &&
    (Boolean(config?.justOneApiEnabled) ||
      !inspirationToolNames.has(call.name) ||
      (call.name === "search_products" &&
        ["category", "min_price_fen", "max_price_fen"].some((k) =>
          Object.hasOwn(call.input ?? {}, k),
        )))
  );
}

// Scheduler blocks supply action IDs only, and the size engine uses typed refs.
// Normalize both at the public envelope boundary.
function taskReply(taskId, blocks, state) {
  const labels = {
    ask_lumi: "问 Lumi",
    select_calendar_day: "选择日期",
    try_on: "试穿",
    wear_outfit: "记录穿着",
    open_product: "查看商品",
    check_size: "查看尺码",
    edit_schedule: "编辑计划",
    toggle_schedule: "暂停或恢复",
    open_diagnosis_plan: "查看改造计划",
  };
  const ref = (value) =>
    typeof value === "string" ? value : (value?.id ?? null);
  const normalized = blocks.map((block) =>
    block.kind === "text"
      ? block
      : {
          ...block,
          rev: Math.max(1, block.rev ?? 1),
          entity_ref: ref(block.entity_ref),
          evidence_refs: (block.evidence_refs ?? []).map(ref).filter(Boolean),
          actions: (block.actions ?? []).map((a) => ({
            ...a,
            label: a.label ?? labels[a.id] ?? a.id,
          })),
        },
  );
  return {
    kind: "lumi_reply",
    ...buildLumiReplyEnvelope({ turnId: taskId, blocks: normalized, state }),
  };
}

export async function dreamMessages(db, owner, scope) {
  return all(db, `WITH history AS (
    SELECT id, owner_id, created_at, input_snapshot
    FROM tasks WHERE owner_id=$1 AND status='succeeded'
      AND type IN ('styling','ai_recommend','lumi_chat')
      AND input_snapshot->>'consent_to_memory' IS DISTINCT FROM 'false'
      AND input_snapshot->>'scope' IS DISTINCT FROM 'session_only'
      AND NOT EXISTS (
        SELECT 1 FROM agent_sessions a JOIN forward_dreams d
          ON d.owner_id=a.owner_id AND d.status='promoted' AND d.session_ids ? a.qoder_session_id
        WHERE a.task_id=tasks.id AND a.owner_id=tasks.owner_id
      )
      AND ($2::boolean=false OR updated_at >= now()-interval '7 days')
    )
    SELECT id, text, created_at FROM (
      SELECT id, coalesce(input_snapshot->>'message',input_snapshot->>'prompt',input_snapshot->>'text') AS text, created_at FROM history
      UNION ALL
      SELECT p.id,p.input->>'message',p.created_at FROM provider_operations p
      JOIN history h ON h.id=p.task_id AND h.owner_id=p.owner_id
      WHERE p.kind='message' AND p.state='done' AND p.operation_key NOT LIKE '%:initial'
    ) turns WHERE btrim(text)<>'' ORDER BY created_at,id`,
    [owner, scope === 'incremental_weekly']);
}

async function dreamReview(db, task, wardrobe) {
  const owner = task.owner_id;
  // Serialize initial creation as well as later revision increments.
  await db.query(
    "INSERT INTO style_profiles(owner_id,id) VALUES($1,$2) ON CONFLICT(owner_id) DO NOTHING",
    [owner, randomUUID()],
  );
  await db.query("SELECT id FROM style_profiles WHERE owner_id=$1 FOR UPDATE", [
    owner,
  ]);
  const existingProfile = await styleFor(db, owner, task.id);
  const recentConvRows = await dreamMessages(db, owner, task.input_snapshot.scope);
  const profile = runDreamConsolidation({
    ownerId: owner,
    existingProfile,
    wardrobe,
    conversations: recentConvRows.map(row => ({
      ...row,
      text: row.text.startsWith('此前搭配对话（') ? row.text.split('\n\n本次请求：').at(-1) : row.text,
      created_at: new Date(row.created_at).toISOString(),
    })),
    wearFeedback: await feedbackFor(db, owner),
  });
  const json = JSON.stringify;
  await db.query(
    `UPDATE style_profiles SET revision=$2,style_dna=$3,representative_palette=$4,
    signature_garments=$5,common_formulas=$6,last_dream_at=$7,updated_at=now() WHERE owner_id=$1`,
    [
      owner,
      profile.revision,
      json(profile.style_dna),
      json(profile.representative_palette),
      json(profile.signature_garments),
      json(profile.common_formulas),
      profile.last_dream_at,
    ],
  );
  // New domain evidence has semantic IDs. Map them to stable owner-local UUIDs.
  const prior = new Map(existingProfile.memories.map((e) => [e.id, e]));
  const memories = new Map(prior);
  for (const entry of profile.memories) {
    if (prior.has(entry.id)) continue;
    const hash = digest([owner, entry.id]);
    const id = [
      hash.slice(0, 8),
      hash.slice(8, 12),
      "5" + hash.slice(13, 16),
      "a" + hash.slice(17, 20),
      hash.slice(20, 32),
    ].join("-");
    const old = prior.get(id);
    if (old && (old.kind === "explicit" || old.status === "revoked")) continue;
    const saved = await one(
      db,
      `INSERT INTO memory_entries(owner_id,id,layer,kind,scope,status,statement,evidence_refs,confidence,observed_at,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT(id) DO UPDATE SET statement=EXCLUDED.statement,evidence_refs=EXCLUDED.evidence_refs,
      confidence=EXCLUDED.confidence,observed_at=EXCLUDED.observed_at,expires_at=EXCLUDED.expires_at,updated_at=now()
      WHERE memory_entries.owner_id=$1 AND memory_entries.kind='inferred' AND memory_entries.status<>'revoked' RETURNING id`,
      [
        owner,
        id,
        entry.layer,
        entry.kind,
        entry.scope,
        entry.status,
        entry.statement,
        json(entry.evidence_refs),
        entry.confidence,
        entry.observed_at,
        entry.expires_at,
      ],
    );
    if (saved) memories.set(id, { ...entry, id });
  }
  profile.memories = [...memories.values()].filter(
    (e) =>
      e.scope !== "session_only" &&
      ["active", "pending_confirmation"].includes(e.status),
  );
  const result = {
    reviewed_messages: recentConvRows.length,
    style_profile: profile,
    blocks: [
      buildReportCard({ title: "风格复盘", report_kind: "dream", profile }),
    ],
  };
  const values = [owner, task.id, result];
  const updated = await db.query(
    "UPDATE dream_reviews SET status='succeeded',result=$3,updated_at=now() WHERE owner_id=$1 AND task_id=$2",
    values,
  );
  if (!updated.rowCount)
    await db.query(
      `INSERT INTO dream_reviews(owner_id,task_id,result,id,scope,status)
    VALUES($1,$2,$3,$4,$5,'succeeded')`,
      [...values, randomUUID(), task.input_snapshot.scope ?? "wardrobe"],
    );
  return result;
}

async function intakePreview(db, owner, input, media) {
  const sources =
    input.items ??
    input.images ??
    input.asset_ids ??
    input.image_asset_ids ??
    input.candidates;
  if (!Array.isArray(sources) || !sources.length || sources.length > 12)
    fail(400, "invalid_batch", "批量图片无效");
  const candidates = [];
  for (const source of sources) {
    const id =
      typeof source === "string"
        ? source
        : (source.asset_id ?? source.image_asset_id);
    const asset = await validAsset(db, id, owner);
    if (!["garment", "screenshot"].includes(asset.kind))
      fail(422, "invalid_asset_kind", "请提供衣物图片");
    const name = String(source.name ?? source.label ?? "")
      .trim()
      .slice(0, 120);
    const signals = garmentSignals({
      name,
      category: source.category,
      color: source.color,
    });
    // Sample the centre locally. A background can still dominate the crop,
    // so the colour is only a suggestion and no inferred category is invented.
    let color = signals.color;
    if (!color && media?.read) {
      const pixels = await sharp(await media.read(asset))
        .resize(48, 48, { fit: "cover" })
        .extract({ left: 12, top: 12, width: 24, height: 24 })
        .png()
        .toBuffer();
      const { dominant } = await sharp(pixels).stats();
      color =
        "#" + Buffer.from([dominant.r, dominant.g, dominant.b]).toString("hex");
    }
    candidates.push({
      image_asset_id: id,
      name,
      category: signals.slot ?? null,
      color: color ?? null,
      garment_kind: signals.kind ?? null,
      confirmed: false,
      confirmation_required: true,
    });
  }
  const preview = {
    kind: "garment_candidates",
    candidates,
    confirmation_required: true,
    analysis_basis: media?.read
      ? "local_color_and_metadata"
      : "upload_metadata",
  };
  return {
    ...preview,
    blocks: [
      buildTaskCard(
        { ...preview, title: "请确认衣物信息" },
        { status: "partial" },
      ),
      { kind: "text", text: "请补充并确认每件衣物的信息，确认后再加入衣橱。" },
    ],
  };
}

async function taskResult(db, task, services, schedule) {
  const { owner_id: owner, input_snapshot: input, type } = task;
  if (type === "garment_extract")
    return intakePreview(db, owner, input, services.media);
  if (type === "size_recommendation")
    return sizeResult(db, owner, input, services);
  const wardrobe = await wardrobeFor(db, owner);
  if (type === "dream_review") return dreamReview(db, task, wardrobe);
  if (type === "travel_packing") {
    const days = input.days_count ?? input.days;
    if (days > 30) fail(400, "invalid_trip", "旅行天数无效");
    return planTravelPacking({
      destination: input.destination ?? schedule?.goal,
      days,
      maxItems: input.max_items ?? input.maxItems,
      wardrobe: wardrobe.filter(isGarmentWearable),
      dailyWeather: input.daily_weather ?? input.dailyWeather,
      activities: input.occasions ?? input.activities,
      now: input.start_date,
    });
  }
  const styleProfile = await styleFor(db, owner, task.id);
  if (type === "proactive_daily")
    return runDailyOutfitBriefing({
      wardrobe,
      styleProfile,
      scene: input.scene,
      weather: input.weather,
      calendarEvents: input.calendar_events ?? input.calendarEvents,
      date: input.date,
    });
  const caps = [
    input.max_added_budget_fen,
    input.budget_fen,
    input.budgetFen,
    input.budget_cap_fen,
    input.max_price_fen,
    schedule?.budget_cap_fen,
    styleProfile.base_profile?.budget_max_fen,
  ].filter((v) => v != null);
  if (caps.some((v) => !Number.isSafeInteger(v) || v < 0))
    fail(400, "invalid_money_fen", "预算须为非负整数分");
  const budgetFen = caps.length ? Math.min(...caps) : undefined;
  const candidates =
    input.include_taobao === false
      ? []
      : (input.candidate_products ??
        input.candidateProducts ??
        input.products ??
        (
          await all(
            db,
            "SELECT data FROM product_snapshots WHERE owner_id=$1 ORDER BY queried_at DESC LIMIT 100",
            [owner],
          )
        ).map((p) => p.data));
  let candidateProducts = candidates.filter(
    (p) =>
      (!p.owner_id || p.owner_id === owner) &&
      (budgetFen === undefined ||
        (Number.isSafeInteger(p.price_fen) && p.price_fen <= budgetFen)),
  );
  const notices = [];
  async function search(name, keyword) {
    try {
      const result = await executeMuse2Tool({
        call: {name, input: {keyword:keyword.trim().slice(0,100)}},
        context: {ownerId:owner,taskId:task.id}, db, services,
      });
      if (!result.data?.length) notices.push((name === 'search_products' ? '淘宝' : '小红书') + '未返回可用样本');
      return result;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      notices.push((name === 'search_products' ? '淘宝' : '小红书') + '查询未完成，' + error.message);
      return null;
    }
  }
  function withNotice(result) {
    if (notices.length) result.blocks.push({kind:'text',text:notices.join('。')+'。仅参考已取得的样本、历史记录和衣橱。'});
    return result;
  }
  let buyerNotes = [];
  const keyword = input.topic ?? input.query ?? input.keyword ??
    schedule?.conditions.keyword ?? schedule?.conditions.keywords?.join(' ') ?? '';
  if (services.justoneapi && ['proactive_buyer','long_term_delegation','deep_research'].includes(type)
      && !input.candidate_products && !input.candidateProducts && !input.products
      && input.include_taobao !== false && budgetFen !== 0) {
    const query = keyword.trim() || (type === 'proactive_buyer'
      ? ['冬季','春季','夏季','秋季'][Math.floor(((new Date().getMonth()+1)%12)/3)] +
        (styleProfile.style_dna?.[0]?.label ?? '通勤') + ' 穿搭' : '');
    if (query) {
      const found = await search('search_products',query);
      candidateProducts = (found?.data ?? candidateProducts.filter(p => query.split(/\s+/).every(word => p.title?.includes(word))))
        .filter(p => budgetFen === undefined || (Number.isSafeInteger(p.price_fen) && p.price_fen <= budgetFen));
      if (type === 'proactive_buyer' && input.include_xiaohongshu !== false) {
        const notes = await search('search_inspirations',query);
        buyerNotes = notes?.blocks?.slice(0, 2) ?? [];
      }
    }
  }
  if (type === "deep_research") {
    const topic = input.topic ?? input.query ?? input.keyword;
    let inspirations = input.inspirations ?? input.notes;
    if (
      !inspirations &&
      services.justoneapi &&
      topic?.length <= 100
    ) {
      inspirations = (await search('search_inspirations',topic))?.data;
    }
    if (!inspirations) {
      const cached = await one(
        db,
        `SELECT result FROM tasks WHERE owner_id=$1 AND type='inspiration' AND status='succeeded'
        AND result->>'kind'='inspiration_result' AND input_snapshot->'params'->>'keyword'=$2
        ORDER BY updated_at DESC LIMIT 1`,
        [owner, topic],
      );
      inspirations = cached?.result?.data ?? [];
    }
    return withNotice(runDeepResearchWorkflow({
      topic,
      wardrobe,
      styleProfile,
      candidateProducts,
      inspirations,
    }));
  }
  if (type === "wardrobe_diagnosis")
    return diagnoseWardrobe({
      wardrobe,
      wearFeedback: await feedbackFor(db, owner),
      candidateProducts,
      budgetFen,
    });
  if (type === "proactive_buyer") {
    const buyer = runWeeklyPersonalBuyer({
      wardrobe,
      styleProfile,
      candidateProducts,
      budgetFen,
    });
    buyer.blocks.push(...buyerNotes);
    return withNotice(buyer);
  }
  const config =
    schedule ??
    scheduleConfig({
      kind: "long_term_delegation",
      cron_or_rule: "09:00",
      conditions: input.conditions ?? input.schedule?.conditions,
    });
  const seen = new Set(input.seen_external_ids ?? input.seenExternalIds ?? []);
  if (schedule) {
    const history = await all(
      db,
      `SELECT DISTINCT item->>'external_id' AS external_id FROM schedule_runs r
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.result->'matched_products',r.result->'data')) item
      WHERE owner_id=$1 AND schedule_id=$2 AND status='succeeded'`,
      [owner, schedule.id],
    );
    for (const row of history) seen.add(row.external_id);
  }
  const conditions = { ...config.conditions };
  if (budgetFen != null)
    conditions.max_price_fen = Math.min(
      conditions.max_price_fen ?? budgetFen,
      budgetFen,
    );
  const watch = evaluateDelegationWatch({
    schedule: { ...config, conditions },
    candidateProducts,
    wardrobe,
    seenExternalIds: [...seen],
  });
  return withNotice({ ...watch, blocks: [watch.task_card] });
}

export class Worker {
  constructor({
    pool,
    media,
    qoder,
    forward,
    seedream,
    inspiration,
    justoneapi,
    ikawn,
    config = {},
  }) {
    Object.assign(this, {
      pool,
      media,
      qoder,
      forward,
      seedream,
      inspiration,
      justoneapi,
      ikawn,
      config,
    });
    this.stopping = false;
  }
  async runOnce() {
    const task = await claimTask(this.pool, this.config.leaseMs ?? 60000);
    if (!task) return false;
    return withSearchBudget(task.id, this.config.searchTaskLimit ?? 3, () => this.runClaimed(task));
  }
  async runClaimed(task) {
    let lost = false;
    const timer = setInterval(
      () =>
        renewLease(this.pool, task, this.config.leaseMs ?? 60000).catch(() => {
          lost = true;
        }),
      this.config.renewMs ?? 15000,
    );
    try {
      if (task.type === "styling" && task.input_snapshot.qoder?.mode === "forward") {
        if (!this.forward || task.input_snapshot.qoder.templateId !== this.forward.templateId)
          throw new AppError(503, "forward_unconfigured", "Forward 模板配置不匹配");
        const scoped = Object.create(this);
        scoped.qoder = this.forward;
        await scoped.styling(task);
      }
      else if (task.type === "styling") await this.styling(task);
      else if (task.type === "inspiration")
        await runInspirationTask(this, task);
      else if (task.type === "tryon") await this.tryon(task);
      else if (task.type === "account_deletion") await this.deleteAccount(task);
      else if (task.type === "product_search") {
        const input = task.input_snapshot;
        const snapshot = input.cache_key
          ? input
          : productInput(input.params ?? input, task.owner_id);
        await runInspirationTask(this, {
          ...task,
          input_snapshot: { ...snapshot, platform: "taobao" },
        });
      } else if (museTasks.has(task.type)) await this.runMuseTask(task);
      else throw new AppError(503, "task_unconfigured", "任务尚未配置");
    } catch (error) {
      if (error.code !== "lease_lost" && !lost) {
        const uncertain =
          error.uncertain ||
          ["unknown", "invalid_response"].includes(error.outcome) ||
          error.code === "write_unconfirmed";
        await this.update(task, {
          status:
            error.code === "cancelled"
              ? "cancelled"
              : uncertain
                ? "unconfirmed"
                : "failed",
          stage: null,
          error:
            error.code === "cancelled"
              ? null
              : {
                  code: error.code ?? "task_failed",
                  message:
                    task.type === "inspiration" && error instanceof AppError
                      ? error.message
                      : uncertain
                        ? "未收到可确认的模型结果，未自动重新生成；查询状态只读取已保存的任务。"
                        : "任务未完成，请检查输入或稍后重试",
                  retryable: !uncertain,
                  request_id: error.requestId ?? error.request_id ?? task.id,
                },
        }).catch(() => {});
      }
    } finally {
      clearInterval(timer);
      await this.pool.query(
        "UPDATE tasks SET lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2",
        [task.id, task.lease_token],
      );
    }
    return true;
  }
  async update(task, patch, eventType = "task.updated", prepare) {
    return fenced(this.pool, task, async (db, current) => {
      if (prepare && current.owner_id !== task.owner_id)
        fail(409, "lease_lost", "任务归属已改变");
      if (patch.status === "succeeded") {
        const user = await one(db, "SELECT deleting FROM users WHERE id=$1", [
          task.owner_id,
        ]);
        if (current.cancel_requested_at || user.deleting) {
          patch = {
            status: "cancelled",
            stage: null,
            result: null,
            error: null,
          };
          eventType = "task.updated";
        } else if (prepare) {
          Object.assign(patch, await prepare(db, current));
        }
      }
      const allowed = [
        "status",
        "stage",
        "result",
        "error",
        "candidate",
        "question",
        "next_run_at",
        "reply_envelope",
      ];
      const entries = Object.entries(patch).filter(([k]) =>
        allowed.includes(k),
      );
      const row = await one(
        db,
        `UPDATE tasks SET ${entries.map(([k], i) => `${k}=$${i + 2}`).join(",")},updated_at=now() WHERE id=$1 RETURNING *`,
        [task.id, ...entries.map(([, v]) => v)],
      );
      await emitEvent(db, task.id, eventType, {
        task_id: task.id,
        ...publicTask(row),
        ...(row.reply_envelope ? { reply_envelope: row.reply_envelope } : {}),
      });
      if (TERMINAL.includes(row.status)) {
        const dispatched = await one(
          db,
          "SELECT id FROM provider_operations WHERE task_id=$1 AND kind IN ('message','image_generation','inspiration') AND state IN ('dispatching','unconfirmed','accepted','done') LIMIT 1",
          [task.id],
        );
        await db.query(
          "UPDATE usage_ledger SET state=$2 WHERE task_id=$1 AND state='reserved'",
          [
            task.id,
            row.status === "succeeded"
              ? "completed"
              : row.status === "unconfirmed" || dispatched
                ? "frozen"
                : "released",
          ],
        );
      }
      return row;
    });
  }
  async runMuseTask(task) {
    let advice = task.input_snapshot.forward_advice;
    if (task.schedule_id && task.input_snapshot.forward_manual && !task.cancel_requested_at) {
      advice = await manualForwardRun(this,task);
      if (advice === null)
        return this.update(task,{status:"running",stage:"forward_schedule",next_run_at:new Date(Date.now()+3000)});
    }
    let dreamStatus;
    if (task.type === "dream_review" && task.input_snapshot.forward_template) {
      if (task.input_snapshot.forward_template !== this.forward?.templateId || !task.confirmed_at)
        fail(422, "confirmation_required", "请确认云端记忆整理");
      dreamStatus = await forwardDreamStep(this.pool, this.forward, task);
      if (dreamStatus === "waiting")
        return this.update(task, {status:"running", stage:"forward_dream", next_run_at:new Date(Date.now()+5000)});
    }
    return this.update(
      task,
      { status: "succeeded", stage: null },
      "task.updated",
      async (db, current) => {
        // Batch intake asks for confirmation after the preview, before any garment is saved.
        if (
          current.type !== "garment_extract" &&
          current.confirmation_required &&
          !current.confirmed_at
        )
          fail(422, "confirmation_required", "任务尚未确认");
        const scheduleId =
          current.schedule_id ?? current.input_snapshot.schedule_id;
        let schedule;
        if (scheduleId) {
          const row = await one(
            db,
            "SELECT * FROM schedules WHERE owner_id=$1 AND id=$2 FOR UPDATE",
            [current.owner_id, requireUUID(scheduleId)],
          );
          if (!row) fail(404, "schedule_not_found", "计划不存在");
          schedule = scheduleConfig(row);
          if (
            !schedule.enabled ||
            (current.input_snapshot.schedule_revision != null &&
              row.revision !== current.input_snapshot.schedule_revision) ||
            schedule.conditions.cancelled ||
            Date.parse(schedule.conditions.ends_at) <= Date.now()
          )
            fail(409, "cancelled", "计划已暂停或结束");
        }
        const result = await taskResult(db, current, this, schedule);
        if (schedule && advice) result.blocks.push({kind:"text",text:"Lumi · "+advice});
        if (dreamStatus) result.blocks.push({kind:"text", text: {
          completed: "Qoder Forward 已完成记忆整理并核对新记忆库。",
          no_sessions: "没有新的已授权 Forward 会话，仅完成应用内整理。",
          no_output: "云端未生成新记忆，保留原记忆库，仅完成应用内整理。",
        }[dreamStatus] ?? "已取消云端整理。"});
        const reply_envelope = taskReply(
          current.id,
          result.blocks,
          result.envelope?.state,
        );
        if (schedule) {
          const title =
            result.notification_summary ??
            result.task_card?.title ??
            result.outfit_card?.title ??
            result.blocks[0]?.title ??
            "任务已完成";
          const summary = [title, ...result.blocks.filter(block => block.kind === "text").map(block => block.text)].join(" ");
          const values = [
            current.owner_id,
            schedule.id,
            current.id,
            summary,
            result,
          ];
          const updated = await db.query(
            `UPDATE schedule_runs SET status='succeeded',summary=$4,result=$5
          WHERE owner_id=$1 AND schedule_id=$2 AND task_id=$3`,
            values,
          );
          if (!updated.rowCount)
            await db.query(
              `INSERT INTO schedule_runs(owner_id,schedule_id,task_id,summary,result,id,status)
          VALUES($1,$2,$3,$4,$5,$6,'succeeded')`,
              [...values, randomUUID()],
            );
          await db.query(
            "UPDATE schedules SET last_run_at=now(),next_run_at=$3,updated_at=now() WHERE owner_id=$1 AND id=$2",
            [current.owner_id, schedule.id, nextRun(schedule)],
          );
        }
        return { result: reply_envelope, reply_envelope };
      },
    );
  }
  async current(task) {
    return fenced(this.pool, task, async (_db, t) => t);
  }
  async operation(task, key, provider, kind, input, send, reconcile) {
    let op = await fenced(this.pool, task, async (db) => {
      let row = await one(
        db,
        "SELECT * FROM provider_operations WHERE operation_key=$1",
        [key],
      );
      if (!row)
        row = await one(
          db,
          "INSERT INTO provider_operations(id,task_id,owner_id,provider,operation_key,kind,input) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
          [randomUUID(), task.id, task.owner_id, provider, key, kind, input],
        );
      return row;
    });
    if (op.state === "done") return op.output;
    if (op.state === "rejected")
      throw new AppError(
        502,
        op.error?.code ?? "upstream_rejected",
        "上游已拒绝该操作，不自动重发",
      );
    if (["dispatching", "unconfirmed"].includes(op.state)) {
      const recovered = reconcile ? await reconcile(op) : null;
      if (recovered) {
        await fenced(this.pool, task, (db) =>
          db.query(
            "UPDATE provider_operations SET state='done',output=$2,updated_at=now() WHERE id=$1",
            [op.id, recovered],
          ),
        );
        return recovered;
      }
      const e = new Error("Write outcome is unconfirmed");
      e.code = "write_unconfirmed";
      e.uncertain = true;
      throw e;
    }
    await fenced(this.pool, task, async (db, current) => {
      const user = await one(db, "SELECT deleting FROM users WHERE id=$1", [
        task.owner_id,
      ]);
      if (kind !== "cancel" && (current.cancel_requested_at || user.deleting))
        throw new AppError(409, "cancelled", "任务已取消");
      await db.query(
        "UPDATE provider_operations SET state='dispatching',updated_at=now() WHERE id=$1 AND state='pending'",
        [op.id],
      );
    });
    try {
      const output = await send();
      await fenced(this.pool, task, (db) =>
        db.query(
          "UPDATE provider_operations SET state='done',output=$2,updated_at=now() WHERE id=$1",
          [op.id, output ?? {}],
        ),
      );
      return output;
    } catch (error) {
      if (error.uncertain && reconcile) {
        let recovered;
        try {
          recovered = await reconcile(op);
        } catch {}
        if (recovered) {
          await fenced(this.pool, task, (db) =>
            db.query(
              "UPDATE provider_operations SET state='done',output=$2,updated_at=now() WHERE id=$1",
              [op.id, recovered],
            ),
          );
          return recovered;
        }
      }
      await fenced(this.pool, task, (db) =>
        db.query(
          "UPDATE provider_operations SET state=$2,error=$3,updated_at=now() WHERE id=$1",
          [
            op.id,
            error.uncertain ||
            ["unknown", "invalid_response"].includes(error.outcome)
              ? "unconfirmed"
              : "rejected",
            {
              code: error.code ?? "upstream_error",
              request_id: error.requestId ?? error.request_id ?? null,
              transport_code: error.transport_code ?? null,
              provider_code: error.provider_code ?? null,
              http_status: error.status ?? null,
            },
          ],
        ),
      ).catch(() => {});
      throw error;
    }
  }
  async storeAgentEvent(session, event) {
    if (event.type === "user.message" && Array.isArray(event.content))
      event = {...event, content:event.content.filter(block => block.type === "text")};
    await transaction(this.pool, async (db) => {
      const inserted = await db.query(
        "INSERT INTO agent_events(session_id,event_id,payload) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING event_id",
        [session.qoder_session_id, event.id, event],
      );
      if (inserted.rowCount) {
        const call = event.custom_tool_use_id
          ? await one(
              db,
              "SELECT payload FROM agent_events WHERE session_id=$1 AND event_id=$2",
              [session.qoder_session_id, event.custom_tool_use_id],
            )
          : null;
        const native_event = publicAgentEvent(event, call?.payload?.name);
        await emitEvent(db, session.task_id, "agent.events_updated", {
          native_event,
        });
      }
    });
  }
  async history(session) {
    const events = await collectPages((page) =>
      this.qoder.listEvents(
        session.qoder_session_id,
        typeof page === "object" ? page : { page },
      ),
    );
    for (const event of events) await this.storeAgentEvent(session, event);
    return events;
  }
  async styling(task) {
    if (!this.qoder)
      throw new AppError(503, "styling_unconfigured", "AI搭配未配置");
    if ((await this.current(task)).cancel_requested_at) {
      const s = await one(
        this.pool,
        "SELECT * FROM agent_sessions WHERE task_id=$1",
        [task.id],
      );
      if (s) await this.qoder.cancelSession(s.qoder_session_id);
      await this.update(task, { status: "cancelled", stage: null });
      return;
    }
    let session = await one(
      this.pool,
      "SELECT * FROM agent_sessions WHERE task_id=$1",
      [task.id],
    );
    if (!session) {
      const forward = this.qoder.templateId;
      const binding = forward
        ? await ensureForwardIdentity(this.pool, this.qoder, task.owner_id)
        : this.config.memoryEnabled
        ? await one(
            this.pool,
            "SELECT * FROM memory_bindings WHERE owner_id=$1",
            [task.owner_id],
          )
        : null;
      const pinned = task.input_snapshot.qoder ?? this.config;
      const payload = {
        agentId: pinned.agentId,
        agentVersion: pinned.agentVersion,
        environmentId: pinned.environmentId,
        taskId: task.id,
        maxCreditCost: pinned.maxCreditCost ?? "1.00",
        ...(forward ? { identityId: binding.identity_id, templateId: forward }
          : binding ? { memoryStoreId: binding.active_store_id } : {}),
      };
      const upstream = await this.operation(
        task,
        `session:${task.id}`,
        "qoder",
        "session",
        payload,
        () => this.qoder.createSession(payload),
        async () => {
          if (forward) return this.qoder.findSession(binding.identity_id, task.id);
          const list = await collectPages((page) =>
            this.qoder.listSessions(page),
          );
          const matches = list.filter(
            (s) => s.metadata?.muse_task_id === task.id,
          );
          return matches.length === 1 ? matches[0] : null;
        },
      );
      if (forward) {
        this.qoder.verifySession(upstream, binding.identity_id);
        binding.active_store_id = await bindForwardStore(this.pool, this.qoder, task.owner_id, binding.identity_id);
      }
      session = await fenced(this.pool, task, async (db) =>
        one(
          db,
          "INSERT INTO agent_sessions(task_id,owner_id,qoder_session_id,agent_version,memory_store_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(task_id) DO UPDATE SET task_id=EXCLUDED.task_id RETURNING *",
          [
            task.id,
            task.owner_id,
            upstream.id,
            forward ? upstream.template.version : payload.agentVersion,
            binding?.active_store_id ?? null,
          ],
        ),
      );
    }
    await this.update(task, { status: "running", stage: "reading_wardrobe" });
    const history = await this.history(session);
    const connection = await this.qoder.connectEvents(
      session.qoder_session_id,
      { ...(session.cursor ? { lastEventId: session.cursor } : {}) },
    );
    const inbox = [];
    let streamError = null,
      streamDone = false;
    const consuming = (async () => {
      try {
        for await (const frame of connection.events) {
          const event = frame.data;
          if (!event?.id || !event?.type) continue;
          await this.storeAgentEvent(session, event);
          inbox.push(event);
        }
      } catch (error) {
        streamError = error;
      } finally {
        streamDone = true;
      }
    })();
    try {
      // Subscribe first, then backfill again to close the history/subscription race.
      const fresh = await this.history(session);
      const initialText = JSON.stringify({
        memory_available: Boolean(session.memory_store_id),
        occasion: task.input_snapshot.occasion,
        message: task.input_snapshot.message ?? "",
        scene: task.input_snapshot.draft.scene,
        styling_preferences: task.input_snapshot.styling_preferences,
        locked_slots: Object.fromEntries(
          Object.entries(task.input_snapshot.draft.slots).filter(
            ([, v]) => v.locked,
          ),
        ),
        instruction:
          "按用户本次请求选择工具。仅查风格、灵感或商品时直接给参考。搭配优先用真实衣橱，参考 styling_preferences 的穿衣习惯，本次场合和实测气温优先。新增花费不能超过档案与本次预算中的较低值，零预算只用衣橱。不要把个人资料写进搜索词，不直接修改草稿，不把商品当成已拥有。",
      });
      const pendingMessages = await all(
        this.pool,
        "SELECT * FROM provider_operations WHERE task_id=$1 AND kind='message' AND state!='done' ORDER BY created_at",
        [task.id],
      );
      let sentTurn = false;
      if (
        !history.some((e) => e.type === "user.message") &&
        !pendingMessages.length
      ) {
        await this.sendMessage(
          task,
          session,
          `message:${task.id}:initial`,
          initialText,
          task.input_snapshot.image_asset_ids,
        );
        sentTurn = true;
      }
      for (const op of pendingMessages) {
        await this.sendMessage(
          task,
          session,
          op.operation_key,
          op.input.message,
          op.input.image_asset_ids,
        );
        sentTurn = true;
      }
      let events = new Map([...history, ...fresh].map((e) => [e.id, e]));
      let lastState;
      for (const e of events.values())
        if (e.type.startsWith("session.status_")) lastState = e;
      if (sentTurn) lastState = null;
      const started = Date.now();
      let lastCancel = 0;
      while (!this.stopping) {
        for (const event of inbox.splice(0)) {
          events.set(event.id, event);
          if (event.type.startsWith("session.status_")) lastState = event;
        }
        const current = await this.current(task);
        if (current.cancel_requested_at && Date.now() - lastCancel > 5000) {
          await this.operation(
            task,
            `cancel:${task.id}`,
            "qoder",
            "cancel",
            {},
            () => this.qoder.cancelSession(session.qoder_session_id),
            async () => {
              const s = await this.qoder.getSession(session.qoder_session_id);
              return ["idle", "terminated"].includes(s.status) ? s : null;
            },
          );
          lastCancel = Date.now();
        }
        if (lastState?.type === "session.status_idle") {
          const reason = lastState.stop_reason?.type;
          if (reason === "requires_action") {
            const calls = pendingCustomCalls(lastState, events);
            await this.update(task, {
              status: "waiting_tools",
              stage: "executing_tools",
            });
            for (const call of calls) {
              if ((await this.tool(task, session, call)) === false) {
                await this.update(task, {
                  status: "waiting_tools",
                  stage: "finding_inspiration",
                  next_run_at: new Date(Date.now() + 2000),
                });
                return;
              }
            }
            await this.update(task, { status: "running", stage: "composing" });
            lastState = null;
          } else if (reason === "end_turn") {
            if (current.cancel_requested_at) {
              await this.update(task, { status: "cancelled", stage: null });
              return;
            }
            const row = await this.current(task);
            if (row.candidate) {
              await this.update(
                task,
                { status: "succeeded", stage: null, result: row.candidate },
                "outfit.proposed",
              );
              return;
            }
            const turn = [...events.values()];
            const currentTurn = turn.slice(turn.findLastIndex(e => e.type === "user.message") + 1);
            const messages = currentTurn.filter(
              (e) => e.type === "agent.message",
            );
            const message = messages.at(-1);
            const text = (message?.content ?? [])
              .filter((x) => x.type === "text")
              .map((x) => x.text)
              .join("");
            let parsed;
            try {
              parsed = JSON.parse(text);
            } catch {}
            if (
              parsed?.kind === "needs_input" &&
              typeof parsed.question === "string" &&
              parsed.question.trim() &&
              parsed.question.length <= 1000
            ) {
              await this.update(task, {
                status: "needs_input",
                stage: null,
                question: parsed.question,
              });
              return;
            }
            // A Lumi turn can finish without a legacy propose_outfit call. Use
            // only validated, returned tool results when attaching its cards.
            const toolIds = currentTurn
              .filter(
                (e) => e.type === "agent.custom_tool_use" && isMuseTool(e, this.config),
              )
              .map((e) => e.id);
            if (toolIds.length) {
              const rows = await all(
                this.pool,
                `SELECT call_event_id,result,is_error,name FROM tool_calls
                WHERE owner_id=$1 AND session_id=$2 AND call_event_id=ANY($3::text[])
                  AND state='returned'`,
                [task.owner_id, session.qoder_session_id, toolIds],
              );
              const results = new Map(
                rows.filter(row => !row.is_error).map((r) => [r.call_event_id, r.result]),
              );
              const blocks = toolIds.flatMap((id) => {
                const r = results.get(id);
                return r?.blocks ?? (r?.card ? [r.card] : []);
              });
              const notices = new Set();
              for (const row of rows) {
                const source = ['search_products', 'get_product_detail', 'get_size_chart', 'recommend_size'].includes(row.name)
                  ? '淘宝' : ['search_inspirations', 'read_inspiration', 'get_trends'].includes(row.name) ? '小红书' : null;
                if (!source) continue;
                const error = row.result?.error;
                if (row.is_error && /^(justoneapi_|source_|search_task_limit|invalid_source_result)/.test(error?.code)) {
                  notices.add(source + '：' + error.message.split('。停止外部查询')[0]);
                } else if (Array.isArray(row.result?.data) && !row.result.data.length) {
                  notices.add(source + '未返回可用结果');
                }
              }
              if (notices.size) blocks.push({kind:"text", text: [...notices].join('；') + '。未取得的商品、价格或热度不作依据。'});
              if (rows.length && text.trim())
                blocks.unshift({ kind: "text", text });
              if (blocks.length) {
                const reply_envelope = taskReply(task.id, blocks);
                await this.update(task, {
                  status: "succeeded",
                  stage: null,
                  result: reply_envelope,
                  reply_envelope,
                });
                return;
              }
            }
            const discovery = await one(
              this.pool,
              "SELECT result FROM tool_calls WHERE session_id=$1 AND is_error=false AND state='returned' AND name IN ('get_style_definition','search_inspirations','read_inspiration_note','search_products') ORDER BY (result->>'kind' IN ('inspiration_result','product_search_result')) DESC LIMIT 1",
              [session.qoder_session_id],
            );
            if (discovery) {
              const result = [
                "inspiration_result",
                "product_search_result",
              ].includes(discovery.result.kind)
                ? discovery.result
                : {
                    kind: "inspiration_result",
                    data: [],
                    fetched_at: new Date().toISOString(),
                    cached: true,
                  };
              await this.update(
                task,
                { status: "succeeded", stage: null, result },
                "inspiration.ready",
              );
              return;
            }
            if (text.trim()) {
              const reply = taskReply(task.id, [{kind:"text", text}]);
              await this.update(task, {status:"succeeded",stage:null,result:reply,reply_envelope:reply});
              return;
            }
            throw new AppError(422, "no_valid_proposal", "未获得有效搭配候选");
          } else if (reason)
            throw new AppError(502, "agent_stopped", "AI任务已停止");
        }
        if (
          lastState?.type === "session.status_terminated" ||
          lastState?.type === "session.deleted"
        ) {
          if (current.cancel_requested_at) {
            await this.update(task, { status: "cancelled", stage: null });
            return;
          }
          throw new AppError(502, "agent_terminated", "AI任务已终止");
        }
        if (streamDone) {
          await this.update(task, {
            status: "running",
            stage: "recovering",
            next_run_at: new Date(Date.now() + 1000),
          });
          return;
        }
        if (Date.now() - started > (this.config.turnTimeoutMs ?? 600000)) {
          const e = new Error("Turn status unconfirmed");
          e.uncertain = true;
          e.code = "turn_timeout";
          throw e;
        }
        const latest = [...events.values()].at(-1);
        if (latest)
          await fenced(this.pool, task, (db) =>
            db.query("UPDATE agent_sessions SET cursor=$2 WHERE task_id=$1", [
              task.id,
              latest.id,
            ]),
          );
        await new Promise((r) => setTimeout(r, 100));
      }
    } finally {
      connection.close();
      await consuming;
      void streamError;
    }
  }
  async sendMessage(task, session, key, message, imageIds = []) {
    const prior = await one(
      this.pool,
      "SELECT * FROM provider_operations WHERE operation_key=$1",
      [key],
    );
    let input = prior?.input ?? { message };
    if (!prior || prior.state === "pending") {
      const before = await this.history(session);
      input = { message, image_asset_ids:imageIds, baseline_event_ids: before.map((e) => e.id) };
      if (prior)
        await fenced(this.pool, task, (db) =>
          db.query(
            "UPDATE provider_operations SET input=$2 WHERE id=$1 AND state='pending'",
            [prior.id, input],
          ),
        );
    }
    return this.operation(
      task,
      key,
      "qoder",
      "message",
      input,
      async () => {
        const images = [];
        for (const assetId of imageIds) {
          const asset = await validAsset(this.pool,assetId,task.owner_id,"screenshot");
          const bytes = await sharp(await this.media.read(asset), {limitInputPixels:36000000})
            .rotate().resize(1280,1280,{fit:"inside",withoutEnlargement:true}).jpeg({quality:85}).toBuffer();
          images.push({type:"image",source:{type:"base64",media_type:"image/jpeg",data:bytes.toString("base64")}});
        }
        return this.qoder.sendMessage(session.qoder_session_id, message, images);
      },
      async (op) => {
        if (!Array.isArray(op.input.baseline_event_ids)) return null;
        const existing = new Set(op.input.baseline_event_ids),
          events = await this.history(session);
        const found = events.find(
          (e) =>
            !existing.has(e.id) &&
            e.type === "user.message" &&
            (e.content ?? []).some(
              (c) => c.type === "text" && c.text === message,
            ),
        );
        return found ? { reconciled_event_id: found.id } : null;
      },
    );
  }
  async tool(task, session, call) {
    if (
      (session.owner_id && session.owner_id !== task.owner_id) ||
      (session.task_id && session.task_id !== task.id)
    )
      fail(403, "invalid_context", "任务归属无效");
    let stored = await one(
      this.pool,
      "SELECT * FROM tool_calls WHERE session_id=$1 AND call_event_id=$2 AND owner_id=$3",
      [session.qoder_session_id, call.id, task.owner_id],
    );
    if (!stored?.result)
      stored = await fenced(this.pool, task, async (db, current) => {
        const prior = await one(
          db,
          "SELECT * FROM tool_calls WHERE session_id=$1 AND call_event_id=$2 AND owner_id=$3",
          [session.qoder_session_id, call.id, task.owner_id],
        );
        if (prior?.result) return prior;
        let result,
          isError = false;
        try {
          if (current.cancel_requested_at)
            throw new AppError(409, "cancelled", "任务已取消");
          if (inspirationToolNames.has(call.name) && !isMuseTool(call, this.config)) {
            const prepared = await prepareInspirationTool(
              db,
              task,
              session,
              call,
              this.config,
              prior,
            );
            if (prepared.pending) return { pending: true };
            result = prepared.result;
          } else if (MUSE2_TOOL_NAMES.has(call.name)) {
            if (current.owner_id !== task.owner_id)
              fail(403, "invalid_context", "任务归属无效");
            const user = await one(
              db,
              "SELECT deleting FROM users WHERE id=$1",
              [task.owner_id],
            );
            if (!user || user.deleting) fail(409, "cancelled", "任务已取消");
            await db.query("SAVEPOINT muse_tool");
            try {
              result = await executeMuse2Tool({
                call,
                context: {
                  ownerId: task.owner_id,
                  taskId: task.id,
                  task: current,
                  session,
                  prior,
                },
                db,
                config: this.config,
                services: this,
              });
              if (result.pending) return { pending: true };
              await db.query("RELEASE SAVEPOINT muse_tool");
            } catch (error) {
              await db.query("ROLLBACK TO SAVEPOINT muse_tool");
              throw error;
            }
          } else
            result = await executeReadOnlyTool(
              call,
              { userId: task.owner_id, taskId: task.id },
              garmentRepository(db),
            );
          if (call.name === "propose_outfit") {
            const d = await one(
              db,
              "SELECT * FROM outfit_drafts WHERE id=$1 AND owner_id=$2",
              [task.input_snapshot.draft_id, task.owner_id],
            );
            if (!d || d.revision !== task.input_snapshot.draft_revision)
              throw new Error("draft_revision_conflict");
            const garments = await garmentRepository(db).getGarments(
              task.owner_id,
              result.garment_ids,
            );
            const slots = {};
            for (const g of garments) {
              if (slots[g.category]) throw new Error("duplicate_category");
              await validAsset(db, g.image_asset_id, task.owner_id, "garment");
              slots[g.category] = {
                source: "wardrobe",
                ref_id: g.id,
                asset_id: g.image_asset_id,
                locked:
                  task.input_snapshot.draft.slots[g.category]?.locked ?? false,
              };
            }
            for (const [slot, ref] of Object.entries(
              task.input_snapshot.draft.slots,
            ))
              if (ref.locked && slots[slot]?.ref_id !== ref.ref_id)
                throw new Error("locked_item_changed");
            result = {
              ...result,
              kind: "outfit_proposal",
              proposal_id: randomUUID(),
              draft_revision: task.input_snapshot.draft_revision,
              slots,
            };
            await db.query("UPDATE tasks SET candidate=$2 WHERE id=$1", [
              task.id,
              result,
            ]);
          }
        } catch (error) {
          result = {
            error: {
              code:
                error instanceof TypeError
                  ? "invalid_tool_input"
                  : (error.code ?? "invalid_proposal"),
              message: error instanceof AppError && /^(justoneapi_|source_|search_task_limit|invalid_source_result)/.test(error.code)
                ? error.message + "。停止外部查询，改用已有结果或衣橱，说明局限。"
                : inspirationToolNames.has(call.name)
                ? error instanceof AppError
                  ? error.message
                  : "灵感工具参数无效，请使用已定义的字段。"
                : "工具参数或衣物引用无效，请检查真实衣橱、锁定位置与草稿版本。",
            },
          };
          isError = true;
        }
        return one(
          db,
          "INSERT INTO tool_calls(session_id,call_event_id,owner_id,name,input,result,is_error,state,lease_token) VALUES($1,$2,$3,$4,$5,$6,$7,'return_pending',$8) ON CONFLICT(session_id,call_event_id) DO UPDATE SET result=EXCLUDED.result,is_error=EXCLUDED.is_error,state='return_pending',lease_token=EXCLUDED.lease_token WHERE tool_calls.owner_id=EXCLUDED.owner_id RETURNING *",
          [
            session.qoder_session_id,
            call.id,
            task.owner_id,
            call.name,
            call.input,
            result,
            isError,
            task.lease_token,
          ],
        );
      });
    if (stored.pending) return false;
    if (stored.state === "returned") return;
    await this.operation(
      task,
      `tool:${session.qoder_session_id}:${call.id}`,
      "qoder",
      "tool_result",
      { call_event_id: call.id },
      () =>
        this.qoder.sendToolResult(
          session.qoder_session_id,
          call.id,
          stored.result,
          stored.is_error,
        ),
      async () => {
        const events = await this.history(session);
        const found = events.find(
          (e) =>
            e.type === "user.custom_tool_result" &&
            e.custom_tool_use_id === call.id,
        );
        return found ? { reconciled_event_id: found.id } : null;
      },
    );
    await fenced(this.pool, task, (db) =>
      db.query(
        "UPDATE tool_calls SET state='returned' WHERE session_id=$1 AND call_event_id=$2 AND owner_id=$3",
        [session.qoder_session_id, call.id, task.owner_id],
      ),
    );
  }
  async tryon(task) {
    if (!this.seedream)
      throw new AppError(503, "tryon_unconfigured", "图片服务未配置");
    if ((await this.current(task)).cancel_requested_at) {
      await this.update(task, { status: "cancelled", stage: null });
      return;
    }
    await this.update(task, { status: "running", stage: "preparing" });
    const snap = task.input_snapshot;
    const previousGeneration = await one(
      this.pool,
      "SELECT state FROM provider_operations WHERE operation_key=$1",
      [`generation:${task.id}`],
    );
    if (!previousGeneration || previousGeneration.state === "pending") {
      if (this.seedream.model && this.seedream.model !== snap.model)
        throw new AppError(
          409,
          "model_version_changed",
          "任务模型配置已改变，请重新确认生成",
        );
      if (snap.prompt_version && snap.prompt_version !== PROMPT_VERSION)
        throw new AppError(
          409,
          "prompt_version_changed",
          "任务提示词版本已改变，请重新确认生成",
        );
    }
    const person = await validAsset(
      this.pool,
      snap.person_asset_id,
      task.owner_id,
      "person",
    );
    if (person.sha256 !== snap.person.sha256)
      throw new AppError(422, "asset_changed", "人物图片已改变");
    const garments = [];
    for (const g of snap.garments) {
      const asset = await validAsset(
        this.pool,
        g.asset_id,
        task.owner_id,
        "garment",
      );
      if (asset.sha256 !== g.sha256)
        throw new AppError(422, "asset_changed", "衣物图片已改变");
      garments.push({
        ...g,
        bytes: await this.media.read(asset),
        mime: asset.mime,
      });
    }
    const input = {
      mode: snap.mode,
      ...(snap.mode === "single" ? { target_slot: snap.target_slot } : {}),
      person: {
        asset_id: person.id,
        kind: "person",
        bytes: await this.media.read(person),
        mime: person.mime,
      },
      snapshot: {
        draft_id: snap.draft_id,
        draft_revision: snap.draft_revision,
        slots: snap.draft.slots,
      },
      garments,
    };
    await this.update(task, { status: "running", stage: "generating" });
    const checkpoint = await this.operation(
      task,
      `generation:${task.id}`,
      "ark",
      "image_generation",
      { model: snap.model },
      () => this.seedream.generate(input),
    );
    await this.update(task, { status: "running", stage: "persisting" });
    let output;
    try {
      output = await this.seedream.downloadResult(checkpoint);
    } catch (error) {
      if (error.outcome === "download_failed" && task.attempt < 5) {
        await this.update(task, {
          status: "running",
          stage: "persisting",
          next_run_at: new Date(
            Date.now() + Math.min(task.attempt * 5000, 30000),
          ),
        });
        return;
      }
      throw error;
    }
    if ((await this.current(task)).cancel_requested_at) {
      await this.update(task, { status: "cancelled", stage: null });
      return;
    }
    await validAsset(this.pool, person.id, task.owner_id, "person");
    for (const g of snap.garments)
      await validAsset(this.pool, g.asset_id, task.owner_id, "garment");
    const id = randomUUID(),
      asset = { id, object_key: id };
    const clean = await this.media.put(asset, output.bytes, output.mime);
    try {
      await fenced(this.pool, task, async (db, current) => {
        const user = await one(db, "SELECT deleting FROM users WHERE id=$1", [
          task.owner_id,
        ]);
        if (current.cancel_requested_at || user.deleting)
          throw new AppError(409, "cancelled", "已取消");
        const inputIds = [
          person.id,
          ...snap.garments.map((g) => g.asset_id),
        ].sort();
        await db.query(
          "SELECT id FROM media_assets WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE",
          [inputIds],
        );
        await validAsset(db, person.id, task.owner_id, "person");
        for (const g of snap.garments)
          await validAsset(db, g.asset_id, task.owner_id, "garment");
        const saved = await one(
          db,
          "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,sha256,status,expires_at) VALUES($1::uuid,$2,'tryon_result',$1::text,$3,$4,$5,'ready',now()+interval '7 days') RETURNING *",
          [id, task.owner_id, clean.mime, clean.bytes.length, clean.sha256],
        );
        const usedSlots = Object.fromEntries(
          snap.garments.map((g) => [g.slot, snap.draft.slots[g.slot]]),
        );
        const result = {
          kind: "tryon_result",
          result_asset: this.media.public(saved),
          draft_id: snap.draft_id,
          draft_revision: snap.draft_revision,
          person_asset_id: person.id,
          mode: snap.mode,
          slots: usedSlots,
          ...(snap.target_slot ? { target_slot: snap.target_slot } : {}),
          model: checkpoint.model ?? snap.model,
          prompt_version: checkpoint.prompt_version ?? "muse-tryon-v1",
        };
        const row = await one(
          db,
          "UPDATE tasks SET status='succeeded',stage=NULL,result=$2,updated_at=now() WHERE id=$1 RETURNING *",
          [task.id, result],
        );
        await emitEvent(db, task.id, "tryon.completed", {
          task_id: task.id,
          ...publicTask(row),
        });
        await db.query(
          "UPDATE usage_ledger SET state='completed' WHERE task_id=$1",
          [task.id],
        );
      });
    } catch (error) {
      await this.media.remove(asset);
      if (error.code === "cancelled") {
        await this.update(task, { status: "cancelled", stage: null });
        return;
      }
      throw error;
    }
  }
  async deleteAccount(task) {
    const binding = await one(
      this.pool,
      "SELECT * FROM memory_bindings WHERE owner_id=$1",
      [task.owner_id],
    );
    if (binding || (this.forward && await one(this.pool,
      "SELECT owner_id FROM forward_identities WHERE owner_id=$1", [task.owner_id])))
      throw new AppError(
        503,
        "memory_deletion_pending",
        "平台记忆清理尚待人工核对，账户已冻结",
      );
    const sessions = await one(
      this.pool,
      "SELECT task_id FROM agent_sessions WHERE owner_id=$1 LIMIT 1",
      [task.owner_id],
    );
    const operations = await one(
      this.pool,
      "SELECT id FROM provider_operations WHERE owner_id=$1 AND state IN ('dispatching','accepted','unconfirmed','done') LIMIT 1",
      [task.owner_id],
    );
    if (sessions || operations)
      throw new AppError(
        503,
        "provider_deletion_pending",
        "云端记录与供应商留存尚待核对，账户保持冻结",
      );
    const assets = await all(
      this.pool,
      "SELECT * FROM media_assets WHERE owner_id=$1",
      [task.owner_id],
    );
    for (const a of assets) await this.media.remove(a);
    await fenced(this.pool, task, async (db) => {
      await db.query(
        "UPDATE media_assets SET status='deleted',sha256=NULL,upload_sha256=NULL WHERE owner_id=$1",
        [task.owner_id],
      );
      await db.query("DELETE FROM garments WHERE owner_id=$1", [task.owner_id]);
      await db.query(
        "UPDATE outfit_drafts SET slots='{}',canvas_layout='{}',automatic_swaps='{}' WHERE owner_id=$1",
        [task.owner_id],
      );
      await db.query("DELETE FROM outfit_versions WHERE owner_id=$1", [
        task.owner_id,
      ]);
      await db.query("DELETE FROM wear_feedback WHERE owner_id=$1", [
        task.owner_id,
      ]);
      await db.query("DELETE FROM style_profiles WHERE owner_id=$1", [task.owner_id]);
      await db.query("DELETE FROM fit_profiles WHERE owner_id=$1", [task.owner_id]);
      await db.query("UPDATE preferences SET data='{}' WHERE owner_id=$1", [
        task.owner_id,
      ]);
      await db.query(
        "DELETE FROM inspiration_cache WHERE cache_key IN (SELECT input_snapshot->>'cache_key' FROM tasks WHERE owner_id=$1 AND type='inspiration' AND input_snapshot->>'cache_hours'!='168')",
        [task.owner_id],
      );
      await db.query(
        "UPDATE tasks SET input_snapshot='{}',result=NULL,candidate=NULL,question=NULL,error=NULL WHERE owner_id=$1 AND id!=$2",
        [task.owner_id, task.id],
      );
      await db.query(
        "DELETE FROM task_events WHERE task_id IN (SELECT id FROM tasks WHERE owner_id=$1 AND id!=$2)",
        [task.owner_id, task.id],
      );
      await db.query("DELETE FROM idempotency_records WHERE owner_id=$1", [
        task.owner_id,
      ]);
      await db.query("DELETE FROM memory_sync_jobs WHERE owner_id=$1", [
        task.owner_id,
      ]);
      await db.query("DELETE FROM tool_calls WHERE owner_id=$1", [
        task.owner_id,
      ]);
      await db.query(
        "UPDATE provider_operations SET input='{}',output=NULL,error=NULL WHERE owner_id=$1",
        [task.owner_id],
      );
    });
    await this.update(task, {
      status: "succeeded",
      stage: null,
      result: { deleted_at: new Date().toISOString() },
    });
    await this.pool.query("DELETE FROM auth_sessions WHERE owner_id=$1", [
      task.owner_id,
    ]);
  }
  async cleanupMedia() {
    const assets = await all(
      this.pool,
      "SELECT * FROM media_assets WHERE status='deleting' OR (expires_at<now() AND status!='deleted') LIMIT 100",
    );
    for (const a of assets) {
      await this.media.remove(a);
      await this.pool.query(
        "UPDATE media_assets SET status='deleted' WHERE id=$1",
        [a.id],
      );
    }
  }
}
