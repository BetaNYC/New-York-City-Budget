/**
 * MCP server: tool definitions + call routing for the NYC budget data.
 *
 * The NYC Council's expense funding disclosure workbooks and its capital designations (Council
 * workbooks and NYC Open Data t474-a92g), with OMB's adopted capital budget as a by-line
 * comparison, from the index the package ships (data/budget.db). 2.0.0 removed every tool built on
 * the old PDF parser; calling one returns its migration note (REMOVED_TOOLS).
 *
 * Four tools answer from the checked PDF tables (#212): Schedule C, the transparency resolutions,
 * the capital book (§254 supporting detail) and Terms and Conditions, `reviewed` and `closed`
 * family-years only. Those tables are an optional download (src/pdfdata.ts, #215); until it is
 * installed, the four tools say how to add it.
 *
 * Two tools answer City agency budgets (#270, #285), adopted and modified by unit of
 * appropriation, from NYC Open Data mwzb-yiwb (src/agency.ts): search_agency_budget and
 * compare_adopted_modified. Budgets only; spending questions go to @betanyc/nyc-checkbook-mcp.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { PACKAGE_VERSION } from "./version.js";
import { z } from "zod";
import {
  searchDisclosure,
  listDisclosureYears,
  searchCapital,
  yearsWithoutField,
  disclosureMemberIdKnown,
  listCapitalSources,
  compareCapitalToOmb,
  listOmbComparisonYears,
  normEin,
  fold,
  memberCrosswalk,
  normBudgetLine,
  normProjectId,
  DISCLOSURE_STATUSES,
  ZIP_STATUSES,
  OMB_VERDICTS,
  type CapitalResult,
  type CapitalFill,
  type CapitalRow,
  type CapitalSource,
  type DisclosureResult,
  type DisclosureRow,
  type DisclosureYear,
  type OmbComparisonResult,
} from "./db.js";
import { getMeta } from "./db.js";
import { REPO_URL } from "./rowlinks.js";
import { annotateTools, createBetanycTools, toolError, connectNotices } from "./betanyc-tools.js";
import { FRESHNESS_HOOKS } from "./freshness.js";
import { sourcesBlock } from "./sources.js";
import { answerError, howToAdd, maybeAutoDownload, openPdfTables, progress, type PdfTables } from "./pdfdata.js";
import {
  searchScheduleC,
  searchTransparency,
  searchCapitalBook,
  searchTerms,
  familyYears,
  councilQuestions,
  HIDDEN_TEXT_LABEL,
  PDF_FAMILY_LABEL,
  SC_DISCLOSURE_STATUSES,
  STATUS_LABEL,
  TR_ACTIONS,
  VACANT_DISTRICT,
  type MatchedMember,
  type MemberCrosswalk,
  type MemberIdReport,
  type MemberResolution,
  type ServedRow,
} from "./pdfquery.js";
import { CAPITAL_FILLS, capitalFillNote, capitalFillsNote, otherFlagWords, zipCheckNote } from "./checkwords.js";
import { agencyYearsSection, compareAdoptedModifiedText, searchAgencyBudgetText } from "./agency.js";
import { allPlanReleases, capitalPlanYearsSection, PLAN_FUNDING, searchCapitalPlanText } from "./capitalplan.js";
import { SHORT_TERM, wholeWordNote, type WordFilter } from "./textmatch.js";
import {
  BOROUGH_CODES_QUESTION,
  MA_SERIES_QUESTION,
  decisionWithQuestion,
  inPart2Series,
  seriesWords,
  type Part2Series,
  questionById,
  questionWords,
  type CouncilQuestion,
} from "./questions.js";


const n = (x: number) => x.toLocaleString("en-US");

/** Dollars, rounded to cents for display (disclosure amounts and their sums can be fractional). */
const usd = (v: number): string => {
  const c = Math.round(v * 100) / 100;
  const s = Math.abs(c).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return c < 0 ? `-$${s}` : `$${s}`;
};

/** Every failure, through the shared toolError (#341): "Error: " and a plain sentence, stack-frame lines dropped. */
const errorResult = (text: string) => toolError(text);
const textResult = (text: string) => ({ content: [{ type: "text", text }] });

/** "2009, 2011–2027" from a sorted year list. */
function yearSpan(years: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < years.length; ) {
    let j = i;
    while (j + 1 < years.length && years[j + 1] === years[j] + 1) j++;
    parts.push(i === j ? `FY${years[i]}` : `FY${years[i]}–FY${years[j]}`);
    i = j + 1;
  }
  return parts.join(", ") || "(none)";
}

/**
 * An exact-ID filter on a year that prints no such ID (yearsWithoutField): the field does not
 * exist there, so the search is said to be impossible, never answered as "none found".
 * Returns the plain answer when the asked year lacks the field, else the note for an all-years
 * search, which cannot cover those years.
 */
function fieldYearCheck(
  filters: { arg: string; column: Parameters<typeof yearsWithoutField>[0]; given: boolean; what: string; hint?: (fy: number) => string }[],
  fiscalYear: number | undefined,
  allYears: number[]
): { answer?: string; notes: string } {
  const notes: string[] = [];
  for (const f of filters.filter((x) => x.given)) {
    const without = yearsWithoutField(f.column);
    const withField = allYears.filter((y) => !without.includes(y));
    const printed = withField.length ? ` ${f.arg} is printed in ${yearSpan(withField)}.` : "";
    if (fiscalYear != null && without.includes(fiscalYear))
      return {
        answer:
          `${f.arg} cannot be searched in FY${fiscalYear}: no FY${fiscalYear} row prints ${f.what}, so this lookup cannot show whether a matching row exists. This is not a "none found".${printed}` +
          (f.hint ? ` ${f.hint(fiscalYear)}` : ""),
        notes: "",
      };
    if (fiscalYear == null && without.length)
      notes.push(`Note: ${f.arg} cannot match ${yearSpan(without)}, which print no ${f.what}; this answer does not cover ${without.length > 1 ? "those years" : "that year"}.${printed}`);
  }
  return { notes: notes.length ? `\n${notes.join("\n")}` : "" };
}

// ===========================================================================
// search_disclosure_awards
// ===========================================================================

const DISCLOSURE_FOOTER = `
---
Source: the NYC Council's expense funding disclosure workbooks — from the Council Research & Data site (https://rnd.council.nyc.gov/expense_funding/) or, for FY2009, FY2011 and FY2012, the Council's own archived workbooks retrieved through the Internet Archive — as downloaded on the date shown per year; parsed by BetaNYC (code/parse_expense_disclosure.py in ${REPO_URL}). Amounts are the workbook's own. Served by @betanyc/nyc-budget-mcp v${PACKAGE_VERSION}.`.trim();

/** One line, always present: the ways this source is commonly misread. */
const DISCLOSURE_CAVEAT =
  "Caveat: council_member is the Council's roster when the workbook was exported, not necessarily the member who sponsored the designation; the disclosure includes designations made after adoption, so it is not the adopted budget's Schedule C; status is a moment — Pending rows clear over time, so the Cleared figure is the headline, except in an early-snapshot year; the address is the grantee's mailing address as printed, not where services were delivered; the ZIP check under it is BetaNYC's: it tests that the printed ZIP is a 2020 Census ZIP area, not that it fits the street, so a wrong ZIP can pass.";

const ROW_FLAG_NOTE: Record<string, string> = {
  not_an_award: "not_an_award: printed as a designation but not a grant to an organization (a lump allocation on the City's own EIN with no address); kept and counted in totals, as published",
  no_grantee_ein: "no_grantee_ein: No grantee EIN printed by the Council. Often a city program rather than a nonprofit.",
};

/** row_flag can join several flags with ";". */
function rowFlagNotes(flag: string): string {
  return flag
    .split(";")
    .map((f) => ROW_FLAG_NOTE[f] ?? f)
    .join("; ");
}

/**
 * Two lines: the grantee mailing address exactly as the Council printed it, then BetaNYC's ZIP
 * check on a line of its own, so the check never reads as part of the Council's record or as
 * confirming the address.
 */
function addressLine(r: DisclosureRow): string {
  const street = [r.address1, r.address2, r.city].filter((x) => x && x.trim() !== "").join(", ");
  const tail = [r.state, r.postal_code].filter((x) => x && x.trim() !== "").join(" ");
  const printed = [street, tail].filter((x) => x !== "").join(", ") || "(none printed)";
  return (
    `\n    grantee mailing address, as the Council printed it: ${printed}` +
    `\n    BetaNYC's ZIP check, not the Council's: ${zipCheckNote(r.zip_status, r.zip)}` +
    (r.zip_candidates ? ` · candidates ${r.zip_candidates.split(";").join(", ")}` : "") +
    ` (zip_status=${r.zip_status})`
  );
}

/** #72: how the printed council_member resolved, in brackets after the name. */
function memberTag(r: DisclosureRow): string {
  switch (r.council_member_type) {
    case "member":
      return ` [Legistar person ${r.council_member_id}]`;
    case "member_outside_fy":
      return ` [Legistar person ${r.council_member_id}; no recorded vote in FY${r.fiscal_year}: the export-time roster]`;
    case "ambiguous":
      return " [ambiguous: more than one member of that name served this year; not resolved]";
    case "unresolved":
      return " [not a Legistar member name; not resolved]";
    case "district_label":
      return " [a district label, not a person]";
    default:
      return ""; // speaker, delegation, citywide, blank: the printed value says what it is
  }
}

function disclosureRowLine(r: DisclosureRow): string {
  return (
    `FY${r.fiscal_year}` +
    (r.mocs_id ? ` · ${r.mocs_id}` : "") +
    ` · ${usd(r.amount)} · ${r.status || r.status_norm}` +
    ` · ${r.council_member || "(no member)"}${memberTag(r)} → ${r.legal_name} (EIN ${r.ein || "—"})` +
    (r.source ? ` · source: ${r.source}` : "") +
    (r.agency ? ` · agency: ${r.agency}` : "") +
    (r.program_name ? `\n    program: ${r.program_name}` : "") +
    addressLine(r) +
    (r.fiscal_conduit
      ? `\n    fiscal conduit: ${r.fiscal_conduit}${r.fiscal_conduit_ein ? ` (EIN ${r.fiscal_conduit_ein})` : ""}`
      : "") +
    (r.od_mocs_id ? `\n    NYC Open Data 4d7f-74pe MOCS ID ${r.od_mocs_id} (cross-reference; amounts agree: ${r.od_match})` : "") +
    (r.row_flag ? `\n    row_flag ${rowFlagNotes(r.row_flag)}` : "") +
    `\n    workbook row ${r.source_row}` +
    (r.duplicate_group != null
      ? r.duplicate_group === r.source_row
        ? " · exact-copy group: first of the rows printed identically (duplicate_group " + r.duplicate_group + ")"
        : ` · exact copy of workbook row ${r.duplicate_group} (duplicate_group ${r.duplicate_group})`
      : "")
  );
}

/** A disclosure_years note without its own leading label ("not loaded: ", "early snapshot: "). */
const noteText = (note: string) => note.replace(/^(not loaded|early snapshot):\s*/i, "");

/** One year's provenance: file, sheet, where it came from, when we downloaded it. */
function snapshotLine(s: DisclosureYear): string {
  const where =
    s.source_kind === "internet_archive"
      ? `Internet Archive capture ${s.wayback_timestamp} of ${s.url}`
      : `Council RnD site, ${s.url}`;
  return (
    `  FY${s.fiscal_year}: ${s.file}, sheet "${s.sheet}", retrieved ${s.retrieved} (sha256 ${s.sha256.slice(0, 12)}), from the ${where}` +
    (s.early_snapshot ? `\n    EARLY SNAPSHOT: ${noteText(s.note)}` : "")
  );
}

/** The coverage statement every disclosure answer carries (FY2010's exclusion, the early snapshots). */
function disclosureCoverage(years: DisclosureYear[]): string {
  const loaded = years.filter((y) => y.loaded).map((y) => y.fiscal_year);
  const excluded = years.filter((y) => !y.loaded);
  const early = years.filter((y) => y.loaded && y.early_snapshot).map((y) => `FY${y.fiscal_year}`);
  return (
    `Coverage: ${yearSpan(loaded)}.` +
    excluded.map((y) => ` FY${y.fiscal_year} is NOT included (the Council's workbook for it exists but is not loaded; see list_available_fiscal_years).`).join("") +
    (early.length ? ` Early snapshots, whose Cleared totals are not headline figures: ${early.join(", ")}.` : "")
  );
}

/**
 * Raw statuses outside Cleared/Pending (status_norm = other), as DATA-ANOMALIES.md §25 records
 * them. Neither workbook defines them; this says only what the files and Open Data show.
 */
const OTHER_STATUS_NOTE: Record<string, string> = {
  Government:
    "City agencies as the recipient; for FY2012 NYC Open Data calls the same rows Cleared, while FY2011 prints most comparable City restorations as Cleared",
  "CBO Defunded": "all $0 in the workbook; NYC Open Data dropped them",
};

/**
 * The label on the Cleared line. A Cleared total is a headline only when every matched year is
 * an ordinary year: not an early snapshot (FY2009, FY2013) and printing no other statuses
 * (FY2011, FY2012's `Government`). Red team B1 (FY2012 read as a 61% drop) and S4.
 */
function clearedLabel(years: number[], early: Set<number>, other: Set<number>): string {
  const bad = years.filter((y) => early.has(y) || other.has(y));
  if (bad.length === 0) return "(headline)";
  if (years.length > 1) return "(mixes years that are not headline figures; see the per-year split)";
  if (early.has(years[0])) return "(early snapshot, not a headline)";
  return "(not a headline: this year prints other statuses; see the note below)";
}

