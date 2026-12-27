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
  forestTint: '#E8F0EB',
  ink: '#181E1A',
  inkMuted: '#4F5D54',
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

const HEADLINES: Record<string, { line1: string; line2: string }> = {
  hook: { line1: 'Jelajahi KKN', line2: 'Pringgasela Selatan' },
  village: { line1: 'Profil & Potensi', line2: 'Desa Budaya Sasak' },
  geoportal: { line1: 'Geoportal Interaktif', line2: 'Tujuh Dusun Desa' },
  gallery: { line1: 'Galeri Dokumentasi', line2: 'Kegiatan Lapangan' },
  team_timeline: { line1: 'Tim Pengabdian', line2: '& Roadmap 45 Hari' },
  cta: { line1: 'Portal Transparansi', line2: 'KKN Universitas Mataram' },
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
    line2: 'Desa Pringgasela Selatan',
  };
  const localFrame = Math.max(0, frame - msToFrame(active?.startMs ?? 0, fps));
  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 22, stiffness: 210, mass: 0.9 },
  });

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
          opacity: interpolate(enter, [0, 1], [0, 1], clamp),
          transform: `translateY(${interpolate(enter, [0, 1], [24, 0], clamp)}px)`,
        }}
      >
        <div style={{ color: PALETTE.ink }}>{cfg.line1}</div>
        <div style={{ color: PALETTE.forest }}>{cfg.line2}</div>
      </div>
    </div>
  );
};

