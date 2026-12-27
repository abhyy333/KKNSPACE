import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

interface KineticTitleProps {
  eyebrow: string;
  headline: string;
  subline?: string;
  accentColor: string;
  inkColor: string;
  compact?: boolean;
}

export const KineticTitle: React.FC<KineticTitleProps> = ({
  eyebrow,
  headline,
  subline,
  accentColor,
  inkColor,
  compact = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const words = headline.split(/\s+/).filter(Boolean);
  const eyebrowProgress = spring({ frame, fps, config: { damping: 20, stiffness: 180 } });
  const subProgress = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 22, stiffness: 160 },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: compact ? 8 : 12 }}>
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          opacity: eyebrowProgress,
          transform: `translateY(${interpolate(eyebrowProgress, [0, 1], [10, 0])}px)`,
        }}
      >
        <span
          style={{
            width: 24,
            height: 2,
            backgroundColor: accentColor,
            borderRadius: 2,
          }}
        />
        <span
          style={{
            fontSize: compact ? 15 : 18,
            fontWeight: 700,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: accentColor,
          }}
        >
          {eyebrow}
        </span>
      </div>

      <h2
        style={{
          margin: 0,
          fontSize: compact ? 36 : 48,
          lineHeight: 1.12,
          fontWeight: 700,
          color: inkColor,
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: compact ? 10 : 12,
          rowGap: 4,
        }}
      >
        {words.map((word, idx) => {
          const p = spring({
            frame: Math.max(0, frame - idx * 2),
            fps,
            config: { damping: 20, stiffness: 200 },
          });
          return (
            <span
              key={`${word}-${idx}`}
              style={{
                display: 'inline-block',
                opacity: p,
                transform: `translateY(${interpolate(p, [0, 1], [18, 0])}px)`,
              }}
            >
              {word}
            </span>
          );
        })}
      </h2>

      {subline && (
        <p
          style={{
            margin: 0,
            fontSize: compact ? 18 : 22,
            lineHeight: 1.45,
            color: '#4B554E',
            maxWidth: compact ? '100%' : 780,
            opacity: subProgress,
            transform: `translateY(${interpolate(subProgress, [0, 1], [12, 0])}px)`,
          }}
        >
          {subline}
        </p>
      )}
    </div>
  );
};
