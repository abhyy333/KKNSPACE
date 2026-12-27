import React from 'react';
import { Story3DVideo } from './compositions/Story3DVideo';
import {
  STORY3D_FPS,
  STORY3D_H,
  STORY3D_PALETTE,
  STORY3D_SFX,
  STORY3D_SHOTS,
  STORY3D_TOTAL,
  STORY3D_W,
} from './story3d/timeline';
import { SHOT1_DEFAULTS, Shot1HookRipple } from './story3d/shots/Shot1HookRipple';
import { SHOT2_DEFAULTS, Shot2HistoryTimeline } from './story3d/shots/Shot2HistoryTimeline';
import { SHOT3_DEFAULTS, Shot3CultureStack } from './story3d/shots/Shot3CultureStack';
import { SHOT4_DEFAULTS, Shot4NatureMultiplane } from './story3d/shots/Shot4NatureMultiplane';
import { SHOT5_DEFAULTS, Shot5TeamBracket } from './story3d/shots/Shot5TeamBracket';
import { SHOT6_DEFAULTS, Shot6OutroGroupLaunch } from './story3d/shots/Shot6OutroGroupLaunch';
import { StoryWordCaptions } from './story3d/StoryWordCaptions';
import storyProps from './story3d/defaultProps.json';

const Story3DOriginal: React.FC = () =>
  React.createElement(Story3DVideo, {
    brandName: storyProps.brandName,
    identityLine: storyProps.identityLine,
    ctaUrl: storyProps.ctaUrl,
    voiceoverAudio: storyProps.voiceoverAudio,
    bgmAudio: storyProps.bgmAudio,
    bgm: storyProps.bgm,
    bgmVolume: storyProps.bgmVolume,
    totalDurationMs: storyProps.totalDurationMs,
    tailHoldMs: storyProps.tailHoldMs,
    beats: storyProps.beats,
    captions: storyProps.captions,
  });

