// Shared module 1.7.0: what the server says when nothing is asked for is small enough for every AI app (one showed nothing for
// a 142 KB about_data answer), and it says how to get the rest. On the built server, over stdio. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const TEXT_MAX = 8_000;
const STRUCTURED_MAX = 8_000;
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const bytes = (v) => Buffer.byteLength(typeof v === "string" ? v : JSON.stringify(v));

/** The answers to these tools/call requests, in order. */
async function ask(calls) {
  const p = spawn(process.execPath, [fileURLToPath(new URL("../dist/index.js", import.meta.url))], { env: { ...process.env, BETANYC_NOTICES: "off" }, stdio: ["pipe", "pipe", "ignore"] });
  const send = (m) => p.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`);
  const got = new Map();
  try {
    send({ id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
    for await (const line of createInterface({ input: p.stdout })) {
      const m = JSON.parse(line);
      if (m.id === 0) {
        send({ method: "notifications/initialized" });
        calls.forEach(([name, args], i) => send({ id: i + 1, method: "tools/call", params: { name, arguments: args } }));
      } else if (m.id !== undefined) got.set(m.id, m.result);
      if (got.size === calls.length) break;
    }
  } finally { p.kill(); }
  return calls.map((_, i) => got.get(i + 1));
}

test("about_data and whats_changed with nothing asked for are small, and say how to get the rest", { timeout: 60_000 }, async () => {
  const [short, all, news, every] = await ask([["about_data", {}], ["about_data", { topic: "all" }], ["whats_changed", {}], ["whats_changed", { limit: 50 }]]);
  for (const r of [short, news]) {
    assert.ok(bytes(r.content[0].text) <= TEXT_MAX, `${bytes(r.content[0].text)} bytes of text`);
    assert.ok(bytes(r.structuredContent) <= STRUCTURED_MAX, `${bytes(r.structuredContent)} bytes of structuredContent`);
  }
  // Every source is named in the short list; "all" has each in full.
  const topics = short.structuredContent.topics;
  assert.ok(topics.length > 0);
  for (const t of topics) assert.ok(short.content[0].text.includes(t), t);
  assert.deepEqual(all.structuredContent.sources.map((s) => s.topic), topics);
  assert.ok(all.structuredContent.sources.every((s) => s.how_gathered && s.coverage && s.report_errors));
  assert.match(short.content[0].text, /call about_data (again )?with its topic/);
  // The newest entries, and a count of the rest.
  const [a, b] = [news.structuredContent, every.structuredContent];
  assert.deepEqual(a.entries, b.entries.slice(0, a.returned));
  if (a.returned < b.total_matching) assert.ok(news.content[0].text.includes(`Showing the newest ${a.returned} of ${b.total_matching}.`));
});

test("the new-version note names this package on npm, or no package when it is not there", () => {
  const { name, private: hidden } = JSON.parse(read("package.json"));
  const file = ["src/index.ts", "src/server.ts"].map((f) => { try { return read(f); } catch { return ""; } }).find((s) => s.includes("connectNotices(new"));
  const given = /npmPackage: "([^"]+)"/.exec(file)?.[1];
  assert.equal(given, hidden ? undefined : name);
});
