"""Disambiguate real query terms without losing valid AI projects."""
import unittest
from unittest.mock import patch

from scripts import update_dataset as ud


def item(name, description, topics=()):
    return dict(full_name='org/' + name, name=name, description=description,
                topics=list(topics), private=False, fork=False, archived=False)


class FieldTests(unittest.TestCase):
    def test_keywords_are_not_fragments_of_unrelated_words(self):
        for text, field in [('storage and messaging', 'RAG'), ('weak-supervision', 'Multimodal'),
                            ('exploration environment', 'Fine-tuning'), ('coverage', 'RAG')]:
            with self.subTest(text=text):
                self.assertNotIn(field, ud.infer_categories(item('tool', text)))

    def test_meaningful_terms_keep_topics_hyphens_and_plurals(self):
        fields = ud.infer_categories(item('p', 'QLoRA for LLMs, using retrieval-augmented generation',
                                          ['computer-vision', 'ai-agents']))
        self.assertEqual(set(fields), {'Fine-tuning', 'LLM', 'RAG', 'Multimodal', 'Agents'})

    def test_compound_project_names_keep_their_fields(self):
        for term, category in [('GraphRAG', 'RAG'), ('vLLM', 'LLM'), ('LiteLLM', 'LLM'),
                               ('LLMOps', 'LLM'), ('ComputerVision', 'Multimodal'),
                               ('AgentGPT', 'Agents')]:
            with self.subTest(term=term):
                self.assertIn(category, ud.infer_categories(item('project', term)))

    def test_benchmark_context_keeps_vector_and_model_benchmarks(self):
        for text in ['Go HTTP request router and web framework benchmark', 'Open-source database benchmark']:
            self.assertFalse(ud.relevant_hit('benchmark', item('tools', text)))
        for text in ['vector database benchmark', 'HTTP benchmark for LLM inference']:
            self.assertTrue(ud.relevant_hit('benchmark', item('tools', text)))

    def test_disambiguate_remote_search_hits(self):
        results = {
            'lora': [item('radio', 'Arduino library for LoRa radios'), item('tuning', 'LoRA for diffusion models'),
                     item('both', 'LoRA for LLMs on radio devices'), item('multi', 'LoRa radio firmware')],
            'benchmark': [item('load', 'Modern HTTP benchmarking tool'),
                          item('eval', 'Benchmark for language models')],
            'topic:ai': [item('multi', 'LoRa radio firmware')],
        }
        with patch.object(ud, 'STAR_BUCKETS', [(500, 999)]), patch.object(ud, 'CATEGORY_QUERY_TERMS', {
            'Fine-tuning': ['lora'], 'Evaluation': ['benchmark'], 'AI Apps': ['topic:ai'],
        }), patch.object(ud, 'fetch_query', side_effect=lambda term, *_: results[term]):
            repos, hits = ud.fetch_search_results()
        self.assertEqual(set(repos), {'org/tuning', 'org/both', 'org/eval', 'org/multi'})
        self.assertEqual(repos['org/multi']['categories'], ['AI Apps'])
        self.assertEqual(ud.infer_categories(repos['org/multi']), ['AI Apps'])
        self.assertEqual(hits, {'Fine-tuning': 2, 'Evaluation': 1, 'AI Apps': 1})
