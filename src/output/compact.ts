import { AnalysisResult } from '../analyzer';

export function renderCompact(result: AnalysisResult): string {
  const lines: string[] = [];

  lines.push(`[RONIN] ${result.rootPath} | ${result.fileCount} files | ${result.durationMs}ms`);

  if (result.decisions) {
    for (const d of result.decisions) {
      lines.push(`DECISION  ${d.what} (${d.file})`);
    }
  }

  if (result.hotspots) {
    for (const h of result.hotspots.slice(0, 10)) {
      const risk = h.riskScore >= 70 ? 'HIGH' : h.riskScore >= 40 ? 'MED' : 'LOW';
      lines.push(`HOTSPOT   [${risk}:${h.riskScore}] ${h.file} | loc=${h.loc} cc=${h.cyclomaticComplexity} fan-in=${h.fanIn}`);
    }
  }

  if (result.boundaries) {
    for (const cycle of result.boundaries.circularDeps) {
      lines.push(`CIRCULAR  ${cycle.join(' -> ')}`);
    }
    for (const orphan of result.boundaries.orphans.slice(0, 5)) {
      lines.push(`ORPHAN    ${orphan}`);
    }
  }

  if (result.quirks) {
    const high = result.quirks.filter(q => q.severity === 'high');
    const med = result.quirks.filter(q => q.severity === 'medium');
    for (const q of high.slice(0, 5)) {
      lines.push(`QUIRK     [HIGH] ${q.file}:${q.line} ${q.description}`);
    }
    for (const q of med.slice(0, 5)) {
      lines.push(`QUIRK     [MED]  ${q.file}:${q.line} ${q.description}`);
    }
    if (result.quirks.length > 10) {
      lines.push(`QUIRK     ... ${result.quirks.length - 10} more quirks (use --format md for full output)`);
    }
  }

  if (result.guide) {
    for (const f of result.guide.fragileFiles.slice(0, 5)) {
      lines.push(`FRAGILE   ${f}`);
    }
  }

  return lines.join('\n');
}
