import { readFile } from 'node:fs/promises';
import {
  test as base,
  expect,
  type Fixtures,
  type Page,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
} from '@playwright/test';
import {
  createClientShimScript,
  normalizeLocationInit,
} from './client-shim.js';
import { getSandboxAttribute } from './sandbox-modes.js';
import { GasSerializationError, serializeReturnValue } from './serializer.js';
import { evaluateHtmlTemplate } from './template-evaluator.js';
import type {
  GasFixtures,
  GasHandlers,
  GasHistoryEntry,
  GasHostCallLog,
  MountedGasApp,
  MountGasFn,
  MountGasOptions,
  ReturnDateBehavior,
} from './types.js';

const GAS_HOST_ORIGIN = 'https://gas-host.local';
const GAS_HOST_URL = `${GAS_HOST_ORIGIN}/`;
const GAS_SANDBOX_ORIGIN = 'https://gas-sandbox.local';
const GAS_SANDBOX_URL = `${GAS_SANDBOX_ORIGIN}/sandbox`;
const GAS_USER_HTML_URL = `${GAS_SANDBOX_ORIGIN}/userCodeAppPanel`;
const BRIDGE_NAME = '__playwrightGasBridge';

interface BridgePayload {
  fnName: string;
  args: unknown[];
}

interface BridgeResponse {
  ok: boolean;
  value?: unknown;
  error?: {
    name: string;
    message: string;
  };
}

interface PageBridgeController {
  handlers: GasHandlers;
  onReturnDate: ReturnDateBehavior;
}

const pageControllers = new WeakMap<Page, PageBridgeController>();

export function injectClientShim(
  rawHtml: string,
  shimScriptTag: string,
): string {
  const headMatch = rawHtml.match(/<head(?:\s[^>]*)?>/i);
  if (headMatch && headMatch.index !== undefined) {
    const insertPos = headMatch.index + headMatch[0].length;
    return (
      rawHtml.slice(0, insertPos) + shimScriptTag + rawHtml.slice(insertPos)
    );
  }
  const doctypeMatch = rawHtml.match(/<!doctype\s+html\s*>/i);
  if (doctypeMatch && doctypeMatch.index !== undefined) {
    const insertPos = doctypeMatch.index + doctypeMatch[0].length;
    return (
      rawHtml.slice(0, insertPos) + shimScriptTag + rawHtml.slice(insertPos)
    );
  }
  return shimScriptTag + rawHtml;
}

function buildHostHtml(sandboxAttr: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>GAS Host</title></head>
<body style="margin:0;padding:0;overflow:hidden;">
<iframe id="sandboxFrame" src="${GAS_SANDBOX_URL}" sandbox="${sandboxAttr}" style="width:100vw;height:100vh;border:0;display:block;"></iframe>
</body>
</html>`;
}

function buildSandboxHtml(sandboxAttr: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>GAS Sandbox</title></head>
<body style="margin:0;padding:0;overflow:hidden;">
<iframe id="userHtmlFrame" src="${GAS_USER_HTML_URL}" sandbox="${sandboxAttr}" style="width:100%;height:100vh;border:0;display:block;"></iframe>
</body>
</html>`;
}

async function ensureBridge(
  page: Page,
  initialHandlers: GasHandlers,
  onReturnDate: ReturnDateBehavior,
): Promise<PageBridgeController> {
  const existing = pageControllers.get(page);
  if (existing) {
    existing.handlers = { ...initialHandlers };
    existing.onReturnDate = onReturnDate;
    return existing;
  }

  const controller: PageBridgeController = {
    handlers: { ...initialHandlers },
    onReturnDate,
  };
  pageControllers.set(page, controller);

  await page.exposeBinding(
    BRIDGE_NAME,
    async (_source, payload: BridgePayload): Promise<BridgeResponse> => {
      const { fnName, args } = payload;

      if (fnName.endsWith('_')) {
        return {
          ok: false,
          error: {
            name: 'Error',
            message: `Script function not found: ${fnName} (functions ending with "_" are private in Google Apps Script)`,
          },
        };
      }

      const handler = controller.handlers[fnName];
      if (typeof handler !== 'function') {
        return {
          ok: false,
          error: {
            name: 'Error',
            message: `Script function not found: ${fnName}`,
          },
        };
      }

      try {
        const rawResult = await handler(...args);
        const serialized = serializeReturnValue(rawResult, {
          onReturnDate: controller.onReturnDate,
        });
        return { ok: true, value: serialized };
      } catch (err) {
        if (err instanceof GasSerializationError) {
          return {
            ok: false,
            error: {
              name: err.name,
              message: err.message,
            },
          };
        }
        // Real GAS strips custom Error subclass names, cause, stack, and extra properties.
        const message = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          error: {
            name: 'Error',
            message: message || 'ScriptError',
          },
        };
      }
    },
  );

  return controller;
}

