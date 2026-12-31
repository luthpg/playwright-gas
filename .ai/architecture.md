# Architecture (`@ciderjs/playwright-gas`)

ローカル HTTP サーバーを起動せず、Playwright の `page.route` と `page.exposeBinding` のみで Google Apps Script (GAS) `HtmlService` の二重 iframe サンドボックスおよび `google.script.*` ランタイムを再現する軽量テストフィクスチャライブラリ。

## 実行モデルとデータフロー

```text
Node.js (Playwright Test Worker)
  ├── fixture.ts: page.route で 3 URL を仮想配信
  │     ├── https://gas-host.local/             (親ページ + #sandboxFrame)
  │     ├── https://gas-sandbox.local/sandbox   (外側 iframe + #userHtmlFrame)
  │     └── https://gas-user.local/userCodeAppPanel (ユーザー HTML + client-shim)
  └── fixture.ts: page.exposeBinding("__playwrightGasBridge")
        └── serializer.ts: 戻り値検証・正規化 (GasSerializationError / nullify)

Browser (#userHtmlFrame 内)
  └── client-shim.ts が注入した IIFE (<script data-playwright-gas-shim="true">)
        ├── window.google.script.run (Proxy + 引数同期検証 + 同時実行数制限)
        ├── window.google.script.host (close / setWidth / setHeight / editor.focus / origin)
        ├── window.google.script.url (getLocation)
        └── window.google.script.history (push / replace / setChangeHandler)
```

## モジュール境界（`src/`）

| ファイル                    | 責務                                                                                         | 実行環境                                  |
| :-------------------------- | :------------------------------------------------------------------------------------------- | :---------------------------------------- |
| `src/index.ts`              | Public API の唯一のバレルエクスポート                                                        | Node.js（型含む）                         |
| `src/types.ts`              | 公開型・オプション・フィクスチャ型定義                                                       | 型のみ                                    |
| `src/fixture.ts`            | `createGasFixtures` / `test` / `expect` / `injectClientShim`・仮想ルーティング・ブリッジ管理 | Node.js                                   |
| `src/client-shim.ts`        | ブラウザ注入用 `<script>` IIFE 生成・`normalizeLocationInit`・引数検証/FormData シリアライズ | 生成は Node.js / 文字列内コードは Browser |
| `src/serializer.ts`         | サーバー戻り値の GAS 準拠シリアライズ検証（`serializeReturnValue`, `GasSerializationError`） | Node.js（`node:util` 利用）               |
| `src/template-evaluator.ts` | `HtmlTemplate.evaluate()` 軽量エミュレーション（`evaluateHtmlTemplate`, `GasTemplateError`） | Node.js                                   |
| `src/sandbox-modes.ts`      | コンテナ種別（`webapp` / `dialog` / `sidebar`）ごとの `sandbox` 属性トークン生成             | Node.js                                   |

## ランタイム・依存関係方針

- **対応ランタイム**: Node.js `^22.12.0 || ^24.0.0 || >=26.0.0`（テストランナー側）＋ Chromium（Playwright ブラウザ側）。Browser 単体や Edge ランタイムでの直接インポートは対象外（`node:fs/promises`, `node:util` を使用）。
- **Zero Runtime Dependencies**: `package.json` の `"dependencies"` は空を維持する。
- **Peer Dependency**: `@playwright/test >=1.40.0` のみ。`tsdown.config.ts` で `neverBundle: ['@playwright/test']` を指定しバンドルに含めない。
- **型連携**: `@ciderjs/gasnuki` 等には依存せず、ジェネリクス `<THandlers extends GasHandlerMap<THandlers>>` で疎結合に型補完を提供する。

## ビルド出力構成（`tsdown.config.ts`）

- エントリポイント: `src/index.ts`（単一エントリ `.`）
- 出力先: `dist/`（ビルド前に `clean: true`）
  - ESM: `dist/index.mjs` + `dist/index.d.mts`
  - CJS: `dist/index.cjs` + `dist/index.d.cts`
  - レガシー型解決フォールバック: `onSuccess` で `dist/index.d.mts` から `dist/index.d.ts` を複製
- ビルド時ゲート: `publint: true` により出力直後にパッケージ整合性を自動検証。
