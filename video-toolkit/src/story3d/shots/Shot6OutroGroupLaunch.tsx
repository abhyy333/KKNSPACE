import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { STORY3D_FONTS, STORY3D_PALETTE } from '../timeline';

export const SHOT6_DEFAULTS = {
  brandName: 'KKN SPACE',
  tagline: 'CERITA PENGABDIAN · PRINGGASELA SELATAN',
  ctaUrl: 'kknspace.vercel.app',
  squadImage: 'story-3d/char-team-squad.jpg',
  duration: 249,
};

export type Shot6Props = Partial<typeof SHOT6_DEFAULTS>;

const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1); // Real overshoot y1>1 per outro-group-photo-launch.md
const CRANE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const STAMP_EASE = Easing.bezier(0.2, 0.75, 0.3, 1);

// 5 representative cards — 1 from EVERY shot S1-S5 (Q8 complete story recap, zero duplicates!)
const FLY_CARDS = [
  {
    key: 's1-host',
    src: 'story-3d/char-host-welcome.jpg',
    w: 270,
    h: 270,
    cx: 205,
    cy: 310,
    rot: -5,
    dx: -420,
    dy: -160,
    cue: 6,
  },
  {
    key: 's3-tenun',
    src: 'story-3d/photo-tenun.jpg',
    w: 290,
    h: 230,
    cx: 865,
    cy: 300,
    rot: 4.5,
    dx: 420,
    dy: -150,
    cue: 12,
  },
  {
    key: 's2-history',
    src: 'story-3d/char-host-story.jpg',
    w: 260,
    h: 260,
    cx: 195,
    cy: 1620,
    rot: 3.5,
    dx: -400,
    dy: 220,
    cue: 18,
  },
  {
    key: 's4-goa',
    src: 'story-3d/photo-goa-kopong.jpg',
    w: 290,
    h: 210,
    cx: 865,
    cy: 1625,
    rot: -4,
    dx: 400,
    dy: 220,
    cue: 24,
  },
  {
    key: 's5-org',
    src: 'story-3d/struktur-tim.png',
    w: 310,
    h: 210,
    cx: 540,
    cy: 230,
    rot: 1.5,
    dx: 0,
    dy: -340,
    cue: 30,
  },
];

// 20 deterministic gold dust motes + 6 bokeh (zero Math.random, index-derived)
const DUST = Array.from({ length: 20 }, (_, i) => ({
  x: (i * 293 + 91) % 1080,
  y0: (i * 467 + 211) % 1920,
  rise: 0.55 + (i % 5) * 0.16,
  swayAmp: 10 + (i % 4) * 5,
  swayFreq: 0.024 + (i % 3) * 0.009,
  phase: (i * 0.83) % (Math.PI * 2),
  size: 3.2 + (i % 3) * 1.4,
  opacity: 0.42 + ((i * 7) % 5) * 0.09,
}));

const BOKEH = Array.from({ length: 6 }, (_, i) => ({
  x: (i * 431 + 140) % 1080,
  y0: (i * 521 + 420) % 1920,
  rise: 0.85 + (i % 3) * 0.25,
  size: 20 + (i % 3) * 10,
  opacity: 0.14 + (i % 2) * 0.08,
}));

/**
 * Shot 6 — `outro-group-photo-launch` adapted for 3D KKN Squad Finale & CTA
 * Retains exact demo launch mechanics:
 * - 5 representative S1-S5 cards flying from 4 sides (`bezier(0.34,1.4,0.44,1)`, 1.5% landing press)
 * - Cards recede (`-12%` opacity / `-8%` saturation) when brand wordmark stamps
 * - 3D Crane camera (`perspective(1400px) rotateX(4° -> 0°) scale(1.06 -> 1)`) + zero-vel smooth push-in
 * - Opening light sweep, stage light, 20 gold dust + 6 bokeh
 * - Letterpress `KKN SPACE` + rule + 190px extension lines + `kknspace.vercel.app` (38px Q11) + >=2s clean hold!
 */
