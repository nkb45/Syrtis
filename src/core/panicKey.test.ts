import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bindingFromKeyboardEvent,
  DEFAULT_PANIC_CONFIG,
  formatPanicBinding,
  isSettingsPath,
  matchesPanicKeyStroke,
  normalizePanicRedirectUrl,
  PanicTapTracker,
  sanitizePanicConfig,
} from './panicKey';

test('formatPanicBinding formats modifier combinations and double-tap cleanly', () => {
  assert.equal(formatPanicBinding(DEFAULT_PANIC_CONFIG.binding), 'Ctrl+Shift+X');
  assert.equal(
    formatPanicBinding({
      key: 'Escape',
      code: 'Escape',
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      metaKey: false,
      doubleTap: true,
    }),
    'Esc ×2'
  );
  assert.equal(
    formatPanicBinding({
      key: 'p',
      code: 'KeyP',
      ctrlKey: false,
      shiftKey: false,
      altKey: true,
      metaKey: false,
    }),
    'Alt+P'
  );
});

test('bindingFromKeyboardEvent ignores bare modifier keys and normalizes letters', () => {
  assert.equal(bindingFromKeyboardEvent({ key: 'Control', ctrlKey: true }), null);
  assert.equal(bindingFromKeyboardEvent({ key: 'Shift', shiftKey: true }), null);

  const b = bindingFromKeyboardEvent({
    key: 'X',
    code: 'KeyX',
    ctrlKey: true,
    shiftKey: true,
  });
  assert.deepEqual(b, {
    key: 'x',
    code: 'KeyX',
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    doubleTap: false,
  });
});

test('matchesPanicKeyStroke blocks single letter keys in inputs while allowing modifiers and Escape', () => {
  const singleKey = {
    key: 'q',
    code: 'KeyQ',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
  };
  assert.equal(matchesPanicKeyStroke({ key: 'q', code: 'KeyQ' }, singleKey, true), false);
  assert.equal(matchesPanicKeyStroke({ key: 'q', code: 'KeyQ' }, singleKey, false), true);

  // Modified shortcut triggers even inside editable fields
  assert.equal(
    matchesPanicKeyStroke(
      { key: 'X', code: 'KeyX', ctrlKey: true, shiftKey: true },
      DEFAULT_PANIC_CONFIG.binding,
      true
    ),
    true
  );

  // Escape triggers even inside editable fields
  const escBinding = {
    key: 'Escape',
    code: 'Escape',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    doubleTap: true,
  };
  assert.equal(matchesPanicKeyStroke({ key: 'Escape', code: 'Escape' }, escBinding, true), true);

  // Key repeat does not trigger
  assert.equal(
    matchesPanicKeyStroke(
      { key: 'x', code: 'KeyX', ctrlKey: true, shiftKey: true, repeat: true },
      DEFAULT_PANIC_CONFIG.binding,
      false
    ),
    false
  );
});

test('PanicTapTracker enforces double-tap window when doubleTap is enabled', () => {
  const tracker = new PanicTapTracker();
  assert.equal(tracker.handleMatch(false, 1000), true);

  assert.equal(tracker.handleMatch(true, 1000), false);
  assert.equal(tracker.handleMatch(true, 1300), true);
  // Resets after firing
  assert.equal(tracker.handleMatch(true, 1400), false);
  // Expired window
  assert.equal(tracker.handleMatch(true, 2000), false);
});

test('normalizePanicRedirectUrl rejects dangerous schemes and normalizes domains', () => {
  assert.equal(normalizePanicRedirectUrl('javascript:alert(1)').ok, false);
  assert.equal(normalizePanicRedirectUrl('data:text/html,hi').ok, false);
  assert.equal(normalizePanicRedirectUrl('').ok, false);

  const ok = normalizePanicRedirectUrl('wikipedia.org');
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.url, 'https://wikipedia.org/');
  }
});

test('sanitizePanicConfig recovers cleanly from malformed data', () => {
  const safe = sanitizePanicConfig({
    enabled: false,
    action: 'wipe_home',
    redirectUrl: 'javascript:evil()',
    binding: { key: 'F9', code: 'F9', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false },
  });
  assert.equal(safe.enabled, false);
  assert.equal(safe.action, 'wipe_home');
  assert.equal(safe.redirectUrl, DEFAULT_PANIC_CONFIG.redirectUrl);
  assert.equal(safe.binding.key, 'F9');
});

test('isSettingsPath matches /settings with optional trailing slashes only', () => {
  assert.equal(isSettingsPath('/settings'), true);
  assert.equal(isSettingsPath('/settings/'), true);
  assert.equal(isSettingsPath('/settings///'), true);
  assert.equal(isSettingsPath('/'), false);
  assert.equal(isSettingsPath('/aboutblank'), false);
  assert.equal(isSettingsPath('/settings/extra'), false);
});

