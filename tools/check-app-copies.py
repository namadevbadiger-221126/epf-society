#!/usr/bin/env python3
"""Check that the two copies of the portal code are still in step.

SOCIETY-APP/  = the personal portal (Apps Script project "Renewed").
SOCIETY-LIVE/ = the Society edition (Apps Script project of accounts@).

Most files must be the same in both. Some parts are different on purpose
(the Society app's own look, and the features where the owner chose the
Society app's version). Those are listed in tools/app-copies-allowed.json
with the reason.

The check compares the two folders piece by piece:
  * each named JavaScript function (in .js and .html files),
  * each Help box topic (HelpAssistantUI.html),
  * the rest of a file ("(top of file)").
Line endings, trailing spaces, blank lines and the Society edition's font and
ink colour swaps (Poppins/Inter -> DM Sans, #141012 -> #3d3b43) are ignored.

Each difference is one of:
  allowed  - listed under "allowed" (different on purpose)
  known    - listed under "knownDrift" (found earlier, not yet fixed)
  DRIFT    - new: one copy was changed and the other was not

It also checks the size of each project: Apps Script refuses to save one of
about 10 MB ("The project is too large to save"). Seen 23-12-2026: 9.9 MB was
accepted, 10.4 MB was refused. What counts is the size after tools/pack-app.js,
which both update scripts run just before clasp push.

Usage (from the repository root):
  python3 tools/check-app-copies.py            # summary; exit 1 on new drift
                                               # or a project too large
  python3 tools/check-app-copies.py --all      # also list allowed differences
  python3 tools/check-app-copies.py --show Main.js doGet
                                               # show the lines that differ
"""
import difflib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'SOCIETY-APP')
LIVE = os.path.join(ROOT, 'SOCIETY-LIVE')
ALLOWED_FILE = os.path.join(ROOT, 'tools', 'app-copies-allowed.json')

SIZE_WARN_MB = 8.0   # time to make room
SIZE_MAX_MB = 9.5    # do not commit: the next push may be refused

CODE_EXT = ('.js', '.html', '.json')
TOP = '(top of file)'
FUNCTION_LINE = re.compile(r'^\s{0,4}(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(')
HELP_TOPIC_LINE = re.compile(r"^\s*\{\s*who:\s*'[^']*',.*?\bq:\s*'((?:[^'\\]|\\.)*)'")
THEME_SWAPS = [
    ('Poppins', '"DM Sans"'),
    ('Inter,', '"DM Sans",'),
    ('#141012', '#3d3b43'),
]


def read_text(path):
    with open(path, encoding='utf-8', errors='replace') as handle:
        return handle.read().replace('\r\n', '\n')


def check_sizes():
    """Print the size of what clasp sends for each app; True when one is too large."""
    too_large = False
    packer = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack-app.js')
    for folder in (APP, LIVE):
        files = [(os.path.getsize(os.path.join(folder, n)), n)
                 for n in os.listdir(folder) if n.endswith(CODE_EXT)]
        full = size = sum(s for s, _ in files) / 1048576.0
        name = os.path.basename(folder)
        try:
            run = subprocess.run(['node', packer, folder, '--size'], capture_output=True, text=True)
        except OSError:
            print('Size of %-13s node is not here, so the size after packing is not known' % name)
        else:
            found = re.search(r'-> ([0-9.]+) MB', run.stdout)
            if run.returncode or not found:
                print('Size of %-13s CANNOT BE PACKED, fix it: %s' % (name, run.stderr.strip()))
                too_large = True
            else:
                size = float(found.group(1))
        note = 'ok'
        if size > SIZE_WARN_MB:
            note = 'TOO LARGE' if size > SIZE_MAX_MB else 'getting large, make room'
            note += '; largest: ' + ', '.join(
                '%s %.2f MB' % (n, s / 1048576.0) for s, n in sorted(files, reverse=True)[:5])
        too_large = too_large or size > SIZE_MAX_MB
        print('Size of %-13s %.2f MB as sent (%.2f MB in GitHub) of about 10 MB - %s' % (name, size, full, note))
    return too_large


def normalise(text):
    for old, new in THEME_SWAPS:
        text = text.replace(old, new)
    text = text.replace('""DM Sans""', '"DM Sans"')
    return text


def pieces(path):
    """Split a file into named pieces: functions, help topics, top of file."""
    out = {TOP: []}
    current = TOP
    for line in normalise(read_text(path)).split('\n'):
        name = None
        match = FUNCTION_LINE.match(line)
        if match:
            name = match.group(1)
        else:
            match = HELP_TOPIC_LINE.match(line)
            if match:
                name = 'help topic: ' + match.group(1)
        if name:
            base, n = name, 2
            while name in out:
                name = '%s #%d' % (base, n)
                n += 1
            current = name
            out[current] = []
        line = line.rstrip()
        if line.strip():
            out[current].append(line)
    return out


