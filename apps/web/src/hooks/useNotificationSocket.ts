import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { NotificationDto } from '@ctm/api-client';
import type { WebApiClient } from '../api/web-api-client.js';
import { openAuthenticatedSocket } from '../lib/authenticated-socket.js';

/**
 * Subscribe to real-time notification events from the server via Socket.IO.
 * Prepends incoming notifications to the ['notifications'] React Query cache
 * so UI updates without a poll cycle.
 */
export function useNotificationSocket({ api, enabled }: { api: WebApiClient; enabled: boolean }): void {
    const qc = useQueryClient();

    useEffect(() => {
        if (!enabled || !api.getAccessToken()) return;

        const { socket, close } = openAuthenticatedSocket({ api, namespace: '/notifications' });

        socket.on('notification', (notification: NotificationDto) => {
            qc.setQueryData<NotificationDto[]>(['notifications'], (prev = []) => [notification, ...prev]);
        });

        return close;
    }, [api, enabled, qc]);
}
