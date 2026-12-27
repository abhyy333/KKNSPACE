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

export const SHOT4_DEFAULTS = {
  eyebrow: 'JEJARING DESA WISATA · JADESTA #63548',
  headline: 'Alam Goa Kopong & Keramahan Warga',
  explorerImage: 'story-3d/char-explorer-3d.jpg',
  duration: 219,
};

export type Shot4Props = Partial<typeof SHOT4_DEFAULTS>;

// Exact MultiplaneReal.tsx asymmetric glide curve
const DRIVE_EASE = Easing.bezier(0.45, 0, 0.18, 1);

const CARDS = [
  {
    title: 'Bale Bambu Desa',
    sub: 'Ruang hangat menyambut tamu',
    img: 'story-3d/photo-bale.jpg',
  },
  {
    title: 'Mata Air Goa Kopong',
    sub: 'Air terjun jernih kaki Gunung Rinjani',
    img: 'story-3d/photo-goa-kopong.jpg',
    hero: true,
  },
  {
    title: 'Keceriaan Anak Desa',
    sub: 'Tradisi permainan rakyat bakiak',
    img: 'story-3d/photo-bakiak.jpg',
  },
];

const HERO_IDX = 1;
const MID_W = 760;
const MID_H = 540;
const GAP = 840;
const ROW_X = 240;
const ROW_Y = 470;

// Back-solve drive so HERO_IDX lands centered on x=540 in mid layer (0.7x)
const MID_END = 540 - (ROW_X + HERO_IDX * GAP + MID_W / 2);
const DRIVE = -MID_END / 0.7;

// Foreground 1.4x blurred depth pills (single-line nowrap, tuned so none parks clipped on hero card at hold)
// Note: at end of drive, -drive * 1.4 = -1840px, so pills at x=760 / 1280 glide cleanly off-screen left,
// and pill at x=2560 settles gracefully along bottom-right frame edge without colliding with companion card!
const PILLS = [
  { label: 'Kaki Rinjani', x: 760, y: 1055, tone: 'forest' as const },
  { label: 'Jadesta #63548', x: 1220, y: 390, tone: 'gold' as const },
  { label: 'Mata Air Alami', x: 2560, y: 1055, tone: 'paper' as const },
];

/**
 * Shot 4 — `depth-layer-moves · multiplane` adapted for Nature & Village Life + 3D Explorer
 * Retains exact MultiplaneReal.tsx 3-layer velocity ratios:
 * - Far layer: 0.35x misty backdrop (desaturated + warm atmospheric mist)
 * - Mid layer: 0.7x crystal-sharp real village cards (no blur on reading layer!)
 * - Fore layer: 1.4x depth-blurred pills + 3D Nature Explorer companion
 * - Hero card lifts (`elevation`, `1.035x`, gold focus ring + badge) after glide settles
 */
