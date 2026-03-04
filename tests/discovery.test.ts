import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { discoverFiles } from '../src/discovery';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ronin-test-'));
}

function cleanup(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}

describe('discoverFiles', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTempDir();
  });

  afterEach(() => {
    cleanup(tmpDir);
  });

  test('discovers TypeScript files', () => {
    fs.writeFileSync(path.join(tmpDir, 'index.ts'), 'export const x = 1;');
    fs.writeFileSync(path.join(tmpDir, 'utils.tsx'), 'export default () => null;');

    const files = discoverFiles(tmpDir, { maxDepth: 5, ignorePatterns: [] });
    const paths = files.map(f => f.relativePath);

    expect(paths).toContain('index.ts');
    expect(paths).toContain('utils.tsx');
  });

  test('discovers nested files', () => {
    fs.mkdirSync(path.join(tmpDir, 'src'));
    fs.mkdirSync(path.join(tmpDir, 'src', 'utils'));
    fs.writeFileSync(path.join(tmpDir, 'src', 'index.ts'), '');
    fs.writeFileSync(path.join(tmpDir, 'src', 'utils', 'helpers.ts'), '');

    const files = discoverFiles(tmpDir, { maxDepth: 5, ignorePatterns: [] });
    const paths = files.map(f => f.relativePath);

    expect(paths).toContain(path.join('src', 'index.ts'));
    expect(paths).toContain(path.join('src', 'utils', 'helpers.ts'));
  });

  test('respects maxDepth', () => {
    fs.mkdirSync(path.join(tmpDir, 'a'));
    fs.mkdirSync(path.join(tmpDir, 'a', 'b'));
    fs.mkdirSync(path.join(tmpDir, 'a', 'b', 'c'));
    fs.writeFileSync(path.join(tmpDir, 'a', 'file.ts'), '');
    fs.writeFileSync(path.join(tmpDir, 'a', 'b', 'file.ts'), '');
    fs.writeFileSync(path.join(tmpDir, 'a', 'b', 'c', 'deep.ts'), '');

    const files = discoverFiles(tmpDir, { maxDepth: 2, ignorePatterns: [] });
    const paths = files.map(f => f.relativePath);

    // depth 1 = a/file.ts ✓, depth 2 = a/b/file.ts ✓, depth 3 = a/b/c/deep.ts ✗
    expect(paths.some(p => p.includes('deep.ts'))).toBe(false);
  });

  test('ignores node_modules by default', () => {
    fs.mkdirSync(path.join(tmpDir, 'node_modules'));
    fs.mkdirSync(path.join(tmpDir, 'node_modules', 'lodash'));
    fs.writeFileSync(path.join(tmpDir, 'node_modules', 'lodash', 'index.js'), '');
    fs.writeFileSync(path.join(tmpDir, 'index.ts'), '');

    const files = discoverFiles(tmpDir, { maxDepth: 5, ignorePatterns: [] });
    const paths = files.map(f => f.relativePath);

    expect(paths.some(p => p.includes('node_modules'))).toBe(false);
    expect(paths).toContain('index.ts');
  });

  test('respects .gitignore', () => {
    fs.writeFileSync(path.join(tmpDir, '.gitignore'), 'dist/\n*.log\n');
    fs.mkdirSync(path.join(tmpDir, 'dist'));
    fs.writeFileSync(path.join(tmpDir, 'dist', 'bundle.js'), '');
    fs.writeFileSync(path.join(tmpDir, 'index.ts'), '');
    fs.writeFileSync(path.join(tmpDir, 'debug.log'), '// log');

    const files = discoverFiles(tmpDir, { maxDepth: 5, ignorePatterns: [] });
    const paths = files.map(f => f.relativePath);

    expect(paths.some(p => p.startsWith('dist'))).toBe(false);
    expect(paths).toContain('index.ts');
  });

  test('filters by language', () => {
    fs.writeFileSync(path.join(tmpDir, 'index.ts'), '');
    fs.writeFileSync(path.join(tmpDir, 'app.py'), '');
    fs.writeFileSync(path.join(tmpDir, 'main.go'), '');

    const files = discoverFiles(tmpDir, { maxDepth: 5, ignorePatterns: [], language: 'typescript' });
    const paths = files.map(f => f.relativePath);

    expect(paths).toContain('index.ts');
    expect(paths.some(p => p.endsWith('.py') || p.endsWith('.go'))).toBe(false);
  });

  test('respects custom ignore patterns', () => {
    fs.writeFileSync(path.join(tmpDir, 'index.ts'), '');
    fs.writeFileSync(path.join(tmpDir, 'index.test.ts'), '');

    const files = discoverFiles(tmpDir, { maxDepth: 5, ignorePatterns: ['*.test.*'] });
    const paths = files.map(f => f.relativePath);

    expect(paths).toContain('index.ts');
    expect(paths.some(p => p.includes('.test.'))).toBe(false);
  });
});
