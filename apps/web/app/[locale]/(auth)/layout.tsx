import { cookies } from "next/headers";
import { Flex } from "@welpco/ui/flex";
import { Box } from "@welpco/ui/box";
import { LanguageSwitcher } from "@/components/features/marketing/shared/language-switcher";
import { NextAuthShell } from "@/components/next/auth/auth-shell";
import { UI_VERSION_COOKIE, resolveUiVersion } from "@/lib/ui-version";
import { nextMessages } from "@/messages/next";
import type { AuthTour } from "@/lib/auth/auth-ui";

export default async function AuthLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const cookieStore = await cookies();
  const version = resolveUiVersion(cookieStore.get(UI_VERSION_COOKIE)?.value);

  if (version === "next") {
    const { locale } = await params;
    const { tips, tour } = nextMessages[locale === "fr" ? "fr" : "en"].auth;
    return (
      <NextAuthShell tips={tips} tour={tour as AuthTour}>
        {children}
      </NextAuthShell>
    );
  }

  return (
    <Box position="relative" style={{ minHeight: "100vh" }}>
      <Flex
        justify="end"
        p="4"
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          zIndex: 10,
        }}
      >
        <LanguageSwitcher />
      </Flex>
      {children}
    </Box>
  );
}
