"""Offline regression cases for GitGalaxy's GitHub requests and search pages."""

import io
import json
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from scripts import update_dataset as ud


URL = 'https://api.github.com/repos/example/project'


def response(payload):
    return io.BytesIO(json.dumps(payload).encode('utf-8'))


def search_item(number):
    return {
        'id': number,
        'name': f'project-{number}',
        'html_url': f'https://github.com/example/project-{number}',
        'full_name': f'example/project-{number}',
        'stargazers_count': 750,
        'private': False,
        'fork': False,
        'archived': False,
    }


def search_page(items, total, *, incomplete=False):
    return response({'total_count': total, 'incomplete_results': incomplete, 'items': items})


class GitHubRequestsTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(ud, 'TOKEN', None))
        self.enterContext(patch.object(ud, 'MAX_PAGES_PER_QUERY', 2))
        self.enterContext(patch.object(ud, 'REQUEST_DELAY', 1.3))
        self.enterContext(patch.object(ud, '_last_search_at', None, create=True))
        self.urlopen = self.enterContext(patch.object(ud, 'urlopen'))
        self.sleep = self.enterContext(patch.object(ud.time, 'sleep'))

    def test_bad_gateway_recovers(self):
        self.urlopen.side_effect = [
            HTTPError(URL, 502, 'Bad Gateway', {}, None),
            response({'full_name': 'example/project'}),
        ]
        self.assertEqual(ud.github_get_json(URL), {'full_name': 'example/project'})
        self.assertEqual(self.urlopen.call_count, 2)
        self.sleep.assert_called_once()

    def test_timeout_recovers(self):
        self.urlopen.side_effect = [TimeoutError('timed out'), response({'id': 45})]
        self.assertEqual(ud.github_get_json(URL), {'id': 45})
        self.assertEqual(self.urlopen.call_count, 2)
        self.sleep.assert_called_once()

    def test_persistent_server_failure_stops_and_propagates(self):
        self.urlopen.side_effect = [
            HTTPError(URL, 503, 'Service Unavailable', {}, None) for _ in range(4)
        ]
        with self.assertRaises(HTTPError) as caught:
            ud.github_get_json(URL)
        self.assertEqual(caught.exception.code, 503)
        self.assertEqual(self.urlopen.call_count, 4)
        self.assertEqual(self.sleep.call_count, 3)

    def test_not_found_propagates_without_retry(self):
        self.urlopen.side_effect = [HTTPError(URL, 404, 'Not Found', {}, None)]
        with self.assertRaises(HTTPError) as caught:
            ud.github_get_json(URL)
        self.assertEqual(caught.exception.code, 404)
        self.urlopen.assert_called_once()
        self.sleep.assert_not_called()

    def test_permission_denied_without_rate_limit_propagates_immediately(self):
        headers = {'X-RateLimit-Remaining': '18', 'X-RateLimit-Reset': '1090'}
        self.enterContext(patch.object(ud.time, 'time', return_value=1000))
        body = io.BytesIO(b'{"message":"Resource not accessible by integration"}')
        self.urlopen.side_effect = [HTTPError(URL, 403, 'Forbidden', headers, body)]
        with self.assertRaises(HTTPError) as caught:
            ud.github_get_json(URL)
        self.assertEqual(caught.exception.code, 403)
        self.urlopen.assert_called_once()
        self.sleep.assert_not_called()

    def test_exhausted_rate_limit_waits_for_reset_even_with_shorter_retry_after(self):
        self.enterContext(patch.object(ud.time, 'time', return_value=1000))
        headers = {'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '1090', 'Retry-After': '3'}
        self.urlopen.side_effect = [
            HTTPError(URL, 403, 'Forbidden', headers, None),
            response({'id': 47}),
        ]
        self.assertEqual(ud.github_get_json(URL), {'id': 47})
        self.assertEqual(self.urlopen.call_count, 2)
        self.sleep.assert_called_once()
        self.assertGreaterEqual(self.sleep.call_args.args[0], 90)

    def test_rate_limit_honors_retry_after_longer_than_default_wait(self):
        self.urlopen.side_effect = [
            HTTPError(URL, 429, 'Too Many Requests', {'Retry-After': '83'}, None),
            response({'id': 46}),
        ]
        self.assertEqual(ud.github_get_json(URL), {'id': 46})
        self.assertEqual(self.urlopen.call_count, 2)
        self.sleep.assert_called_once()
        self.assertGreaterEqual(self.sleep.call_args.args[0], 83)

    def test_wait_longer_than_the_entire_job_fails_without_an_early_retry(self):
        self.urlopen.side_effect = [HTTPError(URL, 429, 'Limited', {'Retry-After': '3600'}, None)]
        with self.assertRaises(TimeoutError):
            ud.github_get_json(URL)
        self.sleep.assert_not_called()
        self.urlopen.assert_called_once()

    def requested_pages(self):
        pages = []
        for request in self.urlopen.call_args_list:
            url = urlsplit(request.args[0].full_url)
            self.assertEqual(url.path, '/search/repositories')
            params = parse_qs(url.query)
            self.assertEqual(params['per_page'], ['100'])
            self.assertEqual(params['sort'], ['stars'])
            self.assertEqual(params['order'], ['desc'])
            pages.append(int(params['page'][0]))
        return pages

    def test_search_scope_is_public_on_every_page(self):
        first = [search_item(i) for i in range(1, 101)]
        self.urlopen.side_effect = [search_page(first, 101), search_page([search_item(101)], 101)]
        ud.fetch_query('topic:llm', 500, 999)
        self.assertEqual(self.requested_pages(), [1, 2])
        for request in self.urlopen.call_args_list:
            params = parse_qs(urlsplit(request.args[0].full_url).query)
            self.assertEqual(params['q'], ['topic:llm stars:500..999 archived:false fork:false is:public'])

    def test_complete_empty_search_is_valid(self):
        self.urlopen.side_effect = [search_page([], 0)]
        self.assertEqual(ud.fetch_query('topic:llm', 500, 999), [])
        self.assertEqual(self.requested_pages(), [1])

    def test_consecutive_searches_respect_the_rate_limit_before_the_next_request(self):
        now = 100.0
        starts = []

        def advance(seconds):
            nonlocal now
            now += seconds

        def send(request, timeout):
            starts.append(now)
            return search_page([], 0)

        self.enterContext(patch.object(ud.time, 'monotonic', side_effect=lambda: now))
        self.sleep.side_effect = advance
        self.urlopen.side_effect = send
        cases = [(None, 1.3, 6.1), ('test-only', 1.3, 2.1), ('test-only', 8.0, 8.0)]
        for token, delay, minimum in cases:
            with self.subTest(authenticated=bool(token), delay=delay):
                ud.TOKEN = token
                ud.REQUEST_DELAY = delay
                ud._last_search_at = None
                starts.clear()
                before_first = now
                ud.fetch_query('topic:llm', 500, 999)
                ud.fetch_query('topic:rag', 500, 999)
                self.assertEqual(len(starts), 2)
                self.assertEqual(starts[0], before_first)
                self.assertGreaterEqual(starts[1] - starts[0] + 1e-8, minimum)

    def test_two_pages_are_combined_in_order(self):
        first = [search_item(i) for i in range(1, 101)]
        self.urlopen.side_effect = [search_page(first, 101), search_page([search_item(101)], 101)]
        self.assertEqual(ud.fetch_query('topic:llm', 500, 999), first + [search_item(101)])
        self.assertEqual(self.requested_pages(), [1, 2])

    def test_inconsistent_pages_abort_after_one_full_query_retry(self):
        first = [search_item(i) for i in range(1, 101)]
        second = [search_item(i) for i in range(101, 201)]
        repeated_id = [*second[:-1], {**second[-1], 'id': 199}]
        cases = [
            ('same ID twice on page two', repeated_id, 200),
            ('single non-boundary overlap', second[:40] + [first[3]] + second[41:], 200),
            ('99 items overlap', first[1:] + second[:1], 200),
            ('total dropped to 101', second[:1], 101),
        ]
        for kind, last, total in cases:
            with self.subTest(inconsistency=kind):
                self.urlopen.reset_mock()
                self.urlopen.side_effect = [
                    search_page(first, 200), search_page(last, total),
                    search_page(first, 200), search_page(last, total),
                ]
                with self.assertRaises(RuntimeError):
                    ud.fetch_query('topic:llm', 500, 999)
                self.assertEqual(self.requested_pages(), [1, 2, 1, 2])

    def test_single_overlap_returns_ordered_unique_items_only_after_full_retry(self):
        self.urlopen.side_effect = [
            search_page([search_item(i) for i in range(301, 401)], 200),
            search_page([search_item(i) for i in range(400, 500)], 200),
            search_page([search_item(i) for i in range(1, 101)], 200),
            search_page([search_item(i) for i in range(100, 200)], 200),
        ]
        result = ud.fetch_query('topic:llm', 500, 999)
        self.assertEqual(self.requested_pages(), [1, 2, 1, 2])
        self.assertEqual(result, [search_item(i) for i in range(1, 200)])

    def test_empty_or_duplicate_last_page_aborts_after_one_full_query_retry(self):
        first = [search_item(i) for i in range(1, 101)]
        for kind, last, total in [('empty', [], 0), ('duplicate', [search_item(100)], 101)]:
            with self.subTest(last_page=kind):
                self.urlopen.reset_mock()
                self.urlopen.side_effect = [
                    search_page(first, 101), search_page(last, total),
                    search_page(first, 101), search_page(last, total),
                ]
                with self.assertRaises(RuntimeError):
                    ud.fetch_query('topic:llm', 500, 999)
                self.assertEqual(self.requested_pages(), [1, 2, 1, 2])

    def test_recovered_query_discards_all_items_from_the_inconsistent_attempt(self):
        first = [search_item(i) for i in range(1, 101)]
        recovered = [search_item(i) for i in range(201, 302)]
        for kind, last, total in [('empty', [], 0), ('duplicate', [search_item(100)], 101)]:
            with self.subTest(last_page=kind):
                self.urlopen.reset_mock()
                self.urlopen.side_effect = [
                    search_page(first, 101), search_page(last, total),
                    search_page(recovered[:100], 101), search_page(recovered[100:], 101),
                ]
                self.assertEqual(ud.fetch_query('topic:llm', 500, 999), recovered)
                self.assertEqual(self.requested_pages(), [1, 2, 1, 2])

    def test_malformed_search_item_exhausts_only_the_affected_page_budget(self):
        first = [search_item(i) for i in range(1, 101)]
        for missing in ['all', 'id', 'name', 'html_url', 'full_name', 'private', 'fork', 'archived', 'stargazers_count']:
            with self.subTest(missing=missing):
                malformed = {} if missing == 'all' else {
                    key: value for key, value in search_item(101).items() if key != missing
                }
                self.urlopen.reset_mock()
                self.urlopen.side_effect = [search_page(first, 101)] + [
                    search_page([malformed], 101) for _ in range(4)
                ]
                with self.assertRaises(RuntimeError):
                    ud.fetch_query('topic:llm', 500, 999)
                self.assertEqual(self.requested_pages(), [1, 2, 2, 2, 2])

    def test_star_count_must_be_a_nonnegative_integer(self):
        for value in (-1, None, '750', 750.0, True, False):
            with self.subTest(stars=value):
                self.urlopen.reset_mock()
                item = {**search_item(1), 'stargazers_count': value}
                self.urlopen.side_effect = [search_page([item], 1) for _ in range(4)]
                with self.assertRaises(RuntimeError):
                    ud.fetch_query('topic:llm', 0, 999)
                self.assertEqual(self.requested_pages(), [1, 1, 1, 1])

    def test_zero_stars_is_a_valid_search_item(self):
        item = {**search_item(1), 'stargazers_count': 0}
        self.urlopen.side_effect = [search_page([item], 1)]
        self.assertEqual(ud.fetch_query('topic:llm', 0, 999), [item])
        self.assertEqual(self.requested_pages(), [1])

    def test_incomplete_first_page_is_replaced_not_appended(self):
        self.urlopen.side_effect = [
            search_page([search_item(998), search_item(999)], 2, incomplete=True),
            search_page([search_item(1), search_item(2)], 2),
        ]
        self.assertEqual(ud.fetch_query('topic:llm', 500, 999), [search_item(1), search_item(2)])
        self.assertEqual(self.requested_pages(), [1, 1])

    def test_incomplete_empty_search_is_not_a_valid_empty_result(self):
        self.urlopen.side_effect = [search_page([], 0, incomplete=True) for _ in range(4)]
        with self.assertRaises(RuntimeError):
            ud.fetch_query('topic:llm', 500, 999)
        pages = self.requested_pages()
        self.assertEqual(pages, [1, 1, 1, 1])

    def test_persistently_incomplete_second_page_aborts_the_query(self):
        first = [search_item(i) for i in range(1, 101)]
        self.urlopen.side_effect = [search_page(first, 101)] + [
            search_page([search_item(101)], 101, incomplete=True) for _ in range(4)
        ]
        with self.assertRaises(RuntimeError):
            ud.fetch_query('topic:llm', 500, 999)
        pages = self.requested_pages()
        self.assertEqual(pages, [1, 2, 2, 2, 2])


if __name__ == '__main__':
    unittest.main()
