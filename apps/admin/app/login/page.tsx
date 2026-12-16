import { AdminBrand } from "@/components/admin-brand";
import { Contours } from "@/components/contours";
import { AppearanceMenu } from "@/components/providers/admin-theme-provider";
import { LoginForm } from "./login-form";
import "./login.css";

export const metadata = { title: "Sign in" };

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="admin-auth">
      <div className="login-art">
        <AdminBrand />
        <div className="login-sun" />
        <Contours />
      </div>
      <div className="login-side">
        <AppearanceMenu />
        <LoginForm searchParams={searchParams} />
      </div>
    </main>
  );
}
