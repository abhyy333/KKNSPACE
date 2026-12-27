import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { STORY3D_FONTS, STORY3D_PALETTE } from '../timeline';

export const SHOT1_DEFAULTS = {
  eyebrow: 'KKN UNRAM · PRINGGASELA SELATAN',
  headlineLine1: 'Cerita dari',
  headlineAccent: 'Kaki Rinjani',
  subline: 'Desa Budaya & Pengabdian 45 Hari',
  chip1: '7 Dusun · 3 Trah',
  chip2: 'Top 10 Desa Budaya',
  chip3: '10 Mahasiswa + DPL',
  heroImage: 'story-3d/char-host-welcome.jpg',
  duration: 211,
};

export type Shot1Props = Partial<typeof SHOT1_DEFAULTS>;

// From RadialRipplePhoneChips.tsx: 4 concentric warm sand discs, outer-to-inner, phase diff 1.7 rad
const RINGS = [
  { size: 2240, color: '#DDD0BC' },
  { size: 1720, color: '#E6DCCB' },
  { size: 1240, color: '#EFE7DA' },
  { size: 800, color: '#F7F2E9' },
].map((r, i) => ({ ...r, phase: i * 1.7 }));

const SNAPPY = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Shot 1 — `radial-ripple-phone-chips` adapted for 3D Host Welcome (1080x1920)
 * Retains tuned demo parameters:
 * - 4 out-of-phase sand ripples (`1 + 0.06 * sin`, phase diff 1.7 rad)
 * - Hero portrait rises 90px over 26f (snappy) with tightening drop shadow
 * - 3 identity chips pop (`damping: 13, stiffness: 190`) + post-settle ±8px float
 */
