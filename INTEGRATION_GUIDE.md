# 独自 WebUI へのリアルタイム音声認識機能 組み込みガイド (Pipecat JS Client SDK 準拠)

本プロジェクトの [src/static/pipecat-client.js](file:///home/dmng/pipecat-whisper/src/static/pipecat-client.js) および [src/static/app.js](file:///home/dmng/pipecat-whisper/src/static/app.js) の処理をベースに、公式 [Pipecat JS SDK (Overview)](https://docs.pipecat.ai/api-reference/client/js/overview) 準拠の構造で独自の WebUI や外部ページへ音声認識機能を組み込む方法のガイドです。

---

## 1. 組み込みのポイント (`PipecatClient` & `WebSocketTransport`)

本構成では、Pipecat クライアントアーキテクチャに準拠した以下の 2 つのクラスを使用します。

1. **`WebSocketTransport`**: WebSocket 接続、自動再接続、`AudioContext` によるマイク入力（16kHz 16-bit PCM バイナリ送信）、ステータス管理を担当
2. **`PipecatClient`**: トランスポート管理、コールバック登録（`onConnected`, `onDisconnected`, `onTransportStateChanged`, `onTranscription`, `onError`）、マイクコントロールを担当

※ ローカル環境での実行保証のため、外部 CDN やリモート Package のダウンロードを行わず、[src/static/pipecat-client.js](file:///home/dmng/pipecat-whisper/src/static/pipecat-client.js) を読み込むか、ローカルモジュールとして組み込んで利用します。

---

## 2. 実際コードによる取り込み手順

### 2.1 HTML へのスクリプト読み込み

```html
<!-- Pipecat JS Client SDK (ローカル完結版) -->
<script src="/static/pipecat-client.js"></script>
<script src="/static/app.js"></script>
```

---

### 2.2 `PipecatClient` と `WebSocketTransport` の初期化と接続

```javascript
const { PipecatClient, WebSocketTransport, TransportState } = window.Pipecat;

// 1. WebSocket サーバー URL の設定
const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${protocol}//${window.location.host}/ws`;
// ※ 別サーバーの場合は 'wss://192.168.1.8/ws' などを指定

// 2. Transport インスタンスの作成
const transport = new WebSocketTransport({
  wsUrl: wsUrl,
  recorderSampleRate: 16000
});

// 3. PipecatClient インスタンスの作成とコールバック登録
const pcClient = new PipecatClient({
  transport: transport,
  enableMic: true,
  callbacks: {
    onTransportStateChanged: (state) => {
      console.log('[PipecatClient] State:', state);
      // 'connecting' | 'connected' | 'ready' | 'disconnected' | 'error'
    },
    onConnected: () => {
      console.log('[PipecatClient] サーバーへ接続しました');
    },
    onDisconnected: () => {
      console.log('[PipecatClient] 切断されました');
    },
    onTranscription: (data) => {
      // 文字起こしデータの受信 ({ text, is_final })
      handleTranscription(data.text, data.is_final);
    },
    onError: (err) => {
      console.error('[PipecatClient] エラー:', err);
    }
  }
});

// 4. サーバーへ接続
async function init() {
  try {
    await pcClient.connect();
  } catch (err) {
    console.error('接続失敗:', err);
  }
}
init();
```

---

### 2.3 録音開始・停止コントロール

```javascript
// 録音開始
async function startRecording() {
  try {
    await pcClient.startMic();
    console.log('録音開始');
  } catch (err) {
    console.error('マイクアクセス失敗:', err);
  }
}

// 録音停止
function stopRecording() {
  pcClient.stopMic();
  console.log('録音停止');
}
```

---

### 2.4 認識テキスト描画処理 (`handleTranscription`)

```javascript
let currentInterimElement = null;

function handleTranscription(text, isFinal) {
  if (!text || text.trim() === '') return;

  const container = document.getElementById('results-container');

  if (isFinal) {
    if (currentInterimElement) {
      currentInterimElement.remove();
      currentInterimElement = null;
    }

    const item = document.createElement('div');
    item.textContent = text;
    container.appendChild(item);

    // オプション: 最初の認識完了で自動停止する場合
    if (pcClient.isMicActive) {
      stopRecording();
    }
  } else {
    if (!currentInterimElement) {
      currentInterimElement = document.createElement('div');
      currentInterimElement.style.color = '#818cf8';
      container.appendChild(currentInterimElement);
    }
    currentInterimElement.textContent = text;
  }
}
```

---

## 3. 別サーバー (Cross-Origin) 構成の場合のまとめ

- **別のアドレスに接続する場合**:
  `WebSocketTransport` の `wsUrl` に `'wss://<対象サーバーのIPまたはドメイン>/ws'` を指定します。
- **CORS について**:
  WebSocket (`wss://`) 通信はブラウザの CORS ブロックを受けないため、WebUI とサーバーの場所が異なっていても問題なく接続できます。
- **HTTPS 制約について**:
  WebUI ページを `https://` で開いている場合は、WebSocket 接続先も必ず `wss://` にしてください。
