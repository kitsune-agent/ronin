import * as fs from 'fs';
import * as path from 'path';
import { DiscoveredFile, readFile } from '../discovery';

export interface Decision {
  what: string;   // what was decided
  signal: string; // the code evidence
  file: string;   // where it appears
  impact: string; // what changes if this is modified
}

export function analyzeDecisions(rootPath: string, files: DiscoveredFile[]): Decision[] {
  const decisions: Decision[] = [];

  decisions.push(...analyzeConfigFiles(rootPath));
  decisions.push(...analyzePackageJson(rootPath));
  decisions.push(...analyzeEnvUsage(files));
  decisions.push(...analyzeErrorHandling(files));
  decisions.push(...analyzeDirectoryStructure(rootPath));

  return decisions;
}

function analyzeConfigFiles(rootPath: string): Decision[] {
  const decisions: Decision[] = [];

  // TypeScript config
  const tsconfigPath = path.join(rootPath, 'tsconfig.json');
  if (fs.existsSync(tsconfigPath)) {
    try {
      const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, 'utf-8'));
      const opts = tsconfig.compilerOptions ?? {};

      if (opts.strict === true) {
        decisions.push({
          what: 'TypeScript strict mode is enabled',
          signal: '"strict": true in tsconfig.json',
          file: 'tsconfig.json',
          impact: 'All code must satisfy strict null checks, no implicit any, etc. Disabling would allow looser typing.',
        });
      }

      if (opts.target) {
        decisions.push({
          what: `TypeScript compiles to ${opts.target}`,
          signal: `"target": "${opts.target}" in tsconfig.json`,
          file: 'tsconfig.json',
          impact: 'Changing target affects browser/Node compatibility and which JS features are transpiled vs passed through.',
        });
      }

      if (opts.paths && Object.keys(opts.paths).length > 0) {
        decisions.push({
          what: 'Path aliases are configured for module resolution',
          signal: `paths: ${JSON.stringify(Object.keys(opts.paths))}`,
          file: 'tsconfig.json',
          impact: 'Import aliases must be kept in sync between tsconfig, bundler config, and test runner config.',
        });
      }
    } catch {
      // ignore parse errors
    }
  }

  // ESLint config
  const eslintFiles = ['.eslintrc.json', '.eslintrc.js', '.eslintrc.yaml', 'eslint.config.js', 'eslint.config.mjs'];
  for (const f of eslintFiles) {
    if (fs.existsSync(path.join(rootPath, f))) {
      const content = readFile(path.join(rootPath, f)) ?? '';
      if (content.includes('@typescript-eslint')) {
        decisions.push({
          what: 'TypeScript ESLint rules are enforced',
          signal: '@typescript-eslint plugin in ESLint config',
          file: f,
          impact: 'Removing breaks type-aware linting; adding/removing rules changes what code is allowed.',
        });
      }
      if (content.includes('prettier')) {
        decisions.push({
          what: 'Prettier is integrated with ESLint',
          signal: 'eslint-config-prettier or eslint-plugin-prettier in ESLint config',
          file: f,
          impact: 'Code formatting is enforced at lint time. Changing Prettier config affects all formatting.',
        });
      }
      break;
    }
  }

  // Prettier config
  const prettierFiles = ['.prettierrc', '.prettierrc.json', '.prettierrc.js', 'prettier.config.js'];
  for (const f of prettierFiles) {
    const fp = path.join(rootPath, f);
    if (fs.existsSync(fp)) {
      decisions.push({
        what: 'Prettier is used for code formatting',
        signal: `${f} exists`,
        file: f,
        impact: 'All contributors must use Prettier or CI will fail on formatting checks.',
      });
      break;
    }
  }

  // Biome
  if (fs.existsSync(path.join(rootPath, 'biome.json'))) {
    decisions.push({
      what: 'Biome is used for linting and formatting',
      signal: 'biome.json exists',
      file: 'biome.json',
      impact: 'Biome replaces ESLint + Prettier. Switching away requires reconfiguring both.',
    });
  }

  // Docker
  if (fs.existsSync(path.join(rootPath, 'Dockerfile'))) {
    decisions.push({
      what: 'Application is containerized with Docker',
      signal: 'Dockerfile present',
      file: 'Dockerfile',
      impact: 'Deployment relies on Docker. Changes to runtime environment must be reflected here.',
    });
  }

  return decisions;
}

