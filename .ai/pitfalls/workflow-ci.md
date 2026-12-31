# Pitfalls: Workflow & CI/CD

GitHub Actions（`ci.yml`, `publish.yml`, `actions.lock`）および npm 公開フローに関する落とし穴。

### `actions/checkout` の浅いクローンによる `check:doc-sync` 失敗

- **NG**: `.github/workflows/ci.yml` の `actions/checkout` から `fetch-depth: 0` を外す。
- **OK**: `fetch-depth: 0` を維持し、PR ベースブランチや直前コミットとの `git diff <base>...HEAD` が確実に解決できるようにする。
- **理由**: 既定の `fetch-depth: 1` では比較対象コミットが取得できず、`check:doc-sync` の差分検知が失敗する。
- **参照**: `.github/workflows/ci.yml`, `scripts/knowledge/check-doc-sync.mjs`

### GitHub Actions 更新時の `actions.lock` 同期漏れ

- **NG**: `.github/workflows/ci.yml` や `publish.yml` の `uses:` バージョンだけを手編集し、`.github/workflows/actions.lock` を放置する（または `actions.lock` を手書き編集する）。
- **OK**: アクションバージョンを変更したら必ず `gh actions-lock` を実行して `.github/workflows/actions.lock` を自動再生成する。
- **理由**: `actions.lock` は機械生成ファイルであり、実ワークフローと不整合になると依存検証やサプライチェーン監査が破綻する。
- **参照**: `.github/workflows/actions.lock`, `.github/workflows/ci.yml`, `.github/workflows/publish.yml`

### npm Trusted Publishing (OIDC) 要件の破壊

- **NG**: `.github/workflows/publish.yml` で古い Node/npm バージョンへ下げたり、`permissions: id-token: write` や `--provenance` を削除したり、長期 npm トークンを手動導入する。
- **OK**: `Node.js >= 22.14.0`・`npm >= 11.5.1` のバージョン検証、`id-token: write`、`npm publish --provenance --access public --ignore-scripts` を維持する。
- **理由**: npm Trusted Publishing は OIDC と所定バージョン以上の Node/npm を必須とするため、要件を割ると公開に失敗する。
- **参照**: `.github/workflows/publish.yml`, `.agents/skills/npm-release-workflow/SKILL.md`

### タグと `package.json` バージョンの不一致・`check:doc-sync` 誤爆

- **NG**: `package.json` の `version` と異なる `v*` タグを打つ、または `publish.yml` で呼ばれる `pnpm run ci` の中にブランチ差分前提の `check:doc-sync` を混ぜる。
- **OK**: `v<version>` と `package.json` の一致を保ち、`pnpm run ci` には状態非依存の `check:knowledge` のみを含め、差分依存の `check:doc-sync` は `ci.yml` 側で `--base` を明示して実行する。
- **理由**: タグプッシュ時は PR ベースブランチが存在しないため、`check:doc-sync` を `ci` へ混ぜるとリリースワークフローが誤爆する。
- **参照**: `.github/workflows/ci.yml`, `.github/workflows/publish.yml`, `package.json`
