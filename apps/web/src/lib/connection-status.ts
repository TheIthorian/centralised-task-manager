import type { ConnectorAccountDto, ConnectorHealthDto } from '@ctm/api-client';

/** What a connected account needs from its owner, if anything. */
export enum ConnectionProblem {
    /** Signed in, but not told where the tasks are. */
    NeedsSetup = 'needsSetup',
    /** The provider no longer accepts the stored sign-in. */
    NeedsReconnect = 'needsReconnect',
}

/** The one thing standing between an account and its next sync. */
export function problemOf({
    account,
    health,
}: {
    account: ConnectorAccountDto;
    health: ConnectorHealthDto[];
}): ConnectionProblem | null {
    if (account.setupRequired) return ConnectionProblem.NeedsSetup;

    const result = health.find((candidate) => candidate.connectionId === account.connectionId);

    return result && !result.healthy ? ConnectionProblem.NeedsReconnect : null;
}

/** The most recognisable name an account has. */
export function accountName(account: ConnectorAccountDto): string {
    return account.email ?? account.label ?? account.externalAccountId;
}
