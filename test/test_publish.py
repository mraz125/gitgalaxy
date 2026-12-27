"""Exercise snapshot publication on a real temporary filesystem, without GitHub."""

import json
import os
import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts import update_dataset as ud


def snapshot(timestamp, description):
    nodes = [
        {
            "id": f"example/{name}",
            "name": name,
            "owner": "example",
            "html_url": f"https://github.com/example/{name}",
            "description": description,
            "stars": 1000,
            "language": "Python",
            "topics": ["llm"],
            "categories": ["LLM"],
            "primary_category": "LLM",
            "updated_at": timestamp,
            "homepage": None,
            "fork": False,
            "archived": False,
            "size": 12.5,
            "keywords": ["llm"],
            "category_scores": {"LLM": 1},
        }
        for name in ("alpha", "beta")
    ]
    graph = {
        "generated_at": timestamp,
        "min_stars": 500,
        "stats": {"repo_count": 2, "link_count": 1, "category_count": 1},
        "nodes": nodes,
        "links": [{"source": "example/alpha", "target": "example/beta", "weight": 4.9}],
    }
    summary = {
        "generated_at": timestamp,
        "repo_count": 2,
        "category_hits": {"LLM": 2},
        "primary_category_distribution": {"LLM": 2},
        "min_stars": 500,
        "manual_include_count": 0,
    }
    return {"graph.json": graph, "repos.json": nodes, "summary.json": summary}


class SaveSnapshotTests(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(TemporaryDirectory())
        self.data = Path(root) / "public" / "data"
        self.data.mkdir(parents=True)
        self.enterContext(patch.object(ud, "PUBLIC_DATA", self.data))
        previous = snapshot("2026-12-26T00:00:00+00:00", "기존 자료")
        self.original = {}
        for name, payload in previous.items():
            raw = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode()
            (self.data / name).write_bytes(raw)
            self.original[name] = raw
        self.expected = snapshot("2026-12-27T00:00:00+00:00", "오늘 자료")
        self.graph = deepcopy(self.expected["graph.json"])
        self.summary = deepcopy(self.expected["summary.json"])

    def assert_previous_snapshot(self):
        for name, raw in self.original.items():
            self.assertEqual((self.data / name).read_bytes(), raw, name)

    def test_all_three_public_files_contain_the_same_new_snapshot(self):
        ud.save_snapshot(self.graph, self.summary)
        for name, payload in self.expected.items():
            actual = json.loads((self.data / name).read_text(encoding="utf-8"))
            self.assertEqual(actual, payload, name)

    def test_dangling_link_cannot_replace_a_valid_snapshot(self):
        self.graph["links"][0]["target"] = "example/missing"
        with self.assertRaises(ValueError):
            ud.save_snapshot(self.graph, self.summary)
        self.assert_previous_snapshot()

    def test_summary_must_match_the_graph_timestamp_and_repository_count(self):
        for key, value in (("generated_at", "2026-12-26T00:00:00+00:00"), ("repo_count", 3)):
            with self.subTest(key=key):
                with self.assertRaises(ValueError):
                    ud.save_snapshot(self.graph, {**self.summary, key: value})
                self.assert_previous_snapshot()

    def test_matching_but_incorrect_counts_cannot_hide_a_missing_repository(self):
        self.graph["stats"]["repo_count"] = self.summary["repo_count"] = 3
        with self.assertRaises(ValueError):
            ud.save_snapshot(self.graph, self.summary)
        self.assert_previous_snapshot()

    def test_summary_serialization_error_preserves_all_previous_files(self):
        # A real JSON encoding failure in the last payload of the original writer.
        self.summary["category_hits"]["LLM"] = object()
        with self.assertRaises(TypeError):
            ud.save_snapshot(self.graph, self.summary)
        self.assert_previous_snapshot()

    def test_an_entire_field_or_every_link_cannot_disappear_silently(self):
        old = json.loads(self.original['summary.json'])
        old['primary_category_distribution'] = {'LLM': 1, 'RAG': 1}
        (self.data / 'summary.json').write_text(json.dumps(old))
        with self.assertRaises(ValueError):
            ud.save_snapshot(self.graph, self.summary)
        (self.data / 'summary.json').write_bytes(self.original['summary.json'])
        self.graph['stats']['link_count'] = 0
        self.graph['links'] = []
        with self.assertRaises(ValueError):
            ud.save_snapshot(self.graph, self.summary)
        self.assert_previous_snapshot()

    def test_last_replace_error_rolls_back_both_already_replaced_files(self):
        real_replace = os.replace
        destinations = {self.data / name for name in self.original}
        published = set()
        failed = False

        def fail_last_once(src, dst, *args, **kwargs):
            nonlocal failed
            target = Path(dst)
            if not failed and target in destinations - published and len(published) == 2:
                failed = True
                raise OSError("simulated last snapshot replacement failure")
            result = real_replace(src, dst, *args, **kwargs)
            if target in destinations:
                published.add(target)
            return result

        # Path.replace also delegates to os.replace. Let rollback use the real syscall.
        with patch.object(os, "replace", fail_last_once):
            with self.assertRaisesRegex(OSError, "simulated last snapshot replacement failure"):
                ud.save_snapshot(self.graph, self.summary)
        self.assert_previous_snapshot()


if __name__ == "__main__":
    unittest.main()
