import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Model, Types } from 'mongoose';
import { QuotaExceededError } from '@ctm/errors';
import { beforeAll, describe, expect, it } from 'vitest';
import { TasksService } from '@ctm/domain';
import { Task, TaskSchema, type TaskDocument } from '@ctm/db';
// The real cap is far too large to fill from a test, so the service is built with a small one.
const MAX_TASKS = 3;

describe('TasksService task cap', () => {
    let service: TasksService;
    let taskModel: Model<TaskDocument>;

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({
            imports: [
                MongooseModule.forRoot(process.env['MONGODB_URI']!),
                MongooseModule.forFeature([{ name: Task.name, schema: TaskSchema }]),
            ],
        }).compile();

        taskModel = moduleRef.get<Model<TaskDocument>>(getModelToken(Task.name));
        service = new TasksService({ taskModel, maxTasksPerUser: MAX_TASKS });
    });

    it('rejects a create once the cap is reached', async () => {
        const userId = new Types.ObjectId().toString();

        for (let i = 0; i < MAX_TASKS; i++) {
            await service.create({ userId, input: { title: `task ${i}`, source: 'local' } });
        }

        await expect(
            service.create({ userId, input: { title: 'one too many', source: 'local' } }),
        ).rejects.toBeInstanceOf(QuotaExceededError);
    });
});
