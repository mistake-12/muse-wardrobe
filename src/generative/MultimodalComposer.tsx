import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowUp,
  CalendarDays,
  Camera,
  Check,
  Image as ImageIcon,
  Link2,
  Mic,
  MicOff,
  Plus,
  Ruler,
  ScanSearch,
  Share2,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import {
  MULTIMODAL_INTENTS as CANONICAL_MULTIMODAL_INTENTS,
  MULTIMODAL_INTENT_META,
  type LumiComposerSubmit,
  type MultimodalAttachment,
  type MultimodalIntent,
} from '../types/muse2';
import {
  formatCents,
  parseSharedInput,
  sanitizePlainText,
  type ParsedShareLink,
} from './utils';
import './generative.css';

export type ComposerAttachmentItem = MultimodalAttachment & {
  file?: File;
  sharedLink?: ParsedShareLink;
  isDemoSample?: boolean;
};

export type MultimodalSubmission = Omit<LumiComposerSubmit, 'attachments'> & {
  intent: MultimodalIntent | 'text';
  attachments: ComposerAttachmentItem[];
  sharedLink?: ParsedShareLink;
  voiceTranscript?: string;
};

export type MultimodalIntentSpec = {
  id: MultimodalIntent;
  label: string;
  shortLabel: string;
  shortDesc: string;
  placeholder: string;
  defaultPrompt: string;
  accepts: 'image' | 'link' | 'voice';
  sampleLabel?: string;
  samplePreviewUrl?: string;
};

const INTENT_EXTRAS: Record<
  MultimodalIntent,
  {
    shortDesc: string;
    defaultPrompt: string;
    sampleLabel?: string;
    samplePreviewUrl?: string;
  }
> = {
  selfie_critique: {
    shortDesc: '今日上身点评与局部微调',
    defaultPrompt: '帮我评价一下这套自拍穿搭，比例和配色有哪些可微调的地方？',
    sampleLabel: '示例自拍 · 燕麦西装日常',
    samplePreviewUrl: '/assets/models/female.png',
  },
  outfit_screenshot_replicate: {
    shortDesc: '拆解配色比例，用我的衣橱复刻',
    defaultPrompt: '请拆解这张穿搭截图的配色与轮廓，先用我的现有衣橱复刻。',
    sampleLabel: '示例穿搭图 · 都市通勤风',
    samplePreviewUrl: '/images/editorial.jpg',
  },
  product_image_evaluate: {
    shortDesc: '检查衣橱增益、重复款与买它之后',
    defaultPrompt: '帮我判断这件商品值不值得买，和我的衣橱有没有重复，买它之后能搭几套？',
    sampleLabel: '示例商品图 · 午夜蓝廓形外套',
    samplePreviewUrl: '/assets/garments/navy.png',
  },
  xhs_link_extract: {
    shortDesc: '识别博主笔记风格元素并匹配衣橱',
    defaultPrompt: '提取这篇小红书笔记的核心风格与单品公式，并用我的衣橱复刻。',
  },
  taobao_link_size_tryon: {
    shortDesc: '对比参考衣尺码差值并准备虚拟试穿',
    defaultPrompt: '帮我查这件商品的推荐尺码、对比我的参考衣，并看看买它之后怎么搭与上身效果。',
  },
  closet_photo_batch_intake: {
    shortDesc: '一次识别多件单品草稿等待确认入库',
    defaultPrompt: '请帮我批量识别这张衣柜照片中的单品，生成待确认入库清单。',
    sampleLabel: '示例衣柜照 · 冬季基础款',
    samplePreviewUrl: '/images/wardrobe-essentials.png',
  },
  schedule_screenshot_plan: {
    shortDesc: '按周日程或出差行程自动排期',
    defaultPrompt: '根据我的日程安排，帮我规划每天的穿搭与行李复用清单。',
    sampleLabel: '示例日程 · 本周见客户与周末行程',
    samplePreviewUrl: '/images/city.jpg',
  },
  voice_input: {
    shortDesc: '自然说出场合、预算或局部换款',
    defaultPrompt: '明天下午见客户会下雨，保留我的黑西裤，外套预算 300 以内，给我三套方案。',
  },
};