export const Shot4NatureMultiplane: React.FC<Shot4Props> = (rawProps) => {
  const props = { ...SHOT4_DEFAULTS, ...rawProps };
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(150, props.duration);

  const drive =
    DRIVE *
      interpolate(frame, [6, 136], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: DRIVE_EASE,
      }) +
    14 *
      interpolate(frame, [136, dur], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
        easing: Easing.inOut(Easing.sin),
      });

  const lift = interpolate(frame, [126, 148], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  const ring = interpolate(frame, [132, 148], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const kick = interpolate(frame, [4, 22], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const explorerIn = spring({
    frame: Math.max(0, frame - 16),
    fps,
    config: { damping: 16, stiffness: 135 },
  });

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
      {/* Far layer 0.35x: atmospheric misty Goa Kopong backdrop */}
      <div
        style={{
          position: 'absolute',
          left: -180,
          top: -80,
          width: 1920,
          height: 1200,
          transform: `translateX(${(-drive * 0.35).toFixed(2)}px)`,
          opacity: 0.42,
        }}
      >
        <Img
          src={staticFile('story-3d/photo-goa-kopong.jpg')}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'blur(5px) saturate(0.7)',
          }}
        />
      </div>

      {/* Atmospheric aerial mist veil (upper thicker, lower soft warm paper) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(244,239,230,0.92) 0%, rgba(244,239,230,0.68) 44%, rgba(235,227,212,0.92) 100%)',
        }}
      />

      {/* Midground 0.7x: sharp reading layer (zero blur on hero photography) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: ROW_Y,
          transform: `translateX(${(-drive * 0.7).toFixed(2)}px)`,
        }}
      >
        {CARDS.map((c, k) => {
          const hero = k === HERO_IDX;
          return (
            <div
              key={c.title}
              style={{
                position: 'absolute',
                left: ROW_X + k * GAP,
                top: 0,
                width: MID_W,
                height: MID_H,
                borderRadius: 32,
                overflow: 'hidden',
                background: STORY3D_PALETTE.surface,
                transform: hero
                  ? `translateY(${(-18 * lift).toFixed(2)}px) scale(${(1 + 0.035 * lift).toFixed(4)})`
                  : undefined,
                boxShadow: hero
                  ? `0 0 0 ${(4 * ring).toFixed(2)}px ${STORY3D_PALETTE.gold}, 0 ${(18 + 22 * lift).toFixed(1)}px ${(42 + 30 * lift).toFixed(1)}px rgba(20, 39, 29, 0.32)`
                  : '0 16px 36px rgba(42, 33, 23, 0.18)',
                border: '3px solid #FFFFFF',
              }}
            >
              <Img
                src={staticFile(c.img)}
                style={{
                  width: '100%',
                  height: '74%',
                  objectFit: 'cover',
                  display: 'block',
                }}
              />
              <div
                style={{
                  height: '26%',
                  padding: '16px 28px',
                  background: hero ? STORY3D_PALETTE.forest : STORY3D_PALETTE.surface,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                <div
                  style={{
                    fontFamily: STORY3D_FONTS.serif,
                    fontSize: 40,
                    fontWeight: 700,
                    color: hero ? STORY3D_PALETTE.paper : STORY3D_PALETTE.ink,
                  }}
                >
                  {c.title}
                </div>
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: STORY3D_FONTS.sans,
                    fontSize: 32,
                    fontWeight: 500,
                    color: hero ? STORY3D_PALETTE.goldLight : STORY3D_PALETTE.inkMuted,
                  }}
                >
                  {c.sub}
                </div>
              </div>
            </div>
          );
        })}

        {/* Floating "IN FOCUS" badge above hero card */}
        <div
          style={{
            position: 'absolute',
            left: ROW_X + HERO_IDX * GAP + 20,
            top: -78,
            padding: '12px 28px',
            borderRadius: 999,
            background: STORY3D_PALETTE.gold,
            color: STORY3D_PALETTE.forestDeep,
            fontFamily: STORY3D_FONTS.mono,
            fontSize: 32,
            fontWeight: 800,
            letterSpacing: '0.08em',
            whiteSpace: 'nowrap',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            zIndex: 10,
            opacity: ring,
            transform: `translateY(${((1 - ring) * 16 - 18 * lift).toFixed(2)}px)`,
            boxShadow: '0 12px 28px rgba(42, 33, 23, 0.24)',
          }}
        >
          ● WISATA ALAM DESA
        </div>
      </div>

      {/* Foreground 1.4x: depth-blurred single-line floating tag pills (zIndex 24 above mid/companion) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 24,
          pointerEvents: 'none',
          transform: `translateX(${(-drive * 1.4).toFixed(2)}px)`,
        }}
      >
        {PILLS.map((p) => {
          const bg =
            p.tone === 'forest'
              ? STORY3D_PALETTE.forest
              : p.tone === 'gold'
                ? STORY3D_PALETTE.gold
                : STORY3D_PALETTE.surface;
          const fg =
            p.tone === 'forest' ? STORY3D_PALETTE.paper : STORY3D_PALETTE.forestDeep;
          return (
            <div
              key={p.label}
              style={{
                position: 'absolute',
                left: p.x,
                top: p.y,
                padding: '16px 38px',
                borderRadius: 999,
                background: bg,
                color: fg,
                fontFamily: STORY3D_FONTS.sans,
                fontSize: 42,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                filter: 'blur(4.5px)',
                opacity: 0.86,
                boxShadow: '0 24px 46px rgba(20, 39, 29, 0.26)',
              }}
            >
              {p.label}
            </div>
          );
        })}
      </div>

      {/* 0x Fixed Editorial Title (still reference amplifies parallax) */}
      <div style={{ position: 'absolute', left: 60, right: 60, top: 112 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            fontFamily: STORY3D_FONTS.mono,
            fontSize: 32,
            fontWeight: 700,
            letterSpacing: `${interpolate(kick, [0, 1], [0.22, 0.08]).toFixed(3)}em`,
            color: STORY3D_PALETTE.goldDeep,
            opacity: kick,
          }}
        >
          <span style={{ width: 28, height: 4, background: STORY3D_PALETTE.gold }} />
          {props.eyebrow}
        </div>
        <div
          style={{
            marginTop: 14,
            fontFamily: STORY3D_FONTS.serif,
            fontSize: 66,
            fontWeight: 700,
            lineHeight: 1.12,
            color: STORY3D_PALETTE.ink,
            opacity: kick,
            transform: `translateY(${((1 - kick) * 18).toFixed(2)}px)`,
          }}
        >
          {props.headline}
        </div>
      </div>

      {/* Foreground 3D Explorer Companion + Village Warmth Card (clears bottom captions) */}
      <div
        style={{
          position: 'absolute',
          left: 56,
          right: 56,
          top: 1188,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 24,
          opacity: Math.min(1, explorerIn * 1.4),
          transform: `translateY(${((1 - explorerIn) * 44).toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            flex: 1,
            padding: '26px 30px',
            borderRadius: 30,
            background: STORY3D_PALETTE.surface,
            border: '2px solid rgba(31, 58, 43, 0.14)',
            boxShadow: '0 18px 38px rgba(42, 33, 23, 0.14)',
          }}
        >
            <div
            style={{
              fontFamily: STORY3D_FONTS.mono,
              fontSize: 32,
              fontWeight: 700,
              color: STORY3D_PALETTE.forest,
              letterSpacing: '0.06em',
            }}
          >
            DESA WISATA · LOMBOK TIMUR
          </div>
          <div
            style={{
              marginTop: 10,
              fontFamily: STORY3D_FONTS.serif,
              fontSize: 40,
              fontWeight: 700,
              color: STORY3D_PALETTE.ink,
              lineHeight: 1.2,
            }}
          >
            Sejuk Mata Air &amp; Hangat Sapaan Warga
          </div>
          <div
            style={{
              marginTop: 10,
              fontFamily: STORY3D_FONTS.sans,
              fontSize: 32,
              color: STORY3D_PALETTE.inkMuted,
            }}
          >
            Terdaftar resmi di Jadesta Kemenpar RI
          </div>
        </div>

        <div
          style={{
            width: 320,
            height: 320,
            borderRadius: 40,
            overflow: 'hidden',
            border: `4px solid ${STORY3D_PALETTE.gold}`,
            boxShadow: '0 24px 48px rgba(20, 39, 29, 0.28)',
            flexShrink: 0,
            transform: `translateX(${((1 - lift) * 14).toFixed(2)}px)`,
          }}
        >
          <Img
            src={staticFile(props.explorerImage)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
