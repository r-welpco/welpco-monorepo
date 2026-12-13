import type { ReactNode } from "react";
import { Modal, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme-provider";
import { PAGE_GUTTER, SPACE } from "../theme/tokens";
import { useReducedMotion } from "./internal";
import { Button } from "./button";
import { Heading } from "./text";

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** Label for the close button, e.g. "Cancel" or "Done". */
  closeLabel: string;
  children: ReactNode;
}

/**
 * Modal sheet (elevation level 3). Native page sheet on iOS
 * (swipe down to dismiss); full-screen modal on Android (back button closes).
 * One sheet at a time — never stack them.
 */
export function Sheet({ visible, onClose, title, closeLabel, children }: SheetProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Modal
      visible={visible}
      onRequestClose={onClose}
      animationType={reduced ? "none" : "slide"}
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
    >
      <SafeAreaView
        edges={Platform.OS === "ios" ? ["left", "right", "bottom"] : ["top", "bottom", "left", "right"]}
        style={[styles.flex, { backgroundColor: colors.background }]}
      >
        {Platform.OS === "ios" ? (
          <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />
        ) : null}
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Heading size="5" style={styles.title} numberOfLines={2}>
            {title}
          </Heading>
          <Button variant="ghost" color="neutral" size="2" onPress={onClose}>
            {closeLabel}
          </Button>
        </View>
        <View style={styles.flex}>{children}</View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginTop: SPACE["2"] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    paddingLeft: PAGE_GUTTER,
    paddingRight: SPACE["2"],
    paddingVertical: Platform.OS === "android" ? SPACE["3"] : SPACE["2"],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1 },
});
