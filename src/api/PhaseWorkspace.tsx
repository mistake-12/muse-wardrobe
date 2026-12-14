import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, errorMessage, type Api, type Me } from './client';
import {
  ReplyBlockRenderer,
  type OrderedReply,
  type OutfitCardEntity,
  type ProductCardEntity,
  type DispatchedCardActionEvent,
} from '../features/dynamic-cards';
import {
  FiveEntryShell,
  ColdStartQuizView,
  createWorkspaceStore,
  type ColdStartSignal,
} from '../features/workspace-nav';
import {
  LiveTryOnMirror,
  createIkawnBackendApi,
} from '../features/tryon-ikawn';
import {
  SizeChartUploadPanel,
  type MerchantSizeChart,
} from '../features/fit-studio';
import './phase.css';

type Props = { api: Api; me: Me; allowSample: boolean; onClassic: () => void };
type Turn = { prompt: string; reply: OrderedReply };
type Context = {
  head?: string;
  active?: string;
  owned?: string;
  versions?: string[];
  selected?: string;
  visibleTurnId?: string;
  plan?: { day: string; versionId: string };
};
type History = {
  turns: Turn[];
  context: Context;
  garments: { id: string; name: string; availability: string }[];
};
type Signals = {
  signals: Record<string, ColdStartSignal>;
  explorationRatio: number;
};
const examples = [
  '明天通勤，围绕黑裤搭，想买件外套，300 以内',
  '为什么推荐短款？',
  '裤子不动，换便宜的',
  '看第二件的尺码',
  '买它之后还能怎么穿？',
  '先不买，明天穿 A',
  '明天灰夹克配黑裤要不要把针织衫塞进去？',
];
export function PhaseWorkspace(props: Props) {
  const [sample, setSample] = useState(props.allowSample);
  return (
    <Workspace
      key={String(sample)}
      {...props}
      sample={sample}
      toggle={() => setSample(!sample)}
    />
  );
}
function Workspace({
  api,
  me,
  allowSample,
  sample,
  toggle,
  onClassic,
}: Props & { sample: boolean; toggle: () => void }) {
  const [store] = useState(() =>
    createWorkspaceStore({
      activeTab: 'lumi',
      archBadge: {
        arch: 'arch-a',
        archLabel: 'MUSE-A · arch-a',
        buildId: 'arch-a-i0-v1',
        apiEndpoint: 'http://127.0.0.1:8887/api/v1',
        appOrigin: location.origin,
        verified: false,
        dbTarget: 'arch-a',
      },
    }),
  );
  const [path, setPath] = useState(''),
    [data, setData] = useState<History>({
      turns: [],
      context: {},
      garments: [],
    });
  const [signals, setSignals] = useState<Signals>(),
    [busy, setBusy] = useState(false),
    [input, setInput] = useState(''),
    [notice, setNotice] = useState(''),
    [conflict, setConflict] = useState(false);
  const [chart, setChart] = useState<MerchantSizeChart>(),
    [target, setTarget] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const backend = useMemo(
    () => createIkawnBackendApi({ csrfToken: me.csrf_token }),
    [me.csrf_token],
  );
  const ctx = data.context;
  const entities = useMemo(
    () =>
      Object.assign(
        {},
        ...data.turns.map((t) => t.reply.entities),
      ) as OrderedReply['entities'],
    [data],
  );
  const look = (id?: string) =>
    id && entities[id]?.kind === 'OutfitCard'
      ? (entities[id] as OutfitCardEntity)
      : undefined;
  const products = useMemo(
    () =>
      data.turns
        .flatMap((t) => Object.values(t.reply.entities))
        .filter((e): e is ProductCardEntity => e.kind === 'ProductCard'),
    [data.turns],
  );
  const selected = products.find((p) => p.entityId === ctx.selected);
  const active = look(ctx.active ?? ctx.owned);
  useEffect(() => {
    let current = true;
    async function init() {
      const c = await api.post<{ id: string }>('/conversations', { sample });
      const url = '/conversations/' + c.id + '/turns';
      const h = await api.get<History>(url);
      if (current) {
        setPath(url);
        setData(h);
      }
    }
    void init().catch((e) => {
      if (current) setNotice(errorMessage(e));
    });
    void api
      .post<Signals>('/community/signals', {})
      .then((s) => {
        if (current) setSignals(s);
      })
      .catch((e) => {
        if (current) setNotice(errorMessage(e));
      });
    return () => {
      current = false;
    };
  }, [api, sample]);
  useEffect(() => {
    store.setActiveLook(
      active?.lookId ?? null,
      active?.lookVersionId ?? null,
      selected
        ? {
            productId: selected.itemId,
            title: selected.productTitle,
            ownershipStatus: 'candidate',
          }
        : null,
    );
    setChart(undefined);
  }, [active, selected, store]);
  useEffect(() => {
    if (data.turns.length) end.current?.scrollIntoView({ block: 'end' });
  }, [data.turns.length]);
  const sync = async () => {
    try {
      if (!path) {
        location.reload();
        return;
      }
      setData(await api.get<History>(path));
      setConflict(false);
      setNotice('');
    } catch (e) {
      setNotice(errorMessage(e));
    }
  };
  async function send(
    prompt: string,
    extra: Record<string, string | undefined> = {},
  ) {
    if (!path || busy || conflict || !prompt.trim()) return;
    setBusy(true);
    setNotice('');
    store.selectTab('lumi');
    try {
      const t = await api.post<
        Turn & { context: Context; held?: boolean; message?: string }
      >(path, {
        prompt,
        baseVersion: ctx.head,
        visibleTurnId: ctx.visibleTurnId,
        ...extra,
      });
      if (t.held) setNotice(t.message ?? '保留当前版本');
      else if (t.reply.seq !== data.turns.length + 1) await sync();
      else
        setData((d) => ({ ...d, context: t.context, turns: [...d.turns, t] }));
      setInput('');
    } catch (e) {
      setConflict(e instanceof ApiError && e.status === 409);
      setNotice(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function action(event: DispatchedCardActionEvent) {
    const id = event.targetRef,
      productId =
        look(id)?.slots.find((s) => s.sourceKind === 'candidate')?.itemId ?? id;
    switch (event.actionId) {
      case 'compare':
        void send('比较版本');
        break;
      case 'revert_version':
        void send('切回 v1', { versionId: ctx.versions?.[0] });
        break;
      case 'revise_cheaper':
        void send(examples[2], { baseVersion: id });
        break;
      case 'expand_after_purchase':
        void send(examples[4], { productId });
        break;
      case 'recommend_size':
        void send('看商品尺码', { productId });
        break;
      case 'schedule_tomorrow_owned':
        if (window.confirm('只安排明天穿这套自有搭配？'))
          void send(examples[5], { versionId: id });
        break;
      case 'request_tryon':
      case 'upload_size_chart_image': {
        const mirror = event.actionId === 'request_tryon';
        setTarget(id);
        setChart(undefined);
        store.openModal({
          kind: mirror ? 'tryon' : 'size',
          title: mirror ? '模拟试穿' : '尺码与合身',
          previewLookVersionId: look(id)?.lookVersionId,
        });
        break;
      }
    }
  }
  const render = (t: Turn) => (
    <ReplyBlockRenderer
      reply={t.reply}
      onAction={action}
      workspaceContext={{
        origin: 'lumi',
        lookVersionId: active?.lookVersionId,
        selectedProductId: ctx.selected,
      }}
    />
  );
  const controls = (
    <div className="phase-row">
      {allowSample && (
        <button disabled={busy} onClick={toggle}>
          {sample ? '使用我的衣橱' : '打开样例衣橱'}
        </button>
      )}
      <button onClick={onClassic}>衣橱管理与原工作台</button>
    </div>
  );
  const lastPlan = [...data.turns]
    .reverse()
    .find((t) =>
      t.reply.blocks.some(
        (b) =>
          b.kind === 'card' &&
          b.type === 'CalendarCard' &&
          t.reply.entities[b.entityRef ?? '']?.title === '明日安排',
      ),
    );
  const lumi = (
    <section className="phase-page">
      <header>
        <span className="wn-eyebrow">
          {sample ? '离线样例 · 不影响个人衣橱' : '个人衣橱 · 本地提案'}
        </span>
        <h1>Lumi</h1>
        {controls}
      </header>
      {!data.turns.length && (
        <p>告诉我明天要去哪儿、想保留哪件衣服，也可以从下面开始。</p>
      )}
      {data.turns.map((t) => (
        <article key={t.reply.turnId}>
          <p className="phase-question">{t.prompt}</p>
          {render(t)}
        </article>
      ))}
      <div ref={end} />
      <footer>
        {notice && (
          <div role="status">
            {notice} <button onClick={() => void sync()}>同步最新版</button>
          </div>
        )}
        <div className="phase-row">
          {ctx.versions?.map((id, i) => (
            <button
              key={id}
              aria-pressed={id === ctx.active}
              onClick={() => void send('切回 v' + (i + 1), { versionId: id })}
            >
              v{i + 1} ·{' '}
              {look(id)?.newSpendMinor == null
                ? '待确认'
                : '¥' + Number(look(id)?.newSpendMinor) / 100}
            </button>
          ))}
          {examples.map((q) => (
            <button
              key={q}
              disabled={!path || busy || conflict}
              onClick={() => void send(q)}
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <input
            aria-label="向 Lumi 提问"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="说说你的穿搭想法…"
            maxLength={1500}
          />
          <button disabled={!path || busy || conflict}>
            {busy ? '正在核对…' : '发送'}
          </button>
        </form>
      </footer>
    </section>
  );
  return (
    <FiveEntryShell
      store={store}
      tabOverrides={{
        lumi,
        today: (
          <section className="phase-page">
            <h1>今日</h1>
            <p>今天的搭配保持不变。</p>
            {lastPlan ? (
              render(lastPlan)
            ) : (
              <button onClick={() => store.selectTab('lumi')}>
                去 Lumi 规划明天
              </button>
            )}
            {controls}
          </section>
        ),
        wardrobe: (
          <section className="phase-page">
            <h1>{sample ? '样例衣橱' : '我的衣橱'}</h1>
            {data.garments.map((g) => (
              <p key={g.id}>
                {g.name} ·{' '}
                {g.availability === 'available' ? '可穿' : '暂不可用'}
              </p>
            ))}
            <button onClick={() => void send('衣橱诊断与五天差旅')}>
              诊断与五天打包
            </button>
            {controls}
          </section>
        ),
        discover: (
          <section className="phase-page">
            <h1>发现</h1>
            {signals && (
              <ColdStartQuizView
                initialSignals={signals.signals}
                initialExplorationRatio={signals.explorationRatio}
                onConfirmSave={(payload) =>
                  void api
                    .post<Signals>('/community/signal-save', payload)
                    .then((s) => {
                      setSignals(s);
                      setNotice('兴趣已保存');
                    })
                    .catch((e) => setNotice(errorMessage(e)))
                }
              />
            )}
            <p role="status">{notice}</p>
          </section>
        ),
        profile: (
          <section className="phase-page">
            <h1>{me.display_name}</h1>
            <p>探索比例 {signals?.explorationRatio ?? 35}%</p>
            {controls}
          </section>
        ),
      }}
      renderModalContent={({ kind, onClose, onSwitchModal }) => {
        const outfit = look(target) ?? active;
        const item = products.find((p) => p.entityId === target) ?? selected;
        if (kind === 'tryon' && outfit)
          return (
            <LiveTryOnMirror
              key={outfit.lookVersionId}
              mode="mock"
              backendApi={backend}
              subject={{
                personRefId: 'sample',
                label: '示例人物',
                sourceKind: 'example_female',
                safetyVerified: true,
              }}
              activeWorkspaceLookVersionId={outfit.lookVersionId}
              candidates={outfit.slots.map((s) => ({
                ...s,
                referenceImage: 'mock:' + s.itemId,
                lookVersionId: outfit.lookVersionId,
                lookRevision: outfit.revision,
              }))}
              onBack={onClose}
              onOpenFitStudio={(s) => {
                setTarget(s.itemId);
                onSwitchModal('size', '尺码与合身');
              }}
            />
          );
        if (kind === 'size' && item)
          return (
            <>
              <SizeChartUploadPanel
                key={item.itemId}
                reason="missing_chart"
                currentSku={{
                  itemId: item.itemId,
                  productTitle: item.productTitle,
                  category: 'coat',
                }}
                onSubmitManualChart={setChart}
              />
              {chart?.itemId === item.itemId && (
                <p>本次预览已录入 {chart.rows.length} 行，尚未保存。</p>
              )}
            </>
          );
        if (kind === 'look_compare')
          return (
            <button
              onClick={() => {
                onClose();
                void send('比较版本');
              }}
            >
              比较版本
            </button>
          );
        return <p>{item?.productTitle ?? '请先在 Lumi 中选择候选款。'}</p>;
      }}
    />
  );
}
