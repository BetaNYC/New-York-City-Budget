# Council award recipients and Checkbook NYC payees

Made by BetaNYC, to help follow money from a Council award to City payments. It is not a City list.

Checkbook NYC's files have no EIN (tax number), so the only link is the name. **The same name is not proof that two
records are the same organization.** City data is not changed.

| File | What it holds |
|---|---|
| `payee_names.csv` | The list. `matched_how` is `same cleaned name`, `same cleaned name, cut at 60 letters` or `checked by a person`. A payee name that fits more than one EIN says so in `note` |
| `suggestions.csv` | Names that look alike, largest awards first. **Not in the list. Many are wrong.** A person must check them |
| `unmatched.csv` | Every recipient of cleared FY2024 to FY2026 awards with no payee in the list, with the reason |
| `checked_by_a_person.csv` | Not there yet. Pairs a person has checked: `ein,council_name,payee_name,date`. The script adds them to the list |

## How much it covers

Cleared awards, FY2024 to FY2026, without the City's own EIN (schools and agencies), against copies of Checkbook NYC from December 2026:

| | Recipients | Dollars |
|---|---|---|
| In the list | 2,231 of 2,626 | $1,622,057,633 of $1,692,668,229 (95.8%) |
| A name that looks alike, not checked | 238 | $57,323,330 |
| Nothing like it | 157 | $13,287,266 |

## The rule

`clean()` in [`code/build_payee_names.py`](../../code/build_payee_names.py). Case, punctuation, spaces, a first or last "The",
a company ending (Inc, Corp, LLC) and a short tag in parentheses, such as (CWE), do not count. "&" is "and". A few short
forms, such as CTR, are spelled out. "Company" stays. A branch, a program or "d/b/a" stays, because it can be another organization.

Checkbook NYC cuts a payee name at 60 letters. A payee name that long also matches a Council name that starts with it.

## Sources

- **Awards:** NYC Council expense funding disclosure workbooks, FY2009 and FY2011 to FY2027 (`data/fyNN/expense_disclosure/`).
- **Payees:** [Checkbook NYC](https://www.checkbooknyc.com/), NYC Comptroller, from [BetaNYC's copies](https://github.com/BetaNYC/nyc-checkbook-mcp/releases). Sub-vendor rows are left out.

To make it again, see the top of the script.
