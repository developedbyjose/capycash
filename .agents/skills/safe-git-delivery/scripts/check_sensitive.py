"""Read Git objects, scan without network verification, and print redacted JSON."""
import argparse
import base64
import contextlib
import importlib.metadata
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unicodedata
from urllib.parse import urlsplit

SCANNER_VERSION = '1.5.0'
MAX_BLOB_BYTES = 2 * 1024 * 1024
TOKEN_PATTERNS = [
    re.compile(r'sb_secret_[A-Za-z0-9_-]{12,}'),
    re.compile(r'sbp_[A-Za-z0-9]{20,}'),
    re.compile(r'GOCSPX-[A-Za-z0-9_-]{12,}'),
]


class CheckError(Exception):
    pass


def git(*args):
    result = subprocess.run(['git', *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            env={**os.environ, 'GIT_TERMINAL_PROMPT': '0', 'GIT_NO_REPLACE_OBJECTS': '1'})
    if result.returncode:
        raise CheckError('Git could not complete a required check; inspect repository state and access.')
    return result.stdout


def revision(ref):
    return git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').decode().strip()


def head():
    try:
        return revision('HEAD')
    except CheckError:
        if git('rev-parse', '--is-inside-work-tree').strip() == b'true':
            return None
        raise


def redacted(value):
    for pattern in TOKEN_PATTERNS:
        value = pattern.sub('[REDACTED]', value)
    return value


def raw_entries(output, commit=None):
    parts = output.split(b'\0')
    entries = []
    for index in range(0, len(parts) - 1, 2):
        metadata = parts[index].split()
        if len(metadata) != 5 or not metadata[0].startswith(b':'):
            raise CheckError('Git returned an unsupported diff format; coverage is incomplete.')
        if metadata[4] == b'D':
            continue
        mode, blob = metadata[1].decode(), metadata[3].decode()
        if set(blob) == {'0'} or metadata[4] == b'U':
            raise CheckError('Resolve unmerged or incomplete index entries before scanning.')
        entries.append({'path': os.fsdecode(parts[index + 1]), 'blob': blob, 'mode': mode,
                        **({'commit': commit} if commit else {})})
    return entries


def remote_heads(remote):
    names = git('remote').decode().splitlines()
    if remote not in names:
        raise CheckError('Choose an existing named Git remote.')
    fetch_urls = git('remote', 'get-url', '--all', remote).decode().splitlines()
    push_urls = git('remote', 'get-url', '--push', '--all', remote).decode().splitlines()
    if len(fetch_urls) != 1 or push_urls != fetch_urls:
        raise CheckError('A single identical fetch/push URL is required; verify the actual destination before scanning.')
    url = fetch_urls[0]
    parsed = urlsplit(url)
    if parsed.scheme in ('https', 'http') and (parsed.username or parsed.password or parsed.query or parsed.fragment):
        raise CheckError('Remove credentials or query parameters from the remote URL; use a credential helper.')
    result = {'_url_sha256': hashlib.sha256(url.encode()).hexdigest()}
    for line in git('ls-remote', '--heads', remote).decode().splitlines():
        oid, ref = line.split('\t', 1)
        result[ref] = oid
    return result


def push_scope(args, original_head):
    if not original_head:
        raise CheckError('Create and verify a commit before checking a push.')
    if git('rev-parse', '--is-shallow-repository').strip() == b'true':
        raise CheckError('Shallow history cannot establish outgoing coverage; fetch complete history first.')
    branch = args.branch or git('branch', '--show-current').decode().strip()
    if not branch:
        raise CheckError('Detached HEAD needs an explicit destination branch.')
    git('check-ref-format', '--branch', branch)
    refs = remote_heads(args.remote)
    destination = 'refs/heads/' + branch
    remote_tip = refs.get(destination)
    if remote_tip:
        base = revision('refs/remotes/' + args.remote + '/' + branch)
        if base != remote_tip:
            raise CheckError('Remote tracking is stale; fetch the selected remote and rerun the scan.')
        git('merge-base', '--is-ancestor', base, original_head)
    else:
        prefix = args.remote + '/'
        if not args.base or not args.base.startswith(prefix):
            raise CheckError('A new remote branch needs --base REMOTE/BRANCH with a verified remote-tracking tip.')
        base_branch = args.base[len(prefix):]
        base = revision('refs/remotes/' + args.base)
        if refs.get('refs/heads/' + base_branch) != base:
            raise CheckError('The new-branch baseline is missing or stale; fetch and choose its remote-tracking ref.')
        git('merge-base', base, original_head)
    commits = git('rev-list', '--reverse', '--topo-order', original_head, '--not', base).decode().splitlines()
    entries = []
    for commit in commits:
        entries.extend(raw_entries(git('diff-tree', '-r', '-m', '--root', '--raw', '-z',
                                       '--no-abbrev', '--no-commit-id', '--no-renames', '--ignore-submodules=none', commit), commit))
    scope = {'remote': args.remote, 'branch': branch, 'remote_tip': remote_tip,
             'base': base, 'commits': commits, 'remote_url_sha256': refs['_url_sha256']}
    return entries, scope, refs


def sensitive_path(path):
    parts = Path(path).parts
    name = Path(path).name.lower()
    examples = {'.env.example', '.env.sample', '.env.template'}
    return ((name.startswith('.env') and name not in examples)
            or name.endswith(('.pem', '.key', '.p12', '.pfx', '.sqlite', '.sqlite3', '.db', '.log'))
            or name.startswith(('id_rsa', 'id_ed25519'))
            or (name.startswith(('credentials', 'secrets')) and name.endswith('.json'))
            or any(part.lower() in {'backups', 'exports', 'logs'} for part in parts)
            or ('backup' in name and name.endswith('.json')))



def integrity_checksum(line):
    match = re.fullmatch(r'\s*"integrity":\s*"(sha256|sha384|sha512)-([A-Za-z0-9+/=]+)",?\s*', line)
    if not match:
        return False
    try:
        return len(base64.b64decode(match[2], validate=True)) == int(match[1][3:]) // 8
    except ValueError:
        return False


def exceptions_from(path):
    if not path:
        return []
    try:
        data = json.loads(Path(path).read_text())
        if not isinstance(data, list):
            raise ValueError()
        for item in data:
            if not all(isinstance(item.get(key), str) and item[key] for key in ('path', 'blob', 'rule', 'reason')):
                raise ValueError()
            if len(item['reason'].strip()) < 12 or not isinstance(item.get('line', 0), int):
                raise ValueError()
        return data
    except (OSError, ValueError, TypeError, AttributeError):
        raise CheckError('Reviewed exceptions must be a JSON list of exact path/blob/rule/line/reason records.')


def scan(entries, reviewed):
    try:
        if importlib.metadata.version('detect-secrets') != SCANNER_VERSION:
            raise CheckError('Install the pinned detect-secrets scanner from this skill requirements.txt.')
        from detect_secrets.core.scan import scan_file
        from detect_secrets.settings import default_settings
    except (ImportError, importlib.metadata.PackageNotFoundError):
        raise CheckError('The pinned secret scanner is unavailable; install this skill requirements.txt and retry.')
    findings, seen, used = [], set(), 0

    def add(entry, rule, line=0):
        nonlocal used
        record = {key: entry[key] for key in ('path', 'blob')}
        record.update(rule=rule, line=line)
        if any(all(item.get(key, 0 if key == 'line' else None) == record[key]
                   for key in ('path', 'blob', 'rule', 'line')) for item in reviewed):
            used += 1
            return
        if 'commit' in entry:
            record['commit'] = entry['commit']
        record['path'] = redacted(record['path'])
        findings.append(record)

    # Secure scratch files contain exact blobs; the worktree and symlink targets are never read.
    git_dir = os.fsdecode(git('rev-parse', '--absolute-git-dir').strip())
    with tempfile.TemporaryDirectory(prefix='safe-git-scan-', dir=git_dir) as scratch, default_settings() as settings:
        settings.disable_filters('detect_secrets.filters.allowlist.is_line_allowlisted',
                                 'detect_secrets.filters.heuristic.is_lock_file',
                                 'detect_secrets.filters.common.is_invalid_file')
        for entry in entries:
            identity = (entry['path'], entry['blob'], entry['mode'])
            if identity in seen:
                continue
            seen.add(identity)
            if sensitive_path(entry['path']):
                add(entry, 'sensitive-file')
            if entry['mode'] == '160000':
                add(entry, 'submodule-review')
                continue
            if entry['mode'] == '120000':
                add(entry, 'symlink-review')
            elif entry['mode'] not in ('100644', '100755'):
                raise CheckError('Unsupported Git file mode; coverage is incomplete.')
            if int(git('cat-file', '-s', entry['blob'])) > MAX_BLOB_BYTES:
                add(entry, 'oversize-review')
                continue
            content = git('cat-file', 'blob', entry['blob'])
            try:
                if b'\0' in content:
                    raise UnicodeError()
                text = content.decode('utf-8')
            except UnicodeError:
                add(entry, 'binary-review')
                continue
            if text.startswith('version https://git-lfs.github.com/spec/v1'):
                add(entry, 'external-content-review')
            if Path(entry['path']).suffix.lower() == '.csv':
                add(entry, 'data-file-review')
            data = None
            try:
                data = json.loads(text)
                if isinstance(data, dict) and {'bills', 'payments'} <= data.keys() and (data['bills'] or data['payments']):
                    add(entry, 'financial-data-review')
            except ValueError:
                pass
            for number, line in enumerate(text.splitlines(), 1):
                for pattern in TOKEN_PATTERNS:
                    if pattern.search(line):
                        add(entry, 'credential-pattern', number)
            snapshot_path = Path(scratch) / 'blob.txt'
            snapshot_path.write_bytes(content)
            snapshot_path.chmod(0o600)
            try:
                with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
                    detected = list(scan_file(str(snapshot_path)))
                lines = text.splitlines()
                for item in detected:
                    source = lines[item.line_number - 1] if 0 < item.line_number <= len(lines) else ''
                    if (Path(entry['path']).name in ('package-lock.json', 'npm-shrinkwrap.json')
                            and isinstance(data, dict) and data.get('lockfileVersion') in (1, 2, 3)
                            and integrity_checksum(source)
                            and item.type in ('Base64 High Entropy String', 'Hex High Entropy String')):
                        continue
                    add(entry, item.type, item.line_number)
            except Exception:
                raise CheckError('The secret scanner failed; coverage is incomplete.')
    unique = {json.dumps(item, sort_keys=True): item for item in findings}
    return list(unique.values()), len(seen), used


def branch_action(args):
    slug = unicodedata.normalize('NFKD', args.slug).encode('ascii', 'ignore').decode().lower()
    slug = re.sub(r'[^a-z0-9]+', '-', slug).strip('-')[:60].rstrip('-')
    if not slug:
        raise CheckError('Choose a descriptive branch slug containing letters or digits.')
    name = args.kind + '/' + slug
    git('check-ref-format', '--branch', name)
    existing = git('for-each-ref', '--format=%(refname)', 'refs/heads/' + name, 'refs/remotes/*/' + name).decode().splitlines()
    if args.create and existing:
        raise CheckError('The branch already exists; review whether it belongs to this task instead of renaming it.')
    if args.create:
        git('switch', '-c', name)
    return {'status': 'pass', 'branch': name, 'created': args.create}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    branch = commands.add_parser('branch', help='Name a feature/fix branch; create only with --create.')
    branch.add_argument('--kind', choices=['feat', 'fix'], required=True)
    branch.add_argument('--slug', required=True)
    branch.add_argument('--create', action='store_true')
    check = commands.add_parser('scan', help='Scan exact staged blobs or verified outgoing commit history.')
    check.add_argument('--mode', choices=['staged', 'push'], required=True)
    check.add_argument('--remote', default='origin')
    check.add_argument('--branch')
    check.add_argument('--base', help='Verified REMOTE/BRANCH baseline for a new destination branch.')
    check.add_argument('--reviewed-exceptions', type=Path)
    args = parser.parse_args()
    try:
        os.chdir(os.fsdecode(git('rev-parse', '--show-toplevel').strip()))
        grafts = Path(os.fsdecode(git('rev-parse', '--git-path', 'info/grafts').strip()))
        if os.environ.get('GIT_GRAFT_FILE') or grafts.exists():
            raise CheckError('Legacy grafts make history coverage unreliable; remove that override and retry.')
        if args.command == 'branch':
            report = branch_action(args)
        else:
            original_head = head()
            tree = git('write-tree').decode().strip()
            scope, refs = {}, None
            if args.mode == 'staged':
                entries = raw_entries(git('diff', '--cached', '--raw', '-z', '--no-abbrev', '--no-renames', '--ignore-submodules=none'))
            else:
                entries, scope, refs = push_scope(args, original_head)
            findings, blobs, used = scan(entries, exceptions_from(args.reviewed_exceptions))
            if head() != original_head or git('write-tree').decode().strip() != tree:
                raise CheckError('HEAD or staged contents changed during the scan; rerun it.')
            if refs is not None and remote_heads(args.remote) != refs:
                raise CheckError('Remote references changed during the scan; fetch and rerun it.')
            report = {'status': 'blocked' if findings else 'pass', 'mode': args.mode,
                      'head': original_head, 'tree': tree, **scope, 'blobs_checked': blobs,
                      'findings': findings, 'reviewed_exceptions_used': used, 'privacy_review_required': True}
        print(json.dumps(report, ensure_ascii=True))
        return 1 if report['status'] == 'blocked' else 0
    except CheckError as error:
        print(json.dumps({'status': 'error', 'error': str(error)}))
        return 2
    except Exception:
        print(json.dumps({'status': 'error', 'error': 'Checks could not finish; no safety verdict was produced.'}))
        return 2


if __name__ == '__main__':
    sys.exit(main())
