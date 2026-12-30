import type { GasTemplateOptions } from './types.js';

export class GasTemplateError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`GasTemplateError: ${reason}`);
    this.name = 'GasTemplateError';
    this.reason = reason;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveVariable(
  variables: Record<string, unknown>,
  expression: string,
): { found: boolean; value: unknown } {
  if (Object.hasOwn(variables, expression)) {
    return { found: true, value: variables[expression] };
  }

  const segments = expression.split('.');
  let current: unknown = variables;
  for (const segment of segments) {
    if (
      current === null ||
      current === undefined ||
      typeof current !== 'object' ||
      !Object.hasOwn(current, segment)
    ) {
      return { found: false, value: undefined };
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return { found: true, value: current };
}

function checkSpecialUnicodeInScripts(html: string): void {
  const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi;
  let match: RegExpExecArray | null = scriptRegex.exec(html);
  while (match !== null) {
    const content = match[1];
    if (content.includes('\u2028') || content.includes('\u2029')) {
      const code = content.includes('\u2028') ? 'U+2028' : 'U+2029';
      throw new GasTemplateError(
        `Unescaped special Unicode character (${code}) found inside <script>. GAS HtmlTemplate.evaluate() corrupts raw ${code} and causes SyntaxError: Unexpected EOF. Enable Terser "format.ascii_only: true" (e.g. via vite-plugin-google-apps-script).`,
      );
    }
    match = scriptRegex.exec(html);
  }
}

const SUPPORTED_SCRIPTLET_RE =
  /^<\?(!?=)\s*(?:JSON\.stringify\(\s*([A-Za-z_$][\w$.]*)\s*\)|([A-Za-z_$][\w$.]*))\s*\?>$/;

/**
 * Lightweight emulation of GAS `HtmlTemplate.evaluate()` for pre-built HTML:
 * 1. Substitutes `<?!= expr ?>` (raw) and `<?= expr ?>` (HTML-escaped) from `variables`.
 * 2. Detects unresolved scriptlets (`<? ... ?>`).
 * 3. Detects unescaped U+2028 / U+2029 inside `<script>` tags that break `HtmlTemplate.evaluate()`.
 */
export function evaluateHtmlTemplate(
  rawHtml: string,
  options: GasTemplateOptions = {},
): string {
  const variables = options.variables ?? {};
  const checkSpecialUnicode = options.checkSpecialUnicode ?? true;
  const failOnUnresolvedScriptlets = options.failOnUnresolvedScriptlets ?? true;

  const html = rawHtml.replace(/<\?[\s\S]*?\?>/g, (fullMatch) => {
    const parsed = SUPPORTED_SCRIPTLET_RE.exec(fullMatch);
    if (parsed) {
      const tag = parsed[1];
      const jsonExpr = parsed[2];
      const plainExpr = parsed[3];
      const expr = jsonExpr ?? plainExpr;
      if (expr) {
        const resolved = resolveVariable(variables, expr);
        if (resolved.found) {
          const str = jsonExpr
            ? String(JSON.stringify(resolved.value))
            : resolved.value === null || resolved.value === undefined
              ? ''
              : String(resolved.value);
          return tag === '!=' ? str : escapeHtml(str);
        }
      }
    }

    if (failOnUnresolvedScriptlets) {
      throw new GasTemplateError(
        `Unresolved GAS scriptlet found in template HTML: ${fullMatch}. Provide it via "template.variables" or set "template.failOnUnresolvedScriptlets: false".`,
      );
    }
    return fullMatch;
  });

  if (checkSpecialUnicode) {
    checkSpecialUnicodeInScripts(html);
  }

  return html;
}
