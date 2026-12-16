"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent } from "@welpco/ui";
import { createAdminPromo, updateAdminPromo, type AdminPromo, type PromoSettings } from "@/lib/services/admin-promos-service";
import { promoExpiryIso, torontoDateTime } from "@/lib/promo-expiry";
import { ApiClientError } from "@/lib/api/client";
import s from "@/components/collection.module.css";

export function PromoEditor({ promo }: { promo?: AdminPromo }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState("");
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  return <>
    <button type="button" disabled={refreshing} className={promo ? s.soft : s.primary}
      aria-label={promo ? "Edit " + promo.code : undefined} onClick={() => { setSaved(""); setOpen(true); }}>
      {promo ? "Edit" : "Create promo code"}
    </button>
    {saved && <small role="status">{saved} saved</small>}
    {open && <Editor promo={promo} close={() => setOpen(false)} saved={code => {
      setSaved(code);
      setOpen(false);
      startTransition(() => router.refresh());
    }} />}
  </>;
}

function Editor({ promo: initialPromo, close, saved }: { promo?: AdminPromo; close: () => void; saved: (code: string) => void }) {
  // Keep the revision paired with the values the operator started editing.
  const [promo] = useState(initialPromo);
  const [draft, setDraft] = useState({
    code: promo?.code ?? "", percentage: String(promo?.percentage ?? 10),
    usageType: promo?.usageType ?? "once_per_customer", active: promo?.active ?? false,
    expiry: promo?.expiresAt ? torontoDateTime(promo.expiresAt) : "",
  });
  const [review, setReview] = useState<PromoSettings>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(false);
  const lock = useRef(false);
  const code = draft.code.toUpperCase();
  function prepare() {
    setError("");
    try {
      const expiresAt = promo?.expiresAt && torontoDateTime(promo.expiresAt) === draft.expiry
        ? promo.expiresAt : promoExpiryIso(draft.expiry);
      if (draft.active && expiresAt && Date.parse(expiresAt) <= Date.now()) {
        throw new Error("Choose a future Toronto expiry or leave the code inactive.");
      }
      setReview({ active: draft.active, percentage: Number(draft.percentage), usageType: draft.usageType, expiresAt });
    } catch (e) { setError(e instanceof Error ? e.message : "Check the expiry."); }
  }
  async function confirm() {
    if (!review || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (promo) await updateAdminPromo(promo.id, review, promo.revision);
      else await createAdminPromo(code, review);
      saved(code);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify the saved code.");
      setReload(!(e instanceof ApiClientError) || !e.statusCode || e.statusCode >= 500 || (e.statusCode === 409 && !!promo));
      setBusy(false);
      lock.current = false;
    }
  }
  return <Dialog open onOpenChange={v => { if (!v && !busy) close(); }}>
    <DialogContent maxWidth="530px" title={review ? "Review " + code : promo ? "Edit " + promo.code : "Create promo code"}
      description="Changes affect new bookings. Existing bookings keep their agreed discount.">
      <div className={s.sheet}>
        {error && <p role="alert" className={s.notice}>{error}</p>}
        {reload ? <button className={s.soft} onClick={() => location.reload()}>Reload saved codes</button> :
          review ? <>
            <div className={s.stack} role="status">
              <strong>{promo && promo.percentage !== review.percentage && `${promo.percentage}% → `}{review.percentage}% off · {review.active ? "Active" : "Inactive"}</strong>
              <span>{review.usageType === "reusable" ? "Reusable" : "Once per customer"}</span>
              <span>{draft.expiry ? "Expires " + draft.expiry.replace("T", " ") + " in Toronto" : "No expiry"}</span>
              {promo && <small>{promo.reservedCount} reserved · {promo.redeemedCount} redeemed</small>}
            </div>
            {review.percentage > 20 && <p className={s.notice} data-tone="warn">Above 20%, the discount exceeds the normal platform share. Welpco could lose money on each booking.</p>}
            <div className={s.actions}>
              <button className={s.soft} disabled={busy} onClick={() => { setError(""); setReview(undefined); }}>Edit settings</button>
              <button className={s.primary} disabled={busy} onClick={() => void confirm()}>{busy ? "Saving…" : promo ? "Save changes" : "Create " + code}</button>
            </div>
          </> :
          <form className={s.sheet} onSubmit={e => { e.preventDefault(); prepare(); }}>
            <div className={s.split}>
              <label>Code<input className="admin-input" required minLength={3} maxLength={32} pattern={"[A-Za-z0-9_\\-]{3,32}"}
                readOnly={!!promo} autoCapitalize="characters" value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} /></label>
              <label>Discount (%)<input className="admin-input" type="number" min={1} max={99} step={1} required value={draft.percentage}
                onChange={e => setDraft({ ...draft, percentage: e.target.value })} /></label>
            </div>
            <small>Use 3–32 letters, numbers, hyphens or underscores. Codes cannot be renamed or reused.</small>
            <label>Usage per customer<select className="admin-input" value={draft.usageType} onChange={e => setDraft({ ...draft, usageType: e.target.value as AdminPromo["usageType"] })}>
              <option value="once_per_customer">Once per customer</option><option value="reusable">Reusable</option>
            </select></label>
            <label>Expiry (Toronto time, optional)<input className="admin-input" type="datetime-local" value={draft.expiry} onChange={e => setDraft({ ...draft, expiry: e.target.value })} /></label>
            <label style={{ display: "flex", alignItems: "center" }}><input type="checkbox" checked={draft.active} onChange={e => setDraft({ ...draft, active: e.target.checked })} /> Active for new bookings</label>
            <div className={s.actions}><button type="submit" className={s.primary}>Review settings</button><button type="button" className={s.quiet} onClick={close}>Cancel</button></div>
          </form>}
      </div>
    </DialogContent>
  </Dialog>;
}
