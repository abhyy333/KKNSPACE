import React from 'react';
import { Composition } from 'remotion';
import { WebsiteDemo } from './compositions/WebsiteDemo';
import { ExplainerVideo } from './compositions/ExplainerVideo';
import { ReelsVideo } from './compositions/ReelsVideo';
import { PublicReelsVideo } from './compositions/PublicReelsVideo';
import { PublicShotcraftReels } from './compositions/PublicShotcraftReels';
import { Story3DVideo } from './compositions/Story3DVideo';
import {
  DemoPropsSchema,
  ExplainerPropsSchema,
  Story3DPropsSchema,
  type DemoProps,
  type ExplainerProps,
  type Story3DProps,
} from './types';
import { STORY3D_TOTAL } from './story3d/timeline';
import defaultStory3DProps from '../story3d-props.json';

const DEFAULT_PROPS: DemoProps = {
  brandName: 'KKN SPACE',
  brandSubtitle: 'KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027',
  accentColor: '#23382B',
  surfaceColor: '#F7F5F0',
  inkColor: '#1C221E',
  bgmVolume: 0.14,
  captions: [],
  scenes: [
    {
      id: 'home',
      eyebrow: 'Portal Publik',
      headline: 'KKN Universitas Mataram di Desa Pringgasela Selatan',
      subline: 'Portal resmi program kerja, geoportal tujuh dusun, dan dokumentasi lapangan.',
      screenshot: 'captures/home.png',
      durationInFrames: 120,
      camera: [
        { atProgress: 0, scale: 1.0, focusX: 0.5, focusY: 0.35 },
        { atProgress: 0.5, scale: 1.15, focusX: 0.5, focusY: 0.45 },
        { atProgress: 1, scale: 1.05, focusX: 0.5, focusY: 0.5 },
      ],
      sfxAtFrames: [6],
    },
    {
      id: 'programs',
      eyebrow: 'Transparansi',
      headline: 'Program Kerja & Dokumentasi Terpublikasi',
      subline: 'Masyarakat memantau capaian kegiatan dan galeri foto secara langsung.',
      screenshot: 'captures/programs.png',
      durationInFrames: 120,
      camera: [
        { atProgress: 0, scale: 1.0, focusX: 0.5, focusY: 0.3 },
        { atProgress: 0.5, scale: 1.14, focusX: 0.5, focusY: 0.55 },
        { atProgress: 1, scale: 1.04, focusX: 0.5, focusY: 0.45 },
      ],
      sfxAtFrames: [6],
    },
  ],
};

function calculateDuration(props: DemoProps): number {
  const sum = props.scenes.reduce((acc, s) => acc + s.durationInFrames, 0);
  const transitionOverlap = Math.max(0, props.scenes.length - 1) * 12;
  return Math.max(30, sum - transitionOverlap);
}

function calculateExplainerDuration(props: ExplainerProps, fps = 30): number {
  const totalMs = props.totalDurationMs + (props.tailHoldMs ?? 900);
  return Math.max(90, Math.ceil((totalMs / 1000) * fps));
}

function calculateStory3DDuration(props: Story3DProps, fps = 30): number {
  const totalMs = props.totalDurationMs + (props.tailHoldMs ?? 1850);
  return Math.max(STORY3D_TOTAL, Math.ceil((totalMs / 1000) * fps));
}

const DEFAULT_STORY3D_PROPS: Story3DProps = {
  brandName: defaultStory3DProps.brandName,
  identityLine: defaultStory3DProps.identityLine,
  ctaUrl: defaultStory3DProps.ctaUrl,
  voiceoverAudio: defaultStory3DProps.voiceoverAudio,
  bgmAudio: defaultStory3DProps.bgmAudio,
  bgm: defaultStory3DProps.bgm,
  bgmVolume: defaultStory3DProps.bgmVolume,
  totalDurationMs: defaultStory3DProps.totalDurationMs,
  tailHoldMs: defaultStory3DProps.tailHoldMs,
  beats: defaultStory3DProps.beats,
  captions: defaultStory3DProps.captions,
};

const DEFAULT_EXPLAINER_PROPS: ExplainerProps = {
  brandName: 'KKN SPACE',
  identityLine: 'KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027',
  ctaUrl: 'kknspace.vercel.app',
  voiceoverAudio: 'audio/explainer-vo.wav',
  bgmAudio: 'audio/bgm.mp3',
  sfxAudio: 'audio/sfx-pop.wav',
  bgmVolume: 0.08,
  totalDurationMs: 64658,
  tailHoldMs: 900,
  beats: [],
  captions: [],
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="KKNSpace-Story3D-9x16"
        component={Story3DVideo}
        durationInFrames={calculateStory3DDuration(DEFAULT_STORY3D_PROPS)}
        fps={30}
        width={1080}
        height={1920}
        schema={Story3DPropsSchema}
        defaultProps={DEFAULT_STORY3D_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateStory3DDuration(props, 30),
        })}
      />
      <Composition
        id="KKNSpace-Explainer-16x9"
        component={ExplainerVideo}
        durationInFrames={calculateExplainerDuration(DEFAULT_EXPLAINER_PROPS)}
        fps={30}
        width={1920}
        height={1080}
        schema={ExplainerPropsSchema}
        defaultProps={DEFAULT_EXPLAINER_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateExplainerDuration(props, 30),
        })}
      />
      <Composition
        id="KKNSpace-Reels-9x16"
        component={ReelsVideo}
        durationInFrames={calculateExplainerDuration(DEFAULT_EXPLAINER_PROPS)}
        fps={30}
        width={1080}
        height={1920}
        schema={ExplainerPropsSchema}
        defaultProps={DEFAULT_EXPLAINER_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateExplainerDuration(props, 30),
        })}
      />
      <Composition
        id="KKNSpace-PublicReels-9x16"
        component={PublicReelsVideo}
        durationInFrames={calculateExplainerDuration(DEFAULT_EXPLAINER_PROPS)}
        fps={30}
        width={1080}
        height={1920}
        schema={ExplainerPropsSchema}
        defaultProps={DEFAULT_EXPLAINER_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateExplainerDuration(props, 30),
        })}
      />
      <Composition
        id="KKNSpace-Shotcraft-Reels-9x16"
        component={PublicShotcraftReels}
        durationInFrames={calculateExplainerDuration(DEFAULT_EXPLAINER_PROPS)}
        fps={30}
        width={1080}
        height={1920}
        schema={ExplainerPropsSchema}
        defaultProps={DEFAULT_EXPLAINER_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateExplainerDuration(props, 30),
        })}
      />
      <Composition
        id="Demo-16x9"
        component={WebsiteDemo}
        durationInFrames={calculateDuration(DEFAULT_PROPS)}
        fps={30}
        width={1920}
        height={1080}
        schema={DemoPropsSchema}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateDuration(props),
        })}
      />
      <Composition
        id="Demo-9x16"
        component={WebsiteDemo}
        durationInFrames={calculateDuration(DEFAULT_PROPS)}
        fps={30}
        width={1080}
        height={1920}
        schema={DemoPropsSchema}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateDuration(props),
        })}
      />
      <Composition
        id="Demo-1x1"
        component={WebsiteDemo}
        durationInFrames={calculateDuration(DEFAULT_PROPS)}
        fps={30}
        width={1080}
        height={1080}
        schema={DemoPropsSchema}
        defaultProps={DEFAULT_PROPS}
        calculateMetadata={({ props }) => ({
          durationInFrames: calculateDuration(props),
        })}
      />
    </>
  );
};
