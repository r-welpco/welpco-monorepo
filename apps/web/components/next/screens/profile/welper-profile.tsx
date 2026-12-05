"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { Dialog, DialogContent } from "@welpco/ui/dialog";
import { ActionConfirmDialog } from "@welpco/ui/platform/feedback";
import {
  resolveServiceAreaRadiusKm,
  type ServiceArea,
  type ServiceOfferingValues,
  type WelperProfileValues,
} from "@welpco/ui/platform/profile-management";
import type { WelperSetupTaskDto, WelperSetupTaskId } from "@welpco/types";
import {
  Avatar,
  Badge,
  Callout,
  Card,
  Divider,
  LinkBtn,
  Page,
  Skeleton,
} from "@/components/next/ui";
import {
  AvailabilityExceptions,
  AvailabilityScheduleStats,
  ServiceAreaCard,
  ServiceOfferingForm,
  ServiceOfferingList,
  TimeSlotAvailability,
  WelperProfileForm,
  ProfilePhotoUpload,
} from "@/components/features/profile/profile-forms-lazy";
import {
  WelperProfileBackgroundCheckPanel,
  WelperProfileGuardianPanel,
  WelperProfilePayoutPanel,
} from "@/components/features/profile/welper-setup-tab-panels";
import { WelperProfilePortfolioPanel } from "@/components/features/profile/welper-portfolio-panel";
import { normalizeWelperSetupChecklist } from "@/lib/dashboard/normalize-welper-setup-checklist";
import {
  WELPER_SETUP_TASK_LABEL_KEYS,
  welperTaskActionHref,
} from "@/lib/dashboard/setup-checklist-navigation";
import { useWelperSetupChecklist } from "@/lib/hooks/use-signup";
import { useShareProfileInfo } from "@/lib/hooks/use-share-hub";
import {
  useAddAvailabilityException,
  useAvailability,
  useAvailabilityExceptions,
  useCreateServiceOffering,
  useDeleteServiceOffering,
  useHolidays,
  useRemoveAvailabilityException,
  useServiceOfferings,
  useUpdateAvailability,
  useUpdateServiceOffering,
  useUpdateWelperProfile,
  useWelperProfile,
} from "@/lib/hooks/use-profile";
import { useCategoriesByParent, useContentCategories } from "@/lib/hooks/use-content";
import { getPresignedUrl, uploadFileToS3 } from "@/lib/services/upload-service";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import { useDateFnsLocale } from "@/lib/i18n/date-fns-locale";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import { useWelperServiceAreaStepLabels } from "@/lib/i18n/use-auth-labels";
import {
  useProfilePhotoUploadLabels,
  useWelperAvailabilityExceptionsLabels,
  useWelperAvailabilityScheduleLabels,
  useWelperProfileFormLabels,
  useWelperProfileLabels,
  useWelperProfileOfferingLabels,
  useWelperServiceOfferingFormLabels,
} from "@/lib/i18n/use-dashboard-labels";
import type { Locale } from "@/i18n/routing";
import type { ServiceArea as AppServiceArea } from "@/types";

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

const AREAS = ["public", "schedule", "trust"] as const;
type Area = (typeof AREAS)[number];