export const MULTIMODAL_INTENT_SPECS: MultimodalIntentSpec[] =
  CANONICAL_MULTIMODAL_INTENTS.map((id) => ({
    id,
    label: MULTIMODAL_INTENT_META[id].label,
    shortLabel: MULTIMODAL_INTENT_META[id].shortLabel,
    placeholder: MULTIMODAL_INTENT_META[id].placeholder,
    accepts: MULTIMODAL_INTENT_META[id].accepts,
    ...INTENT_EXTRAS[id],
  }));

export const DEFAULT_SCENARIO_CHIPS = [
  '明天见客户三套方案',
  '黑色西裤混合搭配+买它之后',
  '山系穿搭深度研究',
  '东京5天7件行李打包',
  '≤500元深棕皮衣长期委托',
];

const DEMO_SHARE_SAMPLES = [
  {
    label: '小红书 · 冬季极简通勤笔记',
    raw: '「冬季短外套+黑西裤显高通勤公式」 https://www.xiaohongshu.com/explore/67a1b2c3d4e5f6a7b8c9d0e1',
  },
  {
    label: '淘宝 · ¥219 藏蓝短款羊毛外套',
    raw: '【淘宝】极简短款藏蓝毛呢外套 ¥219 https://item.taobao.com/item.htm?id=784512369012',
  },
  {
    label: '天猫 · ¥469 复古深棕皮衣',
    raw: '【天猫】复古宽松深棕皮衣夹克 ¥469 https://detail.tmall.com/item.htm?id=819204561128',
  },
];

const SIMULATED_VOICE_SAMPLES = [
  '保留黑西裤，换一件 300 元以内的藏蓝短外套',
  '太正式了，帮我换一件更适合周末步行的休闲外套',
  '明天 12 到 19 度下午有小雨，下午有项目汇报怎么穿',
];

type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function createSpeechRecognition(): BrowserSpeechRecognition | null {
  if (typeof window === 'undefined') return null;
  const ctor =
    (window as unknown as Record<string, new () => BrowserSpeechRecognition>)
      .SpeechRecognition ||
    (window as unknown as Record<string, new () => BrowserSpeechRecognition>)
      .webkitSpeechRecognition;
  if (!ctor) return null;
  try {
    return new ctor();
  } catch {
    return null;
  }
}

function intentIcon(id: MultimodalIntent) {
  switch (id) {
    case 'selfie_critique':
      return <Camera size={15} />;
    case 'outfit_screenshot_replicate':
      return <Sparkles size={15} />;
    case 'product_image_evaluate':
      return <ShoppingBag size={15} />;
    case 'xhs_link_extract':
      return <Link2 size={15} />;
    case 'taobao_link_size_tryon':
      return <Ruler size={15} />;
    case 'closet_photo_batch_intake':
      return <ScanSearch size={15} />;
    case 'schedule_screenshot_plan':
      return <CalendarDays size={15} />;
    case 'voice_input':
      return <Mic size={15} />;
  }
}

export type MultimodalComposerProps = {
  value?: string;
  onChange?: (next: string) => void;
  onSubmit: (submission: MultimodalSubmission) => void | Promise<void>;
  disabled?: boolean;
  busy?: boolean;
  placeholder?: string;
  scenarioChips?: string[];
  defaultDrawerOpen?: boolean;
  defaultShareSheetOpen?: boolean;
  maxLength?: number;
};

