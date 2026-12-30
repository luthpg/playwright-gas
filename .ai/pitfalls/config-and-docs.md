# Pitfalls: Config & Docs

ドキュメント記載規約・リンク検証・Biome 設定に関する落とし穴。

### リポジトリ内ドキュメントへの絶対パス（`file:///`）混入

- **NG**: `AGENTS.md`・`README.md`・`.ai/**/*.md`・`.agents/skills/**/*.md` に `file:///c:/Users/...` やマシン固有の絶対パスを書く。
- **OK**: リポジトリ内のファイル参照はすべて相対パス（`./.ai/README.md`, `src/index.ts` 等）で記述する。`AGENTS.md`・`.ai/**/*.md`・`.agents/skills/**/*.md` は `pnpm run check:knowledge` で機械検証し、`README.md` は対象外のため編集時に目視確認する。
- **理由**: 絶対パスは他環境や GitHub 上でリンク切れになり、個人ディレクトリ名も露出する。
- **参照**: `scripts/knowledge/check-knowledge-refs.mjs`, `.ai/README.md`

### Biome 対象ファイルと `.mjs` スクリプトの規約不一致

- **NG**: `scripts/knowledge/*.mjs` をダブルクォートや未整理インポートのまま放置し、`pnpm run lint`（`biome ci`）を落とす。
- **OK**: `biome.json` の規約（2 スペース・シングルクォート・インポート整理・推奨ルール）に準拠させ、編集後は `pnpm run lint` を実行する。
- **理由**: `biome.json` は `**`（`dist`, `coverage`, `playwright-report`, `test-results`, `.agents` 以外）をすべて検証対象としており、`scripts/` もチェックされる。
- **参照**: `biome.json`, `scripts/knowledge/check-knowledge-refs.mjs`, `scripts/knowledge/check-doc-sync.mjs`

### `AGENTS.md` / `.ai/` の肥大化と二重記載

- **NG**: `AGENTS.md` に詳細な API 仕様や障害事例を直接追記して 100 行を超過させる、または `README.md` と同じ長文を `.ai/` に丸コピーする。
- **OK**: `AGENTS.md` は 100 行以内・各 `.ai/*.md` は 200 行以内を目安とし、詳細仕様は SSoT（`src/types.ts`, `README.md`）へ委譲して要点と相対パスのみ記載する。
- **理由**: 常時ロードされる `AGENTS.md` の肥大化はトークン効率と指示遵守率を低下させ、二重記載は更新漏れによる矛盾を生む。
- **参照**: `AGENTS.md`, `.ai/README.md`, `.ai/workflows/doc-sync.md`
