import React, { useEffect, useRef, useState } from 'react';
import { Product } from '../types';
import { MOCK_PROJECT_SCENES } from '../data/products';
import { Sun, Moon, Sparkles, ArrowRight, Check, Upload, Download, RotateCcw, Plus, Trash2 } from 'lucide-react';

interface VisualizerProps {
  products: Product[];
  onSelectProductForCalculator: (productId: string) => void;
}

/* ───────────────────────── CONFIGURACIÓN ───────────────────────── */
const PAYMENT_URL = ''; // Link de pago (Wompi, Mercado Pago, etc.)
const HD_PRICE_LABEL = '$9.900';
const PREVIEW_WIDTH = 1000;
const FREE_DOWNLOAD_WIDTH = 800;
const HD_MAX_WIDTH = 2400;
const WATERMARK_TEXT = 'Stone Supplies · simulación';

/* ───────────── MAPEO Y COINCIDENCIA DE TEXTURAS ROBUSTO ───────────── */
const TEXTURES: Record<string, string> = {
  blanca: '/textures/blanca-cristal.jpg',
  marmol: '/textures/marmol-blanco.jpg',
  ocre: '/textures/ocre-moderno.jpg',
  canto: '/textures/canto-rodado-rio.jpg',
  arto: '/textures/canto-rodado-arto.jpg',
  original: '/textures/canto-rodado-original.jpg',
};

