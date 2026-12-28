import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { Camera, ImagePlus, ScanBarcode, X } from 'lucide-react';

interface BarcodeScannerModalProps {
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => {
      detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
    };
  }
}

function buildReader(): BrowserMultiFormatReader {
  const hints = new Map();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
  ]);
  return new BrowserMultiFormatReader(hints);
}

async function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Kon de gekozen afbeelding niet laden.'));
    };
    img.src = url;
  });
}

function renderCanvasVariant(
  img: HTMLImageElement,
  rotateDeg: 0 | 90 | 180 | 270,
  cropMode: 'full' | 'bottom' | 'center'
): HTMLCanvasElement {
  const maxDim = 1600;
  const sx = cropMode === 'center' ? img.naturalWidth * 0.15 : 0;
  const sy =
    cropMode === 'bottom'
      ? img.naturalHeight * 0.45
      : cropMode === 'center'
      ? img.naturalHeight * 0.15
      : 0;
  const sw = cropMode === 'center' ? img.naturalWidth * 0.7 : img.naturalWidth;
  const sh =
    cropMode === 'bottom'
      ? img.naturalHeight * 0.55
      : cropMode === 'center'
      ? img.naturalHeight * 0.7
      : img.naturalHeight;

  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  if (rotateDeg === 90 || rotateDeg === 270) {
    canvas.width = dh;
    canvas.height = dw;
  } else {
    canvas.width = dw;
    canvas.height = dh;
  }

  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotateDeg * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

async function decodeBarcodeFromFile(file: File): Promise<string | null> {
  const img = await loadImageElement(file);

  // 1. Try native hardware BarcodeDetector first if available (Chrome/Android/Edge)
  if (typeof window.BarcodeDetector === 'function') {
    try {
      const detector = new window.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
      });
      const found = await detector.detect(img);
      const val = found.find((b) => b.rawValue)?.rawValue?.trim();
      if (val) return val;
    } catch {
      // fall back to ZXing
    }
  }

  // 2. Try ZXing across orientation and crop variants (handles vertical/angled listing photos!)
  const reader = buildReader();
  const attempts: Array<{ rot: 0 | 90 | 180 | 270; crop: 'full' | 'bottom' | 'center' }> = [
    { rot: 0, crop: 'full' },
    { rot: 90, crop: 'full' },
    { rot: 0, crop: 'bottom' },
    { rot: 90, crop: 'bottom' },
    { rot: 0, crop: 'center' },
    { rot: 270, crop: 'full' },
  ];

  for (const attempt of attempts) {
    try {
      const canvas = renderCanvasVariant(img, attempt.rot, attempt.crop);
      const result = reader.decodeFromCanvas(canvas);
      const text = result.getText()?.trim();
      if (text) return text;
    } catch {
      // try next orientation/crop
    }
  }

  return null;
}

export function BarcodeScannerModal({ onDetected, onClose }: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);

  const canUseLiveCamera =
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const [cameraActive, setCameraActive] = useState(false);
  const [decodingPhoto, setDecodingPhoto] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    return () => {
      controlsRef.current?.stop();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function startLiveCamera() {
    setError('');
    if (!canUseLiveCamera) {
      setError(
        'Live camerastream vereist HTTPS. Gebruik "Foto maken" of "Foto uit galerij" hieronder — dat werkt ook gewoon over HTTP!'
      );
      return;
    }

    setCameraActive(true);
    try {
      const reader = buildReader();
      // Slight delay so <video> element mounts
      await new Promise((r) => setTimeout(r, 80));
      if (!videoRef.current) return;

      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } } },
        videoRef.current,
        (result) => {
          if (result) {
            const text = result.getText().trim();
            if (text) {
              controls.stop();
              setCameraActive(false);
              onDetected(text);
            }
          }
        }
      );
      controlsRef.current = controls;
    } catch (err) {
      setCameraActive(false);
      setError(
        err instanceof Error
          ? `Camera niet beschikbaar: ${err.message}. Gebruik "Foto maken" of "Kies foto" hieronder.`
          : 'Kon camera niet starten.'
      );
    }
  }

  function stopLiveCamera() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraActive(false);
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    stopLiveCamera();
    setError('');
    setDecodingPhoto(true);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));

    try {
      const code = await decodeBarcodeFromFile(file);
      if (code) {
        onDetected(code);
      } else {
        setError(
          'Geen barcode kunnen lezen uit deze foto. Tip: snijd de foto kort bij rond de barcode (of typ de cijfers hieronder in).'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fout bij het lezen van de afbeelding.');
    } finally {
      setDecodingPhoto(false);
      e.target.value = '';
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ScanBarcode size={19} style={{ color: 'var(--accent)' }} />
            <h2 className="modal-title">Barcode Scannen (EAN / UPC)</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => {
              stopLiveCamera();
              onClose();
            }}
            aria-label="Sluiten"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            Scan de barcode achteraan een gamedoosje met je gsm-camera of laad een{' '}
            <strong>foto/screenshot van een zoekertje</strong> (bv. Vinted, 2dehands, Marktplaats).
          </p>

          {/* Primary Smartphone-friendly Photo/Gallery Actions (work over HTTP AND HTTPS!) */}
          <div className="scanner-actions">
            <label className="btn btn-primary" style={{ minHeight: 46, flex: 1 }}>
              <Camera size={17} /> Foto maken (Camera)
              <input
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
            </label>
            <label className="btn" style={{ minHeight: 46, flex: 1 }}>
              <ImagePlus size={17} /> Foto van zoekertje
              <input
                id="barcode-photo-input"
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
            </label>
          </div>

          {/* Optional Live Camera Stream (auto-enabled on HTTPS / Tailscale / localhost) */}
          {canUseLiveCamera ? (
            <div>
              {!cameraActive ? (
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%', minHeight: 42 }}
                  onClick={startLiveCamera}
                >
                  <ScanBarcode size={16} /> Start live camera-scanner
                </button>
              ) : (
                <div className="scanner-video-wrap">
                  <video ref={videoRef} playsInline muted className="scanner-video" />
                  <div className="scanner-reticle" />
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    style={{ position: 'absolute', bottom: 10, right: 10 }}
                    onClick={stopLiveCamera}
                  >
                    Stop camera
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="alert alert-info" style={{ fontSize: 12 }}>
              Live camerastream vereist HTTPS. Via <strong>Foto maken</strong> of{' '}
              <strong>Foto van zoekertje</strong> hierboven werkt scannen direct op je gsm over HTTP!
            </div>
          )}

          {decodingPhoto && (
            <div className="alert alert-info">
              Barcode wordt uit de afbeelding gelezen (meerdere hoeken worden gecheckt)...
            </div>
          )}

          {previewUrl && (
            <div style={{ textAlign: 'center' }}>
              <img
                src={previewUrl}
                alt="Gekozen barcodefoto"
                style={{
                  maxHeight: 170,
                  maxWidth: '100%',
                  borderRadius: 8,
                  border: '1px solid var(--border-subtle)',
                }}
              />
            </div>
          )}

          {error && <div className="alert alert-danger">{error}</div>}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) onDetected(manualCode.trim());
            }}
            style={{
              display: 'flex',
              gap: 8,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <input
              className="input mono"
              inputMode="numeric"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Of typ barcode (bv. 0045496390907)"
            />
            <button type="submit" className="btn btn-primary" disabled={!manualCode.trim()}>
              Zoek
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
