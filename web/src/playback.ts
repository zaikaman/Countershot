import type { Playback } from '@shared/playback';
export { Playback, type PlayerState } from '@shared/playback';

export function observeFrames(a: HTMLVideoElement, b: HTMLVideoElement, player: Playback, index = 0) {
  let frameA = 0,
    frameB = 0;
  let first: VideoFrameCallbackMetadata | undefined;
  let second: VideoFrameCallbackMetadata | undefined;
  // Compare distinct presentations on the same display clock. On hidden
  // angles and older browsers the controller falls back to currentTime.
  const compare = () => {
    if (!first || !second) return;
    const skew = first.expectedDisplayTime - second.expectedDisplayTime;
    if (Math.abs(skew) < 100)
      player.sample(Math.round(first.mediaTime * 1000 - skew), Math.round(second.mediaTime * 1000), index);
    first = second = undefined;
  };
  const onA: VideoFrameRequestCallback = (_, frame) => {
    first = frame;
    compare();
    frameA = a.requestVideoFrameCallback(onA);
  };
  const onB: VideoFrameRequestCallback = (_, frame) => {
    second = frame;
    compare();
    frameB = b.requestVideoFrameCallback(onB);
  };
  if (
    typeof a.requestVideoFrameCallback === 'function' &&
    typeof b.requestVideoFrameCallback === 'function'
  ) {
    frameA = a.requestVideoFrameCallback(onA);
    frameB = b.requestVideoFrameCallback(onB);
  }

  return {
    reset() {
      first = second = undefined;
    },
    stop() {
      if (frameA) a.cancelVideoFrameCallback(frameA);
      if (frameB) b.cancelVideoFrameCallback(frameB);
    },
  };
}
