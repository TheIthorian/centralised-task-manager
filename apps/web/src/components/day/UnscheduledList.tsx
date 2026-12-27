import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { Checkbox, WindowBar } from '@ctm/ui';
import type { TaskDto } from '@ctm/api-client';
import type { UnscheduledGroup } from '../../lib/day-plan.js';
import { formatDaysLeft, formatDueLabel, formatMinutes } from '../../lib/format-task.js';
import { minutesOf, timingOf, windowElapsed } from '../../lib/task-timing.js';
import { useWorkspace } from '../../workspace/WorkspaceContext.js';
import { SourceMark } from '../tasks/SourceMark.js';
import { dragTask } from './drag-task.js';

type UnscheduledListProps = { groups: UnscheduledGroup[]; now: Date };

/** Open tasks that have no time on this day, nearest first. */
export function UnscheduledList({ groups, now }: UnscheduledListProps): React.JSX.Element {
    const { t } = useTranslation();

    if (groups.length === 0) return <p className="px-2 py-3 text-sm text-muted">{t('day.nothingUnscheduled')}</p>;

    return (
        <div className="flex flex-col gap-5">
            {groups.map((group) => (
                <section key={group.key} aria-labelledby={`unscheduled-${group.key}`}>
                    <h3
                        id={`unscheduled-${group.key}`}
                        className={clsx(
                            'px-2 pb-1 text-[13px] font-medium',
                            group.key === 'late' ? 'text-warn' : 'text-muted',
                        )}
                    >
                        {t(`day.groups.${group.key}`)}
                    </h3>
                    <ul>
                        {group.tasks.map((task) => (
                            <UnscheduledRow
                                key={task.id}
                                task={task}
                                now={now}
                                dated={group.key === 'late' || group.key === 'later'}
                            />
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
}

function UnscheduledRow({ task, now, dated }: { task: TaskDto; now: Date; dated: boolean }): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions, select, selectedId } = useWorkspace();
    const pending = actions.pendingIds.has(task.id);
    const timing = timingOf({ task, now });
    const due = formatDueLabel({ task, now, locale: i18n.language, t });

    return (
        <li
            draggable={!pending && !actions.readOnly}
            onDragStart={(event) => dragTask({ event, id: task.id })}
            aria-disabled={pending}
            className={clsx(
                'flex min-h-11 items-center gap-2.5 rounded-ctm px-2 py-1.5 md:min-h-9',
                selectedId === task.id ? 'bg-selected' : 'hover:bg-nav-bg',
                pending && 'opacity-55',
            )}
        >
            <Checkbox
                checked={false}
                disabled={pending || actions.readOnly}
                label={t('tasks.completeLabel', { title: task.title })}
                onChange={() => actions.setCompleted({ task, completed: true })}
            />
            <button
                type="button"
                aria-pressed={selectedId === task.id}
                onClick={() => select(task.id)}
                className="flex min-h-8 min-w-0 flex-1 cursor-pointer flex-col items-start justify-center gap-0.5 rounded-ctm text-left text-sm font-medium text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
                <span className="line-clamp-2">{task.title}</span>
                {timing.kind === 'window' && (
                    <WindowBar
                        elapsed={windowElapsed({ ...timing, now })}
                        label={formatDaysLeft({ closes: timing.closes, now, t })}
                    />
                )}
                {dated && due && <span className="text-xs font-normal text-muted">{due.label}</span>}
            </button>
            {task.duration && (
                <span className="shrink-0 text-[13px] tabular-nums text-muted">
                    {formatMinutes({ minutes: minutesOf(task), t })}
                </span>
            )}
            <SourceMark source={task.source} />
        </li>
    );
}
