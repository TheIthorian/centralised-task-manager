import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@ctm/ui';
import { DayPlanner } from '../components/day/DayPlanner.js';
import { UnscheduledList } from '../components/day/UnscheduledList.js';
import { DatePager } from '../components/layout/DatePager.js';
import { PageHeader } from '../components/layout/PageHeader.js';
import { TasksQueryState } from '../components/tasks/TasksQueryState.js';
import { useDateParam } from '../hooks/useDateParam.js';
import { PHONE_QUERY, useMediaQuery } from '../hooks/useMediaQuery.js';
import { useNow } from '../hooks/useNow.js';
import { useOpenTasks } from '../hooks/useOpenTasks.js';
import { buildDayPlan } from '../lib/day-plan.js';
import { formatMinutes, formatTime } from '../lib/format-task.js';
import { addDays, startOfDay } from '../lib/task-timing.js';
import { useWorkspace } from '../workspace/WorkspaceContext.js';

/** One day by the hour, beside everything that has no time yet. */
export function DayPage(): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const { actions, selectedId } = useWorkspace();
    const query = useOpenTasks();
    const now = useNow();
    const { date: day, setDate } = useDateParam(now);
    const isPhone = useMediaQuery(PHONE_QUERY);
    const [trayOpen, setTrayOpen] = useState(false);
    const locale = i18n.language;
    const tasks = query.data ?? [];
    const plan = buildDayPlan({ tasks, day, now });
    const unscheduled = plan.groups.flatMap((group) => group.tasks);
    const lateCount = plan.groups.find((group) => group.key === 'late')?.tasks.length ?? 0;
    const isPast = day < startOfDay(now);

    const step = useCallback(
        (direction: 1 | -1): void => setDate(addDays({ date: day, days: direction })),
        // The day is a new object on every render but only its value matters.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [day.getTime(), setDate],
    );

    const place = ({ taskId, minute }: { taskId: string; minute: number }): void => {
        const task = tasks.find((candidate) => candidate.id === taskId);

        if (!task) return;

        const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minute);

        actions.reschedule({
            task,
            timing: { kind: 'due', date: start.toISOString(), recurrence: task.due?.recurrence ?? undefined },
            message: t('day.scheduled', { time: formatTime({ date: start, locale }) }),
        });
    };

    const title = new Intl.DateTimeFormat(locale, {
        weekday: isPhone ? 'short' : 'long',
        day: 'numeric',
        month: isPhone ? 'short' : 'long',
    }).format(day);
    const summary = t('day.summary', {
        count: plan.blocks.length,
        planned: formatMinutes({ minutes: plan.plannedMinutes, t }),
        free: formatMinutes({ minutes: plan.freeMinutes, t }),
    });

    return (
        <>
            <PageHeader
                title={title}
                summary={query.data && !isPast ? summary : undefined}
                controls={
                    <DatePager
                        onStep={step}
                        onToday={() => setDate(null)}
                        previousLabel={t('day.previous')}
                        nextLabel={t('day.next')}
                    />
                }
            />
            <TasksQueryState query={query}>
                <div className="flex min-h-0 flex-1">
                    {!isPhone && (
                        <section
                            aria-labelledby="unscheduled-title"
                            className="w-[330px] shrink-0 overflow-y-auto border-r border-hair px-3 py-4"
                        >
                            <div className="px-2 pb-4">
                                <h2 id="unscheduled-title" className="text-sm font-semibold text-fg">
                                    {t('day.unscheduled')}
                                </h2>
                                <p className="text-[13px] text-muted">{t('day.unscheduledHint')}</p>
                            </div>
                            <UnscheduledList groups={plan.groups} now={now} />
                        </section>
                    )}
                    <div className="min-w-0 flex-1 md:overflow-y-auto">
                        <DayPlanner
                            plan={isPast ? { ...plan, gaps: [] } : plan}
                            day={day}
                            now={now}
                            holding={(!actions.readOnly && unscheduled.find((task) => task.id === selectedId)) || null}
                            onPlace={place}
                        />
                    </div>
                </div>
                {isPhone && (
                    <>
                        <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 mt-auto border-t border-hair bg-bg">
                            <button
                                type="button"
                                aria-expanded={trayOpen}
                                onClick={() => setTrayOpen(true)}
                                className="flex h-12 w-full items-center gap-2 px-4 text-left text-sm font-semibold text-fg focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                            >
                                {t('day.unscheduledCount', { count: unscheduled.length })}
                                {lateCount > 0 && (
                                    <span className="font-normal text-warn">
                                        {t('day.lateCount', { count: lateCount })}
                                    </span>
                                )}
                                <span className="ml-auto text-accent">{t('day.show')}</span>
                            </button>
                        </div>
                        <Sheet
                            open={trayOpen && selectedId === null}
                            onClose={() => setTrayOpen(false)}
                            labelledBy="unscheduled-sheet-title"
                            dragHandleLabel={t('day.closeUnscheduled')}
                        >
                            <div className="overflow-y-auto px-2 pb-6">
                                <h2 id="unscheduled-sheet-title" className="px-2 pb-3 text-base font-semibold">
                                    {t('day.unscheduled')}
                                </h2>
                                <UnscheduledList groups={plan.groups} now={now} />
                            </div>
                        </Sheet>
                    </>
                )}
            </TasksQueryState>
        </>
    );
}
