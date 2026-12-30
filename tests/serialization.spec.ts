import { resolve } from 'node:path';
import { expect, test } from '../src/index.js';

interface SampleServerScripts {
  getItems: () => Array<{ id: string; name: string }>;
  echo: (payload: unknown) => unknown;
  slowTask: (id: number) => Promise<number>;
  getWithDate: () => { items: Array<{ createdAt: Date }> };
}

const RPC_TEST_HTML = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>RPC Test</title></head>
  <body><div id="status">ready</div></body>
</html>`;

test.describe('google.script.run RPC and serialization', () => {
  test('mounts HTML from htmlPath, invokes handlers, and records host.close()', async ({
    mountGas,
  }) => {
    const { frame, getHostState } = await mountGas<SampleServerScripts>({
      htmlPath: resolve(import.meta.dirname, 'fixtures/sample-app.html'),
      container: 'dialog',
      handlers: {
        getItems: () => [
          { id: '1', name: 'テスト項目A' },
          { id: '2', name: 'テスト項目B' },
        ],
      },
    });

    await expect(frame.getByText('テスト項目A')).toBeVisible();
    await expect(frame.getByText('テスト項目B')).toBeVisible();

    await frame.getByRole('button', { name: '閉じる' }).click();
    const hostState = await getHostState();
    expect(hostState.closed).toBe(true);
  });

  test('resolves asynchronously with userObject and supports setHandlers()', async ({
    mountGas,
  }) => {
    const { frame, setHandlers } = await mountGas<SampleServerScripts>({
      htmlContent: RPC_TEST_HTML,
      handlers: {
        echo: (val) => ({ received: val, phase: 1 }),
      },
    });

    const first = await frame.locator(':root').evaluate(() => {
      return new Promise<{
        result: unknown;
        userObj: unknown;
        wasAsync: boolean;
      }>((resolvePromise) => {
        let afterCall = false;
        const gas = (window as any).google.script;
        gas.run
          .withUserObject({ tag: 'u1' })
          .withSuccessHandler((result: unknown, userObj: unknown) => {
            resolvePromise({ result, userObj, wasAsync: afterCall });
          })
          .echo({ message: 'hello' });
        afterCall = true;
      });
    });

    expect(first.wasAsync).toBe(true);
    expect(first.result).toEqual({ received: { message: 'hello' }, phase: 1 });
    expect(first.userObj).toEqual({ tag: 'u1' });

    setHandlers({
      echo: (val) => ({ received: val, phase: 2 }),
    });

    const second = await frame.locator(':root').evaluate(() => {
      return new Promise<unknown>((resolvePromise) => {
        (window as any).google.script.run
          .withSuccessHandler(resolvePromise)
          .echo('updated');
      });
    });

    expect(second).toEqual({ received: 'updated', phase: 2 });
  });

  test('synchronously rejects unsupported argument types on the client side', async ({
    mountGas,
  }) => {
    const { frame } = await mountGas({
      htmlContent: RPC_TEST_HTML,
      handlers: {
        echo: (v: unknown) => v,
      },
    });

    const results = await frame.locator(':root').evaluate(() => {
      const run = (window as any).google.script.run;
      class CustomBox {
        value = 1;
      }
      const circular: Record<string, unknown> = {};
      circular.self = circular;

      const cases: Array<[string, () => void]> = [
        ['Date', () => run.echo(new Date())],
        ['NestedDate', () => run.echo({ createdAt: new Date() })],
        ['Function', () => run.echo(() => {})],
        ['Symbol', () => run.echo(Symbol('s'))],
        ['BigInt', () => run.echo(10n)],
        ['Map', () => run.echo(new Map())],
        ['Set', () => run.echo(new Set())],
        ['RegExp', () => run.echo(/abc/)],
        ['Uint8Array', () => run.echo(new Uint8Array([1, 2]))],
        ['CustomClass', () => run.echo(new CustomBox())],
        ['Circular', () => run.echo(circular)],
      ];

      return cases.map(([label, fn]) => {
        try {
          fn();
          return { label, threw: false, name: '', message: '' };
        } catch (err: any) {
          return {
            label,
            threw: true,
            name: err?.name ?? '',
            message: err?.message ?? String(err),
          };
        }
      });
    });

    for (const item of results) {
      expect(item.threw, `${item.label} should throw synchronously`).toBe(true);
      if (item.label === 'BigInt') {
        expect(item.message).toBe('Unknown type: bigint');
      } else if (item.label === 'Circular') {
        expect(item.name).toBe('TypeError');
        expect(item.message).toBe('Failed due to circular reference.');
      } else if (item.label === 'NestedDate') {
        expect(item.name).toBe('TypeError');
        expect(item.message).toBe(
          'Failed due to illegal value in property: createdAt',
        );
      } else {
        expect(item.name).toBe('TypeError');
        expect(item.message).toBe('Failed due to illegal value in property: 0');
      }
    }
  });

  test('normalizes undefined properties, sparse arrays, NaN, Infinity, and -0 in arguments', async ({
    mountGas,
  }) => {
    let receivedArg: unknown;
    const { frame } = await mountGas({
      htmlContent: RPC_TEST_HTML,
      handlers: {
        echo: (arg: unknown) => {
          receivedArg = arg;
          return arg;
        },
      },
    });

    await frame.locator(':root').evaluate(() => {
      return new Promise<unknown>((resolvePromise) => {
        // biome-ignore lint/suspicious/noSparseArray: intentionally testing sparse array normalization
        const sparse = [1, , undefined, Number.NaN, Number.POSITIVE_INFINITY];
        (window as any).google.script.run
          .withSuccessHandler(resolvePromise)
          .echo({
            keep: 1,
            drop: undefined,
            negZero: -0,
            arr: sparse,
          });
      });
    });

    expect(receivedArg).toEqual({
      keep: 1,
      negZero: 0,
      arr: [1, null, null, null, null],
    });
    expect(Object.hasOwn(receivedArg as object, 'drop')).toBe(false);
  });

  test('rejects private functions ending with "_" via failureHandler', async ({
    mountGas,
  }) => {
    const { frame } = await mountGas({
      htmlContent: RPC_TEST_HTML,
      handlers: {
        secret_: () => 'should not run',
      },
    });

    const errMsg = await frame.locator(':root').evaluate(() => {
      return new Promise<string>((resolvePromise) => {
        (window as any).google.script.run
          .withFailureHandler((err: Error) => resolvePromise(err.message))
          .secret_();
      });
    });

    expect(errMsg).toContain('secret_');
  });

  test('enforces maxConcurrentCalls limit', async ({ mountGas }) => {
    const { frame } = await mountGas<SampleServerScripts>({
      htmlContent: RPC_TEST_HTML,
      maxConcurrentCalls: 2,
      handlers: {
        slowTask: async (id: number) => {
          await new Promise((r) => setTimeout(r, 80));
          return id;
        },
      },
    });

    const outcome = await frame.locator(':root').evaluate(() => {
      return new Promise<{ ok: number[]; errors: string[] }>(
        (resolvePromise) => {
          const ok: number[] = [];
          const errors: string[] = [];
          let settled = 0;
          const done = () => {
            settled++;
            if (settled === 3) {
              resolvePromise({ ok, errors });
            }
          };
          const run = (window as any).google.script.run;
          for (const id of [1, 2, 3]) {
            run
              .withSuccessHandler((v: number) => {
                ok.push(v);
                done();
              })
              .withFailureHandler((err: Error) => {
                errors.push(err.message);
                done();
              })
              .slowTask(id);
          }
        },
      );
    });

    expect(outcome.ok.sort()).toEqual([1, 2]);
    expect(outcome.errors).toHaveLength(1);
    expect(outcome.errors[0]).toContain('limit: 2');
  });

  test('handles Date return values according to onReturnDate ("throw" vs "nullify")', async ({
    mountGas,
  }) => {
    const throwMount = await mountGas<SampleServerScripts>({
      htmlContent: RPC_TEST_HTML,
      onReturnDate: 'throw',
      handlers: {
        getWithDate: () => ({
          items: [{ createdAt: new Date('2026-12-30T00:00:00Z') }],
        }),
      },
    });

    const throwResult = await throwMount.frame.locator(':root').evaluate(() => {
      return new Promise<{ name: string; message: string }>(
        (resolvePromise) => {
          (window as any).google.script.run
            .withFailureHandler((err: Error) =>
              resolvePromise({ name: err.name, message: err.message }),
            )
            .getWithDate();
        },
      );
    });

    expect(throwResult.name).toBe('GasSerializationError');
    expect(throwResult.message).toContain('$.items[0].createdAt');

    const nullifyMount = await mountGas<SampleServerScripts>({
      htmlContent: RPC_TEST_HTML,
      onReturnDate: 'nullify',
      handlers: {
        getWithDate: () => ({
          items: [{ createdAt: new Date('2026-12-30T00:00:00Z') }],
        }),
      },
    });

    const nullifyResult = await nullifyMount.frame
      .locator(':root')
      .evaluate(() => {
        return new Promise<unknown>((resolvePromise) => {
          (window as any).google.script.run
            .withSuccessHandler(resolvePromise)
            .getWithDate();
        });
      });

    expect(nullifyResult).toBeNull();
  });

  test('strips custom Error subclass name, cause, and extra properties in withFailureHandler', async ({
    mountGas,
  }) => {
    class DomainError extends Error {
      code = 'E_DOMAIN';
      constructor(message: string) {
        super(message, { cause: new Error('inner cause') });
        this.name = 'DomainError';
      }
    }

    const { frame } = await mountGas({
      htmlContent: RPC_TEST_HTML,
      handlers: {
        failServer: () => {
          throw new DomainError('権限がありません');
        },
      },
    });

    const received = await frame.locator(':root').evaluate(() => {
      return new Promise<{
        name: string;
        message: string;
        hasCode: boolean;
        hasCause: boolean;
      }>((resolvePromise) => {
        (window as any).google.script.run
          .withFailureHandler((err: any) => {
            resolvePromise({
              name: err.name,
              message: err.message,
              hasCode: 'code' in err,
              hasCause: 'cause' in err,
            });
          })
          .failServer();
      });
    });

    expect(received).toEqual({
      name: 'Error',
      message: '権限がありません',
      hasCode: false,
      hasCause: false,
    });
  });

  test('does not resolve inherited Object.prototype properties as handlers, accepts cross-realm plain objects, and preserves __proto__ keys', async ({
    mountGas,
  }) => {
    let receivedProtoArg: Record<string, unknown> | undefined;
    const { frame } = await mountGas({
      htmlContent: RPC_TEST_HTML,
      handlers: {
        echo: (val: unknown) => {
          receivedProtoArg = val as Record<string, unknown>;
          return val;
        },
      },
    });

    const constructorErr = await frame.locator(':root').evaluate(() => {
      return new Promise<string>((resolvePromise) => {
        (window as any).google.script.run
          .withFailureHandler((err: Error) => resolvePromise(err.message))
          .constructor();
      });
    });
    expect(constructorErr).toContain('Script function not found: constructor');

    const crossRealmRes = await frame.locator(':root').evaluate(() => {
      const childIframe = document.createElement('iframe');
      document.body.appendChild(childIframe);
      const childWin = childIframe.contentWindow as any;
      const plainFromChild = childWin.eval('({ ok: true, count: 3 })');
      return new Promise<unknown>((resolvePromise, rejectPromise) => {
        (window as any).google.script.run
          .withSuccessHandler(resolvePromise)
          .withFailureHandler(rejectPromise)
          .echo(plainFromChild);
      });
    });
    expect(crossRealmRes).toEqual({ ok: true, count: 3 });

    const hasOwnProtoOnReturn = await frame.locator(':root').evaluate(() => {
      const payload = JSON.parse('{"__proto__":{"keep":1},"a":2}');
      return new Promise<boolean>((resolvePromise, rejectPromise) => {
        (window as any).google.script.run
          .withSuccessHandler((res: Record<string, unknown>) => {
            const protoVal = Object.getOwnPropertyDescriptor(res, '__proto__')
              ?.value as { keep: number } | undefined;
            resolvePromise(
              Object.hasOwn(res, '__proto__') && protoVal?.keep === 1,
            );
          })
          .withFailureHandler(rejectPromise)
          .echo(payload);
      });
    });
    expect(
      receivedProtoArg && Object.hasOwn(receivedProtoArg, '__proto__'),
    ).toBe(true);
    expect(hasOwnProtoOnReturn).toBe(true);
  });
});
