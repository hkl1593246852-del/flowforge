import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { EventBusService } from '../execution/event-bus.service';
import { ExecutionService } from '../execution/execution.service';
import { WorkflowsService } from './workflows.service';

@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.workflows.list(user.id).then((workflows) => ({ workflows }));
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: any) {
    return this.workflows.create(user.id, body ?? {});
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workflows.getOwned(id, user.id);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: any) {
    return this.workflows.update(id, user.id, body ?? {});
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workflows.delete(id, user.id);
  }

  @Post(':id/validate')
  validate(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workflows.validate(id, user.id);
  }

  @Post(':id/runs')
  createRun(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() body: any) {
    return this.workflows.createRun(id, user.id, body ?? {});
  }

  @Get(':id/runs')
  listRuns(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.workflows.listRuns(id, user.id).then((runs) => ({ runs }));
  }
}

@Controller('runs')
export class RunsController {
  constructor(
    private readonly workflows: WorkflowsService,
    private readonly execution: ExecutionService,
    private readonly events: EventBusService,
  ) {}

  @Get(':runId')
  get(@CurrentUser() user: AuthenticatedUser, @Param('runId') runId: string) {
    return this.workflows.getRunDetail(runId, user.id);
  }

  @Post(':runId/cancel')
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('runId') runId: string) {
    return this.workflows.cancelRun(runId, user.id);
  }

  @Get(':runId/events')
  async stream(
    @CurrentUser() user: AuthenticatedUser,
    @Param('runId') runId: string,
    @Req() req: any,
    @Res() res: Response,
  ) {
    const run = await this.workflows.getOwnedRun(runId, user.id);
    res.setHeader('Content-Type', 'text/event-stream'); // eslint-disable-line
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let ended = false;
    let unsubscribe: (() => void) | null = null;

    const writeEvent = (event: any) => {
      if (ended) return;
      res.write(`event: ${event.type}\n`);
      res.write(`data: ${JSON.stringify(event)}\n\n`);
      if (this.execution.isTerminalEvent(event.type)) {
        ended = true;
        res.end();
      }
    };

    const existing = this.events.listEvents(runId);
    if (existing.length === 0 && ['succeeded', 'failed', 'canceled'].includes(run.status)) {
      const type =
        run.status === 'succeeded'
          ? 'run.succeeded'
          : run.status === 'failed'
            ? 'run.failed'
            : 'run.canceled';
      writeEvent({
        runId,
        seq: 0,
        type,
        data: { outputs: run.outputs, error: run.error },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    unsubscribe = this.events.subscribe(runId, writeEvent);
    if (ended) {
      unsubscribe();
      return;
    }
    req.on('close', () => {
      if (unsubscribe) unsubscribe();
    });
  }
}
