import { del, get, set } from 'idb-keyval';
import type { ConnectorStatusDto, TaskDto, UserDto } from '@ctm/api-client';

const KEY = 'ctm.offlineCopy';

/** Raise this when a stored type changes shape, so an older copy is ignored rather than misread. */
const VERSION = 1;

/** What the app needs to show open tasks without the server. */
export type OfflineCopy = {
    user: UserDto;
    tasks: TaskDto[];
    connectors: ConnectorStatusDto[];
    /** When the tasks were fetched, in epoch milliseconds. */
    savedAt: number;
};

type StoredCopy = OfflineCopy & { version: number };

/** Replace the copy on this device. Offline use is optional, so a failure is logged and not thrown. */
export async function saveOfflineCopy(copy: OfflineCopy): Promise<void> {
    try {
        await set(KEY, { ...copy, version: VERSION } satisfies StoredCopy);
    } catch (error) {
        console.error('Could not save tasks for offline use', error);
    }
}

/** The copy on this device, or null when there is none this build can read. */
export async function loadOfflineCopy(): Promise<OfflineCopy | null> {
    try {
        const stored = await get<StoredCopy>(KEY);

        return stored?.version === VERSION ? stored : null;
    } catch (error) {
        console.error('Could not read tasks saved for offline use', error);

        return null;
    }
}

/** Remove the copy from this device. */
export async function deleteOfflineCopy(): Promise<void> {
    try {
        await del(KEY);
    } catch (error) {
        console.error('Could not remove tasks saved for offline use', error);
    }
}
