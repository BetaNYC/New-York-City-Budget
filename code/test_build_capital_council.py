"""Tests for build_capital_council.py (#89 A6, A7, B8-B10). Synthetic workbooks and rows for the
rules; the committed sources for the pins. Each test names the outcome that would make it fail."""
import collections
import os
import sys
from decimal import Decimal

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_capital_council as C
from test_parse_expense_disclosure import _xlsx


@pytest.mark.parametrize("raw,pt,want", [
    ("P  D018", None, "P D018"), ("P-D018", None, "P D018"), ("P D018", None, "P D018"),
    ("PVDN132", "PV", "PV DN132"), ("P  1018", "P", "P 1018"), ("AG DN04L", None, "AG DN04L"),
    ("", None, ""), ("150000", None, ""), ("ERROR: #NAME?", None, ""),
])
def test_budget_line_normal_form(raw, pt, want):
    """FAILS if any spelling of a line ('P  D018', 'P-D018', OMB's spaceless 'PVDN132') does not
    reach one normal form, or a non-line value (an amount spilled into the column) gets one."""
    assert C.norm_line(raw, pt) == want


def test_council_series_is_the_d_lines():
    """FAILS if a non-Council line (OMB's 'P 1018', 'ED 0404') counts as Council series."""
    assert C.is_council_line("P D018") and C.is_council_line("PV DN132")
    assert not C.is_council_line("P 1018") and not C.is_council_line("ED 0404")
    assert not C.is_council_line("")


HDR17 = ["PROJECT", "POLBORO", "Budget Line", "DISTRICTS", "SPONSORS", "TITLE", "DESC",
         "FY17", "FY18"]


def _wb(tmp_path, rows, monkeypatch, header=HDR17, name="Capital-Database-FY17.xlsx"):
    p = _xlsx(tmp_path / name, [header] + rows, sheet="S")
    monkeypatch.setattr(C, "checked", lambda rel: rel)
    return str(p)


def test_totals_row_is_stripped_only_when_it_is_the_totals(tmp_path, monkeypatch):
    """B10. FAILS if a trailing row with no text whose amounts equal the column sums is counted,
    or if a text-less row that is NOT the totals is silently dropped instead of stopping."""
    rows = [["E  CN1", "M", "E  D001", "01", "Chin", "T1", "D1", 100, 0],
            ["E  CN2", "M", "E  D001", "01", "Chin", "T2", "D2", 50, 10]]
    p = _wb(tmp_path, rows + [[None] * 7 + [150, 10]], monkeypatch)
    recs, stripped, _ = C.read_workbook(2017, p)
    assert len(recs) == 2 and len(stripped) == 1
    (tmp_path / "x").mkdir()
    p2 = _wb(tmp_path / "x", rows + [[None] * 7 + [151, 10]], monkeypatch)
    with pytest.raises(ValueError, match="not the column totals"):
        C.read_workbook(2017, p2)


def test_unknown_header_is_a_stop(tmp_path, monkeypatch):
    """FAILS if a column the map does not know is ignored."""
    p = _wb(tmp_path, [["E CN1", "M", "E D001", "01", "Chin", "T", "D", 1, 0]], monkeypatch,
            header=HDR17[:6] + ["NOTES"] + HDR17[7:])
    with pytest.raises(ValueError, match="unmapped header"):
        C.read_workbook(2017, p)


def test_fy2015_project_column_must_hold_budget_lines(tmp_path, monkeypatch):
    """FAILS if FY2015's 'Project' column is read as a budget line when a value does not have
    a budget line's shape."""
    hdr = ["Project", "Borough", "District(s)", "Sponsors", "Fiscal Year Funded", "Title",
           "Description", "FY15"]
    ok = _wb(tmp_path, [["AG D001", "M", "08", "X", "2015", "T", "D", 5]], monkeypatch, header=hdr)
    recs, _, _ = C.read_workbook(2015, ok)
    assert recs[0]["budget_line"] == "AG D001" and "project_id" not in recs[0]
    (tmp_path / "b").mkdir()
    bad = _wb(tmp_path / "b", [["CN001", "M", "08", "X", "2015", "T", "D", 5]], monkeypatch,
              header=hdr)
    with pytest.raises(ValueError, match="not budget lines"):
        C.read_workbook(2015, bad)


def _t(**kw):
    r = {":id": "row-1", "reported": "2020", "fiscal_year": "FY20", "borough": "M",
         "award": "1000", "council_district": "3", "sponsor": "S", "title": "T",
         "description": "D", "id": "E  CN1", "budget_line": "E  D001"}
    r.update(kw)
    return r


