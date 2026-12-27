// node load/chart.mjs         draws latency.svg from results.csv
// node load/chart.mjs index   draws index.svg from index-results.csv
import { readFileSync, writeFileSync } from "node:fs";

const CHARTS = {
  cache: {
    input: "results.csv",
    output: "latency.svg",
    versions: [
      { key: "baseline", label: "Apollo + Express", color: "#00b894" },
      { key: "nocache", label: "Fastify, no cache", color: "#f47230" },
      { key: "final", label: "Fastify with cache", color: "#257de0" },
    ],
    compare: { before: "nocache", after: "final", labels: ["no cache", "with cache"], subject: "caching", only: "cache" },
  },
  index: {
    input: "index-results.csv",
    output: "index.svg",
    versions: [
      { key: "noindex", label: "No index", color: "#f47230" },
      { key: "index", label: "With index", color: "#257de0" },
    ],
    compare: { before: "noindex", after: "index", labels: ["no index", "with index"], subject: "the index", only: "index" },
  },
};
const { input, output, versions: VERSIONS, compare } = CHARTS[process.argv[2] ?? "cache"];
const [header, ...lines] = readFileSync(new URL(input, import.meta.url), "utf8").trim().split("\n");
const columns = header.split(",");
const rows = lines.map((line) => {
  const [version, ...numbers] = line.split(",");
  return { version, ...Object.fromEntries(numbers.map((value, i) => [columns[i + 1], Number(value)])) };
});

const PERCENTILES = [
  { key: "p50", title: "p50", note: "half of requests are faster" },
  { key: "p95", title: "p95", note: "95 of 100 are faster (dashed: pass limit)" },
  { key: "p99", title: "p99", note: "99 of 100 are faster" },
];
const LIMIT = 1000;
const INK = "#191919", MUTED = "#666666", GRID = "#e4e4e4";

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const passed = (row) => row.p95 < LIMIT && row.failed < 1;
const show = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : ms >= 10 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`);
const runs = (version, users) => rows.filter((row) => row.version === version && row.users === users);
const loads = [...new Set(rows.map((row) => row.users))].sort((a, b) => a - b);
const versions = VERSIONS.filter(({ key }) => rows.some((row) => row.version === key));

// The highest load that passed in every run, with every lower load passing too.
function handled(version) {
  let best = 0;
  for (const users of loads) {
    const found = runs(version, users);
    if (!found.length || !found.every(passed)) break;
    best = users;
  }
  return best;
}

const out = [];
const text = (x, y, value, { fill = MUTED, ...rest } = {}) =>
  out.push(
    `<text x="${x}" y="${y}" fill="${fill}" ${Object.entries(rest).map(([k, v]) => `${k}="${v}"`).join(" ")}>${value}</text>`,
  );
const line = (x1, y1, x2, y2, stroke = GRID, extra = "") =>
  out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" ${extra}/>`);
const heading = (y, title, note) => {
  text(24, y, title, { fill: INK, "font-size": 18, "font-weight": 600 });
  text(24, y + 20, note);
};
const W = 1080;

heading(36, "Users handled", "Highest load tested where p95 stayed under 1 second and under 1% of requests failed, in every run");
const best = Math.max(...versions.map(({ key }) => handled(key)), 1);
versions.forEach(({ key, label, color }, i) => {
  const y = 76 + i * 34, count = handled(key), width = (count / best) * 760;
  text(24, y + 16, label, { fill: INK });
  out.push(`<rect x="180" y="${y}" width="${Math.max(width, 2)}" height="24" rx="4" fill="${color}"/>`);
  text(188 + width, y + 17, count ? count.toLocaleString("en") : `under ${loads[0]}`, { fill: INK, "font-weight": 600 });
});

