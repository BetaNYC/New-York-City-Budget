# Changelog

All notable changes to `@betanyc/nyc-budget-mcp` are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 2.3.2 — Unreleased

### Fixed

- Building the index is much faster: about 16 seconds instead of minutes. One check, that every Open Data
  match names a record in the index, scanned the record table again for each match. It now uses a join. The check, the
  index's data and every answer are the same.

## 2.3.1 — 2026-12-31

### Changed

- Node 22.12 or newer (was 22): a package the MCP SDK now brings in needs it.
- The ZIP check's sentences moved to `src/checkwords.ts`, so the explorer's award page shows the same
  words as `search_disclosure_awards` (#352). The tool's answers are unchanged.

### Fixed

- **Four Council capital amounts that were blank are filled in by BetaNYC.** The t474-a92g snapshot has these
  rows broken, with no amount. They are now read from the Council's own §254 books: FY2020 `E CN817` $170,000 and
  `E CN832` $300,000 (PDF page 39), FY2022 `E CN673` $55,000 (page 34), FY2023 `E CN136` $150,000 (page 11).
  `search_council_capital`, `compare_capital_to_omb` and `search_capital_plan` say so on the rows and sums that
  include them, and `list_available_fiscal_years` lists them; `row_flag` is `amount_filled_by_betanyc_fy<year>_sec254_pdf_p<page>`. The first-year totals rise by $470,000, $55,000 and
  $150,000, and FY2022 `E D001` now matches OMB.
- **Old PDF tables no longer read as missing data (#355).** Installed tables are not refreshed on their own. With
  the October 2026 tables, asking for FY2027 transparency resolutions said the year "is not in the checked
  tables", and a search with no year left it out without saying so. The four PDF tools now say the tables on
  the machine are out of date, which years are missing or changed, and the command that updates them.
  `list_available_fiscal_years` gives the command too. With `NYC_BUDGET_DATA_DIR` set, they say to set it in
  that terminal as well.

## 2.3.0 — 2026-12-29

Moves to BetaNYC's shared module 1.8.0.

### Changed in the answers

- `about_data` with no topic is a short list when the full answer is large, because one AI app showed nothing at all for a large answer. `topic` gives one source in full; `topic: "all"` gives every source in full.
- `whats_changed` with no filter and no limit gives the newest entries that fit in 8 KB. It says how many older ones there are, how many of them are corrections, and how to get them.
- News and new-version notes are shown again on the next answer when the one that had them was over 40,000 bytes. The new-version note says how to update.

### Added

- **Short notes from BetaNYC in copies run on a person's own computer** (BetaNYC/mcp-server#158), from the
  public list [mcp-notices](https://github.com/BetaNYC/mcp-notices). Urgent notes go on every answer, errors
  included, as a last text block. News and new-version notes show once per connection, on the first answer after
  the list has been read, and in `about_betanyc`. `BETANYC_NOTICES` is `all` (the default), `urgent` or `off`;
  `off` makes no request. The list is read in the background, at most once an hour. The data in an answer is
  unchanged.

### Fixed
- **`search_capital_book` answers a broad question in well under a second.** With no filter it took
  up to a minute, and the server answered nothing else while it ran: the PDF tables had no index for
  finding a project in the book's other part. The index is in the tables download, so it
  reaches people with a new `pdf-tables-*` release; the package's own code did not change.

## 2.2.0 — 2026-12-23

### Fixed
- **A `search_capital_plan` funding filter no longer moves the default release.** PV D264 with
  `funding` NON CITY answered from the 2020-01-16 release instead of the newest, 2026-09-28, and
  with that release named it said the line was not in it, though the line is there with CITY
  funding. The default release is now the newest with the line in any funding. When the line is
  in the release but not with the funding asked, the answer says so, shows the funding it has,
  and lists the other releases with the asked funding as history.
- **A unit matched by another year's name no longer says "no word of" the search is in its
  name** when only some words are missing ("special operations" for OPERATIONS). It now says the
  name does not contain every word asked.
- **`search_capital_plan` no longer adds the Council's out-year capital into a report year's
  total.** Section 3 summed every row of a report year's list, so HO D003's FY2027 showed
  $65,878,000: $50,878,000 for FY2027 itself plus a $15,000,000 FY2028 out-year row. Own-year
  and out-year amounts are now totaled apart, as `search_council_capital` and
  `compare_capital_to_omb` already did.
- **`search_capital_plan` refuses filters it cannot apply.** With `project_id`, a `release`,
  `funding` or `budget_line` was dropped without a word and the answer looked filtered. It is
  now refused, by name.
- **A filter on a year that prints no such field says so, never "none found".**
  `search_council_capital` `budget_line` in FY2016 and `project_id` in FY2015, and
  `search_disclosure_awards` `mocs_id` before FY2024 and `od_mocs_id` outside FY2009–FY2021,
  now answer that the field cannot be searched that year (and point to the other MOCS ID
  where it covers the year). Searched across all years, the answer says which years it could
  not cover. The years are read from the index, not hard-coded.
- **An unknown `council_member_id` is said.** In `search_disclosure_awards`,
  `search_schedule_c_awards` and `search_transparency_changes`, a person ID that no row (or
  no crosswalk entry) carries now says the lookup could not be done, instead of reading like a
  Council Member with no awards.
- **`compare_adopted_modified` refuses a unit that spans agencies.** A unit of appropriation
  number repeats across agencies, so `unit: "001"` with no agency added 130 agencies' unrelated
  001 units into one figure. It now lists the matches and asks for `agency`, also when `agency`
  is a word that names several ("borough president").
- **A unit chosen by its name in another year is said.** `unit: "services"` for NYPD FY2025
  answered with OPERATIONS and no reason; that unit is called "SPECIAL OPERATIONS & SUPPORT
  SERVICES" in FY2027. `search_agency_budget` and `compare_adopted_modified` now say so.
- **`search_agency_budget` with `unit` says each agency's figure covers those units only**, and
  `limit` now also stops the agency lines: unit 001 listed all 130 agencies at `limit: 5`.
- **`search_council_capital` `council_district` in FY2018–FY2025 says it cannot be searched**
  those years, and why, instead of "no matching rows".

## 2.1.0 — 2026-11-19

### Added
- **City agency budgets** (#270, #284). A new table in the index, `agency_budget`: every City
  agency's adopted and modified budget by unit of appropriation, FY2017 to the newest adopted
  year, from NYC Open Data's Expense Budget (`mwzb-yiwb`, the committed snapshot in
  `source/agency-budget-qa/`, pulled 2026-11-09). One row per fiscal year, agency and unit
  (7,611 rows). Agency and unit numbers are 3-character text (`040`). Each figure says which
  release it came from.
  - **The year rule is in one place**, `scripts/agency-budget.mjs`. Adopted FY Y is
    `financial_plan_amount` in the June release tagged Y. Modified FY Y is
    `current_modified_budget_amount` in the June release tagged Y+1. It never reads
    `adopted_budget_amount`, which is the year before (the #274 bug).
  - **Missing is not $0.** A unit that is not in a year's budget has no adopted figure (NULL),
    and the newest year's modified figure is NULL until the next June release is out.
  - Figures are **gross**: they include intra-city transfers. OMB's headline totals are net.
  - The browser explorer reads the same table, as small JSON files built from it at build time
    (since #302; the build checks every cell against the table), so the site and this server
    can't disagree. `agency_budget.parquet` is still built, for the parity tests and SQL users.
- **Two tools for City agency budgets** (#285). `search_agency_budget` finds agencies and units
  by number (`056` or `56`) or words from the name (`police`), for one fiscal year, with totals.
  `compare_adopted_modified` gives one agency's or unit's adopted and modified budget and the
  change. Every answer names the release, says the amounts are gross, and says "not in that
  year's budget" or "not yet published" instead of $0. Budgets only: spending questions go to
  `@betanyc/nyc-checkbook-mcp`, and both tools say so.
- `list_available_fiscal_years` reports the agency budget years and the snapshot date.
- **FY2027 transparency resolutions** (#246). `search_transparency_changes` now reaches FY2027:
  Res 0551-2026, 0595-2026, 0652-2026 and 0695-2026 (2026-07-16 to 2026-10-22), 2,808 rows,
  labeled "checked, review in progress", from the next PDF-tables data release.
- **One council member, not a surname, in the PDF tables** (#51). `search_schedule_c_awards`
  and `search_transparency_changes` resolve each row's printed member to a Legistar person for
  its fiscal year, with the same roster and rules the disclosure uses (#72), from the new
  `data/pdf_council_member_crosswalk.csv` (in the npm index as `member_crosswalk`, so it works
  with the PDF tables already installed; no new data release is needed).
  - **`council_member_id`** (new, on both tools): an exact Legistar person ID. It finds one
    person under every label they were printed with (Pierina Ana Sanchez is `Sanchez` to FY2025
    and `P. Sanchez` in FY2027) and never another person (`Levin` 7567 is not `Levine` 7634;
    `Won` 7816 is not `Wong` 7900).
  - **Never guessed.** Where two members of a name served in the year (FY2022 `Barron`, FY2021
    and FY2022 `Diaz`, FY2026 `Sanchez`), the row has no ID and says who it could be. An ID
    search names those rows as "not counted" and how to see them.
  - **Each row** shows its person after the printed name, or why it has none.
  - **The `member` filter** is still a substring match, as before, but the answer now lists every
    printed name and person it blended (`Williams` is Jumaane D. Williams to FY2019 and Nantasha
    M. Williams from FY2023), and, on Schedule C, the rows it matched only in the sponsor or
    delegation column, which are not resolved.
  - Borough delegation labels still match as before and are never a person. Schedule C's
    sponsor column and the capital tools are unchanged.
- **BetaNYC's shared tools and a "What's changed" record** (#310, the workspace's What's changed
  standard, BetaNYC/betanyc-ai-workspace#1637). Three tools from BetaNYC's shared module,
  `src/betanyc-tools.ts`, copied in unchanged: `whats_changed` answers from the repo's new
  `WHATS-CHANGED.md` (filters `since`, `tag`, `limit`), `about_betanyc` says who built the server
  and where to report a bug or ask for a feature, and `about_data` says where the data comes from,
  from the repo's `DATA-SOURCES.json` (below). The server's
  `instructions` now carry the module's. `WHATS-CHANGED.md` is backfilled from this file,
  `DATA-ANOMALIES.md` and the merged PRs back to 2026-07-06, with every correction a reader
  should know about; it ships in the package (copied into `mcp/` by `prebuild`). CI checks it
  (`scripts/whats_changed.py check --base-ref`), and the release workflow refuses to publish
  while its 2.1.0 entry is still "Unreleased".

- **The last 4 capital rows that were ambiguous now match NYC Open Data** (#257). `TF CN90`
  (FY2020) and `E CN884` (FY2022) are each printed twice in the capital book with the same budget
  line, year and amount, on two boroughs, and `t474-a92g` has one row per borough. A full-ID
  bucket with several portal rows now breaks the tie on borough, only where exactly one portal row
  and one of ours have it. All 4 are `same`; no capital row is `ambiguous`. These are PDF-derived rows: the explorer's
  Open Data badges show them, and neither the npm index nor the PDF tables download carries a
  PDF-derived crosswalk row, so no MCP answer changes. The Council questions #239 and #240 are
  still open.

- **FY2018 Council capital, PDF-derived and labeled** (#202). FY2018 had no source: no Council
  workbook, and `t474-a92g` starts at FY2019. Noel Hidalgo decided every review flag of the checked
  FY2018 capital supporting-detail book (§254) on 2026-11-13 (`accepted_as_printed`, all 50), and
  that family-year is now `closed`. Its Part I (1,485 projects, $575,000,000 for FY2018, tying to
  the book's printed total) is in `search_council_capital` as `source_kind = pdf_capital_sd`: every
  FY2018 row and source line says "PDF-derived", the book prints no council district (a district
  filter never matches FY2018), and the sponsor is printed in upper case. `list_available_fiscal_years`
  now says where FY2018 comes from instead of calling it missing. FY2018 is not in
  `compare_capital_to_omb` (OMB's dataset starts at FY2019). The package's index still reads no
  PDF: the rows come from `data/capital/council_capital_awards.csv`, and FY2018's provenance from
  `data/pdf_years.csv`. 18,412 capital rows in all (was 16,916).

- **Grantee ZIPs settled by the street address** (#247). Rows the Census check could not settle are
  now checked against the City's own address file (DCP's normalized PAD, release 26c), offline: no
  geocoding service was called. A row changes only where its mailing address matches exactly one
  NYC address whose ZIP agrees with what was printed. 25 of the 32 `ambiguous_extra_digit` rows are
  now **`repaired_by_address`** (the zip is that address's ZIP, one of the candidates), and 16 of
  the 31 `state_mismatch` rows are **`nyc_address_confirmed`** (the address and ZIP are in NYC; the
  printed state is wrong). The other 22 are unchanged. `zip_status` takes the two new values, and
  the `zip` filter now finds the 25 repaired rows. Nothing printed changed, and no amount.

- **`search_capital_plan`: when a capital budget line's money is planned to be committed** (#250;
  plan in `docs/plans/2026-11-13-250-capital-plan-and-cpdb.md`). Three NYC Open Data datasets join
  the index, each from its committed snapshot, checked against its manifest: OMB's Capital
  Commitment Plan (`2cmn-uidm`, all 32 releases 2016-04-26 to 2026-09-28, 60,738 rows, in
  **thousands of dollars** as published; table `capital_plan`), and DCP's Capital Projects
  Database, version `fisa_2026` published 2026-08-24 (`djxg-kcfi`, 41,277 planned commitments;
  `fi59-268w`, 12,929 projects, newly pulled; tables `cpdb_commitments`, `cpdb_projects`,
  `cpdb_codes`), with `capital_plan_sources` naming each file, hash, unit and version. For a
  budget line the tool shows the plan for a release (default the newest) and every release with
  the line; CPDB's commitments on the line by fiscal year and project; each project's own totals,
  always the whole project's; and the Council's rows on the line, apart. `project_id` shows one
  CPDB project on every line. No figure from one source is added to another's. CPDB's unit is not
  stated by DCP: BetaNYC checked that it is dollars (CPDB's City totals are OMB's thousands times
  1,000), and the index build stops if that check fails. `list_available_fiscal_years` reports the
  plan's releases and CPDB's version. The index grows from 52.8 MB to 72.9 MB (17.5 MB
  compressed). Fourteen tools in all.
- **`about_data` answers from `DATA-SOURCES.json`** (#329, BetaNYC's about-data standard). The
  new file at the repo root lists the 12 sources the tools serve: the Council's expense disclosure
  and capital workbooks, their Internet Archive copies, Open Data `t474-a92g`, the checked FY2018
  §254 book, the PDF tables download, City agency budgets (`mwzb-yiwb`), OMB's capital budget
  (`46m8-77gv`) and commitment plan (`2cmn-uidm`), CPDB (`djxg-kcfi`, `fi59-268w`) and the
  member crosswalk. For each: who publishes it, what BetaNYC changed, which of the three answers
  on whether it is official it gets (none is an official record: BetaNYC modified or produced
  every source), where to check a figure and report an error, and how current it is. The dates are read at run time (`src/freshness.ts`) from the
  index or the installed PDF tables, never typed into the file; the index now records when the
  Legistar index behind the member crosswalk was built (`meta.member_roster`). The package ships
  the file (copied in by `prebuild`), and `test/about-data.test.js` fails when a tool has no
  source. The shared module is now 1.4.0 (`src/betanyc-tools.ts` and `scripts/whats_changed.py`,
  copied in unchanged), for its three answers to "is this data official?" (BetaNYC/betanyc-ai-workspace#1672). `viz/data.json` is the DCAT-US
  catalog generated from the file; CI checks both.

### Changed (BetaNYC's MCP practices, epic #334)
- **Every tool says it only reads** (#336). Each tool in `tools/list` now carries `annotations`:
  `readOnlyHint: true`, `openWorldHint: false` (every tool answers from data on this machine:
  the shipped index or the downloaded PDF tables) and a title of its own, through the shared module's
  `annotateTools`. Each tool sets `title` (copied to `annotations.title`) in plain words, such as
  "Compare Council capital to OMB" and "Search the Council's Schedule C awards"; before, titles were built from
  the tool names ("Compare capital to omb"). `test/annotations.test.js` fails on a tool without
  them, or with a title built from its name.
- **A size budget for the tool list** (#342). `test/tool-size.test.js` caps the `tools/list` JSON
  plus the server instructions; a raise is recorded in the test with its date and reason.
- **The PDF tables download times out and retries politely** (#337). Every request names the
  package, its version and the repo in its User-Agent (`nyc-budget-mcp/2.1.0 (+https://github.com/BetaNYC/New-York-City-Budget)`);
  it gives up after 30 s with no answer, or 30 s with no data in the middle of a file (there is no
  cap on a whole file, which is tens of MB on a slow line); and a 429 or 5xx is tried up to three
  times, waiting what `Retry-After` asks (at most 30 s), else 1 s then 2 s. A connection that fails
  before any answer (`fetch` itself rejects: refused, reset, DNS) is tried again the same way,
  within the same three tries; a request stopped by its own timeout is not. Before, a server that
  stopped answering hung the download for good. `src/version.ts` now holds the package version for
  the server and the download. `test/upstream.test.js`, against a local server and, for dropped
  connections, a stubbed `fetch`.
- **Errors are plain sentences** (#341). A wrong argument type (`fiscal_year: "2025"`) used to return
  zod's JSON issue list; it now says which parameter and what it expects. Every failure goes through
  the shared module's `toolError`, which drops stack-frame lines. `test/errors.test.js`.
- **Every data answer links its source and dates it** (#338, #339). `compare_capital_to_omb` now
  links OMB's dataset (`https://data.cityofnewyork.us/d/46m8-77gv`) and says when BetaNYC retrieved
  each compared year of the Council's list; `search_capital_plan` links `2cmn-uidm`, `djxg-kcfi`
  and `fi59-268w`, and its project list says to raise `limit` to see more (#340), as the OMB
  comparison now does too ("raise limit (max 500) to see more lines"). `list_available_fiscal_years`
  now links each dataset it reports on (see the Sources block below); before, its only link was the
  GitHub repo. `test/provenance-lists.test.js` checks every data tool for a link to the data's own
  source (the repo's link does not count; no tool is exempt) and a date, and every list tool for
  "showing N of M", its cap and how to see more.
- **Every data answer says what BetaNYC did to its data, in `about_data`'s words** (review of
  #349). Each answer that has data now ends with a "Sources (as about_data gives them)" block: one
  line per source the tool answers from, as `DATA-SOURCES.json` lists it, with `about_data`'s own
  sentence ("BetaNYC modified this data: … This copy should not be considered the official record.
  Official record: …, link", or "BetaNYC produced this. It is not an official record." for the
  member crosswalk). Before, an answer named its sources ("Source: NYC Open Data mwzb-yiwb …")
  without saying BetaNYC changed them, while `about_data` said it did. The block is built from the
  file (`src/sources.ts`), so `list_available_fiscal_years` now links every source its years come
  from, including the Internet Archive copies and the FY2018 book on Legistar, which its typed-in
  list left out. Every existing source line, link and date is kept. An error answer has no block.
  `test/provenance-lists.test.js` checks every data tool against `about_data`, and that an answer
  names no source the file does not list for it.
- **Behavior change: no local path in a tool answer** (review of #349). The PDF tables' data folder
  is under the person's home folder by default, so its path holds their username. A broken tables
  file, a failed download, "how to add them" and any other failure now say "the PDF tables file in
  this server's data folder" or "this server's data folder" instead of the path, and pass a caught
  error on as one plain line of at most 300 characters (1,000 for the server's last-resort catch),
  through the shared module's `errorSummary`. The `download` command still prints the path on the
  terminal, where the operator needs it. `test/pdf-tools.test.js`, `test/errors.test.js`.
- **Text shared by several tools is said once, in the server instructions** (#344). The
  text-matching rule (#259) was in six tool descriptions and, longer, in six `whole_word`
  descriptions; it is now in the instructions, and each of those tools and its `whole_word` keeps
  the rule in one self-contained line, with no "see the instructions", because some AI apps never
  show a model the server instructions. The tool list plus instructions went from 49,958 to 45,244
  characters (about 1,200 tokens less every turn) and the size budget was lowered to 46,500; the
  titles and self-contained hints bring it to 46,420, still within it. `test/instructions.test.js`.
- **A test that stdout carries only protocol** (#343). `test/stdout.test.js` starts the built
  server over stdio and checks every stdout line is a JSON-RPC message.
- **An evaluation set** (#345). `eval/questions.json`: twelve questions with known answers
  worked out from the repo's own files; `npm run eval`; results in `eval/runs/` (a later run on
  the same day gets its own file). It tests the answers of the named tools, not whether a model
  picks the right tool. Q10's check was corrected after its first run, and Q03's (`"36"`) and
  Q04's (`"differ 1"`) were made specific after review; each question's `note` says so.
  `test/eval.test.js` runs it.
- **Behavior change: "PDF tables not installed" is an error** (review of #349). When a PDF tool
  (`search_schedule_c_awards`, `search_transparency_changes`, `search_capital_book`,
  `search_terms_conditions`) has no tables (not installed, still downloading, a failed download or
  an unusable file), its answer is now `isError: true`. The text is the same plain explanation of
  how to add them, with no "Error:" prefix. A client that treated that answer as data should
  treat it as a failed call. `test/pdf-tools.test.js`.
- **Shared module 1.5.2** (#335; `src/betanyc-tools.ts` 1.5.2 and `scripts/whats_changed.py` 1.4.1,
  copied in unchanged from BetaNYC/betanyc-ai-workspace; `betanyc-tools.ts` is that repo's commit
  bbc1671a, raw file sha256 `bcc117e77c16479cca3f5cc96cf66984e821f12599cb6f4533d05dbcd18b2b33`,
  stamp on its line 2 `eb29cbfb9f6cf4198f84e558e07c7b70cd19b243f292799c8912a39f9479c9aa`, which is
  the hash of the file without that line). It adds the helpers above; the three shared tools
  answer as before. 1.5.1: `assertEveryToolAnnotated` requires `readOnlyHint: true`, a boolean
  `openWorldHint` and a title; `annotateTools` lets a tool's own declared `openWorldHint` win;
  `provenance()` gives a live answer's time in New York to the minute, labels a live `asOf` as the
  data's own date and adds `as_of_kind` and `retrieved_at`, and refuses links with a username or
  password and names with control characters; `toolError` ignores secrets under 8 characters.
  1.5.2: `toolError` drops real stack-frame lines from the caller's message too and caps it at
  1,000 characters; `errorSummary(err, max = 300)` gives the first plain line of an unknown error
  (this server uses it for every caught error a tool answer carries); `provenance()` takes an
  optional `changedByBetanyc` and then says so in `about_data`'s sentences. This server does not
  call `provenance()`: its answers build their own source lines, and their Sources block uses
  `officialWording`, the function `about_data` uses.

### Fixed
- **The ZIP check read as if it confirmed the address** (live check, 2026-11-19).
  `search_disclosure_awards` printed `zip 11691 (valid: a 2020 Census ZCTA)` on the same line as
  the Council's address. That ZIP is printed by the Council for the Fund for the City of New York's
  Manhattan address (121 Avenue of the Americas; 11691 is Far Rockaway) on its FY2026–FY2027 rows,
  and "valid" only meant the ZIP is a 2020 Census ZIP area in the row's state. Each row now shows
  the address exactly as printed, labeled as the Council's, and BetaNYC's check on a line of its
  own that says what it tested: for `valid`, `padded`, `trimmed` and `repaired_extra_digit`,
  "not checked against the street address". The caveat says a wrong ZIP can pass the check, and the
  `zip_status` filter's description says the same. The data is unchanged: the printed ZIP, the
  derived `zip` and the `zip_status` values (the filter's and the CSVs') stay as they are.
  `test/disclosure.test.js` fails if the check shares the address line, is not named as
  BetaNYC's, or shows "valid" outside `zip_status=valid`.
- **Two source labels in `DATA-SOURCES.json` did not match the tools** (review of #349).
  `search_schedule_c_awards` says whether each row is in the disclosure spreadsheet
  (`disclosure_status`), but `about_data` did not list the disclosure for it; it now does. (The
  Internet Archive copies are not listed for it: they hold disclosure years FY2009–FY2012, and
  Schedule C is served from FY2018.) The PDF tables' entry said they add each Terms and Conditions
  unit's adopted amount from NYC Open Data mwzb-yiwb; `search_terms_conditions` serves no such
  amount, so the entry now says the conditions are served as printed, with no unit amounts.
  `viz/data.json` is regenerated.
- **2.0.6's note overstated who was affected.** It said "If you quoted a T&C unit amount from this
  server, check it again." The server never had those amounts: neither the package's index nor the PDF
  tables download carried a `terms_unit` crosswalk row, so no answer was affected. Only the
  explorer's Terms and Conditions page showed them, from 2026-10-23 to 2026-11-10. The reader-facing account is in `WHATS-CHANGED.md`.

## 2.0.6 — 2026-11-10

### Fixed
- **T&C unit amounts were one fiscal year late** (#274). The Open Data crosswalk gives each
  unit of appropriation named in a Terms and Conditions condition its adopted amount from NYC Open
  Data `mwzb-yiwb` (`portal_value` in `open_data_crosswalk`, family `terms_unit`). For fiscal
  year Y it summed `adopted_budget_amount` in the June release tagged Y, but in that release
  that column is FY Y−1's adopted budget. It now sums `financial_plan_amount`, which is FY Y's.
  1,344 of 1,376 amounts changed; no match status changed. Example: DOE unit 401, FY2017, was
  $5,844,620,680 (the FY2016 figure) and is now $6,164,926,031. Every changed amount that can be
  cross-checked (1,048) equals `adopted_budget_amount` in the next year's release. If you quoted
  a T&C unit amount from this server, check it again.

## 2.0.5 — 2026-11-09

No change to the tools or the data. This release exists so npm carries `mcpName`, which the
official MCP Registry requires before it will list the server.

### Added
- **`mcpName`** (`io.github.BetaNYC/nyc-budget-mcp`) in `package.json`.
- **`server.json`**, the MCP Registry listing, next to `package.json`. `release.yml` now stops
  before `npm publish` if its version or name is out of step with `package.json`, and a new
  `publish-mcp.yml` sends it to the registry after a successful release.
- **`glama.json`** at the repository root, so BetaNYC can claim the server on Glama.

## 2.0.4 — 2026-10-25

### Changed
- **Short text-filter terms match whole words** (#259). Every text filter matched a substring,
  so a short term matched inside unrelated words: `search_schedule_c_awards` with EIN 132612524
  and organization `AI` returned 34 rows, one of them the "AI Training Program" wanted and the
  rest "Jamaica" and "AIDS" rows. Now a term of 3 or fewer letters and digits matches only where
  it is not inside a longer word (that search returns the one row, $20,000), and longer terms
  keep substring matching (`Fellow` still finds "Fellowship"). Case and accent folding are
  unchanged, `%` and `_` stay literal, and exact filters (EIN, IDs, budget line) are unaffected.
  Identifier filters (`project_id` on `search_capital_book`, `resolution_number` on
  `search_transparency_changes`) always stay substrings, so ID fragments such as `CC1` still match.
  The matching runs in SQL, so totals cover exactly the rows matched.

### Added
- **`whole_word`** on the six tools with free-text filters (`search_disclosure_awards`,
  `search_council_capital`, `search_schedule_c_awards`, `search_transparency_changes`,
  `search_capital_book`, `search_terms_conditions`; `compare_capital_to_omb` has none). `false`
  matches every name and prose filter in the call as a substring, `true` as whole words. When a filter
  matched as whole words, the answer says which and how to ask for a substring.

## 2.0.3 — 2026-10-24

A data and accuracy release from epic #244. No tool is added or removed. The package's data
changed, so the version moves (the "merged ≠ shipped" guard).

### Changed (in the package)
- **Capital rows matched to NYC Open Data on the full project ID** (#198, PR #254). The Open Data
  crosswalk dropped the agency code from capital project IDs, so different agencies' projects
  with the same number looked ambiguous. Matched on the full ID, 13 more capital book rows now
  equal their `t474-a92g` row: FY2019 +2, FY2020 +11. Four rows stay ambiguous: two pairs
  that print the same ID, line, year and amount twice (#257).

### Changed (in the optional PDF tables download)
The new tables release, `pdf-tables-2026-10-24-260d16e`, carries these fixes. Run
`npx @betanyc/nyc-budget-mcp download --pdf-tables` to get them.
- **Schedule C checks** (#192, #193, PR #252). The ink check now covers the first row of tables
  with no header row. Rows with no drawn column lines are checked again through columns found in
  the page image. About 6,100 FY2018–FY2024 rows now say a column check confirmed them. No
  amount, EIN or name changed.
- **Transparency resolutions** (#196, #197, #204, PR #255).
  - FY2026 Reso 02 p.114 had text drawn over text. It now reads cleanly and goes to review.
  - Review items get page pictures without crashing.
  - Rescission origins now come from the checked Schedule C instead of the retired CSVs: 879
    FY2018–FY2023 rows changed origin. No amount or EIN changed.
- **Review decisions** (#194, #195, PR #253). `needs_info` no longer counts as decided. Such an
  item may close 30 days after its Council question was sent (`data/council_questions.csv`), and
  an answered question blocks until the answer is recorded. The decisions file is the one record.

## 2.0.2 — 2026-10-23

**Adds four tools** over the checked tables read from the Council's budget PDFs, and an optional
download of those tables (and the PDFs) from this repo's GitHub Releases. Nothing is removed. 2.0.1
was built but never published, so this release carries everything since 2.0.0; the notes below
that say "version stays 2.0.1" were written while it was unpublished. Adding tools is a minor
change in semver terms; the maintainer chose 2.0.2 (epic #190, W11 #220).

### Changed (plain words for checks and Council questions, 2026-10-23: epic #190, P3-A)
- **Review notes in plain words.** Each review entry's note is now one plain sentence for its
  check (`src/checkwords.ts`, one table shared with the explorer), with the parts of the row it is
  about ("Two readings of the page (the PDF's text and its image) split this row differently.
  Part of the row: organization name, EIN."). The reviewers' shorthand stays in the data. A row with review
  entries also lists its other flags in plain words ("how this row was read: ..."). No check code
  is ever shown.
- **Questions to Council Finance** come from `data/council_questions.csv` (a new
  `pdf_council_questions` table in the PDF tables download; `src/questions.ts` words them, shared
  with the explorer). A review entry a question covers says "Open question (not yet sent)", "Question
  sent to Council Finance on <date>", the same with ", no answer yet" (30 days or more), or the
  answer with its date. A `needs_info` entry no question covers says "Still being checked". The
  capital book's Part II series and borough codes A and C carry their question's status. This
  replaces the `detail.question_sent` field nothing wrote, and the "question sent to Council
  Finance" label on the MA series, which claimed a question had been sent when none had.
- **The capital book's Part II series is read from the reader's config**
  (`config/capital_sd/fyYYYY.toml` `[part2_only]`, loaded as `pdf_capital_sd_series`), not
  hardcoded as "MA": FY2026's series is "MM" on "0N" lines, so its 39 MM rows are the series
  (`part_ii_only_series`, was `part_ii_only_ma`: 3) and its three MA rows are not.

### Added (the checked PDF tables, 2026-10-22: W3 #212, W5 #214, W6 #215)
- **Four tools**: `search_schedule_c_awards` (with each row's `disclosure_status`),
  `search_transparency_changes`, `search_capital_book`, `search_terms_conditions`. They serve the
  family-years `data/pdf_years.csv` lists as `reviewed` or `closed` (all 36 are `reviewed`
  today), never the old parser's output; FY2008–FY2017 answer "not available yet". Every row
  carries its status label ("checked, review in progress" / "checked and reviewed"), flags,
  review entries (decision and note where decided; `needs_info` labeled as an open question, or
  with the date sent once 30 days have passed), hidden text in its own labeled line, the #209
  fields, and the three links from `src/rowlinks.ts`, the GitHub one at the commit the tables
  were built from. "No dollar amount" rows are counted, never summed; sub-awards are listed under
  their award, never counted; the capital book's total is Part I's (Noel Hidalgo, 2026-10-23), with Part II as
  "of which … went to non-city groups" and the rows printed only in Part II listed apart, never
  added; reductions are counted on their own. Filters,
  order and totals follow the explorer's search (PR #224): an EIN also matches the fiscal
  conduit's EIN.
  `search_disclosure_awards` is unchanged and separate.
- **The optional download** (`src/pdfdata.ts`): `npx @betanyc/nyc-budget-mcp download
  --pdf-tables [--pdfs] [--from <manifest>]`, or `NYC_BUDGET_PDF_DATA=on` (or `pdfs`) to download
  in the background on start. From this repo's newest `pdf-tables-*` GitHub Release (the first,
  `pdf-tables-2026-10-23-5bab77c`, was published 2026-10-23 by W7 #216) or `NYC_BUDGET_PDF_DATA_URL`; every file checked against the
  manifest's size and sha256; installed in a per-user folder (`NYC_BUDGET_DATA_DIR`), never
  `node_modules`. Until it is installed, the four tools say how to add it.
- **`scripts/build-pdf-release.mjs`** builds the release assets locally (`pdf-tables.db.gz`, the
  manifest, optionally the PDFs); the format is in the README. About 17 MB to download, 115 MB on
  disk; the PDFs are 141 MB more.
- `list_available_fiscal_years` reports each PDF family-year's status, and whether the download
  is installed. The `REMOVED_TOOLS` notes for `search_awards`, `search_transparency_resolutions`,
  `search_capital_projects` and `get_terms_conditions` point at the new tools.

### Fixed (2026-10-23, review of #226)
- **The download leaves nothing behind.** A failure after the tables were staged (a PDF that
  fails its sha256 under `--pdfs`) removed only the PDF's temp file; the 116 MB staged tables
  stayed. Every temp file is now removed whatever fails, and a download first removes temp files a
  killed download left (`*.download-<pid>`, `*.verified-<pid>` of a process that is gone).
- **`NYC_BUDGET_PDF_DATA=pdfs` with a release that carries no PDFs** downloaded again on every
  start. The install now records that PDFs were asked for; such a release counts as done.
- A file larger than its manifest says is stopped as it arrives (packed and unpacked); plain
  `http:` is refused except on this machine; one download at a time per folder
  (`pdf-tables/download.lock`, taken over when its process is gone); a rename refused because
  another server has the file open counts as done when that file is already this release; a
  running server picks up a newly installed file (and forgets an old failure) without a restart.
- **GitHub links only at a commit GitHub has.** `build-index.mjs` records `source_commit` for PDF
  rows only when that commit is on `origin/main` and `data/` and `source/` are clean, else none
  (`not_on_main`, `dirty: …`); `--allow-local-commit` (tests, local trials) skips that and records
  `source_commit_scope: local`. The check moved to `scripts/source-commit.mjs`, with its own test.
- **As the public explorer (#224):** review entries are shown as "N things to check on this row",
  each note with its decision in plain words; no check id, no severity, no suggested decision
  (the download withholds `pdf_review_suggestions`). Transparency totals keep City-agency lines
  (`agency_side = 1`) apart from money to or from organizations.

### Changed (2026-10-22)
- **The package's index never holds PDF rows.** `npm run build-index` (and so `prepare`) runs
  `build-index.mjs --spreadsheet-only`: no PDF family loads, closed or not. `data/budget.db` stays
  about 51 MB. The script's default (closed families load) is unchanged for the explorer's build.
- Every index records `source_commit` (`git rev-parse HEAD`, or `NYC_BUDGET_SOURCE_COMMIT`) and
  `source_commit_check` (`pdfs_match` only when every cited PDF has the same bytes at that
  commit; otherwise no GitHub link is built), and `pdf_years_listed` (every family-year and its
  status, so the package can report them without the download).
- Tests: `no-pdf-data.test.js` is replaced by `shipped-data.test.js` (the package's index and
  tarball, still strict), and `pdf-families.test.js` drops "no tool reads a pdf_* table" for the
  serving rules; new `pdf-tools.test.js` (labels, gate, hidden text, links, sums, parity with the
  explorer's queries) and `pdf-download.test.js` (local HTTP server only).

### Changed (PDF family config, 2026-10-22: schema fields decided in #209, W8 #217)
- **New columns in the reviewed-PDF tables, every year, blank where the PDF prints none.**
  `pdf_schedule_c`: `program_or_subheading` (+ `_raw`; FY2018–FY2022's "Program"/"School"
  column and FY2021's sub-headings, so `purpose` holds only a printed purpose),
  `review_not_completed` (the `*` mark, FY2019 and FY2018: 1 printed, 0 not), the four
  `fiscal_conduit*` columns (FY2018) and `read_from_page_image`. `pdf_transparency`: the four
  `fiscal_conduit*` columns (no longer `optional`), `amount_kind` (`no_dollar_amount` for the
  Beating Hearts rows, whose amount is NULL, so every `SUM` skips them) and
  `read_from_page_image`.
- **A new table, `pdf_schedule_c_subawards`** (`fyNN_sc_subawards.csv`): the Jobs to Build On
  partner lists (FY2019, FY2018; 28 rows, $4,463,500 each year), each row linked to its award by
  `parent_award_id` and never counted in an award total. Header only in the other years.
- No tool reads any `pdf_*` table yet, and the MCP's own index loads only `closed` years (none),
  so answers do not change. Version stays 2.0.1: it is not published.

### Added (row links, 2026-10-22)
- Added `src/rowlinks.ts`, one builder for a PDF row's links (#210). It returns the explorer
  source-view link, the GitHub page and raw download at a given commit, and the publisher's copy
  when a manifest has the same sha256 (otherwise null). The explorer imports it from `dist/`. No
  tool uses it yet (#212).

### Changed (PDF family config, 2026-10-22)
- **`scripts/pdf-families.mjs` lists the FY2025–FY2018 decisions files (GitHub #104–#111).**
  Every family-year in `data/pdf_years.csv` now has its decisions file path (header-only until a
  person decides items). All those years are `reviewed`, not `closed`, so this index loads none of
  their rows; only the explorer's `--include-reviewed` build shows them. Version stays 2.0.1: it
  is not published, so the version guard passes.
- **A column only some years carry no longer stops the build.** FY2019 capital (an Excel print)
  adds `council_district`, `description` and `description_raw`; FY2018 transparency adds four
  `fiscal_conduit*` columns. They are declared `optional` in `pdf-families.mjs` and load blank in
  other years; any other column difference is still a stop.
- **`scripts/open-data.mjs` reads the FY2025 capital keys that carry a place**
  (`pdf|2025|HN CN018|p51r3|2025`, from `code/build_open_data_crosswalk.py`, where the PDF prints
  one SUB ID on two Part I rows). The place goes in `record_part`; the build used to stop on it.

### Added (index, 2026-10-21)
- **Is each record on NYC Open Data?** `scripts/open-data.mjs` loads `data/open_data/`
  (`code/build_open_data_crosswalk.py`, plan `research/2026-10-21-open-data-tracking/PLAN.md`) into
  `open_data_crosswalk`, `open_data_coverage`, `open_data_datasets` and `open_data_rules`. Every row
  must name a record the index holds, or the build stops. Rows about PDF-derived records (T&C
  units, §254 rows) follow the PDF gate, so this index carries none of them. The index grows
  about 11 MB (41 MB → 52 MB). **No tool reads these tables yet** (`test/open-data.test.js`); the
  explorer shows them. Version stays 2.0.1: it is not published, so the version guard passes.

### Changed (index)
- **The index build reads `data/pdf_years.csv` and serves closed rows only (GitHub #102).**
  `scripts/build-index.mjs` creates the reviewed-PDF tables (`pdf_years`, `pdf_capital_sd`,
  `pdf_capital_sd_orgs`, `pdf_capital_sd_totals`, `pdf_terms`, `pdf_terms_units`,
  `pdf_terms_fsr`, `pdf_schedule_c`, `pdf_schedule_c_categories`,
  `pdf_schedule_c_initiatives`, the derived `pdf_sc_disclosure`, and `pdf_review`), configured
  in `scripts/pdf-families.mjs`. A family loads only when its status in `data/pdf_years.csv` is
  `closed`. None is yet (FY2027 capital §254, Terms & Conditions and Schedule C are `reviewed`), so
  the shipped `data/budget.db` has these tables empty.
- **No tool reads them.** `test/pdf-families.test.js` builds an index with the reviewed rows and
  requires every tool's answer to be identical to the default index's; it also checks that no
  `src/` file names a `pdf_` table. `test/no-pdf-data.test.js` allows the `pdf_*` tables only
  with zero non-closed rows.
- **`--include-reviewed --out <file>`** builds a separate index with the `reviewed` families, for
  the explorer's local or demo build. It refuses to write `data/budget.db`.
- `pdf_sc_disclosure` pairs Schedule C rows with the disclosure by a line-for-line port of
  `code/schedc/disclosure.py` (PR #125); the build stops if the port disagrees with the promoted
  file on any row.

### Related, not in the package
- **Budget explorer (2026-10-20).** `viz/explorer/` is an in-browser explorer (DuckDB-WASM over
  Parquet) for exactly this server's data, published at
  `betanyc.github.io/New-York-City-Budget/explorer/` and linked from the Pages notice. Its data
  build runs `scripts/build-index.mjs` and exports `data/budget.db` to Parquet; it never parses a
  CSV. A new CI job runs a parity test: per fiscal year, row counts and dollar totals (by status
  for the disclosure, by year for capital), every row and column, and the explorer's queries
  against `searchDisclosure`, `searchCapital` and `compareCapitalToOmb` must all agree with this
  index. `deploy-viz.yml` now builds the site (index, data, tests, app) instead of publishing
  `viz/` as-is, and also runs on `data/**`, `mcp/scripts/**` and `mcp/src/fold.ts` changes.
  Nothing in the package changes.
- **Explorer, reviewed PDF data (2026-10-20, GitHub #102).** `npm run data -- --include-reviewed`
  (local or demo builds only; the public deploy never passes it) adds the FY2027 Schedule C, capital
  §254 and Terms & Conditions tables, labeled "checked, review in progress", with a PDF viewer that
  highlights each row. Nothing in the package changes.

## 2.0.0 — 2026-10-17

2.0 rebuilds the server on **structured sources only**: the NYC Council's expense funding
disclosure spreadsheets and its capital designations (the Council's capital workbooks and NYC
Open Data), with a by-budget-line comparison to OMB's adopted capital budget. Everything
extracted from the adopted-budget PDFs, and every tool built on it, is retired. The retired data
stays in the repository for history; none of it is in the package.

**What upgrading means.** The last published version is 1.3.1. 1.4.0 and 1.5.0 were never tagged
or published, so 2.0.0 follows 1.3.1 directly and supersedes both: 1.4.0's appendix rows are
retired with the rest of Schedule C, and 1.5.0's `search_disclosure_awards` ships here (its
notes are folded in below and kept, as written, in the 1.5.0 entry).

### Breaking changes
- **Node 22 or newer is required** (`engines` was `>=18`). Node 18 and Node 20 are past end of life. CI now tests Node 22 and 24.
- **Six tools removed.** Calling one returns an error that names its replacement, or, for the
  three with none, says so and points to where to look instead.

  | 1.x tool | In 2.0.0 |
  |---|---|
  | `search_awards` | `search_disclosure_awards` |
  | `get_awards_by_ein` | `search_disclosure_awards` with `ein` |
  | `search_capital_projects` | `search_council_capital` |
  | `search_transparency_resolutions` | No replacement tool yet; the error points to `nyc-council-mcp` (Finance `modification` items), the disclosure rows and the PDFs |
  | `get_terms_conditions` | No replacement tool yet; the error points to the Terms and Conditions PDFs in `source/FYNN/` |
  | `get_legistar_link` | Removed; use `nyc-council-mcp` for Legistar records |
  | `list_available_fiscal_years` | Kept, rebuilt on the structured datasets |

- **`get_legistar_link` is removed, not rewired**, because it depends on the PDF documents: its
  crosswalk (`data/combined/legistar_crosswalk.csv`) is keyed on the adopted-budget PDFs
  (`document_type` schedule_c / capital_a / capital_b / terms_conditions / transparency_reso,
  `local_file` a PDF path), which 2.0 no longer serves, and 10 of its 255 rows are researchers'
  `candidate` anchors (FY2009–FY2014 Schedule C, FY2015–FY2018 Terms & Conditions) rather than
  verified links. A Legistar index keyed on structured data could return later.
- **Figures from 1.x do not reproduce.** 1.x served the adopted Schedule C and §254 capital as
  extracted from PDFs; 2.0 serves the Council's disclosure (a later snapshot that includes
  post-adoption designations) and its capital lists. They are different sources.
- **The package no longer ships** Schedule C awards, initiatives or appendix rows, recovered
  sidecars, Terms & Conditions, §254 capital, transparency resolutions or the Legistar crosswalk.
  `test/no-pdf-data.test.js` fails if any of them, or any file the index build reads from a
  PDF-derived path, comes back.

### Added
- **`search_council_capital`** — the Council's capital designations, FY2015–FY2017 and
  FY2019–FY2027 (16,916 rows; FY2018 is in no source found). Filters: `fiscal_year` (the
  Council list's year), `amount_fy`, `budget_line` (exact, normalized to `AGENCY LINE`;
  `PD018` refused), `project_id` (exact, case and spacing ignored), `sponsor` (literal
  substring, lists every value matched) or `sponsor_exact`, `borough` (exact, case-sensitive),
  `council_district` (a district inside the workbook's printed list; never a t474 row, whose
  lists Open Data collapsed into one number), `title` and `description` (literal substrings),
  `min_amount`, `max_amount`, `limit`. True match count; the list's own-year amounts and
  out-year amounts totaled separately over every match; rows with no amount (split t474
  records) counted and kept out of totals; highest amount first, ordered before the limit; each
  year's source file, URL or Internet Archive capture, retrieval date and sha256 (computed at
  build from the committed file and checked against its manifest); a caveat on every answer
  (FY2018 missing; codes A, 80, CC, PN unconfirmed; links below the budget line would be by line
  and title only and are not made; no contract-level data).
- **`compare_capital_to_omb`** — `data/capital/council_vs_omb_by_budget_line.csv` (1,425 line-year
  comparisons over 515 distinct budget lines, FY2019–FY2027): per report year and Council-series budget line, the Council total vs OMB's
  adopted release for that year and the next, with a verdict. Labeled as this repo's arithmetic,
  not a Council or OMB reconciliation; an absent side shows `—`, never `$0`; lines that disagree
  first.
- **`search_disclosure_awards` now covers FY2009, FY2011 and FY2012** from the Council's archived
  workbooks (Internet Archive captures, retrieved 2026-10-14): 156,544 rows in all. New on each
  row where present: `od_mocs_id` and `od_match` (the MOCS ID NYC Open Data `4d7f-74pe` gives the
  same designation, FY2009–FY2021, only on an unambiguous pair; a cross-reference, not a source)
  and `row_flag`. New exact filters `mocs_id` and `od_mocs_id`.
- **Every disclosure answer states the coverage**: FY2009, FY2011–FY2027; FY2010 not included;
  FY2009 and FY2013 early snapshots. `fiscal_year: 2010` returns the recorded reason instead of an
  empty search. When every matched year is an early snapshot, the Cleared line reads "early
  snapshot, not a headline"; a total that mixes early and ordinary years says so and marks them
  in the per-year split.
- Disclosure notes for rows with a `row_flag` (`not_an_award`: two FY2009 lump allocations on the
  City's EIN, kept and counted as published) and for rows that print no grantee EIN (53 rows,
  $159,951,020.83, most of it FY2009 initiative-level rows such as "School Budget Restoration",
  $120,000,000). Both stay in the totals; the note says how much. Those 53 rows carry
  `row_flag` `no_grantee_ein` (a rule: blank or `NA` EIN), and each row says "No grantee EIN
  printed by the Council. Often a city program rather than a nonprofit." `row_flag` can join
  flags with `;`.
- FY2009–FY2013 `CC` is typed `council_member_type = speaker` and the FY2009 borough codes
  `BK`/`BX`/`MN`/`QN` `delegation` (they were `unresolved`); `council_member` still shows the
  printed value. `unresolved` drops from 1,196 rows to 56.
- Per-year disclosure provenance now comes from `data/disclosure_years.csv` (Council RnD URL or
  Internet Archive capture, retrieval date, sha256, early-snapshot flag, note) into a
  `disclosure_years` table; the build stops if a year's row count disagrees with it.
- `meta.inputs` in the index: every repo file the build read.
- Tests: `test/no-pdf-data.test.js` (tables allowlisted; every build input on a structured
  allowlist; the `npm pack` file list is exactly eight files), `test/tools.test.js`,
  `test/disclosure-v2.test.js`, `test/capital.test.js`. Mutation-checked: folding out-years into
  the own-year total, a year-first sort, prefix or substring matches on `budget_line`,
  `project_id`, `council_district`, `sponsor_exact` and `od_mocs_id`, case-folding `borough`,
  live LIKE wildcards in `title`, tokenizing t474 districts, an invented `0` for a split record or
  an absent OMB side, a capital sha256 that is not the file's, an `awards` table or a crosswalk
  read coming back, shipping `retired-1.x/`, dropping the early-snapshot label, the coverage
  line, FY2010's reason, the mixed-years warning, the `row_flag` or EIN-less note, the per-year
  capital sources or the removed-tool notes each fail at least one test. One mutant survives as
  equivalent: SQLite already sorts NULL amounts last in a descending sort.

### Changed
- `list_available_fiscal_years` reports, per fiscal year, the disclosure (rows, Council RnD or
  Internet Archive, retrieval date, early-snapshot flag, or NOT LOADED), the capital list (rows,
  Council workbook or NYC Open Data t474-a92g, or MISSING) and whether the year is in the OMB
  comparison, then states the gaps.
- The disclosure caveat no longer points to `search_awards`; it says the disclosure is not the
  adopted budget's Schedule C. The disclosure footer names the Internet Archive source of
  FY2009, FY2011 and FY2012.
- Strict-schema alias hints rebuilt for the 2.0 tools (`council_member` on capital → `sponsor`,
  `district` on capital → `council_district`, `query` → the tool's text filters, `organization`
  → `legal_name` or, on capital, `title`).
- Shown disclosure amounts are rounded to cents; FY2009–FY2012 carry fractional amounts such as
  `7481.296758`. Totals are computed on the exact values.
- **Red-team fixes (2026-10-16).** FY2012's Cleared total is no longer labeled "(headline)":
  any matched year that is an early snapshot or prints statuses other than Cleared/Pending
  (FY2011, FY2012) drops the label, multi-year totals that include one say they mix years, and a
  note explains each such status (`Government`: City agencies as recipient; Open Data calls the
  FY2012 rows Cleared). Text filters match on folded text (NFKD, accents, curly quotes, dashes,
  case), so `Women's` finds `Women’s`. A blank text filter is an error, not "no filter"; filters
  are capped at 500 characters. `compare_capital_to_omb` says "line-year comparisons" (1,425 over
  515 distinct lines) and lists Council rows on lines outside the Council series that it does not
  compare (FY2021 `PW MN02A`, $304,000). An EIN error points to `legal_name` for the three odd
  published EINs. The package now ships `LICENSE` and `dist/fold.js`.
- **Review fixes (2026-10-17).** The "(headline)" label is decided per fiscal year, whatever the
  filter: any FY2011 or FY2012 match drops it, and the note gives the year's whole-year other
  statuses. A printed value pasted back exactly always finds its rows, including the garbled
  t474 sponsors (`OssΘ`, `AvilΘs`, `Avil├⌐s`): the folded twin is now skipped only where folding
  changes nothing but ASCII case. Folding also handles `ẞ`, dotless `ı`, zero-width characters,
  the okina and guillemets. The removed tools without a replacement now say where to look
  instead. The no-EIN note no longer repeats itself.
- **One license.** The README's licensing section now says BetaNYC's code, derived data and
  documentation are all MIT. It previously pointed the data at a separate CC BY-SA 4.0 file,
  which contradicted the repository's `LICENSE`; that second license is withdrawn. The Council's
  source documents remain public records, not covered by BetaNYC's license.
- Package size: 14.9 MB packed / 67.7 MB unpacked (1.5.0 build) → 8.9 MB / 41.3 MB (8 files: the index, `dist/`, README, LICENSE, package.json).
- `package.json`: version 2.0.0, description and keywords; the `enrich-crosswalk` script is
  gone. The 1.x tests and `scripts/enrich-crosswalk.mjs` are parked in `retired-1.x/` (not run,
  not shipped).
- **The index build fails loud and installs atomically.** `build-index.mjs` builds into a temp
  file, checks it with `scripts/verify-index.mjs` (a dataset with 0 rows, a loaded
  `data/disclosure_years.csv` year missing or short, or a published capital report year missing,
  is a stop), and only then renames it over `data/budget.db`. A failed build leaves the previous
  index in place. Found on Node 20 CI: npm 10 runs `prepare` even on `npm pack --ignore-scripts`,
  so the tarball test rebuilt the index (delete, then refill in place) while other test files
  read it, and they answered "The Council capital list covers (none)". `prepare` is now
  `scripts/prepare.mjs`, which honors `--ignore-scripts`.

### Data sources
- NYC Council expense funding disclosure workbooks, FY2013–FY2027, from
  `rnd.council.nyc.gov`, downloaded 2026-10-12 (`source/expense-funding-disclosure/`).
- FY2009, FY2011, FY2012: the Council's own workbooks, Internet Archive captures of 2025-02-12,
  retrieved 2026-10-14 (`source/wayback-council/`). FY2010's archived workbook is kept there but
  not loaded.
- Council capital workbooks: FY2015, FY2016, FY2017 and FY2026 from Internet Archive captures,
  FY2027 from `rnd.council.nyc.gov` (2026-10-12). NYC Open Data `t474-a92g` (Council capital,
  FY2019–FY2025), `46m8-77gv` (OMB Capital Budget), pulled 2026-10-14.
- Unchanged from 1.5.0: the Council-member crosswalk to Legistar person IDs, and the Census 2020
  ZCTA file behind `zip` / `zip_status`.

### What the data means (read before citing a figure)
- The **disclosure** notes in the 1.5.0 entry below all still hold: `council_member` is the
  export-time roster; addresses are mailing addresses; `duplicate_group`, soft hyphens, `#N/A`,
  `zip` / `zip_status`, FY2021 bare `Diaz` = Legistar 7744.
- **Early snapshots.** FY2009 (1,389 of 5,745 rows Pending) and FY2013 (2,644 of 4,987) were
  frozen and never revised by the Council; FY2013 also prints 18 citywide initiatives as one row
  each. Do not headline their Cleared totals.
- **`od_mocs_id` is a cross-reference, not a source.** Open Data's statuses, names and amounts
  are never copied in; blank where the pairing is ambiguous.
- **Capital `report_year` vs `amount_fy`.** A list's designations are its rows with `amount_fy`
  equal to the list's year; out-year rows are plans for later years.
- **Capital sums are this repo's arithmetic.** Only FY2015 and FY2016 print totals, and the rows
  equal them. t474's `council_district` is unusable (lists collapsed); its FY2019 `title` often
  names the organization.

## 1.5.0 — 2026-10-12 (never released; folded into 2.0.0)

> Kept as written. Its references to `search_awards`, `get_awards_by_ein` and
> `source/expense-funding-disclosure/MANIFEST.csv` as the provenance table describe 1.5.0; in
> 2.0.0 those tools are removed and provenance comes from `data/disclosure_years.csv`.

A new tool over a new source. **No existing tool's parameters, output or figures changed**;
`search_awards` and `get_awards_by_ein` still serve the adopted Schedule C exactly as in 1.4.0.

**1.4.0 was never tagged** (there is no `mcp-v1.4.0` tag; the last is `mcp-v1.3.1`), so it was
never released. Anyone upgrading from the published package gets 1.4.0's change, award totals
that **rise** because appendix rows are returned, together with this one. Read the 1.4.0 entry
below before comparing a figure with one published from 1.3.x.

### What the disclosure data means (read before citing a figure)
- **One snapshot.** Every disclosure row comes from the Council workbooks retrieved on
  2026-10-12. No row from an earlier pull is mixed in. Each answer names the file, sheet,
  retrieval date and sha256 prefix it used.
- **Addresses are grantee mailing addresses**, as the Council printed them. They are not where
  services were delivered. `zip`, `city` and `zip_status` describe the mailing address only.
- **`council_member` is the roster when the workbook was exported**, not necessarily the member
  who made the designation. `council_member_id` is the Legistar person that printed name
  resolves to for that fiscal year; `council_member_type` says why a row has no ID (`ambiguous`,
  `unresolved`, a delegation, a district label) or that the person had no recorded vote that
  year (`member_outside_fy`). A name two members carried in the same year is never guessed.
- **FY2021 bare `Diaz` is Ruben Diaz, Sr. (Legistar 7744)**, by a recorded file convention
  (decision 2026-10-13), not by the general rule. Both Diazes voted in FY2021, but the same
  workbook prints Darma V. Diaz as `D. Diaz`, so bare `Diaz` (123 rows) is read as the other one.
  The grantee addresses point the same way (of `Diaz`'s 46 Local rows, 18 have city Bronx; of
  `D. Diaz`'s 24, 14 are Brooklyn and none Bronx). Those are mailing addresses, so they support
  the reading; they do not prove it. The index build stops if that evidence changes.
- **`duplicate_group`** marks rows that are exact copies of another row in every published field
  (662 rows in 321 groups, FY2013 to FY2023). All copies are kept and counted in totals; the
  answer says how many matched rows are copies and how much lies beyond the first of each group.
- **A soft hyphen is published as `-`.** 211 cells held an invisible soft hyphen that had lost
  its glyph. It now reads as a hyphen, so Queens house numbers such as `12-11 40th Avenue` keep
  it (earlier builds printed `1211 40th Avenue`).
- **`#N/A` is kept as text.** 37 cells hold the Excel error `#N/A`. They are shown as printed,
  never blanked and never read as a ZIP or a number.
- **`zip` and `zip_status`.** `postal_code` is the cell as printed and is never changed. `zip` is
  a 5-digit ZIP read from it and checked against the Census Bureau's 2020 ZIP Code Tabulation
  Areas (ZCTAs), from the 2020 ZCTA-to-County relationship file (URL, date and sha256 in
  `source/census-zcta/MANIFEST.csv`). `zip_status` says how: `valid` (a ZCTA, in the row's
  state when one is named); `padded` (4 digits that lost a leading zero, padded only into an
  in-state ZCTA); `trimmed` (a ragged ZIP+4 such as `11203-`, `11231=1020` or
  `11413 ZipCode2: 3929`, cut to its first five digits only when they are an in-state ZCTA);
  `repaired_extra_digit` (6 digits where exactly one one-digit deletion is an in-state ZCTA,
  such as `111691` to 11691); `ambiguous_extra_digit` (6 digits where two or more are, such as
  `114345` to 11434 or 11435; no zip, the candidates shown, none picked); `not_a_zcta` (a
  well-formed ZIP with no ZCTA, such as a PO-box ZIP: not verified, not fake); `state_mismatch`
  (a ZCTA in another state than the row's); `invalid` (nothing readable); `blank` (nothing
  printed).

### Added
- **`search_disclosure_awards`** — the NYC Council's expense funding disclosure, FY2013–FY2027:
  the Council's own award-level workbooks (`source/expense-funding-disclosure/`), parsed by
  `code/parse_expense_disclosure.py` into `data/fyNN/expense_disclosure/` — 139,556
  designations, Cleared and Pending, with MOCS ID from FY2024. Filters: `fiscal_year`, `ein`,
  `legal_name`, `council_member`, `source` (funding stream), `agency`, `program_name`,
  `status` (`cleared` / `pending` / `other`; default all), `min_amount`, `max_amount`,
  `limit`. A separate tool, not a new `source_table` on the award tools, because the disclosure
  is a later snapshot than the adopted budget: it includes post-adoption designations and its
  `council_member` is the roster when the workbook was exported.
- Every response states the **true match count** and computes the **totals over every match**
  in SQL, never over the rows shown; a short page says "Showing N of M" (issues #42, #49). Rows
  come highest amount first, ordered before the limit (as in #41). **Cleared** (the headline) and
  **Pending** totals are separate, with an all-statuses line labeled as not a headline figure,
  plus a per-year split for multi-year answers.
- Every response names the **snapshot** of each fiscal year it draws on — file, sheet (which
  carries the Council's own "last updated" date), retrieval date, sha256 prefix — read from
  `source/expense-funding-disclosure/MANIFEST.csv` into a `disclosure_snapshots` table. The
  index build fails if a year's row count disagrees with the manifest, so the index cannot claim
  one snapshot while serving another.
- A one-line caveat and the tool's own source footer on every response (the shared footer
  describes the adopted-budget documents and would misattribute this source).
- Strict schema as for every tool (#40): unknown parameters raise. New per-tool alias hints:
  `organization` → `legal_name`, `program` → `program_name`, `status_norm` → `status`, and
  a disclosure-specific reason for `council_district` / `district`. Hints stay per-tool, so the
  existing tools' messages are unchanged.
- `test/disclosure.test.js` (13 tests). Expected values are computed from the committed CSVs
  and `MANIFEST.csv`, never from the index under test. Mutation-checked: computing totals from
  the page, hiding truncation, stripping unknown parameters, folding Pending into Cleared and
  limiting before ordering each fail at least one test.
- `test/disclosure-audit.test.js` (14 tests): the Schedule C audit questions asked of this tool
  (M1–M12 in `data/DISCLOSURE-AUDIT.md`). Totals are checked against the CSVs summed **exactly**
  (BigInt) for every fiscal year × status, so a one-cent float residue would fail. Mutation-
  checked: OR-ing the fiscal-conduit EIN into the `ein` filter, unescaping LIKE, a
  fiscal-year-first sort, removing the limit, EIN and multi-value guards, and truncating amounts
  in the SQL sum each fail at least one test.

- **Grantee addresses, and filters on them** (2026-10-13). Each `search_disclosure_awards` row
  now shows the grantee's mailing address as printed (`address1`, `address2`, `city`, `state`,
  `postal_code`) with the derived 5-digit `zip` and its `zip_status` (`valid`, `padded`,
  `trimmed`, `repaired_extra_digit`, `ambiguous_extra_digit`, `not_a_zcta`, `state_mismatch`,
  `invalid`, `blank`; rules in DATA-DICTIONARY), plus the candidate ZIPs on an
  `ambiguous_extra_digit` row. New
  filters: `zip` (exactly 5 digits, on the derived zip; a ZIP+4 or 4-digit value is an error
  that names the five digits to use, never trimmed or padded by the tool), `zip_status` (one of
  the nine), and `city` (exact, case- and surrounding-whitespace-insensitive; not a substring,
  so `Brooklyn,` and `Brooklyn NY` as printed are different values). Alias hints:
  `postal_code` and `zip_code` → `zip`. The caveat line now says the address is a mailing
  address, not where services were delivered. The index build stops on a `zip_status` outside
  the nine, a `zip` that does not fit its status, or `zip_candidates` on any status but
  `ambiguous_extra_digit` (or missing from it).
- `test/disclosure.test.js` +6 tests (every row's address, zip, zip_status and zip_candidates indexed exactly as
  the CSV has them; zip / zip_status / city filters; the row's address line). Audit question M13
  in `test/disclosure-audit.test.js` (zip totals exact to the cent; every zip_status count).
  Mutation-checked: filtering `postal_code` instead of `zip`, a substring or case-sensitive
  `city`, dropping the `zip_status` filter or the 5-digit guard, dropping the address line,
  rewriting `postal_code` in the index, blanking trimmed zips, giving an ambiguous row one of
  its candidates as its zip, and dropping the candidates from the row each fail at least one
  test.

### Fixed (found by the disclosure audit before release)
- **`ein` must be 9 digits.** `ein: "N/A"` normalized to `""` and matched the 6 rows with a blank
  EIN; an 8-digit EIN (a leading zero lost in a spreadsheet) silently matched nothing while its
  9-digit form has rows. Both are now an error; the 8-digit case names the zero-padded form to
  try. Nothing is padded or guessed.
- **`limit` below 1 is an error.** `0` and negatives silently returned one row.
- **LIKE wildcards are literal.** `legal_name: "_"` matched all 139,556 rows; `%`, `_` and `\`
  in a text filter are now escaped. (This tool only; the older tools' shared `likeClause` is
  unchanged in this release.)
- **A substring filter that matches several values says so.** `council_member: "Levin"` summed
  Levin and Levine; `source: "Youth"` summed the Youth stream and initiatives such as Summer
  Youth Employment Program. The answer now lists every distinct `council_member`, `source` or
  `agency` value the filter matched, with rows and dollars, when there is more than one.
- **An EIN that pools many names says how many.** `ein: "136400434"` (the City of New York) covers
  hundreds of City bodies; the answer now counts the distinct legal names in the match.
- **Council members are people, not substrings (#72).** New exact filter `council_member_id`
  (a Legistar person ID, digits only; a string or a number) and new `source_exact` (one funding
  stream, case- and surrounding-whitespace-insensitive equality: `Youth` no longer means
  `Summer Youth Employment Program` too). Each row shows the person its printed name resolves to
  for that fiscal year (`Levin [Legistar person 7567]`), or why it does not (ambiguous,
  unresolved, a district label), and flags a name from the export-time roster whose person had no
  recorded vote that year. A substring `council_member` filter lists each name/person pair it
  blended and points to `council_member_id`. IDs come from the repo's committed member crosswalk
  (`data/disclosure_council_member_crosswalk.csv`); the index build stops on a row whose ID and
  type disagree. `council_member` and `source` keep their substring behavior.
- **Exact copies are flagged (#69).** 662 disclosure rows in 321 groups (FY2013–FY2023) are
  identical in every published field but their workbook row. All are kept, as published. Each
  such row is now marked in the answer ("exact copy of workbook row N", or the group's first), and
  every answer with flagged rows says how many of its matched rows are copies and how many rows
  and dollars lie beyond the first copy of each group. The tool description no longer says "one
  row per designation".
- **Excel error values stay text (#71).** 37 disclosure cells hold `#N/A` (ZIPs, addresses,
  cities); their 25 rows are indexed and served like any other. The index build now stops if an
  EIN column ever holds an Excel error value, which `normEin` would otherwise have turned into a
  silent blank.

### Changed
- `npm pack`: **9.3 MB → 14.9 MB** packed, 36.1 MB → 67.6 MB unpacked (`data/budget.db`).
  `purpose` (26 MB of the CSVs' 52 MB) and `source_file` are **not indexed**; each row gives its
  workbook row number in the repo CSV instead. Grantee addresses were left out at first (15.7 MB
  packed, 61.2 MB unpacked); adding them cost 1.4 MB packed (17.1 MB), and the index build now
  ends with `VACUUM`, which removes the free and part-filled pages that row-by-row inserts
  leave, for 14.9 MB packed with the addresses. Same rows, same answers.
- `package-lock.json` synced to 1.5.0 (it was missed on 1.3.0 and 1.3.1).



The award tools now return the Schedule C **appendix** designations — 28,575 rows that were
parsed, committed, and reaching no consumer. Minor rather than patch: award counts and dollar
totals returned by `search_awards` and `get_awards_by_ein` **increase** for FY2018 and
FY2021–FY2027, so figures published from v1.3.x and earlier will not reproduce against this
version unless the new `source_table` filter is used. No parameter was renamed or removed, and no
main-body row changed.

### Fixed
- **1,271 award rows had lost their grantee name.** Extraction put purpose prose where the
  organization belonged (1,060 rows), or absorbed a neighbouring award's text into the field
  (211 rows), so a query returned a sentence — or another organization's name — where a grantee
  should be. `get_awards_by_ein("13-4051235")` showed *"For a Community Education Summit to focus
  on the opioid crisis…"* instead of **Film Fleadh Foundation, Inc.**

  Names were restored deterministically from the Council's own published expense disclosure files
  (`source/expense-funding-disclosure/`, FY2013–FY2027), joined on **(EIN, amount)**. EIN alone is
  not a usable key: fiscal sponsors pass funds through for many grantees, and EIN 13-2612524 (Fund
  for the City of New York) carries 229 distinct names in this corpus — joining on it would have
  stamped the sponsor's name onto awards that went elsewhere. `(EIN, amount)` identifies the
  individual award and resolves uniquely for 96% of affected rows.

  Nothing was inferred and no model read a value. Every substitution is recorded in
  `data/combined/org_name_recovery_crosswalk.csv` with the original text, the replacement, the EIN
  and the amount, so each edit is auditable and reversible. **473 rows the method could not resolve
  to a single candidate were left untouched** and remain flagged by `code/validate_data.py` rather
  than filled in with a guess.

- **28,575 appendix rows were invisible to every tool.** `scripts/build-index.mjs` read exactly
  one file per fiscal year, `{fy}_schedule_c_awards.csv`, and nothing else — `grep -c appendix
  scripts/build-index.mjs` returned 0. The three per-year appendix CSVs (Appendix A aging,
  B local, C youth) were parsed, QA'd, committed, and documented in the repo README, and no query
  path could see them.

  The canonical case is **Bard College, EIN 14-1713034**. Three FY2023 designations — Abreu
  $5,000, Brooks-Powers $10,000, Powers $5,000, $20,000 across three members — sat in
  `data/fy23/schedule_c/fy23_appendix_b_local.csv` while `get_awards_by_ein("14-1713034",
  fiscal_year: 2023)` returned *No Schedule C awards for EIN 14-1713034*. Not an incomplete
  answer: a confident, well-formatted, footnoted zero for an organization the Council had in fact
  funded. FY2024–FY2027 were the quieter version of the same bug — main-body rows present,
  appendix designations missing, so the answer looked right and was short.

  The rows are real, and this was checked against a source outside this repo before any of them
  was loaded. The Council's own published disclosure spreadsheet
  (`source/expense-funding-disclosure/funded_disclosure_FY2023.xlsx`) carries all three Bard
  designations with `Source` = "Local", matching member, amount, and purpose text. At the
  aggregate level FY2027 agrees exactly: the disclosure's `Source` counts are Aging 467, Local
  2558, Youth 835, which are the FY2027 appendix files' row counts, file for file.

### Added
- **`source_table` on every award row**, `'schedule_c'` (main-body award tables) or `'appendix'`.
  Both are returned by default. `search_awards` and `get_awards_by_ein` accept it as an optional
  filter; **`source_table: "schedule_c"` reproduces the pre-1.4.0 result set exactly**, which is
  the intended escape hatch for reconciling against an already-published number, and the intended
  cheap reversal if returning both by default proves to be the wrong call.
- **`appendix_stream`** — `aging` / `local` / `youth`, read off the source filename. It is the
  only thing distinguishing the three appendix files once they are merged into one table, so
  dropping it would have destroyed information that exists on disk.
- Appendix rows are **tagged in tool output** (`· [appendix: local]`), and any result set mixing
  the two sources prints a `By source:` split naming both totals and the `source_table` escape
  hatch. A caller reconciling against a v1.3.x figure has to be able to see why the number moved;
  silently returning a larger total is how a reconciliation becomes a phantom discrepancy.
- `list_available_fiscal_years` reports appendix coverage as an explicit **subset** of the award
  years (FY2018 + FY2021–FY2027 — no new fiscal year is introduced) and states the totals change.
- `test/appendix-ingest.test.js` pins the Bard FY2023 case in both directions: the three
  designations are now returned, **and** `source_table: "schedule_c"` still returns nothing for
  FY2023 — which is what proves these are new rows rather than a main-body figure that shifted.
  `test/coverage.test.js` keeps its per-year main-body counts and totals unchanged (now scoped to
  `source_table = 'schedule_c'`) and adds a parallel per-year appendix table.

### Known limits — stated, not papered over
- **Four fields do not exist in the appendix CSVs and are stored EMPTY, not inferred:**
  `category`, `initiative`, `award_type` (absent from all three files) and `agency` (absent from
  aging and youth; present in local). Reading A/B/C as the missing `initiative`, or filling agency
  with DFTA-for-aging and DYCD-for-youth, is plausible and unverified — and demonstrably not a
  constant per stream, since Bard's FY2023 *local* rows record `MOCJ`. Consequence for callers:
  filtering `search_awards` on `category` or `initiative` excludes appendix rows entirely, because
  they have no such value to match.
- **FY2015–FY2017 and FY2019–FY2020 appendix CSVs are header-only upstream**, so those years gain
  nothing here. FY2018 has an aging appendix only. That is a parser gap in `data/`, out of scope
  for this release; the loader indexes what exists and invents nothing.
- **The repo README describes these files as "subsets of the main body ... do not add them to the
  Schedule C total."** That warning is correct about the printed *category* totals and does not
  hold for the awards table: matching FY2015–FY2027 appendix rows against their own year's awards
  CSV on (member, EIN, amount) leaves **27,874 of 28,575 unmatched**, and against the Council
  disclosure only 14 rows across FY2023 + FY2027 exceed the disclosure's own multiplicity. The
  overlap is real but marginal; treating it as a full duplicate set would have kept the Bard rows
  invisible. Reconciling that README sentence with this finding is Phase 1 work, not this release.

## 1.3.1 — 2026-07-22

`search_awards` now applies limits after ordering each fiscal year's matches by award amount,
so organization-filtered searches no longer hide the largest awards behind sponsor-name order.
Patch release: no tool arguments, schemas, or data coverage changed.

### Fixed
- **Filtered award limits could return a lower-value sponsor-ordered slice (issue #39).**
  `search_awards(organization="Association of Community Employment", fiscal_year=2026, limit=4)`
  returned `$67,000`, `$15,000`, `$40,000`, and `$250,000`, omitting awards of `$280,000`,
  `$280,000`, and `$260,000`. Award searches now order by fiscal year, amount descending,
  then sponsor before applying the limit.
- `test/award-ordering.test.js` pins the real FY2026 reproduction and verifies the limited
  result equals the four highest-value rows from the full filtered set.

## 1.3.0 — 2026-07-21

Unknown tool parameters are now rejected instead of silently dropped (issue #37). Minor rather
than patch: tool-call behavior visibly changes for callers who were passing undeclared
parameters, and `TOOLS` becomes a public export. No declared parameter was renamed or removed.

### Fixed
- **Unknown tool parameters were silently dropped instead of rejected (issue #37).** Every tool
  accepted parameters that were not in its schema, stripped them (zod's default), and returned
  UNFILTERED results with no error and no warning. `search_awards(council_district=10,
  fiscal_year=2026, limit=15)` returned $47,500,647 of **citywide** awards — real, correctly
  formatted, correctly sourced data answering a different question. There is no district filter
  because Schedule C keys on the sponsoring member's surname (`council_member`), so that guess is
  the natural one and its failure was invisible to the caller.

  Two layers now close it: every tool's advertised `inputSchema` sets `additionalProperties: false`
  (so a calling model knows the parameter is invalid before it calls), and every handler parses
  arguments through a `.strict()` zod schema (so anything slipping through raises). The error names
  the unknown key *and* that tool's accepted parameters, with per-tool alias hints for the guesses
  actually seen in the wild — `council_district`/`district` point at `council_member` or `sponsor`,
  `query` points at `organization`/`program`. Hints are filtered against each tool's own schema, so
  `search_capital_projects` is never told about `council_member` and `search_awards` is never told
  about `sponsor`.

  No parameter was renamed or removed, and valid calls are unaffected.

### Added
- `TOOLS` is now exported from `src/server.ts`, and `test/strict-schema.test.js` loops over it to
  assert `additionalProperties: false` on every tool — a check that covers tools added later.

## 1.2.0 — 2026-07-16

`get_legistar_link` now returns a **working** Legistar link. It points at the City Council
**meeting where the matter was adopted**, replacing the previously-emitted `LegislationDetail.aspx`
bill link that resolved to "Invalid parameters!". New feature (adopting-session output + four new
crosswalk columns), so a minor bump. See issue #31.

### Fixed
- **The bill-detail link was broken for every crosswalk row.** NYC runs two independent Legistar
  backends with different ids: the OData WebAPI exposes `MatterId`/`MatterGuid`, but the public
  `LegislationDetail.aspx` page keys on a *separate* ID/GUID that appears nowhere in the OData
  record, so `LegislationDetail.aspx?ID={MatterId}&GUID={MatterGuid}` returns "Invalid parameters!"
  — there is no formula between the two. The stored `legistar_url` column (that broken scheme) is
  **no longer surfaced** as a citation.
- **Stale "PROTOTYPE — local snapshot, not a published package" footer.** The disclaimer appended
  to every tool response predated the npm release and contradicted reality (published since
  v1.0.0). It now identifies the package and self-reports its version.

### Added
- **Adopting-session link (works).** The public *meeting* URL scheme accepts the OData `EventId`:
  `https://legistar.council.nyc.gov/MeetingDetail.aspx?LEGID={EventId}&GID=61` (`GID=61` is a
  verified term-stable constant, resolves meetings 2007–2026). `get_legistar_link` builds this at
  query time for confirmed rows and surfaces the adopting body, action, and datetime. A row with no
  confirmed City Council adoption event gets **no link** (never a wrong one); its matter number +
  adoption date remain the citation.
- **Four crosswalk columns** — `adopting_event_id`, `adopting_body`, `adopting_action`,
  `adopting_datetime` — precomputed per confirmed row.

### Data / tooling
- **`scripts/enrich-crosswalk.mjs`** (new) resolves each confirmed crosswalk row's adopting `EventId`
  from Legistar OData (matter file → `MatterId` → histories → the `Approved, by Council` / City
  Council / passed history row's `MatterHistoryEventId`). Idempotent and resumable (skips
  already-enriched rows; rewrites the CSV after each row), throttled ~1 req/sec with 429 backoff.
  Endpoints/fields reuse the production `nyc-council-mcp` Legistar client.
- **Enrichment coverage (2026-07-16):** 231 of 232 confirmed rows enriched. The one exception,
  Res 0849-2025 (FY2025 transparency_reso_11), has no full-Council adoption in its Legistar history
  (introduced → referred to Committee on Finance → P-C item approved by committee only) → null link,
  correctly. `candidate` (10) and `not_located` (13) rows are not enriched by design.
- `build-index.mjs` loads the four new columns into the `crosswalk` table.

## 1.1.0 — 2026-07-15

FY2025 §254 capital is now reconciled and directly comparable to the other years. No tool,
argument, or table-schema changes — this is a data-coverage/quality improvement plus the
user-facing description corrections it requires. Minor bump (mirrors the 0.2.0 coverage-expansion
precedent), not a patch.

### Changed
- **FY2025 capital reparsed to the Supporting Detail Book.** Upstream PRs #20/#21 replaced the old
  non-reconcilable FY2025 "Appropriation Changes" data with the FY2025 "Supporting Detail Book"
  (Council-additions Capital Project Detail), parsed into the **same 13-column schema as
  FY2026/FY2027** (`part, agency, budget_line, sub_id, boro, fy1..fy4, sponsor, title,
  building_code, school_code`) and reconciled exactly: 30/30 agency subtotals; Part I
  $775,000,000 / 1327 projects; Part II non-city $158,992,000 / 181. `search_capital_projects`
  with `fiscal_year: 2025` now returns rows with `boro` and `sponsor` populated, directly
  comparable to the other years.
- **Description corrections.** `search_capital_projects` and `list_available_fiscal_years` no
  longer describe FY2025 capital as the non-reconcilable "Appropriation Changes" type / different
  schema. The README data-scope table and the `build-index.mjs` capital comment were updated to
  match.

### Loader
- No loader change was required: `build-index.mjs` already loads capital by the explicit per-year
  filename `${key}_capital_projects.csv`, so FY2025 picks up the new canonical reconciled file and
  **not** the renamed provenance file (`fy25_capital_changes_appropriation.csv`) or the Part III
  sidecar (`fy25_capital_noncity_by_entity.csv`). Verified by the new regression test. The legacy
  `action` column is retained in the schema for back-compat but is empty for every loaded row.

### Tests
- `test/coverage.test.js`: added an FY2025-capital regression test asserting the new schema is
  what's served — 1508 rows (Part I 1327 + Part II 181), `boro` populated on every row, `sponsor`
  populated on all Part I rows, and that `search_capital_projects(fiscal_year: 2025)` returns rows
  carrying `boro:` and `sponsor:`. This would fail if the loader ever indexed the old
  appropriation file (empty boro/sponsor) instead of the canonical detail.

## 1.0.1 — 2026-07-08

Bug fix. No tool, schema, or data-coverage changes — a stale organization name in
user-facing description text only.

### Fixed
- `search_awards` tool description (and the matching README caveat) referred to EIN
  13-2612524 as **"Delegation Fund for the City of New York, Inc."** — a name that no
  longer exists in the data. The "Delegation" prefix was a Transparency-Resolution
  header-bleed parsing artifact corrected in the data by PR #10; the description string
  was left stale (flagged but deliberately out-of-scope in PR #11's test-only fix). The
  correct organization name for that EIN is **"Fund for the City of New York, Inc."**,
  verified against the built index (EIN 132612524: 205 award rows across 78 distinct
  programs — the fiscal-sponsor caveat the description illustrates still holds).

## 1.0.0 — 2026-07-08

First public release. Published to npm as `@betanyc/nyc-budget-mcp`; consumable via
`npx -y @betanyc/nyc-budget-mcp`. No tool or data-coverage changes from 0.2.0 — this
release retires the local-only prototype framing and ships the package to the registry.

### Changed
- Package renamed `nyc-budget-mcp` → **`@betanyc/nyc-budget-mcp`** (scoped, public) and
  un-marked `private` for npm publication.
- Prototype framing removed from the package description and README now that the server ships.
- `files` allowlist now ships the prebuilt SQLite index (`data/budget.db`) inside the npm
  tarball. The index is a build artifact (git-ignored) generated by `prepare`/`pretest` at
  pack time from the repo's `../data/` CSVs; shipping it is required because registry installs
  do not run `prepare` and the tarball has no access to `../data/`. Mirrors the local-corpus
  packaging model of `@betanyc/nyc-charter-laws-rules`.
- Added `repository` (with `directory: "mcp"` for this monorepo subdirectory package),
  `homepage`, and `bugs` metadata; `repository.url` is required for npm provenance publishing.

### Release
- Tag-triggered publish via `.github/workflows/release.yml` at the repo root, scoped to the
  `mcp/` subdirectory. Release tags are **`mcp-v*`** (e.g. `mcp-v1.0.0`), not the bare `v*`
  used by the single-package fleet repos, because this MCP is one component of a larger
  monorepo (budget data pipeline + docs) — a repo-global `v*` tag would misrepresent an
  MCP-only release.

## 0.2.0 — 2026-07-08

Coverage expansion to every EIN-bearing / parsed year (gated on the FY08–24 data QA pass).

- **Schedule C awards: FY2025–FY2027 → FY2015–FY2027.** FY2015 is the earliest EIN-level year;
  FY2009–FY2014 are initiatives-only (no EIN) and are deliberately **excluded** from the award tools.
- **Terms & Conditions:** widened to FY2015–FY2018 + FY2021–FY2027 (no FY2019/FY2020 document).
- **Capital (§254):** widened to FY2020 + FY2022–FY2027 (no FY2021 detail book).
- **Transparency Resolutions:** FY2026 → FY2010–FY2024 + FY2026. Added a `source_fy` (resolution
  document year) axis — `search_transparency_resolutions.fiscal_year` now filters it. FY2010–FY2013
  rows are flagged `low_text_confidence` and the org/program-text caveat is surfaced in results and
  the tool description (financial columns reliable; join on EIN).
- **`list_available_fiscal_years`** rewritten to report exact per-dataset coverage plus the honesty
  guard (award tools = FY2015–FY2027; FY2009–FY2014 initiatives-only excluded; unparsed years named).
- **build-index** driven by per-dataset year lists; idempotent rebuild now also clears the WAL/SHM
  sidecars (fixes SQLITE_IOERR_SHORT_READ on re-run over network volumes).
- **`test/coverage.test.js`** added: a real per-fiscal-year gate for every award year FY2015–FY2027
  (queryable + exact count/total + 100% valid 9-digit EIN) plus honesty-boundary and coverage
  assertions. Full suite now 27 tests, all passing.

## 0.1.0 — 2026-07-07

Initial prototype (local-only; not published to npm, not pushed to GitHub).

- SQLite-backed MCP server wrapping BetaNYC's New-York-City-Budget data.
- 7 tools: `search_awards`, `get_awards_by_ein`, `search_transparency_resolutions`,
  `get_legistar_link`, `search_capital_projects`, `get_terms_conditions`,
  `list_available_fiscal_years`.
- `scripts/build-index.mjs` builds `data/budget.db` from a committed CSV snapshot
  (awards/terms/capital FY2025–FY2027, FY2026 transparency resolutions,
  FY2008–FY2027 Legistar crosswalk).
- `test/journeys.test.js` re-runs all 8 validated user journeys through the MCP
  protocol (10 tests, all passing).
