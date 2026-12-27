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
  forestTint: '#E6EFE9',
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

const HEADLINES: Record<string, { text: string; tone: 'tension' | 'forest' }> = {
  problem: { text: 'Operasional KKN sering tercecer', tone: 'tension' },
  stakes: { text: 'Laporan berat, transparansi terputus', tone: 'tension' },
  solution: { text: 'Satu ruang kendali digital', tone: 'forest' },
  how_workspace: { text: 'Masuk aman, kelola satu posko', tone: 'forest' },
  how_publish: { text: 'Satu klik ke portal publik', tone: 'forest' },
  how_dpl: { text: 'Pengawasan DPL tetap terproteksi', tone: 'forest' },
  payoff: { text: 'Terukur. Transparan. Terdokumentasi.', tone: 'forest' },
};

const KineticHeadline: React.FC<{
  beats: ExplainerBeat[];
  currentMs: number;
  frame: number;
  fps: number;
}> = ({ beats, currentMs, frame, fps }) => {
  const active =
    beats.find((b) => currentMs >= b.startMs && currentMs < b.endMs) ??
    beats[beats.length - 1];
  const cfg = (active && HEADLINES[active.id]) || {
    text: 'KKN SPACE',
    tone: 'forest' as const,
  };
  const localFrame = Math.max(0, frame - msToFrame(active?.startMs ?? 0, fps));
  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 24, stiffness: 210, mass: 0.9 },
  });
  const color = cfg.tone === 'tension' ? PALETTE.terracotta : PALETTE.ink;

  return (
    <div
      style={{
        height: 78,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontSize: 54,
          fontWeight: 700,
          letterSpacing: '-0.02em',
          color,
          opacity: interpolate(enter, [0, 1], [0, 1], clamp),
          transform: `translateY(${interpolate(enter, [0, 1], [28, 0], clamp)}px)`,
          textAlign: 'center',
          lineHeight: 1.15,
        }}
      >
        {cfg.text}
      </div>
    </div>
  );
};

const FrictionCard: React.FC<{
  title: string;
  body: string;
  tag: string;
  baseX: number;
  baseY: number;
  baseRotate: number;
  enterFrame: number;
  stakesFrame: number;
  collapseStartFrame: number;
  collapseEndFrame: number;
  frame: number;
  fps: number;
  index: number;
}> = ({
  title,
  body,
  tag,
  baseX,
  baseY,
  baseRotate,
  enterFrame,
  stakesFrame,
  collapseStartFrame,
  collapseEndFrame,
  frame,
  fps,
  index,
}) => {
  const appear = spring({
    frame: Math.max(0, frame - enterFrame),
    fps,
    config: { damping: 18, stiffness: 150 },
  });

  const collapseT = interpolate(
    frame,
    [collapseStartFrame, collapseEndFrame],
    [0, 1],
    { ...clamp, easing: Easing.inOut(Easing.cubic) }
  );

  // Subtle deterministic tension jitter only during stakes beat
  const stakesWeight =
    interpolate(frame, [stakesFrame, stakesFrame + 18], [0, 1], clamp) *
    (1 - collapseT);
  const jitterX = Math.sin((frame + index * 17) * 0.42) * 4 * stakesWeight;
  const jitterY = Math.cos((frame + index * 23) * 0.35) * 3 * stakesWeight;

  // Drift gently while floating before collapse
  const floatY = Math.sin((frame + index * 31) * 0.06) * 5 * (1 - collapseT);

  const x = interpolate(collapseT, [0, 1], [baseX, 0], clamp) + jitterX;
  const y =
    interpolate(appear, [0, 1], [baseY + 42, baseY], clamp) * (1 - collapseT) +
    floatY +
    jitterY;
  const scale =
    interpolate(appear, [0, 1], [0.88, 1], clamp) *
    interpolate(collapseT, [0, 0.85, 1], [1, 0.42, 0.08], clamp);
  const opacity =
    interpolate(appear, [0, 0.6], [0, 1], clamp) *
    interpolate(collapseT, [0.55, 1], [1, 0], clamp);
  const rotate = baseRotate * (1 - collapseT);

  if (opacity <= 0.01) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: 380,
        marginLeft: -190,
        marginTop: -72,
        transform: `translate(${x}px, ${y}px) rotate(${rotate}deg) scale(${scale})`,
        opacity,
        backgroundColor: PALETTE.surface,
        border: `1.5px solid rgba(180, 83, 42, 0.28)`,
        borderRadius: 16,
        padding: '18px 20px',
        boxShadow: '0 22px 48px rgba(24, 30, 26, 0.14)',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        zIndex: 12,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 8,
        }}
      >
        <span style={{ fontSize: 16, fontWeight: 700, color: PALETTE.ink }}>{title}</span>
        <span
          style={{
            fontSize: 12,
            fontWeight: 700,
            color: PALETTE.terracotta,
            backgroundColor: PALETTE.terracottaTint,
            padding: '3px 10px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
          }}
        >
          {tag}
        </span>
      </div>
      <div style={{ fontSize: 15, lineHeight: 1.45, color: PALETTE.inkMuted }}>{body}</div>
    </div>
  );
};

