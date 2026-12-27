import { HttpClient, type Logger } from '@ctm/http-client';
import { ValidationError } from '@ctm/errors';

import { toDueString } from '../due-date.js';
import { TaskConnectorName, TaskField } from '../types.js';
import { timestampCursor } from '../change-cursor.js';
import { mapWithConcurrency } from '../map-with-concurrency.js';
import type {
    CreateTaskDto,
    ExternalTaskSource,
    FetchChangesParams,
    OAuthTokens,
    RemoteChanges,
    RemoteTask,
    TaskFields,
    UpdateTaskParams,
} from '../types.js';
import type {
    NotionBlock,
    NotionBlocksResponse,
    NotionDatabase,
    NotionDatabaseSchema,
    NotionPage,
    NotionPropertyValue,
    NotionQueryResponse,
    NotionSearchResponse,
} from './notion.types.js';

/** Configuration required to instantiate a {@link NotionTaskSource}. */
export type NotionTaskSourceConfig = {
    logger?: Logger;
};

export const NOTION_VERSION = '2022-06-28';

/** Notion allows an integration about three requests a second. */
const MAX_CONCURRENT_REQUESTS = 3;

const DONE_PATTERN = /done/i;

/** Notion option names on Central's scale. Priority 4 has no option: it is written as no selection. */
const PRIORITY_MAP: Record<string, number> = {
    high: 1,
    medium: 2,
    low: 3,
};

/** Manage tasks that live in Notion */
export class NotionTaskSource implements ExternalTaskSource {
    readonly name = TaskConnectorName.Notion;
    /** The description is left out: it is the page's own content, which plain text would flatten. */
    readonly writableFields: ReadonlySet<TaskField> = new Set([
        TaskField.Title,
        TaskField.Status,
        TaskField.Priority,
        TaskField.Due,
        TaskField.Tags,
    ]);

    private readonly http: HttpClient;

    constructor(config: NotionTaskSourceConfig) {
        this.http = new HttpClient({ baseUrl: 'https://api.notion.com', logger: config.logger });
    }

    /** Fetch pages edited since the cursor from the user's chosen Notion database. */
    async fetchChanges({ tokens, connectionDetails, cursor }: FetchChangesParams): Promise<RemoteChanges> {
        const databaseId = String(connectionDetails?.['databaseId'] ?? '');
        if (!databaseId) throw new ValidationError('NotionTaskSource: connectionDetails.databaseId is required');
        const nextCursor = timestampCursor(new Date());
        const headers = this.notionHeaders(tokens);
        const filter = cursor && { timestamp: 'last_edited_time', last_edited_time: { on_or_after: cursor } };
        const tasks: RemoteTask[] = [];
        let pageCursor: string | null = null;

        do {
            const body: Record<string, unknown> = {
                ...(filter && { filter }),
                ...(pageCursor && { start_cursor: pageCursor }),
            };
            const res: NotionQueryResponse = await this.http.post<NotionQueryResponse>(
                `/v1/databases/${databaseId}/query`,
                body,
                headers,
            );

            const remoteTasks = await mapWithConcurrency({
                items: res.results,
                limit: MAX_CONCURRENT_REQUESTS,
                fn: async (page) => this.toRemoteTask(page, await this.fetchPageDescription(page.id, headers)),
            });

            tasks.push(...remoteTasks);
            pageCursor = res.has_more ? res.next_cursor : null;
        } while (pageCursor);

        return { tasks, deletedSourceIds: [], cursor: nextCursor };
    }

    /** Create a new task as a Notion page in the user's database. */
    async createTask(
        tokens: OAuthTokens,
        task: CreateTaskDto,
        connectionDetails?: Record<string, unknown>,
    ): Promise<RemoteTask> {
        const databaseId = String(connectionDetails?.['databaseId'] ?? '');
        if (!databaseId) throw new ValidationError('NotionTaskSource: connectionDetails.databaseId is required');
        const properties: Record<string, unknown> = {
            Name: { title: [{ text: { content: task.title } }] },
        };

        if (task.due) {
            properties['Due date'] = { date: { start: task.due.date.toISOString().split('T')[0] } };
        }

        const priority = priorityOption(task.priority ?? null);

        if (priority) properties['Priority'] = { select: { name: priority } };

        const page = await this.http.post<NotionPage>(
            '/v1/pages',
            { parent: { database_id: databaseId }, properties },
            this.notionHeaders(tokens),
        );

        return this.toRemoteTask(page);
    }

