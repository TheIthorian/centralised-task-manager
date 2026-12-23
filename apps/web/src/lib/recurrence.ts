/** The repeats the app offers. Rules it did not write are kept as they are. */
export enum Repeat {
    None = 'none',
    Daily = 'daily',
    Weekday = 'weekday',
    Weekly = 'weekly',
    Monthly = 'monthly',
    Yearly = 'yearly',
    /** A rule from a connector that none of the options describes. */
    Custom = 'custom',
}

const RULES: Record<Exclude<Repeat, Repeat.Custom>, string> = {
    [Repeat.None]: '',
    [Repeat.Daily]: 'FREQ=DAILY',
    [Repeat.Weekday]: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
    [Repeat.Weekly]: 'FREQ=WEEKLY',
    [Repeat.Monthly]: 'FREQ=MONTHLY',
    [Repeat.Yearly]: 'FREQ=YEARLY',
};

/** Which option a stored rule came from. */
export function repeatOf(rule: string | null | undefined): Repeat {
    if (!rule) return Repeat.None;

    return (Object.keys(RULES) as (keyof typeof RULES)[]).find((key) => RULES[key] === rule) ?? Repeat.Custom;
}

/** The rule to store for an option, keeping the original where the option only stands for it. */
export function ruleFor({ repeat, original }: { repeat: Repeat; original?: string | null }): string | undefined {
    if (repeat === Repeat.Custom) return original ?? undefined;

    return RULES[repeat] || undefined;
}

/**
 * The days a repeating task falls on after its due day, up to a limit. Only weekly, monthly and
 * yearly rules are followed: a mark on every day says nothing.
 */
export function upcomingDays({ rule, from, until }: { rule: string; from: Date; until: Date }): Date[] {
    const parts = new Map(
        rule.split(';').map((part): [string, string] => {
            const [key = '', value = ''] = part.split('=');

            return [key, value];
        }),
    );
    const frequency = parts.get('FREQ');
    const interval = Math.max(1, Number(parts.get('INTERVAL') ?? 1) || 1);

    if (parts.has('BYDAY') || !frequency || !['WEEKLY', 'MONTHLY', 'YEARLY'].includes(frequency)) return [];

    const days: Date[] = [];

    for (let step = interval; ; step += interval) {
        const next = new Date(from);

        if (frequency === 'WEEKLY') next.setDate(from.getDate() + step * 7);
        if (frequency === 'MONTHLY') next.setMonth(from.getMonth() + step);
        if (frequency === 'YEARLY') next.setFullYear(from.getFullYear() + step);
        if (next > until) return days;

        // The 31st does not exist in every month, and a date that overflows is not a repeat.
        if (frequency === 'WEEKLY' || next.getDate() === from.getDate()) days.push(next);
    }
}
