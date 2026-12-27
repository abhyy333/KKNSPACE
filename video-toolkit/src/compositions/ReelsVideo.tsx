import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { Audio } from '@remotion/media';
import type { ExplainerBeat, ExplainerCaptionCue, ExplainerProps } from '../types';

const PALETTE = {
  paper: '#F6F4EE',
  surface: '#FFFFFF',
  forest: '#1F3A2B',
  ink: '#181E1A',
  inkMuted: '#4F5D54',
  terracotta: '#B4532A',
  terracottaTint: '#FBF0EA',
  border: 'rgba(31, 58, 43, 0.14)',
};

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function msToFrame(ms: number, fps: number): number {
  return Math.round((ms / 1000) * fps);
}

function getBeat(beats: ExplainerBeat[], id: string, fallbackStart: number, fallbackEnd: number) {
  const found = beats.find((b) => b.id === id);
  if (found) return found;
  return {
    id,
    text: '',
    startMs: fallbackStart,
    spokenEndMs: fallbackEnd - 300,
    endMs: fallbackEnd,
    durationMs: fallbackEnd - fallbackStart,
  };
}

const HEADLINES: Record<string, { line1: string; line2?: string; tone: 'tension' | 'forest' }> = {
  hook: { line1: 'Data KKN masih', line2: 'tercecer di mana-mana?', tone: 'tension' },
  reveal: { line1: 'Kenalin, KKN SPACE', line2: 'Satu ruang kendali digital', tone: 'forest' },
  workspace: { line1: 'Masuk aman,', line2: 'kelola satu posko', tone: 'forest' },
  publish: { line1: 'Satu klik langsung', line2: 'tampil di portal publik', tone: 'forest' },
  dpl: { line1: 'Dasbor khusus DPL,', line2: 'kas internal tetap aman', tone: 'forest' },
  cta: { line1: 'Terukur. Transparan.', line2: 'Terdokumentasi utuh.', tone: 'forest' },
};

const ReelsHeadline: React.FC<{
  beats: ExplainerBeat[];
  currentMs: number;
  frame: number;
  fps: number;
}> = ({ beats, currentMs, frame, fps }) => {
  const active =
    beats.find((b) => currentMs >= b.startMs && currentMs < b.endMs) ??
    beats[beats.length - 1];
  const cfg = (active && HEADLINES[active.id]) || {
    line1: 'KKN SPACE',
    tone: 'forest' as const,
  };
  const localFrame = Math.max(0, frame - msToFrame(active?.startMs ?? 0, fps));
  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 22, stiffness: 210, mass: 0.9 },
  });
  const primaryColor = cfg.tone === 'tension' ? PALETTE.terracotta : PALETTE.ink;

  return (
    <div
      style={{
        height: 136,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        paddingInline: 64,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontSize: 54,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          lineHeight: 1.12,
          color: primaryColor,
          opacity: interpolate(enter, [0, 1], [0, 1], clamp),
          transform: `translateY(${interpolate(enter, [0, 1], [24, 0], clamp)}px)`,
        }}
      >
        <div>{cfg.line1}</div>
        {cfg.line2 && (
          <div style={{ color: cfg.tone === 'tension' ? PALETTE.ink : PALETTE.forest }}>
            {cfg.line2}
          </div>
        )}
      </div>
    </div>
  );
};

const FrictionCardVertical: React.FC<{
  title: string;
  tag: string;
  body: string;
  baseX: number;
  baseY: number;
  baseRotate: number;
  enterFrame: number;
  collapseStartFrame: number;
  collapseEndFrame: number;
  frame: number;
  fps: number;
  index: number;
}> = ({
  title,
  tag,
  body,
  baseX,
  baseY,
  baseRotate,
  enterFrame,
  collapseStartFrame,
  collapseEndFrame,
  frame,
  fps,
  index,
}) => {
  const appear = spring({
    frame: Math.max(0, frame - enterFrame),
    fps,
    config: { damping: 18, stiffness: 165 },
  });
  const collapseT = interpolate(frame, [collapseStartFrame, collapseEndFrame], [0, 1], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });
  const floatY = Math.sin((frame + index * 27) * 0.08) * 6 * (1 - collapseT);

  const x = interpolate(collapseT, [0, 1], [baseX, 0], clamp);
  const y =
    interpolate(appear, [0, 1], [baseY + 46, baseY], clamp) * (1 - collapseT) + floatY;
  const scale =
    interpolate(appear, [0, 1], [0.85, 1], clamp) *
    interpolate(collapseT, [0, 0.85, 1], [1, 0.38, 0.08], clamp);
  const opacity =
    interpolate(appear, [0, 0.6], [0, 1], clamp) *
    interpolate(collapseT, [0.55, 1], [1, 0], clamp);

  if (opacity <= 0.01) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: 440,
        marginLeft: -220,
        marginTop: -64,
        transform: `translate(${x}px, ${y}px) rotate(${baseRotate * (1 - collapseT)}deg) scale(${scale})`,
        opacity,
        backgroundColor: PALETTE.surface,
        border: '2px solid rgba(180, 83, 42, 0.30)',
        borderRadius: 18,
        padding: '18px 22px',
        boxShadow: '0 20px 44px rgba(24, 30, 26, 0.16)',
        zIndex: 14,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 6,
        }}
      >
        <span style={{ fontSize: 19, fontWeight: 700, color: PALETTE.ink }}>{title}</span>
        <span
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: PALETTE.terracotta,
            backgroundColor: PALETTE.terracottaTint,
            padding: '4px 12px',
            borderRadius: 999,
          }}
        >
          {tag}
        </span>
      </div>
      <div style={{ fontSize: 17, lineHeight: 1.4, color: PALETTE.inkMuted }}>{body}</div>
    </div>
  );
};

