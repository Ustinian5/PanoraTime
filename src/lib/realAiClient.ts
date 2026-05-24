import type { Recommendation } from '../types';
import type { CandidateSlice } from './candidateSlices';

export type AiSelection = {
  sliceId: string;
  score: number;
  title: string;
  reason: string;
  caption: string;
  tags: string[];
  metrics: Recommendation['metrics'];
};

export type AiAnalysisResponse = {
  recommendations: AiSelection[];
};

type SeedreamSelection = AiSelection & {
  image: string;
};

type SeedreamResponse = {
  recommendations: SeedreamSelection[];
};

export function buildCandidateSheetLayout(count: number) {
  const columns = 4;
  const rows = Math.ceil(count / columns);
  const cellWidth = 512;
  const cellHeight = 288;
  return {
    columns,
    rows,
    cellWidth,
    cellHeight,
    width: columns * cellWidth,
    height: rows * cellHeight,
    cells: Array.from({ length: count }, (_, index) => ({
      x: (index % columns) * cellWidth,
      y: Math.floor(index / columns) * cellHeight,
      width: cellWidth,
      height: cellHeight
    }))
  };
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 80;
  }
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function mergeAiSelectionsWithSlices(
  slices: CandidateSlice[],
  response: AiAnalysisResponse
): Recommendation[] {
  const byId = new Map(slices.map((slice) => [slice.id, slice]));
  const recommendations: Recommendation[] = [];

  response.recommendations.slice(0, 3).forEach((selection) => {
    const slice = byId.get(selection.sliceId);
    if (!slice) {
      return;
    }

    recommendations.push({
      id: slice.id,
      rank: (recommendations.length + 1) as 1 | 2 | 3,
      viewpoint: slice.viewpoint,
      snapshot: slice.image,
      score: clampScore(selection.score),
      title: selection.title,
      reason: selection.reason,
      caption: selection.caption,
      tags: selection.tags.slice(0, 5),
      metrics: {
        composition: clampScore(selection.metrics.composition),
        light: clampScore(selection.metrics.light),
        subject: clampScore(selection.metrics.subject),
        mood: clampScore(selection.metrics.mood),
        share: clampScore(selection.metrics.share)
      }
    });
  });

  return recommendations;
}

export async function analyzeSlicesWithRealAi(slices: CandidateSlice[]): Promise<Recommendation[]> {
  const response = await fetch('/api/analyze-viewpoints', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      candidates: slices.map((slice) => ({
        id: slice.id,
        label: slice.label,
        viewpoint: slice.viewpoint,
        image: slice.image
      }))
    })
  });

  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(detail?.error || `AI 分析失败，HTTP ${response.status}`);
  }

  const data = (await response.json()) as AiAnalysisResponse;
  const recommendations = mergeAiSelectionsWithSlices(slices, data);

  if (recommendations.length === 0) {
    throw new Error('模型没有返回可用视角，请更换全景图或稍后重试。');
  }

  return recommendations;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法读取全景图，请换用 JPG/PNG 格式。'));
    image.src = src;
  });
}

export async function preparePanoramaForSeedream(src: string): Promise<string> {
  const image = await loadImage(src);
  const maxWidth = 2048;
  const ratio = image.naturalWidth / Math.max(image.naturalHeight, 1);
  const width = Math.min(maxWidth, image.naturalWidth);
  const height = Math.max(1, Math.round(width / ratio));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('浏览器不支持图片预处理。');
  }
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export async function prepareCandidateSheetForSeedream(slices: CandidateSlice[]): Promise<string> {
  if (slices.length === 0) {
    throw new Error('缺少候选平面切片，无法生成 Seedream 输入图。');
  }
  const layout = buildCandidateSheetLayout(slices.length);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('浏览器不支持候选图拼接。');
  }
  context.fillStyle = '#0f172a';
  context.fillRect(0, 0, canvas.width, canvas.height);

  for (const [index, slice] of slices.entries()) {
    const image = await loadImage(slice.image);
    const cell = layout.cells[index];
    context.drawImage(image, cell.x, cell.y, cell.width, cell.height);
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}

async function resizeGeneratedFlatImage(src: string): Promise<string> {
  const image = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('浏览器不支持平面图导出。');
  }
  const sourceRatio = image.naturalWidth / Math.max(image.naturalHeight, 1);
  const targetRatio = canvas.width / canvas.height;
  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  let sourceX = 0;
  let sourceY = 0;
  if (sourceRatio > targetRatio) {
    sourceWidth = Math.round(sourceHeight * targetRatio);
    sourceX = Math.round((image.naturalWidth - sourceWidth) / 2);
  } else if (sourceRatio < targetRatio) {
    sourceHeight = Math.round(sourceWidth / targetRatio);
    sourceY = Math.round((image.naturalHeight - sourceHeight) / 2);
  }
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

export async function generateBestViewWithSeedream(slices: CandidateSlice[]): Promise<Recommendation[]> {
  const image = await prepareCandidateSheetForSeedream(slices);
  const response = await fetch('/api/seedream-viewpoint', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image })
  });

  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(detail?.error || `Seedream 生成失败，HTTP ${response.status}`);
  }

  const data = (await response.json()) as SeedreamResponse;
  const first = data.recommendations?.[0];
  if (!first?.image) {
    throw new Error('Seedream 没有返回可用的平面图。');
  }
  const snapshot = await resizeGeneratedFlatImage(first.image);

  return [
    {
      id: first.sliceId || 'seedream-best-view',
      rank: 1,
      viewpoint: { yaw: 0, pitch: 0, fov: 68 },
      snapshot,
      score: clampScore(first.score),
      title: first.title,
      reason: first.reason,
      caption: first.caption,
      tags: first.tags.slice(0, 5),
      metrics: {
        composition: clampScore(first.metrics.composition),
        light: clampScore(first.metrics.light),
        subject: clampScore(first.metrics.subject),
        mood: clampScore(first.metrics.mood),
        share: clampScore(first.metrics.share)
      }
    }
  ];
}
