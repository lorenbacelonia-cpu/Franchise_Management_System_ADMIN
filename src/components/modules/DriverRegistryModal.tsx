import React, { useState, useEffect, useRef } from 'react';
import { useFranchise } from '../../context/FranchiseContext';
import type { FranchiseRecord, FranchiseStatus, VehicleCategory } from '../../types';
import {
  Search,
  Phone,
  MapPin,
  Building2,
  Users,
  Navigation,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Receipt,
  PlusCircle,
  Trash2,
  UserCheck,
  ShieldCheck,
  Printer,
  Camera,
  Upload,
  Mail,
  History,
  FileText,
  ShieldAlert,
  Clock
} from 'lucide-react';
import { formatTitleCase, formatCodeUpper } from '../../utils/formatters';
import { cleanFare, getDefaultFareMatrix, resolveFranchiseStatus, isRecordExpired } from '../../utils/fareUtils';
import { printDriverRegistryUpdateSlip } from '../../utils/printUtils';
import {
  validateContactNumber,
  validateName,
  validateAddress,
  cleanDigitsOnly,
  cleanName,
  cleanAddress
} from '../../utils/validation';

interface FareRow {
  id: string;
  destination: string;
  regularFare: string;
  studentFare: string;
  seniorPwdFare: string;
}

interface ArchivedDriverRecord {
  id: string;
  driverName: string;
  driverPhoto?: string;
  driverAddress?: string;
  archivedAt: string;
  replacedBy: string;
}

const STORAGE_KEY_ARCHIVED_DRIVERS = 'tabaco_trd_archived_drivers_v1';
const STORAGE_KEY_ARCHIVED_OPERATORS = 'tabaco_trd_archived_operators_v1';

interface ArchivedOperatorRecord {
  id: string;
  operatorName: string;
  age?: string;
  operatorContact?: string;
  gmail?: string;
  residentialAddress?: string;
  changedAt: string;
  replacedBy: string;
}

const splitFullName = (fullName?: string) => {
  if (!fullName) return { first: '', middle: '', last: '' };
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return { first: parts[0], middle: '', last: '' };
  if (parts.length === 2) return { first: parts[0], middle: '', last: parts[1] };
  const first = parts.slice(0, parts.length - 2).join(' ') || parts[0];
  const middle = parts[parts.length - 2];
  const last = parts[parts.length - 1];
  return { first, middle, last };
};

