# GitGalaxy

GitGalaxy is a static explorer for AI-related GitHub repositories.

## What it does

- maps repositories as connected nodes
- sizes nodes by stars within each field on the overview map and by relationship rank around a selected repository
- supports searching by `owner/repo` or full GitHub URL
- highlights related repositories around a selected repo
- refreshes public repository metadata daily

## Inclusion policy

### Default inclusion

- public repositories only
- AI-related repositories
- `stars >= 500`
- archived repositories excluded
- forks excluded by default

The collector uses 22 search terms across five star ranges. It takes up to two pages of 100 results per query by default. This is a curated discovery index, so coverage and classification are approximate. Searches for LoRA and benchmarks skip common radio and network or database testing matches unless the repository also provides AI context. A match in another query can still qualify it.

The `category_scores` field records search hits and manual boosts. Primary category selection also considers terms in topics and descriptions. Each project selects up to ten neighbours scoring at least 3.5 points. Ties are broken by repository ID. A link is kept if either project selects the other, so a project can have more than ten links or none at all.

### Exception inclusion

Repositories below the default star threshold may still be included after local review when they are:

- rapidly growing
- category-defining
- technically influential
- necessary to fill a sparse category

Exception entries are maintained in `data/manual-includes.json`.

## Categories

- LLM
- Agents
- RAG
- Inference
- Fine-tuning
- Evaluation
- AI Apps
- Multimodal

## Data update

### Daily automated update

The single GitHub Actions schedule requests a refresh daily at the following time. Runner queues, data collection and Pages deployment can delay publication.

- `09:00 KST`
- `00:00 UTC`

The scheduled and manual workflow runs share a queue. After a successful collection, another run on the same Korean calendar day can republish the current snapshot without repeating the search. A missing optional repository is skipped. An incomplete search, invalid snapshot or drop of more than 20% in repository count blocks the update. The Pages workflow tests the app, checks the built revision against main before deployment and compares the published HTML, CSS, JavaScript, icon and data with the build. If a collection input changes before commit, the job stops without replacing newer data. Inspect the failure before manually rerunning the workflow.

The clock shows the snapshot time in Korea. When a tab remains visible with overdue data, it checks the small summary every 15 minutes until a new snapshot is available. This does not trigger GitHub collection.

### Explorer

Press `/` to search. Paste a GitHub link, choose a suggestion or search by topic, language or field. Filters include secondary categories, while colours show the primary category. Use the wheel or zoom buttons, arrow keys and Home to explore. A selected repository shows up to 12 of its stored neighbours. The similarity score adds 2.5 points per common field (up to two), 1.3 per common topic (up to three), 0.4 per shared keyword (up to five) and 0.7 for the same known language.

Each results page has eight slots on every device. Bookmarks stay in the current browser. A detail link omits private bookmark and search state. Owner avatars load from GitHub with initials as a fallback.

### Weekly local review

A local weekly review can adjust manual includes, category assignments, and relation quality. Only reviewed results should be committed.

## Development

```bash
npm ci --ignore-scripts
npm test
npm run test:data
npm run build
npm run preview
```

Use Node 24 and Python 3.11 as in CI. For local development, `npm run dev` reads the checked-in graph. A production build verifies all three source files and generates a compact atlas with a full graph fallback. To perform a network refresh and replace the local snapshot when due, run `npm run update-data -- --if-due`. No API token belongs in the frontend.

## Manual review helper

Generate a local review report:

```bash
npm run review-report
```

The report is written under `local/` and is ignored by git.
