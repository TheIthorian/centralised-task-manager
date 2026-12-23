import { useRef, useState } from 'react';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { Checkbox } from '@ctm/ui';
import type { TaskDto } from '@ctm/api-client';
import { snapToSlot, type DayBlock, type DayGap, type DayPlan } from '../../lib/day-plan.js';
import { formatMinutes, formatTime } from '../../lib/format-task.js';
import { daysBetween, minutesOf } from '../../lib/task-timing.js';
import { useWorkspace } from '../../workspace/WorkspaceContext.js';
import { SourceMark } from '../tasks/SourceMark.js';
import { dragTask, droppedTaskId, isTaskDrag } from './drag-task.js';

const HOUR_PX = 70;

/** The shortest block that still fits a checkbox and a line of text. */
const MIN_BLOCK_PX = 30;

/** Gaps shorter than this are left unlabelled: a line of text would crowd the blocks around it. */
const LABELLED_GAP_MINUTES = 60;

type DayPlannerProps = {
    plan: DayPlan;
    day: Date;
    now: Date;
    /** The selected task when it has no time on this day. Free slots then offer to take it. */
    holding: TaskDto | null;
    onPlace: (params: { taskId: string; minute: number }) => void;
};

/** The day by the hour. Takes a task dropped on it, or placed with a free slot's button. */
export function DayPlanner({ plan, day, now, holding, onPlace }: DayPlannerProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const gridRef = useRef<HTMLDivElement>(null);
    const [dropMinute, setDropMinute] = useState<number | null>(null);
    const locale = i18n.language;
    const topOf = (minute: number): number => ((minute - plan.from) / 60) * HOUR_PX;
    const clock = (minute: number): string => formatTime({ date: atMinute({ day, minute }), locale });
    const isToday = daysBetween({ from: day, to: now }) === 0;
    const nowMinute = now.getHours() * 60 + now.getMinutes();
    const hours = Array.from({ length: (plan.to - plan.from) / 60 + 1 }, (_, index) => plan.from + index * 60);

    // A short task is drawn taller than its length, so the gap after it starts below the drawing.
    const gapBox = (gap: DayGap): { top: number; height: number } => {
        const drawnTo = plan.blocks
            .filter((block) => block.start < gap.start)
            .map((block) => topOf(block.start) + Math.max(MIN_BLOCK_PX, (block.minutes / 60) * HOUR_PX));
        const top = Math.max(topOf(gap.start), ...drawnTo) + 2;

        return { top, height: topOf(gap.start + gap.minutes) - top - 2 };
    };

    const minuteAt = (event: React.DragEvent): number => {
        const top = gridRef.current?.getBoundingClientRect().top ?? 0;

        return snapToSlot({
            minute: plan.from + ((event.clientY - top) / HOUR_PX) * 60,
            from: plan.from,
            to: plan.to,
        });
    };

    return (
        <div
            ref={gridRef}
            role="group"
            aria-label={t('day.schedule')}
            className="relative ml-[60px] mr-4 mt-6 md:mr-5"
            style={{ height: topOf(plan.to) + 24 }}
            onDragOver={(event) => {
                if (!isTaskDrag(event)) return;

                event.preventDefault();
                setDropMinute(minuteAt(event));
            }}
            onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropMinute(null);
            }}
            onDrop={(event) => {
                if (!isTaskDrag(event)) return;

                event.preventDefault();
                setDropMinute(null);
                onPlace({ taskId: droppedTaskId(event), minute: minuteAt(event) });
            }}
        >
            {hours.map((minute) => (
                <div
                    key={minute}
                    aria-hidden="true"
                    className="absolute inset-x-0 border-t border-hair"
                    style={{ top: topOf(minute) }}
                >
                    {/* The clock on the now line replaces an hour label it would sit on top of. */}
                    {!(isToday && Math.abs(minute - nowMinute) < 15) && (
                        <span className="absolute -left-[60px] -top-[9px] w-[50px] text-right text-[13px] tabular-nums text-muted">
                            {clock(minute)}
                        </span>
                    )}
                </div>
            ))}

            {plan.gaps.map((gap) => (
                <GapSlot
                    key={gap.start}
                    gap={gap}
                    holding={holding}
                    startsAt={clock(gap.start)}
                    {...gapBox(gap)}
                    onPlace={(taskId) => onPlace({ taskId, minute: gap.start })}
                />
            ))}

            {isToday && nowMinute >= plan.from && nowMinute <= plan.to && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 border-t border-warn"
                    style={{ top: topOf(nowMinute) }}
                >
                    <span className="absolute -left-[60px] -top-[9px] w-[50px] text-right text-[13px] font-semibold tabular-nums text-warn">
                        {clock(nowMinute)}
                    </span>
                    <span className="absolute -left-[8px] -top-[4px] h-[7px] w-[7px] rounded-full bg-warn" />
                </div>
            )}

            {plan.blocks.map((block) => (
                <PlannedTask
                    key={block.task.id}
                    block={block}
                    top={topOf(block.start) + 1}
                    span={t('day.span', { from: clock(block.start), to: clock(block.start + block.minutes) })}
                />
            ))}

            {dropMinute !== null && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 rounded-ctm border border-accent bg-selected px-2.5 py-1 text-[13px] font-medium text-accent"
                    style={{ top: topOf(dropMinute), height: MIN_BLOCK_PX }}
                >
                    {clock(dropMinute)}
                </div>
            )}
        </div>
    );
}

