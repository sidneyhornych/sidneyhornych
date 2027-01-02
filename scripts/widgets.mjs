#!/usr/bin/env node
// Draws the pictures of the profile README as SVG: the devices with a new job,
// how much faster an old tablet became,
// and the languages of the public projects next to those of the other ones.
//
//   node scripts/widgets.mjs --out <folder>
//
// GITHUB_TOKEN is used when set, only to raise the API rate limit.
//
// The other projects are private, so their shares are measured separately and
// kept in assets/other-languages.json. Copied pages and libraries are left out.
//
// Every picture comes in a wide version and a narrow one for phones. Nothing
// is written unless all the data arrived, so a failed run keeps the old
// pictures. No dependencies: Node 20 or newer.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { api, fetchRepos, ORG, selectRepos } from "./projects.mjs";

const COLOR = { white: "#f5f5f7", text: "#dcdae1", gray: "#a5a2ac", dim: "#8f8c96", gold: "#ffc86e", line: "#2a2a2e" };
const MAX_LANGUAGES = 4;
// A language has the same color in both charts.
const LANGUAGE_COLORS = {
  Python: "#ffc86e", JavaScript: "#d99a45", Lua: "#a8752f", Java: "#765426",
  TypeScript: "#6fa9dc", CSS: "#3f6c96", HTML: "#8c7fb5", Swift: "#c9694f", Shell: "#7f9a6a",
};
const UNKNOWN_COLOR = "#8a8791";
const OTHER_COLOR = "#45444b";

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
    name: "Lenovo Tab M10", was: "A tablet from 2020", job: "Home dashboard", made: "2020-03-17", hired: "2027-01-02",
    icon: '<rect x="2" y="1" width="26" height="36" rx="3.5" fill="none" stroke="#a5a2ac" stroke-width="2"/><rect x="6" y="5" width="8" height="8" rx="1.5" fill="#ffc86e"/><rect x="16" y="5" width="8" height="8" rx="1.5" fill="#77747e"/><rect x="6" y="15" width="18" height="8" rx="1.5" fill="#77747e"/><rect x="6" y="25" width="8" height="8" rx="1.5" fill="#77747e"/><rect x="16" y="25" width="8" height="8" rx="1.5" fill="#ffc86e"/>',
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

// The Lenovo tablet before and after the cleanup, measured on the tablet itself.
// "load" and "freeze" are averages of 5 runs before and 6 after, the other two
// are short single measurements.
export const SPEEDUP = [
  { name: "Screen redraws when idle", before: "365 in 8 s", after: "27 in 8 s", left: 27 / 365 },
  { name: "Processor time when idle", before: "121 s a minute", after: "26 s a minute", left: 26 / 121 },
  { name: "Longest freeze while loading", before: "2.4 s", after: "1.1 s", left: 1.1 / 2.35 },
  { name: "Time to load the dashboard", before: "8.1 s", after: "5.4 s", left: 5.43 / 8.1 },
];

const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const round = (number) => Number(number.toFixed(2));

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

// The whole bar is the value before, the gold part is what is left of it.
export function drawSpeedup(rows, narrow, font) {
  const width = narrow ? 420 : 848;
  const edge = narrow ? 28 : 44;
  const rowHeight = narrow ? 86 : 70;
  const less = (row) => `${Math.round((1 - row.left) * 100)}% less`;
  const parts = [text(edge, 54, narrow ? 22 : 24, COLOR.white, 600, "An old tablet, made faster", { spacing: -0.4 })];
  if (!narrow) parts.push(text(width - edge, 54, 15, COLOR.dim, 400, "Lenovo Tab M10, before and after", { end: true }));
  rows.forEach((row, i) => {
    const top = 98 + i * rowHeight;
    const values = `${row.before} before, ${row.after} now`;
    const bar = width - 2 * edge;
    parts.push(
      text(edge, top, 17, COLOR.white, 600, row.name),
      text(width - edge, top, 17, COLOR.gold, 600, less(row), { end: true }),
      narrow ? text(edge, top + 21, 14, COLOR.dim, 400, values) : text(edge + 270, top, 15, COLOR.dim, 400, values),
      `<rect x="${edge}" y="${top + (narrow ? 34 : 15)}" width="${bar}" height="14" rx="2" fill="#5b432a"/>`,
      `<rect x="${edge}" y="${top + (narrow ? 34 : 15)}" width="${round(bar * row.left)}" height="14" rx="2" fill="${COLOR.gold}"/>`,
    );
  });
  const label = `An old tablet, made faster: ${rows.map((row) => `${row.name}, ${less(row)}`).join("; ")}`;
  return card(width, 98 + rows.length * rowHeight - (narrow ? 10 : 12), label, parts.join("\n"), font);
}

