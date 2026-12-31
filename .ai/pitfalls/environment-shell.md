# Pitfalls: Environment & Shell (Windows PowerShell)

本リポジトリのローカル開発環境（Windows PowerShell 5.1）で起きやすいシェル・文字コード・コマンド実行の落とし穴。

### PowerShell 5.1 での `&&` / `||` や POSIX コマンド使用

- **NG**: Windows PowerShell 5.1 上で `pnpm run lint && pnpm run test` や `rm -rf`, `head -n`, `grep` をそのまま実行する。
- **OK**: コマンド連結には `;` と `$LASTEXITCODE` チェックを用い、ファイル操作・検索は PowerShell コマンドレット（`Get-ChildItem`, `Select-String`, `Remove-Item` 等）か Node.js スクリプトを使う。
- **理由**: PowerShell 5.1 は `&&` / `||` 演算子をサポートせず、POSIX ツールも未導入またはエイリアス挙動が異なるため構文エラーになる。
- **参照**: `AGENTS.md`, `package.json`

### PR 本文・コミットメッセージでのクォート破損・文字化け

- **NG**: 改行や日本語、バッククォートを含む長い PR 本文やコミットメッセージをコマンドライン引数に直接インライン展開する。
- **OK**: UTF-8（BOM なし）の一時ファイルに書き出して `gh pr create --body-file <path>` や `git commit -F <path>` で渡し、完了後に一時ファイルを削除する（リポジトリを汚さないよう作業後は削除）。
- **理由**: PowerShell のバッククォート解釈・ダブルクォート展開・Shift_JIS 既定エンコーディングにより、本文が欠損・文字化けする。
- **参照**: `.agents/skills/pr-and-git-workflow/SKILL.md`

### リモート状態変更コマンドの連結実行

- **NG**: `gh pr view` のような閲覧コマンドと `gh pr merge` / `gh release create` / `git push` を 1 行に連結して実行する。
- **OK**: リモート状態を変更するコマンドは必ず単独コマンドで実行し、特にマージ・リリース系は人間の明示承認後にのみ実行する。
- **理由**: 閲覧と破壊的・状態変更操作を連結すると承認境界と実行意図が曖昧になり事故を招く。
- **参照**: `.agents/skills/pr-and-git-workflow/SKILL.md`, `.ai/pitfalls/review-and-guardrails.md`
