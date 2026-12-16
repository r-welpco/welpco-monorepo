"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Settings2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import styles from "@/components/detail.module.css";
import {
  setAdminUserBackgroundCheck,
  setAdminUserProfileFlags,
  unlockAdminUser,
  updateAdminUserStatus,
  type StatusChangeReasonCode,
} from "@/lib/services/admin-users-service";

const STATUSES = ["Pending", "Active", "Suspended", "Deactivated"] as const;

const REASON_OPTIONS: { value: StatusChangeReasonCode; label: string }[] = [
  { value: "tos_violation", label: "Terms of service violation" },
  { value: "fraud", label: "Fraud" },
  { value: "payment_abuse", label: "Payment abuse / chargebacks" },
  { value: "impersonation", label: "Impersonation / identity" },
  { value: "user_requested", label: "User requested closure" },
  { value: "other", label: "Other (describe below)" },
];

const BG_STATUSES = [
  "Not Required",
  "Pending",
  "In Progress",
  "Passed",
  "Failed",
  "Expired",
] as const;

function needsModerationReason(status: string): boolean {
  return status === "Suspended" || status === "Deactivated";
}

type Props = {
  userId: string;
  email: string;
  accountType: string;
  currentStatus: string;
  currentBackgroundCheck?: string | null;
  signupCompleted: boolean;
  profileType: "customer" | "welper" | null;
  currentProfileComplete: boolean;
  currentOnboardingCompleted: boolean;
};

const options = { status: "Account status", bg: "Background check", profile: "Profile flags", unlock: "Unlock account" };
type Action = keyof typeof options;
const flags = (complete: boolean, onboarded: boolean) =>
  (complete ? "Profile complete" : "Profile incomplete") + " · " + (onboarded ? "Onboarded" : "Onboarding incomplete");

export function UserActions(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return <>
    <button type="button" className={styles.primary} aria-haspopup="dialog"
      onClick={() => { setOpen(true); ref.current?.showModal(); }}><Settings2 size={17} /> Manage account</button>
    <dialog ref={ref} className={styles.dialog} aria-label="Manage account"
      onCancel={(e) => { if (busy) e.preventDefault(); }} onClose={() => setOpen(false)}>
      <div className={styles.heading}><h2>Manage account</h2>
        <button type="button" className="admin-icon" aria-label="Close" disabled={busy} onClick={() => ref.current?.close()}><X size={20} /></button>
      </div>
      {open && <ChangeForm {...props} busy={busy} setBusy={setBusy} close={() => ref.current?.close()} />}
    </dialog>
  </>;
}

