import { useTranslation } from 'react-i18next';
import { TaskRow } from '@ctm/ui';
import type { TaskDto } from '@ctm/api-client';
import { getSourceBrand, getSourceLabel } from '../../lib/source-labels.js';
import { formatDueLabel } from '../../lib/format-task.js';

type TaskCardProps = {
    task: TaskDto;
    now: Date;
    pending?: boolean;
    readOnly?: boolean;
    onToggle: (completed: boolean) => void;
    onOpen: () => void;
    /** Swipe right. */
    onSnooze?: () => void;
    /** Swipe left, then a deliberate tap on the revealed button. */
    onDelete?: () => void;
};

/**
 * Adapter between `TaskDto` and the presentational `TaskRow`. Everything the row needs is
 * derived here, so the component in `@ctm/ui` stays free of API shapes.
 */
export function TaskCard({
    task,
    now,
    pending = false,
    readOnly = false,
    onToggle,
    onOpen,
    onSnooze,
    onDelete,
}: TaskCardProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const external = Boolean(task.source) && task.source !== 'local';

    return (
        <TaskRow
            title={task.title}
            source={
                // Provenance shows up only when it is news: a task made here has none to give.
                external
                    ? { brand: getSourceBrand(task.source) ?? undefined, label: getSourceLabel(task.source) }
                    : undefined
            }
            due={formatDueLabel({ task, now, locale: i18n.language, t })}
            // A label on every row would mean nothing, so only the top one gets it.
            priorityLabel={task.priority === 1 ? t('tasks.highPriority') : undefined}
            priorityTone="warn"
            completed={task.completed}
            pending={pending}
            readOnly={readOnly}
            onToggle={onToggle}
            onOpen={onOpen}
            onSnooze={onSnooze}
            onDelete={onDelete}
            swipeLabels={{ snooze: t('tasks.swipe.snooze'), delete: t('tasks.swipe.delete') }}
        />
    );
}
