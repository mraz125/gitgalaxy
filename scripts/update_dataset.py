#!/usr/bin/env python3
import argparse
import json
import math
import os
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from http.client import IncompleteRead
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urlencode, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_DATA = ROOT / 'public' / 'data'
MANUAL_INCLUDES = ROOT / 'data' / 'manual-includes.json'
TOKEN = os.environ.get('GITHUB_TOKEN') or os.environ.get('GH_TOKEN')
USER_AGENT = 'GitGalaxyDatasetBuilder'
MIN_STARS = int(os.environ.get('GITGALAXY_MIN_STARS', '500'))
MAX_NEIGHBORS = int(os.environ.get('GITGALAXY_MAX_NEIGHBORS', '10'))
REQUEST_DELAY = float(os.environ.get('GITGALAXY_REQUEST_DELAY', '1.3'))
MAX_PAGES_PER_QUERY = int(os.environ.get('GITGALAXY_MAX_PAGES_PER_QUERY', '2'))
STAR_BUCKETS = [(500, 999), (1000, 2499), (2500, 4999), (5000, 9999), (10000, None)]

CATEGORY_QUERY_TERMS = {
    'LLM': ['topic:llm', 'topic:language-model'],
    'Agents': ['topic:agents', 'topic:autonomous-agents', 'agentic-ai'],
    'RAG': ['topic:rag', 'retrieval-augmented'],
    'Inference': ['topic:inference', 'vllm', 'llama.cpp'],
    'Fine-tuning': ['topic:fine-tuning', 'qlora', 'lora'],
    'Evaluation': ['topic:evaluation', 'benchmark', 'evals'],
    'AI Apps': ['topic:ai', 'topic:copilot', 'topic:assistant'],
    'Multimodal': ['topic:multimodal', 'topic:vision', 'topic:speech'],
}

KEYWORD_TO_CATEGORY = {
    'llm': 'LLM',
    'language-model': 'LLM',
    'language model': 'LLM',
    'agent': 'Agents',
    'agents': 'Agents',
    'agentic': 'Agents',
    'rag': 'RAG',
    'retrieval': 'RAG',
    'vllm': 'Inference',
    'inference': 'Inference',
    'llama.cpp': 'Inference',
    'serving': 'Inference',
    'fine-tuning': 'Fine-tuning',
    'finetuning': 'Fine-tuning',
    'lora': 'Fine-tuning',
    'qlora': 'Fine-tuning',
    'evaluation': 'Evaluation',
    'benchmark': 'Evaluation',
    'evals': 'Evaluation',
    'copilot': 'AI Apps',
    'assistant': 'AI Apps',
    'workflow': 'AI Apps',
    'vision': 'Multimodal',
    'speech': 'Multimodal',
    'audio': 'Multimodal',
    'multimodal': 'Multimodal',
}

STOPWORDS = {
    'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'your', 'you', 'use', 'build',
    'open', 'source', 'github', 'repository', 'repositories', 'project', 'projects', 'tool', 'tools',
    'platform', 'framework', 'using', 'used', 'about', 'into', 'based', 'models', 'model', 'data',
    'python', 'typescript', 'javascript', 'rust', 'go', 'java', 'plus', 'app', 'apps', 'ai'
}


_last_search_at = None


def complete_repository(item):
    return (isinstance(item, dict) and isinstance(item.get('full_name'), str)
            and bool(re.fullmatch(r'[\w-]+/[\w.-]+', item['full_name']))
            and type(item.get('id')) is int and item['id'] > 0
            and item.get('name') == item['full_name'].split('/')[1]
            and item.get('html_url') == 'https://github.com/' + item['full_name']
            and type(item.get('stargazers_count')) is int and item['stargazers_count'] >= 0
            and all(isinstance(item.get(key), bool) for key in ('private', 'archived', 'fork')))


