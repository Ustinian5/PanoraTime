import type { Recommendation } from '../types';

export type ShareCardTextModel = {
  title: string;
  caption: string;
  scoreText: string;
  rankText: string;
  tagsText: string;
};

export function buildShareCardFilename(recommendation: Recommendation): string {
  const safeTitle = recommendation.title.replace(/[\\/:*?"<>|]/g, '').trim();
  return `PanoraTime-Top${recommendation.rank}-${safeTitle}.png`;
}

export function buildSliceFilename(recommendation: Recommendation): string {
  const safeTitle = recommendation.title.replace(/[\\/:*?"<>|]/g, '').trim();
  return `PanoraTime-Slice-Top${recommendation.rank}-${safeTitle}.png`;
}

export function createShareCardTextModel(recommendation: Recommendation): ShareCardTextModel {
  return {
    title: recommendation.title,
    caption: recommendation.caption,
    scoreText: String(recommendation.score),
    rankText: `TOP ${recommendation.rank}`,
    tagsText: recommendation.tags.map((tag) => `#${tag}`).join(' ')
  };
}

function drawRoundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function drawWrappedText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
) {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';

  chars.forEach((char) => {
    const next = current + char;
    if (context.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = char;
    } else {
      current = next;
    }
  });

  if (current) {
    lines.push(current);
  }

  lines.slice(0, maxLines).forEach((line, index) => {
    context.fillText(index === maxLines - 1 && lines.length > maxLines ? `${line.slice(0, -1)}...` : line, x, y + index * lineHeight);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法加载分享卡片图片'));
    image.src = src;
  });
}

export async function renderShareCardToDataUrl(recommendation: Recommendation): Promise<string> {
  const width = 1080;
  const height = 1440;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('当前浏览器不支持 Canvas 下载');
  }

  const model = createShareCardTextModel(recommendation);
  const image = await loadImage(recommendation.snapshot);

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#f7fbff');
  background.addColorStop(0.48, '#fff8f0');
  background.addColorStop(1, '#f1edff');
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  context.save();
  drawRoundedRect(context, 72, 78, 936, 720, 42);
  context.clip();
  context.drawImage(image, 72, 78, 936, 720);
  context.restore();

  context.fillStyle = '#ffffff';
  context.shadowColor = 'rgba(74, 79, 130, 0.18)';
  context.shadowBlur = 36;
  context.shadowOffsetY = 20;
  drawRoundedRect(context, 104, 728, 872, 568, 38);
  context.fill();
  context.shadowColor = 'transparent';

  context.fillStyle = '#6255f6';
  context.font = '700 30px "Microsoft YaHei", sans-serif';
  context.fillText(model.rankText, 152, 808);

  context.fillStyle = '#111827';
  context.font = '700 58px "Microsoft YaHei", sans-serif';
  drawWrappedText(context, model.title, 152, 890, 650, 72, 2);

  context.fillStyle = '#4b5563';
  context.font = '400 34px "Microsoft YaHei", sans-serif';
  drawWrappedText(context, model.caption, 152, 1038, 730, 50, 3);

  context.fillStyle = '#6b7280';
  context.font = '400 28px "Microsoft YaHei", sans-serif';
  drawWrappedText(context, model.tagsText, 152, 1190, 740, 42, 2);

  context.fillStyle = '#111827';
  context.font = '700 72px "Inter", "Microsoft YaHei", sans-serif';
  context.fillText(model.scoreText, 810, 868);
  context.fillStyle = '#6b7280';
  context.font = '500 24px "Inter", sans-serif';
  context.fillText('AI SCORE', 800, 908);

  context.fillStyle = '#111827';
  context.font = '700 30px "Inter", "Microsoft YaHei", sans-serif';
  context.fillText('PanoraTime', 152, 1260);
  context.fillStyle = '#6b7280';
  context.font = '400 24px "Microsoft YaHei", sans-serif';
  context.fillText('一张全景照片，发现多个美好瞬间。', 152, 1298);

  return canvas.toDataURL('image/png');
}