export function MultimodalComposer({
  value,
  onChange,
  onSubmit,
  disabled = false,
  busy = false,
  placeholder,
  scenarioChips = DEFAULT_SCENARIO_CHIPS,
  defaultDrawerOpen = false,
  defaultShareSheetOpen = false,
  maxLength = 2000,
}: MultimodalComposerProps) {
  const [internalText, setInternalText] = useState('');
  const text = value !== undefined ? value : internalText;
  const setText = (next: string) => {
    if (value === undefined) setInternalText(next);
    onChange?.(next);
  };

  const [drawerOpen, setDrawerOpen] = useState(defaultDrawerOpen);
  const [shareOpen, setShareOpen] = useState(defaultShareSheetOpen);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceFallbackNotice, setVoiceFallbackNotice] = useState('');
  const [activeIntent, setActiveIntent] = useState<MultimodalIntent | null>(null);
  const [attachments, setAttachments] = useState<ComposerAttachmentItem[]>([]);
  const [shareDraft, setShareDraft] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const pendingFileIntentRef = useRef<MultimodalIntent>('selfie_critique');

  const parsedShare = parseSharedInput(shareDraft);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const currentSpec = activeIntent
    ? MULTIMODAL_INTENT_SPECS.find((item) => item.id === activeIntent)
    : undefined;

  const handleIntentClick = (spec: MultimodalIntentSpec) => {
    setActiveIntent(spec.id);
    if (spec.accepts === 'link') {
      setShareOpen(true);
      setVoiceOpen(false);
      return;
    }
    if (spec.accepts === 'voice') {
      setVoiceOpen(true);
      setShareOpen(false);
      setDrawerOpen(false);
      return;
    }
    pendingFileIntentRef.current = spec.id;
    if (!text.trim()) {
      setText(spec.defaultPrompt);
    }
    setShareOpen(false);
    setVoiceOpen(false);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const intent = pendingFileIntentRef.current;
    const spec = MULTIMODAL_INTENT_SPECS.find((item) => item.id === intent);
    const previewUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(file)
        : undefined;
    const attachment: ComposerAttachmentItem = {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      intent,
      label: sanitizePlainText(file.name, 36) || spec?.shortLabel || '已选图片',
      previewUrl,
      sourcePlatform: intent === 'selfie_critique' ? 'camera' : 'album',
      file,
    };
    setAttachments((prev) => [...prev.slice(-3), attachment]);
    setDrawerOpen(false);
    textareaRef.current?.focus();
  };

  const attachDemoSample = (spec: MultimodalIntentSpec) => {
    const attachment: ComposerAttachmentItem = {
      id: `sample-${spec.id}-${Date.now()}`,
      intent: spec.id,
      label: spec.sampleLabel || `${spec.shortLabel}（示例图）`,
      previewUrl: spec.samplePreviewUrl,
      sourcePlatform: 'album',
      isDemoSample: true,
    };
    setAttachments((prev) => [
      ...prev.filter((item) => item.intent !== spec.id).slice(-3),
      attachment,
    ]);
    if (!text.trim()) {
      setText(spec.defaultPrompt);
    }
    setActiveIntent(spec.id);
    setDrawerOpen(false);
    textareaRef.current?.focus();
  };

  const applySharedLink = () => {
    const parsed = parseSharedInput(shareDraft);
    if (!parsed) return;
    const label =
      parsed.platform === 'xiaohongshu'
        ? `小红书 · ${parsed.extractedTitle || (parsed.noteId ? `#${parsed.noteId.slice(0, 8)}` : '分享笔记')}`
        : `${parsed.platform === 'tmall' ? '天猫' : '淘宝'} · ${
            parsed.extractedTitle || (parsed.itemId ? `#${parsed.itemId}` : '分享商品')
          }${parsed.extractedPriceFen ? ` ${formatCents(parsed.extractedPriceFen)}` : ''}`;

    const attachment: ComposerAttachmentItem = {
      id: `link-${Date.now()}`,
      intent: parsed.suggestedIntent,
      label: sanitizePlainText(label, 48),
      externalUrl: parsed.canonicalUrl || parsed.url || undefined,
      sourcePlatform: parsed.platform === 'xiaohongshu' ? 'xiaohongshu' : 'taobao',
      parsedRefId: parsed.noteId || parsed.itemId,
      sharedLink: parsed,
    };
    setAttachments((prev) => [
      ...prev.filter((item) => !item.sharedLink),
      attachment,
    ]);
    setActiveIntent(parsed.suggestedIntent);
    if (!text.trim()) {
      const targetSpec = MULTIMODAL_INTENT_SPECS.find(
        (item) => item.id === parsed.suggestedIntent,
      );
      setText(targetSpec?.defaultPrompt || parsed.summary);
    }
    setShareDraft('');
    setShareOpen(false);
    setDrawerOpen(false);
    textareaRef.current?.focus();
  };

  const toggleVoice = () => {
    if (voiceListening) {
      recognitionRef.current?.stop();
      setVoiceListening(false);
      return;
    }
    const recognition = createSpeechRecognition();
    if (!recognition) {
      setVoiceFallbackNotice(
        '当前浏览器不支持原生语音识别，可直接点选下方模拟语音转写句，或键盘输入。',
      );
      setVoiceOpen(true);
      return;
    }
    setVoiceFallbackNotice('');
    recognition.lang = 'zh-CN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        parts.push(event.results[i][0]?.transcript || '');
      }
      const transcript = parts.join('').trim();
      if (transcript) {
        setText(transcript);
        setActiveIntent('voice_input');
      }
    };
    recognition.onerror = () => {
      setVoiceListening(false);
      setVoiceFallbackNotice(
        '麦克风权限未开启或语音服务不可用，可使用下方模拟转写句继续体验。',
      );
    };
    recognition.onend = () => {
      setVoiceListening(false);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setVoiceListening(true);
      setVoiceOpen(true);
    } catch {
      setVoiceListening(false);
      setVoiceFallbackNotice(
        '未能启动麦克风录音，可使用下方模拟语音短句继续体验。',
      );
    }
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || disabled || busy) return;
    const linkAttachment = attachments.find((item) => item.sharedLink);
    const resolvedIntent: MultimodalIntent | 'text' =
      activeIntent || attachments[0]?.intent || 'text';
    const submissionText =
      trimmed ||
      currentSpec?.defaultPrompt ||
      linkAttachment?.sharedLink?.summary ||
      '帮我分析这条穿搭素材';

    const deepResearch = /深度研究|deep research/i.test(submissionText);

    await onSubmit({
      text: submissionText,
      intent: resolvedIntent,
      attachments: [...attachments],
      sharedLink: linkAttachment?.sharedLink,
      voiceTranscript: resolvedIntent === 'voice_input' ? submissionText : undefined,
      deepResearch,
    });
    setText('');
    setAttachments([]);
    setActiveIntent(null);
    setDrawerOpen(false);
    setShareOpen(false);
    setVoiceOpen(false);
  };

  return (
    <div className="gen-composer" data-testid="multimodal-composer">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {scenarioChips.length > 0 && (
        <div className="gen-composer-chips" aria-label="快捷穿搭场景">
          {scenarioChips.map((chip) => (
            <button
              key={chip}
              type="button"
              className="gen-btn gen-btn--sm gen-btn--soft"
              disabled={disabled || busy}
              onClick={() => {
                setText(chip);
                textareaRef.current?.focus();
              }}
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Share-to-MUSE Sheet */}
      {shareOpen && (
        <div
          className="gen-share-sheet"
          role="region"
          aria-label="从外部应用分享给 MUSE"
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div>
              <span className="gen-card-kicker">
                <Share2 size={11} /> SHARE TO MUSE
              </span>
              <strong style={{ display: 'block', fontSize: 13.5, marginTop: 2 }}>
                从外部应用分享给 MUSE
              </strong>
            </div>
            <button
              type="button"
              className="gen-btn gen-btn--ghost gen-btn--sm"
              aria-label="关闭分享面板"
              onClick={() => setShareOpen(false)}
            >
              <X size={15} />
            </button>
          </div>

          <input
            type="text"
            className="gen-share-input"
            aria-label="粘贴小红书或淘宝分享链接"
            placeholder="粘贴小红书笔记链接、淘宝/天猫链接或分享口令…"
            value={shareDraft}
            onChange={(event) => setShareDraft(event.target.value)}
          />

          <div className="gen-badge-row">
            {DEMO_SHARE_SAMPLES.map((sample) => (
              <button
                key={sample.label}
                type="button"
                className="gen-btn gen-btn--sm"
                onClick={() => setShareDraft(sample.raw)}
              >
                {sample.label}
              </button>
            ))}
          </div>

          {parsedShare ? (
            <div
              className="gen-editorial-note"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <span
                  className="gen-pill gen-pill--candidate gen-tabular"
                  style={{ marginBottom: 4 }}
                >
                  {parsedShare.platform === 'xiaohongshu'
                    ? '小红书'
                    : parsedShare.platform === 'tmall'
                      ? '天猫'
                      : '淘宝'}
                  {parsedShare.extractedPriceFen
                    ? ` · ${formatCents(parsedShare.extractedPriceFen)}`
                    : ''}
                </span>
                <div style={{ fontSize: 12, color: 'var(--gen-ink)' }}>
                  {parsedShare.summary}
                </div>
              </div>
              <button
                type="button"
                className="gen-btn gen-btn--primary gen-btn--sm"
                onClick={applySharedLink}
              >
                <Check size={13} />
                导入 Lumi
              </button>
            </div>
          ) : (
            shareDraft.trim().length > 0 && (
              <p className="gen-card-subtitle" style={{ margin: 0 }}>
                暂未识别为小红书或淘宝链接，可检查链接格式或点上方示例体验。
              </p>
            )
          )}
        </div>
      )}

      {/* Voice Input Panel (Web Speech API + Graceful Simulated Fallback) */}
      {voiceOpen && (
        <div className="gen-share-sheet" role="region" aria-label="语音输入面板">
          <div className="gen-voice-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              {voiceListening ? <Mic size={15} /> : <MicOff size={15} />}
              <span>
                {voiceListening
                  ? '正在聆听你的穿搭想法…'
                  : '语音输入 · 支持自然说出场合、预算与换款'}
              </span>
            </div>
            <div className="gen-badge-row">
              <button
                type="button"
                className="gen-btn gen-btn--wine gen-btn--sm"
                onClick={toggleVoice}
              >
                {voiceListening ? '停止录音' : '开始说话'}
              </button>
              <button
                type="button"
                className="gen-btn gen-btn--ghost gen-btn--sm"
                aria-label="关闭语音面板"
                onClick={() => {
                  recognitionRef.current?.stop();
                  setVoiceListening(false);
                  setVoiceOpen(false);
                }}
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {voiceFallbackNotice && (
            <p className="gen-card-subtitle" style={{ margin: 0 }}>
              {voiceFallbackNotice}
            </p>
          )}

          <div>
            <span className="gen-card-kicker" style={{ marginBottom: 6 }}>
              快捷语音示例
            </span>
            <div className="gen-badge-row" style={{ marginTop: 6 }}>
              {SIMULATED_VOICE_SAMPLES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  className="gen-btn gen-btn--sm"
                  onClick={() => {
                    setText(phrase);
                    setActiveIntent('voice_input');
                    setVoiceOpen(false);
                    textareaRef.current?.focus();
                  }}
                >
                  “{phrase}”
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Clean 4-Action Compact Tray (ChatGPT / Gemini style) */}
      {drawerOpen && (
        <div
          role="region"
          aria-label="快捷输入工具"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 8,
            padding: '10px 8px',
            marginBottom: 8,
            borderRadius: 18,
            background: '#f8f9fb',
            border: '1px solid #eceef2',
          }}
        >
          {[
            {
              id: 'selfie_critique' as MultimodalIntent,
              label: '传穿搭图',
              icon: <Camera size={18} />,
              mode: 'file' as const,
            },
            {
              id: 'closet_photo_batch_intake' as MultimodalIntent,
              label: '拍衣橱',
              icon: <ScanSearch size={18} />,
              mode: 'file' as const,
            },
            {
              id: 'product_image_evaluate' as MultimodalIntent,
              label: '查单品图',
              icon: <ShoppingBag size={18} />,
              mode: 'file' as const,
            },
            {
              id: 'xhs_link_extract' as MultimodalIntent,
              label: '贴链接',
              icon: <Link2 size={18} />,
              mode: 'link' as const,
            },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveIntent(item.id);
                setDrawerOpen(false);
                if (item.mode === 'link') {
                  setShareOpen(true);
                } else {
                  pendingFileIntentRef.current = item.id;
                  fileInputRef.current?.click();
                }
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '10px 4px',
                borderRadius: 14,
                border: '1px solid #eef0f4',
                background: '#ffffff',
                color: '#1f242c',
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  background: '#eef5ff',
                  color: '#2563eb',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {item.icon}
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 500, color: '#344054' }}>
                {item.label}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Active Attachment Pills */}
      {attachments.length > 0 && (
        <div className="gen-attachment-strip" aria-label="已附带素材">
          {attachments.map((item) => (
            <span key={item.id} className="gen-attachment-pill">
              <span>{item.label}</span>
              {item.isDemoSample && (
                <small style={{ opacity: 0.75 }}>示例</small>
              )}
              <button
                type="button"
                aria-label={`移除 ${item.label}`}
                style={{
                  border: 0,
                  background: 'transparent',
                  color: 'inherit',
                  padding: 0,
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                }}
                onClick={() =>
                  setAttachments((prev) => prev.filter((a) => a.id !== item.id))
                }
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Main Composer Input Bar */}
      <form
        className="gen-composer-bar"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        <button
          type="button"
          className={`gen-composer-icon-btn ${drawerOpen ? 'is-active' : ''}`}
          aria-label="展开更多输入方式"
          aria-expanded={drawerOpen}
          title="传图、选衣橱或粘贴链接"
          disabled={disabled}
          onClick={() => {
            setDrawerOpen((prev) => !prev);
            setShareOpen(false);
            setVoiceOpen(false);
          }}
        >
          <Plus size={18} />
        </button>

        <textarea
          ref={textareaRef}
          className="gen-composer-textarea"
          rows={1}
          maxLength={maxLength}
          disabled={disabled}
          aria-label="告诉 Lumi 你的穿搭需求"
          placeholder={
            placeholder ||
            currentSpec?.placeholder ||
            '问 Lumi 今天穿什么…'
          }
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            event.target.style.height = 'auto';
            const nextH = Math.min(104, event.target.scrollHeight);
            event.target.style.height = `${nextH}px`;
            event.target.style.overflowY = event.target.scrollHeight > 104 ? 'auto' : 'hidden';
          }}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void handleSubmit();
            }
          }}
        />

        <button
          type="button"
          className={`gen-composer-icon-btn ${voiceListening || voiceOpen ? 'is-active' : ''}`}
          aria-label="语音输入"
          title="语音输入"
          disabled={disabled}
          onClick={() => {
            setVoiceOpen((prev) => !prev);
            setDrawerOpen(false);
            setShareOpen(false);
          }}
        >
          <Mic size={17} />
        </button>

        <button
          type="submit"
          className="gen-composer-send"
          aria-label="发送给 Lumi"
          disabled={disabled || busy || (!text.trim() && attachments.length === 0)}
        >
          <ArrowUp size={16} />
        </button>
      </form>
    </div>
  );
}

export default MultimodalComposer;
