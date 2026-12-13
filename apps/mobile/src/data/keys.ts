/**
 * React Query keys, shared across features so a mutation in one place
 * refreshes the others. Mirrors web's keys where they exist
 * (apps/web/lib/hooks/*), per docs/mobile-phase-2-plan.md D7.
 */
export const queryKeys = {
  customerProfile: ["customerProfile"] as const,
  setupChecklist: ["setupChecklist"] as const,
  paymentMethods: ["paymentMethods"] as const,
  categories: ["discoveryCategories"] as const,
  search: (params: object) => ["searchServices", params] as const,
  welper: (welperId: string) => ["publicWelperProfile", welperId] as const,
  welperReviews: (welperId: string) => ["welperReviews", welperId] as const,
  serviceQuestions: (categoryId: string) => ["serviceQuestions", categoryId] as const,
  bookingsRoot: ["bookings"] as const,
  bookings: (params: object) => ["bookings", params] as const,
  booking: (bookingId: string) => ["booking", bookingId] as const,
  bookingSeriesRoot: ["booking-series"] as const,
  bookingSeries: (seriesId: string) => ["booking-series", seriesId] as const,
  bookingReview: (bookingId: string) => ["bookingReview", bookingId] as const,
  bookingDispute: (bookingId: string) => ["bookingDispute", bookingId] as const,
  unreadCount: ["notifications", "unreadCount"] as const,
  notificationList: ["notifications", "list"] as const,
  notificationPreferences: ["notifications", "preferences"] as const,
  /** Web: ["chat-inbox"], ["booking-chat-messages", id, …]. */
  chatInbox: ["chat-inbox"] as const,
  chatMessages: (bookingId: string) => ["booking-chat-messages", bookingId] as const,
  /** The thread itself; read for its block flags. */
  chatThreadRoot: ["booking-chat"] as const,
  chatThread: (bookingId: string) => ["booking-chat", bookingId] as const,
  blockedUsers: ["blocked-users"] as const,
};