export const WORKBENCH = {
  name: 'KKN SPACE · 3D Story (Pringgasela Selatan)',
  fps: STORY3D_FPS,
  width: STORY3D_W,
  height: STORY3D_H,
  total: STORY3D_TOTAL,
  background: STORY3D_PALETTE.paper,
  shots: [
    {
      id: 's1-hook',
      label: STORY3D_SHOTS.hook.label,
      from: STORY3D_SHOTS.hook.from,
      duration: STORY3D_SHOTS.hook.duration,
      component: Shot1HookRipple,
      props: { ...SHOT1_DEFAULTS },
      durationProp: 'duration',
      schema: [
        { type: 'text', key: 'eyebrow', label: 'Badge Atas', default: SHOT1_DEFAULTS.eyebrow },
        { type: 'text', key: 'headlineLine1', label: 'Judul Baris 1', default: SHOT1_DEFAULTS.headlineLine1 },
        { type: 'text', key: 'headlineAccent', label: 'Aksen Judul', default: SHOT1_DEFAULTS.headlineAccent },
        { type: 'text', key: 'subline', label: 'Subjudul', default: SHOT1_DEFAULTS.subline },
        { type: 'text', key: 'chip1', label: 'Chip 1', default: SHOT1_DEFAULTS.chip1 },
        { type: 'text', key: 'chip2', label: 'Chip 2', default: SHOT1_DEFAULTS.chip2 },
        { type: 'text', key: 'chip3', label: 'Chip 3', default: SHOT1_DEFAULTS.chip3 },
      ],
    },
    {
      id: 's2-history',
      label: STORY3D_SHOTS.history.label,
      from: STORY3D_SHOTS.history.from,
      duration: STORY3D_SHOTS.history.duration,
      component: Shot2HistoryTimeline,
      props: { ...SHOT2_DEFAULTS },
      durationProp: 'duration',
      schema: [
        { type: 'text', key: 'eyebrow', label: 'Label Bagian', default: SHOT2_DEFAULTS.eyebrow },
        { type: 'text', key: 'headline', label: 'Judul Sejarah', default: SHOT2_DEFAULTS.headline },
      ],
    },
    {
      id: 's3-culture',
      label: STORY3D_SHOTS.culture.label,
      from: STORY3D_SHOTS.culture.from,
      duration: STORY3D_SHOTS.culture.duration,
      component: Shot3CultureStack,
      props: { ...SHOT3_DEFAULTS },
      durationProp: 'duration',
      schema: [
        { type: 'text', key: 'eyebrow', label: 'Label Budaya', default: SHOT3_DEFAULTS.eyebrow },
        { type: 'text', key: 'headline', label: 'Judul Budaya', default: SHOT3_DEFAULTS.headline },
        { type: 'text', key: 'awardNumber', label: 'Angka Prestasi', default: SHOT3_DEFAULTS.awardNumber },
        { type: 'textarea', key: 'awardText', label: 'Keterangan Prestasi', default: SHOT3_DEFAULTS.awardText },
      ],
    },
    {
      id: 's4-nature',
      label: STORY3D_SHOTS.nature.label,
      from: STORY3D_SHOTS.nature.from,
      duration: STORY3D_SHOTS.nature.duration,
      component: Shot4NatureMultiplane,
      props: { ...SHOT4_DEFAULTS },
      durationProp: 'duration',
      schema: [
        { type: 'text', key: 'eyebrow', label: 'Label Wisata', default: SHOT4_DEFAULTS.eyebrow },
        { type: 'text', key: 'headline', label: 'Judul Alam', default: SHOT4_DEFAULTS.headline },
      ],
    },
    {
      id: 's5-team',
      label: STORY3D_SHOTS.team.label,
      from: STORY3D_SHOTS.team.from,
      duration: STORY3D_SHOTS.team.duration,
      component: Shot5TeamBracket,
      props: { ...SHOT5_DEFAULTS },
      durationProp: 'duration',
      schema: [
        { type: 'text', key: 'eyebrow', label: 'Label Tim', default: SHOT5_DEFAULTS.eyebrow },
        { type: 'text', key: 'headline', label: 'Judul Tim', default: SHOT5_DEFAULTS.headline },
        { type: 'text', key: 'prefixWord', label: 'Kata Kiri Bracket', default: SHOT5_DEFAULTS.prefixWord },
        { type: 'text', key: 'suffixWord', label: 'Kata Kanan Bracket', default: SHOT5_DEFAULTS.suffixWord },
      ],
    },
    {
      id: 's6-outro',
      label: STORY3D_SHOTS.outro.label,
      from: STORY3D_SHOTS.outro.from,
      duration: STORY3D_SHOTS.outro.duration,
      component: Shot6OutroGroupLaunch,
      props: { ...SHOT6_DEFAULTS },
      durationProp: 'duration',
      schema: [
        { type: 'text', key: 'brandName', label: 'Nama Brand', default: SHOT6_DEFAULTS.brandName },
        { type: 'text', key: 'tagline', label: 'Tagline', default: SHOT6_DEFAULTS.tagline },
        { type: 'text', key: 'ctaUrl', label: 'URL CTA', default: SHOT6_DEFAULTS.ctaUrl },
      ],
    },
  ],
  captions: [
    {
      id: 'whisper-captions',
      label: 'Whisper Word-Level Captions',
      from: 0,
      duration: STORY3D_SHOTS.outro.from,
      component: StoryWordCaptions,
      props: { captions: storyProps.captions, hideAfterMs: 39900 },
      schema: [],
    },
  ],
  sfx: [
    {
      from: 0,
      duration: Math.ceil((storyProps.totalDurationMs / 1000) * STORY3D_FPS),
      src: storyProps.voiceoverAudio,
      volume: 1,
    },
    ...STORY3D_SFX.map((s) => ({
      from: s.from,
      duration: s.durationInFrames,
      src: s.src,
      volume: s.volume,
    })),
  ],
  bgm: [
    {
      from: 0,
      duration: STORY3D_TOTAL,
      src: storyProps.bgmAudio,
      volume: storyProps.bgmVolume,
    },
  ],
  original: Story3DOriginal,
};