function disclosureText(res: DisclosureResult, coverage: string): string {
  const t = res.totals;
  const all = t.cleared.rows + t.pending.rows + t.other.rows;
  const allAmt = t.cleared.amount + t.pending.amount + t.other.amount;
  const shown = res.rows.length;
  const early = res.snapshots.filter((s) => s.early_snapshot && res.by_year.some((y) => y.fiscal_year === s.fiscal_year));
  const earlySet = new Set(early.map((s) => s.fiscal_year));
  const otherSet = new Set(res.other_statuses.map((o) => o.fiscal_year));
  const matchedYears = res.by_year.map((y) => y.fiscal_year);
  const L: string[] = [
    `${n(res.matched)} matching designation(s) in the Council's expense funding disclosure. ` +
      (shown < res.matched
        ? `Showing ${shown} of ${n(res.matched)}, highest amount first — the totals below cover all ${n(res.matched)}. Narrow the filters or raise limit (max 500) to see more rows.`
        : `Showing all ${shown}, highest amount first.`),
    "",
    `Totals over all ${n(res.matched)} match(es):`,
    `  Cleared ${clearedLabel(matchedYears, earlySet, otherSet)}: ${n(t.cleared.rows)} row(s), ${usd(t.cleared.amount)}`,
    `  Pending:            ${n(t.pending.rows)} row(s), ${usd(t.pending.amount)}`,
  ];
  if (t.other.rows) L.push(`  Other status:       ${n(t.other.rows)} row(s), ${usd(t.other.amount)}`);
  L.push(`  All statuses (not a headline figure): ${n(all)} row(s), ${usd(allAmt)}`);
  if (early.length && early.length < res.by_year.length)
    L.push(
      `  Includes early-snapshot year(s) ${early.map((s) => `FY${s.fiscal_year}`).join(", ")}: the Cleared figure above mixes them in; read the per-year split.`
    );
  if (res.by_year.length > 1) {
    L.push("", "By fiscal year (cleared / pending):");
    for (const y of res.by_year) {
      const isEarly = earlySet.has(y.fiscal_year);
      const isOther = otherSet.has(y.fiscal_year);
      L.push(
        `  FY${y.fiscal_year}${isEarly ? " (early snapshot)" : ""}${isOther ? " (prints other statuses; Cleared not comparable)" : ""}: cleared ${n(y.totals.cleared.rows)} row(s) ${usd(y.totals.cleared.amount)} · ` +
          `pending ${n(y.totals.pending.rows)} row(s) ${usd(y.totals.pending.amount)}` +
          (y.totals.other.rows ? ` · other ${n(y.totals.other.rows)} row(s) ${usd(y.totals.other.amount)}` : "")
      );
    }
  }
  for (const fy of [...otherSet].sort((a, b) => a - b)) {
    const os = res.other_statuses.filter((o) => o.fiscal_year === fy);
    const rows = os.reduce((s, o) => s + o.rows, 0);
    const amt = os.reduce((s, o) => s + o.amount, 0);
    L.push(
      "",
      `Note: across the whole year, FY${fy} prints ${n(rows)} row(s), ${usd(amt)}, with statuses other than Cleared or Pending: ` +
        os.map((o) => `${o.status} ${n(o.rows)} row(s) ${usd(o.amount)} (${OTHER_STATUS_NOTE[o.status] ?? "not defined in the workbook"})`).join("; ") +
        `. Matched rows with those statuses are under "Other status" above, not in Cleared. Because the year sorts some money this way, FY${fy}'s Cleared figures are not headlines and are not comparable with other years' Cleared totals, for any filter (DATA-ANOMALIES.md §25).`
    );
  }
  for (const col of ["council_member", "source", "agency"] as const) {
    const vals = res.matched_values[col];
    if (!vals || vals.length < 2) continue;
    const list = vals
      .slice(0, 15)
      .map(
        (v) =>
          `${v.value || "(blank)"}${v.council_member_id ? ` [Legistar person ${v.council_member_id}]` : ""} (${n(v.rows)} row(s), ${usd(v.amount)})`
      );
    L.push(
      "",
      `Note: the ${col} filter is a substring match and matched ${n(vals.length)} different ${col === "council_member" ? "name/person pairs" : "values"}; the totals above combine them: ` +
        list.join("; ") + (vals.length > 15 ? `; and ${n(vals.length - 15)} more` : "") +
        (col === "council_member" ? ". For one person exactly, use council_member_id." : col === "source" ? ". For one stream exactly, use source_exact." : ".")
    );
  }
  if (res.ein_legal_names != null && res.ein_legal_names > 1)
    L.push(
      "",
      `Note: ${n(res.ein_legal_names)} different legal names carry this EIN in the match. One EIN can pool many bodies: a fiscal sponsor's projects, or, for 136400434 (the City of New York), hundreds of City agencies, schools and programs. Read the names, not just the EIN.`
    );
  if (res.duplicates.rows > 0)
    L.push(
      "",
      `Note: ${n(res.duplicates.rows)} of the matched rows are exact copies (${n(res.duplicates.groups)} group(s) of rows identical in every published field but their workbook row; marked "exact copy" below). ` +
        `The workbooks print every copy and the totals above include them all. ${n(res.duplicates.extra_rows)} row(s), ${usd(res.duplicates.extra_amount)}, are copies beyond the first of their group; ` +
        `whether each is a real second designation or a filing error cannot be told from the workbook.`
    );
  // no_grantee_ein alone is covered by the no-EIN note below; any other flag gets its own note.
  for (const fl of res.flagged.filter((f) => f.row_flag.split(";").some((x) => x !== "no_grantee_ein")))
    L.push(
      "",
      `Note: ${n(fl.rows)} matched row(s), ${usd(fl.amount)}, carry row_flag ${fl.row_flag} (${fl.row_flag.split(";").map((f) => ROW_FLAG_NOTE[f] ?? "see DATA-DICTIONARY.md").join("; ")}). Subtract them yourself when you mean money to organizations.`
    );
  if (res.no_ein.rows > 0)
    L.push(
      "",
      `Note: ${n(res.no_ein.rows)} matched row(s), ${usd(res.no_ein.amount)}, print no grantee EIN (blank, or text with no digits such as "NA"; shown as "EIN —"; row_flag no_grantee_ein). No grantee EIN printed by the Council. Often a city program rather than a nonprofit. They are counted in the totals above${matchedYears.includes(2009) ? ' (FY2009\'s largest is "School Budget Restoration", $120,000,000)' : ""}; read their legal_name before counting them as money to an organization.`
    );
  L.push("", "Snapshot (which download each year comes from):", ...res.snapshots.map(snapshotLine));
  L.push("", coverage);
  L.push("", "Rows:", ...res.rows.map(disclosureRowLine), "", DISCLOSURE_CAVEAT);
  return L.join("\n");
}

// ===========================================================================
// search_council_capital
// ===========================================================================

const CAPITAL_FOOTER = `
---
Source: the NYC Council's capital designations — the Council's own capital workbooks (FY2015–FY2017 and FY2026 from Internet Archive captures, FY2027 downloaded from the Council RnD site) and, for FY2019–FY2025, NYC Open Data t474-a92g, published by the Council — built by BetaNYC (code/build_capital_council.py, data/capital/ in ${REPO_URL}). Amounts are as published, except ${CAPITAL_FILLS.length} that BetaNYC filled in from the Council's own Section 254 capital books (FY2020, FY2022, FY2023); every answer that counts one says which. Served by @betanyc/nyc-budget-mcp v${PACKAGE_VERSION}.`.trim();

const CAPITAL_CAVEAT =
  "Caveat: FY2018 is PDF-DERIVED: no Council workbook was found and t474-a92g starts at FY2019, so its rows are Part I of the checked capital supporting-detail book (§254), whose review is closed (#202); every FY2018 row says so, prints no council district, and has its sponsor as printed (upper case, sometimes several names). A Council project ID is internal to budget negotiations, unique within one year only, and not an FMS/Checkbook project ID; the only key shared with OMB is the budget line, so any link from a row to a city project or contract would be a match by budget line and title, which this tool does not make, and there is no contract-level data here. sponsor is the surname or body as printed, with no Legistar ID attached (one surname can be different members in different years). The codes borough A, council district 80, ID prefix CC and ID type PN are not in the Council's data dictionary and their meaning is unconfirmed. Sums are this repo's arithmetic, not a Council figure (FY2015 and FY2016 print totals, and the rows equal them).";

const SOURCE_KIND_LABEL: Record<string, string> = {
  council_workbook: "Council capital workbook",
  open_data_t474: "NYC Open Data t474-a92g (published by the Council)",
  pdf_capital_sd: "PDF-derived: the checked capital supporting-detail book (§254), Part I, review closed",
};

function capitalSourceLine(s: CapitalSource): string {
  if (s.source_kind === "pdf_capital_sd")
    return `  FY${s.report_year}: ${SOURCE_KIND_LABEL.pdf_capital_sd}, ${s.source_file} (in this repo; sha256 ${s.sha256.slice(0, 12)}, as data/pdf_years.csv records it)`;
  const where = s.wayback_timestamp
    ? `Internet Archive capture ${s.wayback_timestamp} of ${s.url}`
    : s.source_kind === "open_data_t474"
      ? "SODA API, https://data.cityofnewyork.us/resource/t474-a92g.json"
      : s.url || "(no URL recorded)";
  const updated = /rowsUpdatedAt (\d+)/.exec(s.note);
  return (
    `  FY${s.report_year}: ${SOURCE_KIND_LABEL[s.source_kind] ?? s.source_kind}, ${s.source_file} (${where}), ` +
    `retrieved ${s.retrieved}, sha256 ${s.sha256.slice(0, 12)}` +
    (updated ? `; Open Data says its rows were last updated ${new Date(Number(updated[1]) * 1000).toISOString().slice(0, 10)}` : "")
  );
}

/** The amounts in an answer's sums that BetaNYC filled in: which project, how much, which book and page. */
function filledNote(fills: CapitalFill[]): string {
  return (
    `Note: BetaNYC changed ${n(fills.length)} amount(s) counted here. The copy of the Council's list on NYC Open Data (t474-a92g) that we use has broken rows with no amount, so BetaNYC filled them in from the Council's own Section 254 capital books: ` +
    fills
      .map((f) => {
        const [, fy, page] = /_fy(\d+)_sec254_pdf_p(\d+)$/.exec(f.row_flag) ?? [];
        return `FY${f.report_year} ${f.project_id} (budget line ${f.budget_line_norm}) ${usd(f.amount)}, FY${fy} book, PDF page ${page}`;
      })
      .join("; ") +
    "."
  );
}

function capitalRowLine(r: CapitalRow): string {
  const amt =
    r.amount == null
      ? "amount unknown (split_record_amount_unknown: a t474 record broken across rows; not in any total)"
      : `${usd(r.amount)} for FY${r.amount_fy}${r.amount_fy !== r.report_year ? " (out-year)" : ""}`;
  return (
    `FY${r.report_year} list · ${amt}` +
    ` · budget line ${r.budget_line_norm || (r.budget_line ? `${r.budget_line} (as printed; no budget-line shape)` : "(none printed)")}` +
    (r.project_id ? ` · project ${r.project_id}` : "") +
    ` · sponsor ${r.sponsor || "(none printed)"}` +
    (r.council_district ? ` · council district ${r.council_district}` : "") +
    (r.borough ? ` · borough ${r.borough}` : "") +
    `\n    title: ${r.title || "(none)"}` +
    (r.description ? `\n    description: ${r.description}` : "") +
    `\n    ${r.source_kind === "open_data_t474" ? `t474-a92g row ${r.source_row}` : r.source_kind === "pdf_capital_sd" ? `PDF-derived: page ${r.source_row.replace(/^p(\d+)r(\d+)$/, "$1, row $2")} of the checked §254 book, ${r.source_file}` : `workbook row ${r.source_row}`}` +
    (capitalFillNote(r.row_flag) ? `\n    ${capitalFillNote(r.row_flag)}` : "")
  );
}

function capitalText(res: CapitalResult, districtGiven: boolean): string {
  const shown = res.rows.length;
  const L: string[] = [
    `${n(res.matched)} matching row(s) in the Council's capital designations. ` +
      (shown < res.matched
        ? `Showing ${shown} of ${n(res.matched)}, highest amount first — the totals below cover all ${n(res.matched)}. Narrow the filters or raise limit (max 500) to see more rows.`
        : `Showing all ${shown}, highest amount first.`),
    "",
    `Totals over all ${n(res.matched)} match(es):`,
    `  For the list's own year (amount_fy = report year): ${n(res.report_year_amounts.rows)} row(s), ${usd(res.report_year_amounts.amount)}`,
  ];
  if (res.out_years.length)
    L.push(
      `  Out-year amounts (planned for later years, listed separately, not added above): ` +
        res.out_years.map((o) => `FY${o.amount_fy} ${n(o.rows)} row(s) ${usd(o.amount)}`).join("; ")
    );
  if (res.amount_unknown)
    L.push(`  Amount unknown (split records; in no total): ${n(res.amount_unknown)} row(s)`);
  if (res.by_report_year.length > 1) {
    L.push("", "By report year (list's own year / out-years):");
    for (const y of res.by_report_year)
      L.push(
        `  FY${y.report_year}: ${n(y.report_year_amounts.rows)} row(s) ${usd(y.report_year_amounts.amount)}` +
          (y.out_year_amounts.rows ? ` · out-years ${n(y.out_year_amounts.rows)} row(s) ${usd(y.out_year_amounts.amount)}` : "") +
          (y.amount_unknown ? ` · amount unknown ${n(y.amount_unknown)} row(s)` : "")
      );
  }
  if (res.matched_sponsors && res.matched_sponsors.length > 1) {
    const list = res.matched_sponsors
      .slice(0, 15)
      .map((v) => `${v.value || "(blank)"} (${n(v.rows)} row(s), ${usd(v.amount)})`);
    L.push(
      "",
      `Note: the sponsor filter is a substring match and matched ${n(res.matched_sponsors.length)} different values; the totals above combine them: ` +
        list.join("; ") + (res.matched_sponsors.length > 15 ? `; and ${n(res.matched_sponsors.length - 15)} more` : "") +
        ". For one value exactly, use sponsor_exact."
    );
  }
  if (res.filled.length) L.push("", filledNote(res.filled));
  if (districtGiven)
    L.push(
      "",
      `Note: council_district matches only rows from the Council's own workbooks. Rows from ${yearSpan(res.district_unusable_years)} (NYC Open Data t474-a92g) never match it: Open Data stored the district as a number, which collapsed every comma list ("22, 25, 29") into one integer, so no value there can be trusted to be one district. Use sponsor for those years.` +
        (res.district_unprinted_years.length ? ` Rows from ${yearSpan(res.district_unprinted_years)} (PDF-derived, the checked §254 book) never match it either: the book prints no district.` : "")
    );
  L.push("", "Sources (which file each report year comes from):", ...res.sources.map(capitalSourceLine));
  L.push("", "Rows:", ...res.rows.map(capitalRowLine), "", CAPITAL_CAVEAT);
  return L.join("\n");
}

// ===========================================================================
// compare_capital_to_omb
// ===========================================================================

/** #338, #339: the OMB dataset's link, and when BetaNYC retrieved each compared year of the Council list. */
function ombFooter(): string {
  const compared = new Set(listOmbComparisonYears());
  const byDate = new Map<string, number[]>();
  for (const s of listCapitalSources()) if (compared.has(s.report_year)) byDate.set(s.retrieved, [...(byDate.get(s.retrieved) ?? []), s.report_year]);
  const council = [...byDate].map(([d, ys]) => `${yearSpan(ys.sort((x, y) => x - y))} retrieved ${d}`).join("; ");
  return `---
Source: this repo's comparison (data/capital/council_vs_omb_by_budget_line.csv, data/capital/RECONCILIATION.md §3 in ${REPO_URL}) of the Council capital table with OMB's Capital Budget on NYC Open Data (46m8-77gv, https://data.cityofnewyork.us/d/46m8-77gv), the adopted release for each first fiscal year (each row gives its release date). The Council side as BetaNYC retrieved it: ${council}. Served by @betanyc/nyc-budget-mcp v${PACKAGE_VERSION}.`;
}

const OMB_CAVEAT =
  "Caveat: this is BetaNYC's arithmetic, not a Council or OMB reconciliation. For each report year it sums the Council table's rows by budget line (the list's own year and the next year) and OMB's adopted release for that first fiscal year (the last release of the year, published in July), summed over funding sources, Council-series lines only (D, DN). 'match' means both years are equal to the dollar for the LINE; it does not show that the projects under the line are the same. 'differ', 'council_only' and 'omb_only' are not errors by either party: OMB's adopted figure can include changes the Council's list does not. FY2015–FY2017 are not compared (OMB's dataset starts at FY2019; FY2016 prints no budget lines), and neither is FY2018 (its list is PDF-derived, and OMB's dataset starts at FY2019).";

const VERDICT_LABEL: Record<string, string> = {
  match: "match (both years equal)",
  differ: "differ",
  council_only: "Council only (no OMB line)",
  omb_only: "OMB only (no Council row)",
};

/** Council rows the comparison leaves out because their line is not in the Council series. */
function notComparedText(res: OmbComparisonResult): string {
  if (!res.not_compared.length) return "";
  return (
    `Not compared: ${n(res.not_compared.length)} Council capital row(s) in these years sit on a budget line outside the Council series (D, DN), so no comparison above includes them: ` +
    res.not_compared
      .map((r) => `FY${r.report_year} ${r.budget_line_norm}, ${r.sponsor || "(no sponsor)"}, "${r.title}", ${r.amount == null ? "amount unknown" : usd(r.amount)}${r.amount_fy != null ? ` for FY${r.amount_fy}` : ""}`)
      .join("; ") +
    ". They are in search_council_capital."
  );
}

function ombText(res: OmbComparisonResult): string {
  const money = (v: number | null) => (v == null ? "—" : usd(v));
  const shown = res.rows.length;
  const L: string[] = [
    `${n(res.matched)} line-year comparison(s) (report year, budget line) over ${n(res.distinct_lines)} distinct budget line(s). ` +
      (shown < res.matched
        ? `Showing ${shown} of ${n(res.matched)}: lines that disagree first, then the largest first-year difference. Counts below cover all ${n(res.matched)}. Narrow the filters or raise limit (max 500) to see more lines.`
        : `Showing all ${shown}: lines that disagree first.`),
    "",
    "Verdicts over all matches: " + OMB_VERDICTS.map((v) => `${VERDICT_LABEL[v]} ${n(res.verdicts[v])}`).join(" · "),
  ];
  if (res.by_year.length > 1) {
    L.push("", "By report year (OMB adopted release used):");
    for (const y of res.by_year)
      L.push(`  FY${y.report_year} (OMB release ${y.omb_pub_date}): ` + OMB_VERDICTS.map((v) => `${v} ${y.verdicts[v]}`).join(", "));
  }
  L.push(
    "",
    "Rows (Council / OMB, the list's year then the next year):",
    ...res.rows.map(
      (r) =>
        `FY${r.report_year} · ${r.budget_line_norm} · ${VERDICT_LABEL[r.verdict]} · OMB release ${r.omb_pub_date}` +
          `\n    FY${r.report_year}: Council ${money(r.council_y1)} / OMB ${money(r.omb_y1)} · FY${r.report_year + 1}: Council ${money(r.council_y2)} / OMB ${money(r.omb_y2)} · Council rows ${r.council_rows}`
    ),
    "",
    ...(res.filled.length ? [filledNote(res.filled), ""] : []),
    ...(res.not_compared.length ? [notComparedText(res), ""] : []),
    OMB_CAVEAT
  );
  return L.join("\n");
}

