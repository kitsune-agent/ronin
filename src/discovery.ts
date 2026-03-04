import * as fs from 'fs';
import * as path from 'path';
import ignore from 'ignore';

export interface DiscoveredFile {
  absolutePath: string;
  relativePath: string;
  language: Language;
  sizeBytes: number;
}

export type Language = 'typescript' | 'javascript' | 'python' | 'go' | 'rust' | 'java' | 'unknown';

const EXTENSION_MAP: Record<string, Language> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.go': 'go',
  '.rs': 'rust',
  '.java': 'java',
};

export interface DiscoveryOptions {
  maxDepth: number;
  ignorePatterns: string[];
  language?: Language;
}

const DEFAULT_IGNORES = [
  'node_modules',
  'dist',
  'build',
  '.git',
  '.svn',
  'coverage',
  '.nyc_output',
  '*.min.js',
  '*.bundle.js',
  '*.map',
  '__pycache__',
  '*.pyc',
  '.pytest_cache',
  'target',
  'vendor',
  '.next',
  '.nuxt',
  'out',
  '.cache',
  '*.lock',
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
];

export function discoverFiles(rootPath: string, options: DiscoveryOptions): DiscoveredFile[] {
  const ig = ignore();

  // Load .gitignore if present
  const gitignorePath = path.join(rootPath, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    ig.add(fs.readFileSync(gitignorePath, 'utf-8'));
  }

  // Apply default and user-specified ignores
  ig.add(DEFAULT_IGNORES);
  if (options.ignorePatterns.length > 0) {
    ig.add(options.ignorePatterns);
  }

  const files: DiscoveredFile[] = [];
  walkDir(rootPath, rootPath, 0, options.maxDepth, ig, options.language, files);
  return files;
}

function walkDir(
  rootPath: string,
  currentPath: string,
  depth: number,
  maxDepth: number,
  ig: ReturnType<typeof ignore>,
  languageFilter: Language | undefined,
  files: DiscoveredFile[]
): void {
  if (depth > maxDepth) return;

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(currentPath, entry.name);
    const relPath = path.relative(rootPath, fullPath);

    if (ig.ignores(relPath)) continue;

    if (entry.isDirectory()) {
      walkDir(rootPath, fullPath, depth + 1, maxDepth, ig, languageFilter, files);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      const language = EXTENSION_MAP[ext] ?? 'unknown';

      if (language === 'unknown') continue;
      if (languageFilter && language !== languageFilter) continue;

      let sizeBytes = 0;
      try {
        sizeBytes = fs.statSync(fullPath).size;
      } catch {
        // ignore
      }

      files.push({
        absolutePath: fullPath,
        relativePath: relPath,
        language,
        sizeBytes,
      });
    }
  }
}

export function readFile(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}
