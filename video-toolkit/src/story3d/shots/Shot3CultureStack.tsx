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

export const SHOT3_DEFAULTS = {
  eyebrow: 'WARISAN BUDAYA TAKBENDA',
  headline: 'Tenun Gedogan & Festival Dongdala',
  weaverImage: 'story-3d/char-weaver-3d.jpg',
  awardNumber: 'TOP 10',
  awardText: 'Nominasi Desa Budaya Unggulan Nasional · Kemendikbudristek RI (2022)',
  duration: 261,
};

export type Shot3Props = Partial<typeof SHOT3_DEFAULTS>;

// 5 unique verified village culture cards (no duplicate photo across shots, F2)
// Static symmetric pyramid z-order (center=5, inner=4, outer=3) — ZERO mid-animation z-pop (S4)
// and both inner neighbors (Batik Sasambo + Festival Dongdala) stay prominently visible (F3)!
const CARDS = [
  { title: 'Desa Budaya', meta: 'LOMBOK TIMUR', img: 'story-3d/photo-dinas.jpg' },
  { title: 'Batik Sasambo', meta: 'KRIYA DESA', img: 'story-3d/photo-batik.jpg' },
  { title: 'Tenun Gedogan', meta: 'WARISAN SASAK', img: 'story-3d/photo-tenun.jpg', hero: true },
  { title: 'Festival Dongdala', meta: 'PARADE NYIRU', img: 'story-3d/photo-dongdala.jpg' },
  { title: 'Klenang Nunggal', meta: 'MUSIK TRADISI', img: 'story-3d/photo-klenang.jpg' },
];

const N = CARDS.length;
const FEATURED = 2;
const CW = 380;
const CH = 490;
const CX = 540;
const CY = 780;
const ROT = 7.5; // Tuned fan spread so all 5 cards remain comfortably inside 1080px safe margins
const TX = 134;
const DROP = 940;

const detRand = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

// Accelerating stagger from CardStack.tsx (EASE.out mapping: gaps shrink fast -> hard-accelerating feel, R2)
const START = Array.from({ length: N }, (_, i) => {
  const u = N <= 1 ? 0 : i / (N - 1);
  return 4 + Math.round((1 - Math.pow(1 - u, 2.2)) * 38);
});

const SMOOTH = Easing.inOut(Easing.cubic);
const OVERSHOOT = Easing.bezier(0.34, 1.4, 0.44, 1);

/**
 * Shot 3 — `card-stack` adapted for Village Cultural Heritage + 3D Sasak Weaver
 * Retains exact demo parameters:
 * - Accelerating drop stagger (`damping: 13, stiffness: 150`)
 * - 5px stack compression dip per card landing
 * - 2% squeeze anticipation (`62–72f`)
 * - Wrist fan-out (`transform-origin: 50% 130%`, `damping: 20, stiffness: 95`)
 * - Center Tenun Gedogan hero lift `-64px` (overshoot) + gold ring + single clipped sheen (Q4)
 */
