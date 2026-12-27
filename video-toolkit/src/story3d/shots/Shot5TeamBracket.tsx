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

export const SHOT5_DEFAULTS = {
  eyebrow: 'TIM KKN UNIVERSITAS MATARAM · 2026–2027',
  headline: '10 Mahasiswa Lintas Prodi & DPL',
  prefixWord: 'Divisi',
  suffixWord: 'Unram',
  orgChartImage: 'story-3d/struktur-tim.png',
  duration: 306,
};

export type Shot5Props = Partial<typeof SHOT5_DEFAULTS>;

// 5 verified KKN team groups from official struktur-pengurus-kkn-desa-pringgasela-selatan.png
const ROLES = [
  {
    code: 'DPL',
    role: 'Dosen Pembimbing',
    names: 'Lalu M. Aby Dujana, M.Si',
    prodi: 'Ilmu Lingkungan',
    bg: '#2A4A38',
  },
  {
    code: 'KETUA',
    role: 'Ketua KKN',
    names: 'Josua Ujung',
    prodi: 'Ilmu Kelautan',
    bg: '#1C3054',
  },
  {
    code: 'INTI',
    role: 'Sekretaris & Bendahara',
    names: 'Dini Aminarti · Tsaniatul Amni',
    prodi: 'Peternakan · Budidaya Perairan',
    bg: '#27435A',
  },
  {
    code: 'ACARA\nPDD',
    role: 'Acara & Dokumentasi',
    names: 'Habir · Asma · Ainun · Mulia',
    prodi: 'Elektro · Sastra · Pertanian · Sosiologi',
    bg: '#384635',
  },
  {
    code: 'HUMAS\nKONSUM',
    role: 'Humas & Konsumsi',
    names: 'Putu · Agits · Zidane',
    prodi: 'Matematika · Arsitektur · Ilmu Hukum',
    bg: '#3A3A52',
  },
];

// 4 corner bracket SVG paths scaled cleanly to 200x200 viewBox (exact geometry from AvatarBracketCarousel.tsx)
const CORNERS = [
  'M8,54 L8,8 L54,8',
  'M146,8 L192,8 L192,54',
  'M192,146 L192,192 L146,192',
  'M54,192 L8,192 L8,146',
];
const CORNER_DIR = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

// 4 normalized switches for 5 roles (ends cleanly before t=0.86 so final role holds >= 1.2s!)
const SWITCHES = [0.21, 0.38, 0.55, 0.72];
const STEP = 164;

// Underdamped spring curve matching AvatarBracketCarousel.tsx `E.spring(k, 0.25)`
function springWave(k: number): number {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  return 1 - Math.exp(-6.2 * k) * Math.cos(k * Math.PI * 2.15);
}

function seg(t: number, a: number, b: number, ease = (x: number) => x): number {
  if (t <= a) return 0;
  if (t >= b) return 1;
  return ease((t - a) / (b - a));
}

const SNAPPY = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Shot 5 — `avatar-bracket-carousel` adapted for KKN Unram Team Introduction (9:16)
 * Retains exact demo mathematics:
 * - Continuous `pos` spring accumulator across 4 switches (5 divisions)
 * - Distance-driven scale (`max(0.5, 1-d*0.38)`), opacity (`max(0, 1-d*0.62)`), blur (`min(3, d*2.4)`)
 * - Steep label opacity decay (`max(0, 1-d*2.2)`) so two labels never overlap
 * - 4-corner champagne-gold focus bracket locking in + 7% `sin(π)` breath on every switch
 */
