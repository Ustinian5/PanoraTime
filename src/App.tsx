import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Image as ImageIcon,
  LoaderCircle,
  KeyRound,
  Share2,
  Sparkles,
  Upload,
  WandSparkles
} from 'lucide-react';
import { PanoramaViewer, type PanoramaViewerHandle } from './components/PanoramaViewer';
import { buildCandidateSlices, inspectPanoramaImage } from './lib/candidateSlices';
import { getAiHealth, type AiHealth } from './lib/aiHealth';
import { saveAiConfig } from './lib/aiConfig';
import { generateBestViewWithSeedream } from './lib/realAiClient';
import { buildShareCardFilename, buildSliceFilename, renderShareCardToDataUrl } from './lib/shareCard';
import type { PanoramaImage, Recommendation } from './types';
import './App.css';

type AppStage = 'idle' | 'viewing' | 'analyzing' | 'recommended' | 'card';

const DEMO_IMAGE: PanoramaImage = {
  src: '/demo-panorama.svg',
  name: 'PanoraTime 内置示例全景',
  source: 'demo'
};

const metricLabels: Record<keyof Recommendation['metrics'], string> = {
  composition: '构图',
  light: '光线',
  subject: '主体',
  mood: '氛围',
  share: '分享'
};

const providerLabels: Record<AiHealth['provider'], string> = {
  openai: 'OpenAI',
  ark: '火山 Ark',
  unknown: '未连接'
};

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, payload] = dataUrl.split(',');
  const mime = header.match(/data:(.*?);base64/)?.[1] || 'image/png';
  const binary = window.atob(payload || '');
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

