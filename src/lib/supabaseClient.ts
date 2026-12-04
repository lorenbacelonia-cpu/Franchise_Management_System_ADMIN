import type { FareMatrixItem, FranchiseRecord, FranchiseStatus, VehicleCategory, ViolationRecord, ViolationStatus, PassengerComplaint, ComplaintStatus, ComplaintChatMessage, PendingReview, AdminAccount, EnforcerAccount, PassengerAccount } from '../types';
import { cleanFare, getDefaultFareMatrix, buildPermanentQrPayload, isRecordExpired, resolveFranchiseStatus } from '../utils/fareUtils';
import { normalizeAdminRole } from '../utils/roles';

// Supabase configuration from environment variables
const SUPABASE_URL = (import.meta as any).env?.VITE_SUPABASE_URL || 'https://ccbbbskddldpfhelqgqw.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_R0QNBRgddJXgOuygtCwCVg_n7f-4TqV';
const rawEnvKey = (import.meta as any).env?.VITE_SUPABASE_PUBLISHABLE_KEY || (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';
// Never send an sb_secret_* key from a browser (Supabase blocks it with 401)
const SUPABASE_ANON_KEY = (rawEnvKey && !String(rawEnvKey).startsWith('sb_secret_')) ? rawEnvKey : DEFAULT_SUPABASE_KEY;

const getHeaders = () => ({
  'Content-Type': 'application/json',
  'apikey': SUPABASE_ANON_KEY,
  'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
  'Prefer': 'return=representation'
});

/** Return role suffix for database tables based on vehicle category */
export function getRoleSuffix(category: VehicleCategory = 'Tricycle'): 'tricycle_admin' | 'pedicab_admin' {
  return category === 'Pedicab' ? 'pedicab_admin' : 'tricycle_admin';
}

/** 
 * Clean, role-partitioned active database table structure:
 * - records: franchise_records_${suffix}
 * - qrCodes: system_qr_codes_${suffix}
 * - renewals: franchise_renewals_${suffix}
 * - violations: violations_${suffix}
 */
export function getTableNames(category: VehicleCategory = 'Tricycle') {
  const suffix = getRoleSuffix(category);
  return {
    records: `franchise_records_${suffix}`,
    qrCodes: `system_qr_codes_${suffix}`,
    renewals: `franchise_renewals_${suffix}`,
    violations: `violations_${suffix}`,
  };
}

/** Convert Supabase snake_case record to frontend FranchiseRecord */
export function mapDBToFranchiseRecord(row: any): FranchiseRecord {
  const plate = row.city_plate_number || row.mtop_number || '';
  const category: VehicleCategory = row.vehicle_category || (plate.startsWith('P-') ? 'Pedicab' : 'Tricycle');

  // Normalize fare matrix items and extract driver photo if present (directly or packed inside fare_matrix metadata)
  let extractedDriverPhoto = row.driver_photo || row.driver_photo_url || row.photo || row.driver_image || '';
  let mappedMatrix: FareMatrixItem[] = [];
  if (Array.isArray(row.fare_matrix) && row.fare_matrix.length > 0) {
    row.fare_matrix.forEach((item: any, idx: number) => {
      if (!item) return;
      if (item.id === '__driver_photo__' || item.destination === 'DRIVER_PHOTO' || item.photo) {
        if (!extractedDriverPhoto && item.photo) {
          extractedDriverPhoto = item.photo;
        }
        return; // Exclude metadata item from fare display
      }
      const fallback = category === 'Pedicab' ? '15.00' : '20.00';
      const reg = cleanFare(item.regularFare || item.regular_fare, fallback);
      const regNum = parseFloat(reg);
      const defaultDiscount = (regNum * 0.8).toFixed(2);
      const stu = cleanFare(item.studentFare || item.student_fare, defaultDiscount);
      const snr = cleanFare(item.seniorPwdFare || item.senior_fare || item.discountedFare || item.discounted_fare, defaultDiscount);
      mappedMatrix.push({
        id: item.id || `f-${idx + 1}`,
        destination: item.destination || (category === 'Pedicab' ? 'Poblacion to Market' : 'Short Distance (Base)'),
        regularFare: reg,
        studentFare: stu,
        seniorPwdFare: snr,
        discountedFare: snr,
      });
    });
  } else {
    mappedMatrix = getDefaultFareMatrix(category);
  }

  const baseFareVal = mappedMatrix[0]?.regularFare ? cleanFare(mappedMatrix[0].regularFare) : (category === 'Pedicab' ? '15.00' : '20.00');
  const resolvedStandardFare = row.standard_fare && !row.standard_fare.includes('50.00 Minimum')
    ? row.standard_fare
    : (row.standard_fare || `₱${baseFareVal} Minimum`);

  const record: FranchiseRecord = {
    id: row.id,
    applicationNo: row.application_no || '',
    cityPlateNumber: plate,
    mtopNumber: plate,
    plateNumber: row.plate_number || `${plate}-TR`,
    vehicleCategory: category,
    ownerLastName: row.owner_last_name || row.operator_last_name || '',
    ownerFirstName: row.owner_first_name || row.operator_first_name || '',
    ownerMiddleName: row.owner_middle_name || row.operator_middle_name || '',
    ownerName: row.owner_name || row.operator_name || `${row.operator_first_name || ''} ${row.operator_last_name || ''}`.trim(),
    ownerContact: row.owner_contact || row.operator_contact || '',
    ownerAddress: row.owner_address || row.operator_address || row.residential_address || '',
    age: row.age ? String(row.age) : '',
    beneficiaryName: row.beneficiary_name || '',
    beneficiaryAddress: row.beneficiary_address || '',
    color: row.color || '',
    makeModel: row.make_model || row.model_make || '',
    modelMake: row.make_model || row.model_make || '',
    operatorLastName: row.operator_last_name || row.owner_last_name || '',
    operatorFirstName: row.operator_first_name || row.owner_first_name || '',
    operatorMiddleName: row.operator_middle_name || row.owner_middle_name || '',
    operatorName: row.operator_name || row.owner_name || `${row.operator_first_name || ''} ${row.operator_last_name || ''}`.trim(),
    operatorContact: row.operator_contact || row.owner_contact || '',
    operatorAddress: row.operator_address || row.owner_address || row.residential_address || '',
    residentialAddress: row.residential_address || row.operator_address || row.owner_address || '',
    driverLastName: row.driver_last_name || '',
    driverFirstName: row.driver_first_name || '',
    driverMiddleName: row.driver_middle_name || '',
    driverName: row.driver_name || `${row.driver_first_name || ''} ${row.driver_last_name || ''}`.trim(),
    driverAddress: row.driver_address || row.residential_address || '',
    driverLicenseNo: row.driver_license_no || '',
    driverPhoto: extractedDriverPhoto,
    licenseExpiry: row.license_expiry || '',
    registrationDate: row.registration_date || (row.created_at ? row.created_at.split('T')[0] : ''),
    expirationDate: row.expiration_date || '',
    status: (/suspend/i.test(row.status || '') || /suspend/i.test(row.availability || ''))
      ? 'Suspended'
      : resolveFranchiseStatus(row.status, row.expiration_date),
    qrCodeData: '',
    violationsCount: row.violations_count || 0,
    documentsVerified: row.documents_verified ?? true,
    routeParada: row.route_parada || row.parada_route || '',
    standardFare: resolvedStandardFare,
    fareMatrix: mappedMatrix,
    touristGuide: row.tourist_guide || 'No',
    availability: (/suspend/i.test(row.availability || '') || /suspend/i.test(row.status || ''))
      ? 'Suspended'
      : (row.availability || 'Available / On-Duty'),
    hasPermanentQr: row.has_permanent_qr ?? false,
    qrGeneratedDate: row.qr_generated_date,
    receiptNumber: row.receipt_number || row.or_number || '',
    orNumber: row.or_number || row.receipt_number || '',
    paymentDate: row.payment_date || (row.created_at ? row.created_at.split('T')[0] : ''),
    amountPaid: row.amount_paid !== undefined && row.amount_paid !== null ? Number(row.amount_paid) : 0,
    email: row.email || row.gmail || '',
    gmail: row.email || row.gmail || '',
  };

  record.qrCodeData = buildPermanentQrPayload(record);
  return record;
}

export function cleanDateForDB(val?: string | null): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (!s || s === '—' || s === 'null' || s === 'undefined' || s === '') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return d.toISOString().split('T')[0];
  }
  return null;
}

/** Convert frontend FranchiseRecord to Supabase snake_case format */
export function mapFranchiseRecordToDB(f: FranchiseRecord) {
  const plate = f.cityPlateNumber || f.mtopNumber || '0000';
  const isValidUuid = f.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(f.id);
  const operatorName = f.operatorName || f.ownerName || `${f.operatorFirstName || ''} ${f.operatorLastName || ''}`.trim() || 'Registered Operator';
  const driverName = f.driverName || `${f.driverFirstName || ''} ${f.driverLastName || ''}`.trim() || 'Registered Driver';
  const opAddress = f.operatorAddress || f.ownerAddress || f.residentialAddress || 'Zone 1-B San Carlos Tabaco City';
  const resAddress = f.residentialAddress || f.operatorAddress || f.ownerAddress || 'Zone 1-B San Carlos Tabaco City';
  const drvAddress = f.driverAddress || f.residentialAddress || f.operatorAddress || 'Zone 1-B San Carlos Tabaco City';
  const opContact = f.operatorContact || f.ownerContact || '';

  const defaultExpDate = () => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  };

  const payload: any = {
    application_no: f.applicationNo || `APP-2026-${plate}`,
    city_plate_number: plate,
    mtop_number: plate,
    vehicle_category: f.vehicleCategory || (plate.startsWith('P-') ? 'Pedicab' : 'Tricycle'),
    plate_number: f.plateNumber || (f.vehicleCategory === 'Pedicab' ? `${plate}-PED` : `${plate}-TR`),
    owner_last_name: f.ownerLastName || f.operatorLastName || '',
    owner_first_name: f.ownerFirstName || f.operatorFirstName || '',
    owner_middle_name: f.ownerMiddleName || f.operatorMiddleName || '',
    owner_name: f.ownerName || operatorName,
    owner_contact: f.ownerContact || opContact,
    owner_address: f.ownerAddress || opAddress,
    age: f.age || '',
    beneficiary_name: f.beneficiaryName || '',
    beneficiary_address: f.beneficiaryAddress || '',
    color: f.color || '',
    make_model: f.makeModel || f.modelMake || '',
    engine_number: f.engineNumber || '',
    chassis_number: f.chassisNumber || '',
    receipt_number: f.receiptNumber || f.orNumber || '',
    or_number: f.orNumber || f.receiptNumber || '',
    payment_date: cleanDateForDB(f.paymentDate),
    amount_paid: f.amountPaid !== undefined && f.amountPaid !== null ? Number(f.amountPaid) : null,
    email: f.email || f.gmail || '',
    driver_contact: f.driverContact || f.ownerContact || '',
    operator_last_name: f.operatorLastName || f.ownerLastName || '',
    operator_first_name: f.operatorFirstName || f.ownerFirstName || '',
    operator_middle_name: f.operatorMiddleName || f.ownerMiddleName || '',
    operator_name: operatorName,
    operator_contact: opContact,
    operator_address: opAddress,
    residential_address: resAddress,
    driver_last_name: f.driverLastName || '',
    driver_first_name: f.driverFirstName || '',
    driver_middle_name: f.driverMiddleName || '',
    driver_name: driverName,
    driver_address: drvAddress,
    driver_license_no: f.driverLicenseNo || '',
    license_expiry: cleanDateForDB(f.licenseExpiry),
    registration_date: cleanDateForDB(f.registrationDate) || new Date().toISOString().split('T')[0],
    expiration_date: cleanDateForDB(f.expirationDate) || defaultExpDate(),
    route_parada: f.routeParada || '',
    standard_fare: f.standardFare || (f.vehicleCategory === 'Pedicab' ? '₱15.00 Minimum' : '₱20.00 Minimum'),
    fare_matrix: (() => {
      const matrix = Array.isArray(f.fareMatrix) ? f.fareMatrix.filter(item => item && item.id !== '__driver_photo__' && (item as any).destination !== 'DRIVER_PHOTO') : [];
      if (f.driverPhoto) {
        matrix.push({
          id: '__driver_photo__',
          destination: 'DRIVER_PHOTO',
          regularFare: '0.00',
          studentFare: '0.00',
          seniorPwdFare: '0.00',
          photo: f.driverPhoto
        } as any);
      }
      return matrix;
    })(),
    tourist_guide: f.touristGuide || 'Yes',
    availability: f.availability || 'Available / On-Duty',
    status: resolveFranchiseStatus(f.status, f.expirationDate),
    violations_count: f.violationsCount || 0,
    documents_verified: f.documentsVerified ?? true,
    has_permanent_qr: f.hasPermanentQr ?? false,
    qr_generated_date: cleanDateForDB(f.qrGeneratedDate),
    driver_photo: f.driverPhoto || null,
  };
  if (isValidUuid) {
    payload.id = f.id;
  }
  return payload;
}

