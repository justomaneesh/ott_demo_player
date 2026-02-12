export type VideoItem = {
  id: string;
  title: string;
  subtitle?: string;
  url: string;
  type: 'hls' | 'mp4';
};

