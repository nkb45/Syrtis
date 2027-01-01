import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGamesUrl, getGamesTabTitle, isGamesUrl, parseGamesUrl } from '../gamesUtils.ts';
import { resolveInputToUrlOrSearch } from '../urlUtils.ts';

test('parseGamesUrl matches Games.syr variants and rejects spoofed hosts', () => {
  assert.deepEqual(parseGamesUrl('Games.syr'), {
    gameId: null,
    canonicalUrl: 'Games.syr',
  });
  assert.deepEqual(parseGamesUrl('games.syr/'), {
    gameId: null,
    canonicalUrl: 'Games.syr',
  });
  assert.deepEqual(parseGamesUrl('https://GAMES.SYR/snake'), {
    gameId: 'snake',
    canonicalUrl: 'Games.syr/snake',
  });
  assert.deepEqual(parseGamesUrl('http://games.syr/2048/'), {
    gameId: '2048',
    canonicalUrl: 'Games.syr/2048',
  });
  assert.deepEqual(parseGamesUrl('syrtis://games/minesweeper'), {
    gameId: 'minesweeper',
    canonicalUrl: 'Games.syr/minesweeper',
  });
  assert.deepEqual(parseGamesUrl('games.syr/unknown'), {
    gameId: null,
    canonicalUrl: 'Games.syr',
  });
  assert.equal(parseGamesUrl('games.syr.example.com'), null);
  assert.equal(parseGamesUrl('mygames.syr'), null);
  assert.equal(isGamesUrl('Games.syr'), true);
  assert.equal(isGamesUrl('https://example.com'), false);
});

test('resolveInputToUrlOrSearch routes Games.syr directly to the built-in hub', () => {
  assert.deepEqual(resolveInputToUrlOrSearch('Games.syr'), {
    ok: true,
    normalizedUrl: 'Games.syr',
  });
  assert.deepEqual(resolveInputToUrlOrSearch('games.syr/breakout'), {
    ok: true,
    normalizedUrl: 'Games.syr/breakout',
  });
});

test('buildGamesUrl and getGamesTabTitle format hub and game routes', () => {
  assert.equal(buildGamesUrl(), 'Games.syr');
  assert.equal(buildGamesUrl('memory'), 'Games.syr/memory');
  assert.equal(buildGamesUrl('tetris'), 'Games.syr/tetris');
  assert.deepEqual(parseGamesUrl('games.syr/tetris'), {
    gameId: 'tetris',
    canonicalUrl: 'Games.syr/tetris',
  });
  assert.deepEqual(parseGamesUrl('Games.syr/adarkroom'), {
    gameId: 'adarkroom',
    canonicalUrl: 'Games.syr/adarkroom',
  });
  assert.deepEqual(parseGamesUrl('games.syr/trimps'), {
    gameId: 'trimps',
    canonicalUrl: 'Games.syr/trimps',
  });
  assert.deepEqual(parseGamesUrl('https://games.syr/hexgl'), {
    gameId: 'hexgl',
    canonicalUrl: 'Games.syr/hexgl',
  });
  assert.deepEqual(parseGamesUrl('games.syr/particle-clicker'), {
    gameId: 'particle-clicker',
    canonicalUrl: 'Games.syr/particle-clicker',
  });
  assert.deepEqual(parseGamesUrl('games.syr/browserquest'), {
    gameId: 'browserquest',
    canonicalUrl: 'Games.syr/browserquest',
  });
  assert.equal(getGamesTabTitle({ gameId: null, canonicalUrl: 'Games.syr' }, true), 'Games.syr · ゲーム集');
  assert.equal(
    getGamesTabTitle({ gameId: 'snake', canonicalUrl: 'Games.syr/snake' }, false),
    'Snake · Games.syr'
  );
  assert.equal(
    getGamesTabTitle({ gameId: 'tetris', canonicalUrl: 'Games.syr/tetris' }, true),
    'テトリス · Games.syr'
  );
});