/** Helper to post directly to active table with optional on_conflict */

/**
 * Fetch a single driver record by city plate number or MTOP number.
 * Returns the mapped FranchiseRecord (or null if not found).
 */
export async function fetchDriverByPlate(plate: string): Promise<any | null> {
  const cleaned = plate.trim().toUpperCase();
  if (!cleaned) return null;
  // Query both city_plate_number and mtop_number for the given plate.
  const { records } = getTableNames('Tricycle');
  const query = `${records}?select=*&or=city_plate_number.eq.${encodeURIComponent(cleaned)},mtop_number.eq.${encodeURIComponent(cleaned)}&limit=1`;
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${query}`, {
      method: 'GET',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      },
    });
    if (!response.ok) {
      console.warn(`[Supabase] fetchDriverByPlate error ${response.status}`);
      return null;
    }
    const data = await response.json();
    if (Array.isArray(data) && data.length > 0) {
      return mapDBToFranchiseRecord(data[0]);
    }
    return null;
  } catch (err) {
    console.error('fetchDriverByPlate exception', err);
    return null;
  }
}

async function postToTable(tableName: string, payload: any, onConflictColumn?: string) {
  try {
    const url = onConflictColumn
      ? `${SUPABASE_URL}/rest/v1/${tableName}?on_conflict=${encodeURIComponent(onConflictColumn)}`
      : `${SUPABASE_URL}/rest/v1/${tableName}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        ...getHeaders(),
        'Prefer': 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const data = await res.json();
      return data;
    }
    const errText = await res.text();
    console.error(`[Supabase ERROR] Failed to save to ${tableName} (${res.status}):`, errText);

    // If error is column not found or schema mismatch, retry cleanly stripping unknown columns
    if (errText.includes('column') || errText.includes('PGRST') || res.status === 400) {
      const fallbackPayload = { ...payload };
      const colMatch = errText.match(/Could not find the '([^']+)' column/);
      if (colMatch && colMatch[1]) {
        delete fallbackPayload[colMatch[1]];
      }
      delete fallbackPayload.age;
      delete fallbackPayload.beneficiary_name;
      delete fallbackPayload.beneficiary_address;
      delete fallbackPayload.color;
      delete fallbackPayload.make_model;
      delete fallbackPayload.model_make;
      delete fallbackPayload.receipt_number;
      delete fallbackPayload.or_number;
      delete fallbackPayload.payment_date;
      delete fallbackPayload.amount_paid;

      const retryRes = await fetch(url, {
        method: 'POST',
        headers: {
          ...getHeaders(),
          'Prefer': 'resolution=merge-duplicates,return=representation'
        },
        body: JSON.stringify(fallbackPayload)
      });
      if (retryRes.ok) {
        return await retryRes.json();
      }
      const retryErr = await retryRes.text();
      console.error(`[Supabase RETRY ERROR] Failed to save to ${tableName}:`, retryErr);
    }
  } catch (err) {
    console.error(`[Supabase NETWORK ERROR] Posting to ${tableName}:`, err);
  }
  return null;
}

/** 1. Fetch franchise records for active role/category */
export async function fetchFranchiseRecordsFromSupabase(category: VehicleCategory = 'Tricycle'): Promise<FranchiseRecord[]> {
  // existing function unchanged

  const { records } = getTableNames(category);
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${records}?select=*&order=created_at.desc`, {
      method: 'GET',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
      }
    });

    if (!response.ok) {
      console.warn(`[Supabase] Table ${records} fetch returned status ${response.status}`);
      return [];
    }
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    return data.map(mapDBToFranchiseRecord);
  } catch (error) {
    console.error(`Supabase Fetch Franchise Records (${records}) Error:`, error);
    return [];
  }
}

/**
 * Upload a driver photo (File, Blob, or Base64 data URL) directly to Supabase Storage
 * bucket `driver_photos` and return its permanent public HTTPS URL.
 */
export async function uploadDriverPhotoToSupabaseStorage(
  photoInput: string | File | Blob,
  plateNumber: string
): Promise<string> {
  if (!photoInput) return '';

  // Already a public HTTP/HTTPS URL -> keep as-is
  if (typeof photoInput === 'string' && /^https?:\/\//i.test(photoInput.trim())) {
    return photoInput.trim();
  }

  try {
    let blob: Blob;
    let contentType = 'image/jpeg';
    let ext = 'jpg';

    if (typeof photoInput === 'string') {
      const trimmed = photoInput.trim();
      const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        return trimmed;
      }
      contentType = match[1].toLowerCase();
      if (contentType.includes('png')) ext = 'png';
      else if (contentType.includes('webp')) ext = 'webp';
      else ext = 'jpg';

      const binaryStr = atob(match[2]);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      blob = new Blob([bytes], { type: contentType });
    } else {
      blob = photoInput;
      contentType = photoInput.type || 'image/jpeg';
      if (contentType.includes('png')) ext = 'png';
      else if (contentType.includes('webp')) ext = 'webp';
      else ext = 'jpg';
    }

    const safePlate = (plateNumber || 'unit')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toLowerCase();
    const fileName = `driver_${safePlate}.${ext}`;
    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/driver_photos/${encodeURIComponent(fileName)}`;

    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': contentType,
        'x-upsert': 'true'
      },
      body: blob
    });

    if (res.ok) {
      return `${SUPABASE_URL}/storage/v1/object/public/driver_photos/${encodeURIComponent(fileName)}?t=${Date.now()}`;
    }

    const errText = await res.text().catch(() => '');
    console.warn(`[Supabase Storage] Upload to driver_photos failed (${res.status}):`, errText);
  } catch (err) {
    console.warn('[Supabase Storage] Driver photo upload error:', err);
  }

  return typeof photoInput === 'string' ? photoInput : '';
}

/** 2. Save master franchise record (Used for Register Franchise) */
export async function saveFranchiseRecordInSupabase(record: FranchiseRecord, category?: VehicleCategory) {
  const cat = category || record.vehicleCategory || (record.cityPlateNumber?.startsWith('P-') ? 'Pedicab' : 'Tricycle');
  const { records, qrCodes } = getTableNames(cat);
  const plate = record.cityPlateNumber || record.mtopNumber;

  // Upload driver photo to Supabase Storage bucket `driver_photos` first so we store a fast public URL
  let resolvedPhotoUrl = record.driverPhoto || '';
  if (resolvedPhotoUrl && plate && resolvedPhotoUrl.startsWith('data:image/')) {
    resolvedPhotoUrl = await uploadDriverPhotoToSupabaseStorage(resolvedPhotoUrl, plate);
  }

  const recordToSave: FranchiseRecord = {
    ...record,
    driverPhoto: resolvedPhotoUrl || undefined
  };

  const payload = mapFranchiseRecordToDB(recordToSave);
  const res = await postToTable(records, payload, 'city_plate_number');

  // Also sync to dedicated driver_photos table if present
  if (resolvedPhotoUrl && plate) {
    try {
      // First delete any previous photo for this plate to avoid constraints/duplicates
      await fetch(`${SUPABASE_URL}/rest/v1/driver_photos?city_plate_number=eq.${encodeURIComponent(plate)}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      await fetch(`${SUPABASE_URL}/rest/v1/driver_photos`, {
        method: 'POST',
        headers: {
          ...getHeaders(),
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({
          city_plate_number: plate,
          mtop_number: plate,
          driver_name: record.driverName,
          vehicle_category: cat,
          driver_photo: resolvedPhotoUrl,
          updated_at: new Date().toISOString()
        })
      });
    } catch (err) {
      console.warn('Dedicated driver_photos sync notice:', err);
    }

    // Also update driver_photo in system_qr_codes table
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/${qrCodes}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({
          driver_photo: resolvedPhotoUrl,
          driver_name: record.driverName
        })
      });
    } catch { }
  }

  // Attach resolved public URL on returned row(s) so callers can update local state & QR payload
  if (Array.isArray(res) && res.length > 0 && resolvedPhotoUrl) {
    res[0].driver_photo = resolvedPhotoUrl;
  }

  return res;
}

/** Alias for registration to save master franchise record */
export async function saveFranchiseRegistrationInSupabase(record: FranchiseRecord, category?: VehicleCategory) {
  return saveFranchiseRecordInSupabase(record, category);
}

/** 3. Save and lock a permanent QR code in system_qr_codes_${role}_admin table */
export async function savePermanentQRCodeInSupabase(data: {
  franchise_id?: string;
  mtop_number: string;
  city_plate_number?: string;
  driver_name: string;
  driver_license_no: string;
  driver_photo?: string;
  qr_payload: string;
  qr_code_image_url?: string;
}, category: VehicleCategory = 'Tricycle') {
  const { qrCodes } = getTableNames(category);
  const plate = data.city_plate_number || data.mtop_number;

  const isValidUuid = data.franchise_id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.franchise_id);
  const qrImageUrl = data.qr_code_image_url || `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(data.qr_payload)}`;

  const updateFields: any = {
    driver_name: data.driver_name,
    driver_license_no: data.driver_license_no || 'Verified',
    qr_payload: data.qr_payload,
    qr_code_image_url: qrImageUrl,
    is_locked: true,
    generated_at: new Date().toISOString()
  };
  if (data.driver_photo) {
    updateFields.driver_photo = data.driver_photo;
  }
  if (isValidUuid) {
    updateFields.franchise_id = data.franchise_id;
  }

  // 1. Try updating existing QR code record by city_plate_number first
  try {
    const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/${qrCodes}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(updateFields)
    });
    if (patchRes.ok) {
      const pText = await patchRes.text();
      const pData = pText ? JSON.parse(pText) : [];
      if (Array.isArray(pData) && pData.length > 0) return pData;
    }
  } catch (err) {
    console.warn('Patch existing QR code error, proceeding to post:', err);
  }

  // 1b. Fallback try updating by mtop_number
  try {
    const patchMtopRes = await fetch(`${SUPABASE_URL}/rest/v1/${qrCodes}?mtop_number=eq.${encodeURIComponent(data.mtop_number)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(updateFields)
    });
    if (patchMtopRes.ok) {
      const pText = await patchMtopRes.text();
      const pData = pText ? JSON.parse(pText) : [];
      if (Array.isArray(pData) && pData.length > 0) return pData;
    }
  } catch (err) {
    console.warn('Patch existing QR code by mtop error:', err);
  }

  // 2. Insert new QR code if not previously registered
  const payload: any = {
    city_plate_number: plate,
    mtop_number: plate,
    driver_name: data.driver_name,
    driver_license_no: data.driver_license_no || 'Verified',
    qr_payload: data.qr_payload,
    qr_code_image_url: qrImageUrl,
    is_locked: true
  };
  if (data.driver_photo) {
    payload.driver_photo = data.driver_photo;
  }

  if (isValidUuid) {
    payload.franchise_id = data.franchise_id;
  }

  return postToTable(qrCodes, payload, 'qr_payload');
}

