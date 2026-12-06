"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LocateFixed, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { forwardGeocode, reverseGeocode } from "@welpco/api-client/services/geocode.service";
import { resolveServiceAreaRadiusKm } from "@welpco/ui/platform/profile-management";
import { CANADIAN_PROVINCES, CANADIAN_PROVINCE_CODES } from "@welpco/validation";

import { Btn, Callout, Field, FormLine, Input } from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import { useUpdateWelperProfile } from "@/lib/hooks/use-profile";
import { useCanadianProvinceLabels } from "@/lib/i18n/use-canadian-provinces";
import { useApiErrorMessage } from "@/lib/i18n/use-api-error-message";
import type { ServiceArea, WelperProfile } from "@/types";

import { Panel, SaveFoot, type PanelStatus } from "@/components/next/ui/panel";
import { ServiceAreaMap } from "./service-area-map";

/** How far a Welper travels, in kilometres (same choices as the phone app). */
const RADIUS_OPTIONS_KM = [5, 10, 15, 25, 40, 60, 100];
const RADIUS_DEFAULT_KM = 25;

interface AreaValues {
  city: string;
  province: string;
  postalCode: string;
  radiusKm: number;
}

type AreaField = "city" | "province" | "postalCode";

/** "m5v2t6" → "M5V 2T6". */
function formatPostalCode(text: string): string {
  const clean = text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  return clean.length > 3 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
}

function isPostalCode(text: string): boolean {
  return /^[A-Z]\d[A-Z] \d[A-Z]\d$/.test(formatPostalCode(text));
}

function valuesFrom(area: ServiceArea | null | undefined): AreaValues {
  const centre = area?.centerAddress;
  const saved = area ? resolveServiceAreaRadiusKm(area) : undefined;
  return {
    city: (centre?.city ?? "").trim(),
    province: (centre?.stateProvince ?? "").trim().toUpperCase(),
    postalCode: formatPostalCode(centre?.zipPostalCode ?? ""),
    radiusKm: saved && Number.isFinite(saved) && saved > 0 ? Math.round(saved) : RADIUS_DEFAULT_KM,
  };
}

