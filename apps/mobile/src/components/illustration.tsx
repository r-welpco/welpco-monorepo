import { useEffect, useState } from "react";
import { Animated, Easing } from "react-native";
import { Image } from "expo-image";
import { DURATION, useReducedMotion } from "@welpco/ui-native";

// Static imports keep the artwork available offline in the app bundle.
const scenes = {
  welcome: require("../../../../assets/illustrations/welcome.svg"),
  key: require("../../../../assets/illustrations/key.svg"),
  bookings: require("../../../../assets/illustrations/bookings.svg"),
  history: require("../../../../assets/illustrations/history.svg"),
  search: require("../../../../assets/illustrations/search.svg"),
  messages: require("../../../../assets/illustrations/messages.svg"),
  notifications: require("../../../../assets/illustrations/notifications.svg"),
  earnings: require("../../../../assets/illustrations/earnings.svg"),
  jobs: require("../../../../assets/illustrations/jobs.svg"),
  requests: require("../../../../assets/illustrations/requests.svg"),
  sent: require("../../assets/art/calendar.png"),
};

export function Illustration({ name }: { name: keyof typeof scenes }) {
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const sent = name === "sent";

  useEffect(() => {
    if (reduced) {
      scale.setValue(1);
      return;
    }
    scale.setValue(sent ? 0.84 : 0.95);
    const entrance = Animated.timing(scale, {
      toValue: 1,
      duration: sent ? DURATION.slow : DURATION.standard,
      easing: Easing.out(sent ? Easing.back(1.8) : Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    entrance.start();
    return () => entrance.stop();
  }, [name, reduced, scale, sent]);

  const size = name === "welcome" ? { width: 164, height: 82 }
    : name === "key" || sent ? { width: 96, height: 72 }
    : { width: 156, height: 100 };

  return (
    <Animated.View pointerEvents="none" style={{ transform: [{ scale }] }}>
      <Image
        source={scenes[name]}
        style={size}
        contentFit="contain"
        accessible={false}
      />
    </Animated.View>
  );
}
