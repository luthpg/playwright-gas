# Testing & Verification Strategy

本リポジトリは **単体テスト（Vitest）**、**E2E テスト（Playwright）**、**型・静的解析・梱包検証** の 3 層で品質を保証する。

## テスト種別と実行コマンド

| 層                      | ツール                              | 対象ファイル                                 | コマンド                                               |
| :---------------------- | :---------------------------------- | :------------------------------------------- | :----------------------------------------------------- |
| Lint / Format           | Biome                               | リポジトリ全体（`dist`, `.agents` 等除外）   | `pnpm run lint` / `pnpm run check`                     |
| 型チェック              | TypeScript (`tsc --noEmit`)         | `src/**/*`, `tests/**/*`, `*.ts`             | `pnpm run typecheck`                                   |
| 単体テスト              | Vitest (`vitest.config.ts`)         | `tests/**/*.test.ts`                         | `pnpm run test:unit`                                   |
| E2E テスト              | Playwright (`playwright.config.ts`) | `tests/**/*.spec.ts`（Chromium）             | `pnpm run test:e2e`                                    |
| ビルド & パッケージ検証 | `tsdown` (`publint: true`)          | `src/index.ts` → `dist/`                     | `pnpm run build`                                       |
| Tarball 目視/検証       | npm CLI                             | `package.json` の `files`                    | `pnpm run pack:check`                                  |
| ナレッジ検証            | Node.js 標準 `.mjs`                 | `AGENTS.md`, `.ai/`, `.agents/`              | `pnpm run check:knowledge` / `pnpm run check:doc-sync` |
| 一括ゲート              | pnpm scripts                        | 上記（`check:doc-sync` / `pack:check` 除く） | `pnpm run ci`                                          |

## 既存テストファイルの役割

- `tests/unit.test.ts`: 純粋関数の単体テスト（`getSandboxAttribute`, `injectClientShim`, `normalizeLocationInit`, `serializeReturnValue` のクロスレルム `node:vm` / `__proto__` 検証、`evaluateHtmlTemplate` のスクリプトレット・`U+2028`/`U+2029` 検証）。
- `tests/sandbox-navigation.spec.ts`: 二重 iframe 構造・`webapp`/`dialog`/`sidebar` の `sandbox` 属性とナビゲーション制約・`google.script.host` / `url` / `history` の E2E 検証。
- `tests/serialization.spec.ts`: ブラウザ ↔ Node.js 間の `google.script.run` 引数・戻り値シリアライズ、同時実行数上限、末尾 `_` 拒否、エラー変換の E2E 検証。
- `tests/form-element.spec.ts`: 単一 `<form>` 要素渡しと他 DOM 要素拒否の E2E 検証。
- `tests/template-evaluate.spec.ts`: `deliveryMode: 'template'` / `template` オプション経由のマウント E2E 検証。
- `tests/fixtures/sample-app.html`: E2E テスト用のサンプル HTML。

## テスト作成・修正時のルール

1. **責務分離**: Node 側純粋ロジック（HTML 挿入位置、シリアライザ、テンプレート評価、URL 正規化）は高速な `tests/unit.test.ts` に書き、ブラウザ内 `client-shim`・二重 iframe・Playwright フィクスチャ統合挙動は `tests/*.spec.ts` に書く。
2. **命名規約**: Vitest は `*.test.ts`、Playwright は `*.spec.ts` のみ拾う設定のため、拡張子を混同しない。
3. **クロスレルムと境界ケース**: シリアライザ変更時は `node:vm` 経由のクロスレルム `Date` / `ArrayBuffer` と `__proto__` 等のプロトタイプキー回帰テストを維持する。
4. **テスト失敗時の原則**: テストが落ちたときに実装やアサーションを独断で緩めない。仕様契約と GAS 実機挙動を確認し、原因・修正案をユーザーに合意してから修正する。
5. **コミット前必須チェック**: 実装変更時は `pnpm run ci`・`pnpm run check:doc-sync`・`pnpm run pack:check` の全通過を確認する。
