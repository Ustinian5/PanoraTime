export type PanoramaImage = {
  src: string;
  name: string;
  source: 'upload' | 'demo';
};

export type Viewpoint = {
  yaw: number;
  pitch: number;
  fov: number;
};

export type Recommendation = {
  id: string;
  rank: 1 | 2 | 3;
  viewpoint: Viewpoint;
  snapshot: string;
  score: number;
  title: string;
  reason: string;
  caption: string;
  tags: string[];
  metrics: {
    composition: number;
    light: number;
    subject: number;
    mood: number;
    share: number;
  };
};
