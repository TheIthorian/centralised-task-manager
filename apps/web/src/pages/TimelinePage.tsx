import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@ctm/ui';
import { PageHeader } from '../components/layout/PageHeader.js';
import { SourceMark } from '../components/tasks/SourceMark.js';
import { TasksQueryState } from '../components/tasks/TasksQueryState.js';
import { useNow } from '../hooks/useNow.js';
import { useOpenTasks } from '../hooks/useOpenTasks.js';
import { formatDueLabel } from '../lib/format-task.js';
import {
    buildTimelinePlan,
    TIMELINE_WEEKS,
    timelineOffset,
    type TimelinePlan,
    type TimelineRow,
} from '../lib/timeline-plan.js';
import { useWorkspace } from '../workspace/WorkspaceContext.js';

/** Title column, then the weeks. A phone has no room for both, so there the title sits above its line. */
const ROW_CLASS = 'md:grid md:grid-cols-[260px_1fr]';

/** The next eight weeks: windows as bars, dates as points, repeats as rings. */
export function TimelinePage(): React.JSX.Element {
    const { t } = useTranslation();
    const query = useOpenTasks();
    const now = useNow();
    const plan = buildTimelinePlan({ tasks: query.data ?? [], now });
    const hidden = [
        plan.beyond > 0 && t('timeline.beyond', { count: plan.beyond }),
        plan.undated > 0 && t('timeline.undated', { count: plan.undated }),
    ].filter(Boolean);

    return (
        <>
            <PageHeader title={t('nav.timeline')} summary={t('timeline.summary', { count: TIMELINE_WEEKS })} />
            <TasksQueryState query={query}>
                {plan.rows.length === 0 ? (
                    <div className="p-5">
                        <EmptyState title={t('timeline.empty.title')} body={t('timeline.empty.body')} />
                    </div>
                ) : (
                    <>
                        <TimelineScale plan={plan} />
                        <ul className="relative">
                            {plan.rows.map((row) => (
                                <TimelineItem key={row.task.id} row={row} today={plan.today} now={now} />
                            ))}
                        </ul>
                        <Legend />
                    </>
                )}
                {hidden.map((note) => (
                    <p key={String(note)} className="px-5 pb-2 text-[13px] text-muted">
                        {note}
                    </p>
                ))}
            </TasksQueryState>
        </>
    );
}

function TimelineScale({ plan }: { plan: TimelinePlan }): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const format = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' });

    return (
        <div aria-hidden="true" className={clsx(ROW_CLASS, 'border-b border-hair bg-bg px-4 md:px-0')}>
            <span className="hidden border-r border-hair px-5 py-2 text-[13px] text-muted md:block">
                {t('timeline.task')}
            </span>
            <span className="relative block h-9">
                {plan.weeks.map((week, index) => (
                    <span
                        key={week.getTime()}
                        className={clsx(
                            'absolute top-2 whitespace-nowrap pl-1.5 text-[13px] text-muted',
                            index % 2 === 1 && 'hidden lg:inline',
                        )}
                        style={{ left: timelineOffset(index * 7) }}
                    >
                        {format.format(week)}
                    </span>
                ))}
            </span>
        </div>
    );
}

function TimelineItem({ row, today, now }: { row: TimelineRow; today: number; now: Date }): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions, select, selectedId } = useWorkspace();
    const { task } = row;
    const due = formatDueLabel({ task, now, locale: i18n.language, t });
    const pending = actions.pendingIds.has(task.id);

    return (
        <li className={clsx('border-b border-hair', selectedId === task.id && 'bg-selected')}>
            <button
                type="button"
                onClick={() => select(task.id)}
                aria-pressed={selectedId === task.id}
                aria-disabled={pending}
                className={clsx(
                    ROW_CLASS,
                    'w-full cursor-pointer px-4 py-2 text-left hover:bg-nav-bg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent md:p-0',
                    pending && 'opacity-55',
                )}
            >
                <span className="flex min-w-0 items-center gap-2.5 md:border-r md:border-hair md:px-5 md:py-[var(--ctm-row-y)]">
                    <SourceMark source={task.source} />
                    <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium text-fg">{task.title}</span>
                        <span className={clsx('truncate text-[13px]', due?.overdue ? 'text-warn' : 'text-muted')}>
                            {due?.label}
                            {task.due?.recurrence && ` · ${t('timeline.repeats')}`}
                        </span>
                    </span>
                </span>
                <span aria-hidden="true" className="relative block h-7 md:h-auto">
                    {Array.from({ length: TIMELINE_WEEKS }, (_, index) => (
                        <span
                            key={index}
                            className="absolute inset-y-0 border-l border-hair"
                            style={{ left: timelineOffset(index * 7) }}
                        />
                    ))}
                    <span className="absolute inset-y-0 w-px bg-warn" style={{ left: timelineOffset(today + 0.5) }} />
                    <Marks row={row} />
                </span>
            </button>
        </li>
    );
}

function Marks({ row }: { row: TimelineRow }): React.JSX.Element {
    if (row.kind === 'window') {
        return (
            <span
                className="absolute top-1/2 h-4 -translate-y-1/2 rounded-full border border-window-line bg-window"
                style={{ left: timelineOffset(row.first), width: timelineOffset(row.last - row.first + 1) }}
            />
        );
    }

    return (
        <>
            {row.repeats.map((day) => (
                <span
                    key={day}
                    className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-bg"
                    style={{ left: timelineOffset(day + 0.5) }}
                />
            ))}
            <span
                className={clsx(
                    'absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full',
                    row.late ? 'bg-warn' : 'bg-accent',
                )}
                style={{ left: timelineOffset(row.at + 0.5) }}
            />
        </>
    );
}

function Legend(): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 px-5 py-3 text-[13px] text-muted">
            <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-3 w-7 rounded-full border border-window-line bg-window" />
                {t('timeline.legend.window')}
            </li>
            <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-3 w-3 rounded-full bg-accent" />
                {t('timeline.legend.date')}
            </li>
            <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border-2 border-accent" />
                {t('timeline.legend.repeat')}
            </li>
        </ul>
    );
}
