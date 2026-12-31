# Doc-Sync Gate（コード・ドキュメント同期手順）

ソースコードや設定の変更と、`README.md`・`.ai/` ドキュメントの乖離を防ぐための 4 ステップ手順。

## 4 ステップの同期ゲート

1. **変更差分の機械検知**: コミット前に `pnpm run check:doc-sync` を実行し、影響を受けるドキュメント候補を一覧化する。
2. **仕様影響の判定**:
   - `REQUIRED`: 同期対象ドキュメントを必ず確認し、仕様・契約・運用が変わっていれば更新する。変更が挙動に影響しないリファクタ・開発依存更新等であれば、PR 本文に `更新不要: <理由>`（または `doc-sync-exempt: <理由>`）を明記すると CI でも免除扱いになる。
   - `RECOMMENDED`: 構成・設計パターンに変化があれば更新する。
   - `CHECK_IF_SPEC_CHANGED`: テスト戦略・コマンド・分類が変わった場合のみ更新する。
3. **横断整合性の更新**: 下表マトリクスに従い、`README.md`（利用者向け）と `.ai/`（AI 向け）を最小差分で更新する。
4. **リンク・品質ゲート再検証**: 更新後、`pnpm run check:knowledge` と `pnpm run check:doc-sync` の両方がパスすることを確認する。

## 横断整合性マトリクス

| 変更領域                           | 主な対象パス                                                | 同期対象ドキュメント                                       |
| :--------------------------------- | :---------------------------------------------------------- | :--------------------------------------------------------- |
| Public API・公開型・パッケージ定義 | `src/index.ts`, `src/types.ts`, `package.json`              | `README.md`, `.ai/api-contract.md`, `.ai/invariants.md`    |
| コア実装                           | `src/*.ts`（`index.ts`, `types.ts` 以外）                   | `.ai/architecture.md`, `.ai/patterns.md`                   |
| ビルド・型・Linter 設定            | `tsconfig.json`, `tsdown.config.ts`, `biome.json`           | `.ai/invariants.md`, `.ai/pitfalls/packaging-and-types.md` |
| テスト・テスト設定                 | `tests/**`, `vitest.config.ts`, `playwright.config.ts`      | `.ai/testing.md`                                           |
| CI / リリースワークフロー          | `.github/workflows/*.yml`, `.github/workflows/actions.lock` | `.ai/pitfalls/workflow-ci.md`                              |

## 破壊的変更時の追加要件

- Public API の破壊的変更を行う場合は、事前にユーザーの明示合意を取得したうえで `README.md` に移行手順を記載し、`.ai/api-contract.md` と `.ai/decisions.md` を同期する。
