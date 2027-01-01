# Syrtis

Node.js（Express + WebSocket）と React（Vite）で構成された、単一コンテナ動作のプロキシブラウザ・動画視聴クライアントです。  
サーバー側でのプロキシ中継、Service Worker + Wisp、Headless ブラウザ、静的 HTML 書き換え、YouTube 専用ビューアー（SyrTube）をタブ単位で切り替えて利用できます。

---

## 目次

- [各モードと仕組み](#各モードと仕組み)
- [内蔵機能（SyrTube・検索）](#内蔵機能syrtube検索)
- [`/aboutblank` ランチャー](#aboutblank-ランチャー)
- [`/settings`（設定ページ）](#settings設定ページ)
- [ショートカットキー](#ショートカットキー)
- [セキュリティ設計](#セキュリティ設計)
- [ローカル開発手順](#ローカル開発手順)
- [Fork して Render などにデプロイする手順](#fork-して-render-などにデプロイする手順)
- [主な環境変数](#主な環境変数)
- [ライセンス](#ライセンス)

---

## 各モードと仕組み

タブ左端の丸の色で、現在どの方式で開いているか判別できます。

| モード | タブ色 | 概要 | 向いている用途 |
| --- | --- | --- | --- |
| **SyrEngine**（VBrowser） | 青 | 暗号化プロキシ + JS/API/WS リレー | 通常のブラウジング（デフォルト） |
| **SyrScram**（VBrowser+） | 紫 | 別オリジン Scramjet（SW + WASM）+ Wisp | 動的サイト・重い Web アプリ |
| **Headless (Screenshot)** | 黄 | サーバー上ブラウザの映像フレーム配信 | 複雑なレイアウトの再現 |
| **Headless (DOM)** | 緑 | サーバー上ブラウザの描画結果を DOM ミラー | 軽量表示・テキスト選択/コピー |
| **HTML** | 白 | ステートレスな静的 HTML/CSS 書き換え | テキスト中心の軽量ページ |

### 1. SyrEngine（暗号化プロキシ / リレー方式）
- 初回接続時にブラウザとサーバー間で **ECDH（P-256）** 鍵交換を行い、**HKDF** で **AES-256-GCM** のセッション鍵を導出します。
- 遷移先 URL はクライアント側で暗号化されてサーバーへ送られるため、URL 自体が平文でクエリやパスに露出しません。
- サーバー（`server/proxy/browserProxyService.ts`）が HTML / CSS / JS を書き換え、ページ内の `fetch` / `XHR` / `SSE` / `WebSocket` 通信を中継します。
- セキュリティ上の理由から Cookie は保持されない設計です（ログイン状態の維持は不可）。

### 2. SyrScram（Scramjet + Wisp 方式）
- ブラウザ側で **Scramjet**（Service Worker + WASM）と `libcurl-transport` を動かしてリクエストを処理し、実際の通信はメインサーバーの **Wisp** WebSocket ゲートウェイ（`/wisp/<token>/`）経由で行います。
- Wisp ゲートウェイには SSRF 対策（プライベート IP・ループバック・許可外ポートの遮断、UDP 無効化、接続数/ストリーム数制限、短命トークン認証）が組み込まれています。
- **本番環境ではメイン画面と別オリジン（別ドメイン）でホストすることを推奨**しています。ローカル開発時は `http://localhost:3000`（本体）と `http://localhost:3001`（Scramjet 用）で自動起動します。

### 3. Headless（Playwright サーバーブラウザ方式）
- サーバー上で実際のブラウザエンジンを CDP 経由で操作し、結果をクライアントへ配信します。
- エンジンは以下の 3 種類から選択できます（省メモリのため同時起動は 1 エンジンのみ）。
  - **Chromium**（Playwright 標準。互換性重視）
  - **Obscura**（`OBSCURA_STEALTH` によるトラッカー遮断・指紋対策あり）
  - **Lightpanda**（DOM モード専用・軽量）
- 表示方式は 2 種類あります。
  - **Screenshot**：JPEG フレームを WebSocket で低遅延ストリーミングします。右下のコントロールから画質（`Auto` / `Crisp` / `Fast`）や再取得を操作できます。
  - **DOM**：サーバー側で描画した結果をサニタイズして DOM ミラー表示します。Screenshot より軽量で、文字選択やコピーがしやすくなります。
- 右下の `Media Off / On` で動画・音声などの重いメディア取得を止め、サーバーメモリを節約できます。診断パネルでは接続状態や転送量・ノード数・直近のイベントを確認できます。

### 4. HTML（静的書き換えプロキシ方式）
- サーバー（`server/proxy/proxyService.ts`）が対象ページの HTML・CSS を書き換えて返す、最も軽量なステートレスモードです。
- SyrEngine と同じく URL 暗号化を使用します。JS 実行が不要な静的ページ向けです。

---

## 内蔵機能（SyrTube・検索）

### SyrTube（YouTube ビューアー）
- アドレスバーや検索バーに YouTube の URL（`youtube.com` / `youtu.be` / `m.youtube.com` / `music.youtube.com`）または 11 文字の動画 ID を入力すると、自動で SyrTube の専用 UI で開きます。
- 検索・トレンド・チャンネル・プレイリスト・関連動画の取得は `youtubei.js` を使ってサーバー側で処理しており、YouTube 公式 API（Data API v3 / oEmbed / IFrame API）は使用していません。
- SyrTube 上部の検索バーには、キーワードだけでなく YouTube URL・11 文字の動画 ID・一般の `http://` / `https://` URL を直接入力して開けます。
- 動画再生はサーバー側の **`yt-dlp` ストリーミング**のみを使用します（公式 iframe プレーヤーは削除済み）。
  - `yt-dlp` がサーバーの `PATH` にインストールされていれば自動検出されるため、環境変数 `YTDLP_BINARY_PATH` は必須ではありません。`PATH` 外に置いた場合のみ `YTDLP_BINARY_PATH` を指定してください。
- 見た目は `/settings` から **Syrtis**（壁紙が透けるすりガラス調）と **YouTube**（ダーク UI）の 2 種類に切り替えられます。

### 内蔵検索
- URL ではない語句を入力すると内部ルート `horizon://search` で検索結果を表示します。
- サーバー（`server/routes/searchRoutes.ts`）が SearXNG インスタンス経由で検索します。独自インスタンスを使う場合は `SEARXNG_BASE_URL` または `SEARXNG_INSTANCES` で指定できます。

---

## `/aboutblank` ランチャー

`https://<ホスト>/aboutblank` にアクセスすると、**`about:blank` タブの中に Syrtis を `iframe` で開くランチャー**が表示されます。

### 仕組みとできること
1. **「about:blank で開く」** を押すと、`window.open('about:blank', '_blank')` で新しい空白タブを開きます。
2. 開いたタブの `document` にタイトルと任意のファビコン（`<link rel="icon">`）を書き込み、画面いっぱいに `iframe`（`src="<現在のオリジン>/"`）を配置します。
3. オプション設定（すべてブラウザの `localStorage` に保存）：
   - **タブのタイトル / ファビコン URL**：任意入力またはプリセット（`New Tab` / `Google` / `Docs` / `Classroom`）。
   - **元のタブの移動先 URL（任意）**：指定すると、起動後にランチャーを開いていた元のタブを指定 URL へ `location.replace()` で切り替えます。
   - **次回自動起動**：チェックを入れると、次回 `/aboutblank` を単体タブで開いたときに自動で起動を試みます（ブラウザにポップアップをブロックされた場合は手動ボタンで開けます）。

### 注意点
- 隠せるのは**アドレスバーの表示・タブ名・ファビコンだけ**です。実際の通信先やネットワークログは隠せません。
- ブラウザでポップアップがブロックされている場合や、他の iframe プレビュー枠内では正常に動作しない場合があります。

---

## `/settings`（設定ページ）

`https://<ホスト>/settings` から開けます。設定内容はすべてブラウザの `localStorage` に自動保存されます。

- **言語切り替え**：`EN` / `日本語`
- **SyrTube テーマ**：`Syrtis`（デフォルト・すりガラス調）/ `YouTube`（ダーク UI）をプレビュー付きで切り替え
- **パニックキー**：
  - 有効 / 無効の切り替え
  - ショートカットキーの記録（デフォルト：`Ctrl+Shift+X`）
  - `×2`（同じキーを 450ms 以内に 2 回連続で押したときだけ発動）
  - 発動時の動作：
    - **別サイトへ移動（Redirect）**：指定 URL（プリセット：`Classroom` / `Docs` / `Google` / `Wikipedia`、または任意 URL）へ即座に移動
    - **全消去してホーム（Wipe & Home）**：タブやセッションを消去してホームに戻る
  - **発動時に閲覧履歴も消去**：オンにすると発動時にブラウザ内履歴も削除

---

## ショートカットキー

| キー | 動作 |
| --- | --- |
| `Shift + Enter` | 入力した URL を HTML モードで開く |
| `Ctrl + T` | 新規タブ |
| `Ctrl + W` | タブを閉じる |
| `Ctrl + R` | 現在のタブを再読み込み |
| `Ctrl + Shift + X`（変更可） | パニックキー発動 |

---

## セキュリティ設計

- **SSRF 対策**：サーバー側フェッチおよび Wisp ゲートウェイで、DNS 解決後の IP を検証しプライベート IP・ループバック・メタデータ IP・許可外ポート（デフォルトは `80, 443`）への接続を拒否します。
- **UDP 無効化**：Wisp ゲートウェイでは TCP ストリームのみ許可し、UDP は常時無効です。
- **URL 暗号化**：SyrEngine / HTML モードでは ECDH P-256 + HKDF + AES-256-GCM でURLを暗号化し、鍵は画面からローテートできます。
- **短命トークン & レート制限**：`/wisp/` 接続には短命の署名付きトークンを使用し、IP ごとのレート制限・同時接続制限を適用します。
- **Cookie 非保持**：SyrEngine / HTML プロキシでは Cookie を保存しません。

---

## ローカル開発手順

必要環境：**Node.js 22 以上**

```bash
# 1. 依存インストール（vite と esbuild の peer 制約のため --legacy-peer-deps を推奨）
npm ci --legacy-peer-deps

# 2. 開発サーバー起動（本体: http://localhost:3000 / Scramjet別オリジン: http://localhost:3001）
npm run dev
```

その他のコマンド：

```bash
npm run lint    # TypeScript 型チェック (tsc --noEmit)
npm test        # ユニットテスト実行
npm run build   # フロントエンド本番ビルド (dist/ 出力)
npm start       # 本番サーバー起動 (node server.ts)
```

---

## Fork して Render などにデプロイする手順

### 1. リポジトリを Fork
GitHub 上でこのリポジトリを自分のアカウントへ Fork します。

### 2. Render にデプロイ（Blueprint 推奨）
1. [Render Dashboard](https://dashboard.render.com/) にログインします。
2. **New → Blueprint** を選び、Fork したリポジトリを接続します。
   - Blueprint を使わない場合は **New → Web Service** で Runtime に **Docker**（`./Dockerfile`）を選びます。
   - `Dockerfile` には Playwright Chromium（headless-shell）・Lightpanda・`yt-dlp` のインストールが含まれています。
3. Health Check Path が `/api/health` になっていることを確認します。
4. プランを選びます：
   - **Free（512 MB RAM / 0.1 vCPU）**：`HTML`・`SyrEngine`・`SyrScram`・軽量な `Lightpanda`（DOM）向け。15 分無操作でスリープし、WebSocket も切断されます。Full `Chromium` はメモリ不足（OOM）になりやすいため、安定運用するなら `HEADLESS_ENABLED=false` か `HEADLESS_DEFAULT_ENGINE=lightpanda` にしてください。
   - **有料プラン（2 GB〜4 GB RAM 推奨）**：`Chromium` や `Obscura` を安定して使う場合はこちらを選択し、コンテナ RAM の 70〜80% を目安に `HEADLESS_MEMORY_LIMIT_MB` を調整します。

### 3. 環境変数を設定（重要）
Render の Web Service の **Environment** から以下を設定します。

#### パターン A：2 つのカスタムドメインで完全分離（本番推奨）
Render は 1 サービスあたり公開ポートが 1 つですが、同じサービスに 2 つのカスタムドメインを割り当てることで、`SyrScram` を別オリジンに分離できます（追加サービス課金は不要）。

1. Render の Custom Domains で 2 つのドメイン（例：`app.example.com` と `proxy.example.com`）を同じサービスに追加します。
2. 以下を設定します：
   ```env
   MAIN_APP_ORIGIN=https://app.example.com
   SCRAMJET_PROXY_ORIGIN=https://proxy.example.com
   SCRAMJET_PROXY_PORT=0
   VBROWSER_PLUS_ALLOW_SAME_ORIGIN=false
   PROXY_SECRET_KEY=<長いランダム文字列>
   ```
   `Host` ヘッダーが `SCRAMJET_PROXY_ORIGIN` と一致するリクエストだけが Scramjet 用アプリへ振り分けられ、本体 `/api/*` へのアクセスは遮断されます。

#### パターン B：1 ドメインで試用する（Render デフォルト）
`render.yaml` の初期設定では単一ドメインでも `SyrScram` を試せるように `VBROWSER_PLUS_ALLOW_SAME_ORIGIN=true` になっています。ただし**本体 `/api/*` と同一オリジンになり完全分離されない**ため、本格運用時はパターン A への切り替えを推奨します。

#### 秘密鍵の生成例
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 4. その他の Docker 対応ホスティングで動かす場合
Railway・Fly.io・VPS など `Dockerfile` をビルド・実行できる環境であればそのまま動作します。以下を合わせてください。
- 公開ポートは `PORT` 環境変数（`Dockerfile` のデフォルトは `10000`）
- ヘルスチェックは `/api/health`
- `NODE_ENV=production` と `PROXY_SECRET_KEY` を設定
- `SyrScram` を別オリジン分離する場合は `MAIN_APP_ORIGIN` と `SCRAMJET_PROXY_ORIGIN` を設定し、`SCRAMJET_PROXY_PORT=0` にする

Render 向けのより細かいパラメータ説明は [`DEPLOY_RENDER.md`](./DEPLOY_RENDER.md) も参照してください。

---

## 主な環境変数

すべての変数は任意です（未指定時は `server/config.ts` のデフォルト値が使われます）。

| 変数 | デフォルト | 説明 |
| --- | --- | --- |
| `PORT` | `3000`（Docker: `10000`） | HTTP / WebSocket 待受ポート |
| `NODE_ENV` | `development` | `production` でビルド済み `dist/` を配信 |
| `REQUIRE_HTTPS` | `false` | 本番で HTTPS を強制 |
| `PROXY_SECRET_KEY` | （起動ごと生成） | Wisp 短命トークンの署名鍵（本番では固定値推奨） |
| `ALLOWED_PORTS` | `80,443` | プロキシ・Wisp で許可する接続先ポート |
| `VBROWSER_PLUS_ENABLED` | `true` | SyrScram（VBrowser+）の有効/無効 |
| `VBROWSER_PLUS_ALLOW_SAME_ORIGIN` | `false` | 単一オリジンでの SyrScram 試用許可 |
| `MAIN_APP_ORIGIN` | （自動） | 本体 UI のオリジン（例：`https://app.example.com`） |
| `SCRAMJET_PROXY_ORIGIN` | （未設定） | Scramjet 分離用オリジン（例：`https://proxy.example.com`） |
| `SCRAMJET_PROXY_PORT` | dev `3001` / prod `0` | ローカル別オリジン待受ポート（単一ポート本番では `0`） |
| `HEADLESS_ENABLED` | `true` | Headless モードの有効/無効 |
| `HEADLESS_DEFAULT_ENGINE` | `chromium` | 初期エンジン（`chromium` / `obscura` / `lightpanda`） |
| `HEADLESS_NO_SANDBOX` | `false` | Chromium サンドボックス無効化（環境制約がある場合のみ `true`） |
| `HEADLESS_MAX_SESSIONS` | `3` | 同時セッション上限 |
| `HEADLESS_MAX_TABS_PER_SESSION` | `4` | セッションあたり最大タブ数 |
| `HEADLESS_MEMORY_LIMIT_MB` | `1400` | タブ/ブラウザ起動前の RSS ガード上限（MB） |
| `HEADLESS_BLOCK_HEAVY_MEDIA` | `false` | デフォルトで動画・音声などの重いメディアを遮断 |
| `HEADLESS_SCREENCAST_QUALITY` | `68` | Screenshot モードの JPEG 画質（30〜90） |
| `OBSCURA_STEALTH` | `true` | Obscura のステルス・トラッカー遮断設定 |
| `LIGHTPANDA_BINARY_PATH` | （自動） | Lightpanda バイナリのパス |
| `YTDLP_BINARY_PATH` | （`PATH` から自動検出） | `yt-dlp` が `PATH` 外にある場合のみ指定 |
| `SEARXNG_BASE_URL` | （未設定） | 独自 SearXNG インスタンスの URL |
| `SEARXNG_INSTANCES` | （既定一覧） | カンマ区切りの SearXNG インスタンス一覧 |

全項目の一覧は `.env.example` を参照してください。

---

## ライセンス

Syrtis 本体は [AGPL-3.0-only](./LICENSE) のもとで配布されています。

`Games.syr` に組み込まれているサードパーティ製ゲームの著作権表示・ライセンス・変更履歴の詳細は [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) を参照してください（各ゲームのライセンス原文もそれぞれのディレクトリ内に保持しています）。

- **Tetris** (`MehmetMHY/tetris`) — MIT License
- **A Dark Room** (`doublespeakgames/adarkroom`) — MPL-2.0
- **Trimps** (`Trimps/Trimps.github.io`) — GPL-3.0-or-later（`index.html` 記載。同梱の `license.txt` は GPL-2.0 原文）
- **HexGL** (`BKcore/HexGL`) — MIT License
- **Particle Clicker** (`particle-clicker/particle-clicker`) — MIT License
- **BrowserQuest** (`mozilla/BrowserQuest`) — コード: MPL-2.0 / アセット: CC-BY-SA 3.0（Mozilla & Little Workshop）

