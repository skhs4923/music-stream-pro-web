import React, { useEffect, useRef } from 'react';
import { Sliders, Waves } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useCloudLibrary } from '../context/CloudLibraryContext';
import { EQ_PRESETS } from '../data/catalog';

const BAND_LABELS = ['60Hz', '230Hz', '910Hz', '3.6kHz', '14kHz'];

export const AudioVisualizer: React.FC<{ accentColor?: string; height?: number }> = ({
  accentColor = '#1DB954',
  height = 84,
}) => {
  const { analyserNode, isPlaying, activeEngine } = usePlayer();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const barCount = 36;
    const dataArray = analyserNode ? new Uint8Array(analyserNode.frequencyBinCount) : new Uint8Array(barCount);
    let phase = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (analyserNode && activeEngine === 'audius' && isPlaying) {
        analyserNode.getByteFrequencyData(dataArray);
      } else {
        phase += isPlaying ? 0.08 : 0.015;
      }

      const gap = 4;
      const barW = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let norm = 0.08;
        if (analyserNode && activeEngine === 'audius' && isPlaying) {
          const bin = Math.min(dataArray.length - 1, Math.floor((i / barCount) * dataArray.length));
          norm = Math.max(0.08, dataArray[bin] / 255);
        } else if (isPlaying) {
          const wave1 = Math.sin(phase + i * 0.35) * 0.32;
          const wave2 = Math.cos(phase * 1.4 - i * 0.22) * 0.24;
          const centerWeight = 1 - Math.abs(i - barCount / 2) / (barCount / 1.4);
          norm = Math.max(0.1, Math.min(0.95, (0.35 + wave1 + wave2) * Math.max(0.35, centerWeight)));
        }

        const barH = Math.max(4, norm * (h - 6));
        const x = i * (barW + gap);
        const y = h - barH;

        ctx.fillStyle = i % 3 === 0 ? accentColor : 'rgba(255,255,255,0.72)';
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, 3);
        ctx.fill();
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(draw);
      }
    };

    // Draw one frame immediately; only loop at 60fps while audio is actually playing
    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [analyserNode, isPlaying, activeEngine, accentColor]);

  return (
    <canvas
      ref={canvasRef}
      width={460}
      height={height}
      className="w-full rounded-lg bg-black/25 border border-white/5"
      style={{ height }}
      aria-label="Audio frequency visualizer"
    />
  );
};

export const EqualizerPanel: React.FC = () => {
  const { settings } = useCloudLibrary();
  const { activeEngine, applyEqGains, switchPlaybackEngine } = usePlayer();

  const handleSliderChange = (bandIdx: number, val: number) => {
    const next = [...settings.equalizerGains];
    next[bandIdx] = val;
    applyEqGains(next, 'Custom');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#1DB954]" />
          <h4 className="text-sm font-semibold text-white">Playback Engine & Equalizer</h4>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-black/40 border border-white/10">
          <button
            onClick={() => switchPlaybackEngine('youtube')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeEngine === 'youtube' ? 'bg-[#1DB954] text-black' : 'text-[#B3B3B3] hover:text-white'
            }`}
          >
            YouTube IFrame
          </button>
          <button
            onClick={() => switchPlaybackEngine('audius')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeEngine === 'audius' ? 'bg-[#1DB954] text-black' : 'text-[#B3B3B3] hover:text-white'
            }`}
          >
            Audius Web Audio
          </button>
        </div>
      </div>

      <AudioVisualizer height={92} />

      <div className="flex flex-wrap gap-1.5">
        {Object.entries(EQ_PRESETS).map(([presetName, gains]) => (
          <button
            key={presetName}
            onClick={() => applyEqGains(gains, presetName)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              settings.eqPreset === presetName
                ? 'bg-white text-black'
                : 'bg-white/10 text-[#B3B3B3] hover:bg-white/15 hover:text-white'
            }`}
          >
            {presetName}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-5 gap-3 pt-2">
        {BAND_LABELS.map((label, idx) => {
          const val = settings.equalizerGains[idx] ?? 0;
          return (
            <div key={label} className="flex flex-col items-center gap-2 bg-black/25 rounded-lg py-3 px-2 border border-white/5">
              <span className="text-[11px] font-mono tabular-nums text-[#1DB954]">
                {val > 0 ? `+${val}` : val}dB
              </span>
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={val}
                onChange={(e) => handleSliderChange(idx, Number(e.target.value))}
                className="w-full accent-[#1DB954] cursor-pointer"
                aria-label={`${label} equalizer band`}
              />
              <span className="text-[11px] text-[#B3B3B3] font-mono">{label}</span>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 text-xs text-[#B3B3B3]">
        <Waves className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
        <span>
          {activeEngine === 'audius'
            ? 'Direct Web Audio API 5-band BiquadFilter EQ & live FFT Analyser active.'
            : 'Switch to Audius Web Audio for direct 5-band BiquadFilter EQ and live FFT spectrum.'}
        </span>
      </div>
    </div>
  );
};
