import { execSync } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

export interface GitStats {
  churnCount: number;      // number of commits touching this file
  contributorCount: number;
  lastModified?: string;
}

export function hasGitRepo(rootPath: string): boolean {
  return fs.existsSync(path.join(rootPath, '.git'));
}

export function getGitStats(filePath: string, rootPath: string): GitStats {
  try {
    const rel = path.relative(rootPath, filePath);

    const churnOutput = execSync(
      `git -C "${rootPath}" log --follow --format="%H" -- "${rel}"`,
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 5000 }
    );
    const churnCount = churnOutput.split('\n').filter(Boolean).length;

    const contribOutput = execSync(
      `git -C "${rootPath}" log --follow --format="%an" -- "${rel}"`,
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 5000 }
    );
    const contributors = new Set(contribOutput.split('\n').filter(Boolean));
    const contributorCount = contributors.size;

    const dateOutput = execSync(
      `git -C "${rootPath}" log -1 --format="%ci" -- "${rel}"`,
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 5000 }
    ).trim();

    return { churnCount, contributorCount, lastModified: dateOutput || undefined };
  } catch {
    return { churnCount: 0, contributorCount: 0 };
  }
}

export function getMostChurnedFiles(rootPath: string, limit = 20): Array<{ file: string; churn: number }> {
  try {
    const output = execSync(
      `git -C "${rootPath}" log --format="" --name-only | sort | uniq -c | sort -rn`,
      { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 10000 }
    );

    return output
      .split('\n')
      .filter(Boolean)
      .slice(0, limit)
      .map((line) => {
        const m = line.trim().match(/^(\d+)\s+(.+)$/);
        if (!m) return null;
        return { file: m[2], churn: parseInt(m[1], 10) };
      })
      .filter((x): x is { file: string; churn: number } => x !== null);
  } catch {
    return [];
  }
}
