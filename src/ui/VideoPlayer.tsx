import React from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Video, { type OnLoadData, type OnProgressData } from 'react-native-video';
import { SelectedVideoTrackType } from 'react-native-video';
import Slider from '@react-native-community/slider';
import Orientation from 'react-native-orientation-locker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

import type { VideoItem } from '../types/video';
import { colors } from '../theme/colors';

type Props = {
  video: VideoItem;
  onBack: () => void;
};

type VideoTrack = {
  bitrate?: number;
  height?: number;
  width?: number;
  index?: number;
  trackId?: string;
  title?: string;
  type?: string;
};

const HAPTIC_OPTS = { enableVibrateFallback: true, ignoreAndroidSystemSettings: false };

const STORAGE_KEYS = {
  qualityMode: 'player.quality.mode',
  qualityHeight: 'player.quality.height',
} as const;

// #region agent log
// Initial module load instrumentation for VideoPlayer hypotheses A/B.
fetch('http://127.0.0.1:7242/ingest/789d11ab-270a-4c16-be44-4a2da2bace04', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    runId: 'pre-fix',
    hypothesisId: 'A',
    location: 'src/ui/VideoPlayer.tsx:module',
    message: 'VideoPlayer module loaded',
    data: {
      hasStyleSheet: !!StyleSheet,
      hasVideoImport: !!Video,
      sliderType: typeof Slider,
    },
    timestamp: Date.now(),
  }),
}).catch(() => {});
// #endregion

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function formatTime(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function VideoPlayer({ video, onBack }: Props) {
  const videoRef = React.useRef<React.ElementRef<typeof Video> | null>(null);

  const [paused, setPaused] = React.useState(false);
  const [duration, setDuration] = React.useState(0);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [isSeeking, setIsSeeking] = React.useState(false);
  const [seekTime, setSeekTime] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [buffering, setBuffering] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  const [fullscreen, setFullscreen] = React.useState(false);
  const [pipActive, setPipActive] = React.useState(false);

  const [videoTracks, setVideoTracks] = React.useState<VideoTrack[]>([]);
  const [qualityMode, setQualityMode] = React.useState<'auto' | 'resolution'>('auto');
  const [qualityHeight, setQualityHeight] = React.useState<number | null>(null);
  const [qualityMenuOpen, setQualityMenuOpen] = React.useState(false);

  const [volume, setVolume] = React.useState(1);
  const [brightness, setBrightness] = React.useState(0); // UI-only overlay 0..0.6

  const [hudText, setHudText] = React.useState<string | null>(null);
  const hudTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const controlsOpacity = React.useRef(new Animated.Value(1)).current;
  const [controlsVisible, setControlsVisible] = React.useState(true);
  const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const lastTapMs = React.useRef(0);
  const lastTapX = React.useRef<number | null>(null);

  const { width: screenW, height: screenH } = Dimensions.get('window');

  // #region agent log
  // First render instrumentation for VideoPlayer hypotheses A/B.
  React.useEffect(() => {
    fetch('http://127.0.0.1:7242/ingest/789d11ab-270a-4c16-be44-4a2da2bace04', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: 'pre-fix',
        hypothesisId: 'B',
        location: 'src/ui/VideoPlayer.tsx:VideoPlayer',
        message: 'VideoPlayer render entry',
        data: {
          hasStylesRoot: !!styles,
          keys: Object.keys(styles),
          hasVideoProp: !!video,
          videoUrlType: typeof video?.url,
        },
        timestamp: Date.now(),
      }),
    }).catch(() => {});
  }, [video]);
  // #endregion

  const showHUD = React.useCallback((text: string) => {
    setHudText(text);
    if (hudTimer.current) clearTimeout(hudTimer.current);
    hudTimer.current = setTimeout(() => setHudText(null), 900);
  }, []);

  const showControls = React.useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setControlsVisible(true);
    Animated.timing(controlsOpacity, {
      toValue: 1,
      duration: 120,
      useNativeDriver: true,
    }).start();
  }, [controlsOpacity]);

  const scheduleHideControls = React.useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      if (!paused && !buffering && !loading && !qualityMenuOpen && !pipActive) {
        Animated.timing(controlsOpacity, {
          toValue: 0,
          duration: 120,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setControlsVisible(false);
        });
      }
    }, 3000);
  }, [paused, buffering, loading, qualityMenuOpen, pipActive, controlsOpacity]);

  React.useEffect(() => {
    showControls();
    scheduleHideControls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, buffering, loading, qualityMenuOpen, pipActive]);

  React.useEffect(() => {
    // Load persisted quality preference
    (async () => {
      try {
        const mode = (await AsyncStorage.getItem(STORAGE_KEYS.qualityMode)) as
          | 'auto'
          | 'resolution'
          | null;
        const h = await AsyncStorage.getItem(STORAGE_KEYS.qualityHeight);
        if (mode === 'resolution') {
          const parsed = h ? Number(h) : NaN;
          if (Number.isFinite(parsed)) {
            setQualityMode('resolution');
            setQualityHeight(parsed);
            return;
          }
        }
        setQualityMode('auto');
        setQualityHeight(null);
      } catch {
        setQualityMode('auto');
        setQualityHeight(null);
      }
    })();
  }, []);

  React.useEffect(() => {
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (hudTimer.current) clearTimeout(hudTimer.current);
      try {
        Orientation.unlockAllOrientations();
      } catch {}
    };
  }, []);

  const onLoad = React.useCallback((data: OnLoadData) => {
    setDuration(data.duration ?? 0);
    setLoading(false);
    setError(null);

    // react-native-video provides videoTracks in some builds/platforms
    const tracks = (data as unknown as { videoTracks?: VideoTrack[] }).videoTracks;
    if (Array.isArray(tracks)) {
      const uniq = tracks
        .filter(t => typeof t.height === 'number' && (t.height ?? 0) > 0)
        .sort((a, b) => (a.height ?? 0) - (b.height ?? 0));
      setVideoTracks(uniq);
    } else {
      setVideoTracks([]);
    }
  }, []);

  const onProgress = React.useCallback(
    (p: OnProgressData) => {
      if (!isSeeking) {
        setCurrentTime(p.currentTime ?? 0);
      }
    },
    [isSeeking],
  );

  const seekTo = React.useCallback(
    (t: number) => {
      const target = clamp(t, 0, duration || Number.MAX_SAFE_INTEGER);
      videoRef.current?.seek(target);
      setCurrentTime(target);
    },
    [duration],
  );

  const triggerHaptic = React.useCallback(() => {
    try {
      ReactNativeHapticFeedback.trigger('impactLight', HAPTIC_OPTS);
    } catch {}
  }, []);

  const toggleFullscreen = React.useCallback(() => {
    setFullscreen(prev => {
      const next = !prev;
      try {
        if (next) {
          Orientation.lockToLandscape();
        } else {
          Orientation.lockToPortrait();
        }
      } catch {}
      return next;
    });
    showControls();
    scheduleHideControls();
  }, [showControls, scheduleHideControls]);

  const retry = React.useCallback(() => {
    setError(null);
    setLoading(true);
    setBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setReloadKey(k => k + 1);
  }, []);

  const persistQuality = React.useCallback(async (mode: 'auto' | 'resolution', height: number | null) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.qualityMode, mode);
      if (height == null) {
        await AsyncStorage.removeItem(STORAGE_KEYS.qualityHeight);
      } else {
        await AsyncStorage.setItem(STORAGE_KEYS.qualityHeight, String(height));
      }
    } catch {}
  }, []);

  const chooseAutoQuality = React.useCallback(() => {
    setQualityMode('auto');
    setQualityHeight(null);
    persistQuality('auto', null);
    setQualityMenuOpen(false);
    showControls();
    scheduleHideControls();
  }, [persistQuality, showControls, scheduleHideControls]);

  const chooseResolutionQuality = React.useCallback(
    (height: number) => {
      setQualityMode('resolution');
      setQualityHeight(height);
      persistQuality('resolution', height);
      setQualityMenuOpen(false);
      showControls();
      scheduleHideControls();
    },
    [persistQuality, showControls, scheduleHideControls],
  );

  const selectedVideoTrack =
    video.type === 'hls' && qualityMode === 'resolution' && qualityHeight
      ? ({ type: SelectedVideoTrackType.RESOLUTION, value: qualityHeight } as const)
      : ({ type: SelectedVideoTrackType.AUTO } as const);

  const panResponder = React.useMemo(() => {
    let startX = 0;
    let startY = 0;
    let startVol = 1;
    let startBright = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 12 && Math.abs(g.dx) < 24,
      onPanResponderGrant: (evt, _) => {
        startX = evt.nativeEvent.locationX;
        startY = evt.nativeEvent.locationY;
        startVol = volume;
        startBright = brightness;
        showControls();
      },
      onPanResponderMove: (evt, g) => {
        const isLeftSide = (startX ?? evt.nativeEvent.locationX) < screenW / 2;
        const delta = clamp(-g.dy / 240, -1, 1);
        if (isLeftSide) {
          const next = clamp(startBright + delta * 0.6, 0, 0.6);
          setBrightness(next);
          showHUD(`Brightness ${Math.round(((0.6 - next) / 0.6) * 100)}%`);
        } else {
          const next = clamp(startVol + delta, 0, 1);
          setVolume(next);
          showHUD(`Volume ${Math.round(next * 100)}%`);
        }
      },
      onPanResponderRelease: () => {
        scheduleHideControls();
      },
    });
  }, [brightness, volume, screenW, showControls, scheduleHideControls, showHUD]);

  const handleTap = React.useCallback(
    (evt: { nativeEvent: { locationX: number } }) => {
      const now = Date.now();
      const x = evt.nativeEvent.locationX;

      const withinWindow = now - lastTapMs.current < 280;
      const sameSide =
        lastTapX.current == null
          ? true
          : (lastTapX.current < screenW / 2 && x < screenW / 2) ||
            (lastTapX.current >= screenW / 2 && x >= screenW / 2);

      if (withinWindow && sameSide) {
        // Double tap seek
        const isLeft = x < screenW / 2;
        const delta = isLeft ? -10 : 10;
        triggerHaptic();
        seekTo((isSeeking ? seekTime : currentTime) + delta);
        showHUD(isLeft ? '⏪ 10s' : '⏩ 10s');
        lastTapMs.current = 0;
        lastTapX.current = null;
        return;
      }

      lastTapMs.current = now;
      lastTapX.current = x;

      // Single tap toggles controls
      if (controlsVisible) {
        Animated.timing(controlsOpacity, {
          toValue: 0,
          duration: 120,
          useNativeDriver: true,
        }).start(({ finished }) => {
          if (finished) setControlsVisible(false);
        });
      } else {
        showControls();
        scheduleHideControls();
      }
    },
    [
      currentTime,
      isSeeking,
      seekTime,
      controlsVisible,
      controlsOpacity,
      screenW,
      seekTo,
      triggerHaptic,
      showControls,
      scheduleHideControls,
      showHUD,
    ],
  );

  const playerHeight = fullscreen ? screenH : Math.min(screenW * (9 / 16), 260);

  const showSpinner = loading || buffering;

  return (
    <View style={styles.root}>
      <View style={[styles.playerWrap, { height: playerHeight }]}>
        <Pressable style={styles.tapLayer} onPress={handleTap} {...panResponder.panHandlers}>
          <Video
            key={String(reloadKey)}
            ref={videoRef}
            source={{ uri: video.url }}
            style={styles.video}
            resizeMode="contain"
            paused={paused}
            volume={volume}
            onLoad={onLoad}
            onProgress={onProgress}
            onBuffer={({ isBuffering }) => setBuffering(!!isBuffering)}
            onError={e => {
              const err = (e as unknown as { error?: { errorString?: string } })?.error?.errorString;
              setError(err ?? 'Playback failed');
              setLoading(false);
              setBuffering(false);
            }}
            // Best-effort ABR/manual selection (depends on platform/build)
            selectedVideoTrack={selectedVideoTrack}
            // PiP (best-effort; supported on iOS + Android when enabled)
            enterPictureInPictureOnLeave={true}
            onPictureInPictureStatusChanged={e => setPipActive(!!e?.isActive)}
            playInBackground={false}
            playWhenInactive={false}
            ignoreSilentSwitch="ignore"
            progressUpdateInterval={250}
          />

          {/* UI-only brightness overlay (darker when higher value) */}
          {brightness > 0 ? (
            <View pointerEvents="none" style={[styles.brightnessOverlay, { opacity: brightness }]} />
          ) : null}

          {showSpinner ? (
            <View pointerEvents="none" style={styles.spinnerWrap}>
              <ActivityIndicator size="large" color={colors.red} />
              <Text style={styles.spinnerText}>{loading ? 'Loading…' : 'Buffering…'}</Text>
            </View>
          ) : null}

          {hudText ? (
            <View pointerEvents="none" style={styles.hud}>
              <Text style={styles.hudText}>{hudText}</Text>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorOverlay}>
              <Text style={styles.errorTitle}>Playback Error</Text>
              <Text style={styles.errorBody} numberOfLines={3}>
                {error}
              </Text>
              <Pressable onPress={retry} style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.85 }]}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Controls */}
          <Animated.View
            pointerEvents={controlsVisible ? 'auto' : 'none'}
            style={[styles.controls, { opacity: controlsOpacity }]}>
            <View style={styles.topBar}>
              <Pressable
                onPress={() => {
                  try {
                    Orientation.lockToPortrait();
                  } catch {}
                  onBack();
                }}
                style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}>
                <Text style={styles.iconBtnText}>‹ Back</Text>
              </Pressable>
              <Text style={styles.title} numberOfLines={1}>
                {video.title}
              </Text>
              <View style={{ width: 70 }} />
            </View>

            <View style={styles.centerControls}>
              <Pressable
                onPress={() => {
                  triggerHaptic();
                  seekTo(currentTime - 10);
                  showHUD('⏪ 10s');
                }}
                style={({ pressed }) => [styles.bigBtn, pressed && styles.bigBtnPressed]}>
                <Text style={styles.bigBtnText}>⟲10</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerHaptic();
                  setPaused(p => !p);
                  showControls();
                  scheduleHideControls();
                }}
                style={({ pressed }) => [styles.playBtn, pressed && styles.bigBtnPressed]}>
                <Text style={styles.playBtnText}>{paused ? '▶' : '❚❚'}</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  triggerHaptic();
                  seekTo(currentTime + 10);
                  showHUD('⏩ 10s');
                }}
                style={({ pressed }) => [styles.bigBtn, pressed && styles.bigBtnPressed]}>
                <Text style={styles.bigBtnText}>10⟳</Text>
              </Pressable>
            </View>

            <View style={styles.bottomBar}>
              <View style={styles.timeRow}>
                <Text style={styles.timeText}>{formatTime(isSeeking ? seekTime : currentTime)}</Text>
                <Text style={styles.timeTextMuted}>{formatTime(duration)}</Text>
              </View>

              <View style={styles.sliderRow}>
                <Slider
                  minimumValue={0}
                  maximumValue={duration || 1}
                  value={isSeeking ? seekTime : currentTime}
                  minimumTrackTintColor={colors.red}
                  maximumTrackTintColor="rgba(255,255,255,0.25)"
                  thumbTintColor={colors.red}
                  trackStyle={styles.sliderTrack}
                  thumbStyle={styles.sliderThumb}
                  onValueChange={(v: number) => {
                    setIsSeeking(true);
                    setSeekTime(v);
                    showControls();
                  }}
                  onSlidingComplete={(v: number) => {
                    seekTo(v);
                    setIsSeeking(false);
                    scheduleHideControls();
                  }}
                />
              </View>

              <View style={styles.actionsRow}>
                <Pressable
                  onPress={() => {
                    setPaused(p => !p);
                    showControls();
                    scheduleHideControls();
                  }}
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}>
                  <Text style={styles.actionText}>{paused ? 'Play' : 'Pause'}</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setQualityMenuOpen(o => !o);
                    showControls();
                  }}
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}>
                  <Text style={styles.actionText}>
                    Quality {qualityMode === 'auto' ? 'Auto' : `${qualityHeight}p`}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    try {
                      videoRef.current?.enterPictureInPicture?.();
                    } catch {}
                    showHUD(
                      Platform.OS === 'android'
                        ? 'Entering PiP…'
                        : 'Entering PiP…',
                    );
                    showControls();
                    scheduleHideControls();
                  }}
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}>
                  <Text style={styles.actionText}>PiP</Text>
                </Pressable>

                <Pressable
                  onPress={toggleFullscreen}
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}>
                  <Text style={styles.actionText}>{fullscreen ? 'Exit Full' : 'Fullscreen'}</Text>
                </Pressable>
              </View>

              {qualityMenuOpen ? (
                <View style={styles.qualityMenu}>
                  <Text style={styles.qualityTitle}>Quality</Text>
                  <Pressable
                    onPress={chooseAutoQuality}
                    style={({ pressed }) => [styles.qualityItem, pressed && { opacity: 0.85 }]}>
                    <Text style={styles.qualityItemText}>Auto</Text>
                    {qualityMode === 'auto' ? <Text style={styles.qualityBadge}>Selected</Text> : null}
                  </Pressable>

                  {video.type !== 'hls' ? (
                    <Text style={styles.qualityHint}>Manual quality selection is available for HLS only.</Text>
                  ) : videoTracks.length === 0 ? (
                    <Text style={styles.qualityHint}>
                      Track list not available on this build. Staying on Auto (ABR).
                    </Text>
                  ) : (
                    videoTracks
                      .map(t => t.height!)
                      .filter((h, idx, arr) => arr.indexOf(h) === idx)
                      .sort((a, b) => a - b)
                      .map(h => (
                        <Pressable
                          key={String(h)}
                          onPress={() => chooseResolutionQuality(h)}
                          style={({ pressed }) => [styles.qualityItem, pressed && { opacity: 0.85 }]}>
                          <Text style={styles.qualityItemText}>{h}p</Text>
                          {qualityMode === 'resolution' && qualityHeight === h ? (
                            <Text style={styles.qualityBadge}>Selected</Text>
                          ) : null}
                        </Pressable>
                      ))
                  )}

                  <Pressable
                    onPress={() => {
                      setQualityMenuOpen(false);
                      scheduleHideControls();
                    }}
                    style={({ pressed }) => [styles.qualityClose, pressed && { opacity: 0.85 }]}>
                    <Text style={styles.qualityCloseText}>Close</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </Animated.View>
        </Pressable>
      </View>

      {/* Simple details area (non-fullscreen) */}
      {!fullscreen ? (
        <View style={styles.metaArea}>
          <Text style={styles.metaTitle} numberOfLines={1}>
            {video.title}
          </Text>
          <Text style={styles.metaSub} numberOfLines={2}>
            Swipe right side to change volume. Swipe left side for brightness overlay. Double-tap left/right to seek ±10s.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  playerWrap: {
    width: '100%',
    backgroundColor: '#000',
  },
  tapLayer: {
    flex: 1,
  },
  video: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  brightnessOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  spinnerWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinnerText: {
    marginTop: 10,
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  hud: {
    position: 'absolute',
    top: 18,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  hudText: {
    color: colors.text,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    overflow: 'hidden',
    fontWeight: '700',
  },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlayStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  errorTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 6,
  },
  errorBody: {
    color: colors.textMuted,
    textAlign: 'center',
    marginBottom: 14,
  },
  retryBtn: {
    backgroundColor: colors.red,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: {
    color: colors.text,
    fontWeight: '800',
  },
  controls: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.20)',
  },
  topBar: {
    paddingTop: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontWeight: '700',
    fontSize: 14,
    opacity: 0.95,
  },
  iconBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 12,
  },
  iconBtnPressed: {
    opacity: 0.85,
  },
  iconBtnText: {
    color: colors.text,
    fontWeight: '700',
  },
  centerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  bigBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigBtnPressed: {
    opacity: 0.85,
  },
  bigBtnText: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 16,
  },
  playBtnText: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 22,
  },
  bottomBar: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeText: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 12,
  },
  timeTextMuted: {
    color: colors.textMuted,
    fontWeight: '700',
    fontSize: 12,
  },
  sliderRow: {
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 3,
    borderRadius: 2,
  },
  sliderThumb: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
  },
  actionBtnPressed: {
    opacity: 0.85,
  },
  actionText: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 12,
  },
  qualityMenu: {
    marginTop: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.78)',
    padding: 12,
    gap: 10,
  },
  qualityTitle: {
    color: colors.text,
    fontWeight: '900',
    fontSize: 13,
  },
  qualityItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  qualityItemText: {
    color: colors.text,
    fontWeight: '800',
  },
  qualityBadge: {
    color: colors.red,
    fontWeight: '900',
  },
  qualityHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
  },
  qualityClose: {
    alignSelf: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  qualityCloseText: {
    color: colors.text,
    fontWeight: '800',
    fontSize: 12,
  },
  metaArea: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 6,
  },
  metaTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  metaSub: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
  },
});

