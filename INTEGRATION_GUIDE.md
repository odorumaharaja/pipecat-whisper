# 独自 WebUI へのリアルタイム音声認識機能 組み込みガイド (Pipecat JS Client SDK 準拠)

本プロジェクトの [src/static/pipecat-client.js](file:///home/dmng/github/pipecat-whisper/src/static/pipecat-client.js)、[src/static/app.js](file:///home/dmng/github/pipecat-whisper/src/static/app.js)、および [backends/pipecat/app/main.py](file:///home/dmng/github/pipecat-whisper/backends/pipecat/app/main.py) の実装をベースに、公式 [Pipecat JS SDK](https://docs.pipecat.ai/api-reference/client/js/overview) 準拠の構成で独自の WebUI や外部 Web ページにリアルタイム音声認識機能を組み込む方法のガイドです。

---

## 1. システムアーキテクチャ概要

本システムは **Pipecat (Python サーバー)** と **Pipecat JS Client SDK (ブラウザ)** による双方向通信構成です。

```
[ ブラウザ (WebUI) ]
  ├─ AudioContext (16kHz PCM 16-bit 音声キャプチャ)
  ├─ WebSocketTransport (バイナリ送信 & 通信状態管理)
  └─ PipecatClient (イベント発火 & コールバック処理)
          │  ▲
   PCM Audio  │  JSON Transcription
   (Binary)   │  {"type": "transcription", "text": "...", "is_final": bool}
          ▼  │
[ バックエンド (FastAPI / Pipecat Server) ]
  ├─ RawAudioFrameSerializer (バイナリPCM → InputAudioRawFrame 変換)
  ├─ VADProcessor (Silero VAD による発話検知)
  ├─ WhisperSTTService (faster-whisper による音声認識)
  └─ TranscriptionForwarder (WebSocket クライアントへの結果送信)
```

---

## 2. フロントエンド組み込み仕様 (`PipecatClient` & `WebSocketTransport`)

フロントエンドは、公式 `@pipecat-ai/client-js` 仕様に合わせた以下のクラスで構成されています。

1. **`WebSocketTransport`**: WebSocket 接続、自動状態遷移管理（`TransportState`）、マイク入力（`AudioContext` による 16kHz 16-bit PCM バイナリ送信）、および音量メーター表示用の `analyserNode` を提供。
2. **`PipecatClient`**: トランスポートのライフサイクル管理、コールバック登録（`onConnected`, `onDisconnected`, `onTransportStateChanged`, `onTranscription`, `onError`）、EventEmitter（`.on()`, `.emit()`）、マイク制御（`startMic()`, `stopMic()`）を担当。

> **Note**: オフライン・ローカル環境での完結性を高めるため、外部 CDN や npm パッケージ依存を排除し、[src/static/pipecat-client.js](file:///home/dmng/github/pipecat-whisper/src/static/pipecat-client.js) を直接読み込んで利用します。
> 単体で動作する最小構成の実装例については、[src/static/minimal.html](file:///home/dmng/github/pipecat-whisper/src/static/minimal.html)（`/minimal` エンドポイント）を参照してください。

---

## 3. 実装手順とサンプルコード

### 3.1 HTML へのスクリプト読み込み

```html
<!-- Pipecat JS Client SDK (ローカル完結版) -->
<script src="/static/pipecat-client.js"></script>
<!-- アプリケーションロジック -->
<script src="/static/app.js"></script>
```

---

### 3.2 `PipecatClient` と `WebSocketTransport` の初期化 & 自動再接続処理

```javascript
const { PipecatClient, WebSocketTransport, TransportState } = window.Pipecat;

// 1. WebSocket 接続 URL の自動判定 (HTTP -> ws://, HTTPS -> wss://)
const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${protocol}//${window.location.host}/ws`;
// ※ 別サーバーへ接続する場合は 'wss://192.168.1.8/ws' などの固定 URL を指定可能

// 2. WebSocketTransport の作成
const transport = new WebSocketTransport({
  wsUrl: wsUrl,
  recorderSampleRate: 16000 // Whisper 用推奨サンプルレート (16kHz)
});

// 3. PipecatClient の作成とコールバック設定
const pcClient = new PipecatClient({
  transport: transport,
  enableMic: true,
  callbacks: {
    onTransportStateChanged: (state) => {
      console.log('[PipecatClient] 通信状態変更:', state);
      // 利用可能なステータス:
      // 'disconnected' | 'connecting' | 'connected' | 'ready' | 'error'
    },
    onConnected: () => {
      console.log('[PipecatClient] サーバーに接続しました');
    },
    onDisconnected: () => {
      console.log('[PipecatClient] 切断されました。3秒後に自動再接続を試みます');
      if (pcClient.isMicActive) {
        stopRecording();
      }
      // 3秒後に自動再接続
      setTimeout(initConnection, 3000);
    },
    onTranscription: (data) => {
      // 認識結果の受信
      // data: { type: 'transcription', text: string, is_final: boolean }
      handleTranscription(data.text, data.is_final);
    },
    onError: (err) => {
      console.error('[PipecatClient] エラー発生:', err);
    }
  }
});

// 4. サーバー接続の開始
async function initConnection() {
  try {
    await pcClient.connect();
  } catch (err) {
    console.error('接続失敗:', err);
  }
}

initConnection();
```

---

### 3.3 録音開始・停止コントロール

```javascript
// 録音開始
async function startRecording() {
  try {
    await pcClient.startMic();
    console.log('マイク入力開始');
    // オプション: 音量メーターのアニメーションを開始
    updateVolumeMeter();
  } catch (err) {
    console.error('マイクアクセスエラー:', err);
    alert('マイクの使用が許可されていません: ' + err.message);
  }
}

// 録音停止
function stopRecording() {
  pcClient.stopMic();
  console.log('マイク入力停止');
}
```

---

### 3.4 リアルタイム波形・音量メーター (`analyserNode` の活用)

`pcClient.analyserNode` から Web Audio API の周波数データを取得して波形表示を行えます。

```javascript
let animationFrameId = null;

function updateVolumeMeter() {
  const analyser = pcClient.analyserNode;
  if (!pcClient.isMicActive || !analyser) {
    resetVolumeMeter();
    return;
  }

  animationFrameId = requestAnimationFrame(updateVolumeMeter);

  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  analyser.getByteFrequencyData(dataArray);

  // 音量レベルの計算処理（例: 要素の高さに反映）
  let sum = 0;
  for (let i = 0; i < bufferLength; i++) {
    sum += dataArray[i];
  }
  const averageVolume = sum / bufferLength;
  console.log('平均音量:', averageVolume);
}

function resetVolumeMeter() {
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
}
```

---

### 3.5 認識テキスト描画処理 (確定・途中経過 & セキュア DOM 操作)

XSS 対策のため `innerHTML` を使わず、`textContent` および DOM 操作メソッドを使用します。

```javascript
let currentInterimElement = null;

function handleTranscription(text, isFinal) {
  if (!text || text.trim() === '') return;

  const container = document.getElementById('transcription-container');

  if (isFinal) {
    // 途中の仮表示エレメントがあれば削除
    if (currentInterimElement) {
      currentInterimElement.remove();
      currentInterimElement = null;
    }

    // 確定テキスト行の生成
    const itemDiv = document.createElement('div');
    itemDiv.className = 'transcription-item';

    const timeSpan = document.createElement('div');
    timeSpan.className = 'timestamp';
    timeSpan.textContent = new Date().toLocaleTimeString();

    const textSpan = document.createElement('div');
    textSpan.className = 'final-text';
    textSpan.textContent = text;

    itemDiv.appendChild(timeSpan);
    itemDiv.appendChild(textSpan);
    container.appendChild(itemDiv);

    // オプション: 初回認識完了時のマイク自動オフ機能
    const autoStop = localStorage.getItem('auto_stop_first_transcription') === 'true';
    if (autoStop && pcClient.isMicActive) {
      stopRecording();
    }
  } else {
    // 途中経過 (Interim) のリアルタイム更新
    if (!currentInterimElement) {
      currentInterimElement = document.createElement('div');
      currentInterimElement.className = 'transcription-item interim';
      container.appendChild(currentInterimElement);
    }
    currentInterimElement.textContent = text;
  }

  // 最新行へ自動スクロール
  container.scrollTop = container.scrollHeight;
}
```

---

## 4. バックエンドサーバー構成の要件 ([backends/pipecat/app/main.py](file:///home/dmng/github/pipecat-whisper/backends/pipecat/app/main.py))

独自サーバーにパイプラインを構築する場合、以下の要素が必要です。

1. **WebSocket エンドポイント (`/ws`)**
   - FastAPI や AIOHTTP で WebSocket エンドポイントを開設。
2. **`RawAudioFrameSerializer` の実装**
   - クライアントから送信される 16kHz 16-bit PCM バイナリデータを受け取り、Pipecat の `InputAudioRawFrame` に変換。
3. **Pipecat パイプライン構成**
   ```python
   pipeline = Pipeline([
       transport.input(),   # WebSocket 受信
       vad Processor,      # Silero VAD による無音・発話判定
       whisper_stt,         # faster-whisper STT (モデル: turbo / large-v3)
       forwarder,           # TranscriptionFrame を JSON 変換して WebSocket 送信
       transport.output(),  # 送信用（本用途ではダミー）
   ])
   ```
4. **WebSocket へのレスポンスフォーマット**
   - 確定テキスト: `{"type": "transcription", "text": "認識結果文字列", "is_final": true}`
   - 途中経過: `{"type": "transcription", "text": "途中経過文字列", "is_final": false}`

---

## 5. HTTPS / WSS 及び Cross-Origin (CORS) に関する注意事項

1. **マイク利用 (`getUserMedia`) のセキュリティ制約**
   - ブラウザのセキュリティ仕様により、マイクアクセスは **`http://localhost`** または **`https://` (SSL/TLS 保護環境)** でのみ許可されます。
   - 外部端末やローカル network IP (例: `https://192.168.1.x`) から接続する場合は、`https-portal` やリバースプロキシで SSL 証明書を用意する必要があります。
2. **`wss://` 接続の利用**
   - WebUI ページが `https://` の場合、WebSocket 接続先も必然的に `wss://` である必要があります (`http://` ページの場合は `ws://`)。
3. **CORS について**
   - WebSocket 通信は HTTP 形式の CORS 制約を受けないため、WebUI 配信サーバーと Pipecat WebSocket サーバーのホスト / ポートが異なっていても接続可能です。
