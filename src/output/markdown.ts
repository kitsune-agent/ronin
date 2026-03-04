import { AnalysisResult } from '../analyzer';

export function renderMarkdown(result: AnalysisResult): string {
  const sections: string[] = [];

  sections.push(`# Ronin Analysis: \`${result.rootPath}\``);
  sections.push(`> Analyzed ${result.fileCount} files in ${result.durationMs}ms\n`);

  if (result.decisions) {
    sections.push(renderDecisions(result));
  }
  if (result.hotspots) {
    sections.push(renderHotspots(result));
  }
  if (result.boundaries) {
    sections.push(renderBoundaries(result));
  }
  if (result.quirks) {
    sections.push(renderQuirks(result));
  }
  if (result.guide) {
    sections.push(renderGuide(result));
  }

  return sections.join('\n\n');
}

function renderDecisions(result: AnalysisResult): string {
  const decisions = result.decisions!;
  if (decisions.length === 0) return '## Architectural Decisions\n_No decisions detected._';

  const lines = ['## Architectural Decisions'];
  for (const d of decisions) {
    lines.push(`\n### ${d.what}`);
    lines.push(`- **Signal:** \`${d.signal}\``);
    lines.push(`- **File:** \`${d.file}\``);
    lines.push(`- **Impact:** ${d.impact}`);
  }
  return lines.join('\n');
}

function renderHotspots(result: AnalysisResult): string {
  const hotspots = result.hotspots!;
  if (hotspots.length === 0) return '## Complexity Hotspots\n_No hotspots detected._';

  const lines = ['## Complexity Hotspots'];
  lines.push('');
  lines.push('| File | LOC | Fns | Nesting | Complexity | Fan-in | Churn | Tests | Risk |');
  lines.push('|------|-----|-----|---------|------------|--------|-------|-------|------|');

  for (const h of hotspots.slice(0, 20)) {
    const riskEmoji = h.riskScore >= 70 ? '🔴' : h.riskScore >= 40 ? '🟡' : '🟢';
    const testIcon = h.hasTests ? '✓' : '✗';
    lines.push(
      `| \`${h.file}\` | ${h.loc} | ${h.functionCount} | ${h.maxNestingDepth} | ${h.cyclomaticComplexity} | ${h.fanIn} | ${h.churn} | ${testIcon} | ${riskEmoji} ${h.riskScore} |`
    );
  }

  return lines.join('\n');
}

function renderBoundaries(result: AnalysisResult): string {
  const graph = result.boundaries!;
  const lines = ['## Module Boundaries'];

  // Clusters
  if (graph.clusters.length > 0) {
    lines.push('\n### Module Clusters');
    for (const c of graph.clusters) {
      const cohesion = c.internalEdges + c.externalEdges > 0
        ? Math.round((c.internalEdges / (c.internalEdges + c.externalEdges)) * 100)
        : 100;
      lines.push(`\n**\`${c.name}\`** (${c.files.length} files, ${cohesion}% cohesion)`);
      if (c.externalEdges > c.internalEdges) {
        lines.push(`> ⚠️ More external than internal dependencies — may be doing too much`);
      }
    }
  }

  // Circular deps
  if (graph.circularDeps.length > 0) {
    lines.push('\n### ⚠️ Circular Dependencies');
    for (const cycle of graph.circularDeps) {
      lines.push(`- ${cycle.join(' → ')}`);
    }
  }

  // Orphans
  if (graph.orphans.length > 0) {
    lines.push('\n### Orphan Files (no imports, not imported)');
    for (const o of graph.orphans.slice(0, 10)) {
      lines.push(`- \`${o}\``);
    }
  }

  // Violations
  if (graph.violations.length > 0) {
    lines.push('\n### Boundary Violations');
    for (const v of graph.violations.slice(0, 10)) {
      lines.push(`- \`${v.from}\` → \`${v.to}\`: ${v.description}`);
    }
  }

  if (lines.length === 1) {
    lines.push('\n_No boundary issues detected._');
  }

  return lines.join('\n');
}

function renderQuirks(result: AnalysisResult): string {
  const quirks = result.quirks!;
  if (quirks.length === 0) return '## Quirks & Non-Obvious Patterns\n_No quirks detected._';

  const lines = ['## Quirks & Non-Obvious Patterns'];

  const byType = new Map<string, typeof quirks>();
  for (const q of quirks) {
    if (!byType.has(q.type)) byType.set(q.type, []);
    byType.get(q.type)!.push(q);
  }

  const typeLabels: Record<string, string> = {
    'annotation': '📝 Code Annotations (TODO/HACK/FIXME)',
    'suppression': '🔇 Linter/Type Suppressions',
    'magic-number': '🔢 Magic Numbers',
    'env-branch': '🌿 Environment Branching',
    'retry-pattern': '🔄 Retry Patterns',
    'timeout-value': '⏱️ Hardcoded Timeouts',
    'feature-flag': '🚩 Feature Flags',
    'silent-catch': '🤐 Silent Error Swallowing',
    'dead-code-signal': '💀 Dead Code Signals',
  };

  for (const [type, items] of byType) {
    lines.push(`\n### ${typeLabels[type] ?? type}`);
    for (const q of items.slice(0, 15)) {
      const sevIcon = q.severity === 'high' ? '🔴' : q.severity === 'medium' ? '🟡' : '⚪';
      lines.push(`\n${sevIcon} **\`${q.file}:${q.line}\`** — ${q.description}`);
      if (q.context) {
        lines.push('```');
        lines.push(q.context.split('\n').map(l => l).join('\n'));
        lines.push('```');
      }
    }
    if (items.length > 15) {
      lines.push(`\n_...and ${items.length - 15} more_`);
    }
  }

  return lines.join('\n');
}

function renderGuide(result: AnalysisResult): string {
  const guide = result.guide!;
  const lines = ['## Modification Guide'];

  // Entry points
  if (guide.entryPoints.length > 0) {
    lines.push('\n### Entry Points');
    for (const ep of guide.entryPoints) {
      lines.push(`- \`${ep}\``);
    }
  }

  // Guidance entries
  if (guide.entries.length > 0) {
    lines.push('\n### How To Make Changes');
    for (const entry of guide.entries) {
      lines.push(`\n#### ${entry.intent}`);
      lines.push('**Steps:**');
      for (let i = 0; i < entry.steps.length; i++) {
        lines.push(`${i + 1}. ${entry.steps[i]}`);
      }
      if (entry.warnings.length > 0) {
        lines.push('\n**⚠️ Warnings:**');
        for (const w of entry.warnings) {
          lines.push(`- ${w}`);
        }
      }
    }
  }

  // Fragile files
  if (guide.fragileFiles.length > 0) {
    lines.push('\n### 🔴 High-Risk Files (Change With Extra Care)');
    for (const f of guide.fragileFiles) {
      lines.push(`- \`${f}\``);
    }
  }

  // Coupled pairs
  if (guide.coupledPairs.length > 0) {
    lines.push('\n### Tightly Coupled Files');
    for (const pair of guide.coupledPairs) {
      lines.push(`\n**${pair.reason}**`);
      for (const f of pair.files) {
        lines.push(`  - \`${f}\``);
      }
    }
  }

  return lines.join('\n');
}
