/** Server-Sent Events: one hub per topic, each client gets JSON events. */
export class Hub {
  clients = new Set();

  /** Keeps the response open; `filter(client)` lets a subscriber skip events it may not see. */
  attach(req, res, meta = {}) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    const client = { res, meta };
    this.clients.add(client);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      this.clients.delete(client);
    });
    return client;
  }

  send(client, type, data) {
    client.res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  broadcast(type, data, filter = () => true) {
    for (const c of this.clients) if (filter(c)) this.send(c, type, data);
  }
}

/** Panel-wide events: server status changes, metrics, activity. */
export const events = new Hub();
