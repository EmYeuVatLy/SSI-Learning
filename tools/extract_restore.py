"""Unicode-safe local extraction into this repository's isolated review area only."""
import argparse
import tarfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--archive', type=Path, required=True)
parser.add_argument('--destination', type=Path, required=True)
args = parser.parse_args()
allowed = (Path(__file__).resolve().parents[1] / '.review').resolve()
destination = args.destination.resolve()
if destination == allowed or not destination.is_relative_to(allowed):
    raise SystemExit('Refusing archive extraction outside the isolated review directory.')
with tarfile.open(args.archive, 'r:gz') as archive:
    archive.extractall(destination, filter='data')
print('PASS: local archive extracted with Unicode path support and traversal protection.')
