"use client";

import { ResultState } from "@/components/result-state";
import { Images } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Badge, Dialog, DialogContent } from "@welpco/ui";
import { AdminDateTime } from "@/components/admin-date-time";
import { QueueRecordLink } from "@/components/queue-navigation";
import { moderateAdminPortfolioPhoto, type AdminPortfolioPhoto } from "@/lib/services/admin-portfolio-service";
import s from "@/components/collection.module.css";

function Photo({ photo, onLoad }: { photo: AdminPortfolioPhoto; onLoad?: () => void }) {
  const [failed, setFailed] = useState(false);
  if (failed || !photo.url) return <span role="status">Photo unavailable. Reload to refresh the link.</span>;
  return <Image unoptimized width={900} height={600} src={photo.url} alt={photo.caption || "Work by " + photo.welperName}
    onLoad={onLoad} onError={() => setFailed(true)} />;
}

function Inspect({ photo, close, onSaved }: {
  photo: AdminPortfolioPhoto;
  close: () => void;
  onSaved: (status: string) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [reject, setReject] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function save(status: "approved" | "rejected") {
    if (!loaded || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await moderateAdminPortfolioPhoto(photo.id, {
        expectedStatus: photo.status, status,
        ...(status === "rejected" && reason.trim() ? { rejectionReason: reason.trim() } : {}),
      });
      onSaved(result.status);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify the decision.");
      setBusy(false);
    }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent title={photo.welperName} description={photo.caption || "No caption provided"} maxWidth="720px"
      style={{ overflowWrap: "anywhere" }}>
      <div className={s.sheet}>
        <div className={s.frame}><Photo photo={photo} onLoad={() => setLoaded(true)} /></div>
        {error ? <div role="alert" className={s.notice}>{error} <button className={s.soft} onClick={() => location.reload()}>Reload queue</button></div> :
          !loaded ? <button className={s.soft} onClick={() => location.reload()}>Reload photos</button> :
          reject ? <>
            <p>The photo will be hidden. The welper will receive your message.</p>
            <label>Reason for the welper (optional)
              <textarea className="admin-input" rows={3} maxLength={500} value={reason}
                placeholder="Explain what to change before uploading again." onChange={e => setReason(e.target.value)} />
            </label>
            <div className={s.actions}>
              <button disabled={busy} className={s.soft} onClick={() => setReject(false)}>Back</button>
              <button disabled={busy} className={s.danger} onClick={() => void save("rejected")}>{busy ? "Saving…" : "Reject and notify"}</button>
            </div>
          </> : <>
            <small>{photo.status === "approved" ? "This photo is public." : "Approving makes the photo visible on the public profile."}</small>
            <div className={s.actions}>
              {photo.status !== "approved" && <button disabled={busy} className={s.primary} onClick={() => void save("approved")}>{busy ? "Saving…" : "Approve photo"}</button>}
              {photo.status !== "rejected" && <button disabled={busy} className={s.danger} onClick={() => setReject(true)}>Reject…</button>}
              <button disabled={busy} className={s.quiet} onClick={close}>Close</button>
            </div>
          </>}
      </div>
    </DialogContent>
  </Dialog>;
}

export function PhotoQueue({ photos, status, single }: { photos: AdminPortfolioPhoto[]; status: string; single: boolean }) {
  const [selected, setSelected] = useState<AdminPortfolioPhoto>();
  const [result, setResult] = useState("");
  const [refreshing, startTransition] = useTransition();
  const router = useRouter();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const message = useRef<HTMLDivElement>(null);
  const nextId = useRef<string | null>(null);
  useEffect(() => {
    if (refreshing || nextId.current === null) return;
    (buttons.current.get(nextId.current) ?? message.current)?.focus();
    nextId.current = null;
  }, [refreshing, photos, result]);

  function finish(photo: AdminPortfolioPhoto, outcome: string) {
    const index = photos.findIndex(item => item.id === photo.id);
    const next = status === "all" ? photo : photos[index + 1] ?? photos[index - 1];
    nextId.current = next?.id ?? "";
    setResult(`Photo ${outcome} · ${photo.welperName}`);
    setSelected(undefined);
    startTransition(() => router.refresh());
  }
  return <>
    {result && <div tabIndex={-1} role="status" ref={message} className={s.notice}>{result}</div>}
    {!photos.length && <ResultState icon={<Images />} title={single ? "Photo no longer available" : status === "pending" ? "No photos waiting for review." : "No photos in this view."}>
      {(status !== "all" || single) && <Link href="/portfolio?status=all">View all photos</Link>}
    </ResultState>}
    <div className={s.grid} aria-busy={refreshing}>
      {photos.map(photo => <article key={photo.id} className={`${s.panel} ${s.photo}`}>
        <button className={s.frame} disabled={refreshing} aria-label={`Inspect photo by ${photo.welperName}`}
          ref={el => { if (el) buttons.current.set(photo.id, el); else buttons.current.delete(photo.id); }}
          onClick={() => setSelected(photo)}>
          <Photo photo={photo} key={photo.url} />
        </button>
        <div className={s.stack}>
          <div className={s.spread}>
            <QueueRecordLink href={`/users/${photo.welperId}`}>{photo.welperName}</QueueRecordLink>
            <Badge highContrast color={photo.status === "pending" ? "amber" : photo.status === "rejected" ? "red" : "green"}>{photo.status}</Badge>
          </div>
          <p>{photo.caption || "No caption"}</p>
          {photo.rejectionReason && <small>Reason · {photo.rejectionReason}</small>}
          <small><AdminDateTime value={photo.createdAt} /></small>
        </div>
        <div className={s.spread}>
          <QueueRecordLink href={`/audit-logs?photoId=${photo.id}`}>History</QueueRecordLink>
          <button className={s.soft} disabled={refreshing} onClick={() => setSelected(photo)}>Review photo</button>
        </div>
      </article>)}
    </div>
    {selected && <Inspect photo={selected} close={() => setSelected(undefined)} onSaved={outcome => finish(selected, outcome)} />}
  </>;
}
