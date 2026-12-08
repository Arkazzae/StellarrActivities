/**
 * The album gallery: the list of albums the host saved after a match, and a
 * page-by-page viewer. Everybody reads; only the host deletes. Drawings come
 * back as stored files and are painted through `Bitmap`, because the frame's
 * Content-Security-Policy may block `blob:` and `data:` images. Nothing here
 * ever logs; failures turn into hints in the dialog.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Key } from "../lib/i18n.ts";
import { useT } from "../lib/i18n.ts";
import type { Bits } from "../net/image.ts";
import type { GalleryAlbum } from "../stellarr/gallery.ts";
import { coverPage, deleteAlbum, listGallery, pageBits } from "../stellarr/gallery.ts";
import { Avatar, Bitmap, Icon, ModeArt } from "./common.tsx";
import { useGame, usePrefs } from "./context.ts";

function GalleryCover({ album }: { album: GalleryAlbum }) {
  const game = useGame();
  const cover = coverPage(album);
  const [bits, setBits] = useState<Bits | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const storage = game.session.storage;
    if (!storage || !cover) return;
    let cancelled = false;
    pageBits(storage, cover)
      .then((loaded) => { if (!cancelled) setBits(loaded); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [game, album.key]);
  if (!cover || failed) return <span className="gallery-fallback"><ModeArt mode={album.mode} /></span>;
  return bits ? <Bitmap bits={bits} alt="" className="fill" /> : <span className="spinner" />;
}

function AlbumViewer({ album, onClose, onDeleted }: { album: GalleryAlbum; onClose: () => void; onDeleted: () => void }) {
  const game = useGame();
  const t = useT();
  const [index, setIndex] = useState(0);
  const [bits, setBits] = useState<Bits | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const page = album.pages[index];

  useEffect(() => {
    const storage = game.session.storage;
    if (!storage || !page?.file) { setBits(null); return; }
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    pageBits(storage, page)
      .then((loaded) => { if (!cancelled) { setBits(loaded); setLoading(false); } })
      .catch(() => { if (!cancelled) { setFailed(true); setLoading(false); } });
    return () => { cancelled = true; };
  }, [game, album.key, index]);

  const remove = async () => {
    const storage = game.session.storage;
    if (!storage) return;
    setDeleteFailed(false);
    try {
      await deleteAlbum(storage, album);
      onDeleted();
    } catch {
      setDeleteFailed(true);
      setConfirming(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="paper modal wide" role="dialog" aria-modal="true" aria-labelledby="gallery-view-title">
        <span className="tape" style={{ left: 60 }} />
        <header>
          <h2 id="gallery-view-title" className="disp">{t("reveal.album", { name: album.owner })}</h2>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {game.isHost ? (
              confirming ? (
                <>
                  <span className="muted" style={{ fontSize: 13, fontWeight: 700 }}>{t("gallery.confirm")}</span>
                  <button type="button" className="icon-btn gallery-del-confirm" aria-label={t("gallery.delete")} onClick={() => void remove()}><Icon name="check" /></button>
                  <button type="button" className="icon-btn" aria-label={t("gallery.cancel")} onClick={() => setConfirming(false)}><Icon name="close" /></button>
                </>
              ) : (
                <button type="button" className="icon-btn gallery-del" aria-label={t("gallery.delete")} onClick={() => setConfirming(true)}><Icon name="trash" /></button>
              )
            ) : null}
            <button type="button" className="close" aria-label={t("settings.close")} onClick={onClose}><Icon name="close" /></button>
          </div>
        </header>
        <div className="gallery-view">
          <div className="gallery-stage">
            {page?.file ? (
              bits ? <Bitmap bits={bits} alt={page.author} className="fill" />
                : failed ? <span className="muted" style={{ fontWeight: 700 }}>?</span>
                : loading ? <span className="spinner" /> : null
            ) : page?.text ? (
              <p className="gallery-text">{page.text}</p>
            ) : (
              <span className="muted" style={{ fontWeight: 700 }}>{t("gallery.emptyPage")}</span>
            )}
          </div>
          <div className="gallery-nav">
            <button type="button" className="icon-btn" aria-label={t("reveal.prev")} disabled={index === 0} onClick={() => setIndex(index - 1)}><Icon name="back" /></button>
            <div style={{ textAlign: "center", minWidth: 0 }}>
              <div className="muted" style={{ fontSize: 13, fontWeight: 700, textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>{page?.author ?? ""}</div>
              <div className="disp" style={{ fontWeight: 750 }}>{t("gallery.page", { n: index + 1, total: album.pages.length })}</div>
            </div>
            <button type="button" className="icon-btn" aria-label={t("reveal.next")} disabled={index >= album.pages.length - 1} onClick={() => setIndex(index + 1)}><Icon name="next" /></button>
          </div>
          {deleteFailed ? <p className="hint" style={{ color: "var(--coral-text)" }}>{t("gallery.deleteFailed")}</p> : null}
        </div>
      </section>
    </div>
  );
}

export function GalleryModal({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const t = useT();
  const { prefs } = usePrefs();
  const [albums, setAlbums] = useState<GalleryAlbum[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<GalleryAlbum | null>(null);
  const storage = game.session.storage;

  const load = useCallback(async (after?: string | null) => {
    if (!storage) return;
    try {
      const page = await listGallery(storage, after);
      setAlbums((current) => (after ? [...(current ?? []), ...page.items] : page.items));
      setNext(page.next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [storage]);

  useEffect(() => { void load(); }, [load]);

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(prefs.lang === "pl" ? "pl-PL" : "en-GB", { day: "numeric", month: "short" }),
    [prefs.lang],
  );

  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="paper modal wide" role="dialog" aria-modal="true" aria-labelledby="gallery-title">
        <span className="tape" style={{ left: 60 }} />
        <header>
          <h2 id="gallery-title" className="disp">{t("gallery.title")}</h2>
          <button type="button" className="close" aria-label={t("settings.close")} onClick={onClose}><Icon name="close" /></button>
        </header>
        {failed ? (
          <p className="hint">{t("gallery.unavailable")}</p>
        ) : albums === null ? (
          <div className="center-msg"><div className="spinner" /></div>
        ) : albums.length === 0 ? (
          <p className="hint">{t("gallery.empty")}</p>
        ) : (
          <>
            <ul className="gallery-grid">
              {albums.map((album) => (
                <li key={album.key}>
                  <button type="button" className="album-card" onClick={() => setOpen(album)} aria-label={t("gallery.open")}>
                    <span className="cover"><GalleryCover album={album} /></span>
                    <span className="who"><Avatar person={{ id: album.savedBy, name: album.owner, avatar: null }} size={24} />{t("reveal.album", { name: album.owner })}</span>
                    <span className="gallery-card-meta">
                      <span>{t(`mode.${album.mode}.name` as Key)}</span>
                      <span>{dateFmt.format(album.savedAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {next ? (
              <button
                type="button"
                className="ghost"
                disabled={loadingMore}
                onClick={() => { setLoadingMore(true); void load(next).finally(() => setLoadingMore(false)); }}
              >
                {t("gallery.more")}
              </button>
            ) : null}
          </>
        )}
        {open ? (
          <AlbumViewer
            album={open}
            onClose={() => setOpen(null)}
            onDeleted={() => { setOpen(null); void load(null); }}
          />
        ) : null}
      </section>
    </div>
  );
}
