import QRCode from 'qrcode';

export interface PieceQrPayload {
  app: 'FloorPulse AI';
  pieceId: string;
  projectId: string;
  projectName: string;
  roomName: string;
  system?: string;
  kind?: string;
  dimensions?: string;
  areaM2?: number;
  fingerprint?: string;
  strip?: string;
  roll?: number;
  cut?: string;
  status: string;
}

export function buildPieceQrText(payload: PieceQrPayload): string {
  return JSON.stringify(payload);
}

export async function generateQrDataUrl(text: string, size = 180): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#080F1D',
      light: '#FFFFFF',
    },
  });
}

export async function generateQrSvgString(text: string): Promise<string> {
  return QRCode.toString(text, {
    type: 'svg',
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#080F1D',
      light: '#FFFFFF',
    },
  });
}