// The four largest languages, and the rest together.
export function shares(byLanguage) {
  const sorted = Object.entries(byLanguage).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((sum, [, bytes]) => sum + bytes, 0);
  const rest = sorted.slice(MAX_LANGUAGES).reduce((sum, [, bytes]) => sum + bytes, 0);
  const main = sorted.slice(0, MAX_LANGUAGES).map(([name, bytes]) => ({ name, share: bytes / total, color: LANGUAGE_COLORS[name] ?? UNKNOWN_COLOR }));
  return rest ? [...main, { name: "Other", share: rest / total, color: OTHER_COLOR }] : main;
}

function drawLanguages(title, languages, x, y, width) {
  const parts = [text(x, y, 18, COLOR.white, 600, title)];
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

export function drawProjects(languages, others, narrow, font) {
  const [here, elsewhere] = ["Languages in these projects", "Languages in my other projects"];
  const list = (items) => items.map(({ name, share }) => `${name} ${Math.round(share * 100)}%`).join(", ");
  const label = `${here}: ${list(languages)}. ${elsewhere}: ${list(others)}`;
  const parts = narrow
    ? [...drawLanguages(here, languages, 28, 46, 364), `<path d="M28 208h364" stroke="${COLOR.line}"/>`, ...drawLanguages(elsewhere, others, 28, 250, 364)]
    : [...drawLanguages(here, languages, 44, 54, 350), `<path d="M424 36v150" stroke="${COLOR.line}"/>`, ...drawLanguages(elsewhere, others, 454, 54, 350)];
  return narrow ? card(420, 420, label, parts.join("\n"), font) : card(848, 222, label, parts.join("\n"), font);
}

async function main(args) {
  const out = args[args.indexOf("--out") + 1];
  if (!args.includes("--out") || !out) throw new Error("Usage: node scripts/widgets.mjs --out <folder>");

  const repos = selectRepos(await fetchRepos());
  const [font, others, details] = await Promise.all([
    readFile(new URL("../assets/geist.woff", import.meta.url), "base64"),
    readFile(new URL("../assets/other-languages.json", import.meta.url), "utf8"),
    Promise.all(repos.map((repo) => api(`/repos/${ORG}/${repo.name}/languages`))),
  ]);

  const bytes = {};
  for (const languages of details) for (const [name, count] of Object.entries(languages)) bytes[name] = (bytes[name] ?? 0) + count;

  const today = new Date().toISOString().slice(0, 10);
  const languages = shares(bytes);
  const otherLanguages = shares(JSON.parse(others).shares);
  await mkdir(out, { recursive: true });
  await Promise.all([
    writeFile(`${out}/devices.svg`, drawDevices(DEVICES, today, false, font)),
    writeFile(`${out}/devices-mobile.svg`, drawDevices(DEVICES, today, true, font)),
    writeFile(`${out}/speedup.svg`, drawSpeedup(SPEEDUP, false, font)),
    writeFile(`${out}/speedup-mobile.svg`, drawSpeedup(SPEEDUP, true, font)),
    writeFile(`${out}/projects.svg`, drawProjects(languages, otherLanguages, false, font)),
    writeFile(`${out}/projects-mobile.svg`, drawProjects(languages, otherLanguages, true, font)),
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
