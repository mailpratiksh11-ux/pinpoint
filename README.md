# Pinpoint

Startup jobs on a map. Filter by when a job was posted, the experience it
asks for, role and city, save jobs, and share any filtered view as a link.

```
job-map/
  backend/     Node API: fetches job boards, works out city, role and experience
  frontend/    Vite app: map, filters and job list
  scripts/     dev.mjs runs both together
```

## Run it

Needs Node.js 20 or newer.

```bash
npm run setup     # installs the frontend's packages (the backend has none)
npm run dev       # backend on :4000, frontend on :5173
```

Open http://localhost:5173 for the landing page; the job map is at
http://localhost:5173/map/. The first start fetches jobs, which takes a minute
or two. The backend fetches again every hour; "Fetch latest jobs" in the
page fetches on demand.

### One server, for hosting

```bash
npm run build     # builds the frontend into frontend/dist
npm start         # backend serves the API and the built site on :4000
```

## Put it online

### GitHub Pages (free, no server)

`.github/workflows/pages.yml` fetches the jobs every hour, builds the site
with the job list beside it, and publishes it. Nothing runs between updates,
so it costs nothing.

1. Create a **public** repository on GitHub (Pages is free for public ones) and push this folder to it.
2. In the repository: **Settings > Pages > Source: GitHub Actions**.
3. Open **Actions > Publish site > Run workflow** for the first build (about 5 minutes).

The site is then at `https://<your-user>.github.io/<repository>/`. It updates
itself every hour; the "Fetch latest jobs" button is hidden there.

### Render (one server, fetch on demand)

`render.yaml` runs the backend, which serves the API and the site. In Render:
**New > Blueprint**, pick the repository. On the free plan the server sleeps
when unused and takes a minute to wake.

### Frontend and backend on different hosts

Build the frontend with the backend's address, and allow the frontend's origin
on the backend:

```bash
VITE_API_URL=https://api.example.com npm run build     # frontend
CORS_ORIGIN=https://jobs.example.com npm start          # backend
```

## Backend

| Route               | What it does                                                    |
| ------------------- | --------------------------------------------------------------- |
| `GET /api/search`  | One screen of results for the given filters: total, a page of jobs, filter counts and (with `pins=1`) map pins. Tens of KB, computed in memory in milliseconds. Used by the map page. |
| `GET /api/meta`    | Totals, cities with job counts and the role list; changes only when jobs are updated. |
| `GET /api/jobs`     | All jobs at once (about 1.3 MB gzipped). Used by the GitHub Pages copy, which has no server. |
| `GET /api/summary`  | A few KB for the landing page: totals, top cities and companies, Bengaluru's pins. |
| `GET /api/health`   | When the jobs were fetched and whether a fetch is running.      |
| `POST /api/refresh` | Fetch the job boards now. Within 10 minutes of the last fetch it returns the current data instead. |

### Search pages

The server also renders plain HTML for search engines from the same job data
(`backend/src/seo.mjs`), with canonical URLs, breadcrumb and job-list
structured data, and links into the map:

- `/jobs/` — every city and role
- `/jobs/<city>/` — e.g. `/jobs/bengaluru/`
- `/jobs/<role>/` — e.g. `/jobs/eng-backend/`
- `/jobs/<role>/<city>/` — e.g. `/jobs/eng-backend/bengaluru/`
- `/companies/` and `/companies/<slug>/`

Pages with too few jobs are marked `noindex` and left out of the generated
`/sitemap.xml`. `/jobs/<city>` and `/companies/<slug>` redirect to the trailing
slash form, and the reversed `/jobs/<city>/<role>/` redirects to the canonical
role-then-city URL.

On startup and at most twice a day after a refresh, the server pushes the same
URLs to IndexNow (`backend/src/indexnow.mjs`), which Bing and Yandex read
directly; the ownership key is served at `/<key>.txt`. Google ignores IndexNow
and finds the pages through the sitemap.

Settings, as environment variables:

| Variable                   | Default               | Meaning                                            |
| -------------------------- | --------------------- | -------------------------------------------------- |
| `PORT`                     | `4000`                |                                                    |
| `REFRESH_HOURS`            | `1`                   | How often jobs are fetched                         |
| `REFRESH_COOLDOWN_MINUTES` | `10`                  | Minimum gap between manual fetches                 |
| `REFRESH_TOKEN`            | none                  | If set, `POST /api/refresh` needs header `x-refresh-token` |
| `CORS_ORIGIN`              | `*`                   | Site allowed to call the API                       |
| `FRONTEND_DIST`            | `../frontend/dist`    | Built site to serve, if the folder exists          |
| `SITE_URL`                 | `https://pinpoint.heypratikk.com` | Public origin used in canonical URLs and the sitemap |
| `INDEXNOW_KEY`             | built-in 32-char key  | IndexNow ownership key, served at `/<key>.txt`     |
| `INDEXNOW`                 | `1`                   | Set to `0` to skip IndexNow pings                  |