async function resolveHtmlContent<THandlers extends GasHandlers>(
  options: MountGasOptions<THandlers>,
): Promise<string> {
  const hasPath = options.htmlPath !== undefined;
  const hasContent = options.htmlContent !== undefined;

  if (hasPath === hasContent) {
    throw new Error(
      'mountGas requires exactly one of "htmlPath" or "htmlContent".',
    );
  }

  if (options.htmlContent !== undefined) {
    return options.htmlContent;
  }

  return readFile(options.htmlPath as string, 'utf-8');
}

export function createGasFixtures(): Fixtures<
  GasFixtures,
  Record<never, never>,
  PlaywrightTestArgs & PlaywrightTestOptions,
  PlaywrightWorkerArgs & PlaywrightWorkerOptions
> {
  return {
    mountGas: async ({ page }, use) => {
      let hasRegisteredRoutes = false;

      const unrouteGas = async () => {
        if (!hasRegisteredRoutes) {
          return;
        }
        await page.unroute(GAS_HOST_URL);
        await page.unroute(GAS_SANDBOX_URL);
        await page.unroute(GAS_USER_HTML_URL);
        hasRegisteredRoutes = false;
      };

      const mountGas: MountGasFn = async <
        THandlers extends GasHandlers = GasHandlers,
      >(
        options: MountGasOptions<THandlers>,
      ): Promise<MountedGasApp<THandlers>> => {
        const rawHtml = await resolveHtmlContent(options);
        const deliveryMode =
          options.deliveryMode ??
          (options.template ? 'template' : 'htmlOutput');
        const processedHtml =
          deliveryMode === 'template'
            ? evaluateHtmlTemplate(rawHtml, options.template)
            : rawHtml;
        const container = options.container ?? 'webapp';
        const onReturnDate = options.onReturnDate ?? 'throw';
        const maxConcurrentCalls = options.maxConcurrentCalls ?? 10;
        const location = normalizeLocationInit(options.location);

        const sandboxAttr = getSandboxAttribute(container);
        const shimScript = createClientShimScript({
          bridgeName: BRIDGE_NAME,
          hostOrigin: GAS_HOST_ORIGIN,
          maxConcurrentCalls,
          location,
        });
        const instrumentedHtml = injectClientShim(processedHtml, shimScript);

        const controller = await ensureBridge(
          page,
          (options.handlers ?? {}) as GasHandlers,
          onReturnDate,
        );

        await unrouteGas();

        await page.route(GAS_HOST_URL, async (route) => {
          await route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: buildHostHtml(sandboxAttr),
          });
        });

        await page.route(GAS_SANDBOX_URL, async (route) => {
          await route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: buildSandboxHtml(sandboxAttr),
          });
        });

        await page.route(GAS_USER_HTML_URL, async (route) => {
          await route.fulfill({
            status: 200,
            contentType: 'text/html; charset=utf-8',
            body: instrumentedHtml,
          });
        });

        hasRegisteredRoutes = true;

        await page.goto(GAS_HOST_URL, { waitUntil: 'load' });

        const sandboxFrame = page.frameLocator('#sandboxFrame');
        const frame = sandboxFrame.frameLocator('#userHtmlFrame');

        // Ensure inner userHtmlFrame has finished loading
        await frame.locator(':root').waitFor({ state: 'attached' });

        const getInnerFrame = () => {
          const inner = page
            .frames()
            .find((f) => f.url() === GAS_USER_HTML_URL);
          if (!inner) {
            throw new Error(
              'Unable to locate inner #userHtmlFrame. The page may have navigated away.',
            );
          }
          return inner;
        };

        return {
          frame,
          sandboxFrame,
          setHandlers(nextHandlers: Partial<THandlers>) {
            controller.handlers = {
              ...controller.handlers,
              ...(nextHandlers as GasHandlers),
            };
          },
          async getHostState(): Promise<GasHostCallLog> {
            const inner = getInnerFrame();
            return inner.evaluate(() => {
              const state = (
                window as unknown as {
                  __playwrightGasHostState?: GasHostCallLog;
                }
              ).__playwrightGasHostState;
              if (!state) {
                throw new Error('GAS host state is not initialized.');
              }
              return { ...state };
            });
          },
          async getHistoryLog(): Promise<GasHistoryEntry[]> {
            const inner = getInnerFrame();
            return inner.evaluate(() => {
              const log = (
                window as unknown as {
                  __playwrightGasHistoryLog?: GasHistoryEntry[];
                }
              ).__playwrightGasHistoryLog;
              return log ? JSON.parse(JSON.stringify(log)) : [];
            });
          },
        };
      };

      await use(mountGas);
      await unrouteGas();
    },
  };
}

export const test = base.extend<GasFixtures>(createGasFixtures());
export { expect };
