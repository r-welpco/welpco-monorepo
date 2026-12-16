import { AdminPageHeader } from "@/components/admin-page-header";
import { QueueBackLink } from "@/components/queue-navigation";
import s from "@/components/collection.module.css";
import { AdminAccountForm } from "./admin-account-form";

export const metadata = { title: "Create administrator" };

export default function CreateAdminUserPage() {
  return <div className={s.page}>
    <nav><QueueBackLink href="/users">← Users</QueueBackLink></nav>
    <AdminPageHeader title="Create administrator" description="Set up access for a staff member." />
    <AdminAccountForm />
  </div>;
}
