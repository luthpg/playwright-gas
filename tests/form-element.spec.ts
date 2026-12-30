import { expect, test } from '../src/index.js';

const FORM_HTML = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>Form Test</title></head>
  <body>
    <form id="my-form">
      <input name="username" value="alice" />
      <input type="checkbox" name="roles" value="admin" checked />
      <input type="checkbox" name="roles" value="editor" checked />
      <input type="checkbox" name="roles" value="viewer" />
      <button id="submit-btn" type="submit">送信</button>
    </form>
    <div id="not-a-form">not a form</div>
    <pre id="result"></pre>
    <script>
      document.getElementById('my-form').addEventListener('submit', function (e) {
        e.preventDefault();
        google.script.run
          .withSuccessHandler(function (res) {
            document.getElementById('result').textContent = JSON.stringify(res);
          })
          .submitForm(e.currentTarget);
      });
    </script>
  </body>
</html>`;

test.describe('HTMLFormElement special-case handling', () => {
  test('converts a sole HTMLFormElement argument into a GAS form object', async ({
    mountGas,
  }) => {
    let receivedForm: unknown;
    const { frame } = await mountGas({
      htmlContent: FORM_HTML,
      handlers: {
        submitForm: (formObj: unknown) => {
          receivedForm = formObj;
          return { saved: true };
        },
      },
    });

    await frame.getByRole('button', { name: '送信' }).click();
    await expect(frame.locator('#result')).toHaveText('{"saved":true}');

    expect(receivedForm).toEqual({
      username: 'alice',
      roles: ['admin', 'editor'],
    });
  });

  test('rejects HTMLFormElement when combined with other arguments, and rejects other DOM nodes', async ({
    mountGas,
  }) => {
    const { frame } = await mountGas({
      htmlContent: FORM_HTML,
      handlers: {
        submitForm: () => 'ok',
      },
    });

    const errors = await frame.locator(':root').evaluate(() => {
      const run = (window as any).google.script.run;
      const form = document.getElementById('my-form');
      const div = document.getElementById('not-a-form');

      const attempt = (fn: () => void) => {
        try {
          fn();
          return null;
        } catch (err: any) {
          return { name: err?.name, message: err?.message };
        }
      };

      return {
        formWithExtraArg: attempt(() => run.submitForm(form, 'extra')),
        nonFormDiv: attempt(() => run.submitForm(div)),
      };
    });

    expect(errors.formWithExtraArg?.name).toBe('TypeError');
    expect(errors.nonFormDiv?.name).toBe('TypeError');
  });
});
