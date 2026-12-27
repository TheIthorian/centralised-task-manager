const LEDGER_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** When a ledger entry made now can be deleted. */
export function ledgerExpiry(): Date {
    return new Date(Date.now() + LEDGER_RETENTION_MS);
}
