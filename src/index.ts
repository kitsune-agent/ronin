#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import * as path from 'path';
import { discoverFiles, Language } from './discovery';
import { runAnalysis, AnalysisType, AnalysisOptions } from './analyzer';
import { renderMarkdown } from './output/markdown';
import { renderJson } from './output/json';
import { renderCompact } from './output/compact';

const program = new Command();

program
  .name('ronin')
  .description('Code archaeology CLI — deterministic comprehension for orphaned codebases')
  .version('0.1.0');

// Shared options factory
function addSharedOptions(cmd: Command): Command {
  return cmd
    .option('--format <format>', 'Output format: md, json, compact', 'md')
    .option('--depth <n>', 'Max directory traversal depth', '10')
    .option('--ignore <patterns>', 'Comma-separated patterns to ignore', '')
    .option('--lang <language>', 'Focus on a specific language (ts, js, py, go, rs, java)');
}

function buildOptions(opts: Record<string, string>, analyses: AnalysisType[]): AnalysisOptions {
  const format = (opts['format'] ?? 'md') as 'md' | 'json' | 'compact';
  const maxDepth = parseInt(opts['depth'] ?? '10', 10);
  const ignorePatterns = opts['ignore'] ? opts['ignore'].split(',').map(s => s.trim()) : [];

  const langMap: Record<string, Language> = {
    ts: 'typescript', tsx: 'typescript',
    js: 'javascript', jsx: 'javascript',
    py: 'python',
    go: 'go',
    rs: 'rust',
    java: 'java',
  };
  const language = opts['lang'] ? langMap[opts['lang']] : undefined;

  return {
    analyses: new Set(analyses),
    format,
    maxDepth,
    ignorePatterns,
    language,
  };
}

async function runCommand(
  targetPath: string,
  analyses: AnalysisType[],
  opts: Record<string, string>
): Promise<void> {
  const rootPath = path.resolve(targetPath);
  const options = buildOptions(opts, analyses);

  if (options.format !== 'json') {
    process.stderr.write(chalk.dim(`ronin scanning ${rootPath}...\n`));
  }

  const files = discoverFiles(rootPath, {
    maxDepth: options.maxDepth,
    ignorePatterns: options.ignorePatterns,
    language: options.language,
  });

  if (files.length === 0) {
    process.stderr.write(chalk.yellow('No source files found. Check --ignore and --lang options.\n'));
    process.exit(1);
  }

  if (options.format !== 'json') {
    process.stderr.write(chalk.dim(`Found ${files.length} files. Running analysis...\n`));
  }

  const result = await runAnalysis(rootPath, files, options);

  let output: string;
  switch (options.format) {
    case 'json':
      output = renderJson(result);
      break;
    case 'compact':
      output = renderCompact(result);
      break;
    default:
      output = renderMarkdown(result);
  }

  process.stdout.write(output + '\n');
}

// Main command: ronin .
addSharedOptions(
  program
    .argument('<path>', 'Path to analyze')
    .action(async (targetPath: string, opts: Record<string, string>) => {
      await runCommand(targetPath, ['all'], opts);
    })
);

// Subcommands
const subcommands: Array<{ name: string; desc: string; analyses: AnalysisType[] }> = [
  { name: 'decisions', desc: 'Extract architectural decisions from code signals', analyses: ['decisions'] },
  { name: 'hotspots', desc: 'Find complexity and coupling hotspots', analyses: ['hotspots'] },
  { name: 'boundaries', desc: 'Map module boundaries and dependencies', analyses: ['boundaries'] },
  { name: 'quirks', desc: 'Find non-obvious patterns, workarounds, and edge cases', analyses: ['quirks'] },
  { name: 'guide', desc: 'Generate a modification guide (where to look to change X)', analyses: ['guide', 'hotspots', 'boundaries', 'decisions'] },
];

for (const { name, desc, analyses } of subcommands) {
  addSharedOptions(
    program
      .command(`${name} <path>`)
      .description(desc)
      .action(async (targetPath: string, opts: Record<string, string>) => {
        await runCommand(targetPath, analyses, opts);
      })
  );
}

program.parseAsync(process.argv).catch((err: Error) => {
  process.stderr.write(chalk.red(`Error: ${err.message}\n`));
  process.exit(1);
});
