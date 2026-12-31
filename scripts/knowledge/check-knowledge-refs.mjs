import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, '..', '..');

const ROOT_DOC_CANDIDATES = ['AGENTS.md', 'GEMINI.md', 'CLAUDE.md'];
const SCAN_DIRS = ['.ai', '.agents/skills'];

const ROOT_PREFIX_RE =
  /^(?:\.\/)?((?:src|tests|scripts|docs|\.ai|\.github|\.agents)\/[A-Za-z0-9._/@-]+)$/;
const ROOT_FILE_RE =
  /^(?:\.\/)?(AGENTS\.md|GEMINI\.md|CLAUDE\.md|README\.md|LICENSE|package\.json|tsconfig\.json|tsdown\.config\.ts|biome\.json|vitest\.config\.ts|playwright\.config\.ts|pnpm-workspace\.yaml)$/;
const PLACEHOLDER_RE = /[*<>{}$]|\.\.\./;
const EXTERNAL_SCHEME_RE = /^(?:https?:|mailto:|tel:|data:)/i;

const gitIgnoreCache = new Map();

function toPosixPath(filePath) {
  return filePath.replaceAll('\\', '/');
}

function isGitIgnored(repoRelativePath) {
  const normalized = toPosixPath(repoRelativePath).replace(/^\.\//, '');
  if (gitIgnoreCache.has(normalized)) {
    return gitIgnoreCache.get(normalized);
  }
  try {
    execFileSync('git', ['check-ignore', '--quiet', '--', normalized], {
      cwd: ROOT_DIR,
      stdio: 'ignore',
    });
    gitIgnoreCache.set(normalized, true);
    return true;
  } catch (error) {
    // Exit status 1 means the path is not ignored; any other error falls back to not ignored.
    const status =
      error && typeof error === 'object' && 'status' in error
        ? error.status
        : null;
    const ignored = status === 0;
    gitIgnoreCache.set(normalized, ignored);
    return ignored;
  }
}

function collectMarkdownFiles(dirAbsolute, results) {
  if (!existsSync(dirAbsolute)) {
    return;
  }
  for (const entry of readdirSync(dirAbsolute)) {
    const fullPath = resolve(dirAbsolute, entry);
    const relPath = toPosixPath(relative(ROOT_DIR, fullPath));
    if (isGitIgnored(relPath)) {
      continue;
    }
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      collectMarkdownFiles(fullPath, results);
    } else if (stat.isFile() && entry.endsWith('.md')) {
      results.push(fullPath);
    }
  }
}

function stripFencedCodeBlocks(markdown) {
  const lines = markdown.split(/\r?\n/);
  const output = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLength = 0;

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (!inFence) {
      const openMatch = /^(`{3,}|~{3,})/.exec(trimmed);
      if (openMatch) {
        inFence = true;
        fenceChar = openMatch[1][0];
        fenceLength = openMatch[1].length;
        output.push('');
        continue;
      }
      output.push(line);
      continue;
    }

    const closeMatch = /^(`{3,}|~{3,})[ \t]*$/.exec(trimmed);
    if (
      closeMatch &&
      closeMatch[1][0] === fenceChar &&
      closeMatch[1].length >= fenceLength
    ) {
      inFence = false;
      fenceChar = '';
      fenceLength = 0;
    }
    output.push('');
  }
  return output;
}

function extractLinkTarget(raw) {
  const trimmed = raw.trim();
  if (trimmed.startsWith('<')) {
    const end = trimmed.indexOf('>');
    if (end !== -1) {
      return trimmed.slice(1, end).trim();
    }
  }
  return trimmed.split(/\s+/)[0] ?? '';
}

function verifyFile(filePath) {
  const relFile = toPosixPath(relative(ROOT_DIR, filePath));
  const content = readFileSync(filePath, 'utf-8');
  const lines = stripFencedCodeBlocks(content);
  const errors = [];

  const mdLinkRe = /\[[^\]]*\]\(([^)]+)\)/g;
  const inlineCodeRe = /`([^`\r\n]+)`/g;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const line = lines[idx];

    for (const match of line.matchAll(mdLinkRe)) {
      const rawTarget = extractLinkTarget(match[1]);
      if (!rawTarget || rawTarget.startsWith('#')) {
        continue;
      }
      if (/^file:\/\//i.test(rawTarget)) {
        errors.push(
          `${relFile}:${lineNo} forbidden file:// link: ${rawTarget}`,
        );
        continue;
      }
      if (EXTERNAL_SCHEME_RE.test(rawTarget)) {
        continue;
      }

      const targetWithoutAnchor = rawTarget.split(/[?#]/)[0];
      if (!targetWithoutAnchor) {
        continue;
      }
      const resolvedTarget = resolve(dirname(filePath), targetWithoutAnchor);
      const targetRel = toPosixPath(relative(ROOT_DIR, resolvedTarget));
      if (isGitIgnored(targetRel)) {
        continue;
      }
      if (!existsSync(resolvedTarget)) {
        errors.push(
          `${relFile}:${lineNo} broken markdown link: ${rawTarget} (resolved: ${targetRel})`,
        );
      }
    }

    for (const match of line.matchAll(inlineCodeRe)) {
      const token = match[1].trim();
      if (!token || token.includes(' ') || PLACEHOLDER_RE.test(token)) {
        continue;
      }
      if (/^file:\/\/\/.+/.test(token)) {
        errors.push(`${relFile}:${lineNo} forbidden file:// path: ${token}`);
        continue;
      }

      const prefixMatch = ROOT_PREFIX_RE.exec(token);
      const rootFileMatch = ROOT_FILE_RE.exec(token);
      const candidate = prefixMatch?.[1] ?? rootFileMatch?.[1];
      if (!candidate) {
        continue;
      }

      const cleaned = posix.normalize(candidate).replace(/\/$/, '');
      if (cleaned.startsWith('..') || isGitIgnored(cleaned)) {
        continue;
      }
      const resolvedPath = resolve(ROOT_DIR, cleaned);
      if (!existsSync(resolvedPath)) {
        errors.push(`${relFile}:${lineNo} missing referenced path: ${token}`);
      }
    }
  }

  return errors;
}

function main() {
  const targetFiles = [];

  for (const candidate of ROOT_DOC_CANDIDATES) {
    const absPath = resolve(ROOT_DIR, candidate);
    if (existsSync(absPath) && !isGitIgnored(candidate)) {
      targetFiles.push(absPath);
    }
  }

  for (const scanDir of SCAN_DIRS) {
    collectMarkdownFiles(resolve(ROOT_DIR, scanDir), targetFiles);
  }

  const allErrors = [];
  for (const filePath of targetFiles) {
    allErrors.push(...verifyFile(filePath));
  }

  if (allErrors.length > 0) {
    console.error(
      `Knowledge reference check failed (${allErrors.length} issue(s) across ${targetFiles.length} file(s)):`,
    );
    for (const err of allErrors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `Knowledge reference check passed (${targetFiles.length} file(s) scanned, 0 broken references).`,
  );
}

main();
