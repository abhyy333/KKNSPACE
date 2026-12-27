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
import { DigitRoll } from '../components/DigitRoll';
import type { ExplainerBeat, ExplainerCaptionCue, ExplainerProps } from '../types';

/**
 * PublicShotcraftReels (1080x1920 @30fps)
 * Combines `video-shotcraft` tuned recipes + `explainer-video` single-spine narrative:
 *  - Shot 1 (hook): `radial-ripple-phone-chips` 4-layer out-of-phase sand ripples + titanium phone rise + clipped champagne sheen (Q4, Q5)
 *  - Shot 2 (village): 3D editorial perspective glide (`rotateY(-13deg->0)`) over real Pringgasela Selatan & Potensi photos (Q2, Q6)
 *  - Shot 3 (geoportal): Square upright dense map push-in + `DigitRoll` odometer (`7 Dusun`) (Q6)
 *  - Shot 4 (gallery): Real camera shutter flash (`click-camera.mp3` foley, S4) revealing real field photos (`Pertemuan dengan Karang Taruna`)
 *  - Shot 5 (team_timeline): Real 11-member team & roadmap + `DigitRoll` `45 Hari` badge
 *  - Shot 6 (cta): `outro-group-photo-launch` crane-in + 5 real cards flying in from 4 sides (`bezier(0.34,1.4,0.44,1)`) + 20 deterministic gold dust motes + letterpress `KKN SPACE` + `kknspace.vercel.app` CTA + >=1s hold (Q8, R1, Q11)
 *  - Declarative SFX table with AAC priming offset compensation (S1-S5)
 */

const PALETTE = {
  paper: '#F4EFE6',
  surface: '#FFFFFF',
  forest: '#1F3A2B',
  forestDeep: '#14271D',
  forestSoft: '#E6EFE9',
  gold: '#C79A4B',
  goldLight: '#E8CC8C',
  ink: '#181E1A',
  inkMuted: '#515E55',
  titanium: '#2A2D2A',
  titaniumRim: '#4A4F4A',
  border: 'rgba(31, 58, 43, 0.14)',
};

// From `RadialRipplePhoneChips.tsx`: 4 concentric warm sand discs, outer-to-inner, phase diff 1.7 rad
const RINGS = [
  { size: 2280, color: '#E2D8C7' },
  { size: 1760, color: '#EAE2D5' },
  { size: 1280, color: '#F1EBE0' },
  { size: 840, color: '#F7F3EC' },
].map((r, i) => ({ ...r, phase: i * 1.7 }));

// From `OutroGroupPhotoLaunch.tsx`: 20 deterministic champagne-gold dust motes (zero Math.random)
const DUST = Array.from({ length: 20 }, (_, i) => ({
  x: (i * 293 + 91) % 1080,
  y0: (i * 467 + 211) % 1920,
  rise: 0.55 + (i % 5) * 0.16,
  swayAmp: 10 + (i % 4) * 5,
  swayFreq: 0.024 + (i % 3) * 0.009,
  phase: (i * 0.83) % (Math.PI * 2),
  size: 3.2 + (i % 3) * 1.3,
  opacity: 0.42 + ((i * 7) % 5) * 0.09,
}));

// 5 representative real public portal cards for Launch Group-Photo Outro (Q8)
const OUTRO_CARDS = [
  {
    key: 'village',
    src: 'reels-public/pub-village-hero.png',
    w: 285,
    h: 390,
    cx: 215,
    cy: 465,
    rot: -5,
    dx: -420,
    dy: -160,
    cueOffset: 4,
  },
  {
    key: 'geoportal',
    src: 'reels-public/pub-geoportal.png',
    w: 280,
    h: 380,
    cx: 865,
    cy: 480,
    rot: 4.5,
    dx: 420,
    dy: -140,
    cueOffset: 8,
  },
  {
    key: 'survei',
    src: 'reels-public/pub-survei-detail.png',
    w: 295,
    h: 395,
    cx: 230,
    cy: 1275,
    rot: 3.5,
    dx: -400,
    dy: 220,
    cueOffset: 12,
  },
  {
    key: 'team',
    src: 'reels-public/pub-team.png',
    w: 285,
    h: 385,
    cx: 855,
    cy: 1265,
    rot: -4,
    dx: 400,
    dy: 220,
    cueOffset: 16,
  },
  {
    key: 'potensi',
    src: 'reels-public/pub-potensi.png',
    w: 325,
    h: 235,
    cx: 540,
    cy: 345,
    rot: -1.5,
    dx: 0,
    dy: -340,
    cueOffset: 20,
  },
];

