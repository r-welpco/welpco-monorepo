"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createAdminUser } from "@/lib/services/admin-users-service";
import { ApiClientError } from "@/lib/api/client";
import { SignInAgain } from "@/components/sign-in-again";
import { QueueBackLink } from "@/components/queue-navigation";
import s from "@/components/collection.module.css";
import styles from "./access.module.css";

const rules = [
  ["8 or more characters", /.{8}/],
  ["Uppercase and lowercase", /(?=.*[a-z])(?=.*[A-Z])/],
  ["Number", /[0-9]/],
  ["Special character", /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/],
] as const;

export function AdminAccountForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [ownPassword, setOwnPassword] = useState("");
  const [step, setStep] = useState<"details" | "review" | "saving" | "unknown" | "expired">("details");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const lock = useRef(false);
  const recipient = email.trim().toLowerCase();
  const editing = step === "details";

  function changeStep(next: "details" | "review") {
    setStep(next);
    setError("");
    heading.current?.focus();
  }

  async function create() {
    if (step !== "review" || lock.current) return;
    if (!ownPassword) {
      setError("Enter your own password to confirm.");
      return;
    }
    setError("");
    lock.current = true;
    setStep("saving");
    try {
      const account = await createAdminUser(recipient, password, ownPassword);
      if (!account?.id) {
        setStep("unknown");
        return;
      }
      router.replace("/users/" + encodeURIComponent(account.id));
    } catch (e) {
      if (!(e instanceof ApiClientError) || !e.statusCode || e.statusCode >= 500) {
        setStep("unknown");
      } else if (e.statusCode === 401) {
        setStep("expired");
      } else if (e.statusCode === 403) {
        // Wrong confirmation password: stay on the review step and keep the new account's details.
        lock.current = false;
        setStep("review");
        setOwnPassword("");
        setError("Your password is incorrect.");
      } else {
        lock.current = false;
        changeStep("details");
        setError(e.message);
      }
    } finally {
      if (lock.current) {
        setPassword("");
        setConfirmation("");
        setOwnPassword("");
      }
    }
  }

  return <div className={styles.layout}>
    <section className={s.panel + " " + s.sheet}>
      <small>Step {editing ? 1 : 2} of 2</small>
      <h2 tabIndex={-1} ref={heading}>{editing ? "Account details" : "Review access"}</h2>
      {editing ? <form className={s.sheet} method="post" onSubmit={event => {
        event.preventDefault();
        if (!rules.every(([, rule]) => rule.test(password))) {
          setError("Meet all four password requirements before continuing.");
        } else if (password !== confirmation) {
          setError("The passwords don’t match.");
        } else changeStep("review");
      }}>
        <label>Staff email
          <input type="email" className="admin-input" required autoComplete="off" value={email}
            onChange={e => setEmail(e.target.value)} />
        </label>
        <label>Password
          <input type="password" className="admin-input" required autoComplete="new-password" value={password}
            aria-describedby="requirements" onChange={e => { setPassword(e.target.value); setError(""); }} />
        </label>
        <ul className={styles.rules} id="requirements">
          {rules.map(([name, rule]) => <li key={name} data-met={rule.test(password)}>
            {rule.test(password) ? <Check size={16} aria-label="Met" /> : <span aria-hidden>○</span>}{name}
          </li>)}
        </ul>
        <label>Confirm password
          <input type="password" className="admin-input" required autoComplete="new-password" value={confirmation}
            onChange={e => { setConfirmation(e.target.value); setError(""); }} />
        </label>
        {error && <p className={s.notice} role="alert">{error}</p>}
        <div className={s.actions}>
          <button type="submit" className={s.primary}>Review access <ArrowRight size={17} /></button>
          <QueueBackLink href="/users">Cancel</QueueBackLink>
        </div>
      </form> : <>
        <div className={s.stack}><small>Administrator</small><strong>{recipient}</strong></div>
        {step === "unknown" ? <div className={s.notice} role="alert">
          We couldn’t confirm creation. Check Users for this email before trying again.{" "}
          <Link prefetch={false} href={"/users?search=" + encodeURIComponent(recipient)}>Check Users</Link>
        </div> : step === "expired" ? <div role="alert">Session expired. <SignInAgain /></div> : <>
          <p>Confirm that this email belongs to the intended staff member. Access starts immediately.</p>
          <label>Your password
            <input type="password" className="admin-input" required autoComplete="current-password" value={ownPassword}
              disabled={step === "saving"} onChange={e => { setOwnPassword(e.target.value); setError(""); }} />
          </label>
          {error && <p className={s.notice} role="alert">{error}</p>}
          <div className={s.actions}>
            <button className={s.soft} disabled={step === "saving"} onClick={() => changeStep("details")}>Edit details</button>
            <button className={s.primary} disabled={step === "saving"} onClick={create}>
              {step === "saving" ? "Creating…" : "Create admin account"}
            </button>
          </div>
        </>}
      </>}
    </section>
    <aside className={s.notice + " " + s.stack}>
      <ShieldCheck size={24} />
      <h3>Full administrator access</h3>
      <p>This account can view private records, manage accounts, resolve disputes and approve payouts.</p>
      <p>The account will be active and the email marked verified. Creation is recorded in the audit log.</p>
    </aside>
  </div>;
}