export const Shot6OutroGroupLaunch: React.FC<Shot6Props> = (rawProps) => {
  const props = { ...SHOT6_DEFAULTS, ...rawProps };
  const frame = useCurrentFrame();
  const dur = Math.max(180, props.duration);
  const letters = props.brandName.split('');

  // Crane-in 0..44f -> smooth slow push-in
  const craneT = interpolate(frame, [0, 44], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: CRANE_EASE,
  });
  const pushT = interpolate(frame, [40, dur], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.sin),
  });
  const camScale = 1.06 - 0.06 * craneT + 0.032 * pushT;
  const camTilt = 4 * (1 - craneT);

  // Squad hero portrait appears right after cards establish the frame
  const squadT = interpolate(frame, [26, 48], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: FLY_EASE,
  });

  // Wordmark stamps right as captions clear (~frame 98 = 43.2s) -> locked by frame 132 -> >=3.5s clean hold!
  const STAMP_START = 96;
  const recede = interpolate(frame, [STAMP_START, STAMP_START + 12], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const logoT = interpolate(frame, [STAMP_START - 4, STAMP_START + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: STAMP_EASE,
  });
  const rule = interpolate(frame, [STAMP_START + 20, STAMP_START + 34], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: CRANE_EASE,
  });
  const ruleExt = interpolate(frame, [STAMP_START + 20, STAMP_START + 28], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: CRANE_EASE,
  });
  const ruleExtFade = interpolate(frame, [STAMP_START + 28, STAMP_START + 36], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ctaIn = interpolate(frame, [STAMP_START + 26, STAMP_START + 40], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  const wordSpacing = interpolate(frame, [STAMP_START + 24, STAMP_START + 30], [-0.01, 0.04], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: CRANE_EASE,
  });

  // Opening light sweep (2..16f)
  const sweepX = interpolate(frame, [2, 16], [-500, 1500], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.4, 0, 0.6, 1),
  });
  const sweepOp = interpolate(frame, [2, 6, 12, 16], [0, 0.16, 0.16, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Stage spotlight behind wordmark
  const stageLight = interpolate(
    frame,
    [STAMP_START, STAMP_START + 10, STAMP_START + 24],
    [0, 0.55, 0.3],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 44%, #213D2E 0%, ${STORY3D_PALETTE.forestDeep} 58%, ${STORY3D_PALETTE.forestDarker} 100%)`,
        overflow: 'hidden',
      }}
    >
      {/* Crane-in group photo layer */}
      <AbsoluteFill
        style={{
          transform: `perspective(1400px) rotateX(${camTilt.toFixed(3)}deg) scale(${camScale.toFixed(4)})`,
          transformOrigin: '50% 46%',
        }}
      >
        {/* 5 Representative cards flying in from 4 sides */}
        {FLY_CARDS.map((el) => {
          if (frame < el.cue) return null;
          const t = interpolate(frame, [el.cue, el.cue + 14], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
            easing: FLY_EASE,
          });
          const op = interpolate(frame, [el.cue, el.cue + 4], [0, 1], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          const x = el.dx * (1 - t);
          const y = el.dy * (1 - t);
          const rot = el.rot * (2 - t);
          const sc = 1.12 - 0.12 * t;
          const land = interpolate(frame, [el.cue + 10, el.cue + 13, el.cue + 18], [0, 1, 0], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });

          return (
            <div
              key={el.key}
              style={{
                position: 'absolute',
                left: el.cx - el.w / 2,
                top: el.cy - el.h / 2,
                width: el.w,
                height: el.h,
                borderRadius: 22,
                overflow: 'hidden',
                border: '3px solid rgba(232, 204, 140, 0.55)',
                boxShadow: '0 20px 44px rgba(0, 0, 0, 0.42)',
                opacity: op * (1 - 0.24 * recede),
                filter: `saturate(${(1 - 0.12 * recede).toFixed(3)})`,
                transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${rot.toFixed(2)}deg) scale(${(sc * (1 - 0.015 * land)).toFixed(4)})`,
              }}
            >
              <Img
                src={staticFile(el.src)}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          );
        })}

        {/* Centerpiece 3D KKN Squad Group Portrait */}
        <div
          style={{
            position: 'absolute',
            left: 90,
            right: 90,
            top: 472,
            height: 620,
            borderRadius: 42,
            overflow: 'hidden',
            border: `4px solid ${STORY3D_PALETTE.goldLight}`,
            boxShadow: '0 32px 72px rgba(0, 0, 0, 0.52)',
            opacity: Math.min(1, squadT * 1.4),
            transform: `translateY(${((1 - squadT) * 64).toFixed(2)}px) scale(${(0.92 + 0.08 * squadT).toFixed(4)})`,
            background: STORY3D_PALETTE.forestDeep,
          }}
        >
          <Img
            src={staticFile(props.squadImage)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 150,
              background:
                'linear-gradient(180deg, rgba(14,27,20,0) 0%, rgba(14,27,20,0.88) 100%)',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              paddingBottom: 24,
            }}
          >
            <span
              style={{
                fontFamily: STORY3D_FONTS.sans,
                fontSize: 32,
                fontWeight: 700,
                color: STORY3D_PALETTE.goldLight,
                letterSpacing: '0.06em',
              }}
            >
              KKN UNIVERSITAS MATARAM · 2026–2027
            </span>
          </div>
        </div>
      </AbsoluteFill>

      {/* 20 deterministic gold dust motes + 6 bokeh */}
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        {DUST.map((d, i) => {
          const y = (((d.y0 - frame * d.rise) % 1920) + 1920) % 1920;
          const x = d.x + Math.sin(frame * d.swayFreq + d.phase) * d.swayAmp;
          const twinkle = 0.7 + 0.3 * Math.sin(frame * 0.21 + d.phase * 3);
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width: d.size,
                height: d.size,
                borderRadius: '50%',
                background: STORY3D_PALETTE.goldLight,
                opacity: d.opacity * twinkle,
                boxShadow: `0 0 ${d.size * 3}px ${d.size * 0.7}px rgba(232,204,140,0.55)`,
              }}
            />
          );
        })}
        {BOKEH.map((b, i) => {
          const y = (((b.y0 - frame * b.rise) % 2020) + 2020) % 2020 - 50;
          return (
            <div
              key={`b${i}`}
              style={{
                position: 'absolute',
                left: b.x,
                top: y,
                width: b.size,
                height: b.size,
                borderRadius: '50%',
                background:
                  'radial-gradient(circle, rgba(232,204,140,0.85) 0%, rgba(232,204,140,0.28) 55%, rgba(232,204,140,0) 72%)',
                opacity: b.opacity,
                filter: 'blur(2px)',
              }}
            />
          );
        })}
      </AbsoluteFill>

      {/* Opening light sweep */}
      {sweepOp > 0 && (
        <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'overlay' }}>
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: sweepX - 240,
              width: 480,
              background:
                'linear-gradient(90deg, rgba(255,244,224,0), rgba(255,244,224,1) 50%, rgba(255,244,224,0))',
              opacity: sweepOp,
            }}
          />
        </AbsoluteFill>
      )}

      {/* Stage light behind wordmark */}
      {stageLight > 0 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            background:
              'radial-gradient(640px 300px at 540px 1280px, rgba(232,204,140,0.42), rgba(232,204,140,0.12) 55%, rgba(232,204,140,0) 78%)',
            opacity: stageLight,
          }}
        />
      )}

      {/* Brand Wordmark Lockup (Clean, unobstructed sign-off hold >= 2s!) */}
      <div
        style={{
          position: 'absolute',
          top: 1138,
          left: 60,
          right: 60,
          textAlign: 'center',
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 24,
          }}
        >
          <Img
            src={staticFile('story-3d/logo-kkn.png')}
            style={{
              width: 108,
              height: 108,
              borderRadius: '50%',
              opacity: logoT,
              transform: `translateY(${((1 - logoT) * 26).toFixed(2)}px) scale(${(1.3 - 0.3 * logoT).toFixed(4)})`,
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
            }}
          />
          <div
            style={{
              fontFamily: STORY3D_FONTS.serif,
              fontSize: 96,
              fontWeight: 700,
              color: STORY3D_PALETTE.paper,
              letterSpacing: `${wordSpacing.toFixed(3)}em`,
              textShadow: '0 10px 32px rgba(0, 0, 0, 0.42)',
              display: 'flex',
            }}
          >
            {letters.map((ch, i) => {
              const delay = Math.round(STAMP_START + i * 1.8);
              const lt = interpolate(frame, [delay, delay + 8], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
                easing: STAMP_EASE,
              });
              return (
                <span
                  key={i}
                  style={{
                    display: 'inline-block',
                    whiteSpace: 'pre',
                    opacity: lt,
                    transform: `translateY(${((1 - lt) * 24).toFixed(2)}px) scale(${(1.3 - 0.3 * lt).toFixed(4)})`,
                    filter: lt < 0.995 ? `blur(${((1 - lt) * 6).toFixed(2)}px)` : undefined,
                  }}
                >
                  {ch}
                </span>
              );
            })}
          </div>
        </div>

        {/* Gold rule + 190px extension lines */}
        <div style={{ position: 'relative', height: 6, width: 300, margin: '26px auto 0' }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 3,
              background: STORY3D_PALETTE.goldLight,
              transform: `scaleX(${rule.toFixed(4)})`,
            }}
          />
          {ruleExt > 0 && ruleExtFade > 0 && (
            <>
              <div
                style={{
                  position: 'absolute',
                  top: 2,
                  height: 2,
                  right: '100%',
                  width: 190 * ruleExt,
                  background: STORY3D_PALETTE.goldLight,
                  opacity: ruleExtFade,
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 2,
                  height: 2,
                  left: '100%',
                  width: 190 * ruleExt,
                  background: STORY3D_PALETTE.goldLight,
                  opacity: ruleExtFade,
                }}
              />
            </>
          )}
        </div>

        {/* Tagline & Q11 Crisp CTA URL (>= 38px) */}
        <div
          style={{
            marginTop: 22,
            opacity: ctaIn,
            transform: `translateY(${((1 - ctaIn) * 10).toFixed(2)}px)`,
          }}
        >
          <div
            style={{
              fontFamily: STORY3D_FONTS.mono,
              fontSize: 32,
              fontWeight: 700,
              letterSpacing: '0.08em',
              color: 'rgba(244, 239, 230, 0.88)',
            }}
          >
            {props.tagline}
          </div>
          <div
            style={{
              marginTop: 18,
              display: 'inline-block',
              padding: '14px 40px',
              borderRadius: 999,
              background: STORY3D_PALETTE.gold,
              color: STORY3D_PALETTE.forestDeep,
              fontFamily: STORY3D_FONTS.sans,
              fontSize: 40,
              fontWeight: 800,
              letterSpacing: '0.03em',
              boxShadow: '0 14px 36px rgba(0, 0, 0, 0.36)',
            }}
          >
            {props.ctaUrl}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
