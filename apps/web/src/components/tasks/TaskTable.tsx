import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@ctm/ui';
import type { TaskDto } from '@ctm/api-client';
import { formatDueLabel, formatMinutes } from '../../lib/format-task.js';
import { minutesOf } from '../../lib/task-timing.js';
import { SortDirection, SortKey, type Sort } from '../../lib/task-slices.js';
import { useWorkspace } from '../../workspace/WorkspaceContext.js';
import { SourceMark } from './SourceMark.js';

const COLUMNS: { key: SortKey; className: string }[] = [
    { key: SortKey.Title, className: '' },
    { key: SortKey.Due, className: 'w-[220px]' },
    { key: SortKey.Length, className: 'w-[90px]' },
    { key: SortKey.Priority, className: 'w-[100px]' },
    { key: SortKey.Source, className: 'w-[150px]' },
];

const CELL_CLASS = 'border-b border-hair px-2 py-[var(--ctm-row-y)] align-middle';

type TaskTableProps = {
    tasks: TaskDto[];
    now: Date;
    /** Null where the order is fixed, which leaves the headings as plain text. */
    sort: Sort | null;
    onSort: (sort: Sort) => void;
};

/** Tasks as rows and columns. Clicking a heading sorts by it, and again reverses it. */
export function TaskTable({ tasks, now, sort, onSort }: TaskTableProps): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <table className="w-full table-fixed border-collapse text-left text-sm">
            <caption className="sr-only">{t('nav.tasks')}</caption>
            <thead>
                <tr>
                    <th scope="col" className="w-12 border-b border-line">
                        <span className="sr-only">{t('tasks.columns.done')}</span>
                    </th>
                    {COLUMNS.map(({ key, className }) => {
                        const active = sort?.key === key;
                        const label = t(`tasks.columns.${key}`);

                        return (
                            <th
                                key={key}
                                scope="col"
                                aria-sort={active ? sort.direction : undefined}
                                className={clsx('border-b border-line px-2 py-1.5 font-medium', className)}
                            >
                                {sort ? (
                                    <button
                                        type="button"
                                        onClick={() => onSort({ key, direction: nextDirection({ active, sort }) })}
                                        className="-mx-1 inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-ctm px-1 text-[13px] text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                                    >
                                        {label}
                                        <span aria-hidden="true">
                                            {active && (sort.direction === SortDirection.Ascending ? '↑' : '↓')}
                                        </span>
                                    </button>
                                ) : (
                                    <span className="text-[13px] text-muted">{label}</span>
                                )}
                            </th>
                        );
                    })}
                </tr>
            </thead>
            <tbody>
                {tasks.map((task) => (
                    <TableRow key={task.id} task={task} now={now} />
                ))}
            </tbody>
        </table>
    );
}

function TableRow({ task, now }: { task: TaskDto; now: Date }): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions, select, selectedId } = useWorkspace();
    const pending = actions.pendingIds.has(task.id);
    const due = formatDueLabel({ task, now, locale: i18n.language, t });

    return (
        <tr
            aria-disabled={pending}
            className={clsx(selectedId === task.id ? 'bg-selected' : 'hover:bg-nav-bg', pending && 'opacity-55')}
        >
            <td className={clsx(CELL_CLASS, '!pl-5')}>
                <span className="flex items-center">
                    <Checkbox
                        checked={task.completed}
                        disabled={pending || actions.readOnly}
                        label={t(task.completed ? 'tasks.reopenLabel' : 'tasks.completeLabel', { title: task.title })}
                        onChange={() => actions.setCompleted({ task, completed: !task.completed })}
                    />
                </span>
            </td>
            <td className={CELL_CLASS}>
                <button
                    type="button"
                    aria-pressed={selectedId === task.id}
                    onClick={() => select(task.id)}
                    className={clsx(
                        'block w-full cursor-pointer truncate rounded-ctm text-left font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                        task.completed ? 'text-muted line-through' : 'text-fg',
                    )}
                >
                    {task.title}
                </button>
            </td>
            <td className={clsx(CELL_CLASS, 'truncate', due?.overdue ? 'text-warn' : 'text-muted')}>{due?.label}</td>
            <td className={clsx(CELL_CLASS, 'tabular-nums text-muted')}>
                {task.duration && formatMinutes({ minutes: minutesOf(task), t })}
            </td>
            <td className={clsx(CELL_CLASS, 'text-muted')}>
                {task.priority && task.priority < 4 && t(`tasks.priorities.${task.priority}`)}
            </td>
            <td className={clsx(CELL_CLASS, 'text-muted')}>
                <SourceMark source={task.source} named />
            </td>
        </tr>
    );
}

function nextDirection({ active, sort }: { active: boolean; sort: Sort }): SortDirection {
    return active && sort.direction === SortDirection.Ascending ? SortDirection.Descending : SortDirection.Ascending;
}
