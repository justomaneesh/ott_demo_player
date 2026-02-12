import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors } from '../theme/colors';
import type { VideoItem } from '../types/video';
import { VideoPlayer } from '../ui/VideoPlayer';

type Props = {
  video: VideoItem;
  onBack: () => void;
};

export function VideoPlayerScreen({ video, onBack }: Props) {
  // #region agent log
  // Instrument VideoPlayerScreen render to ensure VideoPlayer import and props are valid (hypothesis C).
  React.useEffect(() => {
    fetch('http://127.0.0.1:7242/ingest/789d11ab-270a-4c16-be44-4a2da2bace04', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: 'pre-fix',
        hypothesisId: 'C',
        location: 'src/screens/VideoPlayerScreen.tsx:VideoPlayerScreen',
        message: 'VideoPlayerScreen render entry',
        data: {
          hasVideoPlayerImport: !!VideoPlayer,
          hasVideoProp: !!video,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
  }, [video]);
  // #endregion

  return (
    <View style={styles.container}>
      <VideoPlayer video={video} onBack={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});

