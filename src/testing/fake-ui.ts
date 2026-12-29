import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

/** Stands in for the web interface of Homebridge: the login and the live connection for devices. */
export class FakeUi {
  devices: object[] = [];
  /** Status for the login, if it is not accepted. */
  refuse: number | undefined;
  logins: unknown[] = [];
  requests = 0;
  readonly received: string[] = [];
  private readonly sockets = new Set<Duplex>();
  private readonly server: Server;

  private constructor() {
    this.server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      request.on('end', () => {
        this.logins.push([request.url, JSON.parse(body)]);
        response.writeHead(this.refuse ?? 201, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(this.refuse ? { message: 'no' } : { access_token: 'secret-token' }));
      });
    });
    this.server.on('upgrade', (request, socket) => this.upgrade(request, socket));
  }

  static async start(): Promise<FakeUi> {
    const ui = new FakeUi();
    await new Promise<void>(resolve => ui.server.listen(0, '127.0.0.1', resolve));
    return ui;
  }

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  get connections(): number {
    return this.sockets.size;
  }

  drop(): void {
    this.sockets.forEach(socket => socket.destroy());
  }

  async stop(): Promise<void> {
    this.drop();
    this.server.closeAllConnections();
    await new Promise<void>(resolve => this.server.close(() => resolve()));
  }

  emit(name: string, data?: unknown): void {
    this.sockets.forEach(socket => this.send(socket, `42/accessories,${JSON.stringify(data === undefined ? [name] : [name, data])}`));
  }

  ping(): void {
    this.sockets.forEach(socket => this.send(socket, '2'));
  }

  private upgrade(request: IncomingMessage, socket: Duplex): void {
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key'] ?? ''}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => undefined);
    let rest = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk]);
      // Short frames only: the plugin never sends more than 64 KB.
      while (rest.length >= 6) {
        const short = (rest[1] ?? 0) & 0x7F;
        const head = short === 126 ? 4 : 2;
        const length = short === 126 ? rest.readUInt16BE(2) : short;
        if (rest.length < head + 4 + length) {
          return;
        }
        const mask = rest.subarray(head, head + 4);
        const payload = Buffer.from(rest.subarray(head + 4, head + 4 + length)).map((byte, index) => byte ^ (mask[index % 4] ?? 0));
        const isClose = ((rest[0] ?? 0) & 0x0F) === 8;
        rest = rest.subarray(head + 4 + length);
        if (isClose) {
          socket.end(Buffer.from([0x88, 0]));
          return;
        }
        this.receive(socket, Buffer.from(payload).toString('utf8'));
      }
    });
    this.send(socket, '0{"sid":"a","upgrades":[],"pingInterval":25000,"pingTimeout":20000}');
  }

  private receive(socket: Duplex, text: string): void {
    this.received.push(text);
    if (text.startsWith('40/accessories,')) {
      this.send(socket, '40/accessories,{"sid":"b"}');
    } else if (text.startsWith('42/accessories,["get-accessories"')) {
      this.requests += 1;
      this.emit('accessories-data', [{ protocol: 'hap', uniqueId: 'x' }]);
      this.emit('matter-accessories-ready-for-control');
      if (this.devices.length > 0) {
        this.emit('accessories-data', this.devices);
      }
    }
  }

  private send(socket: Duplex, text: string): void {
    const payload = Buffer.from(text);
    const head = payload.length < 126 ? Buffer.from([0x81, payload.length]) : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 0xFF]);
    socket.write(Buffer.concat([head, payload]));
  }
}

export function matterDevice(id: string, name: string, deviceType: string, clusters: Record<string, object>): object {
  return { protocol: 'matter', uniqueId: `matter:${id}`, serviceName: name, deviceType, clusters };
}
