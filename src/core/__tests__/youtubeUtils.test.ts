import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractYouTubeVideoId,
  isValidYouTubeVideoId,
  isYouTubeUrl,
  parseYouTubeStartSeconds,
  parseYouTubeUrl,
} from '../youtubeUtils.ts';

describe('youtubeUtils strict URL detection and mapping', () => {
  it('matches all allowlisted YouTube hostnames', () => {
    const hosts = [
      'https://youtube.com/',
      'https://www.youtube.com/',
      'https://m.youtube.com/',
      'https://music.youtube.com/',
      'https://youtu.be/dQw4w9WgXcQ',
      'youtube.com',
      'www.youtube.com.',
    ];
    for (const url of hosts) {
      assert.equal(isYouTubeUrl(url), true, `Expected ${url} to be detected as YouTube`);
    }
  });

  it('rejects spoofing and non-YouTube domains strictly', () => {
    const rejected = [
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com.evil.example/',
      'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
      'https://evil-youtu.be/dQw4w9WgXcQ',
      'https://youtu.be.evil.example/dQw4w9WgXcQ',
      'https://sub.youtube.com/',
      'https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtube.com@evil.example/',
      'javascript:alert("https://youtube.com")',
      'ftp://youtube.com/',
      'https://example.com/?next=https://youtube.com/watch?v=dQw4w9WgXcQ',
      'horizon://search?q=youtube.com',
      'cats music video',
      '',
    ];
    for (const url of rejected) {
      assert.equal(parseYouTubeUrl(url), null, `Expected ${url} NOT to be detected as YouTube`);
    }
  });

  it('maps youtube.com home, watch, results, shorts, youtu.be, and music accurately', () => {
    const home = parseYouTubeUrl('https://youtube.com');
    assert.equal(home?.view, 'home');
    assert.equal(home?.canonicalUrl, 'https://www.youtube.com/');

    const watch = parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s');
    assert.equal(watch?.view, 'watch');
    assert.equal(watch?.videoId, 'dQw4w9WgXcQ');
    assert.equal(watch?.startSeconds, 90);
    assert.equal(watch?.canonicalUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90s');

    const mobileWatch = parseYouTubeUrl('https://m.youtube.com/watch?v=aqz-KE-bpKQ');
    assert.equal(mobileWatch?.view, 'watch');
    assert.equal(mobileWatch?.videoId, 'aqz-KE-bpKQ');

    const search = parseYouTubeUrl('https://www.youtube.com/results?search_query=lo-fi+beats');
    assert.equal(search?.view, 'search');
    assert.equal(search?.query, 'lo-fi beats');
    assert.equal(search?.canonicalUrl, 'https://www.youtube.com/results?search_query=lo-fi+beats');

    const shorts = parseYouTubeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ');
    assert.equal(shorts?.view, 'shorts');
    assert.equal(shorts?.videoId, 'dQw4w9WgXcQ');
    assert.equal(shorts?.canonicalUrl, 'https://www.youtube.com/shorts/dQw4w9WgXcQ');

    const shortUrl = parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ?t=45');
    assert.equal(shortUrl?.view, 'watch');
    assert.equal(shortUrl?.videoId, 'dQw4w9WgXcQ');
    assert.equal(shortUrl?.startSeconds, 45);

    const musicHome = parseYouTubeUrl('https://music.youtube.com/');
    assert.equal(musicHome?.view, 'music');
    assert.equal(musicHome?.videoId, undefined);

    const musicWatch = parseYouTubeUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.equal(musicWatch?.view, 'music');
    assert.equal(musicWatch?.videoId, 'dQw4w9WgXcQ');

    const musicSearch = parseYouTubeUrl('https://music.youtube.com/search?q=jazz');
    assert.equal(musicSearch?.view, 'music');
    assert.equal(musicSearch?.query, 'jazz');
  });

  it('validates video IDs and timestamps cleanly', () => {
    assert.equal(isValidYouTubeVideoId('dQw4w9WgXcQ'), true);
    assert.equal(isValidYouTubeVideoId('bad'), false);
    assert.equal(isValidYouTubeVideoId('dQw4w9WgXcQ;rm'), false);
    assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYouTubeVideoId('https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ'), null);
    assert.equal(parseYouTubeStartSeconds('1h2m3s'), 3723);
    assert.equal(parseYouTubeStartSeconds('120'), 120);
    assert.equal(parseYouTubeStartSeconds('invalid'), undefined);
  });
});
