// node --test scripts/projects.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildProjects, description, displayName, firstH1, renderTable, replaceBlock, selectRepos, textProblems,
} from "./projects.mjs";

const repo = (name, extra = {}) => ({
  name,
  visibility: "public",
  private: false,
  archived: false,
  fork: false,
  stargazers_count: 0,
  created_at: "2026-12-01T00:00:00Z",
  html_url: `https://github.com/getbananalabs/${name}`,
  description: `About ${name}.`,
  ...extra,
});

test("keeps only public, active, own repositories outside the exclude list", () => {
  const names = selectRepos([
    repo("ok"),
    repo(".github"),
    repo("boardherald-mcp"),
    repo("old", { archived: true }),
    repo("copy", { fork: true }),
    repo("secret", { visibility: "private", private: true }),
  ]).map((r) => r.name);
  assert.deepEqual(names, ["ok"]);
});

test("orders by stars, then newest, then name", () => {
  const names = selectRepos([
    repo("b-old", { created_at: "2026-01-01T00:00:00Z" }),
    repo("a-new", { created_at: "2026-06-01T00:00:00Z" }),
    repo("starred", { stargazers_count: 3, created_at: "2025-01-01T00:00:00Z" }),
    repo("a-same", { created_at: "2026-01-01T00:00:00Z" }),
  ]).map((r) => r.name);
  assert.deepEqual(names, ["starred", "a-new", "a-same", "b-old"]);
});

test("display name comes from a short H1, then the map, then the repository name", () => {
  assert.equal(firstH1("<p><img alt='x'></p>\n\n# CTEK CS ONE\n\ntext"), "CTEK CS ONE");
  assert.equal(firstH1("Lights\n======\n"), "Lights");
  assert.equal(firstH1('<h1 align="center"><b>ZBT-2</b> Light</h1>'), "ZBT-2 Light");
  assert.equal(firstH1("```\n# not a heading\n```\n## Install"), null);
  assert.equal(firstH1(`# ${"x".repeat(41)}`), null);
  assert.equal(displayName(repo("zbt2-light"), "## Install"), "ZBT-2 Light");
  assert.equal(displayName(repo("zbt2-light"), "# Own Title"), "Own Title");
  assert.equal(displayName(repo("new-thing"), ""), "new-thing");
});

test("description ends with a full stop", () => {
  assert.equal(description(repo("a", { description: "Shows the state of your home" })), "Shows the state of your home.");
  assert.equal(description(repo("a", { description: "Moves a site with BananaMigrator." })), "Moves a site with BananaMigrator.");
  assert.equal(description(repo("a", { description: null })), "");
});

test("text rules", () => {
  assert.deepEqual(textProblems("Plugins from Banana Labs. BananaMigrator. moves a site."), []);
  assert.equal(textProblems("Bridge \u2014 connect it").length, 1);
  assert.equal(textProblems("One \u00B7 two").length, 1);
  assert.equal(textProblems("And more\u2026").length, 1);
  assert.deepEqual(textProblems("Works with BananaPay and BoardHerald."), ['"BananaPay" without its trailing dot']);
});

test("a bad description stops the run instead of writing", () => {
  assert.throws(() => buildProjects([repo("a", { description: "Bridge \u2014 connect" })], {}), /em dash/);
  assert.throws(() => buildProjects([repo("a", { description: "" })], {}), /no description/);
  assert.throws(() => buildProjects([], {}), /no public projects/);
});

test("rewrites only the block between the markers", () => {
  const table = renderTable([{ name: "A|B", description: "One | two.", url: "https://example.com" }]);
  assert.equal(table, "| Project | What it does |\n|---|---|\n| [**A\\|B**](https://example.com) | One \\| two. |");
  const readme = "intro\n\n<!-- projects:start -->\nold\n<!-- projects:end -->\n\noutro\n";
  assert.equal(replaceBlock(readme, "T"), "intro\n\n<!-- projects:start -->\n\nT\n\n<!-- projects:end -->\n\noutro\n");
  assert.throws(() => replaceBlock("no markers", "T"), /exactly one/);
  assert.throws(() => replaceBlock("<!-- projects:end --><!-- projects:start -->", "T"), /exactly one/);
});
