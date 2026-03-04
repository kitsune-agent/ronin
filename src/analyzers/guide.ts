import * as path from 'path';
import * as fs from 'fs';
import { DiscoveredFile } from '../discovery';
import { HotspotFile } from './hotspots';
import { DependencyGraph } from './boundaries';
import { Decision } from './decisions';

export interface GuidanceEntry {
  intent: string;    // "To add a new API endpoint..."
  steps: string[];   // ordered steps
  warnings: string[]; // things to watch out for
}

export interface ModificationGuide {
  entries: GuidanceEntry[];
  fragileFiles: string[];
  coupledPairs: Array<{ files: string[]; reason: string }>;
  entryPoints: string[];
}

export function buildGuide(
  rootPath: string,
  files: DiscoveredFile[],
  hotspots: HotspotFile[],
  graph: DependencyGraph,
  decisions: Decision[]
): ModificationGuide {
  const fragileFiles = hotspots
    .filter(h => h.riskScore >= 60)
    .slice(0, 10)
    .map(h => h.file);

  const coupledPairs = findCoupledPairs(graph);
  const entryPoints = detectEntryPoints(rootPath, files);
  const entries = buildGuidanceEntries(rootPath, files, hotspots, graph, decisions, entryPoints);

  return { entries, fragileFiles, coupledPairs, entryPoints };
}

function detectEntryPoints(rootPath: string, files: DiscoveredFile[]): string[] {
  const candidates: string[] = [];

  // Common entry point file names
  const entryNames = [
    'index.ts', 'index.js', 'main.ts', 'main.js',
    'app.ts', 'app.js', 'server.ts', 'server.js',
    'cli.ts', 'cli.js',
    'src/index.ts', 'src/index.js', 'src/main.ts', 'src/main.js',
  ];

  for (const name of entryNames) {
    if (files.some(f => f.relativePath === name || f.relativePath.endsWith(`/${name}`))) {
      candidates.push(name);
    }
  }

  // Check package.json main/bin fields
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootPath, 'package.json'), 'utf-8'));
    if (pkg.main) candidates.push(String(pkg.main));
    if (pkg.bin) {
      const bins = typeof pkg.bin === 'string' ? [pkg.bin] : Object.values(pkg.bin);
      candidates.push(...(bins as string[]));
    }
  } catch {
    // ignore
  }

  return [...new Set(candidates)];
}

function findCoupledPairs(graph: DependencyGraph): Array<{ files: string[]; reason: string }> {
  const pairs: Array<{ files: string[]; reason: string }> = [];

  // Circular dependencies are strongly coupled
  for (const cycle of graph.circularDeps) {
    pairs.push({
      files: cycle,
      reason: 'Circular dependency — these files must be changed together',
    });
  }

  // Files that are both imported by many others AND import many others
  const edgesByFrom = new Map<string, string[]>();
  const edgesByTo = new Map<string, string[]>();

  for (const edge of graph.edges) {
    if (!edgesByFrom.has(edge.from)) edgesByFrom.set(edge.from, []);
    edgesByFrom.get(edge.from)!.push(edge.to);

    if (!edgesByTo.has(edge.to)) edgesByTo.set(edge.to, []);
    edgesByTo.get(edge.to)!.push(edge.from);
  }

  // Find high fan-in nodes
  for (const [file, importers] of edgesByTo) {
    if (importers.length >= 5) {
      pairs.push({
        files: [file, ...importers.slice(0, 3)],
        reason: `High fan-in (${importers.length} files depend on this) — changes ripple widely`,
      });
    }
  }

  return pairs.slice(0, 8);
}