function areaOf(tab: WelperTab): Area {
  if (tab === "profile" || tab === "offerings" || tab === "portfolio") return "public";
  if (tab === "availability" || tab === "serviceArea") return "schedule";
  return "trust";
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

/** Service offering form only supports radius areas; app `ServiceArea` also allows `"address"`. */
function radiusServiceAreaForForm(area: AppServiceArea | undefined | null): ServiceArea | undefined {
  if (!area || area.type !== "radius") return undefined;
  return {
    type: "radius",
    centerAddress: area.centerAddress,
    radiusKm: resolveServiceAreaRadiusKm(area),
    description: area.description,
  };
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

  const [isOfferingDialogOpen, setIsOfferingDialogOpen] = useState(false);
  const [editingOffering, setEditingOffering] = useState<
    ({ id?: string } & ServiceOfferingValues) | null
  >(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [pendingDeleteOfferingId, setPendingDeleteOfferingId] = useState<string | null>(null);

  const { data: allCategories = [] } = useContentCategories();
  const mainCategories = useMemo(
    () => allCategories.filter((cat) => cat.level === 1 && cat.parentId === null && cat.isActive),
    [allCategories],
  );
  const categoryDisplayName = useCategoryDisplayName();
  const categoryNameById = useMemo(
    () => new Map(allCategories.map((cat) => [cat.id, categoryDisplayName(cat.name)])),
    [allCategories, categoryDisplayName],
  );
  const { data: subcategoriesData = [] } = useCategoriesByParent(
    selectedCategoryId,
    !!selectedCategoryId,
  );
  const subcategories = useMemo(
    () =>
      subcategoriesData.filter(
        (cat) => cat.level === 2 && cat.parentId === selectedCategoryId && cat.isActive,
      ),
    [subcategoriesData, selectedCategoryId],
  );

  const profileLabels = useWelperProfileLabels();
  const photoLabels = useProfilePhotoUploadLabels();
  const profileFormLabels = useWelperProfileFormLabels();
  const offeringLabels = useWelperProfileOfferingLabels();
  const offeringFormLabels = useWelperServiceOfferingFormLabels();
  const availabilityLabels = useWelperAvailabilityScheduleLabels();
  const exceptionsLabels = useWelperAvailabilityExceptionsLabels();
  const dateFnsLocale = useDateFnsLocale();
  const serviceAreaLabels = useWelperServiceAreaStepLabels();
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
  const { data: availabilitySchedule } = useAvailability(sessionReady ? userId : "");
  const { data: availabilityExceptions = [] } = useAvailabilityExceptions(
    sessionReady && availabilitySchedule?.id ? availabilitySchedule.id : "",
  );
  const { data: shareInfo } = useShareProfileInfo(sessionReady);

  const updateProfile = useUpdateWelperProfile();
  const createOffering = useCreateServiceOffering();
  const updateOffering = useUpdateServiceOffering();
  const deleteOffering = useDeleteServiceOffering();
  const updateAvailability = useUpdateAvailability(userId);
  // Only use schedule.id as calendarId when real calendar rows (time slots) exist;
  // otherwise the id is the welper id and the backend answers 404.
  const hasAvailabilityCalendar = (availabilitySchedule?.timeSlots?.length ?? 0) > 0;
  const calendarIdForExceptions = hasAvailabilityCalendar ? (availabilitySchedule?.id ?? "") : "";
  const addException = useAddAvailabilityException(calendarIdForExceptions);
  const removeException = useRemoveAvailabilityException(calendarIdForExceptions);

  const holidayCountry = profile?.serviceArea?.centerAddress?.country || "CA";
  const holidayProvince = profile?.serviceArea?.centerAddress?.stateProvince || undefined;
  const yearStart = new Date();
  yearStart.setMonth(0, 1);
  yearStart.setHours(0, 0, 0, 0);
  const yearEnd = new Date();
  yearEnd.setMonth(11, 31);
  yearEnd.setHours(23, 59, 59, 999);
  const { data: holidaysData = [], isLoading: holidaysLoading } = useHolidays({
    countryCode: holidayCountry,
    provinceCode: holidayProvince ?? null,
    from: yearStart.toISOString().slice(0, 10),
    to: yearEnd.toISOString().slice(0, 10),
  });
  const holidaysForUi = useMemo(
    () =>
      holidaysData.map((h) => ({
        id: h.id,
        name: h.name,
        date: h.date instanceof Date ? h.date : new Date(h.date as string),
        endDate: h.endDate
          ? h.endDate instanceof Date
            ? h.endDate
            : new Date(h.endDate as string)
          : null,
      })),
    [holidaysData],
  );

  const handleServiceAreaSave = async (area: ServiceArea) => {
    await updateProfile.mutateAsync({ userId, data: { serviceArea: area } });
  };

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

  const handleProfileSubmit = useCallback(
    async (values: WelperProfileValues) => {
      // Parse the phone string into the PhoneNumber object the backend expects.
      let phoneNumber: { countryCode: string; number: string; formatted: string } | undefined;
      if (values.phone) {
        const phoneDigits = values.phone.replace(/\D/g, "");
        const countryCode = values.phone.startsWith("+")
          ? values.phone.match(/^\+(\d{1,3})/)?.[0] || "+1"
          : "+1";
        const number = phoneDigits.replace(/^1/, "").slice(-10);
        phoneNumber = { countryCode, number, formatted: values.phone };
      }
      await updateProfile.mutateAsync({
        userId,
        data: {
          firstName: values.firstName,
          lastName: values.lastName,
          phoneNumber,
          bio: values.bio,
          photoUrl: values.photoUrl,
          profileVisibility: values.profileVisibility,
        },
      });
    },
    [userId, updateProfile],
  );

  const handleAddOffering = useCallback(() => {
    setEditingOffering(null);
    setSelectedCategoryId(null);
    setIsOfferingDialogOpen(true);
  }, []);

  const handleEditOffering = useCallback(
    (id: string) => {
      const offering = serviceOfferings.find((o) => o.id === id);
      if (!offering) return;
      const descriptionParts = offering.description.split(".");
      const title = descriptionParts.length > 1 ? descriptionParts[0] : "";
      const description =
        descriptionParts.length > 1
          ? descriptionParts.slice(1).join(".").trim()
          : offering.description;
      setSelectedCategoryId(offering.categoryId);
      setEditingOffering({
        id: offering.id,
        title: title || offering.title,
        category: offering.categoryId,
        subcategories: offering.subcategoryIds || [],
        hourlyRate: offering.hourlyRate,
        experienceYears: offering.experienceYears,
        description,
        serviceAreaOverride: offering.serviceArea?.type === "radius" && !!offering.serviceArea,
        serviceArea: radiusServiceAreaForForm(offering.serviceArea),
        active: offering.active,
      });
      setIsOfferingDialogOpen(true);
    },
    [serviceOfferings],
  );

  const handleCategoryChange = useCallback((categoryId: string) => {
    setSelectedCategoryId(categoryId);
  }, []);

  const defaultServiceTitle = profileLabels.defaultServiceTitle;
  const handleOfferingSubmit = useCallback(
    async (values: ServiceOfferingValues) => {
      try {
        const serviceDescription = values.title
          ? `${values.title}. ${values.description}`
          : values.description;
        if (editingOffering) {
          const offeringId =
            editingOffering.id ||
            serviceOfferings.find(
              (o) =>
                o.title === editingOffering.title && o.categoryId === editingOffering.category,
            )?.id;
          if (offeringId) {
            await updateOffering.mutateAsync({
              offeringId,
              data: {
                categoryId: values.category,
                description: serviceDescription,
                hourlyRate: values.hourlyRate,
                experienceYears: values.experienceYears,
                serviceArea: values.serviceAreaOverride ? values.serviceArea : undefined,
                subcategoryIds: values.subcategories || [],
                active: values.active,
              },
            });
          }
        } else {
          await createOffering.mutateAsync({
            welperId: userId,
            data: {
              title: values.title || defaultServiceTitle,
              categoryId: values.category,
              description: serviceDescription,
              hourlyRate: values.hourlyRate,
              experienceYears: values.experienceYears,
              serviceArea: values.serviceAreaOverride ? values.serviceArea : undefined,
              serviceAreaOverride: values.serviceAreaOverride,
              subcategoryIds: values.subcategories || [],
              active: values.active,
            },
          });
        }
        setIsOfferingDialogOpen(false);
        setEditingOffering(null);
      } catch (err) {
        console.error("Error saving service offering:", err);
      }
    },
    [userId, editingOffering, serviceOfferings, updateOffering, createOffering, defaultServiceTitle],
  );

  const handleConfirmDeleteOffering = useCallback(async () => {
    if (!pendingDeleteOfferingId) return;
    try {
      await deleteOffering.mutateAsync(pendingDeleteOfferingId);
      setPendingDeleteOfferingId(null);
    } catch (err) {
      console.error("Error deleting service offering:", err);
    }
  }, [pendingDeleteOfferingId, deleteOffering]);

  const handleToggleOfferingActive = useCallback(
    async (id: string, isActive: boolean) => {
      if (!serviceOfferings.some((o) => o.id === id)) return;
      try {
        await updateOffering.mutateAsync({ offeringId: id, data: { active: isActive } });
      } catch (err) {
        console.error("Error toggling service offering:", err);
      }
    },
    [serviceOfferings, updateOffering],
  );

  const handleOfferingDialogOpenChange = useCallback((open: boolean) => {
    setIsOfferingDialogOpen(open);
    if (!open) {
      setEditingOffering(null);
      setSelectedCategoryId(null);
    }
  }, []);

  const profileFormDefaults = useMemo(() => {
    if (!profile) return undefined;
    return {
      firstName: profile.firstName || "",
      lastName: profile.lastName || "",
      phone: profile.phoneNumber?.formatted || profile.phoneNumber?.number || "",
      photoUrl: profile.photoUrl || null,
      bio: profile.bio || "",
      profileVisibility: profile.profileVisibility,
    };
  }, [profile]);

  /* ---------- header + navigation model ---------- */

  const taskById = useMemo(() => {
    const map = new Map<WelperSetupTaskId, WelperSetupTaskDto>();
    for (const task of setup?.setupTasks ?? []) map.set(task.id, task);
    return map;
  }, [setup]);
  const tasks = setup?.setupTasks ?? [];
  const doneCount = tasks.filter((task) => task.completed).length;
  const nextTask = tasks.find((task) => !task.completed && task.required) ??
    tasks.find((task) => !task.completed);

  const tabLabel = (tab: WelperTab): string => profileLabels.tabs[tab];

  const sectionsByArea: Record<Area, WelperTab[]> = {
    public: ["profile", "offerings", "portfolio"],
    schedule: ["availability", "serviceArea"],
    trust: [
      // Classic shows one of the two triggers; a direct `?tab=guardian` link still opens the panel.
      ...(isMinorWelper
        ? (["guardian"] as const)
        : activeTab === "guardian"
          ? (["backgroundCheck", "guardian"] as const)
          : (["backgroundCheck"] as const)),
      "payout",
    ],
  };
  const activeArea = areaOf(activeTab);
  const sections = sectionsByArea[activeArea];

  const onAreaKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const index = AREAS.indexOf(activeArea);
    const next = AREAS[(index + (event.key === "ArrowRight" ? 1 : AREAS.length - 1)) % AREAS.length];
    if (!next) return;
    event.preventDefault();
    const first = sectionsByArea[next][0];
    if (first) handleTabChange(first);
    document.getElementById(`nx-profile-area-${next}`)?.focus();
  };

  const fullName = `${profile?.firstName ?? ""} ${profile?.lastName ?? ""}`.trim();
  const publicPath = shareInfo?.handle ? `/w/${shareInfo.handle}` : `/welper/${shareInfo?.welperId ?? userId}`;

  const errorText =
    loadError instanceof Error
      ? apiErrorMessage(loadError)
      : updateProfile.error instanceof Error
        ? apiErrorMessage(updateProfile.error, "bio")
        : loadError || updateProfile.error
          ? profileLabels.loadError
          : undefined;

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

  const statusBadge = (taskId: WelperSetupTaskId) => {
    const task = taskById.get(taskId);
    if (!task) return null;
    return (
      <Badge tone={task.completed ? "green" : "amber"}>
        {t("header.taskBadge", {
          task: tSetup(WELPER_SETUP_TASK_LABEL_KEYS[task.id]),
          status: task.completed ? t("status.done") : t("status.todo"),
        })}
      </Badge>
    );
  };

  return (
    <Page>
      {/* Level 0: who you are and whether you are live */}
      <Card className="nx-profile-head" aria-labelledby="nx-profile-title">
        <div className="nx-profile-head-top">
          <HeaderAvatar src={profile?.photoUrl ?? null} name={fullName} />
          <div className="nx-profile-head-text">
            <h1 id="nx-profile-title" className="nx-h1">
              {fullName || profileLabels.title}
            </h1>
            <span className="nx-muted">{profileLabels.subtitle}</span>
            {welperSetup ? (
              <div className="nx-row nx-gap-2">
                <Badge tone={welperSetup.discoverable ? "green" : "gray"}>
                  {welperSetup.discoverable ? t("header.visible") : t("header.hidden")}
                </Badge>
                {statusBadge("welperPayout")}
                {statusBadge(isMinorWelper ? "welperGuardian" : "welperBackgroundCheck")}
              </div>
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
        {welperSetup && !welperSetup.discoverable ? (
          <span className="nx-muted">{t("header.hiddenHint")}</span>
        ) : null}
        {tasks.length > 0 ? (
          <>
            <Divider />
            <div className="nx-profile-head-foot">
              <div
                className="nx-profile-progress"
                role="progressbar"
                aria-label={t("header.progressLabel")}
                aria-valuemin={0}
                aria-valuemax={tasks.length}
                aria-valuenow={doneCount}
              >
                <span style={{ width: `${Math.round((doneCount / tasks.length) * 100)}%` }} />
              </div>
              <span className="nx-muted">
                {t("header.progress", { done: doneCount, total: tasks.length })}
              </span>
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

      {/* Level 1: three areas */}
      <div
        role="tablist"
        aria-label={t("areas.label")}
        className="nx-profile-areas"
        onKeyDown={onAreaKeyDown}
      >
        {AREAS.map((area) => (
          <button
            key={area}
            id={`nx-profile-area-${area}`}
            type="button"
            role="tab"
            className="nx-profile-area"
            aria-selected={area === activeArea}
            aria-controls="nx-profile-area-panel"
            tabIndex={area === activeArea ? 0 : -1}
            onClick={() => {
              const first = sectionsByArea[area][0];
              if (area !== activeArea && first) handleTabChange(first);
            }}
          >
            <span className="nx-profile-area-title">{t(`areas.${area}.title`)}</span>
            <span className="nx-profile-area-cap">{t(`areas.${area}.caption`)}</span>
          </button>
        ))}
      </div>

      {/* Level 2: sections of the chosen area + the open section */}
      <div
        id="nx-profile-area-panel"
        role="tabpanel"
        aria-labelledby={`nx-profile-area-${activeArea}`}
        className="nx-profile-body"
      >
        <Card as="div" className="nx-profile-nav">
          <nav aria-label={t("sections.label")} className="nx-col" style={{ gap: 2 }}>
            {sections.map((tab) => {
              const taskId = TASK_FOR_TAB[tab];
              const task = taskId ? taskById.get(taskId) : undefined;
              return (
                <button
                  key={tab}
                  type="button"
                  className="nx-profile-nav-item"
                  aria-current={tab === activeTab ? "true" : undefined}
                  data-tab={tab}
                  onClick={() => handleTabChange(tab)}
                >
                  <span>{tabLabel(tab)}</span>
                  {task ? (
                    <span className="nx-profile-nav-note" data-todo={!task.completed}>
                      {task.completed ? t("status.done") : t("status.todo")}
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
              <ProfilePhotoUpload
                maxWidth="640px"
                labels={photoLabels}
                enableCrop
                required
                currentPhotoUrl={profile?.photoUrl ?? null}
                currentPhotoAlt={fullName || profileLabels.photo.alt}
                description={
                  setupIncomplete
                    ? profileLabels.photo.requiredDescription
                    : profileLabels.photo.optionalDescription
                }
                loading={updateProfile.isPending}
                onUpload={handlePhotoUpload}
                onRemove={setupIncomplete ? undefined : handlePhotoRemove}
              />
              <WelperProfileForm
                defaultValues={profileFormDefaults}
                loading={updateProfile.isPending}
                error={
                  loadError instanceof Error
                    ? apiErrorMessage(loadError)
                    : updateProfile.error instanceof Error
                      ? apiErrorMessage(updateProfile.error, "bio")
                      : undefined
                }
                onSubmit={handleProfileSubmit}
                labels={profileFormLabels}
              />
            </>
          ) : null}

          {activeTab === "offerings" ? (
            <ServiceOfferingList
              labels={{
                listTitle: offeringLabels.listTitle,
                listDescription: offeringLabels.listDescription,
                addOffering: offeringLabels.addOffering,
                searchPlaceholder: offeringLabels.searchPlaceholder,
                active: offeringLabels.active,
                inactive: offeringLabels.inactive,
                edit: offeringLabels.edit,
                delete: offeringLabels.delete,
                activeLabel: offeringLabels.activeLabel,
                uncategorized: profileLabels.uncategorized,
                allCategories: offeringLabels.allCategories,
                allStatus: offeringLabels.allStatus,
                activeOnly: offeringLabels.activeOnly,
                inactiveOnly: offeringLabels.inactiveOnly,
                filterByCategoryAria: offeringLabels.filterByCategoryAria,
                filterByStatusAria: offeringLabels.filterByStatusAria,
                showingCount: offeringLabels.showingCount,
                noOfferingsFound: offeringLabels.noOfferingsFound,
                emptyFirst: offeringLabels.emptyFirst,
                emptyFiltered: offeringLabels.emptyFiltered,
              }}
              offerings={serviceOfferings.map((o) => ({
                id: o.id,
                title: o.title,
                categoryId: o.categoryId,
                categoryName:
                  categoryNameById.get(o.categoryId) ??
                  (o.category?.name
                    ? categoryDisplayName(o.category.name)
                    : profileLabels.uncategorized),
                subcategories: (o.subcategoryIds ?? [])
                  .map((id) => {
                    const name = categoryNameById.get(id);
                    return name ? { id, name } : null;
                  })
                  .filter((sub): sub is { id: string; name: string } => sub !== null),
                description: o.description,
                hourlyRate: o.hourlyRate,
                experienceYears: o.experienceYears,
                active: Boolean(o.active),
              }))}
              serviceCategories={mainCategories.map((cat) => ({
                id: cat.id,
                name: categoryDisplayName(cat.name),
              }))}
              loading={false}
              onAdd={handleAddOffering}
              onEdit={handleEditOffering}
              onDelete={setPendingDeleteOfferingId}
              onToggleActive={handleToggleOfferingActive}
            />
          ) : null}

          {activeTab === "portfolio" ? (
            <WelperProfilePortfolioPanel
              offerings={serviceOfferings.map((o) => ({ id: o.id, title: o.title }))}
            />
          ) : null}

          {activeTab === "availability" ? (
            <div className="nx-cols">
              <div className="nx-cols-main" style={{ flexBasis: 400 }}>
                <TimeSlotAvailability
                  labels={{
                    regularTitle: availabilityLabels.regularTitle,
                    regularDescription: availabilityLabels.regularDescription,
                    addSlotsTitle: availabilityLabels.addSlotsTitle,
                    addSlotsHint: availabilityLabels.addSlotsHint,
                    startTime: availabilityLabels.startTime,
                    endTime: availabilityLabels.endTime,
                    addSlotsButton: availabilityLabels.addSlotsButton,
                    currentSlotsTitle: availabilityLabels.currentSlotsTitle,
                    to: availabilityLabels.to,
                    removeSlotAria: availabilityLabels.removeSlotAria,
                    emptyCallout: availabilityLabels.emptyCallout,
                    endAfterStart: availabilityLabels.endAfterStart,
                    dayNames: availabilityLabels.dayNames,
                  }}
                  defaultSchedule={availabilitySchedule || undefined}
                  loading={updateAvailability.isPending}
                  onChange={async (schedule) => {
                    try {
                      await updateAvailability.mutateAsync({
                        timeSlots: schedule.timeSlots,
                        recurringPattern: "weekly",
                        effectiveStartDate: schedule.effectiveStartDate,
                        effectiveEndDate: schedule.effectiveEndDate,
                      });
                    } catch (err) {
                      console.error("Failed to update availability:", err);
                    }
                  }}
                />
                {availabilitySchedule ? (
                  !hasAvailabilityCalendar ? (
                    <Callout tone="amber">{profileLabels.availability.calendarHint}</Callout>
                  ) : (
                    <AvailabilityExceptions
                      labels={exceptionsLabels}
                      dateLocale={dateFnsLocale}
                      exceptions={availabilityExceptions}
                      holidays={holidaysForUi}
                      holidaysLoading={holidaysLoading}
                      loading={addException.isPending || removeException.isPending}
                      onAdd={async (exception) => {
                        if (!calendarIdForExceptions) return;
                        try {
                          await addException.mutateAsync(exception);
                        } catch (err) {
                          console.error("Failed to add availability exception:", err);
                        }
                      }}
                      onRemove={async (id) => {
                        try {
                          await removeException.mutateAsync(id);
                        } catch (err) {
                          console.error("Failed to remove availability exception:", err);
                        }
                      }}
                      onUpdate={() => {
                        // Update is not implemented in the API; remove and re-add instead.
                      }}
                      onAddHoliday={async (holiday) => {
                        if (!calendarIdForExceptions) return;
                        try {
                          await addException.mutateAsync({
                            date: holiday.date,
                            endDate: holiday.endDate ?? undefined,
                            available: false,
                            reason: holiday.name,
                          });
                        } catch (err) {
                          console.error("Failed to add holiday as exception:", err);
                        }
                      }}
                    />
                  )
                ) : null}
              </div>
              <div className="nx-cols-side" style={{ flexBasis: 240 }}>
                <AvailabilityScheduleStats
                  timeSlots={availabilitySchedule?.timeSlots ?? []}
                  availabilityExceptions={availabilityExceptions}
                  labels={{
                    withExceptions: availabilityLabels.statsWithExceptions,
                    regularOnly: availabilityLabels.statsRegularOnly,
                    dayShort: availabilityLabels.dayLabels,
                  }}
                />
              </div>
            </div>
          ) : null}

          {activeTab === "serviceArea" ? (
            <ServiceAreaCard
              defaultArea={radiusServiceAreaForForm(profile?.serviceArea)}
              loading={updateProfile.isPending}
              onSave={handleServiceAreaSave}
              saveSuccessMessage={profileLabels.serviceArea.saved}
              title={profileLabels.serviceArea.title}
              description={profileLabels.serviceArea.description}
              selectorLabels={serviceAreaLabels.selector}
              addressLabels={serviceAreaLabels.address}
              provinceLabels={serviceAreaLabels.provinceLabels}
              error={
                updateProfile.error instanceof Error
                  ? apiErrorMessage(updateProfile.error)
                  : undefined
              }
            />
          ) : null}

          {activeTab === "backgroundCheck" ? <WelperProfileBackgroundCheckPanel /> : null}
          {activeTab === "guardian" ? <WelperProfileGuardianPanel /> : null}
          {activeTab === "payout" ? <WelperProfilePayoutPanel /> : null}
        </section>
      </div>

      <Dialog open={isOfferingDialogOpen} onOpenChange={handleOfferingDialogOpenChange}>
        <DialogContent
          title={editingOffering ? offeringLabels.dialogEdit : offeringLabels.dialogAdd}
        >
          <ServiceOfferingForm
            labels={offeringFormLabels}
            defaultValues={editingOffering || undefined}
            loading={createOffering.isPending || updateOffering.isPending}
            error={
              createOffering.error instanceof Error
                ? apiErrorMessage(createOffering.error, "serviceOffering")
                : updateOffering.error instanceof Error
                  ? apiErrorMessage(updateOffering.error, "serviceOffering")
                  : undefined
            }
            onSubmit={handleOfferingSubmit}
            serviceCategories={mainCategories}
            subcategories={subcategories}
            getCategoryDisplayName={categoryDisplayName}
            onCategoryChange={handleCategoryChange}
            defaultServiceArea={radiusServiceAreaForForm(profile?.serviceArea)}
            inDialog={true}
          />
        </DialogContent>
      </Dialog>

      <ActionConfirmDialog
        open={pendingDeleteOfferingId !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteOfferingId(null);
        }}
        title={offeringLabels.deleteTitle}
        description={offeringLabels.deleteDescription}
        confirmLabel={offeringLabels.deleteConfirm}
        cancelLabel={offeringLabels.deleteCancel}
        variant="danger"
        pending={deleteOffering.isPending}
        onConfirm={handleConfirmDeleteOffering}
      />
    </Page>
  );
}