// ===========================================================================
// The checked PDF tables: search_schedule_c_awards, search_transparency_changes,
// search_capital_book, search_terms_conditions (GitHub #212)
// ===========================================================================

const PDF_TOOLS: Record<string, string> = {
  search_schedule_c_awards: "schedule_c",
  search_transparency_changes: "transparency",
  search_capital_book: "capital_sd",
  search_terms_conditions: "terms",
};

/** A recorded decision in plain words (the explorer's DECISION_WORDS, viz/explorer/src/query/pdf.js). */
const DECISION_WORDS: Record<string, string> = {
  accepted_as_printed: "kept as printed",
  source_error: "the PDF's own error, kept as printed",
  parser_bug: "our reading is wrong",
  needs_info: "needs more information",
  read_from_page_image: "read from the page image",
};

/** Why a Schedule C row has no partner in the disclosure spreadsheet (code/schedc/disclosure.py). */
const SC_REASON: Record<string, string> = {
  key_already_claimed: "the spreadsheet has this EIN and amount, but every such row is already paired with another Schedule C row",
  amount_differs: "the spreadsheet has this EIN, but not at this amount",
  ein_fully_claimed: "the spreadsheet's rows for this EIN are all paired with other Schedule C rows",
  ein_not_in_disclosure: "this EIN is not in the spreadsheet for the year",
  city_ein_name_mismatch: "the City's own EIN (13-6400434) pairs only when the spreadsheet's name starts the PDF's organization text, and none does",
  pdf_value_unreadable: "the PDF's EIN or amount could not be read",
};

const PDF_CAVEAT =
  'Caveat: these tables are read from the Council\'s PDFs by BetaNYC and checked (each row against a second reading of the page image, each printed total tied, flagged rows sent to a person). Every row says its status: "checked, review in progress" (the year\'s review is not finished, so a flag may still be open) or "checked and reviewed". Values are as printed, never corrected; a row the PDF gets wrong carries its review decision. The old parser\'s output (1.x, and FY2008–FY2017) is never served.';

/**
 * The PDF tables, or the answer to give without them (absent, downloading, failed, unusable). That
 * answer has no data, so it is an error (isError: true) for the client, though its text is not an
 * "Error:" line: it says plainly why there is nothing and how to get the tables.
 */
function pdfTablesOrAnswer(tool: string): { tables: PdfTables } | { answer: ReturnType<typeof textResult> & { isError: true } } {
  const { tables, problem } = openPdfTables();
  if (tables) return { tables };
  const family = PDF_FAMILY_LABEL[PDF_TOOLS[tool]];
  const p = progress;
  const state =
    p.state === "downloading"
      ? `They are downloading now (started ${p.started}; ${(p.bytes / 1e6).toFixed(1)} of ${(p.total / 1e6).toFixed(1)} MB). Ask again in a minute or two.`
      : p.state === "failed"
        ? `The download this server started failed: ${p.error}.`
        : problem ?? "They are not installed on this machine.";
  return {
    answer: {
      ...textResult(
        `${tool} answers from the checked tables read from the Council's PDFs (${family}), an optional download that is not part of the npm package. ${state}\n\n${howToAdd()}\n\nThe spreadsheet tools (search_disclosure_awards, search_council_capital, compare_capital_to_omb) work without it. Served by @betanyc/nyc-budget-mcp v${PACKAGE_VERSION}.`
      ),
      isError: true,
    },
  };
}

/** The commit the GitHub links use: only one the build checked every cited PDF against. */
const linkCommit = (t: PdfTables) =>
  t.meta.source_commit_check === "pdfs_match" && t.meta.source_commit_scope === "origin/main" ? t.meta.source_commit : "";

interface ListedPdfYear {
  fiscal_year: number;
  family: string;
  status: string;
  rows: number;
}
/** The family-years of data/pdf_years.csv when this package was built (meta.pdf_years_listed). */
const listedPdfYears = (): ListedPdfYear[] => JSON.parse(getMeta("pdf_years_listed") ?? "[]");
/**
 * #355: installed tables are not refreshed on their own, so an answer that needs newer ones says how.
 * A terminal does not have the data folder set in the AI app's settings; without it the command
 * would update the default folder and this server would keep reading the old tables.
 */
const refreshTables = () =>
  "To update them, run once in a terminal: npx @betanyc/nyc-budget-mcp@latest download --pdf-tables" +
  (process.env.NYC_BUDGET_DATA_DIR?.trim() ? "\nThis server's settings choose the folder with NYC_BUDGET_DATA_DIR: set it to the same value in that terminal first, or the update goes to another folder." : "");

/**
 * The family-years this package lists that installed tables OLDER than the package lack, or hold
 * with another status or row count. Tables built after the package are never called old.
 */
function outdatedPdfYears(t: PdfTables): ListedPdfYear[] {
  if (!(t.meta.built_at < (getMeta("built_at") ?? ""))) return [];
  const have = new Map((t.db.prepare("SELECT fiscal_year, family, status, rows FROM pdf_years").all() as ListedPdfYear[]).map((y) => [`${y.fiscal_year}|${y.family}`, y]));
  return listedPdfYears().filter((y) => {
    const h = have.get(`${y.fiscal_year}|${y.family}`);
    return !h || h.status !== y.status || h.rows !== y.rows;
  });
}

function pdfFooter(t: PdfTables, family: string): string {
  const c = linkCommit(t);
  const old = outdatedPdfYears(t).filter((y) => y.family === family).map((y) => y.fiscal_year).sort((a, b) => a - b);
  const update = old.length ? `The PDF tables on this machine are out of date: ${PDF_FAMILY_LABEL[family]} for ${yearSpan(old)} is missing or has changed since. ${refreshTables()}\n\n` : "";
  return `${update}---\nSource: the Council's ${PDF_FAMILY_LABEL[family]} PDFs (source/FYNN/ in ${REPO_URL}), read and checked by BetaNYC (PDF-RECIPE.md; data/fyNN/pdf/ and data/pdf_years.csv). Tables built ${t.meta.built_at} from commit ${c ? c.slice(0, 12) : t.meta.source_commit_scope === "local" ? `${String(t.meta.source_commit).slice(0, 12)}, a local build (not checked against origin/main): no GitHub links` : "(none recorded: no GitHub links)"}. Served by @betanyc/nyc-budget-mcp v${PACKAGE_VERSION}.`;
}

/** The family's checked years, and the answer for a year that is not one of them. */
function pdfYearGuard(t: PdfTables, family: string, fy?: number): { years: number[]; text?: string } {
  const years = familyYears(t.db, family).map((y) => y.fiscal_year);
  if (fy == null || years.includes(fy)) return { years };
  const old = outdatedPdfYears(t).some((y) => y.family === family && y.fiscal_year === fy);
  const why = old
    ? `FY${fy} ${PDF_FAMILY_LABEL[family]} is checked, but it is not in the PDF tables on this machine.`
    : fy < 2018
      ? `FY${fy} is not available yet: only the old parser read that year's ${PDF_FAMILY_LABEL[family]}, and its output is never served (it lost and merged rows without saying so). The year will be served once it is redone and checked.`
      : `FY${fy} ${PDF_FAMILY_LABEL[family]} is not in the checked tables.`;
  return { years, text: `${why} ${old ? "Years on this machine" : "Checked years"}: ${yearSpan(years)}.\n\n${pdfFooter(t, family)}` };
}

/** Every served row's tail: status, flags, review entries, hidden text, page-image fields, links. */
function pdfRowTail(s: ServedRow): string {
  const r = s.row;
  const L: string[] = [`    status: ${s.status_label}`];
  // As the public explorer words them (PR #224): about our reading of the PDF, never a check id
  // or a severity next to an organization's name, and no suggested decisions.
  if (s.reviews.length) {
    const open = s.reviews.filter((e) => !e.decision).length;
    L.push(
      `    ${s.reviews.length === 1 ? "1 thing to check on this row" : `${s.reviews.length} things to check on this row`} (about how the PDF was read, not about the organization)` +
        (open ? (open === s.reviews.length ? " · not yet decided" : ` · ${open} not yet decided`) : " · decided")
    );
    for (const e of s.reviews) {
      const decided = e.decision ? DECISION_WORDS[e.decision] ?? e.decision.replaceAll("_", " ") : "";
      const decision = decisionWithQuestion(e.decision, decided, e.question) || "not yet decided";
      L.push(`      - ${e.note || "(no note)"} — ${decision}${e.decision && e.decision_note ? ` (${e.decision_note})` : ""}`);
    }
    // The row's other flags in plain words (src/checkwords.ts), never the codes, as the public
    // explorer's badge shows them: only on a row with review entries (the rest are routine notes
    // on how the page is printed). A flag with an entry above is said there.
    const other = otherFlagWords(r.flags, s.reviews.map((e) => e.note));
    if (other.length) L.push(`    how this row was read: ${other.join(" ")}`);
  }
  if (r.hidden_text) L.push(`    ${HIDDEN_TEXT_LABEL}: ${JSON.stringify(r.hidden_text)}`);
  if (r.read_from_page_image) L.push(`    read from the page image (a person confirmed the page where the PDF's text layer disagrees): ${r.read_from_page_image}`);
  const l = s.links;
  L.push(`    page: PDF page ${r.pdf_page} of ${r.source_pdf}`);
  if (l.source_view) L.push(`    see the row on its page: ${l.source_view}`);
  if (l.github) L.push(`    the PDF on GitHub at the build's commit: ${l.github}`);
  if (l.publisher) L.push(`    the publisher's copy: ${l.publisher.url}${l.publisher.title ? ` (${l.publisher.title})` : ""}`);
  if (s.local_pdf) L.push(`    on this machine: ${s.local_pdf}`);
  return L.join("\n");
}

const shownLine = (shown: number, matched: number, order: string, max: number) =>
  shown < matched
    ? `Showing ${shown} of ${n(matched)}, ${order} — the totals below cover all ${n(matched)}. Narrow the filters or raise limit (max ${max}) to see more rows.`
    : `Showing all ${shown}, ${order}.`;

function byYearLines(rows: { fiscal_year: number; status: string; rows: number }[], money?: (r: any) => string): string[] {
  if (rows.length < 2) return [];
  return ["", "By fiscal year:", ...rows.map((y) => `  FY${y.fiscal_year} (${STATUS_LABEL[y.status]}): ${n(y.rows)} row(s)${money ? `, ${money(y)}` : ""}`)];
}

const amt = (v: unknown) => (typeof v === "number" ? usd(v) : "no amount");

// ---- #51: council members in the PDF tables, resolved per year with #72's rules

/** Why a PDF row names someone with no recorded vote in its year (code/build_member_crosswalk.py PDF_OUTSIDE). */
const PDF_OUTSIDE: Record<string, string> = {
  schedule_c: "Schedule C prints the member at adoption",
  transparency: "a resolution can change an earlier year's budget and name that year's member",
};

/** How a row's printed member resolved, in brackets after the name. */
function pdfMemberTag(m: MemberResolution | null | undefined, members: MemberCrosswalk): string {
  if (!m) return "";
  switch (m.type) {
    case "member":
      return ` [${members.person(m.id)}]`;
    case "member_outside_fy":
      return ` [${members.person(m.id)}; no recorded vote in FY${m.fiscal_year}: ${PDF_OUTSIDE[m.family] ?? "outside their service"}]`;
    case "ambiguous":
      return ` [not resolved: ${m.candidates.map((c) => members.person(c)).join(" or ")}; more than one member of that name served in FY${m.fiscal_year}]`;
    case "unresolved":
      return " [not a Legistar member name; not resolved]";
    case "district_label":
      return " [a district label, not a person]";
    default:
      return ""; // speaker, delegation, citywide, blank: the printed value says what it is
  }
}

/** One matched printed name and its person, for the member filter's note. */
function matchedMemberWords(m: MatchedMember, members: MemberCrosswalk, money: boolean): string {
  const who =
    m.type === "member" || m.type === "member_outside_fy"
      ? members.person(m.id)
      : m.type === "ambiguous"
        ? `not resolved (${m.candidates.map((c) => members.person(c)).join(" or ")})`
        : m.type === "unresolved"
          ? "not resolved (not a Legistar member name)"
          : m.type === "unknown"
            ? "not in the member crosswalk"
            : m.type.replace("_", " ");
  return `'${m.council_member || "(blank)"}' ${yearSpan(m.years)} → ${who} (${n(m.rows)} row(s)${money ? `, ${usd(m.amount)}` : ""})`;
}

/**
 * The member filter's note (#51, as #72's for the disclosure): every printed name and person it
 * blended, whenever that is more than one person or a name that resolves to no one.
 */
function memberFilterNote(ms: MatchedMember[], members: MemberCrosswalk, money: boolean): string[] {
  const people = new Set(ms.map((m) => (m.id ? `id:${m.id}` : `${m.type}:${m.council_member}`)));
  if (people.size < 2 && !ms.some((m) => m.type === "ambiguous" || m.type === "unresolved" || m.type === "unknown")) return [];
  const list = ms.slice(0, 20).map((m) => matchedMemberWords(m, members, money));
  return [
    "",
    `Note: the member filter is a substring match on the name as printed. It matched ${n(ms.length)} printed name/person pair(s), and the totals above combine them: ` +
      list.join("; ") + (ms.length > 20 ? `; and ${n(ms.length - 20)} more` : "") +
      ". For one person exactly, use council_member_id (a Legistar person ID).",
  ];
}

/** What a council_member_id search counted, and the rows it could not count. */
function memberIdLines(r: MemberIdReport | null, members: MemberCrosswalk, family: string): string[] {
  if (!r) return [];
  const L = [
    r.printed.length
      ? `council_member_id ${r.id} is ${members.person(r.id)}. Counted: the rows whose printed member resolves to that person for its year: ` +
        r.printed.map((p) => `'${p.council_member}' (${yearSpan(p.years)})`).join(", ") + "."
      : members.names.has(r.id)
        ? `No ${PDF_FAMILY_LABEL[family]} row's printed member resolves to Legistar person ${r.id} (${members.names.get(r.id)}).`
        : `council_member_id ${r.id} is not a Legistar person ID in the member crosswalk for any year, so this lookup could not be done: it is not a finding that a member had no rows. Check the ID (a council district number is not a person ID), or search by name with member.`,
  ];
  if (r.not_counted.length)
    L.push(
      `Not counted: ${r.not_counted.map((m) => `${n(m.rows)} row(s) printed '${m.council_member}' in FY${m.fiscal_year}`).join("; ")}. ` +
        `In those years more than one member of that name served (${[...new Set(r.not_counted.flatMap((m) => m.candidates))].map((c) => members.person(c)).join(" or ")}), so the name is not resolved and is never guessed. To see them, search member '${r.not_counted[0].council_member}' with fiscal_year ${r.not_counted[0].fiscal_year}.`
    );
  return ["", ...L];
}

