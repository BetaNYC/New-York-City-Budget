// The name list between Council award recipients and Checkbook NYC payees (#364). It is a list other tools
// answer from, so: no unchecked guess in it, no silent clash, and nothing lost between the three files.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const DIR = new URL("../../data/payee-names/", import.meta.url);
/** A small CSV reader: quoted fields, no line breaks inside them. */
function rows(name) {
  const [head, ...lines] = readFileSync(new URL(name, DIR), "utf8").trimEnd().split(/\r?\n/);
  const cells = (l) => [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]));
  const keys = cells(head);
  return lines.map((l) => {
    const c = cells(l);
    assert.equal(c.length, keys.length, l);
    return Object.fromEntries(keys.map((k, i) => [k, c[i]]));
  });
}
const list = rows("payee_names.csv");
const suggestions = rows("suggestions.csv");
const unmatched = rows("unmatched.csv");

test("every pair has an EIN, both names, a date and how it was matched", () => {
  assert.ok(list.length > 4_000);
  const checked = existsSync(new URL("checked_by_a_person.csv", DIR)) ? new Set(rows("checked_by_a_person.csv").map((r) => `${r.ein}|${r.payee_name}`)) : new Set();
  for (const r of list) {
    assert.match(r.ein, /^\d{9}$/);
    assert.ok(r.council_name && r.payee_name, JSON.stringify(r));
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(["same cleaned name", "same cleaned name, cut at 60 letters", "checked by a person"].includes(r.matched_how), r.matched_how);
    if (r.matched_how.includes("cut at 60")) assert.ok([59, 60].includes(r.payee_name.length), r.payee_name);
    if (r.matched_how === "checked by a person") assert.ok(checked.has(`${r.ein}|${r.payee_name}`), `${r.payee_name}: no person's check is on file`);
  }
  assert.equal(new Set(list.map((r) => `${r.ein}|${r.payee_name}`)).size, list.length, "a pair is there once");
});

test("a payee name that fits two EINs says so", () => {
  const eins = Map.groupBy(list, (r) => r.payee_name);
  for (const [name, rs] of eins) {
    for (const r of rs) for (const other of rs) if (other !== r) assert.ok(r.note.includes(other.ein), `${name}: ${r.ein} does not name ${other.ein}`);
    if (rs.length === 1) assert.equal(rs[0].note, "", name);
  }
});

test("a suggestion is never in the list, and every one is still counted as unmatched", () => {
  const done = new Set(list.map((r) => r.ein));
  const open = new Set(unmatched.map((r) => r.ein));
  for (const s of suggestions) assert.ok(!done.has(s.ein) && open.has(s.ein), s.ein);
  for (const u of unmatched) assert.ok(!done.has(u.ein) && u.reason, u.ein);
});
