import * as path from 'path';
import { discoverFiles } from '../src/discovery';
import { runAnalysis } from '../src/analyzer';
import { renderMarkdown } from '../src/output/markdown';
import { renderCompact } from '../src/output/compact';

const PROJECT_ROOT = path.resolve(__dirname, '..');

describe('Integration: ronin analyzes its own codebase', () => {
  test('discovers ronin source files', () => {
    const files = discoverFiles(PROJECT_ROOT, {
      maxDepth: 10,
      ignorePatterns: [],
    });

    // Should find TypeScript source files
    const tsFiles = files.filter(f => f.language === 'typescript');
    expect(tsFiles.length).toBeGreaterThan(5);

    // Should find key files
    const relativePaths = files.map(f => f.relativePath);
    expect(relativePaths.some(p => p.includes('index.ts'))).toBe(true);
    expect(relativePaths.some(p => p.includes('analyzer.ts'))).toBe(true);
    expect(relativePaths.some(p => p.includes('discovery.ts'))).toBe(true);
  });

  test('runs full analysis on its own codebase', async () => {
    const files = discoverFiles(PROJECT_ROOT, { maxDepth: 10, ignorePatterns: [] });
    const result = await runAnalysis(PROJECT_ROOT, files, {
      analyses: new Set(['all']),
      format: 'md',
      maxDepth: 10,
      ignorePatterns: [],
    });

    expect(result.fileCount).toBeGreaterThan(0);
    expect(result.durationMs).toBeGreaterThan(0);
    expect(result.durationMs).toBeLessThan(10000); // Should be fast
    expect(result.decisions).toBeDefined();
    expect(result.hotspots).toBeDefined();
    expect(result.boundaries).toBeDefined();
    expect(result.quirks).toBeDefined();
    expect(result.guide).toBeDefined();
  }, 30000);

  test('markdown output is non-empty and well-formed', async () => {
    const files = discoverFiles(PROJECT_ROOT, { maxDepth: 10, ignorePatterns: [] });
    const result = await runAnalysis(PROJECT_ROOT, files, {
      analyses: new Set(['all']),
      format: 'md',
      maxDepth: 10,
      ignorePatterns: [],
    });

    const md = renderMarkdown(result);
    expect(md).toContain('# Ronin Analysis');
    expect(md).toContain('## Architectural Decisions');
    expect(md).toContain('## Complexity Hotspots');
    expect(md.length).toBeGreaterThan(500);
  }, 30000);

  test('compact output contains key markers', async () => {
    const files = discoverFiles(PROJECT_ROOT, { maxDepth: 10, ignorePatterns: [] });
    const result = await runAnalysis(PROJECT_ROOT, files, {
      analyses: new Set(['all']),
      format: 'compact',
      maxDepth: 10,
      ignorePatterns: [],
    });

    const compact = renderCompact(result);
    expect(compact).toContain('[RONIN]');
  }, 30000);

  test('hotspots are ranked by risk score descending', async () => {
    const files = discoverFiles(PROJECT_ROOT, { maxDepth: 10, ignorePatterns: [] });
    const result = await runAnalysis(PROJECT_ROOT, files, {
      analyses: new Set(['hotspots']),
      format: 'md',
      maxDepth: 10,
      ignorePatterns: [],
    });

    const hotspots = result.hotspots ?? [];
    for (let i = 1; i < hotspots.length; i++) {
      expect(hotspots[i - 1].riskScore).toBeGreaterThanOrEqual(hotspots[i].riskScore);
    }
  }, 30000);

  test('finishes within performance budget', async () => {
    const files = discoverFiles(PROJECT_ROOT, { maxDepth: 10, ignorePatterns: [] });
    const start = Date.now();

    await runAnalysis(PROJECT_ROOT, files, {
      analyses: new Set(['all']),
      format: 'md',
      maxDepth: 10,
      ignorePatterns: [],
    });

    const elapsed = Date.now() - start;
    // Should analyze ronin's own codebase in under 5 seconds
    expect(elapsed).toBeLessThan(5000);
  }, 30000);
});