/** Where the Welper is based and how far they travel. */
export function AreaPanel({
  userId,
  profile,
  status,
}: {
  userId: string;
  profile: WelperProfile | null | undefined;
  status: PanelStatus | null;
}) {
  const t = useTranslations("next.profile.panels.area");
  const provinceLabels = useCanadianProvinceLabels();
  const apiErrorMessage = useApiErrorMessage();
  const update = useUpdateWelperProfile();

  const saved = valuesFrom(profile?.serviceArea);
  const [draft, setDraft] = useState<AreaValues | null>(null);
  const [errors, setErrors] = useState<Partial<Record<AreaField, string>>>({});
  const [justSaved, setJustSaved] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState<string | null>(null);

  const values = draft ?? saved;
  const dirty = JSON.stringify(values) !== JSON.stringify(saved);

  function set<K extends keyof AreaValues>(key: K, value: AreaValues[K]) {
    setDraft({ ...values, [key]: value });
    setJustSaved(false);
    if (key !== "radiusKm") setErrors((current) => ({ ...current, [key]: undefined }));
  }

  // The map centre: the saved point while the postal code is unchanged,
  // otherwise the typed postal code, looked up once it is complete.
  const savedCentre = profile?.serviceAreaCenter ?? null;
  const useSaved = !!savedCentre && values.postalCode === saved.postalCode;
  const lookup = useQuery({
    queryKey: ["serviceAreaCentre", values.postalCode],
    queryFn: () => forwardGeocode(values.postalCode, "CA"),
    enabled: !useSaved && isPostalCode(values.postalCode),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
  const lookedUp =
    typeof lookup.data?.latitude === "number" && typeof lookup.data?.longitude === "number"
      ? { latitude: lookup.data.latitude, longitude: lookup.data.longitude }
      : null;
  const centre = useSaved ? savedCentre : isPostalCode(values.postalCode) ? lookedUp : null;
  const place = values.city.trim() || values.postalCode || null;

  // A radius saved elsewhere (the classic form takes any number) stays selectable.
  const radiusOptions = RADIUS_OPTIONS_KM.includes(saved.radiusKm)
    ? RADIUS_OPTIONS_KM
    : [...RADIUS_OPTIONS_KM, saved.radiusKm].sort((a, b) => a - b);

  function useMyLocation() {
    if (locating || !("geolocation" in navigator)) {
      if (!("geolocation" in navigator)) setLocationNote(t("locationFailed"));
      return;
    }
    setLocating(true);
    setLocationNote(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void reverseGeocode(position.coords.latitude, position.coords.longitude)
          .then((found) => {
            const province = (found.provinceCode ?? "").toUpperCase();
            if (!found.postalCode && !CANADIAN_PROVINCE_CODES.has(province)) {
              setLocationNote(t("locationFailed"));
              return;
            }
            setDraft((current) => {
              const base = current ?? saved;
              return {
                ...base,
                postalCode: found.postalCode ? formatPostalCode(found.postalCode) : base.postalCode,
                province: CANADIAN_PROVINCE_CODES.has(province) ? province : base.province,
              };
            });
            setJustSaved(false);
            setErrors((current) => ({ ...current, postalCode: undefined, province: undefined }));
            setLocationNote(t("locationFilled"));
          })
          .catch(() => setLocationNote(t("locationFailed")))
          .finally(() => setLocating(false));
      },
      (error) => {
        setLocating(false);
        setLocationNote(error.code === error.PERMISSION_DENIED ? t("locationDenied") : t("locationFailed"));
      },
      { maximumAge: 5 * 60 * 1000, timeout: 15_000 },
    );
  }

  async function save() {
    if (update.isPending) return;
    const found: Partial<Record<AreaField, string>> = {};
    if (values.city.trim().length < 2) found.city = t("errors.city");
    if (!CANADIAN_PROVINCE_CODES.has(values.province)) found.province = t("errors.province");
    if (!isPostalCode(values.postalCode)) found.postalCode = t("errors.postalCode");
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      await update.mutateAsync({
        userId,
        data: {
          serviceArea: {
            type: "radius",
            radiusKm: values.radiusKm,
            centerAddress: {
              // The street is not asked for here; keep one entered earlier.
              streetAddress: profile?.serviceArea?.centerAddress?.streetAddress ?? "",
              city: values.city.trim().replace(/\s+/g, " "),
              stateProvince: values.province,
              zipPostalCode: values.postalCode,
              country: "CA",
            },
          },
        },
      });
      setDraft(null);
      setJustSaved(true);
    } catch {
      // Shown from the mutation below.
    }
  }

  const saveError = update.error instanceof Error ? apiErrorMessage(update.error) : null;

  return (
    <Panel
      Icon={MapPin}
      title={t("title")}
      lead={t("lead")}
      status={status}
      footer={
        <SaveFoot
          note={dirty ? t("unsaved") : justSaved ? t("saved") : null}
          tone={!dirty && justSaved ? "good" : "muted"}
        >
          <Btn onClick={() => void save()} loading={update.isPending} disabled={!dirty || update.isPending}>
            {t("save")}
          </Btn>
        </SaveFoot>
      }
    >
      {saveError ? (
        <Callout tone="red" role="alert">
          {saveError}
        </Callout>
      ) : null}

      <div className="nx-area">
        <div className="nx-area-form">
          <h4 className="nx-panel-sub">{t("baseTitle")}</h4>
          <FormLine>
            <Field label={t("postalCode")} error={errors.postalCode} flex="1 1 140px">
              {(ids) => (
                <Input
                  id={ids.id}
                  aria-describedby={ids.describedBy}
                  aria-invalid={ids.invalid}
                  value={values.postalCode}
                  onChange={(event) => set("postalCode", formatPostalCode(event.target.value))}
                  placeholder="A1A 1A1"
                  autoComplete="postal-code"
                  autoCapitalize="characters"
                  spellCheck={false}
                />
              )}
            </Field>
            <Field label={t("city")} error={errors.city} flex="2 1 200px">
              {(ids) => (
                <Input
                  id={ids.id}
                  aria-describedby={ids.describedBy}
                  aria-invalid={ids.invalid}
                  value={values.city}
                  onChange={(event) => set("city", event.target.value)}
                  autoComplete="address-level2"
                />
              )}
            </Field>
          </FormLine>
          <Field label={t("province")} error={errors.province}>
            {(ids) => (
              <Select
                id={ids.id}
                aria-describedby={ids.describedBy}
                aria-invalid={ids.invalid}
                value={values.province}
                onChange={(next) => set("province", next)}
                autoComplete="address-level1"
              >
                <option value="">{t("provincePlaceholder")}</option>
                {CANADIAN_PROVINCES.map((province) => (
                  <option key={province.code} value={province.code}>
                    {provinceLabels[province.code] ?? province.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="nx-panel-actions">
            <Btn variant="tint" size="sm" onClick={useMyLocation} loading={locating} disabled={locating}>
              <LocateFixed size={16} strokeWidth={2} aria-hidden />
              {locating ? t("locating") : t("useLocation")}
            </Btn>
            <span className="nx-panel-inline-note" role="status">
              {locationNote}
            </span>
          </div>

          <h4 className="nx-panel-sub">{t("radiusTitle")}</h4>
          <div role="group" aria-label={t("radiusTitle")} className="nx-chips">
            {radiusOptions.map((km) => (
              <button
                key={km}
                type="button"
                className="nx-chip"
                aria-pressed={km === values.radiusKm}
                onClick={() => set("radiusKm", km)}
              >
                {t("km", { km })}
              </button>
            ))}
          </div>
        </div>

        <ServiceAreaMap
          centre={centre}
          radiusKm={values.radiusKm}
          place={place}
          pending={lookup.isFetching}
        />
      </div>
    </Panel>
  );
}
