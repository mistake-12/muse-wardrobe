import { useRef, useState } from 'react';
type Wear = { ref: string; date: string; photo?: string };
export function WearGallery({ events }: { events: Wear[] }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [index, select] = useState(0);
  const rows = [...events].sort((a, b) => b.date.localeCompare(a.date));
  const photos = rows.filter((row) => row.photo);
  const current = photos[index];
  return (
    <div className="wear-gallery">
      {rows.map((row) =>
        row.photo ? (
          <button
            type="button"
            className="wear-tile"
            key={row.ref}
            onClick={() => {
              select(photos.indexOf(row));
              modal.current?.showModal();
            }}
          >
            <img loading="lazy" src={row.photo} alt="穿搭示意图" />
            <time>{row.date}</time>
          </button>
        ) : (
          <span key={row.ref}>
            {row.date} · {row.ref}
          </span>
        ),
      )}
      {current && (
        <dialog
          ref={modal}
          className="wear-view"
          aria-label="穿搭照片"
          onKeyDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
        >
          <header>
            {current.date} · 穿搭示意
            <button
              type="button"
              onClick={() => modal.current?.close()}
              aria-label="关闭照片"
            >
              ×
            </button>
          </header>
          <img src={current.photo} alt="穿搭示意图" />
          <footer>
            <button
              type="button"
              onClick={() =>
                select((index + photos.length - 1) % photos.length)
              }
            >
              上一张
            </button>
            {index + 1} / {photos.length}
            <button
              type="button"
              onClick={() => select((index + 1) % photos.length)}
            >
              下一张
            </button>
          </footer>
        </dialog>
      )}
    </div>
  );
}
