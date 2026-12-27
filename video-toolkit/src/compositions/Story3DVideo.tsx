import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { Audio } from '@remotion/media';
import type { Story3DProps } from '../types';
import {
  STORY3D_PALETTE,
  STORY3D_SFX,
  STORY3D_SHOTS,
  STORY3D_TOTAL,
} from '../story3d/timeline';
import { StoryWordCaptions } from '../story3d/StoryWordCaptions';
import { Shot1HookRipple } from '../story3d/shots/Shot1HookRipple';
import { Shot2HistoryTimeline } from '../story3d/shots/Shot2HistoryTimeline';
import { Shot3CultureStack } from '../story3d/shots/Shot3CultureStack';
import { Shot4NatureMultiplane } from '../story3d/shots/Shot4NatureMultiplane';
import { Shot5TeamBracket } from '../story3d/shots/Shot5TeamBracket';
import { Shot6OutroGroupLaunch } from '../story3d/shots/Shot6OutroGroupLaunch';

const BGMTrack: React.FC<{
  src: string;
  baseVolume: number;
  totalFrames: number;
  beats: { startMs: number; spokenEndMs: number }[];
}> = ({ src, baseVolume, totalFrames, beats }) => {
  return (
    <Audio
      src={staticFile(src)}
      loop
      volume={(f) => {
        const ms = (f / 30) * 1000;
        const fadeIn = interpolate(f, [0, 24], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        const fadeOut = interpolate(f, [totalFrames - 36, totalFrames], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        // Dynamic VO ducking: duck softly to 0.72x during active speech, lift gently in pauses & outro hold
        const isSpeaking = beats.some(
          (b) => ms >= b.startMs + 60 && ms <= b.spokenEndMs - 40
        );
        const duckFactor = isSpeaking ? 0.72 : 1.08;
        const tailLift = interpolate(f, [1365, 1400], [1, 1.38], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return baseVolume * duckFactor * fadeIn * fadeOut * tailLift;
      }}
    />
  );
};

const SoftPaperCut: React.FC = () => {
  const frame = useCurrentFrame();
  const op = interpolate(frame, [0, 4, 10], [0, 0.34, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill
      style={{
        background: STORY3D_PALETTE.paperLight,
        opacity: op,
        pointerEvents: 'none',
        zIndex: 35,
      }}
    />
  );
};

export const Story3DVideo: React.FC<Story3DProps> = ({
  brandName,
  ctaUrl,
  voiceoverAudio,
  bgmAudio,
  bgm,
  bgmVolume,
  beats,
  captions,
}) => {
  const { durationInFrames } = useVideoConfig();
  const totalFrames = Math.max(STORY3D_TOTAL, durationInFrames);

  const cutFrames = [
    STORY3D_SHOTS.history.from - 4,
    STORY3D_SHOTS.culture.from - 4,
    STORY3D_SHOTS.nature.from - 4,
    STORY3D_SHOTS.team.from - 4,
    STORY3D_SHOTS.outro.from - 4,
  ];

  return (
    <AbsoluteFill style={{ backgroundColor: STORY3D_PALETTE.paper }}>
      {/* Visual Shots derived strictly from STORY3D_SHOTS */}
      <Sequence
        name={STORY3D_SHOTS.hook.label}
        from={STORY3D_SHOTS.hook.from}
        durationInFrames={STORY3D_SHOTS.hook.duration}
      >
        <Shot1HookRipple duration={STORY3D_SHOTS.hook.duration} />
      </Sequence>

      <Sequence
        name={STORY3D_SHOTS.history.label}
        from={STORY3D_SHOTS.history.from}
        durationInFrames={STORY3D_SHOTS.history.duration}
      >
        <Shot2HistoryTimeline duration={STORY3D_SHOTS.history.duration} />
      </Sequence>

      <Sequence
        name={STORY3D_SHOTS.culture.label}
        from={STORY3D_SHOTS.culture.from}
        durationInFrames={STORY3D_SHOTS.culture.duration}
      >
        <Shot3CultureStack duration={STORY3D_SHOTS.culture.duration} />
      </Sequence>

      <Sequence
        name={STORY3D_SHOTS.nature.label}
        from={STORY3D_SHOTS.nature.from}
        durationInFrames={STORY3D_SHOTS.nature.duration}
      >
        <Shot4NatureMultiplane duration={STORY3D_SHOTS.nature.duration} />
      </Sequence>

      <Sequence
        name={STORY3D_SHOTS.team.label}
        from={STORY3D_SHOTS.team.from}
        durationInFrames={STORY3D_SHOTS.team.duration}
      >
        <Shot5TeamBracket duration={STORY3D_SHOTS.team.duration} />
      </Sequence>

      <Sequence
        name={STORY3D_SHOTS.outro.label}
        from={STORY3D_SHOTS.outro.from}
        durationInFrames={totalFrames - STORY3D_SHOTS.outro.from}
      >
        <Shot6OutroGroupLaunch
          brandName={brandName}
          ctaUrl={ctaUrl}
          duration={totalFrames - STORY3D_SHOTS.outro.from}
        />
      </Sequence>

      {/* Subtle warm editorial flash cuts on shot seams */}
      {cutFrames.map((cf, i) => (
        <Sequence key={`cut-${i}`} from={cf} durationInFrames={10}>
          <SoftPaperCut />
        </Sequence>
      ))}

      {/* Whisper Word-Level Captions (Q11 58px, shot-bounded, hides cleanly before S6 outro per C1) */}
      <StoryWordCaptions captions={captions} hideAfterMs={39900} />

      {/* Primary Indonesian Voiceover (ArboTTS) */}
      {voiceoverAudio ? (
        <Audio src={staticFile(voiceoverAudio)} volume={1} />
      ) : null}

      {/* Background Music dynamically ducked under VO, controlled by `bgm` inputProp */}
      {bgm && bgmAudio ? (
        <BGMTrack
          src={bgmAudio}
          baseVolume={bgmVolume}
          totalFrames={totalFrames}
          beats={beats}
        />
      ) : null}

      {/* Central Declarative Freesound CC0 SFX Table (peak-lag & AAC priming offset compensated) */}
      {STORY3D_SFX.map((cue) => (
        <Sequence
          key={cue.id}
          name={cue.note}
          from={cue.from}
          durationInFrames={cue.durationInFrames}
        >
          <Audio src={staticFile(cue.src)} volume={cue.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