function buildGuidanceEntries(
  rootPath: string,
  files: DiscoveredFile[],
  hotspots: HotspotFile[],
  graph: DependencyGraph,
  decisions: Decision[],
  entryPoints: string[]
): GuidanceEntry[] {
  const entries: GuidanceEntry[] = [];

  // Detect project type and generate relevant guidance
  const fileNames = files.map(f => f.relativePath);
  const hasExpress = decisions.some(d => d.signal.includes('express'));
  const hasPrisma = decisions.some(d => d.signal.includes('prisma'));
  const hasReact = decisions.some(d => d.signal.includes('react'));
  const hasTests = files.some(f => /\.(test|spec)\.[tj]sx?$/.test(f.relativePath));

  // API endpoint pattern
  const routeFiles = fileNames.filter(f =>
    /routes?|controllers?|handlers?|endpoints?/i.test(f) && !/test|spec/i.test(f)
  );
  if (routeFiles.length > 0) {
    entries.push({
      intent: 'To add a new API endpoint',
      steps: [
        `Find an existing route file to use as a pattern: ${routeFiles.slice(0, 2).join(', ')}`,
        'Add the route handler following the same pattern',
        'Register the route in the router/index file',
        hasPrisma ? 'Add any new Prisma schema fields if needed, then run `prisma migrate dev`' : 'Update data layer if needed',
        hasTests ? 'Write a corresponding test in the tests/ directory' : 'Consider adding a test',
      ],
      warnings: [
        ...hotspots.filter(h => routeFiles.includes(h.file) && h.riskScore >= 50).map(h =>
          `${h.file} has a high risk score (${h.riskScore}) — be careful changing it`
        ),
      ],
    });
  }

  // Database/schema pattern
  if (hasPrisma) {
    entries.push({
      intent: 'To change the database schema',
      steps: [
        'Edit prisma/schema.prisma',
        'Run `npx prisma migrate dev --name <description>`',
        'Update affected TypeScript types (Prisma auto-generates client types)',
        'Search for code that uses the changed model and update accordingly',
      ],
      warnings: [
        'Migrations are irreversible in production — test on a copy of prod data first',
        'Removing fields will break any code that references them',
      ],
    });
  }

  // Component pattern (React)
  if (hasReact) {
    const componentDirs = fileNames.filter(f =>
      /components?|pages?|views?|ui/i.test(f) && /\.[tj]sx$/.test(f)
    );
    if (componentDirs.length > 0) {
      entries.push({
        intent: 'To add a new UI component',
        steps: [
          `Follow the pattern in: ${componentDirs.slice(0, 2).join(', ')}`,
          'Create the component file in the same directory',
          'Export it from the directory index if one exists',
          'Import and use it where needed',
        ],
        warnings: [
          ...graph.circularDeps.length > 0 ? ['Circular dependencies exist — avoid creating new import cycles'] : [],
        ],
      });
    }
  }

  // Configuration change guidance
  const configFiles = fileNames.filter(f =>
    /config|settings|constants/i.test(f) && !/test|spec/i.test(f)
  );
  if (configFiles.length > 0) {
    entries.push({
      intent: 'To change application configuration',
      steps: [
        `Configuration lives in: ${configFiles.slice(0, 3).join(', ')}`,
        'Check which env vars are consumed (from the decisions analysis)',
        'Update .env.example if adding new env vars',
        'Document the new config option in the README',
      ],
      warnings: [
        'Config files are imported widely — changes affect the entire application',
      ],
    });
  }

  // Test guidance
  if (hasTests) {
    entries.push({
      intent: 'To add or modify tests',
      steps: [
        'Find the test file corresponding to the module you want to test',
        'Follow the existing test patterns (describe/it/test blocks)',
        'Run tests with `npm test` or the test script from package.json',
      ],
      warnings: [
        ...hotspots.filter(h => !h.hasTests && h.riskScore >= 50).slice(0, 3).map(h =>
          `${h.file} has high risk (score: ${h.riskScore}) but no test file — consider adding tests`
        ),
      ],
    });
  }

  // Fragile files warning
  const dangerZone = hotspots.filter(h => h.churn > 5 && h.cyclomaticComplexity > 10).slice(0, 5);
  if (dangerZone.length > 0) {
    entries.push({
      intent: 'Before changing any of these high-risk files',
      steps: [
        'Read the file thoroughly before making any change',
        'Run the full test suite before and after your change',
        'Make the smallest possible change — avoid refactoring while bug fixing',
        'Review git log for context: `git log --follow -p <file>`',
      ],
      warnings: dangerZone.map(h =>
        `${h.file} — complexity: ${h.cyclomaticComplexity}, churn: ${h.churn} commits, fan-in: ${h.fanIn}`
      ),
    });
  }

  return entries;
}
