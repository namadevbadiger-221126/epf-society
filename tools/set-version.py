#!/usr/bin/env python3
"""Set the app version shown at the foot of every page, in both apps.

  python3 tools/set-version.py          next small version (2.0.0 -> 2.0.1)
  python3 tools/set-version.py minor    new feature        (2.0.1 -> 2.1.0)
  python3 tools/set-version.py 3.0.0    this number

The date and time are now, India time. The code stamp of the Guided restart
card (EPF_CODE_STAMP_) gets the same time.
"""
import pathlib, re, sys
from datetime import datetime, timedelta, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
APPS = ['SOCIETY-APP', 'SOCIETY-LIVE']
NUMBER = re.compile(r"APP_VERSION = '(\d+)\.(\d+)\.(\d+)'")


def replace(path, pattern, text):
    old = path.read_bytes().decode('utf-8')
    new, n = re.subn(pattern, lambda _: text, old)
    if n != 1:
        sys.exit(f'{path}: expected one {pattern}, found {n}')
    path.write_bytes(new.encode('utf-8'))


now = datetime.now(timezone(timedelta(hours=5, minutes=30)))
a, b, c = map(int, NUMBER.search((ROOT / APPS[0] / 'AppVersionUI.html').read_text('utf-8')).groups())
step = sys.argv[1] if len(sys.argv) > 1 else 'patch'
if step == 'patch':
    version = f'{a}.{b}.{c + 1}'
elif step == 'minor':
    version = f'{a}.{b + 1}.0'
elif re.fullmatch(r'\d+\.\d+\.\d+', step):
    version = step
else:
    sys.exit(__doc__)
for app in APPS:
    page = ROOT / app / 'AppVersionUI.html'
    replace(page, NUMBER.pattern, f"APP_VERSION = '{version}'")
    replace(page, r"APP_UPDATED = '[^']*'", f"APP_UPDATED = '{now:%Y-%m-%d %H:%M}'")
    replace(ROOT / app / 'PnbReset.js', r"EPF_CODE_STAMP_ = '[^']*'", f"EPF_CODE_STAMP_ = '{now:%d-%m-%Y %H:%M}'")
print(f'Version {version}, {now:%d-%m-%Y %H:%M} India time, both apps')
