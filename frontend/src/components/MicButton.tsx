import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface MicButtonProps {
  isActive: boolean;
  disabled: boolean;
  onClick: () => void;
  analyserNode: AnalyserNode | null;
}

const BAR_COUNT = 5;
const MIN_HEIGHT = 4;
const MAX_HEIGHT = 24;

export const MicButton: React.FC<MicButtonProps> = ({ isActive, disabled, onClick, analyserNode }) => {
  const [barHeights, setBarHeights] = useState<number[]>(Array(BAR_COUNT).fill(MIN_HEIGHT));
  const requestRef = useRef<number>(0);

  useEffect(() => {
    if (!isActive || !analyserNode) {
      setBarHeights(Array(BAR_COUNT).fill(MIN_HEIGHT));
      return;
    }

    const updateVolumeMeter = (_time: number) => {
      const bufferLength = analyserNode.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      analyserNode.getByteFrequencyData(dataArray);

      const step = Math.max(1, Math.floor((bufferLength * 0.5) / BAR_COUNT));
      const newHeights = [];

      for (let i = 0; i < BAR_COUNT; i++) {
        let sum = 0;
        const start = i * step;
        for (let j = 0; j < step; j++) {
          sum += dataArray[start + j] || 0;
        }
        const avg = sum / step;
        const calculatedHeight = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, (avg / 140.0) * MAX_HEIGHT));
        newHeights.push(calculatedHeight);
      }

      setBarHeights(newHeights);
      requestRef.current = requestAnimationFrame(updateVolumeMeter);
    };

    requestRef.current = requestAnimationFrame(updateVolumeMeter);

    return () => {
      if (requestRef.current) {
        cancelAnimationFrame(requestRef.current);
      }
    };
  }, [isActive, analyserNode]);

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        relative flex items-center justify-center gap-3 px-5 py-3 w-40 h-14 rounded-2xl border-none font-semibold text-white transition-all duration-300
        ${disabled ? 'opacity-50 cursor-not-allowed filter grayscale' : 'cursor-pointer hover:-translate-y-0.5 hover:scale-105 shadow-lg'}
        ${isActive 
          ? 'bg-gradient-to-br from-red-500 to-red-600 shadow-red-500/50 animate-pulse' 
          : 'bg-gradient-to-br from-indigo-500 to-purple-500 shadow-indigo-500/50'
        }
      `}
      style={{
        boxShadow: isActive 
          ? '0 6px 20px rgba(239, 68, 68, 0.5)' 
          : '0 6px 20px rgba(99, 102, 241, 0.4)'
      }}
    >
      {isActive ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
      
      <div className="flex items-center h-full gap-1">
        {barHeights.map((height, idx) => (
          <div
            key={idx}
            className={`w-1 rounded-full transition-all duration-75 ${isActive ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]' : 'bg-white/60'}`}
            style={{ height: `${height}px` }}
          />
        ))}
      </div>
    </button>
  );
};
