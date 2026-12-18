import { useEffect, useState } from 'react';
import { generateQrDataUrl } from '../../utils/qr';

interface QrImageProps {
  value: string;
  size?: number;
  alt: string;
  className?: string;
}

export function QrImage({ value, size = 148, alt, className = '' }: QrImageProps) {
  const [src, setSrc] = useState<string>('');
  const [err, setErr] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    generateQrDataUrl(value, size)
      .then((url) => {
        if (active) {
          setSrc(url);
          setErr(false);
        }
      })
      .catch(() => {
        if (active) setErr(true);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (err) {
    return (
      <div
        className={`grid place-items-center rounded-lg border border-red-400/30 bg-red-500/10 text-xs text-red-400 ${className}`}
        style={{ width: size, height: size }}
      >
        تعذر توليد QR
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800 ${className}`}
        style={{ width: size, height: size }}
        aria-label="جاري إنشاء رمز QR"
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className={`rounded-lg bg-white p-1 ${className}`}
      referrerPolicy="no-referrer"
    />
  );
}
