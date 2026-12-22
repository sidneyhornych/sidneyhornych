#!/usr/bin/env node
// Keeps the "Open source" table of a profile README in step with the public
// repositories of the getbananalabs organization.
//
//   node scripts/projects.mjs --readme <file>            rewrite the table
//   node scripts/projects.mjs --readme <file> --dry-run  print it, write nothing
//
// Only the lines between <!-- projects:start --> and <!-- projects:end -->
// are replaced. No dependencies: Node 20 or newer (global fetch). GITHUB_TOKEN
// is sent when set, only to raise the API rate limit; everything read here is
// public.
//
// The same file lives in getbananalabs/.github and sidneyhornych/sidneyhornych.
// Change both copies together.

import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const ORG = "getbananalabs";

// Repositories that never appear, even while public and not archived.
//   .github          the organization profile itself.
//   boardherald-mcp  being shut down. Remove this entry once the repository is
//                    archived; archived repositories are left out anyway.
export const EXCLUDE = new Set([".github", "boardherald-mcp"]);

// Display name, in this order: the first H1 of the repository README (when it
// is at most MAX_NAME characters), then this map, then the repository name.
// The READMEs open with an image instead of an H1, so the map carries the
// names today.
export const DISPLAY_NAMES = {
  "ctek-cs-one": "CTEK CS ONE",
  "zbt2-light": "ZBT-2 Light",
};
export const MAX_NAME = 40;

// Products of the family carry a trailing dot in every text a person reads.
export const DOTTED_PRODUCTS = [
  "BananaID", "BananaHR", "BananaPay", "BananaHouseHold", "BananaSign",
  "BananaHelpdesk", "BananaOffice", "BananaMigrator", "BoardHerald",
];

const START = "<!-- projects:start -->";
const END = "<!-- projects:end -->";

// Order: most stars first, then the newest project, then by name. Pushes do
// not reorder the table, so it only changes when the projects do.
export function selectRepos(repos) {
  return repos
    .filter((r) => r.visibility === "public" && !r.private && !r.archived && !r.fork && !r.disabled)
    .filter((r) => !EXCLUDE.has(r.name))
    .sort((a, b) =>
      (b.stargazers_count ?? 0) - (a.stargazers_count ?? 0) ||
      Date.parse(b.created_at) - Date.parse(a.created_at) ||
      a.name.localeCompare(b.name));
}

function plain(text) {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+#+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function firstH1(markdown) {
  const text = markdown
    .replace(/\r\n/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^(```|~~~)[\s\S]*?^\1/gm, "");
  const found = [
    /^# +(.+)$/m.exec(text),
    /^([^\n<>|].*)\n=+[ \t]*$/m.exec(text),
    /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(text),
  ].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  if (!found) return null;
  const name = plain(found[1]);
  return name && name.length <= MAX_NAME ? name : null;
}

export function displayName(repo, readme) {
  return firstH1(readme ?? "") ?? DISPLAY_NAMES[repo.name] ?? repo.name;
}

export function description(repo) {
  const text = (repo.description ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export function textProblems(text) {
  const problems = [];
  if (text.includes("\u2014")) problems.push("em dash (use an en dash or a comma)");
  if (text.includes("\u00B7")) problems.push("middle dot as a separator");
  if (/\u2026|\.\.\./.test(text)) problems.push("ellipsis");
  const undotted = new RegExp(`\\b(${DOTTED_PRODUCTS.join("|")})\\b(?!\\.)`, "g");
  for (const [, name] of text.matchAll(undotted)) problems.push(`"${name}" without its trailing dot`);
  return problems;
}

const cell = (text) => text.replace(/\|/g, "\\|");

export function renderTable(projects) {
  return [
    "| Project | What it does |",
    "|---|---|",
    ...projects.map((p) => `| [**${cell(p.name)}**](${p.url}) | ${cell(p.description)} |`),
  ].join("\n");
}

export function replaceBlock(readme, table) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < 0 || end < start || readme.indexOf(START, start + 1) >= 0 || readme.indexOf(END, end + 1) >= 0) {
    throw new Error(`The README needs exactly one ${START} followed by one ${END}.`);
  }
  return `${readme.slice(0, start)}${START}\n\n${table}\n\n${readme.slice(end)}`;
}

// Fails instead of writing a partial table: a project without a description
// or with text that breaks the rules stops the run, and the README stays as it is.
export function buildProjects(repos, readmes) {
  const problems = [];
  const projects = selectRepos(repos).map((repo) => {
    const project = {
      name: displayName(repo, readmes[repo.name]),
      description: description(repo),
      url: repo.html_url,
    };
    if (!project.description) problems.push(`${repo.name}: no description on GitHub`);
    for (const p of textProblems(`${project.name} ${project.description}`)) problems.push(`${repo.name}: ${p}`);
    return project;
  });
  if (!projects.length) problems.push(`no public projects found in ${ORG}`);
  if (problems.length) throw new Error(`Table not updated:\n  ${problems.join("\n  ")}`);
  return projects;
}

async function api(path, accept = "application/vnd.github+json") {
  const headers = { Accept: accept, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "profile-projects" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (res.status === 404 && accept.endsWith(".raw")) return "";
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status} ${res.statusText}`);
  return accept.endsWith(".raw") ? res.text() : res.json();
}

async function fetchRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await api(`/orgs/${ORG}/repos?type=public&per_page=100&page=${page}`);
    repos.push(...batch);
    if (batch.length < 100) return repos;
  }
}

async function main(args) {
  const at = args.indexOf("--readme");
  const file = at >= 0 ? args[at + 1] : null;
  if (!file) throw new Error("Usage: node scripts/projects.mjs --readme <file> [--dry-run]");
  const dryRun = args.includes("--dry-run");

  const repos = await fetchRepos();
  const readmes = {};
  for (const repo of selectRepos(repos)) {
    readmes[repo.name] = await api(`/repos/${ORG}/${repo.name}/readme`, "application/vnd.github.raw");
  }
  const table = renderTable(buildProjects(repos, readmes));
  const before = await readFile(file, "utf8");
  const after = replaceBlock(before, table);

  if (dryRun) {
    console.log(table);
    console.log(after === before ? "\nNo change." : `\n${file} would change.`);
  } else if (after !== before) {
    await writeFile(file, after);
    console.log(`${file} updated.`);
  } else {
    console.log("No change.");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
