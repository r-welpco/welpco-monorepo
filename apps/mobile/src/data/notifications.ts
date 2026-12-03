/** Notifications (BFF `/notifications`): the in-app list, its unread count, and preferences per category and channel. */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import {
  getNotificationPreferences,
  getNotifications,
  getUnreadCount,
  markAllAsRead,
  markAsRead,
  type NotificationListResponse,
  updateNotificationPreferences,
  type NotificationPreferenceItem,
  type UpdatePreferenceItem,
} from "@welpco/api-client/services/notification-service";
import { queryKeys } from "./keys";

export type PreferenceChannel = "pushEnabled" | "smsEnabled" | "emailEnabled";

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

export const NOTIFICATIONS_PAGE_SIZE = 20;

/** Next page for the list, or undefined after the last one. */
export function nextNotificationsPage(last: NotificationListResponse): number | undefined {
  if (last.items.length === 0) return undefined;
  return last.page * (last.limit || NOTIFICATIONS_PAGE_SIZE) < last.total ? last.page + 1 : undefined;
}

export function useNotifications() {
  return useInfiniteQuery({
    queryKey: queryKeys.notificationList,
    queryFn: ({ pageParam }) => getNotifications({ page: pageParam, limit: NOTIFICATIONS_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: nextNotificationsPage,
  });
}

/** Unread notifications, for the bell. Zero while loading or on error. */
export function useUnreadNotificationCount(): number {
  const query = useQuery({
    queryKey: queryKeys.unreadCount,
    queryFn: getUnreadCount,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  return query.data?.count ?? 0;
}

type ListData = InfiniteData<NotificationListResponse, number>;

function markReadInCache(data: ListData | undefined, id: string | null): ListData | undefined {
  if (!data) return data;
  const now = new Date().toISOString();
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((item) =>
        !item.isRead && (id === null || item.id === id) ? { ...item, isRead: true, readAt: now } : item,
      ),
    })),
  };
}

/** Marks one notification read; the row and the bell update immediately. */
export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markAsRead(id),
    onMutate: (id) => {
      queryClient.setQueryData<ListData>(queryKeys.notificationList, (old) => markReadInCache(old, id));
      queryClient.setQueryData<{ count: number }>(queryKeys.unreadCount, (old) =>
        old ? { count: Math.max(0, old.count - 1) } : old,
      );
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: queryKeys.unreadCount }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markAllAsRead,
    onSuccess: () => {
      queryClient.setQueryData<ListData>(queryKeys.notificationList, (old) => markReadInCache(old, null));
      queryClient.setQueryData(queryKeys.unreadCount, { count: 0 });
    },
  });
}