const ViewportScreen: React.FC<{
  src: string;
  opacity: number;
  scale?: number;
  translateX?: number;
  translateY?: number;
  objectPosition?: string;
}> = ({
  src,
  opacity,
  scale = 1,
  translateX = 0,
  translateY = 0,
  objectPosition = 'top center',
}) => {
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
          objectPosition,
          transform: `translate(${translateX}px, ${translateY}px) scale(${scale})`,
          transformOrigin: '50% 35%',
          display: 'block',
        }}
      />
    </div>
  );
};

const ExplainerCaptions: React.FC<{
  captions: ExplainerCaptionCue[];
  currentMs: number;
}> = ({ captions, currentMs }) => {
  const active = captions.find((c) => currentMs >= c.startMs && currentMs <= c.endMs);
  if (!active) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: 96,
        right: 96,
        bottom: 30,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 30,
      }}
    >
      <div
        style={{
          backgroundColor: 'rgba(24, 30, 26, 0.90)',
          color: '#FFFFFF',
          borderRadius: 14,
          padding: '12px 26px',
          maxWidth: 860,
          textAlign: 'center',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: 27,
          fontWeight: 500,
          lineHeight: 1.32,
          letterSpacing: '-0.005em',
          boxShadow: '0 10px 28px rgba(24, 30, 26, 0.22)',
        }}
      >
        {active.lines.map((line, idx) => (
          <div key={idx}>{line}</div>
        ))}
      </div>
    </div>
  );
};

