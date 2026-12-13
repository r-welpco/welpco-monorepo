"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import type { WelperSetupTaskDto, WelperSetupTaskId } from "@welpco/types";
import {
  Avatar,
  Callout,
  Card,
  Divider,
  LinkBtn,
  Page,
  Skeleton,
} from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import { PhotoPanel } from "@/components/next/ui/photo-upload";
import { PortfolioPanel } from "./portfolio-panel";
import { normalizeWelperSetupChecklist } from "@/lib/dashboard/normalize-welper-setup-checklist";
import {
  WELPER_SETUP_TASK_LABEL_KEYS,
  welperTaskActionHref,
} from "@/lib/dashboard/setup-checklist-navigation";
import { useWelperSetupChecklist } from "@/lib/hooks/use-signup";
import { useShareProfileInfo } from "@/lib/hooks/use-share-hub";
import { useServiceOfferings, useUpdateWelperProfile, useWelperProfile } from "@/lib/hooks/use-profile";
import { getPresignedUrl, uploadFileToS3 } from "@/lib/services/upload-service";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import { useProfilePhotoUploadLabels, useWelperProfileLabels } from "@/lib/i18n/use-dashboard-labels";
import type { Locale } from "@/i18n/routing";
import { AboutPanel } from "./about-panel";
import { AreaPanel } from "./area-panel";
import { AvailabilityPanel } from "./availability-panel";
import type { PanelStatus } from "@/components/next/ui/panel";
import { ServicesPanel } from "./services-panel";
import { BackgroundCheckPanel, GuardianPanel, PayoutPanel } from "./verify-panels";

/** Same `?tab=` values as the classic screen (setup checklist and emails link to them). */
const WELPER_PROFILE_TABS = [
  "profile",
  "offerings",
  "portfolio",
  "availability",
  "serviceArea",
  "backgroundCheck",
  "guardian",
  "payout",
] as const;
type WelperTab = (typeof WELPER_PROFILE_TABS)[number];

function isWelperTab(value: string | null): value is WelperTab {
  return value !== null && (WELPER_PROFILE_TABS as readonly string[]).includes(value);
}

/** Setup-checklist task that reports whether a section is done. */
const TASK_FOR_TAB: Partial<Record<WelperTab, WelperSetupTaskId>> = {
  profile: "optionalProfile",
  offerings: "welperOffering",
  availability: "welperAvailability",
  serviceArea: "welperServiceArea",
  backgroundCheck: "welperBackgroundCheck",
  guardian: "welperGuardian",
  payout: "welperPayout",
};

/** Avatar that falls back to initials when the stored photo URL no longer loads. */
function HeaderAvatar({ src, name }: { src: string | null; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!src) return;
    const probe = new window.Image();
    probe.onerror = () => setFailedSrc(src);
    probe.src = src;
    return () => {
      probe.onerror = null;
    };
  }, [src]);
  return <Avatar src={src && src !== failedSrc ? src : null} name={name} size={80} />;
}

