# 独自 WebUI へのリアルタイム音声認識機能 組み込みガイド

本プロジェクトの [src/static/app.js](file:///home/dmng/pipecat-whisper/src/static/app.js) の処理をベースに、独自の WebUI や外部ページへ音声認識機能を組み込む方法のガイドです。

---

## 1. 組み込みのポイント (`src/static/app.js` の構成)

[src/static/app.js](file:///home/dmng/pipecat-whisper/src/static/app.js) は以下の4つの主要関数で構成されています：

1. **`connectWebSocket()`**: WebSocket サーバーへ接続し、認識結果メッセージを受信
2. **`startRecording()`**: マイク入力の取得と 16kHz 16-bit PCM データの送信
3. **`stopRecording()`**: マイク録音の停止とリソース解放
4. **`convertFloat32ToInt16()`**: 音声データを PCM16 フォーマットへ変換

---

## 2. 実際コードによる取り込み手順

### 2.1 WebSocket 接続処理 (`connectWebSocket`)

WebSocket サーバーへ接続します。**WebUI の配信サーバーと音声認識サーバーのアドレスが異なる場合**は、`wsUrl` を別サーバーのアドレスに変更します。

```javascript
let ws = null;

function connectWebSocket() {
  // WebUI ページが https: の場合は wss:, http: の場合は ws: を選択
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';

  // 【パターン A】WebUI と音声認識サーバーが同じアドレスの場合
  const wsUrl = `${protocol}//${window.location.host}/ws`;

  // 【パターン B】音声認識サーバーが別のアドレス・IP・ポートの場合
  // const wsUrl = 'wss://192.168.1.8/ws'; // または 'wss://speech-server.example.com/ws'

  ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    console.log('WebSocket 接続成功');
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (data.type === 'transcription') {
        // 文字起こしテキストの受信処理
        handleTranscription(data.text, data.is_final);
      }
    } catch (err) {
      console.error('メッセージ解析エラー:', err);
    }
  };

  ws.onclose = () => {
    console.log('WebSocket 切断');
    // 必要に応じて自動再接続
    setTimeout(connectWebSocket, 3000);
  };
}
```

---

### 2.2 PCM16 フォーマット変換処理 (`convertFloat32ToInt16`)

Web Audio API (`Float32Array`) から得られる音声を、Whisper STT が受け取る 16kHz 16-bit PCM (`Int16Array`) バイナリへ変換します。

```javascript
function convertFloat32ToInt16(float32Array) {
  const int16Array = new Int16Array(float32Array.length);
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]));
    int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
  }
  return int16Array;
}
```

---

### 2.3 録音開始・停止処理 (`startRecording` / `stopRecording`)

マイク入力を開始し、リアルタイムに WebSocket へ音声バイナリを流し込みます。

```javascript
let audioContext = null;
let mediaStream = null;
let scriptProcessor = null;
let isRecording = false;

// 録音開始
async function startRecording() {
  try {
    // 16kHz サンプリングレートで AudioContext を作成
    audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    
    // マイクデバイスへのアクセス要求 (HTTPS または localhost が必須)
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true
      }
    });

    const sourceNode = audioContext.createMediaStreamSource(mediaStream);
    scriptProcessor = audioContext.createScriptProcessor(4096, 1, 1);

    // バッファごとの音声データを処理・送信
    scriptProcessor.onaudioprocess = (event) => {
      if (!isRecording || !ws || ws.readyState !== WebSocket.OPEN) return;
      const inputData = event.inputBuffer.getChannelData(0);
      const pcm16 = convertFloat32ToInt16(inputData);
      
      // WebSocket へバイナリ PCM データを送信
      ws.send(pcm16.buffer);
    };

    sourceNode.connect(scriptProcessor);
    scriptProcessor.connect(audioContext.destination);

    isRecording = true;
    console.log('録音開始');
  } catch (err) {
    console.error('マイクアクセス失敗:', err);
    alert('マイクが許可されませんでした: ' + err.message);
  }
}

// 録音停止
function stopRecording() {
  isRecording = false;

  if (scriptProcessor) {
    scriptProcessor.disconnect();
    scriptProcessor = null;
  }

  if (mediaStream) {
    mediaStream.getTracks().forEach(track => track.stop());
    mediaStream = null;
  }

  if (audioContext) {
    audioContext.close();
    audioContext = null;
  }

  console.log('録音停止');
}
```

---

### 2.4 認識テキスト描画 & 自動停止処理 (`handleTranscription`)

サーバーから送られてくる `data.text` と `data.is_final`（確定フラグ）を安全に DOM 描画します。

```javascript
let currentInterimElement = null;

function handleTranscription(text, isFinal) {
  if (!text || text.trim() === '') return;

  const container = document.getElementById('results-container');

  if (isFinal) {
    // 途中経過表示があれば消去
    if (currentInterimElement) {
      currentInterimElement.remove();
      currentInterimElement = null;
    }

    // 確定テキストを安全に DOM 追加 (textContent 使用)
    const item = document.createElement('div');
    item.textContent = text;
    container.appendChild(item);

    // オプション: 「最初の認識完了で自動停止」チェックが入っている場合
    const autoStopToggle = document.getElementById('auto-stop-toggle');
    if (autoStopToggle && autoStopToggle.checked && isRecording) {
      stopRecording();
    }
  } else {
    // 途中経過テキストのリアルタイム更新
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
  `connectWebSocket()` 内の `const wsUrl = 'wss://<対象サーバーのIPまたはドメイン>/ws';` のように書き換えるだけでそのまま動作します。
- **CORS について**:
  WebSocket (`wss://`) 通信はブラウザの CORS ブロックを受けないため、WebUI とサーバーの場所が異なっていても問題なく接続できます。
- **HTTPS 制約について**:
  WebUI ページを `https://` で開いている場合は、WebSocket 接続先も必ず `wss://` にしてください。
