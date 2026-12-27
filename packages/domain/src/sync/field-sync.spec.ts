import { describe, expect, it } from 'vitest';
import { TaskField, type TaskFields } from '@ctm/connectors';
import { ConflictWinner, SyncMode } from '@ctm/db';
import { mergeRemote, planPush, unsyncedFields, type SourceRules } from './field-sync.js';

const EARLIER = new Date('2026-06-01T09:00:00Z');
const LATER = new Date('2026-06-01T10:00:00Z');

const everything: SourceRules = {
    writableFields: new Set(Object.values(TaskField)),
    toSourceFields: (f) => f,
};

function fields(overrides: Partial<TaskFields> = {}): TaskFields {
    return {
        title: 'Task',
        description: null,
        status: 'open',
        priority: null,
        tags: [],
        due: null,
        deadline: null,
        duration: null,
        ...overrides,
    };
}

function merge(overrides: Partial<Parameters<typeof mergeRemote>[0]>): ReturnType<typeof mergeRemote> {
    return mergeRemote({
        base: fields(),
        local: fields(),
        remote: fields(),
        rules: everything,
        winner: ConflictWinner.Newest,
        mode: SyncMode.TwoWay,
        localEditedAt: null,
        remoteUpdatedAt: null,
        ...overrides,
    });
}

describe('mergeRemote', () => {
    it('keeps both sides when they changed different fields', () => {
        const { fields: merged, conflicts } = merge({
            local: fields({ title: 'Renamed here' }),
            remote: fields({ priority: 1 }),
            localEditedAt: LATER,
            remoteUpdatedAt: EARLIER,
        });

        expect(merged).toMatchObject({ title: 'Renamed here', priority: 1 });
        expect(conflicts).toEqual([]);
    });

    it.each([
        { winner: ConflictWinner.Newest, localEditedAt: LATER, remoteUpdatedAt: EARLIER, kept: 'local' },
        { winner: ConflictWinner.Newest, localEditedAt: EARLIER, remoteUpdatedAt: LATER, kept: 'remote' },
        { winner: ConflictWinner.Newest, localEditedAt: LATER, remoteUpdatedAt: null, kept: 'remote' },
        { winner: ConflictWinner.Central, localEditedAt: EARLIER, remoteUpdatedAt: LATER, kept: 'local' },
        { winner: ConflictWinner.Source, localEditedAt: LATER, remoteUpdatedAt: EARLIER, kept: 'remote' },
    ])('settles a field both changed: $winner keeps $kept', ({ kept, ...rest }) => {
        const result = merge({ local: fields({ title: 'local' }), remote: fields({ title: 'remote' }), ...rest });
        const lost = kept === 'local' ? 'remote' : 'local';

        expect(result.fields.title).toBe(kept);
        expect(result.conflicts).toEqual([{ field: TaskField.Title, before: lost, after: kept }]);
    });

    it('has no conflict when both sides made the same change', () => {
        const same = fields({ title: 'Same' });

        expect(merge({ local: same, remote: same, localEditedAt: LATER }).conflicts).toEqual([]);
    });

    it('lets Central overwrite the source when mirroring out, whoever changed it', () => {
        const result = merge({ mode: SyncMode.MirrorOut, remote: fields({ title: 'Changed there' }) });

        expect(result.fields.title).toBe('Task');
        expect(result.keptLocal).toBe(true);
    });

    it('keeps detail the source cannot hold', () => {
        const dropsPriority: SourceRules = {
            ...everything,
            toSourceFields: (f) => ({ ...f, priority: null }),
        };
        const result = merge({ rules: dropsPriority, local: fields({ priority: 2 }) });

        expect(result.fields.priority).toBe(2);
    });

    it('without a base, takes the source unless the task was edited in Central', () => {
        const sides = { base: null, local: fields({ title: 'local' }), remote: fields({ title: 'remote' }) };

        expect(merge(sides).fields.title).toBe('remote');
        expect(merge({ ...sides, localEditedAt: LATER }).fields.title).toBe('local');
    });
});

describe('unsyncedFields', () => {
    it('ignores differences nobody would notice', () => {
        const date = new Date('2026-06-01T09:00:00Z');
        const base = fields({
            description: '',
            tags: ['a', 'b'],
            due: { date, timezone: 'Europe/London', recurrence: null },
        });
        const local = fields({ tags: ['b', 'a'], due: { date: new Date(date), timezone: null, recurrence: null } });

        expect(unsyncedFields({ base, local, rules: everything })).toEqual([]);
    });
});

describe('planPush', () => {
    const base = fields();
    const local = fields({ title: 'Renamed', status: 'done' });

    it.each([
        { mode: SyncMode.ReadOnly, changes: {} },
        { mode: SyncMode.TickOff, changes: { status: 'done' } },
        { mode: SyncMode.TwoWay, changes: { title: 'Renamed', status: 'done' } },
        { mode: SyncMode.MirrorOut, changes: { title: 'Renamed', status: 'done' } },
    ])('$mode sends $changes', ({ mode, changes }) => {
        expect(planPush({ base, local, rules: everything, mode }).changes).toEqual(changes);
    });

    it('leaves out fields the source cannot take', () => {
        const rules: SourceRules = { ...everything, writableFields: new Set([TaskField.Status]) };

        expect(planPush({ base, local, rules, mode: SyncMode.TwoWay }).changes).toEqual({ status: 'done' });
    });

    it('holds back the date of a repeating task', () => {
        const due = { date: EARLIER, timezone: null, recurrence: 'RRULE:FREQ=DAILY' };
        const plan = planPush({
            base: fields({ due }),
            local: fields({ due: { ...due, date: LATER } }),
            rules: everything,
            mode: SyncMode.TwoWay,
        });

        expect(plan).toEqual({ changes: {}, heldBack: [TaskField.Due] });
    });
});
