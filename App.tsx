import React from 'react';
import { StatusBar, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { videos } from './src/data/videos';
import { HomeScreen } from './src/screens/HomeScreen';
import { VideoPlayerScreen } from './src/screens/VideoPlayerScreen';
import type { VideoItem } from './src/types/video';
import { colors } from './src/theme/colors';

function App() {
  const [screen, setScreen] = React.useState<'home' | 'player'>('home');
  const [selectedVideo, setSelectedVideo] = React.useState<VideoItem | null>(
    null,
  );

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      {screen === 'home' ? (
        <HomeScreen
          videos={videos}
          onSelect={video => {
            setSelectedVideo(video);
            setScreen('player');
          }}
        />
      ) : selectedVideo ? (
        <VideoPlayerScreen
          video={selectedVideo}
          onBack={() => setScreen('home')}
        />
      ) : (
        <HomeScreen
          videos={videos}
          onSelect={video => {
            setSelectedVideo(video);
            setScreen('player');
          }}
        />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
});

export default App;
