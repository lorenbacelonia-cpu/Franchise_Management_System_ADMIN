import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useFranchise } from '../../context/FranchiseContext';
import type { FranchiseRecord, FranchiseTransactionItem } from '../../types';
import {
  Users,
  Search,
  QrCode,
  CheckCircle2,
  Trash2,
  X,
  Printer,
  FileDown,
  ExternalLink,
  Globe,
  Eye,
  History,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Car,
  Receipt,
  Loader2,
  User
} from 'lucide-react';
import { AdminPasscodeModal } from '../AdminPasscodeModal';
import { buildPermanentQrPayload, formatExpDate, getDefaultFareMatrix, resolveFranchiseStatus, isRecordExpired } from '../../utils/fareUtils';
import { downloadFranchiseDocx } from '../../utils/docxExport';
import { generateQrDataUrl, getSvgQrDataUrl } from '../../utils/qrGenerator';

export const FranchiseRecordsModal: React.FC = () => {
  const {
    activeModule,
    franchises,
    deleteFranchise,
    activityLogs,
    violations,
  } = useFranchise();

  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | 'Tricycle' | 'Pedicab'>('All');
  const [notification, setNotification] = useState<string | null>(null);
  const [franchiseToDelete, setFranchiseToDelete] = useState<FranchiseRecord | null>(null);

  // Pagination states (strictly 7 records/drivers per page)
  const pageSize = 7;
  const [currentPage, setCurrentPage] = useState<number>(1);

  // View Details & Previous Transaction History state
  const [viewDetailsRecord, setViewDetailsRecord] = useState<FranchiseRecord | null>(null);

  // Inline Action States (all actions happen right on this page without moving to another portal)
  const [inlineQrUnitId, setInlineQrUnitId] = useState<string | null>(null);
  const [isExportingDocx, setIsExportingDocx] = useState(false);

  // Refs for smooth scroll-up to details view
  const detailsRef = useRef<HTMLDivElement>(null);
  const qrRef = useRef<HTMLDivElement>(null);

  // Auto-scroll up to view details when requested from the table below
  useEffect(() => {
    if (viewDetailsRecord) {
      const timer = setTimeout(() => {
        if (detailsRef.current) {
          detailsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [viewDetailsRecord]);

  useEffect(() => {
    if (inlineQrUnitId) {
      const timer = setTimeout(() => {
        if (qrRef.current) {
          qrRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [inlineQrUnitId]);

  if (activeModule !== 'franchise_records') return null;

  // ── Helper: Resolve payment purpose for previous transaction ──
  const getPaymentPurpose = (tx: FranchiseTransactionItem): string => {
    if (tx.paymentPurpose) return tx.paymentPurpose;
    if (tx.details?.paymentPurpose) return tx.details.paymentPurpose;
    if (tx.type === 'Registration') return 'New Franchise Registration & Conveyance Permit Fee';
    if (tx.type === 'Renewal') return 'Annual Franchise Permit Renewal Fee';
    if (tx.type === 'Fee Payment') return 'Traffic Citation Settlement Fine';
    if (tx.type === 'Driver Change' || tx.type === 'Operator Change') return 'Driver Assignment Amendment Fee';
    if (/suspend/i.test(tx.description) || /suspend/i.test(tx.type)) return 'N/A - Administrative Sanction (Driver Suspension)';
    if (tx.type === 'Status Update') return 'Administrative Status Update';
    return 'Municipal Conveyance Service Fee';
  };

  // ── Helper: Retrieve / synthesize complete previous transaction history for Driver/Operator ──
  const getRecordTransactions = (rec: FranchiseRecord): FranchiseTransactionItem[] => {
    const txs: FranchiseTransactionItem[] = [];
    const seen = new Set<string>();

    const addTx = (item: FranchiseTransactionItem) => {
      const key = `${item.type}-${item.date}-${item.description}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        txs.push(item);
      }
    };

    // 1. Existing stored transaction history on record
    if (rec.transactionHistory && Array.isArray(rec.transactionHistory)) {
      rec.transactionHistory.forEach((t) => addTx(t));
    }

    // 2. Initial Registration transaction with amount and payment purpose
    const hasReg = txs.some((t) => t.type === 'Registration');
    if (!hasReg) {
      const standardFee = rec.vehicleCategory === 'Pedicab' ? 250 : 450;
      const regAmount = rec.amountPaid !== undefined && rec.amountPaid !== null && Number(rec.amountPaid) > 0
        ? Number(rec.amountPaid)
        : standardFee;
      addTx({
        id: `reg-${rec.id}`,
        type: 'Registration',
        description: `Official registration for ${rec.vehicleCategory} (Driver: ${rec.driverName}, Operator: ${rec.operatorName || rec.ownerName || '—'})`,
        date: rec.registrationDate || rec.paymentDate || '2026-01-01',
        processedBy: 'TRD Records Officer',
        applicationNo: rec.applicationNo || '—',
        orNumber: rec.receiptNumber || rec.orNumber || '—',
        amountPaid: regAmount,
        paymentPurpose: 'New Franchise Registration & Conveyance Permit Fee',
      });
    }

    // 3. Name change history (Driver / Operator updates)
    if (rec.nameChangeHistory && rec.nameChangeHistory.length > 0) {
      rec.nameChangeHistory.forEach((nc) => {
        addTx({
          id: nc.id,
          type: 'Driver Change',
          description: `Driver updated to "${nc.newDriverName}" (Previous: "${nc.previousDriverName}"). Operator: "${nc.newOperatorName}".`,
          date: nc.changedAt,
          processedBy: nc.changedBy || 'TRD Admin',
          amountPaid: 0,
          paymentPurpose: 'Driver Assignment Amendment',
        });
      });
    }

    // 4. Audit Suspensions for this driver / plate:
    const plateKey = (rec.cityPlateNumber || rec.mtopNumber || '').trim();

    // a) From persistent multiple violation sanctions
    try {
      const rawSanctions = localStorage.getItem('tabaco_trd_multiple_violation_sanctions_v2');
      if (rawSanctions) {
        const sanctionsMap = JSON.parse(rawSanctions);
        const sanction = sanctionsMap[plateKey];
        if (sanction && (sanction.sanctionStatus === 'Suspended' || sanction.lastUpdated)) {
          addTx({
            id: `sanction-${rec.id}-${sanction.lastUpdated || 'active'}`,
            type: 'Status Update',
            description: `Administrative Suspension: Driver ${rec.driverName} placed on ${sanction.suspensionDuration || '15 Days'} suspension. Reason: ${sanction.sanctionReason || 'Repeated / Excessive Violations'}. Operating privileges revoked.`,
            date: sanction.lastUpdated || rec.registrationDate || new Date().toISOString(),
            processedBy: sanction.updatedBy || 'TRD Admin',
            amountPaid: 0,
            paymentPurpose: 'N/A - Administrative Sanction (Driver Suspension)',
          });
        }
      }
    } catch {}

    // b) From Admin Activity Logs: check any logs where this plate was suspended
    if (activityLogs && Array.isArray(activityLogs)) {
      activityLogs.forEach((log) => {
        const text = `${log.action} ${log.details || ''}`.toLowerCase();
        if (plateKey && text.includes(plateKey.toLowerCase()) && text.includes('suspend')) {
          addTx({
            id: `act-log-${log.id}`,
            type: 'Status Update',
            description: `Administrative Suspension: Driver ${rec.driverName} placed on suspension. ${log.details || log.action}.`,
            date: log.createdAt || new Date().toISOString(),
            processedBy: log.adminName || 'TRD Admin',
            amountPaid: 0,
            paymentPurpose: 'N/A - Administrative Sanction (Driver Suspension)',
          });
        }
      });
    }

    // c) If record status or availability is currently Suspended:
    const isCurrentlySuspended = rec.status === 'Suspended' || /suspend/i.test(rec.availability || '');
    const hasSuspensionTx = txs.some((t) => t.type === 'Status Update' && /suspend/i.test(t.description));
    if (isCurrentlySuspended && !hasSuspensionTx) {
      addTx({
        id: `status-suspended-${rec.id}`,
        type: 'Status Update',
        description: `Administrative Suspension: Driver ${rec.driverName} officially placed on suspension. Operating privileges revoked due to violation sanction.`,
        date: rec.registrationDate || new Date().toISOString(),
        processedBy: 'TRD Admin',
        amountPaid: 0,
        paymentPurpose: 'N/A - Administrative Sanction (Driver Suspension)',
      });
    }

    // 5. Settled violations fines (if any recorded and paid for this unit)
    if (violations && Array.isArray(violations)) {
      violations
        .filter((v) => {
          const vPlate = (v.cityPlateNumber || v.mtopNumber || '').trim().toLowerCase();
          return vPlate && (vPlate === plateKey.toLowerCase() || (rec.mtopNumber && vPlate === rec.mtopNumber.toLowerCase())) && v.status === 'Settled';
        })
        .forEach((v) => {
          addTx({
            id: `viol-${v.id}`,
            type: 'Fee Payment',
            description: `Traffic Citation Settlement: ${v.violationType} (Location: ${v.location || 'Tabaco City'})`,
            date: v.dateSubmitted || new Date().toISOString(),
            processedBy: v.enforcerName || 'TRD Traffic Division',
            amountPaid: v.fineAmount,
            paymentPurpose: 'Traffic Citation Settlement Fine',
          });
        });
    }

    // Sort chronologically descending (latest transaction first)
    return txs.sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
  };

  // ── Totals Calculation: Total of all units, separated for Pedicab and Tricycle ──
  const totalAll = franchises.length;
  const totalTricycles = franchises.filter(f => f.vehicleCategory === 'Tricycle').length;
  const totalPedicabs = franchises.filter(f => f.vehicleCategory === 'Pedicab').length;

  const isFranchiseOrDriverExpired = (f: FranchiseRecord) => {
    return resolveFranchiseStatus(f.status, f.expirationDate) === 'Expired' ||
      isRecordExpired(f.expirationDate) ||
      (f.licenseExpiry ? isRecordExpired(f.licenseExpiry) : false);
  };

  const activeTricycles = franchises.filter(f => f.vehicleCategory === 'Tricycle' && !isFranchiseOrDriverExpired(f) && f.status === 'Active').length;
  const activePedicabs = franchises.filter(f => f.vehicleCategory === 'Pedicab' && !isFranchiseOrDriverExpired(f) && f.status === 'Active').length;
  const pendingTricycles = franchises.filter(f => f.vehicleCategory === 'Tricycle' && !isFranchiseOrDriverExpired(f) && (f.status === 'Pending Renewal' || f.status === 'Under Review')).length;
  const pendingPedicabs = franchises.filter(f => f.vehicleCategory === 'Pedicab' && !isFranchiseOrDriverExpired(f) && (f.status === 'Pending Renewal' || f.status === 'Under Review')).length;
  const expiredTricycles = franchises.filter(f => f.vehicleCategory === 'Tricycle' && isFranchiseOrDriverExpired(f)).length;
  const expiredPedicabs = franchises.filter(f => f.vehicleCategory === 'Pedicab' && isFranchiseOrDriverExpired(f)).length;

  const filtered = franchises.filter(f => {
    if (categoryFilter !== 'All' && f.vehicleCategory !== categoryFilter) {
      return false;
    }
    const matchesSearch = !search ||
      f.mtopNumber.toLowerCase().includes(search.toLowerCase()) ||
      (f.cityPlateNumber || '').toLowerCase().includes(search.toLowerCase()) ||
      (f.vehicleCategory || '').toLowerCase().includes(search.toLowerCase()) ||
      (f.applicationNo || '').toLowerCase().includes(search.toLowerCase()) ||
      (f.ownerName || '').toLowerCase().includes(search.toLowerCase()) ||
      (f.operatorName || '').toLowerCase().includes(search.toLowerCase()) ||
      f.driverName.toLowerCase().includes(search.toLowerCase()) ||
      (f.gmail || '').toLowerCase().includes(search.toLowerCase()) ||
      (f.email || '').toLowerCase().includes(search.toLowerCase()) ||
      (f.status || '').toLowerCase().includes(search.toLowerCase());
    return matchesSearch;
  });

  // Table pagination logic (max 100 per page)
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, filtered.length);
  const paginatedRecords = filtered.slice(startIndex, endIndex);

  const handleExecuteSearch = (customVal?: string) => {
    const val = typeof customVal === 'string' ? customVal : searchInput;
    setSearch(val.trim());
    setCurrentPage(1);
  };

  const inlineQrUnit = franchises.find(f => f.id === inlineQrUnitId) || null;
  const inlineQrPayload = inlineQrUnit ? buildPermanentQrPayload(inlineQrUnit) : '';
  const [inlineQrDataUrl, setInlineQrDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (inlineQrPayload) {
      generateQrDataUrl(inlineQrPayload, 280).then((dataUrl) => {
        if (active) setInlineQrDataUrl(dataUrl);
      });
    } else {
      setInlineQrDataUrl('');
    }
    return () => {
      active = false;
    };
  }, [inlineQrPayload]);

  // ── Print Feature: Pure Plain Text Table Layout Only (No Design) ──
  const handlePrintFranchiseRecords = () => {
    const reportDate = new Date().toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Please allow popups to print the official franchise records.');
      return;
    }

    const tricycleRecords = franchises.filter(f => f.vehicleCategory === 'Tricycle');
    const pedicabRecords = franchises.filter(f => f.vehicleCategory === 'Pedicab');

    // Pure plain text table row with all driver registration fields
    const formatTableRow = (f: FranchiseRecord, index: number) => {
      const driverFullName = [f.driverFirstName, f.driverMiddleName, f.driverLastName].filter(Boolean).join(' ') || f.driverName || '—';
      const operatorFullName = [f.operatorFirstName || f.ownerFirstName, f.operatorMiddleName || f.ownerMiddleName, f.operatorLastName || f.ownerLastName].filter(Boolean).join(' ') || f.operatorName || f.ownerName || '—';
      const driverAddr = f.driverAddress || 'Tabaco City';
      const contact = [f.operatorContact || f.ownerContact, f.gmail || f.email].filter(Boolean).join(' / ') || '—';
      const operatorAddr = f.operatorAddress || f.residentialAddress || f.ownerAddress || 'Tabaco City';
      const modelColor = `${f.modelMake || f.makeModel || (f.vehicleCategory === 'Pedicab' ? 'Pedicab' : 'TMX 125')} / ${f.color || 'Standard'}`;
      const route = f.routeParada || 'Tabaco City Line';
      const orNo = f.receiptNumber || f.orNumber || '—';
      const fee = f.amountPaid ? (typeof f.amountPaid === 'number' ? `₱${f.amountPaid.toFixed(2)}` : `₱${f.amountPaid}`) : (f.vehicleCategory === 'Pedicab' ? '₱250.00' : '₱450.00');
      const regDate = f.registrationDate || f.paymentDate || '—';
      const expDate = f.expirationDate || 'N/A';
      const status = f.status || 'Active';

      return `
        <tr>
          <td style="border: 1px solid #000; padding: 2px; text-align: center;">${index + 1}</td>
          <td style="border: 1px solid #000; padding: 2px; font-weight: bold; font-family: monospace;">${f.cityPlateNumber || f.mtopNumber}</td>
          <td style="border: 1px solid #000; padding: 2px; text-align: center; font-family: monospace;">${f.applicationNo || '—'}</td>
          <td style="border: 1px solid #000; padding: 2px; font-weight: bold;">${driverFullName}</td>
          <td style="border: 1px solid #000; padding: 2px;">${driverAddr}</td>
          <td style="border: 1px solid #000; padding: 2px;">${operatorFullName}</td>
          <td style="border: 1px solid #000; padding: 2px; font-family: monospace;">${contact}</td>
          <td style="border: 1px solid #000; padding: 2px;">${operatorAddr}</td>
          <td style="border: 1px solid #000; padding: 2px;">${modelColor}</td>
          <td style="border: 1px solid #000; padding: 2px;">${route}</td>
          <td style="border: 1px solid #000; padding: 2px; font-family: monospace; text-align: center;">${orNo}</td>
          <td style="border: 1px solid #000; padding: 2px; font-family: monospace; text-align: right;">${fee}</td>
          <td style="border: 1px solid #000; padding: 2px; font-family: monospace; text-align: center;">${regDate}</td>
          <td style="border: 1px solid #000; padding: 2px; font-family: monospace; text-align: center;">${expDate}</td>
          <td style="border: 1px solid #000; padding: 2px; text-align: center; font-weight: bold;">${status}</td>
        </tr>
      `;
    };

    const tricycleTableHtml = tricycleRecords.length > 0
      ? tricycleRecords.map((f, i) => formatTableRow(f, i)).join('')
      : `<tr><td colspan="16" style="border: 1px solid #000; padding: 8px; text-align: center;">No registered Tricycle units on record.</td></tr>`;

    const pedicabTableHtml = pedicabRecords.length > 0
      ? pedicabRecords.map((f, i) => formatTableRow(f, i)).join('')
      : `<tr><td colspan="16" style="border: 1px solid #000; padding: 8px; text-align: center;">No registered Pedicab units on record.</td></tr>`;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Franchise & Driver Registry Table Printout - Tabaco City TRD</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 6mm;
          }
          * {
            box-sizing: border-box;
          }
          body {
            font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
            color: #000000;
            background: #ffffff;
            margin: 0;
            padding: 4px;
            font-size: 7.5px;
            line-height: 1.25;
          }
          h1, h2, h3, p {
            margin: 0;
            padding: 0;
          }
          .title-header {
            text-align: center;
            border-bottom: 2px solid #000000;
            padding-bottom: 4px;
            margin-bottom: 6px;
          }
          .title-header h1 {
            font-size: 12px;
            text-transform: uppercase;
            font-weight: bold;
          }
          .title-header h2 {
            font-size: 10px;
            font-weight: bold;
            margin-top: 1px;
          }
          .title-header p {
            font-size: 8px;
            margin-top: 1px;
          }
          
          /* TOTAL OF ALL UNITS BUT SEPARATE FOR TRICYCLE AND PEDICAB */
          .totals-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 6px;
            font-size: 8px;
          }
          .totals-table th, .totals-table td {
            border: 1px solid #000000;
            padding: 2.5px 5px;
            text-align: left;
          }
          .totals-table th {
            background: #ffffff;
            font-weight: bold;
          }
          
          .section-title {
            font-size: 9px;
            font-weight: bold;
            text-transform: uppercase;
            border-bottom: 1px solid #000000;
            padding-bottom: 2px;
            margin: 6px 0 3px 0;
            display: flex;
            justify-content: space-between;
          }
          
          table.registry-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 6px;
            font-size: 6.8px;
            table-layout: fixed;
          }
          table.registry-table th, table.registry-table td {
            border: 1px solid #000000;
            padding: 2px 2px;
            text-align: left;
            vertical-align: top;
            word-break: break-word;
            overflow-wrap: break-word;
          }
          table.registry-table th {
            background: #ffffff;
            font-weight: bold;
            text-transform: uppercase;
            font-size: 6.5px;
          }
          thead {
            display: table-header-group;
          }
          tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .page-break {
            page-break-after: always;
            break-after: page;
            height: 0;
            margin: 0;
            padding: 0;
          }

          .signatures {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 30px;
            margin-top: 14px;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .sign-box {
            text-align: center;
            border-top: 1px solid #000000;
            padding-top: 3px;
            font-size: 8px;
          }
        </style>
      </head>
      <body>
        <div class="title-header">
          <h1>Republic of the Philippines</h1>
          <h2>City Government of Tabaco • Transportation Regulation Division (TRD)</h2>
          <p><strong>Official Franchise &amp; Driver Master Registry Table</strong></p>
          <p>Date Printed: ${reportDate}</p>
        </div>

        <!-- TOTAL OF ALL BUT SEPARATE FOR TRICYCLE AND PEDICAB TABLE -->
        <table class="totals-table">
          <tr>
            <th style="width: 25%;">TOTAL OF ALL UNITS:</th>
            <td style="font-weight: bold;" colspan="3">${totalAll} Registered Units</td>
          </tr>
          <tr>
            <th style="width: 25%;">TOTAL TRICYCLES:</th>
            <td style="width: 25%; font-weight: bold;">${totalTricycles} (Active: ${activeTricycles}, Pending: ${pendingTricycles}, Expired: ${expiredTricycles})</td>
            <th style="width: 25%;">TOTAL PEDICABS:</th>
            <td style="width: 25%; font-weight: bold;">${totalPedicabs} (Active: ${activePedicabs}, Pending: ${pendingPedicabs}, Expired: ${expiredPedicabs})</td>
          </tr>
        </table>

        <!-- ════════ SECTION 1: TRICYCLE REGISTRY TABLE ════════ -->
        <div class="section-title">
          <span>I. TRICYCLE MASTER REGISTRY TABLE</span>
          <span>TOTAL: ${totalTricycles} UNITS</span>
        </div>
        <table class="registry-table">
          <thead>
            <tr>
              <th style="width: 2%; text-align: center;">#</th>
              <th style="width: 7%;">Plate/MTOP</th>
              <th style="width: 7%; text-align: center;">App No.</th>
              <th style="width: 10%;">Driver Name</th>
              <th style="width: 12%;">Driver Address</th>
              <th style="width: 12%;">Operator</th>
              <th style="width: 7%;">Contact</th>
              <th style="width: 9%;">Operator Address</th>
              <th style="width: 8%;">Make/Model/Color</th>
              <th style="width: 7%;">Route</th>
              <th style="width: 5%; text-align: center;">OR No.</th>
              <th style="width: 4%; text-align: right;">Fee</th>
              <th style="width: 4%; text-align: center;">Reg Date</th>
              <th style="width: 5%; text-align: center;">Permit Expiry</th>
              <th style="width: 5%; text-align: center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${tricycleTableHtml}
          </tbody>
        </table>

        <!-- Page Break: Page by Page separation between categories -->
        <div class="page-break"></div>

        <!-- ════════ SECTION 2: PEDICAB REGISTRY TABLE ════════ -->
        <div class="section-title">
          <span>II. PEDICAB MASTER REGISTRY TABLE</span>
          <span>TOTAL: ${totalPedicabs} UNITS</span>
        </div>
        <table class="registry-table">
          <thead>
            <tr>
              <th style="width: 2%; text-align: center;">#</th>
              <th style="width: 7%;">Body No.</th>
              <th style="width: 7%; text-align: center;">App No.</th>
              <th style="width: 10%;">Driver Name</th>
              <th style="width: 12%;">Driver Address</th>
              <th style="width: 12%;">Operator</th>
              <th style="width: 7%;">Contact</th>
              <th style="width: 9%;">Operator Address</th>
              <th style="width: 8%;">Make/Model/Color</th>
              <th style="width: 7%;">Route</th>
              <th style="width: 5%; text-align: center;">OR No.</th>
              <th style="width: 4%; text-align: right;">Fee</th>
              <th style="width: 4%; text-align: center;">Reg Date</th>
              <th style="width: 5%; text-align: center;">Permit Expiry</th>
              <th style="width: 5%; text-align: center;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${pedicabTableHtml}
          </tbody>
        </table>

        <!-- Official Signatures -->
        <div class="signatures">
          <div class="sign-box">
            <strong>TRD Chief Records Officer</strong><br/>
            <span>Transportation Regulation Division</span>
          </div>
          <div class="sign-box">
            <strong>Hon. City Mayor</strong><br/>
            <span>City Government of Tabaco</span>
          </div>
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `);

    printWindow.document.close();
  };

  const handleToggleInlineQr = (franchiseId: string) => {
    setInlineQrUnitId(prev => (prev === franchiseId ? null : franchiseId));
  };

  const handleDownloadDocx = async () => {
    if (!inlineQrUnit) return;
    setIsExportingDocx(true);
    try {
      await downloadFranchiseDocx(inlineQrUnit, inlineQrDataUrl);
      setNotification(`Downloaded Word document badge for unit ${inlineQrUnit.mtopNumber}.`);
      setTimeout(() => setNotification(null), 4000);
    } catch (err: any) {
      setNotification(`Error exporting Word: ${err?.message || 'Please retry.'}`);
      setTimeout(() => setNotification(null), 4000);
    } finally {
      setIsExportingDocx(false);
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

      {/* INLINE PANEL 1: Live QR Preview, Download Word & Print 1-Page Badge (No moving to QR Scanner portal!) */}
      {inlineQrUnit && (
        <div ref={qrRef} className="bg-white rounded-3xl p-6 border-2 border-emerald-500/40 shadow-md space-y-4 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center space-x-2.5">
              <QrCode className="h-5 w-5 text-emerald-600" />
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Inline QR Code Badge Preview — Unit {inlineQrUnit.mtopNumber}
                </h4>
                <p className="text-[11px] text-slate-500">
                  Operator: {inlineQrUnit.operatorName} • Driver: {inlineQrUnit.driverName} • Route: {inlineQrUnit.routeParada}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInlineQrUnitId(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
            <div className="flex flex-col items-center justify-center bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3">
              {inlineQrDataUrl ? (
                <img
                  src={inlineQrDataUrl}
                  alt={`Official QR Badge for Unit ${inlineQrUnit.mtopNumber}`}
                  className="w-44 h-44 object-contain bg-white p-2.5 rounded-xl border border-slate-200 shadow-xs"
                  onError={async (e) => {
                    if (inlineQrPayload) {
                      const svgData = await getSvgQrDataUrl(inlineQrPayload, 280);
                      if (svgData) (e.target as HTMLImageElement).src = svgData;
                    }
                  }}
                />
              ) : (
                <div className="w-44 h-44 flex flex-col items-center justify-center bg-white rounded-xl border border-slate-200 text-slate-400 space-y-2">
                  <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
                  <span className="text-[11px] font-semibold text-slate-500">Loading QR Badge...</span>
                </div>
              )}
              <span className="text-xs font-mono font-bold text-slate-900">
                UNIT ID: {inlineQrUnit.mtopNumber}
              </span>
            </div>

            <div className="space-y-4">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center space-x-1.5 text-emerald-800 font-bold">
                  <Globe className="h-4 w-4 text-emerald-600" />
                  <span>Universal Google Lens &amp; Camera Scan Link</span>
                </div>
                <div className="flex items-center space-x-2 bg-white p-2 rounded-lg border border-slate-200">
                  <input
                    type="text"
                    readOnly
                    value={inlineQrPayload}
                    className="text-[10px] font-mono text-slate-700 bg-transparent flex-1 outline-none"
                  />
                  <a
                    href={inlineQrPayload}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center space-x-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold px-2.5 py-1 rounded-md shrink-0"
                  >
                    <span>Test Link</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isExportingDocx}
                  onClick={handleDownloadDocx}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center space-x-2 cursor-pointer shadow-xs"
                >
                  <FileDown className="h-4 w-4" />
                  <span>{isExportingDocx ? 'Generating...' : 'Download Word (.docx)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center space-x-2 cursor-pointer shadow-xs"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print / Save PDF (1-Page)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW DETAILS MODAL: Full Driver/Operator Profile & Previous Transaction History */}
      {viewDetailsRecord && (
        <div ref={detailsRef} className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden animate-fadeIn space-y-4">
          <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="h-9 w-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Eye className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <h4 className="text-sm font-bold font-mono">
                    Unit {viewDetailsRecord.cityPlateNumber || viewDetailsRecord.mtopNumber}
                  </h4>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${viewDetailsRecord.vehicleCategory === 'Pedicab'
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/30'
                    : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                    }`}>
                    {viewDetailsRecord.vehicleCategory}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${viewDetailsRecord.status === 'Active'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                    : 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                    }`}>
                    {viewDetailsRecord.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Complete registered profile &amp; previous transaction history
                </p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setViewDetailsRecord(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* 2-Column Compact Registration Form Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">

              {/* ============ LEFT COLUMN: OPERATOR & DRIVER ============ */}
              <div className="space-y-3">
                {/* Operator Details Box */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                    <span className="text-xs font-black uppercase text-emerald-800 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Operator Details</span>
                    </span>
                    {viewDetailsRecord.age && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                        Age: {viewDetailsRecord.age}
                      </span>
                    )}
                  </div>

                  {/* Name (Last, First, Middle) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Last Name</span>
                      <span className="font-semibold text-slate-900 block truncate">{viewDetailsRecord.ownerLastName || viewDetailsRecord.operatorLastName || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">First Name</span>
                      <span className="font-semibold text-slate-900 block truncate">{viewDetailsRecord.ownerFirstName || viewDetailsRecord.operatorFirstName || viewDetailsRecord.ownerName?.split(' ')[0] || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Middle Name</span>
                      <span className="font-semibold text-slate-900 block truncate">{viewDetailsRecord.ownerMiddleName || viewDetailsRecord.operatorMiddleName || '—'}</span>
                    </div>
                  </div>

                  {/* Mobile & Gmail */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Mobile Number</span>
                      <span className="font-mono font-bold text-slate-800">{viewDetailsRecord.ownerContact || viewDetailsRecord.operatorContact || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Gmail</span>
                      <span className="font-medium text-slate-700 truncate block">{viewDetailsRecord.gmail || viewDetailsRecord.operatorEmail || viewDetailsRecord.email || '—'}</span>
                    </div>
                  </div>

                  {/* Residential Address */}
                  <div className="text-xs pt-1 border-t border-slate-100">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Residential Address</span>
                    <span className="text-slate-800 font-medium">{viewDetailsRecord.residentialAddress || viewDetailsRecord.ownerAddress || viewDetailsRecord.operatorAddress || 'Zone 4, Poblacion, Tabaco City'}</span>
                  </div>
                </div>

                {/* Driver Details Box */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                    <span className="text-xs font-black uppercase text-indigo-800 flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Driver Details</span>
                    </span>
                  </div>

                  {/* Driver Photo & Full Name header */}
                  <div className="flex items-center gap-3 bg-white p-2.5 rounded-xl border border-slate-200">
                    {viewDetailsRecord.driverPhoto ? (
                      <img
                        src={viewDetailsRecord.driverPhoto}
                        alt={viewDetailsRecord.driverName || 'Driver Photo'}
                        className="h-14 w-14 rounded-xl object-cover border border-indigo-200 shadow-2xs shrink-0 bg-slate-50"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-400 shrink-0">
                        <User className="h-7 w-7" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Driver Full Name</div>
                      <div className="font-bold text-slate-900 text-sm truncate">{viewDetailsRecord.driverName || '—'}</div>
                    </div>
                  </div>

                  {/* Driver Name (Last, First, Middle) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Last Name</span>
                      <span className="font-semibold text-slate-900 block truncate">{viewDetailsRecord.driverLastName || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">First Name</span>
                      <span className="font-semibold text-slate-900 block truncate">{viewDetailsRecord.driverFirstName || viewDetailsRecord.driverName?.split(' ')[0] || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Middle Name</span>
                      <span className="font-semibold text-slate-900 block truncate">{viewDetailsRecord.driverMiddleName || '—'}</span>
                    </div>
                  </div>

                  <div className="text-xs pt-1 border-t border-slate-100">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Driver Address</span>
                    <span className="text-slate-800 font-medium">{viewDetailsRecord.driverAddress || 'Zone 4, Poblacion, Tabaco City'}</span>
                  </div>
                </div>
              </div>

              {/* ============ RIGHT COLUMN: VEHICLE, OR & FARE MATRIX ============ */}
              <div className="space-y-3">
                {/* Vehicle & Franchise Info */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                    <span className="text-xs font-black uppercase text-sky-800 flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5 text-sky-600" />
                      <span>Vehicle &amp; Franchise Specifications</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800">
                      Tourist Guide: {viewDetailsRecord.touristGuide || 'Yes'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">City Plate No.</span>
                      <span className="font-mono font-black text-slate-900">{viewDetailsRecord.cityPlateNumber || viewDetailsRecord.mtopNumber}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Model / Make</span>
                      <span className="font-semibold text-slate-800 block truncate">{viewDetailsRecord.modelMake || viewDetailsRecord.makeModel || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Color</span>
                      <span className="font-semibold text-slate-800">{viewDetailsRecord.color || 'Standard'}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Authorized Route / Parada</span>
                      <span className="font-semibold text-slate-800">{viewDetailsRecord.routeParada || 'Zone 1 - Poblacion Line'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Permit Expiration Date</span>
                      <span className="font-mono font-bold text-emerald-700">{formatExpDate(viewDetailsRecord.expirationDate)}</span>
                    </div>
                  </div>
                </div>

                {/* Official Receipt & Payment Details */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
                    <span className="text-xs font-black uppercase text-slate-800 flex items-center gap-1.5">
                      <Receipt className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Official Receipt &amp; Payment Details</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                      Paid &amp; Recorded
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Receipt (OR) No.</span>
                      <span className="font-mono font-bold text-slate-900 block truncate">{viewDetailsRecord.receiptNumber || viewDetailsRecord.orNumber || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Payment Date</span>
                      <span className="font-mono font-semibold text-slate-800">{viewDetailsRecord.paymentDate || viewDetailsRecord.registrationDate || '2026-11-27'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Amount Paid</span>
                      <span className="font-mono font-black text-emerald-700">₱{viewDetailsRecord.amountPaid ? Number(viewDetailsRecord.amountPaid).toFixed(2) : (viewDetailsRecord.vehicleCategory === 'Pedicab' ? '250.00' : '450.00')}</span>
                    </div>
                  </div>
                </div>

                {/* Fare Matrix (Compact Table) */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-200">
                    <span className="text-xs font-black uppercase text-slate-800">
                      Fare Adjustment Matrix
                    </span>
                    <span className="text-[10px] text-slate-500 font-medium">Standard City Ordinance</span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] uppercase font-bold text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-1">Route / Distance</th>
                          <th className="py-1 text-center">Regular</th>
                          <th className="py-1 text-center">Student</th>
                          <th className="py-1 text-center">Senior/PWD</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-[11px]">
                        {(viewDetailsRecord.fareMatrix && viewDetailsRecord.fareMatrix.length > 0
                          ? viewDetailsRecord.fareMatrix.filter(row => row && row.id !== '__driver_photo__' && (row as any).destination !== 'DRIVER_PHOTO')
                          : getDefaultFareMatrix(viewDetailsRecord.vehicleCategory)
                        ).slice(0, 4).map((row, idx) => (
                          <tr key={row.id || idx}>
                            <td className="py-1 font-medium text-slate-800 truncate max-w-[140px]">{row.destination}</td>
                            <td className="py-1 text-center font-bold text-slate-900">₱{row.regularFare}</td>
                            <td className="py-1 text-center text-slate-700">₱{row.studentFare}</td>
                            <td className="py-1 text-center text-slate-700">₱{row.seniorPwdFare}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

            </div>

            {/* PREVIOUS TRANSACTION HISTORY OF DRIVER / OPERATOR */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <History className="h-4 w-4 text-emerald-600" />
                  <h5 className="text-xs font-black uppercase tracking-wider text-slate-900">
                    Previous Transaction History &amp; Audit Log
                  </h5>
                </div>
                <span className="text-[11px] text-slate-500 font-medium">
                  Log of initial registration, permit renewals, and driver/operator updates
                </span>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2.5 w-28 whitespace-nowrap">Date</th>
                      <th className="px-3.5 py-2.5 w-36 whitespace-nowrap">Transaction Type</th>
                      <th className="px-3.5 py-2.5">Transaction Details &amp; Changes</th>
                      <th className="px-3.5 py-2.5 w-52 whitespace-nowrap">Amount Paid &amp; Purpose</th>
                      <th className="px-3.5 py-2.5 w-36 whitespace-nowrap">Processed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {getRecordTransactions(viewDetailsRecord).map((tx, idx) => {
                      const isSuspended = /suspend/i.test(tx.type) || /suspend/i.test(tx.description);
                      const purpose = getPaymentPurpose(tx);
                      const hasPaidAmount = tx.amountPaid !== undefined && tx.amountPaid !== null && Number(tx.amountPaid) > 0;

                      return (
                        <tr key={tx.id || idx} className="hover:bg-slate-50 transition-colors">
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                            {tx.date ? new Date(tx.date).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isSuspended
                                ? 'bg-rose-50 text-rose-800 border-rose-300'
                                : tx.type === 'Registration'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : tx.type === 'Renewal'
                                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                                    : tx.type === 'Driver Change'
                                      ? 'bg-purple-50 text-purple-800 border-purple-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}>
                              {isSuspended ? 'Driver Suspension' : tx.type}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-800 font-medium">
                            <div className="leading-snug">{tx.description}</div>
                            {(tx.applicationNo || tx.orNumber) && (
                              <div className="font-mono text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-2">
                                {tx.applicationNo && tx.applicationNo !== '—' && <span>App No: {tx.applicationNo}</span>}
                                {tx.orNumber && tx.orNumber !== '—' && <span>• OR No: {tx.orNumber}</span>}
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {hasPaidAmount ? (
                              <div>
                                <span className="font-mono font-black text-emerald-700 text-xs">
                                  ₱{Number(tx.amountPaid).toFixed(2)}
                                </span>
                                <span className="block text-[10px] text-slate-600 font-medium leading-tight">
                                  {purpose}
                                </span>
                              </div>
                            ) : (
                              <div>
                                <span className="font-mono font-bold text-slate-400 text-xs">
                                  ₱0.00
                                </span>
                                <span className="block text-[10px] text-slate-400 italic leading-tight">
                                  {isSuspended ? 'Administrative Sanction (No Fee)' : purpose}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600 font-semibold text-[11px] whitespace-nowrap">
                            {tx.processedBy || 'TRD Admin'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setViewDetailsRecord(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-4">
        <div className="sticky top-[72px] z-20 bg-white/95 backdrop-blur-md -mx-6 px-6 py-3.5 -mt-6 rounded-t-3xl border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Registered Franchise Data</h3>
            <p className="text-xs text-slate-400 font-medium italic">
              Official registry of licensed tricycle and pedicab units
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-wrap w-full md:w-auto">
            {/* Category Filter Tabs */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('All');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${categoryFilter === 'All'
                  ? 'bg-white text-slate-900 shadow-2xs'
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
                  ? 'bg-emerald-600 text-white shadow-2xs'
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
                  ? 'bg-sky-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
                  }`}
              >
                Pedicab ({totalPedicabs})
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrintFranchiseRecords}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0"
              title="Print Official Master Franchise Directory"
            >
              <Printer className="h-4 w-4 text-emerald-400" />
              <span>Print Records</span>
            </button>

            {/* Prominent Search bar with Search Button */}
            <div className="flex items-center flex-1 sm:w-80 sm:ml-auto">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleExecuteSearch();
                    }
                  }}
                  placeholder="Search plate, MTOP, driver, operator..."
                  className="w-full pl-9 pr-7 py-2 bg-slate-100 hover:bg-slate-200/70 focus:bg-white border border-slate-300 rounded-l-xl text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-2xs transition-all"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearch('');
                      setCurrentPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5 rounded-full cursor-pointer"
                    title="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleExecuteSearch()}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-r-xl text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer shrink-0 border border-emerald-600 shadow-xs"
                title="Execute Search"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Search</span>
              </button>
            </div>
          </div>
        </div>

        {/* Data Table */}
        <div className="border border-slate-200 rounded-2xl overflow-hidden overflow-x-auto shadow-2xs">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-900 text-white font-bold border-b border-slate-900">
              <tr className="whitespace-nowrap">
                <th className="px-4 py-3">City Plate No.</th>
                <th className="px-4 py-3">Operator</th>
                <th className="px-4 py-3">Driver Name</th>
                <th className="px-4 py-3">Route/Parada</th>
                <th className="px-4 py-3">Permit Status</th>
                <th className="px-4 py-3 text-center">All-in-One Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <Users className="h-8 w-8 text-slate-300" />
                      <p className="text-sm font-semibold text-slate-600">No Franchise Records Found</p>
                      <p className="text-xs text-slate-400">Use &ldquo;Register Franchise&rdquo; in the sidebar to add new units.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((item) => (
                  <tr
                    key={item.id}
                    className={`transition-colors ${inlineQrUnitId === item.id || viewDetailsRecord?.id === item.id
                      ? 'bg-emerald-50/40'
                      : 'hover:bg-slate-50'
                      }`}
                  >
                    <td className="px-4 py-3.5 font-bold text-slate-900 whitespace-nowrap">
                      <div className="flex items-center space-x-1.5">
                        <span className="font-mono">{item.cityPlateNumber || item.mtopNumber}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${item.vehicleCategory === 'Pedicab'
                            ? 'bg-sky-50 text-sky-800 border-sky-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                        >
                          {item.vehicleCategory}
                        </span>
                      </div>
                      {item.applicationNo && (
                        <div className="text-[10px] text-slate-400 font-mono font-medium">
                          {item.applicationNo}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-800">{item.ownerName || item.operatorName}</td>
                    <td className="px-4 py-3.5 text-slate-700">
                        <div className="flex items-center space-x-2.5">
                          {item.driverPhoto ? (
                            <img
                              src={item.driverPhoto}
                              alt={item.driverName}
                              className="h-8 w-8 rounded-full object-cover border-2 border-emerald-400 shadow-2xs shrink-0"
                            />
                          ) : (
                            <div className="h-8 w-8 rounded-full bg-slate-100 border border-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center shrink-0">
                              {(item.driverName || 'D').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{item.driverName}</p>
                            {item.driverLicenseNo && item.driverLicenseNo !== 'Verified' && (
                              <p className="text-[10px] text-slate-400 font-mono truncate">Lic: {item.driverLicenseNo}</p>
                            )}
                          </div>
                        </div>
                      </td>
                    <td className="px-4 py-3.5 text-slate-600 font-medium">{item.routeParada || '—'}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className={
                        item.status === 'Active' ? 'badge-active' :
                          item.status === 'Pending Renewal' || item.status === 'Under Review' ? 'badge-pending' : 'badge-expired'
                      }>
                        {item.status}
                      </span>
                      {item.expirationDate && (
                        <div className="text-[10px] text-slate-400 font-medium mt-0.5">
                          Exp: {item.expirationDate}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-1.5 flex-nowrap">
                        {/* VIEW DETAILS & PREVIOUS TRANSACTIONS BUTTON */}
                        <button
                          type="button"
                          onClick={() => {
                            setViewDetailsRecord(item);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 whitespace-nowrap shrink-0 shadow-2xs"
                          title="View complete driver profile, operator details, and transaction history"
                        >
                          <Eye className="h-3.5 w-3.5 text-slate-700 shrink-0" />
                          <span>View</span>
                        </button>

                        {item.hasPermanentQr && (
                          <button
                            type="button"
                            onClick={() => {
                              handleToggleInlineQr(item.id);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer border whitespace-nowrap shrink-0 ${inlineQrUnitId === item.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                              }`}
                            title="Preview, download Word, or print QR code right on this page"
                          >
                            <QrCode className="h-3.5 w-3.5 shrink-0" />
                            <span>{inlineQrUnitId === item.id ? 'Hide QR' : 'View / Print QR'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setFranchiseToDelete(item)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls - Maximize up to 100 per page */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="text-slate-500 font-medium">
            Showing <span className="font-bold text-slate-900">{filtered.length === 0 ? 0 : startIndex + 1}</span> to{' '}
            <span className="font-bold text-slate-900">{endIndex}</span> of{' '}
            <span className="font-bold text-slate-900">{filtered.length}</span> units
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

              {/* PROMINENT NEXT PAGE BUTTON */}
              <button
                type="button"
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer transition-all flex items-center space-x-1.5 text-xs font-black shadow-sm hover:shadow-md active:scale-95"
                title="Go to Next Page"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4 stroke-[2.5]" />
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
      </div>

      {/* Admin Passcode Authorization Modal for Franchise Deletion */}
      <AdminPasscodeModal
        isOpen={!!franchiseToDelete}
        title={`Delete ${franchiseToDelete?.vehicleCategory || 'Franchise'} Record`}
        description={`You are about to permanently delete the master franchise record, registered driver details, and permanent QR code badge for unit ${franchiseToDelete?.mtopNumber} (${franchiseToDelete?.driverName}). This action is recorded in audit logs and cannot be undone.`}
        itemType="Franchise Record"
        itemName={`${franchiseToDelete?.mtopNumber} — ${franchiseToDelete?.driverName}`}
        confirmButtonText="Authorize & Delete Record"
        onClose={() => setFranchiseToDelete(null)}
        onConfirm={(reason) => {
          if (franchiseToDelete) {
            deleteFranchise(franchiseToDelete.id, reason);
            setNotification(`Franchise record ${franchiseToDelete.mtopNumber} (${franchiseToDelete.driverName}) has been permanently deleted.`);
            setTimeout(() => setNotification(null), 5000);
          }
        }}
      />

      {/* Printable 1-Page QR Certificate when printing a single unit badge from Franchise Records */}
      {inlineQrUnit && typeof document !== 'undefined' && createPortal(
        <div
          id="printable-qr-certificate"
          className="hidden print:flex flex-col items-center justify-between font-sans text-slate-900 bg-white h-full max-h-[96vh] p-4 sm:p-5 border-2 border-slate-900 rounded-xl box-border overflow-hidden"
        >
          <div className="w-full text-center pb-2 border-b-2 border-slate-900">
            <p className="text-[10px] uppercase font-bold tracking-widest text-slate-600">
              Republic of the Philippines
            </p>
            <p className="text-xs uppercase font-extrabold tracking-wider text-slate-800">
              Province of Albay • City of Tabaco
            </p>
            <h1 className="text-sm uppercase font-black tracking-tight text-emerald-800 mt-0.5">
              Office of the Transportation Regulation Division (TRD)
            </h1>
            <div className="inline-block bg-slate-900 text-white font-black text-[11px] uppercase tracking-wider px-4 py-0.5 rounded-md mt-1 shadow-sm">
              Official {(inlineQrUnit.vehicleCategory || 'Tricycle').toUpperCase()} System QR Badge
            </div>
          </div>

          <div className="w-full bg-slate-100 border border-slate-900 rounded-lg py-2 px-5 my-2 flex items-center justify-between text-center">
            <div className="text-left">
              <span className="text-[9px] uppercase font-bold text-slate-500 block">City Plate Number</span>
              <span className="text-2xl font-black font-mono text-slate-950 tracking-wider">
                {inlineQrUnit.cityPlateNumber || inlineQrUnit.mtopNumber}
              </span>
            </div>
            <div>
              <span className="text-[9px] uppercase font-bold text-slate-500 block">Permit Status</span>
              <span className={`text-[11px] font-black uppercase px-2.5 py-0.5 rounded-full border ${inlineQrUnit.status === 'Active'
                ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                : 'bg-rose-100 text-rose-900 border-rose-400'
                }`}>
                {inlineQrUnit.status}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center my-1 text-center">
            <div className="p-3 bg-white border-2 border-slate-900 rounded-2xl shadow-xs">
              {inlineQrDataUrl ? (
                <img
                  src={inlineQrDataUrl}
                  alt="Official System QR Code"
                  className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
                  onError={async (e) => {
                    if (inlineQrPayload) {
                      const svgData = await getSvgQrDataUrl(inlineQrPayload, 280);
                      if (svgData) (e.target as HTMLImageElement).src = svgData;
                    }
                  }}
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center bg-slate-50 text-slate-400">
                  <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
                </div>
              )}
            </div>
            <p className="text-[10px] font-bold text-slate-700 mt-1 max-w-sm">
              Scan via Google Lens or mobile camera for real-time cloud franchise credentials &amp; official fare matrix
            </p>
          </div>

          <div className="w-full grid grid-cols-2 gap-2 text-xs my-1">
            <div className="bg-slate-50 p-2 rounded-lg border border-slate-300">
              <span className="text-[9px] uppercase font-bold text-slate-500 block">Authorized Driver</span>
              <span className="font-black text-slate-900 text-xs truncate block">{inlineQrUnit.driverName || '—'}</span>
            </div>
            <div className="bg-slate-50 p-2 rounded-lg border border-slate-300">
              <span className="text-[9px] uppercase font-bold text-slate-500 block">Franchise Operator</span>
              <span className="font-bold text-slate-900 text-xs truncate block">{inlineQrUnit.operatorName || inlineQrUnit.ownerName || '—'}</span>
            </div>
            <div className="bg-slate-50 p-2 rounded-lg border border-slate-300">
              <span className="text-[9px] uppercase font-bold text-slate-500 block">Authorized Route / Parada</span>
              <span className="font-bold text-slate-900 text-[11px] truncate block">{inlineQrUnit.routeParada || '—'}</span>
            </div>
            <div className="bg-slate-50 p-2 rounded-lg border border-slate-300">
              <span className="text-[9px] uppercase font-bold text-slate-500 block">Accredited Tourist Guide</span>
              <span className="font-bold text-emerald-800 text-[11px] truncate block">{inlineQrUnit.touristGuide || 'Yes'}</span>
            </div>
            <div className="bg-slate-50 p-2 rounded-lg border border-slate-300 col-span-2">
              <span className="text-[9px] uppercase font-bold text-slate-500 block">Permit Expiration Date</span>
              <span className="font-mono font-bold text-slate-900 text-[11px] block">{formatExpDate(inlineQrUnit.expirationDate)}</span>
            </div>
          </div>

          <div className="w-full text-center pt-2 border-t border-slate-300 text-[9px] text-slate-500 italic">
            Official Municipal Conveyance Permit • City Government of Tabaco • Scannable by citizens, enforcers, and passengers
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