/** 4. Update franchise QR status in franchise_records_${role}_admin */
export async function updateFranchiseQrInSupabase(mtopNumber: string, qrDate: string, category: VehicleCategory = 'Tricycle', id?: string) {
  const { records } = getTableNames(category);
  const patchBody = JSON.stringify({
    has_permanent_qr: true,
    qr_generated_date: qrDate
  });

  try {
    // 1. If valid UUID is available, update directly by primary key `id`
    if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      const idRes = await fetch(`${SUPABASE_URL}/rest/v1/${records}?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: patchBody
      });
      if (idRes.ok) {
        const idData = await idRes.json();
        if (Array.isArray(idData) && idData.length > 0) return idData;
      }
    }

    // 2. Try updating by city_plate_number
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${records}?city_plate_number=eq.${encodeURIComponent(mtopNumber)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: patchBody
    });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }

    // 3. Fallback try updating by mtop_number
    const fallbackRes = await fetch(`${SUPABASE_URL}/rest/v1/${records}?mtop_number=eq.${encodeURIComponent(mtopNumber)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: patchBody
    });
    if (fallbackRes.ok) {
      const fData = await fallbackRes.json();
      if (Array.isArray(fData) && fData.length > 0) return fData;
    }

    // 4. Fallback try updating by plate_number
    const plateRes = await fetch(`${SUPABASE_URL}/rest/v1/${records}?plate_number=eq.${encodeURIComponent(mtopNumber)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: patchBody
    });
    if (plateRes.ok) {
      const pData = await plateRes.json();
      if (Array.isArray(pData) && pData.length > 0) return pData;
    }
  } catch (error) {
    console.error('Supabase Update Franchise QR Error:', error);
  }
  return null;
}

/** 5. Save a renewal in franchise_renewals_${role}_admin and update master record expiry & application_no */
export async function saveFranchiseRenewalInSupabase(data: {
  mtop_number: string;
  city_plate_number?: string;
  application_no?: string;
  operator_name: string;
  driver_name: string;
  previous_expiry: string;
  new_expiry: string;
  amount_paid?: number;
  or_number?: string;
}, category: VehicleCategory = 'Tricycle') {
  const { renewals, records } = getTableNames(category);
  const plate = data.city_plate_number || data.mtop_number;

  // 1. Insert into role renewals table
  const renewalPayload = {
    mtop_number: plate,
    city_plate_number: plate,
    operator_name: data.operator_name,
    driver_name: data.driver_name,
    previous_expiry: data.previous_expiry,
    new_expiry: data.new_expiry,
    amount_paid: data.amount_paid || (category === 'Pedicab' ? 250.00 : 450.00),
    or_number: data.or_number || data.application_no || `OR-2026-${Math.floor(10000 + Math.random() * 90000)}`
  };
  await postToTable(renewals, renewalPayload);

  const resolvedStatus = resolveFranchiseStatus('Active', data.new_expiry);

  // 2. Update expiration date, application_no & status in master records table
  try {
    const updateBody: Record<string, any> = {
      expiration_date: data.new_expiry,
      status: resolvedStatus,
      updated_at: new Date().toISOString()
    };
    if (data.application_no) {
      updateBody.application_no = data.application_no;
    }

    const orMatch = `or=(city_plate_number.eq.${encodeURIComponent(plate)},mtop_number.eq.${encodeURIComponent(plate)})`;
    await fetch(`${SUPABASE_URL}/rest/v1/${records}?${orMatch}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(updateBody)
    });
  } catch (e) {
    console.warn('Error patching renewal expiry in records:', e);
  }

  // 3. Update the permanent QR code payload & image in system_qr_codes to reflect updated status & new expiry
  try {
    const { qrCodes } = getTableNames(category);
    const renewedQrPayload = buildPermanentQrPayload({
      applicationNo: data.application_no,
      cityPlateNumber: plate,
      mtopNumber: plate,
      plateNumber: `${plate}-${category === 'Pedicab' ? 'PED' : 'TR'}`,
      vehicleCategory: category,
      operatorName: data.operator_name,
      driverName: data.driver_name,
      expirationDate: data.new_expiry,
      status: resolvedStatus,
      qrCodeData: '',
      violationsCount: 0,
      hasPermanentQr: true
    } as any);

    const renewedQrImage = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(renewedQrPayload)}`;

    await fetch(`${SUPABASE_URL}/rest/v1/${qrCodes}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify({
        qr_payload: renewedQrPayload,
        qr_code_image_url: renewedQrImage,
        generated_at: new Date().toISOString()
      })
    });
  } catch (e) {
    console.warn('Error patching renewal in system_qr_codes:', e);
  }
}

/** 5.1 Auto-sync expired driver records and update QR codes to Status: Expired */
export async function syncExpiredFranchiseRecordsInSupabase(recordsList?: FranchiseRecord[], category: VehicleCategory = 'Tricycle') {
  const { records, qrCodes } = getTableNames(category);
  const targets = (recordsList && recordsList.length > 0)
    ? recordsList.filter(r => r.vehicleCategory === category && isRecordExpired(r.expirationDate))
    : [];

  if (targets.length === 0) return;

  for (const f of targets) {
    const plate = f.cityPlateNumber || f.mtopNumber;
    const expiredPayload = buildPermanentQrPayload({ ...f, status: 'Expired' });
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(expiredPayload)}`;

    // 1. Update QR code table (which mobile phone scanner reads and displays)
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/${qrCodes}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({
          qr_payload: expiredPayload,
          qr_code_image_url: qrImageUrl,
          generated_at: new Date().toISOString()
        })
      });
    } catch (e) {
      console.warn(`[Supabase] Could not update expired QR payload for ${plate}:`, e);
    }

    // 2. Update master franchise record status to Expired
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/${records}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({
          status: 'Expired',
          updated_at: new Date().toISOString()
        })
      });
    } catch (e) {
      console.warn(`[Supabase] Could not update expired status for ${plate}:`, e);
    }
  }
}

/** 6. Save a violation in violations_${role}_admin & increment master record count */
export async function saveViolationInSupabase(violation: ViolationRecord, category: VehicleCategory = 'Tricycle') {
  const { violations, records } = getTableNames(category);
  const plate = violation.cityPlateNumber || violation.mtopNumber;
  const payload = {
    franchise_id: violation.franchiseId,
    city_plate_number: plate,
    mtop_number: plate,
    plate_number: violation.plateNumber,
    operator_name: violation.operatorName,
    driver_name: violation.driverName,
    violation_type: violation.violationType,
    issue_type: violation.violationType,
    location: violation.location,
    fine_amount: violation.fineAmount,
    enforcer_name: violation.enforcerName,
    reported_by: violation.reportedBy || 'Citizen Reporter',
    remarks: violation.remarks,
    description: violation.remarks,
    status: violation.status,
    date: violation.dateSubmitted,
    incident_date: violation.dateSubmitted,
    date_submitted: violation.dateSubmitted,
    evidence_image: violation.evidenceImage,
    evidence_filename: violation.evidenceFilename,
  };
  const res = await postToTable(violations, payload);

  // Also increment violation count on master record if present
  try {
    const fetchRes = await fetch(`${SUPABASE_URL}/rest/v1/${records}?city_plate_number=eq.${encodeURIComponent(plate)}&select=violations_count`, {
      headers: getHeaders()
    });
    if (fetchRes.ok) {
      const rows = await fetchRes.json();
      if (rows && rows[0]) {
        const currentCount = rows[0].violations_count || 0;
        await fetch(`${SUPABASE_URL}/rest/v1/${records}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({ violations_count: currentCount + 1 })
        });
      }
    }
  } catch (e) {
    console.warn('Could not increment violation count on record:', e);
  }

  return res;
}