def github_get_json(url):
    global _last_search_at
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': USER_AGENT}
    if TOKEN:
        headers['Authorization'] = f'Bearer {TOKEN}'
    request = Request(url, headers=headers)
    parts = urlsplit(url)
    is_search = parts.netloc == 'api.github.com' and parts.path == '/search/repositories'
    if is_search:
        params = parse_qs(parts.query)
        page = int(params.get('page', ['1'])[0])
        per_page = int(params.get('per_page', ['30'])[0])
        interval = max(2.1 if TOKEN else 6.1, REQUEST_DELAY)

    # Share one attempt budget across transport errors and incomplete search pages.
    wait = 0
    for attempt in range(4):
        if is_search and _last_search_at is not None:
            wait = max(wait, interval - (time.monotonic() - _last_search_at))
        if wait >= 45 * 60:
            # Never retry earlier than requested by GitHub. A wait this
            # long would exceed even a completely unused workflow timeout.
            raise TimeoutError('Rate limit exceeds the collection job window')
        if wait > 0:
            time.sleep(wait)
        if is_search:
            _last_search_at = time.monotonic()
        wait = 2 ** attempt
        try:
            with urlopen(request, timeout=30) as response:
                payload = json.loads(response.read().decode('utf-8'))
        except HTTPError as exc:
            if attempt == 3 or exc.code not in {403, 408, 429, 500, 502, 503, 504}:
                exc.close()
                raise
            limits = {k.lower(): str(v).strip() for k, v in (exc.headers or {}).items()}
            remaining = limits.get('x-ratelimit-remaining')
            reset = limits.get('x-ratelimit-reset', '')
            after = limits.get('retry-after', '')
            retry_after = None
            if after.isdigit():
                retry_after = int(after)
            elif after:
                try:
                    retry_after = parsedate_to_datetime(after).timestamp() - time.time()
                except (TypeError, ValueError, OverflowError):
                    pass
            # A normal permission error can carry the same reset header as a success.
            if exc.code == 403 and remaining != '0' and retry_after is None:
                reason = exc.read(4096).lower()
                if b'secondary rate limit' not in reason and b'rate limit exceeded' not in reason:
                    exc.close()
                    raise
            exc.close()
            if retry_after is not None:
                wait = max(wait, retry_after)
            if reset.isdigit() and (remaining == '0' or (remaining is None and exc.code == 429)):
                wait = max(wait, int(reset) - time.time() + 2)
            elif exc.code in {403, 429} and retry_after is None:
                wait = 60 * (2 ** attempt)
            continue
        except (URLError, TimeoutError, ConnectionError, IncompleteRead, UnicodeDecodeError, json.JSONDecodeError):
            if attempt == 3:
                raise
            continue

        if not is_search:
            return payload
        if isinstance(payload, dict) and payload.get('incomplete_results') is False:
            total = payload.get('total_count')
            items = payload.get('items')
            if type(total) is int and total >= 0 and isinstance(items, list):
                expected = max(0, min(per_page, total - (page - 1) * per_page))
                if len(items) == expected and all(complete_repository(item) for item in items):
                    return payload
    raise RuntimeError(f'Incomplete or malformed GitHub search response after 4 attempts: {url}')


def star_bucket_clause(low, high):
    if high is None:
        return f'stars:>={low}'
    return f'stars:{low}..{high}'


def tokenize(text):
    text = (text or '').lower().replace('/', ' ')
    tokens = re.findall(r'[a-z0-9][a-z0-9+.#-]{1,}', text)
    return {token for token in tokens if token not in STOPWORDS and len(token) > 2}


# The search API also returns the LoRa radio protocol and HTTP load
# benchmarks. Ignore only the ambiguous hit, retaining independent evidence
# from other queries and explicit AI context in the same repository.
_MODEL = re.compile(
    r'\b(?:ai|ml|llms?|nlp|qlora|finetuning|fine.tuning|transformers?|pytorch|'
    r'diffusion|neural|lora.training|language.models?|machine.learning|deep.learning|'
    r'low.rank.adaptation|inference|huggingface|vector|embeddings?|yolo\w*)\b', re.I)
_UNRELATED = {
    'lora': re.compile(r'\b(?:lorawan|lora32|radios?|arduino|esp32\w*|esp8266|meshtastic|'
                       r'wireless|iot|sx12\w+|aprs|meshcore|rf95\w*)\b', re.I),
    'benchmark': re.compile(r'\b(?:http[s/]?[0-9.]*|web.server|web.framework|database|tcp|udp|network)\s+'
                            r'(?:load|performance|stress|benchmark\w*)\b', re.I),
}
# Keep established compound terms without matching fragments such as
# "rag" in "storage" or "vision" in "supervision". Each term scores once.
_ALIASES = {
    'rag': ('graphrag', 'lightrag', 'ragflow'),
    'llm': ('llms', 'vllm', 'litellm', 'mllm', 'mllms', 'webllm', 'llmops'),
    'agent': ('agentgpt', 'aiagents', 'superagent'),
    'vision': ('computervision', 'gpt4vision', 'visionai'),
    'language-model': ('language-models',),
    'language model': ('language models',),
    'benchmark': ('benchmarks',),
    'assistant': ('assistants',),
}


