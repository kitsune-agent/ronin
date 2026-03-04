import { parseImports, parseExports } from '../src/parsers/imports';

describe('parseImports - TypeScript/JavaScript', () => {
  test('parses named imports', () => {
    const content = `import { foo, bar } from './utils';\nimport type { Baz } from '../types';`;
    const imports = parseImports('src/index.ts', content, 'typescript');
    const tos = imports.map(i => i.to);
    expect(tos).toContain('./utils');
    expect(tos).toContain('../types');
  });

  test('parses default imports', () => {
    const content = `import React from 'react';\nimport express from 'express';`;
    const imports = parseImports('src/app.ts', content, 'typescript');
    const tos = imports.map(i => i.to);
    expect(tos).toContain('react');
    expect(tos).toContain('express');
  });

  test('parses side-effect imports', () => {
    const content = `import './styles.css';`;
    const imports = parseImports('src/app.ts', content, 'javascript');
    expect(imports.map(i => i.to)).toContain('./styles.css');
  });

  test('parses require statements', () => {
    const content = `const fs = require('fs');\nconst path = require('path');`;
    const imports = parseImports('src/utils.js', content, 'javascript');
    const tos = imports.map(i => i.to);
    expect(tos).toContain('fs');
    expect(tos).toContain('path');
  });

  test('parses re-exports', () => {
    const content = `export { default as Button } from './Button';\nexport * from './helpers';`;
    const imports = parseImports('src/index.ts', content, 'typescript');
    const tos = imports.map(i => i.to);
    expect(tos).toContain('./Button');
    expect(tos).toContain('./helpers');
  });

  test('marks local imports as resolved', () => {
    const content = `import { foo } from './local';\nimport { bar } from 'external';`;
    const imports = parseImports('src/index.ts', content, 'typescript');
    const local = imports.find(i => i.to === './local');
    const ext = imports.find(i => i.to === 'external');
    expect(local?.resolved).toBe('./local');
    expect(ext?.resolved).toBeUndefined();
  });
});

describe('parseImports - Python', () => {
  test('parses from imports', () => {
    const content = `from os import path\nfrom typing import List, Optional`;
    const imports = parseImports('app.py', content, 'python');
    const tos = imports.map(i => i.to);
    expect(tos).toContain('os');
    expect(tos).toContain('typing');
  });

  test('parses bare imports', () => {
    const content = `import json\nimport sys`;
    const imports = parseImports('app.py', content, 'python');
    const tos = imports.map(i => i.to);
    expect(tos).toContain('json');
    expect(tos).toContain('sys');
  });
});

describe('parseImports - Go', () => {
  test('parses import blocks', () => {
    const content = `import (\n  "fmt"\n  "os"\n  "github.com/gin-gonic/gin"\n)`;
    const imports = parseImports('main.go', content, 'go');
    const tos = imports.map(i => i.to);
    expect(tos).toContain('fmt');
    expect(tos).toContain('os');
    expect(tos).toContain('github.com/gin-gonic/gin');
  });
});

describe('parseExports', () => {
  test('parses named exports', () => {
    const content = `export const foo = 1;\nexport function bar() {}\nexport class Baz {}`;
    const exports = parseExports(content, 'typescript');
    expect(exports).toContain('foo');
    expect(exports).toContain('bar');
    expect(exports).toContain('Baz');
  });

  test('parses bracket exports', () => {
    const content = `export { foo, bar as baz };`;
    const exports = parseExports(content, 'typescript');
    expect(exports).toContain('foo');
    expect(exports).toContain('bar');
  });

  test('returns empty for non-JS languages', () => {
    const content = `def foo(): pass`;
    const exports = parseExports(content, 'python');
    expect(exports).toHaveLength(0);
  });
});
