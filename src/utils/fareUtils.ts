import type { FareMatrixItem, FranchiseRecord, VehicleCategory, FranchiseStatus } from '../types';

/**
 * Clean and normalize fare amounts (removes ₱, PHP, Php, extra spaces)
 */
export function cleanFare(val: string | number | undefined, fallback: string = '20.00'): string {
  if (val === undefined || val === null || val === '') return fallback;
  const str = String(val).replace(/[₱Php\s,]/gi, '').trim();
  const num = parseFloat(str);
  if (isNaN(num) || num <= 0) return fallback;
  return num.toFixed(2);
}

/**
 * Calculate mandatory 20% discount for Students, Senior Citizens & PWDs based on regular fare
 */
export function calculate20PercentDiscount(regularVal: string | number | undefined, fallbackRegular: string = '20.00'): string {
  const regStr = cleanFare(regularVal, fallbackRegular);
  const regNum = parseFloat(regStr);
  if (isNaN(regNum) || regNum <= 0) return '16.00';
  return (regNum * 0.8).toFixed(2);
}

/**
 * Format expiration date to MM/DD/YYYY or human friendly date
 */
export function formatExpDate(dateStr?: string): string {
  if (!dateStr) return '12/31/2026';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[1]}/${parts[2]}/${parts[0]}`;
  }
  return dateStr;
}

/**
 * Checks if a driver's record expiration date has passed today's date
 */
export function isRecordExpired(dateStr?: string): boolean {
  if (!dateStr || !dateStr.trim()) return false;
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let expYear: number;
    let expMonth: number;
    let expDay: number;

    const trimmed = dateStr.trim();
    if (trimmed.includes('-')) {
      const parts = trimmed.split('-');
      if (parts.length >= 3) {
        if (parts[0].length === 4) {
          expYear = parseInt(parts[0], 10);
          expMonth = parseInt(parts[1], 10) - 1;
          expDay = parseInt(parts[2], 10);
        } else {
          expMonth = parseInt(parts[0], 10) - 1;
          expDay = parseInt(parts[1], 10);
          expYear = parseInt(parts[2], 10);
        }
      } else {
        return false;
      }
    } else if (trimmed.includes('/')) {
      const parts = trimmed.split('/');
      if (parts.length >= 3) {
        if (parts[0].length === 4) {
          expYear = parseInt(parts[0], 10);
          expMonth = parseInt(parts[1], 10) - 1;
          expDay = parseInt(parts[2], 10);
        } else {
          expMonth = parseInt(parts[0], 10) - 1;
          expDay = parseInt(parts[1], 10);
          expYear = parseInt(parts[2], 10);
        }
      } else {
        return false;
      }
    } else {
      const d = new Date(trimmed);
      if (isNaN(d.getTime())) return false;
      d.setHours(0, 0, 0, 0);
      return d.getTime() < today.getTime();
    }

    if (isNaN(expYear) || isNaN(expMonth) || isNaN(expDay)) return false;
    const expDate = new Date(expYear, expMonth, expDay);
    expDate.setHours(0, 0, 0, 0);
    return expDate.getTime() < today.getTime();
  } catch {
    return false;
  }
}

/**
 * Resolves the real-time franchise status based on expiration date and record state
 */
export function resolveFranchiseStatus(status?: string, expirationDate?: string): FranchiseStatus {
  if (status === 'Suspended' || /suspend/i.test(status || '')) return 'Suspended';
  if (status === 'Deactivated') return 'Deactivated';
  if (isRecordExpired(expirationDate)) return 'Expired';
  if (status === 'Under Review' || status === 'Pending Renewal' || status === 'Active') {
    return status as FranchiseStatus;
  }
  return 'Active';
}

/**
 * Default standard municipal fare matrices per vehicle category
 */
export function getDefaultFareMatrix(category: VehicleCategory = 'Tricycle'): FareMatrixItem[] {
  if (category === 'Pedicab') {
    return [
      { id: 'f-1', destination: 'Poblacion to Market', regularFare: '15.00', studentFare: '12.00', seniorPwdFare: '12.00', discountedFare: '12.00' },
      { id: 'f-2', destination: 'Centro to Public Market', regularFare: '15.00', studentFare: '12.00', seniorPwdFare: '12.00', discountedFare: '12.00' },
      { id: 'f-3', destination: 'Special Trip (Pakyaw)', regularFare: '25.00', studentFare: '20.00', seniorPwdFare: '20.00', discountedFare: '20.00' }
    ];
  }
  return [
    { id: 'f-1', destination: 'Short Distance (Base)', regularFare: '20.00', studentFare: '16.00', seniorPwdFare: '16.00', discountedFare: '16.00' },
    { id: 'f-2', destination: 'Poblacion to San Roque', regularFare: '25.00', studentFare: '20.00', seniorPwdFare: '20.00', discountedFare: '20.00' },
    { id: 'f-3', destination: 'Longer Distance (Inter-Brgy)', regularFare: '25.00', studentFare: '20.00', seniorPwdFare: '20.00', discountedFare: '20.00' },
    { id: 'f-4', destination: 'Special Trip (Pakyaw)', regularFare: '35.00', studentFare: '28.00', seniorPwdFare: '28.00', discountedFare: '28.00' }
  ];
}

/**
 * Formats the Official Fare Matrix breakdown into clean plain text for QR Code encoding and decoders
 */
export function formatFareMatrixPayload(matrix?: FareMatrixItem[], category: VehicleCategory = 'Tricycle'): string {
  const rawItems = matrix && matrix.length > 0 ? matrix : getDefaultFareMatrix(category);
  // Exclude internal driver photo metadata item
  const items = rawItems.filter(f => f && f.id !== '__driver_photo__' && (f as any).destination !== 'DRIVER_PHOTO');
  const fallback = category === 'Pedicab' ? '15.00' : '20.00';
  
  return items.map(f => {
    const reg = cleanFare(f.regularFare, fallback);
    const regNum = parseFloat(reg);
    const default20Discount = (regNum * 0.8).toFixed(2);
    const stu = cleanFare(f.studentFare, default20Discount);
    const snr = cleanFare(f.seniorPwdFare || f.discountedFare, default20Discount);
    return `• ${f.destination}:\n  Regular: ₱${reg} | Student: ₱${stu} | Senior 20%: ₱${snr} | Senior/PWD: ₱${snr} | Discounted: ₱${snr}`;
  }).join('\n');
}

export const DEFAULT_MOBILE_VERIFIER_URL = 'https://franchise-management-system-mobile.vercel.app';

export function getMobileVerifierBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const custom = localStorage.getItem('tabaco_trd_mobile_verifier_url');
    if (custom && custom.trim()) return custom.trim();
  }
  return (import.meta as any).env?.VITE_MOBILE_VERIFIER_URL || DEFAULT_MOBILE_VERIFIER_URL;
}

export function setMobileVerifierBaseUrl(url: string): void {
  if (typeof window !== 'undefined') {
    if (url && url.trim()) {
      localStorage.setItem('tabaco_trd_mobile_verifier_url', url.trim());
    } else {
      localStorage.removeItem('tabaco_trd_mobile_verifier_url');
    }
  }
}

/**
 * Builds the permanent QR code payload as a direct HTTPS Web URL.
 * When scanned by Google Lens, Samsung Camera, iPhone Camera, or any built-in mobile camera scanner,
 * the mobile phone instantly detects a valid web link, prompts "Open in browser",
 * and automatically displays the verified franchise record page (Pedicab / Tricycle Verified Unit).
 */
export function buildPermanentQrPayload(f: FranchiseRecord): string {
  const plate = f.cityPlateNumber || f.mtopNumber || 'T-102';
  const category = f.vehicleCategory || (plate.startsWith('P-') ? 'Pedicab' : 'Tricycle');
  // Always filter out __driver_photo__ metadata item so fare calculation is always accurate
  const rawMatrix = f.fareMatrix && f.fareMatrix.length > 0 ? f.fareMatrix : getDefaultFareMatrix(category);
  const matrix = rawMatrix.filter(item => item && item.id !== '__driver_photo__' && (item as any).destination !== 'DRIVER_PHOTO');
  const expDateStr = f.expirationDate || '2027-01-15';
  const resolvedStatus = (/suspend/i.test(f.status || '') || /suspend/i.test(f.availability || ''))
    ? 'Suspended'
    : resolveFranchiseStatus(f.status, expDateStr);

  const defaultBaseFare = category === 'Pedicab' ? '15.00' : '20.00';
  const firstRouteFare = matrix[0]?.regularFare ? cleanFare(matrix[0].regularFare, defaultBaseFare) : defaultBaseFare;
  const standardFareText = f.standardFare && !f.standardFare.includes('50.00 Minimum')
    ? f.standardFare 
    : `₱${firstRouteFare} Minimum`;

  try {
    const baseUrl = getMobileVerifierBaseUrl().replace(/\/+$/, '');
    const url = new URL(baseUrl);
    url.searchParams.set('plate', plate);
    url.searchParams.set('type', category);
    url.searchParams.set('driver', f.driverName || '');
    url.searchParams.set('operator', f.operatorName || '');
    url.searchParams.set('route', f.routeParada || '');
    url.searchParams.set('exp', expDateStr);
    url.searchParams.set('status', resolvedStatus);
    if (resolvedStatus === 'Suspended' || /suspend/i.test(f.availability || '')) {
      url.searchParams.set('avail', 'Suspended');
      url.searchParams.set('sanction', 'Suspended');
    }
    url.searchParams.set('tourist_guide', f.touristGuide || 'Yes');
    url.searchParams.set('tg', f.touristGuide || 'Yes');
    url.searchParams.set('tourist', f.touristGuide || 'Yes');
    url.searchParams.set('fare', standardFareText);
    if (f.id) {
      url.searchParams.set('driver_id', f.id);
    }
    // NEVER put base64 or long image data into the URL to ensure the QR code never overflows
    if (
      f.driverPhoto &&
      !f.driverPhoto.startsWith('data:') &&
      !f.driverPhoto.startsWith('/9j/') &&
      f.driverPhoto.length < 300 &&
      (f.driverPhoto.startsWith('http://') || f.driverPhoto.startsWith('https://') || f.driverPhoto.startsWith('/'))
    ) {
      url.searchParams.set('photo', f.driverPhoto);
    }
    if (f.applicationNo) {
      url.searchParams.set('app_no', f.applicationNo);
    }
    if (f.driverContact) {
      url.searchParams.set('driver_contact', f.driverContact);
    }
    if (f.operatorContact) {
      url.searchParams.set('operator_contact', f.operatorContact);
    }
    return url.toString();
  } catch (err) {
    console.warn('Failed to build QR URL, falling back to clean URL string:', err);
    return `${DEFAULT_MOBILE_VERIFIER_URL}/?plate=${encodeURIComponent(plate)}&type=${encodeURIComponent(category)}`;
  }
}

/**
 * Builds legacy plain-text payload for reference or plain-text badge printing
 */
export function buildLegacyTextQrPayload(f: FranchiseRecord): string {
  const plate = f.cityPlateNumber || f.mtopNumber || 'T-102';
  const category = f.vehicleCategory || (plate.startsWith('P-') ? 'Pedicab' : 'Tricycle');
  const matrix = f.fareMatrix && f.fareMatrix.length > 0 ? f.fareMatrix : getDefaultFareMatrix(category);
  const fareMatrixText = formatFareMatrixPayload(matrix, category);
  const expDateStr = f.expirationDate || '2027-01-15';
  const resolvedStatus = resolveFranchiseStatus(f.status, expDateStr);

  const defaultBaseFare = category === 'Pedicab' ? '15.00' : '20.00';
  const firstRouteFare = matrix[0]?.regularFare ? cleanFare(matrix[0].regularFare, defaultBaseFare) : defaultBaseFare;
  const standardFareText = f.standardFare && !f.standardFare.includes('50.00 Minimum')
    ? f.standardFare 
    : `₱${firstRouteFare} Minimum`;

  return [
    `=== TABACO CITY TRD FRANCHISE ===`,
    `Vehicle Type: ${category}`,
    `City Plate Number: ${plate}`,
    `City Plate no.: ${plate}`,
    `CityPlate Number: ${plate}`,
    `Operator: ${f.operatorName}`,
    `Driver Name: ${f.driverName}`,
    `Plate No.: ${f.plateNumber || (category === 'Pedicab' ? `${plate}-PED` : `${plate}-TR`)}`,
    `Parada/Route: ${f.routeParada || '—'}`,
    `Route/Parada: ${f.routeParada || '—'}`,
    `Standard Fare: ${standardFareText}`,
    `Base Fare: ₱${firstRouteFare}`,
    `Tourist Guide: ${f.touristGuide || 'Yes'}`,
    `Status: ${resolvedStatus}`,
    `Expiry Date: ${expDateStr}`,
    `Expiration Date: ${expDateStr}`,
    ``,
    `=== OFFICIAL FARE MATRIX ===`,
    fareMatrixText,
    ``,
    `Security: OFFICIAL PERMANENT QR BADGE`
  ].join('\n');
}

/**
 * Automatically generates a standardized municipal TRD application number (e.g. APP-2026-102).
 * If a plate/MTOP number is provided, extracts its numeric part for clean alignment (e.g. T-102 -> APP-2026-102).
 * Otherwise finds the next sequential number for the current calendar year or uses a clean random 3-digit number.
 */
export function generateAutomaticApplicationNo(
  existingRecords?: { applicationNo?: string; cityPlateNumber?: string; mtopNumber?: string }[],
  preferredPlate?: string,
  isRenewal: boolean = false
): string {
  const currentYear = new Date().getFullYear();
  const prefix = isRenewal ? `APP-REN-${currentYear}-` : `APP-${currentYear}-`;

  // 1. If preferred plate is provided (e.g. "T-102", "P-045"), extract digits
  if (preferredPlate) {
    const digits = preferredPlate.replace(/\D/g, '');
    if (digits) {
      const candidate = `${prefix}${digits.padStart(3, '0')}`;
      const isTaken = existingRecords?.some(
        r => r.applicationNo?.trim().toUpperCase() === candidate.toUpperCase()
      );
      if (!isTaken) {
        return candidate;
      }
    }
  }

  // 2. Find highest existing sequential number for the current year
  let maxSeq = 0;
  if (existingRecords && existingRecords.length > 0) {
    const checkPrefix = `APP-${currentYear}-`;
    existingRecords.forEach(r => {
      const app = (r.applicationNo || '').trim().toUpperCase();
      if (app.startsWith(checkPrefix)) {
        const numPart = parseInt(app.replace(checkPrefix, '').replace(/\D/g, ''), 10);
        if (!isNaN(numPart) && numPart > maxSeq && numPart < 10000) {
          maxSeq = numPart;
        }
      }
    });
  }

  if (maxSeq > 0) {
    const nextSeq = (maxSeq + 1).toString().padStart(3, '0');
    return `${prefix}${nextSeq}`;
  }

  // 3. Fallback: APP-YYYY-101 or clean 3-digit
  const randNum = Math.floor(100 + Math.random() * 900);
  return `${prefix}${randNum}`;
}
