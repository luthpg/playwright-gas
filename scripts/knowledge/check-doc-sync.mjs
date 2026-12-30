import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..', '..');

const RULES = [
  {
    id: 'public-api-and-package',
    label: 'Public API / package.json',
    severity: 'REQUIRED',
    match: (file) =>
      file === 'src/index.ts' ||
      file === 'src/types.ts' ||
      file === 'package.json',
    targets: ['README.md', '.ai/api-contract.md', '.ai/invariants.md'],
  },
  {
    id: 'core-implementation',
    label: 'Core implementation (src/**)',
    severity: 'RECOMMENDED',
    match: (file) =>
      file.startsWith('src/') &&
      file !== 'src/index.ts' &&
      file !== 'src/types.ts',
    targets: ['.ai/architecture.md', '.ai/patterns.md'],
  },
  {
    id: 'build-type-lint-config',
    label: 'Build / TypeScript / Biome configuration',
    severity: 'REQUIRED',
    match: (file) =>
      /^tsconfig(?:\.[^/]+)?\.json$/.test(file) ||
      file === 'tsdown.config.ts' ||
      file === 'biome.json',
    targets: ['.ai/invariants.md', '.ai/pitfalls/packaging-and-types.md'],
  },
  {
    id: 'tests-and-test-config',
    label: 'Tests / test runner configuration',
    severity: 'CHECK_IF_SPEC_CHANGED',
    match: (file) =>
      file.startsWith('tests/') ||
      file.endsWith('.test.ts') ||
      file.endsWith('.spec.ts') ||
      file === 'vitest.config.ts' ||
      file === 'playwright.config.ts',
    targets: ['.ai/testing.md'],
  },
  {
    id: 'workflow-ci',
    label: 'CI / release workflows',
    severity: 'REQUIRED',
    match: (file) =>
      /^\.github\/workflows\/.+\.ya?ml$/.test(file) ||
      file === '.github/workflows/actions.lock',
    targets: ['.ai/pitfalls/workflow-ci.md'],
  },
];

function parseArgs(argv) {
  let base = null;
  let ci = false;
  let exemptReason = process.env.DOC_SYNC_EXEMPT_REASON?.trim() ?? '';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--ci') {
      ci = true;
    } else if (arg === '--base') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        console.error('Error: --base requires a git ref argument.');
        process.exit(2);
      }
      base = next;
      i++;
    } else if (arg.startsWith('--base=')) {
      base = arg.slice('--base='.length);
    } else if (arg === '--exempt-reason') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        console.error('Error: --exempt-reason requires a reason argument.');
        process.exit(2);
      }
      exemptReason = next.trim();
      i++;
    } else if (arg.startsWith('--exempt-reason=')) {
      exemptReason = arg.slice('--exempt-reason='.length).trim();
    }
  }

  if (!exemptReason) {
    exemptReason = extractExemptReasonFromPrBody(process.env.PR_BODY ?? '');
  }

  return { base, ci, exemptReason };
}

function extractExemptReasonFromPrBody(prBody) {
  if (!prBody) {
    return '';
  }
  const directiveMatch =
    /^[ \t]*(?:[-*][ \t]+)?(?:doc-sync-exempt|更新不要)[ \t]*[:：][ \t]*(\S[^\r\n]*)$/im.exec(
      prBody,
    );
  return directiveMatch ? directiveMatch[1].trim() : '';
}

function runGit(args) {
  return execFileSync('git', args, {
    cwd: ROOT_DIR,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function hasGitRef(ref) {
  try {
    runGit(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

function resolveBaseRef(explicitBase) {
  if (explicitBase) {
    if (!hasGitRef(explicitBase)) {
      console.error(`Error: specified --base ref "${explicitBase}" not found.`);
      process.exit(2);
    }
    return explicitBase;
  }

  for (const candidate of ['origin/main', 'main', 'HEAD~1']) {
    if (hasGitRef(candidate)) {
      return candidate;
    }
  }
  return null;
}

function normalizeGitPath(rawPath) {
  let value = rawPath.trim();
  if (value.startsWith('"') && value.endsWith('"')) {
    value = value.slice(1, -1);
  }
  return value.replaceAll('\\', '/');
}

function collectChangedFiles(baseRef) {
  const files = new Set();

  if (baseRef) {
    try {
      const diffOutput = runGit([
        'diff',
        '--name-only',
        '--no-renames',
        `${baseRef}...HEAD`,
      ]);
      for (const line of diffOutput.split(/\r?\n/)) {
        const cleaned = normalizeGitPath(line);
        if (cleaned) {
          files.add(cleaned);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error running git diff against ${baseRef}: ${message}`);
      process.exit(2);
    }
  }

  try {
    const statusOutput = runGit(['status', '--porcelain', '--untracked-files']);
    for (const line of statusOutput.split(/\r?\n/)) {
      if (line.length < 4) {
        continue;
      }
      const rawEntry = line.slice(3);
      const pathPart = rawEntry.includes(' -> ')
        ? rawEntry.split(' -> ').at(-1)
        : rawEntry;
      if (pathPart) {
        const cleaned = normalizeGitPath(pathPart);
        if (cleaned) {
          files.add(cleaned);
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error running git status: ${message}`);
    process.exit(2);
  }

  return [...files].sort();
}

function main() {
  const { base, ci, exemptReason } = parseArgs(process.argv.slice(2));
  const resolvedBase = resolveBaseRef(base);
  const changedFiles = collectChangedFiles(resolvedBase);

  console.log(
    `Doc-sync check (base: ${resolvedBase ?? 'working-tree-only'}, mode: ${ci ? 'ci' : 'local'}, changed: ${changedFiles.length} file(s))`,
  );

  if (changedFiles.length === 0) {
    console.log('No changed files detected. Doc-sync check passed.');
    return;
  }

  const changedSet = new Set(changedFiles);
  let requiredMissingCount = 0;

  for (const rule of RULES) {
    const matchedFiles = changedFiles.filter(rule.match);
    if (matchedFiles.length === 0) {
      continue;
    }

    const updatedTargets = rule.targets.filter((target) =>
      changedSet.has(target),
    );
    const isSynced = updatedTargets.length > 0;

    if (isSynced) {
      console.log(
        `[SYNCED] [${rule.severity}] ${rule.label}: updated ${updatedTargets.join(', ')}`,
      );
      continue;
    }

    if (rule.severity === 'REQUIRED') {
      if (exemptReason) {
        console.log(
          `[EXEMPT] [REQUIRED] ${rule.label}: ${exemptReason}\n  Changed: ${matchedFiles.join(', ')}`,
        );
        continue;
      }
      requiredMissingCount++;
      console.error(
        `[MISSING] [REQUIRED] ${rule.label}\n  Changed: ${matchedFiles.join(', ')}\n  Update at least one of: ${rule.targets.join(', ')}`,
      );
    } else {
      console.log(
        `[REVIEW] [${rule.severity}] ${rule.label}\n  Changed: ${matchedFiles.join(', ')}\n  Check if updates needed in: ${rule.targets.join(', ')}`,
      );
    }
  }

  if (requiredMissingCount > 0) {
    if (ci) {
      console.error(
        `Doc-sync check failed in CI mode: ${requiredMissingCount} REQUIRED rule(s) have no synced documentation updates.`,
      );
      process.exit(1);
    }
    console.log(
      `Doc-sync check completed with ${requiredMissingCount} REQUIRED warning(s). Update docs before committing or confirm no spec change.`,
    );
    return;
  }

  console.log('Doc-sync check passed.');
}

main();
