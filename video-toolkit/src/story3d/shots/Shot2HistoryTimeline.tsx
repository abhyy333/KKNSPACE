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

export const SHOT2_DEFAULTS = {
  eyebrow: 'SEJARAH & PEMEKARAN DESA',
  headline: 'Tumbuh dalam Harmoni Tiga Trah',
  guideImage: 'story-3d/char-host-story.jpg',
  duration: 201,
};

export type Shot2Props = Partial<typeof SHOT2_DEFAULTS>;

const TICK_GAP = 860;
const BASE_X = 540;
const AXIS_Y = 1040;

const TICKS = [
  {
    badge: 'PRA-2010',
    year: 'Akar Sasak',
    far: '2010',
    x: BASE_X,
    title: 'Bagian Selatan Pringgasela',
    desc: 'Masyarakat agraris & pengrajin tenun songket gedogan di koridor selatan.',
    metric: 'Trah Pringgasela · Rempung · Masbagik',
  },
  {
    badge: '15 NOV 2010',
    year: 'Perbup 40/2010',
    far: '2010',
    x: BASE_X + TICK_GAP,
    title: 'Desa Persiapan Resmi',
    desc: 'Pemekaran wilayah oleh Pemkab Lombok Timur untuk pemerataan layanan.',
    metric: 'Tata Kelola Mandiri',
  },
  {
    badge: '25 NOV 2011',
    year: 'Perbup 7/2011',
    far: '2011',
    x: BASE_X + TICK_GAP * 2,
    title: 'Desa Definitif · 7 Dusun',
    desc: 'Resmi disahkan sebagai Desa Pringgasela Selatan terbagi ke dalam 7 dusun.',
    metric: '7 Dusun Kewilayahan',
  },
  {
    badge: '2022–KINI',
    year: 'Nasional',
    far: '2022',
    x: BASE_X + TICK_GAP * 3,
    title: 'Top 10 Desa Budaya RI',
    desc: 'Nominasi 10 Besar Desa Budaya Unggulan Kemendikbudristek & Jadesta #63548.',
    metric: 'Prestasi Nasional',
  },
];

const WORLD_W = BASE_X + TICK_GAP * 3 + 640;
const TRAVEL_START = 10;
const TRAVEL_END = 122; // Leaves >=79f (~2.6s) after brake for push-in + clean hold (R1)
const ZOOM_END = 136;

