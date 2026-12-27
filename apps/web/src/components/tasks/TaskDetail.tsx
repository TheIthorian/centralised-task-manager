import { useEffect, useId, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Icon, Select } from '@ctm/ui';
import { SyncMode, type LocationDto, type TaskDto, type UpdateTaskDto } from '@ctm/api-client';
import { getErrorMessage } from '../../api/error-message.js';
import { useAuth } from '../../auth/AuthContext.js';
import { useNow } from '../../hooks/useNow.js';
import { useOpenTasks } from '../../hooks/useOpenTasks.js';
import { getSourceLabel } from '../../lib/source-labels.js';
import { toDateOnlyIso } from '../../lib/task-timing.js';
import { useWorkspace } from '../../workspace/WorkspaceContext.js';
import { ICON_BUTTON_CLASS } from '../layout/icon-button.js';
import { AutoGrowTextarea } from './detail/AutoGrowTextarea.js';
import { DATE_FIELD_CLASS, FIELD_CONTROL_CLASS, FIELD_LABEL_CLASS } from './detail/DetailSection.js';
import { DetailSelect } from './detail/DetailSelect.js';
import { LocationSection } from './detail/LocationSection.js';
import { RelationSection } from './detail/RelationSection.js';
import { ReminderSection } from './detail/ReminderSection.js';
import { newTimingOf, timingFormOf, type TimingForm } from './detail/timing-form.js';
import { SourceMark } from './SourceMark.js';
import { TimingFields } from './TimingFields.js';

type Priority = 1 | 2 | 3 | 4;
type PriorityValue = `${Priority}`;
type DurationUnit = 'minute' | 'day';

const PRIORITIES: PriorityValue[] = ['1', '2', '3', '4'];
const DURATION_UNITS: DurationUnit[] = ['minute', 'day'];

type TaskDetailProps = {
    task: TaskDto;
    /** Id for the heading, so whatever holds this can be named by it. */
    headingId: string;
    onClose: () => void;
};