function scheduleCText(res: ReturnType<typeof searchScheduleC>, members: MemberCrosswalk): string {
  const L: string[] = [
    `${n(res.matched)} matching award row(s) in the adopted budget's Schedule C, read from the PDF. ${shownLine(res.rows.length, res.matched, "highest amount first", 500)}`,
    ...memberIdLines(res.member_id, members, "schedule_c"),
    "",
    `Totals over all ${n(res.matched)} match(es): ${n(res.with_amount)} row(s) with an amount, ${usd(res.amount)}` +
      (res.no_amount ? `; ${n(res.no_amount)} row(s) with no amount read, in no sum` : "") +
      ". Sub-awards are never in these totals.",
    "In the Council's disclosure spreadsheet (search_disclosure_awards), paired by EIN and amount: " +
      res.by_disclosure.map((d) => `${d.disclosure_status} ${n(d.rows)} row(s) ${usd(d.amount)}`).join("; ") + ".",
    ...byYearLines(res.by_year, (y) => usd(y.amount)),
  ];
  L.push(...memberFilterNote(res.matched_members, members, true));
  if (res.member_other_columns.rows)
    L.push(
      "",
      `Note: ${n(res.member_other_columns.rows)} more matched row(s), ${usd(res.member_other_columns.amount)}, match the member filter only in the sponsor or delegation column. Those columns are printed as is (co-sponsor lists and borough delegations) and are not resolved to a person; council_member_id does not search them.`
    );
  if (res.subaward_matches.rows)
    L.push("", `Note: ${n(res.subaward_matches.rows)} sub-award row(s), ${usd(res.subaward_matches.amount)}, also match the organization filter: they are a list printed under one award saying who it passes the money to, not awards, and are in no total. They are listed under their award when it is shown.`);
  L.push("", "Rows:");
  for (const s of res.rows) {
    const r = s.row;
    const subs = res.subawards.get(`${r.fiscal_year}|${r.award_id}`) ?? [];
    L.push(
      `FY${r.fiscal_year} · ${amt(r.amount)}${r.amount_printed ? ` (printed "${r.amount_printed}")` : ""} · ${r.org} (EIN ${r.ein_printed || r.ein || "—"})` +
        (r.member ? ` · member ${r.member}${pdfMemberTag(s.member, members)}` : "") + (r.sponsor ? ` · sponsor ${r.sponsor}` : "") + (r.delegation ? ` · delegation ${r.delegation}` : "") +
        (r.agency ? ` · agency ${r.agency}` : "") +
        `\n    ${String(r.section).replace("_", " ")}` + (r.category ? ` · category: ${r.category}` : "") + (r.initiative ? ` · initiative: ${r.initiative}` : "") + ` · award ${r.award_id}` +
        (r.purpose ? `\n    purpose: ${r.purpose}` : "") +
        (r.program_or_subheading ? `\n    program or sub-heading: ${r.program_or_subheading}` : "") +
        (r.review_not_completed === 1 ? `\n    * printed: "either MOCS or the Council's review process has not yet been completed" (the PDF's footnote)` : "") +
        (r.fiscal_conduit ? `\n    fiscal conduit: ${r.fiscal_conduit}${r.fiscal_conduit_ein ? ` (EIN ${r.fiscal_conduit_ein})` : ""}` : "") +
        `\n    disclosure_status: ${r.disclosure_status}` +
        (r.disclosure_status === "unmatched" ? ` (not in the disclosure spreadsheet: ${SC_REASON[r.disclosure_reason] ?? r.disclosure_reason})` : ` (paired with a ${r.disclosure_status} row in the disclosure spreadsheet)`) +
        (subs.length
          ? `\n    sub-awards printed under this award (${subs.length}, ${usd(subs.reduce((t, x) => t + (x.amount ?? 0), 0))}; in no total): ` +
            subs.map((x) => `${x.org} (EIN ${x.ein_printed || x.ein || "—"}) ${amt(x.amount)}${x.service_type ? `, ${x.service_type}` : ""}`).join("; ")
          : "") +
        `\n${pdfRowTail(s)}`
    );
  }
  L.push("", PDF_CAVEAT);
  return L.join("\n");
}

const ACTION_WORDS: Record<string, string> = {
  designate: "designations",
  rescind: "rescissions",
  purpose_from: "purpose-of-funds changes, money moved from",
  purpose_to: "purpose-of-funds changes, money moved to",
  listed: "listed with no dollar amount",
};

function trActionLines(rows: { action: string; rows: number; with_amount: number; amount: number }[], head: string): string[] {
  if (!rows.length) return [];
  return [
    head,
    ...rows.map((a) => `    ${ACTION_WORDS[a.action] ?? a.action}: ${n(a.rows)} row(s)` + (a.with_amount ? `, ${usd(a.amount)}` : "") + (a.with_amount < a.rows ? `, ${n(a.rows - a.with_amount)} with no dollar amount (in no sum)` : "")),
  ];
}

function transparencyText(res: ReturnType<typeof searchTransparency>, members: MemberCrosswalk): string {
  const L: string[] = [
    `${n(res.matched)} matching row(s) in the Council's transparency resolutions (changes to the adopted budget's designations), read from the PDFs. ${shownLine(res.rows.length, res.matched, "newest resolution first, then in printed order", 500)}`,
    ...memberIdLines(res.member_id, members, "transparency"),
    "",
    `Totals over all ${n(res.matched)} match(es), by kind of change (rescissions print as negative amounts):`,
    ...trActionLines(res.by_action.filter((a) => a.agency_side !== 1), "  Money to or from organizations:"),
    ...trActionLines(res.by_action.filter((a) => a.agency_side === 1), "  City-agency lines (a chart's agency side: the agency's own lines, not money to or from an organization; kept apart from the money above):"),
  ];
  if (res.no_dollar_amount)
    L.push(`  ${n(res.no_dollar_amount)} row(s) are from charts that print no dollar amount (amount_kind no_dollar_amount): counted as rows, never in a sum.`);
  // Per year, organization money and City-agency lines apart: never one net of both.
  const trYears = [...new Set(res.by_year.map((y) => y.fiscal_year))];
  if (trYears.length > 1)
    L.push(
      "",
      "By fiscal year (organizations' net and City-agency lines' net, kept apart):",
      ...trYears.map((fy) => {
        const org = res.by_year.find((y) => y.fiscal_year === fy && y.agency_side !== 1);
        const ag = res.by_year.find((y) => y.fiscal_year === fy && y.agency_side === 1);
        const st = (org ?? ag)!.status;
        return (
          `  FY${fy} (${STATUS_LABEL[st]}): organizations ${n(org?.rows ?? 0)} row(s), net ${usd(org?.amount ?? 0)}` +
          (ag ? ` · City-agency lines ${n(ag.rows)} row(s), net ${usd(ag.amount)}` : "")
        );
      })
    );
  L.push(...memberFilterNote(res.matched_members, members, false));
  if (res.resolutions.length)
    L.push("", `Resolutions matched (${res.resolutions.length}): ` + res.resolutions.slice(0, 30).map((r) => `FY${r.fiscal_year} ${r.resolution_number} (${r.resolution_date}) ${n(r.rows)} row(s)`).join("; ") + (res.resolutions.length > 30 ? `; and ${res.resolutions.length - 30} more` : ""));
  L.push("", "Rows:");
  for (const s of res.rows) {
    const r = s.row;
    L.push(
      `FY${r.fiscal_year} · ${r.resolution_number} (${r.resolution_date}) · chart ${r.chart_number} "${r.chart_title}"` +
        (r.budget_fiscal_year !== r.fiscal_year ? ` · changes the FY${r.budget_fiscal_year} budget` : "") +
        `\n    ${ACTION_WORDS[r.action] ?? r.action} · ${r.amount_kind === "no_dollar_amount" ? "no dollar amount (in no sum)" : `${amt(r.amount)}${r.amount_printed ? ` (printed "${r.amount_printed}")` : ""}`}` +
        (r.org ? ` · ${r.org}` : "") + (r.ein || r.ein_printed ? ` (EIN ${r.ein_printed || r.ein})` : "") +
        (r.member ? ` · member ${r.member}${pdfMemberTag(s.member, members)}` : "") + (r.source ? ` · source ${r.source}` : "") + (r.agency ? ` · agency ${r.agency}` : "") +
        (r.agency_side === 1 ? " · a City-agency line (the agency's own line, not money to or from an organization)" : "") +
        (r.purpose ? `\n    purpose: ${r.purpose}` : "") +
        (r.fiscal_conduit ? `\n    fiscal conduit: ${r.fiscal_conduit}${r.fiscal_conduit_ein ? ` (EIN ${r.fiscal_conduit_ein})` : ""}` : "") +
        (r.disclosure_status && r.disclosure_status !== "n/a" ? `\n    disclosure_status: ${r.disclosure_status}` : "") +
        `\n    row ${r.row_id}` +
        `\n${pdfRowTail(s)}`
    );
  }
  L.push("", PDF_CAVEAT);
  return L.join("\n");
}

/**
 * The capital book's borough code. "A" and "C" are printed but are not boroughs, and what they
 * mean is not known: shown as printed, with that said, and the question to the Council (#227).
 * The same labels as the explorer.
 */
const BOOK_BOROUGH_UNCLEAR = new Set(["A", "C"]);
const BOOK_BOROUGH_ISSUE = `${REPO_URL}/issues/227`;
function bookBorough(code: unknown, qs: CouncilQuestion[]): string {
  const c = String(code ?? "").trim();
  if (!c) return "—";
  return BOOK_BOROUGH_UNCLEAR.has(c.toUpperCase())
    ? `${c} (as printed; not a borough, meaning unclear; question to the Council: ${BOOK_BOROUGH_ISSUE}, ${questionWords(questionById(qs, BOROUGH_CODES_QUESTION))})`
    : c;
}

/** Where a book row sits: Part I (listed again in Part II or not), or Part II (repeating Part I, or printed only there). */
function bookPartLabel(r: Record<string, any>, qs: CouncilQuestion[], series: Part2Series[]): string {
  if (r.part !== "II") return r.in_other_part ? "Part I (listed again in Part II: money that went to a non-city group)" : "Part I";
  if (r.in_other_part) return "Part II, the non-city list (repeats its Part I row)";
  return `Part II, the non-city list: printed only in Part II${
    inPart2Series(r, series)
      ? ` (${seriesWords(series.filter((s) => Number(s.fiscal_year) === Number(r.fiscal_year)).map((s) => s.id_prefix), questionById(qs, MA_SERIES_QUESTION))})`
      : ""
  }; in no Part I total`;
}

function capitalBookText(res: ReturnType<typeof searchCapitalBook>, qs: CouncilQuestion[]): string {
  const cols = (t: { y1: number; y2: number; y3: number; y4: number }) =>
    `first year ${usd(t.y1)} · second ${usd(t.y2)} · third ${usd(t.y3)} · fourth ${usd(t.y4)}`;
  const p1 = res.part_i;
  const p2 = res.part_ii;
  const only = res.part_ii_only;
  const L: string[] = [
    `${n(res.matched)} matching project row(s) in the capital budget's §254 supporting detail (the capital book), read from the PDFs: ${n(p1.rows)} in Part I, ${n(p2.rows)} in Part II (the list of non-city groups). ${shownLine(res.rows.length, res.matched, "in book order (newest year first, then part, page and row)", 500)}`,
    "",
    `Total, over the ${n(p1.rows)} matching Part I row(s) (the book's own total; the first column is the book's fiscal year, the other three the next three years, printed as plans and not added together here; reductions are added in as negative amounts): ${cols(p1)}`,
  ];
  const nc = res.noncity;
  L.push(
    `  Of which went to non-city groups: ${n(nc.rows)} Part I row(s) the book lists again in Part II, ${cols(nc)}.`
  );
  if (p2.rows) L.push(`  Part II (the non-city list) as printed: ${n(p2.rows)} row(s), first year ${usd(p2.y1)}; that includes the rows printed only in Part II below.`);
  if (only.rows)
    L.push(
      `  Printed only in Part II: ${n(only.rows)} row(s), ${cols(only)}. They have no Part I row and are not added to the Part I total.` +
        (res.part_ii_only_series ? ` ${n(res.part_ii_only_series)} of them are ${seriesWords(res.series_prefixes, questionById(qs, MA_SERIES_QUESTION))}.` : "")
    );
  L.push(
    ...(res.negative_rows ? [`  Reductions: ${n(res.negative_rows)} matching row(s) print a negative amount in some year column (first year: ${usd(res.negative_y1)}).`] : []),
    ...(res.vacant_rows ? [`  ${n(res.vacant_rows)} row(s) name a district with no member as sponsor ("CD nn").`] : []),
    ...byYearLines(res.by_year, (y) => `Part I first year ${usd(y.y1)}`),
    "",
    "Rows:",
  );
  for (const s of res.rows) {
    const r = s.row;
    const fy = r.fiscal_year as number;
    L.push(
      `FY${fy} book · ${bookPartLabel(r, qs, res.series)} · ${r.sub_id || "(no ID)"} · budget line ${r.budget_line || "—"} · borough ${bookBorough(r.boro, qs)} · ${r.agency}` +
        `\n    title: ${r.title}` +
        `\n    sponsor: ${r.sponsor || "(none printed)"}${VACANT_DISTRICT.test(String(r.sponsor ?? "").trim()) ? " (a district with no member)" : ""}` +
        (r.council_district ? ` · council district ${r.council_district}` : "") +
        `\n    ${[0, 1, 2, 3].map((k) => { const v = r[`amount_y${k + 1}`]; return `FY${fy + k} ${amt(v)}${typeof v === "number" && v < 0 ? " (a reduction)" : ""}`; }).join(" · ")}` +
        (r.description ? `\n    description: ${r.description}` : "") +
        `\n${pdfRowTail(s)}`
    );
  }
  L.push("", "Note: Part III (the organizations each line funds) is not searched by this tool; search_council_capital has the Council's own capital lists.", "", PDF_CAVEAT);
  return L.join("\n");
}

function termsText(res: ReturnType<typeof searchTerms>): string {
  const L: string[] = [
    `${n(res.matched)} matching item(s) in the adopted budget's Terms and Conditions (${n(res.agencies)} agenc${res.agencies === 1 ? "y" : "ies"}), read from the PDFs. ${shownLine(res.rows.length, res.matched, "newest year first, then in the book's order", 100)}`,
    ...byYearLines(res.by_year),
    "",
    "Items (item numbers are the order in the book):",
  ];
  for (const s of res.rows) {
    const r = s.row;
    L.push(
      `FY${r.fiscal_year} · item ${r.item_number} (pages ${r.page_start}${r.page_end !== r.page_start ? `–${r.page_end}` : ""}) · ${r.kind} · ${r.agency_name}${r.agency_code ? ` (${r.agency_code})` : ""}` +
        (r.units_of_appropriation ? `\n    units of appropriation: ${r.units_of_appropriation}` : "") +
        (r.budget_lines ? `\n    budget lines: ${r.budget_lines}` : "") +
        (r.report_deadlines ? `\n    report deadlines: ${r.report_deadlines}` : "") +
        `\n    text: ${r.condition_text}` +
        `\n${pdfRowTail(s)}`
    );
  }
  L.push("", PDF_CAVEAT);
  return L.join("\n");
}

/** The PDF families' status, per fiscal year, from the index and the download (list_available_fiscal_years). */
function pdfYearsSection(): string[] {
  const listed = listedPdfYears();
  const { tables, problem } = openPdfTables();
  const have = new Map((tables ? (tables.db.prepare("SELECT fiscal_year, family, status, rows FROM pdf_years").all() as ListedPdfYear[]) : []).map((y) => [`${y.fiscal_year}|${y.family}`, y]));
  const years = [...new Set([...listed.map((y) => y.fiscal_year), ...[...have.values()].map((y) => y.fiscal_year)])].sort((a, b) => b - a);
  const L = [
    "Checked PDF tables (search_schedule_c_awards, search_transparency_changes, search_capital_book, search_terms_conditions): " +
      (tables ? `installed, built ${tables.meta.built_at}.` : `NOT INSTALLED on this machine${problem ? ` (${problem})` : ""}; the statuses below are this package's record of what the download holds.`),
  ];
  const outdated = new Set((tables ? outdatedPdfYears(tables) : []).map((y) => `${y.fiscal_year}|${y.family}`));
  for (const fy of years) {
    const fams = Object.keys(PDF_FAMILY_LABEL).flatMap((f) => {
      const l = listed.find((y) => y.fiscal_year === fy && y.family === f);
      const h = have.get(`${fy}|${f}`);
      const y = h ?? l;
      if (!y) return [];
      const old = l && outdated.has(`${fy}|${f}`);
      const differs = old && h ? ` (this package lists it as ${STATUS_LABEL[l.status] ?? l.status}, ${n(l.rows)} rows; download again for the newer tables)` : "";
      const missing = old && !h ? " (not in the installed download; download again)" : tables && !h ? " (not in the installed download)" : "";
      return [`${PDF_FAMILY_LABEL[f].replace(/ \(the capital book\)/, "")} ${STATUS_LABEL[y.status] ?? y.status} (${n(y.rows)} rows)${differs}${missing}`];
    });
    L.push(`  FY${fy}: ${fams.join("; ")}`);
  }
  L.push("  FY2008–FY2017: not available yet. Only the old parser read those years, and its output is never served.");
  if (outdated.size) L.push(`  The PDF tables on this machine are out of date. ${refreshTables()}`);
  if (!tables) L.push("", howToAdd());
  return L;
}

// ===========================================================================
// Tool definitions
// ===========================================================================

