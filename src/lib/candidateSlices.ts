import type { Viewpoint } from '../types';

export type CandidateSlice = {
  id: string;
  label: string;
  viewpoint: Viewpoint;
  image: string;
};

export const CANDIDATE_SLICE_SIZE = {
  width: 1280,
  height: 720
} as const;

export const PLANAR_CANDIDATE_VIEWPOINTS: Array<{ id: string; label: string; viewpoint: Viewpoint }> = [
  { id: 'slice-000', label: '正前方视角', viewpoint: { yaw: 0, pitch: 0, fov: 68 } },
  { id: 'slice-030', label: '右前 30 度', viewpoint: { yaw: 30, pitch: 0, fov: 68 } },
  { id: 'slice-060', label: '右前 60 度', viewpoint: { yaw: 60, pitch: 0, fov: 68 } },
  { id: 'slice-090', label: '右侧视角', viewpoint: { yaw: 90, pitch: 0, fov: 68 } },
  { id: 'slice-120', label: '右后 120 度', viewpoint: { yaw: 120, pitch: 0, fov: 68 } },
  { id: 'slice-150', label: '右后 150 度', viewpoint: { yaw: 150, pitch: 0, fov: 68 } },
  { id: 'slice-180', label: '正后方视角', viewpoint: { yaw: 180, pitch: 0, fov: 68 } },
  { id: 'slice-210', label: '左后 210 度', viewpoint: { yaw: 210, pitch: 0, fov: 68 } },
  { id: 'slice-240', label: '左后 240 度', viewpoint: { yaw: 240, pitch: 0, fov: 68 } },
  { id: 'slice-270', label: '左侧视角', viewpoint: { yaw: 270, pitch: 0, fov: 68 } },
  { id: 'slice-300', label: '左前 300 度', viewpoint: { yaw: 300, pitch: 0, fov: 68 } },
  { id: 'slice-330', label: '左前 330 度', viewpoint: { yaw: 330, pitch: 0, fov: 68 } }
];

export async function buildCandidateSlices(
  capture: (viewpoint: Viewpoint, options: typeof CANDIDATE_SLICE_SIZE) => Promise<string>
): Promise<CandidateSlice[]> {
  const slices: CandidateSlice[] = [];

  for (const candidate of PLANAR_CANDIDATE_VIEWPOINTS) {
    slices.push({
      ...candidate,
      image: await capture(candidate.viewpoint, CANDIDATE_SLICE_SIZE)
    });
  }

  return slices;
}

export function isLikelyInsta360Equirectangular(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) {
    return false;
  }
  const ratio = width / height;
  return width >= 3000 && height >= 1500 && Math.abs(ratio - 2) <= 0.08;
}

export function inspectPanoramaImage(src: string): Promise<{ width: number; height: number; compatible: boolean }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      resolve({
        width: image.naturalWidth,
        height: image.naturalHeight,
        compatible: isLikelyInsta360Equirectangular(image.naturalWidth, image.naturalHeight)
      });
    };
    image.onerror = () => reject(new Error('无法读取图片尺寸，请换用 JPG/PNG 格式的全景导出图。'));
    image.src = src;
  });
}
