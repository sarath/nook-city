import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CITIES, GEM_CATEGORY_META, RARITY_META } from '../../lib/cities';
import { formatCountdown, isNearTouristTrap } from '../../lib/nookUtils';
import {
  analyzeDrawable,
  computeBlitzMultiplier,
  getCameraErrorMessage,
  isLiveCameraSupported,
  LIVE_CAMERA_CONSTRAINTS,
  loadImageSignature,
  scoreSnapLocally,
  signatureSimilarity,
  type CaptureSourceKind,
  type FrameMetrics,
} from '../../lib/camera';
import { buildPhotoLog, computePassportStamps, isPhotoBy } from '../../lib/passport';
import type { SnapSubmissionOutcome, UseNookGameResult } from '../../hooks/useNookGame';
import type { CityName, GemCategory, SnapMode } from '../../types/nook';
import { categoryToIcon, NookIcon } from '../icons/NookIcons';
import { PolaroidRevealModal } from './PolaroidRevealModal';

const CATEGORIES: readonly GemCategory[] = [
  'alley',
  'espresso',
  'mural',
  'courtyard',
  'bookshop',
  'rooftop',
  'street-cat',
  'noodles',
  'quirky-spot',
];

const CATEGORY_SMART_NAMES: Record<GemCategory, string> = {
  alley: 'Tiled Shortcut Stairway',
  espresso: 'Tiny Window Espresso Bar',
  mural: 'Backstreet Azulejo Mural',
  courtyard: 'Sunlit Fig Courtyard',
  bookshop: 'Cedar Indie Book Nook',
  rooftop: 'Quiet Terracotta Overlook',
  'street-cat': 'Sunbathing Corner Tabby',
  noodles: 'Lantern Counter Broth',
  'quirky-spot': 'Brass Mailbox Curio',
};

/** Longest side of the JPEG we upload to Storage. */
const MAX_UPLOAD_DIM = 1024;
const LIVE_SAMPLE_MS = 700;

interface CapturedSnap {
  dataUrl: string | null;
  blob: Blob | null;
  metrics: FrameMetrics;
  signature: number[] | null;
  source: CaptureSourceKind;
}

type ViewfinderSource = 'scene' | 'live';

const FALLBACK_METRICS: FrameMetrics = { brightness: 0.62, saturation: 0.65, edgeDetail: 0.58 };

function buildSmartTitle(category: GemCategory, district: string): string {
  const base = CATEGORY_SMART_NAMES[category];
  return district ? `${district} ${base}` : base;
}

/** Draw any source into a (downscaled) canvas, read its real pixels and encode a JPEG. */
async function captureDrawable(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  kind: CaptureSourceKind,
): Promise<CapturedSnap | null> {
  if (!srcW || !srcH) return null;
  const scale = Math.min(1, MAX_UPLOAD_DIM / Math.max(srcW, srcH));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, Math.round(srcW * scale));
  canvas.height = Math.max(64, Math.round(srcH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const analysis = analyzeDrawable(canvas, canvas.width, canvas.height);
  const { blob, dataUrl } = await canvasToJpeg(canvas);
  return {
    dataUrl,
    blob,
    metrics: analysis?.metrics ?? FALLBACK_METRICS,
    signature: analysis?.signature ?? null,
    source: kind,
  };
}

async function canvasToJpeg(
  canvas: HTMLCanvasElement,
): Promise<{ blob: Blob | null; dataUrl: string | null }> {
  let dataUrl: string | null = null;
  try {
    dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    dataUrl = null;
  }
  if (!dataUrl || dataUrl === 'data:,') {
    return { blob: null, dataUrl: null };
  }
  const blob = await new Promise<Blob | null>((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.86);
    } catch {
      resolve(null);
    }
  });
  return { blob, dataUrl };
}