/**
 * BetaNYC's shared tools (#310; the What's changed standard, BetaNYC/betanyc-ai-workspace#1637):
 * whats_changed, about_betanyc and about_data, from the shared module copied in unchanged
 * (src/betanyc-tools.ts). WHATS-CHANGED.md and DATA-SOURCES.json sit at the repo root; the
 * prebuild script copies both into mcp/ so the package ships them beside dist/. about_data
 * answers from DATA-SOURCES.json (#329), with each source's date read by src/freshness.ts.
 */
const betanyc = createBetanycTools({
  serverName: "nyc-budget-mcp",
  version: PACKAGE_VERSION,
  repoUrl: REPO_URL,
  whatsChangedPath: new URL("../WHATS-CHANGED.md", import.meta.url),
  dataSourcesPath: new URL("../DATA-SOURCES.json", import.meta.url),
  freshness: FRESHNESS_HOOKS,
});

/**
 * #259's text-matching rule, said once in the server instructions (#344; BetaNYC MCP practice 6)
 * instead of in full in six tool descriptions and six whole_word descriptions. Each keeps the rule
 * in one self-contained line, with no "see the instructions": some AI apps never show a model the
 * server instructions, and the line alone must be enough to use the filters right.
 */
const TEXT_MATCHING = `How text filters match, on every tool that has them (search_disclosure_awards, search_council_capital, search_schedule_c_awards, search_transparency_changes, search_capital_book, search_terms_conditions): case- and accent-insensitive, and % and _ are literal. By default a term of ${SHORT_TERM} or fewer letters and digits (after trimming) matches whole words only ('AI' finds 'AI Training Program', '(AI)', 'AI-powered', 'BetaNYC's AI', but not 'Jamaica' or 'AIDS'), and a longer term matches anywhere, as a substring. The whole_word parameter overrides that for every name and prose filter in the call: false to find a short term inside words ('AI' inside 'AIDS'), true to keep a longer word from matching longer ones ('Fellow' but not 'Fellowship'). Identifier filters (project_id, resolution_number) always match substrings, so a fragment such as 'CC1' or '101' finds the IDs that contain it; exact filters (EIN, IDs, budget line, codes, city, zip) are not affected. When any filter matched as whole words, the answer's second line says so.`;
const WHOLE_WORD_DESC = `Sets how name and prose filters match: true, whole words only ('AI' not in 'Jamaica', 'Fellow' not in 'Fellowship'); false, anywhere ('AI' in 'AIDS'). Omit for the default: a term of ${SHORT_TERM} or fewer letters and digits matches whole words, a longer one anywhere.`;
const TEXT_RULE = ` Text filters ignore case and accents; a term of ${SHORT_TERM} or fewer letters and digits matches whole words only ('AI' finds 'AI-powered', not 'AIDS'), a longer one matches anywhere; whole_word true or false overrides that.`;

/** What the client gives the model once, beside the tool list (test/tool-size.test.js measures both). */
export const INSTRUCTIONS = `${TEXT_MATCHING}\n\n${betanyc.instructions}`;

export const server = new Server(
  { name: "nyc-budget-mcp", version: PACKAGE_VERSION },
  { capabilities: { tools: {} }, instructions: INSTRUCTIONS }
);

/** The answer with the whole-word note (#259) as its second line, when any filter matched as whole words. */
function withWordNote(text: string, words: WordFilter[], explicit?: boolean): string {
  const note = wholeWordNote(words, explicit);
  if (!note) return text;
  const at = text.indexOf("\n");
  return at === -1 ? `${text}\n${note}` : `${text.slice(0, at)}\n${note}${text.slice(at)}`;
}

const LIMIT_DESC = "Max rows shown, 1–500 (default 50; above 500 is capped at 500, below 1 is an error). Totals always cover every match.";

/**
 * Every tool only reads, and every one answers from data on this machine: the index the package
 * ships, or the PDF tables once downloaded (the download is a separate command or a start-up
 * setting, never a tool call). So each is readOnlyHint true and openWorldHint false (#336);
 * annotateTools adds a title and keeps the shared tools' own annotations.
 */