def term_pattern(keyword):
    terms = (keyword, *_ALIASES.get(keyword, ()))
    choices = '|'.join(re.escape(word) for word in terms)
    return re.compile(r'(?<![a-z0-9])(?:' + choices + r')(?![a-z0-9])', re.I)


_FIELD_WORDS = [(key, term_pattern(key), category) for key, category in KEYWORD_TO_CATEGORY.items()]


def relevant_hit(term, item):
    pattern = _UNRELATED.get(term)
    if pattern is None:
        return True
    text = ' '.join([item['full_name'], item.get('description') or '', *(item.get('topics') or [])])
    return not pattern.search(text) or bool(_MODEL.search(text))


def infer_categories(item):
    score_map = Counter(item.get('category_scores') or {})
    bucket = set(item.get('categories', []))
    haystack = ' '.join([*(item.get('topics') or []), item.get('description') or ''])
    for keyword, pattern, category in _FIELD_WORDS:
        if pattern.search(haystack) and relevant_hit(keyword, item):
            bucket.add(category)
            score_map[category] += 1
    if not bucket:
        bucket.add('AI Apps')
        score_map['AI Apps'] += 1
    return [name for name, _score in sorted(score_map.items(), key=lambda value: (-value[1], value[0])) if name in bucket]


def repo_to_node(item):
    topics = sorted(set(item.get('topics') or []))
    categories = infer_categories(item)
    primary = categories[0] if categories else 'Other'
    stars = int(item.get('stargazers_count') or item.get('stars') or 0)
    size = round(5 + math.log10(max(stars, 1)) * 2.5, 2)
    description = item.get('description') or ''
    return {
        'id': item['full_name'],
        'name': item['name'],
        'owner': item['owner']['login'] if isinstance(item.get('owner'), dict) else item['full_name'].split('/')[0],
        'html_url': item['html_url'],
        'description': description,
        'stars': stars,
        'language': item.get('language'),
        'topics': topics,
        'categories': categories,
        'primary_category': primary,
        'updated_at': item.get('updated_at') or item.get('pushed_at'),
        'homepage': item.get('homepage'),
        'fork': bool(item.get('fork')),
        'archived': bool(item.get('archived')),
        'size': size,
        'keywords': sorted(tokenize(' '.join(topics) + ' ' + description))[:18],
        'category_scores': dict(item.get('category_scores', {})),
    }


def eligible(item):
    return (item.get('private') is False and item.get('visibility', 'public') == 'public'
            and item.get('archived') is False and item.get('fork') is False)


def merge_repo(repos, category_hits, category, item, identities=None):
    if not eligible(item):
        return
    full_name = item['full_name']
    if identities is not None:
        full_name = identities.setdefault(item.get('id', full_name.casefold()), full_name)
    if full_name not in repos:
        item['categories'] = []
        item['category_scores'] = {}
        repos[full_name] = item
    current = repos[full_name]
    if current.get('id') != item.get('id'):
        raise ValueError('One repository name resolved to multiple GitHub IDs')
    current.setdefault('categories', [])
    current.setdefault('category_scores', {})
    if category not in current['categories']:
        current['categories'].append(category)
        category_hits[category] += 1
    current['category_scores'][category] = current['category_scores'].get(category, 0) + 1


