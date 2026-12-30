# Invariants（破壊厳禁の不変条件）

変更のたびに必ず守るべき契約・境界・安全要件。違反が疑われる場合は実装を止め、原因と対策をユーザーに報告する。

## 1. Public API & SemVer 契約

- **公開境界の一本化**: 公開シンボルは `src/index.ts` と `package.json` の `exports` を SSoT とする。内部ヘルパーを無断でエクスポート追加・削除しない。
- **非破壊原則**: 公開関数シグネチャ・`MountGasOptions` / `MountedGasApp` の既存フィールド名/型/既定値・エラークラス名（`GasSerializationError`, `GasTemplateError`）および `path` / `reason` プロパティを破壊変更しない。
- **GAS 実機準拠の境界仕様**:
  - 末尾 `_` のサーバー関数呼び出しはプライベート関数として拒否する（ブラウザ側・Node 側双方で防御）。
  - 通常のサーバー例外は `name` / `cause` / `stack` / 独自プロパティを落としたプレーン `Error(message)` として `withFailureHandler` に渡す（`GasSerializationError` のみテスト診断用に `name` を保持）。
  - `google.script.run` の引数検証は呼び出し時に同期実行し、実 RPC のみマイクロタスクで非同期実行する。
- **非推奨化ステップ**: 既存 API を廃止する場合は `@deprecated` JSDoc と移行手順を先に導入し、メジャーバージョン（`0.x` でも明示合意後）で削除する。

## 2. パッケージング・型整合性

- **`exports` 条件順序**: `package.json` の `exports["."]` では `import` / `require` それぞれで `"types"` を `"default"` より先頭に配置する。
- **ESM / CJS デュアル出力と型整合**: `tsdown.config.ts` の `format: ['esm', 'cjs']`、`dts: true`、`fixedExtension: true`、`publint: true`、および `onSuccess` の `dist/index.d.ts` フォールバック生成を維持する。
- **Peer 依存の非バンドル**: `deps.neverBundle: ['@playwright/test']` を維持し、`@playwright/test` を `dist/` にバンドルしない。
- **`sideEffects: false`**: トップレベルで副作用を持つコードを追加しない（`pageControllers` の `WeakMap` 初期化のみ）。
- **相対パス自己完結**: `src/` 内の相対インポートは ESM 準拠の `.js` 拡張子付き相対パスのみを使用する。非標準パスエイリアス（`@/*` 等）は導入しない。

## 3. Tarball クリーン性（Zero Footprint）

- `package.json` の `"files": ["dist"]` を維持する。
- `AGENTS.md`, `.ai/`, `.agents/`, `scripts/`, `tests/`, `src/` が npm tarball に含まれないことを `pnpm run pack:check` および CI の `Verify npm tarball hygiene` で保証する。
- `scripts/knowledge/*.mjs` は Node.js 標準モジュールのみで実装し、`dependencies` / `devDependencies` を増やさない。
- `tsconfig.json` の `include` に `scripts/` を含めず、ビルド出力汚染を防ぐ。

## 4. セキュリティ・堅牢性

- **Prototype Pollution / 継承プロパティ誤認防止**: ユーザー由来キーのオブジェクト操作は必ず `Object.hasOwn()` と `Object.defineProperty`（`setOwnProperty` / `defineOwnDataProp`）または `Object.create(null)` を使用する（`__proto__`, `constructor`, `toString` 等への耐性）。
- **インラインスクリプト注入の安全化**: `client-shim.ts` の `CONFIG` 埋め込み時は `<`, `>`, `&`, `U+2028`, `U+2029` を必ず Unicode エスケープする（`escapeJsonForScript`）。
- **クロスレルム型判定**: Node 側 `serializer.ts` では `instanceof Date` や `instanceof ArrayBuffer` ではなく `node:util` の `types.isDate` / `types.isAnyArrayBuffer` / `types.isMap` / `types.isSet` / `types.isRegExp` を使用する。
- **ReDoS 防止**: HTML 解析（`findTagInsertPosition`）は線形スキャンで実装し、バックトラッキング爆発を招く正規表現を避ける。

## 5. CI/CD・リリース整合性

- **Trusted Publishing (OIDC)**: `.github/workflows/publish.yml` は npm トークンを使わず `id-token: write` + `npm publish --provenance --access public --ignore-scripts` を維持する。
- **タグ整合性**: Git タグ `v<version>` と `package.json` の `version` の一致検証を維持する。
- **アクション固定**: ワークフローで使用するサードパーティ Action を更新した際は `.github/workflows/actions.lock`（`gh actions-lock`）を必ず同期する。
- **履歴取得**: `.github/workflows/ci.yml` の `actions/checkout` は `check:doc-sync` の差分比較のため `fetch-depth: 0` を維持する。
