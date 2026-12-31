# Project Rules & System Instructions

## 0. Core Guardrails（絶対不変原則）

- **`main` 直接コミット・プッシュ・PR 独断マージ禁止**: 必ず最新 `origin/main` からトピックブランチを切り、PR 作成＋CI 確認後は人間のレビュー・手動マージ（または明示的なマージ承認）を待つ。
- **提案と合意の分離（先走り実装禁止）**: 調査・相談指示、方針変更（replan）、公開 API の破壊的変更、外部レビュー指摘対応時は、分析と方針案の提示のみで停止し、ユーザーの明示承認後に着手する。
- **Public API & SemVer 保護**: `package.json` の `exports`・`src/index.ts` の公開関数シグネチャ・`src/types.ts` の公開型・エラー契約（`GasSerializationError` / `GasTemplateError`）の破壊的変更は、明示合意と移行ガイドなしに行わない。
- **テスト失敗時の実装独断改変禁止**: まずテスト側・仕様契約（GAS 実機準拠仕様）を確認し、実装修正が必要な場合は事象・原因・修正案を報告して合意を得る。
- **Tarball クリーン性（公開物汚染禁止）**: `.ai/`, `.agents/`, `AGENTS.md`, `scripts/`, `tests/`, `src/` が npm 公開物に含まれないよう `package.json` の `"files": ["dist"]` ホワイトリストを維持する。
- **Single Source of Truth & KISS**: 冗長な互換ラッパーや二重実装を禁止し、公開境界を `package.json` `exports` と `src/index.ts` に一本化する。
- **機密ファイル閲覧・編集禁止**: `.env` / `.env.*` / `.npmrc`（トークン記載時）はツールで閲覧・編集しない。
- **コミット前ゲート**: `pnpm run ci`（lint・型・テスト・ビルド/`publint`・`check:knowledge`）に加え、`pnpm run check:doc-sync` と `pnpm run pack:check` を必ず通過させる。

## 1. Environment & Verification Commands

- **Package Manager / Runtime**: `pnpm@12.30.1` / Node `^22.12.0 || ^24.0.0 || >=26.0.0` / Peer: `@playwright/test >=1.40.0`
- **主要コマンド**:
  - `pnpm run lint` / `pnpm run check`: Biome 検証・自動整形
  - `pnpm run typecheck`: TypeScript 型検証（`tsc --noEmit`）
  - `pnpm run test:unit`: Vitest 単体テスト（`tests/**/*.test.ts`）
  - `pnpm run test:e2e`: Playwright E2E テスト（`tests/**/*.spec.ts`）
  - `pnpm run test`: 単体＋E2E テスト一括実行
  - `pnpm run build`: `tsdown` ビルド（ESM/CJS/`.d.mts`/`.d.cts`/`.d.ts` + `publint`）
  - `pnpm run ci`: `lint` + `typecheck` + `test` + `build` + `check:knowledge`
  - `pnpm run pack:check`: `npm pack --dry-run --ignore-scripts` による tarball 内容確認
  - `pnpm run check:knowledge`: ナレッジ内パス・リンクの機械検証
  - `pnpm run check:doc-sync`: コード変更に対するドキュメント同期漏れ検証

## 2. Package Structure

- `src/`: ライブラリ本体（`index.ts`, `types.ts`, `fixture.ts`, `client-shim.ts`, `serializer.ts`, `template-evaluator.ts`, `sandbox-modes.ts`）
- `tests/`: 単体テスト（`unit.test.ts`）・Playwright E2E（`*.spec.ts`）・HTML フィクスチャ（`tests/fixtures/sample-app.html`）
- `scripts/knowledge/`: ゼロ依存の機械検証スクリプト（`check-knowledge-refs.mjs`, `check-doc-sync.mjs`）
- `.ai/`: ドメイン分割された AI オンデマンドナレッジ（[`.ai/README.md`](./.ai/README.md)）
- `.agents/skills/`: リポジトリ定型作業スキル
- `.github/workflows/`: CI（`ci.yml`）・npm Trusted Publishing（`publish.yml`）・アクション固定（`actions.lock`）

## 3. Context Selection & Skills（オンデマンド読み込み）

- **タスク着手時**: 必ず [`.ai/workflows/context-selection.md`](./.ai/workflows/context-selection.md) で該当タスク種別の最小限の `.ai/` ファイルのみを参照し、応答冒頭で「**【タスク種別】〇〇（参照: `.ai/...`）**」を宣言する。
- **知見還元（Human-in-the-Loop）**: 普遍的知見を得たら独断で書かず、[`.ai/workflows/knowledge-feedback.md`](./.ai/workflows/knowledge-feedback.md) に従い草案提示・合意後に `.ai/pitfalls/` へ追記する。
- **専門スキル**:
  - Git / ブランチ / PR / HitL マージ規約: [`.agents/skills/pr-and-git-workflow/SKILL.md`](./.agents/skills/pr-and-git-workflow/SKILL.md)
  - npm リリース / タグ / Trusted Publishing 手順: [`.agents/skills/npm-release-workflow/SKILL.md`](./.agents/skills/npm-release-workflow/SKILL.md)

## 4. `AGENTS.md` 編集指針（トークン効率・SSoT 維持）

1. **行数上限（100 行以内）**: 常時ロードされるため肥大化を防ぐ。
2. **記載範囲の限定**: 全タスク共通の絶対禁止事項・主要コマンド・構成サマリー・ルーティング起点のみ。
3. **二重記載禁止**: API 契約・梱包規約・障害事例は `.ai/` または `.agents/skills/` へ分離し 1 行リンクのみ置く。
4. **編集後検証**: 編集後は必ず `pnpm run check:knowledge` でリンク整合性を検証する。