export const ExplainerVideo: React.FC<ExplainerProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const bProblem = getBeat(props.beats, 'problem', 0, 8700);
  const bStakes = getBeat(props.beats, 'stakes', 8700, 17500);
  const bSolution = getBeat(props.beats, 'solution', 17500, 25500);
  const bWorkspace = getBeat(props.beats, 'how_workspace', 25500, 35600);
  const bPublish = getBeat(props.beats, 'how_publish', 35600, 45800);
  const bDpl = getBeat(props.beats, 'how_dpl', 45800, 54700);
  const bPayoff = getBeat(props.beats, 'payoff', 54700, 64600);

  const EVENTS = {
    problemStart: msToFrame(bProblem.startMs, fps),
    stakesStart: msToFrame(bStakes.startMs, fps),
    solutionStart: msToFrame(bSolution.startMs, fps),
    workspaceStart: msToFrame(bWorkspace.startMs, fps),
    publishStart: msToFrame(bPublish.startMs, fps),
    dplStart: msToFrame(bDpl.startMs, fps),
    payoffStart: msToFrame(bPayoff.startMs, fps),
  };

  // Persistent stage transform — ONE browser window stays on screen the entire film
  const solutionReveal = interpolate(
    frame,
    [EVENTS.solutionStart, EVENTS.solutionStart + 22],
    [0, 1],
    { ...clamp, easing: Easing.out(Easing.cubic) }
  );
  const payoffPullback = interpolate(
    frame,
    [EVENTS.payoffStart + 8, EVENTS.payoffStart + 36],
    [0, 1],
    { ...clamp, easing: Easing.inOut(Easing.cubic) }
  );

  const stageScale =
    interpolate(solutionReveal, [0, 1], [0.91, 1.0], clamp) *
    interpolate(payoffPullback, [0, 1], [1.0, 0.87], clamp);
  const stageTranslateY = interpolate(payoffPullback, [0, 1], [0, -34], clamp);
  const stageDimOverlay = interpolate(solutionReveal, [0, 1], [0.8, 0], clamp);

  // Beat 4 (how_workspace) internal 4-stage glide inside the SAME window
  const wsSpan = Math.max(1, EVENTS.publishStart - EVENTS.workspaceStart);
  const wsLoginEnd = EVENTS.workspaceStart + Math.round(wsSpan * 0.27);
  const wsCalEnd = EVENTS.workspaceStart + Math.round(wsSpan * 0.56);
  const wsQrEnd = EVENTS.workspaceStart + Math.round(wsSpan * 0.79);

  // Beat 5 (how_publish) status toggle flip -> gallery -> 7-dusun geoportal
  const pubSpan = Math.max(1, EVENTS.dplStart - EVENTS.publishStart);
  const pubFlipFrame = EVENTS.publishStart + Math.round(pubSpan * 0.24);
  const pubMapFrame = EVENTS.publishStart + Math.round(pubSpan * 0.56);

  // Determine URL bar text continuously from frame
  let urlLabel = 'kknspace.vercel.app';
  if (frame >= EVENTS.workspaceStart && frame < wsLoginEnd) {
    urlLabel = 'kknspace.vercel.app/auth/login';
  } else if (frame >= wsLoginEnd && frame < wsCalEnd) {
    urlLabel = 'kknspace.vercel.app/workspace/documentation';
  } else if (frame >= wsCalEnd && frame < wsQrEnd) {
    urlLabel = 'kknspace.vercel.app/workspace/inventory';
  } else if (frame >= wsQrEnd && frame < EVENTS.publishStart) {
    urlLabel = 'kknspace.vercel.app/workspace/finance';
  } else if (frame >= EVENTS.publishStart && frame < pubMapFrame) {
    urlLabel = 'kknspace.vercel.app/dokumentasi';
  } else if (frame >= pubMapFrame && frame < EVENTS.dplStart) {
    urlLabel = 'kknspace.vercel.app/profil-desa/wilayah';
  } else if (frame >= EVENTS.dplStart && frame < EVENTS.payoffStart) {
    urlLabel = 'kknspace.vercel.app/workspace · Peran DPL';
  }

  // Smooth cross-dissolve weights for each real screenshot inside the single stage
  const xf = 12;
  const opHomeIntro =
    1 - interpolate(frame, [EVENTS.workspaceStart, EVENTS.workspaceStart + xf], [0, 1], clamp);
  const opLogin =
    interpolate(frame, [EVENTS.workspaceStart, EVENTS.workspaceStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [wsLoginEnd, wsLoginEnd + xf], [0, 1], clamp));
  const opCalendar =
    interpolate(frame, [wsLoginEnd, wsLoginEnd + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [wsCalEnd, wsCalEnd + xf], [0, 1], clamp));
  const opQr =
    interpolate(frame, [wsCalEnd, wsCalEnd + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [wsQrEnd, wsQrEnd + xf], [0, 1], clamp));
  const opFinance =
    interpolate(frame, [wsQrEnd, wsQrEnd + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.publishStart, EVENTS.publishStart + xf], [0, 1], clamp));
  const opGallery =
    interpolate(frame, [EVENTS.publishStart, EVENTS.publishStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [pubMapFrame, pubMapFrame + xf], [0, 1], clamp));
  const opGeoportal =
    interpolate(frame, [pubMapFrame, pubMapFrame + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.dplStart, EVENTS.dplStart + xf], [0, 1], clamp));
  const opDpl =
    interpolate(frame, [EVENTS.dplStart, EVENTS.dplStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.payoffStart, EVENTS.payoffStart + xf], [0, 1], clamp));
  const opPayoffHome = interpolate(
    frame,
    [EVENTS.payoffStart, EVENTS.payoffStart + xf],
    [0, 1],
    clamp
  );

  // Subtle alive camera motion on each viewport layer (never static slides)
  const homeZoom = interpolate(
    frame,
    [EVENTS.solutionStart, EVENTS.workspaceStart],
    [1.0, 1.07],
    clamp
  );
  const loginZoom = interpolate(
    frame,
    [EVENTS.workspaceStart, wsLoginEnd],
    [1.04, 1.12],
    clamp
  );
  const calZoom = interpolate(frame, [wsLoginEnd, wsCalEnd], [1.0, 1.06], clamp);
  const qrZoom = interpolate(frame, [wsCalEnd, wsQrEnd], [1.02, 1.09], clamp);
  const finZoom = interpolate(frame, [wsQrEnd, EVENTS.publishStart], [1.0, 1.06], clamp);
  const galZoom = interpolate(frame, [EVENTS.publishStart, pubMapFrame], [1.0, 1.06], clamp);
  const mapZoom = interpolate(frame, [pubMapFrame, EVENTS.dplStart], [1.02, 1.12], clamp);
  const dplZoom = interpolate(frame, [EVENTS.dplStart, EVENTS.payoffStart], [1.0, 1.06], clamp);

  // Publish toggle animation inside Beat 5
  const pubPillVisible =
    interpolate(frame, [EVENTS.publishStart + 4, EVENTS.publishStart + 14], [0, 1], clamp) *
    (1 - interpolate(frame, [pubMapFrame - 8, pubMapFrame + 6], [0, 1], clamp));
  const pubToggleProgress = spring({
    frame: Math.max(0, frame - pubFlipFrame),
    fps,
    config: { damping: 18, stiffness: 220 },
  });

  // DPL scope pill inside Beat 6
  const dplCalloutOpacity =
    interpolate(frame, [EVENTS.dplStart + 16, EVENTS.dplStart + 28], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.payoffStart - 12, EVENTS.payoffStart], [0, 1], clamp));

  // Stakes consequence callouts inside Beat 2
  const stakesCalloutOpacity =
    interpolate(frame, [EVENTS.stakesStart + 8, EVENTS.stakesStart + 22], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.solutionStart - 4, EVENTS.solutionStart + 10], [0, 1], clamp));

  // Payoff CTA strip below pulled-back persistent window
  const payoffCtaOpacity = interpolate(
    frame,
    [EVENTS.payoffStart + 22, EVENTS.payoffStart + 40],
    [0, 1],
    clamp
  );

  // BGM fade out on final 35 frames
  const bgmGain =
    props.bgmVolume *
    interpolate(frame, [0, 20], [0.3, 1], clamp) *
    interpolate(frame, [Math.max(0, durationInFrames - 35), durationInFrames], [1, 0], clamp);

  const sfxFrames = [
    EVENTS.solutionStart + 4,
    pubFlipFrame,
    EVENTS.dplStart + 14,
    EVENTS.payoffStart + 20,
  ].filter((f) => f >= 0 && f < durationInFrames - 10);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.paper,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {/* Audio Mix: Voiceover + gentle BGM + purposeful mechanism SFX */}
      <Audio src={staticFile(props.voiceoverAudio)} volume={1.0} />
      <Audio src={staticFile(props.bgmAudio)} volume={bgmGain} loop />
      {sfxFrames.map((f, idx) => (
        <Sequence key={`sfx-${idx}`} from={f} durationInFrames={20}>
          <Audio src={staticFile(props.sfxAudio)} volume={0.22} />
        </Sequence>
      ))}

      {/* Subtle architectural paper grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(31, 58, 43, 0.07) 1px, transparent 1px)',
          backgroundSize: '30px 30px',
          pointerEvents: 'none',
        }}
      />

      {/* Main vertical layout: concise kinetic headline + dominant persistent stage + caption band */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          width: '100%',
          height: '100%',
          padding: '28px 96px 118px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 16,
          boxSizing: 'border-box',
        }}
      >
        <KineticHeadline beats={props.beats} currentMs={currentMs} frame={frame} fps={fps} />

        {/* Persistent Single Stage (~80% frame width, ~72% height) */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            width: '100%',
            maxWidth: 1520,
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              transform: `translateY(${stageTranslateY}px) scale(${stageScale})`,
              transformOrigin: '50% 50%',
              borderRadius: 22,
              overflow: 'hidden',
              border: `1.5px solid ${PALETTE.border}`,
              backgroundColor: PALETTE.surface,
              boxShadow: '0 28px 72px rgba(24, 30, 26, 0.14)',
              display: 'flex',
              flexDirection: 'column',
              position: 'relative',
            }}
          >
            {/* Minimal URL Top Bar */}
            <div
              style={{
                height: 42,
                backgroundColor: '#F1EFE9',
                borderBottom: `1px solid ${PALETTE.border}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingInline: 18,
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#CFCBC1' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#CFCBC1' }} />
                <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#CFCBC1' }} />
              </div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: PALETTE.forest,
                  backgroundColor: '#FFFFFF',
                  padding: '4px 18px',
                  borderRadius: 999,
                  border: `1px solid ${PALETTE.border}`,
                }}
              >
                {urlLabel}
              </div>
              <div style={{ width: 44 }} />
            </div>

            {/* Viewport Content Layer */}
            <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
              <ViewportScreen src="explainer/home-hero.png" opacity={opHomeIntro} scale={homeZoom} />
              <ViewportScreen
                src="explainer/login-filled.png"
                opacity={opLogin}
                scale={loginZoom}
                objectPosition="center center"
              />
              <ViewportScreen
                src="explainer/calendar-docs-calendar.png"
                opacity={opCalendar}
                scale={calZoom}
              />
              <ViewportScreen
                src="explainer/inventory-qr-qr-result.png"
                opacity={opQr}
                scale={qrZoom}
              />
              <ViewportScreen
                src="explainer/finance-overview.png"
                opacity={opFinance}
                scale={finZoom}
              />
              <ViewportScreen
                src="explainer/programs-docs-gallery.png"
                opacity={opGallery}
                scale={galZoom}
              />
              <ViewportScreen
                src="explainer/village-territory.png"
                opacity={opGeoportal}
                scale={mapZoom}
                objectPosition="center center"
              />
              <ViewportScreen
                src="explainer/dpl-review-dashboard.png"
                opacity={opDpl}
                scale={dplZoom}
              />
              <ViewportScreen
                src="explainer/home-hero.png"
                opacity={opPayoffHome}
                scale={1.0}
              />

              {/* Soft paper veil during Problem/Stakes beats before Solution snaps in */}
              {stageDimOverlay > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: `rgba(246, 244, 238, ${stageDimOverlay})`,
                    pointerEvents: 'none',
                  }}
                />
              )}

              {/* Beat 5 Inline Publication Switch (Mechanism focus) */}
              {pubPillVisible > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    right: 34,
                    bottom: 30,
                    opacity: pubPillVisible,
                    transform: `translateY(${interpolate(pubPillVisible, [0, 1], [16, 0], clamp)}px)`,
                    backgroundColor: PALETTE.surface,
                    border: `1.5px solid ${PALETTE.border}`,
                    borderRadius: 16,
                    padding: '14px 20px',
                    boxShadow: '0 18px 40px rgba(24, 30, 26, 0.16)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                  }}
                >
                  <span style={{ fontSize: 15, fontWeight: 600, color: PALETTE.inkMuted }}>
                    Status Dokumentasi
                  </span>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '6px 14px',
                      borderRadius: 999,
                      backgroundColor:
                        pubToggleProgress > 0.5 ? PALETTE.forest : '#E8E5DC',
                      color: pubToggleProgress > 0.5 ? '#FFFFFF' : PALETTE.inkMuted,
                      fontSize: 15,
                      fontWeight: 700,
                    }}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        backgroundColor: pubToggleProgress > 0.5 ? '#86EFAC' : '#9CA3AF',
                      }}
                    />
                    <span>{pubToggleProgress > 0.5 ? 'Dipublikasikan' : 'Draft Internal'}</span>
                  </div>
                </div>
              )}

              {/* Beat 6 Inline DPL Access Boundary Indicator */}
              {dplCalloutOpacity > 0.01 && (
                <div
                  style={{
                    position: 'absolute',
                    right: 32,
                    bottom: 28,
                    opacity: dplCalloutOpacity,
                    display: 'flex',
                    gap: 12,
                  }}
                >
                  <div
                    style={{
                      backgroundColor: PALETTE.forest,
                      color: '#FFFFFF',
                      padding: '10px 18px',
                      borderRadius: 12,
                      fontSize: 15,
                      fontWeight: 600,
                      boxShadow: '0 12px 28px rgba(31, 58, 43, 0.25)',
                    }}
                  >
                    Progres &amp; Milestone · Terbuka untuk DPL
                  </div>
                  <div
                    style={{
                      backgroundColor: '#FFFFFF',
                      color: PALETTE.ink,
                      border: `1.5px solid ${PALETTE.border}`,
                      padding: '10px 18px',
                      borderRadius: 12,
                      fontSize: 15,
                      fontWeight: 600,
                      boxShadow: '0 12px 28px rgba(24, 30, 26, 0.12)',
                    }}
                  >
                    Kas &amp; Arsip Internal · Terlindungi
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Beat 1 & 2 Scattered Friction Artifacts that collapse INTO the window at Beat 3 */}
          <FrictionCard
            index={0}
            title="Grup Chat Posko"
            tag="47 pesan baru"
            body="Jadwal piket dan tugas harian tenggelam di percakapan grup."
            baseX={-370}
            baseY={-110}
            baseRotate={-3.5}
            enterFrame={EVENTS.problemStart + 18}
            stakesFrame={EVENTS.stakesStart}
            collapseStartFrame={EVENTS.solutionStart - 4}
            collapseEndFrame={EVENTS.solutionStart + 16}
            frame={frame}
            fps={fps}
          />
          <FrictionCard
            index={1}
            title="Kas_Posko_FINAL_v3.xlsx"
            tag="Selisih kas"
            body="Catatan pemasukan dan nota belanja terpisah di file berbeda."
            baseX={365}
            baseY={-45}
            baseRotate={3.0}
            enterFrame={EVENTS.problemStart + 72}
            stakesFrame={EVENTS.stakesStart}
            collapseStartFrame={EVENTS.solutionStart - 4}
            collapseEndFrame={EVENTS.solutionStart + 16}
            frame={frame}
            fps={fps}
          />
          <FrictionCard
            index={2}
            title="Galeri Foto Lapangan"
            tag="Tersebar di 12 HP"
            body="Dokumentasi kegiatan sulit dicari kembali saat penyusunan laporan."
            baseX={-40}
            baseY={140}
            baseRotate={-1.5}
            enterFrame={EVENTS.problemStart + 128}
            stakesFrame={EVENTS.stakesStart}
            collapseStartFrame={EVENTS.solutionStart - 4}
            collapseEndFrame={EVENTS.solutionStart + 16}
            frame={frame}
            fps={fps}
          />

          {/* Beat 2 Consequence Strip (clean, crisp, fades as Solution absorbs cards) */}
          {stakesCalloutOpacity > 0.01 && (
            <div
              style={{
                position: 'absolute',
                bottom: 22,
                display: 'flex',
                gap: 16,
                opacity: stakesCalloutOpacity,
                zIndex: 14,
              }}
            >
              <div
                style={{
                  backgroundColor: PALETTE.terracotta,
                  color: '#FFFFFF',
                  padding: '10px 20px',
                  borderRadius: 999,
                  fontSize: 16,
                  fontWeight: 700,
                }}
              >
                Pertanggungjawaban tertunda
              </div>
              <div
                style={{
                  backgroundColor: PALETTE.surface,
                  color: PALETTE.terracotta,
                  border: `1.5px solid rgba(180, 83, 42, 0.35)`,
                  padding: '10px 20px',
                  borderRadius: 999,
                  fontSize: 16,
                  fontWeight: 700,
                }}
              >
                Warga kesulitan memantau progres
              </div>
            </div>
          )}

          {/* Beat 7 End Card CTA Bar anchored cleanly beneath pulled-back window */}
          {payoffCtaOpacity > 0.01 && (
            <div
              style={{
                position: 'absolute',
                bottom: 6,
                left: 0,
                right: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 24,
                opacity: payoffCtaOpacity,
                transform: `translateY(${interpolate(payoffCtaOpacity, [0, 1], [16, 0], clamp)}px)`,
                zIndex: 16,
              }}
            >
              <div
                style={{
                  fontSize: 19,
                  fontWeight: 600,
                  color: PALETTE.inkMuted,
                }}
              >
                {props.identityLine}
              </div>
              <div
                style={{
                  backgroundColor: PALETTE.forest,
                  color: '#FFFFFF',
                  padding: '12px 28px',
                  borderRadius: 999,
                  fontSize: 20,
                  fontWeight: 700,
                  letterSpacing: '0.01em',
                  boxShadow: '0 12px 28px rgba(31, 58, 43, 0.25)',
                }}
              >
                {props.ctaUrl}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Burned-in synced captions (<=2 lines, <=42 chars/line, inside safe area) */}
      <ExplainerCaptions captions={props.captions} currentMs={currentMs} />
    </AbsoluteFill>
  );
};
