import { useEffect, useRef } from 'react';

interface VolumeMeterProps {
  analyserNode: AnalyserNode | null;
  isActive: boolean;
}

export const VolumeMeter: React.FC<VolumeMeterProps> = ({ analyserNode, isActive }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let animationId: number;

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height } = canvas;

      if (!isActive || !analyserNode) {
        ctx.clearRect(0, 0, width, height);
        // Draw baseline
        ctx.fillStyle = '#334155'; // slate-700
        ctx.fillRect(0, height / 2 - 1, width, 2);
        return;
      }

      const bufferLength = analyserNode.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      analyserNode.getByteTimeDomainData(dataArray);

      ctx.fillStyle = '#0f172a'; // slate-900 (match background)
      ctx.fillRect(0, 0, width, height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#38bdf8'; // sky-400
      ctx.beginPath();

      const sliceWidth = (width * 1.0) / bufferLength;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * height) / 2;

        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }

        x += sliceWidth;
      }

      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();

      animationId = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      if (animationId) cancelAnimationFrame(animationId);
    };
  }, [isActive, analyserNode]);

  return (
    <div className="w-full flex justify-center my-4">
      <canvas
        ref={canvasRef}
        width={400}
        height={60}
        className="rounded-lg shadow-inner bg-slate-900/50"
      />
    </div>
  );
};
