# Architecture Decision Records (Summary)

`@ciderjs/playwright-gas` における主要設計判断の要約。

## ADR-001: ローカル HTTP サーバーレス構成（`page.route` + `page.exposeBinding`）

- **判断**: Express / Vite Dev Server 等のローカルサーバーを立てず、Playwright の `page.route` で仮想オリジン（`https://gas-host.local`, `https://gas-sandbox.local`, `https://gas-user.local`）を応答し、`page.exposeBinding` でブラウザ ↔ Node.js 間を橋渡しする。
- **理由**: ポート競合や起動待ちを排除し、`fullyParallel: true` での高速並列テストとゼロランタイム依存を両立するため。3 層クロスオリジン二重 iframe（`gas-host.local` → `gas-sandbox.local` → `gas-user.local`）も安定再現できる。

## ADR-002: バンドラに `tsdown` + `publint` を採用し ESM/CJS デュアル出力

- **判断**: `tsdown` で `format: ['esm', 'cjs']`, `dts: true`, `fixedExtension: true`, `publint: true` を設定し、`onSuccess` で `dist/index.d.ts` フォールバックを生成する。
- **理由**: Node.js の ESM / CJS 双方および古い `moduleResolution: "node"` 環境での型解決を保証しつつ、単一ツールで高速ビルドと `publint` ゲートを統合するため。

## ADR-003: `@playwright/test` を `peerDependencies` かつ `neverBundle` とする

- **判断**: `dependencies` は空とし、`@playwright/test >=1.40.0` を `peerDependencies` に指定し、`tsdown.config.ts` で `neverBundle` に含める。
- **理由**: 利用者プロジェクトの Playwright インスタンスとバージョン不一致（二重ロードによるフィクスチャ不整合）を防ぐため。

## ADR-004: サーバー戻り値の `Date` / バイナリ既定挙動を `throw` とする

- **判断**: `onReturnDate` の既定値を `'throw'`（パス付き `GasSerializationError` 送出）とし、GAS 本番挙動の再現が必要な場合のみ `'nullify'` を選択可能にする。
- **理由**: GAS 本番の「戻り値全体がサイレントに `null` になる」罠をテスト段階で即座に原因箇所（例: `$.items[0].createdAt`）付きで検知する方が開発体験・安全性に優れるため。

## ADR-005: `HtmlTemplate.evaluate()` は軽量エミュレーションにスコープ限定

- **判断**: `deliveryMode: 'template'` はビルド済み HTML への変数展開（`<?!= expr ?>` / `<?= expr ?>` / `JSON.stringify(expr)`）、未解決スクリプトレット検知、`<script>` 内 `U+2028` / `U+2029` 破損検知に絞る。
- **理由**: 任意の GAS サーバーコード実行（ループや `SpreadsheetApp` 呼び出し等）まで抱え込むと責務過多・保守不能になるため。

## ADR-006: ナレッジ検証スクリプトはゼロ依存 `.mjs` とする

- **判断**: `scripts/knowledge/*.mjs` は Node.js 標準モジュールのみで実装し、`tsx` や `simple-git` 等の追加依存を入れない。
- **理由**: 依存サプライチェーン面とメンテナンス負荷を最小化し、`package.json` の `"files": ["dist"]` による tarball クリーン性を保つため。