export const Shot3CultureStack: React.FC<Shot3Props> = (rawProps) => {
  const props = { ...SHOT3_DEFAULTS, ...rawProps };
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(160, props.duration);

  const inAt = (f: number, i: number) =>
    f < START[i]
      ? 0
      : spring({
          frame: f - START[i],
          fps,
          config: { damping: 13, stiffness: 150 },
        });

  const dip = START.reduce(
    (d, s) => d + Math.sin(clamp01((frame - s - 6) / 9) * Math.PI) * 5,
    0
  );
  const squeeze = 1 - 0.02 * Math.sin(clamp01((frame - 62) / 10) * Math.PI);
  const fan =
    frame < 72
      ? 0
      : spring({
          frame: frame - 72,
          fps,
          config: { damping: 20, stiffness: 95 },
        });

  // Camera: subtle push while stacking -> pull out to 0.90 during fan-out -> gentle hold drift
  const camPush = interpolate(frame, [0, 66], [1, 1.05], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: SMOOTH,
  });
  const camPull = interpolate(frame, [66, 112], [camPush, 0.88], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: SMOOTH,
  });
  const camHold = interpolate(frame, [130, dur], [1, 1.022], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: SMOOTH,
  });
  const cam = (frame < 66 ? camPush : camPull) * camHold;

  const lift = interpolate(frame, [106, 126], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: OVERSHOOT,
  });
  const ring = interpolate(frame, [108, 122], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });
  const sheen = interpolate(frame, [118, 144], [-0.4, 1.4], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: SMOOTH,
  });

  const awardIn = spring({
    frame: Math.max(0, frame - 114),
    fps,
    config: { damping: 16, stiffness: 150 },
  });

  const headIn = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });

  const outFade = interpolate(frame, [dur - 8, dur], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const landedCount = START.filter((s) => frame >= s + 6).length;

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${STORY3D_PALETTE.paperLight} 0%, ${STORY3D_PALETTE.paper} 70%, #E7DDCC 100%)`,
        overflow: 'hidden',
        opacity: outFade,
      }}
    >
      {/* Top Header */}
      <div
        style={{
          position: 'absolute',
          left: 60,
          right: 60,
          top: 112,
          opacity: headIn,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div
            style={{
              fontFamily: STORY3D_FONTS.mono,
              fontSize: 34,
              fontWeight: 700,
              letterSpacing: '0.1em',
              color: STORY3D_PALETTE.goldDeep,
            }}
          >
            {props.eyebrow}
          </div>
          <div
            style={{
              fontFamily: STORY3D_FONTS.mono,
              fontSize: 34,
              fontWeight: 700,
              color: STORY3D_PALETTE.inkMuted,
            }}
          >
            {`${String(landedCount).padStart(2, '0')} / ${String(N).padStart(2, '0')}`}
          </div>
        </div>
        <div
          style={{
            marginTop: 12,
            fontFamily: STORY3D_FONTS.serif,
            fontSize: 66,
            fontWeight: 700,
            lineHeight: 1.12,
            color: STORY3D_PALETTE.ink,
          }}
        >
          {props.headline}
        </div>
      </div>

      {/* Card Stack + Wrist Fan-Out Stage */}
      <AbsoluteFill
        style={{
          transform: `scale(${cam.toFixed(4)})`,
          transformOrigin: `${CX}px ${CY + 90}px`,
        }}
      >
        {/* Ground contact shadow widening with fan */}
        <div
          style={{
            position: 'absolute',
            left: CX - interpolate(fan, [0, 1], [280, 780]) / 2,
            top: CY + CH / 2 - 20 + dip,
            width: interpolate(fan, [0, 1], [280, 780]),
            height: 76,
            borderRadius: '50%',
            background:
              'radial-gradient(ellipse at center, rgba(42,33,23,0.28) 0%, rgba(42,33,23,0) 70%)',
          }}
        />

        <div style={{ position: 'absolute', inset: 0, perspective: '1800px' }}>
          {CARDS.map((c, i) => {
            if (frame < START[i]) return null;
            const p = inAt(frame, i);
            const y = (1 - p) * DROP;
            const k = i - (N - 1) / 2;
            const jitR = (detRand(i * 3 + 1) - 0.5) * 6.4;
            const jitX = (detRand(i * 5 + 2) - 0.5) * 22;
            const tilt = (i % 2 ? 1 : -1) * 9 * (y / DROP);
            const rot = jitR + tilt + (k * ROT - (jitR + tilt)) * fan;
            const tx = jitX + (k * TX - jitX) * fan;
            const tz = i * 2;
            const feat = i === FEATURED;
            const ly = feat ? -68 * lift : 0;

            return (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: CX - CW / 2,
                  top: CY - CH / 2,
                  width: CW,
                  height: CH,
                  transformOrigin: '50% 130%',
                  transform: `translate3d(${tx.toFixed(2)}px, ${(y + dip + ly).toFixed(2)}px, ${tz}px) rotate(${rot.toFixed(3)}deg) scale(${squeeze.toFixed(4)})`,
                  // Constant symmetric pyramid z-order from frame 0: no z-pop, inner neighbors stay legible!
                  zIndex: 10 - Math.abs(i - FEATURED) * 2,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: 28,
                    overflow: 'hidden',
                    background: STORY3D_PALETTE.surface,
                    border: feat
                      ? `4px solid rgba(199, 154, 75, ${(0.35 + 0.65 * ring).toFixed(3)})`
                      : '3px solid #FFFFFF',
                    boxShadow: feat
                      ? `0 26px 56px rgba(20, 39, 29, 0.34), 0 0 0 ${(4 * ring).toFixed(2)}px rgba(199, 154, 75, ${(0.85 * ring).toFixed(2)})`
                      : '0 18px 38px rgba(42, 33, 23, 0.22)',
                  }}
                >
                  <Img
                    src={staticFile(c.img)}
                    style={{
                      width: '100%',
                      height: '66%',
                      objectFit: 'cover',
                      display: 'block',
                    }}
                  />
                  <div
                    style={{
                      padding: '14px 20px',
                      background: feat ? STORY3D_PALETTE.forest : STORY3D_PALETTE.surface,
                      height: '34%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                    }}
                  >
                    <div
                      style={{
                        fontFamily: STORY3D_FONTS.mono,
                        fontSize: 36,
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                        color: feat ? STORY3D_PALETTE.goldLight : STORY3D_PALETTE.goldDeep,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.meta}
                    </div>
                    <div
                      style={{
                        marginTop: 4,
                        fontFamily: STORY3D_FONTS.serif,
                        fontSize: 38,
                        fontWeight: 700,
                        color: feat ? STORY3D_PALETTE.paper : STORY3D_PALETTE.ink,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.title}
                    </div>
                  </div>
                  {/* Single clipped champagne sheen on hero card only (Q4) */}
                  {feat && sheen > -0.35 && sheen < 1.35 && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        pointerEvents: 'none',
                        background: `linear-gradient(112deg, rgba(255,248,230,0) ${((sheen - 0.16) * 100).toFixed(1)}%, rgba(255,248,230,0.48) ${(sheen * 100).toFixed(1)}%, rgba(255,248,230,0) ${((sheen + 0.16) * 100).toFixed(1)}%)`,
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </AbsoluteFill>

      {/* Bottom 3D Sasak Weaver + Top 10 National Award Card (clears caption zone cleanly) */}
      <div
        style={{
          position: 'absolute',
          left: 56,
          right: 56,
          top: 1185,
          display: 'flex',
          alignItems: 'center',
          gap: 24,
          opacity: Math.min(1, awardIn * 1.4),
          transform: `translateY(${((1 - awardIn) * 46).toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            width: 310,
            height: 310,
            borderRadius: 40,
            overflow: 'hidden',
            border: `4px solid ${STORY3D_PALETTE.gold}`,
            boxShadow: '0 22px 44px rgba(20, 39, 29, 0.28)',
            flexShrink: 0,
            background: STORY3D_PALETTE.paperLight,
          }}
        >
          <Img
            src={staticFile(props.weaverImage)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
        <div
          style={{
            flex: 1,
            padding: '28px 30px',
            borderRadius: 32,
            background: `linear-gradient(145deg, ${STORY3D_PALETTE.forest} 0%, ${STORY3D_PALETTE.forestDeep} 100%)`,
            border: `2.5px solid ${STORY3D_PALETTE.gold}`,
            boxShadow: '0 22px 48px rgba(20, 39, 29, 0.28)',
          }}
        >
          <div
            style={{
              fontFamily: STORY3D_FONTS.serif,
              fontSize: 60,
              fontWeight: 700,
              color: STORY3D_PALETTE.goldLight,
              lineHeight: 1,
            }}
          >
            {props.awardNumber}
          </div>
          <div
            style={{
              marginTop: 12,
              fontFamily: STORY3D_FONTS.sans,
              fontSize: 32,
              fontWeight: 600,
              lineHeight: 1.32,
              color: STORY3D_PALETTE.paper,
            }}
          >
            {props.awardText}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