const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1); // True overshoot from OutroGroupPhotoLaunch.tsx
const SNAPPY = Easing.bezier(0.22, 1, 0.36, 1);
const CRANE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const AAC_OFFSET_FRAMES = 1; // S5 output audio priming offset compensation (~1.2f @30fps)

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
    spokenEndMs: fallbackEnd - 220,
    endMs: fallbackEnd,
    durationMs: fallbackEnd - fallbackStart,
  };
}

const HEADLINES: Record<string, { line1: string; line2: string }> = {
  hook: { line1: 'Jelajahi KKN', line2: 'Pringgasela Selatan' },
  village: { line1: 'Profil & Potensi', line2: 'Desa Budaya Sasak' },
  geoportal: { line1: 'Geoportal Interaktif', line2: 'Tujuh Dusun Desa' },
  gallery: { line1: 'Galeri Dokumentasi', line2: 'Kegiatan Lapangan' },
  team_timeline: { line1: 'Tim Pengabdian', line2: '45 Hari Transparan' },
};

const EditorialHeadline: React.FC<{
  beats: ExplainerBeat[];
  currentMs: number;
  frame: number;
  fps: number;
  fadeOut: number;
}> = ({ beats, currentMs, frame, fps, fadeOut }) => {
  const active = beats.find((b) => currentMs >= b.startMs && currentMs < b.endMs);
  const cfg = active ? HEADLINES[active.id] : undefined;
  if (!cfg || fadeOut <= 0.01) return null;

  const localFrame = Math.max(0, frame - msToFrame(active!.startMs, fps));
  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 20, stiffness: 210, mass: 0.85 },
  });

  return (
    <div
      style={{
        height: 140,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        paddingInline: 56,
        textAlign: 'center',
        opacity: fadeOut,
      }}
    >
      <div
        style={{
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontSize: 58, // >=56px per Q11 phone legibility
          fontWeight: 700,
          letterSpacing: '-0.025em',
          lineHeight: 1.1,
          opacity: interpolate(enter, [0, 1], [0, 1], clamp),
          transform: `translateY(${interpolate(enter, [0, 1], [26, 0], clamp)}px)`,
        }}
      >
        <div style={{ color: PALETTE.ink }}>{cfg.line1}</div>
        <div style={{ color: PALETTE.forest }}>{cfg.line2}</div>
      </div>
    </div>
  );
};

