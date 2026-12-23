import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Input, Modal } from '@ctm/ui';
import { getErrorMessage } from '../../api/error-message.js';
import { useNow } from '../../hooks/useNow.js';
import { Repeat } from '../../lib/recurrence.js';
import { toDateKey } from '../../lib/task-timing.js';
import { useWorkspace } from '../../workspace/WorkspaceContext.js';
import { newTimingOf, TimingMode, type TimingForm } from './detail/timing-form.js';
import { DetailSelect } from './detail/DetailSelect.js';
import { TimingFields } from './TimingFields.js';

const LENGTHS = ['15', '30', '45', '60', '90', '120'] as const;

type Length = (typeof LENGTHS)[number];

/** The form for a new task. Opened from any screen, and opens the task it creates. */
export function NewTaskDialog(): React.JSX.Element {
    const { t } = useTranslation();
    const { overlay, setOverlay } = useWorkspace();
    const close = (): void => setOverlay(null);

    return (
        <Modal open={overlay === 'newTask'} onClose={close} title={t('tasks.newTask')} closeLabel={t('common.close')}>
            <NewTaskForm onClose={close} />
        </Modal>
    );
}

function NewTaskForm({ onClose }: { onClose: () => void }): React.JSX.Element {
    const { t } = useTranslation();
    const { actions, select } = useWorkspace();
    const now = useNow();
    const [title, setTitle] = useState('');
    const [length, setLength] = useState<Length>('30');
    const [timing, setTiming] = useState<TimingForm>({
        mode: TimingMode.Date,
        date: toDateKey(now),
        time: '',
        repeat: Repeat.None,
        window: 'this_week',
        nudge: 'none',
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (event: FormEvent): Promise<void> => {
        event.preventDefault();

        if (!title.trim()) return;

        const chosen = newTimingOf({ form: timing });

        setSaving(true);
        setError(null);

        try {
            const created = await actions.create({
                dto: {
                    title: title.trim(),
                    source: 'local',
                    priority: 4,
                    duration: { amount: Number(length), unit: 'minute' },
                    due: chosen?.kind === 'due' ? { date: chosen.date, recurrence: chosen.recurrence } : undefined,
                },
                fuzzy: chosen?.kind === 'fuzzy' ? chosen.fuzzy : undefined,
            });

            onClose();
            select(created.id);
        } catch (cause) {
            setError(getErrorMessage(cause, t('tasks.writeFailed.body')));
            setSaving(false);
        }
    };

    return (
        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
            <Input
                label={t('tasks.titleLabel')}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t('tasks.titlePlaceholder')}
                autoFocus
                required
            />
            <TimingFields form={timing} onChange={setTiming} now={now} disabled={saving} />
            <DetailSelect
                label={t('taskDetail.fields.length')}
                value={length}
                onChange={setLength}
                disabled={saving}
                options={LENGTHS.map((value) => ({ value, label: t(`tasks.lengths.${value}`) }))}
            />
            {error && <Banner tone="warn" title={t('tasks.writeFailed.title')} body={error} />}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                    {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={saving}>
                    {saving ? t('tasks.adding') : t('tasks.add')}
                </Button>
            </div>
        </form>
    );
}
