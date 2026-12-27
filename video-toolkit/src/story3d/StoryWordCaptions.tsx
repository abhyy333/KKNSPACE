import React, { useMemo } from 'react';
import { createTikTokStyleCaptions, type TikTokPage } from '@remotion/captions';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { WordCaption } from '../types';
import { STORY3D_FONTS, STORY3D_PALETTE, STORY3D_SHOTS } from './timeline';

export interface StoryWordCaptionsProps {
  captions: WordCaption[];
  hideAfterMs?: number;
}

// Shot cut boundaries in milliseconds so captions NEVER bleed across scene cuts
const SHOT_BOUNDARIES_MS = [
  Math.round((STORY3D_SHOTS.history.from / 30) * 1000),
  Math.round((STORY3D_SHOTS.culture.from / 30) * 1000),
  Math.round((STORY3D_SHOTS.nature.from / 30) * 1000),
  Math.round((STORY3D_SHOTS.team.from / 30) * 1000),
  Math.round((STORY3D_SHOTS.outro.from / 30) * 1000),
];

function shotBucketOf(ms: number): number {
  for (let i = 0; i < SHOT_BOUNDARIES_MS.length; i++) {
    if (ms < SHOT_BOUNDARIES_MS[i]) return i;
  }
  return SHOT_BOUNDARIES_MS.length;
}

/**
 * Whisper word-level captions rendered via `@remotion/captions` (`createTikTokStyleCaptions`).
 * - Q11 mobile readability compliant (58px bold text on 1080px short side)
 * - Strictly partitioned per shot beat & sentence boundary (zero cross-cut bleed, B2)
 * - Strictly deterministic (zero CSS transitions, zero backdrop-filter)
 * - Hides cleanly before S6 brand outro (`hideAfterMs: 39900`, per C1 outro rule)
 */
export const StoryWordCaptions: React.FC<StoryWordCaptionsProps> = ({
  captions,
  hideAfterMs = 39900,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTimeMs = (frame / fps) * 1000;

  const pages = useMemo<TikTokPage[]>(() => {
    if (!captions || captions.length === 0) return [];

    // Partition into sentence + shot-scoped chunks first so createTikTokStyleCaptions
    // never merges words across a shot cut or sentence terminator (. ! ?)
    const chunks: WordCaption[][] = [];
    let current: WordCaption[] = [];
    let prevBucket = -1;

    for (const c of captions) {
      if (c.startMs >= hideAfterMs) break;
      const bucket = shotBucketOf(c.startMs);
      if (current.length > 0 && bucket !== prevBucket) {
        chunks.push(current);
        current = [];
      }
      current.push(c);
      prevBucket = bucket;
      if (/[.!?]$/.test(c.text.trim())) {
        chunks.push(current);
        current = [];
      }
    }
    if (current.length > 0) chunks.push(current);

    const allPages: TikTokPage[] = [];
    for (const chunk of chunks) {
      // Ensure first token of each chunk has no leading space for clean centering
      const normalized = chunk.map((w, idx) => ({
        ...w,
        text: idx === 0 ? w.text.trimStart() : w.text.startsWith(' ') ? w.text : ` ${w.text}`,
      }));
      const res = createTikTokStyleCaptions({
        captions: normalized,
        combineTokensWithinMilliseconds: 1150,
      });
      // Clamp each page's duration strictly before the next shot boundary
      const bucket = shotBucketOf(chunk[0].startMs);
      const nextCutMs = SHOT_BOUNDARIES_MS[bucket] ?? hideAfterMs;
      for (const p of res.pages) {
        const clampedEnd = Math.min(p.startMs + p.durationMs, nextCutMs - 40, hideAfterMs);
        if (clampedEnd > p.startMs) {
          allPages.push({ ...p, durationMs: clampedEnd - p.startMs });
        }
      }
    }
    return allPages;
  }, [captions, hideAfterMs]);

  if (currentTimeMs >= hideAfterMs) return null;

  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs < p.startMs + p.durationMs
  );

  if (!activePage) return null;

  const pageIn = interpolate(
    currentTimeMs,
    [activePage.startMs, activePage.startMs + 110],
    [0, 1],
    {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.out(Easing.cubic),
    }
  );
  const tailFade = interpolate(
    currentTimeMs,
    [hideAfterMs - 180, hideAfterMs],
    [1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );
  const opacity = pageIn * tailFade;
  if (opacity <= 0.01) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 132,
        display: 'flex',
        justifyContent: 'center',
        paddingInline: 42,
        pointerEvents: 'none',
        zIndex: 40,
        opacity,
        transform: `translateY(${((1 - pageIn) * 14).toFixed(2)}px)`,
      }}
    >
      <div
        style={{
          background: 'rgba(20, 39, 29, 0.94)',
          borderRadius: 24,
          padding: '20px 34px',
          border: '2px solid rgba(199, 154, 75, 0.55)',
          boxShadow: '0 18px 42px rgba(14, 27, 20, 0.36)',
          maxWidth: 980,
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontFamily: STORY3D_FONTS.sans,
            fontSize: 58,
            fontWeight: 700,
            lineHeight: 1.24,
            letterSpacing: '-0.015em',
          }}
        >
          {activePage.tokens.map((token, idx) => {
            const isActive =
              currentTimeMs >= token.fromMs && currentTimeMs < token.toMs;
            return (
              <span
                key={`${token.text}-${idx}`}
                style={{
                  color: isActive ? STORY3D_PALETTE.forestDeep : STORY3D_PALETTE.paper,
                  backgroundColor: isActive ? STORY3D_PALETTE.goldLight : 'transparent',
                  padding: isActive ? '2px 10px' : '2px 3px',
                  borderRadius: 10,
                  display: 'inline',
                }}
              >
                {token.text}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