/** 7. Fetch violations across active violation tables */
export async function fetchViolationsFromSupabase(category?: VehicleCategory): Promise<ViolationRecord[]> {
  const targetTables = category === 'Pedicab'
    ? ['violations_pedicab_admin', 'enforcer_violations', 'violations']
    : category === 'Tricycle'
      ? ['violations_tricycle_admin', 'enforcer_violations', 'violations']
      : ['violations_tricycle_admin', 'violations_pedicab_admin', 'enforcer_violations', 'violations'];
  const allViolations: ViolationRecord[] = [];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();

  for (const table of targetTables) {
    try {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&order=created_at.desc`, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data)) {
          data.forEach((v: any) => {
            const tblCategory = table.includes('tri')
              ? 'Tricycle'
              : table.includes('ped')
                ? 'Pedicab'
                : (v.vehicle_category || (v.city_plate_number && v.city_plate_number.startsWith('P-') ? 'Pedicab' : 'Tricycle'));

            // Filter shared tables when a specific category is requested
            if (category && tblCategory !== category) return;

            const plate = v.city_plate_number || v.mtop_number || '';
            const vType = v.violation_type || v.issue_type || 'Reported Infraction';
            const vDate = v.incident_date || v.date_submitted || (v.created_at ? v.created_at.split('T')[0] : new Date().toISOString().split('T')[0]);
            const dedupeKey = `${plate.toLowerCase()}|${vType.toLowerCase()}|${vDate}`;

            if (v.id && !seenIds.has(v.id) && !seenKeys.has(dedupeKey)) {
              seenIds.add(v.id);
              seenKeys.add(dedupeKey);

              let rawImg = v.evidence_image || v.evidenceImage || v.evidence_url || v.photo_url || v.image_url || v.proof_image || v.attachment_url || v.photo || v.image || undefined;
              if (rawImg && typeof rawImg === 'string' && !rawImg.startsWith('http://') && !rawImg.startsWith('https://') && !rawImg.startsWith('data:') && !rawImg.startsWith('blob:')) {
                if (rawImg.startsWith('/storage/')) {
                  rawImg = `${SUPABASE_URL}${rawImg}`;
                } else {
                  rawImg = `${SUPABASE_URL}/storage/v1/object/public/complaint_evidence/${rawImg}`;
                }
              }

              const evidenceFile = v.evidence_filename || v.evidenceFilename || v.attachment_name || undefined;

              const rawViolStatus = (v.status || 'Pending').toString().trim();
              const normalizedViolStatus: ViolationStatus =
                /settle/i.test(rawViolStatus) ? 'Settled' :
                  /dismiss/i.test(rawViolStatus) ? 'Dismissed' :
                    /investigat/i.test(rawViolStatus) ? 'Under Investigation' :
                      'Pending';

              allViolations.push({
                id: v.id,
                franchiseId: v.franchise_id || '',
                cityPlateNumber: v.city_plate_number || v.mtop_number || '',
                mtopNumber: v.city_plate_number || v.mtop_number || '',
                plateNumber: v.plate_number || (v.city_plate_number ? `${v.city_plate_number}-${tblCategory === 'Pedicab' ? 'PED' : 'TR'}` : ''),
                operatorName: v.operator_name || 'Registered Operator',
                driverName: v.driver_name || 'Designated Driver',
                violationType: v.violation_type || v.issue_type || 'Reported Infraction',
                location: v.location || 'Tabaco City',
                fineAmount: Number(v.fine_amount) || (tblCategory === 'Pedicab' ? 300 : 500),
                enforcerName: v.enforcer_name || v.reported_by || 'Citizen Report / TRD Review',
                reportedBy: v.reported_by || v.enforcer_name || v.complainant_name || 'Traffic Enforcer',
                dateSubmitted: v.incident_date || v.date_submitted || (v.created_at ? v.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
                remarks: v.remarks || v.description || '',
                status: normalizedViolStatus,
                evidenceImage: rawImg,
                evidenceFilename: evidenceFile,
                vehicleCategory: tblCategory as VehicleCategory
              });
            }
          });
        }
      }
    } catch (e) {
      console.warn(`Error fetching ${table}:`, e);
    }
  }

  return allViolations;
}

/** Resilient PATCH with column fallback */
export async function patchWithFallback(table: string, idQuery: string, payload: Record<string, any>) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${idQuery}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      const text = await res.text();
      return text ? JSON.parse(text) : [{ success: true, ...payload }];
    }

    console.warn(`[Supabase PATCH Failed] Table ${table} (${idQuery}): status ${res.status}`);

    // If 400, 401, or 403 (e.g. column missing or database trigger RLS failure on mobile_notifications):
    // Fallback 1: Try admin_decision if present (bypasses notification trigger on passenger_complaints)
    if ((res.status === 400 || res.status === 401 || res.status === 403) && payload.admin_decision) {
      try {
        const decisionRes = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${idQuery}`, {
          method: 'PATCH',
          headers: getHeaders(),
          body: JSON.stringify({
            admin_decision: payload.admin_decision,
            updated_at: payload.updated_at || new Date().toISOString()
          })
        });
        if (decisionRes.ok) {
          const dText = await decisionRes.text();
          return dText ? JSON.parse(dText) : [{ success: true, admin_decision: payload.admin_decision }];
        }
      } catch (decErr) {
        console.warn('Fallback admin_decision patch error:', decErr);
      }
    }

    // Fallback 2: Retry with core minimal fields
    if (res.status === 400 && payload.status) {
      const minimalPayload: any = { status: payload.status };
      if (payload.remarks) minimalPayload.remarks = payload.remarks;
      if (payload.updated_at) minimalPayload.updated_at = payload.updated_at;

      const retryRes = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${idQuery}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(minimalPayload)
      });
      if (retryRes.ok) {
        const rText = await retryRes.text();
        return rText ? JSON.parse(rText) : [{ success: true, ...minimalPayload }];
      }

      // Final fallback with only status
      const statusOnlyRes = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${idQuery}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ status: payload.status })
      });
      if (statusOnlyRes.ok) {
        const sText = await statusOnlyRes.text();
        return sText ? JSON.parse(sText) : [{ success: true, status: payload.status }];
      }
    }
  } catch (err) {
    console.error(`[Supabase Network Error] PATCH on ${table}:`, err);
  }
  return null;
}

/** Helper to broadcast mobile notification in Supabase */
export async function sendMobileNotificationInSupabase(data: {
  recipient_type: 'passenger' | 'enforcer' | 'all';
  recipient_username?: string;
  title: string;
  message: string;
  record_type: 'violation' | 'complaint' | 'review' | 'general';
  record_id?: string;
  plate_number?: string;
  status: string;
}) {
  const payload = {
    recipient_type: data.recipient_type,
    recipient_username: data.recipient_username || 'all',
    title: data.title,
    message: data.message,
    record_type: data.record_type,
    record_id: data.record_id,
    plate_number: data.plate_number,
    status: data.status,
    is_read: false,
    created_at: new Date().toISOString()
  };

  try {
    await postToTable('mobile_notifications', payload);
  } catch (e) {
    console.warn('Could not post to mobile_notifications:', e);
  }
}

/** Update violation status in Supabase and sync with mobile */
export async function updateViolationStatusInSupabase(
  violationId: string,
  status: ViolationStatus,
  category: VehicleCategory = 'Tricycle',
  details?: { enforcerName?: string; reportedBy?: string; plateNumber?: string; violationType?: string; remarks?: string }
) {
  const targetTables = category === 'Pedicab'
    ? ['violations_pedicab_admin', 'violations_tricycle_admin', 'enforcer_violations', 'violations']
    : ['violations_tricycle_admin', 'violations_pedicab_admin', 'enforcer_violations', 'violations'];

  const updatePayload: any = {
    status,
    updated_at: new Date().toISOString()
  };
  if (details?.remarks) {
    updatePayload.remarks = details.remarks;
  }
  if (status === 'Settled') {
    updatePayload.settled_date = new Date().toISOString().split('T')[0];
  }

  let res: any = null;
  let patched = false;

  for (const tbl of targetTables) {
    try {
      const r = await patchWithFallback(tbl, `id=eq.${encodeURIComponent(violationId)}`, updatePayload);
      if (r && (!Array.isArray(r) || r.length > 0)) {
        res = r;
        patched = true;
        break;
      }
    } catch (e) {
      console.warn(`Could not update violation in ${tbl}:`, e);
    }
  }

  // Fallback to match by plate number on open citations if ID did not match
  if (!patched && details?.plateNumber) {
    for (const tbl of targetTables) {
      try {
        const r = await patchWithFallback(tbl, `city_plate_number=eq.${encodeURIComponent(details.plateNumber)}&status=in.(Pending,"Under Investigation")`, updatePayload);
        if (r && (!Array.isArray(r) || r.length > 0)) {
          res = r;
          patched = true;
          break;
        }
      } catch { }
    }
  }

  try {
    // Send real-time notification to Enforcer and Reporter Mobile System
    const title = status === 'Under Investigation'
      ? 'Citation Under Investigation'
      : status === 'Dismissed'
        ? 'Citation Dismissed'
        : `Citation Decision: ${status}`;
    const msg = details?.remarks
      ? `TRD [${status}] — Plate ${details?.plateNumber || ''}: ${details.remarks}`
      : status === 'Under Investigation'
        ? `Violation citation (${details?.violationType || 'Infraction'}) for plate ${details?.plateNumber || ''} is now Under Investigation by TRD Administration.`
        : status === 'Dismissed'
          ? `Violation citation (${details?.violationType || 'Infraction'}) for plate ${details?.plateNumber || ''} was Dismissed following TRD investigation.`
          : `Violation citation (${details?.violationType || 'Infraction'}) for plate ${details?.plateNumber || ''} has been marked as [${status}].`;

    await sendMobileNotificationInSupabase({
      recipient_type: 'enforcer',
      recipient_username: details?.enforcerName || details?.reportedBy,
      title,
      message: msg,
      record_type: 'violation',
      record_id: violationId,
      plate_number: details?.plateNumber,
      status
    });

    if (details?.reportedBy) {
      await sendMobileNotificationInSupabase({
        recipient_type: 'passenger',
        recipient_username: details.reportedBy,
        title: `Report Status: ${status}`,
        message: `Your violation report for plate ${details?.plateNumber || ''} is now marked as [${status}].`,
        record_type: 'violation',
        record_id: violationId,
        plate_number: details?.plateNumber,
        status
      });
    }
  } catch (e) {
    console.warn('Mobile notification notice:', e);
  }

  return res;
}

