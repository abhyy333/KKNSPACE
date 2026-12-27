import React from 'react';
import { Audio } from '@remotion/media';
import { Sequence, staticFile } from 'remotion';
import type { DemoScene } from '../types';

interface AudioBedProps {
  voiceoverAudio?: string;
  bgmAudio?: string;
  sfxAudio?: string;
  bgmVolume: number;
  scenes: DemoScene[];
}

export const AudioBed: React.FC<AudioBedProps> = ({
  voiceoverAudio,
  bgmAudio,
  sfxAudio,
  bgmVolume,
  scenes,
}) => {
  let cursor = 0;

  return (
    <>
      {bgmAudio && (
        <Audio src={staticFile(bgmAudio)} volume={bgmVolume} loop />
      )}

      {voiceoverAudio && (
        <Audio src={staticFile(voiceoverAudio)} volume={1.0} />
      )}

      {sfxAudio &&
        scenes.map((scene) => {
          const sceneStart = cursor;
          cursor += scene.durationInFrames;
          return scene.sfxAtFrames.map((offset, idx) => (
            <Sequence
              key={`${scene.id}-sfx-${idx}`}
              from={sceneStart + offset}
              durationInFrames={30}
            >
              <Audio src={staticFile(sfxAudio)} volume={0.35} />
            </Sequence>
          ));
        })}
    </>
  );
};
