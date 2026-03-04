import { Language } from '../discovery';

export interface ComplexityMetrics {
  loc: number;           // lines of code (non-blank, non-comment)
  totalLines: number;
  functionCount: number;
  maxNestingDepth: number;
  branchCount: number;
  cyclomaticComplexity: number; // branchCount + 1
}

// Patterns for function declarations across languages
const FUNCTION_PATTERNS: Record<Language, RegExp[]> = {
  typescript: [
    /^\s*(?:export\s+)?(?:async\s+)?function\s+\w+/m,
    /^\s*(?:(?:public|private|protected|static|async)\s+)*\w+\s*\([^)]*\)\s*(?::\s*\S+\s*)?\{/m,
    /(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?\([^)]*\)\s*=>/m,
    /(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?function/m,
  ],
  javascript: [
    /^\s*(?:export\s+)?(?:async\s+)?function\s+\w+/m,
    /(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?\([^)]*\)\s*=>/m,
    /(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?function/m,
  ],
  python: [
    /^\s*(?:async\s+)?def\s+\w+/m,
  ],
  go: [
    /^\s*func\s+/m,
  ],
  rust: [
    /^\s*(?:pub\s+)?(?:async\s+)?fn\s+\w+/m,
  ],
  java: [
    /^\s*(?:public|private|protected|static|final|abstract|\s)*(?:\w+\s+)\w+\s*\(/m,
  ],
  unknown: [],
};

// Branch keywords per language
const BRANCH_PATTERNS: Record<Language, RegExp> = {
  typescript: /\b(?:if|else\s+if|switch|case|while|for|catch|\?\s*.*\s*:)/g,
  javascript: /\b(?:if|else\s+if|switch|case|while|for|catch|\?\s*.*\s*:)/g,
  python: /\b(?:if|elif|while|for|except)\b/g,
  go: /\b(?:if|else\s+if|switch|case|for|select)\b/g,
  rust: /\b(?:if|else\s+if|match|while|for|loop)\b/g,
  java: /\b(?:if|else\s+if|switch|case|while|for|catch)\b/g,
  unknown: /\b(?:if|else|switch|while|for)\b/g,
};

export function calculateComplexity(content: string, language: Language): ComplexityMetrics {
  const lines = content.split('\n');
  const totalLines = lines.length;

  let loc = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length > 0 && !isCommentLine(trimmed, language)) {
      loc++;
    }
  }

  const functionCount = countFunctions(content, language);
  const branchCount = countBranches(content, language);
  const maxNestingDepth = calculateMaxNesting(lines, language);

  return {
    loc,
    totalLines,
    functionCount,
    maxNestingDepth,
    branchCount,
    cyclomaticComplexity: branchCount + 1,
  };
}

function isCommentLine(line: string, language: Language): boolean {
  switch (language) {
    case 'typescript':
    case 'javascript':
      return line.startsWith('//') || line.startsWith('*') || line.startsWith('/*') || line.startsWith('*/');
    case 'python':
      return line.startsWith('#');
    case 'go':
    case 'rust':
    case 'java':
      return line.startsWith('//') || line.startsWith('*') || line.startsWith('/*');
    default:
      return false;
  }
}

function countFunctions(content: string, language: Language): number {
  const patterns = FUNCTION_PATTERNS[language] ?? [];
  let count = 0;

  for (const pattern of patterns) {
    const globalPattern = new RegExp(pattern.source, 'gm');
    const matches = content.match(globalPattern);
    if (matches) count += matches.length;
  }

  // Deduplicate by using the most specific pattern count for TS/JS
  // Simple approach: just use arrow functions + function declarations for TS/JS
  if (language === 'typescript' || language === 'javascript') {
    count = 0;
    // Count function keywords
    const funcKeyword = (content.match(/\bfunction\s+\w+|\bfunction\s*\(/gm) ?? []).length;
    // Count arrow functions (=>)
    const arrows = (content.match(/(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?(?:\([^)]*\)|\w+)\s*=>/gm) ?? []).length;
    // Count class methods (simplified)
    const methods = (content.match(/^\s{2,}(?:(?:public|private|protected|static|async)\s+)*\w+\s*\([^)]*\)\s*\{/gm) ?? []).length;
    count = funcKeyword + arrows + methods;
  }

  return count;
}

function countBranches(content: string, language: Language): number {
  const pattern = BRANCH_PATTERNS[language];
  const matches = content.match(new RegExp(pattern.source, 'gm'));
  return matches?.length ?? 0;
}

function calculateMaxNesting(lines: string[], language: Language): number {
  if (language === 'python') {
    return calculatePythonNesting(lines);
  }
  return calculateBraceNesting(lines);
}

function calculateBraceNesting(lines: string[]): number {
  let depth = 0;
  let maxDepth = 0;
  for (const line of lines) {
    for (const ch of line) {
      if (ch === '{') {
        depth++;
        if (depth > maxDepth) maxDepth = depth;
      } else if (ch === '}') {
        depth = Math.max(0, depth - 1);
      }
    }
  }
  return maxDepth;
}

function calculatePythonNesting(lines: string[]): number {
  let maxDepth = 0;
  for (const line of lines) {
    if (line.trim().length === 0) continue;
    const indent = line.match(/^(\s*)/)?.[1].length ?? 0;
    const depth = Math.floor(indent / 4);
    if (depth > maxDepth) maxDepth = depth;
  }
  return maxDepth;
}

export function computeRiskScore(
  metrics: ComplexityMetrics,
  fanIn: number,
  fanOut: number,
  churn: number
): number {
  // Weighted combination of factors
  const complexityScore = Math.min(metrics.cyclomaticComplexity / 20, 1) * 30;
  const locScore = Math.min(metrics.loc / 500, 1) * 20;
  const fanInScore = Math.min(fanIn / 10, 1) * 25;
  const nestingScore = Math.min(metrics.maxNestingDepth / 8, 1) * 10;
  const churnScore = Math.min(churn / 50, 1) * 15;

  return Math.round(complexityScore + locScore + fanInScore + nestingScore + churnScore);
}
