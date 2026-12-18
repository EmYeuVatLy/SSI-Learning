// Local Windows QA only. Use a fresh, isolated SSI_QA_API37 boot without snapshots.
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { connect, getCACertificates } from 'node:tls';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';

const serial = 'emulator-5556';
const adbPath = (process.env.ANDROID_HOME || 'D:/SSI-Mobile-Toolchain/sdk') + '/platform-tools/adb.exe';
const run = (tool, args, input) => execFileSync(tool, args, {
  input, encoding: 'utf8', timeout: 20000, windowsHide: true,
}).trim();
const adb = (...args) => run(adbPath, ['-s', serial, ...args]);
const shell = (...args) => adb('shell', ...args);
assert.equal(process.platform, 'win32');
assert.equal(shell('id', '-u'), '2000', 'Start with an unprivileged ADB shell.');
assert.equal(adb('emu', 'avd', 'name').split(/\s+/)[0], 'SSI_QA_API37');
for (const [prop, expected] of [['ro.kernel.qemu', '1'], ['ro.build.version.sdk', '37'], ['sys.boot_completed', '1']])
  assert.equal(shell('getprop', prop), expected, prop);
const host = 'ssi-training.vercel.app';
const socket = connect({ host, servername: host, port: 443, ca: getCACertificates('system'), rejectUnauthorized: true });
socket.setTimeout(15000, () => socket.destroy(Error('TLS check timed out')));
let leaf;
try {
  await once(socket, 'secureConnect');
  leaf = new X509Certificate(socket.getPeerCertificate().raw);
} finally {
  socket.destroy();
}
const root = getCACertificates('system').map(pem => new X509Certificate(pem))
  .find(c => c.ca && c.subject.split('\n').includes('CN=Avast Web/Mail Shield Root') &&
    c.checkIssued(c) && c.verify(c.publicKey) && leaf.checkIssued(c) && leaf.verify(c.publicKey));
assert(root, 'No matching Windows Avast root for this host. No emulator changes made.');
const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
const hash = run(existsSync(gitSSL) ? gitSSL : 'openssl', ['x509', '-noout', '-subject_hash_old'], root.toString());
assert.match(hash, /^[0-9a-f]{8}$/);
const store = '/apex/com.android.conscrypt/cacerts';
const tmp = '/data/local/tmp/ssi-qa-certs';
const app = 'vn.ssitraining.pilot';
try {
  adb('root');
  adb('wait-for-device');
  assert.equal(shell('id', '-u'), '0');
  const pid = shell('pidof', 'zygote64');
  assert.match(pid, /^\d+$/);
  const ns = (...args) => shell('nsenter', '-t', pid, '-m', '--', ...args);
  const certPath = store + '/' + hash + '.0';
  if (!ns('ls', store).split(/\s+/).includes(hash + '.0')) {
    // The temporary copy and the mounted trust store disappear on cold boot.
    shell('mkdir', '-p', tmp);
    assert.equal(shell('realpath', tmp), tmp);
    ns('mount', '-t', 'tmpfs', '-o', 'mode=755', 'tmpfs', tmp);
    ns('cp', '-a', store + '/.', tmp);
    const pem = root.toString();
    assert.match(pem, /^-----BEGIN CERTIFICATE-----[a-zA-Z0-9+/=\r\n]+-----END CERTIFICATE-----\s*$/);
    ns('sh', '-c', '"echo ' + Buffer.from(pem).toString('base64') + ' | base64 -d > ' + tmp + '/' + hash + '.0"');
    ns('chmod', '644', tmp + '/' + hash + '.0');
    ns('chcon', '-R', 'u:object_r:system_security_cacerts_file:s0', tmp);
    ns('mount', '--bind', tmp, store);
  }
  const installed = new X509Certificate(Buffer.from(ns('base64', certPath), 'base64'));
  assert.equal(installed.fingerprint256, root.fingerprint256);
  shell('am', 'force-stop', app);
  console.log('Verified temporary QA trust for the Windows issuer serving SSI Training.');
} finally {
  adb('unroot');
  adb('wait-for-device');
  assert.equal(shell('id', '-u'), '2000');
}
shell('am', 'start', '-W', '-n', app + '/.MainActivity');
