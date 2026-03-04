# ronin

**Code archaeology CLI — deterministic comprehension for orphaned codebases.**

ronin interrogates a codebase and extracts structured signals that help humans and AI agents understand it quickly. It answers: *"What's actually going on here, and where are the tricky parts?"*

## Philosophy

ronin uses **zero AI**. Every finding is deterministic and reproducible — the same codebase produces the same output every time. No LLM calls, no embeddings, no network requests. Just AST-light parsing, graph analysis, and pattern matching.

The name: *ronin* (浪人) — a masterless samurai. Code without an owner needs a ronin to understand it.

## Installation

```bash
# Run without installing
npx ronin-code .

# Install globally
npm install -g ronin-code
ronin .
```

## Usage

```bash
# Full analysis (all five analyses)
ronin .
ronin /path/to/project

# Specific analyses
ronin decisions .        # Extract architectural decisions from code signals
ronin hotspots .         # Find complexity and coupling hotspots
ronin boundaries .       # Map module boundaries and dependencies
ronin quirks .           # Find non-obvious patterns, workarounds, edge cases
ronin guide .            # Generate a modification guide (where to look to change X)

# Output formats
ronin . --format json    # Machine-readable JSON
ronin . --format md      # Markdown (default)
ronin . --format compact # One-line-per-finding

# Filtering
ronin . --depth 3        # Max directory depth
ronin . --ignore "dist,node_modules,*.test.*"
ronin . --lang ts        # Focus on TypeScript only
```

## Sample Output

Running `ronin . --format compact` on its own codebase:

```
[RONIN] /path/to/ronin | 20 files | 39ms
DECISION  TypeScript strict mode is enabled (tsconfig.json)
DECISION  Jest is the test runner (package.json)
DECISION  "build" script: tsc (package.json)
HOTSPOT   [MED:48] src/analyzers/decisions.ts | loc=274 cc=64 fan-in=0
HOTSPOT   [MED:45] src/parsers/complexity.ts | loc=147 cc=62 fan-in=0
QUIRK     [HIGH] src/analyzers/decisions.ts:269 Silent catch block — error is swallowed
QUIRK     [MED]  src/analyzers/quirks.ts:18 Retry/backoff pattern detected
```

## Analyses

### `decisions` — Architectural Decision Detection

Scans for signals that indicate intentional design choices:

- Configuration files and what they customize (tsconfig strict mode, ESLint rules, bundler config)
- `package.json` scripts (what's the build/test/deploy workflow?)
- Dependency choices (which framework, ORM, bundler?)
- Directory structure patterns (feature-based vs layer-based)
- Environment variable usage
- Error handling strategy

Output format:
```
DECISION: TypeScript strict mode is enabled
SIGNAL:   "strict": true in tsconfig.json
FILE:     tsconfig.json
IMPACT:   All code must satisfy strict null checks. Disabling allows looser typing.
```

### `hotspots` — Complexity & Coupling Analysis

Ranks files by a risk score combining:

| Factor | What it measures |
|--------|-----------------|
| **LOC** | Size — bigger files are riskier |
| **Cyclomatic complexity** | Number of branches (if/else/switch/for) |
| **Fan-in** | How many files import this file |
| **Nesting depth** | Maximum indentation depth |
| **Churn** | Number of git commits (high churn + high complexity = danger zone) |

Files with no corresponding test file are flagged.

### `boundaries` — Module Boundary Mapping

Builds a dependency graph from import/require statements and reports:

- **Module clusters** — groups of files that belong together, with cohesion score
- **Circular dependencies** — import cycles that make refactoring painful
- **Orphan files** — no imports, not imported by anyone
- **Boundary violations** — files reaching into another module's internals

### `quirks` — Non-Obvious Pattern Detection

The most interesting analysis. Finds:

| Pattern | What it means |
|---------|--------------|
| `TODO/HACK/FIXME/XXX` | Technical debt explicitly acknowledged |
| `@ts-ignore / eslint-disable` | Type system or linter being bypassed |
| Magic numbers | Numeric literals with no named constant |
| `process.env.NODE_ENV === ...` | Environment-specific branching |
| Retry/backoff patterns | Indicates flaky external dependencies |
| Hardcoded timeouts | May need tuning per environment |
| Feature flags | Conditional behavior not everyone knows about |
| Empty catch blocks | Errors silently swallowed |
| "careful", "don't", "must", "warning" comments | Tribal knowledge in comments |

Each finding includes 2-3 lines of surrounding context.

### `guide` — Modification Guide

Synthesizes from the other analyses into actionable guidance:

- "To add a new API endpoint, look at X, Y, Z"
- "To change the database schema, modify A, then B, then C"
- "These files are tightly coupled — changing one requires changing the other"
- "These files are fragile — change with extra care"

This is the most valuable output for onboarding a new developer (or agent) to an unfamiliar codebase.

## Supported Languages

| Language | Import parsing | Complexity |
|----------|---------------|------------|
| TypeScript / TSX | ✓ | ✓ |
| JavaScript / JSX | ✓ | ✓ |
| Python | ✓ | ✓ |
| Go | ✓ | ✓ |
| Rust | ✓ | ✓ |
| Java | partial | ✓ |

## Performance

Designed to analyze a 50-100 file codebase in under 5 seconds. Analysis of ronin's own 20-file codebase takes ~40ms.

## Requirements

- Node.js 18+

## License

MIT
