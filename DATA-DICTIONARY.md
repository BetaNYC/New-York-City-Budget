# Data Dictionary

Every column in every CSV this repository produces, what it means, and how the files join to each other. For *how each fiscal year is parsed* and its reconciliation status, see [`code/PARSING.md`](code/PARSING.md). For known data limitations, see [`DATA-ANOMALIES.md`](DATA-ANOMALIES.md).

**Generated:** 2026-07-08. Covers FY2009–FY2027.

> **2.0 (2026-10-14): PDF-derived files are retired.** The Schedule C (awards, initiatives,
> appendices), Terms & Conditions, per-year §254 capital, transparency-resolution,
> `data/combined/` and `data/recovered/` files below were extracted from the adopted-budget PDFs.
> Their definitions stay here because the files stay in the repository as a historical record;
> they are not served by `@betanyc/nyc-budget-mcp` 2.0 or shown on the Pages site, and should not
> be cited as current. For each family-year already redone, they are under `data/retired/{year}/`
> at the same path ([`data/retired/README.md`](data/retired/README.md)). The MCP serves only `data/{year}/expense_disclosure/`,
> `data/disclosure_years.csv` and `data/capital/` (`council_capital_awards.csv`,
> `council_vs_omb_by_budget_line.csv`).
>
> **Reviewed PDF tables (2026-10-20):** `data/fy{NN}/pdf/` holds a new, checked generation of PDF
> tables, listed in `data/pdf_years.csv` (section below). They reach the MCP only when their year's
> status is `closed`.

---

## Coverage at a glance

Not every document type exists (or is machine-readable) for every year. This matters: the discretionary **award** files — the ones with per-organization EINs — only exist **FY2015 onward** (FY2015 is the earliest Schedule C year with an award file). For FY2009–FY2014 the repo has initiatives-level Schedule C files only. The PDFs for those years do print per-organization award rows with EINs, and FY2008 prints 1,674 member-item rows without EINs; no parser here extracts them. **Corrected 2026-10-20:** earlier text said FY2009–FY2014 have no organization/EIN detail because designations were made after adoption. See [`DATA-ANOMALIES.md`](DATA-ANOMALIES.md) §2 for the evidence.

| FY | Schedule C | Terms & Conditions | Capital §254 | Transparency Resolutions |
|----|-----------|--------------------|--------------|--------------------------|
| 2009 | initiatives only | — | — | — (scanned; see anomalies) |
| 2010–2014 | initiatives only | — | — | ✔ |
| 2015 | see PARSING.md | ✔ | — | ✔ |
| 2016–2018 | **awards + initiatives** | ✔ | — | ✔ |
| 2019 | **awards + initiatives** | — | — | ✔ |
| 2020 | **awards + initiatives** | — | ✔ | ✔ |
| 2021 | **awards + initiatives** | ✔ | — | ✔ |
| 2022–2024 | **awards + initiatives** | ✔ | ✔ | ✔ |
| 2025–2027 | **awards + initiatives** | ✔ | ✔ | 2026 only |

**Separately, the Council's expense funding disclosure workbooks give an EIN-level award list for FY2009 and every year FY2011–FY2027** (`data/{year}/expense_disclosure/`, below). It is a parallel dataset from a different source and a later moment, not a fill for the Schedule C gaps in this table.

