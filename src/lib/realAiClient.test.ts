import { describe, expect, it } from 'vitest';
import { buildCandidateSheetLayout, mergeAiSelectionsWithSlices } from './realAiClient';
import type { CandidateSlice } from './candidateSlices';

const slices: CandidateSlice[] = [
  {
    id: 'slice-000',
    label: '正前方视角',
    viewpoint: { yaw: 0, pitch: 0, fov: 68 },
    image: 'data:image/png;base64,a'
  },
  {
    id: 'slice-045',
    label: '右前方视角',
    viewpoint: { yaw: 45, pitch: 0, fov: 68 },
    image: 'data:image/png;base64,b'
  },
  {
    id: 'slice-090',
    label: '右侧视角',
    viewpoint: { yaw: 90, pitch: 0, fov: 68 },
    image: 'data:image/png;base64,c'
  }
];

describe('mergeAiSelectionsWithSlices', () => {
  it('lays out panoramic candidate slices as perspective-photo sheet cells', () => {
    const layout = buildCandidateSheetLayout(12);

    expect(layout).toMatchObject({
      columns: 4,
      rows: 3,
      cellWidth: 512,
      cellHeight: 288,
      width: 2048,
      height: 864
    });
    expect(layout.cells[0]).toEqual({ x: 0, y: 0, width: 512, height: 288 });
    expect(layout.cells[11]).toEqual({ x: 1536, y: 576, width: 512, height: 288 });
  });

  it('turns model selections into ranked recommendations using planar slice images', () => {
    const recommendations = mergeAiSelectionsWithSlices(slices, {
      recommendations: [
        {
          sliceId: 'slice-090',
          score: 94,
          title: '灯光和街景形成叙事',
          reason: '主体明确，近景和远景之间有层次。',
          caption: '把晚风里的城市温度留下来。',
          tags: ['城市', '夜色'],
          metrics: { composition: 94, light: 95, subject: 90, mood: 96, share: 94 }
        }
      ]
    });

    expect(recommendations).toHaveLength(1);
    expect(recommendations[0]).toMatchObject({
      id: 'slice-090',
      rank: 1,
      snapshot: 'data:image/png;base64,c',
      viewpoint: { yaw: 90, pitch: 0, fov: 68 },
      title: '灯光和街景形成叙事'
    });
  });
});
