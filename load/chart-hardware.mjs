// Draws hardware.svg from hardware-results.csv: node load/chart-hardware.mjs
import { readFileSync, writeFileSync } from "node:fs";

const [, ...lines] = readFileSync(new URL("hardware-results.csv", import.meta.url), "utf8").trim().split("\n");
const rows = lines.map((line) => {
  const [version, cpus, , rps] = line.split(",");
  return { version, cpus: Number(cpus), rps: Number(rps) };
});
const VERSIONS = [
  { key: "baseline", label: "Apollo + Express", color: "#00b894" },
  { key: "final", label: "Fastify with cache", color: "#257de0" },
];
const sizes = [...new Set(rows.map((row) => row.cpus))].sort((a, b) => a - b);
const average = (version, cpus) => {
  const found = rows.filter((row) => row.version === version && row.cpus === cpus);
  return found.reduce((sum, row) => sum + row.rps, 0) / found.length;
};
const highest = Math.max(...VERSIONS.flatMap(({ key }) => sizes.map((cpus) => average(key, cpus))));
const W = 760, H = 420, TOP = 120, BOTTOM = 350, SLOT = (W - 48) / sizes.length, BAR = Math.min(70, SLOT / 2 - 12);

const out = [
  '<text x="24" y="36" fill="#191919" font-size="18" font-weight="600">Better code or a bigger server?</text>',
  '<text x="24" y="56" fill="#666666">Most requests per second the app could serve. Average of the runs, higher is better.</text>',
];
VERSIONS.forEach(({ label, color }, i) => {
  out.push(`<rect x="${24 + i * 160}" y="72" width="12" height="12" rx="3" fill="${color}"/>`);
  out.push(`<text x="${42 + i * 160}" y="82" fill="#191919">${label}</text>`);
});
sizes.forEach((cpus, index) => {
  const middle = 24 + SLOT * (index + 0.5);
  VERSIONS.forEach(({ key, label, color }, i) => {
    const rps = average(key, cpus);
    const height = Math.max((rps / highest) * (BOTTOM - TOP), 2), r = Math.min(4, height);
    const x = middle + (i ? 1 : -BAR - 1);
    out.push(
      `<path d="M${x},${BOTTOM}v${r - height}q0,${-r} ${r},${-r}h${BAR - 2 * r}q${r},0 ${r},${r}v${height - r}z" fill="${color}"><title>${label}, ${cpus} CPU: ${Math.round(rps)} requests/s</title></path>`,
      `<text x="${x + BAR / 2}" y="${BOTTOM - height - 8}" fill="#191919" font-weight="600" text-anchor="middle">${Math.round(rps).toLocaleString("en")}</text>`,
    );
  });
  out.push(`<text x="${middle}" y="${BOTTOM + 20}" fill="#191919" text-anchor="middle">${cpus} CPU</text>`);
});
out.push(`<line x1="24" y1="${BOTTOM}" x2="${W - 24}" y2="${BOTTOM}" stroke="#b0b0b0"/>`);

writeFileSync(
  new URL("hardware.svg", import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Requests per second by CPU size, before and after optimization" font-family="system-ui, sans-serif" font-size="12"><rect width="${W}" height="${H}" fill="#ffffff"/>\n${out.join("\n")}\n</svg>\n`,
);