const PhoneScreenLayer: React.FC<{
  src: string;
  opacity: number;
  scale?: number;
  translateY?: number;
}> = ({ src, opacity, scale = 1, translateY = 0 }) => {
  if (opacity <= 0.005) return null;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity,
        overflow: 'hidden',
        backgroundColor: '#FFFFFF',
      }}
    >
      <Img
        src={staticFile(src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'top center',
          transform: `translateY(${translateY}px) scale(${scale})`,
          transformOrigin: '50% 25%',
          display: 'block',
        }}
      />
    </div>
  );
};

const ReelsCaptions: React.FC<{
  captions: ExplainerCaptionCue[];
  currentMs: number;
}> = ({ captions, currentMs }) => {
  const active = captions.find((c) => currentMs >= c.startMs && currentMs <= c.endMs);
  if (!active) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: 72,
        right: 72,
        bottom: 325, // Safely above IG Reels & TikTok username/caption/audio bar
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 30,
      }}
    >
      <div
        style={{
          backgroundColor: 'rgba(24, 30, 26, 0.92)',
          color: '#FFFFFF',
          borderRadius: 18,
          padding: '15px 26px',
          maxWidth: 780, // Keeps >=150px clear on right side for Reels/TikTok icons
          textAlign: 'center',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: 33,
          fontWeight: 600,
          lineHeight: 1.28,
          letterSpacing: '-0.01em',
          boxShadow: '0 14px 32px rgba(24, 30, 26, 0.24)',
        }}
      >
        {active.lines.map((line, idx) => (
          <div key={idx}>{line}</div>
        ))}
      </div>
    </div>
  );
};

