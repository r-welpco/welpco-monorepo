import { StyleSheet, View } from "react-native";
import { Badge, Icon, SPACE } from "@welpco/ui-native";
import { categoryIcon } from "@/features/explore/category-display";

/** Shared by the featured visit on Explore and the booking itself. */
export function VisitHeading({ status, offering }: { status: string; offering?: string | null }) {
  return (
    <View style={styles.heading}>
      <Badge tone="onBrand">{status}</Badge>
      <Icon name={categoryIcon(offering ?? "")} size={22} color="onBrand" />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACE["2"],
  },
});
