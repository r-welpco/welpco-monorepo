"use client";

/**
 * Read-only picture of the welper's saved travel circle. The BFF draws it, so
 * no map key or script reaches the browser. When the map can't be drawn the
 * card simply isn't shown; the form below still works.
 */

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { getServiceAreaMap } from "@welpco/api-client/services/geocode.service";

import { Skeleton } from "@/components/next/ui";
import { useIsDarkTheme } from "@/components/next/lib/use-is-dark-theme";

export function ServiceAreaMap({
  centre,
  radiusKm,
  city,
}: {
  centre: { latitude: number; longitude: number } | null | undefined;
  radiusKm: number;
  city?: string | null;
}) {
  const t = useTranslations("next.profile.serviceAreaMap");
  const dark = useIsDarkTheme();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["serviceAreaMap", centre?.latitude, centre?.longitude, radiusKm, dark],
    queryFn: () => getServiceAreaMap(centre!.latitude, centre!.longitude, radiusKm, dark),
    enabled: !!centre,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });

  if (!centre || isError) return null;

  const alt = city ? t("altCity", { km: radiusKm, city }) : t("alt", { km: radiusKm });

  return (
    <figure className="nx-profile-area-map">
      {isLoading || !data ? (
        <div role="status" aria-label={t("loading")}>
          <Skeleton height={220} />
        </div>
      ) : (
        // A data URL from our own API; next/image has nothing to optimise here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data.image} alt={alt} width={640} height={300} />
      )}
      <figcaption className="nx-muted">{t("caption")}</figcaption>
    </figure>
  );
}