def test_t474_split_records_are_flagged_never_reassembled():
    """B8. FAILS if a record's first row gets an amount, if a spilled fragment becomes a row,
    or if a row of some other broken shape is accepted silently."""
    rows = [_t(), _t(**{":id": "h", "award": "", "fiscal_year": ""}),
            _t(**{":id": "t", "reported": "PARK WEST", "borough": "FY20", "budget_line": "170000",
                  "award": "", "fiscal_year": "", "id": "ERROR: #NAME?"})]
    out, heads, tails = C.t474_rows(rows)
    assert [r["row_flag"] for r in out] == ["", "split_record_amount_unknown"]
    assert out[1]["amount"] == "" and out[1]["amount_fy"] == ""
    assert [h[":id"] for h in heads] == ["h"] and [t[":id"] for t in tails] == ["t"]
    with pytest.raises(ValueError, match="unrecognized row shape"):
        C.t474_split([_t(award="5", fiscal_year="")])


def test_only_the_four_approved_amounts_are_filled(built):
    """FAILS if one of the four filled amounts, years or PDF pages is wrong, if any other row or column
    differs from what t474 alone gives."""
    filled = {(r["report_year"], r["project_id"]): r for r in built["council"] if r["row_flag"]}
    want = {(2020, "E CN817"): ("170000", 39), (2020, "E CN832"): ("300000", 39),
            (2022, "E CN673"): ("55000", 34), (2023, "E CN136"): ("150000", 11)}
    assert {k: (r["amount"], int(r["row_flag"].rsplit("_p", 1)[1])) for k, r in filled.items()} == want
    assert all(r["amount_fy"] == fy and f"_fy{fy}_" in r["row_flag"] for (fy, _), r in filled.items())
    fills, C.FILLED = C.FILLED, set()
    try:
        bare = C.t474_rows(C.read_gz(C.T474))[0]
    finally:
        C.FILLED = fills
    now = C.t474_rows(C.read_gz(C.T474))[0]
    changed = [(a, b) for a, b in zip(bare, now, strict=True) if a != b]
    assert len(changed) == 4
    for a, b in changed:
        assert a["amount"] == a["amount_fy"] == "" and a["row_flag"] == "split_record_amount_unknown"
        assert {k for k in a if a[k] != b[k]} == {"amount", "amount_fy", "row_flag"}


def test_a_fill_needs_the_year_as_well_as_the_id():
    """FAILS if a broken row with one of the four IDs, in another year, is filled."""
    head = {"award": "", "fiscal_year": "", "id": "E  CN817"}
    (other,), _, _ = C.t474_rows([_t(reported="2022", **head)])
    assert other["amount"] == "" and other["row_flag"] == "split_record_amount_unknown"
    (ours,), _, _ = C.t474_rows([_t(reported="2020", **head)])
    assert ours["amount"] == "170000"


def test_pdf_fill_stops_when_the_book_has_no_single_row():
    """FAILS if an ID that is missing, or on another budget line, is filled anyway."""
    for pid, line in (("E CN99999", "E D001"), ("E CN817", "P D018")):
        with pytest.raises(ValueError, match="0 rows in the §254 book"):
            C.pdf_fill(2020, pid, line)


def test_t474_reads_both_ways_the_council_writes_the_report_year():
    """#362. FAILS if "FY20" (the Council's later update) is not read as 2020, or if text that
    is not a year is."""
    old, heads, tails = C.t474_rows([_t(), _t(**{":id": "h", "award": "", "fiscal_year": ""})])
    new = C.t474_rows([_t(reported="FY20"), _t(**{":id": "h", "reported": "FY20", "award": "", "fiscal_year": ""})])
    assert new[0] == old and len(old) == 2 and not tails and not new[2]
    assert len(C.t474_split([_t(reported="FY2020 PARK")])[2]) == 1


def test_reconcile_by_budget_line_uses_the_adopted_release():
    """A7. FAILS if the reconciliation uses a release other than the last one for the year, if
    a line equal in both years is not 'match', if the second year is ignored, or if lines
    present on one side only are dropped."""
    def omb(pub, line, y1, y2):
        return {"pub_date": pub, "release": "", "budget_line_norm": line, "yr1_fy": "2027",
                "year1_amt": str(y1), "year2_amt": str(y2)}
    rows = [omb("20260217", "P D018", 1, 0), omb("20260713", "P D018", 100, 5),
            omb("20260713", "P D019", 50, 0), omb("20260713", "S D129", 7, 0)]
    for r in rows:
        r["release"] = "adopted" if r["pub_date"] == "20260713" else ""

    def mine(line, fy, amt):
        return {"report_year": 2027, "amount_fy": fy, "budget_line_norm": line, "amount": amt}
    council = [mine("P D018", 2027, "60"), mine("P D018", 2027, "40"), mine("P D018", 2028, "5"),
               mine("P D019", 2027, "50"), mine("P D019", 2028, "1"), mine("PV DN1", 2027, "9")]
    got = {r["budget_line_norm"]: r["verdict"] for r in C.reconcile(council, rows)}
    assert got == {"P D018": "match", "P D019": "differ", "S D129": "omb_only",
                   "PV DN1": "council_only"}


