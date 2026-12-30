# Pitfalls: Testing & Runtime

Vitest 単体テスト・Playwright E2E・クロスレルム判定・DOM/HTML 注入に関する落とし穴。

### Vitest (`*.test.ts`) と Playwright (`*.spec.ts`) の拡張子混同

- **NG**: Playwright を使うテストを `*.test.ts` で作成する、または Vitest 単体テストを `*.spec.ts` で作成する。
- **OK**: Vitest 単体テストは `tests/**/*.test.ts`、Playwright E2E テストは `tests/**/*.spec.ts` に配置する。
- **理由**: `vitest.config.ts` と `playwright.config.ts` が拡張子でテスト対象を明確に分離しているため、誤ると実行漏れやランナーエラーになる。
- **参照**: `vitest.config.ts`, `playwright.config.ts`, `.ai/testing.md`

### クロスレルム `Date` / `ArrayBuffer` の `instanceof` 誤判定

- **NG**: Node 側の `src/serializer.ts` で `value instanceof Date` や `value instanceof ArrayBuffer` を使う。
- **OK**: `node:util` の `types.isDate(value)` / `types.isAnyArrayBuffer(value)` / `types.isMap` / `types.isSet` / `types.isRegExp` を使い、`tests/unit.test.ts` の `node:vm` クロスレルムテストで回帰検証する。
- **理由**: `vm` コンテキストやテストランナーの別レルムで生成された `Date` / `ArrayBuffer` は `instanceof` が `false` になり、検証をすり抜ける。
- **参照**: `src/serializer.ts`, `tests/unit.test.ts`

### 同一 `Page` への `page.exposeBinding` 重複登録

- **NG**: `mountGas` を呼ぶたびに無条件で `page.exposeBinding` を実行する。
- **OK**: `pageControllers` (`WeakMap<Page, PageBridgeController>`) で既存登録の有無を管理し、2 回目以降はコントローラの `handlers` / `onReturnDate` のみを差し替える。
- **理由**: Playwright は同一ページへの同名バインディング再登録で例外を投げるため、1 テスト内で複数回 `mountGas` すると壊れる。
- **参照**: `src/fixture.ts`

### `<head>` 挿入時のコメント・属性・raw text 内誤爆

- **NG**: `injectClientShim` を単純な正規表現置換（例: `rawHtml.replace(/<head>/i, ...)`）で実装する。
- **OK**: `findTagInsertPosition` のように HTML コメント・クォート付き属性値・`<script>`/`<style>`/`<title>`/`<textarea>` 内を読み飛ばす線形スキャナを使用する。
- **理由**: コメント内や `<script>` 文字列リテラル内の `<head>` にシムを誤注入すると HTML / JS が破損する。
- **参照**: `src/fixture.ts`, `tests/unit.test.ts`

### `__proto__` や継承キー（`toString`, `constructor`）による誤動作

- **NG**: 動的キーの存在確認に `key in obj` を使ったり、代入に `result[key] = value` を使う。
- **OK**: `Object.hasOwn(obj, key)` と `Object.defineProperty`（`setOwnProperty` / `defineOwnDataProp`）を使用する。
- **理由**: `toString` や `constructor` でプロトタイプを誤認したり、`__proto__` キーがプロトタイプ書き換えとして消費され自前プロパティが消える。
- **参照**: `src/serializer.ts`, `src/client-shim.ts`, `tests/unit.test.ts`
