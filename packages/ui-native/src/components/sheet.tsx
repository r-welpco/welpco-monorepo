import type { ReactNode } from "react";
import { Modal, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme/theme-provider";
import { PAGE_GUTTER, SPACE } from "../theme/tokens";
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
 * Modal sheet (elevation level 3, bible §11). Native page sheet on iOS
 * (swipe down to dismiss); full-screen modal on Android (back button closes).
 * One sheet at a time — never stack them (§11.1).
 */
export function Sheet({ visible, onClose, title, closeLabel, children }: SheetProps) {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      onRequestClose={onClose}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
    >
      <SafeAreaView
        edges={Platform.OS === "ios" ? ["bottom"] : ["top", "bottom"]}
        style={[styles.flex, { backgroundColor: colors.background }]}
      >
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Heading size="5" style={styles.title} numberOfLines={1}>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE["3"],
    paddingLeft: PAGE_GUTTER,
    paddingRight: SPACE["2"],
    paddingVertical: SPACE["2"],
    borderBottomWidth: 1,
  },
  title: { flex: 1 },
});
