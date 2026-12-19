import { Badge } from "@welpco/ui";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminUserAvatar } from "@/components/admin-user-avatar";
import { PreviewInfo, RecordList } from "@/components/record-list";
import { RecordActions } from "@/components/record-tools";
import styles from "@/components/records.module.css";
import { PAGE_SIZE, readList, type SearchParams } from "@/lib/record-list";
import { formatSignupStepsProgress, listAdminUsers, type AdminUserRow, type AdminUsersSortBy } from "@/lib/services/admin-users-service";

export const metadata = { title: "Users" };

export const dynamic = "force-dynamic";

function onboarding(user: AdminUserRow) {
  if (user.backgroundCheckStatus === "Failed" || user.backgroundCheckStatus === "Expired") {
    return "Background check " + user.backgroundCheckStatus.toLowerCase();
  }
  if (!user.emailVerified) return "Email not verified";
  if (user.accountType === "Admin") return "Email verified";
  if (user.backgroundCheckStatus === "In Progress") return "Check in progress";
  if (user.signupCompleted === false) {
    const steps = formatSignupStepsProgress(user);
    return steps === "—" ? "Signup incomplete" : `Signup · ${steps} steps`;
  }
  if (user.discoverable != null) return user.discoverable ? "Ready for jobs" : "Not discoverable";
  return user.signupCompleted ? "Signup complete" : "Email verified";
}

function UserRow({ user, showLogin }: { user: AdminUserRow; showLogin: boolean }) {
  const color = user.status === "Active" ? "green" : user.status === "Pending" ? "amber"
    : user.status === "Suspended" ? "red" : "gray";
  const status = <Badge highContrast color={color}>{user.status}</Badge>;
  const progress = onboarding(user);
  const identity = (
    <div className={styles.identity}>
      <AdminUserAvatar email={user.email} profilePhotoUrl={user.profilePhotoUrl} size="3" />
      <div>
        <strong>{user.displayName || user.email}</strong>
        {user.displayName && <small>{user.email}</small>}
        <small>{user.accountType}{user.handle && ' · @' + user.handle}</small>
      </div>
    </div>
  );
  return (
    <li className={styles.row}>
      {identity}
      <div className={styles.status}>{status}</div>
      <div className={styles.context} data-warning={["Failed", "Expired"].includes(user.backgroundCheckStatus ?? "")}>
        <small>Onboarding</small><span>{progress}</span>
      </div>
      <div className={styles.date}>
        <small>{showLogin ? "Last sign-in" : "Joined"}<span className={styles.srOnly}> date</span></small>
        <AdminDateTime value={showLogin ? user.lastLoginAt : user.createdAt} dateOnly />
      </div>
      <RecordActions kind="users" id={user.id}>
        {identity}
        <PreviewInfo items={[
          ["Status", status], ["User ID", <code key="id">{user.id}</code>], ["Email", user.emailVerified ? "Verified" : "Unverified"],
          ["Signup", user.signupCompleted == null ? "—" : user.signupCompleted ? "Complete" : "Incomplete"],
          ["Signup steps", formatSignupStepsProgress(user)],
          ...(user.accountType === "Welper" ? [
            ["Job visibility", user.discoverable == null ? "—" : user.discoverable ? "Ready for jobs" : "Not discoverable"],
            ["Background check", user.backgroundCheckStatus],
            ["Check paid", user.backgroundCheckPaid == null ? "—" : user.backgroundCheckPaid ? "Yes" : "No"],
          ] satisfies [string, React.ReactNode][] : []),
          ["Locale", user.preferredLocale], ["Joined", <AdminDateTime key="joined" value={user.createdAt} />],
          ["Last sign-in", <AdminDateTime key="login" value={user.lastLoginAt} />],
        ]} />
      </RecordActions>
    </li>
  );
}

function booleanFilter(value?: string) {
  return value === undefined ? undefined : value === "true";
}

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const state = readList("users", await searchParams);
  const { filters, sort, offset } = state;
  let result;
  let error;
  try {
    result = await listAdminUsers({
      ...filters, offset, limit: PAGE_SIZE,
      emailVerified: booleanFilter(filters.emailVerified),
      signupCompleted: booleanFilter(filters.signupCompleted),
      discoverable: booleanFilter(filters.discoverable),
      sortBy: sort.sortBy as AdminUsersSortBy,
      sortDir: sort.sortDir === "asc" ? "asc" : "desc",
    });
  } catch (e) {
    error = e;
  }
  return (
    <RecordList kind="users" state={state} total={result?.total ?? 0} count={result?.users.length ?? 0} error={error}>
      {result?.users.map((user) => <UserRow key={user.id} user={user} showLogin={sort.sortBy === "lastLoginAt"} />)}
    </RecordList>
  );
}
