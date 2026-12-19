import { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";

const NEXT_PUBLIC_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

// Auth.js exposes this code to the browser. Never forward the upstream error body.
class SignInUnavailable extends CredentialsSignin {
  code = "service_unavailable";
}

class TooManyAttempts extends CredentialsSignin {
  code = "rate_limited";
}

export const authProviders: NextAuthConfig["providers"] = [
  Credentials({
    name: "credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const email = credentials?.email as string | undefined;
      const password = credentials?.password as string | undefined;
      if (!email?.trim() || !password) {
        return null;
      }

      try {
        const response = await fetch(`${NEXT_PUBLIC_API_URL}/api/auth/login`, {
          method: "POST",
          signal: AbortSignal.timeout(15_000),
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), password }),
        });

        if (response.status === 401) {
          // A locked account answers 401 too. Say so, or the right password looks wrong.
          const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
          if (typeof body?.message === "string" && body.message.includes("temporarily locked")) throw new TooManyAttempts();
          return null;
        }
        if ([400, 403].includes(response.status)) return null;
        if (response.status === 429) throw new TooManyAttempts();
        if (!response.ok) throw new SignInUnavailable();

        const data = (await response.json()) as {
          accessToken: string;
          refreshToken: string;
          user: {
            id: string;
            email: string;
            accountType: string;
            status: string;
            emailVerified: boolean;
            onboardingCompleted?: boolean;
          };
        };

        if (!data?.accessToken || !data.user?.id || !data.user.email || !data.user.accountType || !data.user.status) {
          throw new SignInUnavailable();
        }

        if (data.user.accountType?.toLowerCase() !== "admin") {
          return null;
        }

        if (data.user.status !== "Active") {
          return null;
        }

        return {
          id: data.user.id,
          email: data.user.email,
          name: data.user.email.split("@")[0],
          role: "admin",
          image: null,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          accountType: data.user.accountType,
          status: data.user.status,
          emailVerified: data.user.emailVerified,
          onboardingCompleted: data.user.onboardingCompleted ?? false,
        };
      } catch (error) {
        if (error instanceof CredentialsSignin) throw error;
        throw new SignInUnavailable();
      }
    },
  }),
];
