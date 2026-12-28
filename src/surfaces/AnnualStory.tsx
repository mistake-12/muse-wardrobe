import { WearGallery } from './WearGallery';
import { useState, useRef } from 'react';
import type { Report } from './MemoryWorkspace';
import './AnnualStory.css';

type Finding = Report['findings'][number];
type Save = (f: Finding, edit?: string | null) => Promise<void>;
export function Choice({
  f,
  save,
  busy,
}: {
  f: Finding;
  save: Save;
  busy: boolean;
}) {
  const category =
    f.type === 'color'
      ? '常穿色系'
      : f.type === 'silhouette'
        ? '常穿廓形'
        : '常穿单品';
  const [edit, show] = useState(false),
    [value, type] = useState(
      f.profile_statement?.replace(
        /^(常穿色系|常穿廓形|常穿单品|喜欢) · /,
        '',
      ) ?? '',
    );
  return (
    <div className="journal-choice">
      <div>
        <b>{f.label}</b> · {f.count} 次实穿
      </div>
      {f.profile_statement ? (
        <>
          <p>已记住　{f.profile_statement}</p>
          {edit ? (
            <>
              <span>{category} · 填写衣橱中的名称或关键词</span>
              <input
                aria-label="更正风格偏好"
                maxLength={160}
                value={value}
                onChange={(e) => type(e.target.value)}
              />
              <button
                type="button"
                disabled={busy || !value.trim()}
                onClick={() => {
                  show(false);
                  void save(f, category + ' · ' + value.trim());
                }}
              >
                保存更正
              </button>
              <button type="button" disabled={busy} onClick={() => show(false)}>
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm('移除这条偏好？相关结论也将从报告中隐藏。')
                  )
                    void save(f, null);
                }}
              >
                移除偏好
              </button>
            </>
          ) : (
            f.profile_id && (
              <button type="button" disabled={busy} onClick={() => show(true)}>
                更正或移除
              </button>
            )
          )}
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => save(f)}>
          记住这个偏好 ＋
        </button>
      )}
    </div>
  );
}
export function AnnualStory({
  report,
  page,
  set,
  save,
  busy,
  year,
}: {
  report: Report;
  page: number;
  set: (n: number) => void;
  save: Save;
  busy: boolean;
  year: number;
}) {
  const start = useRef<[number, number] | null>(null);
  const titles = [
    '我的穿搭年鉴',
    '这一年，穿在身上',
    '反复出现的颜色',
    '你的廓形偏好',
    '衣橱里的常客',
    '一起出现的搭配',
    '我的风格名片',
  ];
  const photos = [
    'editorial',
    'city',
    'details',
    'denim',
    'editorial',
    'city',
    'details',
  ];
  const { saved, adopted, worn } = report.counts;
  const top = (type: string) =>
    report.findings
      .filter(
        (f) =>
          f.type === type &&
          !f.evidence_insufficient &&
          !report.evidence_insufficient,
      )
      .sort((a, b) => b.count - a.count)[0];
  const color = top('color'),
    item = top('garment'),
    fit = top('silhouette');
  const focus = page === 2 ? color : page === 3 ? fit : item;
  const dates = focus?.evidence.map((e) => e.date).sort();
  const combo = [color, fit, item].filter((f): f is Finding => !!f);
  const references = combo.map((f) => new Set(f.evidence.map((e) => e.ref)));
  const shared =
    combo.length < 2
      ? []
      : combo[0].evidence.filter((e) =>
          references.every((refs) => refs.has(e.ref)),
        );
  const months = Array.from(
    { length: 12 },
    (_, i) =>
      focus?.evidence.filter((e) => Number(e.date.slice(5, 7)) === i + 1)
        .length ?? 0,
  );
  const move = (n: number) => set(Math.max(0, Math.min(titles.length - 1, n)));
  return (
    <section
      className="annual"
      aria-label="年度穿搭回顾"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.key === 'ArrowRight') move(page + 1);
        if (e.key === 'ArrowLeft') move(page - 1);
      }}
      onTouchStart={(e) => {
        const t = e.touches[0];
        start.current = [t.clientX, t.clientY];
      }}
      onTouchEnd={(e) => {
        if (!start.current) return;
        const t = e.changedTouches[0],
          dx = t.clientX - start.current[0];
        if (
          Math.abs(dx) > 50 &&
          Math.abs(dx) > Math.abs(t.clientY - start.current[1])
        )
          move(page + (dx < 0 ? 1 : -1));
        start.current = null;
      }}
    >
      {page === 0 || page === 6 ? (
        <div className="annual-board" aria-label="年鉴封面示意搭配">
          <div className="annual-look" aria-hidden="true">
            {[
              'statement-items',
              'wardrobe-essentials-cutout',
              'wardrobe-essentials-cutout',
              'products-cutout',
              'wardrobe-essentials-cutout',
            ].map((name, i) => (
              <div
                key={i}
                style={{ backgroundImage: 'url(/images/' + name + '.png)' }}
              />
            ))}
          </div>
          <span>muse.</span>
          <small>示意搭配　/　05 件</small>
        </div>
      ) : (
        <div className="annual-art">
          <img key={page} src={photoUrl(photos[page])} alt="" />
          <strong>MUSE</strong>
          <small>STYLE JOURNAL　 /　 VOL. {year}</small>
        </div>
      )}
      <div className="annual-paper">
        <div className="annual-top">
          <span>年度穿搭回顾　/　{year}</span>
          <span>0{page + 1}　/　07</span>
        </div>
        <div className="annual-track">
          {titles.map((t, i) => (
            <button
              type="button"
              aria-label={t}
              aria-current={page === i ? 'step' : undefined}
              key={t}
              onClick={() => set(i)}
            />
          ))}
        </div>
        <div aria-live="polite">
          <div key={page} className="annual-copy">
            {page === 0 ? (
              <>
                <div className="annual-year">
                  {year}
                  <sup>✳</sup>
                </div>
                <h2>{titles[0]}</h2>
                <p>
                  {worn ? (
                    <>
                      这一年，你确认了 <b>{worn}</b> 次实穿。
                      <br />
                      翻开这一年，看看你反复选择了什么。
                    </>
                  ) : (
                    '这一年还没有确认实穿的记录。'
                  )}
                </p>
              </>
            ) : (
              <>
                <h2>{titles[page]}</h2>
                {page === 1 ? (
                  <>
                    {[
                      ['收藏', saved],
                      ['采纳', adopted],
                      ['确认实穿', worn],
                    ].map(([k, v]) => (
                      <div className="annual-row" key={k}>
                        {k}
                        <em>{v}</em>
                      </div>
                    ))}
                    {report.evidence_insufficient && (
                      <p>实穿证据不足，暂不判断风格。</p>
                    )}
                  </>
                ) : page === 6 ? (
                  <>
                    <p>这些是实穿线索。只把你认可的偏好交给 Lumi。</p>
                    {combo.length === 0 && (
                      <p>跨季证据不足，暂时没有可确认的偏好。</p>
                    )}
                    {combo.map((f) => (
                      <Choice
                        key={f.key + ':' + f.profile_statement}
                        f={f}
                        save={save}
                        busy={busy}
                      />
                    ))}
                  </>
                ) : page === 5 ? (
                  <>
                    {shared.length >= 2 ? (
                      <>
                        <h3>{combo.map((f) => f.label).join(' × ')}</h3>
                        <p>
                          这些元素在同一套穿搭里相遇了 <b>{shared.length}</b>{' '}
                          次。
                        </p>
                        <details>
                          <summary>查看共同实穿记录</summary>
                          <WearGallery events={shared} />
                        </details>
                      </>
                    ) : (
                      <p>没有足够的共同实穿记录，还不能判断你常用的搭配。</p>
                    )}
                  </>
                ) : focus ? (
                  <>
                    <h3>{focus.label}</h3>
                    <p>
                      在你确认的实穿中，
                      {page === 2
                        ? '这个色系出现了'
                        : page === 3
                          ? '这种廓形出现了'
                          : '这件单品出现了'}{' '}
                      <b>{focus.count}</b> 次。
                    </p>
                    <div className="journal-months">
                      {months.map((v, i) => (
                        <div key={i} title={i + 1 + '月 · ' + v + '次'}>
                          <span>{v || ''}</span>
                          <i
                            style={{
                              height:
                                Math.max(2, (46 * v) / Math.max(...months, 1)) +
                                'px',
                              opacity: v ? 1 : 0.18,
                            }}
                          />
                          {i + 1}
                        </div>
                      ))}
                    </div>
                    {dates?.length ? (
                      <small>
                        {dates[0]}　—　{dates[dates.length - 1]}
                      </small>
                    ) : null}
                    <details>
                      <summary>为什么会出现在年鉴里？</summary>
                      <p>
                        至少两次确认实穿，且跨越两个季节。收藏和采纳不计入。
                      </p>
                      <WearGallery events={focus.evidence} />
                    </details>
                  </>
                ) : (
                  <p>
                    跨季实穿证据不足，暂时无法归纳
                    {page === 2
                      ? '年度色系'
                      : page === 3
                        ? '廓形偏好'
                        : '常穿单品'}
                    。
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <div className="annual-nav">
          {page > 0 && (
            <button
              type="button"
              onClick={() => move(page - 1)}
              aria-label="上一页"
            >
              ←
            </button>
          )}
          <button
            type="button"
            onClick={() => move((page + 1) % titles.length)}
          >
            {page === 0 ? '翻开年鉴' : page === 6 ? '再看一次' : '下一页'}　→
          </button>
        </div>
      </div>
    </section>
  );
}

function photoUrl(name: string) {
  return '/images/' + name + '.jpg';
}