"awards" = the `_awards.csv` file with per-organization EINs. **EIN-keyed analysis of the Schedule C files is valid FY2015–FY2027.** The FY2009–FY2014 files are initiatives-only; the PDFs print award rows with EINs that were never extracted (corrected 2026-10-20, DATA-ANOMALIES §2). (The budget MCP's 1.x award tools served these files; 2.0 removed them and serves the disclosure instead.) See [`DATA-ANOMALIES.md`](DATA-ANOMALIES.md) for the full gap list.

---

## `data/{year}/schedule_c/{year}_schedule_c_awards.csv`

One row per discretionary designation to a named organization. **The primary who-got-what file. FY2015+ only.**

| Column | Type | Meaning |
|--------|------|---------|
| `category` | text | Schedule C category (e.g. "Aging Discretionary"). Sums to the printed category TOTAL. |
| `initiative` | text | The Council initiative the award falls under (e.g. "Cultural After-School Adventure (CASA)"). |
| `award_type` | text | `member_item` (an individual Council Member's local designation) or `initiative_provider` (a provider named collectively under a citywide initiative). |
| `member` | text | Sponsoring Council Member **surname**, or a borough delegation ("Brooklyn Delegation") or "Speaker". Not a full name — join to a roster for district. |
| `organization` | text | Recipient organization name. **Best-effort text; a minority are imperfect.** The EIN + amount are the reliable fields. |
| `program` | text | Specific program/site the funds support. **This is the field that distinguishes grantees sharing one fiscal-sponsor EIN** (see EIN note below). |
| `ein` | text | Recipient tax ID, **9 digits, no hyphens**. The reliable cross-system join key (to IRS 990 data, and across BetaNYC's other datasets). |
| `amount` | number | Dollars designated. Exact against the source. |
| `agency` | text | The City agency that implements the funds (DYCD, DFTA, DCLA, …). |
| `purpose` | text | Free-text description of the funded use (where the source provides it). |

**EIN caveat (load-bearing):** a single EIN can be a **fiscal sponsor** — a passthrough for many unrelated programs. EIN `13-2612524` ("Delegation Fund for the City of New York, Inc.") covers dozens of grantees. To isolate one grantee (e.g. BetaNYC), filter on `ein` **and** `program`. EIN alone returns the whole pool.

## `data/{year}/schedule_c/{year}_schedule_c_initiatives.csv`

Authoritative category/initiative totals. **One row per initiative; sums exactly to each category's printed TOTAL.** This is the file that reconciles, and the *only* Schedule C file for FY2009–FY2014.

| Column | Type | Meaning |
|--------|------|---------|
| `category` | text | Schedule C category. |
| `agencies` | text | Agency or agencies administering the initiative. |
| `initiative` | text | Initiative name. |
| `amount` | number | Total dollars for the initiative. |

## `data/{year}/schedule_c/{year}_appendix_*.csv`

Detail breakouts by funding stream: `_a_aging` (Aging Discretionary), `_b_local` (Local Initiatives — adds an `agency` column), `_c_youth` (Youth Discretionary). **These are separate designations from the award body, not a subset of it — adding appendix rows to body award rows double-counts nothing.** Evidence for every year, from the Council's disclosure `source` column: [`data/DISCLOSURE-COVERAGE.md`](data/DISCLOSURE-COVERAGE.md) §4 and DATA-ANOMALIES §23. (This is about award rows, not the printed category `TOTAL`s.) Header-only for FY2015–FY2017 and FY2019–FY2020 (an extraction gap, GitHub #59: the PDFs print them); FY2018 has aging only.

| Column | Type | Meaning |
|--------|------|---------|
| `member` | text | Sponsoring Council Member surname. |
| `organization` | text | Recipient organization. |
| `program` | text | Program/site. |
| `ein` | text | Recipient tax ID (9 digits). |
| `amount` | number | Dollars. |
| `agency` | text | Implementing agency (`_b_local` only). |
| `purpose` | text | Free-text use description. |

## `data/{year}/expense_disclosure/{year}_expense_awards.csv`

The NYC Council's own **expense funding disclosure** workbooks
(`source/expense-funding-disclosure/`), one row per row the workbook prints (normally one per
designation; exact copies are kept and flagged, see `duplicate_group`), **FY2009 and FY2011–FY2027**
(FY2013–FY2027 from the RnD site; FY2009, FY2011, FY2012 from the Council's own workbooks as
archived by the Internet Archive; FY2010 deliberately not loaded, see `data/disclosure_years.csv`
below). A **parallel
award-level dataset**: it is not derived from the adopted-budget PDFs, it does not feed the
Schedule C files above, and its totals are not the adopted Schedule C totals. Built by
`code/parse_expense_disclosure.py --write`; per-year counts, totals and printed-total
reconciliation are in `code/PARSING.md` and each year's `{year}_expense_reconciliation.txt`.

Status values beyond Cleared/Pending, all `status_norm = other`, raw value kept: `Government` (FY2011 136 rows, $2.6M; FY2012 49 rows, $235.2M: a City agency is the recipient), `Pending FC Clearance` (FY2011, 3), `CBO Defunded` (FY2012, 155 rows, all $0). None is defined by the Council; report `Government` as its own line, never as cleared (#89 B3, B4).

Column names follow the disclosure's own fields, not the Schedule C vocabulary (`legal_name`, not
`organization`; `council_member`, not `member`).

| Column | Type | Meaning |
|--------|------|---------|
| `fiscal_year` | int | From the workbook's **file name**. FY2013, FY2014 and FY2016 have no Fiscal Year column; where one exists it agrees in every row. |
| `mocs_id` | text | Mayor's Office of Contract Services ID (`FY25 00001`). **FY2024+ only**, blank before. Identifies a row within one snapshot; not stable across snapshots (DATA-ANOMALIES §22). Its join to registered contracts / Checkbook is unverified. |
| `od_mocs_id` | text | **Cross-reference, not a source** (#89 A4): the MOCS ID NYC Open Data `4d7f-74pe` gives the same designation (`FY09 5052`), FY2009–FY2021 only, the only MOCS IDs that exist for those years. Set only on an **unambiguous pair**: within the fiscal year, this is the only Council row and the Open Data row the only Open Data row in their (EIN, amount rounded half-up to whole dollars) bucket, and the amounts agree per `od_match`. Blank otherwise (a shared bucket, a blank EIN, no Open Data row, or FY2022+): 54,970 of the 89,923 FY2009–FY2021 rows carry one. Open Data's 8-digit EINs (a lost leading zero) are padded before matching. Read from the committed extract `source/open-data-4d7f-74pe/4d7f-74pe-keys.csv.gz`. Two FY2009 values repeat because Open Data repeats them (`FY09 Not an Award` ×2, `FY09 2039` ×2). Open Data's statuses, names and addresses are never copied in. |
| `od_match` | text | How the amounts of an `od_mocs_id` pair agree: `exact`, `rounded_cents` (Open Data rounded FY2009–FY2011 amounts to cents: our `7481.296758`, theirs `7481.30`) or `rounded_dollars` (FY2012 on: `6333.33` vs `6333`). Blank exactly when `od_mocs_id` is. |
| `source` | text | Funding stream as the Council names it: `Local`, `Youth`, `Aging`, `Speaker's Initiative`, or a named citywide initiative. |
| `council_member` | text | Sponsor as printed. **The roster at the time the workbook was exported, not at adoption** — never a join key (see DATA-ANOMALIES §21). A substring of it blends people: `Levin` is in `Levine`, `Won` in `Wong`. |
| `council_member_id` | text | **Derived** (GitHub #72): the Legistar person ID the printed name resolves to **for that fiscal year**, from `data/disclosure_council_member_crosswalk.csv`; blank unless `council_member_type` is `member` or `member_outside_fy`. `Levin` is 7567 (Stephen T. Levin), `Levine` 7634 (Mark Levine). Filter on this, not on the name, to mean one person. |
| `council_member_type` | text | **Derived** (GitHub #72). `member` — exactly one Legistar person has the printed surname (and initial, if printed) and a recorded vote in that fiscal year. `member_outside_fy` — exactly one person has the name, but no vote that year: the export-time roster naming someone not yet or no longer in office (FY2025 `Wong`, FY2021 `Aviles`, FY2020 `D. Diaz`); the ID is given, the type says it is not that year's member. `ambiguous` — two people of that name voted that year (FY2014 and FY2022 `Barron`, FY2014 `Vallone`); no ID, never guessed. One such value is typed `member` by a recorded **file convention** instead: FY2021 bare `Diaz` is Ruben Diaz, Sr. (7744), because the same workbook prints Darma V. Diaz as `D. Diaz` (crosswalk `method` begins `file_convention`; see below). `unresolved` — no Legistar member has the name: FY2014 `NA` and three multi-member values (`Barron & Eugene`, `Lappin, Koppell/Citywide`, a nine-member FY2011 list); 4 values, 56 rows. **Printed abbreviations** (`LABEL_CONVENTIONS`, 2026-10-16, decided by Marvin on the evidence,
delegated by Noel Hidalgo). FY2009–FY2013 print `CC` where FY2014–FY2027 print `Speaker`, and no
year prints both. The evidence is NYC Open Data `4d7f-74pe` (the full copy), joined to these rows
on `od_mocs_id` = `mocs_id` and re-verified 2026-10-17: every `CC` row that pairs with an Open
Data row is `Speaker` there, 895 of 895 (FY2009 224, FY2011 245, FY2012 219, FY2013 207; the
other `CC` rows have no Open Data pair). The FY2010 Internet Archive workbook, which is not
loaded, also prints `CC` (50 rows, never `Speaker`), consistent with FY2009–FY2013. So `CC` is
typed `speaker`. FY2009 also prints the borough codes `BK`, `BX`, `MN`, `QN` beside `SI`
(already read as Staten Island). Paired with Open Data they are `… Delegation` every time: `QN`
37/37, `MN` 35/35, `SI` 23/23, `BK` 18/18, `BX` 13/13, with no paired row disagreeing. They are
typed `delegation`. FY2009 prints both a code and the bare borough name in the same year (`BK`
18 and `Brooklyn` 50), as it already did for `SI` / `Staten Island`; both are typed
`delegation`. The printed value stays in `council_member`; `method` is
`file_convention:CC=Speaker`, `file_convention:QN=Queens_Delegation`, and so on, and `evidence`
carries the counts. The rule applies to the value in any year. The build stops if a year ever
prints both `CC` and `Speaker`, or a code and that borough's spelled-out `… Delegation` (no year
does; the bare name does not trip it). Multi-member values stay `unresolved`.

**File conventions.** A value the method leaves `ambiguous` may be resolved only by a decision a
person made and recorded in `FILE_CONVENTIONS` (`code/build_member_crosswalk.py`), applied to that
one (fiscal year, value) and no other. One exists. **FY2021 bare `Diaz` → Ruben Diaz, Sr. (7744)**
(Noel Hidalgo, 2026-10-13): Ruben Diaz, Sr. (District 18, Bronx) and Darma V. Diaz (District 37,
Brooklyn) both voted in FY2021, and the workbook prints Darma as `D. Diaz` in the same year, so
bare `Diaz` is read as the other one. Typed `member`; `method` begins `file_convention`. The
evidence is computed from the parsed workbook on every build and written to `evidence`: of
`Diaz`'s 46 Local-stream rows, 18 have city Bronx and 17 a 104xx ZIP (2 Brooklyn, both multi-borough
organizations); of `D. Diaz`'s 24, 14 are Brooklyn / 112xx and none Bronx. **These are grantee
mailing addresses, not where services were delivered**, so they support the reading; they do
not prove it. The build stops if the method stops calling the value ambiguous, if `D. Diaz` is
gone or resolves to someone else, or if the addresses stop pointing that way. (Legistar also
holds a second `Ruben Diaz` record, 5267, with 2002 sponsorships and no recorded vote; it is
never a candidate, and the FY2018-FY2022 record 7744 is the one used for FY2019-FY2021.)

**Outcome, all loaded years FY2009 and FY2011–FY2027 (conventions as of 2026-10-16), as
(year, value) pairs / rows:** `member` 912 / 113,547 (one by file convention, 123 rows);
`member_outside_fy` 3 / 341; `ambiguous` 3 / 189; `unresolved` 4 / 56 (was 12 / 1,196 before
the printed-abbreviation rule); `speaker` 18 / 7,193; `delegation` 97 / 7,870; `citywide` 8 / 434;
`district_label` 5 / 384; `blank` 18 / 26,530. 156,544 rows in all, the disclosure table's count.
`python3 code/build_member_crosswalk.py` prints these.

**Grantee ZIP** (GitHub #70, #247). The address columns are the grantee's **mailing** address as
printed, not where services were delivered.

| Column | Meaning |
|---|---|
| `postal_code` | The ZIP cell as published, never rewritten. |
| `zip` | **Derived** five-digit ZIP, or blank. Read from `postal_code` and the row's `state` against the Census 2020 ZCTAs (`code/zcta_states.py`), then, for the rows that check leaves `ambiguous_extra_digit` or `state_mismatch`, from the street-address check below. |
| `zip_status` | BetaNYC's check of the printed ZIP, not a Council field. It says how `zip` was read and whether it is a 2020 Census ZIP area (ZCTA), in the row's state when one is printed. **`valid`, `padded`, `trimmed` and `repaired_extra_digit` are not checked against the street address:** a real ZIP that is wrong for the street passes as `valid` (DATA-ANOMALIES §22). Values: `valid`, `padded`, `trimmed`, `repaired_extra_digit`, `ambiguous_extra_digit` (no `zip`), `not_a_zcta` (not verified, not fake), `state_mismatch`, `invalid` (no `zip`), `blank` (no `zip`); and from the address check (#247), `repaired_by_address` (was `ambiguous_extra_digit`: the street address matches exactly one NYC address in the City's PAD file, whose ZIP is one of the candidates; `zip` = that ZIP) and `nyc_address_confirmed` (was `state_mismatch`: the address and the printed ZIP are exactly one NYC address, so the printed state is wrong; `zip` unchanged). Rules and counts: DATA-ANOMALIES §22. |
| `zip_candidates` | `;`-joined five-digit ZIPs, set only on `ambiguous_extra_digit` and `repaired_by_address` rows: every one-digit deletion of the six printed digits that is a ZCTA in the row's state. |

### `data/payee-names/` (GitHub #364)

A list BetaNYC made that ties an award recipient (`ein`, `council_name`) to the `payee_name` Checkbook NYC uses, by
name. `matched_how` says how, and `note` names any other EIN the payee name fits. The same name is not proof that two
records are the same organization. `suggestions.csv` is not checked: do not join on it. See
[its README](data/payee-names/README.md) for the rule and how much it covers.

### `data/disclosure_address_check.csv` (GitHub #247)

One row per disclosure row the Census check leaves `ambiguous_extra_digit` or `state_mismatch`
(63 rows, FY2012–FY2027), checked offline against DCP Planning Labs' normalized PAD file (the file
NYC's GeoSearch is built from; **not committed**) by `code/disclosure_address_check.py --pad
<local copy> --write`. `--check` (CI, no PAD needed) fails if the file stops covering exactly
those rows, a printed value changed, or a settled row does not follow from one match. The
disclosure build reads it (`code/parse_expense_disclosure.py`) and refuses a row it no longer fits.

| Column | Meaning |
|---|---|
| `fiscal_year`, `source_row` | The disclosure row. |
| `zcta_status`, `postal_code`, `zip_candidates` | The row as the Census check left it. |
| `borough`, `borough_from` | The borough matched in: from the printed `city` (`city`), else from the ZIP or every candidate ZIP when all point to one borough (`zip`); blank when neither does. |
| `house_number`, `street_key`, `rules` | The match key after cleanup, and the cleanup rules used (`after_comma_dropped`, `unit_dropped`, `name_before_number`). |
| `pad_matches`, `pad_zip`, `pad_bbl` | How many distinct PAD addresses (ZIP and tax lot) match, and the one's ZIP and BBL. |
| `result`, `reason` | `repaired_by_address`, `nyc_address_confirmed`, or `left` (unchanged), and why. |
| `pad_version`, `pad_sha256` | The PAD release (`26c`) and the sha256 of the downloaded CSV. |

## `data/{year}/terms/{year}_terms_and_conditions.csv`

Reporting mandates the Council attaches to appropriations. **No printed totals to reconcile against** — this is a list of conditions, not dollars.

| Column | Type | Meaning |
|--------|------|---------|
| `item_number` | text | Condition item number (synthetic/sequential for pre-FY2019 docs that don't number their items — see anomalies). |
| `agency_name` | text | Agency the condition binds. |
| `agency_code` | text | Numeric agency code. |
| `units_of_appropriation` | text | Unit(s) of appropriation the condition attaches to. |
| `num_units` | number | Count of units referenced. |
| `report_deadlines` | text | Reporting deadline date(s), where stated. |
| `coverage_period` | text | Period the report must cover, where stated. |
| `condition_text` | text | Full text of the condition. |

## `data/{year}/capital/{year}_capital_projects.csv`

Section 254 changes to the adopted capital budget.

| Column | Type | Meaning |
|--------|------|---------|
| `part` | text | Document part/section. |
| `agency` | text | Agency the project belongs to. |
| `budget_line` | text | Capital budget line ID. |
| `sub_id` | text | Sub-project ID within the budget line. **Not a Checkbook contract key** — there is no clean join from here into spending data (see anomalies). |
| `boro` | text | Borough: M/X/K/Q/R (Manhattan/Bronx/Brooklyn/Queens/Staten Island). |
| `fy1` | number | Allocation in the adoption year. |
| `fy2`–`fy4` | number | Out-year allocations. |
| `sponsor` | text | Sponsoring Council Member surname; co-sponsored rows list several. |
| `title` | text | Project title. |
| `building_code` | text | Building code, where applicable. |
| `school_code` | text | School code (DOE/SCA projects). |

**Document-type variance:** FY2025/FY2026/FY2027 (and the backfilled FY2020/FY2022/FY2023/FY2024) use the "Capital Project Detail" schedule and reconcile against printed `TOTALS FOR <agency> (N PROJECTS)` subtotals. **FY2025's canonical capital detail** is parsed from the Council-version supporting-detail book (`fy25_capital_projects.csv`) and reconciles **30/30** agency subtotals plus both grand totals — Part I $775M / 1,327 projects, Part II $158,992,000 / 181 projects, Part III cross-tab 106/106 entities — making it directly comparable to FY2026/FY2027. A separate FY2025 "Appropriation Changes" resolution book (all executive-capital changes, ~$5.2B) is a *different* document type — a different schema (no borough/sub_id/sponsor, adds an `action` column) with no subtotals — retained for provenance as `fy25_capital_changes_appropriation.csv` and labeled `NOT RECONCILABLE`.

## `data/{year}/transparency-resolutions/` — `resoNN_*.csv` + `{year}_transparency_all.csv`

Post-adoption discretionary designations, rescissions, and purpose changes. **Not reconciled against printed totals** (labeled `NOT RECONCILABLE`). FY2013 onward print none; FY2009–FY2012 charts do, and only FY2009 is checked against them ([`DATA-ANOMALIES.md`](DATA-ANOMALIES.md) §1, §28; [`code/PARSING.md`](code/PARSING.md)). For the other years the only internal check is that transfers (rescind + re-designate) net to zero. **Corrected 2026-10-20:** this said "No printed totals" for every year.

| Column | Type | Meaning |
|--------|------|---------|
| `resolution` | text | Which Transparency Resolution (e.g. "Reso 1"). |
| `date` | date | Adoption date of the resolution. |
| `chart` | text | The source chart/initiative the row came from. |
| `fiscal_year` | number | The fiscal year the designation applies to. **May differ from the containing file's year** — a `{year}_transparency_all.csv` embeds prior-year rows (see anomalies). Always filter on this column, not the filename. |
| `action` | text | `designate` / `rescind` / `purpose_change`. **Rescissions carry negative `amount`.** |
| `source` | text | Funding source/initiative. |
| `council_member` | text | Sponsoring Council Member surname. |
| `organization` | text | Recipient. **Low text-confidence FY2010–2013** (see anomalies) — financial columns remain reliable. |
| `program` | text | Program/site. |
| `ein` | text | Recipient tax ID (9 digits) — reliable across all years. |
| `amount` | number | Dollars (negative for rescissions). |
| `agency` | text | Implementing agency. |
| `agy_num` | text | Numeric agency code. |
| `ua` | text | Unit of appropriation. |
| `purpose` | text | Free-text use description. |
| `flags` | text | Parser-emitted quality/notes flags. |

## `data/combined/`

Cross-year roll-ups built by [`code/build_combined.py`](code/build_combined.py). Same columns as the per-year files with a leading `year` column, plus derived `category_canonical` and `initiative_canonical` columns (see below).

- `all_years_awards.csv` — `year, category, category_canonical, initiative, initiative_canonical, award_type, member, organization, program, ein, amount, agency, purpose` (FY2015–FY2027; `purpose` is carried through so source-distinct rows are not collapsed into false duplicates — see DATA-ANOMALIES #10)
- `all_years_initiatives.csv` — `year, category, category_canonical, agencies, initiative, initiative_canonical, amount`

**`initiative_canonical`** is a **derived** field, not from source: it is the stable longitudinal key for an initiative across years. `initiative` still preserves the exact source spelling; `initiative_canonical` unifies the spellings the City used for the *same* program (e.g. `&`/`and`, curly vs. straight apostrophe, a leading `*` marker). Join on `initiative_canonical` for year-over-year analysis; cite `initiative` when quoting a specific document. Derivation: `initiative_canonical = initiative_name_crosswalk[initiative]` if the raw spelling is mapped, else a deterministic house-style normalization of `initiative`. See DATA-ANOMALIES #17.

**`category_canonical`** is likewise a **derived, editorial** field: the stable key for a category (the viz "Fund" axis) across years. `category` preserves the exact source label; `category_canonical` unifies the labels the City used for the *same* program area — an ALL-CAPS era vs Title Case, a `Services`/`Initiative` suffix drift, plurality, and the *Senior Services → Older Adult Services* rename. Derivation: a split override on `(category, initiative)` if present (a few early compound categories are split at the initiative level), else `category_name_crosswalk[category]`, else the raw category verbatim (retired categories are left as-is). Unlike `initiative_canonical`, these merges reflect **human editorial judgment** (confirmed against the organizations funded under each name), not just mechanical normalization. See DATA-ANOMALIES #18.

## `data/combined/category_name_crosswalk.csv`

Maps collision-prone raw category labels to a canonical program-area name. One row per non-identity mapping; categories left as-is are not listed.

| Column | Type | Meaning |
|--------|------|---------|
| `raw_category` | text | A verbatim `category` label as it appears in a source-year CSV. |
| `initiative` | text | Blank = the rule applies to the whole category. A specific initiative = a **split override** (a compound category whose lines route to different modern homes); it takes precedence over any category-level rule. |
| `category_canonical` | text | The canonical program-area name this maps to. |
| `basis` | text | `casing` (ALL-CAPS→Title Case), `editorial` (confirmed name merge / rename), or `split-crossref` (compound category resolved at the initiative level). |

## `data/combined/initiative_name_crosswalk.csv`

Maps each collision-prone raw initiative spelling to one canonical program name. **One row per raw spelling that participates in a collision group** (spellings that never collide are normalized on the fly by `build_combined.py` and are not listed here).

| Column | Type | Meaning |
|--------|------|---------|
| `raw_initiative` | text | A verbatim `initiative` spelling as it appears in a source-year CSV. |
| `initiative_canonical` | text | The unified program name every spelling in this group maps to. |
| `tier` | text | `mechanical` (case / whitespace / `&`-`and` / apostrophe / leading `*` — auto-safe) or `review` (hyphenation / dropped-word — maintainer-gated). |
| `confidence` | text | `high` (mechanical) or `review`. **Do not treat a `review` row as an authoritative merge until a maintainer has accepted it.** |
| `note` | text | Pipe-delimited cause tags (e.g. `curly-apostrophe`, `ampersand-vs-and`, `hyphenation`). |

## `data/combined/legistar_crosswalk.csv`

Links each budget **source document** to its NYC Council **Legistar** legislative record. **One row per document, FY2008–FY2027** (covers years not yet parsed to CSV).

| Column | Type | Meaning |
|--------|------|---------|
| `fiscal_year` | number | FY2008–FY2027. |
| `document_type` | text | `schedule_c`, `terms_conditions`, `capital_a`, `capital_b`, `transparency_reso`, or `transparency_reso_NN`. |
| `local_file` | text | Repo-relative path to the source PDF (`source/FYnn/…`); blank for matter-only rows. |
| `legistar_matter_number` | text | e.g. `Res 0974-2025`. |
| `legistar_url` | text | Legistar detail-page URL. |
| `adoption_date` | date | Date the matter was adopted. |
| `status` | text | `confirmed` (matter verified), `candidate` (anchor/exhibit, not upgraded), or `not_located` (no matter found). **Do not cite a candidate/not_located row as authoritative.** |
| `notes` | text | Provenance qualifier (e.g. "inferred exhibit"). |

---

## How the files join

- **`ein`** — the primary cross-system key (award ↔ transparency ↔ external IRS 990). 9 digits, no hyphens. Checkbook NYC's files have no EIN; match those by organization name and check each match. Watch the fiscal-sponsor pooling caveat above.
- **`(ein, amount)`** — the join between the expense-disclosure dataset and the Schedule C award files, as a multiset within one fiscal year. Never `ein` alone (fiscal sponsors), never the sponsoring member (the disclosure's roster is export-time).
- **`mocs_id`** — expense disclosure, FY2024+ only: a per-row identifier within one snapshot. Not stable across snapshots; a join to registered contracts / Checkbook is unverified.
- **`initiative_canonical`** — the stable key for tracking one initiative across years in the combined roll-ups. Join on this, not the raw `initiative`, for longitudinal analysis (the City's spelling of an initiative drifts year to year — see DATA-ANOMALIES #17).
- **`category_canonical`** — the stable key for tracking one category (Fund/program area) across years. Join on this, not the raw `category`, for longitudinal Fund-axis analysis (an editorial consolidation — see DATA-ANOMALIES #18).
- **`member` / `council_member` / `sponsor`** — surname only; join to a Council roster for district/full name.
- **`fiscal_year` / folder year** — align on the *column*, not the filename, for transparency files.
- **`legistar_matter_number`** — the crosswalk is the bridge from a document to its legislative record; no budget CSV carries the matter number inline.

## `data/disclosure_years.csv`

One row per fiscal year of the expense disclosure, loaded or not. Written by
`code/parse_expense_disclosure.py --write` (checked by `--check`). Sums are this repo's arithmetic
on the rows, never a Council figure.

| Column | Meaning |
|--------|---------|
| `fiscal_year` | The year. |
| `loaded` | `yes`, or `no` for a year whose workbook exists but is deliberately not in the dataset (FY2010). |
| `source_kind` | `council_rnd` (rnd.council.nyc.gov, `source/expense-funding-disclosure/`) or `internet_archive` (a Wayback capture in `source/wayback-council/files/`). |
| `source_path`, `url`, `wayback_timestamp`, `retrieved`, `sha256` | Where the workbook is in the repo, its original URL, the capture timestamp (Internet Archive only), the date we downloaded it, and its sha256 (equal to the folder's `MANIFEST.csv`; the build stops if the file differs). |
| `sheet`, `award_rows` | The sheet read, and the rows kept. |
| `cleared_rows` … `other_amount`, `total_amount` | Rows and dollars by `status_norm`, and the total. |
| `row_flagged` | Rows with a `row_flag`. |
| `early_snapshot` | `yes` for a workbook frozen while much of it was Pending and never revised (FY2009, FY2013): do not headline its Cleared total. |
| `note` | Why a year is an early snapshot or not loaded, with its counts. |

## `data/pdf_years.csv` and `data/fy{NN}/pdf/{family}/` (reviewed PDF tables)

**Added 2026-10-20 (GitHub #102).** A second generation of PDF-derived tables, re-read from the PDFs
with every printed total checked and every doubt listed for a person (epic #101). They are separate
from the retired PDF files above, which stay untouched. Written by `code/build_pdf_promoted.py
--write` (checked by `--check`), which re-runs `code/review_capital_sd.py` and
`code/review_terms.py`. The review that produced them: `research/2026-10-20-fy27-capital-terms-review/`.

**Not served yet.** The MCP serves a family only when its `status` is `closed`; `reviewed` rows can
appear only in a local explorer build made with `--include-reviewed`, labeled "checked, review in
progress".

### `data/pdf_years.csv`

One row per (fiscal year, PDF family) promoted.

| Column | Meaning |
|--------|---------|
| `fiscal_year`, `family` | The year and the family folder name (`capital_sd`, `terms`; `schedule_c` to come). |
| `source_pdf`, `pdf_sha256` | The PDF in `source/` and its sha256; the build stops if the file differs. |
| `issue` | The year's GitHub issue (FY2027: 102). |
| `status` | `reviewed`: every check ran and its flags are listed, not yet signed off. `closed`: the year's issue is closed. Only a person sets `closed`. |
| `rows`, `flagged` | Rows in the family's main table, and how many carry a flag. |
| `printed_totals_tied` | Printed totals that tie / printed totals checked (`28/28`), or `n/a` when the PDF prints none. |
| `note` | What the tables hold and where the review file is. |

### Columns on every row (the row contract)

| Column | Meaning |
|--------|---------|
| `fiscal_year` | Integer. |
| `source_pdf`, `pdf_sha256` | As in `pdf_years.csv`. |
| `pdf_page` | 1-based PDF page (not the printed "Page N of M"). |
| `bbox_pt` | The row's box, `x0,top,x1,bottom` in PDF points on the **unrotated** page, origin top-left. The capital book's pages carry `/Rotate 90`; the box is in the page's own (portrait) coordinates. Blank where the row is not one place on a page (totals lines, the FSR table). |
| `review_id` | Blank, or the `;`-joined ids of this row's entries in the family's `_review.csv`. |
| `flags` | Blank, or the `;`-joined `check_id`s of those entries. |

Values are as printed. Where a value is parsed (amounts), the printed text is kept beside it
(`*_printed`, `*_raw`).

### `data/pdf_council_member_crosswalk.csv` (GitHub #51)

The printed `member` of the Schedule C awards and the transparency rows, resolved to a Legistar
person per fiscal year. One row per (`family`, `fiscal_year`, `council_member`) of every
family-year `data/pdf_years.csv` lists as reviewed or closed. Built by
`code/build_member_crosswalk.py`, with the **same roster and rules as the disclosure crosswalk**
(#72, above): `--write` writes both files, `--check` fails if either is stale.

| Column | Meaning |
|---|---|
| `family` | `schedule_c` or `transparency` |
| `fiscal_year` | The row's `fiscal_year`: Schedule C's adopted year, a resolution's own year. Not `budget_fiscal_year`: a resolution that changes an earlier year's budget mostly prints the member in office when it passes (resolving on the budget year put 42 pairs outside the person's service, against 5). |
| `council_member` | The printed `member`, exactly as in the tables (blank included) |
| `rows` | Rows with that value that year; the MCP build checks these against the loaded tables |
| `council_member_type`, `council_member_id`, `legistar_full_name`, `method`, `evidence` | As in the disclosure crosswalk. `member_outside_fy` says why in the PDF's terms: all 5 are FY2019–FY2023 resolution rows that change an earlier year's budget and name that year's member (Garodnick, Gentile, Ferreras-Copeland, Espinal, Levine). |
| `candidate_ids` | `ambiguous` only: the Legistar IDs it could be, `;`-separated, so a search for one of them can say which rows it could not count |

Not resolved, by design: Schedule C's `sponsor` (co-sponsor lists, like `capital.sponsor`) and
`delegation` columns. There are no file conventions here; the disclosure's FY2021 `Diaz` rule
rests on that workbook's own evidence and applies to it only. Never join Schedule C to the
disclosure on the name (DATA-ANOMALIES §21: they print different rosters).

**Outcome (rows):** Schedule C — `member` 56,165; `ambiguous` 328 (FY2021 and FY2022 `Diaz`,
FY2022 `Barron`, FY2026 `Sanchez`); `unresolved` 3 (`N/A`); `speaker` 2,070; `delegation` 465;
`citywide` 72; `district_label` 247; `blank` 16,922. Transparency — `member` 33,550;
`member_outside_fy` 12; `ambiguous` 235 (adds FY2023 `Rodriguez`, where neither match voted);
`unresolved` 66 (misspellings such as `Ferraras`, `Menchcaca`, `Dinowtiz`, `D Diaz`; member and
delegation in one cell, such as `Powers/Manhattan`; `Local`, `Anti-Poverty`); `speaker` 1,561;
`delegation` 5,271; `citywide` 51; `district_label` 251 (including FY2026 `Council District 2`
and `3`, read by the same district rule as `CD 22`); `blank` 12,624. The non-person values #51
listed from the retired parser (`Center`, `Placement`, `The`, `Program`, `Brooks-`) are not in
the checked tables.

### `data/fy27/pdf/capital_sd/`

The FY2027 §254 supporting-detail book.

| File | Rows | What |
|---|---:|---|
| `fy27_capital_sd_projects.csv` | 1,391 | Parts I (1,213) and II (178). `part`, `agency` (section heading), `sub_id` (`HD CC1047`, the printed SUB ID: agency code + Council ID), `budget_line` (`HD D020`), `boro`, `title` (B:/S: codes removed into `building_code`, `school_code`), `fy2027`–`fy2030` (whole dollars; blank where nothing is printed), `sponsor` (as printed, multi-member lists kept), `title_raw` / `sponsor_raw` (line breaks kept), `fy20NN_printed` |
| `fy27_capital_sd_orgs.csv` | 127 | Part III, one row per printed budget-line row: `organization`, `budget_line`, `fy2027`–`fy2030`, the organization's printed line (`org_printed_fy20NN`), `org_status` (`OK` when its rows sum to it), `org_pdf_page`, `org_bbox_pt` |
| `fy27_capital_sd_totals.csv` | 31 | The 28 `TOTALS FOR` lines (`kind = totals_for`: printed count and sums, computed `rows` and `sum_fy20NN`, `status`) and the p.61 summary (`kind = summary`) |
| `fy27_capital_sd_review.csv` | 116 | The review queue: `review_id`, `check_id`, `severity` (`critical` / `warn`), page, row, `dollars`, `note` |

Part II's 30 `MA`-series rows (`0N` budget lines) are not in Part I or the Council's additions;
meaning unconfirmed. The Council workbook (`data/capital/`) is the structured source for the same
projects: Part I matches it on 1,215 of 1,215 non-zero amounts.

### `data/fy27/pdf/terms/`

The FY2027 Terms and Conditions.

| File | Rows | What |
|---|---:|---|
| `fy27_terms_conditions.csv` | 75 | One per numbered condition: `item_number`, `page_start`, `page_end`, `page_boxes` (`page:x0,top,x1,bottom`, `|`-joined; `pdf_page`/`bbox_pt` are the first), `kind` (`expense`, `capital`, `capital+expense`), `agency_name` / `agency_code` (`;`-joined when a condition names several agencies), `units_of_appropriation` (`agency_code:unit`), `num_units`, `budget_lines`, `dates_mentioned`, `report_deadlines` (dates after "no later than"), `heading_raw`, `condition_text` (lines joined), `condition_text_raw` (line breaks kept) |
| `fy27_terms_units.csv` | 269 | One per unit-of-appropriation or budget-line heading line, with its own `pdf_page` and `bbox_pt` |
| `fy27_terms_fsr_table.csv` | 6 | The DOE Financial Status Report schedule in condition 15 (pp.7–8), cells as printed |
| `fy27_terms_review.csv` | 37 | The review queue, as above |

## `data/capital/` (Council capital, structured sources only)

Built by `code/build_capital_council.py`; overview, sources per year and code meanings in
[`data/capital/README.md`](data/capital/README.md). A separate dataset from the PDF-derived
`data/{year}/capital/` files above.

### `council_capital_awards.csv`

| Column | Meaning |
|--------|---------|
| `report_year` | The Council's capital list the row comes from (the workbook's year, or t474's `Reported`). |
| `amount_fy` | The fiscal year the amount is for: the report year, or an out-year. Blank only on a `split_record_amount_unknown` row. On 4 rows BetaNYC filled it in: see `row_flag`. |
| `project_id` | The Council's ID as printed (`E  CN459`, `E CN0001`, `CC0001`): unique within a year only, internal to budget negotiations, **not** an FMS project ID. Blank in FY2015 (none printed). |
| `borough` | As printed: `K M Q R X`, `C` citywide; `A` and lower-case values are kept, meaning unconfirmed. |
| `budget_line` | As printed (`P  D018`, `PW-DN846`). Blank in FY2016 (none printed). FY2015's comes from its "Project" column, which holds budget lines. |
| `budget_line_norm` | **Derived:** agency code, one space, line (`P D018`); blank when `budget_line` has no budget-line shape. The join key to OMB. |
| `council_district` | As printed: a comma list of district numbers and codes (00 Speaker, 88–99; `data/capital/README.md`). **Unusable for t474 years**: Open Data collapsed the lists into one number. |
| `sponsor` | As printed: member surnames, delegations, caucuses, "Technical Adjustments", "Admin". |
| `title`, `description` | As printed. t474's FY2019 `title` often names the organization. |
| `amount` | Dollars, as printed; negative on some technical adjustments; blank only on a flagged split record. On 4 rows BetaNYC filled it in: see `row_flag`. |
| `source_kind` | `council_workbook`, `open_data_t474`, or `pdf_capital_sd` (#202: FY2018 only, **PDF-derived**, Part I of the checked §254 book whose review is `closed`; `source_file` is the PDF, `source_row` its page and row such as `p4r1`, `council_district` blank because the book prints none, `sponsor` upper case as printed). |
| `source_file`, `source_row` | The workbook and its 1-based sheet row, or the t474 file and the row's SODA `:id`. |
| `row_flag` | `split_record_amount_unknown`: a t474 record broken across rows whose amount the Council's own files cannot prove (data/capital/RECONCILIATION.md §2); none today. `amount_filled_by_betanyc_fy<year>_sec254_pdf_p<page>`: **BetaNYC filled in `amount` and `amount_fy`**, because the t474 record is broken and has none; the amount is printed in the Council's §254 book for that year, on that PDF page (4 rows: FY2020 `E CN817` and `E CN832`, FY2022 `E CN673`, FY2023 `E CN136`). The other columns are as t474 has them. Blank otherwise. |

### `omb_capital_budget_council_lines.csv` and `omb_commitment_plan_council_lines.csv`

OMB's rows on Council-series budget lines (the line part starts with `D`), every release, values
as served. Capital Budget (`46m8-77gv`): `pub_date`, `release` (`adopted` for the last release of
each first fiscal year, published in July every year 2018–2026), `proj_type`, `budget_line`,
`budget_line_norm`, `budget_line_title`, `funding` (C City non-exempt, E City exempt, F federal,
S state, P private), `yr1_fy`, `year1_amt`…`year4_amt` (**dollars**; year N is `yr1_fy` + N − 1,
per OMB's data dictionary), `source_row` (`:id`). Commitment Plan (`2cmn-uidm`): the same idea
with `funding` CITY / NON CITY, `num_yrs_prsnt`, and `year1_amt_k`…`year5_amt_k` in
**thousands of dollars**.

### `council_vs_omb_by_budget_line.csv`

`report_year`, `budget_line_norm`, `omb_pub_date` (the adopted release used), `council_rows`,
`council_y1` / `omb_y1` (the report year), `council_y2` / `omb_y2` (the next year), `verdict`:
`match` (both years equal to the dollar), `differ`, `council_only`, `omb_only`. OMB amounts are
summed over funding sources. This repo's arithmetic, not a Council or OMB figure.

---

## City agency budgets: `viz/agencies/data/nyc_budget.csv` (NYC Open Data `mwzb-yiwb`)

Added 2026-11-09 (#268). The other half of the repo (epic #272): every City agency's expense
budget, not the Council's discretionary funding. Since #288 the CSV is written from the MCP
index's `agency_budget` table (below) by
[`viz/explorer/scripts/agency-csv.mjs`](viz/explorer/scripts/agency-csv.mjs) (run it with
`python3 code/agency_budget_cleanup.py`), and offered for download at `agencies/data/nyc_budget.csv`.
Full column notes: [`viz/agencies/data/SCHEMA.md`](viz/agencies/data/SCHEMA.md).

**Source.** NYC Open Data, Expense Budget, [`mwzb-yiwb`](https://data.cityofnewyork.us/d/mwzb-yiwb),
published for the Mayor's Office of Management and Budget (OMB). Public; read through the SODA API
(`https://data.cityofnewyork.us/resource/mwzb-yiwb.json`) with no token. Field names are from the
dataset's metadata (`/api/views/mwzb-yiwb.json`), and its data dictionary is in
[`source/open-data-mwzb-yiwb/Expense_Budget_Data_Dictionary.xlsx`](source/open-data-mwzb-yiwb/).

| Source field | Type | Meaning in this repo |
|---|---|---|
| `publication_date` | text, `YYYYMMDD` | The release date. Each fiscal year is released up to three times: Preliminary (January), Executive (April or May), Adopted (June). Each restates the whole budget, so releases are never added together |
| `fiscal_year` | number | The **tag** of the release: the fiscal year being proposed or adopted in it. Not the year of every amount in the row (below) |
| `agency_number`, `agency_name` | text | The agency. Unpadded before 2023 (`40`), padded after (`040`); always compare padded |
| `unit_appropriation_number`, `unit_appropriation_name` | text | The unit of appropriation, the line the budget is adopted by. Padded the same way |
| `adopted_budget_amount` | number | In the release tagged Y: the **FY Y−1** adopted budget |
| `current_modified_budget_amount` | number | In the release tagged Y: the **FY Y−1** budget as modified to the release date |
| `financial_plan_amount` | number | In the release tagged Y: **FY Y** (in the June release, the FY Y adopted budget) |

**The year rule** (DATA-ANOMALIES §57). OMB's printed FY2026 Adopted Budget (Expense, Revenue and
Contract volume, `adopt25/erc6-25.pdf`) is the same publication as the June 2025 release tagged
2026, and heads its columns "Adopted Budget for FY 2025", "Current Modified Budget for FY 2025"
and "Adopted Budget for FY 2026". So:

- **Adopted Y** = `financial_plan_amount` from the June release tagged Y. It equals
  `adopted_budget_amount` in the release tagged Y+1, to the dollar, citywide, FY2017–FY2026.
- **Modified Y** = `current_modified_budget_amount` from the June release tagged Y+1 (the budget as
  modified through June of FY Y, near the year's end; Checkbook NYC's year-end figure can differ).
- The newest year's Modified is blank ("Not yet published") until the next June release.

**Totals are gross.** The rows include intra-city amounts (one agency paying another), which OMB
leaves out of its headline "net total budget". FY2026 adopted: $115,907,309,727 net, plus
$1,884,163,949 intra-city, = **$117,791,473,676** as counted in Open Data. CI pins this total.

| Column | Meaning |
|---|---|
| `Fund` | The agency (`agency_name`, from the newest release the unit appears in). Shown as "Agency" |
| `Department` | The unit of appropriation (`unit_appropriation_name`). Shown as "Unit of appropriation" |
| `Department ID` | The unit's number, zero-padded to 3 digits (text) |
| `Adopted YYYY`, `Modified YYYY` | FY2017–FY2027, by the year rule above. Plain numbers. Blank means not yet published (the newest Modified). `0` is either a real $0 or a unit not in that year's budget: the file keeps the old app's 0s, and the `agency_budget` table below tells them apart |

The names `Fund` and `Department` are from the Look at Cook front end the explorer is adapted
from. As of 2026-11-09: 764 units of appropriation; the 59 community boards are agencies 341–352
(Manhattan), 381–392 (Bronx), 431–444 (Queens), 471–488 (Brooklyn) and 491–493 (Staten Island).

**How it is checked.** [`mcp/test/agency-budget.test.js`](mcp/test/agency-budget.test.js)
re-derives every `agency_budget` cell from the snapshot and checks OMB's printed FY2026 Adopted
Budget (citywide FY2026 and FY2025 adopted, FY2025 modified, Manhattan Community Board 1 on
p. 182E); [`viz/explorer/test/agency-csv.test.mjs`](viz/explorer/test/agency-csv.test.mjs) checks
the CSV equals the table byte for byte. [`code/test_qa_agency_budget.py`](code/test_qa_agency_budget.py) recomputes
all 16,808 cells (764 units × 11 years × 2) from a committed snapshot,
[`source/agency-budget-qa/`](source/agency-budget-qa/README.md), with code that shares nothing
with the pipeline, and fails on any difference, on a file filed one year late, or if the FY2026
total moves.

### `agency_budget` (MCP index and explorer, since 2.1.0, #284)

The same figures as one table, in `mcp/data/budget.db` and `agency_budget.parquet`. The
explorer's City agency budgets view reads JSON built from this table at build time
(`public/data/agency_budget/`: citywide, the agency list, one file per agency; since #302,
checked cell by cell against the table, and the build stops on any difference). Built by [`mcp/scripts/agency-budget.mjs`](mcp/scripts/agency-budget.mjs),
the one place the year rule is coded, from [`source/agency-budget-qa/`](source/agency-budget-qa/README.md).
One row per fiscal year × agency × unit, FY2017 on, where the unit is in that year's adopted
release or the next year's (7,611 rows as of the 2026-11-09 snapshot). The MCP's
`search_agency_budget` and `compare_adopted_modified` and the explorer's City agency budgets view
read it.

| Column | Type | Meaning |
|---|---|---|
| `fiscal_year` | integer | The fiscal year the figures describe (not the release tag) |
| `agency_number` | text | 3 characters, zero kept (`040`) |
| `agency_name` | text | As published in that year's adopted release (or the modified release, if the unit is only there) |
| `unit_number` | text | Unit of appropriation, 3 characters (`001`) |
| `unit_name` | text | As `agency_name` |
| `adopted` | real | `financial_plan_amount`, June release tagged `fiscal_year`. **NULL** when the unit is not in that release ("Not in this year's budget"), never 0 |
| `modified` | real | `current_modified_budget_amount`, June release tagged `fiscal_year` + 1. **NULL** when the unit is not in that release, or it is not out yet ("Not yet published") |
| `adopted_release`, `modified_release` | text | The `publication_date` (`YYYYMMDD`) each figure comes from; NULL with its figure |

Gross, like the CSV. `meta.agency_budget` (JSON) records the dataset, the snapshot's retrieval
time, the first and last year, and each tag's June release.

## OMB's Capital Commitment Plan and City Planning's CPDB (MCP index, since 2.1.0, #250)

Built by [`mcp/scripts/capital-plan.mjs`](mcp/scripts/capital-plan.mjs) from the committed NYC Open
Data snapshots in `source/open-data-2cmn-uidm/`, `source/open-data-djxg-kcfi/` and
`source/open-data-fi59-268w/`, each checked against its `MANIFEST.csv` (sha256 and row count)
before a row is read. Values are as published; the only changes are the budget line's normal form
(`budget_line_norm`, "P D018", the same rule as `council_capital_awards.csv`), dates as
`YYYY-MM-DD`, and a planned commitment's fiscal year. The MCP's `search_capital_plan` reads them.

| Table | Rows | One row per | Unit |
|---|---:|---|---|
| `capital_plan` | 60,738 | plan release (`pub_date`) × budget line × funding (`CITY` / `NON CITY`) | **Thousands of dollars**, as OMB publishes them: `year1_amt_k` … `year5_amt_k`, for `yr1_fy` and the next years. A fifth year OMB did not publish is NULL |
| `cpdb_commitments` | 41,277 | planned commitment: project (`maprojid`) × budget line × date | Dollars (DATA-ANOMALIES §59). `plan_fy` is the fiscal year of `plancommdate`, July to June |
| `cpdb_projects` | 12,929 | FMS project (`maprojid`) | Dollars: planned, adopted, allocated, committed and spent totals, and `spent_total_checkbooknyc`. **No budget line**; a project's totals are the whole project's, never split to a line |
| `cpdb_codes` | — | sponsor agency or commitment code | The name behind each code in `cpdb_commitments` |
| `capital_plan_sources` | 3 | dataset | Each snapshot's file, sha256, rows, `rowsUpdatedAt`, retrieval date, unit and CPDB version |

`capital_plan` leaves out the one `2cmn-uidm` row with no release, line or year (amounts that look
like grand totals), as `code/build_capital_council.py` does; 343 rows whose `budline` does not
start with their `projtype` have no `budget_line_norm`. These tables link to the Council's capital
list by budget line only: Council project IDs appear in no OMB or DCP dataset.
