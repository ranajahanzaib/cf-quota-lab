# QuotaLab

**Test your Cloudflare resource budgets before production does.**

QuotaLab runs representative HTTP workloads against local Cloudflare Workers, observes D1 and KV operations, projects daily consumption, and enforces resource budgets in CI. Deterministic dependency failures test your application's actual HTTP behavior under pressure.

![QuotaLab Resource Budget Report](docs/screenshots/overview.png)

This is an engineering test harness. A pricing calculator cannot show that an endpoint scans an unindexed table or returns an uncontrolled 500 error when KV is unavailable. QuotaLab executes those code paths locally against genuine bindings, without Cloudflare credentials or deployment.

---

## Key Features

- **Local Workload Execution**: Runs weighted HTTP traffic scenarios against a locally running Cloudflare Worker with disposable D1 and KV persistence via Wrangler and Miniflare.
- **Resource Projections & Budget Enforcement**: Automatically tracks per-request binding operations, projects 24-hour daily consumption against configured budgets, and fails CI (exit code 2) on overruns.
- **D1 Query Inspection & Plan Explanation**: Fingerprints queries, accounts for rows read and written, flags full table scans, and integrates with local SQLite `EXPLAIN QUERY PLAN` (`quotalab explain`) to identify missing indexes.
- **Deterministic Fault Injection**: Simulates binding outages (e.g. KV read failure or D1 unavailability) on scheduled requests, asserting graceful HTTP fallback statuses and error bodies.
- **Zero Cloud Credentials Required**: Completely autonomous local testing environment. No Cloudflare account, API token, or remote deployment needed.
- **Multi-Format Reporting**: Generates human-readable terminal tables, Markdown summaries for GitHub Actions job summaries, and machine-readable JSON validated against JSON Schemas.

---

## Showcase & Verification Gallery

The following captures demonstrate QuotaLab executing real workloads, catching budget regressions, explaining database query plans, and verifying resilience against simulated outages.

### 1. Healthy Workload Execution (`overview.png`)

Running `quotalab test` with a balanced traffic mix against an indexed worker. All requests pass, D1 row reads remain low (1–2 rows per lookup), and projected daily consumption stays well within the free tier budget.

![QuotaLab Healthy Test Run](docs/screenshots/overview.png)

### 2. CI Budget Violation Detection (`budget-violations.png`)

Executing `quotalab test` against an unindexed worker with an unthrottled cache write pattern. QuotaLab instantly detects that daily `d1_rows_read` reaches 601.6% of budget and `kv_writes` explodes to 2,500% of budget, catching the regression in CI with exit code 2.

![QuotaLab Budget Violations](docs/screenshots/budget-violations.png)

### 3. Query Plan Explain (`query-explain.png`)

Using `quotalab explain` against a local SQLite database to inspect SQLite query plans for executed statements. It immediately pinpoints `SCAN users` full table scans on unindexed lookups and verifies `SEARCH users USING INDEX` once indexed.

![QuotaLab Query Explain](docs/screenshots/query-explain.png)

### 4. Deterministic Fault Injection (`fault-injection.png`)

Using `quotalab test` with simulated KV/D1 outages. QuotaLab schedules 20 simulated faults and validates that the worker gracefully degrades (e.g., returning HTTP 503 instead of crashing), confirming error-handling behavior before production.

![QuotaLab Fault Injection](docs/screenshots/fault-injection.png)

---

## Quick Start

### Prerequisites

- **Rust** (stable toolchain)
- **Node.js** 22.22+ and **pnpm**
- **C compiler** (for bundled SQLite)

macOS (ARM64/x86_64) and Linux (x86_64) are the primary supported platforms.

### Installation

```sh
# Install workspace dependencies and build the worker package
corepack pnpm install --frozen-lockfile
pnpm build

# Build and install the QuotaLab CLI
cargo build --workspace
cargo install --path crates/quotalab-cli --locked
```

### Run the Sample Workloads

```sh
# 1. Healthy managed run (exits 0)
quotalab test --config examples/basic-worker/quotalab.yaml \
  --managed --wrangler-config examples/basic-worker/wrangler.jsonc \
  --seed-sql examples/basic-worker/migrations/0001_users.sql \
  --output reports/healthy

# 2. Inefficient Worker with unindexed D1 query and excessive KV writes (exits 2)
quotalab test --config examples/budget-violations/quotalab.yaml \
  --managed --wrangler-config examples/budget-violations/wrangler.jsonc \
  --seed-sql examples/budget-violations/migrations/0001_users.sql \
  --output reports/violations

# 3. Deterministic dependency faults testing HTTP fallback status (exits 0)
quotalab test --config examples/basic-worker/faults.yaml \
  --managed --wrangler-config examples/basic-worker/wrangler.jsonc \
  --seed-sql examples/basic-worker/migrations/0001_users.sql \
  --output reports/faults
```

The `--managed` flag creates an isolated, disposable D1/KV state, seeds fixture data, boots Wrangler on loopback, executes the test requests, persists the reports, and terminates the child process group cleanly.

---

## Integrating a Worker

Install `@quotalab/worker` into your Cloudflare Worker project from a local workspace reference (`pnpm add /path/to/quotalab/packages/worker`).

Wrap your application handler with `createQuotaLabInstrumentation`:

```ts
import { createQuotaLabInstrumentation } from "@quotalab/worker";

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return createQuotaLabInstrumentation({
      enabled: env.QUOTALAB_LOCAL === "true",
      localTestMode: env.QUOTALAB_LOCAL === "true",
      token: env.QUOTALAB_TOKEN,
      d1Bindings: ["DB"],
      kvBindings: ["CACHE"],
    })
      .wrap(app)
      .fetch(request, env, ctx);
  },
};
```

