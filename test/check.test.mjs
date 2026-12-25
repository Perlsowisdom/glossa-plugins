// Tests for scripts/check.mjs and scripts/pack.mjs. They use local files only: no network.
//   node --test test/

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { knownPermission, checkIndex } from "../scripts/check.mjs";
import { pack } from "../scripts/pack.mjs";

const root = join(import.meta.dirname, "..");
const sample = JSON.parse(readFileSync(join(root, "index.json"), "utf8"));
const packed = pack(join(root, "themes", "sample-slate"));

function setup(change = (index) => index) {
  const dir = mkdtempSync(join(tmpdir(), "glossa-plugins-check-"));
  writeFileSync(join(dir, "sample-slate-1.0.0.zip"), packed.zip);
  const index = structuredClone(sample);
  change(index);
  writeFileSync(join(dir, "index.json"), JSON.stringify(index));
  return { indexPath: join(dir, "index.json"), assetsDir: dir };
}

test("packing the same folder twice gives the same bytes, and index.json lists that hash", () => {
  assert.equal(createHash("sha256").update(pack(join(root, "themes", "sample-slate")).zip).digest("hex"), packed.sha256);
  assert.equal(sample.plugins[0].sha256, packed.sha256);
  assert.equal(sample.plugins[0].size, packed.size);
});

test("the sample index passes", async () => {
  assert.deepEqual(await checkIndex(setup()), []);
});

const broken = {
  "a wrong hash": [(i) => { i.plugins[0].sha256 = "0".repeat(64); }, /SHA-256/],
  "a different version than plugin.json": [(i) => { i.plugins[0].version = "1.0.1"; }, /version/],
  "a different kind": [(i) => { i.plugins[0].kind = "tool"; }, /kind/],
  "permissions that differ from plugin.json": [(i) => { i.plugins[0].permissions = ["items.read"]; }, /asks for/],
  "a licence that is not allowed": [(i) => { i.plugins[0].licence = "GPL-3.0-only"; }, /not on the list/],
  "a permission Glossa does not know": [(i) => { i.plugins[0].permissions = ["root"]; }, /not a permission Glossa knows/],
  "a field the schema does not know": [(i) => { i.plugins[0].price = 5; }, /does not know/],
  "a missing field": [(i) => { delete i.plugins[0].sha256; }, /missing "sha256"/],
  "a download that is not a GitHub release": [(i) => { i.plugins[0].url = "http://example.com/x.zip"; }, /not in the form/],
  "an id listed twice": [(i) => { i.plugins.push({ ...i.plugins[0] }); }, /listed twice/],
  "the wrong format number": [(i) => { i.format = 2; }, /format/],
};
for (const [name, [change, want]] of Object.entries(broken)) {
  test(`a broken copy is refused: ${name}`, async () => {
    const problems = await checkIndex(setup(change));
    assert.ok(problems.length > 0, "nothing was found");
    assert.ok(problems.some((p) => want.test(p)), problems.join("\n"));
  });
}

test("a licence expression passes when every name is allowed", async () => {
  assert.deepEqual(await checkIndex(setup((i) => { i.plugins[0].licence = "MIT OR Apache-2.0"; })).then((p) => p.filter((x) => /not on the list/.test(x))), []);
});

test("a missing local download is reported, not fetched", async () => {
  const s = setup();
  const problems = await checkIndex({ ...s, assetsDir: tmpdir() + "/nothing-here" });
  assert.ok(problems.some((p) => /no local copy/.test(p)), problems.join("\n"));
});

// The list is kept by hand, so hold it to what Glossa's manifest.go accepts (PermItemsRead and the rest).
test("every permission Glossa knows is accepted", () => {
  for (const p of ["items.read", "items.write", "links", "folder", "folder:read", "folder:sync", "books.add", "books.file", "text.read",
    "secret", "settings", "sync", "cite", "reading", "highlights.edit", "net:loopback:ask", "net:loopback:8099", "net:example.com", "auth:oauth"]) {
    assert.ok(knownPermission(p), p);
  }
  assert.ok(!knownPermission("items.delete"));
});
