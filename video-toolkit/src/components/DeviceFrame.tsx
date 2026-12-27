import React from 'react';
import { Img, staticFile } from 'remotion';
import { CameraStage } from './CameraStage';
import type { CameraKeyframe } from '../types';

interface DeviceFrameProps {
  screenshot: string;
  camera: CameraKeyframe[];
  durationInFrames: number;
  accentColor: string;
  urlLabel?: string;
  aspectRatio?: string;
}

export const DeviceFrame: React.FC<DeviceFrameProps> = ({
  screenshot,
  camera,
  durationInFrames,
  accentColor,
  urlLabel = 'kknspace.vercel.app',
  aspectRatio,
}) => {
  return (
    <div
      style={{
        width: '100%',
        height: aspectRatio ? 'auto' : '100%',
        aspectRatio,
        maxHeight: '100%',
        borderRadius: 20,
        overflow: 'hidden',
        border: '1px solid rgba(35, 56, 43, 0.16)',
        backgroundColor: '#FFFFFF',
        boxShadow: '0 24px 64px rgba(18, 30, 22, 0.14)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Minimal Browser Chrome */}
      <div
        style={{
          height: 38,
          backgroundColor: '#F3F1EC',
          borderBottom: '1px solid rgba(35, 56, 43, 0.10)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingInline: 16,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#D6D3CB' }} />
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#D6D3CB' }} />
          <span style={{ width: 10, height: 10, borderRadius: '50%', backgroundColor: '#D6D3CB' }} />
        </div>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: accentColor,
            backgroundColor: '#FFFFFF',
            padding: '4px 14px',
            borderRadius: 999,
            border: '1px solid rgba(35, 56, 43, 0.10)',
          }}
        >
          {urlLabel}
        </div>
        <div style={{ width: 42 }} />
      </div>

      {/* Real Captured Viewport */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <CameraStage keyframes={camera} durationInFrames={durationInFrames}>
          <Img
            src={staticFile(screenshot)}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'top center',
              display: 'block',
            }}
          />
        </CameraStage>
      </div>
    </div>
  );
};
