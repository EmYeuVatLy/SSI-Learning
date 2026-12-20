export const androidRelease = { version: '0.3.16', build: 18 };

export function apkUrl(version: string) {
  if (typeof version !== 'string' || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version)) return null;
  return (
    'https://github.com/EmYeuVatLy/SSI-Learning/releases/download/android-v' +
    version +
    '/SSI-Training-' +
    version +
    '-android.apk'
  );
}

export function newerAndroid(candidate: typeof androidRelease | undefined, installed: number) {
  return candidate &&
    Number.isSafeInteger(installed) &&
    installed > 0 &&
    Number.isSafeInteger(candidate.build) &&
    candidate.build > installed &&
    apkUrl(candidate.version)
    ? candidate.version
    : null;
}