function textureFor(p: Product): string {
  // 1. Si el producto trae asignada una textura explícita, esa manda
  const explicit = (p as Product & { texture?: string }).texture;
  if (explicit) return explicit;
  
  // 2. Limpieza y normalización de texto (elimina tildes y caracteres especiales)
  const normalizedKey = `${p.id} ${p.name}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  // 3. Coincidencias flexibles para TODOS los productos del catálogo
  if (/marmol/.test(normalizedKey)) return TEXTURES.marmol || p.image;
  if (/ocre/.test(normalizedKey)) return TEXTURES.ocre || p.image;
  if (/blanc|crystal|cristal/.test(normalizedKey)) return TEXTURES.blanca || p.image;
  if (/canto|rodado|rio/.test(normalizedKey)) return TEXTURES.canto || p.image;
  if (/arto/.test(normalizedKey)) return TEXTURES.arto || p.image;
  if (/original/.test(normalizedKey)) return TEXTURES.original || p.image;

  // 4. Para cualquier otro producto (multicolor, plana negra, bola, triturados, etc.), usa su imagen propia
  return p.image;
}

type Pt = { x: number; y: number };

export interface Zone {
  id: string;
  name: string;
  productId: string;
  pts: Pt[];
  reps: number;
}

/* ───────────────────────── GENERADOR AUTOMÁTICO DE TEXTURA ───────────────────────── */
function createSeamlessTexture(img: HTMLImageElement, size: number = 512): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const temp = document.createElement('canvas');
  temp.width = img.naturalWidth || img.width || 300;
  temp.height = img.naturalHeight || img.height || 300;
  const tctx = temp.getContext('2d');
  if (!tctx) return canvas;

  tctx.drawImage(img, 0, 0);
  const imgData = tctx.getImageData(0, 0, temp.width, temp.height);
  const d = imgData.data;

  // Filtro de remoción de fondo blanco
  let hasWhiteBackground = false;
  for (let i = 0; i < d.length; i += 16) {
    if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) {
      hasWhiteBackground = true;
      break;
    }
  }

  if (hasWhiteBackground) {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (r > 225 && g > 225 && b > 225) {
        const alpha = Math.max(0, 255 - (r + g + b - 675) * 4);
        d[i + 3] = alpha;
      }
    }
    tctx.putImageData(imgData, 0, 0);
  }

  // Base neutral
  ctx.fillStyle = '#52525b';
  ctx.fillRect(0, 0, size, size);

  // Síntesis de textura continua (Texture Bombing)
  const tileSize = size / 2.5;
  const step = tileSize * 0.45;

  for (let y = -tileSize; y < size + tileSize; y += step) {
    for (let x = -tileSize; x < size + tileSize; x += step) {
      ctx.save();
      const jitterX = (Math.sin(x * 12 + y * 7) * 0.2) * tileSize;
      const jitterY = (Math.cos(y * 15 + x * 3) * 0.2) * tileSize;
      ctx.translate(x + tileSize / 2 + jitterX, y + tileSize / 2 + jitterY);
      const angle = (Math.sin(x * 5 + y * 9) + 1) * Math.PI;
      ctx.rotate(angle);
      ctx.globalAlpha = 0.88;
      ctx.drawImage(temp, -tileSize / 2, -tileSize / 2, tileSize, tileSize);
      ctx.restore();
    }
  }

  return canvas;
}

/* ───────────────────────── MOTOR DE RENDER MULTI-ZONA ───────────────────────── */
function makeScaledCanvas(source: HTMLCanvasElement, targetWidth: number): HTMLCanvasElement {
  const aspect = source.height / source.width;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(targetWidth));
  c.height = Math.max(1, Math.round(targetWidth * aspect));
  const g = c.getContext('2d');
  if (g) {
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, 0, 0, c.width, c.height);
  }
  return c;
}

function renderZonePoly(
  ctx: CanvasRenderingContext2D,
  poly: Pt[],
  textureCanvas: HTMLCanvasElement,
  reps: number
) {
  if (poly.length < 3) return;

  const xs = poly.map(p => p.x), ys = poly.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const polyW = maxX - minX || 1;

  const tileW = Math.max(32, polyW / Math.max(1, reps));
  const patternTile = makeScaledCanvas(textureCanvas, tileW);
  const pattern = ctx.createPattern(patternTile, 'repeat');
  if (!pattern) return;

  ctx.save();
  ctx.beginPath();
  poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = pattern;
  ctx.fillRect(minX, minY, polyW, maxY - minY);
  ctx.restore();
}

interface RenderOpts {
  width: number;
  evening: boolean;
  watermark: boolean;
  activeZoneId?: string;
  texturesMap: Record<string, HTMLCanvasElement>;
  handles?: boolean;
}

export function renderMultiZoneDesign(
  canvas: HTMLCanvasElement,
  photo: HTMLImageElement,
  zones: Zone[],
  o: RenderOpts
) {
  const w = Math.min(o.width, photo.naturalWidth);
  const h = Math.round((photo.naturalHeight * w) / photo.naturalWidth);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.drawImage(photo, 0, 0, w, h);

  // Dibujar cada zona con su respectiva textura
  zones.forEach((zone) => {
    if (zone.pts.length < 3) return;
    const absPts = zone.pts.map(p => ({ x: p.x * w, y: p.y * h }));
    const tex = o.texturesMap[zone.productId];
    if (tex) {
      renderZonePoly(ctx, absPts, tex, zone.reps);
    }
  });

  // Guías visuales para la zona activa en edición
  if (o.handles) {
    const activeZone = zones.find(z => z.id === o.activeZoneId);
    if (activeZone && activeZone.pts.length > 0) {
      const absPts = activeZone.pts.map(p => ({ x: p.x * w, y: p.y * h }));
      ctx.save();
      ctx.lineWidth = Math.max(2, w / 300);
      ctx.strokeStyle = '#34d399';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.12)';

      ctx.beginPath();
      absPts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (absPts.length >= 3) ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const r = Math.max(6, w / 140);
      absPts.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#064e3b';
        ctx.stroke();
        ctx.fillStyle = '#064e3b';
        ctx.font = `700 ${Math.round(r * 1.3)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), p.x, p.y + 1);
      });
      ctx.restore();
    }
  }

  if (o.evening) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgb(165,170,215)';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  if (o.watermark) {
    ctx.save();
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;
    ctx.font = `700 ${Math.round(w / 26)}px sans-serif`;
    ctx.rotate(-0.35);
    for (let y = -w; y < h * 1.6; y += w / 5) {
      for (let x = -w / 2; x < w * 1.8; x += w * 0.7) {
        ctx.fillText(WATERMARK_TEXT, x, y);
      }
    }
    ctx.restore();
  }
}