def fetch_query(term, low, high):
    query = f'{term} {star_bucket_clause(low, high)} archived:false fork:false is:public'
    params = {'q': query, 'per_page': 100, 'page': 1, 'sort': 'stars', 'order': 'desc'}
    endpoint = 'https://api.github.com/search/repositories?'
    for attempt in range(2):
        params['page'] = 1
        payload = github_get_json(endpoint + urlencode(params, quote_via=quote))
        limit = min(MAX_PAGES_PER_QUERY * 100, payload['total_count'], 1000)
        pages = [payload['items']]
        for page in range(2, math.ceil(limit / 100) + 1):
            params['page'] = page
            payload = github_get_json(endpoint + urlencode(params, quote_via=quote))
            pages.append(payload['items'])
        # Re-fetch the whole query on drift. One repository may legitimately
        # cross a page boundary as its star count changes between requests.
        unique = {}
        for rows in pages:
            per_page = {row.get('id', row['full_name'].casefold()): row for row in rows}
            if len(per_page) != len(rows):
                break
            unique.update(per_page)
        else:
            if len(unique) == limit and sum(map(len, pages)) == limit:
                return list(unique.values())
            if (attempt and len(pages) >= 2 and len(pages[-1]) > 1
                    and len(unique) == limit - 1 and sum(map(len, pages)) == limit
                    and any(a[-1]['id'] == b[0]['id'] for a, b in zip(pages, pages[1:]) if a and b)):
                # Only genuine adjacent-page boundary drift is recoverable.
                print('Warning: deduplicated one search page boundary after retry', file=sys.stderr)
                return list(unique.values())
    raise RuntimeError('Search pages changed during both attempts')


def fetch_search_results():
    repos = {}
    identities = {}
    category_hits = defaultdict(int)
    for category, terms in CATEGORY_QUERY_TERMS.items():
        for term in terms:
            for low, high in STAR_BUCKETS:
                for item in fetch_query(term, low, high):
                    if relevant_hit(term, item):
                        merge_repo(repos, category_hits, category, item, identities)
    return repos, category_hits


def load_manual_includes():
    if not MANUAL_INCLUDES.exists():
        return []
    return json.loads(MANUAL_INCLUDES.read_text())


def merge_manual_includes(repos):
    """A removed optional repository must not take the whole site offline."""
    skipped = 0
    by_name = {name.casefold(): item for name, item in repos.items()}
    by_id = {item['id']: item for item in repos.values() if 'id' in item}
    for index, entry in enumerate(load_manual_includes(), 1):
        full_name = entry['full_name']
        if not re.fullmatch(r'[\w-]+/[\w.-]+', full_name) or full_name.split('/')[1] in ('.', '..'):
            raise ValueError(f'Invalid manual repository at position {index}')
        reason = (entry.get('reason') or '').strip()
        if not reason:
            print(f'Warning: skipped unreviewed manual entry {index}', file=sys.stderr)
            skipped += 1
            continue
        item = by_name.get(full_name.casefold())
        if item is None:
            try:
                item = github_get_json(f'https://api.github.com/repos/{full_name}')
            except HTTPError as exc:
                exc.close()
                if exc.code not in (404, 410):
                    raise
                print(f'Warning: skipped manual entry {index} (HTTP {exc.code})', file=sys.stderr)
                skipped += 1
                continue

        if not complete_repository(item):
            raise ValueError(f'Malformed response for manual entry {index}')
        if not eligible(item):
            print(f'Warning: skipped ineligible manual entry {index}', file=sys.stderr)
            skipped += 1
            continue

        # GitHub may redirect a renamed repository that was already in search.
        current = by_id.get(item.get('id')) or by_name.get(item['full_name'].casefold()) or item
        if 'manual_reason' in current:
            print(f'Warning: skipped duplicate manual entry {index}', file=sys.stderr)
            skipped += 1
            continue
        repos[current['full_name']] = current
        by_name[item['full_name'].casefold()] = current
        if 'id' in item:
            by_id[item['id']] = current
        categories = current.setdefault('categories', [])
        scores = current.setdefault('category_scores', {})
        for category in entry.get('categories', []):
            if category not in categories:
                categories.append(category)
            scores[category] = scores.get(category, 0) + 3
        current['manual_reason'] = reason
    return skipped


