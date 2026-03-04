export interface AnnotatedComment {
  line: number;
  tag: string;
  text: string;
  context: string; // surrounding lines
}

const WARNING_TAGS = [
  'TODO',
  'FIXME',
  'HACK',
  'XXX',
  'WORKAROUND',
  'KLUDGE',
  'BUG',
  'NOTE',
  'IMPORTANT',
  'WARNING',
  'CAUTION',
  'DANGER',
];

const WARNING_WORDS = [
  'careful',
  "don't",
  'dont',
  'must',
  'warning',
  'important',
  'note:',
  'hack',
  'workaround',
  'be careful',
  'do not',
  'never',
  'always',
  'critical',
];

const SUPPRESSION_PATTERNS = [
  { tag: 'eslint-disable', re: /\/\/\s*eslint-disable(?:-next-line|-line)?\s+(.+)/ },
  { tag: 'ts-ignore', re: /\/\/\s*@ts-ignore/ },
  { tag: 'ts-expect-error', re: /\/\/\s*@ts-expect-error/ },
  { tag: 'ts-nocheck', re: /\/\/\s*@ts-nocheck/ },
  { tag: 'biome-ignore', re: /\/\/\s*biome-ignore/ },
  { tag: 'no-check', re: /\/\/\s*deno-lint-ignore/ },
];

export interface SuppressionComment {
  line: number;
  tag: string;
  text: string;
}

export function extractAnnotatedComments(content: string): AnnotatedComment[] {
  const lines = content.split('\n');
  const results: AnnotatedComment[] = [];
  const tagPattern = new RegExp(`\\b(${WARNING_TAGS.join('|')})\\b[:\\s]?`, 'i');
  const wordPattern = new RegExp(`\\b(${WARNING_WORDS.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const commentContent = extractCommentText(line);
    if (!commentContent) continue;

    const tagMatch = tagPattern.exec(commentContent);
    const wordMatch = !tagMatch ? wordPattern.exec(commentContent) : null;

    if (tagMatch || wordMatch) {
      const tag = (tagMatch?.[1] ?? wordMatch?.[1] ?? 'NOTE').toUpperCase();
      const text = commentContent.trim();

      // Grab context (line before, matched line, line after)
      const ctxStart = Math.max(0, i - 1);
      const ctxEnd = Math.min(lines.length - 1, i + 1);
      const context = lines.slice(ctxStart, ctxEnd + 1).join('\n');

      results.push({ line: i + 1, tag, text, context });
    }
  }

  return results;
}

export function extractSuppressions(content: string): SuppressionComment[] {
  const lines = content.split('\n');
  const results: SuppressionComment[] = [];

  for (let i = 0; i < lines.length; i++) {
    for (const { tag, re } of SUPPRESSION_PATTERNS) {
      const m = re.exec(lines[i]);
      if (m) {
        results.push({
          line: i + 1,
          tag,
          text: lines[i].trim(),
        });
        break;
      }
    }
  }

  return results;
}

function extractCommentText(line: string): string | null {
  // Single-line comment
  const slashSlash = line.match(/\/\/(.+)/);
  if (slashSlash) return slashSlash[1];

  // Hash comment (Python, shell)
  const hash = line.match(/^\s*#(.+)/);
  if (hash) return hash[1];

  // Block comment line
  const block = line.match(/\/\*(.+)\*\//);
  if (block) return block[1];

  // Continuation of block comment
  const blockCont = line.match(/^\s*\*(.+)/);
  if (blockCont) return blockCont[1];

  return null;
}
