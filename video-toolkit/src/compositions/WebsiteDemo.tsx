import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { linearTiming, TransitionSeries } from '@remotion/transitions';
import { slide } from '@remotion/transitions/slide';
import { fade } from '@remotion/transitions/fade';
import type { DemoProps, DemoScene } from '../types';
import { KineticTitle } from '../components/KineticTitle';
import { DeviceFrame } from '../components/DeviceFrame';
import { WordCaptions } from '../components/WordCaptions';
import { AudioBed } from '../components/AudioBed';

const SceneLayer: React.FC<{
  scene: DemoScene;
  brandName: string;
  accentColor: string;
  surfaceColor: string;
  inkColor: string;
  isPortrait: boolean;
  isSquare: boolean;
}> = ({
  scene,
  brandName,
  accentColor,
  surfaceColor,
  inkColor,
  isPortrait,
  isSquare,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardEnter = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 22, stiffness: 170 },
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: surfaceColor,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        padding: isPortrait ? '64px 48px 220px' : isSquare ? '48px 48px 140px' : '48px 72px 110px',
        display: 'flex',
        flexDirection: 'column',
        gap: isPortrait ? 28 : 22,
      }}
    >
      {/* Subtle architectural grid backdrop */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'radial-gradient(rgba(35, 56, 43, 0.08) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          pointerEvents: 'none',
        }}
      />

      {/* Top Header Strip */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 24,
        }}
      >
        <div style={{ flex: 1 }}>
          <KineticTitle
            eyebrow={scene.eyebrow}
            headline={scene.headline}
            subline={scene.subline}
            accentColor={accentColor}
            inkColor={inkColor}
            compact={isPortrait || isSquare}
          />
        </div>
        {!isPortrait && (
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: '#FFFFFF',
              backgroundColor: accentColor,
              padding: '8px 16px',
              borderRadius: 999,
              flexShrink: 0,
            }}
          >
            {brandName}
          </div>
        )}
      </div>

      {/* Real Captured UI Stage */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: cardEnter,
          transform: `translateY(${interpolate(cardEnter, [0, 1], [24, 0])}px) scale(${interpolate(cardEnter, [0, 1], [0.97, 1])})`,
        }}
      >
        <DeviceFrame
          screenshot={scene.screenshot}
          camera={scene.camera}
          durationInFrames={scene.durationInFrames}
          accentColor={accentColor}
          aspectRatio={isPortrait || isSquare ? '16 / 10' : undefined}
        />
      </div>
    </AbsoluteFill>
  );
};

export const WebsiteDemo: React.FC<DemoProps> = (props) => {
  const { width, height } = useVideoConfig();
  const isPortrait = height > width;
  const isSquare = width === height;

  return (
    <AbsoluteFill style={{ backgroundColor: props.surfaceColor }}>
      <AudioBed
        voiceoverAudio={props.voiceoverAudio}
        bgmAudio={props.bgmAudio}
        sfxAudio={props.sfxAudio}
        bgmVolume={props.bgmVolume}
        scenes={props.scenes}
      />

      <TransitionSeries>
        {props.scenes.map((scene, index) => (
          <React.Fragment key={scene.id}>
            <TransitionSeries.Sequence durationInFrames={scene.durationInFrames}>
              <SceneLayer
                scene={scene}
                brandName={props.brandName}
                accentColor={props.accentColor}
                surfaceColor={props.surfaceColor}
                inkColor={props.inkColor}
                isPortrait={isPortrait}
                isSquare={isSquare}
              />
            </TransitionSeries.Sequence>
            {index < props.scenes.length - 1 && (
              <TransitionSeries.Transition
                presentation={
                  index % 2 === 0 ? fade() : slide({ direction: 'from-right' })
                }
                timing={linearTiming({ durationInFrames: 12 })}
              />
            )}
          </React.Fragment>
        ))}
      </TransitionSeries>

      <WordCaptions
        captions={props.captions}
        accentColor={props.accentColor}
        isPortrait={isPortrait}
      />
    </AbsoluteFill>
  );
};
