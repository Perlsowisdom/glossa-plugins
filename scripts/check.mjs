// Checks the store's index.json. The pull request check runs it; maintainers and authors can run it too.
//
//   node scripts/check.mjs                      check ./index.json, downloading each entry's file
//   node scripts/check.mjs --index my.json      check another index file
//   node scripts/check.mjs --assets dir         use the zip files in dir (named like the end of each entry's url)
//                                               instead of downloading, so no network is needed
//
// What is checked, for the index and then for every entry:
//   - the index follows index.schema.json (format number, every field, nothing unknown);
//   - ids are not repeated;
//   - the licence is on the list in allowed-licences.json;
//   - every permission is one Glossa knows;
//   - the download's size and SHA-256 are the ones the index says;
//   - the zip's plugin.json has the same id, kind, version and permissions as the entry, and the same licence and
//     minimum Glossa version, and holds no file name that goes outside the plugin's folder.
// It prints one line per problem and exits 1 when there is any. It never needs a secret.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { validate } from "./schema.mjs";
import { readZip } from "./zip.mjs";

const root = resolve(dirname(import.meta.filename), "..");

// The permissions Glossa knows (internal/plugin/manifest.go, ParsePerm). net:<host> names one exact host.
export const FIXED_PERMISSIONS = [
  "items.read", "items.write", "links", "folder", "folder:read", "folder:sync", "books.add", "books.file", "text.read",
  "secret", "settings", "sync", "cite", "reading", "highlights.edit", "net:loopback:ask", "auth:oauth",
];
const HOST = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const MAX_ZIP = 20 << 20;

export function knownPermission(p) {
  if (FIXED_PERMISSIONS.includes(p)) return true;
  const port = /^net:loopback:(\d+)$/.exec(p);
  if (port) return String(Number(port[1])) === port[1] && Number(port[1]) >= 1 && Number(port[1]) <= 65535;
  const host = /^net:(.+)$/.exec(p);
  return !!host && HOST.test(host[1]) && !/^\d+(\.\d+){3}$/.test(host[1]);
}

export function licenceAllowed(licence, allowed) {
  const names = licence.split(/\s+(?:AND|OR|WITH)\s+/);
  return names.length > 0 && names.every((n) => allowed.includes(n));
}

const sameSet = (a, b) => a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");

export function checkEntryAgainstZip(entry, zipBytes) {
  const problems = [];
  const hash = createHash("sha256").update(zipBytes).digest("hex");
  if (zipBytes.length !== entry.size) problems.push(`the download is ${zipBytes.length} bytes, the index says ${entry.size}`);
  if (zipBytes.length > MAX_ZIP) problems.push(`the download is bigger than ${MAX_ZIP >> 20} MB`);
  if (hash !== entry.sha256) problems.push(`the download's SHA-256 is ${hash}, the index says ${entry.sha256}`);
  if (problems.length) return problems;
  let files;
  try {
    files = readZip(zipBytes);
  } catch (e) {
    return [`the download cannot be read as a zip: ${e.message}`];
  }
  for (const f of files) {
    if (f.name.startsWith("/") || f.name.includes("\\") || f.name.includes(":") || f.name.split("/").includes("..")) problems.push(`the zip holds a file name that is not allowed: ${f.name}`);
  }
  const folders = new Set(files.map((f) => (f.name.includes("/") ? f.name.split("/")[0] : "")));
  const prefix = folders.size === 1 && !folders.has("") ? [...folders][0] + "/" : "";
  const manifestFile = files.find((f) => f.name === `${prefix}plugin.json`);
  if (!manifestFile) return [...problems, "the zip has no plugin.json"];
  let m;
  try {
    m = JSON.parse(manifestFile.data.toString("utf8"));
  } catch (e) {
    return [...problems, `plugin.json is not valid JSON: ${e.message}`];
  }
  for (const k of ["id", "kind", "version", "licence", "minGlossa"]) {
    const field = k === "licence" ? "licence" : k;
    if (m[field] !== entry[k]) problems.push(`plugin.json says ${k} ${JSON.stringify(m[field])}, the index says ${JSON.stringify(entry[k])}`);
  }
  if (m.name !== entry.name) problems.push(`plugin.json says name ${JSON.stringify(m.name)}, the index says ${JSON.stringify(entry.name)}`);
  if (!Array.isArray(m.permissions ?? []) || !sameSet(m.permissions ?? [], entry.permissions)) {
    problems.push(`plugin.json asks for [${(m.permissions ?? []).join(", ")}], the index says [${entry.permissions.join(", ")}]`);
  }
  return problems;
}

export async function checkIndex({ indexPath, assetsDir, fetchFn = fetch }) {
  const problems = [];
  const say = (where, msg) => problems.push(`${where}: ${msg}`);
  let index;
  try {
    index = JSON.parse(readFileSync(indexPath, "utf8"));
  } catch (e) {
    return [`${basename(indexPath)}: cannot be read as JSON (${e.message})`];
  }
  const schema = JSON.parse(readFileSync(join(root, "index.schema.json"), "utf8"));
  for (const msg of validate(schema, index)) problems.push(msg);
  const allowed = JSON.parse(readFileSync(join(root, "allowed-licences.json"), "utf8")).licences;
  const seen = new Set();
  for (const [i, e] of (Array.isArray(index?.plugins) ? index.plugins : []).entries()) {
    if (!e || typeof e !== "object") continue;
    const where = typeof e.id === "string" ? e.id : `plugins[${i}]`;
    if (seen.has(e.id)) say(where, "the id is listed twice");
    seen.add(e.id);
    if (typeof e.licence === "string" && !licenceAllowed(e.licence, allowed)) say(where, `the licence ${e.licence} is not on the list of allowed licences (allowed-licences.json)`);
    for (const p of Array.isArray(e.permissions) ? e.permissions : []) if (!knownPermission(p)) say(where, `${JSON.stringify(p)} is not a permission Glossa knows`);
    if (e.kind === "theme" && Array.isArray(e.permissions) && e.permissions.length) say(where, "a theme asks for no permissions");
    if (typeof e.url !== "string" || typeof e.sha256 !== "string" || !Number.isInteger(e.size)) continue;
    let bytes;
    try {
      if (assetsDir) {
        const file = join(assetsDir, decodeURIComponent(e.url.split("/").pop()));
        if (!existsSync(file)) { say(where, `no local copy of the download at ${file}`); continue; }
        bytes = readFileSync(file);
      } else {
        const res = await fetchFn(e.url, { redirect: "follow" });
        if (!res.ok) { say(where, `the download answered ${res.status}`); continue; }
        bytes = Buffer.from(await res.arrayBuffer());
      }
    } catch (err) {
      say(where, `the download failed: ${err.message}`);
      continue;
    }
    for (const msg of checkEntryAgainstZip(e, bytes)) say(where, msg);
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const problems = await checkIndex({ indexPath: resolve(opt("--index") ?? join(root, "index.json")), assetsDir: opt("--assets") ? resolve(opt("--assets")) : undefined });
  if (problems.length) {
    for (const p of problems) console.error(`problem: ${p}`);
    console.error(`${problems.length} problem${problems.length === 1 ? "" : "s"} found.`);
    process.exit(1);
  }
  console.log("The index is fine.");
}
