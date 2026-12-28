import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Bookmark, Camera, Check, Sparkles } from "lucide-react";
import {
  errorMessage,
  type Api,
  type Draft,
  type MediaAsset,
  type SlotName,
  type Task,
} from "../api/client";
import { slotNames, type Garment } from "../data";
import { useTask } from "../hooks/useTask";
import TaskStatus from "./TaskStatus";
import { tryonRequest } from "../api/viewModels";
import {
  exampleModels,
  personInputKeys,
  preparePersonAsset,
  restorePersonSelection,
  restorePersonalPhotoSelection,
  samePersonInput,
  type PersonSelection,
  type PersonSource,
} from "../tryonInput";

type Props = {
  api: Api;
  owner: string;
  draft: Draft;
  items: Garment[];
  enabled: boolean;
  flush: () => Promise<Draft>;
  onBack: () => void;
  onSaveOutfit: () => Promise<void>;
  sourceTaskId?: string;
  embedded?: boolean;
  personalPhotoOnly?: boolean;
  onChooseGarment?: (slot: SlotName, id: string) => void;
  onTaskChange?: (task: Task | null, sourceTaskId?: string) => void;
};

type CompareView = "after" | "split" | "before";

export default function LiveTryOn(p: Props) {
  const c = useTask(p.api, p.owner, `tryon:${p.draft.scene}`);
  const inputKeys = personInputKeys(p.owner);
  const onTaskChangeRef = useRef(p.onTaskChange);
  onTaskChangeRef.current = p.onTaskChange;
  useEffect(() => {
    onTaskChangeRef.current?.(c.task, c.context?.sourceTaskId);
  }, [c.task, c.context?.sourceTaskId]);

  const cacheKey = inputKeys.upload;
  const [selection, setSelection] = useState<PersonSelection>(() => {
    try {
      return (p.personalPhotoOnly ? restorePersonalPhotoSelection : restorePersonSelection)(
        JSON.parse(localStorage.getItem(inputKeys.selection) || "null"),
        localStorage.getItem(cacheKey),
      );
    } catch {
      return (p.personalPhotoOnly ? restorePersonalPhotoSelection : restorePersonSelection)(null, localStorage.getItem(cacheKey));
    }
  });
  const [mode, setMode] = useState<"single" | "outfit">("outfit");
  const [target, setTarget] = useState<SlotName>(
    p.draft.slots.top
      ? "top"
      : (Object.keys(p.draft.slots)[0] as SlotName) || "coat",
  );
  const restoredSelectionTask = useRef<string | undefined>(undefined);
  useEffect(() => {
    const taskId = c.taskId;
    const taskMode = c.context?.mode;
    const taskTarget = c.context?.targetSlot;
    if (!taskId || !taskMode || restoredSelectionTask.current === taskId)
      return;
    if (
      taskMode === "single" &&
      (!taskTarget || !Object.hasOwn(slotNames, taskTarget))
    )
      return;
    restoredSelectionTask.current = taskId;
    setMode(taskMode);
    if (taskMode === "single") setTarget(taskTarget as SlotName);
  }, [c.taskId, c.context?.mode, c.context?.targetSlot]);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [person, setPerson] = useState<MediaAsset | null>(null);
  const [original, setOriginal] = useState<MediaAsset | null>(null);
  const [result, setResult] = useState<MediaAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [compareView, setCompareView] = useState<CompareView>("after");
  const [splitPct, setSplitPct] = useState(50);
  const [savedAll, setSavedAll] = useState(false);
  const [message, setMessage] = useState("");
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const id = localStorage.getItem(cacheKey);
    if (id)
      void p.api
        .get<MediaAsset>(`/media/${id}`)
        .then(setPerson)
        .catch(() => {
          setError("上次上传的照片暂不可用，请重新上传自己的照片。");
        });
  }, [p.api, cacheKey]);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const id = c.context?.personAssetId;
    if (id)
      void p.api
        .get<MediaAsset>(`/media/${id}`)
        .then(setOriginal)
        .catch(() => setOriginal(null));
  }, [p.api, c.context?.personAssetId]);

  const tryonResult =
    c.task?.status === "succeeded" && c.task.result?.kind === "tryon_result"
      ? c.task.result
      : null;

  useEffect(() => {
    setSavedAll(false);
    setCompareView("after");
    setSplitPct(50);
    setResult(tryonResult?.result_asset || null);
    if (tryonResult)
      void p.api
        .get<MediaAsset>(`/media/${tryonResult.result_asset.id}`)
        .then(setResult)
        .catch((e) => setError(errorMessage(e)));
  }, [p.api, tryonResult?.result_asset.id]);

  const rememberSelection = (next: PersonSelection) => {
    localStorage.setItem(inputKeys.selection, JSON.stringify(next));
    setSelection(next);
  };

  const chooseSource = (source: PersonSource) => {
    rememberSelection({
      source,
      pendingUpload:
        source === "upload" &&
        (!!file || (selection.source === "upload" && selection.pendingUpload)),
    });
    setError("");
    setMessage("");
  };

  const select = (next?: File) => {
    if (!next) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(next.type) ||
      next.size > 10 * 1024 * 1024
    ) {
      setError("请选择不超过 10 MB 的 JPG、PNG 或 WebP 照片。");
      return;
    }
    setError("");
    setFile(next);
    rememberSelection({ source: "upload", pendingUpload: true });
  };

  const active =
    c.task &&
    ["queued", "running", "waiting_tools", "needs_input"].includes(
      c.task.status,
    );

  const generate = async () => {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (!Object.keys(p.draft.slots).length)
        throw new Error("请先从衣橱选择搭配单品。");
      const draft = await p.flush();
      if (mode === "single" && !draft.slots[target])
        throw new Error("请选择一件当前搭配中的衣服。");
      const asset = await preparePersonAsset({
        selection,
        file,
        personalAsset: person,
        modelAssetId:
          selection.source === "upload"
            ? undefined
            : localStorage.getItem(inputKeys[selection.source]),
        api: p.api,
      });
      if (selection.source === "upload") {
        localStorage.setItem(cacheKey, asset.id);
        if (mounted.current) {
          setPerson(asset);
          setFile(null);
          rememberSelection({ source: "upload", pendingUpload: false });
        }
      } else {
        localStorage.setItem(inputKeys[selection.source], asset.id);
      }
      await c.start(
        "/tryon-tasks",
        tryonRequest(draft, asset.id, mode, target),
        {
          scene: draft.scene,
          sourceTaskId: p.sourceTaskId,
          draftId: draft.id,
          revision: draft.revision,
          personAssetId: asset.id,
          personSource: selection.source,
          mode,
          targetSlot: mode === "single" ? target : undefined,
        },
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const handleSaveLook = async () => {
    if (!result) return;
    setError("");
    try {
      const asset = await p.api.post<MediaAsset>(`/media/${result.id}/retain`);
      setResult(asset);
      await p.onSaveOutfit().catch(() => {});
      setSavedAll(true);
      setMessage("已收藏本次试穿效果与搭配方案");
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const refreshImage = async (asset: MediaAsset, isOriginal = false) => {
    try {
      const next = await p.api.get<MediaAsset>(`/media/${asset.id}`);
      if (isOriginal) setOriginal(next);
      else setResult(next);
    } catch {
      setError("图片链接暂不可用，请稍后重试。");
    }
  };

  const selectedPreview =
    selection.source === "upload"
      ? selection.pendingUpload && !file
        ? undefined
        : preview || person?.download_url
      : exampleModels[selection.source].image;

  const canCompare = Boolean(result?.download_url && original?.download_url);
  const differentInput =
    !!result && !samePersonInput(selection, person?.id, c.context);
  const stale =
    tryonResult &&
    (tryonResult.draft_id !== p.draft.id ||
      tryonResult.draft_revision !== p.draft.revision);

  const slotEntries = Object.entries(p.draft.slots);

  return (
    <div className={p.embedded ? "live-tryon-clean m2-photo-workspace" : "live-page live-tryon-clean"}>
      <header className="live-tryon-header">
        {!p.embedded && <button type="button" onClick={p.onBack} aria-label="返回今日搭配">
          <ArrowLeft size={20} />
        </button>}
        <h1>{p.personalPhotoOnly ? '我的照片试穿' : '虚拟试穿'}</h1>
        {result && (
          <button
            type="button"
            className={`live-tryon-save-pill${savedAll ? " saved" : ""}`}
            disabled={savedAll}
            onClick={() => void handleSaveLook()}
          >
            {savedAll ? <Check size={13} /> : <Bookmark size={13} />}
            {savedAll ? "已收藏" : "收藏"}
          </button>
        )}
      </header>

      {/* Main Visual Stage with Integrated Before/After Split Comparison */}
      <div className="live-stage-frame">
        {result?.download_url ? (
          compareView === "split" && original?.download_url ? (
            <div className="live-split-compare" aria-label="拖动对比试穿前后效果">
              <img
                className="live-stage-img"
                src={result.download_url}
                alt="试穿后效果"
                onError={() => void refreshImage(result, false)}
              />
              <div
                className="live-split-before-wrap"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img
                  className="live-stage-img"
                  src={original.download_url}
                  alt="试穿前原图"
                  onError={() => void refreshImage(original, true)}
                />
              </div>
              <div
                className="live-split-divider"
                style={{ left: `${splitPct}%` }}
                aria-hidden="true"
              >
                <span className="live-split-knob">⇄</span>
              </div>
              <span className="live-split-tag left">原图</span>
              <span className="live-split-tag right">试穿后</span>
              <input
                type="range"
                min={8}
                max={92}
                value={splitPct}
                aria-label="左右拖动对比试穿前后"
                className="live-split-range"
                onChange={(e) => setSplitPct(Number(e.target.value))}
              />
            </div>
          ) : (
            <img
              className="live-stage-img"
              src={
                compareView === "before" && original?.download_url
                  ? original.download_url
                  : result.download_url
              }
              alt={compareView === "before" ? "试穿前原图" : "上身试穿效果"}
              onError={() =>
                void refreshImage(
                  compareView === "before" && original ? original : result,
                  compareView === "before",
                )
              }
            />
          )
        ) : selectedPreview ? (
          <img
            className="live-stage-img"
            src={selectedPreview}
            alt="待试穿人物"
          />
        ) : (
          <label className="live-photo-empty" style={{ cursor: "pointer" }}>
            <Camera size={30} />
            <strong>上传正面全身照</strong>
            <span>光线清晰，效果更自然</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: "none" }}
              onChange={(e) => {
                select(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}

        {/* Clean Floating Segmented View Toggle on Stage */}
        {canCompare && (
          <div className="live-stage-view-pills" role="tablist" aria-label="试穿对比视角">
            {(
              [
                ["after", "效果"],
                ["split", "滑屏对比"],
                ["before", "原图"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={compareView === v}
                className={compareView === v ? "active" : ""}
                onClick={() => setCompareView(v)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {(stale || differentInput) && (
        <p className="live-tryon-hint">
          {differentInput
            ? "已切换试穿人物，点击下方按钮生成新效果。"
            : "当前搭配已微调，点击下方按钮更新上身效果。"}
        </p>
      )}

      {/* Compact Person & Scope Controls */}
      <div className="live-control-card">
        <div className="live-control-row">
          <span className="live-control-label">人物</span>
          <div className="live-seg-group" role="tablist" aria-label="选择试穿人物">
            {(p.personalPhotoOnly
              ? ([["upload", "我的照片"]] as const)
              : ([
                  ["female", "女模特"],
                  ["male", "男模特"],
                  ["upload", "我的照片"],
                ] as const)
            ).map(([src, label]) => (
              <button
                key={src}
                type="button"
                role="tab"
                aria-selected={selection.source === src}
                disabled={busy || c.submitting}
                className={selection.source === src ? "active" : ""}
                onClick={() => chooseSource(src)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {selection.source === "upload" && (
          <label className="live-upload-inline">
            <Camera size={14} />
            <span>{file ? "已选新照片 · 点击更换" : person ? "更换我的全身照" : "选择本地全身照"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy || c.submitting}
              onChange={(e) => {
                select(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        )}

        <div className="live-control-row">
          <span className="live-control-label">范围</span>
          <div className="live-seg-group" role="tablist" aria-label="试穿范围">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "outfit"}
              className={mode === "outfit" ? "active" : ""}
              onClick={() => setMode("outfit")}
            >
              穿整套
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "single"}
              className={mode === "single" ? "active" : ""}
              onClick={() => setMode("single")}
            >
              换单件
            </button>
          </div>
        </div>

        {p.onChooseGarment && (
          <div className="live-photo-garment-picker">
            <strong>从我的衣橱选衣服</strong>
            {(Object.keys(slotNames) as SlotName[]).map((slot) => {
              const available = p.items.filter((item) => item.category === slotNames[slot]);
              if (!available.length) return null;
              return <label key={slot}>
                <span>{slotNames[slot]}</span>
                <select aria-label={`选择试穿${slotNames[slot]}`} value={p.draft.slots[slot]?.ref_id || ''}
                  disabled={busy || c.submitting || !!active || c.pending}
                  onChange={(event) => { p.onChooseGarment?.(slot, event.target.value); if (event.target.value) setTarget(slot); }}>
                  <option value="">不选择</option>
                  {available.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>;
            })}
            {!p.items.length && <p>衣橱还没有衣服，请先到「衣橱」添加衣物照片，再回来试穿。</p>}
          </div>
        )}

        {slotEntries.length > 0 && (
          <div className="live-garment-strip" aria-label="选择搭配中的单品">
            {slotEntries.map(([slot, ref]) => {
              const g = p.items.find((item) => item.id === ref?.ref_id);
              const isSelected = mode === "outfit" || target === slot;
              const label = g?.name || slotNames[slot as SlotName];
              return (
                <button
                  key={slot}
                  type="button"
                  className={`live-garment-chip${isSelected ? " active" : ""}`}
                  onClick={() => {
                    setMode("single");
                    setTarget(slot as SlotName);
                  }}
                >
                  <div className="live-garment-chip-thumb">
                    {g?.image ? (
                      <img src={g.image} alt={label} referrerPolicy="no-referrer" />
                    ) : (
                      <span>{slotNames[slot as SlotName]}</span>
                    )}
                  </div>
                  <strong>{label}</strong>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!p.enabled && (
        <p className="live-stale" role="status">照片试穿服务暂未开启，请联系管理员。你仍可选择照片和衣服进行预览。</p>
      )}
      {(error || message) && (
        <p
          className={error ? "live-stale" : "live-tryon-hint"}
          role={error ? "alert" : "status"}
        >
          {error || message}
        </p>
      )}

      {/* Single Clear Primary CTA */}
      <button
        type="button"
        className="live-primary-cta"
        disabled={
          !p.enabled ||
          (selection.source === "upload" &&
            !file &&
            (!person || selection.pendingUpload)) ||
          busy ||
          c.submitting ||
          !!active ||
          c.pending ||
          !slotEntries.length
        }
        onClick={() => void generate()}
      >
        <Sparkles size={16} />
        {busy || active
          ? "正在生成上身效果…"
          : result
            ? "重新生成上身效果"
            : "生成上身效果"}
      </button>

      {(c.task || c.pending || c.error || c.submitting) && <TaskStatus controller={c} />}

      <p className="live-tryon-footnote">
        点击生成后，所选照片将上传用于本次试穿。效果仅供搭配参考，实际版型请结合尺码建议。
      </p>
    </div>
  );
}
