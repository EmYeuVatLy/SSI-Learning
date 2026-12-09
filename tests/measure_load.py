"""One client per worker, barrier-started requests; run after other heavy work has stopped."""
import concurrent.futures
import json
import re
import statistics
import threading
import time
from pathlib import Path
import requests

def measure(fixture, base='http://localhost:8000'):
    assert len(fixture['members']) >= 20
    clients = []
    for user in fixture['users'][:20]:
        client = requests.Session()
        response = client.get(base + '/login/index.php', timeout=60)
        token = re.search(r'name="logintoken" value="([^"]+)"', response.text)[1]
        response = client.post(base + '/login/index.php', data={'username': user['username'], 'password': fixture['password'], 'logintoken': token}, timeout=60)
        assert response.status_code == 200 and 'ssi-app' in response.text
        clients.append(client)
    results = []
    for concurrency in (5, 10, 20):
        barrier = threading.Barrier(concurrency)
        def worker(index):
            measurements = []
            barrier.wait(timeout=30)
            for _ in range(3):
                started = time.perf_counter()
                try:
                    response = clients[index].get(base + f'/local/ssi/portal.php?mid={fixture["members"][index]}&tab=journal', timeout=120)
                    failed = response.status_code != 200 or 'errorcode' in response.text or 'Nhật ký tuần & KPI' not in response.text
                except requests.RequestException:
                    failed = True
                measurements.append((time.perf_counter() - started, failed))
            return measurements
        started = time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as executor:
            batches = list(executor.map(worker, range(concurrency)))
        flat = [value for batch in batches for value in batch]
        times = sorted(value[0] for value in flat)
        record = dict(sessions=concurrency, requests=len(flat), errors=sum(value[1] for value in flat),
                      median_seconds=round(statistics.median(times), 3), p95_seconds=round(times[min(len(times)-1, int(len(times)*.95))], 3),
                      max_seconds=round(max(times), 3), elapsed_seconds=round(time.perf_counter()-started, 3))
        results.append(record)
        print(json.dumps(record), flush=True)
        assert record['errors'] == 0
    return results


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    fixture = json.loads((root / '.review/internship-fixture.json').read_text())
    results = measure(fixture)
    (root / '.review/load-results.json').write_text(json.dumps({'created': time.strftime('%Y-%m-%dT%H:%M:%S'),
        'method': 'One independent account/session per worker; barrier start; three sequential journal GETs per worker; login excluded',
        'load': results}, indent=2), encoding='utf-8')
