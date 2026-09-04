/**
 * Pipecat JavaScript SDK - Local Client Implementation
 * Based on @pipecat-ai/client-js & @pipecat-ai/websocket-transport API specification.
 * https://docs.pipecat.ai/api-reference/client/js/overview
 */

const TransportState = Object.freeze({
  DISCONNECTED: 'disconnected',
  INITIALIZING: 'initializing',
  INITIALIZED: 'initialized',
  AUTHENTICATING: 'authenticating',
  AUTHENTICATED: 'authenticated',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  READY: 'ready',
  DISCONNECTING: 'disconnecting',
  ERROR: 'error',
});

class WebSocketTransport {
  constructor(options = {}) {
    this.wsUrl = options.wsUrl || null;
    this.sampleRate = options.recorderSampleRate || 16000;
    this.onStateChange = null;
    this.onMessage = null;
    this.onError = null;

    this.ws = null;
    this.audioContext = null;
    this.mediaStream = null;
    this.scriptProcessor = null;
    this.analyserNode = null;
    this.state = TransportState.DISCONNECTED;
    this.isRecording = false;
  }

  setState(newState) {
    if (this.state !== newState) {
      this.state = newState;
      if (typeof this.onStateChange === 'function') {
        this.onStateChange(newState);
      }
    }
  }

  async connect(params = {}) {
    const url = params.wsUrl || this.wsUrl;
    if (!url) {
      throw new Error('WebSocket URL (wsUrl) is required to connect transport.');
    }

    this.setState(TransportState.CONNECTING);

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(url);

        this.ws.onopen = () => {
          this.setState(TransportState.CONNECTED);
          this.setState(TransportState.READY);
          resolve();
        };

        this.ws.onmessage = (event) => {
          if (typeof this.onMessage === 'function') {
            this.onMessage(event);
          }
        };

        this.ws.onerror = (err) => {
          console.error('[Pipecat WebSocketTransport] Connection Error:', err);
          this.setState(TransportState.ERROR);
          if (typeof this.onError === 'function') {
            this.onError(err);
          }
          reject(err);
        };

        this.ws.onclose = () => {
          this.stopMic();
          this.setState(TransportState.DISCONNECTED);
        };
      } catch (err) {
        this.setState(TransportState.ERROR);
        reject(err);
      }
    });
  }

  async disconnect() {
    this.setState(TransportState.DISCONNECTING);
    this.stopMic();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setState(TransportState.DISCONNECTED);
  }

  async startMic() {
    if (this.isRecording) return;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    this.audioContext = new AudioContextClass({ sampleRate: this.sampleRate });

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: this.sampleRate,
        echoCancellation: true,
        noiseSuppression: true
      }
    });

    const sourceNode = this.audioContext.createMediaStreamSource(this.mediaStream);
    this.analyserNode = this.audioContext.createAnalyser();
    this.analyserNode.fftSize = 256;
    sourceNode.connect(this.analyserNode);

    const bufferSize = 4096;
    this.scriptProcessor = this.audioContext.createScriptProcessor(bufferSize, 1, 1);

    this.scriptProcessor.onaudioprocess = (event) => {
      if (!this.isRecording || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const inputData = event.inputBuffer.getChannelData(0);
      const pcm16 = this.convertFloat32ToInt16(inputData);
      this.ws.send(pcm16.buffer);
    };

    sourceNode.connect(this.scriptProcessor);
    this.scriptProcessor.connect(this.audioContext.destination);
    this.isRecording = true;
  }

  stopMic() {
    this.isRecording = false;
    if (this.scriptProcessor) {
      this.scriptProcessor.disconnect();
      this.scriptProcessor = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    this.analyserNode = null;
  }

  convertFloat32ToInt16(float32Array) {
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]));
      int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }
    return int16Array;
  }
}

class PipecatClient {
  constructor(options = {}) {
    this.transport = options.transport || null;
    this.enableMic = options.enableMic !== undefined ? options.enableMic : true;
    this.callbacks = options.callbacks || {};
    this.eventListeners = new Map();

    if (this.transport) {
      this.setupTransportHandlers();
    }
  }

  setupTransportHandlers() {
    this.transport.onStateChange = (state) => {
      if (typeof this.callbacks.onTransportStateChanged === 'function') {
        this.callbacks.onTransportStateChanged(state);
      }
      this.emit('transportStateChanged', state);

      if (state === TransportState.CONNECTED || state === TransportState.READY) {
        if (typeof this.callbacks.onConnected === 'function') {
          this.callbacks.onConnected();
        }
        if (typeof this.callbacks.onBotReady === 'function') {
          this.callbacks.onBotReady();
        }
      } else if (state === TransportState.DISCONNECTED) {
        if (typeof this.callbacks.onDisconnected === 'function') {
          this.callbacks.onDisconnected();
        }
      }
    };

    this.transport.onMessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'transcription') {
          if (typeof this.callbacks.onTranscription === 'function') {
            this.callbacks.onTranscription(data);
          }
          this.emit('transcription', data);
        } else if (data.type === 'status') {
          if (typeof this.callbacks.onStatus === 'function') {
            this.callbacks.onStatus(data.message);
          }
          this.emit('status', data.message);
        }
      } catch (err) {
        console.error('[PipecatClient] Error parsing message:', err);
      }
    };

    this.transport.onError = (err) => {
      if (typeof this.callbacks.onError === 'function') {
        this.callbacks.onError(err);
      }
      this.emit('error', err);
    };
  }

  get state() {
    return this.transport ? this.transport.state : TransportState.DISCONNECTED;
  }

  async connect(connectionParams = {}) {
    if (!this.transport) {
      throw new Error('No transport configured for PipecatClient');
    }
    await this.transport.connect(connectionParams);
  }

  async disconnect() {
    if (this.transport) {
      await this.transport.disconnect();
    }
  }

  async startMic() {
    if (this.transport) {
      await this.transport.startMic();
    }
  }

  stopMic() {
    if (this.transport) {
      this.transport.stopMic();
    }
  }

  get isMicActive() {
    return this.transport ? this.transport.isRecording : false;
  }

  get analyserNode() {
    return this.transport ? this.transport.analyserNode : null;
  }

  on(event, listener) {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event).push(listener);
  }

  off(event, listener) {
    if (!this.eventListeners.has(event)) return;
    const listeners = this.eventListeners.get(event).filter(l => l !== listener);
    this.eventListeners.set(event, listeners);
  }

  emit(event, payload) {
    if (!this.eventListeners.has(event)) return;
    for (const listener of this.eventListeners.get(event)) {
      try {
        listener(payload);
      } catch (err) {
        console.error(`[PipecatClient] Event listener error for ${event}:`, err);
      }
    }
  }
}

// Global attachment for local browser inclusion
if (typeof window !== 'undefined') {
  window.Pipecat = window.Pipecat || {};
  window.Pipecat.PipecatClient = PipecatClient;
  window.Pipecat.WebSocketTransport = WebSocketTransport;
  window.Pipecat.TransportState = TransportState;
}