/** Delete violation in Supabase */
export async function deleteViolationInSupabase(
  violationId: string,
  category: VehicleCategory = 'Tricycle',
  evidenceImageUrl?: string
) {
  const { violations } = getTableNames(category);
  const targetTables = [violations, 'violations_tricycle_admin', 'violations_pedicab_admin', 'enforcer_violations', 'violations'];
  try {
    // Purge from storage if uploaded to bucket
    if (evidenceImageUrl && evidenceImageUrl.includes('/storage/v1/object/public/complaint_evidence/')) {
      const storagePath = evidenceImageUrl.split('/storage/v1/object/public/complaint_evidence/')[1];
      if (storagePath) {
        try {
          await fetch(`${SUPABASE_URL}/storage/v1/object/complaint_evidence/${storagePath}`, {
            method: 'DELETE',
            headers: getHeaders()
          });
        } catch { }
      }
    }

    let deleted = false;
    for (const tbl of targetTables) {
      try {
        const res = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?id=eq.${encodeURIComponent(violationId)}`, {
          method: 'DELETE',
          headers: getHeaders()
        });
        if (res.ok) {
          deleted = true;
        }
      } catch { }
    }
    return deleted;
  } catch (e) {
    console.warn('Could not delete violation in Supabase:', e);
    return false;
  }
}

/** Delete franchise master record and associated QR code in Supabase */
export async function deleteFranchiseRecordInSupabase(
  id: string,
  plateNumber: string,
  category: VehicleCategory = 'Tricycle'
) {
  const { records, qrCodes } = getTableNames(category);
  const plate = plateNumber.trim();
  const isValidUuid = id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

  try {
    // 1. Delete associated QR code
    if (isValidUuid) {
      await fetch(`${SUPABASE_URL}/rest/v1/${qrCodes}?franchise_id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getHeaders()
      }).catch(() => { });
    }
    if (plate) {
      await fetch(`${SUPABASE_URL}/rest/v1/${qrCodes}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
        method: 'DELETE',
        headers: getHeaders()
      }).catch(() => { });
    }

    // 1b. Delete associated driver photo rows so deleted units leave no orphan photos
    if (plate) {
      await fetch(`${SUPABASE_URL}/rest/v1/driver_photos?or=(city_plate_number.eq.${encodeURIComponent(plate)},mtop_number.eq.${encodeURIComponent(plate)})`, {
        method: 'DELETE',
        headers: getHeaders()
      }).catch(() => { });
    }

    // 2. Delete master franchise record
    if (isValidUuid) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${records}?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      if (res.ok) return true;
    }

    if (plate) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${records}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      return res.ok;
    }
  } catch (e) {
    console.warn(`Could not delete franchise record ${id} / ${plateNumber} in Supabase:`, e);
  }
  return false;
}

/** 8. Update operator & driver info directly on the master franchise record and synced QR code */
export async function saveDriverRegistryUpdateInSupabase(data: {
  id?: string;
  mtop_number: string;
  city_plate_number?: string;
  original_mtop_number?: string;
  original_city_plate_number?: string;
  original_category?: VehicleCategory;

  owner_last_name?: string;
  owner_first_name?: string;
  owner_middle_name?: string;
  owner_name?: string;
  owner_contact?: string;
  owner_address?: string;
  residential_address?: string;
  operator_last_name?: string;
  operator_first_name?: string;
  operator_middle_name?: string;
  operator_name?: string;
  operator_contact?: string;
  operator_address?: string;
  contact_number?: string;
  age?: string;
  beneficiary_name?: string;
  beneficiary_address?: string;

  driver_last_name?: string;
  driver_first_name?: string;
  driver_middle_name?: string;
  driver_name: string;
  driver_contact?: string;
  driver_address?: string;
  driver_photo?: string | null;
  license_no?: string;
  license_expiry?: string;

  application_no?: string;
  vehicle_category?: VehicleCategory;
  make_model?: string;
  model_make?: string;
  color?: string;
  engine_number?: string;
  chassis_number?: string;
  tourist_guide?: string;
  status?: FranchiseStatus | string;
  availability?: string;
  route_parada?: string;
  expiration_date?: string;

  receipt_number?: string;
  or_number?: string;
  payment_date?: string;
  amount_paid?: string | number;

  fare_matrix?: FareMatrixItem[];
  standard_fare?: string;
  qr_payload?: string;
  email?: string;
  gmail?: string;
}, category: VehicleCategory = 'Tricycle') {
  const cat = data.vehicle_category || category;
  const origCat = data.original_category || cat;
  const { records: targetTable, qrCodes: targetQrTable } = getTableNames(cat);
  const { records: origTable } = getTableNames(origCat);

  const plate = data.city_plate_number || data.mtop_number;
  const originalPlate = data.original_city_plate_number || data.original_mtop_number || data.mtop_number;

  const updateBody: Record<string, any> = {
    driver_name: data.driver_name,
    updated_at: new Date().toISOString()
  };

  // Driver details
  if (data.driver_first_name !== undefined) updateBody.driver_first_name = data.driver_first_name;
  if (data.driver_middle_name !== undefined) updateBody.driver_middle_name = data.driver_middle_name;
  if (data.driver_last_name !== undefined) updateBody.driver_last_name = data.driver_last_name;
  if (data.driver_address !== undefined) updateBody.driver_address = data.driver_address;
  if (data.driver_contact !== undefined) updateBody.driver_contact = data.driver_contact;
  if (data.license_no !== undefined) updateBody.driver_license_no = data.license_no;
  if (data.license_expiry !== undefined) updateBody.license_expiry = cleanDateForDB(data.license_expiry);

  // Operator / Owner details
  const resolvedOpName = data.operator_name || data.owner_name;
  if (resolvedOpName !== undefined) {
    updateBody.operator_name = resolvedOpName;
    updateBody.owner_name = resolvedOpName;
  }
  const resolvedOpLast = data.operator_last_name || data.owner_last_name;
  if (resolvedOpLast !== undefined) {
    updateBody.operator_last_name = resolvedOpLast;
    updateBody.owner_last_name = resolvedOpLast;
  }
  const resolvedOpFirst = data.operator_first_name || data.owner_first_name;
  if (resolvedOpFirst !== undefined) {
    updateBody.operator_first_name = resolvedOpFirst;
    updateBody.owner_first_name = resolvedOpFirst;
  }
  const resolvedOpMid = data.operator_middle_name || data.owner_middle_name;
  if (resolvedOpMid !== undefined) {
    updateBody.operator_middle_name = resolvedOpMid;
    updateBody.owner_middle_name = resolvedOpMid;
  }
  const resolvedContact = data.operator_contact ?? data.owner_contact ?? data.contact_number;
  if (resolvedContact !== undefined) {
    updateBody.operator_contact = resolvedContact;
    updateBody.owner_contact = resolvedContact;
  }
  const resolvedAddress = data.operator_address ?? data.residential_address ?? data.owner_address;
  if (resolvedAddress !== undefined) {
    updateBody.operator_address = resolvedAddress;
    updateBody.residential_address = resolvedAddress;
    updateBody.owner_address = resolvedAddress;
  }

  if (data.age !== undefined) updateBody.age = data.age;
  if (data.beneficiary_name !== undefined) updateBody.beneficiary_name = data.beneficiary_name;
  if (data.beneficiary_address !== undefined) updateBody.beneficiary_address = data.beneficiary_address;

  // Vehicle & Unit fields (always make_model in DB schema)
  if (data.application_no !== undefined) updateBody.application_no = data.application_no;
  if (data.make_model !== undefined || data.model_make !== undefined) {
    updateBody.make_model = data.make_model ?? data.model_make;
  }
  if (data.color !== undefined) updateBody.color = data.color;
  if (data.engine_number !== undefined) updateBody.engine_number = data.engine_number;
  if (data.chassis_number !== undefined) updateBody.chassis_number = data.chassis_number;
  if (data.route_parada !== undefined) updateBody.route_parada = data.route_parada;
  if (data.tourist_guide !== undefined) updateBody.tourist_guide = data.tourist_guide;
  if (data.expiration_date !== undefined) updateBody.expiration_date = cleanDateForDB(data.expiration_date);

  // Status & Availability (respect DB CHECK constraint: 'Active', 'Pending Renewal', 'Deactivated', 'Under Review')
  const isSuspended = data.status === 'Suspended' || /suspend/i.test(data.status || '') || /suspend/i.test(data.availability || '');
  const isExpiredStatus = data.status === 'Expired';
  if (isSuspended) {
    updateBody.availability = 'Suspended';
    updateBody.status = 'Under Review';
  } else if (isExpiredStatus) {
    updateBody.availability = 'Expired (Permit Needs Renewal)';
    updateBody.status = 'Pending Renewal';
  } else {
    if (data.status !== undefined) updateBody.status = data.status;
    if (data.availability !== undefined) {
      updateBody.availability = data.availability;
    } else if (data.status === 'Active') {
      updateBody.availability = 'Available / On-Duty';
    } else if (data.status === 'Deactivated') {
      updateBody.availability = 'Deactivated';
    }
  }

  // Official Receipt & Payment
  const rcpt = data.receipt_number || data.or_number;
  if (rcpt !== undefined) {
    updateBody.receipt_number = rcpt;
    updateBody.or_number = rcpt;
  }
  if (data.payment_date !== undefined) updateBody.payment_date = cleanDateForDB(data.payment_date);
  if (data.amount_paid !== undefined && data.amount_paid !== null && data.amount_paid !== '') {
    updateBody.amount_paid = Number(data.amount_paid);
  }

  if (data.email !== undefined || data.gmail !== undefined) {
    const cleanEmail = (data.email || data.gmail || '').trim().toLowerCase();
    updateBody.email = cleanEmail;
  }

  // Plate numbers
  if (data.city_plate_number) {
    updateBody.city_plate_number = data.city_plate_number;
    updateBody.mtop_number = data.city_plate_number;
    updateBody.plate_number = cat === 'Pedicab' ? `${data.city_plate_number}-PED` : `${data.city_plate_number}-TR`;
  }
  if (data.vehicle_category) {
    updateBody.vehicle_category = data.vehicle_category;
  }

  // Handle Driver Photo upload / clear
  let resolvedDriverPhoto = data.driver_photo;
  if (resolvedDriverPhoto && resolvedDriverPhoto.startsWith('data:image/')) {
    resolvedDriverPhoto = await uploadDriverPhotoToSupabaseStorage(resolvedDriverPhoto, plate);
  }
  if (resolvedDriverPhoto !== undefined) {
    updateBody.driver_photo = resolvedDriverPhoto || null;
  }

  // Fare matrix adjustment
  if (data.fare_matrix !== undefined || resolvedDriverPhoto !== undefined) {
    let matrixToSave = data.fare_matrix ? [...data.fare_matrix] : getDefaultFareMatrix(cat);
    matrixToSave = matrixToSave.filter(item => item && item.id !== '__driver_photo__' && (item as any).destination !== 'DRIVER_PHOTO');
    if (resolvedDriverPhoto) {
      matrixToSave.push({
        id: '__driver_photo__',
        destination: 'DRIVER_PHOTO',
        regularFare: '0.00',
        studentFare: '0.00',
        seniorPwdFare: '0.00',
        photo: resolvedDriverPhoto
      } as any);
    }
    updateBody.fare_matrix = matrixToSave;
  }

  try {
    let updatedRows: any[] = [];

    // 1. Target by ID if valid UUID exists
    const isValidUuid = data.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.id);
    if (isValidUuid) {
      const idRes = await fetch(`${SUPABASE_URL}/rest/v1/${origTable}?id=eq.${encodeURIComponent(data.id!)}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(updateBody)
      });
      if (idRes.ok) {
        try {
          updatedRows = await idRes.json();
        } catch { }
      }
    }

    // 2. If 0 rows updated by ID, target active category table by multi-column plate match
    if (!updatedRows || updatedRows.length === 0) {
      const searchTarget = originalPlate || plate;
      const orQuery = `or=(city_plate_number.eq.${encodeURIComponent(searchTarget)},mtop_number.eq.${encodeURIComponent(searchTarget)},city_plate_number.eq.${encodeURIComponent(plate)},mtop_number.eq.${encodeURIComponent(plate)})`;
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${origTable}?${orQuery}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(updateBody)
      });
      if (res.ok) {
        try {
          updatedRows = await res.json();
        } catch { }
      }
    }

    // 3. Fallback: case-insensitive pattern matching on active table
    if (!updatedRows || updatedRows.length === 0) {
      const searchTarget = originalPlate || plate;
      const fuzzyQuery = `or=(city_plate_number.ilike.%${encodeURIComponent(searchTarget)}%,mtop_number.ilike.%${encodeURIComponent(searchTarget)}%)`;
      const retryRes = await fetch(`${SUPABASE_URL}/rest/v1/${origTable}?${fuzzyQuery}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(updateBody)
      });
      if (retryRes.ok) {
        try {
          updatedRows = await retryRes.json();
        } catch { }
      }
    }

    // 4. Fallback: check target table if different from origTable
    if ((!updatedRows || updatedRows.length === 0) && origTable !== targetTable) {
      const altQuery = `or=(city_plate_number.eq.${encodeURIComponent(plate)},mtop_number.eq.${encodeURIComponent(plate)},city_plate_number.ilike.%${encodeURIComponent(plate)}%,mtop_number.ilike.%${encodeURIComponent(plate)}%)`;
      const altRes = await fetch(`${SUPABASE_URL}/rest/v1/${targetTable}?${altQuery}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(updateBody)
      });
      if (altRes.ok) {
        try {
          updatedRows = await altRes.json();
        } catch { }
      }
    }

    // 5. If vehicle category changed (e.g. Tricycle -> Pedicab), move row from origTable to targetTable
    if (origCat !== cat && updatedRows && updatedRows.length > 0) {
      const rowToMove = { ...updatedRows[0], vehicle_category: cat };
      await postToTable(targetTable, rowToMove, 'city_plate_number');
      if (isValidUuid) {
        await fetch(`${SUPABASE_URL}/rest/v1/${origTable}?id=eq.${encodeURIComponent(data.id!)}`, {
          method: 'DELETE',
          headers: getHeaders()
        });
      } else {
        await fetch(`${SUPABASE_URL}/rest/v1/${origTable}?city_plate_number=eq.${encodeURIComponent(originalPlate)}`, {
          method: 'DELETE',
          headers: getHeaders()
        });
      }
    }

    // 6. Also update QR code record if present
    if (data.qr_payload) {
      const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(data.qr_payload)}`;
      const qrPayloadBody: any = {
        driver_name: data.driver_name,
        qr_payload: data.qr_payload,
        qr_code_image_url: qrImageUrl,
        driver_photo: resolvedDriverPhoto || null,
        generated_at: new Date().toISOString()
      };
      const qrSearch = originalPlate || plate;
      const qrOrQuery = `or=(city_plate_number.eq.${encodeURIComponent(qrSearch)},mtop_number.eq.${encodeURIComponent(qrSearch)},city_plate_number.eq.${encodeURIComponent(plate)},mtop_number.eq.${encodeURIComponent(plate)})`;
      await fetch(`${SUPABASE_URL}/rest/v1/${targetQrTable}?${qrOrQuery}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(qrPayloadBody)
      });
    }

    // 7. Also sync to dedicated driver_photos table
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/driver_photos?city_plate_number=eq.${encodeURIComponent(originalPlate)}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      if (resolvedDriverPhoto) {
        await fetch(`${SUPABASE_URL}/rest/v1/driver_photos`, {
          method: 'POST',
          headers: {
            ...getHeaders(),
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify({
            city_plate_number: plate,
            mtop_number: data.city_plate_number || data.mtop_number || plate,
            driver_name: data.driver_name,
            vehicle_category: cat,
            driver_photo: resolvedDriverPhoto,
            updated_at: new Date().toISOString()
          })
        });
      }
    } catch { }

    return updatedRows;
  } catch (e) {
    console.error('[Supabase ERROR] saveDriverRegistryUpdateInSupabase:', e);
    return [];
  }
}

