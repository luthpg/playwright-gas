# Public API Contract

公開境界の SSoT は `src/index.ts`・`src/types.ts`・`package.json` の `exports`。

## エントリポイント

- 単一エントリ `"."`:
  - ESM: `./dist/index.mjs`（型: `./dist/index.d.mts`、`package.json` の `"types"` 指定先）
  - CJS: `./dist/index.cjs`（型: `./dist/index.d.cts`）
  - レガシー型フォールバック実体: `./dist/index.d.ts`（`tsdown` の `onSuccess` で `./dist/index.d.mts` から複製生成）

## 公開値エクスポート（`src/index.ts`）

| シンボル                                   | 定義元                      | 役割                                                                                             |
| :----------------------------------------- | :-------------------------- | :----------------------------------------------------------------------------------------------- |
| `test`                                     | `src/fixture.ts`            | `mountGas` フィクスチャ組み込み済み Playwright `test`                                            |
| `expect`                                   | `src/fixture.ts`            | `@playwright/test` の `expect` 再エクスポート                                                    |
| `createGasFixtures()`                      | `src/fixture.ts`            | 既存カスタムフィクスチャと `base.extend(...)` 合成するためのファクトリ                           |
| `injectClientShim(rawHtml, shimScriptTag)` | `src/fixture.ts`            | `<head>` 直後 → `<!doctype html>` 直後 → 先頭の優先順でシムを挿入                                |
| `createClientShimScript(config)`           | `src/client-shim.ts`        | ブラウザ注入用 `<script data-playwright-gas-shim="true">` 文字列を生成                           |
| `normalizeLocationInit(init?)`             | `src/client-shim.ts`        | `parameter` / `parameters` / 先頭 `#` 除去済み `hash` を正規化                                   |
| `getSandboxAttribute(container)`           | `src/sandbox-modes.ts`      | `'webapp' \| 'dialog' \| 'sidebar'` に応じた iframe `sandbox` 属性文字列を返す                   |
| `serializeReturnValue(value, options?)`    | `src/serializer.ts`         | サーバー戻り値を GAS 仕様準拠で検証・正規化                                                      |
| `GasSerializationError`                    | `src/serializer.ts`         | 不正な戻り値型・循環参照時のエラー（`readonly path`, `readonly reason`）                         |
| `evaluateHtmlTemplate(rawHtml, options?)`  | `src/template-evaluator.ts` | `HtmlTemplate.evaluate()` の軽量エミュレーション（変数展開・未解決検知・`U+2028`/`U+2029` 検知） |
| `GasTemplateError`                         | `src/template-evaluator.ts` | テンプレート展開失敗・特殊 Unicode 検知時のエラー（`readonly reason`）                           |

## 公開型エクスポート（`src/index.ts`）

- フィクスチャ・オプション: `GasFixtures`, `MountGasFn`, `MountGasOptions<THandlers>`, `MountedGasApp<THandlers>`, `GasContainerType`, `GasDeliveryMode`, `GasTemplateOptions`, `ReturnDateBehavior`
- ハンドラ型: `GasHandlerFn`, `GasHandlers`, `GasHandlerMap<T>`, `GasAsyncHandlerMap<T>`
- 状態・ログ型: `GasHostCallLog`, `GasHistoryEntry`, `GasLocation`, `GasLocationInit`
- 補助オプション型: `ClientShimConfig`, `SerializeReturnOptions`

## `mountGas<THandlers>(options)` 契約と既定値

- `htmlPath` と `htmlContent` は **排他必須**（両方指定または両方未指定時は `Error` を送出）。
- `handlers`: 既定 `{}`（`Partial<GasAsyncHandlerMap<THandlers>>`、同期・非同期の両モック関数を許容）。`setHandlers()` は既存ハンドラに浅くマージする。
- `container`: 既定 `'webapp'`。`webapp` のみ `allow-top-navigation-by-user-activation` を付与。
- `deliveryMode`: 既定 `'htmlOutput'`。ただし `deliveryMode` を省略して `template` オプションを指定した場合は自動的に `'template'` になる（明示的に `deliveryMode: 'htmlOutput'` を指定した場合は `template` オプションより優先されテンプレート展開しない）。
- `template`: `variables`（ドットパス対応、`<?!= ... ?>` / `<?= ... ?>` / `JSON.stringify(...)`）、`checkSpecialUnicode`（既定 `true`）、`failOnUnresolvedScriptlets`（既定 `true`）。
- `onReturnDate`: 既定 `'throw'`（`GasSerializationError` 送出）。`'nullify'` 指定時は戻り値全体を `null` 化。
- `maxConcurrentCalls`: 既定 `10`。超過時は `withFailureHandler` へエラー送出。
- `location`: 既定 `{}`（`parameter: {}`, `parameters: {}`, `hash: ''`）。

## 戻り値 `MountedGasApp<THandlers>`

- `frame`: 内側 `#userHtmlFrame` の `FrameLocator`
- `sandboxFrame`: 外側 `#sandboxFrame` の `FrameLocator`
- `setHandlers(nextHandlers)`: テスト途中でモックハンドラを差し替え（既存キーを保持し上書きマージ）
- `getHostState()`: `Promise<GasHostCallLog>`（`closed`, `width`, `height`, `editorFocused`, `origin`）
- `getHistoryLog()`: `Promise<GasHistoryEntry[]>`（`push` / `replace` 履歴のスナップショット）

## エラー契約と破壊的変更ポリシー

- `GasSerializationError`: `name === 'GasSerializationError'`、`path`（JSONPath 風 `$.items[0].createdAt`）、`reason` を保持し、ブリッジ経由でも `name` を維持する。
- `GasTemplateError`: `name === 'GasTemplateError'`、`reason` を保持し、`mountGas` 呼び出し時に Node 側で同期的に（Promise reject で）失敗する。
- 上記の既定値・エラー型・公開型名・引数の排他ルールを変更する場合は必ず事前にユーザー合意と `README.md` 更新を行う。