const FloatingChip: React.FC<{
  enterFrame: number;
  exitFrame: number;
  side: -1 | 1;
  topPx: number;
  label: string;
  accentDigit?: string;
  accentSuffix?: string;
  frame: number;
  fps: number;
  totalFrames: number;
}> = ({
  enterFrame,
  exitFrame,
  side,
  topPx,
  label,
  accentDigit,
  accentSuffix,
  frame,
  fps,
  totalFrames,
}) => {
  if (frame < enterFrame - 1 || frame > exitFrame + 12) return null;
  const pop = spring({
    frame: Math.max(0, frame - enterFrame),
    fps,
    config: { damping: 13, stiffness: 190 }, // Exact RadialRipplePhoneChips overshoot
  });
  const out = interpolate(frame, [exitFrame, exitFrame + 10], [1, 0], clamp);
  const floatIn = interpolate(frame, [enterFrame + 14, enterFrame + 32], [0, 1], clamp);
  const floatY = Math.sin((frame / Math.max(1, totalFrames)) * Math.PI * 6 + side) * 7 * floatIn;
  const slideX = side * interpolate(pop, [0, 1], [-26, 0], clamp);

  return (
    <div
      style={{
        position: 'absolute',
        top: topPx,
        ...(side < 0 ? { left: 48 } : { right: 56 }),
        transform: `translate(${slideX}px, ${floatY}px) scale(${0.82 + 0.18 * pop})`,
        opacity: Math.min(1, pop * 2) * out,
        backgroundColor: '#FFFCF7',
        border: `1.5px solid ${PALETTE.border}`,
        borderRadius: 999,
        padding: '12px 22px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        boxShadow: '0 16px 36px rgba(24, 30, 26, 0.16), 0 2px 6px rgba(24, 30, 26, 0.08)',
        zIndex: 25,
      }}
    >
      <span
        style={{
          width: 14,
          height: 14,
          borderRadius: '50%',
          backgroundColor: PALETTE.forest,
          boxShadow: `0 0 0 4px ${PALETTE.forestSoft}`,
          flexShrink: 0,
        }}
      />
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 6,
          fontSize: 32, // >=32px Q11 auxiliary legibility
          fontWeight: 700,
          color: PALETTE.ink,
          letterSpacing: '-0.02em',
          lineHeight: 1.1,
          whiteSpace: 'nowrap',
        }}
      >
        {accentDigit ? (
          <>
            <DigitRoll value={accentDigit} delay={enterFrame} fontSize={34} color={PALETTE.forest} />
            {accentSuffix && <span>{accentSuffix}</span>}
          </>
        ) : (
          <span>{label}</span>
        )}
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
  hideAtOutro: boolean;
}> = ({ captions, currentMs, hideAtOutro }) => {
  if (hideAtOutro) return null;
  const active = captions.find((c) => currentMs >= c.startMs && currentMs <= c.endMs);
  if (!active) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: 64,
        right: 64,
        bottom: 325, // Safely above IG Reels & TikTok bottom UI bar
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        zIndex: 40,
      }}
    >
      <div
        style={{
          backgroundColor: 'rgba(20, 39, 29, 0.93)',
          color: '#FFFFFF',
          borderRadius: 18,
          padding: '15px 26px',
          maxWidth: 790, // Keeps >=145px clear on right side for Reels/TikTok buttons
          textAlign: 'center',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          fontSize: 34, // >=32px Q11
          fontWeight: 600,
          lineHeight: 1.26,
          letterSpacing: '-0.01em',
          boxShadow: '0 14px 34px rgba(20, 39, 29, 0.28)',
          border: '1px solid rgba(232, 204, 140, 0.22)',
        }}
      >
        {active.lines.map((line, idx) => (
          <div key={idx}>{line}</div>
        ))}
      </div>
    </div>
  );
};

