import { DiscoveredFile, readFile } from '../discovery';
import { extractAnnotatedComments, extractSuppressions, AnnotatedComment, SuppressionComment } from '../parsers/comments';

export interface Quirk {
  type: QuirkType;
  file: string;
  line: number;
  description: string;
  context: string;
  severity: 'high' | 'medium' | 'low';
}

export type QuirkType =
  | 'annotation'       // TODO/FIXME/HACK/etc
  | 'suppression'      // @ts-ignore, eslint-disable
  | 'magic-number'     // unexplained numeric literal
  | 'env-branch'       // process.env.NODE_ENV === ...
  | 'retry-pattern'    // retry/backoff logic
  | 'timeout-value'    // hardcoded timeout
  | 'feature-flag'     // conditional feature behavior
  | 'silent-catch'     // empty catch block
  | 'dead-code-signal' // unreachable / commented out code blocks
  ;

const MAGIC_NUMBER_RE = /(?<![.\w])\b(?!0[xX][0-9a-fA-F]+)(\d{2,}(?:\.\d+)?)\b(?!\s*[):,\]"'])/g;
const SAFE_MAGIC_NUMBERS = new Set(['10', '100', '1000', '60', '24', '7', '12', '30', '365', '200', '404', '500', '1024', '2048', '4096', '8080', '3000', '8000', '443', '80', '22']);

const ENV_BRANCH_RE = /process\.env\.NODE_ENV\s*===?\s*['"](\w+)['"]/g;
const RETRY_PATTERNS = [
  /retry|retries|maxRetries|backoff|exponential/gi,
];
const TIMEOUT_RE = /(?:timeout|delay|interval|TIMEOUT|DELAY)\s*[=:]\s*(\d+)/g;
const FEATURE_FLAG_RE = /(?:featureFlag|feature_flag|isEnabled|isFeatureEnabled|FLAG_|flags\[|features\[)/g;
const SILENT_CATCH_RE = /catch\s*\(\s*\w*\s*\)\s*\{[\s]*\}/g;

export function analyzeQuirks(files: DiscoveredFile[]): Quirk[] {
  const quirks: Quirk[] = [];

  for (const file of files) {
    const content = readFile(file.absolutePath);
    if (!content) continue;

    const lines = content.split('\n');

    // Annotated comments (TODO, HACK, etc.)
    const comments = extractAnnotatedComments(content);
    for (const c of comments) {
      quirks.push({
        type: 'annotation',
        file: file.relativePath,
        line: c.line,
        description: `${c.tag}: ${c.text}`,
        context: c.context,
        severity: getSeverityForTag(c.tag),
      });
    }

    // Suppression comments
    const suppressions = extractSuppressions(content);
    for (const s of suppressions) {
      quirks.push({
        type: 'suppression',
        file: file.relativePath,
        line: s.line,
        description: `Linter/type suppression: ${s.text}`,
        context: getContext(lines, s.line - 1),
        severity: 'medium',
      });
    }

    // Magic numbers
    findMagicNumbers(content, lines, file.relativePath, quirks);

    // Env branching
    findEnvBranches(content, lines, file.relativePath, quirks);

    // Retry patterns
    findRetryPatterns(content, lines, file.relativePath, quirks);

    // Timeout values
    findTimeoutValues(content, lines, file.relativePath, quirks);

    // Feature flags
    findFeatureFlags(content, lines, file.relativePath, quirks);

    // Silent catches
    findSilentCatches(content, lines, file.relativePath, quirks);
  }

  // Sort: high severity first, then by file
  return quirks.sort((a, b) => {
    const sevOrder = { high: 0, medium: 1, low: 2 };
    return sevOrder[a.severity] - sevOrder[b.severity] || a.file.localeCompare(b.file);
  });
}

function getSeverityForTag(tag: string): 'high' | 'medium' | 'low' {
  const highTags = ['HACK', 'FIXME', 'BUG', 'XXX', 'WORKAROUND', 'KLUDGE', 'WARNING', 'DANGER', 'CRITICAL'];
  const medTags = ['TODO', 'CAUTION', 'IMPORTANT', 'CAREFUL', 'MUST', 'NEVER', 'ALWAYS', 'DO NOT'];
  if (highTags.includes(tag)) return 'high';
  if (medTags.includes(tag)) return 'medium';
  return 'low';
}

function getContext(lines: string[], lineIdx: number, radius = 2): string {
  const start = Math.max(0, lineIdx - radius);
  const end = Math.min(lines.length - 1, lineIdx + radius);
  return lines.slice(start, end + 1).join('\n');
}

function findMagicNumbers(content: string, lines: string[], filePath: string, quirks: Quirk[]): void {
  MAGIC_NUMBER_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();

  while ((m = MAGIC_NUMBER_RE.exec(content)) !== null) {
    const num = m[1];
    if (!num || SAFE_MAGIC_NUMBERS.has(num)) continue;

    // Find line number
    const before = content.slice(0, m.index);
    const lineNum = before.split('\n').length;
    const lineContent = lines[lineNum - 1] ?? '';

    // Skip if it's in a comment
    if (lineContent.trim().startsWith('//') || lineContent.trim().startsWith('*') || lineContent.trim().startsWith('#')) continue;
    // Skip if it's clearly a port, version, or index
    if (lineContent.includes('port') || lineContent.includes('version') || lineContent.includes('index')) continue;
    // Skip if it looks like a date or color
    if (/0x[0-9a-fA-F]+/.test(num)) continue;

    const key = `${filePath}:${lineNum}:${num}`;
    if (seen.has(key)) continue;
    seen.add(key);

    quirks.push({
      type: 'magic-number',
      file: filePath,
      line: lineNum,
      description: `Magic number: ${num} (unexplained numeric literal)`,
      context: getContext(lines, lineNum - 1),
      severity: 'low',
    });
  }
}

function findEnvBranches(content: string, lines: string[], filePath: string, quirks: Quirk[]): void {
  ENV_BRANCH_RE.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = ENV_BRANCH_RE.exec(content)) !== null) {
    const before = content.slice(0, m.index);
    const lineNum = before.split('\n').length;

    quirks.push({
      type: 'env-branch',
      file: filePath,
      line: lineNum,
      description: `Environment-specific branching: NODE_ENV === "${m[1]}"`,
      context: getContext(lines, lineNum - 1),
      severity: 'medium',
    });
  }
}

function findRetryPatterns(content: string, lines: string[], filePath: string, quirks: Quirk[]): void {
  const found = new Set<number>();

  for (const pattern of RETRY_PATTERNS) {
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(content)) !== null) {
      const before = content.slice(0, m.index);
      const lineNum = before.split('\n').length;
      if (found.has(lineNum)) continue;
      found.add(lineNum);

      const lineContent = lines[lineNum - 1] ?? '';
      if (lineContent.trim().startsWith('//')) continue;

      quirks.push({
        type: 'retry-pattern',
        file: filePath,
        line: lineNum,
        description: `Retry/backoff pattern detected (indicates flaky dependency)`,
        context: getContext(lines, lineNum - 1),
        severity: 'medium',
      });
    }
  }
}

