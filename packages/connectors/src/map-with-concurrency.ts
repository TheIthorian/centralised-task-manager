/** Map over `items` in order, with at most `limit` calls to `fn` in flight. */
export async function mapWithConcurrency<T, R>({
    items,
    limit,
    fn,
}: {
    items: T[];
    limit: number;
    fn: (item: T) => Promise<R>;
}): Promise<R[]> {
    const results: R[] = [];
    let next = 0;

    const worker = async (): Promise<void> => {
        while (next < items.length) {
            const index = next++;

            results[index] = await fn(items[index]!);
        }
    };

    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));

    return results;
}
