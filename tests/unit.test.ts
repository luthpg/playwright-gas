import { describe, expect, it } from 'vitest';
import {
  GasSerializationError,
  getSandboxAttribute,
  injectClientShim,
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
});
