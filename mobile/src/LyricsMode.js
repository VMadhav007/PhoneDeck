import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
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

export default function LyricsMode({ active, player = emptyPlayer, problem, reduceMotion }) {
  const lyrics = useTrackLyrics(player.trackKey);
  const palette = useTrackLyrics(active && player.art && lyrics?.status === 'ready' ? player.trackKey : null, true);
  const lines = lyrics?.status === 'ready' ? lyrics.lines : noLines;
  const anchor = useLyricClock(player, active && lines.length > 0, null);
  const pos = useSharedValue(-1);
  const status = problem || (!player.player ? 'Start playback on your PC.' :
    !player.trackKey ? 'Synchronized lyrics are unavailable.' :
      !lyrics ? 'Looking for synchronized lyrics…' : messages[lyrics.status]);

  return (
    <View style={styles.screen}>
      <VoxelLyrics lines={status ? noLines : lines} pos={pos} anchor={anchor} active={active}
        accent={palette?.accent} secondary={palette?.secondary}
        fontFamily="BBHHegarty" reduced={reduceMotion} />
      {!!status && (
        <View pointerEvents="none" style={styles.overlay}>
          <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0c0605' },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 24 },
  status: { color: '#FFE8CC', fontFamily: fonts.body, fontSize: 17, textAlign: 'center' },
});