export const TOOLS = annotateTools([
  {
    name: "search_disclosure_awards",
    title: "Search Council disclosure awards",
    description: `Search the NYC Council's expense funding disclosure — the Council's own award-level list of discretionary expense designations, FY2009 and FY2011–FY2027 (FY2010 is NOT included: the Council's archived workbook for it is incomplete against NYC Open Data, so it is left out). One row per published row (exact copies are kept and flagged), with clearance status, funding stream, agency and the grantee's mailing address; MOCS ID from FY2024, and for FY2009–FY2021 the MOCS ID NYC Open Data gives the same designation (od_mocs_id) where the pairing is unambiguous. FY2009 and FY2013 are EARLY SNAPSHOTS: frozen while much was Pending and never revised, so their Cleared totals are not headline figures; the answer says so. This is a later snapshot than the adopted budget: it includes designations made after adoption, and council_member is the roster when the workbook was exported. Every row is returned whatever its status unless you filter on status; the response gives the TRUE number of matching rows and totals over all of them (Cleared and Pending separately), even when the rows shown are limited, plus the file, sheet, source and retrieval date of each year. Filter by any combination of fiscal_year, ein, legal_name, council_member (substring) or council_member_id (exact Legistar person ID — 'Levin' and 'Levine' are different people), source (substring) or source_exact, agency, program_name, zip (exact 5-digit), zip_status, city (exact), status, mocs_id, od_mocs_id, min_amount, max_amount. Rows come highest amount first. Purpose text is not served; each row gives its workbook row number in the source repo.${TEXT_RULE}`,
    inputSchema: {
      type: "object",
      properties: {
        fiscal_year: { type: "number", description: "FY2009 or FY2011–FY2027. FY2010 is not in the dataset; asking for it returns the reason." },
        ein: { type: "string", description: "Grantee tax ID: exactly 9 digits, hyphens optional (anything else is an error, never padded). Matches the grantee EIN only, not the fiscal conduit's. One EIN can cover many bodies (136400434 is the City of New York); the answer says how many legal names it matched." },
        legal_name: { type: "string", description: "Grantee legal name (substring, case-insensitive; % and _ are literal)" },
        council_member: {
          type: "string",
          description: "Council member as the workbook names them (case-insensitive substring; 'Levin' also matches 'Levine', and the answer lists every value matched with its Legistar person ID) — the roster at export time, e.g. 'Speaker' for Speaker's designations. For one person, use council_member_id.",
        },
        council_member_id: {
          type: "string",
          description: "Exact Legistar person ID of the council member (e.g. '7567' Stephen T. Levin, '7634' Mark Levine), as resolved per fiscal year by the repo's member crosswalk from the Council MCP's Legistar index. Rows whose printed name is ambiguous, unresolved, a delegation, 'Speaker' or blank carry no ID and never match. Digits only.",
        },
        source: {
          type: "string",
          description: "Funding stream as the workbook names it (case-insensitive substring; 'Youth' also matches initiatives such as 'Summer Youth Employment Program', and the answer lists every value matched): Local, Youth, Aging, Speaker's Initiative, or a citywide initiative name. For one stream exactly, use source_exact.",
        },
        source_exact: {
          type: "string",
          description: "Funding stream, exact: equal to the workbook's value ignoring case and surrounding whitespace ('Youth' matches the Youth stream only).",
        },
        agency: { type: "string", description: "City agency (substring), e.g. DYCD" },
        program_name: { type: "string", description: "Program name (substring)" },
        zip: {
          type: "string",
          description: "Grantee mailing ZIP, exactly 5 digits (anything else is an error). Matches the 5-digit zip derived from the published postal_code (ZIP+4 read to its first five; a 4-digit ZIP padded, a ragged ZIP+4 trimmed, or a 6-digit ZIP repaired, only into a 2020 ZCTA of the row's own state; or settled by the street address where it matches exactly one address in the City's PAD file, zip_status repaired_by_address). Rows whose zip_status is ambiguous_extra_digit, invalid or blank have no zip and never match. A mailing address, not where services were delivered.",
        },
        zip_status: {
          type: "string",
          enum: [...ZIP_STATUSES],
          description: "BetaNYC's ZIP check, not a Council field: the printed ZIP against the Census 2020 ZCTAs, not the street. valid (a ZCTA in the row's state; a ZIP wrong for the street passes), padded (leading zero restored), trimmed (ragged ZIP+4 such as '11203-'), repaired_extra_digit (6 digits printed; exactly one one-digit deletion is an in-state ZCTA, e.g. '111691' -> 11691), ambiguous_extra_digit (6 digits; two or more deletions are, e.g. '114345' -> 11434 or 11435; no zip, candidates shown on the row), not_a_zcta (not verified, not fake: PO-box ZIPs have no ZCTA), state_mismatch, invalid (no ZIP readable), blank (none printed); and, from a street-address check against the City's PAD address file (#247), repaired_by_address (an ambiguous_extra_digit row whose address matches exactly one NYC address, whose ZIP is one of the candidates) and nyc_address_confirmed (a state_mismatch row whose address and ZIP match exactly one NYC address: the printed state is wrong).",
        },
        city: {
          type: "string",
          description: "Grantee mailing city, exact match ignoring case and surrounding whitespace, as printed: 'brooklyn' matches 'Brooklyn' and 'BROOKLYN', but not the cells printed 'Brooklyn,' or 'Brooklyn NY', and 'Bronx' does not match 'The Bronx'; 'New York' is how most Manhattan rows print. Not a borough or district filter.",
        },
        status: {
          type: "string",
          enum: [...DISCLOSURE_STATUSES],
          description: "Restrict to one clearance status. Omit for all (the default; totals are still reported per status).",
        },
        mocs_id: { type: "string", description: "The workbook's own MOCS ID, exact (case and surrounding whitespace ignored), e.g. 'FY26 01234'. Printed from FY2024 only." },
        od_mocs_id: { type: "string", description: "NYC Open Data 4d7f-74pe's MOCS ID for the same designation, exact (case and surrounding whitespace ignored), e.g. 'FY09 2838'. FY2009–FY2021 only, and only where the pairing is unambiguous. A cross-reference, not a source." },
        min_amount: { type: "number", description: "Minimum designation amount, dollars (inclusive)" },
        max_amount: { type: "number", description: "Maximum designation amount, dollars (inclusive)" },
        whole_word: { type: "boolean", description: WHOLE_WORD_DESC },
        limit: { type: "number", description: LIMIT_DESC },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_council_capital",
    title: "Search Council capital designations",
    description: `Search the NYC Council's capital designations (Council-funded capital projects), FY2015–FY2027. FY2015–FY2017, FY2026 and FY2027 come from the Council's own capital workbooks, FY2019–FY2025 from NYC Open Data t474-a92g, which the Council publishes, and FY2018, which neither has, from Part I of the checked capital supporting-detail book (§254), labeled PDF-derived on every row (no council district printed); each answer names the file, retrieval date and sha256 of every year it draws on. One row per (record, fiscal-year amount): a list's own-year amount and any out-year amounts are separate rows, totaled separately. Filter by any combination of fiscal_year (the list's year), amount_fy, budget_line (exact, e.g. 'P D018'), project_id (exact), sponsor (substring) or sponsor_exact, borough (exact code), council_district (workbook years only), title and description (substrings), min_amount, max_amount. Answers give the TRUE match count and totals over every match, highest amount first. Exact by budget line only: the Council's project IDs are internal and do not link to OMB, FMS or Checkbook projects, and there is no contract-level data. sponsor carries no Legistar ID.${TEXT_RULE}`,
    inputSchema: {
      type: "object",
      properties: {
        fiscal_year: { type: "number", description: "The Council capital list's fiscal year (report year): FY2015–FY2027. FY2018 is PDF-derived (the checked §254 book; no council district)." },
        amount_fy: { type: "number", description: "The fiscal year an amount is for: the list's own year or an out-year (e.g. fiscal_year 2027 with amount_fy 2028 gives FY2027's out-year amounts)." },
        budget_line: { type: "string", description: "Budget line, exact, as agency code then line, separated by a space or '-' ('P D018', 'PW-DN846', 'hl dn164'). A value without the separator ('PD018') is refused, because where the agency code ends cannot be told. The only key shared with OMB's capital datasets. FY2016 prints no budget lines." },
        project_id: { type: "string", description: "The Council's project ID, exact, ignoring case and runs of spaces ('E  CN459' = 'e cn459'). Unique within one year only; not an FMS or Checkbook ID. FY2015 prints none." },
        sponsor: { type: "string", description: "Sponsor as printed (case-insensitive substring; % and _ literal): a member's surname, 'Speaker', a delegation or caucus, 'Technical Adjustments'. The answer lists every value matched. No Legistar ID is attached." },
        sponsor_exact: { type: "string", description: "Sponsor, exact, ignoring case and surrounding whitespace ('Rivera' matches 'Rivera' only, not 'De La Rosa-Rivera')." },
        borough: { type: "string", description: "Borough code exactly as printed (case-sensitive): K Brooklyn, M Manhattan, Q Queens, R Staten Island, X Bronx, C citywide. 'A' (meaning unconfirmed) and FY2016's lower-case 'k' and 'x' are kept as printed and are matched only by those exact values." },
        council_district: { type: "number", description: "One council district or code, 0–99 (0 Speaker, 88–98 caucuses and delegations, 99 Technical Adjustments): matches a row whose printed district list contains it. Council-workbook years only (FY2015–FY2017, FY2026, FY2027): t474 years never match, because Open Data collapsed their district lists into single numbers." },
        title: { type: "string", description: "Project title (substring, case-insensitive; % and _ literal). In many FY2019 rows the title names the organization." },
        description: { type: "string", description: "Project description (substring, case-insensitive; % and _ literal)." },
        min_amount: { type: "number", description: "Minimum amount, dollars (inclusive)" },
        max_amount: { type: "number", description: "Maximum amount, dollars (inclusive)" },
        whole_word: { type: "boolean", description: WHOLE_WORD_DESC },
        limit: { type: "number", description: LIMIT_DESC },
      },
      additionalProperties: false,
    },
  },
  {
    name: "compare_capital_to_omb",
    title: "Compare Council capital to OMB",
    description: `Compare the Council capital list with OMB's adopted Capital Budget (NYC Open Data 46m8-77gv), by budget line, FY2019–FY2027: for each report year and Council-series budget line, the Council's total and OMB's adopted total for that year and the next, and a verdict (match, differ, council_only, omb_only). This is BetaNYC's arithmetic, not a Council or OMB reconciliation; 'match' is about the line's totals, not its projects. Filter by report_year, budget_line (exact) and verdict. Lines that disagree come first.`,
    inputSchema: {
      type: "object",
      properties: {
        report_year: { type: "number", description: "FY2019–FY2027" },
        budget_line: { type: "string", description: "Budget line, exact, as agency code then line ('P D018')" },
        verdict: { type: "string", enum: [...OMB_VERDICTS], description: "match (both years equal to the dollar), differ, council_only (no OMB line), omb_only (no Council row)" },
        limit: { type: "number", description: "Max lines shown, 1–500 (default 50). Counts always cover every match." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_capital_plan",
    title: "Search OMB's capital commitment plan",
    description: `When is a capital budget line's money planned to be committed, and how has that plan moved? For one budget line: OMB's Capital Commitment Plan (NYC Open Data 2cmn-uidm, 32 releases from 2016-04-26; in thousands of dollars, as OMB publishes it), the chosen release (default the newest) and every release's figures for the line; DCP's Capital Projects Database (CPDB, djxg-kcfi) planned commitments on the line by fiscal year and by project, in dollars; each project's CPDB totals (fi59-268w: planned, adopted, allocated, committed, spent, and Checkbook NYC checks), always the WHOLE project's, across all its budget lines; and the Council's own capital rows on the line (search_council_capital), apart. Or, with project_id, one CPDB project's totals and its commitments on every line. Links by budget line only, never by project; figures from different sources are never added together. CPDB is one version (it cannot show change over time) and DCP does not state its unit in writing; BetaNYC checked it is dollars. For spending detail, use @betanyc/nyc-checkbook-mcp.`,
    inputSchema: {
      type: "object",
      properties: {
        budget_line: { type: "string", description: "Budget line, as agency code then line ('P D018', 'HD-0201'). Required unless project_id is given." },
        project_id: { type: "string", description: "A CPDB project: DCP's maprojid, the managing agency's three digits then the project ID ('850GKOH15-01'), any case." },
        release: { type: "string", description: "A plan release, YYYY-MM-DD (default the newest, 2026-09-28). Every release with the line is listed in the answer either way." },
        funding: { type: "string", enum: [...PLAN_FUNDING], description: "OMB's funding: CITY or NON CITY (default both, shown apart)" },
        limit: { type: "number", description: "Max CPDB projects shown for the line, 1–500 (default 25, largest planned total first). Line totals always cover every project." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_schedule_c_awards",
    title: "Search the Council's Schedule C awards",
    description: `Search the adopted budget's Schedule C (the Council's discretionary awards as printed in the budget PDF: the body and appendices A, B and C), FY2018–FY2027, from the checked tables BetaNYC reads from the PDFs. Every row is labeled "checked, review in progress" or "checked and reviewed", with its flags, review decision and note where decided, three links (the row highlighted on its page in the explorer, the PDF on GitHub at the build's commit, the publisher's copy where known), and disclosure_status: whether the same EIN and amount is in the Council's disclosure spreadsheet (search_disclosure_awards, a separate tool and a later snapshot) as cleared or pending, or unmatched with the reason. Values are as printed. Sub-awards printed under an award (the Jobs to Build On partner list, FY2018 and FY2019) are listed under it and never counted. Filter by any combination of fiscal_year, organization, ein, member (member, sponsor or delegation, as printed) or council_member_id (exact Legistar person ID, resolved per year from the printed member: 'Levin' and 'Levine' are different people), category, initiative, agency, purpose, disclosure_status, min_amount, max_amount; the answer gives the TRUE match count and totals over every match, highest amount first. Needs the optional PDF tables download; without it the answer says how to add it.${TEXT_RULE}`,
    inputSchema: {
      type: "object",
      properties: {
        fiscal_year: { type: "number", description: "FY2018–FY2027. Earlier years were read only by the old parser and are not served." },
        organization: { type: "string", description: "Organization as printed (case- and accent-insensitive substring; % and _ literal)" },
        ein: { type: "string", description: "EIN, exactly 9 digits, hyphens optional. Matches the organization's EIN or its fiscal conduit's (the group that receives the money for it), as the explorer does" },
        member: { type: "string", description: "Council member, sponsor or delegation as printed (substring), e.g. 'Brewer', 'Speaker', 'Queens Delegation'. A surname is not a person ('Levin' also matches 'Levine'; 'Williams' is two people in different years): the answer lists every printed name and person it matched. For one person, use council_member_id." },
        council_member_id: { type: "string", description: "Exact Legistar person ID of a council member (digits only, e.g. '7567' Stephen T. Levin, '7634' Mark Levine), matched on the row's printed member column (not sponsor or delegation) as resolved for its fiscal year by the repo's member crosswalk (data/pdf_council_member_crosswalk.csv, #72's rules, from the Council MCP's Legistar index). One person's rows are found under every label they were printed with ('Sanchez' to FY2026, 'P. Sanchez' in FY2027). Rows whose printed name is ambiguous (two members of that name served that year, e.g. FY2022 'Barron', FY2026 'Sanchez'), unresolved, a delegation, 'Speaker' or blank carry no ID and never match; the answer says which of them could be the person." },
        category: { type: "string", description: "Category heading (substring), e.g. 'Older Adult Services'" },
        initiative: { type: "string", description: "Initiative (substring)" },
        agency: { type: "string", description: "Agency as printed (substring), e.g. 'DYCD'" },
        purpose: { type: "string", description: "Printed purpose of funds (substring)" },
        disclosure_status: { type: "string", enum: [...SC_DISCLOSURE_STATUSES], description: "cleared or pending: paired with a row of that status in the disclosure spreadsheet by EIN and amount; unmatched: not found there" },
        min_amount: { type: "number", description: "Minimum amount, dollars (inclusive)" },
        max_amount: { type: "number", description: "Maximum amount, dollars (inclusive)" },
        whole_word: { type: "boolean", description: WHOLE_WORD_DESC },
        limit: { type: "number", description: LIMIT_DESC },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_transparency_changes",
    title: "Search transparency resolution changes",
    description: `Search the Council's transparency resolutions, FY2018–FY2027: the changes made to the adopted budget's designations after adoption (new designations, rescissions, purpose-of-funds changes), from the checked tables BetaNYC reads from the resolution PDFs. Each row gives the resolution number and date, the chart, the budget year it changes, the organization, EIN, member, agency and amount as printed, with its status label ("checked, review in progress" or "checked and reviewed"), flags, review decision where decided, any hidden text (text in the PDF a reader cannot see on the page, always labeled), and its three links. Rows from charts that print no dollar amount are kept and never summed. Filter by fiscal_year (the resolutions' year), budget_fiscal_year, organization, ein, member (as printed) or council_member_id (exact Legistar person ID, resolved per year from the printed member), resolution_number (substring, e.g. '1013-2025'), resolution_date (YYYY-MM-DD) or a date_from / date_to range, action. Newest resolution first. Totals per kind of change cover every match. Needs the optional PDF tables download.${TEXT_RULE}`,
    inputSchema: {
      type: "object",
      properties: {
        fiscal_year: { type: "number", description: "The fiscal year whose resolutions to search, FY2018–FY2027" },
        budget_fiscal_year: { type: "number", description: "The budget year a row's chart changes (a year's resolutions can change another year's budget)" },
        organization: { type: "string", description: "Organization as printed (substring)" },
        ein: { type: "string", description: "EIN, exactly 9 digits, hyphens optional. Matches the organization's EIN or its fiscal conduit's" },
        member: { type: "string", description: "Council member as printed (substring). A surname is not a person ('Levin' also matches 'Levine'; 'Williams' is two people in different years): the answer lists every printed name and person it matched. For one person, use council_member_id." },
        council_member_id: { type: "string", description: "Exact Legistar person ID of a council member (digits only, e.g. '7567' Stephen T. Levin, '7634' Mark Levine), matched on the row's printed member as resolved for its fiscal year by the repo's member crosswalk (data/pdf_council_member_crosswalk.csv, #72's rules, from the Council MCP's Legistar index). One person's rows are found under every label they were printed with ('Sanchez' to FY2026, 'P. Sanchez' in FY2027). Rows whose printed name is ambiguous (two members of that name served that year, e.g. FY2022 'Barron', FY2026 'Sanchez'), unresolved, a delegation, 'Speaker' or blank carry no ID and never match; the answer says which of them could be the person." },
        resolution_number: { type: "string", description: "Resolution number (substring, always: an identifier, so whole_word and the short-term rule do not apply; '101' finds '1013-2025'), e.g. 'Res 1013-2025' or '1013-2025'" },
        resolution_date: { type: "string", description: "Resolution date, exactly, YYYY-MM-DD" },
        date_from: { type: "string", description: "Resolutions dated on or after, YYYY-MM-DD" },
        date_to: { type: "string", description: "Resolutions dated on or before, YYYY-MM-DD" },
        action: { type: "string", enum: [...TR_ACTIONS], description: "designate, rescind, purpose_from / purpose_to (a purpose-of-funds change), listed (a chart with no dollar amount)" },
        whole_word: { type: "boolean", description: WHOLE_WORD_DESC },
        limit: { type: "number", description: LIMIT_DESC },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_capital_book",
    title: "Search the capital book (§254)",
    description: `Search the capital budget's §254 supporting detail (the "capital book": OMB's list of the Council's changes to the executive capital budget, Parts I and II), FY2018–FY2020 and FY2022–FY2027, from the checked tables BetaNYC reads from the PDFs. Each project row gives its ID, budget line, borough, agency, title, sponsor and the four printed year amounts as printed, with its status label, flags, review decision where decided, and three links. Filter by fiscal_year, project_id (substring: 'CC0001' finds 'HO CC0001'), budget_line (exact, e.g. 'P D018'), sponsor, borough (code), agency, title (also searches FY2019's descriptions), part, min_amount / max_amount (the book's own year). Rows in book order. The total is Part I's (it ties to the book's printed total), with "of which … went to non-city groups" from Part II; rows printed only in Part II are listed apart and never added. Reductions (negative amounts) are counted on their own. A sponsor printed "CD nn" is a district with no member. For the Council's own capital lists, use search_council_capital. Needs the optional PDF tables download.${TEXT_RULE}`,
    inputSchema: {
      type: "object",
      properties: {
        fiscal_year: { type: "number", description: "The book's fiscal year: FY2018–FY2020 or FY2022–FY2027 (FY2021 is not checked yet)" },
        project_id: { type: "string", description: "Project ID as the book prints it (substring, case-insensitive, always: an identifier, so whole_word and the short-term rule do not apply; 'CC1' finds 'AG CC1053'): 'HO CC0001', or 'CC0001' without the agency code" },
        budget_line: { type: "string", description: "Budget line, exact, agency code then line ('P D018', 'PW-DN846')" },
        sponsor: { type: "string", description: "Sponsor as printed (substring), e.g. 'Speaker', 'Avilés'. 'CD 22' is a district with no member" },
        borough: { type: "string", description: "Borough code as printed, any case: K, M, Q, R, X; 'A' and 'C' also match the rows that print them (not boroughs, meaning unclear; issue #227)" },
        agency: { type: "string", description: "Agency name as printed (substring), e.g. 'PARKS'" },
        title: { type: "string", description: "Project title, or FY2019's description (substring)" },
        part: { type: "string", enum: ["I", "II"], description: "The book's part: I, the projects (the total), or II, the non-city groups' list" },
        min_amount: { type: "number", description: "Minimum amount in the book's own year column, dollars (inclusive; reductions are negative)" },
        max_amount: { type: "number", description: "Maximum amount in the book's own year column, dollars (inclusive)" },
        whole_word: { type: "boolean", description: WHOLE_WORD_DESC },
        limit: { type: "number", description: LIMIT_DESC },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_terms_conditions",
    title: "Search Terms and Conditions",
    description: `Search the adopted budget's Terms and Conditions (the conditions the Council attaches to agencies' appropriations, with the reports they require), FY2018 and FY2021–FY2027, from the checked tables BetaNYC reads from the PDFs. Each item gives its number in the book, pages, agency, units of appropriation, budget lines, report deadlines and the condition's text as printed, with its status label, flags, review decision where decided, and three links. Filter by fiscal_year, agency (name or code, substring), unit (a unit of appropriation as printed, e.g. '001', or the start of a budget line), text (substring of the condition or its heading). The same filters as the explorer's Terms view. Needs the optional PDF tables download.${TEXT_RULE}`,
    inputSchema: {
      type: "object",
      properties: {
        fiscal_year: { type: "number", description: "FY2018 or FY2021–FY2027" },
        agency: { type: "string", description: "Agency name or code (substring), e.g. 'Correction' or '072'" },
        unit: { type: "string", description: "Unit of appropriation as printed ('001', 'All'), or the start of a budget line ('HD-0009')" },
        text: { type: "string", description: "Words in the condition's text or heading (substring)" },
        whole_word: { type: "boolean", description: WHOLE_WORD_DESC },
        limit: { type: "number", description: "Max items shown, 1–100 (default 20). Counts always cover every match." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_agency_budget",
    title: "Search City agency budgets",
    description: `City agency budgets: what the City budgeted for each agency and unit of appropriation, adopted and modified, FY2017 to the newest adopted year, from NYC Open Data's Expense Budget (mwzb-yiwb, OMB). Adopted is the budget adopted in June for that fiscal year; modified is the same budget a year later, from the next June's release (the newest year's modified is not yet published). Amounts are gross: they include intra-city transfers, so they add up to more than OMB's headline net budget. agency takes an agency number ('056', '56') or words from its name ('police'); unit takes a unit of appropriation number ('001') or words from its name. With no agency or unit, lists every agency's total for the year. Every answer names the release each figure comes from, and says "not in that year's budget" or "not yet published" instead of $0. This is the budget, not spending: for what the City spent, paid or contracted, use @betanyc/nyc-checkbook-mcp (Checkbook NYC).`,
    inputSchema: {
      type: "object",
      properties: {
        agency: { type: "string", description: "Agency number ('056' or '56') or words from the agency's name ('police', 'community board #1')" },
        unit: { type: "string", description: "Unit of appropriation number ('001') or words from its name ('operations')" },
        fiscal_year: { type: "number", description: "FY2017 to the newest adopted year (default: the newest)" },
        limit: { type: "number", description: "Max agencies or units listed, 1–500 (default 50). Totals always cover every match." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "compare_adopted_modified",
    title: "Compare adopted and modified budgets",
    description: `For one City agency or unit of appropriation and one fiscal year: the adopted budget, the modified budget a year later, and the change in dollars and percent, from NYC Open Data's Expense Budget (mwzb-yiwb). agency or unit is required (a number or words from the name). Gross amounts (include intra-city transfers). The newest year's modified budget is not yet published, so there is no change to report for it. Budget, not spending: for what the City spent, use @betanyc/nyc-checkbook-mcp.`,
    inputSchema: {
      type: "object",
      properties: {
        agency: { type: "string", description: "Agency number ('056' or '56') or words from the agency's name" },
        unit: { type: "string", description: "Unit of appropriation number ('001') or words from its name" },
        fiscal_year: { type: "number", description: "FY2017 to the newest adopted year" },
      },
      required: ["fiscal_year"],
      additionalProperties: false,
    },
  },
  {
    name: "list_available_fiscal_years",
    title: "Fiscal years and sources available",
    description: `Report, for every fiscal year, which structured datasets this server holds and where each came from: the expense funding disclosure (loaded or not, Council RnD download or Internet Archive capture, retrieval date, early-snapshot flag), the Council capital list (Council workbook or NYC Open Data t474-a92g), and whether the year is in the Council-vs-OMB comparison. Also reports each family-year of the checked PDF tables (Schedule C, transparency resolutions, the capital book, Terms and Conditions) with its status, and whether the optional PDF tables download is installed. Also reports the City agency budget years (search_agency_budget, compare_adopted_modified; NYC Open Data mwzb-yiwb) and when that snapshot was taken. Also reports OMB's Capital Commitment Plan releases (NYC Open Data 2cmn-uidm, in thousands of dollars) and the version of DCP's Capital Projects Database (CPDB: djxg-kcfi, fi59-268w) this index holds. States the gaps plainly: FY2010 disclosure not loaded, FY2018 capital PDF-derived (the checked §254 book), nothing before FY2009, no PDF table before FY2018.`,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  ...betanyc.tools,
], false);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

/**
 * Tools removed in 2.0.0 and where their questions go now. Calling one returns this note as an
 * error rather than a bare "Unknown tool", so a client configured for 1.x learns why.
 */
export const REMOVED_TOOLS: Record<string, string> = {
  search_awards: "Use search_disclosure_awards (filters legal_name, program_name, council_member or council_member_id, fiscal_year, ein) for the Council's disclosure spreadsheet, or search_schedule_c_awards for the adopted budget's Schedule C as printed, FY2018–FY2027, from the checked PDF tables (an optional download). The old parser's Schedule C it served is retired.",
  get_awards_by_ein: "Use search_disclosure_awards with ein (and fiscal_year if you need one year); its totals and per-year split cover every match. For Schedule C as printed, search_schedule_c_awards takes ein too.",
  search_transparency_resolutions: "Use search_transparency_changes: the transparency resolutions FY2018–FY2027 from the checked PDF tables (an optional download), filtered by organization, ein, member, resolution_number or resolution_date. For a resolution's Legistar record, use the NYC Council MCP (@betanyc/nyc-council-mcp).",
  search_capital_projects: "Use search_capital_book for the §254 supporting detail from the checked PDF tables (an optional download), or search_council_capital for the Council's capital designations from its own workbooks and NYC Open Data t474-a92g. The old parser's §254 tables are retired.",
  get_terms_conditions: "Use search_terms_conditions: Terms & Conditions FY2018 and FY2021–FY2027 from the checked PDF tables (an optional download), filtered by agency, unit or text. The old parser's CSVs under data/fyNN/terms/ are retired.",
  get_legistar_link: "Retired: its crosswalk indexed the adopted-budget PDF documents and several rows were researchers' candidates rather than verified links. For a resolution's Legistar record, use the NYC Council MCP (@betanyc/nyc-council-mcp).",
};

const DISTRICT_WHY_DISCLOSURE =
  "no district filter exists: the disclosure names a council member (as of the workbook's export), not a district";

/**
 * Unknown-parameter guesses mapped to the real parameter they should have been (issue #37). Kept
 * PER TOOL by filtering targets against that tool's own schema, so a hint never points a caller
 * at a parameter the tool lacks.
 */
const ALIAS_HINTS: Record<string, { targets: string[]; why: string; whyByTool?: Record<string, string> }> = {
  council_district: {
    targets: ["council_member", "council_member_id"],
    why: DISTRICT_WHY_DISCLOSURE,
  },
  district: {
    targets: ["council_member", "council_member_id", "council_district"],
    why: DISTRICT_WHY_DISCLOSURE,
    whyByTool: { search_council_capital: "the district filter is named council_district" },
  },
  query: {
    targets: ["legal_name", "program_name", "title", "description"],
    why: "there is no free-text search parameter",
  },
  organization: {
    targets: ["legal_name", "title"],
    why: "the disclosure names the grantee field legal_name",
    whyByTool: { search_council_capital: "capital rows name no grantee field; in many FY2019 rows the title names the organization" },
  },
  program: { targets: ["program_name"], why: "the disclosure names the program field program_name" },
  status_norm: { targets: ["status"], why: "status takes the normalized value (cleared / pending / other)" },
  postal_code: { targets: ["zip"], why: "zip is the 5-digit ZIP derived from the published postal_code" },
  zip_code: { targets: ["zip"], why: "the ZIP filter is named zip" },
  council_member: {
    targets: ["sponsor", "sponsor_exact", "member", "council_member_id"],
    why: "capital rows name the sponsor as printed",
    whyByTool: {
      search_schedule_c_awards: "member matches the printed member or sponsor",
      search_transparency_changes: "the member filter is named member",
    },
  },
  legal_name: { targets: ["organization"], why: "the PDF tables name the grantee field organization" },
  sponsor: { targets: ["member"], why: "member matches the printed member or sponsor" },
  resolution: { targets: ["resolution_number"], why: "the resolution filter is named resolution_number" },
  member: { targets: ["council_member", "council_member_id", "sponsor"], why: "the member filter has its own name on each tool" },
  boro: { targets: ["borough"], why: "the borough filter is named borough" },
  year: { targets: ["fiscal_year", "report_year"], why: "the year filter has its own name on each tool" },
  fy: { targets: ["fiscal_year", "report_year"], why: "the year filter has its own name on each tool" },
  report_year: { targets: ["fiscal_year"], why: "fiscal_year is the capital list's report year" },
  agency: { targets: ["budget_line"], why: "capital rows carry no agency column; the budget line starts with the agency code" },
  project_title: { targets: ["title"], why: "the title filter is named title" },
};

/**
 * Parse tool arguments against a `.strict()` schema, converting zod's unrecognized-key error into
 * a message that names the accepted parameters for THIS tool. Silently dropping an unknown filter
 * returns real data answering a different question — a hard error is far safer.
 */
function parseArgs<S extends z.ZodObject<z.ZodRawShape, "strict">>(tool: string, schema: S, args: unknown): z.infer<S> {
  const parsed = schema.safeParse(args ?? {});
  if (parsed.success) return parsed.data as z.infer<S>;
  const accepted = Object.keys(schema.shape);
  const unknown = parsed.error.issues.flatMap((i) => (i.code === "unrecognized_keys" ? i.keys : []));
  if (unknown.length === 0) {
    // #341: zod's issues as one sentence, never its JSON (`fiscal_year: "2025"` names the parameter).
    const what = parsed.error.issues.map((i) => `${i.path.length ? i.path.join(".") : "the arguments"}: ${i.message}`).join("; ");
    throw new Error(`${tool} could not use its arguments (${what}). Check each parameter's type in the tool's input schema and try again.`);
  }
  const hints = unknown.flatMap((key) => {
    const hint = ALIAS_HINTS[key];
    const targets = hint?.targets.filter((t) => accepted.includes(t)) ?? [];
    return targets.length
      ? [`Use \`${targets.join("` or `")}\` instead of \`${key}\` — ${hint.whyByTool?.[tool] ?? hint.why}.`]
      : [];
  });
  throw new Error(
    [
      `${tool} does not accept ${unknown.map((k) => `\`${k}\``).join(", ")}.`,
      accepted.length ? `Accepted parameters: ${accepted.join(", ")}.` : `${tool} takes no parameters.`,
      ...hints,
    ].join(" ")
  );
}

/** Guards shared by the searches; each returns an error message or null. */
function limitError(limit?: number): string | null {
  return limit != null && limit < 1
    ? `limit must be at least 1 (got ${limit}); totals always cover every match, so a small limit is enough to see them.`
    : null;
}
function rangeError(min?: number, max?: number): string | null {
  return min != null && max != null && min > max
    ? `min_amount (${min}) is greater than max_amount (${max}); nothing can match.`
    : null;
}
const MAX_FILTER_LENGTH = 500;
function emptyError(name: string, v?: string): string | null {
  if (v == null) return null;
  if (v.length > MAX_FILTER_LENGTH) return `${name} is ${n(v.length)} characters; the limit is ${MAX_FILTER_LENGTH}.`;
  return fold(v) === "" ? `${name} is empty; omit it, or give a value.` : null;
}

/** #51: council_member_id on the PDF tools is a Legistar person ID, digits only, as on search_disclosure_awards. */
function memberIdError(v?: string | number): string | null {
  if (v == null) return null;
  return /^\d+$/.test(String(v).trim()) ? null : `council_member_id must be a Legistar person ID (digits only); got ${JSON.stringify(v)}. To search by name, use member.`;
}
const memberIdArg = (v?: string | number) => (v == null ? undefined : String(v).trim());

/** An EIN filter is 9 digits, hyphens optional; anything else is refused, never guessed at. */
function einError(v?: string): string | null {
  if (v == null) return null;
  const digits = normEin(v);
  return digits.length === 9 ? null : `ein must be 9 digits (hyphens optional); got ${JSON.stringify(v)}, which has ${digits.length}.`;
}

function budgetLineArg(v: string | undefined): { value?: string; error?: string } {
  if (v == null) return {};
  const norm = normBudgetLine(v);
  return norm
    ? { value: norm }
    : {
        error: `budget_line must be an agency code of one or two letters, then a space or '-', then the line (e.g. 'P D018', 'PW-DN846'); got ${JSON.stringify(v)}. A value without the separator is refused, because where the agency code ends cannot be told.`,
      };
}

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  if (betanyc.handles(name)) return betanyc.call(name, args);
  return withSources(name, await callDataTool(name, args));
});

/**
 * A data answer, ending with its Sources block (src/sources.ts): each source the tool answers
 * from, in about_data's own words (BetaNYC modified or produced it; the official record and its
 * link). An error, which carries no data, is passed on as it is.
 */
function withSources<R extends { content: { type: string; text: string }[]; isError?: boolean }>(name: string, result: R): R {
  if (result.isError || !result.content.length) return result;
  const last = result.content[result.content.length - 1];
  return { ...result, content: [...result.content.slice(0, -1), { ...last, text: `${last.text}\n\n${sourcesBlock(name)}` }] };
}

async function callDataTool(name: string, args: Record<string, unknown> | undefined) {
  try {
    switch (name) {
      case "search_disclosure_awards": {
        const a = parseArgs("search_disclosure_awards", z.object({
            fiscal_year: z.number().int().optional(),
            ein: z.string().optional(),
            legal_name: z.string().optional(),
            council_member: z.string().optional(),
            council_member_id: z.union([z.string(), z.number().int()]).optional(),
            source: z.string().optional(),
            source_exact: z.string().optional(),
            agency: z.string().optional(),
            program_name: z.string().optional(),
            zip: z.string().optional(),
            zip_status: z.enum(ZIP_STATUSES).optional(),
            city: z.string().optional(),
            status: z.enum(DISCLOSURE_STATUSES).optional(),
            mocs_id: z.string().optional(),
            od_mocs_id: z.string().optional(),
            min_amount: z.number().optional(),
            max_amount: z.number().optional(),
            whole_word: z.boolean().optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        // #70: a ZIP is 5 digits. A ZIP+4 or a 4-digit value is refused, never trimmed or padded.
        if (a.zip != null && !/^\d{5}$/.test(a.zip.trim()))
          return errorResult(
            `zip must be exactly 5 digits; got ${JSON.stringify(a.zip)}.` +
              (/^\d{5}\D/.test(a.zip.trim()) ? ` For a ZIP+4, give its first five digits ("${a.zip.trim().slice(0, 5)}").` : "")
          );
        // An EIN is 9 digits; "N/A" or an 8-digit value is refused, never guessed at.
        if (a.ein != null) {
          const digits = normEin(a.ein);
          if (digits.length !== 9)
            return errorResult(
              `ein must be 9 digits (hyphens optional); got ${JSON.stringify(a.ein)}, which has ${digits.length}.` +
                (digits.length === 8 && /^[\d\s-]+$/.test(a.ein.trim()) ? ` If a spreadsheet dropped a leading zero, try "0${digits}".` : "") +
                ` Three EINs the archived workbooks print are not 9 digits (FY2009 "EX130314", "EX123557", "11-31735A"); find those rows by legal_name.`
            );
        }
        if (a.council_member_id != null && !/^\d+$/.test(String(a.council_member_id).trim()))
          return errorResult(
            `council_member_id must be a Legistar person ID (digits only); got ${JSON.stringify(a.council_member_id)}. To search by name, use council_member.`
          );
        // Red team S3: every text filter, not just the exact ones. A blank filter is refused, never
        // read as "no filter" (that returned all 156,544 rows as if it answered the question).
        const guard =
          emptyError("legal_name", a.legal_name) ?? emptyError("council_member", a.council_member) ??
          emptyError("source", a.source) ?? emptyError("agency", a.agency) ??
          emptyError("program_name", a.program_name) ??
          emptyError("city", a.city) ?? emptyError("source_exact", a.source_exact) ?? emptyError("mocs_id", a.mocs_id) ??
          emptyError("od_mocs_id", a.od_mocs_id) ?? limitError(a.limit) ?? rangeError(a.min_amount, a.max_amount);
        if (guard) return errorResult(guard);

        const years = listDisclosureYears();
        const coverage = disclosureCoverage(years);
        const asked = a.fiscal_year != null ? years.find((y) => y.fiscal_year === a.fiscal_year) : undefined;
        if (asked && !asked.loaded)
          return textResult(
            `FY${asked.fiscal_year} is not in the disclosure dataset: ${noteText(asked.note)}\n\n` +
              `The workbook is kept in the source repo (${asked.source_path}, Internet Archive capture ${asked.wayback_timestamp}, sha256 ${asked.sha256.slice(0, 12)}) but its rows are not served.\n\n${coverage}\n\n${DISCLOSURE_FOOTER}`
          );
        const loadedYears = years.filter((y) => y.loaded).map((y) => y.fiscal_year);
        const odYears = loadedYears.filter((y) => !yearsWithoutField("od_mocs_id").includes(y));
        const mocsYears = loadedYears.filter((y) => !yearsWithoutField("mocs_id").includes(y));
        const fields = fieldYearCheck(
          [
            { arg: "mocs_id", column: "mocs_id", given: a.mocs_id != null, what: "workbook MOCS ID",
              hint: (fy) => (odYears.includes(fy) ? `For FY${fy}, NYC Open Data's MOCS ID for the same designation is searchable as od_mocs_id.` : "") },
            { arg: "od_mocs_id", column: "od_mocs_id", given: a.od_mocs_id != null, what: "NYC Open Data MOCS ID",
              hint: (fy) => (mocsYears.includes(fy) ? `For FY${fy}, the workbook's own MOCS ID is searchable as mocs_id.` : "") },
          ],
          a.fiscal_year,
          loadedYears
        );
        if (fields.answer) return textResult(`${fields.answer}\n\n${coverage}\n\n${DISCLOSURE_FOOTER}`);
        const memberId = a.council_member_id == null ? undefined : String(a.council_member_id).trim();
        // An ID no row carries is said plainly: a typo or a district number must not read as a
        // Council Member with no designations.
        if (memberId != null && !disclosureMemberIdKnown(memberId))
          return textResult(
            `council_member_id ${memberId} is not the Legistar person ID of any Council Member in the disclosure (${yearSpan(loadedYears)}), so this lookup could not be done: it is not a finding that a member had no designations. ` +
              `Check the ID (a council district number is not a person ID), or search by name with council_member.\n\n${coverage}\n\n${DISCLOSURE_FOOTER}`
          );
        const res = searchDisclosure({
          ...a,
          council_member_id: memberId,
        });
        if (res.matched === 0) {
          const loaded = years.filter((y) => y.loaded).map((y) => y.fiscal_year);
          const snap = res.snapshots
            .filter((s) => s.loaded)
            .map((s) => ` FY${s.fiscal_year} is from ${s.file}, sheet "${s.sheet}", retrieved ${s.retrieved}.`)
            .join("");
          return textResult(withWordNote(
            `No matching designations in the Council's expense funding disclosure (covers ${yearSpan(loaded)}).${snap}${fields.notes}\n\n${coverage}\n\n${DISCLOSURE_CAVEAT}\n\n${DISCLOSURE_FOOTER}`,
            res.word_filters, a.whole_word
          ));
        }
        return textResult(withWordNote(`${disclosureText(res, coverage)}${fields.notes}\n\n${DISCLOSURE_FOOTER}`, res.word_filters, a.whole_word));
      }

      case "search_council_capital": {
        const a = parseArgs("search_council_capital", z.object({
            fiscal_year: z.number().int().optional(),
            amount_fy: z.number().int().optional(),
            budget_line: z.string().optional(),
            project_id: z.string().optional(),
            sponsor: z.string().optional(),
            sponsor_exact: z.string().optional(),
            borough: z.string().optional(),
            council_district: z.number().int().optional(),
            title: z.string().optional(),
            description: z.string().optional(),
            min_amount: z.number().optional(),
            max_amount: z.number().optional(),
            whole_word: z.boolean().optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        const line = budgetLineArg(a.budget_line);
        if (line.error) return errorResult(line.error);
        if (a.council_district != null && (a.council_district < 0 || a.council_district > 99))
          return errorResult(`council_district must be 0–99 (a district, 0 Speaker, 88–99 caucus/delegation codes); got ${a.council_district}.`);
        if (a.borough != null && !/^[A-Za-z]$/.test(a.borough.trim()))
          return errorResult(`borough must be one printed code letter (K, M, Q, R, X, C, or the unconfirmed A, k, x); got ${JSON.stringify(a.borough)}.`);
        const guard =
          emptyError("sponsor", a.sponsor) ?? emptyError("title", a.title) ?? emptyError("description", a.description) ??
          emptyError("project_id", a.project_id) ?? emptyError("sponsor_exact", a.sponsor_exact) ??
          limitError(a.limit) ?? rangeError(a.min_amount, a.max_amount);
        if (guard) return errorResult(guard);

        const sources = listCapitalSources();
        const years = sources.map((s) => s.report_year);
        if (a.fiscal_year != null && !years.includes(a.fiscal_year)) {
          const why = `FY${a.fiscal_year} is outside the dataset.`;
          return textResult(`${why} The Council capital list covers ${yearSpan(years)}.\n\n${CAPITAL_CAVEAT}\n\n${CAPITAL_FOOTER}`);
        }
        const fields = fieldYearCheck(
          [
            { arg: "budget_line", column: "budget_line_norm", given: line.value != null, what: "budget lines", hint: () => "Search that year by title, description, sponsor or borough instead." },
            { arg: "project_id", column: "project_id_norm", given: a.project_id != null, what: "project IDs", hint: () => "Search that year by title, description, sponsor or borough instead." },
          ],
          a.fiscal_year,
          years
        );
        if (fields.answer) return textResult(`${fields.answer}\n\n${CAPITAL_CAVEAT}\n\n${CAPITAL_FOOTER}`);
        // The same for a district in a year with no usable one: FY2018's book prints none, and Open
        // Data collapsed the FY2019–FY2025 lists (bench loop 2). An all-years search says it below.
        const noDistrict = yearsWithoutField("district_tokens");
        if (a.council_district != null && a.fiscal_year != null && noDistrict.includes(a.fiscal_year)) {
          const why = sources.find((s) => s.report_year === a.fiscal_year)?.source_kind === "pdf_capital_sd"
            ? "the book that year's rows come from prints no council district"
            : "NYC Open Data (t474-a92g) stored each district list as one number, so no value there can be trusted";
          return textResult(
            `council_district cannot be searched in FY${a.fiscal_year}: ${why}. This is not a "none found". It is searchable in ${yearSpan(years.filter((y) => !noDistrict.includes(y)))}. For FY${a.fiscal_year}, search by sponsor, title, description or borough instead.\n\n${CAPITAL_CAVEAT}\n\n${CAPITAL_FOOTER}`
          );
        }
        const res = searchCapital({
          ...a,
          budget_line: line.value,
          project_id: a.project_id == null ? undefined : normProjectId(a.project_id),
          borough: a.borough?.trim(),
        });
        if (res.matched === 0) {
          const src = res.sources.map((s) => `\n${capitalSourceLine(s)}`).join("");
          return textResult(withWordNote(
            `No matching rows in the Council's capital designations (covers ${yearSpan(years)}; FY2018 is PDF-derived).` +
              (src ? `\nSearched:${src}` : "") +
              (a.council_district != null
                ? `\nNote: council_district never matches rows from ${yearSpan(noDistrict)}, which carry no usable district, so this answer does not cover those years.`
                : "") +
              fields.notes +
              `\n\n${CAPITAL_CAVEAT}\n\n${CAPITAL_FOOTER}`,
            res.word_filters, a.whole_word
          ));
        }
        return textResult(withWordNote(`${capitalText(res, a.council_district != null)}${fields.notes}\n\n${CAPITAL_FOOTER}`, res.word_filters, a.whole_word));
      }

      case "compare_capital_to_omb": {
        const a = parseArgs("compare_capital_to_omb", z.object({
            report_year: z.number().int().optional(),
            budget_line: z.string().optional(),
            verdict: z.enum(OMB_VERDICTS).optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        const line = budgetLineArg(a.budget_line);
        if (line.error) return errorResult(line.error);
        const guard = limitError(a.limit);
        if (guard) return errorResult(guard);
        const years = listOmbComparisonYears();
        if (a.report_year != null && !years.includes(a.report_year))
          return textResult(
            `FY${a.report_year} is not in the comparison, which covers ${yearSpan(years)}.\n\n${OMB_CAVEAT}\n\n${ombFooter()}`
          );
        const res = compareCapitalToOmb({ ...a, budget_line: line.value });
        if (res.matched === 0)
          return textResult(
            `No budget lines matched (the comparison covers ${yearSpan(years)}).` +
              (res.not_compared.length ? `\n\n${notComparedText(res)}` : "") +
              `\n\n${OMB_CAVEAT}\n\n${ombFooter()}`
          );
        return textResult(`${ombText(res)}\n\n${ombFooter()}`);
      }

      case "search_capital_plan": {
        const a = parseArgs("search_capital_plan", z.object({
            budget_line: z.string().optional(),
            project_id: z.string().optional(),
            release: z.string().optional(),
            funding: z.enum(PLAN_FUNDING).optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        if (a.budget_line == null && a.project_id == null) return errorResult("give a budget_line or project_id.");
        // A filter that cannot apply is refused, never dropped: project mode reads one CPDB version
        // by project, so a plan release, OMB's funding split, or a second key would be ignored.
        if (a.project_id != null) {
          const unused = (["budget_line", "release", "funding"] as const).filter((k) => a[k] != null);
          if (unused.length)
            return errorResult(
              `${unused.join(" and ")} cannot be used with project_id: a project_id answer is one CPDB version's totals and commitments for the project, on every line, City and Non-City apart, and has no plan release or OMB funding filter. ` +
                `For OMB's plan by release or funding, call with budget_line (and no project_id).`
            );
        }
        const line = budgetLineArg(a.budget_line);
        if (line.error) return errorResult(line.error);
        const guard = limitError(a.limit);
        if (guard) return errorResult(guard);
        let release: string | undefined;
        if (a.release != null) {
          const all = allPlanReleases();
          release = /^\d{4}-\d{2}-\d{2}$/.test(a.release) ? a.release.replace(/-/g, "") : "";
          if (!all.includes(release))
            return errorResult(`release must be one of OMB's ${all.length} plan releases, as YYYY-MM-DD: ${all.map((d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`).join(", ")}; got ${JSON.stringify(a.release)}.`);
        }
        const text = searchCapitalPlanText({ ...a, budget_line: line.value, release, limit: Math.min(a.limit ?? 25, 500) });
        return textResult(`${text} Served by @betanyc/nyc-budget-mcp v${PACKAGE_VERSION}.`);
      }

      case "search_schedule_c_awards": {
        const a = parseArgs("search_schedule_c_awards", z.object({
            fiscal_year: z.number().int().optional(),
            organization: z.string().optional(),
            ein: z.string().optional(),
            member: z.string().optional(),
            council_member_id: z.union([z.string(), z.number().int()]).optional(),
            category: z.string().optional(),
            initiative: z.string().optional(),
            agency: z.string().optional(),
            purpose: z.string().optional(),
            disclosure_status: z.enum(SC_DISCLOSURE_STATUSES).optional(),
            min_amount: z.number().optional(),
            max_amount: z.number().optional(),
            whole_word: z.boolean().optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        const guard =
          einError(a.ein) ?? emptyError("organization", a.organization) ?? emptyError("member", a.member) ?? memberIdError(a.council_member_id) ??
          emptyError("category", a.category) ?? emptyError("initiative", a.initiative) ?? emptyError("agency", a.agency) ??
          emptyError("purpose", a.purpose) ?? limitError(a.limit) ?? rangeError(a.min_amount, a.max_amount);
        if (guard) return errorResult(guard);
        const got = pdfTablesOrAnswer(name);
        if ("answer" in got) return got.answer;
        const t = got.tables;
        const yg = pdfYearGuard(t, "schedule_c", a.fiscal_year);
        if (yg.text) return textResult(yg.text);
        const members = memberCrosswalk();
        const res = searchScheduleC(t.db, linkCommit(t), { ...a, council_member_id: memberIdArg(a.council_member_id) }, members);
        if (res.matched === 0)
          return textResult(withWordNote(`No matching award rows in Schedule C (checked years ${yearSpan(yg.years)}).${memberIdLines(res.member_id, members, "schedule_c").join("\n")}${res.subaward_matches.rows ? ` ${n(res.subaward_matches.rows)} sub-award row(s) printed under another award match the organization; they are not awards (search that award's organization to see them).` : ""}\n\n${PDF_CAVEAT}\n\n${pdfFooter(t, "schedule_c")}`, res.word_filters, a.whole_word));
        return textResult(withWordNote(`${scheduleCText(res, members)}\n\n${pdfFooter(t, "schedule_c")}`, res.word_filters, a.whole_word));
      }

      case "search_transparency_changes": {
        const a = parseArgs("search_transparency_changes", z.object({
            fiscal_year: z.number().int().optional(),
            budget_fiscal_year: z.number().int().optional(),
            organization: z.string().optional(),
            ein: z.string().optional(),
            member: z.string().optional(),
            council_member_id: z.union([z.string(), z.number().int()]).optional(),
            resolution_number: z.string().optional(),
            resolution_date: z.string().optional(),
            date_from: z.string().optional(),
            date_to: z.string().optional(),
            action: z.enum(TR_ACTIONS).optional(),
            whole_word: z.boolean().optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        for (const [k, v] of [["resolution_date", a.resolution_date], ["date_from", a.date_from], ["date_to", a.date_to]] as const)
          if (v != null && !/^\d{4}-\d{2}-\d{2}$/.test(v.trim()))
            return errorResult(`${k} must be a date as YYYY-MM-DD (e.g. 2025-08-14); got ${JSON.stringify(v)}.`);
        if (a.date_from != null && a.date_to != null && a.date_from.trim() > a.date_to.trim())
          return errorResult(`date_from (${a.date_from}) is after date_to (${a.date_to}); nothing can match.`);
        const guard =
          einError(a.ein) ?? emptyError("organization", a.organization) ?? emptyError("member", a.member) ?? memberIdError(a.council_member_id) ??
          emptyError("resolution_number", a.resolution_number) ?? limitError(a.limit);
        if (guard) return errorResult(guard);
        const got = pdfTablesOrAnswer(name);
        if ("answer" in got) return got.answer;
        const t = got.tables;
        const yg = pdfYearGuard(t, "transparency", a.fiscal_year);
        if (yg.text) return textResult(yg.text);
        const members = memberCrosswalk();
        const res = searchTransparency(t.db, linkCommit(t), { ...a, council_member_id: memberIdArg(a.council_member_id), resolution_date: a.resolution_date?.trim(), date_from: a.date_from?.trim(), date_to: a.date_to?.trim() }, members);
        if (res.matched === 0) return textResult(withWordNote(`No matching rows in the transparency resolutions (checked years ${yearSpan(yg.years)}).${memberIdLines(res.member_id, members, "transparency").join("\n")}\n\n${PDF_CAVEAT}\n\n${pdfFooter(t, "transparency")}`, res.word_filters, a.whole_word));
        return textResult(withWordNote(`${transparencyText(res, members)}\n\n${pdfFooter(t, "transparency")}`, res.word_filters, a.whole_word));
      }

      case "search_capital_book": {
        const a = parseArgs("search_capital_book", z.object({
            fiscal_year: z.number().int().optional(),
            project_id: z.string().optional(),
            budget_line: z.string().optional(),
            sponsor: z.string().optional(),
            borough: z.string().optional(),
            agency: z.string().optional(),
            title: z.string().optional(),
            part: z.enum(["I", "II"]).optional(),
            min_amount: z.number().optional(),
            max_amount: z.number().optional(),
            whole_word: z.boolean().optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        const line = budgetLineArg(a.budget_line);
        if (line.error) return errorResult(line.error);
        if (a.borough != null && !/^[A-Za-z]$/.test(a.borough.trim()))
          return errorResult(`borough must be one code letter as printed (K, M, Q, R, X, or A or C, which are not boroughs; #227); got ${JSON.stringify(a.borough)}.`);
        const guard =
          emptyError("project_id", a.project_id) ?? emptyError("sponsor", a.sponsor) ?? emptyError("agency", a.agency) ??
          emptyError("title", a.title) ?? limitError(a.limit) ?? rangeError(a.min_amount, a.max_amount);
        if (guard) return errorResult(guard);
        const got = pdfTablesOrAnswer(name);
        if ("answer" in got) return got.answer;
        const t = got.tables;
        const yg = pdfYearGuard(t, "capital_sd", a.fiscal_year);
        if (yg.text) return textResult(yg.text);
        const res = searchCapitalBook(t.db, linkCommit(t), { ...a, budget_line: line.value, borough: a.borough?.trim() });
        if (res.matched === 0) return textResult(withWordNote(`No matching project rows in the capital book (checked years ${yearSpan(yg.years)}).\n\n${PDF_CAVEAT}\n\n${pdfFooter(t, "capital_sd")}`, res.word_filters, a.whole_word));
        return textResult(withWordNote(`${capitalBookText(res, councilQuestions(t.db))}\n\n${pdfFooter(t, "capital_sd")}`, res.word_filters, a.whole_word));
      }

      case "search_terms_conditions": {
        const a = parseArgs("search_terms_conditions", z.object({
            fiscal_year: z.number().int().optional(),
            agency: z.string().optional(),
            unit: z.string().optional(),
            text: z.string().optional(),
            whole_word: z.boolean().optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        const guard = emptyError("agency", a.agency) ?? emptyError("unit", a.unit) ?? emptyError("text", a.text) ?? limitError(a.limit);
        if (guard) return errorResult(guard);
        const got = pdfTablesOrAnswer(name);
        if ("answer" in got) return got.answer;
        const t = got.tables;
        const yg = pdfYearGuard(t, "terms", a.fiscal_year);
        if (yg.text) return textResult(yg.text);
        const res = searchTerms(t.db, linkCommit(t), a);
        if (res.matched === 0) return textResult(withWordNote(`No matching items in Terms and Conditions (checked years ${yearSpan(yg.years)}).\n\n${PDF_CAVEAT}\n\n${pdfFooter(t, "terms")}`, res.word_filters, a.whole_word));
        return textResult(withWordNote(`${termsText(res)}\n\n${pdfFooter(t, "terms")}`, res.word_filters, a.whole_word));
      }

      case "search_agency_budget": {
        const a = parseArgs("search_agency_budget", z.object({
            agency: z.string().optional(),
            unit: z.string().optional(),
            fiscal_year: z.number().int().optional(),
            limit: z.number().int().optional(),
          }).strict(), args);
        return textResult(searchAgencyBudgetText(a));
      }

      case "compare_adopted_modified": {
        const a = parseArgs("compare_adopted_modified", z.object({
            agency: z.string().optional(),
            unit: z.string().optional(),
            fiscal_year: z.number().int(),
          }).strict(), args);
        return textResult(compareAdoptedModifiedText(a));
      }

      case "list_available_fiscal_years": {
        parseArgs("list_available_fiscal_years", z.object({}).strict(), args);
        const disc = new Map(listDisclosureYears().map((y) => [y.fiscal_year, y]));
        const cap = new Map(listCapitalSources().map((s) => [s.report_year, s]));
        const omb = new Set(listOmbComparisonYears());
        const all = [...new Set([...disc.keys(), ...cap.keys()])].sort((x, y) => x - y);
        const lines = all.map((fy) => {
          const d = disc.get(fy);
          const c = cap.get(fy);
          const dTxt = !d
            ? "disclosure: none"
            : !d.loaded
              ? "disclosure: NOT LOADED (see below)"
              : `disclosure: ${n(d.award_rows)} rows, ${d.source_kind === "internet_archive" ? `Internet Archive capture ${d.wayback_timestamp}` : "Council RnD"}, retrieved ${d.retrieved}${d.early_snapshot ? ", EARLY SNAPSHOT" : ""}`;
          const cTxt = c
            ? c.source_kind === "pdf_capital_sd"
              ? `capital: ${n(c.rows)} rows, PDF-DERIVED from the checked §254 book (review closed; no Council workbook or Open Data year exists)`
              : `capital: ${n(c.rows)} rows, ${c.source_kind === "open_data_t474" ? "NYC Open Data t474-a92g" : "Council workbook"}, retrieved ${c.retrieved}`
            : "capital: none";
          return `  FY${fy} · ${dTxt} · ${cTxt}${omb.has(fy) ? " · in the OMB comparison" : ""}`;
        });
        const excluded = [...disc.values()].filter((y) => !y.loaded);
        const early = [...disc.values()].filter((y) => y.loaded && y.early_snapshot);
        const text = [
          `NYC Budget MCP v${PACKAGE_VERSION} — what each fiscal year holds (structured sources only):`,
          "",
          ...lines,
          "",
          "Gaps and flags:",
          ...excluded.map((y) => `• FY${y.fiscal_year} disclosure is not loaded: ${noteText(y.note)}`),
          ...early.map((y) => `• FY${y.fiscal_year} disclosure is an early snapshot: ${noteText(y.note)}`),
          "• FY2018 capital is PDF-derived: no Council workbook was found and NYC Open Data t474-a92g starts at FY2019, so it is Part I of the checked capital supporting-detail book (§254), whose review is closed (#202). It prints no council district.",
          `• ${capitalFillsNote()}`,
          "• Nothing before FY2009 (disclosure) or FY2015 (capital). The OMB comparison covers " + yearSpan([...omb].sort((x, y) => x - y)) + ".",
          "• Retired in 2.0.0 and never served: the old PDF parser's output (Schedule C and its appendices, Terms & Conditions, §254 capital, transparency resolutions, and the Legistar crosswalk of those documents). They remain in the source repo for history. The checked tables below replace them, year by year.",
          "",
          ...pdfYearsSection(),
          "",
          ...agencyYearsSection(),
          "",
          ...capitalPlanYearsSection(),
          "",
          `Source repo: ${REPO_URL}. Served by @betanyc/nyc-budget-mcp v${PACKAGE_VERSION}.`,
        ].join("\n");
        return textResult(text);
      }

      default: {
        const moved = REMOVED_TOOLS[name];
        if (moved) return errorResult(`${name} was removed in @betanyc/nyc-budget-mcp 2.0.0. ${moved}`);
        return errorResult(`Unknown tool: ${name}`);
      }
    }
  } catch (err) {
    // One plain line, no local path (the index's own path is under the person's home folder).
    return errorResult(answerError(err, 1_000));
  }
}

export async function main(): Promise<void> {
  maybeAutoDownload();
  // Short notes from BetaNYC (mcp-server#158): read in the background, never part of the data. BETANYC_NOTICES
  // turns them down or off; off makes no request. The words about it go to stderr: stdout is the protocol's.
  const transport = connectNotices(new StdioServerTransport(), { serverName: "nyc-budget-mcp", version: PACKAGE_VERSION, npmPackage: "@betanyc/nyc-budget-mcp", repoUrl: REPO_URL });
  await server.connect(transport);
}
