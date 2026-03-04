import { DiscoveredFile, readFile } from '../discovery';
import { calculateComplexity, computeRiskScore } from '../parsers/complexity';
import { parseImports } from '../parsers/imports';
import { getGitStats, hasGitRepo, GitStats } from '../git';

export interface HotspotFile {
  file: string;
  language: string;
  loc: number;
  functionCount: number;
  maxNestingDepth: number;
  cyclomaticComplexity: number;
  fanIn: number;        // how many files import this file
  fanOut: number;       // how many files this file imports
  churn: number;        // git commit count
  hasTests: boolean;
  riskScore: number;    // 0-100
}

export function analyzeHotspots(
  rootPath: string,
  files: DiscoveredFile[]
): HotspotFile[] {
  const useGit = hasGitRepo(rootPath);

  // Build import graph
  const importedBy = new Map<string, Set<string>>(); // file -> set of files that import it
  const importsFrom = new Map<string, Set<string>>(); // file -> set of files it imports

  for (const file of files) {
    const content = readFile(file.absolutePath);
    if (!content) continue;

    const imports = parseImports(file.relativePath, content, file.language);
    const localImports = imports.filter(i => i.to.startsWith('.'));

    if (!importsFrom.has(file.relativePath)) {
      importsFrom.set(file.relativePath, new Set());
    }

    for (const imp of localImports) {
      importsFrom.get(file.relativePath)!.add(imp.to);

      if (!importedBy.has(imp.to)) {
        importedBy.set(imp.to, new Set());
      }
      importedBy.get(imp.to)!.add(file.relativePath);
    }
  }

  // Determine test files
  const testFiles = new Set(
    files
      .filter(f => isTestFile(f.relativePath))
      .map(f => f.relativePath)
  );

  // Compute hotspot for each non-test file
  const hotspots: HotspotFile[] = [];

  for (const file of files) {
    if (isTestFile(file.relativePath)) continue;

    const content = readFile(file.absolutePath);
    if (!content) continue;

    const metrics = calculateComplexity(content, file.language);
    const fanIn = importedBy.get(file.relativePath)?.size ?? 0;
    const fanOut = importsFrom.get(file.relativePath)?.size ?? 0;

    let gitStats: GitStats = { churnCount: 0, contributorCount: 0 };
    if (useGit) {
      gitStats = getGitStats(file.absolutePath, rootPath);
    }

    const hasTests = hasCorrespondingTest(file.relativePath, testFiles);
    const riskScore = computeRiskScore(metrics, fanIn, fanOut, gitStats.churnCount);

    hotspots.push({
      file: file.relativePath,
      language: file.language,
      loc: metrics.loc,
      functionCount: metrics.functionCount,
      maxNestingDepth: metrics.maxNestingDepth,
      cyclomaticComplexity: metrics.cyclomaticComplexity,
      fanIn,
      fanOut,
      churn: gitStats.churnCount,
      hasTests,
      riskScore,
    });
  }

  return hotspots.sort((a, b) => b.riskScore - a.riskScore);
}

function isTestFile(filePath: string): boolean {
  return (
    /\.test\.[tj]sx?$/.test(filePath) ||
    /\.spec\.[tj]sx?$/.test(filePath) ||
    /[/\\]tests?[/\\]/.test(filePath) ||
    /[/\\]__tests__[/\\]/.test(filePath) ||
    /_test\.(go|py|rs)$/.test(filePath) ||
    /test_.*\.(py)$/.test(filePath)
  );
}

function hasCorrespondingTest(filePath: string, testFiles: Set<string>): boolean {
  const base = filePath.replace(/\.[tj]sx?$/, '').replace(/\.(py|go|rs|java)$/, '');
  for (const testFile of testFiles) {
    const testBase = testFile
      .replace(/\.test\.[tj]sx?$/, '')
      .replace(/\.spec\.[tj]sx?$/, '')
      .replace(/_test\.(go|py|rs)$/, '')
      .replace(/^test_/, '');

    if (testBase.endsWith(base) || base.endsWith(testBase)) return true;
  }
  return false;
}
