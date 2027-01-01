'use strict';

function Log(level) {
  this.level = typeof level === 'number' ? level : Log.INFO;
}

Log.EMERGENCY = 0;
Log.ALERT = 1;
Log.CRITICAL = 2;
Log.ERROR = 3;
Log.WARNING = 4;
Log.NOTICE = 5;
Log.INFO = 6;
Log.DEBUG = 7;

Log.prototype.error = function () {
  if (this.level >= Log.ERROR) {
    console.error.apply(console, ['[BrowserQuest]'].concat(Array.prototype.slice.call(arguments)));
  }
};

Log.prototype.warn = function () {
  if (this.level >= Log.WARNING) {
    console.warn.apply(console, ['[BrowserQuest]'].concat(Array.prototype.slice.call(arguments)));
  }
};

Log.prototype.info = function () {
  if (this.level >= Log.INFO) {
    console.info.apply(console, ['[BrowserQuest]'].concat(Array.prototype.slice.call(arguments)));
  }
};

Log.prototype.debug = function () {
  if (this.level >= Log.DEBUG) {
    console.debug.apply(console, ['[BrowserQuest]'].concat(Array.prototype.slice.call(arguments)));
  }
};

module.exports = Log;