function analyzePackageJson(rootPath: string): Decision[] {
  const decisions: Decision[] = [];
  const pkgPath = path.join(rootPath, 'package.json');
  if (!fs.existsSync(pkgPath)) return decisions;

  let pkg: Record<string, unknown>;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  } catch {
    return decisions;
  }

  const scripts = (pkg.scripts ?? {}) as Record<string, string>;
  const deps = { ...((pkg.dependencies ?? {}) as Record<string, string>), ...((pkg.devDependencies ?? {}) as Record<string, string>) };

  // Test framework
  if ('jest' in deps) {
    decisions.push({ what: 'Jest is the test runner', signal: '"jest" in dependencies', file: 'package.json', impact: 'Test config, mocking patterns, and CI commands all depend on Jest.' });
  } else if ('vitest' in deps) {
    decisions.push({ what: 'Vitest is the test runner', signal: '"vitest" in dependencies', file: 'package.json', impact: 'Test config, mocking patterns, and CI commands all depend on Vitest.' });
  } else if ('mocha' in deps) {
    decisions.push({ what: 'Mocha is the test runner', signal: '"mocha" in dependencies', file: 'package.json', impact: 'Test config and CI commands depend on Mocha.' });
  }

  // Bundler
  if ('webpack' in deps) {
    decisions.push({ what: 'Webpack is the bundler', signal: '"webpack" in dependencies', file: 'package.json', impact: 'Build config, loaders, and plugins are webpack-specific.' });
  } else if ('vite' in deps) {
    decisions.push({ what: 'Vite is the build tool', signal: '"vite" in dependencies', file: 'package.json', impact: 'Build config is vite-specific. Dev server and HMR depend on Vite.' });
  } else if ('esbuild' in deps) {
    decisions.push({ what: 'esbuild is used for bundling/transpilation', signal: '"esbuild" in dependencies', file: 'package.json', impact: 'Build pipeline depends on esbuild. Extremely fast but fewer plugins than webpack.' });
  } else if ('rollup' in deps) {
    decisions.push({ what: 'Rollup is the bundler', signal: '"rollup" in dependencies', file: 'package.json', impact: 'Build config and plugins are rollup-specific.' });
  }

  // Framework
  if ('react' in deps) {
    decisions.push({ what: 'React is the UI framework', signal: '"react" in dependencies', file: 'package.json', impact: 'All UI components use React patterns. Switching frameworks requires full rewrite.' });
  } else if ('vue' in deps) {
    decisions.push({ what: 'Vue is the UI framework', signal: '"vue" in dependencies', file: 'package.json', impact: 'All UI components use Vue patterns.' });
  } else if ('svelte' in deps) {
    decisions.push({ what: 'Svelte is the UI framework', signal: '"svelte" in dependencies', file: 'package.json', impact: 'Components use Svelte compilation model.' });
  }

  // ORM / Database
  if ('prisma' in deps || '@prisma/client' in deps) {
    decisions.push({ what: 'Prisma is the ORM', signal: '"prisma" or "@prisma/client" in dependencies', file: 'package.json', impact: 'Schema defined in prisma/schema.prisma. Migrations managed by Prisma CLI.' });
  } else if ('typeorm' in deps) {
    decisions.push({ what: 'TypeORM is the ORM', signal: '"typeorm" in dependencies', file: 'package.json', impact: 'Entities and migrations use TypeORM decorators and schema.' });
  } else if ('drizzle-orm' in deps) {
    decisions.push({ what: 'Drizzle ORM is used for database access', signal: '"drizzle-orm" in dependencies', file: 'package.json', impact: 'Schema defined in TypeScript. Migrations managed by Drizzle Kit.' });
  } else if ('mongoose' in deps) {
    decisions.push({ what: 'Mongoose is used (MongoDB)', signal: '"mongoose" in dependencies', file: 'package.json', impact: 'Data is schemaless MongoDB. Schemas defined via Mongoose models.' });
  }

  // Build scripts
  const interestingScripts = ['build', 'test', 'lint', 'deploy', 'start', 'dev', 'prepare', 'preinstall', 'postinstall'];
  for (const scriptName of interestingScripts) {
    if (scripts[scriptName]) {
      decisions.push({
        what: `"${scriptName}" script: ${scripts[scriptName]}`,
        signal: `scripts.${scriptName} in package.json`,
        file: 'package.json',
        impact: `This is how the project is ${scriptName === 'build' ? 'built' : scriptName === 'test' ? 'tested' : scriptName === 'deploy' ? 'deployed' : 'run'}.`,
      });
    }
  }

  // Module type
  if (pkg.type === 'module') {
    decisions.push({
      what: 'Project uses ES modules (type: "module")',
      signal: '"type": "module" in package.json',
      file: 'package.json',
      impact: 'All .js files are treated as ESM. CommonJS require() does not work without special handling.',
    });
  }

  return decisions;
}

