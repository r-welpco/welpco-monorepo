import { StyleSheet, View } from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";
import { Icon, RADIUS, Skeleton, SPACE, Text, useTheme } from "@welpco/ui-native";
import { regionForRadius } from "./forms";

export interface ServiceAreaMapProps {
  /** Centre of the area; null while unknown. */
  centre: { latitude: number; longitude: number } | null;
  radiusKm: number;
  loading?: boolean;
  /** Shown instead of the map when there is no centre. */
  emptyMessage: string;
  accessibilityLabel: string;
  caption?: string;
}

const HEIGHT = 220;

/**
 * Read-only map of the welper's travel circle. It doesn't pan or zoom, so it
 * never fights the form's scroll; the form's fields are what change it.
 */
export function ServiceAreaMap({ centre, radiusKm, loading, emptyMessage, accessibilityLabel, caption }: ServiceAreaMapProps) {
  const { colors, scheme } = useTheme();

  if (!centre) {
    return loading ? (
      <Skeleton height={HEIGHT} radius="large" />
    ) : (
      <View style={[styles.frame, styles.empty, { borderColor: colors.border, backgroundColor: colors.roles.neutral[3] }]}>
        <Icon name="map-outline" size={28} color="neutral" />
        <Text size="2" color="muted" align="center">
          {emptyMessage}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.frame, { borderColor: colors.border }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
      >
        <MapView
          style={StyleSheet.absoluteFill}
          region={regionForRadius(centre, radiusKm)}
          userInterfaceStyle={scheme === "dark" ? "dark" : "light"}
          scrollEnabled={false}
          zoomEnabled={false}
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}
          showsCompass={false}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
        >
          <Circle
            center={centre}
            radius={radiusKm * 1000}
            strokeWidth={2}
            strokeColor={colors.roles.primary[9]}
            fillColor={`${colors.roles.primary[9]}26`}
          />
          <Marker coordinate={centre} pinColor={colors.roles.primary[9]} tracksViewChanges={false} />
        </MapView>
      </View>
      {caption ? (
        <Text size="2" color="muted">
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACE["2"] },
  frame: { height: HEIGHT, borderRadius: RADIUS.large, borderWidth: 1, overflow: "hidden" },
  empty: { alignItems: "center", justifyContent: "center", gap: SPACE["2"], padding: SPACE["5"] },
});
