// Writes a test run as Markdown for the job's summary page on GitHub: every
// test by name, grouped by package and file, so the run reads as a list of
// what the product is checked to do.
//
//   node .github/scripts/test-report.mjs "Unit tests" unit.json >> "$GITHUB_STEP_SUMMARY"
//
// It reads every `test-results/<file>` that Vitest's JSON reporter wrote under
// apps/, packages/ and tests/. A summary page holds 1 MB, far more than this.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const [title = "Tests", file = "unit.json", ...flags] = process.argv.slice(2);
const open = flags.includes("--open");
const root = process.cwd();

const reports = ["apps", "packages", "tests"]
  .flatMap((group) =>
    existsSync(join(root, group))
      ? readdirSync(join(root, group)).map((name) => join(root, group, name))
      : [],
  )
  .map((dir) => ({ dir, path: join(dir, "test-results", file) }))
  .filter(({ path }) => existsSync(path));

const escape = (text) => text.replace(/[<>&|]/g, (c) => `&#${String(c.charCodeAt(0))};`);
const MARK = { passed: "✅", failed: "❌" };

let passed = 0;
let failed = 0;
let skipped = 0;
const sections = [];
const failures = [];

for (const { dir, path } of reports) {
  const run = JSON.parse(readFileSync(path, "utf8"));
  const name = relative(root, dir);
  const lines = [];
  let ok = 0;
  let bad = 0;
  for (const suite of [...run.testResults].sort((a, b) => a.name.localeCompare(b.name))) {
    lines.push("", `**${escape(relative(dir, suite.name))}**`, "");
    let group = "";
    for (const test of suite.assertionResults) {
      const under = test.ancestorTitles.join(" › ");
      if (under !== group) {
        group = under;
        if (group !== "") lines.push(`- ${escape(group)}`);
      }
      const indent = group === "" ? "" : "  ";
      lines.push(`${indent}- ${MARK[test.status] ?? "⏭️"} ${escape(test.title)}`);
      if (test.status === "passed") ok += 1;
      else if (test.status === "failed") {
        bad += 1;
        failures.push(`- ❌ \`${name}\` ${escape(test.fullName)}`);
      } else skipped += 1;
    }
  }
  passed += ok;
  failed += bad;
  const count = bad === 0 ? `${String(ok)} passed` : `${String(bad)} failed, ${String(ok)} passed`;
  sections.push(
    `<details${open || bad > 0 ? " open" : ""}><summary><b>${name}</b>: ${count}</summary>`,
    ...lines,
    "",
    "</details>",
    "",
  );
}

const total = [
  failed === 0
    ? `✅ ${String(passed)} passed`
    : `❌ ${String(failed)} failed, ${String(passed)} passed`,
  ...(skipped === 0 ? [] : [`${String(skipped)} skipped`]),
].join(", ");

console.log(`## ${title}: ${reports.length === 0 ? "no results were written" : total}\n`);
if (failures.length > 0) console.log(`${failures.join("\n")}\n`);
console.log(sections.join("\n"));