def code_files(folder):
    return sorted(f for f in os.listdir(folder)
                  if os.path.isfile(os.path.join(folder, f)) and f.endswith(CODE_EXT))


def load_rules():
    with open(ALLOWED_FILE, encoding='utf-8') as handle:
        return json.load(handle)


def rule_for(section, file_name, piece):
    """Reason text if this file/piece is listed in the section, else None."""
    entry = section.get(file_name)
    if entry is None:
        return None
    if isinstance(entry, str):          # whole file
        return entry
    return entry.get(piece) or entry.get('*')


def compare():
    rules = load_rules()
    allowed, known = rules.get('allowed', {}), rules.get('knownDrift', {})
    results = []   # (kind, file, piece, what, reason)

    def add(file_name, piece, what):
        reason = rule_for(allowed, file_name, piece)
        if reason:
            results.append(('allowed', file_name, piece, what, reason))
            return
        reason = rule_for(known, file_name, piece)
        if reason:
            results.append(('known', file_name, piece, what, reason))
            return
        results.append(('DRIFT', file_name, piece, what, ''))

    app_files, live_files = set(code_files(APP)), set(code_files(LIVE))
    for name in sorted(app_files - live_files):
        add(name, TOP, 'file only in SOCIETY-APP')
    for name in sorted(live_files - app_files):
        add(name, TOP, 'file only in SOCIETY-LIVE')
    for name in sorted(app_files & live_files):
        a, b = pieces(os.path.join(APP, name)), pieces(os.path.join(LIVE, name))
        for piece in a:
            if piece not in b:
                add(name, piece, 'only in SOCIETY-APP')
            elif a[piece] != b[piece]:
                changed = sum(1 for l in difflib.ndiff(a[piece], b[piece]) if l[:1] in '+-')
                add(name, piece, 'differs (%d lines)' % changed)
        for piece in b:
            if piece not in a:
                add(name, piece, 'only in SOCIETY-LIVE')

    # Entries in the rules that no longer match anything (already fixed).
    seen = {(f, p) for _, f, p, _, _ in results}
    stale = []
    for section_name in ('allowed', 'knownDrift'):
        for file_name, entry in rules.get(section_name, {}).items():
            if isinstance(entry, dict):
                for piece in entry:
                    if piece != '*' and (file_name, piece) not in seen:
                        stale.append((section_name, file_name, piece))
            elif not any(f == file_name for f, _ in seen):
                stale.append((section_name, file_name, '(whole file)'))
    return results, stale


def show(file_name, piece):
    a_path, b_path = os.path.join(APP, file_name), os.path.join(LIVE, file_name)
    a = pieces(a_path) if os.path.exists(a_path) else {}
    b = pieces(b_path) if os.path.exists(b_path) else {}
    diff = difflib.unified_diff(a.get(piece, []), b.get(piece, []),
                                'SOCIETY-APP/%s: %s' % (file_name, piece),
                                'SOCIETY-LIVE/%s: %s' % (file_name, piece), lineterm='', n=1)
    print('\n'.join(diff) or 'No difference.')


def main(argv):
    if len(argv) >= 3 and argv[0] == '--show':
        show(argv[1], ' '.join(argv[2:]))
        return 0
    show_all = '--all' in argv
    results, stale = compare()
    counts = {k: sum(1 for r in results if r[0] == k) for k in ('DRIFT', 'known', 'allowed')}
    shared = set(code_files(APP)) & set(code_files(LIVE))
    differing = {r[1] for r in results if r[1] in shared}
    print('Shared code files: %d, exactly in step: %d' % (len(shared), len(shared - differing)))
    print('Differences: %d new drift, %d known drift (to fix), %d different on purpose\n'
          % (counts['DRIFT'], counts['known'], counts['allowed']))
    for kind, title in (('DRIFT', 'NEW DRIFT - one copy changed, the other not'),
                        ('known', 'Known drift, not yet fixed'),
                        ('allowed', 'Different on purpose')):
        rows = [r for r in results if r[0] == kind]
        if not rows or (kind == 'allowed' and not show_all):
            continue
        print(title + ':')
        for _, file_name, piece, what, reason in rows:
            print('  %-28s %-45s %s' % (file_name, piece[:45], what))
            if reason and kind == 'known':
                print('      -> ' + reason)
        print()
    if stale:
        print('Listed in tools/app-copies-allowed.json but now the same in both (remove the entry):')
        for section_name, file_name, piece in stale:
            print('  [%s] %s: %s' % (section_name, file_name, piece))
        print()
    if counts['DRIFT']:
        print('Make the same change in the other copy, or, if the difference is on purpose,')
        print('add it to tools/app-copies-allowed.json with the reason.')
        print('See the lines: python3 tools/check-app-copies.py --show <file> <piece>')
    too_large = check_sizes()
    return 1 if counts['DRIFT'] or too_large else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
