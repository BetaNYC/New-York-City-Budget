/** The award page's field notes. */
import { describe, expect, it, test } from "vitest";

import { ZIP_CHECK_NOTE } from "../../../../mcp/dist/checkwords.js";
import { CAPITAL_FLAG_NOTE, flagNotes } from "../../src/format.js";
import { FIELDS } from "../../src/views/Award.jsx";

const note = (a) => FIELDS.find(([k]) => k === "zip_status")[2](a);

test("the ZIP check says the street was not checked, for every status that passes on Census data alone (#352)", () => {
  // FAILS if the page shows a bare "valid", or its words differ from the MCP's.
  for (const s of ["valid", "padded", "trimmed", "repaired_extra_digit"]) {
    expect(note({ zip_status: s, zip: "11691" })).toBe(`${ZIP_CHECK_NOTE[s]("11691")}.`);
    expect(note({ zip_status: s, zip: "11691" })).toMatch(/not checked against the street address/);
  }
  expect(note({ zip_status: "repaired_by_address", zip: "11434" })).not.toMatch(/not checked/);
  expect(note({ zip_status: "blank", zip: null })).toBe("no zip: no ZIP printed.");
});

describe("an amount BetaNYC filled in", () => {
  it("names BetaNYC, the Council's book and the page, and leaves other flags alone", () => {
    // FAILS if the capital page shows a filled amount without saying who filled it and from where.
    const [f] = flagNotes("amount_filled_by_betanyc_fy2020_sec254_pdf_p39", CAPITAL_FLAG_NOTE);
    expect(f.note).toMatch(/^BetaNYC filled in this amount\..*FY2020 Section 254 capital book, PDF page 39\.$/);
    expect(flagNotes("split_record_amount_unknown", CAPITAL_FLAG_NOTE)[0].note).toMatch(/left blank/);
    expect(flagNotes("something_else", CAPITAL_FLAG_NOTE)[0].note).toMatch(/^Flag recorded/);
  });
});