// Tuned non-linear 3-phase speed curve from TimelineTravel.tsx: slow start -> sprint -> crisp brake
function camXAt(f: number): number {
  const total = TICKS[TICKS.length - 1].x - BASE_X;
  const t = interpolate(f, [TRAVEL_START, TRAVEL_END], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const eased = interpolate(t, [0, 0.15, 0.88, 1], [0, 0.055, 0.9, 1], {
    easing: Easing.inOut(Easing.quad),
  });
  return eased * total;
}

function popFrameOf(tickX: number): number {
  for (let f = TRAVEL_START; f <= TRAVEL_END; f++) {
    if (camXAt(f) >= tickX - BASE_X) return f;
  }
  return TRAVEL_END;
}

const POP_FRAMES = TICKS.map((t) => popFrameOf(t.x) - 6);
const CARD_W = 640;
const CARD_H = 380;
const STEM = 46;

/**
 * Shot 2 — `timeline-travel` adapted for 9:16 portrait + 3D Storyteller Guide
 * Retains exact demo physics:
 * - Segmented non-linear travel curve `[0, 0.15, 0.88, 1] -> [0, 0.055, 0.9, 1]`
 * - Cards pop 6f ahead of camera center (`damping: 11, stiffness: 160, mass: 0.9`, bottom-origin `scaleY`)
 * - 0.35x parallax large background year numerals
 * - Brake push-in (`1 -> 1.14`, cubic out) + generous >= 2s hold
 */
export const Shot2HistoryTimeline: React.FC<Shot2Props> = (rawProps) => {
  const props = { ...SHOT2_DEFAULTS, ...rawProps };
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const dur = Math.max(150, props.duration);

  const camX = camXAt(frame);
  const zoom = interpolate(frame, [TRAVEL_END, ZOOM_END], [1, 1.14], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const headIn = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  });

  const guideIn = spring({
    frame: Math.max(0, frame - 6),
    fps,
    config: { damping: 16, stiffness: 140 },
  });

  const outFade = interpolate(frame, [dur - 8, dur], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, ${STORY3D_PALETTE.paperLight} 0%, ${STORY3D_PALETTE.paper} 65%, #E9E0D0 100%)`,
        overflow: 'hidden',
        opacity: outFade,
      }}
    >
      {/* Far 0.35x parallax giant year numerals */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `scale(${(1 + (zoom - 1) * 0.35).toFixed(4)})`,
          transformOrigin: '50% 56%',
        }}
      >
        {TICKS.map((t, i) => {
          const d = Math.abs(camX - i * TICK_GAP) / TICK_GAP;
          const op = Math.max(0, 1 - d / 0.62);
          if (op <= 0) return null;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: BASE_X + i * TICK_GAP * 0.35 - camX * 0.35 - 420,
                width: 840,
                top: 390,
                textAlign: 'center',
                fontFamily: STORY3D_FONTS.serif,
                fontSize: 320,
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: '-0.04em',
                color: `rgba(31, 58, 43, ${(0.065 * op).toFixed(4)})`,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {t.far}
            </div>
          );
        })}
      </div>

      {/* Fixed Editorial Header */}
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 64,
          top: 118,
          opacity: headIn,
          transform: `translateY(${((1 - headIn) * 14).toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            fontFamily: STORY3D_FONTS.mono,
            fontSize: 34,
            fontWeight: 700,
            letterSpacing: '0.1em',
            color: STORY3D_PALETTE.goldDeep,
          }}
        >
          <span
            style={{
              width: 34,
              height: 4,
              borderRadius: 2,
              background: STORY3D_PALETTE.gold,
            }}
          />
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
          }}
        >
          {props.headline}
        </div>
      </div>

      {/* World Timeline Layer with brake push-in */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `scale(${zoom.toFixed(4)})`,
          transformOrigin: '50% 54%',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: WORLD_W,
            height: 1920,
            transform: `translateX(${(-camX).toFixed(2)}px)`,
          }}
        >
          {/* Main horizontal axis (4px crisp stroke per Q11) */}
          <div
            style={{
              position: 'absolute',
              left: 120,
              top: AXIS_Y - 2,
              width: WORLD_W - 240,
              height: 4,
              background:
                'linear-gradient(90deg, rgba(31,58,43,0) 0%, rgba(31,58,43,0.34) 4%, rgba(31,58,43,0.34) 96%, rgba(31,58,43,0) 100%)',
            }}
          />

          {/* Minor speed ticks (essential speed reference per timeline-travel.md) */}
          {Array.from({ length: 20 }).map((_, i) =>
            i % 5 === 0 ? null : (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: BASE_X + i * (TICK_GAP / 5) - 2,
                  top: AXIS_Y - 12,
                  width: 4,
                  height: 24,
                  borderRadius: 2,
                  background: 'rgba(31, 58, 43, 0.24)',
                }}
              />
            )
          )}

          {/* Milestone Nodes & Spring Pop-Up Cards */}
          {TICKS.map((tick, i) => {
            const hero = i === TICKS.length - 1;
            const pop = POP_FRAMES[i];
            const s =
              frame < pop
                ? 0
                : spring({
                    frame: frame - pop,
                    fps,
                    config: { damping: 11, stiffness: 160, mass: 0.9 },
                    durationInFrames: 26,
                  });
            const lit = interpolate(frame, [pop, pop + 6], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });

            return (
              <div key={i} style={{ position: 'absolute', left: tick.x, top: 0 }}>
                {/* Outer node halo */}
                <div
                  style={{
                    position: 'absolute',
                    left: -24,
                    top: AXIS_Y - 24,
                    width: 48,
                    height: 48,
                    borderRadius: 24,
                    background: hero
                      ? 'rgba(199, 154, 75, 0.26)'
                      : 'rgba(31, 58, 43, 0.12)',
                    transform: `scale(${(0.6 + 0.4 * lit).toFixed(3)})`,
                  }}
                />
                {/* Core node */}
                <div
                  style={{
                    position: 'absolute',
                    left: -12,
                    top: AXIS_Y - 12,
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    border: `4px solid ${hero ? STORY3D_PALETTE.gold : STORY3D_PALETTE.forest}`,
                    background:
                      lit > 0.5
                        ? hero
                          ? STORY3D_PALETTE.gold
                          : STORY3D_PALETTE.forest
                        : STORY3D_PALETTE.paper,
                  }}
                />
                {/* Axis label below line (Q11 >= 34px) */}
                <div
                  style={{
                    position: 'absolute',
                    left: -180,
                    top: AXIS_Y + 34,
                    width: 360,
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      fontFamily: STORY3D_FONTS.sans,
                      fontSize: 38,
                      fontWeight: 800,
                      color: hero ? STORY3D_PALETTE.goldDeep : STORY3D_PALETTE.forest,
                    }}
                  >
                    {tick.badge}
                  </div>
                  <div
                    style={{
                      marginTop: 4,
                      fontFamily: STORY3D_FONTS.sans,
                      fontSize: 34,
                      fontWeight: 600,
                      color: STORY3D_PALETTE.inkMuted,
                    }}
                  >
                    {tick.year}
                  </div>
                </div>

                {/* Stem + Pop-up Card anchored at bottom edge */}
                {frame >= pop && (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        left: -2,
                        top: AXIS_Y - 12 - STEM * Math.min(1, s),
                        width: 4,
                        height: STEM * Math.min(1, s),
                        background: hero
                          ? STORY3D_PALETTE.gold
                          : 'rgba(31, 58, 43, 0.35)',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: -CARD_W / 2,
                        top: AXIS_Y - 12 - STEM - CARD_H,
                        width: CARD_W,
                        height: CARD_H,
                        transform: `scaleY(${s.toFixed(4)}) scaleX(${(0.85 + 0.15 * s).toFixed(4)})`,
                        transformOrigin: '50% 100%',
                        opacity: Math.min(1, s * 2),
                        borderRadius: 28,
                        padding: '30px 34px',
                        boxSizing: 'border-box',
                        background: hero
                          ? `linear-gradient(155deg, ${STORY3D_PALETTE.forest} 0%, ${STORY3D_PALETTE.forestDeep} 100%)`
                          : STORY3D_PALETTE.surface,
                        border: hero
                          ? `3px solid ${STORY3D_PALETTE.gold}`
                          : '2px solid rgba(31, 58, 43, 0.16)',
                        boxShadow: hero
                          ? '0 26px 56px rgba(20, 39, 29, 0.34)'
                          : '0 18px 40px rgba(42, 33, 23, 0.14)',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span
                          style={{
                            padding: '6px 16px',
                            borderRadius: 10,
                            background: hero ? STORY3D_PALETTE.gold : STORY3D_PALETTE.forestSoft,
                            color: hero ? STORY3D_PALETTE.forestDeep : STORY3D_PALETTE.forest,
                            fontFamily: STORY3D_FONTS.mono,
                            fontSize: 32,
                            fontWeight: 700,
                          }}
                        >
                          {tick.badge}
                        </span>
                        <span
                          style={{
                            fontFamily: STORY3D_FONTS.sans,
                            fontSize: 32,
                            fontWeight: 600,
                            color: hero ? STORY3D_PALETTE.goldLight : STORY3D_PALETTE.inkMuted,
                          }}
                        >
                          {tick.year}
                        </span>
                      </div>
                      <div
                        style={{
                          marginTop: 22,
                          fontFamily: STORY3D_FONTS.serif,
                          fontSize: 44,
                          fontWeight: 700,
                          lineHeight: 1.15,
                          color: hero ? STORY3D_PALETTE.paper : STORY3D_PALETTE.ink,
                        }}
                      >
                        {tick.title}
                      </div>
                      <div
                        style={{
                          marginTop: 14,
                          fontFamily: STORY3D_FONTS.sans,
                          fontSize: 32,
                          lineHeight: 1.32,
                          color: hero ? 'rgba(244,239,230,0.9)' : STORY3D_PALETTE.inkMuted,
                        }}
                      >
                        {tick.desc}
                      </div>
                      <div
                        style={{
                          marginTop: 'auto',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          fontFamily: STORY3D_FONTS.sans,
                          fontSize: 32,
                          fontWeight: 700,
                          color: hero ? STORY3D_PALETTE.goldLight : STORY3D_PALETTE.forest,
                        }}
                      >
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 5,
                            background: STORY3D_PALETTE.gold,
                          }}
                        />
                        {tick.metric}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 3D Storyteller Companion Card + Real Kemendikbudristek/Dinas photo */}
      <div
        style={{
          position: 'absolute',
          left: 60,
          right: 60,
          top: 1210,
          display: 'flex',
          alignItems: 'center',
          gap: 24,
          opacity: Math.min(1, guideIn * 1.4),
          transform: `translateY(${((1 - guideIn) * 44).toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            width: 300,
            height: 300,
            borderRadius: 36,
            overflow: 'hidden',
            border: `4px solid ${STORY3D_PALETTE.gold}`,
            boxShadow: '0 22px 44px rgba(42, 33, 23, 0.24)',
            flexShrink: 0,
            background: STORY3D_PALETTE.paperLight,
          }}
        >
          <Img
            src={staticFile(props.guideImage)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </div>
        <div
          style={{
            flex: 1,
            padding: '26px 30px',
            borderRadius: 30,
            background: STORY3D_PALETTE.surface,
            border: '2px solid rgba(31, 58, 43, 0.14)',
            boxShadow: '0 16px 36px rgba(42, 33, 23, 0.12)',
          }}
        >
          <div
            style={{
              fontFamily: STORY3D_FONTS.mono,
              fontSize: 32,
              fontWeight: 700,
              color: STORY3D_PALETTE.goldDeep,
              letterSpacing: '0.06em',
            }}
          >
            3 TRAH · 7 DUSUN
          </div>
          <div
            style={{
              marginTop: 8,
              fontFamily: STORY3D_FONTS.serif,
              fontSize: 40,
              fontWeight: 700,
              color: STORY3D_PALETTE.ink,
              lineHeight: 1.2,
            }}
          >
            Pringgasela · Rempung · Masbagik
          </div>
          <div
            style={{
              marginTop: 10,
              fontFamily: STORY3D_FONTS.sans,
              fontSize: 32,
              color: STORY3D_PALETTE.inkMuted,
              lineHeight: 1.32,
            }}
          >
            Merawat tradisi leluhur bersama Pemerintah Desa &amp; masyarakat.
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
