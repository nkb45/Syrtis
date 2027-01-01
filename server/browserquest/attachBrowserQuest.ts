import type http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import type express from 'express';

const require = createRequire(import.meta.url);

export const BROWSERQUEST_WS_PATH = '/games/browserquest/ws';
export const BROWSERQUEST_STATUS_PATH = '/games/browserquest/status';

interface BrowserQuestWorld {
  playerCount: number;
  maxPlayers: number;
  zoneGroupsReady?: boolean;
  connect_callback?: (player: unknown) => void;
  run: (mapFilepath: string) => void;
  updatePopulation: (totalPlayers?: number) => void;
}

interface BrowserQuestWsServer {
  onConnect: (cb: (connection: unknown) => void) => void;
  onError: (cb: (err: unknown) => void) => void;
  handleUpgrade: (
    req: http.IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer
  ) => void;
  close: () => void;
}

interface BrowserQuestRuntime {
  wsServer: BrowserQuestWsServer;
  world: BrowserQuestWorld;
}

function createRuntime(): BrowserQuestRuntime {
  const bqServerJsDir = path.resolve(process.cwd(), 'server/browserquest/server/js');
  const mapFilePath = path.resolve(
    process.cwd(),
    'server/browserquest/server/maps/world_server.json'
  );

  const Log = require(path.join(bqServerJsDir, 'vendor/log.js'));
  (globalThis as Record<string, unknown>).log = new Log(Log.INFO);

  const wsModule = require(path.join(bqServerJsDir, 'ws.js'));
  const WorldServer = require(path.join(bqServerJsDir, 'worldserver.js'));
  const Player = require(path.join(bqServerJsDir, 'player.js'));

  const wsServer: BrowserQuestWsServer = new wsModule.SyrtisWebsocketServer();
  const world: BrowserQuestWorld = new WorldServer('world1', 100, wsServer);
  const pendingConnections: unknown[] = [];

  const attachPlayer = (connection: unknown) => {
    world.updatePopulation();
    if (typeof world.connect_callback === 'function') {
      world.connect_callback(new Player(connection, world));
    }
  };

  wsServer.onConnect((connection) => {
    if (!world.zoneGroupsReady) {
      pendingConnections.push(connection);
      return;
    }
    attachPlayer(connection);
  });

  wsServer.onError((err) => {
    console.error('[BrowserQuest] WebSocket error:', err);
  });

  world.run(mapFilePath);

  const readyPoll = setInterval(() => {
    if (!world.zoneGroupsReady) {
      return;
    }
    clearInterval(readyPoll);
    while (pendingConnections.length > 0) {
      const conn = pendingConnections.shift();
      if (conn) {
        attachPlayer(conn);
      }
    }
  }, 25);
  readyPoll.unref();

  return { wsServer, world };
}

export function attachBrowserQuest(
  server: http.Server,
  app?: express.Express
): { close: () => void; getPlayerCount: () => number } {
  let runtime: BrowserQuestRuntime | null = null;

  const ensureRuntime = (): BrowserQuestRuntime => {
    if (!runtime) {
      runtime = createRuntime();
    }
    return runtime;
  };

  if (app) {
    app.get(BROWSERQUEST_STATUS_PATH, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json([runtime ? runtime.world.playerCount : 0]);
    });
  }

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      const host = req.headers.host || 'localhost';
      pathname = new URL(req.url || '/', `http://${host}`).pathname;
    } catch {
      return;
    }

    if (pathname !== BROWSERQUEST_WS_PATH) {
      return;
    }

    try {
      const rt = ensureRuntime();
      rt.wsServer.handleUpgrade(req, socket, head);
    } catch (err) {
      console.error('[BrowserQuest] Failed to start or upgrade WS:', err);
      socket.destroy();
    }
  });

  return {
    getPlayerCount: () => (runtime ? runtime.world.playerCount : 0),
    close: () => {
      runtime?.wsServer.close();
      runtime = null;
    },
  };
}
