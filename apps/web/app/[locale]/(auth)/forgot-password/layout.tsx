import { authTitle } from "@/lib/i18n/page-title";

// The page itself is a client component, which can't export metadata.
export const generateMetadata = authTitle("forgotPassword");

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
