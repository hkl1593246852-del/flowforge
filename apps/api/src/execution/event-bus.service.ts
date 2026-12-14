import { Injectable } from '@nestjs/common';
import type { RunEvent, RunEventType } from '@wf/shared';

interface RunChannel {
  seq: number;
  events: RunEvent[];
  subscribers: Set<(event: RunEvent) => void>;
}

@Injectable()
export class EventBusService {
  private channels = new Map<string, RunChannel>();

  private channel(runId: string): RunChannel {
    let ch = this.channels.get(runId);
    if (!ch) {
      ch = { seq: 0, events: [], subscribers: new Set() };
      this.channels.set(runId, ch);
    }
    return ch;
  }

  publish(
    runId: string,
    type: RunEventType,
    extra: { nodeId?: string; data?: Record<string, unknown> } = {},
  ): RunEvent {
    const ch = this.channel(runId);
    const event: RunEvent = {
      runId,
      seq: ++ch.seq,
      type,
      ...(extra.nodeId ? { nodeId: extra.nodeId } : {}),
      ...(extra.data ? { data: extra.data } : {}),
      timestamp: new Date().toISOString(),
    };
    ch.events.push(event);
    for (const listener of ch.subscribers) {
      try {
        listener(event);
      } catch {
        // subscriber errors must not break execution
      }
    }
    return event;
  }

  subscribe(runId: string, listener: (event: RunEvent) => void): () => void {
    const ch = this.channel(runId);
    for (const event of ch.events) listener(event);
    ch.subscribers.add(listener);
    return () => {
      ch.subscribers.delete(listener);
    };
  }

  listEvents(runId: string): RunEvent[] {
    return this.channels.get(runId)?.events ?? [];
  }
}
