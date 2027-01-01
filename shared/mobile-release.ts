export const androidRelease = { version: '0.3.24', build: 26 };

// Start a Custom Tab on a page with a user-initiated link. Opening the APK
// directly can leave Chrome waiting for a confirmation it never displays.
export function androidUpdatePage(version: string) {
  return apkUrl(version) ? 'https://ssi-training.vercel.app/android?v=' + version : null;
}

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

export function releasePage(version: string) {
  return 'https://github.com/EmYeuVatLy/SSI-Learning/releases/tag/android-v' + version;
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
