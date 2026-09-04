# Pipecat + faster-whisper WebUI リアルタイム音声認識 (Pipecat Backend)

Pipecat フレームワークと `faster-whisper` を使用し、ブラウザのマイク入力を WebSocket 経由でリアルタイムに文字起こしする FastAPI バックエンドサービスです。

---

## 起動方法

### Python 環境管理ツール `uv` を使用する場合

```bash
# 依存関係の同期
uv sync

# サーバー起動 (デフォルト: http://127.0.0.1:8000)
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Docker コンテナとして実行する場合

ルートディレクトリの `docker-compose.yml` または `scripts/run.sh` を利用してください。

## テストの実行

単体テストには `pytest` と `httpx` を使用します。開発環境（ローカルまたはコンテナ内）で以下のコマンドを実行してテストを行うことができます。

```bash
uv run pytest
```
