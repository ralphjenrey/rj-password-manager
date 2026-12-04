#!/usr/bin/env node
// Cut a release: pnpm release 1.2.3
// Sets the version in package.json and extension/package.json, checks CHANGELOG.md has a section
// for it, then commits and tags v1.2.3. Pushing the tag (git push --follow-tags) builds and
// publishes the GitHub release (.github/workflows/release.yml).
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

const version = process.argv[2]?.replace(/^v/, "")
const fail = (msg) => {
  console.error(`release: ${msg}`)
  process.exit(1)
}
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim()

if (!version || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) fail("usage: pnpm release <x.y.z>")
if (git("status", "--porcelain").split("\n").some((l) => l && !/CHANGELOG\.md$/.test(l)))
  fail("commit or stash your changes first (only CHANGELOG.md may be changed)")
if (git("tag", "--list", `v${version}`)) fail(`tag v${version} already exists`)

const changelog = readFileSync("CHANGELOG.md", "utf8")
if (!new RegExp(`^## \\[${version.replace(/\./g, "\\.")}\\] - \\d{4}-\\d{2}-\\d{2}`, "m").test(changelog))
  fail(`CHANGELOG.md needs a "## [${version}] - YYYY-MM-DD" section`)

for (const file of ["package.json", "extension/package.json"]) {
  const text = readFileSync(file, "utf8")
  const next = text.replace(/("version":\s*")[^"]+(")/, `$1${version}$2`)
  if (next === text && !text.includes(`"version": "${version}"`)) fail(`no version field in ${file}`)
  writeFileSync(file, next)
}

git("add", "package.json", "extension/package.json", "CHANGELOG.md")
if (git("diff", "--cached", "--name-only")) git("commit", "-m", `release: v${version}`)
git("tag", "-a", `v${version}`, "-m", `v${version}`)
console.log(`Tagged v${version}. Publish it with: git push --follow-tags`)
