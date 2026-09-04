import { useState, useEffect, useRef, useCallback } from 'react';
import { PipecatClient, WebSocketTransport, TransportState, type TransportStateValue } from '../lib/pipecat-client';

export function usePipecat(wsUrl: string) {
  const [state, setState] = useState<TransportStateValue>(TransportState.DISCONNECTED);
  const [transcription, setTranscription] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [isMicActive, setIsMicActive] = useState<boolean>(false);

  const clientRef = useRef<PipecatClient | null>(null);

  useEffect(() => {
    const transport = new WebSocketTransport({ wsUrl });
    const client = new PipecatClient({
      transport,
      enableMic: true,
      callbacks: {
        onTransportStateChanged: (newState) => {
          setState(newState);
        },
        onTranscription: (data) => {
          if (data.text) {
            setTranscription((prev) => prev + data.text + ' ');
          }
        },
        onStatus: (msg) => {
          setStatusMessage(msg);
        },
        onError: (err) => {
          console.error(err);
          setError(String(err));
        }
      }
    });

    clientRef.current = client;

    return () => {
      client.disconnect();
    };
  }, [wsUrl]);

  const connect = useCallback(async () => {
    setError(null);
    try {
      await clientRef.current?.connect();
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const disconnect = useCallback(async () => {
    await clientRef.current?.disconnect();
  }, []);

  const toggleMic = useCallback(async () => {
    if (!clientRef.current) return;
    if (clientRef.current.isMicActive) {
      clientRef.current.stopMic();
      setIsMicActive(false);
    } else {
      await clientRef.current.startMic();
      setIsMicActive(true);
    }
  }, []);

  const clearTranscription = useCallback(() => {
    setTranscription('');
  }, []);

  return {
    state,
    transcription,
    statusMessage,
    error,
    isMicActive,
    connect,
    disconnect,
    toggleMic,
    clearTranscription,
    analyserNode: clientRef.current?.analyserNode || null,
  };
}
