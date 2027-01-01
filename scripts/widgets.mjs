#!/usr/bin/env node
// Draws the pictures of the profile README as SVG: the devices with a new job,
// and the latest releases next to the languages of the public projects.
//
//   node scripts/widgets.mjs --out <folder>
//
// GITHUB_TOKEN is used when set, only to raise the API rate limit.
//
// Every picture comes in a wide version and a narrow one for phones. Nothing
// is written unless all the data arrived, so a failed run keeps the old
// pictures. No dependencies: Node 20 or newer.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { api, buildProjects, fetchRepos, ORG, selectRepos } from "./projects.mjs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const COLOR = { white: "#f5f5f7", text: "#dcdae1", gray: "#a5a2ac", dim: "#8f8c96", gold: "#ffc86e", line: "#2a2a2e" };
const LANGUAGE_COLORS = ["#ffc86e", "#d99a45", "#a8752f", "#765426"];
const OTHER_COLOR = "#45444b";
const MAX_RELEASES = 4;

// "made" is when the model came out, "hired" when the new job was first shown
// in public. Both are dates of the kind 2026-12-31.
export const DEVICES = [
  {
    name: "Kindle Voyage", was: "An e-reader from 2014", job: "Weather panel", made: "2014-10-21", hired: "2026-12-31",
    icon: '<rect x="2" y="1" width="26" height="36" rx="3.5" fill="none" stroke="#a5a2ac" stroke-width="2"/><rect x="6" y="5.5" width="18" height="24" rx="1" fill="#e4e2dc"/>',
  },
  {
    name: "Alcatel U3", was: "A phone from 2018", job: "Monitor for a Mac", made: "2018-07-01", hired: "2026-12-31",
    icon: '<rect x="5" y="1" width="20" height="36" rx="4" fill="none" stroke="#a5a2ac" stroke-width="2"/><rect x="8.5" y="6" width="13" height="26" rx="1" fill="#ffc86e"/>',
  },
  {
    name: "CHiQ U43QM8V", was: "A TV from 2023", job: "Ad-free home screen, no bloatware", made: "2023-07-01", hired: "2026-11-19",
    icon: '<rect x="-2" y="7" width="34" height="20" rx="1" fill="#26262b" stroke="#a5a2ac" stroke-width="1.5"/><path d="M2 27.500l-3.500 4M28 27.500l3.500 4" stroke="#a5a2ac" stroke-width="2" stroke-linecap="round"/><rect x="2" y="11" width="7.500" height="5" rx="1" fill="#ffc86e"/><rect x="11.250" y="11" width="7.500" height="5" rx="1" fill="#77747e"/><rect x="20.500" y="11" width="7.500" height="5" rx="1" fill="#77747e"/>',
  },
  {
    name: "Connect ZBT-2", was: "A Zigbee adapter from 2025", job: "Status light for the home", made: "2025-11-19", hired: "2026-12-21",
    icon: '<path d="M12.500 11h5l1 18h-7z" fill="#d8d3c4"/><rect x="12" y="2" width="6" height="9" rx="1.5" fill="#ffb000"/><rect x="5" y="29" width="20" height="7" rx="3" fill="#d8d3c4"/>',
  },
];

const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const round = (number) => Number(number.toFixed(2));
export const shortDate = (date) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;

function text(x, y, size, color, weight, content, { end = false, spacing = 0 } = {}) {
  const extra = (end ? ' text-anchor="end"' : "") + (spacing ? ` letter-spacing="${spacing}"` : "");
  return `<text x="${round(x)}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}"${extra}>${escape(content)}</text>`;
}

