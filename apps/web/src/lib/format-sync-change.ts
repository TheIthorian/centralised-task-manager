import type { TFunction } from 'i18next';
import { TaskField, type SyncFieldChangeDto, type SyncFieldValue } from '@ctm/api-client';
import { formatDay, formatMinutes, formatTime } from './format-task.js';
import { dayFromKey, isDateOnly } from './task-timing.js';

const MAX_TEXT = 60;

/** A change's field and both its values, ready to interpolate into copy. */
export function describeChange({
    change: { field, before, after },
    locale,
    t,
}: {
    change: SyncFieldChangeDto;
    locale: string;
    t: TFunction;
}): { field: string; before: string; after: string } {
    return {
        field: t(`connections.change.fields.${field}`),
        before: formatValue({ field, value: before, locale, t }),
        after: formatValue({ field, value: after, locale, t }),
    };
}

function formatValue({
    field,
    value,
    locale,
    t,
}: {
    field: TaskField;
    value: SyncFieldValue;
    locale: string;
    t: TFunction;
}): string {
    if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
        return t('connections.change.none');
    }

    if (Array.isArray(value)) return new Intl.ListFormat(locale, { type: 'unit' }).format(value);

    if (typeof value === 'number') {
        return field === TaskField.Duration
            ? formatMinutes({ minutes: value, t })
            : new Intl.NumberFormat(locale).format(value);
    }

    if (field === TaskField.Status) {
        return t(value === 'done' ? 'connections.change.done' : 'connections.change.open');
    }

    if (field === TaskField.Due || field === TaskField.Deadline) return formatDate({ iso: value, locale });

    return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
}

function formatDate({ iso, locale }: { iso: string; locale: string }): string {
    if (isDateOnly(iso)) return formatDay({ date: dayFromKey(iso), locale });

    const date = new Date(iso);

    return `${formatDay({ date, locale })} ${formatTime({ date, locale })}`;
}
