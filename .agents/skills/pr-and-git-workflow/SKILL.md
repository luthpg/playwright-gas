---
name: pr-and-git-workflow
description: Git branch management, Conventional Commits, PR creation, review response, and Human-in-the-Loop merge guardrails for @ciderjs/playwright-gas.
---

# PR & Git Workflow (`@ciderjs/playwright-gas`)

## 絶対不変原則（Human-in-the-Loop ゲート）

1. **`main` 直接コミット・プッシュ禁止**: すべての変更は最新の `origin/main` から作成したトピックブランチで行う。
2. **AI による PR 独断マージ禁止**: PR を作成し CI がグリーンであることを確認したら、**必ずそこで作業を停止**し、人間のレビュー・手動マージ（または明示的なマージ承認）を待つ。
3. **リモート状態変更コマンドの単独実行**: `git push`, `gh pr create`, `gh pr merge`, `gh release create` 等のリモート状態変更コマンドは、閲覧コマンド（`git status`, `gh pr view`, `gh pr checks`）と 1 行に連結せず必ず単独実行する。

## ブランチ命名規約

- `feat/<short-kebab>` — 新機能・オプション追加
- `fix/<short-kebab>` — バグ修正・GAS 境界仕様修正
- `refactor/<short-kebab>` — 挙動変更を伴わない内部整理
- `docs/<short-kebab>` — `README.md`・`.ai/`・スキル整備
- `test/<short-kebab>` — テスト追加・拡充
- `chore/<short-kebab>` — 依存更新・CI/ツール設定

## コミット規約（Conventional Commits）

- 形式: `<type>(<optional-scope>): <日本語または英語の簡潔な要約>`
- 例: `feat(template): JSON.stringify()形式のスクリプトレット展開に対応`, `fix(serializer): cross-realm Date 判定を修正`, `chore(ai): ナレッジ基盤を導入`

## コミット前必須ゲート

1. `pnpm run ci`（`lint` / `typecheck` / `test` / `build`+`publint` / `check:knowledge`）
2. `pnpm run check:doc-sync`
3. `pnpm run pack:check`（tarball に `dist/` 以外の開発・ナレッジファイルが混入していないこと）

## Windows PowerShell 5.1 での安全な実行手順

- `&&` / `||` は使わず、コマンドごとに分割実行するか `;` と `$LASTEXITCODE` を用いる。
- 改行・日本語・バッククォートを含むコミットメッセージや PR 本文は UTF-8（BOM なし）の一時ファイルへ書き出し、`git commit -F <tmp>` / `gh pr create --body-file <tmp>` で渡した後に一時ファイルを削除する。

## PR 本文テンプレート

```markdown
## 概要
- 変更の目的と背景（1〜3 行）

## 主な変更点
- 変更ファイル・仕様の要約

## 検証結果
- [ ] `pnpm run ci`
- [ ] `pnpm run check:doc-sync`
- [ ] `pnpm run pack:check`

## Doc-Sync 確認
- 更新したドキュメント、または更新不要とした理由
```

## レビュー指摘対応の義務

- 外部レビューや人間の指摘を受けたら、即修正せず妥当性を現行実装・GAS 実機仕様と照合し、対応方針（採用 / 見送り理由）をユーザーへ提示して合意を得る。
- 修正をプッシュしたら、各指摘スレッドまたは PR コメントに対応内容（採用したコミットまたは見送り根拠）を明記する。
