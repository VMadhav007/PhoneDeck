import React, { memo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { themes } from './ui';

const KnightLoop = memo(function KnightLoop({ source }) {
  const player = useVideoPlayer(source, video => {
    video.loop = true;
    video.muted = true;
    video.audioMixingMode = 'mixWithOthers';
    video.keepScreenOnWhilePlaying = false;
    video.play();
  });
  return <VideoView player={player} nativeControls={false} contentFit="cover"
    surfaceType="textureView" style={StyleSheet.absoluteFill} />;
});

export default function KnightBackground({ background, animate, tint }) {
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    style={StyleSheet.absoluteFill}>
    {background.poster && <Image key={`poster-${background.id}`} source={background.poster}
      autoplay={animate} contentFit="cover" style={local.poster} />}
    {animate && background.video != null && <KnightLoop key={`video-${background.id}`} source={background.video} />}
    {background.id !== 'knight' && <View style={local.shade} />}
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: tint, backgroundColor: themes.light.colors.background }]} />
  </View>;
}

const local = StyleSheet.create({
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.58)' },
  poster: { width: '100%', height: '100%' },
});
