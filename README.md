# Pipecat + faster-whisper WebUI リアルタイム音声認識

Pipecat フレームワークと `faster-whisper` を使用し、ブラウザのマイク入力を WebSocket 経由でリアルタイムに文字起こしする WebUI アプリケーションです。
バックエンド群、フロントエンド、Nginx リバースプロキシがコンテナ化・マイクロサービス分割された構成になっています。

---

## システム構成

```text
project-root/
├── docker-compose.yml       # 全コンテナとネットワークを統合管理
├── scripts/                 # 運用管理スクリプト群
│   ├── build.sh             # docker compose build
│   ├── run.sh               # docker compose up -d
│   ├── stop.sh              # docker compose down
│   └── clean.sh             # キャッシュ・不要ボリュームの削除
├── nginx/                   # Nginx リバースプロキシ (ポート 80)
│   └── nginx.conf           # ルーティング (API Gateway, WebSocket プロキシ)
├── frontend/                # フロントエンド (Node.js + Express)
│   ├── Dockerfile
│   ├── package.json
│   ├── src/
│   │   └── server.js        # アセット配信用 API サーバー (ポート 3000)
│   └── public/              # WebUI 静的アセット (HTML/CSS/JS)
│       ├── index.html
│       ├── minimal.html
│       ├── app.js
│       └── pipecat-client.js
└── backends/
    └── pipecat/             # FastAPI + Pipecat バックエンド (内部ポート 7860)
        ├── Dockerfile
        ├── pyproject.toml
        ├── uv.lock
        └── src/
            └── server.py    # 音声パイプライン & WebSocket/API (Web配信なし)
```

### アーキテクチャのポイント

1. **Nginx リバースプロキシ (API Gateway)**:
   - ホストに公開される唯一のエントリポイント（ポート `80`）です。コンテナ間通信のセキュリティと役割分担を明確化するため、フロントエンドとバックエンドのポートは外部に公開されていません。
   - `/api/<backend_name>/` へのアクセスは、該当するコンテナの内部ポート `8000` に動的にルーティングされます（例: `/api/pipecat/ws` は `pipecat` コンテナへ自動転送）。これにより、バックエンドが増えても Nginx の設定変更が不要です。
   - その他のリクエスト (`/`) は `frontend` コンテナ (Node.js/Express) へプロキシされます。
2. **フロントエンド (Node.js / npm)**:
   - 静的アセット配信およびフロントエンド用サーバーとして独立。
   - `frontend/` 配下で `npm start` で実行可能です。
3. **バックエンド (backends/pipecat)**:
   - `backends/` 配下に集約され、将来的な別マイクロサービス（ユーザー管理や別処理系等）の追加が容易です。

---

## 起動方法 (Docker Compose / スクリプト推奨)

### 1. スクリプトによる一括管理 (`scripts/`)

リポジトリルートから以下のスクリプトを使用してサービスを起動・停止できます。

```bash
# ビルド
./scripts/build.sh

# バックグラウンド起動 (Nginx, Frontend, Pipecat Backend)
./scripts/run.sh

# 停止
./scripts/stop.sh

# キャッシュおよび不要ボリュームのクリーンアップ
./scripts/clean.sh
```

### 2. Docker Compose で直接操作する場合

```bash
# ビルド & 起動
docker compose up -d --build

# ログの確認
docker compose logs -f

# 停止
docker compose down
```

### アクセス URL
- **WebUI (メイン)**: `http://localhost/`
- **WebUI (ミニマル版)**: `http://localhost/minimal`
- **バックエンドヘルスチェック**: `http://localhost/api/pipecat/health`

---

## 個別開発・ローカル実行手順 (Docker を使わない場合)

### 1. バックエンド (`backends/pipecat`) の起動

Python 環境管理ツール `uv` を使用します。

```bash
cd backends/pipecat

# 依存関係の同期
uv sync

# サーバー起動 (デフォルト: http://127.0.0.1:8000)
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. フロントエンド (`frontend`) の起動

Node.js (v18+) と npm を使用します。

```bash
cd frontend

# 依存パッケージのインストール
npm install

# サーバー起動 (デフォルト: http://localhost:3000)
npm start
```

---

## 環境変数・Whisperモデル設定

`docker-compose.yml` または起動時環境変数で STT モデルやデバイスを変更できます。

| 環境変数 | 説明 | デフォルト値 |
| :--- | :--- | :--- |
| `WHISPER_MODEL` | faster-whisper モデル名 (例: `turbo`, `base`, `large-v3`, `Systran/faster-whisper-large-v3`) | `turbo` |
| `WHISPER_DEVICE` | 実行デバイス (`cuda` または `cpu`) | `cuda` |
| `WHISPER_COMPUTE_TYPE` | 演算精度 (`float16`, `int8` など) | `float16` |

- **モデルの永続化**:
  ダウンロードされた Whisper モデルは、プロジェクトルート直下の `./models` フォルダに自動的に保存・マウントされます。コンテナを再構築してもモデルの再ダウンロードは発生しません。

---

## 使用方法

1. ブラウザで `http://localhost` を開きます。
2. ステータスが「オンライン」になったらマイクボタンをクリックし、マイク入力を許可します。
3. マイクに向かって日本語で話します。
4. 発話が終わると `Silero VAD` が発話終了を検出し、`faster-whisper` による認識結果がリアルタイム表示されます。
5. **自動停止機能**: 「最初の認識完了で自動停止」トグルを有効にすると、1回目の発話確定時にマイクが自動停止します。
6. 「コピー」ボタンで認識テキストをクリップボードに保存、「クリア」ボタンで履歴を消去できます。

---

## ライセンス

本プロジェクトは **[MIT License](file:///home/dmng/pipecat-whisper/LICENSE)** のもとで公開されています。

- **[Pipecat](https://github.com/pipecat-ai/pipecat)** (`pipecat-ai`): [BSD 2-Clause License](https://github.com/pipecat-ai/pipecat/blob/main/LICENSE)
- **[faster-whisper](https://github.com/SYSTRAN/faster-whisper)** / **[OpenAI Whisper](https://github.com/openai/whisper)**: [MIT License](https://github.com/SYSTRAN/faster-whisper/blob/master/LICENSE)
