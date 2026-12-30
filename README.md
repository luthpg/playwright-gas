# @ciderjs/playwright-gas

[![日本語](https://img.shields.io/badge/日本語-blue?logo=ReadMe)](#日本語ドキュメント)
[![Docs](https://img.shields.io/badge/Docs-ciderlabs.link-blue?logo=ReadMe)](https://ciderlabs.link/docs/playwright-gas/)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm version](https://img.shields.io/npm/v/@ciderjs/playwright-gas.svg)](https://www.npmjs.com/package/@ciderjs/playwright-gas)
[![NPM Downloads](https://img.shields.io/npm/dw/@ciderjs/playwright-gas)](https://www.npmjs.com/package/@ciderjs/playwright-gas)
[![GitHub issues](https://img.shields.io/github/issues/luthpg/playwright-gas.svg)](https://github.com/luthpg/playwright-gas/issues)

> **Note:** 日本語のドキュメントは英語セクションの下にあります（[日本語ドキュメントへ移動](#日本語ドキュメント)）。

Playwright test fixtures that reproduce Google Apps Script (GAS) `HtmlService` runtime constraints locally—without starting a local HTTP server or deploying via `clasp push`.

For full documentation and guides, visit the [Official Documentation](https://ciderlabs.link/docs/playwright-gas/).

## What You Can Test

- **Double cross-origin iframe sandbox**: Reproduces the real `HtmlService` hierarchy (host page -> `#sandboxFrame` -> `#userHtmlFrame`) and `sandbox` attribute differences across `webapp`, `dialog`, and `sidebar` containers.
- **`google.script.run` runtime semantics**: Supports `withSuccessHandler`, `withFailureHandler`, `withUserObject`, private `_`-suffixed function rejection, and the concurrent call limit (default: 10).
- **Strict RPC boundary validation**:
  - Client-to-server arguments are validated in the browser (`Date`, `Function`, `Symbol`, `BigInt`, `Map`, `Set`, `RegExp`, TypedArrays, custom class instances, circular references, and DOM nodes other than a sole `<form>` element are rejected; `undefined` / `NaN` / `Infinity` / `-0` are normalized).
  - Server-to-client return values are validated in Node.js. Returning `Date` or TypedArray / `ArrayBuffer` throws `GasSerializationError` with the offending path by default (or nullifies the entire return value when `onReturnDate: 'nullify'` is set, matching GAS production behavior). Regular server errors are stripped down to `Error(message)` just like GAS.
- **`HtmlTemplate.evaluate()` emulation**: Setting `deliveryMode: 'template'` (or passing `template`) expands `<?!= ... ?>` and `<?= ... ?>` scriptlets and detects unescaped `U+2028` / `U+2029` inside `<script>` tags with `GasTemplateError`.
- **Host, URL, and History stubs**: Includes `google.script.host` (`close`, `setWidth`, `setHeight`, `editor.focus`, `origin`), `google.script.url.getLocation`, and `google.script.history` (`push`, `replace`, `setChangeHandler`) with inspection helpers.
- **Zero runtime dependencies**: Runs purely on Playwright's `page.route` and `page.exposeBinding`, and works cleanly with `@ciderjs/gasnuki` type definitions and mocks.

## Requirements

- Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`
- `@playwright/test` `>=1.40.0`

## Installation

```bash
pnpm add -D @ciderjs/playwright-gas @playwright/test
```

```bash
npm install -D @ciderjs/playwright-gas @playwright/test
```

## Quick Start

```ts
import { test, expect } from '@ciderjs/playwright-gas';

test('loads items inside the double iframe and closes the dialog', async ({
  mountGas,
}) => {
  const { frame, getHostState } = await mountGas({
    htmlPath: 'dist/index.html',
    container: 'dialog',
    handlers: {
      getItems: async () => [{ id: '1', name: 'Sample Item' }],
    },
  });

  await expect(frame.getByText('Sample Item')).toBeVisible();

  await frame.getByRole('button', { name: 'Close' }).click();
  const hostState = await getHostState();
  expect(hostState.closed).toBe(true);
});
```

## Practical Examples

### 1. Reusing `@ciderjs/gasnuki` types and mock definitions

`@ciderjs/playwright-gas` does not depend on `@ciderjs/gasnuki`, but `mountGas<ServerScripts>` accepts both synchronous and `Promise`-returning handlers (`R | Promise<Awaited<R>>`). You can pass your existing `gasnuki` `mockupFunctions` (`PartialScriptType<ServerScripts>`) directly to `handlers` and override only the functions needed for a specific test.

```ts
import { test, expect } from '@ciderjs/playwright-gas';
import type { ServerScripts } from '../src/types/appsscript/client';
import { mockupFunctions } from '../src/mocks/server';

test('reuses gasnuki mock definitions and overrides one handler', async ({
  mountGas,
}) => {
  const { frame, setHandlers } = await mountGas<ServerScripts>({
    htmlPath: 'dist/index.html',
    handlers: {
      ...mockupFunctions,
      getItems: async () => [{ id: '99', name: 'Overridden Item' }],
    },
  });

  await expect(frame.getByText('Overridden Item')).toBeVisible();

  // Swap handlers mid-test to verify error handling
  setHandlers({
    saveItem: async () => {
      throw new Error('Permission denied');
    },
  });

  await frame.getByRole('button', { name: 'Save' }).click();
  await expect(frame.getByText('Permission denied')).toBeVisible();
});
```

> **Tip:** Keep shared mock files free of browser-only globals (`window`, `localStorage`) or Vite-only APIs (`import.meta.env`) so they can be imported directly in Playwright's Node.js test runner.

### 2. Catching GAS serialization bugs before deployment

In production GAS, returning a `Date` inside an object silently turns the entire return value into `null`. By default (`onReturnDate: 'throw'`), `@ciderjs/playwright-gas` fails fast with `GasSerializationError` pointing to the exact property path. Set `onReturnDate: 'nullify'` when you want to verify how your UI reacts to GAS's production `null` behavior.

```ts
test('reproduces GAS nullification when a handler returns a Date', async ({
  mountGas,
}) => {
  const { frame } = await mountGas({
    htmlPath: 'dist/index.html',
    onReturnDate: 'nullify',
    handlers: {
      getReport: () => ({ createdAt: new Date('2026-01-01T00:00:00Z') }),
    },
  });

  await frame.getByRole('button', { name: 'Load Report' }).click();
  await expect(frame.getByText('No data received')).toBeVisible();
});
```

### 3. Testing `HtmlTemplate.evaluate()` and `U+2028` / `U+2029` safety

When your app embeds initial state with `HtmlService.createTemplateFromFile().evaluate()`, pass `template` to expand scriptlets and verify that bundled `<script>` blocks contain no raw `U+2028` / `U+2029` characters.

```ts
test('expands template variables and checks for broken Unicode in scripts', async ({
  mountGas,
}) => {
  const { frame } = await mountGas({
    htmlPath: 'dist/index.html',
    template: {
      variables: {
        user: { name: 'Alice' },
        initialConfig: JSON.stringify({ theme: 'light' }),
      },
    },
  });

  await expect(frame.getByText('Welcome, Alice')).toBeVisible();
});
```

### 4. Testing URL parameters, history navigation, and container permissions

```ts
test('reads initial URL parameters and records history updates', async ({
  mountGas,
}) => {
  const { frame, getHistoryLog } = await mountGas({
    htmlPath: 'dist/index.html',
    container: 'webapp',
    location: {
      parameter: { tab: 'settings' },
      hash: '#profile',
    },
  });

  await expect(frame.getByRole('tab', { name: 'Settings' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await frame.getByRole('tab', { name: 'Billing' }).click();
  const history = await getHistoryLog();
  expect(history).toContainEqual(
    expect.objectContaining({
      action: 'push',
      params: { tab: 'billing' },
    }),
  );
});
```

### 5. Composing with existing Playwright fixtures

```ts
import { test as base, expect } from '@playwright/test';
import { createGasFixtures } from '@ciderjs/playwright-gas';

export const test = base.extend(createGasFixtures());
export { expect };
```

## API Reference

### `mountGas<THandlers>(options)`

| Option               | Type                                                                | Default        | Description                                                                                             |
| -------------------- | ------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------- |
| `htmlPath`           | `string`                                                            | -              | Path to a built HTML file (mutually exclusive with `htmlContent`)                                       |
| `htmlContent`        | `string`                                                            | -              | Raw HTML string to mount (mutually exclusive with `htmlPath`)                                           |
| `handlers`           | `Partial<GasAsyncHandlerMap<THandlers>>`                            | `{}`           | Server-side mock functions invoked by `google.script.run` (accepts sync and `Promise` return values)    |
| `container`          | `'webapp' \| 'dialog' \| 'sidebar'`                                 | `'webapp'`     | Preset for the `sandbox` attribute applied to the double iframe                                         |
| `deliveryMode`       | `'htmlOutput' \| 'template'`                                        | `'htmlOutput'` | Delivery path (`'template'` runs scriptlet expansion and `U+2028`/`U+2029` validation)                  |
| `template`           | `{ variables?, checkSpecialUnicode?, failOnUnresolvedScriptlets? }` | -              | Options for `HtmlTemplate.evaluate()` emulation (automatically switches `deliveryMode` to `'template'`) |
| `onReturnDate`       | `'throw' \| 'nullify'`                                              | `'throw'`      | Behavior when a server handler returns `Date` or TypedArray / `ArrayBuffer`                             |
| `maxConcurrentCalls` | `number`                                                            | `10`           | Maximum number of concurrent `google.script.run` calls                                                  |
| `location`           | `{ parameter?, parameters?, hash? }`                                | `{}`           | Initial value returned by `google.script.url.getLocation`                                               |

### Return value: `MountedGasApp<THandlers>`

- `frame`: `FrameLocator` for the inner `#userHtmlFrame`
- `sandboxFrame`: `FrameLocator` for the outer `#sandboxFrame`
- `setHandlers(handlers)`: Merges or replaces mock handlers mid-test
- `getHostState()`: Returns the recorded `google.script.host` state (`closed`, `width`, `height`, `editorFocused`, `origin`)
- `getHistoryLog()`: Returns the recorded `google.script.history.push` / `replace` call log

## Out of Scope

- Google account login screens and OAuth consent flows
- Full server-side GAS script execution inside `<? ... ?>` scriptlets (loops, `SpreadsheetApp` calls, etc.). `deliveryMode: 'template'` focuses on variable interpolation (`<?!= key ?>` / `<?= key ?>`) and `U+2028` / `U+2029` corruption checks for built HTML files.

## License

MIT

---

## 日本語ドキュメント

Google Apps Script (GAS) の `HtmlService` が持つ実行制約を、ローカルの Playwright 上で再現するためのテストフィクスチャです。ローカル HTTP サーバーの起動や `clasp push` によるデプロイを行わずに、ビルド済み HTML をそのままテストできます。

詳しいガイドや API リファレンスは [公式ドキュメント](https://ciderlabs.link/docs/playwright-gas/) にあります。

### テストできること

- 親ページから `#sandboxFrame`、さらに `#userHtmlFrame` へと入れ子になるクロスオリジンの二重 iframe 構造と `sandbox` 属性を再現します。`container` オプションで `webapp`・`dialog`・`sidebar` の権限差を切り替えられます。
- `google.script.run` の非同期実行、`withSuccessHandler`・`withFailureHandler`・`withUserObject`、末尾 `_` のプライベート関数拒否、同時実行数上限（既定 10 並列）を検証できます。
- クライアントからサーバーへ渡す引数をブラウザ側で検証し、`Date`・`Function`・`Symbol`・`BigInt`・`Map`・`Set`・`RegExp`・TypedArray・カスタムクラス・循環参照・単一 `<form>` 以外の DOM 要素を拒否します。`undefined`・`NaN`・`Infinity`・`-0` も GAS の仕様どおりに正規化します。
- サーバーからクライアントへの戻り値を Node.js 側で検証し、`Date` や TypedArray・`ArrayBuffer` が含まれる場合は既定で原因パス付きの `GasSerializationError` を送出します。`onReturnDate: 'nullify'` を指定すると、GAS 本番と同様に戻り値全体を `null` へ変換する挙動へ切り替えられます。通常のサーバー例外は `name`・`cause`・独自プロパティを除いた `Error(message)` として `withFailureHandler` に渡します。
- `deliveryMode: 'template'`（または `template` オプション）を指定すると、`HtmlTemplate.evaluate()` 経路の軽量エミュレーションを実行します。`<?!= ... ?>` と `<?= ... ?>` の変数展開に加え、`<script>` 内に未エスケープの `U+2028`・`U+2029` が含まれる場合に `GasTemplateError` で事前検知します。
- `google.script.host`（`close`・`setWidth`・`setHeight`・`editor.focus`・`origin`）、`google.script.url.getLocation`、`google.script.history`（`push`・`replace`・`setChangeHandler`）のスタブと状態確認 API を備えています。
- ランタイム依存を持たず、Playwright の `page.route` と `page.exposeBinding` のみで動作します。

### 動作要件

- Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`
- `@playwright/test` `>=1.40.0`

### インストール

```bash
pnpm add -D @ciderjs/playwright-gas @playwright/test
```

```bash
npm install -D @ciderjs/playwright-gas @playwright/test
```

### クイックスタート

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

### 実践的な使い方

#### 1. `@ciderjs/gasnuki` の型定義とモック定義を転用する

`@ciderjs/playwright-gas` は `@ciderjs/gasnuki` に依存していませんが、`mountGas<ServerScripts>` の `handlers` と `setHandlers` は同期関数と `Promise` を返す非同期関数の両方（`R | Promise<Awaited<R>>`）を受け入れます。そのため、ローカル開発用に用意した `gasnuki` の `mockupFunctions`（`PartialScriptType<ServerScripts>`）をそのまま `handlers` へ渡し、テストケースごとに必要な関数だけ上書きできます。

```ts
import { test, expect } from '@ciderjs/playwright-gas';
import type { ServerScripts } from '../src/types/appsscript/client';
import { mockupFunctions } from '../src/mocks/server';

test('gasnuki のモックを流用しつつ一部だけ差し替える', async ({ mountGas }) => {
  const { frame, setHandlers } = await mountGas<ServerScripts>({
    htmlPath: 'dist/index.html',
    handlers: {
      ...mockupFunctions,
      getItems: async () => [{ id: '99', name: 'テスト用上書きデータ' }],
    },
  });

  await expect(frame.getByText('テスト用上書きデータ')).toBeVisible();

  // テスト途中でハンドラを差し替えてエラー表示を検証する
  setHandlers({
    saveItem: async () => {
      throw new Error('保存権限がありません');
    },
  });

  await frame.getByRole('button', { name: '保存' }).click();
  await expect(frame.getByText('保存権限がありません')).toBeVisible();
});
```

共有するモック定義ファイル内で `window`・`localStorage` などのブラウザ専用グローバル変数や Vite 専用の `import.meta.env` を直接参照していると、Playwright（Node.js 側）から `import` した際に失敗します。モック定義を純粋な TypeScript に保っておくとそのまま共有できます。

#### 2. サーバー戻り値の `Date` による `null` 化を検証する

GAS 本番環境ではサーバー関数の戻り値に `Date` が含まれると戻り値全体が `null` になります。既定（`onReturnDate: 'throw'`）では原因箇所のパスを含む `GasSerializationError` で即座に失敗させ、デプロイ前に気付けます。UI 側が `null` を受け取ったときの表示を確認したい場合は `onReturnDate: 'nullify'` を指定します。

```ts
test('Date を返したときの null 化に対する UI 表示を確認する', async ({
  mountGas,
}) => {
  const { frame } = await mountGas({
    htmlPath: 'dist/index.html',
    onReturnDate: 'nullify',
    handlers: {
      getReport: () => ({ createdAt: new Date('2026-01-01T00:00:00Z') }),
    },
  });

  await frame.getByRole('button', { name: 'レポート取得' }).click();
  await expect(frame.getByText('データを取得できませんでした')).toBeVisible();
});
```

#### 3. `HtmlTemplate.evaluate()` の変数展開と特殊 Unicode 検査を行う

`HtmlService.createTemplateFromFile().evaluate()` で初期データを埋め込むアプリでは、`template` オプションを指定して変数を展開しつつ、ビルド済み `<script>` 内に未エスケープの `U+2028`・`U+2029` が紛れ込んでいないかを確認できます。

```ts
test('テンプレート変数を展開して表示を確認する', async ({ mountGas }) => {
  const { frame } = await mountGas({
    htmlPath: 'dist/index.html',
    template: {
      variables: {
        user: { name: '山田' },
        initialConfig: JSON.stringify({ theme: 'light' }),
      },
    },
  });

  await expect(frame.getByText('ようこそ、山田さん')).toBeVisible();
});
```

#### 4. URL パラメータと `google.script.history` の呼び出しを検証する

```ts
test('初期 URL パラメータの反映と履歴更新を確認する', async ({ mountGas }) => {
  const { frame, getHistoryLog } = await mountGas({
    htmlPath: 'dist/index.html',
    container: 'webapp',
    location: {
      parameter: { tab: 'settings' },
      hash: '#profile',
    },
  });

  await expect(frame.getByRole('tab', { name: '設定' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await frame.getByRole('tab', { name: '請求' }).click();
  const history = await getHistoryLog();
  expect(history).toContainEqual(
    expect.objectContaining({
      action: 'push',
      params: { tab: 'billing' },
    }),
  );
});
```

#### 5. 既存のカスタムフィクスチャと合成する

```ts
import { test as base, expect } from '@playwright/test';
import { createGasFixtures } from '@ciderjs/playwright-gas';

export const test = base.extend(createGasFixtures());
export { expect };
```

### API リファレンス

#### `mountGas<THandlers>(options)`

| オプション           | 型                                                                  | 既定値         | 説明                                                                                                     |
| -------------------- | ------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------- |
| `htmlPath`           | `string`                                                            | -              | ビルド済み単一 HTML ファイルのパス（`htmlContent` と排他）                                               |
| `htmlContent`        | `string`                                                            | -              | 直接渡す HTML 文字列（`htmlPath` と排他）                                                                |
| `handlers`           | `Partial<GasAsyncHandlerMap<THandlers>>`                            | `{}`           | `google.script.run` から呼ばれるサーバー側モック関数群（同期・`Promise` 戻り値の両方に対応）             |
| `container`          | `'webapp' \| 'dialog' \| 'sidebar'`                                 | `'webapp'`     | 二重 iframe に付与する `sandbox` 属性プリセット                                                          |
| `deliveryMode`       | `'htmlOutput' \| 'template'`                                        | `'htmlOutput'` | HTML の配信経路（`template` 指定時はスクリプトレット展開と `U+2028` / `U+2029` 検査を実行）              |
| `template`           | `{ variables?, checkSpecialUnicode?, failOnUnresolvedScriptlets? }` | -              | `HtmlTemplate.evaluate()` 相当の評価オプション（指定時は `deliveryMode` が自動的に `'template'` になる） |
| `onReturnDate`       | `'throw' \| 'nullify'`                                              | `'throw'`      | サーバー戻り値に `Date` 等が含まれた場合の挙動                                                           |
| `maxConcurrentCalls` | `number`                                                            | `10`           | `google.script.run` の最大同時実行数                                                                     |
| `location`           | `{ parameter?, parameters?, hash? }`                                | `{}`           | `google.script.url.getLocation` が返す初期値                                                             |

#### 戻り値 `MountedGasApp<THandlers>`

- `frame`: 内側 `#userHtmlFrame` の `FrameLocator`
- `sandboxFrame`: 外側 `#sandboxFrame` の `FrameLocator`
- `setHandlers(handlers)`: テスト途中でモックハンドラを差し替える関数
- `getHostState()`: `google.script.host.*` の呼び出し状態（`closed`・`width`・`height`・`editorFocused`・`origin`）を返す非同期関数
- `getHistoryLog()`: `google.script.history.push`・`replace` の呼び出し履歴を返す非同期関数

### スコープ外

- Google アカウント認証画面・OAuth 同意フロー
- `<? ... ?>` 内に任意の GAS サーバーコード（ループや `SpreadsheetApp` 呼び出しなど）を書く完全なテンプレート実行。`deliveryMode: 'template'` はビルド済み HTML への変数差し込み（`<?!= key ?>`・`<?= key ?>`）と `U+2028`・`U+2029` 破損検知に絞っています。

### ライセンス

MIT
