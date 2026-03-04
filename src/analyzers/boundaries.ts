import * as path from 'path';
import { DiscoveredFile, readFile } from '../discovery';
import { parseImports } from '../parsers/imports';

export interface DependencyGraph {
  nodes: string[];
  edges: Array<{ from: string; to: string }>;
  clusters: Cluster[];
  circularDeps: Array<string[]>;
  orphans: string[];
  violations: BoundaryViolation[];
}

export interface Cluster {
  name: string;
  files: string[];
  internalEdges: number;
  externalEdges: number;
}

export interface BoundaryViolation {
  from: string;
  to: string;
  description: string;
}

export function analyzeBoundaries(files: DiscoveredFile[]): DependencyGraph {
  // Build raw adjacency from local imports only
  const adjacency = new Map<string, Set<string>>();
  const reverseAdj = new Map<string, Set<string>>();

  for (const file of files) {
    const content = readFile(file.absolutePath);
    if (!content) continue;

    const imports = parseImports(file.relativePath, content, file.language);
    const localImports = imports
      .filter(i => i.to.startsWith('.'))
      .map(i => resolveImport(file.relativePath, i.to));

    if (!adjacency.has(file.relativePath)) adjacency.set(file.relativePath, new Set());

    for (const resolved of localImports) {
      adjacency.get(file.relativePath)!.add(resolved);

      if (!reverseAdj.has(resolved)) reverseAdj.set(resolved, new Set());
      reverseAdj.get(resolved)!.add(file.relativePath);
    }
  }

  const nodes = files.map(f => f.relativePath);
  const edges: Array<{ from: string; to: string }> = [];

  for (const [from, tos] of adjacency) {
    for (const to of tos) {
      edges.push({ from, to });
    }
  }

  const circularDeps = findCircularDeps(adjacency);
  const clusters = detectClusters(files, adjacency);
  const orphans = findOrphans(files, adjacency, reverseAdj);
  const violations = detectViolations(edges, files);

  return { nodes, edges, clusters, circularDeps, orphans, violations };
}

function resolveImport(fromFile: string, importPath: string): string {
  const dir = path.dirname(fromFile);
  let resolved = path.normalize(path.join(dir, importPath));

  // Normalize to forward slashes
  resolved = resolved.replace(/\\/g, '/');

  return resolved;
}

function findCircularDeps(adjacency: Map<string, Set<string>>): Array<string[]> {
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const cycles: Array<string[]> = [];
  const stack: string[] = [];

  function dfs(node: string): void {
    if (inStack.has(node)) {
      const cycleStart = stack.indexOf(node);
      if (cycleStart !== -1) {
        cycles.push([...stack.slice(cycleStart), node]);
      }
      return;
    }
    if (visited.has(node)) return;

    visited.add(node);
    inStack.add(node);
    stack.push(node);

    for (const neighbor of adjacency.get(node) ?? []) {
      dfs(neighbor);
    }

    stack.pop();
    inStack.delete(node);
  }

  for (const node of adjacency.keys()) {
    if (!visited.has(node)) {
      dfs(node);
    }
  }

  // Deduplicate cycles
  const seen = new Set<string>();
  return cycles.filter(cycle => {
    const key = [...cycle].sort().join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 10); // limit to 10
}

function detectClusters(
  files: DiscoveredFile[],
  adjacency: Map<string, Set<string>>
): Cluster[] {
  // Group files by top-level directory under src/ or root
  const groups = new Map<string, string[]>();

  for (const file of files) {
    const parts = file.relativePath.replace(/\\/g, '/').split('/');
    // Use first meaningful directory segment as cluster name
    let clusterName = '(root)';
    if (parts.length > 1) {
      clusterName = parts[0] === 'src' && parts.length > 2 ? `src/${parts[1]}` : parts[0];
    }

    if (!groups.has(clusterName)) groups.set(clusterName, []);
    groups.get(clusterName)!.push(file.relativePath);
  }

  const clusters: Cluster[] = [];

  for (const [name, clusterFiles] of groups) {
    const clusterSet = new Set(clusterFiles);
    let internalEdges = 0;
    let externalEdges = 0;

    for (const file of clusterFiles) {
      for (const dep of adjacency.get(file) ?? []) {
        if (clusterSet.has(dep)) {
          internalEdges++;
        } else {
          externalEdges++;
        }
      }
    }

    clusters.push({ name, files: clusterFiles, internalEdges, externalEdges });
  }

  return clusters.sort((a, b) => b.files.length - a.files.length);
}

function findOrphans(
  files: DiscoveredFile[],
  adjacency: Map<string, Set<string>>,
  reverseAdj: Map<string, Set<string>>
): string[] {
  return files
    .filter(f => {
      const imports = adjacency.get(f.relativePath)?.size ?? 0;
      const importedBy = reverseAdj.get(f.relativePath)?.size ?? 0;
      return imports === 0 && importedBy === 0;
    })
    .map(f => f.relativePath);
}

function detectViolations(
  edges: Array<{ from: string; to: string }>,
  files: DiscoveredFile[]
): BoundaryViolation[] {
  const violations: BoundaryViolation[] = [];
  const fileSet = new Set(files.map(f => f.relativePath));

  for (const edge of edges) {
    const fromParts = edge.from.replace(/\\/g, '/').split('/');
    const toParts = edge.to.replace(/\\/g, '/').split('/');

    // Check if a file is reaching into another module's internals (deep path violation)
    // e.g., src/api importing src/db/internal/something
    if (fromParts.length >= 2 && toParts.length >= 3) {
      const fromModule = fromParts.slice(0, 2).join('/');
      const toModule = toParts.slice(0, 2).join('/');

      if (fromModule !== toModule && toParts.includes('internal')) {
        violations.push({
          from: edge.from,
          to: edge.to,
          description: `Crosses module boundary into internal path`,
        });
      }
    }

    // Detect if target file doesn't exist (broken imports)
    // We'll only flag if a local import resolves to something not in our file set
    if (!fileSet.has(edge.to) && !edge.to.includes('node_modules')) {
      // Check common extensions
      const candidates = [
        edge.to + '.ts', edge.to + '.tsx', edge.to + '.js', edge.to + '.jsx',
        edge.to + '/index.ts', edge.to + '/index.js',
      ];
      const resolved = candidates.some(c => fileSet.has(c));
      if (!resolved && !edge.to.endsWith('.json') && !edge.to.endsWith('.css')) {
        violations.push({
          from: edge.from,
          to: edge.to,
          description: 'Potentially broken import (target file not found)',
        });
      }
    }
  }

  return violations.slice(0, 20);
}
