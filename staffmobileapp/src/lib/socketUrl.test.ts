import { test } from 'node:test';
import assert from 'node:assert/strict';
import { socketFromApiBase } from './socketUrl';

test('cloud /res/api → origin + /res/socket.io', () => {
  assert.deepEqual(socketFromApiBase('https://x.am/res/api'), { url: 'https://x.am', path: '/res/socket.io' });
});
test('bare origin → default path', () => {
  assert.deepEqual(socketFromApiBase('http://10.0.0.2:3001'), { url: 'http://10.0.0.2:3001' });
});
test('/api → /socket.io', () => {
  assert.deepEqual(socketFromApiBase('https://x.am/api'), { url: 'https://x.am', path: '/socket.io' });
});