function App() {
  const viewerRef = useRef<PanoramaViewerHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stage, setStage] = useState<AppStage>('idle');
  const [panorama, setPanorama] = useState<PanoramaImage | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [selectedRecommendation, setSelectedRecommendation] = useState<Recommendation | null>(null);
  const [sharePreview, setSharePreview] = useState<string>('');
  const [analysisStep, setAnalysisStep] = useState(0);
  const [panoramaNotice, setPanoramaNotice] = useState('');
  const [analysisError, setAnalysisError] = useState('');
  const [aiHealth, setAiHealth] = useState<AiHealth>({
    ok: false,
    model: 'checking',
    provider: 'unknown',
    baseUrlConfigured: false,
    aiConfigured: false
  });
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [providerInput, setProviderInput] = useState<'openai' | 'ark'>('ark');
  const [modelInput, setModelInput] = useState('doubao-seedream-4-0-250828');
  const [baseUrlInput, setBaseUrlInput] = useState('https://ark.cn-beijing.volces.com/api/v3');
  const [configMessage, setConfigMessage] = useState('');
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  const isReady = stage !== 'idle' && panorama;
  const currentRecommendation = selectedRecommendation ?? recommendations[0] ?? null;

  const analysisLines = useMemo(
    () => ['生成无畸变候选切片', '发送 Seedream 4.0', '选择最佳透视视角', '整理最美视角结果'],
    []
  );

  useEffect(() => {
    getAiHealth().then(setAiHealth);
  }, []);

  useEffect(() => {
    if (stage !== 'analyzing') {
      return;
    }
    const timer = window.setInterval(() => {
      setAnalysisStep((step) => (step + 1) % analysisLines.length);
    }, 520);
    return () => window.clearInterval(timer);
  }, [analysisLines.length, stage]);

  useEffect(() => {
    return () => {
      if (panorama?.source === 'upload') {
        URL.revokeObjectURL(panorama.src);
      }
    };
  }, [panorama]);

  const loadPanorama = (nextPanorama: PanoramaImage) => {
    if (panorama?.source === 'upload') {
      URL.revokeObjectURL(panorama.src);
    }
    setPanorama(nextPanorama);
    setStage('viewing');
    setRecommendations([]);
    setSelectedRecommendation(null);
    setSharePreview('');
    setAnalysisError('');
  };

  const handleDemo = () => {
    setPanoramaNotice('Demo 图为 2:1 等距柱状全景，可用于验证完整 AI 取景流程。');
    loadPanorama(DEMO_IMAGE);
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const src = URL.createObjectURL(file);
    event.target.value = '';

    try {
      const info = await inspectPanoramaImage(src);
      setPanoramaNotice(
        info.compatible
          ? `已识别为 ${info.width} x ${info.height} 的 2:1 全景导出图，兼容影石/Insta360 常见 JPG 输出。`
          : `当前图片为 ${info.width} x ${info.height}，不是典型 2:1 全景导出图；仍可导入，但 AI 取景效果会受影响。`
      );
      loadPanorama({ src, name: file.name, source: 'upload' });
    } catch (error) {
      setPanoramaNotice(error instanceof Error ? error.message : '图片读取失败');
      URL.revokeObjectURL(src);
    }
  };

  const analyzePanorama = async () => {
    if (!viewerRef.current || !panorama) {
      return;
    }

    const health = await getAiHealth();
    setAiHealth(health);
    if (!health.aiConfigured) {
      setAnalysisError('真实多模态 AI 尚未配置：请在 .env 中填入 ARK_API_KEY 或 OPENAI_API_KEY。');
      return;
    }

    setStage('analyzing');
    setAnalysisStep(0);
    setSharePreview('');
      setAnalysisError('');

    try {
      await new Promise((resolve) => window.setTimeout(resolve, 500));
      const slices = await buildCandidateSlices((viewpoint, options) => viewerRef.current!.capture(viewpoint, options));
      const results = await generateBestViewWithSeedream(slices);
      setRecommendations(results);
      setSelectedRecommendation(results[0]);
      viewerRef.current.lookAt(results[0].viewpoint);
      setStage('recommended');
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : '真实 AI 分析失败');
      setStage('viewing');
    }
  };

  const chooseRecommendation = (recommendation: Recommendation) => {
    setSelectedRecommendation(recommendation);
    setSharePreview('');
    viewerRef.current?.lookAt(recommendation.viewpoint);
    setStage('recommended');
  };

  const createShareCard = async (recommendation: Recommendation) => {
    setSelectedRecommendation(recommendation);
    const dataUrl = await renderShareCardToDataUrl(recommendation);
    setSharePreview(dataUrl);
    setStage('card');
  };

  const downloadShareCard = async () => {
    if (!currentRecommendation) {
      return;
    }
    const dataUrl = sharePreview || (await renderShareCardToDataUrl(currentRecommendation));
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = buildShareCardFilename(currentRecommendation);
    link.click();
    setSharePreview(dataUrl);
  };

  const downloadSelectedSlice = () => {
    if (!currentRecommendation) {
      return;
    }
    const href = currentRecommendation.snapshot.startsWith('data:')
      ? URL.createObjectURL(dataUrlToBlob(currentRecommendation.snapshot))
      : currentRecommendation.snapshot;
    const link = document.createElement('a');
    link.href = href;
    link.download = buildSliceFilename(currentRecommendation);
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (href.startsWith('blob:')) {
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
  };

  const saveLocalAiConfig = async () => {
    setIsSavingConfig(true);
    setConfigMessage('');
    try {
      const nextHealth = await saveAiConfig({
        apiKey: apiKeyInput,
        model: modelInput,
        baseUrl: baseUrlInput,
        provider: providerInput
      });
      setAiHealth(nextHealth);
      setApiKeyInput('');
      setConfigMessage('已保存到本地 .env，真实 AI 分析已启用。');
      setAnalysisError('');
    } catch (error) {
      setConfigMessage(error instanceof Error ? error.message : '保存 AI 配置失败');
    } finally {
      setIsSavingConfig(false);
    }
  };

  return (
    <main className="app-shell">
      <section className="hero-section">
        <nav className="top-bar" aria-label="主导航">
          <div className="brand-mark">
            <Camera size={22} />
            <span>全景拾光 PanoraTime</span>
          </div>
          <div className="status-pill">
            <Sparkles size={16} />
            <span>
              {aiHealth.aiConfigured
                ? `真实 AI 已配置 · ${providerLabels[aiHealth.provider]} · ${aiHealth.imageModel || aiHealth.model}`
                : '真实 AI 未配置'}
            </span>
          </div>
        </nav>

        <div className="hero-grid">
          <div className="hero-copy">
            <div className="eyebrow">360° LIFE STORY FINDER</div>
            <h1>一张全景照片，发现多个美好瞬间。</h1>
            <p>导入影石等设备导出的 360°全景照片，多模态模型自动选择最美视角并输出平面切片。</p>
            <div className="hero-actions">
              <button className="primary-action" type="button" onClick={() => fileInputRef.current?.click()}>
                <Upload size={19} />
                上传全景图
              </button>
              <button className="secondary-action" type="button" onClick={handleDemo}>
                <ImageIcon size={19} />
                使用 Demo
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleUpload} />
            </div>
            <div className="feature-row">
              <span>全景浏览</span>
              <span>真实多模态评估</span>
              <span>平面切片输出</span>
            </div>
          </div>

          <div className="hero-preview" aria-hidden="true">
            <div className="preview-window">
              <div className="preview-sky" />
              <div className="preview-horizon" />
              <div className="preview-card">
                <span>TOP 1</span>
                <strong>暮色里的生活切片</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="workspace-section" id="workspace">
        <div className="workspace-header">
          <div>
            <span className="section-kicker">WORKSPACE</span>
            <h2>全景取景工作台</h2>
          </div>
          <div className="file-chip">{panorama ? panorama.name : '等待上传或 Demo 图片'}</div>
        </div>
        {panoramaNotice && <div className="notice-bar">{panoramaNotice}</div>}
        {!aiHealth.aiConfigured && (
          <div className="notice-bar ai-warning">
            当前未检测到 ARK_API_KEY 或 OPENAI_API_KEY。可以浏览全景；配置 .env 后即可调用 Seedream 4.0 生成最美平面图。
          </div>
        )}

        {!aiHealth.aiConfigured && (
          <div className="config-panel">
            <div>
              <span className="section-kicker">LOCAL AI CONFIG</span>
              <h3>本地配置真实多模态模型</h3>
              <p>API Key 只会写入当前项目的本地 .env。AI 取景会调用 Seedream 4.0 生成最美平面图。</p>
            </div>
            <div className="config-form">
              <select
                value={providerInput}
                onChange={(event) => {
                  const provider = event.target.value as 'openai' | 'ark';
                  setProviderInput(provider);
                  if (provider === 'ark') {
                    setBaseUrlInput('https://ark.cn-beijing.volces.com/api/v3');
                    setModelInput('doubao-seedream-4-0-250828');
                  } else {
                    setBaseUrlInput('');
                    setModelInput('gpt-4.1-mini');
                  }
                }}
                aria-label="AI 服务商"
              >
                <option value="ark">火山 Ark</option>
                <option value="openai">OpenAI</option>
              </select>
              <input
                type="password"
                value={apiKeyInput}
                placeholder={providerInput === 'ark' ? 'Ark API Key' : 'OpenAI API Key'}
                onChange={(event) => setApiKeyInput(event.target.value)}
              />
              <input
                type="text"
                value={baseUrlInput}
                placeholder={providerInput === 'ark' ? 'https://ark.cn-beijing.volces.com/api/v3' : '可选 OpenAI Base URL'}
                onChange={(event) => setBaseUrlInput(event.target.value)}
              />
              <input
                type="text"
                value={modelInput}
                placeholder={providerInput === 'ark' ? 'doubao-seedream-4-0-250828' : 'gpt-4.1-mini'}
                onChange={(event) => setModelInput(event.target.value)}
              />
              <button className="secondary-action" type="button" disabled={isSavingConfig} onClick={saveLocalAiConfig}>
                {isSavingConfig ? <LoaderCircle className="spin" size={18} /> : <KeyRound size={18} />}
                保存本地配置
              </button>
            </div>
            {configMessage && <div className="config-message">{configMessage}</div>}
          </div>
        )}

        <div className="workspace-grid">
          <div className="viewer-panel">
            {isReady ? (
              <PanoramaViewer ref={viewerRef} imageSrc={panorama.src} />
            ) : (
              <div className="empty-viewer">
                <ImageIcon size={52} />
                <h3>开始一次全景拾光</h3>
                <p>选择本地图片或启动内置 Demo。</p>
                <div className="empty-actions">
                  <button className="primary-action" type="button" onClick={handleDemo}>
                    <ImageIcon size={18} />
                    使用 Demo
                  </button>
                  <button className="secondary-action" type="button" onClick={() => fileInputRef.current?.click()}>
                    <Upload size={18} />
                    上传图片
                  </button>
                </div>
              </div>
            )}
          </div>

          <aside className="insight-panel">
            <div className="panel-heading">
              <div>
                <span className="section-kicker">AI VIEWFINDER</span>
                <h2>智能推荐</h2>
              </div>
              <button
                className="analyze-button"
                type="button"
                disabled={!isReady || stage === 'analyzing'}
                onClick={analyzePanorama}
              >
                {stage === 'analyzing' ? <LoaderCircle className="spin" size={18} /> : <WandSparkles size={18} />}
                AI 寻找最美视角
              </button>
            </div>

            {stage === 'analyzing' && (
              <div className="analysis-box">
                <div className="scan-line" />
                <LoaderCircle className="spin" size={28} />
                <strong>{analysisLines[analysisStep]}</strong>
                <span>正在先把全景图投影为普通透视候选图，再交给 Seedream 4.0 选择和生成</span>
              </div>
            )}

            {analysisError && (
              <div className="error-box">
                <strong>AI 分析未完成</strong>
                <span>{analysisError}</span>
                <small>请确认本地后端已启动，且 .env 中配置了 ARK_API_KEY 或 OPENAI_API_KEY。</small>
              </div>
            )}

            {stage !== 'analyzing' && recommendations.length === 0 && (
              <div className="empty-results">
                <Sparkles size={28} />
                <h3>AI 生成的最美平面图会显示在这里</h3>
                <p>系统会先生成多张普通透视候选图，再由 Seedream 4.0 选择并生成最适合分享的平面视角。</p>
              </div>
            )}

            {recommendations.length > 0 && (
              <div className="recommendation-list">
                {recommendations.map((item) => (
                  <button
                    type="button"
                    className={`recommendation-card ${selectedRecommendation?.id === item.id ? 'active' : ''}`}
                    key={item.id}
                    onClick={() => chooseRecommendation(item)}
                  >
                    <img src={item.snapshot} alt={item.title} />
                    <div className="recommendation-copy">
                      <div className="rank-row">
                        <span>TOP {item.rank}</span>
                        <strong>{item.score}</strong>
                      </div>
                      <h3>{item.title}</h3>
                      <p>{item.reason}</p>
                      <div className="tag-row">
                        {item.tags.map((tag) => (
                          <span key={tag}>#{tag}</span>
                        ))}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>

        {currentRecommendation && (
          <div className="share-section">
            <div className="share-detail">
              <div className="share-image-wrap">
                <img src={currentRecommendation.snapshot} alt={currentRecommendation.title} />
              </div>
              <div className="share-copy">
                <span className="section-kicker">SELECTED MOMENT</span>
                <h2>{currentRecommendation.title}</h2>
                <p>{currentRecommendation.caption}</p>
                <div className="metrics-grid">
                  {Object.entries(currentRecommendation.metrics).map(([key, value]) => (
                    <div className="metric-item" key={key}>
                      <span>{metricLabels[key as keyof Recommendation['metrics']]}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
                <div className="share-actions">
                  <button className="primary-action" type="button" onClick={downloadSelectedSlice}>
                    <Download size={18} />
                    下载最美视角切片
                  </button>
                  <button className="primary-action" type="button" onClick={() => createShareCard(currentRecommendation)}>
                    <Share2 size={18} />
                    生成分享卡片
                  </button>
                  <button className="secondary-action" type="button" onClick={downloadShareCard}>
                    <Download size={18} />
                    下载分享卡片
                  </button>
                </div>
              </div>
            </div>

            <div className="card-preview">
              {sharePreview ? (
                <img src={sharePreview} alt="分享卡片预览" />
              ) : (
                <div className="card-placeholder">
                  <Share2 size={34} />
                  <strong>分享卡片预览</strong>
                  <span>选择推荐视角后生成适合朋友圈/小红书的图文卡片</span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

export default App;
