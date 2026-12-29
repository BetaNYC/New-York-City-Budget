#!/usr/bin/env python3
"""Tie Council award recipients (EIN) to the payee names Checkbook NYC uses (#364).

Checkbook NYC's files have no EIN, so the only link is the name. This writes, in data/payee-names/:

  payee_names.csv   the list. A recipient and a payee whose names are the same once cleaned (clean() below),
                    or the same up to where Checkbook NYC cuts it, at 60
                    letters. Also the pairs a person has checked (checked_by_a_person.csv, kept by hand).
  suggestions.csv   names that look alike, for a person to check. Not in the list, not used in answers.
  unmatched.csv     every FY2024-FY2026 recipient with no payee in the list, with dollars and the reason.

  --awards-out F    also write a compact award file (one row per award) for a tool that shows both.

The same name is not proof that two records are the same organization. City data is not changed.
Needs duckdb: uv run --no-project --with duckdb==2.0.1 python code/build_payee_names.py \
    --spending spending-*.parquet --contracts contracts-*.parquet --copy-date 2026-12-26
The two files are BetaNYC's copies of Checkbook NYC: https://github.com/BetaNYC/nyc-checkbook-mcp/releases
"""
import argparse
import collections
import csv
import difflib
import glob
import gzip
import math
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "payee-names")
CITY_EIN = "136400434"  # the City itself: schools, agencies and boards. Not an outside group.
CUT_AT = 60
YEARS = ("2024", "2025", "2026")  # what the coverage figures are about

SAME_WORD = {
    "CO": "COMPANY",
    "ASSN": "ASSOCIATION", "ASSOC": "ASSOCIATION", "CTR": "CENTER", "CNTR": "CENTER", "CTRS": "CENTERS",
    "CENTRE": "CENTER", "THEATRE": "THEATER", "SVCS": "SERVICES", "SVC": "SERVICE", "DEPT": "DEPARTMENT",
    "FDN": "FOUNDATION", "HSG": "HOUSING", "INTL": "INTERNATIONAL", "NATL": "NATIONAL", "UNIV": "UNIVERSITY",
    "CORP": "CORPORATION", "ORG": "ORGANIZATION", "NYC": "NEWYORKCITY", "NY": "NEWYORK",
}
ENDINGS = {"INC", "INCORPORATED", "CORPORATION", "LLC", "LTD", "LIMITED", "LP", "LLP", "PC", "PLLC", "THE"}


def clean(name):
    """The one cleaning rule. Two names are "the same" when this gives the same text.

    Case, punctuation, spaces, a leading or trailing THE, a company ending (INC, CORP, LLC) and a short
    capital-letter tag in parentheses, such as (CWE) or (SAGE), do not count. & is AND. The few short forms
    in SAME_WORD are spelled out. Nothing else is dropped: a branch, a program or "d/b/a" stays, because
    those can be another organization. "Company" stays too: Kind Company LLC is not KIND, Inc.
    """
    n = re.sub(r"\(\s*[A-Z0-9&. ]{2,9}\s*\)", " ", name).upper()
    n = re.sub(r"['’`.]", "", n.replace("&", " AND "))
    words = [SAME_WORD.get(w, w) for w in re.sub(r"[^A-Z0-9]+", " ", n).split()]
    while words and words[-1] in ENDINGS:
        words.pop()
    if words and words[0] == "THE":
        words = words[1:]
    return "".join(words)


