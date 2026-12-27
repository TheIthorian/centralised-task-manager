import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebApiClient } from '../api/web-api-client.js';
import { openAuthenticatedSocket } from './authenticated-socket.js';

type Auth = (send: (data: { token: string | null }) => void) => void;

const mockSocket = { on: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
const mockIo = vi.fn((_namespace: string, _options: { auth: Auth }) => mockSocket);

vi.mock('socket.io-client', () => ({
    io: (namespace: string, options: { auth: Auth }) => mockIo(namespace, options),
}));

describe('openAuthenticatedSocket', () => {
    const getFreshAccessToken = vi.fn<() => Promise<string | null>>();
    const api = { getFreshAccessToken } as unknown as WebApiClient;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
    });

    afterEach(() => vi.useRealTimers());

    function disconnect(reason: string): void {
        mockSocket.on.mock.calls.find(([event]) => event === 'disconnect')?.[1](reason);
    }

    it('connects to the namespace through the proxied socket.io path', () => {
        openAuthenticatedSocket({ api, namespace: '/notifications' });

        expect(mockIo).toHaveBeenCalledWith(
            '/notifications',
            expect.objectContaining({ path: '/api/socket.io', transports: ['websocket'] }),
        );
    });

    it('asks for a valid token on every connection', async () => {
        getFreshAccessToken.mockResolvedValueOnce('first').mockResolvedValueOnce('second');
        openAuthenticatedSocket({ api, namespace: '/' });
        const { auth } = mockIo.mock.calls[0]![1];
        const send = vi.fn();

        auth(send);
        await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith({ token: 'first' }));
        auth(send);
        await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith({ token: 'second' }));
    });

    it('tries again after the server refuses it', () => {
        openAuthenticatedSocket({ api, namespace: '/' });

        disconnect('io server disconnect');
        vi.runAllTimers();

        expect(mockSocket.connect).toHaveBeenCalledOnce();
    });

    it('stays closed once closed', () => {
        const { close } = openAuthenticatedSocket({ api, namespace: '/' });

        disconnect('io server disconnect');
        close();
        vi.runAllTimers();

        expect(mockSocket.disconnect).toHaveBeenCalledOnce();
        expect(mockSocket.connect).not.toHaveBeenCalled();
    });
});
