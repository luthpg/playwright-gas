import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  evaluateHtmlTemplate,
  type GasAsyncHandlerMap,
  type GasHandlerMap,
  GasSerializationError,
  GasTemplateError,
  getSandboxAttribute,
  injectClientShim,
  type MountGasOptions,
  normalizeLocationInit,
  serializeReturnValue,
} from '../src/index.js';

describe('getSandboxAttribute', () => {
  it('includes allow-top-navigation-by-user-activation for webapp', () => {
    const attr = getSandboxAttribute('webapp');
    expect(attr).toContain('allow-scripts');
    expect(attr).toContain('allow-same-origin');
    expect(attr).toContain('allow-top-navigation-by-user-activation');
  });

  it('omits allow-top-navigation-by-user-activation for dialog and sidebar', () => {
    expect(getSandboxAttribute('dialog')).not.toContain(
      'allow-top-navigation-by-user-activation',
    );
    expect(getSandboxAttribute('sidebar')).not.toContain(
      'allow-top-navigation-by-user-activation',
    );
  });
});

describe('injectClientShim', () => {
  const shim = '<script>window.__shim=1;</script>';

  it('injects immediately after <head> regardless of case or attributes', () => {
    const html =
      '<!doctype html><html><HEAD lang="ja"><title>x</title></HEAD><body></body></html>';
    const result = injectClientShim(html, shim);
    expect(result).toBe(
      `<!doctype html><html><HEAD lang="ja">${shim}<title>x</title></HEAD><body></body></html>`,
    );
  });

  it('injects after <!doctype html> when <head> is absent', () => {
    const html = '<!DOCTYPE html><body>hello</body>';
    expect(injectClientShim(html, shim)).toBe(
      `<!DOCTYPE html>${shim}<body>hello</body>`,
    );
  });

  it('prepends when neither <head> nor doctype exists', () => {
    const html = '<div>fragment</div>';
    expect(injectClientShim(html, shim)).toBe(`${shim}<div>fragment</div>`);
  });

  it('ignores <head> inside HTML comments and quoted attribute values', () => {
    const commented =
      '<!doctype html><!-- <head> --><html><head><title>x</title></head><body></body></html>';
    expect(injectClientShim(commented, shim)).toBe(
      `<!doctype html><!-- <head> --><html><head>${shim}<title>x</title></head><body></body></html>`,
    );

    const quotedAttr =
      '<!doctype html><html data-info="<head>"><body data-tag="<head>">ok</body></html>';
    expect(injectClientShim(quotedAttr, shim)).toBe(
      `<!doctype html>${shim}<html data-info="<head>"><body data-tag="<head>">ok</body></html>`,
    );

    const inScriptBody =
      '<!doctype html><script>const s = "<head></head>";</script><body>ok</body>';
    expect(injectClientShim(inScriptBody, shim)).toBe(
      `<!doctype html>${shim}<script>const s = "<head></head>";</script><body>ok</body>`,
    );
  });
});

describe('normalizeLocationInit', () => {
  it('normalizes parameter, parameters, and leading # in hash', () => {
    const loc = normalizeLocationInit({
      parameter: { page: '2' },
      parameters: { tag: ['a', 'b'] },
      hash: '#section-1',
    });
    expect(loc).toEqual({
      parameter: { page: '2', tag: 'a' },
      parameters: { page: ['2'], tag: ['a', 'b'] },
      hash: 'section-1',
    });
  });

  it('returns empty defaults when omitted', () => {
    expect(normalizeLocationInit()).toEqual({
      parameter: {},
      parameters: {},
      hash: '',
    });
  });

  it('uses own-property checks for inherited Object.prototype keys like toString and constructor', () => {
    const loc = normalizeLocationInit({
      parameter: { toString: 'x', constructor: 'y' },
    });
    expect(loc.parameter.toString).toBe('x');
    expect(loc.parameters.toString).toEqual(['x']);
    expect(loc.parameter.constructor).toBe('y');
    expect(loc.parameters.constructor).toEqual(['y']);
  });
});

