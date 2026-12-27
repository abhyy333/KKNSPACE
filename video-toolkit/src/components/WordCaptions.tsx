import React, { useMemo } from 'react';
import { createTikTokStyleCaptions } from '@remotion/captions';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { WordCaption } from '../types';

interface WordCaptionsProps {
  captions: WordCaption[];
  accentColor: string;
  isPortrait?: boolean;
}

export const WordCaptions: React.FC<WordCaptionsProps> = ({
  captions,
  accentColor,
  isPortrait = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTimeMs = (frame / fps) * 1000;

  const { pages } = useMemo(() => {
    if (!captions || captions.length === 0) return { pages: [] };
    return createTikTokStyleCaptions({
      captions,
      combineTokensWithinMilliseconds: 1800,
    });
  }, [captions]);

  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.startMs + p.durationMs
  );

  if (!activePage) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: isPortrait ? 130 : 48,
        display: 'flex',
        justifyContent: 'center',
        paddingInline: isPortrait ? 48 : 120,
        pointerEvents: 'none',
        zIndex: 30,
      }}
    >
      <div
        style={{
          backgroundColor: 'rgba(20, 30, 24, 0.88)',
          backdropFilter: 'blur(8px)',
          borderRadius: 16,
          padding: isPortrait ? '14px 24px' : '12px 26px',
          boxShadow: '0 12px 32px rgba(0, 0, 0, 0.24)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          maxWidth: isPortrait ? '92%' : 980,
          textAlign: 'center',
        }}
      >
        <span
          style={{
            fontSize: isPortrait ? 32 : 28,
            fontWeight: 600,
            lineHeight: 1.35,
            letterSpacing: '0.01em',
          }}
        >
          {activePage.tokens.map((token, idx) => {
            const isActive =
              currentTimeMs >= token.fromMs && currentTimeMs <= token.toMs;
            return (
              <span
                key={`${token.text}-${idx}`}
                style={{
                  color: isActive ? '#FFFFFF' : '#CBD5CE',
                  backgroundColor: isActive ? accentColor : 'transparent',
                  padding: isActive ? '2px 6px' : '2px 1px',
                  borderRadius: 6,
                  transition: 'background-color 80ms linear',
                }}
              >
                {token.text}
              </span>
            );
          })}
        </span>
      </div>
    </div>
  );
};