/** Everything about one task, editable in place. */
export function TaskDetail({ task, headingId, onClose }: TaskDetailProps): React.JSX.Element {
    const { t } = useTranslation();
    const { actions } = useWorkspace();
    const now = useNow();
    const { data: openTasks = [] } = useOpenTasks();
    const id = useId();
    const [title, setTitle] = useState(task.title);
    const [description, setDescription] = useState(task.description ?? '');
    const [priority, setPriority] = useState<PriorityValue>(`${task.priority ?? 4}`);
    const [timing, setTiming] = useState<TimingForm>(() => timingFormOf({ task, now: new Date() }));
    const [timingTouched, setTimingTouched] = useState(false);
    const [deadline, setDeadline] = useState(task.deadlineDate?.slice(0, 10) ?? '');
    const [amount, setAmount] = useState(task.duration ? String(task.duration.amount) : '');
    const [unit, setUnit] = useState<DurationUnit>(task.duration?.unit ?? 'minute');
    const [locations, setLocations] = useState<LocationDto[]>(task.locations);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const saving = actions.pendingIds.has(task.id);
    const busy = saving || actions.readOnly;
    const isToday = !timingTouched && timing.date !== '' && task.due?.date === toDateOnlyIso(now);

    const storedTiming = JSON.stringify([task.due, task.fuzzyDeadline]);

    // Dragging the task or using its buttons reschedules it from outside the form. Only the timing
    // starts again from the server, so half-typed notes survive.
    useEffect(() => {
        setTiming(timingFormOf({ task, now: new Date() }));
        setTimingTouched(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storedTiming]);

    const run = async (write: () => Promise<void>): Promise<boolean> => {
        setError(null);

        try {
            await write();

            return true;
        } catch (cause) {
            setError(getErrorMessage(cause, t('taskDetail.saveFailed.body')));

            return false;
        }
    };

    const handleSubmit = (event: FormEvent): void => {
        event.preventDefault();

        const dto: UpdateTaskDto = {
            title: title.trim(),
            description,
            locations,
            ...(priority !== `${task.priority ?? 4}` && { priority: Number(priority) as Priority }),
            ...(deadline && { deadlineDate: deadline }),
            ...(amount && { duration: { amount: Number(amount), unit } }),
        };

        void run(() =>
            actions.save({
                task,
                dto,
                // Dates and windows clear each other on the server, so an untouched one is left alone.
                timing: timingTouched ? newTimingOf({ form: timing, original: task.due?.recurrence }) : undefined,
            }),
        );
    };

    const handleDelete = async (): Promise<void> => {
        if (!confirmingDelete) {
            setConfirmingDelete(true);
            return;
        }

        if (await run(() => actions.remove(task))) onClose();
    };

    return (
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2 px-5 pt-3 text-[13px] text-fg">
                <h2 id={headingId} className="sr-only">
                    {t('taskDetail.title')}
                </h2>
                <span className="min-w-0 flex-1">
                    <SourceMark source={task.source} named />
                </span>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={t('taskDetail.close')}
                    className={ICON_BUTTON_CLASS}
                >
                    <Icon name="close" />
                </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5 pt-1">
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${id}-title`} className={FIELD_LABEL_CLASS}>
                        {t('taskDetail.fields.title')}
                    </label>
                    <input
                        id={`${id}-title`}
                        value={title}
                        required
                        disabled={busy}
                        onChange={(event) => setTitle(event.target.value)}
                        className={`${FIELD_CONTROL_CLASS} !text-[15px] font-semibold`}
                    />
                </div>

                <div className="grid grid-cols-2 gap-2">
                    <Button
                        type="button"
                        disabled={busy}
                        onClick={() => actions.setCompleted({ task, completed: !task.completed })}
                    >
                        {task.completed ? t('taskDetail.actions.reopen') : t('taskDetail.actions.complete')}
                    </Button>
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={busy || isToday || task.completed}
                        onClick={() =>
                            actions.reschedule({
                                task,
                                timing: {
                                    kind: 'due',
                                    date: toDateOnlyIso(now),
                                    recurrence: task.due?.recurrence ?? undefined,
                                },
                                message: t('tasks.movedToToday'),
                            })
                        }
                    >
                        {t('taskDetail.actions.moveToToday')}
                    </Button>
                </div>

                <TimingFields
                    form={timing}
                    now={now}
                    disabled={busy}
                    onChange={(next) => {
                        setTiming(next);
                        setTimingTouched(true);
                    }}
                />

                <div className="grid grid-cols-2 gap-3">
                    <DetailSelect
                        label={t('taskDetail.fields.priority')}
                        value={priority}
                        disabled={busy}
                        onChange={setPriority}
                        options={PRIORITIES.map((value) => ({ value, label: t(`tasks.priorities.${value}`) }))}
                    />
                    <div className="flex items-end gap-1.5">
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <label htmlFor={`${id}-length`} className={FIELD_LABEL_CLASS}>
                                {t('taskDetail.fields.length')}
                            </label>
                            <input
                                id={`${id}-length`}
                                type="number"
                                min={1}
                                value={amount}
                                disabled={busy}
                                required={Boolean(task.duration)}
                                onChange={(event) => setAmount(event.target.value)}
                                className={FIELD_CONTROL_CLASS}
                            />
                        </div>
                        <Select
                            aria-label={t('taskDetail.fields.lengthUnit')}
                            value={unit}
                            disabled={busy}
                            onChange={(event) => setUnit(event.target.value === 'day' ? 'day' : 'minute')}
                        >
                            {DURATION_UNITS.map((value) => (
                                <option key={value} value={value}>
                                    {t(`taskDetail.lengthUnits.${value}`)}
                                </option>
                            ))}
                        </Select>
                    </div>
                </div>

                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${id}-notes`} className={FIELD_LABEL_CLASS}>
                        {t('taskDetail.fields.notes')}
                    </label>
                    <AutoGrowTextarea
                        id={`${id}-notes`}
                        value={description}
                        disabled={busy}
                        onChange={setDescription}
                    />
                </div>

                <details className="group border-t border-hair pt-3">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-ctm text-sm font-medium text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:min-h-8 [&::-webkit-details-marker]:hidden">
                        <Icon name="forward" size={14} className="group-open:rotate-90" />
                        {t('taskDetail.more')}
                    </summary>
                    <div className="flex flex-col gap-4 pt-3">
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor={`${id}-deadline`} className={FIELD_LABEL_CLASS}>
                                {t('taskDetail.fields.deadline')}
                            </label>
                            <input
                                id={`${id}-deadline`}
                                type="date"
                                value={deadline}
                                disabled={busy}
                                required={Boolean(task.deadlineDate)}
                                onChange={(event) => setDeadline(event.target.value)}
                                className={`${FIELD_CONTROL_CLASS} ${DATE_FIELD_CLASS}`}
                            />
                        </div>
                        <ReminderSection taskId={task.id} reminders={task.reminders} disabled={busy} />
                        <RelationSection
                            taskId={task.id}
                            relations={task.relations}
                            candidates={openTasks}
                            disabled={busy}
                        />
                        <LocationSection locations={locations} onChange={setLocations} disabled={busy} />
                    </div>
                </details>

                {task.externalAccountId !== null && <EditsNote task={task} />}

                {error && <Banner tone="warn" title={t('taskDetail.saveFailed.title')} body={error} />}
            </div>

            <div className="flex items-center gap-2 border-t border-hair px-5 py-3">
                <Button type="submit" disabled={busy}>
                    {saving ? t('taskDetail.actions.saving') : t('common.save')}
                </Button>
                {confirmingDelete && (
                    <p role="status" className="flex-1 text-right text-[13px] text-warn">
                        {t('taskDetail.actions.confirmHint')}
                    </p>
                )}
                <Button
                    type="button"
                    variant="danger"
                    disabled={busy}
                    onClick={() => void handleDelete()}
                    className="ml-auto"
                >
                    {confirmingDelete ? t('taskDetail.actions.confirmDelete') : t('taskDetail.actions.delete')}
                </Button>
            </div>
        </form>
    );
}

/** Where changes to a synced task end up, which depends on its account's settings. */
function EditsNote({ task }: { task: TaskDto }): React.JSX.Element | null {
    const { t } = useTranslation();
    const { api } = useAuth();
    const { data: connectors } = useQuery({ queryKey: ['connectors'], queryFn: () => api.listConnectors() });

    if (!connectors) return null;

    const account = connectors
        .find((connector) => connector.source === task.source)
        ?.accounts.find((candidate) => candidate.externalAccountId === task.externalAccountId);
    const sendsDates = account?.syncMode === SyncMode.TwoWay || account?.syncMode === SyncMode.MirrorOut;

    return (
        <p className="text-[13px] text-muted">
            {t(`taskDetail.localEdits.${account?.syncMode ?? 'disconnected'}`, {
                source: getSourceLabel(task.source),
            })}
            {sendsDates && task.due?.recurrence && ` ${t('taskDetail.localEdits.repeatingDate')}`}
        </p>
    );
}
