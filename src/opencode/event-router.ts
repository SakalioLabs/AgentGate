export type WorkerEvent = {
  type: string;
  sessionId?: string;
  payload: unknown;
};

export class EventRouter {
  private readonly events: WorkerEvent[] = [];

  record(event: WorkerEvent): void {
    this.events.push(event);
  }

  list(): WorkerEvent[] {
    return [...this.events];
  }
}
