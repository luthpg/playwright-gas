# Pitfalls: Packaging & Types

`tsdown` ビルド・ESM/CJS デュアル出力・`exports`・型定義・npm tarball に関する落とし穴。

### `package.json` の `exports` 条件順序ミス

- **NG**: `exports["."].import` / `require` 内で `"default"` を `"types"` より前に置く、または拡張子と実出力ファイル（`.mjs`/`.cjs`/`.d.mts`/`.d.cts`）を食い違わせる。
- **OK**: 各条件オブジェクトで必ず `"types"` を先頭に配置し、`tsdown.config.ts` の `fixedExtension: true` の出力名と完全一致させ、`pnpm run build`（`publint: true`）を通過させる。
- **理由**: TypeScript は条件を上から評価するため `"default"` が先だと型定義が解決されず、`publint` もエラーになる。
- **参照**: `package.json`, `tsdown.config.ts`

### レガシー型解決用 `dist/index.d.ts` フォールバック欠落

- **NG**: `tsdown.config.ts` の `onSuccess` による `dist/index.d.mts` → `dist/index.d.ts` 複製を削除する。
- **OK**: `onSuccess` フックを維持し、`moduleResolution: "node"` を使用する利用者環境でも型が解決できるようにする。
- **理由**: `fixedExtension: true` のみでは `.d.mts` / `.d.cts` のみが出力され、古い設定の TypeScript 利用者で型解決が失敗するケースがある。
- **参照**: `tsdown.config.ts`, `package.json`

### Peer Dependency (`@playwright/test`) のバンドル混入

- **NG**: `tsdown.config.ts` の `deps.neverBundle: ['@playwright/test']` を外したり、`@playwright/test` を `dependencies` に移す。
- **OK**: `@playwright/test` は `peerDependencies` と `neverBundle` の両方で外部依存として維持する。
- **理由**: バンドルや二重インストールが起きると Playwright のテストランナー内部状態が分裂し、フィクスチャが動作不能になる。
- **参照**: `package.json`, `tsdown.config.ts`

### 非標準パスエイリアス（`@/*`）と `.js` 拡張子欠落

- **NG**: `tsconfig.json` に `@/*` のようなパスエイリアスを追加したり、`src/` 内インポートで `.js` 拡張子を省略する。
- **OK**: `src/` 内の内部インポートはすべて `./types.js` のような相対パス＋`.js` 拡張子で記述する。
- **理由**: 公開 `.d.ts` へのエイリアス残存や ESM 解決失敗を防ぎ、ライブラリ自己完結性を保つため。
- **参照**: `src/index.ts`, `tsconfig.json`

### npm tarball への開発・ナレッジファイル混入

- **NG**: `package.json` の `"files": ["dist"]` を削除・広域化したり、`tsconfig.json` の `include` に `scripts/` を追加して `dist/` へ出力させる。
- **OK**: `"files": ["dist"]` を維持し、変更後は必ず `pnpm run pack:check` で tarball 内ファイルが `dist/`・`package.json`・`README.md`・`LICENSE` のみであることを確認する。
- **理由**: `AGENTS.md`・`.ai/`・`scripts/`・`tests/` が公開パッケージに混入すると利用者環境を汚染し、CI の `Verify npm tarball hygiene` でも失敗する。
- **参照**: `package.json`, `tsconfig.json`, `.github/workflows/ci.yml`
