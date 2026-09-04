import asyncio
import json
import logging
import os
from pathlib import Path

# Enable offline mode for Hugging Face Hub to prevent external network calls/downloads
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import uvicorn

# Pipecat Imports
from pipecat.audio.vad.silero import SileroVADAnalyzer
from pipecat.audio.vad.vad_analyzer import VADParams
from pipecat.frames.frames import (
    Frame,
    InputAudioRawFrame,
    InterimTranscriptionFrame,
    OutputAudioRawFrame,
    TranscriptionFrame,
    VADUserStartedSpeakingFrame,
    VADUserStoppedSpeakingFrame,
)
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.runner import PipelineRunner
from pipecat.pipeline.task import PipelineParams, PipelineTask
from pipecat.processors.audio.vad_processor import VADProcessor
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.serializers.base_serializer import FrameSerializer
from pipecat.services.whisper.stt import WhisperSTTService
from pipecat.transcriptions.language import Language
from pipecat.transports.websocket.fastapi import (
    FastAPIWebsocketParams,
    FastAPIWebsocketTransport,
)

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("pipecat-whisper-server")

app = FastAPI(title="Pipecat + Faster-Whisper WebUI STT")

# Directory setup
BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

# Mount static files conditionally if static directory exists
if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class RawAudioFrameSerializer(FrameSerializer):
    """Serializer that converts raw binary PCM audio messages from WebSocket into InputAudioRawFrame."""

    def __init__(self, sample_rate: int = 16000, num_channels: int = 1):
        super().__init__()
        self._sample_rate = sample_rate
        self._num_channels = num_channels
        self._bytes_count = 0

    async def serialize(self, frame: Frame) -> str | bytes | None:
        if isinstance(frame, OutputAudioRawFrame):
            return frame.audio
        return None

    async def deserialize(self, data: str | bytes) -> Frame | None:
        if isinstance(data, bytes):
            self._bytes_count += len(data)
            # Log audio reception every ~64KB
            if self._bytes_count >= 65536:
                logger.info(f"🔊 [Audio Received] Server received binary PCM audio stream ({self._bytes_count} bytes)")
                self._bytes_count = 0

            return InputAudioRawFrame(
                audio=data,
                sample_rate=self._sample_rate,
                num_channels=self._num_channels,
            )
        return None


class TranscriptionForwarder(FrameProcessor):
    """Pipecat FrameProcessor that logs VAD & STT events and forwards transcription frames to the WebSocket client."""

    def __init__(self, ws: WebSocket):
        super().__init__()
        self._ws = ws

    async def process_frame(self, frame: Frame, direction: FrameDirection):
        await super().process_frame(frame, direction)

        if isinstance(frame, VADUserStartedSpeakingFrame):
            logger.info("🎤 [VAD] 発話開始を検知しました (User started speaking)")

        elif isinstance(frame, VADUserStoppedSpeakingFrame):
            logger.info("🤫 [VAD] 発話終了・無音を検知しました (User stopped speaking - triggering Whisper STT)")

        elif isinstance(frame, TranscriptionFrame):
            logger.info(f"✨ [STT Result] 確定文字起こし: '{frame.text}'")
            payload = {"type": "transcription", "text": frame.text, "is_final": True}
            try:
                await self._ws.send_text(json.dumps(payload, ensure_ascii=False))
            except Exception as e:
                logger.error(f"Error sending final transcription: {e}")

        elif isinstance(frame, InterimTranscriptionFrame):
            logger.info(f"💬 [STT Interim] 途中経過: '{frame.text}'")
            payload = {"type": "transcription", "text": frame.text, "is_final": False}
            try:
                await self._ws.send_text(json.dumps(payload, ensure_ascii=False))
            except Exception as e:
                logger.error(f"Error sending interim transcription: {e}")

        await self.push_frame(frame, direction)


@app.get("/health")
async def health_check():
    return {"status": "ok", "service": "pipecat-backend"}


@app.get("/")
async def get_index():
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return FileResponse(index_file)
    return {"status": "ok", "service": "pipecat-backend", "message": "Pipecat Whisper backend is running"}


@app.get("/minimal")
async def get_minimal():
    minimal_file = STATIC_DIR / "minimal.html"
    if minimal_file.exists():
        return FileResponse(minimal_file)
    return {"status": "ok", "service": "pipecat-backend", "message": "Pipecat Whisper backend is running"}





@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    logger.info("Client connected via WebSocket")

    try:
        # Initialize Pipecat Transport with RawAudioFrameSerializer
        transport = FastAPIWebsocketTransport(
            websocket=websocket,
            params=FastAPIWebsocketParams(
                audio_in_enabled=True,
                audio_in_sample_rate=16000,
                audio_in_channels=1,
                audio_out_enabled=False,
                add_wav_header=False,
                serializer=RawAudioFrameSerializer(sample_rate=16000, num_channels=1),
            ),
        )

        # Initialize VAD Processor to emit VADUserStartedSpeakingFrame & VADUserStoppedSpeakingFrame
        vad = VADProcessor(
            vad_analyzer=SileroVADAnalyzer(
                params=VADParams(
                    confidence=0.5,
                    start_secs=0.2,
                    stop_secs=0.5,
                    min_volume=0.05,
                )
            )
        )

        # Initialize STT (faster-whisper model set via WHISPER_MODEL, default: "turbo")
        whisper_model = os.getenv("WHISPER_MODEL", "turbo")
        whisper_device = os.getenv("WHISPER_DEVICE", "cuda")
        whisper_compute_type = os.getenv(
            "WHISPER_COMPUTE_TYPE",
            "float16" if whisper_device == "cuda" else "int8",
        )

        logger.info(
            f"⚡ Initializing Faster-Whisper STT (model: '{whisper_model}', device: '{whisper_device}', compute_type: '{whisper_compute_type}')"
        )

        stt = WhisperSTTService(
            settings=WhisperSTTService.Settings(
                model=whisper_model,
                language=Language.JA,
            ),
            device=whisper_device,
            compute_type=whisper_compute_type,
        )

        forwarder = TranscriptionForwarder(websocket)

        # Construct Pipeline: Audio In -> VADProcessor -> WhisperSTTService -> Forwarder -> Audio Out
        pipeline = Pipeline([
            transport.input(),
            vad,
            stt,
            forwarder,
            transport.output(),
        ])

        task = PipelineTask(
            pipeline,
            params=PipelineParams(allow_interruptions=True)
        )

        runner = PipelineRunner()
        await runner.run(task)

    except WebSocketDisconnect:
        logger.info("Client disconnected normally")
    except Exception as e:
        logger.error(f"Error during WebSocket pipeline execution: {e}", exc_info=True)


if __name__ == "__main__":
    # Security requirement: Default to 127.0.0.1 (localhost) for local execution,
    # allow environment variable (e.g. HOST=0.0.0.0) for Docker container environments.
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "7860"))
    uvicorn.run(
        app,
        host=host,
        port=port,
        reload=False
    )
