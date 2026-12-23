import type { TaskDto } from '@ctm/api-client';

/** A task with nothing set but its id and title, for specs to override. */
export function makeTask(overrides: Partial<TaskDto> & { id: string }): TaskDto {
    return {
        title: `Task ${overrides.id}`,
        completed: false,
        priority: null,
        due: null,
        duration: null,
        source: 'local',
        sourceId: overrides.id,
        externalAccountId: null,
        tags: [],
        locations: [],
        relations: [],
        reminders: [],
        dueDateNotifiedAt: null,
        createdAt: '2026-05-01T00:00:00.000Z',
        updatedAt: '2026-05-01T00:00:00.000Z',
        ...overrides,
    };
}

/** The due fields for an instant or a date-only midnight. */
export function dueOn(date: string, recurrence: string | null = null): Pick<TaskDto, 'due'> {
    return { due: { date, timezone: null, recurrence } };
}