    /**
     * Update, complete or reopen a task. Each database names and types its own properties, so the
     * page is read first to find out which ones hold the fields being changed.
     */
    async updateTask({ tokens, sourceId, changes, connectionDetails }: UpdateTaskParams): Promise<TaskField[]> {
        const headers = this.notionHeaders(tokens);
        const page = await this.http.get<NotionPage>(`/v1/pages/${sourceId}`, headers);
        const properties: Record<string, unknown> = {};
        const written: TaskField[] = [];

        const write = ({ field, key, value }: { field: TaskField; key: string | undefined; value: unknown }): void => {
            if (!key) return;

            properties[key] = value;
            written.push(field);
        };
        const { title, due, priority, tags, status } = changes;

        if (title !== undefined) {
            const key = findProperty({ props: page.properties, type: 'title' });

            write({ field: TaskField.Title, key, value: { title: [{ text: { content: title } }] } });
        }

        if (due !== undefined) {
            const key = findProperty({ props: page.properties, name: 'due date', type: 'date' });

            write({ field: TaskField.Due, key, value: { date: due && { start: toDueString(due) } } });
        }

        if (priority !== undefined) {
            const key = findProperty({ props: page.properties, name: 'priority', type: 'select' });
            const option = priorityOption(priority);

            write({ field: TaskField.Priority, key, value: { select: option && { name: option } } });
        }

        if (tags !== undefined) {
            const key = findProperty({ props: page.properties, name: 'tags', type: 'multi_select' });

            write({ field: TaskField.Tags, key, value: { multi_select: tags.map((name) => ({ name })) } });
        }

        if (status !== undefined) {
            const databaseId = String(connectionDetails?.['databaseId'] ?? '');
            const { key, type, option } = await this.findStatusOption({ databaseId, status, headers });

            write({ field: TaskField.Status, key, value: { [type]: { name: option } } });
        }

        if (written.length > 0) {
            await this.http.patch<NotionPage>(`/v1/pages/${sourceId}`, { properties }, headers);
        }

        return written;
    }

    /** Priority 4 has no Notion option, so it is the same as having none. */
    toSourceFields(fields: TaskFields): TaskFields {
        return { ...fields, priority: priorityOption(fields.priority) ? fields.priority : null };
    }

    /** Move a Notion page (task) to the trash, where it can still be restored. */
    async deleteTask(tokens: OAuthTokens, sourceId: string): Promise<void> {
        await this.http.patch<NotionPage>(`/v1/pages/${sourceId}`, { archived: true }, this.notionHeaders(tokens));
    }

    /** List all databases the user has shared with this integration. */
    async listDatabases(tokens: OAuthTokens): Promise<{ id: string; name: string }[]> {
        const res = await this.http.post<NotionSearchResponse>(
            '/v1/search',
            { filter: { value: 'database', property: 'object' } },
            this.notionHeaders(tokens),
        );

        return res.results.map((db: NotionDatabase) => ({
            id: db.id,
            name: db.title[0]?.plain_text ?? 'Untitled',
        }));
    }

    /** Pick the database's own option for a status: one named like "Done", or the first that is not. */
    private async findStatusOption({
        databaseId,
        status,
        headers,
    }: {
        databaseId: string;
        status: TaskFields['status'];
        headers: Record<string, string>;
    }): Promise<{ key: string; type: 'status' | 'select'; option: string }> {
        const { properties } = await this.http.get<NotionDatabaseSchema>(`/v1/databases/${databaseId}`, headers);
        const key = Object.keys(properties).find((k) => k.toLowerCase() === 'status');
        const property = key ? properties[key] : undefined;
        const type = property?.type === 'select' ? 'select' : 'status';
        const options = property?.[type]?.options ?? [];
        const option = options.find(({ name }) => DONE_PATTERN.test(name) === (status === 'done'));

        if (!key || !option) {
            throw new ValidationError(`The Notion database has no status option that means "${status}"`);
        }

        return { key, type, option: option.name };
    }

    private async fetchPageDescription(pageId: string, headers: Record<string, string>): Promise<string | null> {
        const res = await this.http.get<NotionBlocksResponse>(`/v1/blocks/${pageId}/children`, headers);
        const lines: string[] = [];

        for (const block of res.results) {
            const text = this.extractBlockText(block);

            if (text) lines.push(text);
        }

        return lines.length > 0 ? lines.join('\n') : null;
    }

