import { useMemo } from 'react';
import QRCode from 'qrcode';

/**
 * Pure React vector SVG QR code component (zero dangerouslySetInnerHTML, zero external requests,
 * ultra-crisp at any print DPI for batch Student ID cards).
 */
export function StudentQrCode({
  value,
  size = 76,
  className = '',
  title = 'Student Portal QR Code',
}: {
  value: string;
  size?: number;
  className?: string;
  title?: string;
}) {
  const qr = useMemo(() => {
    try {
      const created = QRCode.create(value, { errorCorrectionLevel: 'M' });
      const modules = created.modules;
      const count = modules.size;
      const parts: string[] = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (modules.get(r, c)) {
            parts.push(`M${c},${r}h1v1h-1z`);
          }
        }
      }
      return { count, path: parts.join('') };
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) {
    return (
      <div
        className={`flex items-center justify-center rounded border border-slate-200 bg-slate-50 text-[9px] text-slate-400 ${className}`}
        style={{ width: size, height: size }}
      >
        QR
      </div>
    );
  }

  const quietZone = 2;
  const viewSize = qr.count + quietZone * 2;

  return (
    <svg
      role="img"
      aria-label={title}
      width={size}
      height={size}
      viewBox={`-${quietZone} -${quietZone} ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      className={`bg-white ${className}`}
    >
      <rect
        x={-quietZone}
        y={-quietZone}
        width={viewSize}
        height={viewSize}
        fill="#FFFFFF"
      />
      <path d={qr.path} fill="#2B1512" />
    </svg>
  );
}
