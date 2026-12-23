/**
 * A lookup that cannot be done must say so, never read as "none found", and figures from
 * different years are never added together (the 2026-12-23 test-bench findings).
 *
 * Expected values come from data/capital/council_capital_awards.csv and the index's own tables,
 * read here with code that shares nothing with the server. Each test says what result would make
 * it FAIL.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parse } from "csv-parse/sync";
import Database from "better-sqlite3";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import * as budgetServer from "../dist/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
const DB_PATH = join(HERE, "..", "data", "budget.db");
const COUNCIL = parse(readFileSync(join(REPO, "data/capital/council_capital_awards.csv"), "utf8"), { columns: true, skip_empty_lines: true, bom: true });
const money = (v) => `${v < 0 ? "-" : ""}$${Math.abs(Math.round(v)).toLocaleString("en-US")}`;
const key = (s) => s.replace(/[\s-]/g, "").toUpperCase();

let client;
before(async () => {
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await budgetServer.server.connect(st);
  client = new Client({ name: "cannot-search-test", version: "0" }, { capabilities: {} });
  await client.connect(ct);
});
after(async () => {
  await client.close();
});
const call = (name, args) => client.callTool({ name, arguments: args });
const text = (r) => r.content.map((c) => c.text).join("\n");

test("search_capital_plan: the Council's own-year and out-year amounts are totaled apart", async () => {
  // FAILS if a report year's out-year amounts are added into its own year's total (HO D003, FY2027:
  // own year $50,878,000 plus a FY2028 out-year $15,000,000 was shown as $65,878,000).
  const mine = COUNCIL.filter((r) => key(r.budget_line_norm) === "HOD003" && r.report_year === "2027");
  const own = mine.filter((r) => r.amount_fy === "2027" && r.amount !== "");
  const out = mine.filter((r) => r.amount_fy !== "2027" && r.amount !== "");
  assert.ok(own.length && out.length, "fixture: HO D003 FY2027 has own-year and out-year rows");
  const sum = (rs) => rs.reduce((s, r) => s + Number(r.amount), 0);
  const t = text(await call("search_capital_plan", { budget_line: "HO D003" }));
  const sec = t.slice(t.indexOf("3. The Council's capital list"));
  const fy27 = sec.slice(sec.indexOf("FY2027 "), sec.indexOf("\n"));
  assert.ok(fy27.includes(`${own.length} for FY2027 itself, ${money(sum(own))}`), fy27);
  assert.ok(fy27.includes(`${out.length} for FY2028, ${money(sum(out))}`), fy27);
  assert.ok(!t.includes(money(sum(own) + sum(out))), "the own-year and out-year amounts must not be added");
});

test("search_capital_plan: release, funding and budget_line are refused with project_id, never ignored", async () => {
  // FAILS if a project_id answer silently drops a release, funding or budget_line filter.
  for (const extra of [{ release: "2026-05-12" }, { funding: "NON CITY" }, { budget_line: "P D018" }]) {
    const r = await call("search_capital_plan", { project_id: "846P-3PL14A6", ...extra });
    assert.equal(r.isError, true, JSON.stringify(extra));
    assert.match(text(r), new RegExp(`${Object.keys(extra)[0]} cannot be used with project_id`));
  }
  // A project_id alone still answers.
  assert.notEqual((await call("search_capital_plan", { project_id: "846P-3PL14A6" })).isError, true);
});

test("search_council_capital: a year that prints no budget lines or project IDs says the field does not exist", async () => {
  // FAILS if FY2016 budget_line or FY2015 project_id comes back as "No matching rows".
  for (const [args, re] of [
    [{ fiscal_year: 2016, budget_line: "P D018" }, /budget_line cannot be searched in FY2016: no FY2016 row prints budget lines/],
    [{ fiscal_year: 2015, project_id: "CC0939" }, /project_id cannot be searched in FY2015: no FY2015 row prints project IDs/],
  ]) {
    const t = text(await call("search_council_capital", { ...args, limit: 1 }));
    assert.match(t, re, JSON.stringify(args));
    assert.doesNotMatch(t, /No matching rows/);
  }
  // All years: the answer says which year it could not cover.
  const all = text(await call("search_council_capital", { budget_line: "P D018", limit: 1 }));
  assert.match(all, /budget_line cannot match FY2016, which print no budget lines/);
  // A year that prints the field answers as before.
  const t17 = text(await call("search_council_capital", { fiscal_year: 2017, budget_line: "P D018", limit: 1 }));
  assert.doesNotMatch(t17, /cannot/);
});

test("search_disclosure_awards: mocs_id and od_mocs_id on a year that prints none say so and point to the other", async () => {
  // FAILS if a MOCS ID lookup in a year without that field reads as "No matching designations".
  const db = new Database(DB_PATH, { readonly: true });
  const od21 = db.prepare("SELECT od_mocs_id FROM disclosure WHERE fiscal_year = 2021 AND od_mocs_id <> '' LIMIT 1").get().od_mocs_id;
  const m26 = db.prepare("SELECT mocs_id FROM disclosure WHERE fiscal_year = 2026 AND mocs_id <> '' LIMIT 1").get().mocs_id;
  db.close();
  for (const [args, re] of [
    [{ fiscal_year: 2026, od_mocs_id: m26 }, /od_mocs_id cannot be searched in FY2026[^]*searchable as mocs_id/],
    [{ fiscal_year: 2021, mocs_id: od21 }, /mocs_id cannot be searched in FY2021[^]*searchable as od_mocs_id/],
    [{ fiscal_year: 2022, mocs_id: "FY22 07977" }, /mocs_id cannot be searched in FY2022/],
  ]) {
    const t = text(await call("search_disclosure_awards", { ...args, limit: 1 }));
    assert.match(t, re, JSON.stringify(args));
    assert.doesNotMatch(t, /No matching designations/);
  }
  // A year that prints it answers as before.
  const ok = text(await call("search_disclosure_awards", { fiscal_year: 2026, mocs_id: m26, limit: 1 }));
  assert.match(ok, /matching/i);
  assert.doesNotMatch(ok, /cannot be searched/);
  // No year: a miss says which years the field cannot cover.
  const miss = text(await call("search_disclosure_awards", { mocs_id: "FY21 99999", limit: 1 }));
  assert.match(miss, /mocs_id cannot match FY2009, FY2011–FY2023/);
});

test("an unknown council_member_id is said, never read as a member with no awards", async () => {
  // FAILS if a person ID no row carries answers "No matching designations" (or "no rows").
  const t = text(await call("search_disclosure_awards", { council_member_id: "999999", limit: 1 }));
  assert.match(t, /council_member_id 999999 is not the Legistar person ID of any Council Member/);
  assert.doesNotMatch(t, /No matching designations/);
  // A known ID still answers.
  const known = text(await call("search_disclosure_awards", { council_member_id: "7567", limit: 1 }));
  assert.doesNotMatch(known, /is not the Legistar person ID/);
});

test("compare_adopted_modified: a unit with no agency that spans agencies is refused, not summed", async () => {
  // FAILS if unit 001 with no agency adds the 001 units of many agencies into one figure.
  const r = await call("compare_adopted_modified", { fiscal_year: 2026, unit: "001" });
  assert.equal(r.isError, true);
  assert.match(text(r), /matches units in \d+ different agencies/);
  assert.match(text(r), /Give agency as well/);
  // With an agency it answers as before.
  const ok = await call("compare_adopted_modified", { fiscal_year: 2025, agency: "056", unit: "001" });
  assert.notEqual(ok.isError, true);
  assert.match(text(ok), /Adopted:/);
});

test("compare_adopted_modified: an agency word that names several is refused with a unit, not summed", async () => {
  // FAILS if five borough presidents' 001 units are added into one headline.
  const r = await call("compare_adopted_modified", { fiscal_year: 2025, agency: "borough president", unit: "001" });
  assert.equal(r.isError, true);
  assert.match(text(r), /matches units in 5 different agencies/);
  assert.match(text(r), /Give one agency, by number/);
  // Without a unit, several whole agencies are still compared together, each named.
  assert.notEqual((await call("compare_adopted_modified", { fiscal_year: 2025, agency: "borough president" })).isError, true);
});

test("a unit matched by its name in another year is said, not passed off as this year's", async () => {
  // FAILS if NYPD's OPERATIONS answers for "services" with no reason.
  for (const tool of ["compare_adopted_modified", "search_agency_budget"]) {
    const t = text(await call(tool, { fiscal_year: 2025, agency: "056", unit: "services" }));
    assert.match(t, /056\/001 OPERATIONS \(named SPECIAL OPERATIONS & SUPPORT SERVICES in FY2027\)/, tool);
    assert.doesNotMatch(text(await call(tool, { fiscal_year: 2025, agency: "056", unit: "operations" })), /another year/, tool);
    // FAILS if a name holding some of the words is said to hold none of them (#358, loop 3).
    const some = text(await call(tool, { fiscal_year: 2025, agency: "056", unit: "special operations" }));
    assert.doesNotMatch(some, /no word of/, tool);
    assert.match(some, /the FY2025 name of 1 unit counted here does not contain every word of "special operations"/, tool);
  }
});

test("search_agency_budget with a unit: limit covers agency lines, and figures are said to be partial", async () => {
  // FAILS if 130 agency lines print at limit 5, or an agency's 001 figure reads as its whole budget.
  const t = text(await call("search_agency_budget", { fiscal_year: 2026, unit: "001", limit: 5 }));
  assert.equal((t.match(/^\d{3} .*: adopted /gm) ?? []).length, 5);
  assert.match(t, /125 more units and 125 more agencies not listed \(limit 5\)/);
  assert.match(t, /not its whole budget/);
});
