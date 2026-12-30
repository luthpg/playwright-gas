import { expect, GasTemplateError, test } from '../src/index.js';

test.describe('HtmlTemplate.evaluate() deliveryMode', () => {
  test('evaluates <?!= ... ?> (raw) and <?= ... ?> (escaped) scriptlets before mounting', async ({
    mountGas,
  }) => {
    const templateHtml = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title><?= pageTitle ?></title></head>
  <body>
    <h1 id="title"><?= pageTitle ?></h1>
    <p id="user"></p>
    <script>
      var data = JSON.parse('<?!= initialData ?>');
      document.getElementById('user').textContent = data.user + ':' + data.role;
    </script>
  </body>
</html>`;

    const { frame } = await mountGas({
      htmlContent: templateHtml,
      template: {
        variables: {
          pageTitle: '<GAS & App>',
          initialData: JSON.stringify({ user: 'alice', role: 'admin' }),
        },
      },
    });

    await expect(frame.locator('#title')).toHaveText('<GAS & App>');
    await expect(frame.locator('#user')).toHaveText('alice:admin');
  });

  test('fails on unescaped U+2028 inside <script> in template mode, but passes in htmlOutput mode or when ASCII-escaped', async ({
    mountGas,
  }) => {
    const rawUnicodeHtml = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"></head>
  <body>
    <div id="out"></div>
    <script>
      var text = "line1\u2028line2";
      document.getElementById('out').textContent = String(text.length);
    </script>
  </body>
</html>`;

    await expect(
      mountGas({
        htmlContent: rawUnicodeHtml,
        deliveryMode: 'template',
      }),
    ).rejects.toThrow(GasTemplateError);

    // htmlOutput (createHtmlOutput) mode allows raw U+2028 just like live GAS
    const rawMount = await mountGas({
      htmlContent: rawUnicodeHtml,
      deliveryMode: 'htmlOutput',
    });
    await expect(rawMount.frame.locator('#out')).toHaveText('11');

    // Terser ascii_only: true escaped \u2028 passes in template mode
    const escapedUnicodeHtml = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"></head>
  <body>
    <div id="out"></div>
    <script>
      var text = "line1\\u2028line2";
      document.getElementById('out').textContent = String(text.length);
    </script>
  </body>
</html>`;

    const escapedMount = await mountGas({
      htmlContent: escapedUnicodeHtml,
      deliveryMode: 'template',
    });
    await expect(escapedMount.frame.locator('#out')).toHaveText('11');
  });

  test('fails when an unresolved scriptlet remains in template mode', async ({
    mountGas,
  }) => {
    const html = `<!DOCTYPE html><html><head></head><body><?= missingVar ?></body></html>`;

    await expect(
      mountGas({
        htmlContent: html,
        deliveryMode: 'template',
      }),
    ).rejects.toThrow(GasTemplateError);
  });
});
