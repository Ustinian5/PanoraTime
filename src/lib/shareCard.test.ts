import { describe, expect, it } from 'vitest';
import { buildShareCardFilename, buildSliceFilename, createShareCardTextModel } from './shareCard';
import type { Recommendation } from '../types';

const recommendation: Recommendation = {
  id: 'city-lights',
  rank: 2,
  viewpoint: { yaw: 112, pitch: -2, fov: 68 },
  snapshot: 'data:image/png;base64,stub',
  score: 93,
  title: '街角亮起的晚风',
  reason: '明暗层次明确，远处灯光和近处街景形成生活叙事。',
  caption: '在转身的一瞬间，城市也有了温度。',
  tags: ['全景拾光', '城市', '夜色'],
  metrics: { composition: 92, light: 94, subject: 90, mood: 95, share: 94 }
};

describe('shareCard helpers', () => {
  it('builds a stable png filename from rank and title', () => {
    expect(buildShareCardFilename(recommendation)).toBe('PanoraTime-Top2-街角亮起的晚风.png');
  });

  it('builds a stable filename for the direct planar viewpoint slice', () => {
    expect(buildSliceFilename(recommendation)).toBe('PanoraTime-Slice-Top2-街角亮起的晚风.png');
  });

  it('creates the share card text model with normalized tags and score', () => {
    expect(createShareCardTextModel(recommendation)).toEqual({
      title: '街角亮起的晚风',
      caption: '在转身的一瞬间，城市也有了温度。',
      scoreText: '93',
      rankText: 'TOP 2',
      tagsText: '#全景拾光 #城市 #夜色'
    });
  });
});
