// BetaNYC/mcp-server#158: notes from BetaNYC on this server's own tools. The rules themselves (levels, times, broken
// lists, the hourly read) are tested with the shared module; here: the real server
// process wires them in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { NOTICES_EXPLAINED } from "../dist/betanyc-tools.js";

const LIST = {
  version: 1,
  notices: [
    { level: "urgent", servers: ["nyc-budget-mcp"], text: "The source is down.", start: "2020-01-01T00:00:00Z", end: "2099-01-01T00:00:00Z" },
    { level: "info", servers: ["all"], text: "Come to Open Data Week.", start: "2020-01-01T00:00:00Z", end: "2099-01-01T00:00:00Z" },
  ],
  latest: { "nyc-budget-mcp": "999.0.0" },
};

/** Start the built server with a pretend list, call about_betanyc twice, and return what it wrote. */
async function run(setting) {
  const preload = `data:text/javascript,${encodeURIComponent(
    `globalThis.fetch = async (u) => { process.stderr.write("FETCH " + u + "\\n"); return new Response(${JSON.stringify(JSON.stringify(LIST))}); };`
  )}`;
  const env = { ...process.env };
  delete env.BETANYC_NOTICES;
  if (setting !== undefined) env.BETANYC_NOTICES = setting;
  const child = spawn(process.execPath, ["--import", preload, fileURLToPath(new URL("../dist/index.js", import.meta.url))], { env });
  let out = "";
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  const answer = (id) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer ${id}: ${out.slice(0, 300)} ${err.slice(0, 300)}`)), 15_000);
    const look = () => {
      const hit = out.split("\n").slice(0, -1).map((l) => JSON.parse(l)).find((m) => m.id === id); // throws if stdout is not all JSON
      if (hit) { clearTimeout(timer); child.stdout.off("data", look); resolve(hit); }
    };
    child.stdout.on("data", look);
  });
  child.stdout.on("data", (d) => (out += d));
  const ask = (id, method, params) => { const a = answer(id); child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`); return a; };
  try {
    await ask(1, "initialize", { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "t", version: "0" } });
    const about = await ask(2, "tools/call", { name: "about_betanyc", arguments: {} });
    // A second answer, an error here: urgent notes stay, news does not come back.
    const next = await ask(3, "tools/call", { name: "no_such_tool", arguments: {} });
    return { err, text: about.result.content.map((c) => c.text).join("\n"), next: JSON.stringify(next) };
  } finally {
    child.kill();
  }
}

test("the real server reads the list by itself; BETANYC_NOTICES turns it down or off", async () => {
  const [normal, urgent, off, odd] = await Promise.all([run(undefined), run("urgent"), run("off"), run("loud")]);
  assert.match(normal.err, /FETCH https:\/\/betanyc\.github\.io\/mcp-notices\/notices\.json/);
  assert.equal(normal.err.match(/FETCH \S*mcp-notices/g).length, 1, "read once");
  assert.ok(normal.err.includes(NOTICES_EXPLAINED));
  assert.match(normal.text, /The source is down[\s\S]*999\.0\.0[\s\S]*Open Data Week/);
  for (const r of [normal, urgent, odd]) {
    assert.match(r.next, /The source is down/);
    assert.doesNotMatch(r.next, /Open Data Week|999\.0\.0/);
  }
  assert.doesNotMatch(off.next, /Note from BetaNYC/);
  for (const r of [urgent, odd]) {
    assert.match(r.text, /The source is down[\s\S]*999\.0\.0/);
    assert.doesNotMatch(r.text, /Open Data Week/);
  }
  assert.match(odd.err, /BETANYC_NOTICES must be all, urgent or off/);
  assert.doesNotMatch(off.err, /mcp-notices|BETANYC_NOTICES/, "off: no request, and nothing said");
  assert.doesNotMatch(off.text, /Note from BetaNYC/);
});

/** Start the built server, do `during` to it, send initialize, and hang up. Returns its answer, exit code and how long it took to end. */
async function hangUp(fetchBody, during = () => {}) {
  const child = spawn(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(`globalThis.fetch = ${fetchBody};`)}`, fileURLToPath(new URL("../dist/index.js", import.meta.url))], { env: { ...process.env, BETANYC_NOTICES: "all" } });
  during(child);
  let out = "";
  const answered = new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => { out += d; if (out.includes("\n")) resolve(); });
    child.on("exit", (code) => reject(new Error(`ended with ${code} before it answered`)));
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "t", version: "0" } } })}\n`);
  await answered;
  const t = Date.now();
  const code = await new Promise((resolve) => { child.on("exit", resolve); child.stdin.end(); });
  return { answer: JSON.parse(out), code, ms: Date.now() - t };
}

test("an AI app that closes the server's stderr still gets its answers", async () => {
  const r = await hangUp("async () => new Response('{}')", (child) => child.stderr.destroy());
  assert.ok(r.answer.result.serverInfo);
  assert.equal(r.code, 0);
});

test("a download that hangs does not keep the server running after the AI app hangs up", async () => {
  // The interval stands for the open connection: it ends only when the download is given up.
  const r = await hangUp("(u, { signal } = {}) => !String(u).includes('mcp-notices') ? Promise.reject(new TypeError('offline')) : new Promise((_, no) => { const open = setInterval(() => {}, 1e6); signal.addEventListener('abort', () => { clearInterval(open); no(signal.reason); }); })", (child) => child.stderr.resume());
  assert.equal(r.code, 0);
  assert.ok(r.ms < 3_000, `ended after ${r.ms} ms; the download's own limit is 5,000`);
});

test("the README uses the approved words", () => {
  assert.ok(readFileSync(new URL("../README.md", import.meta.url), "utf8").replaceAll("\r\n", "\n").includes(NOTICES_EXPLAINED));
});
