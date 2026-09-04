import { useState, useEffect } from 'react';
import { Plug, Unplug, RefreshCw } from 'lucide-react';
import { usePipecat } from './hooks/usePipecat';
import { MicButton } from './components/MicButton';
import { TransportState } from './lib/pipecat-client';

function App() {
  const [wsUrl, setWsUrl] = useState<string>('');

  useEffect(() => {
    // Determine WebSocket URL from current origin
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    setWsUrl(`${protocol}//${host}/api/pipecat/ws`);
  }, []);

  const {
    state,
    transcription,
    statusMessage,
    error,
    isMicActive,
    connect,
    disconnect,
    toggleMic,
    clearTranscription,
    analyserNode
  } = usePipecat(wsUrl);

  const isConnected = state === TransportState.CONNECTED || state === TransportState.READY;
  const isConnecting = state === TransportState.CONNECTING || state === TransportState.INITIALIZING;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 font-sans p-6 md:p-12 flex flex-col items-center">
      <div className="w-full max-w-3xl space-y-8">
        
        {/* Header */}
        <header className="text-center space-y-2">
          <h1 className="text-4xl font-extrabold tracking-tight bg-gradient-to-r from-sky-400 to-indigo-500 bg-clip-text text-transparent">
            Pipecat Whisper WebUI
          </h1>
          <p className="text-slate-400 font-medium">Real-time speech recognition powered by faster-whisper</p>
        </header>

        {/* Status Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-lg shadow-black/20">
          <div className="flex items-center space-x-3 mb-4 sm:mb-0">
            <div className={`relative flex h-3 w-3`}>
              {isConnected && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>}
              <span className={`relative inline-flex rounded-full h-3 w-3 ${isConnected ? 'bg-emerald-500' : isConnecting ? 'bg-amber-500' : 'bg-rose-500'}`}></span>
            </div>
            <span className="font-semibold text-slate-300 capitalize text-sm">
              Status: {state}
            </span>
          </div>
          
          <div className="flex items-center space-x-3">
            {!isConnected ? (
              <button
                onClick={connect}
                disabled={isConnecting || !wsUrl}
                className="flex items-center space-x-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all px-4 py-2 rounded-lg font-medium shadow-md hover:shadow-indigo-500/25 active:scale-95"
              >
                {isConnecting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plug className="w-4 h-4" />}
                <span>Connect</span>
              </button>
            ) : (
              <button
                onClick={disconnect}
                className="flex items-center space-x-2 bg-rose-600 hover:bg-rose-500 transition-all px-4 py-2 rounded-lg font-medium shadow-md hover:shadow-rose-500/25 active:scale-95"
              >
                <Unplug className="w-4 h-4" />
                <span>Disconnect</span>
              </button>
            )}

            <MicButton
              isActive={isMicActive}
              disabled={!isConnected}
              onClick={toggleMic}
              analyserNode={analyserNode}
            />
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="bg-rose-950/50 border border-rose-900 text-rose-200 px-4 py-3 rounded-lg text-sm">
            <span className="font-bold">Error: </span> {error}
          </div>
        )}
        
        {/* Status Message */}
        {statusMessage && !error && (
          <div className="bg-sky-950/50 border border-sky-900 text-sky-200 px-4 py-3 rounded-lg text-sm transition-opacity">
            {statusMessage}
          </div>
        )}

        {/* Transcription Area */}
        <div className="flex flex-col space-y-3">
          <div className="flex justify-between items-center px-1">
            <h2 className="text-lg font-semibold text-slate-300">Transcription</h2>
            <button 
              onClick={clearTranscription}
              disabled={!transcription}
              className="text-xs font-medium text-slate-500 hover:text-slate-300 transition-colors disabled:opacity-50"
            >
              Clear
            </button>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 min-h-[300px] shadow-inner font-sans text-lg leading-relaxed text-slate-200 whitespace-pre-wrap overflow-y-auto">
            {transcription || (
              <span className="text-slate-600 italic select-none">
                {isConnected ? 'Listening for speech...' : 'Connect to server to start transcription.'}
              </span>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}

export default App;
