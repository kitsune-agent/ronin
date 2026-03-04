import { extractAnnotatedComments, extractSuppressions } from '../src/parsers/comments';

describe('extractAnnotatedComments', () => {
  test('extracts TODO comments', () => {
    const content = `
const x = 1;
// TODO: fix this later
const y = 2;
`;
    const comments = extractAnnotatedComments(content);
    expect(comments.some(c => c.tag === 'TODO')).toBe(true);
  });

  test('extracts HACK comments', () => {
    const content = `
// HACK: this is a workaround for the library bug
function doThing() {}
`;
    const comments = extractAnnotatedComments(content);
    expect(comments.some(c => c.tag === 'HACK')).toBe(true);
  });

  test('extracts FIXME comments', () => {
    const content = `// FIXME: memory leak here`;
    const comments = extractAnnotatedComments(content);
    expect(comments.some(c => c.tag === 'FIXME')).toBe(true);
  });

  test('extracts warning word comments', () => {
    const content = `// Be careful: this modifies global state`;
    const comments = extractAnnotatedComments(content);
    expect(comments.length).toBeGreaterThan(0);
  });

  test('includes correct line numbers', () => {
    const content = `const a = 1;\n// TODO: fix me\nconst b = 2;`;
    const comments = extractAnnotatedComments(content);
    const todo = comments.find(c => c.tag === 'TODO');
    expect(todo?.line).toBe(2);
  });

  test('includes surrounding context', () => {
    const content = `const before = 1;\n// TODO: fix this\nconst after = 2;`;
    const comments = extractAnnotatedComments(content);
    const todo = comments.find(c => c.tag === 'TODO');
    expect(todo?.context).toContain('before');
    expect(todo?.context).toContain('after');
  });
});

describe('extractSuppressions', () => {
  test('extracts ts-ignore', () => {
    const content = `
const x = 1;
// @ts-ignore
const y: string = 1 as unknown;
`;
    const suppressions = extractSuppressions(content);
    expect(suppressions.some(s => s.tag === 'ts-ignore')).toBe(true);
  });

  test('extracts ts-expect-error', () => {
    const content = `// @ts-expect-error - intentional`;
    const suppressions = extractSuppressions(content);
    expect(suppressions.some(s => s.tag === 'ts-expect-error')).toBe(true);
  });

  test('extracts eslint-disable-next-line', () => {
    const content = `// eslint-disable-next-line no-console\nconsole.log('debug');`;
    const suppressions = extractSuppressions(content);
    expect(suppressions.some(s => s.tag === 'eslint-disable')).toBe(true);
  });

  test('returns correct line number', () => {
    const content = `const a = 1;\n// @ts-ignore\nconst b = 2;`;
    const suppressions = extractSuppressions(content);
    const tsIgnore = suppressions.find(s => s.tag === 'ts-ignore');
    expect(tsIgnore?.line).toBe(2);
  });
});