export const Shot1HookRipple: React.FC<Shot1Props> = (rawProps) => {
  const props = { ...SHOT1_DEFAULTS, ...rawProps };
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(90, props.duration);
  const t = frame / (dur - 1);

  const rise = interpolate(frame, [0, 26], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: SNAPPY,
  });
  const cardY = (1 - rise) * 90;
  const cardOp = Math.min(1, rise * 2.2);

  // Subtle alive breathing on 3D character after landing (no handheld shake, Q3 compliant)
  const settleMix = interpolate(frame, [26, 54], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.sin),
  });
  const charScale = 1.03 + 0.018 * Math.sin(t * Math.PI * 2 * 1.2) * settleMix;
  const charFloatY = Math.sin(t * Math.PI * 2 * 1.4) * 6 * settleMix;

  const titleIn = interpolate(frame, [6, 28], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: SNAPPY,
  });

  // Single clipped champagne sheen across hero frame (Q4: once on protagonist, clipped inside border-radius)
  const sheenP = interpolate(frame, [34, 62], [-0.4, 1.4], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.quad),
  });

  const chips = [
    { label: props.chip1, t0: 40, ph: 0, side: -1 as const, left: 68, top: 1290 },
    { label: props.chip2, t0: 62, ph: 1.8, side: 1 as const, left: 530, top: 1290 },
    { label: props.chip3, t0: 84, ph: 3.4, side: -1 as const, left: 266, top: 1388 },
  ];

  // Clean outgoing fade on last 8 frames
  const outFade = interpolate(frame, [dur - 8, dur], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        backgroundColor: STORY3D_PALETTE.paper,
        overflow: 'hidden',
        opacity: outFade,
      }}
    >
      {/* 4 concentric sand ripples (out of phase, 1.7 rad step) */}
      {RINGS.map(({ size, color, phase }, i) => {
        const s = 1 + 0.06 * Math.sin(t * Math.PI * 2 * 1.5 + phase);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: 540 - size / 2,
              top: 860 - size / 2,
              width: size,
              height: size,
              borderRadius: '50%',
              background: `linear-gradient(180deg, rgba(255,250,240,0.42) 0%, rgba(255,250,240,0) 40%), ${color}`,
              boxShadow: `inset 0 2px 0 rgba(255,252,246,0.85), 0 0 0 1.5px rgba(255,250,242,0.55), 0 10px 40px rgba(42,33,23,${0.05 + i * 0.015})`,
              transform: `scale(${s.toFixed(5)})`,
            }}
          />
        );
      })}

      {/* Warm center radial glow drawing eyes to 3D host */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 48% 36% at 50% 46%, rgba(255,252,244,0.72) 0%, rgba(255,252,244,0) 100%)',
        }}
      />

      {/* Top identity pill */}
      <div
        style={{
          position: 'absolute',
          top: 112,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          opacity: titleIn,
          transform: `translateY(${((1 - titleIn) * 20).toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            padding: '14px 30px',
            borderRadius: 999,
            background: STORY3D_PALETTE.forest,
            color: STORY3D_PALETTE.paper,
            fontFamily: STORY3D_FONTS.sans,
            fontSize: 32,
            fontWeight: 700,
            letterSpacing: '0.08em',
            boxShadow: '0 14px 32px rgba(20, 39, 29, 0.24)',
          }}
        >
          <Img
            src={staticFile('story-3d/logo-kkn.png')}
            style={{ width: 42, height: 42, borderRadius: '50%' }}
          />
          <span>{props.eyebrow}</span>
        </div>
      </div>

      {/* Editorial serif title (Q11 compliant >=74px) */}
      <div
        style={{
          position: 'absolute',
          top: 224,
          left: 60,
          right: 60,
          textAlign: 'center',
          opacity: titleIn,
          transform: `translateY(${((1 - titleIn) * 26).toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            fontFamily: STORY3D_FONTS.serif,
            fontSize: 78,
            fontWeight: 700,
            lineHeight: 1.12,
            color: STORY3D_PALETTE.ink,
            letterSpacing: '-0.02em',
          }}
        >
          {props.headlineLine1}{' '}
          <span style={{ color: STORY3D_PALETTE.forest, fontStyle: 'italic' }}>
            {props.headlineAccent}
          </span>
        </div>
        <div
          style={{
            marginTop: 14,
            fontFamily: STORY3D_FONTS.sans,
            fontSize: 34,
            fontWeight: 600,
            color: STORY3D_PALETTE.inkMuted,
          }}
        >
          {props.subline}
        </div>
      </div>

      {/* Hero 3D Character Stage (single protagonist Q5) */}
      <div
        style={{
          position: 'absolute',
          left: 160,
          top: 468,
          width: 760,
          height: 760,
          opacity: cardOp,
          transform: `translateY(${(cardY + charFloatY).toFixed(2)}px)`,
        }}
      >
        {/* Tightening multi-layer shadow */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 58,
            boxShadow: `0 6px 16px rgba(42,33,23,0.16), 0 ${(38 + (1 - rise) * 32).toFixed(1)}px ${(74 + (1 - rise) * 40).toFixed(1)}px -18px rgba(42,33,23,0.34)`,
          }}
        />
        {/* Champagne gold outer bevel + inner frame */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 58,
            padding: 12,
            background: `linear-gradient(145deg, ${STORY3D_PALETTE.goldLight} 0%, ${STORY3D_PALETTE.gold} 48%, ${STORY3D_PALETTE.goldDeep} 100%)`,
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              borderRadius: 48,
              overflow: 'hidden',
              background: STORY3D_PALETTE.paperLight,
            }}
          >
            <Img
              src={staticFile(props.heroImage)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: `scale(${charScale.toFixed(4)})`,
              }}
            />
            {/* Bottom vignette badge inside frame */}
            <div
              style={{
                position: 'absolute',
                left: 24,
                right: 24,
                bottom: 24,
                padding: '16px 24px',
                borderRadius: 24,
                background: 'rgba(20, 39, 29, 0.88)',
                border: '1.5px solid rgba(232, 204, 140, 0.5)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span
                style={{
                  fontFamily: STORY3D_FONTS.serif,
                  fontSize: 34,
                  fontWeight: 700,
                  color: STORY3D_PALETTE.paper,
                }}
              >
                Desa Pringgasela Selatan
              </span>
              <span
                style={{
                  fontFamily: STORY3D_FONTS.mono,
                  fontSize: 32,
                  fontWeight: 700,
                  color: STORY3D_PALETTE.goldLight,
                }}
              >
                LOMBOK TIMUR
              </span>
            </div>
            {/* Single clipped champagne sheen (Q4) */}
            {sheenP > -0.35 && sheenP < 1.35 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  background: `linear-gradient(112deg, rgba(255,248,230,0) ${((sheenP - 0.16) * 100).toFixed(1)}%, rgba(255,248,230,0.42) ${(sheenP * 100).toFixed(1)}%, rgba(255,248,230,0) ${((sheenP + 0.16) * 100).toFixed(1)}%)`,
                }}
              />
            )}
          </div>
        </div>
      </div>

      {/* 3 Spring Identity Chips (damping 13, stiffness 190 + post-settle ±8px float) */}
      {chips.map((c, idx) => {
        const sp =
          frame < c.t0
            ? 0
            : spring({
                frame: frame - c.t0,
                fps,
                config: { damping: 13, stiffness: 190 },
              });
        const slide = interpolate(frame, [c.t0, c.t0 + 20], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: SNAPPY,
        });
        const floatIn = interpolate(frame, [c.t0 + 18, c.t0 + 42], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: Easing.inOut(Easing.sin),
        });
        const fl = Math.sin(t * Math.PI * 2 * 2 + c.ph) * 8 * floatIn;
        const op = interpolate(frame, [c.t0, c.t0 + 6], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: c.left,
              top: c.top,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '16px 28px',
              borderRadius: 999,
              background: 'linear-gradient(180deg, #FFFFFF 0%, #FAF4EA 100%)',
              border: '2px solid rgba(199, 154, 75, 0.35)',
              color: STORY3D_PALETTE.forest,
              fontFamily: STORY3D_FONTS.sans,
              fontSize: 34,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              boxShadow: '0 14px 30px -8px rgba(42, 33, 23, 0.22)',
              opacity: op,
              transform: `translateX(${(c.side * (1 - slide) * -28).toFixed(2)}px) translateY(${fl.toFixed(2)}px) scale(${(0.8 + 0.2 * sp).toFixed(4)})`,
            }}
          >
            <span
              style={{
                width: 14,
                height: 14,
                borderRadius: 7,
                background: STORY3D_PALETTE.gold,
                flexShrink: 0,
              }}
            />
            {c.label}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