def test_rows_off_the_council_series_are_listed_not_dropped():
    """Red team S2. FAILS if a Council row on a non-D budget line in a compared year is not
    returned by not_compared(), if a D-series row or a row in an uncompared year is, or if the
    committed RECONCILIATION.md stops naming FY2021 PW MN02A ($304,000)."""
    recon = [{"report_year": 2021, "budget_line_norm": "P D018"}]
    rows = [{"report_year": 2021, "budget_line_norm": "PW MN02A"},
            {"report_year": 2021, "budget_line_norm": "P D018"},
            {"report_year": 2016, "budget_line_norm": "PW MN02A"},
            {"report_year": 2021, "budget_line_norm": ""}]
    assert C.not_compared(rows, recon) == [rows[0]]
    with open(os.path.join(C.ROOT, "data", "capital", "RECONCILIATION.md"), encoding="utf-8") as f:
        text = f.read()
    assert "**Not compared:** 1 Council row(s)" in text
    assert "FY2021 `PW MN02A` Constantinides" in text and "$304,000 for FY2021" in text
    assert "(open_data_t474 row-av96-acjb-43k4)" in text and "row row-" not in text
    assert "1,425 line-year comparisons (515 distinct budget lines)." in text


def test_plan_totals_row_is_stripped():
    """FAILS if 2cmn-uidm's row with no release and no line (grand-total-sized amounts) is kept."""
    row = {":id": "x", "pub_date": "", "projtype": "", "budline": "", "budline_desc": "",
           "funding": "", "num_yrs_prsnt": "4", "yr1_fy": "",
           **{f"year{i}_amt": "1" for i in range(1, 6)}}
    good = dict(row, **{":id": "y", "pub_date": "20260928", "projtype": "P", "budline": "P D018",
                        "yr1_fy": "2027"})
    out, stripped = C.omb_plan_rows([row, good])
    assert [r["source_row"] for r in out] == ["y"] and [s[":id"] for s in stripped] == ["x"]


# ---------------------------------------------------------------- the committed build

@pytest.fixture(scope="module")
def built():
    return C.build()


def test_committed_outputs_are_current(built):
    """FAILS if a committed data/capital file is not what the committed sources produce."""
    import parse_expense_disclosure as P
    assert P.stale(C.outputs(built)) == []


def test_fy2027_reproduces_146_of_153(built):
    """The research finding (#87). FAILS if FY2027 stops showing 146 matching lines of 153, 7
    differing, 8 OMB-only, Council $853,688,000 vs OMB $879,477,000."""
    y = [r for r in built["recon"] if r["report_year"] == 2027]
    c = collections.Counter(r["verdict"] for r in y)
    assert (c["match"], c["differ"], c["omb_only"], c["council_only"]) == (146, 7, 8, 0)
    assert sum(Decimal(r["council_y1"] or 0) for r in y) == 853_688_000
    assert sum(Decimal(r["omb_y1"] or 0) for r in y) == 879_477_000


def test_corpus_pins(built):
    """FAILS if a year's first-year total moves, a totals row is counted, FY2018 is not the book's Part I, the
    split records change, or the FY2026 overlap stops being exactly P CN1606 $2,000,000."""
    tot = collections.Counter()
    for r in built["council"]:
        if r["amount"] and r["amount_fy"] == r["report_year"]:
            tot[r["report_year"]] += Decimal(r["amount"])
    assert tot[2015] == 465_143_000 and tot[2016] == 500_000_000 and tot[2017] == 514_807_000
    assert tot[2025] == 775_000_000 and tot[2026] == 779_320_000 and tot[2027] == 853_688_000
    # #202: FY2018 is the closed §254 book's Part I, PDF-derived (its printed ALL line: $575,000,000).
    assert tot[2018] == 575_000_000
    # The four amounts BetaNYC fills from the Council's books: each year's total is the one its book prints.
    assert (tot[2020], tot[2022], tot[2023]) == (701_210_000, 704_495_000, 879_676_000)
    assert [h["id"] for h in built["heads"]] == ["E  CN817", "E  CN832", "E  CN673", "E  CN136",
                                                 "P CN1606"]
    assert len(built["tails"]) == 7
    d = built["diff26"]
    assert d["only_wb"] == [(("P CN1606", 2026), [Decimal(2_000_000)])]
    assert d["only_od"] == [] and d["differ"] == []


def test_fy2018_comes_only_from_a_closed_book(tmp_path, monkeypatch):
    """#202. FAILS if FY2018 rows are built while the §254 book's family-year is not `closed`, or
    if a row is not labeled pdf_capital_sd with its page and row."""
    import re
    rows = C.pdf_rows(2018)
    assert rows and {r["source_kind"] for r in rows} == {"pdf_capital_sd"}
    assert all(re.fullmatch(r"p\d+r\d+", r["source_row"]) and r["council_district"] == "" for r in rows)
    fake = tmp_path / "data"
    fake.mkdir()
    text = open(os.path.join(C.ROOT, "data", "pdf_years.csv"), encoding="utf-8").read()
    (fake / "pdf_years.csv").write_text(text.replace(",closed,", ",reviewed,"), encoding="utf-8")
    monkeypatch.setattr(C, "ROOT", str(tmp_path))
    with pytest.raises(ValueError, match="not `closed`"):
        C.pdf_year(2018)