function renderCategoryScene(
  canvas: HTMLCanvasElement,
  category: GemCategory,
  city: CityName,
  district: string,
  isNight: boolean,
  seed: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const shift = ((seed % 5) - 2) * 10;

  // Sky / backdrop gradient
  const skyGrad = ctx.createLinearGradient(0, 0, w, h);
  if (isNight) {
    skyGrad.addColorStop(0, '#0F172A');
    skyGrad.addColorStop(0.55, '#1E293B');
    skyGrad.addColorStop(1, '#3B1F2B');
  } else if (city === 'Kyoto') {
    skyGrad.addColorStop(0, '#F5E7C6');
    skyGrad.addColorStop(0.5, '#E4A853');
    skyGrad.addColorStop(1, '#2D7A5E');
  } else if (city === 'San Francisco') {
    skyGrad.addColorStop(0, '#DCE7F3');
    skyGrad.addColorStop(0.55, '#F4A261');
    skyGrad.addColorStop(1, '#264653');
  } else {
    skyGrad.addColorStop(0, '#FFF1C9');
    skyGrad.addColorStop(0.52, '#FF8A5B');
    skyGrad.addColorStop(1, '#2653EB');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Sun or moon glow
  ctx.save();
  ctx.beginPath();
  ctx.arc(w * 0.76 + shift * 0.5, h * 0.23, 44, 0, Math.PI * 2);
  ctx.fillStyle = isNight ? 'rgba(255, 224, 130, 0.88)' : 'rgba(255, 248, 214, 0.92)';
  ctx.fill();
  ctx.restore();

  // Architectural silhouettes based on city
  ctx.fillStyle = isNight ? '#111827' : '#23201C';
  if (city === 'Kyoto') {
    // Layered cedar eaves & tiled roofs
    ctx.fillRect(0, h * 0.34, w * 0.24, h * 0.66);
    ctx.fillRect(w * 0.76, h * 0.3, w * 0.24, h * 0.7);
    ctx.beginPath();
    ctx.moveTo(0, h * 0.36);
    ctx.lineTo(w * 0.28, h * 0.3);
    ctx.lineTo(w * 0.24, h * 0.38);
    ctx.closePath();
    ctx.fill();
  } else {
    // Terracotta roofs & townhouses
    ctx.fillRect(0, h * 0.24, w * 0.22, h * 0.76);
    ctx.fillRect(w * 0.78, h * 0.2, w * 0.22, h * 0.8);
    ctx.fillStyle = '#D95D39';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.24);
    ctx.lineTo(w * 0.11, h * 0.14);
    ctx.lineTo(w * 0.24, h * 0.24);
    ctx.closePath();
    ctx.fill();
  }

  // Cobblestone / street ground
  const roadGrad = ctx.createLinearGradient(0, h * 0.64, 0, h);
  roadGrad.addColorStop(0, isNight ? '#1F2937' : '#574E42');
  roadGrad.addColorStop(1, isNight ? '#0B0F19' : '#2C2721');
  ctx.fillStyle = roadGrad;
  ctx.fillRect(0, h * 0.66, w, h * 0.34);

  // Perspective cobblestones
  ctx.strokeStyle = isNight ? 'rgba(255,255,255,0.12)' : 'rgba(255,245,220,0.22)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 5; row++) {
    const y = h * 0.7 + row * 28;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    for (let col = 0; col < 8; col++) {
      const x = col * (w / 7) + (row % 2) * 28 + shift * 0.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 14, y + 28);
      ctx.stroke();
    }
  }

  // Category-specific foreground centerpiece
  const cx = w * 0.5 + shift * 0.6;
  const cy = h * 0.54;

  switch (category) {
    case 'alley': {
      // Stone archway + warm string lights
      ctx.fillStyle = '#EFE8D8';
      ctx.beginPath();
      ctx.arc(cx, cy - 26, 92, Math.PI, 0);
      ctx.lineTo(cx + 92, h * 0.74);
      ctx.lineTo(cx + 58, h * 0.74);
      ctx.lineTo(cx + 58, cy - 20);
      ctx.arc(cx, cy - 20, 58, 0, Math.PI, true);
      ctx.lineTo(cx - 58, h * 0.74);
      ctx.lineTo(cx - 92, h * 0.74);
      ctx.closePath();
      ctx.fill();

      // String lights
      ctx.strokeStyle = '#1C1B18';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.18, h * 0.28);
      ctx.quadraticCurveTo(cx, h * 0.4, w * 0.82, h * 0.26);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const lx = w * 0.25 + i * (w * 0.1);
        const ly = h * 0.31 + Math.sin((i / 5) * Math.PI) * 28;
        ctx.fillStyle = i % 2 === 0 ? '#FFBD1B' : '#FF5A36';
        ctx.beginPath();
        ctx.arc(lx, ly, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'espresso': {
      // Bistro table + ceramic espresso cup + steam curls
      ctx.fillStyle = '#FFFDF8';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 72, 110, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1C1B18';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Saucer & Cup
      ctx.fillStyle = '#F2B705';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 54, 52, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FF5A36';
      ctx.fillRect(cx - 32, cy + 6, 64, 46);
      ctx.beginPath();
      ctx.arc(cx, cy + 52, 32, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = '#FFFDF8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy - 28, 12, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx + 18, cy - 36, 12, Math.PI * 1.5, Math.PI * 0.5);
      ctx.stroke();
      break;
    }

    case 'mural': {
      // Geometric bold wall mural
      ctx.fillStyle = '#FFFDF8';
      ctx.fillRect(w * 0.24, h * 0.2, w * 0.52, h * 0.54);
      ctx.fillStyle = '#FF5A36';
      ctx.beginPath();
      ctx.arc(cx - 46, cy - 16, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2653EB';
      ctx.fillRect(cx - 6, cy - 64, 92, 92);
      ctx.fillStyle = '#F2B705';
      ctx.beginPath();
      ctx.moveTo(cx - 88, cy + 62);
      ctx.lineTo(cx + 12, cy - 34);
      ctx.lineTo(cx + 88, cy + 62);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'courtyard': {
      // Fountain basin + lush botanical fronds
      ctx.fillStyle = '#2D7A5E';
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.ellipse(
          cx - 90 + i * 30,
          cy - 54 + (i % 2) * 18,
          28,
          56,
          (i - 3) * 0.2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = '#FFFDF8';
      ctx.fillRect(cx - 80, cy + 28, 160, 46);
      ctx.fillStyle = '#56CFE1';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 28, 74, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'bookshop': {
      // Warm lit window + stacked colorful books
      ctx.fillStyle = '#FFE8A3';
      ctx.fillRect(w * 0.26, h * 0.22, w * 0.48, h * 0.5);
      ctx.strokeStyle = '#1C1B18';
      ctx.lineWidth = 6;
      ctx.strokeRect(w * 0.26, h * 0.22, w * 0.48, h * 0.5);
      const spineColors = ['#FF5A36', '#2D7A5E', '#6B4EFF', '#F2B705', '#2653EB', '#E83E3A'];
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = spineColors[i % spineColors.length];
        const bw = 28;
        const bh = 86 + (i % 3) * 18;
        ctx.fillRect(w * 0.31 + i * 36, h * 0.72 - bh, bw, bh);
        ctx.strokeStyle = '#1C1B18';
        ctx.lineWidth = 2;
        ctx.strokeRect(w * 0.31 + i * 36, h * 0.72 - bh, bw, bh);
      }
      break;
    }

    case 'rooftop': {
      // Balcony railing + city vista spires + warm sun deck
      ctx.fillStyle = '#FF5A36';
      for (let i = 0; i < 6; i++) {
        const bx = w * 0.16 + i * 74;
        const bh = 55 + ((i * 29) % 70);
        ctx.fillStyle = i % 2 === 0 ? '#2D4A6A' : '#FF6B3D';
        ctx.fillRect(bx, h * 0.58 - bh, 56, bh);
      }
      ctx.strokeStyle = '#FFFDF8';
      ctx.lineWidth = 5;
      ctx.strokeRect(w * 0.12, h * 0.56, w * 0.76, h * 0.2);
      break;
    }

    case 'street-cat': {
      // Stone steps + stylized lounging street cat
      ctx.fillStyle = '#E8E1CF';
      ctx.fillRect(cx - 120, cy + 44, 240, 26);
      ctx.fillRect(cx - 140, cy + 70, 280, 28);

      // Cat body & ears
      ctx.fillStyle = '#FF8C42';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 24, 52, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - 34, cy - 12, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 56, cy - 26);
      ctx.lineTo(cx - 48, cy - 54);
      ctx.lineTo(cx - 32, cy - 34);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 30, cy - 34);
      ctx.lineTo(cx - 18, cy - 54);
      ctx.lineTo(cx - 10, cy - 26);
      ctx.closePath();
      ctx.fill();
      // Tail
      ctx.strokeStyle = '#FF8C42';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + 46, cy + 28);
      ctx.quadraticCurveTo(cx + 95, cy + 4, cx + 82, cy - 24);
      ctx.stroke();
      // Eyes
      ctx.fillStyle = '#1C1B18';
      ctx.beginPath();
      ctx.arc(cx - 44, cy - 14, 3.5, 0, Math.PI * 2);
      ctx.arc(cx - 26, cy - 14, 3.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'noodles': {
      // Glowing paper lantern + steaming ceramic bowl
      ctx.fillStyle = '#FF5A36';
      ctx.beginPath();
      ctx.ellipse(cx - 90, h * 0.28, 28, 36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F2B705';
      ctx.fillRect(cx - 102, h * 0.28 - 40, 24, 8);

      // Bowl
      ctx.fillStyle = '#FFFDF8';
      ctx.beginPath();
      ctx.arc(cx + 12, cy + 16, 64, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#F2B705';
      ctx.fillRect(cx - 42, cy + 10, 108, 12);
      // Chopsticks
      ctx.strokeStyle = '#1C1B18';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy + 8);
      ctx.lineTo(cx + 76, cy - 54);
      ctx.moveTo(cx - 6, cy + 12);
      ctx.lineTo(cx + 88, cy - 42);
      ctx.stroke();
      break;
    }

    case 'quirky-spot': {
      // Vintage mailbox / sundial pillar
      ctx.fillStyle = '#6B4EFF';
      ctx.fillRect(cx - 38, cy - 44, 76, 98);
      ctx.beginPath();
      ctx.arc(cx, cy - 44, 38, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#F2B705';
      ctx.beginPath();
      ctx.arc(cx, cy - 18, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1C1B18';
      ctx.fillRect(cx - 22, cy + 14, 44, 10);
      break;
    }
  }

  // Subtle viewfinder stamp at bottom right of canvas
  ctx.fillStyle = 'rgba(28, 27, 24, 0.72)';
  ctx.fillRect(14, h - 38, 224, 24);
  ctx.fillStyle = '#FFFDF8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(`NOOK // ${city.toUpperCase()} · ${district.toUpperCase()}`, 22, h - 22);
}

export function CameraView({ game }: { game: UseNookGameResult }) {
  const [sourceMode, setSourceMode] = useState<ViewfinderSource>('scene');
  const [mode, setMode] = useState<SnapMode>(() =>
    game.snapTargetGem ? (game.snapTargetMode === 'remix' ? 'remix' : 'angle_match') : 'discovery',
  );
  const [category, setCategory] = useState<GemCategory>(
    () => game.snapTargetGem?.category ?? 'alley',
  );
  const [district, setDistrict] = useState<string>(
    () => game.snapTargetGem?.district ?? CITIES[game.city].districts[0],
  );
  const [title, setTitle] = useState<string>(() =>
    game.snapTargetGem
      ? game.snapTargetGem.title
      : buildSmartTitle('alley', CITIES[game.city].districts[0]),
  );
  const [titleTouched, setTitleTouched] = useState<boolean>(
    Boolean(game.snapTargetGem),
  );
  const [caption, setCaption] = useState<string>('');

  const [sceneSeed, setSceneSeed] = useState<number>(1);
  const [capturedSnap, setCapturedSnap] = useState<CapturedSnap | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraStarting, setCameraStarting] = useState<boolean>(false);
  const [liveMetrics, setLiveMetrics] = useState<FrameMetrics | null>(null);
  const [liveSimilarity, setLiveSimilarity] = useState<number | null>(null);
  const [ghostUrl, setGhostUrl] = useState<string | null>(null);
  const [ghostSignature, setGhostSignature] = useState<number[] | null>(null);
  const [ghostVisible, setGhostVisible] = useState<boolean>(true);
  const [revealOutcome, setRevealOutcome] =
    useState<SnapSubmissionOutcome | null>(null);
  const [newStampLabels, setNewStampLabels] = useState<string[]>([]);
  const [, setBlitzTick] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const sceneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef<boolean>(true);
  const startTokenRef = useRef<number>(0);
  const stampsBeforeRef = useRef<Set<string>>(new Set());

  const stopCameraStream = useCallback(() => {
    startTokenRef.current += 1; // cancel any in-flight getUserMedia
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (mountedRef.current) {
      setCameraReady(false);
      setCameraStarting(false);
      setLiveMetrics(null);
      setLiveSimilarity(null);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCameraStream();
    };
  }, [stopCameraStream]);

  // Release the camera when the app is backgrounded (battery + privacy).
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && streamRef.current) {
        stopCameraStream();
        setSourceMode('scene');
        setCameraError('Camera paused while nook was in the background — tap Live Cam to resume.');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stopCameraStream]);

  const target = game.snapTargetGem;

  // Sync when snapTargetGem changes
  useEffect(() => {
    if (game.snapTargetGem) {
      setMode(game.snapTargetMode === 'remix' ? 'remix' : 'angle_match');
      setCategory(game.snapTargetGem.category);
      setDistrict(game.snapTargetGem.district);
      setTitle(game.snapTargetGem.title);
      setTitleTouched(true);
    } else {
      setMode('discovery');
      setTitleTouched(false);
      setTitle(buildSmartTitle(category, district));
    }
    // Only react to target gem identity / requested mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.snapTargetGem?.id, game.snapTargetMode]);

  // Ghost frame reference for Angle Match: the gem's real photo, or (for gems
  // without one) the same procedural scene the Radar uses for that spot.
  useEffect(() => {
    let cancelled = false;
    setGhostSignature(null);
    if (!target) {
      setGhostUrl(null);
      return;
    }
    const renderFallback = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        renderCategoryScene(canvas, target.category, target.city, target.district, false, 1);
        const analysis = analyzeDrawable(canvas, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/jpeg', 0.8);
        if (cancelled) return;
        setGhostUrl(url && url !== 'data:,' ? url : null);
        setGhostSignature(analysis?.signature ?? null);
      } catch {
        if (!cancelled) setGhostUrl(null);
      }
    };
    if (target.photo_url) {
      setGhostUrl(target.photo_url);
      void loadImageSignature(target.photo_url).then((sig) => {
        if (cancelled) return;
        if (sig) setGhostSignature(sig);
        else renderFallback();
      });
    } else {
      renderFallback();
    }
    return () => {
      cancelled = true;
    };
    // Re-run only when the target gem or its photo changes, not on every snap_count tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id, target?.photo_url]);

  // Sync district when city changes
  useEffect(() => {
    const cityDistricts = CITIES[game.city].districts;
    if (!cityDistricts.includes(district)) {
      const nextDistrict = cityDistricts[0];
      setDistrict(nextDistrict);
      if (!titleTouched && !game.snapTargetGem) {
        setTitle(buildSmartTitle(category, nextDistrict));
      }
    }
  }, [category, district, game.city, game.snapTargetGem, titleTouched]);

  // Keep countdown ticking for active CityBlitz
  useEffect(() => {
    if (!game.activeBlitz) return;
    const interval = window.setInterval(() => {
      setBlitzTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [game.activeBlitz]);

  // Paint procedural scene canvas whenever inputs change
  useEffect(() => {
    if (!sceneCanvasRef.current) return;
    renderCategoryScene(
      sceneCanvasRef.current,
      category,
      game.city,
      district,
      game.theme === 'afterhours',
      sceneSeed,
    );
  }, [category, district, game.city, game.theme, sceneSeed]);

  // Sample the live video: real-time XP estimate + Angle Match similarity meter.
  useEffect(() => {
    if (sourceMode !== 'live' || !cameraReady || capturedSnap) return;
    const sample = () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2) return;
      const res = analyzeDrawable(video, video.videoWidth, video.videoHeight);
      if (!res || !mountedRef.current) return;
      setLiveMetrics(res.metrics);
      setLiveSimilarity(ghostSignature ? signatureSimilarity(res.signature, ghostSignature) : null);
    };
    sample();
    const id = window.setInterval(sample, LIVE_SAMPLE_MS);
    return () => window.clearInterval(id);
  }, [cameraReady, capturedSnap, ghostSignature, sourceMode]);

  const handleSelectCategory = (nextCat: GemCategory) => {
    setCategory(nextCat);
    if (!titleTouched && !game.snapTargetGem) {
      setTitle(buildSmartTitle(nextCat, district));
    }
  };

  const handleSelectDistrict = (nextDistrict: string) => {
    setDistrict(nextDistrict);
    if (!titleTouched && !game.snapTargetGem) {
      setTitle(buildSmartTitle(category, nextDistrict));
    }
  };

  const handleClearTarget = () => {
    game.setSnapTargetGem(null);
    setMode('discovery');
    setTitleTouched(false);
    setTitle(buildSmartTitle(category, district));
  };

  const handleStartLiveCam = async () => {
    setCameraError(null);
    setCapturedSnap(null);

    if (!isLiveCameraSupported()) {
      setCameraError(
        typeof window !== 'undefined' && window.isSecureContext === false
          ? getCameraErrorMessage({ name: 'SecurityError' })
          : 'Live camera is unavailable in this browser. Use Upload Photo or Snap Scene instead.',
      );
      setSourceMode('scene');
      return;
    }

    stopCameraStream();
    const token = startTokenRef.current;
    setSourceMode('live');
    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia(LIVE_CAMERA_CONSTRAINTS);
      if (!mountedRef.current || token !== startTokenRef.current) {
        // Unmounted or cancelled while the permission prompt was open.
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraReady(true);
      setCameraStarting(false);
    } catch (err) {
      if (!mountedRef.current) return;
      stopCameraStream();
      setSourceMode('scene');
      setCameraError(getCameraErrorMessage(err));
    }
  };

  const captureFromSceneCanvas = useCallback(
    async (nextSeed?: number): Promise<CapturedSnap> => {
      const canvas = sceneCanvasRef.current ?? document.createElement('canvas');
      if (canvas.width === 0 || canvas.height === 0) {
        canvas.width = 640;
        canvas.height = 480;
      }
      renderCategoryScene(
        canvas,
        category,
        game.city,
        district,
        game.theme === 'afterhours',
        nextSeed ?? sceneSeed,
      );
      const analysis = analyzeDrawable(canvas, canvas.width, canvas.height);
      const { blob, dataUrl } = await canvasToJpeg(canvas);
      return {
        dataUrl,
        blob,
        metrics: analysis?.metrics ?? FALLBACK_METRICS,
        signature: analysis?.signature ?? null,
        source: 'scene',
      };
    },
    [category, district, game.city, game.theme, sceneSeed],
  );

  const captureFromLiveVideo = useCallback(async (): Promise<CapturedSnap | null> => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      return null;
    }
    return captureDrawable(video, video.videoWidth || 640, video.videoHeight || 480, 'live');
  }, []);

  const handleSnapScene = async () => {
    stopCameraStream();
    setCameraError(null);
    setSourceMode('scene');
    const nextSeed = capturedSnap ? sceneSeed + 1 : sceneSeed;
    if (capturedSnap) {
      setSceneSeed(nextSeed);
    }
    const snap = await captureFromSceneCanvas(nextSeed);
    setCapturedSnap(snap);
  };

  const handleSnapLiveFrame = async () => {
    const snap = await captureFromLiveVideo();
    if (snap) {
      setCapturedSnap(snap);
      return;
    }
    setCameraError('Camera is warming up — give it a moment or use Snap Scene.');
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      setCameraError('That file is not a photo. Pick a JPEG, PNG or HEIC image.');
      return;
    }

    setCameraError(null);
    stopCameraStream();
    setSourceMode('scene');

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      try {
        const snap = await captureDrawable(img, img.naturalWidth, img.naturalHeight, 'upload');
        if (snap) setCapturedSnap(snap);
        else setCameraError('Could not read that image file. Try another photo or Snap Scene.');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setCameraError('Could not read that image file. Try another photo or Snap Scene.');
    };
    img.src = objectUrl;
  };

  const handleRetake = () => {
    setCapturedSnap(null);
    setCameraError(null);
  };

  const blitzMultiplier = computeBlitzMultiplier(game.activeBlitz, category);

  const activeMetrics: FrameMetrics =
    capturedSnap?.metrics ??
    (sourceMode === 'live' && liveMetrics
      ? liveMetrics
      : {
          brightness: game.theme === 'afterhours' ? 0.28 : 0.64,
          saturation: game.theme === 'afterhours' ? 0.52 : 0.72,
          edgeDetail: 0.62,
        });
  const activeSource: CaptureSourceKind =
    capturedSnap?.source ?? (sourceMode === 'live' ? 'live' : 'scene');

  const capturedSimilarity =
    capturedSnap?.signature && ghostSignature
      ? signatureSimilarity(capturedSnap.signature, ghostSignature)
      : null;
  const shownSimilarity = capturedSnap ? capturedSimilarity : liveSimilarity;
  const effectiveMode: SnapMode = target ? mode : 'discovery';

  const cityGems = useMemo(
    () => game.allGems.filter((g) => g.city === game.city),
    [game.allGems, game.city],
  );

  const predictedAnalysis = useMemo(
    () =>
      scoreSnapLocally({
        category,
        district,
        mode: effectiveMode,
        coords: game.playerCoords,
        cityGems,
        target,
        nearTouristTrap: isNearTouristTrap(game.playerCoords, game.city),
        blitzMultiplier,
        metrics: activeMetrics,
        source: activeSource,
        similarity: effectiveMode === 'angle_match' ? shownSimilarity : null,
      }),
    [
      activeMetrics,
      activeSource,
      blitzMultiplier,
      category,
      cityGems,
      district,
      effectiveMode,
      game.city,
      game.playerCoords,
      shownSimilarity,
      target,
    ],
  );

  const predictedRarityMeta = RARITY_META[predictedAnalysis.rarityTier];

  // Passport stamps currently unlocked by this scout (to celebrate new ones).
  const myUnlockedStamps = useMemo(() => {
    const mine = buildPhotoLog(game.snaps ?? [], game.allGems).filter((p) =>
      isPhotoBy(p, game.scout),
    );
    return computePassportStamps(mine).filter((s) => s.unlocked);
  }, [game.allGems, game.scout, game.snaps]);

  useEffect(() => {
    if (!revealOutcome) return;
    const before = stampsBeforeRef.current;
    setNewStampLabels(
      myUnlockedStamps.filter((s) => !before.has(s.id)).map((s) => s.label),
    );
  }, [myUnlockedStamps, revealOutcome]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    game.clearError();
    setCameraError(null);

    let snap = capturedSnap;
    if (!snap) {
      if (sourceMode === 'live') {
        snap = await captureFromLiveVideo();
      }
      if (!snap) {
        snap = await captureFromSceneCanvas();
      }
      setCapturedSnap(snap);
    }

    const similarity =
      effectiveMode === 'angle_match' && snap.signature && ghostSignature
        ? signatureSimilarity(snap.signature, ghostSignature)
        : null;

    stampsBeforeRef.current = new Set(myUnlockedStamps.map((s) => s.id));
    setNewStampLabels([]);

    const outcome = await game.submitSnap({
      title: title.trim() || buildSmartTitle(category, district),
      caption: caption.trim(),
      category,
      district,
      mode: effectiveMode,
      targetGemId: effectiveMode !== 'discovery' && target ? target.id : undefined,
      coords: game.playerCoords,
      photoDataUrl: snap.dataUrl,
      photoBlob: snap.blob,
      ...snap.metrics,
      captureSource: snap.source,
      similarity,
    });

    if (outcome) {
      setRevealOutcome(outcome);
    }
  };

  const handleCloseReveal = () => {
    setRevealOutcome(null);
    setCapturedSnap(null);
    setCaption('');
    if (game.snapTargetGem) {
      handleClearTarget();
    }
  };

  const handleGoPassport = () => {
    setRevealOutcome(null);
    setCapturedSnap(null);
    setCaption('');
    if (game.snapTargetGem) {
      game.setSnapTargetGem(null);
      setMode('discovery');
    }
    stopCameraStream();
    game.setActiveTab('passport');
  };

  const angleMatchMaxLabel = '+90 XP';

  return (
    <div className="space-y-3.5 pb-6">
      {/* Mode Header */}
      {target ? (
        <div
          className="nook-card p-3"
          style={{ backgroundColor: 'var(--nook-surface)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] px-2 py-0.5 text-[10px] font-black"
                  style={{
                    backgroundColor: 'var(--nook-dusk)',
                    color: '#FFFDF8',
                  }}
                >
                  <NookIcon name="shutter" size={12} />
                  <span>{mode === 'remix' ? 'Remixing @gem' : 'Matching @gem'}</span>
                </span>
                <span className="truncate text-xs font-bold text-[var(--nook-muted)]">
                  {target.scout_handle}
                </span>
              </div>
              <p className="mt-1 truncate text-sm font-extrabold text-[var(--nook-ink)]">
                {target.title}
              </p>
            </div>

            <button
              type="button"
              onClick={handleClearTarget}
              className="nook-pill shrink-0 bg-[var(--nook-surface-alt)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--nook-ink)]"
            >
              ✕ Discovery
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('angle_match')}
              aria-pressed={mode === 'angle_match'}
              className="nook-button flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-extrabold"
              style={
                mode === 'angle_match'
                  ? {
                      backgroundColor: 'var(--nook-accent)',
                      color: 'var(--nook-accent-ink)',
                    }
                  : {
                      backgroundColor: 'var(--nook-surface-alt)',
                      color: 'var(--nook-ink)',
                    }
              }
            >
              <NookIcon name="shutter" size={14} />
              <span>Angle Match</span>
              <span className="font-mono-tabular text-[10px] opacity-90">
                {angleMatchMaxLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMode('remix')}
              aria-pressed={mode === 'remix'}
              className="nook-button flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-extrabold"
              style={
                mode === 'remix'
                  ? {
                      backgroundColor: 'var(--nook-dusk)',
                      color: '#FFFDF8',
                    }
                  : {
                      backgroundColor: 'var(--nook-surface-alt)',
                      color: 'var(--nook-ink)',
                    }
              }
            >
              <NookIcon name="flare" size={14} />
              <span>Remix</span>
              <span className="font-mono-tabular text-[10px] opacity-90">
                +65 night/rain
              </span>
            </button>
          </div>
          <p className="mt-2 text-[11px] font-medium text-[var(--nook-muted)]">
            {mode === 'angle_match'
              ? 'Line your shot up with the ghost frame — the closer the match, the bigger the bonus.'
              : 'Same spot, new mood: shoot it after dark or in grey, rainy light for the full +65.'}
          </p>
        </div>
      ) : (
        <div className="nook-card flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[var(--nook-border)]"
              style={{
                backgroundColor: 'var(--nook-accent)',
                color: 'var(--nook-accent-ink)',
              }}
            >
              <NookIcon name="shutter" size={18} />
            </span>
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-[var(--nook-ink)]">
                Arcade Viewfinder
              </h2>
              <p className="text-[11px] font-medium text-[var(--nook-muted)]">
                Discovery Mode · {game.city}
              </p>
            </div>
          </div>

          <span
            className="font-mono-tabular nook-pill px-2.5 py-1 text-[10px] font-extrabold"
            style={{
              backgroundColor: 'var(--nook-surface-alt)',
              color: 'var(--nook-ink)',
            }}
          >
            {game.playerCoords.lat.toFixed(4)}, {game.playerCoords.lng.toFixed(4)}
          </span>
        </div>
      )}

      {/* Live Viewfinder Box */}
      <div className="nook-card overflow-hidden p-3">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border-2 border-[var(--nook-border)] bg-black">
          {/* Procedural Instant Scene Canvas */}
          <canvas
            ref={sceneCanvasRef}
            width={640}
            height={480}
            className={
              !capturedSnap?.dataUrl && sourceMode === 'scene'
                ? 'h-full w-full object-cover'
                : 'hidden'
            }
          />

          {/* Live Camera Video */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={
              !capturedSnap?.dataUrl && sourceMode === 'live'
                ? 'h-full w-full object-cover'
                : 'hidden'
            }
          />

          {/* Captured Photo Preview */}
          {capturedSnap?.dataUrl && (
            <img
              src={capturedSnap.dataUrl}
              alt="Captured viewfinder preview"
              className="h-full w-full object-cover"
            />
          )}

          {/* Ghost Frame Overlay when matching a gem */}
          {target && ghostVisible && (mode === 'angle_match' || !capturedSnap) && (
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
              style={{ opacity: capturedSnap ? 0.22 : 0.38 }}
            >
              {ghostUrl ? (
                <img
                  src={ghostUrl}
                  alt={`Ghost frame for ${target.title}`}
                  className="h-full w-full object-cover mix-blend-screen"
                />
              ) : (
                <div
                  className="flex h-full w-full flex-col items-center justify-center gap-1 text-white"
                  style={{ background: GEM_CATEGORY_META[target.category].gradient }}
                >
                  <NookIcon name={categoryToIcon(target.category)} size={36} />
                  <span className="font-mono-tabular text-[10px] font-extrabold tracking-wider uppercase">
                    Ghost Guide · {target.title}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Viewfinder Corner Brackets */}
          <div className="pointer-events-none absolute inset-3">
            <span className="absolute top-0 left-0 h-5 w-5 rounded-tl-md border-t-[3px] border-l-[3px] border-white/90 drop-shadow" />
            <span className="absolute top-0 right-0 h-5 w-5 rounded-tr-md border-t-[3px] border-r-[3px] border-white/90 drop-shadow" />
            <span className="absolute bottom-0 left-0 h-5 w-5 rounded-bl-md border-b-[3px] border-l-[3px] border-white/90 drop-shadow" />
            <span className="absolute right-0 bottom-0 h-5 w-5 rounded-br-md border-r-[3px] border-b-[3px] border-white/90 drop-shadow" />
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-white/60">
              <NookIcon name="shutter" size={28} />
            </div>
          </div>

          {/* Radar Corner HUD: Predicted Rarity & Active CityBlitz */}
          <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex flex-wrap items-start justify-between gap-1.5">
            <div className="flex flex-col items-start gap-1">
              <span
                className="font-mono-tabular inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black"
                style={{
                  backgroundColor: predictedRarityMeta.bg,
                  color: predictedRarityMeta.fg,
                  border: predictedRarityMeta.dashed
                    ? '1.5px dashed var(--nook-border)'
                    : '1.5px solid var(--nook-border)',
                  boxShadow: predictedRarityMeta.dashed
                    ? 'none'
                    : '0 2px 0 var(--nook-shadow)',
                }}
              >
                <span>{predictedRarityMeta.label}</span>
              </span>
              <span
                className="font-mono-tabular rounded-full border border-[var(--nook-border)] px-2 py-0.5 text-[10px] font-extrabold shadow-[0_1px_0_var(--nook-shadow)]"
                style={{
                  backgroundColor: 'var(--nook-surface)',
                  color: 'var(--nook-ink)',
                }}
              >
                {predictedAnalysis.verified
                  ? `Est. +${predictedAnalysis.totalXp} XP`
                  : 'Frame not verifiable'}
              </span>
              {target && mode === 'angle_match' && shownSimilarity !== null && (
                <span
                  className="font-mono-tabular rounded-full border border-[var(--nook-border)] px-2 py-0.5 text-[10px] font-black"
                  style={{
                    backgroundColor:
                      shownSimilarity >= 0.85 ? 'var(--nook-moss)' : 'var(--nook-surface)',
                    color: shownSimilarity >= 0.85 ? 'var(--nook-accent-ink)' : 'var(--nook-ink)',
                  }}
                  data-testid="angle-match-score"
                >
                  Match {Math.round(shownSimilarity * 100)}%
                </span>
              )}
            </div>

            {game.activeBlitz && (
              <div
                className="font-mono-tabular flex flex-col items-end rounded-xl border-[1.5px] border-[var(--nook-border)] px-2.5 py-1 text-[10px] font-black shadow-[0_2px_0_var(--nook-shadow)]"
                style={{
                  backgroundColor: 'var(--nook-amber)',
                  color: '#1C1B18',
                  opacity: blitzMultiplier > 1 ? 1 : 0.7,
                }}
              >
                <span>
                  ⚡ {game.activeBlitz.title} ·{' '}
                  {game.activeBlitz.bonus_multiplier}x
                </span>
                <span className="text-[9px] font-bold opacity-85">
                  {blitzMultiplier > 1
                    ? `${formatCountdown(game.activeBlitz.ends_at)} left`
                    : `${GEM_CATEGORY_META[game.activeBlitz.target_category ?? category].label} only`}
                </span>
              </div>
            )}
          </div>

          {/* Bottom Viewfinder Status Strip */}
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2">
            <span className="font-mono-tabular rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-bold text-white">
              {capturedSnap
                ? capturedSnap.source === 'upload'
                  ? 'PHOTO LOADED · JPEG READY'
                  : 'FRAME LOCKED · JPEG READY'
                : sourceMode === 'live'
                  ? cameraReady
                    ? 'LIVE OPTICS ACTIVE'
                    : cameraStarting
                      ? 'CONNECTING OPTICS...'
                      : 'CAMERA OFF'
                  : 'SCENE SYNTH VIEWFINDER'}
            </span>

            <div className="pointer-events-auto flex items-center gap-1.5">
              {target && (
                <button
                  type="button"
                  onClick={() => setGhostVisible((v) => !v)}
                  aria-pressed={ghostVisible}
                  className="nook-pill bg-[var(--nook-surface)] px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--nook-ink)]"
                >
                  Ghost {ghostVisible ? 'on' : 'off'}
                </button>
              )}
              {capturedSnap && (
                <button
                  type="button"
                  onClick={handleRetake}
                  className="nook-pill bg-[var(--nook-surface)] px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--nook-ink)]"
                >
                  Retake
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Source Switcher & Capture Controls */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => void handleSnapScene()}
            className="nook-button flex items-center justify-center gap-1 px-2 py-2 text-xs font-extrabold"
            style={{
              backgroundColor:
                sourceMode === 'scene' && !capturedSnap
                  ? 'var(--nook-amber)'
                  : 'var(--nook-surface-alt)',
              color:
                sourceMode === 'scene' && !capturedSnap
                  ? '#1C1B18'
                  : 'var(--nook-ink)',
            }}
          >
            <NookIcon name="shutter" size={14} />
            <span>Snap Scene</span>
          </button>

          <button
            type="button"
            disabled={cameraStarting}
            onClick={
              sourceMode === 'live' && cameraReady && !capturedSnap
                ? () => void handleSnapLiveFrame()
                : () => void handleStartLiveCam()
            }
            className="nook-button flex items-center justify-center gap-1 px-2 py-2 text-xs font-extrabold disabled:opacity-60"
            style={{
              backgroundColor:
                sourceMode === 'live'
                  ? 'var(--nook-moss)'
                  : 'var(--nook-surface-alt)',
              color:
                sourceMode === 'live'
                  ? 'var(--nook-accent-ink)'
                  : 'var(--nook-ink)',
            }}
          >
            <NookIcon name="radar" size={14} />
            <span>
              {sourceMode === 'live' && cameraReady && !capturedSnap
                ? 'Freeze Frame'
                : cameraStarting
                  ? 'Starting…'
                  : 'Live Cam'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="nook-button flex items-center justify-center gap-1 bg-[var(--nook-surface-alt)] px-2 py-2 text-xs font-extrabold text-[var(--nook-ink)]"
          >
            <NookIcon name="passport" size={14} />
            <span>Upload Photo</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            data-testid="snap-file-input"
            onChange={handleFileChange}
          />
        </div>

        {cameraError && (
          <p
            role="alert"
            className="mt-2 rounded-xl border border-[var(--nook-border)] px-3 py-1.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--nook-trap-bg)',
              color: 'var(--nook-trap-ink)',
            }}
          >
            {cameraError}
          </p>
        )}

        {capturedSnap && !predictedAnalysis.verified && (
          <p
            role="alert"
            className="mt-2 rounded-xl border border-[var(--nook-border)] px-3 py-1.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--nook-trap-bg)',
              color: 'var(--nook-trap-ink)',
            }}
          >
            {predictedAnalysis.reason}
          </p>
        )}
      </div>

      {/* Spot Details Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="nook-card space-y-3.5 p-3.5">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
              Spot Category
            </span>
            <span className="text-[11px] font-bold text-[var(--nook-ink)]">
              {GEM_CATEGORY_META[category].label}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {CATEGORIES.map((cat) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleSelectCategory(cat)}
                  disabled={Boolean(target)}
                  className="nook-button flex flex-col items-center justify-center gap-1 px-1.5 py-2 text-center disabled:opacity-60"
                  style={
                    selected
                      ? {
                          backgroundColor: 'var(--nook-accent)',
                          color: 'var(--nook-accent-ink)',
                        }
                      : {
                          backgroundColor: 'var(--nook-surface-alt)',
                          color: 'var(--nook-ink)',
                        }
                  }
                >
                  <NookIcon name={categoryToIcon(cat)} size={18} />
                  <span className="w-full truncate text-[10px] font-extrabold leading-tight">
                    {GEM_CATEGORY_META[cat].badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
              Spot Title
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitleTouched(true);
                setTitle(e.target.value);
              }}
              readOnly={Boolean(target)}
              placeholder={buildSmartTitle(category, district)}
              maxLength={64}
              className="w-full rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-bg)] px-3 py-2 text-sm font-bold text-[var(--nook-ink)] outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
              District
            </span>
            <select
              value={district}
              onChange={(e) => handleSelectDistrict(e.target.value)}
              disabled={Boolean(target)}
              className="w-full rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-bg)] px-3 py-2 text-sm font-bold text-[var(--nook-ink)] outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
            >
              {CITIES[game.city].districts.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-[11px] font-extrabold tracking-wider text-[var(--nook-muted)] uppercase">
            Field Note (Optional)
          </span>
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Morning light hits the blue tiles around 9am..."
            maxLength={140}
            className="w-full rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-bg)] px-3 py-2 text-xs font-medium text-[var(--nook-ink)] outline-none focus:ring-2 focus:ring-[var(--nook-accent)]"
          />
        </label>

        {game.error && (
          <div
            role="alert"
            className="rounded-xl border-2 border-[var(--nook-border)] px-3 py-2 text-xs font-bold"
            style={{
              backgroundColor: 'var(--nook-trap-bg)',
              color: 'var(--nook-trap-ink)',
            }}
          >
            {game.error}
          </div>
        )}

        <button
          type="submit"
          disabled={game.submitting}
          className="nook-button flex w-full items-center justify-center gap-2 px-4 py-3.5 text-sm font-black tracking-tight disabled:opacity-60"
          style={{
            backgroundColor: 'var(--nook-accent)',
            color: 'var(--nook-accent-ink)',
          }}
        >
          <NookIcon name="shutter" size={20} />
          <span>
            {game.submitting
              ? 'Developing Polaroid...'
              : capturedSnap
                ? target
                  ? mode === 'remix'
                    ? 'Publish Remix'
                    : 'Publish Angle Match'
                  : 'Publish Gem'
                : 'Snap & Develop Polaroid'}
          </span>
          <span className="font-mono-tabular rounded-full border border-current/40 bg-black/15 px-2 py-0.5 text-[11px]">
            +{predictedAnalysis.totalXp} XP
          </span>
        </button>
      </form>

      {revealOutcome && (
        <PolaroidRevealModal
          outcome={revealOutcome}
          newStamps={newStampLabels}
          onClose={handleCloseReveal}
          onGoPassport={handleGoPassport}
        />
      )}
    </div>
  );
}
