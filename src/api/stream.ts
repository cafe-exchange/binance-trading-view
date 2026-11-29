export type StreamHandler = (stream: string, data: any) => void;

/**
 * A combined-stream WebSocket that reconnects with exponential backoff and
 * rotates through fallback hosts when a connection never opens.
 */
export class Stream {
  private ws: WebSocket | null = null;
  private hostIdx = 0;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(
    private readonly hosts: string[],
    private readonly streams: string[],
    private readonly onMessage: StreamHandler,
    private readonly onState: (open: boolean) => void,
    /** Called after every (re)connect so the consumer can resync state such as the order book. */
    private readonly onOpen?: () => void,
  ) {
    this.connect();
  }

  get host(): string {
    return this.hosts[this.hostIdx];
  }

  private connect(): void {
    if (this.closed) return;
    const ws = new WebSocket(`${this.hosts[this.hostIdx]}?streams=${this.streams.join('/')}`);
    this.ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      this.attempt = 0;
      this.onState(true);
      this.onOpen?.();
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data as string) as { stream?: string; data?: unknown };
      if (msg.stream) this.onMessage(msg.stream, msg.data);
    };
    ws.onclose = () => {
      if (this.closed) return;
      this.onState(false);
      if (!opened) this.hostIdx = (this.hostIdx + 1) % this.hosts.length;
      const delay = Math.min(500 * 2 ** this.attempt++, 15000);
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }

  close(): void {
    this.closed = true;
    clearTimeout(this.timer);
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }
  }
}