function GapSlot({
    gap,
    holding,
    startsAt,
    top,
    height,
    onPlace,
}: {
    gap: DayGap;
    holding: TaskDto | null;
    startsAt: string;
    top: number;
    height: number;
    onPlace: (taskId: string) => void;
}): React.JSX.Element | null {
    const { t } = useTranslation();
    const free = t('day.free', { length: formatMinutes({ minutes: gap.minutes, t }) });

    if (holding && minutesOf(holding) <= gap.minutes) {
        return (
            <button
                type="button"
                onClick={() => onPlace(holding.id)}
                className="absolute inset-x-0 flex cursor-pointer items-start rounded-ctm border border-dashed border-accent bg-block/60 px-2.5 py-1 text-left text-[13px] font-medium text-accent hover:bg-selected focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                style={{ top, height }}
            >
                {t('day.scheduleAt', { time: startsAt })}
            </button>
        );
    }

    if (gap.minutes < LABELLED_GAP_MINUTES) return null;

    return (
        <span
            className="absolute left-3 -translate-y-1/2 bg-bg px-1.5 text-[13px] text-muted"
            style={{ top: top + HOUR_PX / 2 }}
        >
            {free}
        </span>
    );
}

function PlannedTask({ block, top, span }: { block: DayBlock; top: number; span: string }): React.JSX.Element {
    const { t } = useTranslation();
    const { actions, select, selectedId } = useWorkspace();
    const { task } = block;
    const pending = actions.pendingIds.has(task.id);
    const share = 100 / block.columns;

    return (
        <div
            draggable={!pending}
            onDragStart={(event) => dragTask({ event, id: task.id })}
            aria-disabled={pending}
            className={clsx(
                'absolute flex items-start gap-2.5 overflow-hidden rounded-ctm border bg-block px-2 py-1',
                selectedId === task.id ? 'border-accent ring-1 ring-accent' : 'border-line',
                pending && 'opacity-55',
            )}
            style={{
                top,
                height: Math.max(MIN_BLOCK_PX, (block.minutes / 60) * HOUR_PX - 2),
                left: `${share * block.column}%`,
                width: `calc(${share}% - ${block.columns > 1 ? 4 : 0}px)`,
            }}
        >
            <span className="pt-px">
                <Checkbox
                    checked={false}
                    disabled={pending}
                    label={t('tasks.completeLabel', { title: task.title })}
                    onChange={() => actions.setCompleted({ task, completed: true })}
                />
            </span>
            <button
                type="button"
                aria-pressed={selectedId === task.id}
                onClick={() => select(task.id)}
                className="flex h-full min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-[4px] text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
            >
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{task.title}</span>
                <span
                    className={clsx(
                        'shrink-0 text-[13px] tabular-nums text-muted',
                        block.columns > 1 && 'hidden xl:inline',
                    )}
                >
                    {span}
                </span>
            </button>
            <span className="pt-0.5">
                <SourceMark source={task.source} />
            </span>
        </div>
    );
}

function atMinute({ day, minute }: { day: Date; minute: number }): Date {
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minute);
}
