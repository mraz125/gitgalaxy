"""Exercise activity history against raw responses and an isolated daily checkout."""
import json
import os
import unittest
from collections import defaultdict
from contextlib import redirect_stdout
from copy import deepcopy
from datetime import datetime
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts import update_dataset as ud


SEED = '2026-12-27T06:17:20+00:00'
FINISH = '2026-12-27T06:33:53+00:00'
NEXT = '2026-12-28T00:30:00+00:00'
PUSHED = '2026-12-23T03:00:00Z'


def raw(name='team/tool', ident=45, stars=840):
    owner, short = name.split('/')
    return {
        'id': ident, 'name': short, 'full_name': name, 'owner': {'login': owner},
        'html_url': 'https://github.com/' + name, 'stargazers_count': stars,
        'private': False, 'archived': False, 'fork': False, 'language': 'Python',
        'categories': ['LLM'], 'category_scores': {'LLM': 1}, 'topics': ['llm'],
        'license': {'spdx_id': 'NOASSERTION', 'name': 'other', 'url': 'not retained'},
        'forks_count': 9, 'open_issues_count': 4, 'pushed_at': PUSHED,
        'description': 'not retained in history', 'updated_at': SEED,
    }


def seed():
    return {
        'version': 1, 'generated_at': FINISH,
        'repos': {'team/tool': [45, 'NOASSERTION', 9, 4, PUSHED]},
        'history': [{'started_at': SEED, 'stars': {'45': 840}}],
    }


def inputs(start=SEED, finish=FINISH):
    repos = {'team/tool': raw()}
    graph = {'generated_at': finish, 'nodes': [{'id': 'team/tool', 'stars': 840}]}
    summary = {'collection_started_at': start, 'generated_at': finish, 'repo_count': 1}
    return repos, graph, summary


class BuildActivityTests(unittest.TestCase):
    def test_seed_keeps_only_public_graph_members_and_the_allowlisted_fields(self):
        repos, graph, summary = inputs()
        repos['other/extra'] = raw('other/extra', 123, 490)
        self.assertEqual(ud.build_activity(repos, graph, summary), seed())
        repos['team/tool'].update(license=None, pushed_at=None, forks_count=0, open_issues_count=0)
        result = ud.build_activity(repos, graph, summary)
        self.assertEqual(result['repos']['team/tool'], [45, None, 0, 0, None])

    def test_repeated_hits_use_first_response_but_one_name_cannot_refer_to_two_ids(self):
        repos, hits, identities = {}, defaultdict(int), {}
        ud.merge_repo(repos, hits, 'LLM', raw(), identities)
        ud.merge_repo(repos, hits, 'Agents', raw('team/renamed', 45, 865), identities)
        _, graph, summary = inputs()
        self.assertEqual(ud.build_activity(repos, graph, summary), seed())
        with self.assertRaises(ValueError):
            ud.merge_repo(repos, hits, 'RAG', raw('team/tool', 72, 1000), identities)

    def test_rename_and_reused_name_preserve_distinct_numeric_histories(self):
        repos, graph, summary = inputs(NEXT, NEXT)
        repos['new/name'] = raw('new/name', 45, 830)
        repos['team/tool']['id'] = 77
        graph['nodes'].append({'id': 'new/name', 'stars': 830})
        summary['repo_count'] = 2
        previous = seed()
        result = ud.build_activity(repos, graph, summary, previous)
        self.assertEqual(previous, seed())
        self.assertEqual(result['history'], [
            {'started_at': SEED, 'stars': {'45': 840}},
            {'started_at': NEXT, 'stars': {'77': 840, '45': 830}},
        ])

    def test_retention_uses_korean_start_dates_with_gaps_and_midnight_crossing(self):
        previous = seed()
        previous['history'][:0] = [
            {'started_at': '2026-12-26T14:59:59Z', 'stars': {'45': 820}},
        ]
        # Jan 26 KST starts 30 calendar days after Dec 27. Finish is Jan 27 KST.
        repos, graph, summary = inputs('2027-01-26T14:59:59Z', '2027-01-26T15:01:00Z')
        result = ud.build_activity(repos, graph, summary, previous)
        self.assertEqual([row['started_at'] for row in result['history']],
                         [SEED, '2027-01-26T14:59:59Z'])

    def test_invalid_or_missing_source_data_cannot_become_activity(self):
        for bad in ({'id': True}, {'id': 0}, {'id': 2 ** 53}, {'private': True},
                    {'stargazers_count': 839}, {'stargazers_count': 840.0},
                    {'full_name': 'other/name'}, {'open_issues_count': -1}, {'forks_count': True},
                    {'license': {'spdx_id': 'arbitrary words'}}, {'license': 'not a dict'},
                    {'pushed_at': '2026-12-25'}, {'pushed_at': '2027-01-01T00:00:00Z'}):
            repos, graph, summary = inputs()
            repos['team/tool'].update(bad)
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                ud.build_activity(repos, graph, summary)
        for field in ('id', 'stargazers_count', 'license', 'forks_count', 'open_issues_count', 'pushed_at'):
            repos, graph, summary = inputs()
            del repos['team/tool'][field]
            with self.subTest(missing=field), self.assertRaises(ValueError):
                ud.build_activity(repos, graph, summary)

    def test_missing_or_ambiguous_matches_are_rejected(self):
        for name, ident in [('team/tool', 45), ('Team/Tool', 46), ('else/other', 45)]:
            repos, graph, summary = inputs()
            graph['nodes'].append({'id': name, 'stars': 840})
            repos[name] = raw(name, ident)
            summary['repo_count'] = 2
            with self.subTest(name=name), self.assertRaises(ValueError):
                ud.build_activity(repos, graph, summary)
        _, graph, summary = inputs()
        with self.assertRaises(ValueError):
            ud.build_activity({}, graph, summary)

    def test_bad_collection_time_and_duplicate_or_reversed_days_fail_closed(self):
        for start, end in [('2026-12-28', NEXT), (NEXT, SEED), (SEED, NEXT),
                           ('2026-12-27T14:59:59Z', NEXT), ('2026-12-26T00:00:00Z', NEXT)]:
            with self.subTest(start=start), self.assertRaises(ValueError):
                ud.build_activity(*inputs(start, end), previous=seed())
        repos, graph, summary = inputs()
        summary['generated_at'] = NEXT
        with self.assertRaises(ValueError):
            ud.build_activity(repos, graph, summary)

    def test_incompatible_or_contaminated_previous_activity_is_rejected(self):
        for change in (
            lambda p: p.update(version=True), lambda p: p.update(history=[]),
            lambda p: p.update(generated_at='2026-12-29T00:00:00Z'),
            lambda p: p['repos'].update({'Team/Tool': [49, None, 0, 0, None]}),
            lambda p: p['repos']['team/tool'].append('unapproved'),
            lambda p: p['history'][0].update(extra='private'),
            lambda p: p['history'][0].update(stars={'46': 840}),
            lambda p: p['history'][0].update(stars={'45': False}),
            lambda p: p['history'].insert(0, {'started_at': '2026-12-26T00:00:00Z', 'stars': {'045': 1}}),
            lambda p: p['history'].append(deepcopy(p['history'][0])),
        ):
            previous = seed()
            change(previous)
            with self.subTest(change=change), self.assertRaises(ValueError):
                ud.build_activity(*inputs(NEXT, NEXT), previous=previous)


class DailyActivityTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.public = self.root / 'public' / 'data'
        self.public.mkdir(parents=True)
        self.activity = self.root / 'data' / 'activity.json'
        self.activity.parent.mkdir()
        self.write(self.activity, seed())
        self.write(self.public / 'repos.json', inputs()[1]['nodes'])
        self.write(self.public / 'graph.json', inputs()[1])
        self.write(self.public / 'summary.json', inputs()[2])
        self.enterContext(patch.object(ud, 'PUBLIC_DATA', self.public))
        self.enterContext(patch.object(ud, 'load_manual_includes', return_value=[]))
        self.enterContext(patch.object(ud, 'github_get_json', side_effect=AssertionError('unexpected request')))
        self.search = self.enterContext(patch.object(ud, 'fetch_search_results',
            return_value=({'team/tool': raw(stars=900)}, {'LLM': 1})))
        self.enterContext(redirect_stdout(StringIO()))

    @staticmethod
    def write(path, value):
        path.write_text(json.dumps(value), encoding='utf-8')

    def files(self):
        return {path: path.read_bytes() for path in self.root.rglob('*') if path.is_file()}

    def run_day(self, stamp=NEXT):
        ud.main(if_due=True, now=datetime.fromisoformat(stamp))

    def test_same_day_retry_does_not_change_any_of_the_four_files_or_search_again(self):
        self.run_day()
        expected = seed()
        expected['generated_at'] = NEXT
        expected['history'].append({'started_at': NEXT, 'stars': {'45': 900}})
        self.assertEqual(json.loads(self.activity.read_text()), expected)
        summary = json.loads((self.public / 'summary.json').read_text())
        self.assertEqual(summary['activity_version'], 1)
        self.assertEqual(summary['generated_at'], NEXT)
        for name in ('graph.json', 'repos.json'):
            data = json.loads((self.public / name).read_text())
            nodes = data if isinstance(data, list) else data['nodes']
            self.assertEqual(nodes[0]['stars'], 900)
        before = self.files()
        self.run_day()
        self.assertEqual(self.files(), before)
        self.assertEqual(self.search.call_count, 1)

    def test_unmarked_legacy_snapshot_allows_older_seed_without_inventing_a_missing_day(self):
        self.write(self.public / 'summary.json', inputs(NEXT, NEXT)[2])
        self.write(self.public / 'repos.json', [{'id': 'team/tool', 'stars': 890}])
        with patch.object(ud, 'ROOT', self.root):
            self.run_day('2026-12-29T00:00:00Z')
        self.assertEqual(json.loads(self.activity.read_text())['history'], [
            {'started_at': SEED, 'stars': {'45': 840}},
            {'started_at': '2026-12-29T00:00:00+00:00', 'stars': {'45': 900}},
        ])

    def test_missing_legacy_seed_blocks_same_day_check_in_the_project_checkout(self):
        self.activity.unlink()
        before = self.files()
        with patch.object(ud, 'ROOT', self.root), self.assertRaises(ValueError):
            self.run_day(FINISH)
        self.assertEqual(self.files(), before)
        self.search.assert_not_called()

    def test_missing_legacy_seed_blocks_replacing_the_checkout_snapshot(self):
        self.activity.unlink()
        before = self.files()
        with patch.object(ud, 'ROOT', self.root), self.assertRaises(ValueError):
            self.run_day()
        self.assertEqual(self.files(), before)

    def test_unseeded_isolated_output_keeps_three_file_behavior(self):
        self.activity.unlink()
        self.run_day()
        self.assertFalse(self.activity.exists())
        self.assertNotIn('activity_version', json.loads((self.public / 'summary.json').read_text()))
        self.write(self.activity, seed())
        self.search.return_value[0]['team/tool'].pop('forks_count')
        with patch.object(ud, 'PUBLIC_DATA', self.root / 'detached' / 'data'):
            self.run_day()
        self.assertEqual(json.loads(self.activity.read_text()), seed())
        self.assertEqual(len(list((self.root / 'detached' / 'data').iterdir())), 3)

    def test_marked_missing_or_stale_history_and_unmarked_equal_time_mismatch_block_writes(self):
        for version, when, activity in [
                (1, FINISH, None), (1, NEXT, seed()), (2, FINISH, seed()),
                (None, FINISH, seed()), (None, SEED, seed())]:
            summary = inputs(SEED, when)[2]
            if version is not None:
                summary['activity_version'] = version
            self.write(self.public / 'summary.json', summary)
            self.write(self.public / 'repos.json', [{'id': 'team/tool', 'stars': 839}])
            if activity is None:
                self.activity.unlink()
            else:
                self.write(self.activity, activity)
            before = self.files()
            with self.subTest(version=version, when=when), self.assertRaises(ValueError):
                self.run_day('2026-12-29T00:00:00Z')
            self.assertEqual(self.files(), before)

    def test_a_versioned_snapshot_cannot_silently_diverge_from_the_previous_graph(self):
        self.write(self.public / 'summary.json', {**inputs()[2], 'activity_version': 1})
        graph = inputs()[1]
        graph['nodes'][0]['stars'] = 810
        self.write(self.public / 'graph.json', graph)
        before = self.files()
        with self.assertRaises(ValueError):
            self.run_day()
        self.assertEqual(self.files(), before)

    def test_one_day_skip_still_checks_for_a_missing_versioned_activity_file(self):
        self.write(self.public / 'summary.json', {**inputs()[2], 'activity_version': 1})
        self.activity.unlink()
        before = self.files()
        with self.assertRaises(ValueError):
            self.run_day(FINISH)
        self.assertEqual(self.files(), before)
        self.search.assert_not_called()

    def test_duplicate_json_ids_do_not_get_silently_overwritten(self):
        self.activity.write_text(self.activity.read_text().replace('"45": 840', '"45": 1, "45": 840'))
        before = self.files()
        with self.assertRaises(ValueError):
            self.run_day()
        self.assertEqual(self.files(), before)

    def test_every_failed_replacement_restores_all_original_bytes(self):
        before = self.files()
        real_replace = os.replace
        for failed_path in before:
            def fail_once(src, dst):
                nonlocal failed
                if not failed and Path(dst) == failed_path:
                    failed = True
                    raise OSError('injected replacement failure')
                return real_replace(src, dst)
            failed = False
            with self.subTest(file=failed_path.name), patch.object(os, 'replace', fail_once):
                with self.assertRaisesRegex(OSError, 'injected replacement failure'):
                    self.run_day()
                self.assertEqual(self.files(), before)
