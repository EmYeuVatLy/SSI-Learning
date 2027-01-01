import androidPackage from '../../shared/android-package.json';
import { androidRelease, apkUrl } from '../../shared/mobile-release';
import windowsRelease from '../../shared/windows-release.json';

function size(bytes: number) {
  const mb = bytes >= 1_000_000;
  return (
    (bytes / (mb ? 1_000_000 : 1_000)).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) +
    (mb ? ' MB' : ' KB')
  );
}

export const windowsDownload = {
  name: windowsRelease.name,
  size: size(windowsRelease.bytes),
  url: '/downloads/' + windowsRelease.name,
  backup: 'https://raw.githubusercontent.com/EmYeuVatLy/SSI-Learning/main/downloads/' + windowsRelease.name,
};

export function androidDownload(version: string) {
  const remote = apkUrl(version);
  const current = !remote || androidPackage.name === 'SSI-Training-' + version + '-android.apk';
  const name = 'SSI-Training-' + (current ? androidRelease.version : version) + '-android.apk';
  return {
    name,
    size: current ? size(androidPackage.bytes) : '',
    url: current ? '/downloads/' + name : remote!,
    backup: current ? apkUrl(androidRelease.version)! : null,
  };
}