const TOP = 300, BOTTOM = 540, LEFT = 70, PANEL = 300, GAP = 38, MIN = 0.1, MAX = 20000;
const scale = (ms) => BOTTOM - ((Math.log10(Math.min(Math.max(ms, MIN), MAX)) + 1) / (Math.log10(MAX) + 1)) * (BOTTOM - TOP);
heading(216, "Latency vs users", "Log scale: each gridline is 10 times slower than the one below. Dots are single runs, lines join their averages.");
let legend = 24;
for (const { label, color } of versions) {
  line(legend, 258, legend + 20, 258, color, 'stroke-width="2"');
  out.push(`<circle cx="${legend + 10}" cy="258" r="4" fill="${color}"/>`);
  text(legend + 27, 262, label, { fill: INK });
  legend += 54 + label.length * 7;
}
PERCENTILES.forEach(({ key, title, note }, index) => {
  const left = LEFT + index * (PANEL + GAP);
  const x = (users) => left + (users / loads.at(-1)) * PANEL;
  out.push(
    `<text x="${left}" y="${TOP - 10}" fill="${MUTED}"><tspan fill="${INK}" font-weight="600" font-size="14">${title}</tspan>  ${note}</text>`,
  );
  for (const ms of [0.1, 1, 10, 100, 1000, 10000]) {
    line(left, scale(ms), left + PANEL, scale(ms));
    if (index === 0) text(left - 8, scale(ms) + 4, ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`, { "text-anchor": "end" });
  }
  if (key === "p95") {
    line(left, scale(LIMIT), left + PANEL, scale(LIMIT), INK, 'stroke-dasharray="5 4"');
  }
  let previous = -Infinity;
  for (const users of loads) {
    if (x(users) - previous < 34) continue;
    previous = x(users);
    text(x(users), BOTTOM + 18, users.toLocaleString("en"), { "text-anchor": "middle" });
  }
  for (const { key: version, label, color } of versions) {
    const points = loads.map((users) => [users, runs(version, users).map((row) => row[key])]).filter(([, v]) => v.length);
    const path = points.map(([users, v], i) => `${i ? "L" : "M"}${x(users).toFixed(1)},${scale(mean(v)).toFixed(1)}`);
    out.push(`<path d="${path.join("")}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`);
    for (const [users, values] of points) {
      for (const value of values) {
        out.push(
          `<circle cx="${x(users).toFixed(1)}" cy="${scale(value).toFixed(1)}" r="4" fill="${color}" stroke="#ffffff" stroke-width="1.5"><title>${label}, ${users} users: ${title} ${show(value)}</title></circle>`,
        );
      }
    }
  }
});
text(LEFT + PANEL * 1.5 + GAP, BOTTOM + 40, "Simultaneous users", { "text-anchor": "middle" });

const shared = loads.filter((users) => runs(compare.before, users).length && runs(compare.after, users).length);
const at = shared.filter((users) => users <= handled(compare.after)).at(-1) ?? shared.at(-1);
let height = 600;
if (at) {
  height = 900;
  const top = 700, bottom = 850;
  heading(626, `What ${compare.subject} changed at ${at.toLocaleString("en")} users`, `Same code and hardware, same load, average of the runs. The only difference is the ${compare.only}.`);
  const pair = [compare.before, compare.after].map((key) => VERSIONS.find((version) => version.key === key)).map((version) => ({
    ...version,
    values: PERCENTILES.map(({ key }) => mean(runs(version.key, at).map((row) => row[key]))),
  }));
  const highest = Math.max(...pair.flatMap(({ values }) => values), 1);
  PERCENTILES.forEach(({ title }, index) => {
    const left = LEFT + index * (PANEL + GAP);
    pair.forEach(({ label, color, values }, i) => {
      const barHeight = Math.max((values[index] / highest) * (bottom - top), 2), x = left + 60 + i * 92;
      const r = Math.min(4, barHeight);
      out.push(
        `<path d="M${x},${bottom}v${r - barHeight}q0,${-r} ${r},${-r}h${90 - 2 * r}q${r},0 ${r},${r}v${barHeight - r}z" fill="${color}"><title>${label}: ${title} ${show(values[index])}</title></path>`,
      );
      text(x + 45, bottom - barHeight - 8, show(values[index]), { fill: INK, "font-weight": 600, "text-anchor": "middle" });
      text(x + 45, bottom + 17, compare.labels[i], { "text-anchor": "middle" });
    });
    line(left, bottom, left + PANEL, bottom, "#b0b0b0");
    text(left + 151, bottom + 38, title, { fill: INK, "font-weight": 600, "font-size": 14, "text-anchor": "middle" });
  });
}

writeFileSync(
  new URL(output, import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" role="img" aria-label="Load test results: users handled, latency against users, and latency with and without caching" font-family="system-ui, sans-serif" font-size="12"><rect width="${W}" height="${height}" fill="#ffffff"/>\n${out.join("\n")}\n</svg>\n`,
);