/* ───────────────────────── COMPONENTE PRINCIPAL ───────────────────────── */
export const Visualizer: React.FC<VisualizerProps> = ({
  products,
  onSelectProductForCalculator
}) => {
  const [activeSceneId, setActiveSceneId] = useState<string>('patio-zen');
  const [selectedPrimaryStoneId, setSelectedPrimaryStoneId] = useState<string>(products[0]?.id || 'piedra-blanca-crystal');
  const [lightingMode, setLightingMode] = useState<'day' | 'evening'>('day');

  const [mode, setMode] = useState<'scene' | 'photo'>('scene');
  const [hasPhoto, setHasPhoto] = useState(false);

  // Zonas dinámicas
  const [zones, setZones] = useState<Zone[]>([
    { id: 'z1', name: 'Zona 1', productId: products[0]?.id || '', pts: [], reps: 6 }
  ]);
  const [activeZoneId, setActiveZoneId] = useState<string>('z1');
  const [texturesMap, setTexturesMap] = useState<Record<string, HTMLCanvasElement>>({});

  const [paying, setPaying] = useState(false);
  const [msg, setMsg] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
  const dragIdx = useRef<number | null>(null);

  const activeZone = zones.find(z => z.id === activeZoneId) || zones[0];
  const activeScene = MOCK_PROJECT_SCENES.find(s => s.id === activeSceneId) || MOCK_PROJECT_SCENES[0];
  const primaryStone = products.find(p => p.id === selectedPrimaryStoneId) || products[0];

  const ready = hasPhoto && zones.some(z => z.pts.length >= 3);

  // Pre-cargar y sintetizar texturas para la totalidad de productos suministrados
  useEffect(() => {
    products.forEach((prod) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => {
        const tex = createSeamlessTexture(im);
        setTexturesMap(prev => ({ ...prev, [prod.id]: tex }));
      };
      im.onerror = () => {
        // Fallback por si falla la carga con CORS
        const imFallback = new Image();
        imFallback.onload = () => {
          const tex = createSeamlessTexture(imFallback);
          setTexturesMap(prev => ({ ...prev, [prod.id]: tex }));
        };
        imFallback.src = prod.image;
      };
      im.src = textureFor(prod);
    });
  }, [products]);

  // Redibujar la previsualización en pantalla
  useEffect(() => {
    if (mode !== 'photo' || !hasPhoto || !canvasRef.current || !photoRef.current) return;
    renderMultiZoneDesign(canvasRef.current, photoRef.current, zones, {
      width: PREVIEW_WIDTH,
      evening: lightingMode === 'evening',
      watermark: true,
      activeZoneId,
      texturesMap,
      handles: true
    });
  }, [mode, hasPhoto, zones, activeZoneId, lightingMode, texturesMap]);

  const onFile = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        photoRef.current = im;
        setZones([{ id: 'z1', name: 'Zona 1', productId: products[0]?.id || '', pts: [], reps: 6 }]);
        setActiveZoneId('z1');
        setMsg('');
        setPaying(false);
        setHasPhoto(true);
      };
      im.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const toNorm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    const scale = Math.min(r.width / c.width, r.height / c.height);
    const cw = c.width * scale, ch = c.height * scale;
    const ox = r.left + (r.width - cw) / 2, oy = r.top + (r.height - ch) / 2;
    let x = (e.clientX - ox) / cw, y = (e.clientY - oy) / ch;
    x = Math.min(1, Math.max(0, x)); y = Math.min(1, Math.max(0, y));
    return { x, y, cw, ch };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const n = toNorm(e);
    if (!activeZone) return;

    let best = -1, bestD = 24;
    activeZone.pts.forEach((q, i) => {
      const d = Math.hypot((q.x - n.x) * n.cw, (q.y - n.y) * n.ch);
      if (d < bestD) { best = i; bestD = d; }
    });

    if (best >= 0) {
      dragIdx.current = best;
      e.currentTarget.setPointerCapture(e.pointerId);
    } else {
      setZones(prev => prev.map(z => z.id === activeZoneId ? { ...z, pts: [...z.pts, { x: n.x, y: n.y }] } : z));
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const i = dragIdx.current;
    if (i === null || !activeZone) return;
    const n = toNorm(e);
    setZones(prev => prev.map(z => z.id === activeZoneId ? {
      ...z,
      pts: z.pts.map((q, k) => (k === i ? { x: n.x, y: n.y } : q))
    } : z));
  };

  const endDrag = () => { dragIdx.current = null; };

  const addZone = () => {
    const newId = `z${zones.length + 1}`;
    setZones(prev => [...prev, {
      id: newId,
      name: `Zona ${zones.length + 1}`,
      productId: products[0]?.id || '',
      pts: [],
      reps: 6
    }]);
    setActiveZoneId(newId);
  };

  const removeZone = (id: string) => {
    if (zones.length <= 1) return;
    const filtered = zones.filter(z => z.id !== id);
    setZones(filtered);
    setActiveZoneId(filtered[0].id);
  };

  const exportImage = (width: number, watermark: boolean, filename: string) => {
    const photo = photoRef.current;
    if (!photo || !ready) return;
    const c = document.createElement('canvas');
    renderMultiZoneDesign(c, photo, zones, {
      width,
      evening: lightingMode === 'evening',
      watermark,
      texturesMap,
      handles: false
    });
    try {
      c.toBlob(b => {
        if (!b) { setMsg('No se pudo crear la imagen.'); return; }
        const url = URL.createObjectURL(b);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }, 'image/jpeg', 0.92);
    } catch {
      setMsg('No se pudo exportar debido a permisos de imagen CORS.');
    }
  };

  const startPayment = () => {
    if (!PAYMENT_URL) {
      setMsg('Falta configurar PAYMENT_URL en Visualizer.tsx.');
      return;
    }
    window.open(PAYMENT_URL, '_blank', 'noopener');
    setPaying(true);
    setMsg('');
  };

  const confirmPaid = () => {
    exportImage(HD_MAX_WIDTH, false, 'diseno-stone-supplies-hd.jpg');
    setPaying(false);
  };

  const tabClass = (active: boolean) =>
    `px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors ${
      active ? 'bg-white text-stone-950' : 'bg-stone-800 text-stone-300 hover:text-white'
    }`;

  return (
    <section id="simulador" className="py-20 bg-stone-900 text-stone-100 border-b border-stone-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Header */}
        <div className="max-w-3xl mb-12">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-widest uppercase text-stone-400 mb-2">
            <span>Visualizador Arquitectónico</span>
            <span aria-hidden="true">·</span>
            <span>Simulación Multi-Zona</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white font-display">
            Simulador de Ambientes y Combinaciones
          </h2>
          <p className="mt-3 text-base text-stone-300 leading-relaxed">
            Marca una o múltiples zonas en la foto de tu espacio para combinar diferentes tonalidades de piedra y ajustar la iluminación o tamaño exacto de la piedra.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Columna Principal Visualizador (8 cols) */}
          <div className="lg:col-span-8 flex flex-col space-y-4">

            {/* Pestañas de Modo */}
            <div className="flex items-center gap-2">
              <button onClick={() => setMode('scene')} className={tabClass(mode === 'scene')}>Espacios de ejemplo</button>
              <button onClick={() => setMode('photo')} className={tabClass(mode === 'photo')}>Mi espacio (subir foto)</button>
            </div>

            {/* Contenedor del Canvas / Imagen */}
            <div className="relative aspect-16/10 rounded-sm overflow-hidden border border-stone-800 bg-stone-950 shadow-2xl">
              {mode === 'scene' ? (
                <>
                  <img
                    src={activeScene.ambientImage}
                    alt={activeScene.name}
                    className={`w-full h-full object-cover transition-all duration-500 ${
                      lightingMode === 'evening' ? 'brightness-75 contrast-110 saturate-90' : 'brightness-100'
                    }`}
                  />
                  {lightingMode === 'evening' && (
                    <div className="absolute inset-0 bg-indigo-950/25 mix-blend-multiply pointer-events-none" />
                  )}
                  <div className="absolute top-4 left-4 bg-stone-900/80 backdrop-blur-md px-3 py-1.5 rounded-sm text-xs font-medium text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>{activeScene.name}</span>
                  </div>

                  <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-md bg-stone-900/90 backdrop-blur-md border border-stone-700/80 p-3 rounded-sm shadow-xl flex items-center gap-3">
                    <div className="w-12 h-12 rounded-sm overflow-hidden shrink-0 border border-stone-600">
                      <img src={primaryStone.image} alt={primaryStone.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] uppercase font-mono text-stone-400 tracking-wider">Piedra Seleccionada</div>
                      <div className="text-xs font-bold text-white truncate">{primaryStone.name}</div>
                      <div className="text-[11px] text-stone-300 truncate">{primaryStone.granulometry}</div>
                    </div>
                    <button
                      onClick={() => onSelectProductForCalculator(primaryStone.id)}
                      className="px-3 py-1.5 bg-white text-stone-950 text-xs font-semibold rounded-sm hover:bg-stone-200 shrink-0 flex items-center gap-1"
                    >
                      <span>Calcular</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </>
              ) : !hasPhoto ? (
                <label
                  className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center p-6 cursor-pointer hover:bg-stone-900/60 transition-colors"
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}
                >
                  <Upload className="w-8 h-8 text-stone-400" />
                  <span className="text-lg font-semibold text-white">Sube una foto de tu espacio</span>
                  <span className="text-sm text-stone-400">Arrastra la imagen aquí o toca para elegirla (JPG o PNG)</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
                </label>
              ) : (
                <canvas
                  ref={canvasRef}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  style={{ touchAction: 'none' }}
                  className="w-full h-full object-contain cursor-crosshair"
                />
              )}

              {/* Botones de Control de Luz (Día / Noche) */}
              <div className="absolute top-4 right-4 flex items-center gap-1 p-1 bg-stone-900/80 backdrop-blur-md border border-stone-700/60 rounded-sm text-xs">
                <button
                  onClick={() => setLightingMode('day')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-sm transition-colors ${
                    lightingMode === 'day' ? 'bg-stone-800 text-white font-semibold' : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                  <span>Luz Día</span>
                </button>
                <button
                  onClick={() => setLightingMode('evening')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-sm transition-colors ${
                    lightingMode === 'evening' ? 'bg-stone-800 text-white font-semibold' : 'text-stone-400 hover:text-white'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-indigo-300" />
                  <span>Tarde / Noche</span>
                </button>
              </div>
            </div>

            {/* Selector de Escenas de Ejemplo O Panel de Controles Mi Espacio */}
            {mode === 'scene' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {MOCK_PROJECT_SCENES.map((scene) => (
                  <button
                    key={scene.id}
                    onClick={() => {
                      setActiveSceneId(scene.id);
                      setSelectedPrimaryStoneId(scene.defaultStoneId);
                    }}
                    className={`p-3.5 rounded-sm border text-left transition-all ${
                      activeSceneId === scene.id
                        ? 'border-white bg-stone-800 text-white shadow-sm'
                        : 'border-stone-800 bg-stone-950/60 text-stone-400 hover:border-stone-700 hover:text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-semibold text-white">{scene.name}</div>
                    <div className="text-[11px] text-stone-400 mt-1 line-clamp-1">{scene.description}</div>
                  </button>
                ))}
              </div>
            ) : (
              hasPhoto && (
                <div className="bg-stone-950 border border-stone-800 rounded-sm p-4 space-y-4">
                  
                  {/* Selector y Administración de Zonas */}
                  <div className="flex items-center justify-between border-b border-stone-800 pb-3">
                    <span className="text-xs uppercase tracking-widest text-stone-400 font-mono">Zonas ({zones.length})</span>
                    <button
                      onClick={addZone}
                      className="px-3 py-1 bg-emerald-500 text-stone-950 text-xs font-semibold rounded-sm hover:bg-emerald-400 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar otra zona</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {zones.map(z => (
                      <div
                        key={z.id}
                        onClick={() => setActiveZoneId(z.id)}
                        className={`px-3 py-1.5 rounded-sm text-xs font-semibold cursor-pointer border flex items-center gap-2 ${
                          activeZoneId === z.id
                            ? 'border-emerald-500 bg-emerald-950/40 text-emerald-300'
                            : 'border-stone-800 bg-stone-900 text-stone-400'
                        }`}
                      >
                        <span>{z.name} ({z.pts.length} pts)</span>
                        {zones.length > 1 && (
                          <Trash2
                            className="w-3.5 h-3.5 text-red-400 hover:text-red-300"
                            onClick={(e) => { e.stopPropagation(); removeZone(z.id); }}
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Sliders de Ajuste por Zona */}
                  {activeZone && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-stone-900">
                      <label className="text-xs text-stone-300 space-y-1.5">
                        <span>Tamaño de piedra en {activeZone.name}</span>
                        <input
                          type="range" min={1} max={16} step={1}
                          value={17 - activeZone.reps}
                          onChange={e => {
                            const newReps = 17 - Number(e.target.value);
                            setZones(prev => prev.map(z => z.id === activeZoneId ? { ...z, reps: newReps } : z));
                          }}
                          className="w-full accent-white"
                        />
                        <span className="flex justify-between text-[10px] text-stone-500">
                          <span>Más pequeña</span><span>Más grande</span>
                        </span>
                      </label>

                      <div className="space-y-1.5">
                        <span className="text-xs text-stone-300 block">Piedra para {activeZone.name}</span>
                        <select
                          value={activeZone.productId}
                          onChange={(e) => {
                            const val = e.target.value;
                            setZones(prev => prev.map(z => z.id === activeZoneId ? { ...z, productId: val } : z));
                          }}
                          className="w-full bg-stone-900 border border-stone-700 text-white text-xs rounded-sm p-2"
                        >
                          {products.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Barra de Botones de Acción (Descarga, Cotizar, Reiniciar) */}
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <button
                      onClick={() => setZones(prev => prev.map(z => z.id === activeZoneId ? { ...z, pts: [] } : z))}
                      className="px-3 py-1.5 border border-stone-700 text-stone-200 text-xs font-semibold rounded-sm hover:border-stone-500 flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Limpiar {activeZone.name}</span>
                    </button>

                    <button
                      onClick={() => { setHasPhoto(false); setZones([{ id: 'z1', name: 'Zona 1', productId: products[0]?.id || '', pts: [], reps: 6 }]); setPaying(false); setMsg(''); photoRef.current = null; }}
                      className="px-3 py-1.5 border border-stone-700 text-stone-200 text-xs font-semibold rounded-sm hover:border-stone-500"
                    >
                      Cambiar foto
                    </button>

                    <button
                      disabled={!ready}
                      onClick={() => exportImage(FREE_DOWNLOAD_WIDTH, true, 'diseno-stone-supplies.jpg')}
                      className="px-3 py-1.5 border border-stone-700 text-stone-200 text-xs font-semibold rounded-sm hover:border-stone-500 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar gratis (con marca)</span>
                    </button>

                    <button
                      disabled={!ready}
                      onClick={startPayment}
                      className="px-3 py-1.5 bg-white text-stone-950 text-xs font-semibold rounded-sm hover:bg-stone-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar HD sin marca · {HD_PRICE_LABEL}</span>
                    </button>

                    <button
                      disabled={!ready}
                      onClick={() => onSelectProductForCalculator(activeZone.productId || primaryStone.id)}
                      className="px-3 py-1.5 bg-emerald-500 text-stone-950 text-xs font-semibold rounded-sm hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                    >
                      <span>Calcular y cotizar</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {paying && (
                    <div className="flex flex-wrap items-center gap-3 p-3 bg-stone-900 border border-stone-700 rounded-sm text-xs text-stone-300">
                      <span>Cuando termines el pago en la otra pestaña, pulsa el botón para recibir tu imagen HD.</span>
                      <button
                        onClick={confirmPaid}
                        className="px-3 py-1.5 bg-white text-stone-950 font-semibold rounded-sm hover:bg-stone-200"
                      >
                        Ya pagué, descargar HD
                      </button>
                    </div>
                  )}
                  {msg && <p className="text-xs text-amber-300">{msg}</p>}
                </div>
              )
            )}

          </div>

          {/* Columna Derecha (Selector de Productos) */}
          <div className="lg:col-span-4 bg-stone-950 p-6 rounded-sm border border-stone-800 space-y-6">
            <div className="border-b border-stone-800 pb-3">
              <div className="text-xs uppercase tracking-widest text-stone-400 font-mono">Selector de Piedra</div>
              <h3 className="text-lg font-bold text-white mt-0.5">Materiales Disponibles</h3>
            </div>

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {products.map((prod) => {
                const isSelected = activeZone?.productId === prod.id || selectedPrimaryStoneId === prod.id;
                return (
                  <button
                    key={prod.id}
                    onClick={() => {
                      setSelectedPrimaryStoneId(prod.id);
                      if (activeZone) {
                        setZones(prev => prev.map(z => z.id === activeZoneId ? { ...z, productId: prod.id } : z));
                      }
                    }}
                    className={`w-full p-2.5 rounded-sm border flex items-center gap-3 text-left transition-colors ${
                      isSelected
                        ? 'border-white bg-stone-800/90 text-white'
                        : 'border-stone-800 bg-stone-900/40 text-stone-400 hover:border-stone-700 hover:text-stone-200'
                    }`}
                  >
                    <img src={prod.image} alt={prod.name} className="w-10 h-10 object-cover rounded-xs border border-stone-700" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold truncate">{prod.name}</div>
                      <div className="text-[10px] text-stone-500">{prod.granulometry}</div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="p-4 bg-stone-900/70 border border-stone-800 rounded-sm text-xs text-stone-300 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Consejo de Diseño Stone Supplies</span>
              </div>
              <p className="text-stone-400 leading-relaxed text-[12px]">
                Para lograr profundidad visual, usa la <strong>Piedra Blanca Crystal</strong> o <strong>Mármol Blanco</strong> como base reflectiva y enmarca con <strong>Piedra Plana Negra</strong> o <strong>Canto Rodado de Río</strong>.
              </p>
            </div>
          </div>

        </div>
      </div>
    </section>
  );
};