/** 9. Mark status Deactivated directly on the master franchise record */
export async function saveDeactivationInSupabase(data: {
  mtop_number: string;
  city_plate_number?: string;
  operator_name?: string;
  driver_name?: string;
  reason: string;
  deactivated_by?: string;
  effective_date?: string;
}, category: VehicleCategory = 'Tricycle') {
  const { records } = getTableNames(category);
  const plate = data.city_plate_number || data.mtop_number;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${records}?city_plate_number=eq.${encodeURIComponent(plate)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify({
        status: 'Deactivated',
      })
    });
    if (!res.ok) {
      await fetch(`${SUPABASE_URL}/rest/v1/${records}?mtop_number=eq.${encodeURIComponent(plate)}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({
          status: 'Deactivated',
        })
      });
    }
  } catch (e) {
    console.warn('Could not set status to Deactivated in master franchise records:', e);
  }
}

/** Update franchise permit / driver status directly in Supabase (e.g. Active, Suspended, Deactivated) */
export async function updateFranchiseStatusInSupabase(
  plateOrMtop: string,
  status: FranchiseStatus | string,
  category: VehicleCategory = 'Tricycle',
  _reason?: string
) {
  const { records, qrCodes } = getTableNames(category);
  const cleanPlate = (plateOrMtop || '').trim();
  if (!cleanPlate) return false;

  const isSuspended = status === 'Suspended' || /suspend/i.test(status);
  const newAvail = isSuspended ? 'Suspended' : (status === 'Active' ? 'Available / On-Duty' : status);

  // 1. Update master records in franchise_records tables
  const updatePayload: Record<string, any> = {
    availability: newAvail,
    updated_at: new Date().toISOString()
  };
  // Only update status directly if not 'Suspended', because Supabase DB constraint allows:
  // ('Active', 'Pending Renewal', 'Deactivated', 'Under Review')
  if (!isSuspended) {
    updatePayload.status = status;
  }

  const targetTables = [records, 'franchise_records_tricycle_admin', 'franchise_records_pedicab_admin'];
  let success = false;
  for (const tbl of targetTables) {
    try {
      const res1 = await patchWithFallback(tbl, `city_plate_number=eq.${encodeURIComponent(cleanPlate)}`, updatePayload);
      const res2 = await patchWithFallback(tbl, `mtop_number=eq.${encodeURIComponent(cleanPlate)}`, updatePayload);
      if (res1 || res2) success = true;
    } catch (err) {
      console.warn(`[Supabase Status Update] tbl ${tbl} notice:`, err);
    }
  }

  // 2. Synchronize permanent QR code payload & image in system_qr_codes tables
  const qrTables = [qrCodes, 'system_qr_codes_tricycle_admin', 'system_qr_codes_pedicab_admin'];
  for (const qrTbl of qrTables) {
    try {
      const fetchRes = await fetch(`${SUPABASE_URL}/rest/v1/${qrTbl}?city_plate_number=eq.${encodeURIComponent(cleanPlate)}&select=*`, {
        headers: getHeaders()
      });
      if (fetchRes.ok) {
        const qrRows = await fetchRes.json();
        if (Array.isArray(qrRows) && qrRows.length > 0) {
          for (const row of qrRows) {
            let currentPayload = row.qr_payload || '';
            let updatedPayload = currentPayload;

            if (currentPayload && currentPayload.startsWith('http')) {
              try {
                const parsedUrl = new URL(currentPayload);
                if (isSuspended) {
                  parsedUrl.searchParams.set('status', 'Suspended');
                  parsedUrl.searchParams.set('avail', 'Suspended');
                  parsedUrl.searchParams.set('sanction', 'Suspended');
                } else {
                  parsedUrl.searchParams.set('status', status);
                  parsedUrl.searchParams.set('avail', 'Available');
                  parsedUrl.searchParams.delete('sanction');
                }
                updatedPayload = parsedUrl.toString();
              } catch { }
            }

            const updatedQrImage = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(updatedPayload)}`;
            await fetch(`${SUPABASE_URL}/rest/v1/${qrTbl}?id=eq.${encodeURIComponent(row.id)}`, {
              method: 'PATCH',
              headers: getHeaders(),
              body: JSON.stringify({
                qr_payload: updatedPayload,
                qr_code_image_url: updatedQrImage,
                generated_at: new Date().toISOString()
              })
            });
            success = true;
          }
        }
      }
    } catch (e) {
      console.warn(`[Supabase QR Update on Status Change] ${qrTbl} notice:`, e);
    }
  }

  return success;
}

