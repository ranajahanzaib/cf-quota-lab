import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import sharp from "sharp";

mkdirSync("docs/screenshots", { recursive: true });

function escapeXml(unsafe) {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderTerminalSvg({
  title,
  command,
  lines,
  width = 1020,
  minHeight = 620,
}) {
  const lineHeight = 21;
  const paddingX = 28;
  const paddingTop = 64;
  const paddingBottom = 28;
  const contentHeight = lines.length * lineHeight;
  const height = Math.max(
    minHeight,
    paddingTop + contentHeight + paddingBottom,
  );

  let tspans = "";
  let y = paddingTop;

  // Add command line
  tspans += `<text x="${paddingX}" y="${y}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="13.5" font-weight="600" fill="#38bdf8"><tspan fill="#4ade80">➜ </tspan><tspan fill="#f43f5e">quotalab-workspace </tspan><tspan fill="#a78bfa">git:(main) </tspan><tspan fill="#f8fafc">${escapeXml(command)}</tspan></text>`;
  y += lineHeight + 8;

  for (const line of lines) {
    let fill = "#cbd5e1"; // default slate-300
    let weight = "400";
    let extra = "";

    if (
      line.startsWith("QuotaLab — Resource Budget Report") ||
      line.startsWith("# QuotaLab")
    ) {
      fill = "#38bdf8"; // sky-400
      weight = "700";
    } else if (
      line.startsWith("Project:") ||
      line.startsWith("Requests:") ||
      line.startsWith("CPU:")
    ) {
      fill = "#94a3b8"; // slate-400
      weight = "500";
    } else if (line.startsWith("| Resource")) {
      fill = "#f1f5f9"; // slate-100
      weight = "600";
    } else if (line.startsWith("|---")) {
      fill = "#475569"; // slate-600
    } else if (line.includes("RESULT: PASSED")) {
      fill = "#4ade80"; // green-400
      weight = "700";
    } else if (line.includes("RESULT: FAILED")) {
      fill = "#f43f5e"; // rose-500
      weight = "700";
    } else if (line.includes("Critical")) {
      fill = "#fb7185"; // rose-400
      weight = "600";
    } else if (line.includes("Warning")) {
      fill = "#fbbf24"; // amber-400
      weight = "600";
    } else if (
      line.startsWith("Findings:") ||
      line.startsWith("Simulated faults triggered:")
    ) {
      fill = "#e2e8f0"; // slate-200
      weight = "600";
    } else if (
      line.includes("Substantial full scan:") ||
      line.includes("SCAN users")
    ) {
      fill = "#fbbf24"; // amber-400
      weight = "600";
    } else if (line.includes("SEARCH users USING INDEX")) {
      fill = "#4ade80"; // green-400
      weight = "600";
    }

    // High utilization highlighting in tables
    if (line.includes("601.6%") || line.includes("2500.0%")) {
      const escaped = escapeXml(line);
      const highlighted = escaped
        .replace(
          "601.6%",
          '<tspan fill="#f43f5e" font-weight="700">601.6%</tspan>',
        )
        .replace(
          "2500.0%",
          '<tspan fill="#f43f5e" font-weight="700">2500.0%</tspan>',
        );
      tspans += `<text x="${paddingX}" y="${y}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="12.5" font-weight="${weight}" fill="${fill}">${highlighted}</text>`;
    } else {
      tspans += `<text x="${paddingX}" y="${y}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="12.5" font-weight="${weight}" fill="${fill}">${escapeXml(line)}</text>`;
    }
    y += lineHeight;
  }

  return `
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="shadow" x="-5%" y="-5%" width="110%" height="115%">
      <feDropShadow dx="0" dy="16" stdDeviation="24" flood-color="#000000" flood-opacity="0.55"/>
    </filter>
    <linearGradient id="headerGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e222d"/>
      <stop offset="100%" stop-color="#161922"/>
    </linearGradient>
  </defs>

  <!-- Terminal Window Background -->
  <rect x="8" y="8" width="${width - 16}" height="${height - 16}" rx="12" fill="#0f1117" stroke="#2d3343" stroke-width="1.5" filter="url(#shadow)"/>

  <!-- Terminal Header / Titlebar -->
  <path d="M 8 20 C 8 13.37 13.37 8 20 8 L ${width - 20} 8 C ${width - 13.37} 8 ${width - 8} 13.37 ${width - 8} 20 L ${width - 8} 44 L 8 44 Z" fill="url(#headerGrad)"/>
  <line x1="8" y1="44" x2="${width - 8}" y2="44" stroke="#232733" stroke-width="1"/>

  <!-- macOS Window Controls -->
  <circle cx="28" cy="26" r="6" fill="#ff5f56" stroke="#e0443e" stroke-width="0.5"/>
  <circle cx="48" cy="26" r="6" fill="#ffbd2e" stroke="#dea123" stroke-width="0.5"/>
  <circle cx="68" cy="26" r="6" fill="#27c93f" stroke="#1aab29" stroke-width="0.5"/>

  <!-- Window Title -->
  <text x="${width / 2}" y="29" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif" font-size="12" font-weight="500" fill="#94a3b8" text-anchor="middle">${escapeXml(title)}</text>

  <!-- Output Lines -->
  ${tspans}
</svg>
`;
}

// 1. Overview (Healthy run)
const healthyOutput = execSync(
  "./target/debug/quotalab test --config examples/basic-worker/quotalab.yaml --managed --wrangler-config examples/basic-worker/wrangler.jsonc --seed-sql examples/basic-worker/migrations/0001_users.sql --output reports/healthy",
  { encoding: "utf8" },
);

const overviewLines = healthyOutput.trim().split("\n");
const overviewSvg = renderTerminalSvg({
  title: "QuotaLab Test Runner — Healthy Cloudflare Worker Workload",
  command:
    "quotalab test --config examples/basic-worker/quotalab.yaml --managed",
  lines: overviewLines,
  width: 1040,
  minHeight: 650,
});

await sharp(Buffer.from(overviewSvg))
  .png({ quality: 100 })
  .toFile("docs/screenshots/overview.png");
console.log("Generated docs/screenshots/overview.png");

// 2. Budget Violations
let violationsOutput = "";
try {
  execSync(
    "./target/debug/quotalab test --config examples/budget-violations/quotalab.yaml --managed --wrangler-config examples/budget-violations/wrangler.jsonc --seed-sql examples/budget-violations/migrations/0001_users.sql --output reports/violations",
    { encoding: "utf8" },
  );
} catch (err) {
  violationsOutput = err.stdout;
}

const violationsLines = violationsOutput.trim().split("\n");
const violationsSvg = renderTerminalSvg({
  title: "QuotaLab CI Guard — Policy & Budget Violations Detected (Exit 2)",
  command:
    "quotalab test --config examples/budget-violations/quotalab.yaml --managed",
  lines: violationsLines,
  width: 1040,
  minHeight: 740,
});

await sharp(Buffer.from(violationsSvg))
  .png({ quality: 100 })
  .toFile("docs/screenshots/budget-violations.png");
console.log("Generated docs/screenshots/budget-violations.png");

// 3. Explain Query Plan
execSync(
  "sqlite3 /tmp/unindexed.sqlite < examples/budget-violations/migrations/0001_users.sql",
);
const explainOutput = execSync(
  "./target/debug/quotalab explain --database /tmp/unindexed.sqlite --input reports/violations/run.json",
  { encoding: "utf8" },
);

const explainLines = explainOutput.trim().split("\n");
const explainSvg = renderTerminalSvg({
  title: "QuotaLab Explain — Local SQLite Query Plan Inspection",
  command:
    "quotalab explain --database ./fixtures.sqlite --input reports/violations/run.json",
  lines: explainLines,
  width: 1040,
  minHeight: 600,
});

await sharp(Buffer.from(explainSvg))
  .png({ quality: 100 })
  .toFile("docs/screenshots/query-explain.png");
console.log("Generated docs/screenshots/query-explain.png");

// 4. Fault Injection
const faultsOutput = execSync(
  "./target/debug/quotalab test --config examples/basic-worker/faults.yaml --managed --wrangler-config examples/basic-worker/wrangler.jsonc --seed-sql examples/basic-worker/migrations/0001_users.sql --output reports/faults",
  { encoding: "utf8" },
);

const faultsLines = faultsOutput.trim().split("\n");
const faultsSvg = renderTerminalSvg({
  title: "QuotaLab Fault Simulation — Deterministic Dependency Fault Injection",
  command: "quotalab test --config examples/basic-worker/faults.yaml --managed",
  lines: faultsLines,
  width: 1040,
  minHeight: 680,
});

await sharp(Buffer.from(faultsSvg))
  .png({ quality: 100 })
  .toFile("docs/screenshots/fault-injection.png");
console.log("Generated docs/screenshots/fault-injection.png");

console.log("All screenshots successfully created!");