    private extractBlockText(block: NotionBlock): string {
        const richTextTypes = [
            'paragraph',
            'heading_1',
            'heading_2',
            'heading_3',
            'bulleted_list_item',
            'numbered_list_item',
            'quote',
            'callout',
            'toggle',
        ];

        for (const blockType of richTextTypes) {
            if (block.type === blockType) {
                const inner = block[blockType] as { rich_text?: Array<{ plain_text: string }> } | undefined;

                return inner?.rich_text?.map((t) => t.plain_text).join('') ?? '';
            }
        }

        return '';
    }

    private toRemoteTask(page: NotionPage, description?: string | null): RemoteTask {
        const props = page.properties;

        return {
            sourceId: page.id,
            title: this.extractTitle(props),
            description: description ?? null,
            status: this.extractStatus(props),
            priority: this.extractPriority(props),
            due: this.extractDue(props),
            deadline: null,
            duration: null,
            parentSourceId: null,
            tags: this.extractTags(props),
            updatedAt: page.last_edited_time ? new Date(page.last_edited_time) : null,
        };
    }

    private extractTitle(props: Record<string, NotionPropertyValue>): string {
        const titleProp = Object.values(props).find((p) => p.type === 'title');

        if (!titleProp) return '';

        const typedProp = titleProp as Extract<NotionPropertyValue, { type: 'title' }>;

        return typedProp.title.map((t) => t.plain_text).join('');
    }

    private extractStatus(props: Record<string, NotionPropertyValue>): 'open' | 'done' {
        const statusKey = Object.keys(props).find((k) => k.toLowerCase() === 'status');

        if (!statusKey) return 'open';

        const prop = props[statusKey];

        if (!prop) return 'open';

        if (prop.type === 'status') {
            const statusProp = prop as Extract<NotionPropertyValue, { type: 'status' }>;

            return statusProp.status && DONE_PATTERN.test(statusProp.status.name) ? 'done' : 'open';
        }

        if (prop.type === 'select') {
            const selectProp = prop as Extract<NotionPropertyValue, { type: 'select' }>;

            return selectProp.select && DONE_PATTERN.test(selectProp.select.name) ? 'done' : 'open';
        }

        return 'open';
    }

    private extractPriority(props: Record<string, NotionPropertyValue>): number | null {
        const priorityKey = Object.keys(props).find((k) => k.toLowerCase() === 'priority');

        if (!priorityKey) return null;

        const prop = props[priorityKey];

        if (!prop || prop.type !== 'select') return null;

        const selectProp = prop as Extract<NotionPropertyValue, { type: 'select' }>;

        if (!selectProp.select) return null;

        return PRIORITY_MAP[selectProp.select.name.toLowerCase()] ?? null;
    }

    private extractDue(props: Record<string, NotionPropertyValue>): RemoteTask['due'] {
        const dueKey = Object.keys(props).find((k) => k.toLowerCase() === 'due date');

        if (!dueKey) return null;

        const prop = props[dueKey];

        if (!prop || prop.type !== 'date') return null;

        const dateProp = prop as Extract<NotionPropertyValue, { type: 'date' }>;

        if (!dateProp.date) return null;

        return {
            date: new Date(dateProp.date.start),
            timezone: dateProp.date.time_zone,
            recurrence: null,
        };
    }

    private extractTags(props: Record<string, NotionPropertyValue>): string[] {
        const tagsKey = Object.keys(props).find((k) => k.toLowerCase() === 'tags');

        if (!tagsKey) return [];

        const prop = props[tagsKey];

        if (!prop || prop.type !== 'multi_select') return [];

        const multiSelectProp = prop as Extract<NotionPropertyValue, { type: 'multi_select' }>;

        return multiSelectProp.multi_select.map((t) => t.name);
    }

    private notionHeaders(tokens: OAuthTokens): Record<string, string> {
        return {
            Authorization: `Bearer ${tokens.accessToken}`,
            'Notion-Version': NOTION_VERSION,
        };
    }
}

/** The Notion option for a priority on Central's scale, or null when it has none. */
function priorityOption(priority: number | null): string | null {
    const name = Object.keys(PRIORITY_MAP).find((key) => PRIORITY_MAP[key] === priority);

    return name ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}

function findProperty({
    props,
    name,
    type,
}: {
    props: Record<string, NotionPropertyValue>;
    /** Matched whatever its case. Leave out for the title, which a database has exactly one of. */
    name?: string;
    type: string;
}): string | undefined {
    return Object.keys(props).find(
        (key) => props[key]?.type === type && (name === undefined || key.toLowerCase() === name),
    );
}
