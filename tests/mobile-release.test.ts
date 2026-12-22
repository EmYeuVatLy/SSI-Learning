import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { androidRelease, androidUpdatePage, apkUrl, newerAndroid } from '../shared/mobile-release.ts';

test('Custom Tabs open the SSI download page before requesting an APK', () => {
  assert.equal(androidUpdatePage('0.3.19'), 'https://ssi-training.vercel.app/android?v=0.3.19');
  assert.equal(androidUpdatePage('0.3.19&url=other'), null);
});

test('Android updates target a newer build and only the SSI GitHub release', () => {
  const gradle = readFileSync('android/app/build.gradle', 'utf8');
  assert.ok(gradle.includes('versionName "' + androidRelease.version + '"'));
  assert.ok(gradle.includes('versionCode ' + androidRelease.build));
  assert.equal(newerAndroid(androidRelease, androidRelease.build - 1), androidRelease.version);
  assert.equal(newerAndroid(androidRelease, androidRelease.build), null);
  assert.equal(newerAndroid(androidRelease, androidRelease.build + 1), null);
  assert.equal(newerAndroid({ build: 99, version: '1.2.3/../../other' }, 1), null);
  assert.equal(
    apkUrl('0.3.3'),
    'https://github.com/EmYeuVatLy/SSI-Learning/releases/download/android-v0.3.3/SSI-Training-0.3.3-android.apk',
  );
});
