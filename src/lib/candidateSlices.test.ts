import { describe, expect, it } from 'vitest';
import { buildCandidateSlices, isLikelyInsta360Equirectangular, PLANAR_CANDIDATE_VIEWPOINTS } from './candidateSlices';

describe('candidate slice generation', () => {
  it('samples fixed panoramic directions and captures planar images for the model', async () => {
    const captured: string[] = [];
    const slices = await buildCandidateSlices(async (viewpoint, options) => {
      captured.push(`${viewpoint.yaw}:${viewpoint.pitch}:${viewpoint.fov}:${options.width}x${options.height}`);
      return `data:image/png;base64,${viewpoint.yaw}`;
    });

    expect(slices).toHaveLength(PLANAR_CANDIDATE_VIEWPOINTS.length);
    expect(slices[0]).toEqual({
      id: 'slice-000',
      label: '正前方视角',
      viewpoint: { yaw: 0, pitch: 0, fov: 68 },
      image: 'data:image/png;base64,0'
    });
    expect(captured[0]).toBe('0:0:68:1280x720');
  });

  it('accepts Insta360-style 2:1 equirectangular exports and rejects normal photos', () => {
    expect(isLikelyInsta360Equirectangular(6080, 3040)).toBe(true);
    expect(isLikelyInsta360Equirectangular(4000, 2250)).toBe(false);
  });
});
