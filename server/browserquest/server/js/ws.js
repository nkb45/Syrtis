'use strict';

const cls = require('./lib/class');
const { WebSocketServer, WebSocket } = require('ws');
const Utils = require('./utils');

const WS = {};
module.exports = WS;

const Server = cls.Class.extend({
  init: function (port) {
    this.port = port;
    this._connections = {};
    this._counter = 0;
  },

  onConnect: function (callback) {
    this.connection_callback = callback;
  },

  onError: function (callback) {
    this.error_callback = callback;
  },

  broadcast: function () {
    throw new Error('Not implemented');
  },

  forEachConnection: function (callback) {
    const connections = this._connections;
    for (const id of Object.keys(connections)) {
      callback(connections[id]);
    }
  },

  addConnection: function (connection) {
    this._connections[connection.id] = connection;
  },

  removeConnection: function (id) {
    delete this._connections[id];
  },

  getConnection: function (id) {
    return this._connections[id];
  },
});

const Connection = cls.Class.extend({
  init: function (id, connection, server) {
    this._connection = connection;
    this._server = server;
    this.id = id;
    this.listen_callback = null;
    this.close_callback = null;
  },

  onClose: function (callback) {
    this.close_callback = callback;
  },

  listen: function (callback) {
    this.listen_callback = callback;
  },

  broadcast: function () {
    throw new Error('Not implemented');
  },

  send: function () {
    throw new Error('Not implemented');
  },

  sendUTF8: function () {
    throw new Error('Not implemented');
  },

  close: function (logError) {
    if (logError && global.log && typeof global.log.info === 'function') {
      global.log.info('Closing connection to ' + this.id + '. Error: ' + logError);
    }
    try {
      this._connection.close();
    } catch {
      // Ignore already-closed socket errors.
    }
  },
});

WS.SyrtisWebSocketConnection = Connection.extend({
  init: function (id, socket, server) {
    const self = this;
    this._super(id, socket, server);

    socket.on('message', function (raw, isBinary) {
      if (!self.listen_callback || isBinary) {
        return;
      }
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');
      try {
        self.listen_callback(JSON.parse(text));
      } catch (err) {
        if (err instanceof SyntaxError) {
          self.close('Received message was not valid JSON.');
        } else {
          throw err;
        }
      }
    });

    socket.on('close', function () {
      if (self.close_callback) {
        self.close_callback();
      }
      self._server.removeConnection(self.id);
    });

    socket.on('error', function () {
      // Prevent unhandled socket error crashes.
    });
  },

  send: function (message) {
    this.sendUTF8(JSON.stringify(message));
  },

  sendUTF8: function (data) {
    if (this._connection.readyState === WebSocket.OPEN) {
      this._connection.send(data);
    }
  },
});

WS.SyrtisWebsocketServer = Server.extend({
  init: function () {
    const self = this;
    this._super(0);
    this._wss = new WebSocketServer({
      noServer: true,
      maxPayload: 64 * 1024,
    });

    this._wss.on('connection', function (socket) {
      const id = '5' + Utils.random(99) + '' + self._counter++;
      const connection = new WS.SyrtisWebSocketConnection(id, socket, self);
      self.addConnection(connection);
      if (self.connection_callback) {
        self.connection_callback(connection);
      }
    });

    this._wss.on('error', function (err) {
      if (self.error_callback) {
        self.error_callback(err);
      }
    });
  },

  handleUpgrade: function (req, socket, head) {
    const self = this;
    this._wss.handleUpgrade(req, socket, head, function (ws) {
      self._wss.emit('connection', ws, req);
    });
  },

  connectionsCount: function () {
    return Object.keys(this._connections).length;
  },

  close: function () {
    this._wss.close();
  },
});
