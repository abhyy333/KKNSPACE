import { z } from 'zod';

export const CaptionSchema = z.object({
  text: z.string(),
  startMs: z.number(),
  endMs: z.number(),
  timestampMs: z.number().nullable(),
  confidence: z.number().nullable(),
});

export const CameraKeyframeSchema = z.object({
  atProgress: z.number().min(0).max(1),
  scale: z.number().min(0.8).max(3.5),
  focusX: z.number().min(0).max(1),
  focusY: z.number().min(0).max(1),
});

export const DemoSceneSchema = z.object({
  id: z.string(),
  eyebrow: z.string(),
  headline: z.string(),
  subline: z.string().optional(),
  screenshot: z.string(),
  durationInFrames: z.number().int().positive(),
  camera: z.array(CameraKeyframeSchema).default([
    { atProgress: 0, scale: 1.0, focusX: 0.5, focusY: 0.5 },
    { atProgress: 0.45, scale: 1.18, focusX: 0.5, focusY: 0.36 },
    { atProgress: 1, scale: 1.08, focusX: 0.5, focusY: 0.5 },
  ]),
  sfxAtFrames: z.array(z.number().int().nonnegative()).default([]),
});

export const DemoPropsSchema = z.object({
  brandName: z.string().default('KKN SPACE'),
  brandSubtitle: z.string().default('KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027'),
  accentColor: z.string().default('#23382B'),
  surfaceColor: z.string().default('#F7F5F0'),
  inkColor: z.string().default('#1C221E'),
  voiceoverAudio: z.string().optional(),
  bgmAudio: z.string().optional(),
  sfxAudio: z.string().optional(),
  bgmVolume: z.number().min(0).max(1).default(0.14),
  captions: z.array(CaptionSchema).default([]),
  scenes: z.array(DemoSceneSchema),
});

export type DemoProps = z.infer<typeof DemoPropsSchema>;
export type DemoScene = z.infer<typeof DemoSceneSchema>;
export type CameraKeyframe = z.infer<typeof CameraKeyframeSchema>;
export type WordCaption = z.infer<typeof CaptionSchema>;

export const ExplainerBeatSchema = z.object({
  id: z.string(),
  text: z.string(),
  startMs: z.number(),
  spokenEndMs: z.number(),
  endMs: z.number(),
  durationMs: z.number(),
});

export const ExplainerCaptionCueSchema = z.object({
  startMs: z.number(),
  endMs: z.number(),
  lines: z.array(z.string()).min(1).max(2),
});

export const ExplainerPropsSchema = z.object({
  brandName: z.string().default('KKN SPACE'),
  identityLine: z
    .string()
    .default('KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027'),
  ctaUrl: z.string().default('kknspace.vercel.app'),
  voiceoverAudio: z.string().default('audio/explainer-vo.wav'),
  bgmAudio: z.string().default('audio/bgm.mp3'),
  sfxAudio: z.string().default('audio/sfx-pop.wav'),
  bgmVolume: z.number().min(0).max(1).default(0.08),
  totalDurationMs: z.number().positive(),
  tailHoldMs: z.number().nonnegative().default(900),
  beats: z.array(ExplainerBeatSchema),
  captions: z.array(ExplainerCaptionCueSchema),
});

export type ExplainerBeat = z.infer<typeof ExplainerBeatSchema>;
export type ExplainerCaptionCue = z.infer<typeof ExplainerCaptionCueSchema>;
export type ExplainerProps = z.infer<typeof ExplainerPropsSchema>;

export const Story3DPropsSchema = z.object({
  brandName: z.string().default('KKN SPACE'),
  identityLine: z
    .string()
    .default('KKN Universitas Mataram · Desa Pringgasela Selatan 2026–2027'),
  ctaUrl: z.string().default('kknspace.vercel.app'),
  voiceoverAudio: z.string().default('audio/story3d-vo.wav'),
  bgmAudio: z.string().default('audio/bgm.mp3'),
  bgm: z.boolean().default(true),
  bgmVolume: z.number().min(0).max(1).default(0.13),
  totalDurationMs: z.number().positive().default(46351),
  tailHoldMs: z.number().nonnegative().default(1850),
  beats: z.array(ExplainerBeatSchema).default([]),
  captions: z.array(CaptionSchema).default([]),
});

export type Story3DProps = z.infer<typeof Story3DPropsSchema>;
