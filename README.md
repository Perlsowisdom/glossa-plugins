# Glossa plugins and themes

The store behind Settings → Plugins → "Browse plugins and themes" in [Glossa](https://github.com/Perlsowisdom/glossa),
a free Bible study app. This repository holds one file that matters, `index.json`, and the tools that check it.

**Nothing is listed without a person reviewing it.** Every addition and every update comes by pull request, a
maintainer reads the plugin before merging, and Glossa shows what is listed here and nothing else. Glossa pins each
download to the SHA-256 in the reviewed index, so a file that changes after review is refused.

## What is in the index

`index.json` follows `index.schema.json`. It has a `format` number (now 1) and a list of `plugins`; each entry has:

| Field | Meaning |
|---|---|
| `id`, `name`, `kind` | The plugin's id, its name, and `connection`, `tool`, `sync` or `theme`. |
| `version`, `minGlossa` | Its version, and the oldest Glossa that can run it. |
| `author`, `licence` | Who wrote it, and its licence as an SPDX name. |
| `description` | One line saying what it does. |
| `permissions` | What it asks for, exactly as in its `plugin.json`. A theme asks for nothing. |
| `url`, `sha256`, `size` | Where its release file is (a `.zip` attached to a GitHub release), the file's SHA-256, and its size in bytes. |

## How to submit a plugin or theme

1. Write it and test it in Glossa with Settings → Plugins → "Install from file". New to plugins? Follow the
   [tutorial](https://github.com/Perlsowisdom/glossa/blob/main/docs/plugin-tutorial.md). The
   [reference](https://github.com/Perlsowisdom/glossa/blob/main/docs/plugins.md), the
   [handbook](https://github.com/Perlsowisdom/glossa/blob/main/docs/plugin-handbook.md) and the
   [theme guide](https://github.com/Perlsowisdom/glossa/blob/main/docs/themes.md) cover the rest.
2. Pack it: `node scripts/pack.mjs path/to/your-plugin`. This zips the folder the same way every time and prints the
   SHA-256 and the size.
3. Put that zip on a release of your own repository (a public GitHub release), so its address looks like
   `https://github.com/you/your-plugin/releases/download/v1.0.0/your-plugin-1.0.0.zip`.
4. Open a pull request here that adds your entry to `index.json`. The first time, sign the contributor agreement
   (`CLA.md`) by commenting `I have read the CLA Document and I hereby sign the CLA` on the pull request. Its `id`, `name`, `kind`, `version`, `licence`,
   `minGlossa` and `permissions` must match your `plugin.json`.
5. A free check runs on the pull request: the index against the schema, the licence against
   `allowed-licences.json`, every permission against the ones Glossa knows, and the download's size and SHA-256.
   You can run it yourself first: `node scripts/check.mjs`. With `--assets some-folder` it reads your zip from that
   folder instead of downloading it.
6. A maintainer reviews the code and the permissions, and merges when it is fine. To update, change your entry
   (new version, URL, hash, size) in a new pull request. An update that asks for more permissions asks the person again.

Licences: only OSI-approved licences are listed, permissive ones preferred. The list is `allowed-licences.json`.

## Making the sample release

`themes/sample-slate` is a small example theme. Its release file is made with
`node scripts/pack.mjs themes/sample-slate`, which must print the SHA-256 and size that `index.json` lists; attach the zip
to a release tagged `sample-slate-1.0.0`.

## Licence

This repository (the index, the checker and the scripts) is Apache-2.0: see `LICENSE`. Before 17 December 2026 it was
MIT, and copies taken before then stay available under MIT. Each plugin and theme keeps its own licence, given in
its entry, from the list in `allowed-licences.json`.

Contributions need a signed contributor agreement: see `CLA.md`. A free check (CLA Assistant Lite, using only
`GITHUB_TOKEN`) asks for it on each pull request.
