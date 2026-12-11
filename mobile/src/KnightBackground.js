import React, { memo, useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { localVideoBuffer } from './artLibrary';
import PausableImage from './PausableImage';
import { themes } from './ui';

function KnightLoop({ source, poster }) {
  const [firstFrame, setFirstFrame] = useState(false);
  const player = useVideoPlayer(source, video => {
    video.loop = true;
    video.muted = true;
    video.audioMixingMode = 'mixWithOthers';
    video.keepScreenOnWhilePlaying = false;
    video.bufferOptions = localVideoBuffer;
  });
  useEffect(() => {
    player.play();
  }, [player]);
  // A stationary background can use its own Android surface while the dashboard moves above it.
  return <>
    <VideoView player={player} nativeControls={false} contentFit="cover"
      surfaceType="surfaceView" style={StyleSheet.absoluteFill} onFirstFrameRender={() => setFirstFrame(true)} />
    {!firstFrame && poster && <Image source={poster} autoplay={false} contentFit="cover" style={local.poster} />}
  </>;
}

export default memo(function KnightBackground({ background, animate, allowVideo, tint }) {
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    style={StyleSheet.absoluteFill}>
    {background.video && animate && allowVideo
      ? <KnightLoop key={background.id} source={background.video} poster={background.poster} />
      : background.poster && <PausableImage key={background.id} source={background.poster}
        playing={animate} contentFit="cover" style={local.poster} />}
    {background.id !== 'knight' && <View style={local.shade} />}
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: tint, backgroundColor: themes.light.colors.background }]} />
  </View>;
});

const local = StyleSheet.create({
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.58)' },
  poster: { width: '100%', height: '100%' },
});
