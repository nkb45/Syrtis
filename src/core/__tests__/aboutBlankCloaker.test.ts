import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isAboutBlankPath,
  normalizeSameOriginPath,
  resolveAboutBlankAutoLaunchPath,
  validateOptionalHttpUrl,
} from '../aboutBlankCloaker.ts';

test('isAboutBlankPath matches only /aboutblank and trailing slashes', () => {
  assert.equal(isAboutBlankPath('/aboutblank'), true);
  assert.equal(isAboutBlankPath('/aboutblank/'), true);
  assert.equal(isAboutBlankPath('/aboutblank///'), true);
  assert.equal(isAboutBlankPath('/'), false);
  assert.equal(isAboutBlankPath('/aboutblank/extra'), false);
  assert.equal(isAboutBlankPath('/about-blank'), false);
  assert.equal(isAboutBlankPath('/settings'), false);
});

test('validateOptionalHttpUrl allows empty and http/https URLs only', () => {
  assert.equal(validateOptionalHttpUrl(''), '');
  assert.equal(validateOptionalHttpUrl('   '), '');
  assert.equal(validateOptionalHttpUrl('https://www.google.com'), 'https://www.google.com/');
  assert.equal(validateOptionalHttpUrl('http://example.com/icon.png'), 'http://example.com/icon.png');
  assert.equal(validateOptionalHttpUrl('javascript:alert(1)'), null);
  assert.equal(validateOptionalHttpUrl('data:text/html,hi'), null);
  assert.equal(validateOptionalHttpUrl('not a url'), null);
});

test('normalizeSameOriginPath accepts safe relative paths and rejects external redirects', () => {
  assert.equal(normalizeSameOriginPath('/'), '/');
  assert.equal(normalizeSameOriginPath('/settings'), '/settings');
  assert.equal(normalizeSameOriginPath('/aboutblank'), '/aboutblank');
  assert.equal(normalizeSameOriginPath('/settings?tab=1#top'), '/settings?tab=1#top');
  assert.equal(normalizeSameOriginPath(''), '/');
  assert.equal(normalizeSameOriginPath('//evil.example/path'), '/');
  assert.equal(normalizeSameOriginPath('https://evil.example/path'), '/');
  assert.equal(normalizeSameOriginPath('javascript:alert(1)'), '/');
});

test('resolveAboutBlankAutoLaunchPath opens home when autoLaunch is enabled and launcher otherwise', () => {
  assert.equal(resolveAboutBlankAutoLaunchPath({ autoLaunch: true }), '/');
  assert.equal(resolveAboutBlankAutoLaunchPath({ autoLaunch: false }), '/aboutblank');
});
