import { Language } from '../discovery';

export interface ImportEdge {
  from: string;  // relative file path
  to: string;    // raw import string
  resolved?: string; // resolved relative path if local
}

// Matches: import ... from 'foo' / import 'foo'
const TS_JS_IMPORT_RE = /^\s*import\s+(?:.*?\s+from\s+)?['"]([^'"]+)['"]/gm;
// Matches: require('foo')
const TS_JS_REQUIRE_RE = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/gm;
// Matches: export ... from 'foo'
const TS_JS_EXPORT_RE = /^\s*export\s+(?:.*?\s+from\s+)?['"]([^'"]+)['"]/gm;

// Python: import foo / from foo import bar
const PY_FROM_IMPORT_RE = /^\s*from\s+([\w.]+)\s+import/gm;
const PY_BARE_IMPORT_RE = /^\s*import\s+([\w.]+)/gm;

// Go: import "pkg" or import ( "pkg" ... )
const GO_IMPORT_RE = /["'`]([\w./-]+)["'`]/gm;

// Rust: use crate::foo / mod foo;
const RUST_USE_RE = /^\s*use\s+([\w:]+)/gm;

export function parseImports(filePath: string, content: string, language: Language): ImportEdge[] {
  switch (language) {
    case 'typescript':
    case 'javascript':
      return parseTsJsImports(filePath, content);
    case 'python':
      return parsePythonImports(filePath, content);
    case 'go':
      return parseGoImports(filePath, content);
    case 'rust':
      return parseRustImports(filePath, content);
    default:
      return [];
  }
}

function parseTsJsImports(filePath: string, content: string): ImportEdge[] {
  const imports = new Set<string>();

  for (const re of [TS_JS_IMPORT_RE, TS_JS_REQUIRE_RE, TS_JS_EXPORT_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content)) !== null) {
      const raw = m[1];
      if (raw) imports.add(raw);
    }
  }

  return [...imports].map((raw) => ({
    from: filePath,
    to: raw,
    resolved: raw.startsWith('.') ? raw : undefined,
  }));
}

function parsePythonImports(filePath: string, content: string): ImportEdge[] {
  const imports = new Set<string>();

  PY_FROM_IMPORT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = PY_FROM_IMPORT_RE.exec(content)) !== null) {
    if (m[1]) imports.add(m[1]);
  }

  PY_BARE_IMPORT_RE.lastIndex = 0;
  while ((m = PY_BARE_IMPORT_RE.exec(content)) !== null) {
    if (m[1]) imports.add(m[1]);
  }

  return [...imports].map((raw) => ({ from: filePath, to: raw }));
}

function parseGoImports(filePath: string, content: string): ImportEdge[] {
  // Find import blocks
  const importBlock = content.match(/\bimport\s*\(([^)]*)\)/s)?.[1] ?? '';
  const singleImport = content.match(/\bimport\s+"([^"]+)"/)?.[1];

  const imports = new Set<string>();
  if (importBlock) {
    GO_IMPORT_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = GO_IMPORT_RE.exec(importBlock)) !== null) {
      if (m[1]) imports.add(m[1]);
    }
  }
  if (singleImport) imports.add(singleImport);

  return [...imports].map((raw) => ({ from: filePath, to: raw }));
}

function parseRustImports(filePath: string, content: string): ImportEdge[] {
  const imports = new Set<string>();
  RUST_USE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RUST_USE_RE.exec(content)) !== null) {
    if (m[1]) imports.add(m[1]);
  }
  return [...imports].map((raw) => ({ from: filePath, to: raw }));
}

export function parseExports(content: string, language: Language): string[] {
  if (language !== 'typescript' && language !== 'javascript') return [];

  const exports = new Set<string>();

  // export const/function/class/type/interface Foo
  const namedExport = /^\s*export\s+(?:default\s+)?(?:const|function|class|type|interface|enum|abstract class)\s+(\w+)/gm;
  let m: RegExpExecArray | null;
  namedExport.lastIndex = 0;
  while ((m = namedExport.exec(content)) !== null) {
    if (m[1]) exports.add(m[1]);
  }

  // export { Foo, Bar }
  const bracketExport = /^\s*export\s*\{([^}]+)\}/gm;
  bracketExport.lastIndex = 0;
  while ((m = bracketExport.exec(content)) !== null) {
    if (m[1]) {
      for (const name of m[1].split(',')) {
        const trimmed = name.trim().split(/\s+as\s+/)[0].trim();
        if (trimmed && trimmed !== 'default') exports.add(trimmed);
      }
    }
  }

  // module.exports = { Foo }
  const moduleExports = /module\.exports\s*=\s*\{([^}]+)\}/gm;
  moduleExports.lastIndex = 0;
  while ((m = moduleExports.exec(content)) !== null) {
    if (m[1]) {
      for (const name of m[1].split(',')) {
        const trimmed = name.trim().split(':')[0].trim();
        if (trimmed) exports.add(trimmed);
      }
    }
  }

  return [...exports];
}