def build_links(nodes):
    """Return the union of each repository's top K undirected connections."""
    from heapq import heappush, heapreplace

    limit = MAX_NEIGHBORS
    if limit <= 0:
        return []

    # Integer indices follow case-sensitive ID order, independent of star rank.
    ordered = sorted(nodes, key=lambda node: node['id'])
    features = [
        (set(node.get('categories', [])), set(node.get('topics', [])),
         set(node.get('keywords', [])), node.get('language'))
        for node in ordered
    ]
    best = [[] for _ in ordered]

    def offer(source, target, score):
        # The least desirable retained entry is at the root. On a tie the
        # larger ID loses, so its negated index compares smaller.
        heap = best[source]
        entry = (score, -target)
        if len(heap) < limit:
            heappush(heap, entry)
        elif entry > heap[0]:
            heapreplace(heap, entry)

    for i, (categories, topics, keywords, language) in enumerate(features):
        for j in range(i + 1, len(features)):
            other_categories, other_topics, other_keywords, other_language = features[j]
            # Rank in exact tenths so equivalent sums cannot break an ID tie.
            score = (
                25 * min(2, len(categories & other_categories))
                + 13 * min(3, len(topics & other_topics))
                + 4 * min(5, len(keywords & other_keywords))
            )
            if language and language == other_language:
                score += 7
            if score >= 35:
                offer(i, j, score)
                offer(j, i, score)

    # Deduplicate only the final selections. Either endpoint can retain a link.
    selected = {}
    for i, heap in enumerate(best):
        for score, negative_index in heap:
            j = -negative_index
            pair = (i, j) if i < j else (j, i)
            selected[pair] = score

    return [
        {
            'source': ordered[i]['id'],
            'target': ordered[j]['id'],
            'weight': round(score / 10, 2),
        }
        for (i, j), score in sorted(selected.items())
    ]


def build_graph(nodes):
    links = build_links(nodes)
    return {
        'generated_at': datetime.now(timezone.utc).isoformat(),
        'min_stars': MIN_STARS,
        'stats': {
            'repo_count': len(nodes),
            'link_count': len(links),
            'category_count': len({category for node in nodes for category in node.get('categories', [])}),
        },
        'nodes': nodes,
        'links': links,
    }


def _snapshot_time(generated_at):
    if not isinstance(generated_at, str):
        raise ValueError('Missing or invalid snapshot timestamp')
    try:
        stamp = datetime.fromisoformat(generated_at)
    except ValueError:
        raise ValueError('Invalid snapshot timestamp') from None
    if stamp.utcoffset() is None:
        raise ValueError('Snapshot timestamp must include a UTC offset')
    return stamp


def refresh_due(generated_at, now):
    """Allow delayed runs from 09:00 KST until the first snapshot of that day."""
    if not isinstance(now, datetime) or now.utcoffset() is None:
        raise ValueError('Current time must include a UTC offset')
    kst = timezone(timedelta(hours=9))
    current = now.astimezone(kst)
    previous = None if generated_at is None else _snapshot_time(generated_at).astimezone(kst)
    return current.hour >= 9 and (previous is None or previous.date() < current.date())


def validate_snapshot(graph, previous_count=0):
    """Check a candidate graph before any public files are replaced."""
    if type(previous_count) is not int or previous_count < 0:
        raise ValueError('Invalid previous repository count')
    if not isinstance(graph, dict) or not isinstance(graph.get('stats'), dict):
        raise ValueError('Missing graph or statistics')
    _snapshot_time(graph.get('generated_at'))
    if type(graph.get('min_stars')) is not int or graph['min_stars'] < 0:
        raise ValueError('Invalid star threshold')
    nodes, links = graph.get('nodes'), graph.get('links')
    if not isinstance(nodes, list) or not nodes or not isinstance(links, list):
        raise ValueError('Expected a nonempty repository list and a link list')
    if len(nodes) * 5 < previous_count * 4:
        raise ValueError('Repository count fell below 80% of the previous snapshot')

    ids, folded_ids, categories = set(), set(), set()
    for index, node in enumerate(nodes):
        if not isinstance(node, dict):
            raise ValueError(f'Invalid repository at index {index}')
        # Original public nodes omit private/visibility. Check raw flags before projection too.
        if (node.get('private', False) is not False or node.get('visibility', 'public') != 'public'
                or node.get('fork') is not False or node.get('archived') is not False):
            raise ValueError(f'Ineligible repository at index {index}')
        repo_id = node.get('id')
        if (not isinstance(repo_id, str) or not re.fullmatch(r'[\w.-]+/[\w.-]+', repo_id)
                or repo_id.split('/') != [node.get('owner'), node.get('name')]
                or node['owner'] in ('.', '..') or node['name'] in ('.', '..')
                or node.get('html_url') != f'https://github.com/{repo_id}'):
            raise ValueError(f'Invalid repository identity or URL at index {index}')
        if repo_id.casefold() in folded_ids:
            raise ValueError(f'Duplicate repository at index {index}')
        ids.add(repo_id)
        folded_ids.add(repo_id.casefold())
        # Reviewed manual inclusions may have fewer than min_stars.
        if type(node.get('stars')) is not int or node['stars'] < 0:
            raise ValueError(f'Invalid star count at index {index}')
        language = node.get('language')
        if 'language' not in node or (language is not None and (
                not isinstance(language, str) or not language.strip())):
            raise ValueError(f'Invalid language at index {index}')
        tags = node.get('categories')
        if (not isinstance(tags, list) or not tags
                or any(not isinstance(tag, str) or tag not in CATEGORY_QUERY_TERMS for tag in tags)
                or len(set(tags)) != len(tags) or node.get('primary_category') not in tags):
            raise ValueError(f'Invalid categories at index {index}')
        categories.update(tags)

    counts = {'repo_count': len(nodes), 'link_count': len(links), 'category_count': len(categories)}
    for key, expected in counts.items():
        actual = graph['stats'].get(key)
        if type(actual) is not int or actual != expected:
            raise ValueError(f'Inconsistent graph statistic: {key}')

    pairs = set()
    for index, link in enumerate(links):
        if not isinstance(link, dict):
            raise ValueError(f'Invalid link at index {index}')
        source, target = link.get('source'), link.get('target')
        if (not isinstance(source, str) or not isinstance(target, str)
                or source not in ids or target not in ids or source == target):
            raise ValueError(f'Invalid link endpoints at index {index}')
        pair = tuple(sorted((source, target)))
        if pair in pairs:
            raise ValueError(f'Duplicate undirected link at index {index}')
        pairs.add(pair)
        weight = link.get('weight')
        if (type(weight) not in (int, float) or weight <= 0
                or (isinstance(weight, float) and not math.isfinite(weight))):
            raise ValueError(f'Invalid link weight at index {index}')


