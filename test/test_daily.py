"""Verify the same entry point used by the scheduled and manual Actions runs."""
import json
import unittest
from collections import defaultdict
from contextlib import redirect_stdout
from datetime import datetime
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts import update_dataset as ud


class DailyUpdateTests(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(TemporaryDirectory())
        self.folder = Path(root)
        self.enterContext(patch.object(ud, 'PUBLIC_DATA', self.folder))
        self.summary = self.folder / 'summary.json'
        self.summary.write_text(json.dumps({'generated_at': '2026-12-27T00:02:00Z', 'repo_count': 1}))
        self.enterContext(redirect_stdout(StringIO()))
        self.enterContext(patch.object(ud, 'load_manual_includes', return_value=[]))
        self.search = self.enterContext(patch.object(ud, 'fetch_search_results'))
        item = {
            'name': 'one', 'owner': {'login': 'test'}, 'full_name': 'test/one',
            'private': False, 'fork': False, 'archived': False,
            'html_url': 'https://github.com/test/one', 'stargazers_count': 2500,
            'topics': ['llm'], 'language': 'Python',
        }
        self.search.return_value = ({'test/one': item}, {'LLM': 1})

    def run_at(self, stamp):
        now = datetime.fromisoformat(stamp)
        ud.main(if_due=True, now=now)

    def test_scheduled_run_and_manual_rerun_make_one_search(self):
        self.run_at('2026-12-28T08:59:59+09:00')
        self.search.assert_not_called()
        self.run_at('2026-12-28T09:00:00+09:00')
        self.search.assert_called_once()
        files = {p: p.read_bytes() for p in self.folder.iterdir()}
        self.assertEqual(set(p.name for p in files), {'summary.json', 'repos.json', 'graph.json'})
        self.run_at('2026-12-28T17:08:00+09:00')
        self.search.assert_called_once()
        self.assertEqual(files, {p: p.read_bytes() for p in self.folder.iterdir()})

    def test_visible_failure_does_not_advance_the_date(self):
        original = self.summary.read_bytes()
        self.search.side_effect = TimeoutError('unavailable')
        with self.assertRaises(TimeoutError):
            self.run_at('2026-12-28T11:02:00+09:00')
        self.assertEqual(self.summary.read_bytes(), original)
        self.search.side_effect = None
        self.run_at('2026-12-28T12:00:00+09:00')
        self.assertEqual(self.search.call_count, 2)
        recovered = self.summary.read_bytes()
        self.assertNotEqual(recovered, original)
        self.run_at('2026-12-28T23:59:59+09:00')
        self.assertEqual(self.search.call_count, 2)
        self.assertEqual(self.summary.read_bytes(), recovered)

    def test_finishing_after_midnight_does_not_consume_the_next_days_update(self):
        self.summary.write_text(json.dumps({
            'collection_started_at': '2026-12-27T23:58:00+09:00',
            'generated_at': '2026-12-28T00:07:00+09:00',
            'repo_count': 1,
        }))
        self.run_at('2026-12-28T08:59:00+09:00')
        self.search.assert_not_called()
        self.run_at('2026-12-28T09:00:00+09:00')
        self.search.assert_called_once()
        original = json.loads(self.summary.read_text())
        self.assertIn('collection_started_at', original)

    def test_search_excludes_private_forked_and_archived_results(self):
        items, hits = {}, defaultdict(int)
        item = dict(self.search.return_value[0]['test/one'])
        for flags in ({'private': True}, {'visibility': 'internal'}, {'archived': True}, {'fork': True}):
            ud.merge_repo(items, hits, 'LLM', {**item, **flags})
        self.assertFalse(items)
        self.assertFalse(hits)
        ud.merge_repo(items, hits, 'LLM', item)
        self.assertEqual(set(items), {'test/one'})
        self.assertEqual(hits['LLM'], 1)