export const Shot5TeamBracket: React.FC<Shot5Props> = (rawProps) => {
  const props = { ...SHOT5_DEFAULTS, ...rawProps };
  const frame = useCurrentFrame();
  const dur = Math.max(180, props.duration);
  const t = frame / (dur - 1);

  const posAt = (tt: number) => {
    let p = 0;
    SWITCHES.forEach((s0) => {
      p += seg(tt, s0, s0 + 0.13, springWave);
    });
    return p;
  };
  const pos = posAt(t);

  // Bracket 7% breath strictly synchronized with SWITCHES (same array!)
  let breath = 0;
  SWITCHES.forEach((s0) => {
    breath += Math.sin(seg(t, s0, s0 + 0.1) * Math.PI);
  });

  const lock = seg(t, 0.02, 0.12, (x) => SNAPPY(x));
  const lockOp = seg(t, 0.02, 0.07, (x) => Easing.out(Easing.cubic)(x));
  const wl = seg(t, 0.0, 0.1, (x) => SNAPPY(x));
  const wr = seg(t, 0.03, 0.13, (x) => SNAPPY(x));

  const chartIn = interpolate(frame, [16, 40], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: SNAPPY,
  });

  const outFade = interpolate(frame, [dur - 8, dur], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 34%, #234030 0%, ${STORY3D_PALETTE.forestDeep} 62%, ${STORY3D_PALETTE.forestDarker} 100%)`,
        overflow: 'hidden',
        opacity: outFade,
      }}
    >
      {/* Top Editorial Header */}
      <div
        style={{
          position: 'absolute',
          left: 60,
          right: 60,
          top: 96,
          textAlign: 'center',
          opacity: wl,
        }}
      >
        <div
          style={{
            fontFamily: STORY3D_FONTS.mono,
            fontSize: 32,
            fontWeight: 700,
            letterSpacing: '0.08em',
            color: STORY3D_PALETTE.goldLight,
          }}
        >
          {props.eyebrow}
        </div>
        <div
          style={{
            marginTop: 10,
            fontFamily: STORY3D_FONTS.serif,
            fontSize: 60,
            fontWeight: 700,
            lineHeight: 1.12,
            color: STORY3D_PALETTE.paper,
          }}
        >
          {props.headline}
        </div>
      </div>

      {/* Central Bracket Carousel: "Divisi [ ___ ] Unram" */}
      <div
        style={{
          position: 'absolute',
          top: 300,
          left: 0,
          right: 0,
          height: 250,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 36,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            fontFamily: STORY3D_FONTS.serif,
            fontSize: 64,
            fontWeight: 700,
            color: STORY3D_PALETTE.paper,
            opacity: wl,
            transform: `translateY(${((1 - wl) * 18).toFixed(2)}px)`,
          }}
        >
          {props.prefixWord}
        </div>

        {/* 220x220 Focus Bracket Slot */}
        <div style={{ position: 'relative', width: 220, height: 220, flex: 'none' }}>
          {/* Soft warm gold glow under locked slot */}
          <div
            style={{
              position: 'absolute',
              inset: -34,
              borderRadius: '50%',
              background:
                'radial-gradient(circle, rgba(232,204,140,0.22) 0%, rgba(232,204,140,0) 64%)',
              opacity: lockOp,
            }}
          />

          {/* Vertical avatar queue centered at 0x0 anchor */}
          <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
            {ROLES.map((r, k) => {
              const d = Math.abs(k - pos);
              const sc = Math.max(0.5, 1 - d * 0.38);
              const op = Math.max(0, 1 - d * 0.62);
              const enter = seg(t, 0.01 + k * 0.02, 0.09 + k * 0.02, (x) =>
                Easing.out(Easing.cubic)(x)
              );
              const blurPx = Math.min(3.5, d * 2.4);

              return (
                <div
                  key={r.code}
                  style={{
                    position: 'absolute',
                    left: -82,
                    top: -82,
                    width: 164,
                    height: 164,
                    borderRadius: '50%',
                    background: `radial-gradient(120% 100% at 32% 18%, #3B5580 0%, ${r.bg} 65%, #111A2B 100%)`,
                    border: `3px solid ${d < 0.35 ? STORY3D_PALETTE.goldLight : 'rgba(255,255,255,0.22)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    padding: 10,
                    boxSizing: 'border-box',
                    color: STORY3D_PALETTE.paper,
                    fontFamily: STORY3D_FONTS.mono,
                    fontSize: 32,
                    fontWeight: 800,
                    lineHeight: 1.12,
                    whiteSpace: 'pre-line',
                    boxShadow: '0 14px 32px rgba(0, 0, 0, 0.45)',
                    transform: `translateY(${((k - pos) * STEP + (1 - enter) * 24).toFixed(2)}px) scale(${sc.toFixed(4)})`,
                    opacity: op * enter,
                    filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
                  }}
                >
                  {r.code}
                </div>
              );
            })}
          </div>

          {/* 4-corner SVG Focus Bracket with 7% breath */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 3,
              opacity: lockOp,
              transform: `scale(${(1 + Math.min(1, breath) * 0.07).toFixed(4)})`,
            }}
          >
            <svg width={220} height={220} viewBox="0 0 200 200" style={{ overflow: 'visible' }}>
              {CORNERS.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke={STORY3D_PALETTE.goldLight}
                  strokeWidth={7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  transform={`translate(${(CORNER_DIR[i][0] * (1 - lock) * 24).toFixed(2)} ${(CORNER_DIR[i][1] * (1 - lock) * 24).toFixed(2)})`}
                />
              ))}
            </svg>
          </div>
        </div>

        <div
          style={{
            fontFamily: STORY3D_FONTS.serif,
            fontSize: 64,
            fontWeight: 700,
            color: STORY3D_PALETTE.paper,
            opacity: wr,
            transform: `translateY(${((1 - wr) * 18).toFixed(2)}px)`,
          }}
        >
          {props.suffixWord}
        </div>
      </div>

      {/* Synchronized Active Role & Names Card (steep 2.2 opacity decay prevents overlap!) */}
      <div
        style={{
          position: 'absolute',
          top: 568,
          left: 64,
          right: 64,
          height: 184,
          borderRadius: 28,
          background: 'rgba(14, 27, 20, 0.72)',
          border: '2px solid rgba(232, 204, 140, 0.42)',
          overflow: 'hidden',
          boxShadow: '0 20px 44px rgba(0, 0, 0, 0.34)',
        }}
      >
        {ROLES.map((r, k) => {
          const op = Math.max(0, 1 - Math.abs(k - pos) * 2.2);
          if (op <= 0.01) return null;
          return (
            <div
              key={r.code}
              style={{
                position: 'absolute',
                inset: 0,
                padding: '24px 36px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                opacity: op,
                transform: `translateY(${((k - pos) * 32).toFixed(2)}px)`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  fontFamily: STORY3D_FONTS.mono,
                  fontSize: 32,
                  fontWeight: 700,
                  color: STORY3D_PALETTE.goldLight,
                  letterSpacing: '0.06em',
                }}
              >
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    background: STORY3D_PALETTE.gold,
                  }}
                />
                {r.role.toUpperCase()}
              </div>
              <div
                style={{
                  marginTop: 8,
                  fontFamily: STORY3D_FONTS.serif,
                  fontSize: 42,
                  fontWeight: 700,
                  color: STORY3D_PALETTE.paper,
                }}
              >
                {r.names}
              </div>
              <div
                style={{
                  marginTop: 6,
                  fontFamily: STORY3D_FONTS.sans,
                  fontSize: 32,
                  color: 'rgba(244, 239, 230, 0.82)',
                }}
              >
                {r.prodi}
              </div>
            </div>
          );
        })}
      </div>

      {/* Official Organizational Structure Chart Card (Q1 real verified asset!) */}
      <div
        style={{
          position: 'absolute',
          left: 96,
          right: 96,
          top: 784,
          borderRadius: 28,
          overflow: 'hidden',
          border: '3px solid rgba(232, 204, 140, 0.5)',
          boxShadow: '0 26px 56px rgba(0, 0, 0, 0.45)',
          background: '#FFFFFF',
          opacity: chartIn,
          transform: `translateY(${((1 - chartIn) * 36).toFixed(2)}px) scale(${(0.96 + 0.04 * chartIn).toFixed(4)})`,
        }}
      >
        <Img
          src={staticFile(props.orgChartImage)}
          style={{ width: '100%', height: 'auto', display: 'block' }}
        />
      </div>

      {/* 45 Hari Pengabdian badge cleanly below org chart (zero overlap!) */}
      <div
        style={{
          position: 'absolute',
          top: 1446,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          opacity: chartIn,
        }}
      >
        <div
          style={{
            padding: '12px 34px',
            borderRadius: 999,
            background: 'rgba(199, 154, 75, 0.22)',
            border: '2px solid rgba(232, 204, 140, 0.55)',
            fontFamily: STORY3D_FONTS.sans,
            fontSize: 32,
            fontWeight: 700,
            color: STORY3D_PALETTE.goldLight,
          }}
        >
          11 Anggota Aktif · 45 Hari Pengabdian Nyata
        </div>
      </div>
    </AbsoluteFill>
  );
};