/** 10. Fetch passenger complaints submitted from mobile web */
export async function fetchPassengerComplaintsFromSupabase(): Promise<PassengerComplaint[]> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/passenger_complaints?select=*&order=created_at.desc`, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
      }
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map((c: any) => {
      const evidenceImg = c.evidence_image || c.evidence_url || c.attachment_url || undefined;
      const evidenceFile = c.evidence_filename || c.attachment_name || undefined;

      const descriptionMsg: ComplaintChatMessage = {
        id: `msg-desc-${c.id}`,
        sender: 'complainant',
        senderName: c.complainant_name || 'Anonymous Citizen',
        message: c.description || 'Passenger report submitted from mobile web',
        timestamp: c.created_at || new Date().toISOString(),
        image: evidenceImg,
        filename: evidenceFile,
      };
      // Resolve status across full lifecycle: 'Pending' | 'Under Investigation' | 'Resolved' | 'Dismissed'
      const rawStatus = (c.admin_decision || c.status || 'Pending').toString().trim();
      const lowerStatus = rawStatus.toLowerCase();
      const resolvedStatus: ComplaintStatus =
        lowerStatus.includes('dismiss') ? 'Dismissed' :
          (lowerStatus.includes('resolve') || lowerStatus.includes('escalat')) ? 'Resolved' :
            lowerStatus.includes('investigat') ? 'Under Investigation' :
              'Pending';

      const initialMessages: ComplaintChatMessage[] = [descriptionMsg];
      if (c.admin_response && typeof c.admin_response === 'string' && c.admin_response.trim()) {
        initialMessages.push({
          id: `msg-admin-resp-${c.id}`,
          sender: 'admin',
          senderName: 'TRD Administration',
          message: c.admin_response.trim(),
          timestamp: c.updated_at || c.created_at || new Date().toISOString(),
        });
      }

      return {
        id: c.id,
        complainantName: c.complainant_name || 'Anonymous Citizen',
        contactNumber: c.contact_number || '—',
        cityPlateNumber: c.city_plate_number || c.mtop_number || '—',
        mtopNumber: c.mtop_number || c.city_plate_number || '—',
        vehicleCategory: c.vehicle_category || (c.city_plate_number?.startsWith('P-') ? 'Pedicab' : 'Tricycle'),
        incidentDate: c.incident_date || (c.created_at ? c.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
        issueType: c.complaint_type || c.issue_type || 'Report Overcharging',
        description: c.description || 'Passenger report submitted from mobile web',
        evidenceImage: evidenceImg,
        evidenceFilename: evidenceFile,
        adminRemarks: c.admin_response || (c.admin_decision && c.admin_decision !== resolvedStatus ? c.admin_decision : undefined) || undefined,
        status: resolvedStatus as any,
        chatMessages: initialMessages,
      } as PassengerComplaint;
    });
  } catch (e) {
    console.error('Supabase Fetch Passenger Complaints Error:', e);
    return [];
  }
}

/** 11. Update status of passenger complaint in Supabase and notify the reporter */
export async function updatePassengerComplaintStatusInSupabase(
  id: string,
  status: ComplaintStatus,
  details?: { complainantName?: string; cityPlateNumber?: string; issueType?: string; adminRemarks?: string }
) {
  try {
    const dbStatus = status;
    // Use 'Under TRD Investigation' in admin_decision so mobile app 4-step tracker advances to Step 3
    const decisionValue = status === 'Under Investigation' ? 'Under TRD Investigation' : status;
    const defaultResponse =
      status === 'Under Investigation'
        ? 'Your report is now Under Investigation by TRD Administration. Evidence and driver details are being verified.'
        : status === 'Dismissed'
          ? 'After TRD investigation, this report was closed and marked as Dismissed.'
          : status === 'Resolved'
            ? 'Your report has been investigated and officially Resolved by TRD Administration.'
            : 'Report status set to Pending TRD review.';

    const patchPayload: any = {
      status: dbStatus,
      admin_decision: decisionValue,
      updated_at: new Date().toISOString(),
      admin_response: details?.adminRemarks || defaultResponse
    };

    let res = await patchWithFallback('passenger_complaints', `id=eq.${encodeURIComponent(id)}`, patchPayload);

    // If primary patch failed (e.g. database trigger crash on status/admin_response due to mobile_notifications RLS),
    // immediately patch admin_decision which doesn't fire the problematic trigger
    if (!res) {
      console.warn(`[Supabase Status Fallback] Primary update failed for complaint ${id}. Retrying with admin_decision...`);
      res = await patchWithFallback('passenger_complaints', `id=eq.${encodeURIComponent(id)}`, {
        admin_decision: decisionValue,
        updated_at: new Date().toISOString()
      });
    }

    if (details?.adminRemarks) {
      await postToTable('complaint_messages', {
        complaint_id: id,
        sender: 'admin',
        sender_name: 'TRD Administration',
        message: details.adminRemarks,
        created_at: new Date().toISOString()
      }).catch((e) => console.warn('Could not post complaint message:', e));
    }

    // Send real-time notification to Passenger Mobile App
    const title = status === 'Under Investigation'
      ? 'Report Under Investigation'
      : status === 'Dismissed'
        ? 'Report Investigation Concluded: Dismissed'
        : `Report Decision: ${status}`;
    const msg = details?.adminRemarks
      ? `TRD [${status}]: ${details.adminRemarks}`
      : status === 'Under Investigation'
        ? `TRD Administration is now actively investigating your report regarding Plate ${details?.cityPlateNumber || ''} (${details?.issueType || 'Report'}).`
        : `Your passenger report regarding Plate ${details?.cityPlateNumber || ''} (${details?.issueType || 'Report'}) is now marked as [${status}].`;

    await sendMobileNotificationInSupabase({
      recipient_type: 'passenger',
      recipient_username: details?.complainantName,
      title,
      message: msg,
      record_type: 'complaint',
      record_id: id,
      plate_number: details?.cityPlateNumber,
      status: decisionValue
    }).catch(() => { });

    return res;
  } catch (e) {
    console.warn('Could not update passenger complaint in Supabase:', e);
  }
  return null;
}

/** Save admin reply message to passenger complaint in Supabase and notify mobile app */
export async function saveComplaintReplyInSupabase(
  complaintId: string,
  message: string,
  adminName: string = 'TRD Admin',
  details?: { complainantName?: string; cityPlateNumber?: string }
) {
  try {
    await patchWithFallback('passenger_complaints', `id=eq.${encodeURIComponent(complaintId)}`, {
      admin_response: message,
      updated_at: new Date().toISOString()
    });

    await postToTable('complaint_messages', {
      complaint_id: complaintId,
      sender: 'admin',
      sender_name: adminName,
      message: message,
      created_at: new Date().toISOString()
    });

    await sendMobileNotificationInSupabase({
      recipient_type: 'passenger',
      recipient_username: details?.complainantName,
      title: 'New Reply from TRD Admin',
      message: `${adminName}: "${message.substring(0, 80)}${message.length > 80 ? '...' : ''}"`,
      record_type: 'complaint',
      record_id: complaintId,
      plate_number: details?.cityPlateNumber,
      status: 'Reply'
    });
  } catch (e) {
    console.warn('Could not save complaint reply in Supabase:', e);
  }
}

/** 11.5 Update status of pending application review in Supabase and notify applicant */
export async function updatePendingReviewStatusInSupabase(
  reviewId: string,
  status: 'Approved' | 'Rejected',
  notes?: string,
  details?: { applicantName?: string; cityPlateAssigned?: string; vehicleCategory?: string }
) {
  try {
    const payload = {
      status,
      review_notes: notes || `Application marked as ${status} by TRD Administration.`,
      updated_at: new Date().toISOString()
    };
    await patchWithFallback('pending_reviews', `id=eq.${encodeURIComponent(reviewId)}`, payload);

    await sendMobileNotificationInSupabase({
      recipient_type: 'passenger',
      recipient_username: details?.applicantName,
      title: `Application ${status}`,
      message: `Your franchise application for ${details?.vehicleCategory || 'Vehicle'} (Plate ${details?.cityPlateAssigned || ''}) was ${status}.${notes ? ` Remarks: ${notes}` : ''}`,
      record_type: 'review',
      record_id: reviewId,
      plate_number: details?.cityPlateAssigned,
      status
    });
  } catch (e) {
    console.warn('Could not update pending review in Supabase:', e);
  }
}

/** Delete passenger complaint in Supabase */
export async function deletePassengerComplaintFromSupabase(id: string, evidenceImageUrl?: string) {
  try {
    if (evidenceImageUrl && evidenceImageUrl.includes('/storage/v1/object/public/complaint_evidence/')) {
      const storagePath = evidenceImageUrl.split('/storage/v1/object/public/complaint_evidence/')[1];
      if (storagePath) {
        try {
          await fetch(`${SUPABASE_URL}/storage/v1/object/complaint_evidence/${storagePath}`, {
            method: 'DELETE',
            headers: getHeaders()
          });
        } catch (storageErr) {
          console.warn('Storage purge notice:', storageErr);
        }
      }
    }

    const res = await fetch(`${SUPABASE_URL}/rest/v1/passenger_complaints?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.ok;
  } catch (e) {
    console.warn('Could not delete passenger complaint in Supabase:', e);
    return false;
  }
}

/** 12. Fetch pending reviews submitted for admin approval */
export async function fetchPendingReviewsFromSupabase(): Promise<PendingReview[]> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/pending_reviews?select=*&order=created_at.desc`, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
      }
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map((row: any): PendingReview => ({
      id: row.id,
      applicantName: row.applicant_name || row.operator_name || 'Applicant',
      vehicleCategory: row.vehicle_category || (row.city_plate_assigned?.startsWith('P-') ? 'Pedicab' : 'Tricycle'),
      dateSubmitted: row.date_submitted || (row.created_at ? row.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
      applicationType: row.application_type || 'New Registration',
      contactNumber: row.contact_number || row.operator_contact || '—',
      address: row.address || row.residential_address || '—',
      cityPlateAssigned: row.city_plate_assigned || row.city_plate_number || row.mtop_number || '',
      mtopAssigned: row.mtop_assigned || row.mtop_number || row.city_plate_number || '',
      documents: Array.isArray(row.documents) ? row.documents : [
        { id: 'doc-1', title: 'Barangay Clearance', type: 'PDF / Image', verified: true },
        { id: 'doc-2', title: "Driver's Professional License", type: 'Image', verified: true },
        { id: 'doc-3', title: 'LTO Official Receipt / Certificate of Registration', type: 'PDF', verified: true }
      ],
      status: row.status || 'Pending Document Review',
      reviewNotes: row.review_notes || undefined,
    }));
  } catch (e) {
    console.error('Supabase Fetch Pending Reviews Error:', e);
    return [];
  }
}

/** 13. Fetch mobile accounts (Enforcers and Passengers) */
export async function fetchMobileAccountsFromSupabase() {
  const result = { enforcers: [] as any[], passengers: [] as any[] };
  try {
    const [enfRes, passRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/account_enforcer_mobile?select=id,username,fullname,created_at`, { headers: getHeaders() }),
      fetch(`${SUPABASE_URL}/rest/v1/account_passenger_mobile?select=id,username,fullname,created_at`, { headers: getHeaders() })
    ]);
    if (enfRes.ok) result.enforcers = await enfRes.json();
    if (passRes.ok) result.passengers = await passRes.json();
  } catch (e) {
    console.warn('Could not fetch mobile accounts:', e);
  }
  return result;
}

/** 14. Fetch registered administrator accounts across browsers strictly from Supabase */
export async function fetchAdminAccountsFromSupabase(): Promise<AdminAccount[]> {
  const accounts: AdminAccount[] = [];
  const seenAdminIds = new Set<string>();

  // Strictly fetch exclusively from dedicated admin_accounts table
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/admin_accounts?select=*`, { headers: getHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        for (const row of data) {
          const aId = (row.admin_id || row.adminId || '').trim().toUpperCase();
          if (!aId || seenAdminIds.has(aId)) continue;
          seenAdminIds.add(aId);
          accounts.push({
            adminId: aId,
            name: row.name || row.fullname || aId,
            email: row.email || `${aId.toLowerCase()}@tabaco.gov.ph`,
            role: normalizeAdminRole(row.role, aId),
            department: row.department || 'Transportation Regulation Division',
            password: row.password,
            createdAt: row.created_at || new Date().toISOString()
          });
        }
      }
    }
  } catch { }

  return accounts;
}

/** 15. Save registered administrator account into Supabase for global multi-browser access */
export async function saveAdminAccountInSupabase(account: AdminAccount): Promise<boolean> {
  const cleanId = account.adminId.trim().toUpperCase();
  const cleanName = account.name.trim();
  const cleanEmail = account.email ? account.email.trim().toLowerCase() : '';
  const resolvedRole = normalizeAdminRole(account.role, cleanId);

  // Save strictly to admin_accounts table (Super Admin & Staff only)
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/admin_accounts`, {
      method: 'POST',
      headers: {
        ...getHeaders(),
        'Prefer': 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify({
        admin_id: cleanId,
        name: cleanName,
        email: cleanEmail,
        role: resolvedRole,
        department: account.department || 'Transportation Regulation Division',
        password: account.password
      })
    });
    if (res.ok) return true;
  } catch (err) {
    console.warn('Failed to save admin to admin_accounts:', err);
  }

  return false;
}

