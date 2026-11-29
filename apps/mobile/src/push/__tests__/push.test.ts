import * as Notifications from "expo-notifications";
import { toPushPermission } from "../push";
import { isForOpenChat, setOpenChat } from "../foreground";

jest.mock("expo-notifications", () => ({
  IosAuthorizationStatus: { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  AndroidImportance: { HIGH: 4 },
}));

describe("toPushPermission", () => {
  it("treats provisional iOS authorization as granted", () => {
    expect(toPushPermission({ status: "granted" as never, canAskAgain: true })).toBe("granted");
    expect(
      toPushPermission({
        status: "undetermined" as never,
        canAskAgain: true,
        ios: { status: Notifications.IosAuthorizationStatus.PROVISIONAL } as never,
      }),
    ).toBe("granted");
  });

  it("is denied only when the system won't ask again", () => {
    expect(toPushPermission({ status: "denied" as never, canAskAgain: false })).toBe("denied");
    expect(toPushPermission({ status: "denied" as never, canAskAgain: true })).toBe("undetermined");
  });
});

describe("foreground pushes", () => {
  it("hides only messages for the conversation on screen", () => {
    setOpenChat("b1");
    expect(isForOpenChat({ category: "message", bookingId: "b1" })).toBe(true);
    expect(isForOpenChat({ category: "message", bookingId: "b2" })).toBe(false);
    expect(isForOpenChat({ category: "booking", bookingId: "b1" })).toBe(false);
    setOpenChat(null);
    expect(isForOpenChat({ category: "message", bookingId: "b1" })).toBe(false);
  });
});
