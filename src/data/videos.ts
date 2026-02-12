import type { VideoItem } from '../types/video';

// Note: public test streams. Swap with your gospel HLS URLs anytime.
export const videos: VideoItem[] = [
  {
    id: 'gospel-1',
    title: 'Gospel Stream (HLS)',
    subtitle: 'Adaptive bitrate demo',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    type: 'hls',
  },
  {
    id: 'gospel-2',
    title: 'Big Buck Bunny (MP4)',
    subtitle: 'Fallback MP4 sample',
    url: 'https://download.blender.org/peach/bigbuckbunny_movies/BigBuckBunny_1080p.mp4',
    type: 'mp4',
  },
  {
    id: 'gospel-3',
    title: 'Sintel (HLS)',
    subtitle: 'Multi-variant playlist',
    url: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8',
    type: 'hls',
  },
  {
    id: 'gospel-4',
    title: 'Tears of Steel (HLS)',
    subtitle: 'Adaptive bitrate playlist',
    url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
    type: 'hls',
  },
  {
    id: 'gospel-5',
    title: 'BipBop (HLS)',
    subtitle: 'Apple sample stream',
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8',
    type: 'hls',
  },
];

