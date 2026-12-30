# AI Knowledge Base (`.ai/`)

`@ciderjs/playwright-gas` 開発における AI エージェント向けのオンデマンド・ナレッジベース。
`AGENTS.md` を最小限に保ち、タスクごとに必要なドメイン知識だけを 2 段階ロードで読み込む。

## 4 層の役割分担

| 層       | 配置先                                        | 役割                                                             | 読み込みタイミング           |
| :------- | :-------------------------------------------- | :--------------------------------------------------------------- | :--------------------------- |
| Tier 0   | `AGENTS.md`                                   | 絶対ガードレール・コマンド・構成・ルーティング起点（100 行以内） | 常時ロード                   |
| Tier 1   | `.ai/*.md`, `.ai/workflows/`, `.ai/pitfalls/` | 圧縮された設計・契約・不変条件・知見（各 200 行以内目安）        | タスク種別に応じオンデマンド |
| Tier 1.5 | `.agents/skills/*/SKILL.md`                   | Git/PR・リリース等の定型オペレーション手順                       | 該当作業時のみ               |
| Tier 2   | `README.md`, `package.json`, ソースコード     | 利用者向け正規ドキュメントおよび実装 SSoT                        | 必要箇所のみ部分参照         |

## SSoT 優先順位（矛盾時の解決順）

1. ユーザーの明示決定
2. 公開済み SemVer 契約（`package.json` の `exports`・`src/index.ts`・`src/types.ts`）
3. 現行プロダクション実装（`src/`）
4. `README.md` の最新仕様
5. Git 履歴・Issue / PR
6. `.ai/` の既存記述（古い場合は実装に合わせて更新する）

## ディレクトリ構成

- `.ai/architecture.md`: モジュール境界・実行モデル・依存方針・ビルド出力
- `.ai/invariants.md`: 破壊厳禁の不変条件（Public API・梱包・セキュリティ・CI）
- `.ai/api-contract.md`: 公開エントリポイント・オプション・エラー体系
- `.ai/patterns.md`: 内部設計パターン（クライアントシム・シリアライザ・HTML 走査）
- `.ai/decisions.md`: 主要設計判断（ADR 要約）
- `.ai/testing.md`: Vitest 単体テスト / Playwright E2E / 梱包検証ルール
- `.ai/pitfalls.md`: ドメイン別 Pitfalls 一覧とキーワード逆引き索引
- `.ai/workflows/`: `context-selection.md` / `doc-sync.md` / `knowledge-feedback.md`
- `.ai/pitfalls/`: ドメイン別の具体的落とし穴（NG / OK / 理由 / 参照）

## 記録ルール

- **記録すべきもの**: 実測・レビュー・障害から得た再発防止知見、GAS 実機仕様に由来する境界制約、パッケージング・CI の不変条件。
- **記録禁止のもの**: 一時的な作業ログ、機密情報（トークン・認証情報）、絶対パス（`file:///`）、`README.md` の全文コピー。
- **ファイル長**: 各ファイル 200 行以内を目安とし、肥大化したらドメイン分割する。

## 機械検証コマンド

- `pnpm run check:knowledge`: `AGENTS.md`・`.ai/`・`.agents/skills/` 内のパスと相対リンクの実在検証
- `pnpm run check:doc-sync`: 変更ファイルに対するドキュメント同期漏れの検知
- `pnpm run pack:check`: npm tarball に非公開ファイルが混入していないか確認
