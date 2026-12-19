"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Settings2 } from "lucide-react";
import { replaceTab } from "@/components/next/lib/replace-tab";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import {
  Avatar,
  Btn,
  Callout,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LinkBtn,
  Page,
  Skeleton,
  TabPanel,
  Tabs,
} from "@/components/next/ui";
import { ProfilePhoto } from "@/components/next/ui/photo-upload";
import {
  useCustomerProfile,
  useFavoriteWelpers,
  useRemoveFavoriteWelper,
  useUpdateCustomerProfile,
} from "@/lib/hooks/use-profile";
import { getPresignedUrl, uploadFileToS3 } from "@/lib/services/upload-service";
import {
  useCustomerProfileLabels,
  useProfilePhotoUploadLabels,
  useWelperProfileLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import { CustomerPersonalPanel } from "./customer-personal-panel";

const CUSTOMER_PROFILE_TABS = ["personal", "favorites"] as const;
type CustomerTab = (typeof CUSTOMER_PROFILE_TABS)[number];

function isCustomerTab(value: string | null): value is CustomerTab {
  return value !== null && (CUSTOMER_PROFILE_TABS as readonly string[]).includes(value);
}

const TAB_ID_PREFIX = "nx-profile-customer";

export function CustomerProfile({ userId }: { userId: string }) {
  const searchParams = useSearchParams();
  const { status: sessionStatus } = useSession();
  const sessionReady = sessionStatus === "authenticated";
  const t = useTranslations("next.profile");
  const help = useTranslations("dashboard.customerSupport");
  const tCommon = useTranslations("next.shell.common");

  const labels = useCustomerProfileLabels();
  const welperProfileLabels = useWelperProfileLabels();
  const photoLabels = useProfilePhotoUploadLabels();
  const apiErrorMessage = useApiErrorMessage();

  // Same contract as the classic screen: unknown tabs (e.g. the setup checklist's
  // `?tab=profile`, or the retired `preferences`) land on Personal and the URL is corrected.
  const tabParam = searchParams.get("tab");
  const activeTab = isCustomerTab(tabParam) ? tabParam : "personal";
  useEffect(() => {
    if (tabParam && !isCustomerTab(tabParam)) replaceTab("personal");
  }, [tabParam]);

  const {
    data: profile,
    isLoading: profileLoading,
    error: loadError,
    refetch: retryProfile,
  } = useCustomerProfile(userId, sessionReady);
  const favoritesQuery = useFavoriteWelpers(sessionReady ? userId : "");
  const updateProfile = useUpdateCustomerProfile();
  const removeFavorite = useRemoveFavoriteWelper();

  // A background session refresh must not swap a rendered profile for the skeleton.
  const isLoading = profile == null && (sessionStatus === "loading" || profileLoading);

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

  const canEdit = !loadError || !!profile;
  const errorText =
    loadError instanceof Error ? apiErrorMessage(loadError) : loadError ? labels.loadError : undefined;

  const fullName = [profile?.firstName, profile?.lastName].filter(Boolean).join(" ");

  if (isLoading) {
    return (
      <Page maxWidth={860}>
        <h1 className="nx-sr">{labels.title}</h1>
        <div role="status" aria-label={t("loading")} className="nx-col nx-gap-4">
          <Skeleton height={140} />
          <Skeleton height={320} />
        </div>
      </Page>
    );
  }

  return (
    <Page maxWidth={860}>
      <Card className="nx-profile-head" aria-labelledby="nx-profile-title">
        <div className="nx-profile-head-top">
          {canEdit && (
            <ProfilePhoto
              labels={photoLabels}
              photoUrl={profile?.photoUrl ?? null}
              name={fullName}
              description={welperProfileLabels.photo.customerDescription}
              onUpload={handlePhotoUpload}
              onRemove={handlePhotoRemove}
            />
          )}
          <div className="nx-profile-head-text">
            <h1 id="nx-profile-title" className="nx-h1">{fullName || labels.title}</h1>
            {fullName && <span className="nx-muted">{labels.title}</span>}
          </div>
          <LinkBtn variant="secondary" size="sm" href="/dashboard/settings">
            <Settings2 size={16} aria-hidden /> {help("settings")}
          </LinkBtn>
        </div>
      </Card>

      {errorText && !profile ? (
        <ErrorState
          message={labels.loadError}
          retryLabel={tCommon("retry")}
          onRetry={() => void retryProfile()}
        />
      ) : errorText ? (
        <Callout tone="red" role="alert">
          {errorText}
        </Callout>
      ) : null}

      <Tabs
        label={t("customer.tabsLabel")}
        idPrefix={TAB_ID_PREFIX}
        value={activeTab}
        onChange={replaceTab}
        tabs={[
          { value: "personal", label: labels.tabs.personal },
          { value: "favorites", label: labels.tabs.favorites },
        ]}
      />

      {activeTab === "personal" ? (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="personal">
          {canEdit && <CustomerPersonalPanel userId={userId} profile={profile} />}
        </TabPanel>
      ) : (
        <TabPanel idPrefix={TAB_ID_PREFIX} value="favorites">
          <Favorites
            query={favoritesQuery}
            sessionPending={!sessionReady}
            labels={labels.favorites}
            removing={removeFavorite.isPending}
            removeFailed={removeFavorite.isError}
            onRemove={(id) => removeFavorite.mutate(id)}
            retryLabel={tCommon("retry")}
            loadErrorLabel={tCommon("loadError")}
            loadingLabel={tCommon("loading")}
          />
        </TabPanel>
      )}
    </Page>
  );
}

function Favorites({
  query,
  sessionPending,
  labels,
  removing,
  removeFailed,
  onRemove,
  retryLabel,
  loadErrorLabel,
  loadingLabel,
}: {
  query: ReturnType<typeof useFavoriteWelpers>;
  sessionPending: boolean;
  labels: ReturnType<typeof useCustomerProfileLabels>["favorites"];
  removing: boolean;
  removeFailed: boolean;
  onRemove: (favoriteId: string) => void;
  retryLabel: string;
  loadErrorLabel: string;
  loadingLabel: string;
}) {
  const t = useTranslations("next.profile");
  const [search, setSearch] = useState("");

  const favorites = useMemo(
    () =>
      (query.data?.items ?? []).map((favorite) => ({
        id: favorite.id,
        welperId: favorite.welper?.id,
        photoUrl: favorite.welper?.photoUrl,
        name: favorite.welper?.displayName || labels.unknownWelper,
        location: favorite.welper?.serviceArea?.centerAddress?.city || labels.unknownLocation,
      })),
    [query.data, labels.unknownWelper, labels.unknownLocation],
  );

  const needle = search.trim().toLowerCase();
  const shown = needle
    ? favorites.filter(
        (favorite) =>
          favorite.name.toLowerCase().includes(needle) ||
          favorite.location.toLowerCase().includes(needle),
      )
    : favorites;

  if (query.data == null && (sessionPending || query.isLoading)) {
    return (
      <div role="status" aria-label={loadingLabel} className="nx-grid">
        <Skeleton height={150} />
        <Skeleton height={150} />
      </div>
    );
  }

  if (query.isError && query.data == null) {
    return (
      <ErrorState
        message={loadErrorLabel}
        retryLabel={retryLabel}
        onRetry={() => void query.refetch()}
      />
    );
  }

  if (favorites.length === 0) {
    return (
      <Card>
        <EmptyState illustration="favorites" title={labels.emptyTitle}>
          {labels.emptyDescription}
        </EmptyState>
      </Card>
    );
  }

  return (
    <div className="nx-col nx-gap-4">
      <div className="nx-col nx-gap-1">
        <h2 className="nx-h2">{labels.heading}</h2>
        <p className="nx-muted" style={{ margin: 0 }}>
          {labels.headingDescription}
        </p>
      </div>

      <Field label={t("favorites.searchLabel")}>
        {({ id }) => (
          <Input
            id={id}
            type="search"
            placeholder={labels.searchPlaceholder}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
      </Field>

      <span className="nx-muted" role="status">
        {labels.showingCount(shown.length, favorites.length)}
      </span>

      {removeFailed ? (
        <Callout tone="red" role="alert">
          {t("favorites.removeFailed")}
        </Callout>
      ) : null}

      {shown.length === 0 ? (
        <Card>
          <EmptyState title={labels.noMatchTitle}>{labels.noMatchDescription}</EmptyState>
        </Card>
      ) : (
        <ul className="nx-grid" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {shown.map((favorite) => (
            <Card as="li" key={favorite.id} className="nx-profile-fav">
              <div className="nx-row nx-gap-3" style={{ flexWrap: "nowrap", minWidth: 0 }}>
                <Avatar src={favorite.photoUrl} name={favorite.name} size={48} />
                <div className="nx-col" style={{ gap: 2, minWidth: 0 }}>
                  <h3 className="nx-h3 nx-profile-fav-name">{favorite.name}</h3>
                  <span className="nx-muted">
                    {labels.serviceProvider} · {favorite.location}
                  </span>
                </div>
              </div>
              <div className="nx-row nx-gap-2">
                {favorite.welperId ? (
                  <LinkBtn
                    href={`/dashboard/booking/new?welperId=${favorite.welperId}`}
                    size="sm"
                    className="nx-grow"
                    aria-label={t("favorites.rebookAria", { name: favorite.name })}
                  >
                    {labels.quickRebook}
                  </LinkBtn>
                ) : null}
                <Btn
                  variant="danger"
                  size="sm"
                  disabled={removing}
                  aria-label={t("favorites.removeAria", { name: favorite.name })}
                  onClick={() => onRemove(favorite.id)}
                >
                  {labels.remove}
                </Btn>
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