export const ReelsVideo: React.FC<ExplainerProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const bHook = getBeat(props.beats, 'hook', 0, 8490);
  const bReveal = getBeat(props.beats, 'reveal', 8490, 18200);
  const bWorkspace = getBeat(props.beats, 'workspace', 18200, 28980);
  const bPublish = getBeat(props.beats, 'publish', 28980, 38830);
  const bDpl = getBeat(props.beats, 'dpl', 38830, 47810);
  const bCta = getBeat(props.beats, 'cta', 47810, 57522);

  const EVENTS = {
    hookStart: msToFrame(bHook.startMs, fps),
    revealStart: msToFrame(bReveal.startMs, fps),
    workspaceStart: msToFrame(bWorkspace.startMs, fps),
    publishStart: msToFrame(bPublish.startMs, fps),
    dplStart: msToFrame(bDpl.startMs, fps),
    ctaStart: msToFrame(bCta.startMs, fps),
  };

  // Persistent Phone Stage transforms across beats
  const revealT = interpolate(frame, [EVENTS.revealStart, EVENTS.revealStart + 20], [0, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  const ctaLiftT = interpolate(frame, [EVENTS.ctaStart + 8, EVENTS.ctaStart + 32], [0, 1], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });

  const phoneScale =
    interpolate(revealT, [0, 1], [0.92, 1.0], clamp) *
    interpolate(ctaLiftT, [0, 1], [1.0, 0.87], clamp);
  const phoneTranslateY = interpolate(ctaLiftT, [0, 1], [0, -54], clamp);
  const phoneDim = interpolate(revealT, [0, 1], [0.82, 0], clamp);

  // Beat 3 (workspace) 4 real mobile screens inside the SAME phone
  const wsSpan = Math.max(1, EVENTS.publishStart - EVENTS.workspaceStart);
  const wsLoginEnd = EVENTS.workspaceStart + Math.round(wsSpan * 0.28);
  const wsCalEnd = EVENTS.workspaceStart + Math.round(wsSpan * 0.56);
  const wsInvEnd = EVENTS.workspaceStart + Math.round(wsSpan * 0.78);

  // Beat 4 (publish) status flip -> mobile gallery -> 7-dusun mobile geoportal
  const pubSpan = Math.max(1, EVENTS.dplStart - EVENTS.publishStart);
  const pubFlipFrame = EVENTS.publishStart + Math.round(pubSpan * 0.25);
  const pubMapFrame = EVENTS.publishStart + Math.round(pubSpan * 0.54);

  const xf = 10;
  const opHomeIntro =
    1 - interpolate(frame, [EVENTS.workspaceStart, EVENTS.workspaceStart + xf], [0, 1], clamp);
  const opLogin =
    interpolate(frame, [EVENTS.workspaceStart, EVENTS.workspaceStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [wsLoginEnd, wsLoginEnd + xf], [0, 1], clamp));
  const opCalendar =
    interpolate(frame, [wsLoginEnd, wsLoginEnd + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [wsCalEnd, wsCalEnd + xf], [0, 1], clamp));
  const opInventory =
    interpolate(frame, [wsCalEnd, wsCalEnd + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [wsInvEnd, wsInvEnd + xf], [0, 1], clamp));
  const opFinance =
    interpolate(frame, [wsInvEnd, wsInvEnd + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.publishStart, EVENTS.publishStart + xf], [0, 1], clamp));
  const opGallery =
    interpolate(frame, [EVENTS.publishStart, EVENTS.publishStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [pubMapFrame, pubMapFrame + xf], [0, 1], clamp));
  const opGeoportal =
    interpolate(frame, [pubMapFrame, pubMapFrame + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.dplStart, EVENTS.dplStart + xf], [0, 1], clamp));
  const opDpl =
    interpolate(frame, [EVENTS.dplStart, EVENTS.dplStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.ctaStart, EVENTS.ctaStart + xf], [0, 1], clamp));
  const opCtaHome = interpolate(frame, [EVENTS.ctaStart, EVENTS.ctaStart + xf], [0, 1], clamp);

  // Subtle living camera motion on each mobile screen
  const homeZoom = interpolate(frame, [EVENTS.revealStart, EVENTS.workspaceStart], [1.0, 1.06], clamp);
  const loginZoom = interpolate(frame, [EVENTS.workspaceStart, wsLoginEnd], [1.0, 1.06], clamp);
  const calZoom = interpolate(frame, [wsLoginEnd, wsCalEnd], [1.0, 1.05], clamp);
  const invZoom = interpolate(frame, [wsCalEnd, wsInvEnd], [1.0, 1.05], clamp);
  const finZoom = interpolate(frame, [wsInvEnd, EVENTS.publishStart], [1.0, 1.05], clamp);
  const galZoom = interpolate(frame, [EVENTS.publishStart, pubMapFrame], [1.0, 1.05], clamp);
  const mapZoom = interpolate(frame, [pubMapFrame, EVENTS.dplStart], [1.02, 1.12], clamp);
  const dplZoom = interpolate(frame, [EVENTS.dplStart, EVENTS.ctaStart], [1.0, 1.05], clamp);

  // Publish status pill
  const pubPillVisible =
    interpolate(frame, [EVENTS.publishStart + 4, EVENTS.publishStart + 14], [0, 1], clamp) *
    (1 - interpolate(frame, [pubMapFrame - 6, pubMapFrame + 6], [0, 1], clamp));
  const pubFlipped = spring({
    frame: Math.max(0, frame - pubFlipFrame),
    fps,
    config: { damping: 18, stiffness: 220 },
  });

  // DPL scope pills
  const dplPillsOpacity =
    interpolate(frame, [EVENTS.dplStart + 12, EVENTS.dplStart + 24], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.ctaStart - 10, EVENTS.ctaStart], [0, 1], clamp));

  // Final CTA card beneath lifted phone (still safely above captions & Reels UI!)
  const ctaCardOpacity = interpolate(frame, [EVENTS.ctaStart + 16, EVENTS.ctaStart + 32], [0, 1], clamp);

  const bgmGain =
    props.bgmVolume *
    interpolate(frame, [0, 18], [0.35, 1], clamp) *
    interpolate(frame, [Math.max(0, durationInFrames - 30), durationInFrames], [1, 0], clamp);

  const sfxFrames = [
    EVENTS.revealStart + 3,
    pubFlipFrame,
    EVENTS.dplStart + 10,
    EVENTS.ctaStart + 16,
  ].filter((f) => f >= 0 && f < durationInFrames - 10);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.paper,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <Audio src={staticFile(props.voiceoverAudio)} volume={1.0} />
      <Audio src={staticFile(props.bgmAudio)} volume={bgmGain} loop />
      {sfxFrames.map((f, idx) => (
        <Sequence key={`sfx-${idx}`} from={f} durationInFrames={20}>
          <Audio src={staticFile(props.sfxAudio)} volume={0.22} />
        </Sequence>
      ))}

      {/* Subtle architectural paper dots */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(31, 58, 43, 0.08) 1.2px, transparent 1.2px)',
          backgroundSize: '30px 30px',
          pointerEvents: 'none',
        }}
      />

      {/* Safe-zone vertical layout: top=155px (IG/TikTok header), bottom=465px (captions + bottom UI) */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '100%',
          height: '100%',
          padding: '155px 48px 470px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 24,
          boxSizing: 'border-box',
        }}
      >
        <ReelsHeadline beats={props.beats} currentMs={currentMs} frame={frame} fps={fps} />

        {/* Persistent Mobile Phone Stage */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 500,
              height: 1030,
              transform: `translateY(${phoneTranslateY}px) scale(${phoneScale})`,
              transformOrigin: '50% 50%',
              borderRadius: 50,
              padding: 13,
              backgroundColor: PALETTE.ink,
              boxShadow: '0 32px 80px rgba(24, 30, 26, 0.22)',
              display: 'flex',
              flexDirection: 'column',
              position: 'relative',
              boxSizing: 'border-box',
            }}
          >
            {/* Dynamic Island / Speaker Pill */}
            <div
              style={{
                position: 'absolute',
                top: 22,
                left: '50%',
                width: 112,
                height: 24,
                marginLeft: -56,
                borderRadius: 999,
                backgroundColor: PALETTE.ink,
                zIndex: 20,
              }}
            />

            {/* Real Mobile Screen: iOS Status Bar (keeps notch clear of navbar) + Viewport */}
            <div
              style={{
                flex: 1,
                borderRadius: 38,
                overflow: 'hidden',
                position: 'relative',
                backgroundColor: '#FFFFFF',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  height: 44,
                  backgroundColor: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingInline: 26,
                  fontSize: 13,
                  fontWeight: 700,
                  color: PALETTE.ink,
                  flexShrink: 0,
                  borderBottom: '1px solid rgba(24, 30, 26, 0.06)',
                }}
              >
                <span>09:41</span>
                <span style={{ fontSize: 11, letterSpacing: '0.02em', color: PALETTE.inkMuted }}>
                  5G · 100%
                </span>
              </div>
              <div style={{ flex: 1, position: 'relative', overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
              <PhoneScreenLayer src="reels/m-home.png" opacity={opHomeIntro} scale={homeZoom} />
              <PhoneScreenLayer src="reels/m-login.png" opacity={opLogin} scale={loginZoom} />
              <PhoneScreenLayer src="reels/m-calendar.png" opacity={opCalendar} scale={calZoom} />
              <PhoneScreenLayer src="reels/m-inventory.png" opacity={opInventory} scale={invZoom} />
              <PhoneScreenLayer src="reels/m-finance.png" opacity={opFinance} scale={finZoom} />
              <PhoneScreenLayer src="reels/m-gallery.png" opacity={opGallery} scale={galZoom} />
              <PhoneScreenLayer src="reels/m-geoportal.png" opacity={opGeoportal} scale={mapZoom} />
              <PhoneScreenLayer src="reels/m-dpl.png" opacity={opDpl} scale={dplZoom} />
              <PhoneScreenLayer src="reels/m-home.png" opacity={opCtaHome} scale={1.0} />

              {/* Soft paper dim veil during Hook beat */}
              {phoneDim > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: `rgba(246, 244, 238, ${phoneDim})`,
                    pointerEvents: 'none',
                  }}
                />
              )}

              {/* Beat 4 Inline Publication Toggle */}
              {pubPillVisible > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    left: 20,
                    right: 20,
                    bottom: 28,
                    opacity: pubPillVisible,
                    transform: `translateY(${interpolate(pubPillVisible, [0, 1], [18, 0], clamp)}px)`,
                    backgroundColor: PALETTE.surface,
                    border: `1.5px solid ${PALETTE.border}`,
                    borderRadius: 18,
                    padding: '14px 18px',
                    boxShadow: '0 16px 36px rgba(24, 30, 26, 0.18)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: 17, fontWeight: 600, color: PALETTE.inkMuted }}>
                    Status
                  </span>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 14px',
                      borderRadius: 999,
                      backgroundColor: pubFlipped > 0.5 ? PALETTE.forest : '#E8E5DC',
                      color: pubFlipped > 0.5 ? '#FFFFFF' : PALETTE.inkMuted,
                      fontSize: 17,
                      fontWeight: 700,
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        backgroundColor: pubFlipped > 0.5 ? '#86EFAC' : '#9CA3AF',
                      }}
                    />
                    <span>{pubFlipped > 0.5 ? 'Dipublikasikan' : 'Draft Internal'}</span>
                  </div>
                </div>
              )}

              {/* Beat 5 Inline DPL Boundary Pills */}
              {dplPillsOpacity > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    left: 18,
                    right: 18,
                    bottom: 24,
                    opacity: dplPillsOpacity,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      backgroundColor: PALETTE.forest,
                      color: '#FFFFFF',
                      padding: '12px 16px',
                      borderRadius: 14,
                      fontSize: 17,
                      fontWeight: 700,
                      textAlign: 'center',
                      boxShadow: '0 10px 24px rgba(31, 58, 43, 0.25)',
                    }}
                  >
                    Progres &amp; Milestone · Terbuka untuk DPL
                  </div>
                  <div
                    style={{
                      backgroundColor: '#FFFFFF',
                      color: PALETTE.ink,
                      border: `1.5px solid ${PALETTE.border}`,
                      padding: '12px 16px',
                      borderRadius: 14,
                      fontSize: 17,
                      fontWeight: 700,
                      textAlign: 'center',
                      boxShadow: '0 10px 24px rgba(24, 30, 26, 0.14)',
                    }}
                  >
                    Kas &amp; Arsip Internal · Tetap Terkunci
                  </div>
                </div>
              )}
              </div>
            </div>
          </div>

          {/* Beat 1 Scattered Friction Cards collapsing INTO the phone at Beat 2 */}
          <FrictionCardVertical
            index={0}
            title="Grup Chat Posko"
            tag="47 pesan baru"
            body="Jadwal piket dan tugas harian tenggelam di chat."
            baseX={-70}
            baseY={-250}
            baseRotate={-3}
            enterFrame={EVENTS.hookStart + 14}
            collapseStartFrame={EVENTS.revealStart - 4}
            collapseEndFrame={EVENTS.revealStart + 14}
            frame={frame}
            fps={fps}
          />
          <FrictionCardVertical
            index={1}
            title="Kas_Posko_FINAL.xlsx"
            tag="Selisih kas"
            body="Catatan belanja dan pemasukan tersebar di banyak file."
            baseX={65}
            baseY={-20}
            baseRotate={2.8}
            enterFrame={EVENTS.hookStart + 64}
            collapseStartFrame={EVENTS.revealStart - 4}
            collapseEndFrame={EVENTS.revealStart + 14}
            frame={frame}
            fps={fps}
          />
          <FrictionCardVertical
            index={2}
            title="Galeri Foto Lapangan"
            tag="Tersebar 12 HP"
            body="Dokumentasi kegiatan hilang saat menyusun laporan."
            baseX={-35}
            baseY={210}
            baseRotate={-2}
            enterFrame={EVENTS.hookStart + 114}
            collapseStartFrame={EVENTS.revealStart - 4}
            collapseEndFrame={EVENTS.revealStart + 14}
            frame={frame}
            fps={fps}
          />

          {/* Beat 6 End CTA Pill anchored cleanly below lifted phone & above captions */}
          {ctaCardOpacity > 0.01 && (
            <div
              style={{
                position: 'absolute',
                bottom: -14,
                left: 0,
                right: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                opacity: ctaCardOpacity,
                transform: `translateY(${interpolate(ctaCardOpacity, [0, 1], [16, 0], clamp)}px)`,
                zIndex: 18,
              }}
            >
              <div
                style={{
                  backgroundColor: PALETTE.forest,
                  color: '#FFFFFF',
                  padding: '15px 36px',
                  borderRadius: 999,
                  fontSize: 28,
                  fontWeight: 700,
                  letterSpacing: '0.01em',
                  boxShadow: '0 14px 32px rgba(31, 58, 43, 0.28)',
                }}
              >
                {props.ctaUrl}
              </div>
              <div style={{ fontSize: 19, fontWeight: 600, color: PALETTE.inkMuted }}>
                {props.identityLine}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Safe-zone mobile burned captions */}
      <ReelsCaptions captions={props.captions} currentMs={currentMs} />
    </AbsoluteFill>
  );
};
