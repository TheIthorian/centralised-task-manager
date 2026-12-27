export enum FetchStrategy {
    /** Leave the request to the browser. */
    Passthrough = 'passthrough',
    /** Try the network, and use the cached shell when it cannot be reached. */
    Shell = 'shell',
    /** Use the cached copy, and the network when there is none. */
    Asset = 'asset',
}

type StrategyInput = {
    method: string;
    mode: string;
    url: string;
    /** Origin the worker is served from. */
    origin: string;
};

/** Decide how the worker answers a request. */
export function strategyFor({ method, mode, url, origin }: StrategyInput): FetchStrategy {
    const { origin: requestOrigin, pathname } = new URL(url);

    if (method !== 'GET' || requestOrigin !== origin || isServerPath(pathname)) return FetchStrategy.Passthrough;

    if (mode === 'navigate') return FetchStrategy.Shell;

    return pathname.startsWith('/assets/') ? FetchStrategy.Asset : FetchStrategy.Passthrough;
}

/** OAuth navigates the browser through these, and their responses can hold user data. */
function isServerPath(pathname: string): boolean {
    return /^\/(api|\.well-known)(\/|$)/.test(pathname);
}