function ChangeForm({ userId, email, accountType, currentStatus, currentBackgroundCheck, signupCompleted,
  profileType, currentProfileComplete, currentOnboardingCompleted, busy, setBusy, close,
}: Props & { busy: boolean; setBusy: (value: boolean) => void; close: () => void }) {
  const router = useRouter();
  const client = useQueryClient();
  const [action, choose] = useState<Action>("status");
  const [status, setStatus] = useState(currentStatus);
  const [reason, setReason] = useState<StatusChangeReasonCode | "">("");
  const [detail, setDetail] = useState("");
  const [bg, setBg] = useState(currentBackgroundCheck ?? "");
  const [complete, setComplete] = useState(currentProfileComplete);
  const [onboarded, setOnboarded] = useState(currentOnboardingCompleted);
  const [review, setReview] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const moderate = action === "status" && needsModerationReason(status);
  const invalid = moderate && (!reason || (reason === "other" && !detail.trim()));
  const before = { status: currentStatus, bg: currentBackgroundCheck || "Not recorded",
    profile: flags(currentProfileComplete, currentOnboardingCompleted), unlock: "Failed login attempts" }[action];
  const after = { status, bg, profile: flags(complete, onboarded), unlock: "Clear login lockout" }[action];
  const pending = useRef(false);

  async function apply() {
    if (!review || invalid || pending.current || !after || after === before) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (action === "status") {
        const saved = await updateAdminUserStatus(userId, { status, ...(moderate && reason ? {
          reasonCode: reason, reasonDetail: detail.trim() || undefined,
        } : {}) });
        setResult("Account status · " + saved.status + (saved.statusChangeReasonCode ? " · " + saved.statusChangeReasonCode.replaceAll("_", " ") : ""));
      } else if (action === "bg") {
        const saved = await setAdminUserBackgroundCheck(userId, bg);
        setResult("Background check · " + (saved.backgroundCheckStatus ?? "Result unavailable"));
      } else if (action === "profile") {
        const saved = await setAdminUserProfileFlags(userId, {
          ...(complete !== currentProfileComplete && { profileComplete: complete }),
          ...(onboarded !== currentOnboardingCompleted && { onboardingCompleted: onboarded }),
        });
        setResult("Profile · " + saved.profileCompletionStatus + " · " + (saved.onboardingCompleted ? "Onboarded" : "Onboarding incomplete"));
      } else {
        const saved = await unlockAdminUser(userId);
        setResult(saved.message);
      }
      void client.invalidateQueries({ queryKey: ["user-history", userId] });
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to confirm this change. Check the account before retrying.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <div className={styles.form}>
    <div className={styles.target}><strong>{email}</strong><small>{accountType} · {userId}</small></div>
    {result ? <>
      <div role="status" className={styles.notice}><strong>Recorded result</strong><span>{result}</span></div>
      <button type="button" className={styles.primary} onClick={close}>Done</button>
    </> : review ? <>
      <div role="status"><h3>Review change</h3>
        <p>{options[action]}</p><strong>{before} → {after}</strong>
        {moderate && <p>{REASON_OPTIONS.find((option) => option.value === reason)?.label} {detail}</p>}
        {action === "status" && <p>Changing account status invalidates this user’s current sessions.</p>}
        {action === "unlock" && <p>This clears failed login attempts and keeps the account status unchanged.</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className={styles.paging}>
        <button type="button" disabled={busy} onClick={() => { setError(""); setReview(false); }}>Edit</button>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void apply()}>{busy ? "Saving…" : "Confirm change"}</button>
      </div>
    </> : <>
      <label>Action<select aria-label="Action" value={action} onChange={(e) => choose(e.target.value as Action)}>
        <option value="status">{options.status}</option>
        {accountType === "Welper" && <option value="bg">{options.bg}</option>}
        {profileType && <option value="profile">{options.profile}</option>}
        <option value="unlock">{options.unlock}</option>
      </select></label>
      {action === "status" && <label>New status<select value={status} onChange={(e) => setStatus(e.target.value)}>
        {STATUSES.map((s) => <option key={s}>{s}</option>)}
      </select></label>}
      {moderate && <>
        <label>Reason<select aria-label="Reason" required value={reason} onChange={(e) => setReason(e.target.value as StatusChangeReasonCode)}>
          <option disabled value="">Choose a reason</option>
          {REASON_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select></label>
        <label>{reason === "other" ? "Details (required)" : "Details (optional)"}
          <textarea required={reason === "other"} rows={3} maxLength={2000} value={detail} onChange={(e) => setDetail(e.target.value)} />
        </label>
      </>}
      {action === "bg" && <label>Background check status<select value={bg} onChange={(e) => setBg(e.target.value)}>
        <option disabled value="">Choose a result</option>{BG_STATUSES.map((s) => <option key={s}>{s}</option>)}
      </select></label>}
      {action === "profile" && <>
        {!signupCompleted && <p>Signup is incomplete. Check the remaining steps before overriding these flags.</p>}
        <label><input type="checkbox" checked={complete} onChange={(e) => setComplete(e.target.checked)} /> Profile complete</label>
        <label><input type="checkbox" checked={onboarded} onChange={(e) => setOnboarded(e.target.checked)} /> Onboarding completed</label>
      </>}
      <button key="review" type="button" className={styles.primary} disabled={!after || before === after || invalid}
        onClick={() => setReview(true)}>Review change</button>
    </>}
  </div>;
}