describe('serializeReturnValue', () => {
  it('serializes primitives, nullish values, numbers, and bigint per GAS behavior', () => {
    expect(serializeReturnValue(undefined)).toBeNull();
    expect(serializeReturnValue(null)).toBeNull();
    expect(serializeReturnValue(Number.NaN)).toBeNull();
    expect(serializeReturnValue(Number.POSITIVE_INFINITY)).toBeNull();
    expect(serializeReturnValue(-0)).toBe(0);
    expect(Object.is(serializeReturnValue(-0), -0)).toBe(false);
    expect(serializeReturnValue(42n)).toBe('42');
    expect(
      serializeReturnValue({
        a: undefined,
        b: 1,
        c: [1, undefined, Number.NaN, Number.NEGATIVE_INFINITY],
        m: new Map([['k', 'v']]),
        s: new Set([1]),
        r: /abc/,
      }),
    ).toEqual({
      a: null,
      b: 1,
      c: [1, null, null, null],
      m: {},
      s: {},
      r: {},
    });
  });

  it('throws GasSerializationError with path when Date is returned in throw mode', () => {
    const payload = {
      items: [{ id: '1', createdAt: new Date('2026-01-01T00:00:00Z') }],
    };
    expect(() => serializeReturnValue(payload)).toThrow(GasSerializationError);
    try {
      serializeReturnValue(payload);
    } catch (err) {
      expect(err).toBeInstanceOf(GasSerializationError);
      expect((err as GasSerializationError).path).toBe('$.items[0].createdAt');
    }
  });

  it('returns null for the entire payload when Date is returned in nullify mode', () => {
    const payload = {
      ok: true,
      nested: { at: new Date('2026-01-01T00:00:00Z') },
    };
    expect(
      serializeReturnValue(payload, { onReturnDate: 'nullify' }),
    ).toBeNull();
  });

  it('throws GasSerializationError on circular references', () => {
    const obj: Record<string, unknown> = { name: 'loop' };
    obj.self = obj;
    expect(() => serializeReturnValue(obj)).toThrow(GasSerializationError);
  });

  it('rejects Uint8Array and ArrayBuffer in throw mode and nullifies in nullify mode', () => {
    expect(() =>
      serializeReturnValue({ bytes: new Uint8Array([1, 2, 3]) }),
    ).toThrow(GasSerializationError);
    expect(
      serializeReturnValue(
        { bytes: new Uint8Array([1, 2, 3]) },
        { onReturnDate: 'nullify' },
      ),
    ).toBeNull();
  });

  it('detects cross-realm Date and ArrayBuffer created in node:vm', () => {
    const vmDate = vm.runInNewContext('new Date("2026-01-01T00:00:00Z")');
    const vmBuffer = vm.runInNewContext('new ArrayBuffer(8)');

    expect(() => serializeReturnValue({ d: vmDate })).toThrow(
      GasSerializationError,
    );
    expect(
      serializeReturnValue({ d: vmDate }, { onReturnDate: 'nullify' }),
    ).toBeNull();

    expect(() => serializeReturnValue({ b: vmBuffer })).toThrow(
      GasSerializationError,
    );
    expect(
      serializeReturnValue({ b: vmBuffer }, { onReturnDate: 'nullify' }),
    ).toBeNull();
  });

  it('preserves own __proto__ key when serializing return values', () => {
    const input = JSON.parse('{"__proto__":{"keep":1},"normal":2}');
    const output = serializeReturnValue(input) as Record<string, unknown>;
    expect(Object.hasOwn(output, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(output, '__proto__')?.value).toEqual(
      { keep: 1 },
    );
    expect(output.normal).toBe(2);
  });
});

describe('evaluateHtmlTemplate', () => {
  it('substitutes <?!= raw ?>, <?= escaped ?>, and <?!= JSON.stringify(var) ?> including dotted paths', () => {
    const html =
      '<h1><?= user.name ?></h1><script>var d=JSON.parse(\'<?!= payload ?>\');var p="<?!= JSON.stringify(parameters) ?>";</script>';
    const evaluated = evaluateHtmlTemplate(html, {
      variables: {
        user: { name: '<b>Bob</b>' },
        payload: '{"ok":true}',
        parameters: JSON.stringify({ siteTitle: 'Lab' }),
      },
    });
    expect(evaluated).toBe(
      '<h1>&lt;b&gt;Bob&lt;/b&gt;</h1><script>var d=JSON.parse(\'{"ok":true}\');var p=""{\\"siteTitle\\":\\"Lab\\"}"";</script>',
    );
  });

  it('throws GasTemplateError when raw U+2028 or U+2029 is present inside <script>', () => {
    const html = '<script>var s = "a\u2028b";</script>';
    expect(() => evaluateHtmlTemplate(html)).toThrow(GasTemplateError);
    expect(() =>
      evaluateHtmlTemplate('<script>var s = "a\u2028b";</script \n>'),
    ).toThrow(GasTemplateError);
    expect(evaluateHtmlTemplate(html, { checkSpecialUnicode: false })).toBe(
      html,
    );
  });

  it('throws GasTemplateError on unresolved scriptlets unless opted out', () => {
    const html = '<p><?= unknownKey ?></p>';
    expect(() => evaluateHtmlTemplate(html)).toThrow(GasTemplateError);
    expect(
      evaluateHtmlTemplate(html, { failOnUnresolvedScriptlets: false }),
    ).toBe(html);
  });

  it('stringifies JSON.stringify(undefined) consistently for both raw and escaped scriptlets', () => {
    expect(
      evaluateHtmlTemplate('<?= JSON.stringify(value) ?>', {
        variables: { value: undefined },
      }),
    ).toBe('undefined');
    expect(
      evaluateHtmlTemplate('<?!= JSON.stringify(value) ?>', {
        variables: { value: undefined },
      }),
    ).toBe('undefined');
  });

  it('does not treat scriptlet-like text inside substituted values as unresolved', () => {
    expect(
      evaluateHtmlTemplate('<?!= value ?>', {
        variables: { value: '<?xml version="1.0"?>' },
      }),
    ).toBe('<?xml version="1.0"?>');
  });
});

describe('GasAsyncHandlerMap typing', () => {
  it('accepts both synchronous and Promise-returning mock implementations for sync server interfaces', async () => {
    interface ServerScripts {
      getUser: (id: string) => { id: string; name: string };
      saveItem: (title: string) => void;
    }

    // Compatible with @ciderjs/gasnuki PartialScriptType<ServerScripts>
    const gasnukiMocks: Partial<{
      getUser: (id: string) => Promise<{ id: string; name: string }>;
      saveItem: (title: string) => Promise<void>;
    }> = {
      getUser: async (id) => ({ id, name: `User ${id}` }),
    };

    const saved: string[] = [];
    const options: MountGasOptions<ServerScripts> = {
      htmlContent: '<div>ok</div>',
      handlers: {
        ...gasnukiMocks,
        // Contextual void return (Array.prototype.push returns number) must remain assignable
        saveItem: (title) => saved.push(title),
      },
    };

    // Forwarding Partial<T> from a generic wrapper must remain assignable
    function createWrapperOptions<T extends GasHandlerMap<T>>(
      handlers: Partial<T>,
    ): MountGasOptions<T> {
      return {
        htmlContent: '<div>ok</div>',
        handlers,
      };
    }

    const wrapped = createWrapperOptions<ServerScripts>({
      saveItem: (title) => {
        saved.push(title);
      },
    });

    const asyncMap: Partial<GasAsyncHandlerMap<ServerScripts>> =
      options.handlers ?? {};
    expect(await asyncMap.getUser?.('42')).toEqual({
      id: '42',
      name: 'User 42',
    });
    asyncMap.saveItem?.('a');
    wrapped.handlers?.saveItem?.('b');
    expect(saved).toEqual(['a', 'b']);
  });
});
