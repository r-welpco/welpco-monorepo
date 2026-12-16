"use client";

import { Button } from "@welpco/ui";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { use, useState, useSyncExternalStore } from "react";
import { AdminErrorCallout } from "@/components/admin-callout";

const noSubscription = () => () => undefined;
const unavailable = "Staff sign-in is temporarily unavailable. Please try again in a moment.";

function signInError(code?: string) {
  if (code === "credentials") return "Check your email and password and make sure you’re using an administrator account.";
  if (code === "rate_limited") return "Too many sign-in attempts. Wait a few minutes before trying again.";
  return unavailable;
}

export function LoginForm({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  // A native submission before hydration must never put credentials in the URL.
  const ready = useSyncExternalStore(noSubscription, () => true, () => false);
  const params = use(searchParams);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() => {
    if (params.error === "Forbidden") return "Admin access only.";
    if (params.error === "AccountInactive") return "This admin account is not active.";
    return null;
  });
  const [reveal, setReveal] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await signIn("credentials", {
        email: email.trim(),
        password,
        redirect: false,
      });
      if (res?.error || !res?.ok) {
        setError(signInError(res?.code));
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError(unavailable);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form className="login-form" method="post" onSubmit={onSubmit}>
      <h1>Staff sign in</h1>
      <p>Use your Welpco administrator account.</p>
      <label htmlFor="email">Email address</label>
      <input type="email" id="email" name="email" autoComplete="username" required
        value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="password">Password</label>
      <div className="secret">
        <input type={reveal ? "text" : "password"} id="password" name="password" autoComplete="current-password"
          required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="button" className="admin-icon" aria-label={reveal ? "Hide password" : "Show password"}
          onClick={() => setReveal(!reveal)}>
          {reveal ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error && <AdminErrorCallout message={error} />}
      <Button type="submit" disabled={!ready || loading} loading={loading} size="3">Sign in <ArrowRight size={18} /></Button>
    </form>
  );
}
