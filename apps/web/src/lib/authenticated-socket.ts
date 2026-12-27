import { io, type Socket } from 'socket.io-client';
import type { WebApiClient } from '../api/web-api-client.js';

/** How long to wait before retrying a connection the server refused. */
const REFUSED_RETRY_MS = 5_000;

type AuthenticatedSocket = {
    socket: Socket;
    /** Disconnects for good. */
    close: () => void;
};

/**
 * Opens a live connection to the API, signed in with a token that is still valid each time it
 * connects.
 */
export function openAuthenticatedSocket({
    api,
    namespace,
}: {
    api: WebApiClient;
    /** As the server declares it, without the `/api` proxy prefix. */
    namespace: string;
}): AuthenticatedSocket {
    // socket.io reads the namespace from the URI's pathname, and `/api/...` is not one the server
    // has. `path` alone sends the handshake through the proxy.
    const socket = io(namespace, {
        path: '/api/socket.io',
        transports: ['websocket'],
        auth: (send) => void api.getFreshAccessToken().then((token) => send({ token })),
    });
    let retry: ReturnType<typeof setTimeout> | undefined;

    socket.on('disconnect', (reason) => {
        // socket.io reconnects by itself after every other kind of disconnect.
        if (reason === 'io server disconnect') retry = setTimeout(() => socket.connect(), REFUSED_RETRY_MS);
    });

    return {
        socket,
        close: () => {
            clearTimeout(retry);
            socket.disconnect();
        },
    };
}
