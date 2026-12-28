import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import type { Api, MediaAsset } from '../api/client';
import { errorMessage } from '../api/client';
import { LookGrid, type LookCard } from '../components/StyleContent';
import { MuseSheet } from './MuseSheet';

type SavedImage = { asset: MediaAsset; created_at: string };
type SavedPage = { data: SavedImage[]; next_cursor: string | null };
type Props = {
  open: boolean;
  api: Api;
  outfits: LookCard[];
  items: ComponentProps<typeof LookGrid>['items'];
  renderItem: ComponentProps<typeof LookGrid>['renderItem'];
  onClose: () => void;
  onOpenOutfit: (look: LookCard) => void;
};

/** Fetches retained, owner-scoped media only. Viewing never starts generation. */
export function SavedTryonGallery({ open, api, outfits, items, renderItem, onClose, onOpenOutfit }: Props) {
  const [tab, setTab] = useState<'photos' | 'outfits'>('photos');
  const [images, setImages] = useState<SavedImage[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<SavedImage | null>(null);
  const [imageError, setImageError] = useState(false);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor?: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const page = await api.get<SavedPage>(
        '/tryon-favorites?limit=24' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!Array.isArray(page.data)) throw new Error('收藏数据格式不完整，请刷新后重试');
      setImages((previous) => cursor
        ? [...new Map([...previous, ...page.data].map((entry) => [entry.asset.id, entry])).values()]
        : page.data);
      setNextCursor(page.next_cursor);
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (open) {
      setSelected(null);
      setImageError(false);
      void load();
    }
    return () => { request.current?.abort(); };
  }, [open, load]);

  const refreshImage = async () => {
    if (!selected) return;
    setError('');
    try {
      const asset = await api.get<MediaAsset>('/media/' + encodeURIComponent(selected.asset.id));
      setSelected({ ...selected, asset });
      setImageError(false);
    } catch (failure) { setError(errorMessage(failure)); }
  };

  return <MuseSheet open={open} title="我的收藏" subtitle="试穿图片与保存的搭配方案" onClose={onClose} fullHeight>
    {selected ? <>
      <button type="button" className="m2-btn secondary" onClick={() => { setSelected(null); setImageError(false); setError(''); }}>返回收藏列表</button>
      {!imageError && <img className="m2-saved-detail" src={selected.asset.download_url} alt="已收藏的试穿效果" onError={() => setImageError(true)} />}
      {imageError && <p role="alert">图片链接已失效或暂时无法加载，请刷新链接。</p>}
      <div className="m2-btn-row">
        <button type="button" className="m2-btn secondary" onClick={() => void refreshImage()}>刷新图片链接</button>
        {selected.asset.download_url && <a className="m2-btn secondary" href={selected.asset.download_url} download={`tryon-${selected.asset.id}.${selected.asset.mime === 'image/jpeg' ? 'jpg' : 'png'}`}>下载试穿图</a>}
      </div>
    </> : <>
      <div className="m2-fit-seg" role="tablist" aria-label="收藏分类">
        <button type="button" role="tab" aria-selected={tab === 'photos'} className={tab === 'photos' ? 'active' : ''} onClick={() => setTab('photos')}>试穿图片</button>
        <button type="button" role="tab" aria-selected={tab === 'outfits'} className={tab === 'outfits' ? 'active' : ''} onClick={() => setTab('outfits')}>搭配方案（{outfits.length}）</button>
      </div>
      {tab === 'photos' ? <>
        {loading && !images.length && <p role="status">正在读取已收藏的试穿图片…</p>}
        {!loading && !error && !images.length && <p>还没有收藏的试穿图片。生成完成后点击「收藏」，图片就会出现在这里。</p>}
        <div className="m2-saved-grid">
          {images.map((entry) => <button key={entry.asset.id} type="button" className="m2-saved-card" onClick={() => { setSelected(entry); setImageError(false); setError(''); }}>
            <img src={entry.asset.download_url} alt="已收藏试穿图，点击查看大图" loading="lazy" />
            <span>{new Date(entry.created_at).toLocaleString('zh-CN')}</span>
          </button>)}
        </div>
        {nextCursor && <button type="button" className="m2-btn secondary" disabled={loading} onClick={() => void load(nextCursor)}>{loading ? '正在加载…' : '加载更多'}</button>}
      </> : outfits.length
        ? <LookGrid looks={outfits} items={items} renderItem={renderItem} onOpen={onOpenOutfit} />
        : <p>还没有保存的搭配方案。</p>}
    </>}
    {error && <div role="alert"><p>{error}</p><button type="button" className="m2-btn secondary" disabled={loading} onClick={() => void (selected ? refreshImage() : load())}>重新加载</button></div>}
  </MuseSheet>;
}
