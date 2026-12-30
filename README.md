# @ciderjs/playwright-gas

Google Apps Script (GAS) の `HtmlService` が持つ実行制約をローカルの Playwright 上で再現するためのテストフィクスチャです。ローカル HTTP サーバーを起動せず、`page.route` と `page.exposeBinding` のみで動作します。

## できること・特徴

- クロスオリジンの二重 iframe 構造（親ページ → `#sandboxFrame` → `#userHtmlFrame`）と `sandbox` 属性を再現します。`container` オプションで `webapp` / `dialog` / `sidebar` の権限差を切り替えられます。
- `google.script.run` の非同期実行、`withSuccessHandler` / `withFailureHandler` / `withUserObject`、末尾 `_` のプライベート関数拒否、同時実行数上限（既定 10 並列）を検証できます。
- クライアントからサーバーへの引数検証（`Date`・`Function`・`Symbol`・`BigInt`・`Map`・`Set`・`RegExp`・`Uint8Array`・カスタムクラス・循環参照・単一 `<form>` 以外の DOM 要素の拒否、および `undefined` / `NaN` / `Infinity` / `-0` の正規化）をブラウザ側で実行します。
- サーバーからクライアントへの戻り値検証を Node.js 側で実行し、`Date` や TypedArray / `ArrayBuffer` が含まれた場合は既定でパス付きの `GasSerializationError` を送出します（`onReturnDate: 'nullify'` で GAS 本番同様の `null` 化にも切り替え可能）。通常のサーバー例外は GAS 本番と同様に `name`・`cause`・独自プロパティを落とした `Error(message)` として `withFailureHandler` に渡します。
- `deliveryMode: 'template'`（または `template` オプション指定）により、`HtmlTemplate.evaluate()` 経路の軽量エミュレーションを行えます。`<?!= ... ?>` / `<?= ... ?>` の変数展開に加え、`<script>` 内の未エスケープ特殊 Unicode（`U+2028` / `U+2029`）による `SyntaxError: Unexpected EOF` リスクを `GasTemplateError` で事前検知します。
- `google.script.host`（`close` / `setWidth` / `setHeight` / `editor.focus` / `origin`）、`google.script.url.getLocation`、`google.script.history` のスタブとスパイ検証 API を備えています。
- ランタイム依存はなく、ジェネリクス `<THandlers>` を通じて `@ciderjs/gasnuki` のサーバー関数型をそのまま渡して型安全にモックを書けます。

## 動作要件

- Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`
- `@playwright/test` `>=1.40.0`

## インストール

```bash
pnpm add -D @ciderjs/playwright-gas @playwright/test
```

## クイックスタート

```ts
import { test, expect } from '@ciderjs/playwright-gas';

test('二重 iframe 内でデータ取得とダイアログ終了が動作する', async ({
  mountGas,
}) => {
  const { frame, getHostState } = await mountGas({
    htmlPath: 'dist/index.html',
    container: 'dialog',
    handlers: {
      getItems: async () => [{ id: '1', name: 'テスト項目' }],
    },
  });

  await expect(frame.getByText('テスト項目')).toBeVisible();

  await frame.getByRole('button', { name: '閉じる' }).click();
  const hostState = await getHostState();
  expect(hostState.closed).toBe(true);
});
```

### `@ciderjs/gasnuki` との型連携

`@ciderjs/playwright-gas` は `@ciderjs/gasnuki` に依存していませんが、生成されたサーバー関数型を型引数に渡すだけでハンドラ名・引数・戻り値の型補完が効きます。

```ts
import { test, expect } from '@ciderjs/playwright-gas';
import type { ServerScripts } from '../src/types/appsscript/client';

test('型付きハンドラで実行できる', async ({ mountGas }) => {
  const { frame } = await mountGas<ServerScripts>({
    htmlPath: 'dist/index.html',
    handlers: {
      getItems: () => [{ id: '1', name: 'テスト項目' }],
    },
  });

  await expect(frame.getByText('テスト項目')).toBeVisible();
});
```

### 既存のカスタムフィクスチャとの合成

```ts
import { test as base, expect } from '@playwright/test';
import { createGasFixtures } from '@ciderjs/playwright-gas';

export const test = base.extend(createGasFixtures());
export { expect };
```

## API

### `mountGas<THandlers>(options)`

| オプション           | 型                                                                  | 既定値         | 説明                                                                                                     |
| -------------------- | ------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------- |
| `htmlPath`           | `string`                                                            | -              | ビルド済み単一 HTML ファイルのパス（`htmlContent` と排他）                                               |
| `htmlContent`        | `string`                                                            | -              | 直接渡す HTML 文字列（`htmlPath` と排他）                                                                |
| `handlers`           | `Partial<THandlers>`                                                | `{}`           | `google.script.run` から呼ばれるサーバー側モック関数群                                                   |
| `container`          | `'webapp' \| 'dialog' \| 'sidebar'`                                 | `'webapp'`     | 二重 iframe に付与する `sandbox` 属性プリセット                                                          |
| `deliveryMode`       | `'htmlOutput' \| 'template'`                                        | `'htmlOutput'` | HTML の配信経路（`template` 指定時はスクリプトレット展開と U+2028/U+2029 検査を実行）                    |
| `template`           | `{ variables?, checkSpecialUnicode?, failOnUnresolvedScriptlets? }` | -              | `HtmlTemplate.evaluate()` 相当の評価オプション（指定時は `deliveryMode` が自動的に `'template'` になる） |
| `onReturnDate`       | `'throw' \| 'nullify'`                                              | `'throw'`      | サーバー戻り値に `Date` 等が含まれた場合の挙動                                                           |
| `maxConcurrentCalls` | `number`                                                            | `10`           | `google.script.run` の最大同時実行数                                                                     |
| `location`           | `{ parameter?, parameters?, hash? }`                                | `{}`           | `google.script.url.getLocation` が返す初期値                                                             |

戻り値 `MountedGasApp`:

- `frame`: 内側 `#userHtmlFrame` の `FrameLocator`
- `sandboxFrame`: 外側 `#sandboxFrame` の `FrameLocator`
- `setHandlers(handlers)`: テスト途中でモックハンドラを差し替える関数
- `getHostState()`: `google.script.host.*` の呼び出し状態（`closed` / `width` / `height` / `editorFocused` / `origin`）を返す非同期関数
- `getHistoryLog()`: `google.script.history.push` / `replace` の呼び出し履歴を返す非同期関数

## スコープ外

- Google アカウント認証画面・OAuth 同意フロー
- `<? ... ?>` 内に任意の GAS サーバーコード（ループや `SpreadsheetApp` 呼び出し等）を書く完全なテンプレート実行。`deliveryMode: 'template'` はビルド済み HTML への変数差し込み（`<?!= key ?>` / `<?= key ?>`）と `U+2028` / `U+2029` 破損検知に絞っています。

## ライセンス

MIT
