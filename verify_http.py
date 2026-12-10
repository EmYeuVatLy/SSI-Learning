"""Standalone HTTP regression entry point. Creates and removes an isolated QA fixture."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.environ['PYTHONIOENCODING'] = 'utf-8'

def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)

run('docker', 'cp', 'http_fixture.php', 'ssi-moodle-pilot-web-1:/opt/ssi-http-fixture.php')
(ROOT / '.review').mkdir(exist_ok=True)
try:
    run('docker', 'compose', 'exec', '-u', 'www-data', '-T', 'web', 'php', '/opt/ssi-http-fixture.php')
    run('docker', 'cp', 'ssi-moodle-pilot-web-1:/tmp/ssi-http-fixture.json', str(ROOT / '.review/fixture.json'))
    run('python', '-u', 'verify_feedback.py')
    run('docker', 'compose', 'exec', '-u', 'www-data', '-T', 'web', 'php', '/opt/ssi-http-fixture.php', 'verify-notices')
finally:
    run('docker', 'compose', 'exec', '-u', 'www-data', '-T', 'web', 'php', '/opt/ssi-http-fixture.php', 'cleanup')
    (ROOT / '.review/fixture.json').unlink(missing_ok=True)