KST = timezone(timedelta(hours=9))
MAX_SAFE_INTEGER = (1 << 53) - 1


def _activity_time(value):
    # Keep only timezone-qualified timestamps that the published JS can read.
    if not isinstance(value, str) or not re.fullmatch(
            r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}'
            r'(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:[0-5][0-9])', value):
        raise ValueError('Invalid activity timestamp')
    return _snapshot_time(value)


def _count(value):
    return type(value) is int and 0 <= value <= MAX_SAFE_INTEGER


def _validate_activity(activity):
    """Validate retained history independently of current repository names."""
    if (not isinstance(activity, dict) or set(activity) != {'version', 'generated_at', 'repos', 'history'}
            or type(activity['version']) is not int or activity['version'] != 1):
        raise ValueError('Invalid activity version or fields')
    generated = _activity_time(activity['generated_at'])
    repos, history = activity['repos'], activity['history']
    if (not isinstance(repos, dict) or not repos or not isinstance(history, list)
            or not 1 <= len(history) <= 31):
        raise ValueError('Invalid activity collections')

    ids, names = set(), set()
    for name, row in repos.items():
        if (not isinstance(name, str) or not re.fullmatch(r'[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+', name)
                or name.split('/')[1] in ('.', '..') or name.casefold() in names
                or not isinstance(row, list) or len(row) != 5):
            raise ValueError('Invalid or duplicate activity repository')
        ident, license_id, forks, open_count, pushed = row
        if (not _count(ident) or not ident or str(ident) in ids
                or not _count(forks) or not _count(open_count)):
            raise ValueError('Invalid or duplicate activity ID or count')
        if license_id is not None and (not isinstance(license_id, str)
                or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.+-]{0,99}', license_id)):
            raise ValueError('Invalid SPDX identifier')
        if pushed is not None and _activity_time(pushed) > generated:
            raise ValueError('Push time is later than the snapshot')
        names.add(name.casefold())
        ids.add(str(ident))

    first = last = None
    for entry in history:
        if not isinstance(entry, dict) or set(entry) != {'started_at', 'stars'}:
            raise ValueError('Invalid activity history fields')
        start = _activity_time(entry['started_at'])
        day = start.astimezone(KST).date()
        if start > generated or (last is not None and day <= last):
            raise ValueError('Activity dates must increase by Korean calendar day')
        first, last = first or day, day
        stars = entry['stars']
        if not isinstance(stars, dict) or not stars:
            raise ValueError('Missing activity star counts')
        for key, value in stars.items():
            if (not isinstance(key, str) or not re.fullmatch(r'[1-9][0-9]{0,15}', key)
                    or int(key) > MAX_SAFE_INTEGER or not _count(value)):
                raise ValueError('Invalid history ID or star count')
    if (last - first).days > 30 or set(history[-1]['stars']) != ids:
        raise ValueError('Activity history window or latest IDs do not match')


