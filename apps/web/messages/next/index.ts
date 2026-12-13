/**
 * Strings that exist only in the redesigned dashboard, one file pair per
 * screen. They are merged under the `next` namespace by `loadNextMessages`,
 * so `next.<screen>.<key>` is the full message id.
 */
import shellEn from "./shell.en.json";
import shellFr from "./shell.fr.json";
import homeEn from "./home.en.json";
import homeFr from "./home.fr.json";
import searchEn from "./search.en.json";
import searchFr from "./search.fr.json";
import bookingsEn from "./bookings.en.json";
import bookingsFr from "./bookings.fr.json";
import bookingDetailEn from "./booking-detail.en.json";
import bookingDetailFr from "./booking-detail.fr.json";
import bookingNewEn from "./booking-new.en.json";
import bookingNewFr from "./booking-new.fr.json";
import messagesEn from "./messages.en.json";
import messagesFr from "./messages.fr.json";
import notificationsEn from "./notifications.en.json";
import notificationsFr from "./notifications.fr.json";
import marketplaceEn from "./marketplace.en.json";
import marketplaceFr from "./marketplace.fr.json";
import profileEn from "./profile.en.json";
import profileFr from "./profile.fr.json";
import settingsEn from "./settings.en.json";
import settingsFr from "./settings.fr.json";
import guidesEn from "./guides.en.json";
import guidesFr from "./guides.fr.json";
import disputesEn from "./disputes.en.json";
import disputesFr from "./disputes.fr.json";
import shareEn from "./share.en.json";
import shareFr from "./share.fr.json";
import setupEn from "./setup.en.json";
import setupFr from "./setup.fr.json";
import earningsEn from "./earnings.en.json";
import earningsFr from "./earnings.fr.json";
import authEn from "./auth.en.json";
import authFr from "./auth.fr.json";
import safetyEn from "./safety.en.json";
import safetyFr from "./safety.fr.json";

export const nextMessages = {
  en: {
    shell: shellEn,
    home: homeEn,
    search: searchEn,
    bookings: bookingsEn,
    bookingDetail: bookingDetailEn,
    bookingNew: bookingNewEn,
    messages: messagesEn,
    notifications: notificationsEn,
    marketplace: marketplaceEn,
    profile: profileEn,
    settings: settingsEn,
    guides: guidesEn,
    disputes: disputesEn,
    share: shareEn,
    safety: safetyEn,
    setup: setupEn,
    earnings: earningsEn,
    auth: authEn,
  },
  fr: {
    shell: shellFr,
    home: homeFr,
    search: searchFr,
    bookings: bookingsFr,
    bookingDetail: bookingDetailFr,
    bookingNew: bookingNewFr,
    messages: messagesFr,
    notifications: notificationsFr,
    marketplace: marketplaceFr,
    profile: profileFr,
    settings: settingsFr,
    guides: guidesFr,
    disputes: disputesFr,
    share: shareFr,
    safety: safetyFr,
    setup: setupFr,
    earnings: earningsFr,
    auth: authFr,
  },
} as const;
