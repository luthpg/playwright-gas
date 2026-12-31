---
name: npm-release-workflow
description: Release preparation, tarball verification, tagging, and npm Trusted Publishing (OIDC) workflow with Human-in-the-Loop gates for @ciderjs/playwright-gas.
---

# npm Release Workflow (`@ciderjs/playwright-gas`)

本リポジトリは GitHub Actions（`.github/workflows/publish.yml`）による **npm Trusted Publishing（OIDC / `--provenance`）** で `@ciderjs/playwright-gas` を公開する。ローカルからの `npm publish` や長期トークン設定は行わない。

## 絶対不変原則（Human-in-the-Loop ゲート）

1. **リリース PR の独断マージ禁止**: バージョン更新 PR は必ず人間のレビュー・手動マージ（または明示承認）を経て `main` へ取り込む。
2. **タグプッシュ・公開実行の独断実行禁止**: `git push origin v<version>` および `publish.yml` の `workflow_dispatch` 実行は、必ずユーザーの明示承認後に単独コマンドで実行する。

## リリース前チェックリスト

1. **SemVer 判定**:
   - 破壊的変更（公開 API / 既定値 / エラー契約変更）の有無を確認し、対象バージョン（例: `0.1.1`, `0.2.0`, `0.2.0-beta.1`）をユーザーと合意する。
   - プレリリース識別子（`-` を含むバージョン）は `.github/workflows/publish.yml` が自動的に `--tag next` で公開する。
2. **バージョン更新とドキュメント同期**:
   - トピックブランチ（例: `chore/release-v0.1.1`）上で `package.json` の `"version"` を更新する。
   - `README.md`・`.ai/api-contract.md`・`.ai/invariants.md` に未反映の API 変更がないか確認する。
3. **ビルド・梱包・品質ゲート確認**:
   - `pnpm run ci` を実行し、`lint` / `typecheck` / `test:unit` / `test:e2e` / `build`（`tsdown` + `publint`）/ `check:knowledge` の全通過を確認する。
   - `dist/` に `index.mjs`, `index.cjs`, `index.d.mts`, `index.d.cts`, `index.d.ts` が出力されていることを確認する。
   - `pnpm run pack:check` を実行し、tarball に含まれるのが `dist/*`, `package.json`, `README.md`, `LICENSE` のみであること（`AGENTS.md`, `.ai/`, `.agents/`, `scripts/`, `tests/`, `src/` が含まれないこと）を目視確認する。
4. **事前ドライラン（推奨）**:
   - 必要に応じて GitHub Actions の `Publish to npm` を `dry_run: true` で手動実行し、Node `>= 22.14.0`・npm `>= 11.5.1`・ビルド・`npm publish --dry-run` の通過を確認する。

## リリース実行手順（人間承認後）

1. リリース PR が人間によって `main` へマージされたことを確認し、ローカル `main` を最新化する。
2. `package.json` の `"version"` と完全一致するタグ `v<version>` を作成する（一致しない場合 `publish.yml` が失敗する）。
3. ユーザーの明示承認後、`git push origin v<version>` を単独コマンドで実行する。
4. GitHub Actions の `.github/workflows/publish.yml` 実行結果を確認し、npm レジストリへの公開と Provenance 付与を確認して報告する。
