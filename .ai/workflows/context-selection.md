# Context Selection（2 段階オンデマンド読み込み）

トークン効率と精度を両立するため、タスク着手時は必ず以下の手順で最小限の `.ai/` ファイルだけを読み込む。

## 2 段階ロード原則

1. **Stage 1（ルーティング）**: 下表からタスク種別に合致する `.ai/` ファイルだけを特定し、対象ファイルのみ読み込む（`.ai/` 全体の無差別読み込み禁止）。
2. **Stage 2（宣言と実体参照）**: 応答冒頭で「**【タスク種別】〇〇（参照: `.ai/...`）**」を宣言したうえで、必要な `src/`・`tests/`・`README.md` を部分参照する。
3. **複合タスク**: 複数種別に跨る場合は該当ファイルを合算する（最大 4 ファイル程度を目安）。

## タスク種別マトリクス

| タスク種別                           | 最初に読む `.ai/` ファイル                                        | 補助・スキル                                                     |
| :----------------------------------- | :---------------------------------------------------------------- | :--------------------------------------------------------------- |
| **新機能・Public API 追加/変更**     | `.ai/api-contract.md`, `.ai/architecture.md`, `.ai/invariants.md` | `.ai/pitfalls/public-api-semver.md`, `.ai/workflows/doc-sync.md` |
| **内部実装・リファクタリング**       | `.ai/architecture.md`, `.ai/patterns.md`, `.ai/invariants.md`     | 該当機能の `src/*.ts`                                            |
| **ビルド・梱包・型定義・`exports`**  | `.ai/invariants.md`, `.ai/pitfalls/packaging-and-types.md`        | `tsdown.config.ts`, `tsconfig.json`, `package.json`              |
| **テスト・型検証・ランタイム互換**   | `.ai/testing.md`, `.ai/pitfalls/testing-and-runtime.md`           | `vitest.config.ts`, `playwright.config.ts`                       |
| **CI/CD・リリース・アクション更新**  | `.ai/invariants.md`, `.ai/pitfalls/workflow-ci.md`                | `.agents/skills/npm-release-workflow/SKILL.md`                   |
| **外部レビュー指摘対応**             | `.ai/invariants.md`, `.ai/pitfalls/review-and-guardrails.md`      | 指摘対象の実装・テスト                                           |
| **Git・PR・シェル操作**              | `.ai/pitfalls/environment-shell.md`                               | `.agents/skills/pr-and-git-workflow/SKILL.md`                    |
| **ドキュメント・設定・ナレッジ更新** | `.ai/pitfalls/config-and-docs.md`, `.ai/workflows/doc-sync.md`    | `.ai/workflows/knowledge-feedback.md`                            |
| **不具合調査・障害切り分け**         | `.ai/pitfalls.md`（索引から該当ドメイン 1 件を選択）              | `.ai/architecture.md`                                            |