/** 15b. Delete administrator account from Supabase */
export async function deleteAdminAccountInSupabase(adminId: string): Promise<boolean> {
  const cleanId = adminId.trim().toUpperCase();
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/admin_accounts?admin_id=eq.${encodeURIComponent(cleanId)}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return true;
  } catch (err) {
    console.error('Failed to delete admin account from Supabase:', err);
    return false;
  }
}

/** 16. Fetch Traffic Enforcer accounts strictly from Supabase account_enforcer_mobile */
export async function fetchEnforcersFromSupabase(): Promise<EnforcerAccount[]> {
  const enforcers: EnforcerAccount[] = [];
  const seenBadges = new Set<string>();
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/account_enforcer_mobile?select=*`, { headers: getHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        for (const row of data) {
          const uname = String(row.username || '').trim().toUpperCase();
          // STRICTLY traffic enforcers only! Skip admins (ADM-*, admin, andrie)
          const isEnforcer = uname.startsWith('ENF-') || uname.toLowerCase() === 'enforcer';
          if (!isEnforcer) continue;
          if (seenBadges.has(uname)) continue;
          seenBadges.add(uname);

          const rawFullname = String(row.fullname || uname).trim();
          const isRestricted = rawFullname.toUpperCase().includes('[RESTRICTED]') ||
            String(row.status || '').toLowerCase() === 'restricted' ||
            String(row.status || '').toLowerCase() === 'inactive';

          const cleanFullname = rawFullname.replace(/\[RESTRICTED\]/gi, '').trim();
          let parsedName = cleanFullname;
          let parsedEmail = '';
          let parsedArea = '';
          let parsedContact = '';

          const emailMatch = cleanFullname.match(/\[(.*?)\]/);
          if (emailMatch && emailMatch[1]) {
            parsedEmail = emailMatch[1].trim();
            parsedName = parsedName.replace(/\[(.*?)\]/, '').trim();
          } else if (row.email) {
            parsedEmail = row.email;
          }

          const areaMatch = cleanFullname.match(/\((.*?)\)/);
          if (areaMatch && areaMatch[1]) {
            parsedArea = areaMatch[1].trim();
            parsedName = parsedName.replace(/\((.*?)\)/, '').trim();
          }

          const contactMatch = cleanFullname.match(/\{(.*?)\}/);
          if (contactMatch && contactMatch[1]) {
            parsedContact = contactMatch[1].trim();
            parsedName = parsedName.replace(/\{(.*?)\}/, '').trim();
          }

          enforcers.push({
            id: row.id,
            badgeNumber: uname,
            name: parsedName || uname,
            email: parsedEmail,
            contactNumber: parsedContact,
            assignedArea: parsedArea || 'Poblacion / Centro District',
            password: row.password,
            createdAt: row.created_at || new Date().toISOString(),
            status: isRestricted ? 'Restricted' : 'Active',
            createdBy: 'TRD Administrator'
          });
        }
      }
    }
  } catch (e) {
    console.warn('Could not fetch enforcers from Supabase:', e);
  }
  return enforcers;
}

/** 16b. Fetch Passenger / Commuter accounts strictly from Supabase account_passenger_mobile */
export async function fetchPassengerAccountsFromSupabase(): Promise<PassengerAccount[]> {
  const passengers: PassengerAccount[] = [];
  const seenUsernames = new Set<string>();
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/account_passenger_mobile?select=*&order=created_at.desc`, { headers: getHeaders() });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        for (const row of data) {
          const uname = String(row.username || '').trim();
          if (!uname || seenUsernames.has(uname.toLowerCase())) continue;
          seenUsernames.add(uname.toLowerCase());

          const rawFullname = String(row.fullname || uname).trim();
          const isRestricted = rawFullname.toUpperCase().includes('[RESTRICTED]') ||
            String(row.status || '').toLowerCase() === 'restricted';
          const cleanName = rawFullname.replace(/\[RESTRICTED\]/gi, '').trim();

          passengers.push({
            id: row.id,
            username: uname,
            fullname: cleanName || uname,
            status: isRestricted ? 'Restricted' : 'Active',
            createdAt: row.created_at || new Date().toISOString()
          });
        }
      }
    }
  } catch (e) {
    console.warn('Could not fetch passenger accounts from Supabase:', e);
  }
  return passengers;
}

/** Toggle restriction for a traffic enforcer in Supabase account_enforcer_mobile */
export async function toggleEnforcerRestrictionInSupabase(badgeNumber: string, shouldRestrict: boolean): Promise<boolean> {
  try {
    const cleanBadge = badgeNumber.trim().toUpperCase();
    const fetchRes = await fetch(`${SUPABASE_URL}/rest/v1/account_enforcer_mobile?username=eq.${encodeURIComponent(cleanBadge)}`, {
      headers: getHeaders()
    });
    if (!fetchRes.ok) return false;
    const rows = await fetchRes.json();
    if (!rows || rows.length === 0) return false;

    const row = rows[0];
    let newFullname = String(row.fullname || '').replace(/\[RESTRICTED\]/gi, '').trim();
    if (shouldRestrict) {
      newFullname = `${newFullname} [RESTRICTED]`;
    }

    const payload: any = { fullname: newFullname };
    const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/account_enforcer_mobile?username=eq.${encodeURIComponent(cleanBadge)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    return patchRes.ok;
  } catch (err) {
    console.error('Failed to toggle enforcer restriction in Supabase:', err);
    return false;
  }
}

/** Toggle restriction for a passenger in Supabase account_passenger_mobile */
export async function togglePassengerRestrictionInSupabase(username: string, shouldRestrict: boolean): Promise<boolean> {
  try {
    const cleanUser = username.trim();
    const fetchRes = await fetch(`${SUPABASE_URL}/rest/v1/account_passenger_mobile?username=eq.${encodeURIComponent(cleanUser)}`, {
      headers: getHeaders()
    });
    if (!fetchRes.ok) return false;
    const rows = await fetchRes.json();
    if (!rows || rows.length === 0) return false;

    const row = rows[0];
    let newFullname = String(row.fullname || '').replace(/\[RESTRICTED\]/gi, '').trim();
    if (shouldRestrict) {
      newFullname = `${newFullname} [RESTRICTED]`;
    }

    const payload: any = { fullname: newFullname };
    const patchRes = await fetch(`${SUPABASE_URL}/rest/v1/account_passenger_mobile?username=eq.${encodeURIComponent(cleanUser)}`, {
      method: 'PATCH',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    return patchRes.ok;
  } catch (err) {
    console.error('Failed to toggle passenger restriction in Supabase:', err);
    return false;
  }
}

/** 17. Save Traffic Enforcer account to Supabase account_enforcer_mobile */
export async function saveEnforcerAccountInSupabase(enforcer: {
  badgeNumber: string;
  name: string;
  password?: string;
  email?: string;
  contactNumber?: string;
  assignedArea?: string;
}): Promise<boolean> {
  try {
    const cleanBadge = enforcer.badgeNumber.trim().toUpperCase();
    const parts = [enforcer.name.trim()];
    if (enforcer.email && enforcer.email.trim()) {
      parts.push(`[${enforcer.email.trim().toLowerCase()}]`);
    }
    if (enforcer.assignedArea && enforcer.assignedArea.trim()) {
      parts.push(`(${enforcer.assignedArea.trim()})`);
    }
    if (enforcer.contactNumber && enforcer.contactNumber.trim()) {
      parts.push(`{${enforcer.contactNumber.trim()}}`);
    }
    const storedFullname = parts.join(' ');

    const payload: any = {
      username: cleanBadge,
      fullname: storedFullname,
      password: enforcer.password || 'enforcer123',
      email_verified: true
    };
    if (enforcer.email && enforcer.email.trim()) {
      payload.email = enforcer.email.trim().toLowerCase();
    }

    const res = await fetch(`${SUPABASE_URL}/rest/v1/account_enforcer_mobile`, {
      method: 'POST',
      headers: {
        ...getHeaders(),
        'Prefer': 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch (err) {
    console.error('Failed to save enforcer account to Supabase:', err);
    return false;
  }
}

/** 18. Delete Traffic Enforcer account from Supabase account_enforcer_mobile */
export async function deleteEnforcerAccountInSupabase(badgeNumber: string): Promise<boolean> {
  try {
    const cleanBadge = badgeNumber.trim().toUpperCase();
    const res = await fetch(`${SUPABASE_URL}/rest/v1/account_enforcer_mobile?username=eq.${encodeURIComponent(cleanBadge)}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return res.ok;
  } catch (err) {
    console.error('Failed to delete enforcer account from Supabase:', err);
    return false;
  }
}

/** 19. Fetch persistent Admin Activity Logs from Supabase */
export async function fetchAdminActivityLogsFromSupabase(): Promise<any[]> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/admin_activity_logs?select=*&order=created_at.desc&limit=100`, {
      headers: getHeaders()
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        return data.map(row => ({
          id: row.id,
          adminId: row.admin_id || 'ADMIN',
          adminName: row.admin_name || 'Administrator',
          action: row.action || 'Activity Recorded',
          details: row.details || '',
          module: row.module || '',
          category: row.category || 'System',
          createdAt: row.created_at || new Date().toISOString(),
        }));
      }
    }
  } catch (err) {
    console.warn('Could not fetch activity logs from Supabase:', err);
  }
  return [];
}

/** 20. Save Admin Activity Log to Supabase */
export async function saveAdminActivityLogInSupabase(log: {
  id?: string;
  adminId: string;
  adminName: string;
  action: string;
  details?: string;
  module?: string;
  category?: string;
  createdAt?: string;
}): Promise<boolean> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/admin_activity_logs`, {
      method: 'POST',
      headers: {
        ...getHeaders(),
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        id: log.id || undefined,
        admin_id: log.adminId,
        admin_name: log.adminName,
        action: log.action,
        details: log.details || null,
        module: log.module || null,
        category: log.category || 'System',
        created_at: log.createdAt || new Date().toISOString()
      })
    });
    return res.ok;
  } catch (err) {
    console.warn('Could not save activity log to Supabase:', err);
    return false;
  }
}