function findTimeoutValues(content: string, lines: string[], filePath: string, quirks: Quirk[]): void {
  TIMEOUT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = TIMEOUT_RE.exec(content)) !== null) {
    const before = content.slice(0, m.index);
    const lineNum = before.split('\n').length;

    quirks.push({
      type: 'timeout-value',
      file: filePath,
      line: lineNum,
      description: `Hardcoded timeout/delay value: ${m[0]}`,
      context: getContext(lines, lineNum - 1),
      severity: 'low',
    });
  }
}

function findFeatureFlags(content: string, lines: string[], filePath: string, quirks: Quirk[]): void {
  FEATURE_FLAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  const seen = new Set<number>();

  while ((m = FEATURE_FLAG_RE.exec(content)) !== null) {
    const before = content.slice(0, m.index);
    const lineNum = before.split('\n').length;
    if (seen.has(lineNum)) continue;
    seen.add(lineNum);

    quirks.push({
      type: 'feature-flag',
      file: filePath,
      line: lineNum,
      description: `Feature flag or conditional feature behavior`,
      context: getContext(lines, lineNum - 1),
      severity: 'low',
    });
  }
}

function findSilentCatches(content: string, lines: string[], filePath: string, quirks: Quirk[]): void {
  SILENT_CATCH_RE.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = SILENT_CATCH_RE.exec(content)) !== null) {
    const before = content.slice(0, m.index);
    const lineNum = before.split('\n').length;

    quirks.push({
      type: 'silent-catch',
      file: filePath,
      line: lineNum,
      description: `Silent catch block — error is swallowed without logging`,
      context: getContext(lines, lineNum - 1),
      severity: 'high',
    });
  }
}
