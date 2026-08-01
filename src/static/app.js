document.addEventListener('DOMContentLoaded', () => {
  const { PipecatClient, WebSocketTransport, TransportState } = window.Pipecat;

  // DOM Elements
  const statusBadge = document.getElementById('status-badge');
  const statusText = document.getElementById('status-text');
  const micToggle = document.getElementById('mic-toggle');
  const micIconOff = document.getElementById('mic-icon-off');
  const micIconOn = document.getElementById('mic-icon-on');
  const micBtnLabel = document.getElementById('mic-btn-label');
  const instructionText = document.getElementById('instruction-text');
  const transcriptionContainer = document.getElementById('transcription-container');
  const placeholderText = document.getElementById('placeholder-text');
  const clearBtn = document.getElementById('clear-btn');
  const copyBtn = document.getElementById('copy-btn');
  const canvas = document.getElementById('waveform-canvas');
  const canvasCtx = canvas.getContext('2d');
  const autoStopToggle = document.getElementById('auto-stop-toggle');

  // Load saved auto-stop setting
  const savedAutoStop = localStorage.getItem('auto_stop_first_transcription');
  if (savedAutoStop !== null && autoStopToggle) {
    autoStopToggle.checked = savedAutoStop === 'true';
  }

  if (autoStopToggle) {
    autoStopToggle.addEventListener('change', () => {
      localStorage.setItem('auto_stop_first_transcription', autoStopToggle.checked);
    });
  }

  // Canvas Sizing
  function resizeCanvas() {
    canvas.width = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  let animationFrameId = null;
  let currentInterimElement = null;

  // Update Status UI according to Pipecat TransportState
  function updateStatus(state) {
    statusBadge.className = 'badge';
    switch (state) {
      case TransportState.CONNECTING:
        statusBadge.classList.add('badge-connecting');
        statusText.textContent = '接続中...';
        micToggle.disabled = true;
        break;
      case TransportState.CONNECTED:
      case TransportState.READY:
        if (pcClient && pcClient.isMicActive) {
          statusBadge.classList.add('badge-recording');
          statusText.textContent = '録音中';
        } else {
          statusBadge.classList.add('badge-online');
          statusText.textContent = 'オンライン';
        }
        micToggle.disabled = false;
        instructionText.textContent = pcClient && pcClient.isMicActive
          ? 'マイクに入力中... 発話が終わると自動的に認識されます'
          : '「録音開始」ボタンを押して発話してください';
        break;
      case TransportState.DISCONNECTED:
        statusBadge.classList.add('badge-offline');
        statusText.textContent = '未接続';
        micToggle.disabled = true;
        break;
      case TransportState.ERROR:
        statusBadge.classList.add('badge-offline');
        statusText.textContent = '接続エラー';
        micToggle.disabled = true;
        break;
    }
  }

  // Construct Pipecat Client with WebSocketTransport
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/ws`;

  const transport = new WebSocketTransport({
    wsUrl: wsUrl,
    recorderSampleRate: 16000
  });

  const pcClient = new PipecatClient({
    transport: transport,
    enableMic: true,
    callbacks: {
      onTransportStateChanged: (state) => {
        updateStatus(state);
      },
      onConnected: () => {
        console.log('[PipecatClient] Connected to bot server');
      },
      onDisconnected: () => {
        console.log('[PipecatClient] Disconnected');
        if (pcClient.isMicActive) {
          stopRecording();
        }
        // Auto-reconnect after 3 seconds
        setTimeout(initConnection, 3000);
      },
      onTranscription: (data) => {
        handleTranscription(data.text, data.is_final);
      },
      onError: (err) => {
        console.error('[PipecatClient] Error:', err);
      }
    }
  });

  async function initConnection() {
    try {
      updateStatus(TransportState.CONNECTING);
      await pcClient.connect();
    } catch (err) {
      console.error('Failed to connect Pipecat client:', err);
    }
  }

  async function startRecording() {
    try {
      await pcClient.startMic();
      micToggle.classList.add('recording');
      micIconOff.classList.add('hidden');
      micIconOn.classList.remove('hidden');
      micBtnLabel.textContent = '停止';
      updateStatus(TransportState.READY);
      drawWaveform();
    } catch (err) {
      console.error('Failed to start mic:', err);
      alert('マイクへのアクセス許可が得られませんでした: ' + err.message);
    }
  }

  function stopRecording() {
    pcClient.stopMic();

    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }

    micToggle.classList.remove('recording');
    micIconOff.classList.remove('hidden');
    micIconOn.classList.add('hidden');
    micBtnLabel.textContent = '録音開始';
    updateStatus(TransportState.READY);
    clearWaveformCanvas();
  }

  function drawWaveform() {
    const analyser = pcClient.analyserNode;
    if (!pcClient.isMicActive || !analyser) return;

    animationFrameId = requestAnimationFrame(drawWaveform);

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    analyser.getByteTimeDomainData(dataArray);

    canvasCtx.fillStyle = 'rgba(15, 23, 42, 0.4)';
    canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

    canvasCtx.lineWidth = 2;
    canvasCtx.strokeStyle = '#6366f1';
    canvasCtx.beginPath();

    const sliceWidth = canvas.width * 1.0 / bufferLength;
    let x = 0;

    for (let i = 0; i < bufferLength; i++) {
      const v = dataArray[i] / 128.0;
      const y = v * canvas.height / 2;

      if (i === 0) {
        canvasCtx.moveTo(x, y);
      } else {
        canvasCtx.lineTo(x, y);
      }

      x += sliceWidth;
    }

    canvasCtx.lineTo(canvas.width, canvas.height / 2);
    canvasCtx.stroke();
  }

  function clearWaveformCanvas() {
    canvasCtx.fillStyle = 'rgba(15, 23, 42, 1)';
    canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function handleTranscription(text, isFinal) {
    if (!text || text.trim() === '') return;

    if (placeholderText && placeholderText.parentElement) {
      placeholderText.remove();
    }

    if (isFinal) {
      if (currentInterimElement) {
        currentInterimElement.remove();
        currentInterimElement = null;
      }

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
      transcriptionContainer.appendChild(itemDiv);
      transcriptionContainer.scrollTop = transcriptionContainer.scrollHeight;

      if (autoStopToggle && autoStopToggle.checked && pcClient.isMicActive) {
        stopRecording();
      }
    } else {
      if (!currentInterimElement) {
        currentInterimElement = document.createElement('div');
        currentInterimElement.className = 'transcription-item';

        const textSpan = document.createElement('div');
        textSpan.className = 'interim-text';

        currentInterimElement.appendChild(textSpan);
        transcriptionContainer.appendChild(currentInterimElement);
      }

      const interimTextNode = currentInterimElement.querySelector('.interim-text');
      if (interimTextNode) {
        interimTextNode.textContent = text;
      }
      transcriptionContainer.scrollTop = transcriptionContainer.scrollHeight;
    }
  }

  // Mic Button Listener
  micToggle.addEventListener('click', () => {
    if (pcClient.isMicActive) {
      stopRecording();
    } else {
      startRecording();
    }
  });

  // Clear Button Listener
  clearBtn.addEventListener('click', () => {
    transcriptionContainer.replaceChildren();
    currentInterimElement = null;

    const newPlaceholder = document.createElement('div');
    newPlaceholder.id = 'placeholder-text';
    newPlaceholder.className = 'placeholder';
    newPlaceholder.textContent = 'マイクに向かって話すと、ここに文字起こし結果がリアルタイム表示されます...';
    transcriptionContainer.appendChild(newPlaceholder);
  });

  // Copy Button Listener
  copyBtn.addEventListener('click', () => {
    const finalElements = transcriptionContainer.querySelectorAll('.final-text');
    const texts = Array.from(finalElements).map(el => el.textContent);
    if (texts.length === 0) return;

    const fullText = texts.join('\n');
    navigator.clipboard.writeText(fullText).then(() => {
      copyBtn.textContent = 'コピー完了!';
      setTimeout(() => {
        copyBtn.replaceChildren();

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');

        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', '9');
        rect.setAttribute('y', '9');
        rect.setAttribute('width', '13');
        rect.setAttribute('height', '13');
        rect.setAttribute('rx', '2');
        rect.setAttribute('ry', '2');

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');

        svg.appendChild(rect);
        svg.appendChild(path);

        copyBtn.appendChild(svg);
        copyBtn.appendChild(document.createTextNode(' コピー'));
      }, 2000);
    });
  });

  // Initialize Connection
  initConnection();
});