function analyzeEnvUsage(files: DiscoveredFile[]): Decision[] {
  const envVars = new Set<string>();
  const envVarRe = /process\.env\.([A-Z_][A-Z0-9_]*)/g;

  for (const file of files) {
    const content = readFile(file.absolutePath);
    if (!content) continue;
    let m: RegExpExecArray | null;
    envVarRe.lastIndex = 0;
    while ((m = envVarRe.exec(content)) !== null) {
      if (m[1]) envVars.add(m[1]);
    }
  }

  if (envVars.size === 0) return [];

  const vars = [...envVars].sort();
  return [{
    what: `${vars.length} environment variable(s) used at runtime`,
    signal: vars.slice(0, 10).join(', ') + (vars.length > 10 ? ` ... (${vars.length - 10} more)` : ''),
    file: 'multiple files',
    impact: 'These env vars must be set in all deployment environments. Missing vars may cause silent failures.',
  }];
}

function analyzeErrorHandling(files: DiscoveredFile[]): Decision[] {
  const decisions: Decision[] = [];

  let customErrorClasses = 0;
  let silentCatches = 0;
  let errorBoundaries = 0;
  const customErrorRe = /class\s+\w*[Ee]rror\w*\s+extends\s+(?:Error|\w+Error)/g;
  const silentCatchRe = /catch\s*\([^)]*\)\s*\{\s*\}/g;
  const errorBoundaryRe = /componentDidCatch|ErrorBoundary/g;

  for (const file of files) {
    const content = readFile(file.absolutePath);
    if (!content) continue;

    customErrorRe.lastIndex = 0;
    silentCatchRe.lastIndex = 0;
    errorBoundaryRe.lastIndex = 0;

    customErrorClasses += (content.match(customErrorRe) ?? []).length;
    silentCatches += (content.match(silentCatchRe) ?? []).length;
    errorBoundaries += (content.match(errorBoundaryRe) ?? []).length;
  }

  if (customErrorClasses > 0) {
    decisions.push({
      what: `Custom error hierarchy (${customErrorClasses} custom error class${customErrorClasses > 1 ? 'es' : ''})`,
      signal: `class XxxError extends Error patterns found`,
      file: 'multiple files',
      impact: 'Error handling code should catch specific error types. New errors should extend the custom hierarchy.',
    });
  }

  if (silentCatches > 2) {
    decisions.push({
      what: `${silentCatches} silent catch blocks (errors swallowed)`,
      signal: 'catch() {} — empty catch blocks',
      file: 'multiple files',
      impact: 'Errors are being silently discarded. This is a code smell and may hide real problems.',
    });
  }

  if (errorBoundaries > 0) {
    decisions.push({
      what: 'React error boundaries are used for UI error handling',
      signal: 'componentDidCatch or ErrorBoundary usage',
      file: 'multiple files',
      impact: 'UI errors are caught gracefully. New async operations should be wrapped in error boundaries.',
    });
  }

  return decisions;
}

function analyzeDirectoryStructure(rootPath: string): Decision[] {
  const decisions: Decision[] = [];

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(rootPath, { withFileTypes: true });
  } catch {
    return decisions;
  }

  const topDirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name);

  // Feature-based structure
  const featureIndicators = ['features', 'modules', 'domains', 'pages', 'routes'];
  const layerIndicators = ['controllers', 'services', 'models', 'repositories', 'handlers', 'middleware'];

  const hasFeatureDirs = topDirs.some(d => featureIndicators.includes(d.toLowerCase()));
  const hasLayerDirs = topDirs.some(d => layerIndicators.includes(d.toLowerCase()));

  if (hasFeatureDirs) {
    decisions.push({
      what: 'Feature-based directory organization',
      signal: `Top-level directories include: ${topDirs.filter(d => featureIndicators.includes(d.toLowerCase())).join(', ')}`,
      file: '(root directory)',
      impact: 'New functionality belongs in its own feature directory. Cross-feature dependencies are architectural violations.',
    });
  } else if (hasLayerDirs) {
    decisions.push({
      what: 'Layer-based directory organization (MVC-style)',
      signal: `Top-level directories include: ${topDirs.filter(d => layerIndicators.includes(d.toLowerCase())).join(', ')}`,
      file: '(root directory)',
      impact: 'New functionality is split across layer directories. Changes often touch multiple directories.',
    });
  }

  if (topDirs.includes('src')) {
    decisions.push({
      what: 'Source code lives under src/',
      signal: 'src/ directory at root',
      file: '(root directory)',
      impact: 'All source code should remain under src/. Root-level files are config only.',
    });
  }

  return decisions;
}
