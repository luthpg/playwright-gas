import { test as base } from '@playwright/test';
import { createGasFixtures, expect, test } from '../src/index.js';

const SANDBOX_HTML = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>Sandbox Test</title></head>
  <body>
    <button id="resize-btn" type="button">Resize</button>
    <button id="focus-btn" type="button">Focus</button>
    <script>
      document.getElementById('resize-btn').addEventListener('click', function () {
        google.script.host.setWidth(640);
        google.script.host.setHeight(480);
      });
      document.getElementById('focus-btn').addEventListener('click', function () {
        google.script.host.editor.focus();
      });
    </script>
  </body>
</html>`;

test.describe('double iframe sandbox, host, url, and history', () => {
  test('isolates userHtmlFrame cross-origin from window.top and applies container sandbox tokens', async ({
    page,
    mountGas,
  }) => {
    const { frame } = await mountGas({
      htmlContent: SANDBOX_HTML,
      container: 'webapp',
    });

    const outerSandbox = await page
      .locator('#sandboxFrame')
      .getAttribute('sandbox');
    expect(outerSandbox).toContain('allow-top-navigation-by-user-activation');

    const topAccessBlocked = await frame.locator(':root').evaluate(() => {
      try {
        void window.top?.location.href;
        return false;
      } catch (err: any) {
        return err?.name === 'SecurityError';
      }
    });
    expect(topAccessBlocked).toBe(true);

    const parentDomBlocked = await frame.locator(':root').evaluate(() => {
      try {
        void window.parent?.document.body;
        return false;
      } catch (err: any) {
        return err?.name === 'SecurityError';
      }
    });
    expect(parentDomBlocked).toBe(true);

    // Remount as dialog and verify top navigation permission is removed
    await mountGas({
      htmlContent: SANDBOX_HTML,
      container: 'dialog',
    });
    const dialogSandbox = await page
      .locator('#sandboxFrame')
      .getAttribute('sandbox');
    expect(dialogSandbox).not.toContain(
      'allow-top-navigation-by-user-activation',
    );
  });

  test('tracks google.script.host calls and provides location/history stubs', async ({
    mountGas,
  }) => {
    const { frame, getHostState, getHistoryLog } = await mountGas({
      htmlContent: SANDBOX_HTML,
      container: 'sidebar',
      location: {
        parameter: { view: 'detail' },
        parameters: { id: ['10', '20'] },
        hash: '#top',
      },
    });

    await frame.getByRole('button', { name: 'Resize' }).click();
    await frame.getByRole('button', { name: 'Focus' }).click();

    const hostState = await getHostState();
    expect(hostState).toEqual({
      closed: false,
      width: 640,
      height: 480,
      editorFocused: true,
      origin: 'https://gas-host.local',
    });

    const initialLocation = await frame.locator(':root').evaluate(() => {
      return new Promise<unknown>((resolvePromise) => {
        (window as any).google.script.url.getLocation(resolvePromise);
      });
    });
    expect(initialLocation).toEqual({
      parameter: { view: 'detail', id: '10' },
      parameters: { view: ['detail'], id: ['10', '20'] },
      hash: 'top',
    });

    const updatedLocation = await frame.locator(':root').evaluate(() => {
      const gs = (window as any).google.script;
      const state = { step: 2 };
      const params = { view: 'edit' };
      gs.history.push(state, params, 'form');
      // Mutate caller-owned objects after push to verify snapshot isolation
      state.step = 999;
      params.view = 'mutated';
      // Change iframe URL via hash and pushState to verify frame lookup stays resilient
      window.location.hash = '#after-push';
      window.history.pushState({}, '', '/userCodeAppPanel/nested?tab=1#hash');
      return new Promise<unknown>((resolvePromise) => {
        gs.url.getLocation(resolvePromise);
      });
    });
    expect(updatedLocation).toEqual({
      parameter: { view: 'edit' },
      parameters: { view: ['edit'] },
      hash: 'form',
    });

    const hostStateAfterNav = await getHostState();
    expect(hostStateAfterNav.width).toBe(640);

    const historyLog = await getHistoryLog();
    expect(historyLog).toEqual([
      {
        action: 'push',
        state: { step: 2 },
        params: { view: 'edit' },
        hash: 'form',
      },
    ]);
  });
});

const customTest = base.extend(createGasFixtures());

customTest(
  'works when composed via createGasFixtures()',
  async ({ mountGas }) => {
    const { frame } = await mountGas({
      htmlContent:
        '<!DOCTYPE html><html><head></head><body><p>composed</p></body></html>',
    });
    await expect(frame.getByText('composed')).toBeVisible();
  },
);
