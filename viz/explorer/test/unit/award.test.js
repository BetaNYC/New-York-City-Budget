/** The award page's field notes. */
import { expect, test } from "vitest";

import { ZIP_CHECK_NOTE } from "../../../../mcp/dist/checkwords.js";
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