function card(width, height, label, content, font) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(label)}">
<style>@font-face{font-family:Geist;src:url(data:font/woff;base64,${font});font-weight:400 600}text{font-family:Geist,sans-serif}</style>
<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="14" fill="#111113" stroke="${COLOR.line}"/>
${content}
</svg>
`;
}

const quarter = (date) => Number(date.slice(0, 4)) * 4 + Math.floor((Number(date.slice(5, 7)) - 1) / 3);
export const daysSince = (date, today) => Math.round((Date.parse(today) - Date.parse(date)) / 864e5) + 1;

// One block is a quarter of a year: brown for the first job, gold for the new one.
export function drawDevices(devices, today, narrow, font) {
  const width = narrow ? 420 : 848;
  const edge = narrow ? 28 : 44;
  const rowHeight = narrow ? 118 : 88;
  const first = Math.min(...devices.map((d) => quarter(d.made)));
  const blocks = quarter(today) - first + 1;
  const step = (width - 2 * edge) / blocks;
  const parts = [text(edge, 54, narrow ? 22 : 24, COLOR.white, 600, "Devices with a new job", { spacing: -0.4 })];
  if (!narrow) parts.push(text(width - edge, 54, 15, COLOR.dim, 400, "One block is three months", { end: true }));

  devices.forEach((device, row) => {
    const top = 82 + row * rowHeight;
    const days = daysSince(device.hired, today);
    const since = `on the job for ${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}`;
    parts.push(
      `<g transform="translate(${edge} ${top})">${device.icon}</g>`,
      text(edge + 44, top + 16, 17, COLOR.white, 600, device.name),
      text(edge + 44, top + 36, 15, COLOR.dim, 400, device.was),
      text(narrow ? edge : width - edge, top + (narrow ? 62 : 16), narrow ? 15 : 17, COLOR.gold, 600, device.job, { end: !narrow }),
      text(width - edge, top + (narrow ? 62 : 36), narrow ? 14 : 15, COLOR.dim, 400, narrow ? `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}` : since, { end: true }),
    );
    for (let i = 0; i < blocks; i++) {
      const color = first + i >= quarter(device.hired) ? COLOR.gold : first + i >= quarter(device.made) ? "#5b432a" : "#1d1d21";
      parts.push(`<rect x="${round(edge + i * step)}" y="${top + (narrow ? 74 : 48)}" width="${round(step - (narrow ? 2 : 4))}" height="14" rx="2" fill="${color}"/>`);
    }
  });

  const bottom = 82 + devices.length * rowHeight;
  const every = (narrow ? 4 : 2) * Math.max(1, Math.round(blocks / 56));
  for (let year = Math.ceil(first / 4 / every) * every; (year * 4 - first) * step < width - 2 * edge - 30; year += every) {
    parts.push(text(edge + (year * 4 - first) * step, bottom + 8, 13, COLOR.dim, 400, String(year)));
  }
  const label = `Devices with a new job: ${devices.map((d) => `${d.name}, ${d.job}`).join("; ")}`;
  return card(width, bottom + 40, label, parts.join("\n"), font);
}

// The four largest languages, and the rest together.
export function shares(byLanguage) {
  const sorted = Object.entries(byLanguage).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((sum, [, bytes]) => sum + bytes, 0);
  const rest = sorted.slice(LANGUAGE_COLORS.length).reduce((sum, [, bytes]) => sum + bytes, 0);
  const main = sorted.slice(0, LANGUAGE_COLORS.length).map(([name, bytes], i) => ({ name, share: bytes / total, color: LANGUAGE_COLORS[i] }));
  return rest ? [...main, { name: "Other", share: rest / total, color: OTHER_COLOR }] : main;
}

function drawReleases(releases, x, y, width) {
  return [
    text(x, y, 18, COLOR.white, 600, "Latest releases"),
    ...releases.flatMap(({ name, version, date }, i) => {
      const line = y + 38 + i * 33;
      return [
        text(x, line, 16, COLOR.text, 400, name),
        text(x + width - 62, line, 16, COLOR.gold, 500, version, { end: true }),
        text(x + width, line, 15, COLOR.dim, 400, shortDate(date), { end: true }),
      ];
    }),
  ];
}

function drawLanguages(languages, x, y, width) {
  const parts = [text(x, y, 18, COLOR.white, 600, "Languages in these projects")];
  let position = x;
  languages.forEach(({ name, share, color }, i) => {
    const column = x + (i % 2) * (width / 2 + 6);
    const line = y + 66 + Math.floor(i / 2) * 33;
    parts.push(
      `<rect x="${round(position)}" y="${y + 22}" width="${round(Math.max(3, share * width - 3))}" height="10" rx="2" fill="${color}"/>`,
      `<circle cx="${round(column + 5)}" cy="${line - 5}" r="5" fill="${color}"/>`,
      text(column + 20, line, 16, COLOR.text, 400, name),
      text(column + width / 2 - 10, line, 15, COLOR.dim, 400, `${Math.round(share * 100)}%`, { end: true }),
    );
    position += share * width;
  });
  return parts;
}

export function drawProjects(releases, languages, narrow, font) {
  const label = `Latest releases: ${releases.map((r) => `${r.name} ${r.version}`).join(", ")}`;
  const parts = narrow
    ? [...drawReleases(releases, 28, 46, 364), `<path d="M28 208h364" stroke="${COLOR.line}"/>`, ...drawLanguages(languages, 28, 250, 364)]
    : [...drawReleases(releases, 44, 54, 366), `<path d="M437 36v150" stroke="${COLOR.line}"/>`, ...drawLanguages(languages, 464, 54, 340)];
  return narrow ? card(420, 420, label, parts.join("\n"), font) : card(848, 222, label, parts.join("\n"), font);
}

async function main(args) {
  const out = args[args.indexOf("--out") + 1];
  if (!args.includes("--out") || !out) throw new Error("Usage: node scripts/widgets.mjs --out <folder>");

  const repos = selectRepos(await fetchRepos());
  const [font, details] = await Promise.all([
    readFile(new URL("../assets/geist.woff", import.meta.url), "base64"),
    Promise.all(repos.map(async (repo) => ({
      readme: await api(`/repos/${ORG}/${repo.name}/readme`, "application/vnd.github.raw"),
      release: (await api(`/repos/${ORG}/${repo.name}/releases?per_page=10`)).find((r) => !r.draft && !r.prerelease),
      languages: await api(`/repos/${ORG}/${repo.name}/languages`),
    }))),
  ]);

  const projects = buildProjects(repos, Object.fromEntries(repos.map((repo, i) => [repo.name, details[i].readme])));
  const releases = details
    .map(({ release }, i) => release && { name: projects[i].name, version: release.tag_name.replace(/^v/, ""), date: release.published_at })
    .filter(Boolean)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_RELEASES);
  const bytes = {};
  for (const { languages } of details) for (const [name, count] of Object.entries(languages)) bytes[name] = (bytes[name] ?? 0) + count;

  const today = new Date().toISOString().slice(0, 10);
  const languages = shares(bytes);
  await mkdir(out, { recursive: true });
  await Promise.all([
    writeFile(`${out}/devices.svg`, drawDevices(DEVICES, today, false, font)),
    writeFile(`${out}/devices-mobile.svg`, drawDevices(DEVICES, today, true, font)),
    writeFile(`${out}/projects.svg`, drawProjects(releases, languages, false, font)),
    writeFile(`${out}/projects-mobile.svg`, drawProjects(releases, languages, true, font)),
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
