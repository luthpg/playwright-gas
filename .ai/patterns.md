# Internal Design Patterns

コードベース全体で統一すべき内部実装パターン。

## 1. ページ単位コントローラ管理（`src/fixture.ts`）

- `page.exposeBinding` は同一 `Page` に重複登録できないため、`WeakMap<Page, PageBridgeController>`（`pageControllers`）でページごとの最新 `handlers` と `onReturnDate` を保持・差し替える。
- 同一テスト内で `mountGas` を複数回呼ぶ場合、`ensureBridge` が既存コントローラを更新し、`unrouteGas()` で既存ルートを解除してから再登録する。
- テスト終了時（`use(mountGas)` 後）に必ず `await unrouteGas()` でクリーンアップする。

## 2. クライアントシム設計（`src/client-shim.ts`）

- ブラウザ注入コードは外部依存のない ES5 互換寄り IIFE（`var` / `function`）の文字列として生成し、`<script data-playwright-gas-shim="true">` で包む。
- Node 側から渡す `CONFIG` は `escapeJsonForScript` で `<`, `>`, `&`, `U+2028`, `U+2029` をエスケープし、`</script>` 分断や構文破損を防ぐ。
- `google.script.run` は不変スナップショット型の `createRunner(state)` `Proxy` で実装し、`withSuccessHandler` / `withFailureHandler` / `withUserObject` のチェーンが互いに状態を汚染しないようにする。
- `Proxy` の `get` トラップでは `typeof prop === 'symbol'` および `'then' | 'toJSON' | 'valueOf' | 'toString'` に `undefined` を返し、Promise/JSON 誤認を防ぐ。
- `withFailureHandler` 未設定時のエラーは `setTimeout(() => { throw err; }, 0)` で未処理例外として送出し、Playwright の `pageerror` 等で検知可能にする。

## 3. 安全なオブジェクト操作・シリアライズ（`src/serializer.ts`, `src/client-shim.ts`）

- **プロトタイプ汚染防御**: 動的キーの代入は `result[key] = val` ではなく `Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })`（`setOwnProperty` / `defineOwnDataProp`）を使用する。
- **所有プロパティ確認**: `key in obj` ではなく `Object.hasOwn(obj, key)` を使用する（`toString` / `constructor` 等との衝突回避）。
- **循環参照検知**: 再帰走査では `seen: Set<object>` に `add` し、`try ... finally { seen.delete(value); }` で DAG（共有参照）を誤検知せず循環のみを拒否する。
- **全体 `null` 化シグナル**: `onReturnDate: 'nullify'` でネスト深部に不正値が見つかった場合は内部 `Symbol('NULLIFY_RETURN_VALUE')`（`NULLIFY_SIGNAL`）を伝播させ、ルートで戻り値全体を `null` に変換する。

## 4. HTML 解析・テンプレート処理（`src/fixture.ts`, `src/template-evaluator.ts`）

- **タグ位置走査（`findTagInsertPosition`）**: 正規表現の一発置換は使わず、HTML コメント（`<!-- ... -->`）、クォート付き属性値（`"..."` / `'...'`）、および raw text / RCDATA 要素（`script`, `style`, `title`, `textarea`）の内部を読み飛ばす線形スキャナを使用する。
- **ワンパス置換**: `evaluateHtmlTemplate` は `rawHtml.replace(/<\?[\s\S]*?\?>/g, ...)` の単一パスで置換し、置換後の値に含まれる `<?xml ... ?>` 等の文字列を再評価しない。

## 5. コーディング規約（Biome 準拠）

- 2 スペースインデント、シングルクォート、インポート自動整理（`node:` プロトコル優先）。
- 厳密等価（`===` / `!==`）を基本とする。
- `any` は原則禁止。ジェネリクス制約上やむを得ない場合のみ理由付き `biome-ignore` を明記する（例: `src/types.ts` の `GasHandlerFn`）。`tests/**/*.ts` のみ `biome.json` で `noExplicitAny: "off"`。
