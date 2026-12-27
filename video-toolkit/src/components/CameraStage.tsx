import React from 'react';
import { Easing, interpolate, useCurrentFrame } from 'remotion';
import type { CameraKeyframe } from '../types';

interface CameraStageProps {
  keyframes: CameraKeyframe[];
  durationInFrames: number;
  children: React.ReactNode;
}

export const CameraStage: React.FC<CameraStageProps> = ({
  keyframes,
  durationInFrames,
  children,
}) => {
  const frame = useCurrentFrame();
  const progress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames - 1)));

  const sorted = [...keyframes].sort((a, b) => a.atProgress - b.atProgress);
  const inputRange = sorted.map((k) => k.atProgress);
  const scaleRange = sorted.map((k) => k.scale);
  const focusXRange = sorted.map((k) => k.focusX);
  const focusYRange = sorted.map((k) => k.focusY);

  const scale =
    sorted.length >= 2
      ? interpolate(progress, inputRange, scaleRange, {
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : sorted[0]?.scale ?? 1;

  const focusX =
    sorted.length >= 2
      ? interpolate(progress, inputRange, focusXRange, {
          easing: Easing.inOut(Easing.cubic),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : sorted[0]?.focusX ?? 0.5;

  const focusY =
    sorted.length >= 2
      ? interpolate(progress, inputRange, focusYRange, {
          easing: Easing.inOut(Easing.cubic),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : sorted[0]?.focusY ?? 0.5;

  const translateX = (0.5 - focusX) * 100 * (scale - 1);
  const translateY = (0.5 - focusY) * 100 * (scale - 1);

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: `translate3d(${translateX}%, ${translateY}%, 0) scale(${scale})`,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
        {children}
      </div>
    </div>
  );
};
