/** Notification preferences (BFF `/notifications/preferences`), per category and channel. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPreferenceItem,
  type UpdatePreferenceItem,
} from "@welpco/api-client/services/notification-service";
import { queryKeys } from "./keys";

export type PreferenceChannel = "pushEnabled" | "smsEnabled";

export function useNotificationPreferences() {
  return useQuery({ queryKey: queryKeys.notificationPreferences, queryFn: getNotificationPreferences });
}

/** Saves one toggle at once; the switch moves immediately and rolls back on error. */
export function useSetNotificationPreference() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (update: UpdatePreferenceItem) => updateNotificationPreferences([update]),
    onMutate: async (update) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notificationPreferences });
      const previous = queryClient.getQueryData<NotificationPreferenceItem[]>(queryKeys.notificationPreferences);
      queryClient.setQueryData<NotificationPreferenceItem[]>(queryKeys.notificationPreferences, (old) =>
        old?.map((row) => (row.category === update.category ? { ...row, ...update } : row)),
      );
      return { previous };
    },
    onError: (_error, _update, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.notificationPreferences, context.previous);
    },
    onSuccess: (rows) => queryClient.setQueryData(queryKeys.notificationPreferences, rows),
  });
}
