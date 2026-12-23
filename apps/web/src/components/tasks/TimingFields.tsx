import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@ctm/ui';
import { Repeat } from '../../lib/recurrence.js';
import { formatDay } from '../../lib/format-task.js';
import { windowFor } from '../../lib/task-timing.js';
import { DATE_FIELD_CLASS, FIELD_CONTROL_CLASS } from './detail/DetailSection.js';
import { DetailSelect } from './detail/DetailSelect.js';
import { TimingMode, type Nudge, type TimingForm, type WindowType } from './detail/timing-form.js';
import { WindowMeter } from './WindowMeter.js';

const MODES = [TimingMode.Date, TimingMode.Window, TimingMode.Someday] as const;
const REPEATS = [
    Repeat.None,
    Repeat.Daily,
    Repeat.Weekday,
    Repeat.Weekly,
    Repeat.Monthly,
    Repeat.Yearly,
] as const;
const WINDOWS: WindowType[] = ['this_week', 'this_month'];
const NUDGES: Nudge[] = ['none', 'daily', 'weekly'];

type TimingFieldsProps = {
    form: TimingForm;
    onChange: (form: TimingForm) => void;
    now: Date;
    disabled?: boolean;
};

/** When a task happens: on a date, any day in a window, or someday. */
export function TimingFields({ form, onChange, now, disabled = false }: TimingFieldsProps): React.JSX.Element {
    const { t, i18n } = useTranslation();
    const id = useId();
    const set = (patch: Partial<TimingForm>): void => onChange({ ...form, ...patch });
    const repeats = form.repeat === Repeat.Custom ? [...REPEATS, Repeat.Custom] : REPEATS;

    return (
        <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-3">
            <SegmentedControl<TimingMode>
                label={t('timing.label')}
                value={form.mode}
                onChange={(mode) => set({ mode })}
                options={MODES.map((mode) => ({ value: mode, label: t(`timing.modes.${mode}`) }))}
            />

            {form.mode === TimingMode.Date && (
                <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${id}-date`} className="text-[13px] font-medium text-fg">
                            {t('timing.date')}
                        </label>
                        <input
                            id={`${id}-date`}
                            type="date"
                            required
                            value={form.date}
                            onChange={(event) => set({ date: event.target.value })}
                            className={`${FIELD_CONTROL_CLASS} ${DATE_FIELD_CLASS}`}
                        />
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label htmlFor={`${id}-time`} className="text-[13px] font-medium text-fg">
                            {t('timing.time')}
                        </label>
                        <input
                            id={`${id}-time`}
                            type="time"
                            value={form.time}
                            onChange={(event) => set({ time: event.target.value })}
                            className={`${FIELD_CONTROL_CLASS} ${DATE_FIELD_CLASS}`}
                        />
                    </div>
                    <div className="col-span-2">
                        <DetailSelect
                            label={t('timing.repeat')}
                            value={form.repeat}
                            onChange={(repeat) => set({ repeat })}
                            options={repeats.map((value) => ({ value, label: t(`timing.repeats.${value}`) }))}
                        />
                    </div>
                </div>
            )}

            {form.mode === TimingMode.Window && (
                <>
                    <WindowMeter {...windowFor({ type: form.window, now })} now={now} />
                    <div className="grid grid-cols-2 gap-3">
                        <DetailSelect
                            label={t('timing.window')}
                            value={form.window}
                            onChange={(window) => set({ window })}
                            options={WINDOWS.map((value) => ({
                                value,
                                label: t(`timing.windows.${value}`, {
                                    date: formatDay({
                                        date: windowFor({ type: value, now }).closes,
                                        locale: i18n.language,
                                    }),
                                }),
                            }))}
                        />
                        <NudgeSelect value={form.nudge} onChange={(nudge) => set({ nudge })} />
                    </div>
                </>
            )}

            {form.mode === TimingMode.Someday && (
                <NudgeSelect value={form.nudge} onChange={(nudge) => set({ nudge })} />
            )}
        </fieldset>
    );
}

function NudgeSelect({ value, onChange }: { value: Nudge; onChange: (nudge: Nudge) => void }): React.JSX.Element {
    const { t } = useTranslation();

    return (
        <DetailSelect
            label={t('timing.nudge')}
            value={value}
            onChange={onChange}
            options={NUDGES.map((option) => ({ value: option, label: t(`timing.nudges.${option}`) }))}
        />
    );
}
