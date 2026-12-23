import { useTranslation } from 'react-i18next';
import { FilterMenu, Icon, SegmentedControl, type FilterGroup } from '@ctm/ui';
import type { TaskFilter } from '@ctm/api-client';
import { DUE_CONDITIONS, FIELD_CONDITIONS, hasCondition, type Condition } from '../../lib/task-conditions.js';

/** The slices of the list, in the order they are offered. */
export const TASK_FILTERS = ['all', 'today', 'upcoming', 'done'] as const satisfies TaskFilter[];

/** Sources get an option only when the app has a name for them. */
const KNOWN_SOURCES = ['local', 'todoist', 'google_tasks', 'notion'] as const;

export type FilterBarProps = {
    filter: TaskFilter;
    onFilterChange: (filter: TaskFilter) => void;
    conditions: Condition[];
    onToggleCondition: (condition: Condition) => void;
    onClearConditions: () => void;
    /** Sources present in the loaded tasks, so the menu never offers an empty filter. */
    sources: string[];
    text: string;
    onTextChange: (text: string) => void;
};

/** The control row above the list: which slice, and how to narrow it. */
export function FilterBar({
    filter,
    onFilterChange,
    conditions,
    onToggleCondition,
    onClearConditions,
    sources,
    text,
    onTextChange,
}: FilterBarProps): React.JSX.Element {
    const { t } = useTranslation();

    // Built alongside the options so a menu selection resolves back to a typed condition
    // without casting the group id.
    const byKey = new Map<string, Condition>();

    const option = (condition: Condition, label: string): { value: string; label: string; checked: boolean } => {
        byKey.set(`${condition.kind}:${condition.value}`, condition);

        return { value: condition.value, label, checked: hasCondition({ conditions, condition }) };
    };

    const groups: FilterGroup[] = [
        {
            id: 'due',
            label: t('tasks.filters.groups.due'),
            options: DUE_CONDITIONS.map((value) => option({ kind: 'due', value }, t(`tasks.filters.due.${value}`))),
        },
        {
            id: 'field',
            label: t('tasks.filters.groups.field'),
            options: FIELD_CONDITIONS.map((value) =>
                option({ kind: 'field', value }, t(`tasks.filters.field.${value}`)),
            ),
        },
        {
            id: 'source',
            label: t('tasks.filters.groups.source'),
            options: KNOWN_SOURCES.filter((value) => sources.includes(value)).map((value) =>
                option({ kind: 'source', value }, t(`tasks.filters.sources.${value}`)),
            ),
        },
    ].filter((group) => group.options.length > 0);

    return (
        <div className="flex flex-wrap items-center gap-2 border-b border-hair px-4 py-2.5 md:px-5">
            <SegmentedControl
                label={t('tasks.filters.sliceLabel')}
                value={filter}
                onChange={onFilterChange}
                options={TASK_FILTERS.map((value) => ({ value, label: t(`tasks.filters.${value}`) }))}
            />

            <div>
                <FilterMenu
                    label={t('tasks.filters.menuLabel')}
                    clearLabel={t('tasks.filters.clear')}
                    groups={groups}
                    onClear={onClearConditions}
                    onToggle={({ groupId, value }) => {
                        const condition = byKey.get(`${groupId}:${value}`);

                        if (condition) onToggleCondition(condition);
                    }}
                />
            </div>

            <label className="flex h-11 min-w-0 flex-1 basis-40 items-center gap-2 rounded-ctm border border-line px-2.5 text-muted focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent md:ml-auto md:h-[34px] md:max-w-64">
                <Icon name="search" size={14} />
                <span className="sr-only">{t('tasks.filters.text')}</span>
                <input
                    type="search"
                    value={text}
                    onChange={(event) => onTextChange(event.target.value)}
                    placeholder={t('tasks.filters.text')}
                    className="min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-muted focus:outline-none"
                />
            </label>
        </div>
    );
}