def _match_activity(activity, nodes, summary):
    """Tie the latest numeric IDs and star counts to this published snapshot."""
    latest = activity['history'][-1]
    if (activity['generated_at'] != summary.get('generated_at')
            or latest['started_at'] != summary.get('collection_started_at')
            or not isinstance(nodes, list) or len(nodes) != len(activity['repos'])
            or type(summary.get('repo_count')) is not int or len(nodes) != summary['repo_count']):
        raise ValueError('Activity summary does not match the snapshot')
    seen = set()
    for node in nodes:
        name = node.get('id') if isinstance(node, dict) else None
        if not isinstance(name, str) or name not in activity['repos'] or name in seen:
            raise ValueError('Activity repository does not match the snapshot')
        ident = activity['repos'][name][0]
        if not _count(node.get('stars')) or node['stars'] != latest['stars'][str(ident)]:
            raise ValueError('Activity stars do not match the snapshot')
        seen.add(name)


def build_activity(repos, graph, summary, previous=None):
    """Use the very same response chosen for each published node. Never refetch."""
    started = _activity_time(summary.get('collection_started_at'))
    today = started.astimezone(KST).date()
    history = []
    if previous is not None:
        _validate_activity(previous)
        if _activity_time(previous['generated_at']) > started:
            raise ValueError('Activity snapshot would move backwards')
        history = [entry for entry in previous['history']
                   if (today - _activity_time(entry['started_at']).astimezone(KST).date()).days <= 30]

    rows, stars = {}, {}
    nodes = graph.get('nodes')
    if not isinstance(nodes, list) or not isinstance(repos, dict):
        raise ValueError('Missing activity source')
    for node in nodes:
        name = node.get('id') if isinstance(node, dict) else None
        item = repos.get(name) if isinstance(name, str) else None
        if (not complete_repository(item) or not eligible(item) or item['full_name'] != name
                or not {'license', 'forks_count', 'open_issues_count', 'pushed_at'} <= item.keys()):
            raise ValueError('Missing or invalid activity source')
        license_info = item['license']
        if license_info is not None and (not isinstance(license_info, dict) or 'spdx_id' not in license_info):
            raise ValueError('Missing license identifier')
        license_id = None if license_info is None else license_info['spdx_id']
        rows[name] = [item['id'], license_id, item['forks_count'], item['open_issues_count'], item['pushed_at']]
        stars[str(item['id'])] = item['stargazers_count']

    history.append({'started_at': summary['collection_started_at'], 'stars': stars})
    activity = {'version': 1, 'generated_at': graph.get('generated_at'), 'repos': rows, 'history': history}
    _validate_activity(activity)
    _match_activity(activity, nodes, summary)
    return activity


def _unique_fields(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('Duplicate fields in activity data')
    return result


def _previous_activity(previous):
    # A detached output directory must never fall back to the checkout's data.
    marked = 'activity_version' in previous
    if marked and (type(previous['activity_version']) is not int or previous['activity_version'] != 1):
        raise ValueError('Unknown activity version')
    path = None
    if PUBLIC_DATA.parts[-2:] == ('public', 'data'):
        path = PUBLIC_DATA.parent.parent / 'data' / 'activity.json'
        if path.is_symlink() or path.parent.is_symlink():
            raise ValueError('Unexpected activity path')
    if path is None or not path.exists():
        # The checkout always ships the seed, even before the first marked run.
        if marked or PUBLIC_DATA == ROOT / 'public' / 'data':
            raise ValueError('Missing activity data for this snapshot')
        return None, None

    activity = json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=_unique_fields)
    _validate_activity(activity)
    generation = _activity_time(activity['generated_at'])
    published = _activity_time(previous.get('generated_at'))
    # During rollout a legacy collector can advance the public files past the
    # verified seed. Preserve that gap instead of attributing stars to it.
    if marked or generation >= published:
        nodes = json.loads((PUBLIC_DATA / 'repos.json').read_text(encoding='utf-8'))
        _match_activity(activity, nodes, previous)
        graph = json.loads((PUBLIC_DATA / 'graph.json').read_text(encoding='utf-8'))
        if (not isinstance(graph, dict) or graph.get('generated_at') != activity['generated_at']
                or graph.get('nodes') != nodes):
            raise ValueError('Previous graph disagrees with the activity snapshot')
    return path, activity


