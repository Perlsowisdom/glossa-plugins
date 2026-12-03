// Zips a plugin or theme folder reproducibly and prints its SHA-256 and size, ready for index.json.
//
//   node scripts/pack.mjs themes/sample-slate [out.zip]
//
// The zip holds the folder's files at its top level (plugin.json at the root). Files are sorted, stored without
// compression, and given a fixed time, so packing the same folder twice gives the same bytes. Folders and files
// that start with a dot, node_modules and links are left out.

import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { writeZip } from "./zip.mjs";

function collect(dir, prefix = "") {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith(".") || name === "node_modules") continue;
    const full = join(dir, name);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) throw new Error(`${prefix}${name} is a link, which a plugin may not hold`);
    if (st.isDirectory()) out.push(...collect(full, `${prefix}${name}/`));
    else if (st.isFile()) out.push({ name: `${prefix}${name}`, data: readFileSync(full) });
  }
  return out;
}

export function pack(folder) {
  const files = collect(folder);
  if (!files.some((f) => f.name === "plugin.json")) throw new Error(`${folder} has no plugin.json`);
  const zip = writeZip(files);
  return { zip, sha256: createHash("sha256").update(zip).digest("hex"), size: zip.length };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const [folder, out] = process.argv.slice(2);
  if (!folder) {
    console.error("Usage: node scripts/pack.mjs <plugin folder> [out.zip]");
    process.exit(2);
  }
  try {
    const r = pack(folder);
    const target = out ?? `${basename(resolve(folder))}.zip`;
    writeFileSync(target, r.zip);
    console.log(`${target}\nsha256 ${r.sha256}\nsize   ${r.size}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
