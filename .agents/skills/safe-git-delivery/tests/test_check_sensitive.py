"""Real Git repositories and the pinned scanner; every credential is synthetic."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'check_sensitive.py'


class GitDeliveryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.repo = self.root / 'repo'
        self.repo.mkdir()
        self.git('init', '-q', '-b', 'main')
        self.git('config', 'user.name', 'Synthetic Test')
        self.git('config', 'user.email', 'test@example.invalid')
        self.put('README.md', 'Synthetic repository\n')
        self.git('add', 'README.md')
        self.git('commit', '-qm', 'Initial')
        self.remote = self.root / 'remote.git'
        subprocess.run(['git', 'init', '-q', '--bare', str(self.remote)], check=True)
        self.git('remote', 'add', 'origin', str(self.remote))
        self.git('push', '-q', 'origin', 'main')
        self.git('switch', '-qc', 'feat/test')

    def git(self, *args):
        result = subprocess.run(['git', *args], cwd=self.repo, capture_output=True, check=True)
        return result.stdout.decode().strip()

    def put(self, name, value):
        path = self.repo / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(value)

    def gate(self, *args, isolated=False):
        command = [sys.executable, *(['-I', '-S'] if isolated else []), str(SCRIPT), *args]
        return subprocess.run(command, cwd=self.repo, capture_output=True, text=True)

    def report(self, result, code):
        self.assertEqual(result.returncode, code, result.stderr)
        self.assertTrue(result.stdout.strip(), 'Gate must return a structured report')
        return json.loads(result.stdout)

    def scan(self, *args):
        return self.gate('scan', '--mode', 'staged', *args)

    @staticmethod
    def secret():
        return 'sb_' + 'secret_' + ''.join(chr(c) for c in range(65, 91)) + '0123456789'

    def test_scans_index_even_after_working_file_is_cleaned(self):
        self.put('config.ts', 'const token = "' + self.secret() + '"\n')
        self.git('add', 'config.ts')
        self.put('config.ts', 'const token = process.env.TOKEN\n')
        result = self.scan()
        report = self.report(result, 1)
        self.assertEqual(report['findings'][0]['path'], 'config.ts')
        self.assertNotIn(self.secret(), result.stdout + result.stderr)

    def test_ignored_but_tracked_environment_file_is_blocked(self):
        self.put('.gitignore', '.env\n')
        self.put('.env', 'TOKEN=placeholder\n')
        self.git('add', '.gitignore')
        self.git('add', '-f', '.env')
        report = self.report(self.scan(), 1)
        self.assertTrue(any(f['rule'] == 'sensitive-file' for f in report['findings']))

    def test_example_placeholders_and_synthetic_code_pass(self):
        self.put('.env.example', 'API_TOKEN=your-token-here\n')
        self.put('test.ts', 'const user = "demo@example.invalid"\nconst amount = 100\n')
        self.git('add', '.env.example', 'test.ts')
        report = self.report(self.scan(), 0)
        self.assertEqual(report['findings'], [])
        self.assertTrue(report['privacy_review_required'])
        self.assertEqual(report['tree'], self.git('write-tree'))

    def test_example_file_with_actual_token_is_blocked(self):
        self.put('.env.example', 'API_TOKEN=' + self.secret() + '\n')
        self.git('add', '.env.example')
        self.report(self.scan(), 1)

    def test_findings_are_bound_to_blob_and_exact_review_exception(self):
        self.put('customers.csv', 'name,balance\nSynthetic,100\n')
        self.git('add', 'customers.csv')
        finding = self.report(self.scan(), 1)['findings'][0]
        exceptions = self.root / 'review.json'
        exceptions.write_text(json.dumps([{**finding, 'reason': 'Reviewed synthetic CSV fixture; no real customer records'}]))
        self.report(self.scan('--reviewed-exceptions', str(exceptions)), 0)
        self.put('customers.csv', 'name,balance\nDifferent,200\n')
        self.git('add', 'customers.csv')
        self.report(self.scan('--reviewed-exceptions', str(exceptions)), 1)

    def test_binary_symlink_and_financial_backup_require_review(self):
        (self.repo / 'image.png').write_bytes(b'\x89PNG\0synthetic')
        (self.repo / 'link').symlink_to('/outside/private')
        self.put('data.json', json.dumps({'version': 1, 'bills': [{'name': 'Synthetic', 'amount': 1}], 'payments': []}))
        self.git('add', 'image.png', 'link', 'data.json')
        rules = {f['rule'] for f in self.report(self.scan(), 1)['findings']}
        self.assertTrue({'binary-review', 'symlink-review', 'financial-data-review'} <= rules)

    def test_missing_scanner_fails_closed_without_claiming_safe(self):
        self.put('safe.ts', 'export const value = 1\n')
        self.git('add', 'safe.ts')
        result = self.gate('scan', '--mode', 'staged', isolated=True)
        report = self.report(result, 2)
        self.assertEqual(report['status'], 'error')
        self.assertIn('scanner', report['error'].lower())

    def test_deleted_secret_is_still_detected_in_outgoing_history(self):
        self.put('config.ts', 'const value = "' + self.secret() + '"\n')
        self.git('add', 'config.ts')
        self.git('commit', '-qm', 'Synthetic secret introduced')
        self.put('config.ts', 'const value = process.env.VALUE\n')
        self.git('add', 'config.ts')
        self.git('commit', '-qm', 'Removed from final tree')
        result = self.gate('scan', '--mode', 'push', '--remote', 'origin', '--base', 'origin/main')
        report = self.report(result, 1)
        self.assertTrue(any(f.get('commit') for f in report['findings']))
        self.assertNotIn(self.secret(), result.stdout + result.stderr)

    def test_clean_new_branch_requires_verified_base(self):
        self.put('feature.ts', 'export const feature = true\n')
        self.git('add', 'feature.ts')
        self.git('commit', '-qm', 'Feature')
        self.report(self.gate('scan', '--mode', 'push', '--remote', 'origin'), 2)
        report = self.report(self.gate('scan', '--mode', 'push', '--remote', 'origin', '--base', 'origin/main'), 0)
        self.assertEqual(len(report['commits']), 1)
        self.assertEqual(report['branch'], 'feat/test')

    def test_existing_push_checks_remote_tip_and_rejects_stale_tracking_ref(self):
        self.git('push', '-q', '-u', 'origin', 'feat/test')
        self.put('fix.ts', 'export const fix = true\n')
        self.git('add', 'fix.ts')
        self.git('commit', '-qm', 'Fix')
        self.report(self.gate('scan', '--mode', 'push', '--remote', 'origin'), 0)
        self.git('update-ref', 'refs/remotes/origin/feat/test', 'HEAD')
        self.report(self.gate('scan', '--mode', 'push', '--remote', 'origin'), 2)

    def test_shallow_history_and_lfs_content_are_not_cleared(self):
        self.put('asset', 'version https://git-lfs.github.com/spec/v1\noid sha256:' + 'a' * 64 + '\nsize 100\n')
        self.git('add', 'asset')
        self.assertTrue(any(f['rule'] == 'external-content-review' for f in self.report(self.scan(), 1)['findings']))
        self.git('commit', '-qm', 'LFS pointer')
        (self.repo / '.git' / 'shallow').write_text(self.git('rev-parse', 'HEAD') + '\n')
        self.report(self.gate('scan', '--mode', 'push', '--remote', 'origin', '--base', 'origin/main'), 2)

    def test_branch_name_uses_intent_and_checks_collisions(self):
        result = self.report(self.gate('branch', '--kind', 'feat', '--slug', 'Safe Git Delivery', '--create'), 0)
        self.assertEqual(result['branch'], 'feat/safe-git-delivery')
        self.assertEqual(self.git('branch', '--show-current'), 'feat/safe-git-delivery')
        result = self.report(self.gate('branch', '--kind', 'fix', '--slug', 'Duplicate Payment'), 0)
        self.assertEqual(result['branch'], 'fix/duplicate-payment')
        self.report(self.gate('branch', '--kind', 'feat', '--slug', 'safe git delivery', '--create'), 2)

    def test_unusual_filenames_are_scanned_without_shell_execution(self):
        path = 'odd name\n$(touch SHOULD_NOT_EXIST).ts'
        self.put(path, 'const token = "' + self.secret() + '"\n')
        self.git('add', '--', path)
        report = self.report(self.scan(), 1)
        self.assertEqual(report['findings'][0]['path'], path)
        self.assertFalse((self.repo / 'SHOULD_NOT_EXIST').exists())

    def test_established_scanner_detects_private_keys_and_passwords(self):
        import secrets
        password = secrets.token_urlsafe(24)
        self.put('config.py', 'password = "' + password + '"\n')
        self.put('key.txt', '-----BEGIN ' + 'PRIVATE KEY-----\nsynthetic-not-a-real-key\n')
        self.git('add', 'config.py', 'key.txt')
        result = self.scan()
        report = self.report(result, 1)
        self.assertTrue(any(f['rule'] == 'Secret Keyword' for f in report['findings']))
        self.assertTrue(any(f['rule'] == 'Private Key' for f in report['findings']))
        self.assertNotIn(password, result.stdout + result.stderr)

    def test_submodules_do_not_silently_escape_content_review(self):
        self.git('update-index', '--add', '--cacheinfo', '160000', self.git('rev-parse', 'HEAD'), 'vendor')
        report = self.report(self.scan(), 1)
        self.assertTrue(any(f['rule'] == 'submodule-review' for f in report['findings']))

    def test_merge_side_history_is_included(self):
        self.git('switch', '-qc', 'side')
        self.put('config.ts', 'const token = "' + self.secret() + '"\n')
        self.git('add', 'config.ts'); self.git('commit', '-qm', 'Synthetic secret on side')
        self.put('config.ts', 'export const safe = true\n')
        self.git('add', 'config.ts'); self.git('commit', '-qm', 'Removed on side')
        self.git('switch', '-q', 'feat/test')
        self.put('feature.ts', 'export const feature = true\n')
        self.git('add', 'feature.ts'); self.git('commit', '-qm', 'Feature')
        self.git('merge', '--no-ff', '-qm', 'Merge side', 'side')
        report = self.report(self.gate('scan', '--mode', 'push', '--remote', 'origin', '--base', 'origin/main'), 1)
        self.assertEqual(len(report['commits']), 4)
        self.assertTrue(any(f['path'] == 'config.ts' for f in report['findings']))

    def test_replace_refs_cannot_hide_original_outgoing_secret(self):
        self.put('config.ts', 'const token = "' + self.secret() + '"\n')
        self.git('add', 'config.ts'); self.git('commit', '-qm', 'Original synthetic secret')
        original = self.git('rev-parse', 'HEAD')
        self.put('config.ts', 'export const safe = true\n')
        self.git('add', 'config.ts'); self.git('commit', '-qm', 'Clean latest tree')
        replacement = self.git('commit-tree', 'HEAD^{tree}', '-p', 'origin/main', '-m', 'Local replacement')
        self.git('replace', original, replacement)
        result = self.gate('scan', '--mode', 'push', '--base', 'origin/main')
        report = self.report(result, 1)
        self.assertTrue(any(f.get('commit') == original for f in report['findings']))
        self.assertNotIn(self.secret(), result.stdout + result.stderr)

    def test_different_pushurl_cannot_reuse_fetch_remote_baseline(self):
        destination = self.root / 'other-destination.git'
        subprocess.run(['git', 'init', '-q', '--bare', str(destination)], check=True)
        self.git('config', 'remote.origin.pushurl', str(destination))
        self.put('feature.ts', 'export const feature = true\n')
        self.git('add', 'feature.ts'); self.git('commit', '-qm', 'Clean change')
        report = self.report(self.gate('scan', '--mode', 'push', '--base', 'origin/main'), 2)
        self.assertEqual(report['status'], 'error')

    def test_multiple_pushurls_require_explicit_destination_review(self):
        self.git('config', '--add', 'remote.origin.pushurl', str(self.remote))
        self.git('config', '--add', 'remote.origin.pushurl', str(self.remote))
        report = self.report(self.gate('scan', '--mode', 'push', '--base', 'origin/main'), 2)
        self.assertEqual(report['status'], 'error')

    def test_submodule_ignore_configuration_cannot_hide_staged_gitlink(self):
        self.git('update-index', '--add', '--cacheinfo', '160000', self.git('rev-parse', 'HEAD'), 'vendor')
        self.git('config', 'diff.ignoreSubmodules', 'all')
        report = self.report(self.scan(), 1)
        self.assertTrue(any(f['rule'] == 'submodule-review' for f in report['findings']))

    def test_nested_invocation_cannot_hide_other_paths_with_relative_diff(self):
        self.put('outside.ts', 'const token = "' + self.secret() + '"\n')
        self.git('add', 'outside.ts')
        nested = self.repo / 'nested'; nested.mkdir()
        self.git('config', 'diff.relative', 'true')
        result = subprocess.run([sys.executable, str(SCRIPT), 'scan', '--mode', 'staged'], cwd=nested, capture_output=True, text=True)
        report = self.report(result, 1)
        self.assertTrue(any(f['path'] == 'outside.ts' for f in report['findings']))

    def test_checksum_exception_is_limited_to_real_lockfile_digest_fields(self):
        import base64
        checksum = 'sha512-' + base64.b64encode(bytes(range(64))).decode()
        line = '  "integrity": "' + checksum + '",\n'
        self.put('config.json', line)
        self.git('add', 'config.json')
        report = self.report(self.scan(), 1)
        self.assertTrue(any('Entropy' in f['rule'] for f in report['findings']))
        self.git('rm', '--cached', '-q', 'config.json')
        self.put('package-lock.json', json.dumps({'lockfileVersion': 3, 'packages': {'node_modules/synthetic': {'integrity': checksum}}}, indent=2) + '\n')
        self.git('add', 'package-lock.json')
        self.report(self.scan(), 0)


if __name__ == '__main__':
    unittest.main()
