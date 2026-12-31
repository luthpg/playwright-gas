# Pitfalls Index（ドメイン別落とし穴・逆引き索引）

過去のレビュー・障害・仕様制約から抽出した再発防止ナレッジ。
タスク着手時は必要なドメインファイルのみを読み込むこと（全件ロード禁止）。

## ドメイン一覧

| ドメインファイル                                                               | 主な対象範囲                                                                        |
| :----------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| [`.ai/pitfalls/review-and-guardrails.md`](./pitfalls/review-and-guardrails.md) | HitL ゲート、PR 独断マージ禁止、外部レビュー指摘の盲従禁止、SSoT/KISS               |
| [`.ai/pitfalls/packaging-and-types.md`](./pitfalls/packaging-and-types.md)     | `tsdown` ESM/CJS 出力、`exports` 条件順序、`publint`、`neverBundle`、`files`        |
| [`.ai/pitfalls/public-api-semver.md`](./pitfalls/public-api-semver.md)         | 暗黙の破壊的変更、エラー契約、GAS 実機準拠の境界制約                                |
| [`.ai/pitfalls/testing-and-runtime.md`](./pitfalls/testing-and-runtime.md)     | Vitest/Playwright 分離、`node:vm` クロスレルム、`exposeBinding` 再利用、二重 iframe |
| [`.ai/pitfalls/workflow-ci.md`](./pitfalls/workflow-ci.md)                     | `fetch-depth: 0`、`actions.lock`、Trusted Publishing (OIDC)、tarball hygiene        |
| [`.ai/pitfalls/environment-shell.md`](./pitfalls/environment-shell.md)         | Windows PowerShell 5.1 構文制約、クォート、UTF-8 運用                               |
| [`.ai/pitfalls/config-and-docs.md`](./pitfalls/config-and-docs.md)             | 相対パス厳守（`file:///` 禁止）、Biome 設定と `.agents` 除外、Doc-Sync 運用         |

## キーワード逆引き索引

- **`main` 直プッシュ / 独断マージ / レビュー盲従 / `as unknown as`**: `review-and-guardrails.md`
- **`exports` / `types` 順序 / `index.d.ts` / `publint` / `neverBundle` / `files` / `@/*`**: `packaging-and-types.md`
- **SemVer / 既定値変更 / `GasSerializationError` / `GasTemplateError` / `onReturnDate` / 末尾 `_`**: `public-api-semver.md`
- **`*.test.ts` vs `*.spec.ts` / `node:vm` / `exposeBinding` 重複 / `__proto__` / `<head>` 挿入**: `testing-and-runtime.md`
- **`fetch-depth` / `actions.lock` / `gh actions-lock` / OIDC `--provenance` / `npm pack`**: `workflow-ci.md`
- **PowerShell / `&&` 不可 / UTF-8 / クォート破損**: `environment-shell.md`
- **`file:///` 禁止 / `biome.json` / `check:knowledge` / `check:doc-sync`**: `config-and-docs.md`
