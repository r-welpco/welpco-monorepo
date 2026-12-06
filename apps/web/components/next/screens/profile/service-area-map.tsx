"use client";

/**
 * Picture of the Welper's travel circle. The BFF draws the map, so no map key
 * or script reaches the browser. Without a centre, or when the map can't be
 * drawn, a plain diagram of the radius is shown instead.
 */

import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { getServiceAreaMap } from "@welpco/api-client/services/geocode.service";

import { Skeleton } from "@/components/next/ui";
import { useIsDarkTheme } from "@/components/next/lib/use-is-dark-theme";

export function ServiceAreaMap({
  centre,
  radiusKm,
  place,
  pending = false,
}: {
  centre: { latitude: number; longitude: number } | null | undefined;
  radiusKm: number;
  /** City or postal code the circle is drawn around. */
  place?: string | null;
  /** True while the centre is being looked up. */
  pending?: boolean;
}) {
  const t = useTranslations("next.profile.serviceAreaMap");
  const dark = useIsDarkTheme();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["serviceAreaMap", centre?.latitude, centre?.longitude, radiusKm, dark],
    queryFn: () => getServiceAreaMap(centre!.latitude, centre!.longitude, radiusKm, dark),
    enabled: !!centre,
    staleTime: 60 * 60 * 1000,
    retry: false,
    placeholderData: (previous) => previous,
  });

  const loading = pending || (!!centre && isLoading);
  const image = centre && !isError ? data?.image : undefined;
  const alt = place ? t("altCity", { km: radiusKm, city: place }) : t("alt", { km: radiusKm });

  return (
    <figure className="nx-area-map">
      {loading && !image ? (
        <div role="status" aria-label={t("loading")}>
          <Skeleton height={240} />
        </div>
      ) : image ? (
        // A data URL from our own API; next/image has nothing to optimise here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={alt} width={640} height={300} />
      ) : (
        <div className="nx-area-dial" role="img" aria-label={alt}>
          <span className="nx-area-dial-ring" />
          <span className="nx-area-dial-ring nx-area-dial-ring-inner" />
          <span className="nx-area-dial-pin">
            <MapPin size={22} strokeWidth={2} />
          </span>
          <span className="nx-area-dial-km">{t("km", { km: radiusKm })}</span>
        </div>
      )}
      <figcaption className="nx-muted">
        {place ? t("around", { km: radiusKm, place }) : t("aroundEmpty", { km: radiusKm })}
      </figcaption>
    </figure>
  );
}