Set `REFRESH_TOKEN` on a public server, so strangers can't trigger fetches.

### Keep data across redeploys (Dokploy, Docker)

A new container starts with no jobs, so the first visits after a redeploy wait
about a minute while every board is read again; the pages say so and fill in
by themselves. To skip that wait, keep the data folder on a volume:

- Dokploy: app > **Advanced > Volumes > Add Volume**, type **Volume mount**,
  name `pinpoint-data`, mount path `/app/backend/data`.
- Environment: `OFFICES_FILE=/app/backend/data/offices.json`, so office
  lookups survive too. It starts from the copy in the code the first time.

### Ads (Google AdSense)

Off by default: with no AdSense settings there is no ad script, no ad slot and
no cookie notice. To turn ads on, set these on the backend (in Dokploy:
Environment) and redeploy:

| Variable               | Example                    | Meaning                                  |
| ---------------------- | -------------------------- | ---------------------------------------- |
| `ADSENSE_CLIENT`       | `ca-pub-1234567890123456`  | Your AdSense publisher id                |
| `ADSENSE_SLOT_LANDING` | `1234567890`               | Ad unit below the landing page's hero    |
| `ADSENSE_SLOT_LIST`    | `1234567890`               | Ad unit after the 10th and 30th job      |

With `ADSENSE_CLIENT` alone, the server adds AdSense's site-verification tag
and script to every page and serves `/ads.txt`, which is what Google's review
needs. Ad slots appear once their slot ids are set; each is labelled
"Advertisement". A cookie notice links to `/privacy/`. For visitors in the EEA
and UK, turn on AdSense > Privacy & messaging, Google's own consent message.
Ads run only on the server version, not the GitHub Pages copy.

`npm run fetch` fetches once without starting the server.

### Where jobs come from

