import { useCallback, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import type { TaskDto } from '@ctm/api-client';
import { dragTask, droppedTaskId, isTaskDrag } from '../components/day/drag-task.js';
import { DatePager } from '../components/layout/DatePager.js';
import { PageHeader } from '../components/layout/PageHeader.js';
import { SourceMark } from '../components/tasks/SourceMark.js';
import { TasksQueryState } from '../components/tasks/TasksQueryState.js';
import { useDateParam } from '../hooks/useDateParam.js';
import { useNow } from '../hooks/useNow.js';
import { useOpenTasks } from '../hooks/useOpenTasks.js';
import { formatDay, formatMinutes, formatTime } from '../lib/format-task.js';
import { addDays, daysBetween, startOfWeek, timingOf, toDateOnlyIso } from '../lib/task-timing.js';
import { buildWeekPlan, type WeekDay, type WeekWindow } from '../lib/week-plan.js';
import { useWorkspace } from '../workspace/WorkspaceContext.js';

/** Monday to Sunday: what is on each day, and what could go on any of them. */
export function WeekPage(): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions } = useWorkspace();
    const query = useOpenTasks();
    const now = useNow();
    const { date, setDate } = useDateParam(now);
    const monday = startOfWeek(date);
    const locale = i18n.language;
    const tasks = query.data ?? [];
    const { days, windows } = buildWeekPlan({ tasks, monday, now });

    const step = useCallback(
        (direction: 1 | -1): void => setDate(addDays({ date: monday, days: direction * 7 })),
        // The Monday is a new object on every render but only its value matters.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [monday.getTime(), setDate],
    );

    const moveTo = ({ taskId, day }: { taskId: string; day: Date }): void => {
        const task = tasks.find((candidate) => candidate.id === taskId);

        if (!task) return;

        actions.reschedule({
            task,
            timing: {
                kind: 'due',
                date: onDay({ task, day, now }),
                recurrence: task.due?.recurrence ?? undefined,
            },
            message: t('week.moved', { day: formatDay({ date: day, locale }) }),
        });
    };

    const title = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).formatRange(
        monday,
        addDays({ date: monday, days: 6 }),
    );

    return (
        <>
            <PageHeader
                title={title}
                summary={
                    query.data &&
                    t('week.summary', {
                        planned: days.reduce((sum, day) => sum + day.tasks.length, 0),
                        flexible: windows.length,
                    })
                }
                controls={
                    <DatePager
                        onStep={step}
                        onToday={() => setDate(null)}
                        previousLabel={t('week.previous')}
                        nextLabel={t('week.next')}
                    />
                }
            />
            <TasksQueryState query={query}>
                {windows.length > 0 && <WindowLanes windows={windows} />}
                <div className="flex flex-1 flex-col md:grid md:min-h-0 md:grid-cols-7">
                    {days.map((day) => (
                        <DayColumn key={day.day.getTime()} day={day} now={now} onMove={moveTo} />
                    ))}
                </div>
            </TasksQueryState>
        </>
    );
}

function WindowLanes({ windows }: { windows: WeekWindow[] }): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions, select, selectedId } = useWorkspace();
    // The explanation sits in the days that are already gone, or above the bars when none are.
    const freeColumns = Math.min(...windows.map((window) => window.first));

    return (
        <section aria-labelledby="week-windows" className="shrink-0 border-b border-hair py-2.5">
            <div className="grid gap-1 px-4 md:grid-cols-7 md:px-0">
                <div
                    className="pb-1.5 md:px-3 md:[grid-column:var(--lane)] md:[grid-row:var(--lanes)]"
                    style={
                        (freeColumns >= 2
                            ? { '--lane': `1 / ${freeColumns + 1}`, '--lanes': `1 / span ${windows.length}` }
                            : { '--lane': '1 / -1', '--lanes': 'auto' }) as React.CSSProperties
                    }
                >
                    <h2 id="week-windows" className="text-sm font-semibold text-fg">
                        {t('week.windowsTitle')}
                    </h2>
                    <p className="hidden max-w-[44ch] text-[13px] text-muted md:block">{t('week.windowsHint')}</p>
                </div>
                {windows.map(({ task, first, last, closes, continues }) => (
                    <button
                        key={task.id}
                        type="button"
                        draggable={!actions.pendingIds.has(task.id) && !actions.readOnly}
                        onDragStart={(event) => dragTask({ event, id: task.id })}
                        onClick={() => select(task.id)}
                        aria-pressed={selectedId === task.id}
                        aria-disabled={actions.pendingIds.has(task.id)}
                        style={{ '--lane': `${first + 1} / ${last + 2}` } as React.CSSProperties}
                        className={clsx(
                            'flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-ctm border px-2.5 text-left text-sm font-medium text-fg md:mx-2 md:h-[30px] md:[grid-column:var(--lane)]',
                            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                            continues && 'md:mr-0 md:rounded-r-none md:border-r-0',
                            selectedId === task.id ? 'border-accent bg-window' : 'border-block-line bg-selected',
                            actions.pendingIds.has(task.id) && 'opacity-55',
                        )}
                    >
                        <SourceMark source={task.source} />
                        <span className="min-w-0 flex-1 truncate">{task.title}</span>
                        <span
                            className={clsx('shrink-0 text-[13px] font-normal text-muted', !continues && 'md:hidden')}
                        >
                            {t('week.until', { date: formatDay({ date: closes, locale: i18n.language }) })}
                        </span>
                    </button>
                ))}
            </div>
        </section>
    );
}