export const PublicShotcraftReels: React.FC<ExplainerProps> = (props) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;
  const tNorm = frame / Math.max(1, durationInFrames - 1);

  const bHook = getBeat(props.beats, 'hook', 0, 4290);
  const bVillage = getBeat(props.beats, 'village', 4290, 8900);
  const bGeoportal = getBeat(props.beats, 'geoportal', 8900, 12050);
  const bGallery = getBeat(props.beats, 'gallery', 12050, 16840);
  const bTeam = getBeat(props.beats, 'team_timeline', 16840, 21120);
  const bCta = getBeat(props.beats, 'cta', 21120, 27117);

  const EVENTS = {
    hookStart: msToFrame(bHook.startMs, fps),
    villageStart: msToFrame(bVillage.startMs, fps),
    geoportalStart: msToFrame(bGeoportal.startMs, fps),
    galleryStart: msToFrame(bGallery.startMs, fps),
    teamStart: msToFrame(bTeam.startMs, fps),
    ctaStart: msToFrame(bCta.startMs, fps),
  };

  const villageMid =
    EVENTS.villageStart + Math.round((EVENTS.geoportalStart - EVENTS.villageStart) * 0.5);
  const galleryShutter =
    EVENTS.galleryStart + Math.round((EVENTS.teamStart - EVENTS.galleryStart) * 0.42);
  const teamMid = EVENTS.teamStart + Math.round((EVENTS.ctaStart - EVENTS.teamStart) * 0.5);

  // Main phone stage fades smoothly into Launch Group-Photo Outro at ctaStart
  const phoneStageOut = interpolate(
    frame,
    [EVENTS.ctaStart - 4, EVENTS.ctaStart + 10],
    [1, 0],
    clamp
  );

  // Shot 1 phone rise (RadialRipplePhoneChips: 0->24f snappy from +90px)
  const rise = interpolate(frame, [0, 24], [0, 1], { ...clamp, easing: SNAPPY });
  const phoneRiseY = (1 - rise) * 90;
  const phoneEnterOp = Math.min(1, rise * 2.2);

  // Shot 2 3D perspective glide (Q6: stylized tilt on Village hero, returns square on dense Geoportal!)
  const tiltIn = interpolate(
    frame,
    [EVENTS.villageStart, EVENTS.villageStart + 16],
    [0, 1],
    { ...clamp, easing: SNAPPY }
  );
  const tiltOut = interpolate(
    frame,
    [EVENTS.geoportalStart - 12, EVENTS.geoportalStart + 6],
    [1, 0],
    { ...clamp, easing: SNAPPY }
  );
  const rotY = -13 * tiltIn * tiltOut;
  const rotX = 4 * tiltIn * tiltOut;

  // Single-hero champagne-gold rim sheen on Shot 1 (strictly clipped inside borderRadius, Q4!)
  const sheenX = interpolate(frame, [26, 56], [-420, 620], { ...clamp, easing: SNAPPY });
  const sheenOp = interpolate(frame, [26, 34, 48, 56], [0, 0.34, 0.34, 0], clamp);

  // Shot 4 real camera shutter flash right at galleryShutter (synced to `click-camera.mp3`!)
  const shutterFlash = interpolate(
    frame,
    [galleryShutter - 1, galleryShutter + 1, galleryShutter + 8],
    [0, 0.85, 0],
    clamp
  );

  // Smooth cross-dissolves inside persistent phone
  const xf = 9;
  const opHome =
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
    (1 - interpolate(frame, [galleryShutter, galleryShutter + 3], [0, 1], clamp));
  const opSurveiDetail =
    interpolate(frame, [galleryShutter, galleryShutter + 3], [0, 1], clamp) *
    (1 - interpolate(frame, [EVENTS.teamStart, EVENTS.teamStart + xf], [0, 1], clamp));
  const opTeam =
    interpolate(frame, [EVENTS.teamStart, EVENTS.teamStart + xf], [0, 1], clamp) *
    (1 - interpolate(frame, [teamMid, teamMid + xf], [0, 1], clamp));
  const opTimeline = interpolate(frame, [teamMid, teamMid + xf], [0, 1], clamp);

  // Living gentle motion per screen
  const homeZoom = interpolate(frame, [0, EVENTS.villageStart], [1.0, 1.06], clamp);
  const vHeroZoom = interpolate(frame, [EVENTS.villageStart, villageMid], [1.0, 1.07], clamp);
  const potZoom = interpolate(frame, [villageMid, EVENTS.geoportalStart], [1.0, 1.06], clamp);
  const mapZoom = interpolate(frame, [EVENTS.geoportalStart, EVENTS.galleryStart], [1.0, 1.12], clamp);
  const galZoom = interpolate(frame, [EVENTS.galleryStart, galleryShutter], [1.0, 1.05], clamp);
  const surveiZoom = interpolate(frame, [galleryShutter, EVENTS.teamStart], [1.04, 1.09], clamp);
  const teamZoom = interpolate(frame, [EVENTS.teamStart, teamMid], [1.0, 1.05], clamp);
  const timeZoom = interpolate(frame, [teamMid, EVENTS.ctaStart], [1.0, 1.06], clamp);

  // Shot 6 (`outro-group-photo-launch`) local frame & choreography
  const outroFrame = frame - EVENTS.ctaStart;
  const outroActive = outroFrame >= -2;
  const outroIn = interpolate(outroFrame, [0, 10], [0, 1], clamp);
  const craneT = interpolate(outroFrame, [0, 36], [0, 1], { ...clamp, easing: CRANE_EASE });
  const outroPush = interpolate(
    outroFrame,
    [32, Math.max(33, durationInFrames - EVENTS.ctaStart)],
    [0, 1],
    { ...clamp, easing: Easing.inOut(Easing.cubic) }
  );
  const outroCamScale = 1.06 - 0.06 * craneT + 0.025 * outroPush;
  const outroCamTilt = 4.5 * (1 - craneT);
  const cardsRecede = interpolate(outroFrame, [32, 42], [0, 1], clamp);
  const stageGlow = interpolate(outroFrame, [30, 42, 54], [0, 0.55, 0.34], clamp);
  const ruleGrow = interpolate(outroFrame, [46, 58], [0, 1], { ...clamp, easing: CRANE_EASE });
  const ctaPillEnter = spring({
    frame: Math.max(0, outroFrame - 52),
    fps,
    config: { damping: 16, stiffness: 180 },
  });
  const brandLetters = 'KKN SPACE'.split('');

  // Declarative SFX Timeline (S1-S5: frame-pinned + AAC offset compensation)
  const sfxCues: { at: number; file: string; volume: number; dur?: number; note: string }[] = [
    { at: 2, file: 'audio/shotcraft/whoosh-big.mp3', volume: 0.24, note: 'Shot 1 phone rise' },
    { at: 28, file: 'audio/shotcraft/sparkle.mp3', volume: 0.2, note: 'Shot 1 single-hero sheen' },
    { at: EVENTS.villageStart, file: 'audio/shotcraft/transition-soft.mp3', volume: 0.24, note: 'Shot 2 3D village tilt' },
    { at: EVENTS.geoportalStart, file: 'audio/shotcraft/whoosh-fast.mp3', volume: 0.22, note: 'Shot 3 geoportal upright push' },
    { at: galleryShutter, file: 'audio/shotcraft/click-camera.mp3', volume: 0.45, note: 'Shot 4 shutter foley on real field photo' },
    { at: EVENTS.teamStart, file: 'audio/shotcraft/transition-snap.mp3', volume: 0.26, note: 'Shot 5 team & 45-hari reveal' },
    { at: EVENTS.teamStart + 16, file: 'audio/shotcraft/pop.mp3', volume: 0.24, note: 'Shot 5 45-hari chip pop' },
    // Shot 6 launch finale 3-beat Shotcraft phrase: riser -> impact -> sparkle
    { at: Math.max(0, EVENTS.ctaStart - 12), file: 'audio/shotcraft/riser-cine.mp3', volume: 0.24, dur: 46, note: 'Shot 6 outro riser' },
    { at: EVENTS.ctaStart + 34, file: 'audio/shotcraft/impact-cine.mp3', volume: 0.42, note: 'Shot 6 brand stamp impact' },
    { at: EVENTS.ctaStart + 50, file: 'audio/shotcraft/sparkle.mp3', volume: 0.24, note: 'Shot 6 rule & CTA sparkle' },
  ];

  // BGM envelope (duct cleanly under VO, swell subtly into launch outro, fade out last 24f)
  const bgmGain =
    props.bgmVolume *
    interpolate(frame, [0, 14], [0.3, 1], clamp) *
    interpolate(frame, [EVENTS.ctaStart, EVENTS.ctaStart + 24], [1.0, 1.35], clamp) *
    interpolate(frame, [Math.max(0, durationInFrames - 26), durationInFrames], [1, 0], clamp);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: PALETTE.paper,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {/* Audio Layer: Voiceover + Beat BGM (optional via bgmVolume) + Declarative Cinema SFX */}
      <Audio src={staticFile(props.voiceoverAudio)} volume={1.0} />
      {props.bgmVolume > 0 && <Audio src={staticFile(props.bgmAudio)} volume={bgmGain} loop />}
      {sfxCues.map((cue, idx) => {
        const from = Math.max(0, cue.at - AAC_OFFSET_FRAMES);
        if (from >= durationInFrames - 4) return null;
        return (
          <Sequence
            key={`sfx-${idx}`}
            from={from}
            durationInFrames={cue.dur ?? Math.min(60, durationInFrames - from)}
          >
            <Audio src={staticFile(cue.file)} volume={cue.volume} />
          </Sequence>
        );
      })}

      {/* 4-Layer Concentric Breathing Sand Ripples (RadialRipplePhoneChips recipe) */}
      <AbsoluteFill style={{ overflow: 'hidden', pointerEvents: 'none' }}>
        {RINGS.map((r, i) => {
          const s = 1 + Math.sin(tNorm * Math.PI * 2 * 1.5 + r.phase) * 0.055;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: r.size,
                height: r.size,
                marginLeft: -r.size / 2,
                marginTop: -r.size / 2,
                borderRadius: '50%',
                backgroundColor: r.color,
                border: '1.5px solid rgba(255, 252, 247, 0.65)',
                boxShadow: 'inset 0 2px 10px rgba(255, 255, 255, 0.35)',
                transform: `scale(${s})`,
              }}
            />
          );
        })}
        {/* Warm center soft radial lift behind phone */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(640px 640px at 50% 48%, rgba(255, 252, 247, 0.85), rgba(255, 252, 247, 0) 70%)',
          }}
        />
      </AbsoluteFill>

      {/* SHOTS 1-5: Persistent Titanium Phone Stage + Kinetic Headline + Floating Chips */}
      {phoneStageOut > 0.005 && (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            height: '100%',
            padding: '150px 48px 465px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 20,
            boxSizing: 'border-box',
            opacity: phoneStageOut,
          }}
        >
          <EditorialHeadline
            beats={props.beats}
            currentMs={currentMs}
            frame={frame}
            fps={fps}
            fadeOut={phoneStageOut}
          />

          <div
            style={{
              position: 'relative',
              flex: 1,
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              perspective: 1400,
            }}
          >
            {/* Titanium-Bezel Phone Frame with Grounded Multi-Layer Shadow */}
            <div
              style={{
                width: 492,
                height: 1016,
                transform: `translateY(${phoneRiseY}px) rotateY(${rotY}deg) rotateX(${rotX}deg)`,
                transformStyle: 'preserve-3d',
                opacity: phoneEnterOp,
                borderRadius: 54,
                padding: 14,
                background: `linear-gradient(155deg, ${PALETTE.titaniumRim} 0%, ${PALETTE.titanium} 38%, #151816 100%)`,
                boxShadow:
                  '0 4px 10px rgba(24, 30, 26, 0.14), 0 38px 76px -18px rgba(31, 58, 43, 0.24), 0 84px 130px -36px rgba(24, 30, 26, 0.22), inset 0 1px 1px rgba(255,255,255,0.28)',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
                boxSizing: 'border-box',
              }}
            >
              {/* Dynamic Island */}
              <div
                style={{
                  position: 'absolute',
                  top: 23,
                  left: '50%',
                  width: 112,
                  height: 24,
                  marginLeft: -56,
                  borderRadius: 999,
                  backgroundColor: '#121413',
                  zIndex: 24,
                }}
              />

              {/* Inner Screen Container (clipped border-radius for Q4 sheen rule!) */}
              <div
                style={{
                  flex: 1,
                  borderRadius: 40,
                  overflow: 'hidden',
                  position: 'relative',
                  backgroundColor: '#FFFFFF',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* iOS Status Bar keeping Dynamic Island clear of navbar */}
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
                  <span style={{ fontSize: 11, color: PALETTE.inkMuted }}>5G · 100%</span>
                </div>

                {/* Live Captured Mobile Screens */}
                <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                  <PhoneScreenLayer src="reels-public/pub-home.png" opacity={opHome} scale={homeZoom} />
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

                  {/* Shot 1 Single-Hero Champagne Sheen (clipped inside screen border-radius, Q4) */}
                  {sheenOp > 0.01 && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        pointerEvents: 'none',
                        opacity: sheenOp,
                        background: `linear-gradient(115deg, transparent ${sheenX}px, rgba(232, 204, 140, 0.72) ${sheenX + 70}px, rgba(255, 255, 255, 0.85) ${sheenX + 95}px, transparent ${sheenX + 165}px)`,
                        mixBlendMode: 'screen',
                      }}
                    />
                  )}

                  {/* Shot 4 Camera Shutter Flash synced to click-camera.mp3 */}
                  {shutterFlash > 0.01 && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        backgroundColor: `rgba(255, 253, 248, ${shutterFlash})`,
                        pointerEvents: 'none',
                        zIndex: 20,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Shotcraft Spring-Overshoot Feature Chips (resting cleanly over lower bezel, keeping top navbar unobstructed!) */}
            <FloatingChip
              enterFrame={EVENTS.hookStart + 24}
              exitFrame={EVENTS.villageStart - 8}
              side={-1}
              topPx={855}
              label="45 Hari"
              accentDigit="45"
              accentSuffix="Hari KKN"
              frame={frame}
              fps={fps}
              totalFrames={durationInFrames}
            />
            <FloatingChip
              enterFrame={EVENTS.villageStart + 14}
              exitFrame={EVENTS.geoportalStart - 8}
              side={1}
              topPx={855}
              label="Top 10 Desa Budaya"
              frame={frame}
              fps={fps}
              totalFrames={durationInFrames}
            />
            <FloatingChip
              enterFrame={EVENTS.geoportalStart + 10}
              exitFrame={EVENTS.galleryStart - 8}
              side={-1}
              topPx={855}
              label="7 Dusun"
              accentDigit="7"
              accentSuffix="Dusun Interaktif"
              frame={frame}
              fps={fps}
              totalFrames={durationInFrames}
            />
            <FloatingChip
              enterFrame={galleryShutter + 6}
              exitFrame={EVENTS.teamStart - 8}
              side={1}
              topPx={855}
              label="Album Foto Asli"
              frame={frame}
              fps={fps}
              totalFrames={durationInFrames}
            />
            <FloatingChip
              enterFrame={EVENTS.teamStart + 14}
              exitFrame={EVENTS.ctaStart - 8}
              side={-1}
              topPx={855}
              label="45 Hari"
              accentDigit="45"
              accentSuffix="Hari · 11 Tim"
              frame={frame}
              fps={fps}
              totalFrames={durationInFrames}
            />
          </div>
        </div>
      )}

      {/* SHOT 6: `outro-group-photo-launch` Launch-Event Finale (Q8, R1, Q11) */}
      {outroActive && (
        <AbsoluteFill style={{ opacity: outroIn, zIndex: 15, overflow: 'hidden' }}>
          {/* Crane-in Group-Photo Layer */}
          <AbsoluteFill
            style={{
              transform: `perspective(1400px) rotateX(${outroCamTilt}deg) scale(${outroCamScale})`,
              transformOrigin: '50% 48%',
            }}
          >
            {OUTRO_CARDS.map((card) => {
              if (outroFrame < card.cueOffset) return null;
              const t = interpolate(outroFrame, [card.cueOffset, card.cueOffset + 12], [0, 1], {
                ...clamp,
                easing: FLY_EASE,
              });
              const op = interpolate(outroFrame, [card.cueOffset, card.cueOffset + 4], [0, 1], clamp);
              const x = card.dx * (1 - t);
              const y = card.dy * (1 - t);
              const rot = card.rot * (2 - t);
              const sc = 1.12 - 0.12 * t;
              const land = interpolate(
                outroFrame,
                [card.cueOffset + 9, card.cueOffset + 12, card.cueOffset + 16],
                [0, 1, 0],
                clamp
              );
              const settledOp = op * (1 - 0.24 * cardsRecede);
              return (
                <div
                  key={card.key}
                  style={{
                    position: 'absolute',
                    left: card.cx - card.w / 2,
                    top: card.cy - card.h / 2,
                    width: card.w,
                    height: card.h,
                    borderRadius: 22,
                    overflow: 'hidden',
                    border: '2px solid rgba(255,255,255,0.85)',
                    transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${sc * (1 - 0.015 * land)})`,
                    opacity: settledOp,
                    boxShadow:
                      '0 20px 44px rgba(24, 30, 26, 0.20), 0 4px 10px rgba(24, 30, 26, 0.10)',
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <Img
                    src={staticFile(card.src)}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: 'top center',
                      display: 'block',
                    }}
                  />
                </div>
              );
            })}
          </AbsoluteFill>

          {/* Warm Radial Stage Glow behind Hero Brand Lockup */}
          <AbsoluteFill
            style={{
              background: `radial-gradient(660px 560px at 50% 48%, rgba(244, 239, 230, ${0.88 + stageGlow * 0.12}), rgba(244, 239, 230, ${0.58 * cardsRecede}) 56%, rgba(244, 239, 230, 0) 88%)`,
              pointerEvents: 'none',
            }}
          />

          {/* 20 Deterministic Champagne-Gold Dust Motes */}
          <AbsoluteFill style={{ pointerEvents: 'none' }}>
            {DUST.map((d, i) => {
              const y = (((d.y0 - outroFrame * d.rise * 2.2) % 1920) + 1920) % 1920;
              const x = d.x + Math.sin(outroFrame * d.swayFreq + d.phase) * d.swayAmp;
              const twinkle = 0.65 + 0.35 * Math.sin(outroFrame * 0.22 + d.phase * 3);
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
                    backgroundColor: PALETTE.goldLight,
                    boxShadow: `0 0 ${d.size * 3}px ${PALETTE.gold}`,
                    opacity: d.opacity * twinkle * cardsRecede,
                  }}
                />
              );
            })}
          </AbsoluteFill>

          {/* Centered Brand Lockup + Extending Gold Rule + Big Safe-Zone CTA Pill (R1 >=1s hold) */}
          <AbsoluteFill
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              paddingBottom: 150, // Keeps entire brand + CTA centered cleanly in IG Reels/TikTok safe zone
              paddingInline: 64,
              textAlign: 'center',
            }}
          >
            <div
              style={{
                backgroundColor: 'rgba(255, 252, 247, 0.94)',
                border: `1.5px solid rgba(31, 58, 43, 0.16)`,
                borderRadius: 34,
                padding: '44px 48px',
                boxShadow: '0 28px 72px rgba(24, 30, 26, 0.20)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 20,
                maxWidth: 820,
              }}
            >
              {/* Letterpress Wordmark */}
              <div
                style={{
                  display: 'flex',
                  fontFamily: 'Georgia, "Times New Roman", serif',
                  fontSize: 82,
                  fontWeight: 700,
                  letterSpacing: '0.03em',
                  color: PALETTE.forest,
                  lineHeight: 1.0,
                }}
              >
                {brandLetters.map((ch, idx) => {
                  const delay = 30 + idx * 1.6;
                  const lp = interpolate(outroFrame, [delay, delay + 9], [0, 1], {
                    ...clamp,
                    easing: SNAPPY,
                  });
                  return (
                    <span
                      key={idx}
                      style={{
                        display: 'inline-block',
                        minWidth: ch === ' ' ? 22 : undefined,
                        opacity: lp,
                        transform: `translateY(${(1 - lp) * 20}px) scale(${0.92 + 0.08 * lp})`,
                      }}
                    >
                      {ch}
                    </span>
                  );
                })}
              </div>

              {/* Champagne-Gold Extending Rule */}
              <div
                style={{
                  width: 340 * ruleGrow,
                  height: 3,
                  borderRadius: 999,
                  background: `linear-gradient(90deg, transparent, ${PALETTE.gold}, transparent)`,
                }}
              />

              {/* Identity Subtitle (>=32px Q11 legibility) */}
              <div
                style={{
                  fontSize: 32,
                  fontWeight: 600,
                  color: PALETTE.inkMuted,
                  lineHeight: 1.3,
                  opacity: ruleGrow,
                }}
              >
                45 Hari Pengabdian · Universitas Mataram
                <br />
                Desa Pringgasela Selatan 2026–2027
              </div>

              {/* High-Contrast CTA Pill (>=34px Q11) */}
              <div
                style={{
                  marginTop: 8,
                  backgroundColor: PALETTE.forest,
                  color: '#FFFFFF',
                  padding: '18px 44px',
                  borderRadius: 999,
                  fontSize: 36,
                  fontWeight: 700,
                  letterSpacing: '0.01em',
                  boxShadow: '0 16px 36px rgba(31, 58, 43, 0.30)',
                  opacity: ctaPillEnter,
                  transform: `scale(${0.86 + 0.14 * ctaPillEnter})`,
                }}
              >
                {props.ctaUrl}
              </div>
            </div>
          </AbsoluteFill>
        </AbsoluteFill>
      )}

      {/* Safe-zone mobile captions synced to exact dialog timestamps (clears before final 1.1s hold) */}
      <ReelsCaptions
        captions={props.captions}
        currentMs={currentMs}
        hideAtOutro={false}
      />
    </AbsoluteFill>
  );
};