| System          | API                                                             | Posted date       |
| --------------- | --------------------------------------------------------------- | ----------------- |
| Greenhouse      | `boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true`  | `first_published` |
| Lever           | `api.lever.co/v0/postings/{board}?mode=json`                    | `createdAt`       |
| Ashby           | `api.ashbyhq.com/posting-api/job-board/{board}`                 | `publishedAt`     |
| SmartRecruiters | `api.smartrecruiters.com/v1/companies/{board}/postings`         | `releasedDate`    |
| Workable        | `apply.workable.com/api/v1/widget/accounts/{board}?details=true` | `published_on`    |
| Recruitee       | `{board}.recruitee.com/api/offers/`                             | `published_at`    |
| Breezy          | `{board}.breezy.hr/json`                                        | `published_date`  |
| Shine           | `shine.com/pages/bff/api/v2/search/simple-pure` (site's key)    | `posted_date`     |
| Hirist          | `gladiator.hirist.com/job/search` (site's header)               | `createdTime`     |
| Naukri          | `naukri.com/jobapi/v3/search` (site's public signing key)       | `createdDate`     |
| Foundit         | `foundit.in/middleware/jobsearch` (site's JSON)                 | `createdAt`       |
| Indeed          | `apis.indeed.com/graphql` (mobile app feed)                     | `dateOnIndeed`    |
| Instahyre       | `instahyre.com/api/v1/job_search` (site's JSON)                 | first seen        |
| Glassdoor…      | Google for Jobs via SerpApi (`engine=google_jobs`)              | relative text     |

The posted date is when a job was first published, so "Today" means new today.

### LinkedIn

LinkedIn has no public jobs API. `backend/linkedin.json` lists searches
(`keywords`, `location`, `pages`); `backend/src/sources/linkedin.mjs` reads the
same logged-out search pages a browser sees. That is not an official API and
breaks LinkedIn's terms, so it is best effort: LinkedIn may rate-limit or block
the address, in which case the last successful result for that search is reused
from `backend/data/linkedin-cache.json` (up to a week old).

Edit `backend/linkedin.json` to choose what to search for, for example:

```json
{ "keywords": "software engineer", "location": "Bengaluru, Karnataka, India", "pages": 2 }
```

- `LINKEDIN=0` skips LinkedIn entirely.
- `LINKEDIN_PAUSE_MS` (default `10000`) is the gap between requests.
- `LINKEDIN_DETAILS` (default `0`, max 40) fetches that many job descriptions,
  to read the years of experience; without a description, experience is
  estimated from the title and marked "(est.)".

LinkedIn jobs are grouped under their hiring company, so a company that is also
in `companies.json` keeps its pin.

### Shine

[Shine](https://www.shine.com) (formerly Shine.com) serves its job search from
a JSON endpoint that its own frontend calls with a public client key, and that
endpoint answers plain requests: 100 jobs a page with title, company, the
cities the job is open in, a posted date and an experience range.
`backend/shine.json` lists one search per role; no account or key of your own
is needed.

- `SHINE=0` skips Shine.
- `pages` in `backend/shine.json` is pages of 100 per search: the default two
  pages for five roles reads about 900 jobs a refresh.
- `SHINE_API_KEY` overrides the public key the site ships, and
  `SHINE_PAUSE_MS` (default `800`) is the gap between pages.
- Postings whose employer is shown only as "Confidential" are skipped, since
  they would all collect under one meaningless pin.

### Hirist

[Hirist](https://www.hirist.com) lists Indian tech jobs and answers its own
search from `gladiator.hirist.com/job/search`; a plain request with a
`version: 2` header is enough. `backend/hirist.json` lists one search per role,
100 jobs a page, with title, employer, cities, posted date, experience range and
a work-from-home flag. No key is needed.

- `HIRIST=0` skips Hirist.
- `pages` in `backend/hirist.json` is pages of 100 per search.
- `HIRIST_PAUSE_MS` (default `800`) is the gap between pages.

### Naukri

[Naukri](https://www.naukri.com) is India's largest job board. Its search page
calls `/jobapi/v3/search`, which answers plain requests once it is given an
`nkparam` token. That token is a small bit of text signed with a public key
Naukri ships to every browser — the same approach the MIT-licensed
[JobSpy](https://github.com/speedyapply/JobSpy) project uses. Each result has
the title, employer, posted date, the cities the job is open in, an experience
range and a short description. No key of your own is needed.

`backend/naukri.json` lists one search per role; `keyword` is the role,
`location` is optional, and `jobAge` (days) keeps the list recent.

- `NAUKRI=0` skips Naukri.
- `pages` in `backend/naukri.json` is pages of 100 per search. The 25 searches
  at three pages read up to about 7,500 jobs a refresh, covering engineering
  plus product, design, data, QA, security, sales, marketing, support, finance,
  operations and HR roles.
- `NAUKRI_PAUSE_MS` (default `4000`) is the gap between pages. Naukri
  rate-limits bursts, and answers a too-fast request with `406` (recaptcha).
- `jobAge: 30` matches the map's default "Last month" view, so every job it
  reads is one the page would show.

### Foundit

[Foundit](https://www.foundit.in) (formerly Monster India) renders its search
page in the browser, but the JSON it calls — `/middleware/jobsearch` — answers
plain requests when given a same-origin `Referer`. Each result has the title,
employer, cities, posted date, experience range and listing URL. No key is
needed, and no proxy.

`backend/foundit.json` lists one search per role; `query` is the role and
`location` is optional. Pages are requested with `start` in steps of 100.

- `FOUNDIT=0` skips Foundit.
- `pages` in `backend/foundit.json` is pages of about 100 per search. The 24
  searches at two pages read up to about 4,800 jobs a refresh.
- `FOUNDIT_PAUSE_MS` (default `1200`) is the gap between pages.
- The API returns a few related cards per page, so results are de-duplicated
  by Foundit's job id.
- Placeholder employers ("Confidential", "Not disclosed") are skipped, since
  they would all collect under one meaningless pin.

### Indeed

[Indeed](https://in.indeed.com) blocks its website to server requests, but the
GraphQL feed its mobile app uses (`apis.indeed.com/graphql`) answers plain
requests with the app's API key and `indeed-co: IN`. Each result has the title,
employer, posted date, description and a direct apply URL. No key of your own
is needed.

The feed names only the state, not the city, so `backend/indeed.json` lists one
search per `keyword` and city, and each result is placed in the city searched.

- `INDEED=0` skips Indeed.
- `pages` in `backend/indeed.json` is pages of 100 per search. The 61 starter
  searches cover software roles across ten Indian cities plus product, design,
  data, QA, sales, marketing, support, finance, operations and HR roles across
  the four largest.
- `INDEED_PAUSE_MS` (default `1200`) is the gap between pages.
- `INDEED_MAX_AGE_HOURS` (default `720`, a month) keeps old postings from
  filling the pages.
- `INDEED_API_KEY` overrides the app key, if Indeed rotates it.

### Instahyre

[Instahyre](https://www.instahyre.com) lists software jobs only. Its pages are
Cloudflare-protected, but `/api/v1/job_search` answers plain requests. It
filters by `job_functions` (one id at a time; 10 is Backend Development, 76 is
Other Software Development) and returns 35 jobs a page with title, employer,
city, skills and apply URL. No key is needed.

The feed has no posted date, so each job is stamped with the first time
Pinpoint saw it, kept in `backend/data/instahyre-cache.json` (not committed).
The first run dates everything from that run; later runs keep the original.

- `INSTAHYRE=0` skips Instahyre.
- `pages` in `backend/instahyre.json` is pages of 35 per job function.
- `INSTAHYRE_PAUSE_MS` (default `1500`) is the gap between pages; the API
  answers a burst with `429`, so the reader retries once after a pause.

### Jobfound

`backend/jobfound.json` reads [Jobfound](https://jobfound.org), an aggregator,
from its public JSON list at `jobfound.org/api/jobs`, 100 jobs a page. Jobfound
lists about 5000 jobs; the config keeps the ones whose `country` is India. To
include every country, remove `countries`; to read fewer pages, lower `pages`.

- `JOBFOUND=0` skips Jobfound.
- `JOBFOUND_PAUSE_MS` (default `1000`) is the gap between pages.
- A Jobfound job already on the map (same LinkedIn posting, or the same apply
  URL from another board) is skipped, so it does not appear twice.
- Jobfound gives only the country for some listings (location "India"), so
  those jobs are listed without a map pin.

Not supported: **Workday** and **Darwinbox** refuse automated requests (HTTP
429 and 403), and **Zoho Recruit** has no public jobs feed. Companies hiring
only through those can't be added.

### Glassdoor and other boards (Google for Jobs)

Naukri, Foundit, Indeed and Instahyre are read directly (see above).
Glassdoor still refuses direct reads: it answers server requests with `403`,
and its GraphQL also needs a browser-like TLS fingerprint. Google for Jobs
indexes it, so Pinpoint reads Glassdoor through
[SerpApi](https://serpapi.com) instead:

1. Create a SerpApi account and copy the API key.
2. Set `SERPAPI_KEY` on the backend and redeploy.
3. Edit `backend/metasearch.json` — one `{ "q": …, "location": … }` per search.

`publishers` picks the boards to keep: Glassdoor, ZipRecruiter, Foundit
(Monster India), Instahyre, Cutshort, TimesJobs, Shine, Wellfound, Hirist,
Internshala and Apna by default. The board each job came from is used as its
source name; remove one from `publishers` to drop it, or add another
(LinkedIn, Naukri, Indeed, Monster, Dice, Bayt, BeBee, SimplyHired) if it shows
up in Google's results for your searches. LinkedIn, Naukri, Foundit, Indeed and
Instahyre are left out because they have their own readers.

The reader keeps only postings Google attributes to a listed board, so a
company-board job Google also lists is not added twice. Posted dates come from
Google's relative text ("3 days ago"), so they are accurate to the day rather
than the minute.

- Every successful search costs one SerpApi credit. Results are cached in
  `backend/data/metasearch-cache.json` and reused for `METASEARCH_TTL_HOURS`
  (default `48`), so the four starter queries cost about 60 credits a month.
- `METASEARCH_MONTHLY_CREDITS` (default `200`) is a hard cap on searches per
  calendar month. Once it is spent, the reader keeps serving the cached pages
  and makes no more calls until the month turns. SerpApi's free plan allows
  250, so the default leaves headroom.
- A `401` (bad key) or `429` (plan exhausted) stops the run and keeps the
  cache, instead of retrying every query.
- `METASEARCH=0` skips these boards, as does leaving `SERPAPI_KEY` unset.
- `METASEARCH_TTL_HOURS=0` always asks SerpApi, and `METASEARCH_PAUSE_MS`
  (default `1200`) is the gap between searches.

Cached results are free. Each SerpApi page holds ten listings, so `pages: 1`
is usually right; raise it only for a role with more than ten fresh postings.

### Find more companies

Two lists feed `npm --prefix backend run discover`:

- `backend/boards.txt`: exact boards, one per line as `system board-name Company`.
  The best source is a web search limited to one system's job pages for an
  Indian city, e.g. `site:jobs.lever.co Bengaluru`; the board name is the part
  of each result's address after the domain.
- `backend/candidates.txt`: company names. Board names are guessed from each
  name on Greenhouse, Lever, Ashby and SmartRecruiters. (Workable rate-limits
  callers that ask for boards that don't exist, so it is only used with exact
  names.)

A board is added only when it has jobs in an Indian city. A guessed name can
still belong to a different company with jobs in India (the "stage" board is
KKR, not the Stage app), so check new names in the printed list. Then run
`npm run fetch`.

### Real office pins

After each fetch, every company and city with jobs is looked up once on
OpenStreetMap (Nominatim), one lookup a second, following its usage policy.
A result is used only when OpenStreetMap lists it as an office or building
whose name contains the company's name, within 40 km of the city. Results are
kept in `backend/offices.json`; misses are retried after 60 days.

On the map, solid pins are offices; pins with a dashed edge are placed in the
city area because the office isn't on OpenStreetMap. Exact coordinates in
`companies.json` (below) always win. Set `OFFICE_LOOKUPS=0` to skip lookups.

### How each job is classified (`backend/src/classify/`)

- **Experience** (`experience.mjs`): read from the description ("3+ years",
  "2–5 years of experience"), counting a number only when "experience" or a
  similar word is nearby. "3+ years" is treated as 3–6. When the description
  gives no years, the title gives an estimate (intern 0–1, senior 4–8, staff or
  lead 7–12, director 10+, otherwise 2–5), and the page marks it "(est.)".
  About two thirds of jobs state their years.
- **Role** (`roles.mjs`): about 45 families in 10 groups (for example
  Engineering > Backend, Mobile, DevOps; Sales > Field sales, Deal desk), by
  keywords in the title, then the department. Links can name a family
  (`role=eng_backend`) or a whole group (`role=engineering`).
- **Work mode** (`workMode.mjs`): on-site, hybrid or remote. The job board's
  own field comes first (Lever, Ashby, Workable, SmartRecruiters), then the
  location and title ("Hybrid - New York"), then plain statements in the
  description ("this is a hybrid role"). Otherwise it is "Not stated".
- **City** (`cities.mjs`): location names matched to cities, including aliases
  such as Bangalore and Gurgaon. Jobs naming only a country are listed without
  a pin.

### Add a company

Find its board name in its careers address, such as
`job-boards.greenhouse.io/razorpaysoftwareprivatelimited`,
`jobs.lever.co/meesho` or `jobs.ashbyhq.com/sarvam`, and add it to
`backend/companies.json`:

```json
{ "name": "Meesho", "ats": "lever", "board": "meesho" }
```

To pin a company at an office yourself (this wins over OpenStreetMap):

```json
{ "name": "Razorpay", "ats": "greenhouse", "board": "razorpaysoftwareprivatelimited",
  "offices": { "bengaluru": [12.9352, 77.6245] } }
```

## Frontend (`frontend/src/`)

Both interactive pages are React (no router; Vite builds three entry HTML files).

- `index.html` + `entries/landing.jsx` + `pages/LandingPage.jsx`, `landing.css`: the landing page at `/`
- `map/index.html` + `entries/map.jsx` + `pages/MapPage.jsx`: the job map at `/map/` (filters, list, saved jobs, drawer, phone tabs)
- `components/`: `landing/` and `map/` sections, plus shared `Brand`, `ThemeToggle` and `AdSlot`
- `hooks/`: `useMeta`, `useFilters`, `useSearch`, `useSavedJobs`, `useMapController`, `useUpdateWatcher`, `useTheme`
- `tokens.css`: colours, type and base rules shared by both pages; `pins.js`: pin placement shared by both maps
- `filters.js`: date ranges, experience bands, filter state and the link format
- `map.js`: Leaflet map, pins and clusters; `filterLabels.js`: active-filter tags
- `format.js`, `api.js`, `saved.js`, `links.js`, `styles.css`

Saved jobs are kept in the browser only.

### Shareable links

`/map/?range=7d&exp=3-5&role=engineering,data&city=bengaluru,pune&sort=experience`
(older links that put these on `/` are forwarded to the map)

- `range`: `today`, `24h`, `7d`, `30d` (default) or `any`
- `exp`: `0-1`, `1-3`, `3-5`, `5-8` or `8+`, comma-separated for several bands
- `mode`: `onsite`, `hybrid`, `remote` or `unknown`, comma-separated
- `role`: family ids or group ids, comma-separated
- `city`: city ids (`bengaluru`, `pune`, …) or `remote`, comma-separated for several
- `sort`: `newest` (default), `experience` or `company`
- `saved=1` shows saved jobs only; `q=` searches titles and companies

Map tiles: Esri World Light Gray. Map library: Leaflet with marker clustering.
