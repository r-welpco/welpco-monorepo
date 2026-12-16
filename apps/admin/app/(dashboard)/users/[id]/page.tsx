import { RelatedLink } from "@/components/queue-navigation";
import { RecordBack, RecordError } from "@/components/record-detail";
import { ApiClientError } from "@/lib/api/client";
import styles from "@/components/detail.module.css";
import { UserHistory } from "./user-history";
import {
  Badge,
  Card,
  Flex,
  Text,
} from "@welpco/ui";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminDateTime } from "@/components/admin-date-time";
import { AdminUserAvatar } from "@/components/admin-user-avatar";
import { AdminErrorCallout } from "@/components/admin-callout";
import { DetailRow, DetailTable } from "@/components/detail-rows";
import {
  getAdminUser,
  getAdminUserProfile,
  getAdminUserOfferings,
  getAdminUserSignupState,
  parseOfferingDescription,
} from "@/lib/services/admin-users-service";
import { UserActions } from "./user-actions";
import { WelperShareCards } from "./welper-share-cards";

export const dynamic = "force-dynamic";

function fetchErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function formatProfileValue(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "string") return value.trim() || "—";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: "User #" + (await params).id.slice(0, 8) };
}

export default async function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [account, details] = await Promise.allSettled([getAdminUser(id), getAdminUserProfile(id)]);
  if (account.status === "rejected") {
    if (account.reason instanceof ApiClientError && account.reason.statusCode === 404) notFound();
    return <RecordError error={account.reason} list="Users" />;
  }
  const user = account.value;
  const isWelper = user.accountType === "Welper";
  const profile = details.status === "fulfilled" ? details.value : null;
  const profileError = details.status === "rejected" ? "Could not load profile" : null;
  const [services, signup] = await Promise.allSettled([
    isWelper ? getAdminUserOfferings(id) : [], isWelper ? getAdminUserSignupState(id) : null,
  ]);
  const offerings = services.status === "fulfilled" ? services.value : [];
  const offeringsLoaded = services.status === "fulfilled";
  const offeringsError = services.status === "rejected" ? fetchErrorMessage(services.reason, "Could not load service offerings") : null;
  const signupState = signup.status === "fulfilled" ? signup.value : null;
  const signupStateError = signup.status === "rejected" ? "Could not load signup history" : null;
  const bg = user.verificationStatus?.backgroundCheckStatus ?? null;
  const identityVerified = user.verificationStatus?.identityVerified ?? false;
  const bgStep = signupState?.stepSummaries?.welperBackgroundCheck;
  const payoutStep = signupState?.stepSummaries?.welperPayout;
  const profilePhotoUrl =
    profile?.profilePhotoUrl ?? user.profilePhotoUrl ?? null;
  const availabilityStepComplete =
    signupState?.completedSteps.includes("welperAvailability") ?? false;
  const discoverabilityChecks = isWelper
    ? [
        { label: "Signup complete", passed: user.signupCompleted === true },
        { label: "Email verified", passed: user.emailVerified === true },
        { label: "Account active", passed: user.status === "Active" },
        {
          label: "Profile public",
          passed: profile?.profileVisibility === "Public",
        },
      ]
    : [];
  const discoverable =
    isWelper && discoverabilityChecks.every((check) => check.passed);

  const name = [profile?.firstName, profile?.lastName].filter(Boolean).join(" ");
  const blockers = [
    !user.emailVerified && "Verify email",
    user.signupCompleted === false && user.accountType !== "Admin" && (signupState?.nextStep
      ? "Next step · " + signupState.nextStep.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() : "Finish signup"),
    isWelper && profile?.profileVisibility && profile.profileVisibility !== "Public" && "Profile is private",
    isWelper && (bg === "Failed" || bg === "Expired" || bg === "In Progress") && "Background check " + bg.toLowerCase(),
    user.status !== "Active" && "Account " + user.status.toLowerCase(),
    profileError && "Profile unavailable", signupStateError && "Signup history unavailable",
  ].filter(Boolean);
  return (
    <div className={styles.page}>
      <RecordBack list="Users" support={"/support-tickets?userId=" + user.id} />
      <section className={styles.panel}>
        <div className={styles.heading}>
          <div className={styles.person}>
            <AdminUserAvatar email={user.email} profilePhotoUrl={profilePhotoUrl} size="5" />
            <div><span className={styles.eyebrow}>{user.accountType} · #{id.slice(0, 8)}</span>
              <h1>{name || user.email}</h1>
              {name && <small>{user.email}</small>}
            </div>
          </div>
          <UserActions
            email={user.email}
            userId={user.id}
            accountType={user.accountType}
            currentStatus={user.status}
            currentBackgroundCheck={bg}
            signupCompleted={user.signupCompleted ?? false}
            profileType={profile?.type ?? null}
            currentProfileComplete={
              profile?.profileCompletionStatus === "COMPLETE" ||
              profile?.profileCompletionStatus === "Complete"
            }
            currentOnboardingCompleted={profile?.onboardingCompleted ?? false}
          />
        </div>
        <div className={styles.facts}>
          <div><small>Account</small>
            <Badge highContrast color={user.status === "Active" ? "green" : "amber"}>{user.status}</Badge>
          </div>
          <div><small>Email</small><strong>{user.emailVerified ? "Verified" : "Unverified"}</strong></div>
          <div><small>Joined</small><strong><AdminDateTime value={user.createdAt} dateOnly /></strong></div>
          <div><small>Last sign-in</small><strong><AdminDateTime value={user.lastLoginAt} dateOnly /></strong></div>
        </div>
        <div className={styles.notice} data-profile="" data-warning={!!blockers.length}>
          <div><strong>{blockers.length ? "Needs attention" : isWelper && discoverable ? "Visible to customers" : user.signupCompleted ? "Signup complete" : "Account overview"}</strong>
            {blockers.length > 0 && <p>{blockers.join(" · ")}</p>}
          </div>
          <a href="#account-info">Account details</a>
        </div>
      </section>
      <UserHistory key={user.id} id={user.id} role={user.accountType} />
      <section id="account-info" className={styles.more}>
        <h2>Profile and account details</h2>
        {isWelper ? (
          <Card size="2" title="Launch readiness">
            {signupStateError ? <AdminErrorCallout message={signupStateError} /> : null}
            <Flex gap="2" wrap="wrap" mb="3">
              <Badge variant="soft" color={discoverable ? "green" : "amber"}>
                {discoverable ? "Discoverable" : "Not discoverable"}
              </Badge>
              {discoverabilityChecks.map((check) => (
                <Badge
                  key={check.label}
                  variant="soft"
                  color={check.passed ? "green" : "red"}
                >
                  {check.passed ? "Ready" : "Blocked"}: {check.label}
                </Badge>
              ))}
            </Flex>
            <DetailTable>
              <DetailRow label="Signup completed">{user.signupCompleted ? "Yes" : "No"}</DetailRow>
              <DetailRow label="Preferred locale">{user.preferredLocale ?? "—"}</DetailRow>
              <DetailRow label="Identity verified">{identityVerified ? "Yes" : "No"}</DetailRow>
              {signupState ? (
                <>
                  <DetailRow label="Next signup step">
                    <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                      {signupState.nextStep ?? "—"}
                    </Text>
                  </DetailRow>
                  <DetailRow label="Completed steps">
                    <Text size="1">
                      {signupState.completedSteps.length > 0
                        ? signupState.completedSteps.join(", ")
                        : "—"}
                    </Text>
                  </DetailRow>
                </>
              ) : null}
              {bgStep ? (
                <>
                  <DetailRow label="BG step · fee paid">{bgStep.paid ? "Yes" : "No"}</DetailRow>
                  <DetailRow label="BG step · Certn status">{bgStep.certnStatus || "—"}</DetailRow>
                  {bgStep.skipped ? <DetailRow label="BG step">Skipped</DetailRow> : null}
                </>
              ) : null}
              {payoutStep ? (
                <DetailRow label="Payout step · Stripe onboarding">
                  {payoutStep.stripeOnboardingCompleted ? "Completed" : "Not completed"}
                </DetailRow>
              ) : null}
              {profileError ? (
                <DetailRow label="Profile (payout)">
                  <AdminErrorCallout message={profileError} />
                </DetailRow>
              ) : profile?.type === "welper" ? (
                <>
                  <DetailRow label="Payout method">{profile.payoutMethodChoice ?? "—"}</DetailRow>
                  <DetailRow label="Stripe Connect">
                    {profile.stripeConnectConnected
                      ? `Connected (account id …${profile.stripeConnectAccountLast4 ?? "????"})`
                      : "Not connected"}
                  </DetailRow>
                </>
              ) : null}
            </DetailTable>
          </Card>
        ) : null}

        {isWelper ? (
          <Card size="2" title="Background check">
            <DetailTable>
              <DetailRow label="Fee paid">
                {user.backgroundCheckPaid === true
                  ? "Yes"
                  : user.backgroundCheckPaid === false
                    ? "No"
                    : "—"}
              </DetailRow>
              {user.backgroundCheckPaidAt ? (
                <DetailRow label="Paid at">
                  <AdminDateTime value={user.backgroundCheckPaidAt} />
                </DetailRow>
              ) : null}
              <DetailRow label="Screening">{user.backgroundCheckCertnStatus ?? "—"}</DetailRow>
              <DetailRow label="Result status">
                <Badge variant="soft">{bg ?? "—"}</Badge>
              </DetailRow>
              {user.backgroundCheckFailureReason ? (
                <DetailRow label="Failure reason">{user.backgroundCheckFailureReason}</DetailRow>
              ) : null}
              {user.backgroundCheckCertnApplicantUrl ? (
                <DetailRow label="Certn link">
                  <Link href={user.backgroundCheckCertnApplicantUrl} target="_blank" rel="noopener noreferrer">
                    Open screening link
                  </Link>
                </DetailRow>
              ) : null}
            </DetailTable>
          </Card>
        ) : null}

        <Card size="2" title="Account">
          <Flex direction="column" gap="2">
            <Text size="2" style={{ fontFamily: "ui-monospace, monospace" }}>
              <Text weight="bold">ID:</Text> {user.id}
            </Text>
            <Text size="2" color="gray">
              Created <AdminDateTime value={user.createdAt} />
              {user.lastLoginAt ? (
                <> · Last login <AdminDateTime value={user.lastLoginAt} /></>
              ) : null}
            </Text>
          </Flex>
        </Card>

        {profileError ? (
          <Card size="2" title="Profile">
            <AdminErrorCallout message={profileError} />
          </Card>
        ) : profile && profile.type ? (
          <Card size="2" title="Profile">
            <Flex gap="4" align="center" style={{ marginBottom: "var(--space-3)" }}>
              <AdminUserAvatar
                email={user.email}
                profilePhotoUrl={profilePhotoUrl}
                size="5"
              />
              {profile.firstName || profile.lastName ? (
                <Text size="4" weight="medium">
                  {[profile.firstName, profile.lastName].filter(Boolean).join(" ")}
                </Text>
              ) : (
                <Text size="2" color="gray">
                  No name on profile
                </Text>
              )}
            </Flex>
            <DetailTable>
              <DetailRow label="Profile status">
                <Badge variant="soft">{profile.profileCompletionStatus ?? "—"}</Badge>
              </DetailRow>
              <DetailRow label="Onboarding">
                {profile.onboardingCompleted ? "Completed" : "Not completed"}
              </DetailRow>
              {profile.type === "customer" ? (
                <DetailRow label="Default payment method ID">
                  <Text size="1" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {user.stripeDefaultPaymentMethodId ?? "Not set"}
                  </Text>
                </DetailRow>
              ) : null}
              <DetailRow label="Date of birth">{profile.dateOfBirth ?? "—"}</DetailRow>
              <DetailRow label="Phone">
                <Text
                  size="1"
                  style={{ whiteSpace: "pre-wrap", fontFamily: "ui-monospace, monospace" }}
                >
                  {formatProfileValue(profile.phoneNumber)}
                </Text>
              </DetailRow>
              <DetailRow label="Address">
                <Text
                  size="1"
                  style={{ whiteSpace: "pre-wrap", fontFamily: "ui-monospace, monospace" }}
                >
                  {formatProfileValue(profile.address)}
                </Text>
              </DetailRow>
              {profile.bio !== undefined && profile.bio !== null ? (
                <DetailRow label="Bio">
                  <Text size="2" style={{ whiteSpace: "pre-wrap", maxWidth: 400 }}>
                    {profile.bio || "—"}
                  </Text>
                </DetailRow>
              ) : null}
              {profile.type === "welper" ? (
                <>
                  <DetailRow label="Profile visibility">
                    <Badge variant="soft">{profile.profileVisibility ?? "—"}</Badge>
                  </DetailRow>
                  <DetailRow label="Trust verification">
                    {profile.verified ? "Verified" : "Not verified"}
                  </DetailRow>
                  <DetailRow label="Service area">
                    <Text
                      size="1"
                      style={{ whiteSpace: "pre-wrap", fontFamily: "ui-monospace, monospace" }}
                    >
                      {formatProfileValue(profile.serviceArea)}
                    </Text>
                  </DetailRow>
                  <DetailRow label="Service area summary">
                    {[
                      profile.serviceAreaCity,
                      profile.provinceCode,
                      profile.countryCode,
                    ]
                      .filter(Boolean)
                      .join(", ") || "—"}
                  </DetailRow>
                  <DetailRow label="Postal areas">
                    {profile.serviceAreaPostalCodes && profile.serviceAreaPostalCodes.length > 0
                      ? profile.serviceAreaPostalCodes.join(", ")
                      : profile.serviceAreaCity || profile.serviceArea
                        ? "All configured area"
                        : "—"}
                  </DetailRow>
                  <DetailRow label="Coordinates">
                    {profile.latitude != null && profile.longitude != null
                      ? `${profile.latitude}, ${profile.longitude}`
                      : "—"}
                  </DetailRow>
                  <DetailRow label="Availability preference">
                    {profile.availabilityAdHocOnly
                      ? "Ad-hoc requests only"
                      : availabilityStepComplete
                        ? "Recurring schedule"
                        : "Not configured"}
                  </DetailRow>
                </>
              ) : null}
            </DetailTable>
          </Card>
        ) : null}

        {isWelper ? (
          <WelperShareCards welperId={user.id} personalized={discoverable} />
        ) : null}

        {isWelper ? (
          <Card size="2" title={`Service offerings (${offerings.length})`}>
            {offeringsError ? <AdminErrorCallout message={offeringsError} /> : null}
            {offeringsLoaded && offerings.length === 0 && !offeringsError ? (
              <Text size="2" color="gray">
                No service offerings yet.
              </Text>
            ) : null}
            {offerings.map((offering, index) => {
              const { title, body } = parseOfferingDescription(offering.serviceDescription);
              return <div className={styles.reference} key={offering.id ?? index}>
                <div className={styles.heading}>
                  <strong>{title || "Service offering"}</strong>
                  <Badge highContrast color={offering.active ? "green" : "gray"}>{offering.active ? "Active" : "Inactive"}</Badge>
                </div>
                <p style={{ whiteSpace: "pre-wrap" }}>{body}</p>
                {offering.hourlyRate != null && <span>${offering.hourlyRate}/hr</span>}
                {offering.experienceYears != null && <span> · {offering.experienceYears} years of experience</span>}
              </div>;
            })}
          </Card>
        ) : null}

        {user.statusChangedAt ? (
          <Card size="2" title="Last account status change">
            <ul style={{ margin: 0, paddingLeft: "1.25rem" }}>
                <li>
                  <Text size="2">
                    <Text weight="bold">When:</Text>{" "}
                    <AdminDateTime value={user.statusChangedAt} />
                  </Text>
                </li>
                {user.statusChangedByAdminId ? (
                  <li>
                    <Text size="2">
                      <Text weight="bold">By admin:</Text>{" "}
                      <RelatedLink href={`/users/${user.statusChangedByAdminId}`}>
                        <Text style={{ fontFamily: "ui-monospace, monospace" }}>
                          {user.statusChangedByAdminId}
                        </Text>
                      </RelatedLink>
                    </Text>
                  </li>
                ) : null}
                {user.statusChangeReasonCode ? (
                  <li>
                    <Text size="2">
                      <Text weight="bold">Reason code:</Text>{" "}
                      <Text style={{ fontFamily: "ui-monospace, monospace" }}>
                        {user.statusChangeReasonCode}
                      </Text>
                    </Text>
                  </li>
                ) : null}
                {user.statusChangeReasonDetail ? (
                  <li>
                    <Text size="2" style={{ whiteSpace: "pre-wrap" }}>
                      <Text weight="bold">Notes:</Text> {user.statusChangeReasonDetail}
                    </Text>
                  </li>
                ) : null}
              </ul>
          </Card>
        ) : null}

      </section>
    </div>
  );
}
