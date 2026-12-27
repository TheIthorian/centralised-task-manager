import { Module } from '@nestjs/common';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
    ConnectorConfig,
    ConnectorConfigSchema,
    SyncWrite,
    SyncWriteSchema,
    Task,
    TaskSchema,
    type ConnectorConfigDocument,
    type SyncWriteDocument,
    type TaskDocument,
} from '@ctm/db';
import { LocalChanges, TasksService, TaskSyncService } from '@ctm/domain';
import { TasksController } from './tasks.controller.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { appLogger } from '../logging/app-logger.js';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: Task.name, schema: TaskSchema },
            { name: ConnectorConfig.name, schema: ConnectorConfigSchema },
            { name: SyncWrite.name, schema: SyncWriteSchema },
        ]),
        AuthModule,
        UsersModule,
    ],
    controllers: [TasksController],
    providers: [
        {
            provide: LocalChanges,
            inject: [getModelToken(ConnectorConfig.name), getModelToken(SyncWrite.name)],
            useFactory: (
                connectionModel: Model<ConnectorConfigDocument>,
                syncWriteModel: Model<SyncWriteDocument>,
            ): LocalChanges => new LocalChanges({ connectionModel, syncWriteModel }),
        },
        {
            provide: TaskSyncService,
            inject: [getModelToken(Task.name), getModelToken(SyncWrite.name), TasksService, LocalChanges],
            useFactory: (
                taskModel: Model<TaskDocument>,
                syncWriteModel: Model<SyncWriteDocument>,
                tasks: TasksService,
                localChanges: LocalChanges,
            ): TaskSyncService => new TaskSyncService({ taskModel, syncWriteModel, tasks, localChanges }),
        },
        {
            provide: TasksService,
            inject: [getModelToken(Task.name), LocalChanges],
            useFactory: (taskModel: Model<TaskDocument>, localChanges: LocalChanges): TasksService =>
                new TasksService({
                    taskModel,
                    localChanges,
                    onTransactionsUnavailable: () =>
                        appLogger(TasksService.name).warn(
                            'MongoDB has no replica set, so relation and delete writes are not atomic',
                        ),
                }),
        },
    ],
    exports: [TasksService, TaskSyncService],
})
export class TasksModule {}
