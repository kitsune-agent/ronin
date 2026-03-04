import { DiscoveredFile } from './discovery';
import { Decision } from './analyzers/decisions';
import { HotspotFile } from './analyzers/hotspots';
import { DependencyGraph } from './analyzers/boundaries';
import { Quirk } from './analyzers/quirks';
import { ModificationGuide } from './analyzers/guide';

export interface AnalysisOptions {
  analyses: Set<AnalysisType>;
  format: 'md' | 'json' | 'compact';
  maxDepth: number;
  ignorePatterns: string[];
  language?: string;
}

export type AnalysisType = 'decisions' | 'hotspots' | 'boundaries' | 'quirks' | 'guide' | 'all';

export interface AnalysisResult {
  rootPath: string;
  fileCount: number;
  durationMs: number;
  decisions?: Decision[];
  hotspots?: HotspotFile[];
  boundaries?: DependencyGraph;
  quirks?: Quirk[];
  guide?: ModificationGuide;
}

export async function runAnalysis(
  rootPath: string,
  files: DiscoveredFile[],
  options: AnalysisOptions
): Promise<AnalysisResult> {
  const start = Date.now();
  const result: AnalysisResult = {
    rootPath,
    fileCount: files.length,
    durationMs: 0,
  };

  const runAll = options.analyses.has('all');
  const wants = (type: AnalysisType) => runAll || options.analyses.has(type);

  // We need boundaries for guide
  let boundaries: DependencyGraph | undefined;
  let hotspots: HotspotFile[] | undefined;
  let decisions: Decision[] | undefined;

  if (wants('decisions') || wants('guide')) {
    const { analyzeDecisions } = await import('./analyzers/decisions');
    decisions = analyzeDecisions(rootPath, files);
    result.decisions = decisions;
  }

  if (wants('hotspots') || wants('guide')) {
    const { analyzeHotspots } = await import('./analyzers/hotspots');
    hotspots = analyzeHotspots(rootPath, files);
    result.hotspots = hotspots;
  }

  if (wants('boundaries') || wants('guide')) {
    const { analyzeBoundaries } = await import('./analyzers/boundaries');
    boundaries = analyzeBoundaries(files);
    result.boundaries = boundaries;
  }

  if (wants('quirks')) {
    const { analyzeQuirks } = await import('./analyzers/quirks');
    result.quirks = analyzeQuirks(files);
  }

  if (wants('guide')) {
    const { buildGuide } = await import('./analyzers/guide');
    result.guide = buildGuide(
      rootPath,
      files,
      hotspots ?? [],
      boundaries ?? { nodes: [], edges: [], clusters: [], circularDeps: [], orphans: [], violations: [] },
      decisions ?? []
    );
  }

  result.durationMs = Date.now() - start;
  return result;
}