export const DriverRegistryModal: React.FC = () => {
  const { activeModule, franchises = [], violations = [], complaints = [], updateDriver } = useFranchise();
  const [searchTerm, setSearchTerm] = useState('');
  const [notification, setNotification] = useState<string | null>(null);

  // Archived Drivers & Operators State (persisted per plate/MTOP)
  const [archivedDriversMap, setArchivedDriversMap] = useState<Record<string, ArchivedDriverRecord[]>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ARCHIVED_DRIVERS);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [archivedOperatorsMap, setArchivedOperatorsMap] = useState<Record<string, ArchivedOperatorRecord[]>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ARCHIVED_OPERATORS);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Selected Driver History & Operator History Modal States
  const [selectedDriverHistory, setSelectedDriverHistory] = useState<{
    unit: FranchiseRecord;
    driverName: string;
    driverPhoto?: string;
    isArchived: boolean;
    archivedAt?: string;
    replacedBy?: string;
  } | null>(null);

  const [selectedOperatorHistory, setSelectedOperatorHistory] = useState<{
    unit: FranchiseRecord;
    operatorName: string;
  } | null>(null);

  // Category Filter and Pagination states
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'Tricycle' | 'Pedicab'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Active' | 'Expired' | 'Suspended'>('All');
  const pageSize = 7;
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Floating Completion Card State
  const [completedUpdateSummary, setCompletedUpdateSummary] = useState<{
    plate: string;
    mtopNumber: string;
    previousDriver: string;
    newDriver: string;
    previousOperator: string;
    newOperator: string;
    routeParada: string;
    touristGuide: string;
    status: string;
    processedAt: string;
    driverPhoto?: string;
  } | null>(null);

  // Inline Edit State — Matches Register Franchise full fields
  const [editingUnit, setEditingUnit] = useState<FranchiseRecord | null>(null);
  const [ownerLastName, setOwnerLastName] = useState('');
  const [ownerFirstName, setOwnerFirstName] = useState('');
  const [ownerMiddleName, setOwnerMiddleName] = useState('');
  const [age, setAge] = useState('');
  const [ownerContact, setOwnerContact] = useState('');
  const [gmail, setGmail] = useState('');
  const [residentialAddress, setResidentialAddress] = useState('');

  const [driverLastName, setDriverLastName] = useState('');
  const [driverFirstName, setDriverFirstName] = useState('');
  const [driverMiddleName, setDriverMiddleName] = useState('');
  const [driverAddress, setDriverAddress] = useState('');
  const [driverPhoto, setDriverPhoto] = useState<string>('');

  const [applicationNo, setApplicationNo] = useState('');
  const [editVehicleCategory, setEditVehicleCategory] = useState<VehicleCategory>('Tricycle');
  const [modelMake, setModelMake] = useState('');
  const [color, setColor] = useState('');
  const [touristGuide, setTouristGuide] = useState<'Yes' | 'No'>('No');
  const [editStatus, setEditStatus] = useState<FranchiseStatus>('Active');
  const [paradaRoute, setParadaRoute] = useState('');
  const [cityPlateNo, setCityPlateNo] = useState('');
  const [expirationDate, setExpirationDate] = useState('');

  const [receiptNumber, setReceiptNumber] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [fareMatrix, setFareMatrix] = useState<FareRow[]>([]);

  const [formError, setFormError] = useState<string | null>(null);
  const [showConfirmationModal, setShowConfirmationModal] = useState(false);
  const [isConfirmedChecked, setIsConfirmedChecked] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  if (activeModule !== 'driver_registry') return null;

  const totalAll = franchises.length;
  const totalTricycles = franchises.filter(f => f.vehicleCategory === 'Tricycle').length;
  const totalPedicabs = franchises.filter(f => f.vehicleCategory === 'Pedicab').length;

  const isDriverOrRecordExpired = (f: FranchiseRecord) => {
    const isPermitExp = isRecordExpired(f.expirationDate);
    const isLicenseExp = f.licenseExpiry ? isRecordExpired(f.licenseExpiry) : false;
    const resolved = resolveFranchiseStatus(f.status, f.expirationDate);
    return resolved === 'Expired' || isPermitExp || isLicenseExp;
  };

  const totalExpiredDrivers = franchises.filter(f => isDriverOrRecordExpired(f)).length;

  const filteredFranchises = franchises.filter(f => {
    if (categoryFilter !== 'All' && f.vehicleCategory !== categoryFilter) {
      return false;
    }

    const isExp = isDriverOrRecordExpired(f);
    const resolvedStatus = isExp ? 'Expired' : resolveFranchiseStatus(f.status, f.expirationDate);

    if (statusFilter === 'Active' && resolvedStatus !== 'Active') return false;
    if (statusFilter === 'Expired' && !isExp) return false;
    if (statusFilter === 'Suspended' && resolvedStatus !== 'Suspended') return false;

    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase().trim();
    return (
      (f.operatorName || '').toLowerCase().includes(term) ||
      (f.driverName || '').toLowerCase().includes(term) ||
      (f.vehicleCategory || '').toLowerCase().includes(term) ||
      (f.cityPlateNumber || f.mtopNumber || '').toLowerCase().includes(term) ||
      (f.status || '').toLowerCase().includes(term) ||
      (f.operatorContact || '').toLowerCase().includes(term) ||
      (f.operatorAddress || f.residentialAddress || '').toLowerCase().includes(term) ||
      (f.driverAddress || '').toLowerCase().includes(term) ||
      (f.routeParada || '').toLowerCase().includes(term)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredFranchises.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filteredFranchises.length);
  const paginatedFranchises = filteredFranchises.slice(startIndex, endIndex);

  const editFormRef = useRef<HTMLFormElement>(null);

  // Auto-scroll up to edit details form when requested from below
  useEffect(() => {
    if (editingUnit) {
      const timer = setTimeout(() => {
        if (editFormRef.current) {
          editFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [editingUnit]);

  const handleOpenEditModal = (item: FranchiseRecord) => {
    setEditingUnit(item);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const opParsed = splitFullName(item.operatorName || item.ownerName);
    const drvParsed = splitFullName(item.driverName || item.beneficiaryName);

    setOwnerLastName(item.ownerLastName || item.operatorLastName || opParsed.last);
    setOwnerFirstName(item.ownerFirstName || item.operatorFirstName || opParsed.first);
    setOwnerMiddleName(item.ownerMiddleName || item.operatorMiddleName || opParsed.middle);
    setAge(item.age || '');
    setOwnerContact(item.ownerContact || item.operatorContact || '');
    setGmail(item.gmail || item.email || item.operatorEmail || '');
    setResidentialAddress(item.residentialAddress || item.ownerAddress || item.operatorAddress || '');

    setDriverLastName(item.driverLastName || drvParsed.last);
    setDriverFirstName(item.driverFirstName || drvParsed.first);
    setDriverMiddleName(item.driverMiddleName || drvParsed.middle);
    setDriverAddress(item.driverAddress || item.beneficiaryAddress || '');
    setDriverPhoto(item.driverPhoto || '');

    setApplicationNo(item.applicationNo || '');
    setEditVehicleCategory(item.vehicleCategory || 'Tricycle');
    setModelMake(item.modelMake || item.makeModel || '');
    setColor(item.color || '');
    setTouristGuide((item.touristGuide as 'Yes' | 'No') || 'No');
    setEditStatus(item.status || 'Active');
    setParadaRoute(item.routeParada || '');
    setCityPlateNo(item.cityPlateNumber || item.mtopNumber || '');
    setExpirationDate(item.expirationDate || '');

    setReceiptNumber(item.receiptNumber || item.orNumber || '');
    setPaymentDate(item.paymentDate || new Date().toISOString().split('T')[0]);
    setAmountPaid(
      item.amountPaid !== undefined && item.amountPaid !== null
        ? String(item.amountPaid)
        : (item.vehicleCategory === 'Pedicab' ? '250.00' : '450.00')
    );

    if (item.fareMatrix && item.fareMatrix.length > 0) {
      const cleanMatrix = item.fareMatrix.filter(f => f && f.id !== '__driver_photo__' && (f as any).destination !== 'DRIVER_PHOTO');
      setFareMatrix((cleanMatrix.length > 0 ? cleanMatrix : getDefaultFareMatrix(item.vehicleCategory || 'Tricycle')).map((f, i) => ({
        id: f.id || `f-${i + 1}`,
        destination: f.destination,
        regularFare: f.regularFare,
        studentFare: f.studentFare,
        seniorPwdFare: f.seniorPwdFare || f.discountedFare || ''
      })));
    } else {
      setFareMatrix(getDefaultFareMatrix(item.vehicleCategory || 'Tricycle').map((f, i) => ({
        id: f.id || `f-${i + 1}`,
        destination: f.destination,
        regularFare: f.regularFare,
        studentFare: f.studentFare,
        seniorPwdFare: f.seniorPwdFare || f.discountedFare || ''
      })));
    }

    setShowConfirmationModal(false);
    setIsConfirmedChecked(true);
    setFormError(null);
  };

  const handleCloseEditModal = () => {
    setEditingUnit(null);
    setDriverPhoto('');
    setShowConfirmationModal(false);
    setIsConfirmedChecked(true);
    setFormError(null);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isJpegOrPng = file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/jpg' || /\.(jpe?g|png)$/i.test(file.name);
    if (!isJpegOrPng) {
      setFormError('Please select a valid JPEG or PNG image file (.jpg, .jpeg, or .png).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        // Compress to 320x320 square avatar for lightweight Supabase sync
        const canvas = document.createElement('canvas');
        const maxDim = 320;
        const width = img.width;
        const height = img.height;
        const minDim = Math.min(width, height);
        const startX = (width - minDim) / 2;
        const startY = (height - minDim) / 2;

        canvas.width = maxDim;
        canvas.height = maxDim;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, startX, startY, minDim, minDim, 0, 0, maxDim, maxDim);
          const outputFormat = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          const compressed = canvas.toDataURL(outputFormat, 0.88);
          setDriverPhoto(compressed);
        }
      };
      img.onerror = () => {
        setFormError('Could not process the selected image file.');
      };
      img.src = event.target?.result as string;
    };
    reader.onerror = () => {
      setFormError('Could not read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleAddFareRow = () => {
    const isPedicab = editVehicleCategory === 'Pedicab';
    const regFare = isPedicab ? '15.00' : '20.00';
    const discFare = isPedicab ? '12.00' : '16.00';
    setFareMatrix(prev => [
      ...prev,
      {
        id: `fare-${Date.now()}`,
        destination: '',
        regularFare: regFare,
        studentFare: discFare,
        seniorPwdFare: discFare,
      }
    ]);
  };

  const handleRemoveFareRow = (id: string) => {
    if (fareMatrix.length <= 1) return;
    setFareMatrix(prev => prev.filter(r => r.id !== id));
  };

  const handleUpdateFareRow = (id: string, field: keyof FareRow, value: string) => {
    const formattedValue = field === 'destination' ? formatTitleCase(value) : value;
    setFareMatrix(prev => prev.map(r => {
      if (r.id !== id) return r;
      const updated = { ...r, [field]: formattedValue };
      if (field === 'regularFare') {
        const cleanedStr = value.replace(/[₱Php\s,]/gi, '');
        const num = parseFloat(cleanedStr);
        if (!isNaN(num) && num > 0) {
          const discount = (num * 0.8).toFixed(2);
          updated.studentFare = discount;
          updated.seniorPwdFare = discount;
        }
      }
      return updated;
    }));
  };

  const handleInitiateSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;

    const opRes = validateName(ownerLastName, 'Operator Last Name', true);
    if (!opRes.isValid) {
      setFormError(opRes.error!);
      return;
    }

    const opFirstRes = validateName(ownerFirstName, 'Operator First Name', true);
    if (!opFirstRes.isValid) {
      setFormError(opFirstRes.error!);
      return;
    }

    const contactRes = validateContactNumber(ownerContact, false);
    if (!contactRes.isValid) {
      setFormError(contactRes.error!);
      return;
    }

    if (residentialAddress.trim()) {
      const addrRes = validateAddress(residentialAddress, 'Residential Address', false);
      if (!addrRes.isValid) {
        setFormError(addrRes.error!);
        return;
      }
    }

    if (!cityPlateNo.trim()) {
      setFormError('Franchise No. / City Plate No. is required.');
      return;
    }

    setFormError(null);
    setIsConfirmedChecked(true);
    setShowConfirmationModal(true);
  };

  const handleConfirmFinalSave = async () => {
    if (!editingUnit) return;
    setIsSaving(true);
    try {
      const targetPlate = editingUnit.cityPlateNumber || editingUnit.mtopNumber;
      const finalOwnerName = [ownerFirstName, ownerMiddleName, ownerLastName].map(s => s.trim()).filter(Boolean).join(' ');
      const finalDriverName = [driverFirstName, driverMiddleName, driverLastName].map(s => s.trim()).filter(Boolean).join(' ') || editingUnit.driverName || 'No Driver Assigned';

      // Archive previous operator snapshot if operator details were changed
      const prevOperator = (editingUnit.operatorName || editingUnit.ownerName || '').trim();
      const prevOpContact = (editingUnit.operatorContact || editingUnit.ownerContact || '').trim();
      const prevOpGmail = (editingUnit.operatorEmail || editingUnit.email || editingUnit.gmail || '').trim();
      const prevOpAddress = (editingUnit.residentialAddress || editingUnit.operatorAddress || '').trim();
      const prevOpAge = (editingUnit.age || '').trim();

      const operatorChanged =
        (prevOperator && prevOperator.toLowerCase() !== finalOwnerName.toLowerCase()) ||
        prevOpContact !== ownerContact.trim() ||
        prevOpGmail !== gmail.trim() ||
        prevOpAddress !== cleanAddress(residentialAddress) ||
        prevOpAge !== age.trim();

      if (prevOperator && operatorChanged) {
        const plateKey = (targetPlate || '').trim().toUpperCase();
        const newOpArchive: ArchivedOperatorRecord = {
          id: `op-arch-${Date.now()}`,
          operatorName: prevOperator,
          age: prevOpAge || undefined,
          operatorContact: prevOpContact || undefined,
          gmail: prevOpGmail || undefined,
          residentialAddress: prevOpAddress || undefined,
          changedAt: new Date().toISOString(),
          replacedBy: finalOwnerName,
        };
        setArchivedOperatorsMap(prev => {
          const existing = prev[plateKey] || [];
          const updated = {
            ...prev,
            [plateKey]: [newOpArchive, ...existing],
          };
          try {
            localStorage.setItem(STORAGE_KEY_ARCHIVED_OPERATORS, JSON.stringify(updated));
          } catch { }
          return updated;
        });
      }

      // Archive previous driver if driver was changed
      const prevDriver = (editingUnit.driverName || '').trim();
      if (prevDriver && prevDriver !== 'No Driver Assigned' && prevDriver.toLowerCase() !== finalDriverName.toLowerCase()) {
        const plateKey = (targetPlate || '').trim().toUpperCase();
        const newArchiveEntry: ArchivedDriverRecord = {
          id: `arch-${Date.now()}`,
          driverName: prevDriver,
          driverPhoto: editingUnit.driverPhoto,
          driverAddress: editingUnit.driverAddress,
          archivedAt: new Date().toISOString(),
          replacedBy: finalDriverName,
        };
        setArchivedDriversMap(prev => {
          const existing = prev[plateKey] || [];
          const updated = {
            ...prev,
            [plateKey]: [newArchiveEntry, ...existing],
          };
          try {
            localStorage.setItem(STORAGE_KEY_ARCHIVED_DRIVERS, JSON.stringify(updated));
          } catch { }
          return updated;
        });
      }

      await updateDriver(targetPlate, {
        id: editingUnit.id,
        ownerLastName: cleanName(ownerLastName),
        ownerFirstName: cleanName(ownerFirstName),
        ownerMiddleName: cleanName(ownerMiddleName),
        ownerName: finalOwnerName,
        ownerContact: ownerContact.trim(),
        gmail: gmail.trim(),
        email: gmail.trim(),
        ownerAddress: cleanAddress(residentialAddress),
        residentialAddress: cleanAddress(residentialAddress),
        age: age.trim(),
        beneficiaryName: cleanName(finalDriverName),
        beneficiaryAddress: cleanAddress(driverAddress),

        operatorLastName: cleanName(ownerLastName),
        operatorFirstName: cleanName(ownerFirstName),
        operatorMiddleName: cleanName(ownerMiddleName),
        operatorName: finalOwnerName,
        operatorContact: ownerContact.trim(),
        operatorAddress: cleanAddress(residentialAddress),

        driverLastName: cleanName(driverLastName),
        driverFirstName: cleanName(driverFirstName),
        driverMiddleName: cleanName(driverMiddleName),
        driverName: finalDriverName,
        driverAddress: cleanAddress(driverAddress),
        driverPhoto: driverPhoto !== undefined ? driverPhoto : undefined,

        applicationNo: applicationNo.trim(),
        vehicleCategory: editVehicleCategory,
        modelMake: modelMake.trim(),
        makeModel: modelMake.trim(),
        color: color.trim(),
        touristGuide,
        status: editStatus,
        routeParada: paradaRoute.trim(),
        cityPlateNumber: cityPlateNo.trim() || targetPlate,
        expirationDate,

        receiptNumber: receiptNumber.trim(),
        orNumber: receiptNumber.trim(),
        paymentDate,
        amountPaid,

        fareMatrix: fareMatrix.map(row => ({
          id: row.id,
          destination: row.destination,
          regularFare: cleanFare(row.regularFare),
          studentFare: cleanFare(row.studentFare),
          seniorPwdFare: cleanFare(row.seniorPwdFare),
        }))
      });

      setCompletedUpdateSummary({
        plate: cityPlateNo.trim() || targetPlate,
        mtopNumber: editingUnit.mtopNumber,
        previousDriver: editingUnit.driverName || '—',
        newDriver: finalDriverName || '—',
        previousOperator: editingUnit.operatorName || editingUnit.ownerName || '—',
        newOperator: finalOwnerName || '—',
        routeParada: paradaRoute.trim(),
        touristGuide,
        status: editStatus,
        driverPhoto: driverPhoto || editingUnit.driverPhoto,
        processedAt: new Date().toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
      });

      setNotification(
        `Franchise Record for Plate ${cityPlateNo.trim() || targetPlate} successfully updated!`
      );
      setTimeout(() => setNotification(null), 5000);
      handleCloseEditModal();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save franchise updates. Please try again.');
      setShowConfirmationModal(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {notification && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold px-4 py-3 rounded-2xl flex items-center space-x-2 shadow-sm animate-fadeIn">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* ── FLOATING PAGE: DRIVER & OPERATOR UPDATE COMPLETION CARD ── */}
      {completedUpdateSummary && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCompletedUpdateSummary(null);
          }}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl border-2 border-emerald-500/60 max-w-2xl w-full overflow-hidden animate-scaleUp max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-emerald-700 to-teal-800 px-6 py-4 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-white/20 rounded-xl text-white">
                  <CheckCircle2 className="h-6 w-6 text-white" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-200 block">
                    Process Completed • Completion Card
                  </span>
                  <h4 className="text-base sm:text-lg font-black text-white">
                    Franchise Record Updated — Plate {completedUpdateSummary.plate}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompletedUpdateSummary(null)}
                className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Close floating page"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Driver Assignment Change */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    Driver Assignment
                  </span>
                  <div className="flex items-center space-x-3 mt-1.5">
                    {completedUpdateSummary.driverPhoto && (
                      <img
                        src={completedUpdateSummary.driverPhoto}
                        alt="Driver"
                        className="h-10 w-10 rounded-xl object-cover border-2 border-emerald-500 shadow-2xs shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs text-slate-400 line-through truncate max-w-[130px]">
                          {completedUpdateSummary.previousDriver}
                        </span>
                        <span className="text-slate-400 font-bold">➔</span>
                        <span className="font-bold text-sm text-slate-900 bg-emerald-50 text-emerald-900 border border-emerald-200 px-2.5 py-0.5 rounded-lg truncate">
                          {completedUpdateSummary.newDriver}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Operator Assignment Change */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    Operator Assignment
                  </span>
                  <div className="flex items-center space-x-2 mt-1">
                    <span className="text-xs text-slate-400 line-through truncate max-w-[150px]">
                      {completedUpdateSummary.previousOperator}
                    </span>
                    <span className="text-slate-400 font-bold">➔</span>
                    <span className="font-bold text-sm text-slate-900 bg-emerald-50 text-emerald-900 border border-emerald-200 px-2.5 py-0.5 rounded-lg truncate">
                      {completedUpdateSummary.newOperator}
                    </span>
                  </div>
                </div>
              </div>

              {/* Other Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <span className="text-slate-400 font-semibold text-[10px] uppercase block">Route / Parada</span>
                  <p className="font-bold text-slate-900 mt-1 truncate">{completedUpdateSummary.routeParada || '—'}</p>
                </div>

                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <span className="text-slate-400 font-semibold text-[10px] uppercase block">Accredited Tourist Guide</span>
                  <p className="font-bold text-emerald-800 mt-1">{completedUpdateSummary.touristGuide || 'Yes'}</p>
                </div>

                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <span className="text-slate-400 font-semibold text-[10px] uppercase block">Status</span>
                  <p className="font-bold text-slate-900 mt-1">{completedUpdateSummary.status || 'Active'}</p>
                </div>
              </div>

              <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200 text-center text-slate-500 text-[11px] italic">
                ✓ Recorded in TRD database &amp; operator/driver audit history at {completedUpdateSummary.processedAt}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between flex-wrap gap-3 shrink-0">
              <span className="text-[11px] text-slate-400 italic">
                Official Municipal Conveyance Registry • Tabaco City TRD
              </span>
              <div className="flex items-center space-x-2.5">
                <button
                  type="button"
                  onClick={() => printDriverRegistryUpdateSlip(completedUpdateSummary)}
                  className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center space-x-1.5 shadow-2xs"
                >
                  <Printer className="h-4 w-4 text-slate-600" />
                  <span>Print Record</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompletedUpdateSummary(null)}
                  className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
                >
                  Done / Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inline Edit Form Card — Layout Identical to Register Franchise */}
      {editingUnit && (
        <form ref={editFormRef} onSubmit={handleInitiateSave} className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-indigo-500/50 shadow-md space-y-6 animate-fadeIn">
          <div className="border-b border-slate-100 pb-4 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-200">
                <Edit3 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                  Edit Franchise Record &amp; Operator/Driver
                </h3>
                <p className="text-xs text-slate-400 font-medium italic mt-0.5">
                  Unit Plate: <span className="font-bold text-slate-800">{editingUnit.cityPlateNumber || editingUnit.mtopNumber}</span> • Update owner, driver, vehicle, official receipt, and fare matrix details
                </p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <span className="text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-200">
                Editing Franchise
              </span>
              <button
                type="button"
                onClick={handleCloseEditModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Close Edit Form"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {formError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center space-x-2">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* 2-Column Responsive Layout — Same as Register Franchise */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-5 items-start">
            {/* ================= LEFT COLUMN ================= */}
            <div className="space-y-4">
              {/* Operator: Last Name, First Name, Middlename */}
              <div>
                <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                  Operator
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={ownerLastName}
                    onChange={(e) => setOwnerLastName(cleanName(formatTitleCase(e.target.value)))}
                    placeholder="Last Name"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                  <input
                    type="text"
                    required
                    value={ownerFirstName}
                    onChange={(e) => setOwnerFirstName(cleanName(formatTitleCase(e.target.value)))}
                    placeholder="First Name"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                  <input
                    type="text"
                    value={ownerMiddleName}
                    onChange={(e) => setOwnerMiddleName(cleanName(formatTitleCase(e.target.value)))}
                    placeholder="Middle Name"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
              </div>

              {/* Age, Mobile Number & Gmail */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Age
                  </label>
                  <input
                    type="number"
                    min="18"
                    max="120"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="e.g. 42"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={ownerContact}
                    onChange={(e) => setOwnerContact(cleanDigitsOnly(e.target.value, 11))}
                    placeholder="e.g. 09178821920"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Gmail (Optional)
                  </label>
                  <input
                    type="email"
                    value={gmail}
                    onChange={(e) => setGmail(e.target.value.trim())}
                    placeholder="e.g. operator@gmail.com"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
              </div>

              {/* Residential Address */}
              <div>
                <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                  Residential Address
                </label>
                <input
                  type="text"
                  value={residentialAddress}
                  onChange={(e) => setResidentialAddress(cleanAddress(formatTitleCase(e.target.value)))}
                  placeholder="Zone 4, Poblacion, Tabaco City"
                  className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                />
              </div>


              {/* Driver */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-[13px] font-bold text-slate-800">
                    Driver Information &amp; Photo
                  </label>
                  <span className="text-[11px] text-slate-400 font-medium">Syncs with mobile web app</span>
                </div>

                {/* Driver Photo Upload & Preview Card */}
                <div className="bg-white border border-slate-200 rounded-2xl p-3 flex items-center space-x-3.5 shadow-2xs">
                  <div className="relative shrink-0">
                    {driverPhoto ? (
                      <div className="relative">
                        <img
                          src={driverPhoto}
                          alt="Driver"
                          className="h-16 w-16 rounded-2xl object-cover border-2 border-emerald-500 shadow-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setDriverPhoto('')}
                          className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white rounded-full p-1 hover:bg-rose-600 transition-colors shadow-xs cursor-pointer"
                          title="Remove photo"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="h-16 w-16 rounded-2xl bg-slate-100 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
                        <Camera className="h-5 w-5 mb-0.5 text-slate-400" />
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Photo</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-xs font-bold text-slate-800">
                      {driverPhoto ? 'Official Driver Photo Loaded (JPEG/PNG)' : 'Upload Driver Photo (JPEG / PNG File)'}
                    </p>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Attach the driver's portrait image (.jpeg or .png). This photo is displayed on the public mobile web verification dashboard when commuters or enforcers scan the QR badge.
                    </p>
                    <div className="flex items-center space-x-2 pt-1">
                      <label className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl cursor-pointer shadow-2xs transition-colors">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{driverPhoto ? 'Change Photo (JPEG/PNG)' : 'Upload Photo (JPEG/PNG)'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/jpg,.jpeg,.jpg,.png"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                      {driverPhoto && (
                        <button
                          type="button"
                          onClick={() => setDriverPhoto('')}
                          className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-rose-600 border border-slate-200 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={driverLastName}
                    onChange={(e) => setDriverLastName(cleanName(formatTitleCase(e.target.value)))}
                    placeholder="Last Name"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                  <input
                    type="text"
                    value={driverFirstName}
                    onChange={(e) => setDriverFirstName(cleanName(formatTitleCase(e.target.value)))}
                    placeholder="First Name"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                  <input
                    type="text"
                    value={driverMiddleName}
                    onChange={(e) => setDriverMiddleName(cleanName(formatTitleCase(e.target.value)))}
                    placeholder="Middle Name"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
              </div>

              {/* Driver Address */}
              <div>
                <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                  Driver Address
                </label>
                <input
                  type="text"
                  value={driverAddress}
                  onChange={(e) => setDriverAddress(cleanAddress(formatTitleCase(e.target.value)))}
                  placeholder="Zone 4, Poblacion, Tabaco City"
                  className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                />
              </div>
            </div>

            {/* ================= RIGHT COLUMN ================= */}
            <div className="space-y-4">
              {/* Application No. & Vehicle Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Application No.
                  </label>
                  <input
                    type="text"
                    value={applicationNo}
                    onChange={(e) => setApplicationNo(e.target.value)}
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5 flex items-center justify-between">
                    <span>Vehicle Type *</span>
                    <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Select Category
                    </span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditVehicleCategory('Tricycle')}
                      className={`flex items-center justify-center space-x-1.5 rounded-lg px-3 py-2 text-xs font-extrabold border-2 transition-all cursor-pointer ${editVehicleCategory === 'Tricycle'
                        ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                        : 'bg-[#d8dfe6] border-[#c6cfd8] text-slate-700 hover:bg-white'
                        }`}
                    >
                      <span>🛺</span>
                      <span>Tricycle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditVehicleCategory('Pedicab')}
                      className={`flex items-center justify-center space-x-1.5 rounded-lg px-3 py-2 text-xs font-extrabold border-2 transition-all cursor-pointer ${editVehicleCategory === 'Pedicab'
                        ? 'bg-blue-500 border-blue-600 text-slate-950 shadow-xs'
                        : 'bg-[#d8dfe6] border-[#c6cfd8] text-slate-700 hover:bg-white'
                        }`}
                    >
                      <span>🚲</span>
                      <span>Pedicab</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Model / Make & Color */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Model / Make
                  </label>
                  <input
                    type="text"
                    value={modelMake}
                    onChange={(e) => setModelMake(formatTitleCase(e.target.value))}
                    placeholder={editVehicleCategory === 'Tricycle' ? 'Kawasaki Barako 175' : 'Passenger Pedicab'}
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Color
                  </label>
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(formatTitleCase(e.target.value))}
                    placeholder="e.g. Blue / Silver"
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
              </div>

              {/* Tourist Guide & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Tourist Guide
                  </label>
                  <select
                    value={touristGuide}
                    onChange={(e) => setTouristGuide(e.target.value as 'Yes' | 'No')}
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all cursor-pointer text-center"
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as FranchiseStatus)}
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all cursor-pointer text-center"
                  >
                    <option value="Active">Active</option>
                    <option value="Under Review">Under Review</option>
                    <option value="Pending Renewal">Pending Renewal</option>
                    <option value="Suspended">Suspended</option>
                    <option value="Deactivated">Deactivated</option>
                  </select>
                </div>
              </div>

              {/* Parada/Route & City Plate No. */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Parada/Route
                  </label>
                  <input
                    type="text"
                    value={paradaRoute}
                    onChange={(e) => setParadaRoute(formatTitleCase(e.target.value))}
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                    Franchise No. / City Plate No.
                  </label>
                  <input
                    type="text"
                    required
                    value={cityPlateNo}
                    onChange={(e) => setCityPlateNo(formatCodeUpper(e.target.value))}
                    className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                  />
                </div>
              </div>

              {/* Expiration Date */}
              <div>
                <label className="block text-[13px] font-bold text-slate-800 mb-1.5">
                  Expiration Date
                </label>
                <input
                  type="date"
                  value={expirationDate}
                  onChange={(e) => setExpirationDate(e.target.value)}
                  className="w-full bg-[#d8dfe6] border border-[#c6cfd8] rounded-lg px-3 py-2 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all cursor-pointer"
                />
              </div>

              {/* Official Receipt & Payment Details */}
              <div className="bg-[#d8dfe6] border border-[#c4ccd6] rounded-xl p-3.5 space-y-2.5 shadow-sm">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-400/40">
                  <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-900">
                    <Receipt className="h-4 w-4 text-emerald-700" />
                    <span>Official Receipt &amp; Payment Details</span>
                  </div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Paid / Verified
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 mb-1">
                      Receipt No. (OR No.)
                    </label>
                    <input
                      type="text"
                      value={receiptNumber}
                      onChange={(e) => setReceiptNumber(e.target.value.toUpperCase())}
                      placeholder="OR-2026-10492"
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 mb-1">
                      Payment Date
                    </label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 mb-1">
                      Amount Paid (PHP)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-700">
                        ₱
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value)}
                        placeholder={editVehicleCategory === 'Pedicab' ? '250.00' : '450.00'}
                        className="w-full pl-6 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Fare Adjustment Matrix */}
              <div className="bg-[#d8dfe6] border border-[#c4ccd6] rounded-xl p-3.5 space-y-2.5 shadow-sm">
                <div className="flex items-center justify-between pb-1">
                  <span className="text-xs font-bold text-slate-900">
                    Fare Adjustment Matrix
                  </span>
                  <button
                    type="button"
                    onClick={handleAddFareRow}
                    className="flex items-center space-x-1 text-xs font-bold text-emerald-700 hover:text-emerald-800 transition-colors cursor-pointer"
                  >
                    <PlusCircle className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Add Route/Distance</span>
                  </button>
                </div>

                <div className="border-t border-slate-400/40 pt-2 space-y-2">
                  <div className="grid grid-cols-12 gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-800 px-1 items-center">
                    <div className="col-span-5 truncate">Route / Distance</div>
                    <div className="col-span-2 text-center truncate">Regular Fare</div>
                    <div className="col-span-2 text-center truncate">Student</div>
                    <div className="col-span-2 text-center truncate">Senior 20%</div>
                    <div className="col-span-1 text-center"></div>
                  </div>

                  <div className="space-y-2 max-h-36 overflow-y-auto pr-0.5">
                    {fareMatrix.map((row) => (
                      <div key={row.id} className="grid grid-cols-12 gap-1.5 items-center">
                        <div className="col-span-5">
                          <input
                            type="text"
                            value={row.destination}
                            onChange={(e) => handleUpdateFareRow(row.id, 'destination', e.target.value)}
                            placeholder="Route / Distance"
                            className="w-full bg-white border border-slate-300 rounded-md px-2 py-1.5 text-xs text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div className="col-span-2">
                          <input
                            type="text"
                            value={row.regularFare}
                            onChange={(e) => handleUpdateFareRow(row.id, 'regularFare', e.target.value)}
                            placeholder="20.00"
                            className="w-full bg-white border border-slate-300 rounded-md px-1 py-1.5 text-xs text-center font-bold text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div className="col-span-2">
                          <input
                            type="text"
                            value={row.studentFare}
                            onChange={(e) => handleUpdateFareRow(row.id, 'studentFare', e.target.value)}
                            placeholder="15.00"
                            className="w-full bg-white border border-slate-300 rounded-md px-1 py-1.5 text-xs text-center font-bold text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div className="col-span-2">
                          <input
                            type="text"
                            value={row.seniorPwdFare}
                            onChange={(e) => handleUpdateFareRow(row.id, 'seniorPwdFare', e.target.value)}
                            placeholder="15.00"
                            className="w-full bg-white border border-slate-300 rounded-md px-1 py-1.5 text-xs text-center font-bold text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div className="col-span-1 flex items-center justify-center">
                          {fareMatrix.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveFareRow(row.id)}
                              className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer transition-colors"
                              title="Remove route"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="w-3.5" />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Actions */}
          <div className="flex items-center justify-between pt-6 border-t border-slate-100">
            <button
              type="button"
              onClick={handleCloseEditModal}
              className="bg-slate-200 hover:bg-slate-300 active:scale-[0.98] text-slate-800 font-bold text-xs sm:text-sm px-8 py-2.5 rounded-full transition-all cursor-pointer"
            >
              Cancel Edit
            </button>

            <button
              type="submit"
              className="bg-[#00ba7c] hover:bg-[#00a36d] active:scale-[0.98] text-slate-950 font-bold text-xs sm:text-sm px-10 py-2.5 rounded-full shadow-md border border-emerald-600/50 transition-all cursor-pointer flex items-center space-x-2"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Save Changes &amp; Update Record</span>
            </button>
          </div>
        </form>
      )}

      {/* Confirmation Modal for Edit Franchise Record */}
      {showConfirmationModal && editingUnit && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) setShowConfirmationModal(false);
          }}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-indigo-900/40">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-indigo-500/20 text-indigo-300 rounded-xl border border-indigo-500/30">
                  <ShieldCheck className="h-5 w-5 text-indigo-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white leading-tight">
                    Confirm Franchise Record Update
                  </h3>
                  <p className="text-[11px] text-indigo-200/80 font-mono">
                    Unit Plate: {cityPlateNo.trim() || editingUnit.cityPlateNumber || editingUnit.mtopNumber} • {editVehicleCategory}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSaving && setShowConfirmationModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4 text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-amber-900 flex items-start space-x-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Please Review Changes Before Saving</p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Are you sure you want to update this franchise record? This action will save changes to the official TRD Franchise and Driver Registry.
                  </p>
                </div>
              </div>

              {/* Summary Breakdown Grid */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Field</span>
                  <span className="text-[11px] font-bold text-slate-900 uppercase tracking-wider">Updated Information</span>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-semibold text-slate-500 flex items-center space-x-1 shrink-0">
                      <Building2 className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Operator:</span>
                    </span>
                    <span className="font-bold text-slate-900 text-right truncate">
                      {[ownerFirstName, ownerMiddleName, ownerLastName].filter(Boolean).join(' ') || '—'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="font-semibold text-slate-500 flex items-center space-x-1 shrink-0">
                      <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Authorized Driver:</span>
                    </span>
                    <div className="flex items-center space-x-2 text-right truncate">
                      {driverPhoto && (
                        <img
                          src={driverPhoto}
                          alt="Driver"
                          className="h-6 w-6 rounded-lg object-cover border border-emerald-400 shrink-0 shadow-2xs"
                        />
                      )}
                      <span className="font-bold text-slate-900 truncate">
                        {[driverFirstName, driverMiddleName, driverLastName].filter(Boolean).join(' ') || 'No Driver Assigned'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <span className="font-semibold text-slate-500 flex items-center space-x-1 shrink-0">
                      <Navigation className="h-3.5 w-3.5 text-slate-500" />
                      <span>Parada / Route:</span>
                    </span>
                    <span className="font-medium text-slate-800 text-right truncate">
                      {paradaRoute || '—'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-500">Franchise Status:</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono ${editStatus === 'Active'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : editStatus === 'Suspended'
                        ? 'bg-rose-100 text-rose-800 border border-rose-300 font-extrabold'
                        : editStatus === 'Expired'
                          ? 'bg-rose-100 text-rose-800 border border-rose-300'
                          : 'bg-blue-100 text-blue-800 border border-blue-200'
                      }`}>
                      {editStatus}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-500 flex items-center space-x-1">
                      <Receipt className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Official Receipt:</span>
                    </span>
                    <span className="font-mono font-bold text-slate-800 text-right">
                      {receiptNumber || '—'} {amountPaid ? `(₱${amountPaid})` : ''}
                    </span>
                  </div>
                </div>
              </div>

              {/* Confirmation Checkbox */}
              <label className="flex items-start space-x-2.5 p-3 rounded-xl bg-slate-100 border border-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isConfirmedChecked}
                  onChange={(e) => setIsConfirmedChecked(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
                <span className="text-[11px] font-semibold text-slate-800 leading-snug">
                  I confirm that all updated details for Unit <strong>{cityPlateNo.trim() || editingUnit.cityPlateNumber || editingUnit.mtopNumber}</strong> have been verified and authorized for official saving.
                </span>
              </label>

              {/* Modal Actions */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmationModal(false)}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Return to Edit
                </button>

                <button
                  type="button"
                  onClick={handleConfirmFinalSave}
                  disabled={!isConfirmedChecked || isSaving}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all inline-flex items-center space-x-1.5 cursor-pointer ${isConfirmedChecked && !isSaving
                    ? 'bg-[#00ba7c] hover:bg-[#00a36d] text-slate-950 font-black active:scale-[0.98]'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isSaving ? 'Saving Changes...' : 'Yes, Confirm & Update'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Search & Registry Grid Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-5">
        <div className="sticky top-[72px] z-20 bg-white/95 backdrop-blur-md -mx-5 sm:-mx-6 px-5 sm:px-6 py-3.5 -mt-5 sm:-mt-6 rounded-t-3xl border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center space-x-2 text-xs font-bold text-slate-700">
              <Users className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>Driver &amp; Operator Directory</span>
            </div>

            {/* Category Filter Tabs */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('All');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${categoryFilter === 'All'
                  ? 'bg-white text-slate-900 shadow-2xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                All ({totalAll})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('Tricycle');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${categoryFilter === 'Tricycle'
                  ? 'bg-white text-emerald-800 shadow-2xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                Tricycle ({totalTricycles})
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('Pedicab');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${categoryFilter === 'Pedicab'
                  ? 'bg-white text-amber-900 shadow-2xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                Pedicab ({totalPedicabs})
              </button>
            </div>

            {/* Status / Expiration Filter Tabs */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold shrink-0">
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('All');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${statusFilter === 'All'
                  ? 'bg-white text-slate-900 shadow-2xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                All Status
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Active');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${statusFilter === 'Active'
                  ? 'bg-white text-emerald-800 shadow-2xs font-extrabold'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('Expired');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center space-x-1.5 ${statusFilter === 'Expired'
                  ? 'bg-rose-600 text-white shadow-2xs font-extrabold'
                  : 'text-rose-700 hover:text-rose-900'
                  }`}
              >
                <AlertTriangle className="h-3 w-3" />
                <span>Expired Drivers ({totalExpiredDrivers})</span>
              </button>
            </div>
          </div>

          <div className="flex items-center w-full md:w-80">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search by name, plate, contact, route..."
                className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-l-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
              />
            </div>
            <button
              type="button"
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-r-xl text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer shrink-0 border border-indigo-600 shadow-xs"
              title="Search Drivers"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search</span>
            </button>
          </div>
        </div>

        {/* Directory Cards Grid */}
        {filteredFranchises.length === 0 ? (
          <div className="p-12 text-center text-slate-400 text-xs">
            No driver or operator records found matching &ldquo;{searchTerm}&rdquo;
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {paginatedFranchises.map((item) => {
              const isEditingThis = editingUnit?.id === item.id;
              const operatorInitial = (item.operatorName || item.ownerName || 'O').charAt(0).toUpperCase();
              const driverInitial = (item.driverName || 'D').charAt(0).toUpperCase();

              return (
                <div
                  key={item.id}
                  className={`bg-slate-50 rounded-2xl p-4 border transition-all space-y-3 ${isEditingThis
                    ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50/20'
                    : 'border-slate-200/80 hover:border-slate-300 hover:shadow-sm'
                    }`}
                >
                  {/* Card Header: Plate & Category */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-xs text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200 shadow-2xs">
                        {item.cityPlateNumber || item.mtopNumber}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${item.vehicleCategory === 'Pedicab'
                        ? 'bg-blue-100 text-blue-800 border border-blue-200'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}>
                        {item.vehicleCategory === 'Pedicab' ? 'Pedicab' : 'Tricycle'}
                      </span>
                    </div>

                    {item.routeParada && (
                      <span className="text-[10px] text-slate-500 font-semibold truncate max-w-[140px] flex items-center">
                        <Navigation className="h-3 w-3 mr-1 text-slate-400 shrink-0" />
                        <span className="truncate">{item.routeParada}</span>
                      </span>
                    )}
                  </div>

                  {/* Prominent Expired Driver Notice Banner if expired */}
                  {(() => {
                    const isPermitExp = isRecordExpired(item.expirationDate);
                    const isLicenseExp = item.licenseExpiry ? isRecordExpired(item.licenseExpiry) : false;
                    if (!isPermitExp && !isLicenseExp && item.status !== 'Expired') return null;

                    return (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-[11px] font-bold flex items-center justify-between shadow-2xs">
                        <div className="flex items-center space-x-1.5 min-w-0">
                          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 animate-pulse" />
                          <span className="truncate">
                            {isLicenseExp && isPermitExp
                              ? 'DRIVER LICENSE & PERMIT EXPIRED'
                              : isLicenseExp
                                ? 'DRIVER LICENSE EXPIRED'
                                : 'FRANCHISE PERMIT EXPIRED'}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-rose-800 bg-rose-200/80 px-2 py-0.5 rounded font-black shrink-0">
                          {isLicenseExp ? (item.licenseExpiry || 'EXPIRED') : (item.expirationDate || 'EXPIRED')}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Body: Two distinct columns for Operator vs Driver */}
                  <div className="space-y-2.5 text-xs">
                    {/* Operator Box (Clickable for Renewals & Fees History) */}
                    <div
                      onClick={() => setSelectedOperatorHistory({
                        unit: item,
                        operatorName: item.operatorName || item.ownerName || 'Unassigned Operator',
                      })}
                      className="bg-white p-3 rounded-xl border border-indigo-100 hover:border-indigo-300 hover:shadow-md space-y-1.5 shadow-2xs cursor-pointer transition-all group"
                      title="Click to view Operator Renewal & Fees History"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5 text-[11px] font-bold text-indigo-700 uppercase tracking-wide">
                          <Building2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                          <span>Franchise Operator</span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 group-hover:bg-indigo-600 group-hover:text-white px-2 py-0.5 rounded-full transition-colors flex items-center gap-1">
                            <Receipt className="h-2.5 w-2.5" />
                            <span>Fees &amp; Renewals</span>
                          </span>
                          {item.operatorContact && (
                            <span className="text-[10px] font-mono text-slate-500 flex items-center">
                              <Phone className="h-3 w-3 mr-1 text-slate-400" />
                              {item.operatorContact}
                            </span>
                          )}
                          {(item.email || item.gmail) && (
                            <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md flex items-center gap-1" title={item.email || item.gmail}>
                              <Mail className="h-2.5 w-2.5 text-emerald-600" />
                              <span className="truncate max-w-[140px]">{item.email || item.gmail}</span>
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center space-x-2.5 pt-0.5">
                        <div className="h-8 w-8 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 font-black text-xs flex items-center justify-center shrink-0">
                          {operatorInitial}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {item.operatorName || item.ownerName || 'Unassigned Operator'}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {item.residentialAddress || item.operatorAddress || 'No address specified'}
                          </p>
                        </div>
                      </div>
                      {item.operatorAddress && (
                        <p className="text-[10px] text-slate-500 truncate flex items-center pt-1 border-t border-slate-100 mt-1">
                          <MapPin className="h-3 w-3 mr-1 text-slate-400 shrink-0" />
                          <span className="truncate">{item.operatorAddress}</span>
                        </p>
                      )}
                    </div>

                    {/* Driver Box (Clickable for Reports, Violations & Renewals History) */}
                    <div className="space-y-2">
                      <div
                        onClick={() => setSelectedDriverHistory({
                          unit: item,
                          driverName: item.driverName || 'No Driver Assigned',
                          driverPhoto: item.driverPhoto,
                          isArchived: false,
                        })}
                        className="bg-white p-3 rounded-xl border border-emerald-100 hover:border-emerald-300 hover:shadow-md space-y-1.5 shadow-2xs cursor-pointer transition-all group"
                        title="Click to view Driver Reports, Violations & Renewal History"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-1.5 text-[11px] font-bold text-emerald-700 uppercase tracking-wide">
                            <UserCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            <span>Authorized Driver</span>
                          </div>
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 group-hover:bg-emerald-600 group-hover:text-white px-2 py-0.5 rounded-full transition-colors flex items-center gap-1">
                            <History className="h-2.5 w-2.5" />
                            <span>View History</span>
                          </span>
                        </div>
                      <div className="flex items-center space-x-2.5 pt-0.5">
                        {item.driverPhoto ? (
                          <img
                            src={item.driverPhoto}
                            alt={item.driverName}
                            className="h-8 w-8 rounded-xl object-cover border border-emerald-300 shadow-2xs shrink-0"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-black text-xs flex items-center justify-center shrink-0">
                            {driverInitial}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {item.driverName || 'No Driver Assigned'}
                          </p>
                          <div className="flex items-center space-x-1.5 text-[11px] mt-0.5 flex-wrap gap-y-1">
                            {(() => {
                              const isPermitExp = isRecordExpired(item.expirationDate);
                              const isLicenseExp = item.licenseExpiry ? isRecordExpired(item.licenseExpiry) : false;
                              const effectiveStatus = (isPermitExp || isLicenseExp)
                                ? 'Expired'
                                : resolveFranchiseStatus(item.status, item.expirationDate);

                              return (
                                <>
                                  <span className="font-semibold text-slate-500">Status:</span>
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase font-mono border ${effectiveStatus === 'Active'
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                    : effectiveStatus === 'Suspended'
                                      ? 'bg-purple-100 text-purple-800 border-purple-300 font-extrabold'
                                      : 'bg-rose-100 text-rose-800 border-rose-300'
                                    }`}>
                                    {effectiveStatus}
                                  </span>
                                  {isLicenseExp && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-600 text-white uppercase tracking-wider">
                                      License Expired
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                      {item.driverAddress && (
                        <p className="text-[10px] text-slate-500 truncate flex items-center pt-1 border-t border-slate-100 mt-1">
                          <MapPin className="h-3 w-3 mr-1 text-slate-400 shrink-0" />
                          <span className="truncate">{item.driverAddress}</span>
                        </p>
                      )}
                      </div>
                    </div>
                  </div>

                  {/* Action Bar */}
                  <div className="pt-2 border-t border-slate-200/80 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(item)}
                      className={`w-full sm:w-auto inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-[0.98] ${isEditingThis
                        ? 'bg-slate-900 text-white'
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        }`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{isEditingThis ? 'Editing Above' : 'Edit Franchise Record'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Controls — Matching Franchise Records */}
        {filteredFranchises.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="text-slate-500 font-medium">
              Showing <span className="font-bold text-slate-900">{filteredFranchises.length === 0 ? 0 : startIndex + 1}</span> to{' '}
              <span className="font-bold text-slate-900">{endIndex}</span> of{' '}
              <span className="font-bold text-slate-900">{filteredFranchises.length}</span> units
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  className="px-2 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all flex items-center space-x-1 text-xs font-bold"
                  title="First Page"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all flex items-center space-x-1 text-xs font-bold shadow-2xs"
                  title="Previous Page"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Prev</span>
                </button>

                {/* Direct Numbered Page Buttons for Page-by-Page navigation */}
                <div className="flex items-center space-x-1 px-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter(p => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2)
                    .map((pageNum, idx, arr) => {
                      const prevPage = arr[idx - 1];
                      return (
                        <React.Fragment key={pageNum}>
                          {prevPage && pageNum - prevPage > 1 && (
                            <span className="px-1 text-slate-400 font-bold text-xs select-none">...</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setCurrentPage(pageNum)}
                            className={`min-w-8 h-8 px-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${currentPage === pageNum
                              ? 'bg-slate-900 text-white shadow-xs scale-105'
                              : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 hover:border-slate-400'
                              }`}
                          >
                            {pageNum}
                          </button>
                        </React.Fragment>
                      );
                    })}
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all flex items-center space-x-1 text-xs font-bold shadow-2xs"
                  title="Next Page"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages}
                  className="px-2 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all flex items-center space-x-1 text-xs font-bold"
                  title="Last Page"
                >
                  <ChevronsRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── MODAL: DRIVER HISTORY (REPORTS, VIOLATIONS & RENEWALS) ── */}
      {selectedDriverHistory && (() => {
        const { unit, driverName, driverPhoto: histPhoto, isArchived, archivedAt, replacedBy } = selectedDriverHistory;
        const unitPlate = (unit.cityPlateNumber || '').trim().toUpperCase();
        const unitMtop = (unit.mtopNumber || '').trim().toUpperCase();
        const driverLower = driverName.trim().toLowerCase();

        const driverViolations = (violations || []).filter(v => {
          const vPlate = (v.cityPlateNumber || '').trim().toUpperCase();
          const vMtop = (v.mtopNumber || '').trim().toUpperCase();
          const vDriver = (v.driverName || '').trim().toLowerCase();
          const plateMatch = (unitPlate && vPlate === unitPlate) || (unitMtop && vMtop === unitMtop);
          const nameMatch = driverLower && vDriver === driverLower;
          return isArchived ? (plateMatch && nameMatch) : (plateMatch || nameMatch);
        });

        const driverComplaints = (complaints || []).filter(c => {
          const cPlate = (c.cityPlateNumber || '').trim().toUpperCase();
          const cMtop = (c.mtopNumber || '').trim().toUpperCase();
          return (unitPlate && cPlate === unitPlate) || (unitMtop && cMtop === unitMtop);
        });

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fadeIn"
            onClick={() => setSelectedDriverHistory(null)}
          >
            <div
              className="bg-white w-full max-w-2xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  {histPhoto ? (
                    <img src={histPhoto} alt={driverName} className="h-11 w-11 rounded-xl object-cover border border-emerald-400" />
                  ) : (
                    <div className="h-11 w-11 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 font-black text-sm">
                      {driverName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold">{driverName}</h3>
                      {isArchived ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/40">
                          Archived Driver
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                          Active Driver
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      Unit: <span className="font-mono font-bold text-white">{unit.cityPlateNumber || unit.mtopNumber}</span> ({unit.vehicleCategory})
                      {isArchived && archivedAt && ` • Archived ${new Date(archivedAt).toLocaleDateString()}${replacedBy ? ` (Replaced by ${replacedBy})` : ''}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDriverHistory(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-xs">
                {/* Driver Details Card */}
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 space-y-2">
                  <h4 className="font-bold text-emerald-900 flex items-center gap-1.5 text-xs">
                    <UserCheck className="h-4 w-4 text-emerald-600" />
                    <span>Driver Details</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-emerald-700">Full Name</span>
                      <p className="font-bold text-slate-900">{driverName}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-emerald-700">Contact Number</span>
                      <p className="font-mono font-semibold text-slate-800">{unit.driverContact || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-emerald-700">Gmail</span>
                      <p className="font-mono font-semibold text-slate-800">{unit.driverEmail || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-emerald-700">License No.</span>
                      <p className="font-mono font-semibold text-slate-800">{unit.driverLicenseNo || 'Verified'}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-[10px] font-bold uppercase text-emerald-700">Address</span>
                      <p className="font-medium text-slate-800">{unit.driverAddress || '—'}</p>
                    </div>
                  </div>
                </div>

                {/* Summary KPI */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-sky-50 border border-sky-200 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase text-sky-700">Passenger Reports</span>
                    <p className="text-lg font-black text-sky-900">{driverComplaints.length}</p>
                  </div>
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase text-rose-700">Violations</span>
                    <p className="text-lg font-black text-rose-900">{driverViolations.length}</p>
                  </div>
                </div>

                {/* 1. Passenger Reports */}
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-sky-600" />
                    <span>Passenger Reports ({driverComplaints.length})</span>
                  </h4>
                  {driverComplaints.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-200">
                      No passenger reports recorded.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {driverComplaints.map(c => (
                        <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-sky-800">{c.issueType}</p>
                            <p className="text-[11px] text-slate-600 mt-0.5">{c.description}</p>
                            <p className="text-[10px] text-slate-400 mt-1 font-mono">Date: {c.incidentDate}</p>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 shrink-0">
                            {c.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Violations */}
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
                    <span>Violations &amp; Citations ({driverViolations.length})</span>
                  </h4>
                  {driverViolations.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-200">
                      No violation citations recorded.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {driverViolations.map(v => (
                        <div key={v.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-rose-700">{v.violationType}</p>
                            <p className="text-[11px] text-slate-600 mt-0.5">
                              Fine: ₱{(Number(v.fineAmount) || 0).toFixed(2)} • Enforcer: {v.enforcerName || 'TRD'}
                            </p>
                            <p className="text-[10px] text-slate-400 mt-1 font-mono">Date: {v.dateSubmitted}</p>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 shrink-0">
                            {v.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Driver Change / Archived Drivers History (Inside Driver Modal) */}
                {(() => {
                  const plateKey = (unit.cityPlateNumber || unit.mtopNumber || '').trim().toUpperCase();
                  const localArchived = archivedDriversMap[plateKey] || [];
                  const historyArchived: ArchivedDriverRecord[] = (unit.nameChangeHistory || [])
                    .filter(h => h.previousDriverName && h.previousDriverName !== unit.driverName)
                    .map(h => ({
                      id: h.id,
                      driverName: h.previousDriverName,
                      archivedAt: h.changedAt,
                      replacedBy: h.newDriverName,
                    }));
                  const seenNames = new Set<string>();
                  const combinedArchived = [...localArchived, ...historyArchived].filter(a => {
                    const key = a.driverName.trim().toLowerCase();
                    if (!key || seenNames.has(key)) return false;
                    seenNames.add(key);
                    return true;
                  });

                  return (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                        <History className="h-4 w-4 text-amber-600" />
                        <span>Driver Change History ({combinedArchived.length})</span>
                      </h4>
                      {combinedArchived.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-200">
                          No previous driver changes recorded yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {combinedArchived.map((arch) => (
                            <div
                              key={arch.id}
                              onClick={() => setSelectedDriverHistory({
                                unit,
                                driverName: arch.driverName,
                                driverPhoto: arch.driverPhoto,
                                isArchived: true,
                                archivedAt: arch.archivedAt,
                                replacedBy: arch.replacedBy,
                              })}
                              className="p-3 rounded-xl bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200 flex items-start justify-between gap-2 cursor-pointer transition-colors"
                            >
                              <div>
                                <p className="font-bold text-amber-950">
                                  Previous: {arch.driverName}{arch.replacedBy ? ` → ${arch.replacedBy}` : ''}
                                </p>
                                {arch.driverAddress && (
                                  <p className="text-[10px] text-amber-900/80 mt-0.5">
                                    Address: <strong>{arch.driverAddress}</strong>
                                  </p>
                                )}
                              </div>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                {new Date(arch.archivedAt).toLocaleDateString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── MODAL: OPERATOR HISTORY (RENEWALS & FEES PAID ONLY) ── */}
      {selectedOperatorHistory && (() => {
        const { unit, operatorName } = selectedOperatorHistory;
        const paymentTransactions = (unit.transactionHistory || []).filter(
          t => t.type === 'Renewal' || t.type === 'Registration' || t.type === 'Fee Payment' || t.amountPaid || t.orNumber
        );

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-fadeIn"
            onClick={() => setSelectedOperatorHistory(null)}
          >
            <div
              className="bg-white w-full max-w-xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-indigo-950 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300 font-black">
                    <Receipt className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">{operatorName}</h3>
                    <p className="text-[11px] text-indigo-200">
                      Operator Renewals &amp; Fees History • Unit <span className="font-mono font-bold text-white">{unit.cityPlateNumber || unit.mtopNumber}</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOperatorHistory(null)}
                  className="p-1.5 text-indigo-300 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
                {/* Operator Details Card */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                    <Building2 className="h-4 w-4 text-indigo-600" />
                    <span>Operator Details</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-500">Full Name</span>
                      <p className="font-bold text-slate-900">{operatorName}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-500">Age</span>
                      <p className="font-mono font-semibold text-slate-800">{unit.age || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-500">Contact Number</span>
                      <p className="font-mono font-semibold text-slate-800">{unit.operatorContact || unit.ownerContact || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-500">Gmail</span>
                      <p className="font-mono font-semibold text-slate-800">{unit.operatorEmail || unit.email || unit.gmail || '—'}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Residential Address</span>
                      <p className="font-medium text-slate-800">{unit.residentialAddress || unit.operatorAddress || '—'}</p>
                    </div>
                  </div>
                </div>

                {/* Latest Official Receipt Summary */}
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-indigo-600">OR / Receipt No.</span>
                    <p className="font-mono font-bold text-slate-900">{unit.orNumber || unit.receiptNumber || '—'}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-indigo-600">Amount Paid</span>
                    <p className="font-mono font-bold text-emerald-700">
                      {unit.amountPaid ? `₱${Number(unit.amountPaid).toFixed(2)}` : '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-indigo-600">Payment Date</span>
                    <p className="font-mono font-semibold text-slate-800">{unit.paymentDate || unit.registrationDate || '—'}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-indigo-600">Next Expiry</span>
                    <p className="font-mono font-semibold text-slate-800">{unit.expirationDate || '—'}</p>
                  </div>
                </div>

                {/* Renewals & Fee Payments Log */}
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-indigo-600" />
                    <span>Renewals &amp; Fees Paid ({paymentTransactions.length || 1})</span>
                  </h4>
                  {paymentTransactions.length > 0 ? (
                    <div className="space-y-2">
                      {paymentTransactions.map(tx => (
                        <div key={tx.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-indigo-900">{tx.type}</p>
                            <p className="text-[11px] text-slate-600 mt-0.5">{tx.description}</p>
                            {(tx.orNumber || tx.amountPaid) && (
                              <p className="text-[10px] font-mono text-emerald-700 font-bold mt-1">
                                {tx.orNumber ? `OR: ${tx.orNumber}` : ''} {tx.amountPaid ? `• ₱${Number(tx.amountPaid).toFixed(2)}` : ''}
                              </p>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">{tx.date}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                      Initial Franchise Registration / Renewal recorded on <strong className="font-mono">{unit.paymentDate || unit.registrationDate || '—'}</strong>
                      {unit.amountPaid ? ` — Amount Paid: ₱${Number(unit.amountPaid).toFixed(2)}` : ''}.
                    </div>
                  )}
                </div>

                {/* Operator Change History */}
                {(() => {
                  const plateKey = (unit.cityPlateNumber || unit.mtopNumber || '').trim().toUpperCase();
                  const localOpHistory = archivedOperatorsMap[plateKey] || [];
                  const opChanges = (unit.nameChangeHistory || []).filter(
                    h => h.previousOperatorName && h.newOperatorName && h.previousOperatorName.trim().toLowerCase() !== h.newOperatorName.trim().toLowerCase()
                  );
                  const opEditTxs = (unit.transactionHistory || []).filter(
                    t => t.type === 'Operator Change' || t.type === 'Information Edit'
                  );
                  const totalHistoryCount = localOpHistory.length + opChanges.length + opEditTxs.length;

                  return (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                        <History className="h-4 w-4 text-amber-600" />
                        <span>Operator Change History ({totalHistoryCount})</span>
                      </h4>
                      {totalHistoryCount === 0 ? (
                        <p className="text-[11px] text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-200">
                          No operator changes recorded yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {localOpHistory.map(arch => (
                            <div key={arch.id} className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-bold text-amber-950">
                                  Previous: {arch.operatorName} → {arch.replacedBy}
                                </p>
                                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                  {new Date(arch.changedAt).toLocaleDateString()}
                                </span>
                              </div>
                              <div className="text-[10px] text-amber-900/80 flex flex-wrap gap-x-3 gap-y-0.5">
                                {arch.age && <span>Age: <strong>{arch.age}</strong></span>}
                                {arch.operatorContact && <span>Contact: <strong className="font-mono">{arch.operatorContact}</strong></span>}
                                {arch.gmail && <span>Gmail: <strong className="font-mono">{arch.gmail}</strong></span>}
                                {arch.residentialAddress && <span>Address: <strong>{arch.residentialAddress}</strong></span>}
                              </div>
                            </div>
                          ))}
                          {opChanges.map(ch => (
                            <div key={ch.id} className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-amber-950">
                                  {ch.previousOperatorName} → {ch.newOperatorName}
                                </p>
                                {ch.changedBy && (
                                  <p className="text-[10px] text-amber-700 mt-0.5">
                                    Updated by: {ch.changedBy}
                                  </p>
                                )}
                              </div>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                {new Date(ch.changedAt).toLocaleDateString()}
                              </span>
                            </div>
                          ))}
                          {opEditTxs.map(tx => (
                            <div key={tx.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-slate-800">{tx.type}</p>
                                <p className="text-[11px] text-slate-600 mt-0.5">{tx.description}</p>
                              </div>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">{tx.date}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
