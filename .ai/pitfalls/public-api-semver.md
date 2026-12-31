# Pitfalls: Public API & SemVer

公開インターフェース契約・GAS 実機準拠の境界制約・SemVer 保護に関する落とし穴。

### 既定値や排他オプションの暗黙変更

- **NG**: `mountGas` の既定値（`container: 'webapp'`, `deliveryMode: 'htmlOutput'`（ただし `deliveryMode` 省略かつ `template` 指定時は `'template'`）, `onReturnDate: 'throw'`, `maxConcurrentCalls: 10`, `checkSpecialUnicode: true`, `failOnUnresolvedScriptlets: true`）や `htmlPath` / `htmlContent` の排他制約を合意なく変更する。
- **OK**: 既定値や必須・排他ルールを変更する場合は破壊的変更として扱い、事前合意・`README.md`・`.ai/api-contract.md` の同期を行う。
- **理由**: 既存テストの成否が暗黙に反転し、利用者の CI を破壊する。
- **参照**: `src/fixture.ts`, `src/types.ts`, `.ai/api-contract.md`

### エラー型・エラー変換の GAS 実機契約からの逸脱

- **NG**: 通常のサーバーハンドラ例外のカスタム `name` / `cause` / 独自プロパティをそのまま `withFailureHandler` へ透過させる、または `GasSerializationError` の `name` / `path` / `reason` を変える。
- **OK**: 通常例外は GAS 本番同様にプレーンな `Error(message)` に正規化し、`GasSerializationError` のみ診断用に `name` を維持する。
- **理由**: 本番 GAS ではサーバー例外のカスタム型情報が失われるため、そのまま透過させると本番障害を見逃す原因になる。
- **参照**: `src/fixture.ts`, `src/serializer.ts`, `src/client-shim.ts`

### サーバー戻り値とクライアント引数の GAS 仕様差の混同

- **NG**: クライアント引数検証（`client-shim.ts`）とサーバー戻り値検証（`serializer.ts`）の仕様を勝手に同一化する。
- **OK**: GAS 実機で確認済みの非対称仕様を守る（例: クライアント → サーバーでは `BigInt` / `Map` / `Set` / `RegExp` / `undefined` プロパティ削除は拒否または除去だが、サーバー → クライアントでは `BigInt` → 文字列、`Map`/`Set`/`RegExp` → `{}`、`undefined` プロパティはキーを残して `null`）。
- **理由**: 実機 GAS の双方向シリアライズは非対称であり、誤って統一すると偽陽性・偽陰性が生じる。
- **参照**: `src/client-shim.ts`, `src/serializer.ts`, `tests/unit.test.ts`

### 末尾 `_` プライベート関数防御の片側漏れ

- **NG**: 末尾 `_` 関数の拒否をブラウザ側シムだけ、あるいは Node 側ブリッジだけに実装する。
- **OK**: `client-shim.ts` と `fixture.ts`（`ensureBridge`）の双方で `fnName.endsWith('_')` を拒否する。
- **理由**: ブラウザ側の改変や直接呼び出し経路でも一貫してプライベート関数実行を防ぐため。
- **参照**: `src/client-shim.ts`, `src/fixture.ts`
