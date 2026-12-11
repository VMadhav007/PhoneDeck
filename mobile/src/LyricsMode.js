import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTrackLyrics } from './bridge';
import { useLyricClock } from './lyricsClock';
import { VoxelLyrics } from './VoxelLyrics';
import { fonts } from './ui';

const noLines = [];
const emptyPlayer = {};

const messages = {
  instrumental: 'This track is instrumental.',
  unavailable: 'No synchronized lyrics for this track.',
  offline: 'Lyrics are offline and this track is not cached.',
  stale: 'Waiting for the current track…',
};

export default function LyricsMode({ active, player = emptyPlayer, problem, reduceMotion, onTogglePlayback }) {
  const lyrics = useTrackLyrics(active ? player.trackKey : null);
  const palette = useTrackLyrics(active && player.art && lyrics?.status === 'ready' ? player.trackKey : null, true);
  const lines = lyrics?.status === 'ready' ? lyrics.lines : noLines;
  const anchor = useLyricClock(player, active && lines.length > 0, null);
  const status = problem || (!player.player ? 'Start playback on your PC.' :
    !player.trackKey ? 'Synchronized lyrics are unavailable.' :
      !lyrics ? 'Looking for synchronized lyrics…' : messages[lyrics.status]);

  return (
    <View style={styles.screen}>
      <View style={StyleSheet.absoluteFill}>
        <VoxelLyrics lines={status ? noLines : lines} anchor={anchor} active={active}
          accent={palette?.accent} secondary={palette?.secondary}
          fontFamily="BBHHegarty" reduced={reduceMotion} />
      </View>
      {!!onTogglePlayback && (
        <Pressable style={styles.playbackTarget} accessibilityRole="button"
          accessibilityLabel={player.status === 'Playing' ? 'Pause playback' : 'Play playback'}
          onPress={onTogglePlayback} />
      )}
      {!!status && (
        <View pointerEvents="none" style={styles.overlay}>
          <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0a0a0a' },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 24 },
  playbackTarget: { position: 'absolute', top: '22.5%', bottom: '22.5%', left: '20%', right: '20%' },
  status: { color: '#e8e8e8', fontFamily: fonts.body, fontSize: 17, textAlign: 'center' },
});