def previous_summary():
    path = PUBLIC_DATA / 'summary.json'
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}


def save_snapshot(graph, summary, repos=None):
    """Validate and stage all files first. Only complete snapshots are committed."""
    previous = previous_summary()
    validate_snapshot(graph, previous_count=previous.get('repo_count', 0))
    if set(previous.get('primary_category_distribution', {})) - set(summary.get('primary_category_distribution', {})):
        raise ValueError('A previously represented field has no repositories')
    if previous.get('repo_count', 0) > 1 and len(graph['nodes']) > 1 and not graph['links']:
        raise ValueError('All repository links are missing')
    if (summary.get('generated_at') != graph['generated_at']
            or summary.get('repo_count') != len(graph['nodes'])
            or summary.get('min_stars') != graph['min_stars']
            or summary.get('primary_category_distribution') != dict(
                Counter(node['primary_category'] for node in graph['nodes']))):
        raise ValueError('Snapshot summary and graph do not match')

    activity_path, previous_activity = _previous_activity(previous)
    payloads = {PUBLIC_DATA / 'repos.json': graph['nodes'], PUBLIC_DATA / 'graph.json': graph}
    if activity_path is not None:
        payloads[activity_path] = build_activity(repos, graph, summary, previous_activity)
        summary = {**summary, 'activity_version': 1}
    elif 'activity_version' in summary:
        raise ValueError('Cannot mark a snapshot without activity data')
    payloads[PUBLIC_DATA / 'summary.json'] = summary

    PUBLIC_DATA.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=PUBLIC_DATA) as staging:
        folder = Path(staging)
        for path, payload in payloads.items():
            options = {'separators': (',', ':')} if path == activity_path else {'indent': 2}
            with (folder / path.name).open('w', encoding='utf-8') as handle:
                json.dump(payload, handle, allow_nan=False, ensure_ascii=False, **options)
                handle.write('\n')
            if path.exists():
                (folder / (path.name + '.old')).write_bytes(path.read_bytes())

        replaced = []
        try:
            for path in payloads:
                os.replace(folder / path.name, path)
                replaced.append((path, folder / (path.name + '.old')))
        except BaseException:
            for path, old in reversed(replaced):
                if old.exists():
                    os.replace(old, path)
                else:
                    path.unlink(missing_ok=True)
            raise
    return summary


def main(if_due=False, now=None):
    started = now or datetime.now(timezone.utc)
    last = previous_summary()
    if if_due and not refresh_due(last.get('collection_started_at', last.get('generated_at')), started):
        _previous_activity(last)
        print('No collection due. The next update is scheduled for 09:00 KST.')
        return

    repos, category_hits = fetch_search_results()
    skipped = merge_manual_includes(repos)
    nodes = [
        repo_to_node(item)
        for item in repos.values()
        if eligible(item) and (
            int(item.get('stargazers_count') or item.get('stars') or 0) >= MIN_STARS
            or bool(item.get('manual_reason')))
    ]
    nodes.sort(key=lambda item: (-item['stars'], item['id'].lower()))
    graph = build_graph(nodes)
    if now is not None:
        graph['generated_at'] = now.astimezone(timezone.utc).isoformat()
    summary = {
        'collection_started_at': started.astimezone(timezone.utc).isoformat(),
        'generated_at': graph['generated_at'],
        'repo_count': len(nodes),
        'category_hits': dict(category_hits),
        'primary_category_distribution': dict(Counter(node['primary_category'] for node in nodes)),
        'min_stars': MIN_STARS,
        'manual_include_count': len(load_manual_includes()) - skipped,
        'manual_skipped_count': skipped,
    }
    summary = save_snapshot(graph, summary, repos)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Refresh the public GitGalaxy dataset.')
    parser.add_argument('--if-due', action='store_true',
                        help='Only refresh once per Korean calendar day, from 09:00 KST.')
    main(if_due=parser.parse_args().if_due)