function DayColumn({
    day: { day, tasks, minutes },
    now,
    onMove,
}: {
    day: WeekDay;
    now: Date;
    onMove: (params: { taskId: string; day: Date }) => void;
}): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const [over, setOver] = useState(false);
    const isToday = daysBetween({ from: day, to: now }) === 0;
    const name = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric' }).format(day);

    return (
        <section
            aria-label={name}
            onDragOver={(event) => {
                if (!isTaskDrag(event)) return;

                event.preventDefault();
                setOver(true);
            }}
            onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
            }}
            onDrop={(event) => {
                if (!isTaskDrag(event)) return;

                event.preventDefault();
                setOver(false);
                onMove({ taskId: droppedTaskId(event), day });
            }}
            className={clsx(
                'flex min-w-0 flex-col gap-1.5 border-b border-hair px-4 py-3 md:border-b-0 md:border-r md:px-2 md:last:border-r-0',
                isToday && 'bg-block/60',
                over && 'bg-selected',
            )}
        >
            <header className="flex items-baseline justify-between gap-2 px-0.5 pb-1 md:flex-col md:gap-0">
                <h2
                    aria-current={isToday ? 'date' : undefined}
                    className={clsx('text-sm font-semibold', isToday ? 'text-accent' : 'text-fg')}
                >
                    {isToday ? t('week.today', { day: name }) : name}
                </h2>
                <p className="text-[13px] text-muted">
                    {tasks.length === 0
                        ? t('week.nothingDue')
                        : minutes > 0
                          ? formatMinutes({ minutes, t })
                          : t('week.taskCount', { count: tasks.length })}
                </p>
            </header>
            {tasks.map((task) => (
                <WeekCard key={task.id} task={task} now={now} />
            ))}
        </section>
    );
}

function WeekCard({ task, now }: { task: TaskDto; now: Date }): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions, select, selectedId } = useWorkspace();
    const timing = timingOf({ task, now });
    const pending = actions.pendingIds.has(task.id);

    return (
        <button
            type="button"
            draggable={!pending && !actions.readOnly}
            onDragStart={(event) => dragTask({ event, id: task.id })}
            onClick={() => select(task.id)}
            aria-pressed={selectedId === task.id}
            aria-disabled={pending}
            className={clsx(
                'flex w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-ctm border bg-bg px-2 py-2 text-left',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                selectedId === task.id ? 'border-accent ring-1 ring-accent' : 'border-line hover:border-muted',
                pending && 'opacity-55',
            )}
        >
            <span className="w-full break-words text-[13px] font-medium leading-snug text-fg">{task.title}</span>
            <span className="flex items-center gap-1.5 text-[13px] tabular-nums text-muted">
                <SourceMark source={task.source} />
                {timing.kind === 'time' ? formatTime({ date: timing.start, locale: i18n.language }) : t('week.noTime')}
            </span>
        </button>
    );
}

/** The task's date on another day. A time of day it already has comes with it. */
function onDay({ task, day, now }: { task: TaskDto; day: Date; now: Date }): string {
    const timing = timingOf({ task, now });

    if (timing.kind !== 'time') return toDateOnlyIso(day);

    return new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        timing.start.getHours(),
        timing.start.getMinutes(),
    ).toISOString();
}