def awards():
    for path in sorted(glob.glob(os.path.join(ROOT, "data", "fy*", "expense_disclosure", "*_expense_awards.csv"))):
        with open(path, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                yield os.path.relpath(path, ROOT), r


def write(name, header, rows):
    with open(os.path.join(OUT, name), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header)
        w.writerows(rows)


def words_of(name):
    return {w for w in re.sub(r"[^A-Z0-9]+", " ", name.upper()).split() if w not in ENDINGS and len(w) > 1}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--spending", required=True)
    ap.add_argument("--contracts", required=True)
    ap.add_argument("--copy-date", required=True, help="the date of the Checkbook NYC copy, YYYY-MM-DD")
    ap.add_argument("--awards-out", help="also write a compact award file here (.csv.gz)")
    a = ap.parse_args()
    import duckdb

    con = duckdb.connect()
    con.execute("SET memory_limit='3GB'")
    # Sub-vendor rows repeat the prime vendor's money and are not payments by the City.
    paid = con.execute(
        "SELECT payee_name, sum(CASE WHEN fiscal_year BETWEEN 2024 AND 2026 THEN check_amount ELSE 0 END)::DOUBLE, min(fiscal_year), max(fiscal_year) "
        "FROM read_parquet(?) WHERE NOT is_sub_vendor AND payee_name IS NOT NULL GROUP BY 1", [a.spending]).fetchall()
    held = con.execute("SELECT DISTINCT vendor FROM read_parquet(?) WHERE vendor IS NOT NULL AND kind NOT IN ('sub_vendor','revenue')", [a.contracts]).fetchall()
    payee = {n: (amt, y0, y1) for n, amt, y0, y1 in paid}
    for (n,) in held:
        payee.setdefault(n, (0.0, None, None))
    by_key = collections.defaultdict(list)
    for n in payee:
        if len(clean(n)) >= 4:
            by_key[clean(n)].append(n)

    names, dollars = collections.defaultdict(collections.Counter), collections.Counter()
    rows = []
    for path, r in awards():
        ein, name = (r["ein"] or "").strip(), (r["legal_name"] or "").strip()
        rows.append((r["fiscal_year"], ein, name, r["amount"], r["source"], r["council_member"], r["agency"], r["status"], r["mocs_id"], path))
        if not re.fullmatch(r"\d{9}", ein) or ein == CITY_EIN or not name:
            continue
        names[ein][name] += 1
        if r["fiscal_year"] in YEARS and r["status_norm"] == "cleared":
            dollars[ein] += float(r["amount"] or 0)

    # Checkbook NYC cuts a payee name at 60 letters. A name that long also fits a Council name that starts with it.
    cut = [(clean(n), n) for n in payee if len(n) in (CUT_AT - 1, CUT_AT) and len(clean(n)) >= 30]

    pairs = {}
    for ein, ns in names.items():
        for n in ns:
            for p in by_key.get(clean(n), []) if len(clean(n)) >= 4 else []:
                pairs[(ein, p)] = (n if (ein, p) not in pairs or ns[n] > ns[pairs[(ein, p)][0]] else pairs[(ein, p)][0], "same cleaned name", a.copy_date)
        for n in ns:
            for k, p in cut:
                if clean(n).startswith(k) and clean(n) != k and (ein, p) not in pairs:
                    pairs[(ein, p)] = (n, "same cleaned name, cut at 60 letters", a.copy_date)
    by_hand = os.path.join(OUT, "checked_by_a_person.csv")
    if os.path.exists(by_hand):
        with open(by_hand, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r["payee_name"] not in payee:
                    raise SystemExit(f"checked_by_a_person.csv: no payee is called {r['payee_name']!r}")
                pairs[(r["ein"], r["payee_name"])] = (r["council_name"], "checked by a person", r["date"])
    shared = collections.defaultdict(set)
    for ein, p in pairs:
        shared[p].add(ein)
    write("payee_names.csv", ["ein", "council_name", "payee_name", "matched_how", "date", "note"], [
        (ein, n, p, how, day, "" if len(shared[p]) == 1 else "This payee name also matches EIN " + ", ".join(sorted(shared[p] - {ein})))
        for (ein, p), (n, how, day) in sorted(pairs.items())])

    done = {ein for ein, _ in pairs}
    left = [(ein, m) for ein, m in dollars.most_common() if ein not in done]
    recent = {n: words_of(n) for n, (amt, y0, y1) in payee.items() if y1 and y1 >= 2022}
    seen = collections.Counter(w for ws in recent.values() for w in ws)
    index = collections.defaultdict(set)
    for n, ws in recent.items():
        for w in ws:
            index[w].add(n)
    weigh = lambda ws: sum(math.log(len(recent) / seen[w]) if w in seen else 8.0 for w in ws)
    suggest, missing = [], []
    for ein, m in left:
        best = {}
        for n in names[ein]:
            ws = words_of(n)
            for p in set().union(*[index[w] for w in ws if 0 < seen.get(w, 0) <= 400] or [set()]):
                score = weigh(ws & recent[p]) / max(weigh(ws | recent[p]), 1e-9)
                score = max(score, difflib.SequenceMatcher(None, clean(n), clean(p)).ratio() - 0.1) if score > 0.3 else score
                if score >= 0.55 and score > best.get(p, (0, ""))[0]:
                    best[p] = (score, n)
        top = sorted(best.items(), key=lambda kv: -kv[1][0])[:3]
        for p, (score, n) in top:
            amt, y0, y1 = payee[p]
            suggest.append((ein, n, p, f"{score:.2f}", f"{m:.2f}", f"{amt:.2f}", y0, y1))
        name = names[ein].most_common(1)[0][0]
        missing.append((ein, name, f"{m:.2f}", "a name that looks alike waits for a person" if top else "no payee with this name or one like it"))
    write("suggestions.csv", ["ein", "council_name", "payee_name", "likeness", "council_awards_fy2024_2026", "city_payments_fy2024_2026", "first_paid_fy", "last_paid_fy"], suggest)
    write("unmatched.csv", ["ein", "council_name", "council_awards_fy2024_2026", "reason"], missing)

    if a.awards_out:
        with open(a.awards_out, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, filename="") as z:
            z.write(("fiscal_year,ein,recipient_name,amount,source,sponsor,agency,status,mocs_id,source_document\n").encode())
            import io
            buf = io.StringIO()
            csv.writer(buf, lineterminator="\n").writerows(rows)
            z.write(buf.getvalue().encode("utf-8"))
        print(f"awards: {len(rows):,} rows")
    total, got = sum(dollars.values()), sum(m for e, m in dollars.items() if e in done)
    sug = {s[0] for s in suggest}
    print(f"FY2024-FY2026 cleared awards, the City's own EIN left out: {len(dollars):,} recipients, ${total:,.2f}")
    print(f"  in the list: {sum(e in done for e in dollars):,} recipients, ${got:,.2f} ({100 * got / total:.1f}%)")
    print(f"  suggested, waiting for a person: {len(sug):,} recipients, ${sum(dollars[e] for e in sug):,.2f}")
    print(f"  nothing like it: {len(left) - len(sug):,} recipients, ${sum(m for e, m in left if e not in sug):,.2f}")
    print(f"list: {len(pairs):,} pairs, {len(done):,} EINs, all years; payee names on more than one EIN: {sum(len(x) > 1 for x in shared.values())}")


if __name__ == "__main__":
    main()
