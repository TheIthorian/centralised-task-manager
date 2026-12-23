import { useEffect, useState } from 'react';

/** Below this the app is one column and every target is 44px. */
export const PHONE_QUERY = '(max-width: 767px)';

/** Below this there is no room for task detail beside the page, so it opens over it. */
export const NARROW_QUERY = '(max-width: 1279px)';

/** Tracks a media query, for the cases where the component tree itself has to differ. */
export function useMediaQuery(query: string): boolean {
    const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

    useEffect(() => {
        const list = window.matchMedia(query);
        const onChange = (event: MediaQueryListEvent): void => setMatches(event.matches);

        list.addEventListener('change', onChange);
        setMatches(list.matches);

        return () => list.removeEventListener('change', onChange);
    }, [query]);

    return matches;
}
