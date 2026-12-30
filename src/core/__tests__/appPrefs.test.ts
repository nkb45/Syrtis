import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROXY_MODE,
  getAvailableProxyModes,
  getEffectiveDefaultMode,
  isValidProxyMode,
  isValidSearchProvider,
} from '../appPrefs.ts';
import { buildYahooSearchUrl } from '../urlUtils.ts';

test('isValidSearchProvider accepts only syrtis and yahoo', () => {
  assert.equal(isValidSearchProvider('syrtis'), true);
  assert.equal(isValidSearchProvider('yahoo'), true);
  assert.equal(isValidSearchProvider('google'), false);
  assert.equal(isValidSearchProvider(''), false);
  assert.equal(isValidSearchProvider(null), false);
  assert.equal(isValidSearchProvider(undefined), false);
});

test('isValidProxyMode accepts all supported modes including iframe', () => {
  assert.equal(isValidProxyMode('browser'), true);
  assert.equal(isValidProxyMode('browser_plus'), true);
  assert.equal(isValidProxyMode('headless'), true);
  assert.equal(isValidProxyMode('html'), true);
  assert.equal(isValidProxyMode('iframe'), true);
  assert.equal(isValidProxyMode('unknown'), false);
  assert.equal(isValidProxyMode(123), false);
});

test('getAvailableProxyModes exposes iframe only when enabled', () => {
  const withoutIframe = getAvailableProxyModes(false);
  assert.deepEqual(withoutIframe, ['browser', 'browser_plus', 'headless', 'html']);
  assert.equal(withoutIframe.includes('iframe'), false);

  const withIframe = getAvailableProxyModes(true);
  assert.deepEqual(withIframe, ['browser', 'browser_plus', 'headless', 'html', 'iframe']);
});

test('getEffectiveDefaultMode falls back to default when iframe is disabled', () => {
  assert.equal(getEffectiveDefaultMode('iframe', false), DEFAULT_PROXY_MODE);
  assert.equal(getEffectiveDefaultMode('iframe', true), 'iframe');
  assert.equal(getEffectiveDefaultMode('html', false), 'html');
  assert.equal(getEffectiveDefaultMode('headless', false), 'headless');
  assert.equal(getEffectiveDefaultMode('browser_plus', true), 'browser_plus');
  assert.equal(getEffectiveDefaultMode('invalid' as never, true), DEFAULT_PROXY_MODE);
});

test('buildYahooSearchUrl trims query and encodes Japanese/special characters', () => {
  assert.equal(
    buildYahooSearchUrl('  天気 東京  '),
    'https://search.yahoo.co.jp/search?p=%E5%A4%A9%E6%B0%97+%E6%9D%B1%E4%BA%AC'
  );
  assert.equal(
    buildYahooSearchUrl('a&b=c'),
    'https://search.yahoo.co.jp/search?p=a%26b%3Dc'
  );
});
