# GitGalaxy

GitGalaxy is a static explorer for AI-related GitHub repositories.

## What it does

- shows each repository on a map coloured by its primary use
- lets readers search in Korean by task, combine technology tags and open an `owner/repo` or a GitHub URL
- separates similar tools from documented integrations and gives a reason for each connection
- explains why each search result matched and lets readers narrow the list to repository names
- shows license identifiers, forks, open issues including pull requests, the latest push and observed changes in stars
- schedules a daily refresh of public repository metadata

## Inclusion policy

### Default inclusion

- public repositories only
- AI-related repositories
- `stars >= 500`
- archived repositories excluded
- forks excluded by default

The collector uses 22 search terms across five star ranges. It takes up to two pages of 100 results per query by default. This is a curated discovery index, so coverage and classification are approximate. Searches for LoRA and benchmarks skip common radio and network or database testing matches unless the repository also provides AI context. A match in another query can still qualify it.

The raw snapshot retains the collector's eight search categories, scores and weighted edges for data consumers and older links. The explorer derives its own purpose and relationship index from the same snapshot. The daily build regenerates the index. An older atlas, an index with the wrong date or an unavailable compact file triggers local reconstruction from validated metadata.

### Exception inclusion

Repositories below the default star threshold may still be included after local review when they are:

- rapidly growing
- category-defining
- technically influential
- necessary to fill a sparse category

Exception entries are maintained in `data/manual-includes.json`.

## Finding a tool

**용도 찾기** groups the map by coding, automation, conversation and office work, model execution, search and data, images and video, audio, training, evaluation and operations, and learning resources. Unclear cases appear under 기타. The explorer uses one primary task and colour per project. Names, leading descriptions, topics and a reviewed list of exact repository IDs inform the assignment. Some descriptions explicitly list an additional task, such as transcription when taking meeting notes. Such projects can appear in multiple task searches. For descriptions over 4,096 characters the classifier ignores the description and uses only the name, ID and topics. Readers can still expand the complete description. These inferences can be wrong.

A search defaults to **관련도순**. The suggestions and the results use the same match criteria. Exact repository IDs are first, then exact names and aliases, partial names and paths, and owner matches. Topic, purpose, category, language and technology matches share the next rank. Description-only matches come last. Within a group, stars and the repository ID break ties. Description matching uses bounded phrases and skips some negative and comparison statements. A technology confirmed by the description keeps its technology rank. **이름만 보기** narrows both the map and the list to name matches, including recognized aliases. A GitHub URL targets only its exact repository.

**기술 태그** combines selected technologies by intersection. Other filters include language, minimum stars, saved items and **연동 있음**, which keeps repositories with a documented companion. Open a result in that mode to see the companion list first. For example, select 로컬 모델 실행 and LLM, then open Ollama. The companion list can include a chat interface outside those filters. Returning to the list restores the initial selection.

**비슷한 도구** starts with a shared primary task and compatible roles. Shared concrete technologies, topics or operations provide evidence. Supporting terms and distinctive shared words refine the order. A common programming language or broad AI category cannot establish a match on its own. Each tool selects at most ten candidates. The map keeps a pair chosen by either endpoint, so the visible list may be longer. Display ties use stars, then repository ID.

**함께 쓰는 도구** requires a product name mapped to an indexed project and a supporting phrase in a repository description. These can cover integrations, dedicated extensions, documented deployment paths or worked examples. The explorer shows the claim, an excerpt and the reporting repository. Direct pairs take precedence over similarity and are ordered by stars. The list has limited coverage and does not certify compatibility with a particular version. Links under 이어서 할 작업 찾기 open other task searches and make no integration claim.

## Data update

### Daily automated update

The single GitHub Actions schedule requests a refresh daily at the following time. Runner queues, data collection and Pages deployment can delay publication.

- `09:00 KST`
- `00:00 UTC`

The scheduled and manual workflow runs share a queue. After a successful collection, another run on the same Korean calendar day can republish the current snapshot without repeating the search. A missing optional repository is skipped. An incomplete search, invalid snapshot or drop of more than 20% in repository count blocks the update. The Pages workflow tests the app, checks the built revision against main before deployment and compares the published HTML, CSS, JavaScript, icon and data with the build. If a collection input changes before commit, the job stops without replacing newer data. Inspect the failure before manually rerunning the workflow.

The clock shows the snapshot time in Korea. **갱신 대기** means the displayed snapshot predates the latest scheduled time. Stars and other fields reflect individual responses received during collection. When a tab remains visible with overdue data, it checks the small summary every 15 minutes until a new snapshot is available. These checks never start a collection.

A return visit can display one validated public snapshot cached in IndexedDB while the app checks the summary. The cache is keyed by the app path and checked against the current bundle, timestamp and a local checksum. When storage is disabled or the entry fails validation, the app loads the network copy. If the update check fails, the header says **확인 실패** and retains the previously loaded snapshot.

### Activity and star changes

The existing search responses supply the SPDX license identifier, fork count, open issue and pull request total, and last push time. Unknown licenses are kept separate from unclassified licenses. The links in the detail pane open GitHub for commit history, releases and contributors. A push timestamp cannot establish the date of a release.

The collector saves the latest observations and up to 31 Korean calendar days of star counts in `data/activity.json` alongside the three source snapshots. The source repository contains the numeric GitHub repository IDs, timestamps and counts. Older versions may remain in Git history. The Pages build adds the dated facts and two computed differences to the compact and fallback payloads. It leaves out the numeric ID history.

**7일 증가순** and **30일 증가순** compare the same numeric repository ID on exactly those two collection dates, using Korean dates at the start of each run. Actual collection times can vary. A missing day or a new ID has no comparison value. Decreases and zero are valid. Comparable results come first, with ties broken by current stars and name. If none qualify, the list explains the gap and uses current stars. During the transition from the earlier collector, observations from an older snapshot appear separately under the previous record for that URL. They never contribute a change for the missing date.

### Explorer

Press `/` to search. Try `PDF에서 글자 추출`, `LLM 평가` or a repository URL. Use the wheel or zoom buttons, arrow keys and Home to explore. Select a coloured label to focus on a primary use. The overview sizes nodes by stars within each group and samples connections for readability. The detail map centres the selected project, shows up to 12 neighbours per page and enlarges the first few by their order on that page.

Overlapping dots open a short list of nearby repositories with an option to zoom in. Named labels and prominent stars open directly. The result list starts at 24 items per page. Select 8, 24 or 48 near the page controls. A previously shared numbered page without a size still uses its original eight slots.

Bookmarks stay in the current browser. In **저장됨**, use **파일로 내보내기** to save a JSON file containing a version and repository names in `owner/repo` format. **파일 가져오기** previews additions before merging them locally. The app keeps existing entries, ignores duplicates case-insensitively and shows unavailable repositories separately. The transfer limit is 1 MiB, including the merged list. No account or file upload is involved. A detail link omits private bookmark and search state. Owner avatars load from GitHub with initials as a fallback.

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

Use Node 24 and Python 3.11 as in CI. For local development, `npm run dev` reads the checked-in graph. Run the production build and preview to test the activity data and cache. The build verifies the three public source files and the activity history, then generates a compact atlas with a full graph fallback. To perform a network refresh and replace the local snapshot when due, run `npm run update-data -- --if-due`. No API token belongs in the frontend.

## Manual review helper

Generate a local review report:

```bash
npm run review-report
```

The report is written under `local/` and is ignored by git.
