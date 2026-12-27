"""Offline checks for reviewed exceptions to GitGalaxy's star threshold."""

import json
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import urlsplit

from scripts import update_dataset as ud


def repository(full_name, repo_id, stars=499, **flags):
    owner, name = full_name.split('/')
    return {
        'id': repo_id, 'full_name': full_name, 'name': name, 'owner': {'login': owner},
        'html_url': f'https://github.com/{full_name}', 'stargazers_count': stars,
        'private': False, 'archived': False, 'fork': False,
        'topics': ['llm'], 'language': 'Python', **flags,
    }


def reviewed(full_name):
    return {
        'full_name': full_name, 'categories': ['LLM', 'Agents'],
        'reason': 'review-note-marker',
    }


class ManualIncludeTests(unittest.TestCase):
    def setUp(self):
        self.manual = []
        self.responses = {}
        self.enterContext(patch.object(ud, 'TOKEN', None))
        self.enterContext(patch.object(ud.time, 'sleep'))
        self.enterContext(patch.object(ud, 'load_manual_includes', return_value=self.manual))
        self.enterContext(patch.object(ud, 'urlopen', side_effect=self.respond))

    def respond(self, request, timeout):
        path = urlsplit(request.full_url).path
        if path not in self.responses:
            self.fail(f'Unexpected fetch of {path}')
        result = self.responses[path]
        if isinstance(result, int):
            raise HTTPError(request.full_url, result, 'upstream-message-marker', {}, None)
        return BytesIO(json.dumps(result).encode())

    def assert_skips(self, rejected):
        for name, response in rejected.items():
            self.manual.append(reviewed(name))
            self.responses[f'/repos/{name}'] = response
        self.manual.append(reviewed('demo/accepted'))
        self.responses['/repos/demo/accepted'] = repository('demo/accepted', 10)
        repos = {'demo/search': repository('demo/search', 20, stars=700)}
        output = StringIO()
        with redirect_stderr(output), redirect_stdout(output):
            skipped = ud.merge_manual_includes(repos)

        self.assertEqual(set(repos), {'demo/search', 'demo/accepted'})
        self.assertIs(type(skipped), int)
        self.assertEqual(skipped, len(rejected))
        log = output.getvalue().lower()
        for marker in ('http://', 'https://', 'hidden-owner', 'hidden-repo',
                       'review-note-marker', 'upstream-message-marker'):
            self.assertNotIn(marker, log)
        warnings = [
            line for line in log.splitlines()
            if any(word in line for word in ('warn', 'skip', '경고', '건너', '제외'))
        ]
        self.assertEqual(len(warnings), len(rejected))

    def test_missing_manual_entry_does_not_abort_later_lookups(self):
        for status in (404, 410):
            with self.subTest(status=status):
                self.manual.clear()
                self.assert_skips({'hidden-owner/hidden-repo': status})

    def test_private_archived_and_forked_entries_each_count_once(self):
        self.assert_skips({
            'hidden-owner/hidden-repo1': repository('hidden-owner/hidden-repo1', 1, private=True),
            'hidden-owner/hidden-repo2': repository('hidden-owner/hidden-repo2', 2, archived=True),
            'hidden-owner/hidden-repo3': repository('hidden-owner/hidden-repo3', 3, fork=True),
            'hidden-owner/hidden-repo4': repository(
                'hidden-owner/hidden-repo4', 4, archived=True, fork=True,
            ),
        })

    def test_missing_eligibility_flag_is_a_malformed_response(self):
        self.manual.append(reviewed('demo/incomplete'))
        for flag in ('private', 'archived', 'fork'):
            with self.subTest(flag=flag):
                payload = repository('demo/incomplete', 11)
                del payload[flag]
                self.responses['/repos/demo/incomplete'] = payload
                repos = {}
                with self.assertRaises(ValueError):
                    ud.merge_manual_includes(repos)
                self.assertEqual(repos, {})

    def test_other_manual_http_errors_still_fail_the_update(self):
        self.manual.append(reviewed('demo/blocked'))
        for status in (401, 403, 422, 429, 500, 503):
            with self.subTest(status=status):
                self.responses['/repos/demo/blocked'] = status
                with self.assertRaises(HTTPError) as caught:
                    ud.merge_manual_includes({})
                self.assertEqual(caught.exception.code, status)

    def test_search_404_is_never_a_manual_skip(self):
        self.responses['/search/repositories'] = 404
        with self.assertRaises(HTTPError) as caught:
            ud.fetch_query('topic:llm', 500, 999)
        self.assertEqual(caught.exception.code, 404)

    def test_successful_search_still_returns_its_results(self):
        self.responses['/search/repositories'] = {
            'total_count': 1, 'incomplete_results': False,
            'items': [repository('demo/search', 20, stars=500)],
        }
        results = ud.fetch_query('topic:llm', 500, 999)
        self.assertEqual([item['full_name'] for item in results], ['demo/search'])

    def test_reviewed_search_hit_keeps_prior_scores_without_duplicate_or_refetch(self):
        item = repository('demo/existing', 21, stars=750)
        item.update(categories=['LLM', 'RAG'], category_scores={'LLM': 2, 'RAG': 1})
        repos = {'demo/existing': item}
        self.manual.append(reviewed('demo/existing'))
        ud.merge_manual_includes(repos)
        self.assertEqual(list(repos), ['demo/existing'])
        merged = repos['demo/existing']
        self.assertCountEqual(merged['categories'], ['LLM', 'RAG', 'Agents'])
        self.assertEqual(merged['category_scores'], {'LLM': 5, 'RAG': 1, 'Agents': 3})
        self.assertEqual(merged['manual_reason'], 'review-note-marker')

    def test_eligible_manual_entry_counts_as_zero_skips(self):
        self.manual.append(reviewed('demo/accepted'))
        self.responses['/repos/demo/accepted'] = repository('demo/accepted', 10)
        repos = {}
        skipped = ud.merge_manual_includes(repos)
        self.assertEqual(list(repos), ['demo/accepted'])
        self.assertIs(type(skipped), int)
        self.assertEqual(skipped, 0)

    def export_snapshot(self, search):
        with TemporaryDirectory() as directory:
            output = Path(directory)
            with (patch.object(ud, 'PUBLIC_DATA', output),
                  patch.object(ud, 'MIN_STARS', 500),
                  patch.object(ud, 'fetch_search_results', return_value=(search, {})),
                  redirect_stdout(StringIO())):
                ud.main()
            nodes = json.loads((output / 'repos.json').read_text(encoding='utf-8'))
            summary = json.loads((output / 'summary.json').read_text(encoding='utf-8'))
        return nodes, summary

    def test_only_reviewed_repositories_can_cross_the_star_threshold(self):
        self.manual.append(reviewed('demo/reviewed'))
        self.responses['/repos/demo/reviewed'] = repository('demo/reviewed', 30)
        nodes, _ = self.export_snapshot({
            'demo/ordinary': repository('demo/ordinary', 31, stars=499),
            'demo/boundary': repository('demo/boundary', 32, stars=500),
        })
        self.assertCountEqual(
            [(node['id'], node['stars']) for node in nodes],
            [('demo/boundary', 500), ('demo/reviewed', 499)],
        )
        reviewed_node = next(node for node in nodes if node['id'] == 'demo/reviewed')
        self.assertEqual(reviewed_node['category_scores'], {'LLM': 3, 'Agents': 3})

    def test_missing_empty_and_whitespace_reasons_cannot_exempt_499_stars(self):
        missing = reviewed('demo/missing')
        del missing['reason']
        self.manual.extend([
            missing,
            dict(reviewed('demo/empty'), reason=''),
            dict(reviewed('demo/blank'), reason=' \t\n '),
            reviewed('demo/reviewed'),
        ])
        for repo_id, entry in enumerate(self.manual, 40):
            name = entry['full_name']
            self.responses[f'/repos/{name}'] = repository(name, repo_id)

        nodes, summary = self.export_snapshot({})
        self.assertEqual([node['id'] for node in nodes], ['demo/reviewed'])
        self.assertEqual(summary['manual_include_count'], 1)

    def test_case_variants_boost_the_same_search_hit_only_once(self):
        hit = repository('Demo/Existing', 51, stars=750)
        hit.update(categories=['LLM'], category_scores={'LLM': 2})
        for name in ('Demo/Existing', 'demo/existing', 'DEMO/EXISTING'):
            self.manual.append(reviewed(name))
            self.responses[f'/repos/{name}'] = repository('Demo/Existing', 51, stars=750)

        nodes, summary = self.export_snapshot({'Demo/Existing': hit})
        self.assertEqual([node['id'] for node in nodes], ['Demo/Existing'])
        self.assertEqual(nodes[0]['category_scores'], {'LLM': 5, 'Agents': 3})
        self.assertEqual(summary['manual_include_count'], 1)

    def test_aliases_of_one_github_id_receive_one_boost_even_across_a_rename(self):
        for first_name in ('demo/current', 'demo/previous'):
            with self.subTest(first_response=first_name):
                self.manual[:] = [reviewed('demo/previous'), reviewed('demo/current'),
                                  reviewed('demo/distinct')]
                self.responses['/repos/demo/previous'] = repository(first_name, 61)
                self.responses['/repos/demo/current'] = repository('demo/current', 61)
                self.responses['/repos/demo/distinct'] = repository('demo/distinct', 62)

                nodes, summary = self.export_snapshot({})
                self.assertEqual(len(nodes), 2)
                ids = {node['id'] for node in nodes}
                self.assertIn('demo/distinct', ids)
                self.assertEqual(len(ids & {'demo/current', 'demo/previous'}), 1)
                for node in nodes:
                    self.assertEqual(node['category_scores'], {'LLM': 3, 'Agents': 3})
                self.assertEqual(summary['manual_include_count'], 2)
