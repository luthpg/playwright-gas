import type { FrameLocator } from '@playwright/test';

export type GasContainerType = 'webapp' | 'dialog' | 'sidebar';

export type GasDeliveryMode = 'htmlOutput' | 'template';

export type ReturnDateBehavior = 'throw' | 'nullify';

export interface GasTemplateOptions {
  /**
   * テンプレート内の `<?!= key ?>` / `<?= key ?>` に差し込む変数マップ。
   * ドット区切りパス（例: `user.name`）にも対応する。
   */
  variables?: Record<string, unknown>;
  /**
   * `<script>` 内の未エスケープ特殊 Unicode（U+2028 / U+2029）を検知してエラーにするか。
   * GAS の `HtmlTemplate.evaluate()` で発生する `SyntaxError: Unexpected EOF` を事前検知する。
   * @default true
   */
  checkSpecialUnicode?: boolean;
  /**
   * 置換後に未解決のスクリプトレット（`<? ... ?>`）が残っていた場合エラーにするか。
   * @default true
   */
  failOnUnresolvedScriptlets?: boolean;
}

export interface GasLocationInit {
  parameter?: Record<string, string>;
  parameters?: Record<string, string[]>;
  hash?: string;
}

export interface GasLocation {
  parameter: Record<string, string>;
  parameters: Record<string, string[]>;
  hash: string;
}

export interface GasHistoryEntry {
  action: 'push' | 'replace';
  state: unknown;
  params: Record<string, string | string[]> | null;
  hash: string | null;
}

// biome-ignore lint/suspicious/noExplicitAny: Generic handler constraint must accept arbitrary typed server functions (e.g. @ciderjs/gasnuki ServerScripts)
export type GasHandlerFn = (...args: any[]) => any;

export type GasHandlers = Record<string, GasHandlerFn>;

export type GasHandlerMap<T> = {
  [K in keyof T]: GasHandlerFn;
};

export type GasAsyncHandlerMap<T> = {
  [K in keyof T]:
    | T[K]
    | (T[K] extends (...args: infer A) => infer R
        ? (...args: A) => Promise<Awaited<R>>
        : never);
};

export interface MountGasOptions<
  THandlers extends GasHandlerMap<THandlers> = GasHandlers,
> {
  /** ビルド済み HTML ファイルのパス (htmlContent と排他) */
  htmlPath?: string;
  /** 生の HTML 文字列 (htmlPath と排他) */
  htmlContent?: string;
  /** google.script.run から呼ばれるサーバー側モック関数群 */
  handlers?: Partial<GasAsyncHandlerMap<THandlers>>;
  /**
   * 実行コンテナ種別
   * - webapp: allow-top-navigation-by-user-activation あり
   * - dialog / sidebar: トップナビゲーション権限なし
   * @default "webapp"
   */
  container?: GasContainerType;
  /**
   * HTML の配信経路
   * - "htmlOutput": `HtmlService.createHtmlOutputFromFile()` 相当（無変換）
   * - "template": `HtmlService.createTemplateFromFile().evaluate()` 相当（スクリプトレット変数展開と U+2028/U+2029 検査を実施）
   * `template` オプションを指定した場合は自動的に "template" になる。
   * @default "htmlOutput"
   */
  deliveryMode?: GasDeliveryMode;
  /** `deliveryMode: "template"` 時の評価オプション */
  template?: GasTemplateOptions;
  /**
   * サーバー戻り値に Date が含まれた場合の挙動
   * - "throw": GasSerializationError で即失敗させ、原因箇所のパスを通知 (推奨)
   * - "nullify": GAS 本番同様に戻り値全体を null に潰す
   * @default "throw"
   */
  onReturnDate?: ReturnDateBehavior;
  /**
   * google.script.run の最大同時実行数
   * @default 10
   */
  maxConcurrentCalls?: number;
  /** google.script.url.getLocation で返す初期値 */
  location?: GasLocationInit;
}

export interface GasHostCallLog {
  closed: boolean;
  width?: number;
  height?: number;
  editorFocused: boolean;
  origin: string;
}

export interface MountedGasApp<
  THandlers extends GasHandlerMap<THandlers> = GasHandlers,
> {
  /** 二重 iframe 内側 (#userHtmlFrame) の FrameLocator */
  frame: FrameLocator;
  /** 外側 (#sandboxFrame) の FrameLocator */
  sandboxFrame: FrameLocator;
  /** テスト途中でハンドラを差し替える */
  setHandlers: (handlers: Partial<GasAsyncHandlerMap<THandlers>>) => void;
  /** google.script.host.* の呼び出し状態を取得する */
  getHostState: () => Promise<GasHostCallLog>;
  /** google.script.history.* の呼び出し履歴を取得する */
  getHistoryLog: () => Promise<GasHistoryEntry[]>;
}

export type MountGasFn = <
  THandlers extends GasHandlerMap<THandlers> = GasHandlers,
>(
  options: MountGasOptions<THandlers>,
) => Promise<MountedGasApp<THandlers>>;

export interface GasFixtures {
  mountGas: MountGasFn;
}