export function WelperProfile({ userId }: { userId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const locale = useLocale() as Locale;
  const { status: sessionStatus, data: session } = useSession();
  const sessionReady = sessionStatus === "authenticated";
  const t = useTranslations("next.profile");
  const tSetup = useTranslations("dashboard.setup");

  const { data: welperSetup } = useWelperSetupChecklist(sessionReady);
  const isMinorWelper = welperSetup?.isMinorWelper === true;

  // Same redirects as the classic screen: the retired `overview` tab opens Profile,
  // and minors are sent from the background check to guardian consent.
  const tabParam = searchParams.get("tab");
  const urlTab: WelperTab | null =
    tabParam === "overview"
      ? "profile"
      : isMinorWelper && tabParam === "backgroundCheck"
        ? "guardian"
        : isWelperTab(tabParam)
          ? tabParam
          : null;
  const [activeTab, setActiveTab] = useState<WelperTab>(urlTab ?? "profile");
  const [syncedUrlTab, setSyncedUrlTab] = useState(urlTab);
  if (urlTab !== syncedUrlTab) {
    setSyncedUrlTab(urlTab);
    if (urlTab) setActiveTab(urlTab);
  }

  useEffect(() => {
    if (!urlTab || urlTab === tabParam) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", urlTab);
    router.replace(`/dashboard/profile?${params.toString()}`);
  }, [urlTab, tabParam, searchParams, router]);

  const handleTabChange = useCallback(
    (value: WelperTab) => {
      setActiveTab(value);
      // Keep the other params (the background check reads `payment` / `session_id`).
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", value);
      router.replace(`/dashboard/profile?${params.toString()}`);
    },
    [searchParams, router],
  );

  const profileLabels = useWelperProfileLabels();
  const photoLabels = useProfilePhotoUploadLabels();
  const apiErrorMessage = useApiErrorMessage();

  const setup = useMemo(
    () =>
      welperSetup
        ? normalizeWelperSetupChecklist(welperSetup, session?.user?.emailVerified === true)
        : null,
    [welperSetup, session?.user?.emailVerified],
  );
  const setupIncomplete = setup ? !setup.setupComplete : false;

  const {
    data: profile,
    isLoading: profileLoading,
    error: loadError,
  } = useWelperProfile(userId, sessionReady);
  const { data: serviceOfferings = [] } = useServiceOfferings(sessionReady ? userId : "");
  const { data: shareInfo } = useShareProfileInfo(sessionReady);

  const updateProfile = useUpdateWelperProfile();

  const handlePhotoUpload = useCallback(
    async (file: File) => {
      const { uploadUrl, publicUrl } = await getPresignedUrl(file.name, file.type);
      await uploadFileToS3(uploadUrl, file);
      await updateProfile.mutateAsync({ userId, data: { photoUrl: publicUrl } });
    },
    [userId, updateProfile],
  );

  const handlePhotoRemove = useCallback(async () => {
    await updateProfile.mutateAsync({ userId, data: { photoUrl: null } });
  }, [userId, updateProfile]);

  // A background session refresh must not swap a rendered profile for the skeleton.
  const isLoading = profile == null && (sessionStatus === "loading" || profileLoading);

  /* ---------- header + navigation model ---------- */

  const taskById = useMemo(() => {
    const map = new Map<WelperSetupTaskId, WelperSetupTaskDto>();
    for (const task of setup?.setupTasks ?? []) map.set(task.id, task);
    return map;
  }, [setup]);
  // Progress counts the required steps only: they are what makes a profile bookable.
  const requiredTasks = (setup?.setupTasks ?? []).filter((task) => task.required);
  const doneCount = requiredTasks.filter((task) => task.completed).length;
  const stepsLeft = requiredTasks.length - doneCount;
  const nextTask = requiredTasks.find((task) => !task.completed);

  const tabLabel = (tab: WelperTab): string => profileLabels.tabs[tab];

  // Classic shows one of background check / guardian; a direct `?tab=guardian`
  // link still opens the panel for an adult welper.
  const sections = WELPER_PROFILE_TABS.filter((tab) => {
    if (tab === "backgroundCheck") return !isMinorWelper;
    if (tab === "guardian") return isMinorWelper || activeTab === "guardian";
    return true;
  });

  /** Done / to-do mark, only for sections that are a required setup step. */
  const sectionStatus = (tab: WelperTab): "done" | "todo" | "optional" | null => {
    const taskId = TASK_FOR_TAB[tab];
    const task = taskId ? taskById.get(taskId) : undefined;
    if (!task) return null;
    // Finishing onboarding does not establish that Stripe has enabled payouts.
    // The payout panel shows the live account status when opened.
    if (task.completed) return tab === "payout" ? null : "done";
    // A step that isn't required still says it is open, instead of a blank.
    return task.required ? "todo" : "optional";
  };

  const panelStatus = (tab: WelperTab): PanelStatus | null => {
    const status = sectionStatus(tab);
    if (!status) return null;
    return {
      tone: status === "done" ? "green" : status === "todo" ? "amber" : "gray",
      label: t(`status.${status}`),
    };
  };

  const fullName = `${profile?.firstName ?? ""} ${profile?.lastName ?? ""}`.trim();
  const publicPath = shareInfo?.handle ? `/w/${shareInfo.handle}` : `/welper/${shareInfo?.welperId ?? userId}`;

  const errorText =
    loadError instanceof Error ? apiErrorMessage(loadError) : loadError ? profileLabels.loadError : undefined;

  if (isLoading) {
    return (
      <Page>
        <h1 className="nx-sr">{profileLabels.title}</h1>
        <div role="status" aria-label={t("loading")} className="nx-col nx-gap-4">
          <Skeleton height={170} />
          <Skeleton height={72} />
          <Skeleton height={320} />
        </div>
      </Page>
    );
  }

  const statusLine = !welperSetup
    ? null
    : welperSetup.discoverable
      ? t("header.visible")
      : stepsLeft > 0
        ? t("header.hiddenSteps", { count: stepsLeft })
        : t("header.hidden");

  return (
    <Page>
      <Card className="nx-profile-head" aria-labelledby="nx-profile-title">
        <div className="nx-profile-head-top">
          <HeaderAvatar src={profile?.photoUrl ?? null} name={fullName} />
          <div className="nx-profile-head-text">
            <h1 id="nx-profile-title" className="nx-h1">
              {fullName || profileLabels.title}
            </h1>
            {statusLine ? (
              <p className="nx-profile-status" data-live={welperSetup?.discoverable === true}>
                {statusLine}
              </p>
            ) : null}
          </div>
          <div className="nx-row nx-gap-2">
            <LinkBtn href={publicPath} variant="secondary" external>
              {t("header.preview")}
            </LinkBtn>
            <LinkBtn href="/dashboard/share" variant="secondary">
              {t("header.share")}
            </LinkBtn>
          </div>
        </div>
        {setupIncomplete && requiredTasks.length > 0 ? (
          <>
            <Divider />
            <div className="nx-profile-head-foot">
              <div
                className="nx-profile-progress"
                role="progressbar"
                aria-label={t("header.progressLabel")}
                aria-valuemin={0}
                aria-valuemax={requiredTasks.length}
                aria-valuenow={doneCount}
                aria-valuetext={t("header.progress", {
                  done: doneCount,
                  total: requiredTasks.length,
                })}
              >
                <span style={{ width: `${Math.round((doneCount / requiredTasks.length) * 100)}%` }} />
              </div>
              {nextTask ? (
                <Link
                  href={welperTaskActionHref(nextTask, locale, session?.user?.email ?? undefined)}
                  className="nx-link"
                >
                  {t("header.next", { task: tSetup(WELPER_SETUP_TASK_LABEL_KEYS[nextTask.id]) })}
                </Link>
              ) : null}
            </div>
          </>
        ) : null}
      </Card>

      {errorText ? (
        <Callout tone="red" role="alert">
          {errorText}
        </Callout>
      ) : null}

      {/* One flat list of sections: a rail on wide screens, a select on narrow ones. */}
      <div className="nx-profile-body">
        <Select
          className="nx-profile-pick"
          aria-label={t("sections.label")}
          value={activeTab}
          onChange={(next) => {
            if (isWelperTab(next)) handleTabChange(next);
          }}
        >
          {sections.map((tab) => {
            const status = sectionStatus(tab);
            return (
              <option key={tab} value={tab}>
                {status
                  ? t("sections.withStatus", {
                      section: tabLabel(tab),
                      status: t(`status.${status}`),
                    })
                  : tabLabel(tab)}
              </option>
            );
          })}
        </Select>

        <Card as="div" className="nx-profile-nav">
          <nav aria-label={t("sections.label")} className="nx-col" style={{ gap: 2 }}>
            {sections.map((tab) => {
              const status = sectionStatus(tab);
              return (
                <button
                  key={tab}
                  type="button"
                  className="nx-profile-nav-item"
                  aria-current={tab === activeTab ? "page" : undefined}
                  data-tab={tab}
                  onClick={() => handleTabChange(tab)}
                >
                  <span>{tabLabel(tab)}</span>
                  {status ? (
                    <span className="nx-profile-nav-note" data-todo={status === "todo"}>
                      {t(`status.${status}`)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </Card>

        <section className="nx-profile-content" aria-labelledby="nx-profile-section-title">
          <h2 id="nx-profile-section-title" className="nx-sr">
            {tabLabel(activeTab)}
          </h2>

          {activeTab === "profile" ? (
            <>
              <PhotoPanel
                labels={photoLabels}
                photoUrl={profile?.photoUrl ?? null}
                name={fullName}
                description={
                  setupIncomplete
                    ? profileLabels.photo.requiredDescription
                    : profileLabels.photo.optionalDescription
                }
                onUpload={handlePhotoUpload}
                onRemove={setupIncomplete ? undefined : handlePhotoRemove}
              />
              <AboutPanel userId={userId} profile={profile} />
            </>
          ) : null}

          {activeTab === "offerings" ? (
            <ServicesPanel userId={userId} status={panelStatus("offerings")} />
          ) : null}

          {activeTab === "portfolio" ? (
            <PortfolioPanel
              title={tabLabel("portfolio")}
              offerings={serviceOfferings.map((o) => ({ id: o.id, title: o.title }))}
            />
          ) : null}

          {activeTab === "availability" ? (
            <AvailabilityPanel userId={userId} profile={profile} status={panelStatus("availability")} />
          ) : null}

          {activeTab === "serviceArea" ? (
            <AreaPanel userId={userId} profile={profile} status={panelStatus("serviceArea")} />
          ) : null}

          {activeTab === "backgroundCheck" ? <BackgroundCheckPanel /> : null}
          {activeTab === "guardian" ? <GuardianPanel /> : null}
          {activeTab === "payout" ? <PayoutPanel /> : null}
        </section>
      </div>
    </Page>
  );
}