Declare `QUOTALAB_LOCAL` and `QUOTALAB_TOKEN` in your `wrangler.jsonc`:

```jsonc
{
  "name": "my-worker",
  "main": "src/index.ts",
  "vars": {
    "QUOTALAB_LOCAL": "false",
    "QUOTALAB_TOKEN": "",
  },
}
```

Privileged telemetry requires both explicit local test mode and a matching cryptographic bearer token supplied in temporary environment files by the runner. Host headers do not authorize telemetry.

---

## Commands & Usage

```sh
quotalab init                         # Scaffold a starter quotalab.yaml
quotalab doctor --config quotalab.yaml # Validate configuration, tools, and bindings
quotalab limits show --profile workers-free # Display versioned Cloudflare tier limits
quotalab test --config quotalab.yaml --managed # Execute workload with managed Wrangler
quotalab analyze --input reports/healthy/run.json --config quotalab.yaml # Reanalyze saved run
quotalab explain --database ./fixtures.sqlite --input reports/violations/run.json # SQLite query plans
quotalab report --input reports/healthy/run.json --format markdown # Format reports
quotalab schemas                      # Export config and report JSON schemas
```

### Exit Codes

| Exit Code | Meaning                                                                          |
| :-------: | -------------------------------------------------------------------------------- |
|  **`0`**  | Enforced policies passed; review coverage warnings                               |
|  **`2`**  | Budget exceeded, invocation cap broken, or HTTP assertion failed                 |
|  **`3`**  | Invalid configuration, missing setup, interrupted run, or transport error        |
|  **`4`**  | Required measurement unavailable when `missing_measurements: fail` is configured |

---

## Architecture & Evidence Model

```mermaid
flowchart LR
  A[Rust HTTP runner] --> B[Local Worker]
  B --> C[Request-scoped D1/KV/fetch wrappers]
  C --> D[Token-guarded bounded telemetry]
  D --> E[Rust accounting and projections]
  E --> F[Policies and terminal/JSON/Markdown reports]
  G[Explicit local SQLite database] --> H[EXPLAIN QUERY PLAN]
```

### Data Provenance

| Provenance        | Meaning                                                                        |
| ----------------- | ------------------------------------------------------------------------------ |
| `measured_local`  | Actual local HTTP timing or binding observations                               |
| `measured_remote` | Reserved for genuine remote platform metrics; no remote collector implemented  |
| `estimated`       | Weighted traffic mix, daily projections, utilization, and exhaustion estimates |
| `simulated`       | Explicit synthetic dependency failures; never claimed as platform errors       |
| `unavailable`     | Unknown, including production CPU time in local tests                          |

---

## Testing & Verification

Every layer of QuotaLab is covered by automated unit, integration, benchmark, and schema checks:

```sh
# 1. Rust unit & domain tests (17 integration tests)
cargo test --workspace

# 2. Rust formatting & clippy checks
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings

# 3. TypeScript typecheck
pnpm typecheck

# 4. Vitest worker instrumentation tests (19 tests with Miniflare & local D1/KV)
pnpm test

# 5. End-to-end integration test suite
pnpm test:integration

# 6. JSON schema validation against actual reports
pnpm check:schemas

# 7. Code formatting checks
pnpm format:check

# 8. Local instrumentation latency benchmark
pnpm bench
```

---

## Limitations

- **CPU Time**: Production Cloudflare CPU usage cannot be inferred locally; QuotaLab marks CPU as `unavailable`.
- **Account-Wide Usage**: Projections represent the configured workload traffic mix, not your entire Cloudflare account's background usage.
- **Unwrapped APIs**: Direct calls bypassing wrapped bindings cannot be captured.
- **Background Tasks**: Tasks queued via `ctx.waitUntil()` mark request telemetry incomplete because background execution finishes after the HTTP response.
- **Redirects**: External fetch counts reflect direct outbound calls; intermediate redirects are not unrolled.

See [Limitations Documentation](docs/limitations.md) for full details.

---

## Documentation

- [Getting Started](docs/getting-started.md)
- [Architecture](docs/architecture.md)
- [Resource Accounting](docs/resource-accounting.md)
- [D1 Analysis & Index Optimization](docs/d1-analysis.md)
- [Fault Injection](docs/fault-injection.md)
- [CI/CD Integration](docs/ci-integration.md)
- [Configuration Reference](docs/configuration.md)
- [Limitations & Security](docs/limitations.md)

---

## Contributing

Contributions are welcome! Please review [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).


## License & Custom Work

[![Hire me](https://img.shields.io/badge/Open%20to%20work-work%40withrana.com-brightgreen)](mailto:work@withrana.com) [![LinkedIn](https://img.shields.io/badge/LinkedIn-workwithrana-0A66C2?style=flat&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/workwithrana)
[![Upwork](https://img.shields.io/badge/Upwork-Hire%20Me-14A800?style=flat&logo=upwork&logoColor=white)](https://www.upwork.com/freelancers/~01bbcf6edb91a8df5f)
[![Contra](https://img.shields.io/badge/Contra-Hire%20Me-000000?style=flat)](https://contra.com/ranajahanzaib/)

**License:** MIT, see [LICENSE](LICENSE). Free for personal and commercial use.

**Author:** Rana Jahanzaib

**Need this built for your stack?** Email me what you're working on: work@withrana.com

