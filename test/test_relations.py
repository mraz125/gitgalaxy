"""Offline regression cases for the public GitGalaxy relation graph."""

import unittest
from copy import deepcopy
from unittest.mock import patch

from scripts import update_dataset as ud


def node(repo_id, categories=(), topics=(), keywords=(), language=None):
    return {
        'id': repo_id, 'categories': list(categories), 'topics': list(topics),
        'keywords': list(keywords), 'language': language,
    }


def edge(source, target, weight):
    return {'source': source, 'target': target, 'weight': weight}


class RelationTests(unittest.TestCase):
    @patch.object(ud, 'MAX_NEIGHBORS', 1)
    def test_caps_shared_features_and_preserves_input(self):
        features = (['z', 'a', 'b'], ['t4', 't3', 't2', 't1'],
                    ['k6', 'k5', 'k4', 'k3', 'k2', 'k1'], 'Python')
        nodes = [node('b', *features), node('a', *features)]
        original = deepcopy(nodes)
        graph = ud.build_graph(nodes)
        # Two categories, three topics, five keywords and one language.
        self.assertEqual(graph['links'], [edge('a', 'b', 11.6)])
        self.assertEqual(nodes, original)
        self.assertEqual(graph['nodes'], original)

    @patch.object(ud, 'MAX_NEIGHBORS', 1)
    def test_nearest_attainable_scores_on_either_side_of_3_5(self):
        # No combination of the capped feature counts yields exactly 3.5.
        low = [node(i, topics=['x', 'y'], keywords=['p', 'q']) for i in ('a', 'b')]
        high = [node(i, ['one'], keywords=['p'], language='Go') for i in ('a', 'b')]
        self.assertEqual(ud.build_graph(low)['links'], [])  # 3.4, both languages absent
        self.assertEqual(ud.build_graph(high)['links'], [edge('a', 'b', 3.6)])

    @patch.object(ud, 'MAX_NEIGHBORS', 1)
    def test_union_keeps_one_sided_choice_and_deduplicates_mutual_choice(self):
        nodes = [
            node('c', ['one', 'two'], ['y']),
            node('b', ['one', 'two'], ['x'], language='Go'),
            node('a', ['one', 'two'], ['x', 'y'], language='Go'),
        ]
        # a and b choose each other. c chooses a over the 5.0 link to b.
        graph = ud.build_graph(nodes)
        self.assertEqual(graph['links'], [edge('a', 'b', 7.0), edge('a', 'c', 6.3)])
        self.assertEqual(graph['stats']['link_count'], 2)

    @patch.object(ud, 'MAX_NEIGHBORS', 2)
    def test_equal_scores_use_case_sensitive_ids_without_self_links(self):
        nodes = [node(i, ['one', 'two']) for i in ('c', 'b', 'a', 'Z')]
        expected = [
            edge('Z', 'a', 5.0), edge('Z', 'b', 5.0), edge('Z', 'c', 5.0),
            edge('a', 'b', 5.0), edge('a', 'c', 5.0),
        ]
        for order in (nodes, nodes[::-1]):
            self.assertEqual(ud.build_graph(order)['links'], expected)

    @patch.object(ud, 'MAX_NEIGHBORS', 1)
    def test_binary_roundoff_does_not_break_a_decimal_score_tie(self):
        # a-b is 2.5 + 1.3 and a-c is 2 * 1.3 + 3 * 0.4. Both are 3.8.
        # b and c prefer each other, so only a decides which tied link survives.
        nodes = [
            node('a', ['one'], ['x', 'y'], ['p', 'q', 'r']),
            node('c', ['two', 'three'], ['x', 'y'], ['p', 'q', 'r']),
            node('b', ['one', 'two', 'three'], ['x']),
        ]
        expected = [edge('a', 'b', 3.8), edge('b', 'c', 6.3)]
        for order in (nodes, nodes[::-1]):
            self.assertEqual(ud.build_graph(order)['links'], expected)