const PhoneScreenLayer: React.FC<{
  src: string;
  opacity: number;
  scale?: number;
  translateY?: number;
  objectPosition?: string;
}> = ({ src, opacity, scale = 1, translateY = 0, objectPosition = 'top center' }) => {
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
          transform: `translateY(${translateY}px) scale(${scale})`,
          transformOrigin: '50% 35%',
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
          maxWidth: 780, // Keeps >=150px clear on right side for Reels/TikTok buttons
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

export const PublicReelsVideo: React.FC<ExplainerProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const bHook = getBeat(props.beats, 'hook', 0, 8200);
  const bVillage = getBeat(props.beats, 'village', 8200, 17800);
  const bGeoportal = getBeat(props.beats, 'geoportal', 17800, 27000);
  const bGallery = getBeat(props.beats, 'gallery', 27000, 36800);
  const bTeam = getBeat(props.beats, 'team_timeline', 36800, 46600);
  const bCta = getBeat(props.beats, 'cta', 46600, 56000);

  const EVENTS = {
    hookStart: msToFrame(bHook.startMs, fps),
    villageStart: msToFrame(bVillage.startMs, fps),
    geoportalStart: msToFrame(bGeoportal.startMs, fps),
    galleryStart: msToFrame(bGallery.startMs, fps),
    teamStart: msToFrame(bTeam.startMs, fps),
    ctaStart: msToFrame(bCta.startMs, fps),
  };

  // Smooth entrance & final CTA lift on ONE persistent phone stage
  const phoneEnter = spring({
    frame,
    fps,
    config: { damping: 22, stiffness: 150 },
  });
  const ctaLiftT = interpolate(frame, [EVENTS.ctaStart + 8, EVENTS.ctaStart + 32], [0, 1], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });

  const phoneScale =
    interpolate(phoneEnter, [0, 1], [0.94, 1.0], clamp) *
    interpolate(ctaLiftT, [0, 1], [1.0, 0.87], clamp);
  const phoneTranslateY =
    interpolate(phoneEnter, [0, 1], [28, 0], clamp) +
    interpolate(ctaLiftT, [0, 1], [0, -54], clamp);

  // Mid-beat swaps for photo-rich variety inside the same phone
  const villageMid = EVENTS.villageStart + Math.round((EVENTS.geoportalStart - EVENTS.villageStart) * 0.52);
  const galleryMid = EVENTS.galleryStart + Math.round((EVENTS.teamStart - EVENTS.galleryStart) * 0.45);
  const teamMid = EVENTS.teamStart + Math.round((EVENTS.ctaStart - EVENTS.teamStart) * 0.52);

  const xf = 12;
  const opHomeIntro =
    1 - interpolate(frame, [EVENTS.villageStart, EVENTS.villageStart + xf], [0, 1], clamp);
  const opVillageHero =
    interpolate(frame, [EVENTS.villageStart, EVENTS.villageStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [villageMid, villageMid + xf], [0, 1], clamp));
  const opPotensi =
    interpolate(frame, [villageMid, villageMid + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.geoportalStart, EVENTS.geoportalStart + xf], [0, 1], clamp));
  const opGeoportal =
    interpolate(frame, [EVENTS.geoportalStart, EVENTS.geoportalStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.galleryStart, EVENTS.galleryStart + xf], [0, 1], clamp));
  const opGalleryList =
    interpolate(frame, [EVENTS.galleryStart, EVENTS.galleryStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [galleryMid, galleryMid + xf], [0, 1], clamp));
  const opSurveiDetail =
    interpolate(frame, [galleryMid, galleryMid + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.teamStart, EVENTS.teamStart + xf], [0, 1], clamp));
  const opTeam =
    interpolate(frame, [EVENTS.teamStart, EVENTS.teamStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [teamMid, teamMid + xf], [0, 1], clamp));
  const opTimeline =
    interpolate(frame, [teamMid, teamMid + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.ctaStart, EVENTS.ctaStart + xf], [0, 1], clamp));
  const opCtaHome = interpolate(frame, [EVENTS.ctaStart, EVENTS.ctaStart + xf], [0, 1], clamp);

  // Subtle living motion across every screen
  const homeZoom = interpolate(frame, [EVENTS.hookStart, EVENTS.villageStart], [1.0, 1.07], clamp);
  const vHeroZoom = interpolate(frame, [EVENTS.villageStart, villageMid], [1.0, 1.07], clamp);
  const potZoom = interpolate(frame, [villageMid, EVENTS.geoportalStart], [1.0, 1.06], clamp);
  const mapZoom = interpolate(frame, [EVENTS.geoportalStart, EVENTS.galleryStart], [1.0, 1.11], clamp);
  const galZoom = interpolate(frame, [EVENTS.galleryStart, galleryMid], [1.0, 1.05], clamp);
  const surveiZoom = interpolate(frame, [galleryMid, EVENTS.teamStart], [1.0, 1.07], clamp);
  const teamZoom = interpolate(frame, [EVENTS.teamStart, teamMid], [1.0, 1.05], clamp);
  const timeZoom = interpolate(frame, [teamMid, EVENTS.ctaStart], [1.0, 1.06], clamp);

  // Final CTA card beneath lifted phone
  const ctaCardOpacity = interpolate(frame, [EVENTS.ctaStart + 14, EVENTS.ctaStart + 30], [0, 1], clamp);

  const bgmGain =
    props.bgmVolume *
    interpolate(frame, [0, 18], [0.35, 1], clamp) *
    interpolate(frame, [Math.max(0, durationInFrames - 30), durationInFrames], [1, 0], clamp);

  const sfxFrames = [
    EVENTS.villageStart + 2,
    EVENTS.geoportalStart + 2,
    EVENTS.galleryStart + 2,
    EVENTS.teamStart + 2,
    EVENTS.ctaStart + 14,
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
          <Audio src={staticFile(props.sfxAudio)} volume={0.18} />
        </Sequence>
      ))}

      {/* Architectural paper dot grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(31, 58, 43, 0.08) 1.2px, transparent 1.2px)',
          backgroundSize: '30px 30px',
          pointerEvents: 'none',
        }}
      />

      {/* Safe-zone vertical layout: top=155px (IG/TikTok header), bottom=470px (captions + bottom UI) */}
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

        {/* Persistent Mobile Phone Stage — 100% Real Live Public Portal Pages */}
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
            {/* Dynamic Island Pill */}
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

            {/* Screen container with iOS status bar clearing the notch */}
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
                <PhoneScreenLayer src="reels-public/pub-home.png" opacity={opHomeIntro} scale={homeZoom} />
                <PhoneScreenLayer
                  src="reels-public/pub-village-hero.png"
                  opacity={opVillageHero}
                  scale={vHeroZoom}
                  objectPosition="center center"
                />
                <PhoneScreenLayer
                  src="reels-public/pub-potensi.png"
                  opacity={opPotensi}
                  scale={potZoom}
                />
                <PhoneScreenLayer
                  src="reels-public/pub-geoportal.png"
                  opacity={opGeoportal}
                  scale={mapZoom}
                  objectPosition="center center"
                />
                <PhoneScreenLayer
                  src="reels-public/pub-gallery.png"
                  opacity={opGalleryList}
                  scale={galZoom}
                />
                <PhoneScreenLayer
                  src="reels-public/pub-survei-detail.png"
                  opacity={opSurveiDetail}
                  scale={surveiZoom}
                />
                <PhoneScreenLayer
                  src="reels-public/pub-team.png"
                  opacity={opTeam}
                  scale={teamZoom}
                />
                <PhoneScreenLayer
                  src="reels-public/pub-timeline.png"
                  opacity={opTimeline}
                  scale={timeZoom}
                />
                <PhoneScreenLayer
                  src="reels-public/pub-home.png"
                  opacity={opCtaHome}
                  scale={1.0}
                />
              </div>
            </div>
          </div>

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
