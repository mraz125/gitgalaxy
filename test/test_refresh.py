"""Daily refresh eligibility and safeguards for a candidate GitGalaxy graph."""

import unittest
from datetime import datetime
from itertools import combinations

from scripts import update_dataset as ud


class RefreshDueTests(unittest.TestCase):
    def test_never_refresh_before_nine_kst_even_without_a_snapshot(self):
        for now in ("2027-01-01T00:00:00+09:00", "2026-12-31T23:59:59+00:00"):
            for generated_at in (None, "2026-12-29T00:00:00+00:00"):
                with self.subTest(now=now, generated_at=generated_at):
                    self.assertIs(ud.refresh_due(generated_at, datetime.fromisoformat(now)), False)

    def test_first_refresh_and_delayed_runs_are_due_from_nine_kst(self):
        # 14:59:59 UTC was 23:59:59 on the preceding Korean calendar day.
        for now in ("2027-01-01T00:00:00+00:00", "2027-01-01T23:59:59+09:00"):
            for generated_at in (None, "2026-12-31T14:59:59+00:00"):
                with self.subTest(now=now, generated_at=generated_at):
                    self.assertIs(ud.refresh_due(generated_at, datetime.fromisoformat(now)), True)

    def test_same_korean_day_and_future_snapshots_block_a_second_refresh(self):
        now = datetime.fromisoformat("2027-01-01T14:59:59+00:00")
        for generated_at in (
            "2026-12-31T15:00:00+00:00",  # Jan 1, midnight KST
            "2027-01-01T00:00:00Z",       # Jan 1, 09:00 KST
            "2027-01-01T15:00:00+00:00",  # Jan 2, midnight KST
            "2027-01-02T00:00:00+00:00",
        ):
            with self.subTest(generated_at=generated_at):
                self.assertIs(ud.refresh_due(generated_at, now), False)


def candidate_graph(count=4):
    """Build synthetic public data without calling the collector or its graph builder."""
    nodes = [
        {
            "id": f"example/repo-{i}",
            "name": f"repo-{i}",
            "owner": "example",
            "html_url": f"https://github.com/example/repo-{i}",
            "description": "LLM",
            "stars": 1000,
            "language": "Python",
            "topics": ["llm"],
            "categories": ["LLM"],
            "primary_category": "LLM",
            "updated_at": "2026-12-30T12:00:00Z",
            "homepage": None,
            "fork": False,
            "archived": False,
            "size": 12.5,
            "keywords": ["llm"],
            "category_scores": {"LLM": 1},
        }
        for i in range(count)
    ]
    links = [
        {"source": left["id"], "target": right["id"], "weight": 4.9}
        for left, right in combinations(nodes, 2)
    ]
    return {
        "generated_at": "2027-01-01T00:00:00+00:00",
        "min_stars": 500,
        "stats": {
            "repo_count": len(nodes),
            "link_count": len(links),
            "category_count": 1 if nodes else 0,
        },
        "nodes": nodes,
        "links": links,
    }


class ValidateSnapshotTests(unittest.TestCase):
    def test_accepts_initial_snapshot_and_at_least_eighty_percent(self):
        ud.validate_snapshot(candidate_graph())
        for previous_count in (3, 4, 5):
            with self.subTest(previous_count=previous_count):
                ud.validate_snapshot(candidate_graph(), previous_count=previous_count)

    def test_rejects_empty_first_snapshot(self):
        with self.assertRaises(ValueError):
            ud.validate_snapshot(candidate_graph(0))

    def test_rejects_below_eighty_percent_without_rounding_down(self):
        # Rounding 3.2 down to 3 or truncating 4.8 to 4 admits incomplete data.
        for count, previous_count in ((3, 4), (4, 6)):
            with self.subTest(count=count, previous_count=previous_count):
                with self.assertRaises(ValueError):
                    ud.validate_snapshot(candidate_graph(count), previous_count=previous_count)

    def test_rejects_duplicate_ids_even_when_all_links_still_resolve(self):
        graph = candidate_graph()
        graph["nodes"].append(graph["nodes"][0].copy())
        graph["stats"]["repo_count"] = 5
        with self.assertRaises(ValueError):
            ud.validate_snapshot(graph)

    def test_rejects_dangling_link_endpoints(self):
        for endpoint in ("source", "target"):
            with self.subTest(endpoint=endpoint):
                graph = candidate_graph()
                graph["links"][0][endpoint] = "example/missing"
                with self.assertRaises(ValueError):
                    ud.validate_snapshot(graph)

    def test_rejects_self_links(self):
        graph = candidate_graph()
        link = graph["links"][0]
        link["target"] = link["source"]
        with self.assertRaises(ValueError):
            ud.validate_snapshot(graph)

    def test_rejects_archived_repositories_and_forks_independently(self):
        for flag in ("archived", "fork"):
            with self.subTest(flag=flag):
                graph = candidate_graph()
                graph["nodes"][-1][flag] = True
                with self.assertRaises(ValueError):
                    ud.validate_snapshot(graph)


if __name__ == "__main__":
    unittest.main()
