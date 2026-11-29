import React, { useState } from 'react';
import { useFranchise } from '../context/FranchiseContext';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { DashboardDateFilter } from './DashboardDateFilter';
import { DashboardMetrics } from './DashboardMetrics';
import { DashboardAnalyticsSection } from './DashboardAnalyticsSection';
import { RegisterRenewTable } from './RegisterRenewTable';
import { PendingReviewsTable } from './PendingReviewsTable';
import { ReviewApprovalModal } from './ReviewApprovalModal';

// 8 Single-Page Modules (Rendered directly inline in the main workspace — no separate portals)
import { RegisterFranchiseModal } from './modules/RegisterFranchiseModal';
import { ProcessRenewalModal } from './modules/ProcessRenewalModal';
import { QRScannerModal } from './modules/QRScannerModal';
import { DriverRegistryModal } from './modules/DriverRegistryModal';
import { FranchiseRecordsModal } from './modules/FranchiseRecordsModal';
import { ReportsAnalyticsModal } from './modules/ReportsAnalyticsModal';
import { ViolationEntryModal } from './modules/ViolationEntryModal';
import { SystemAccessModal } from './modules/SystemAccessModal';
import { AccountDashboard } from './modules/AccountDashboard';
import { isHeadAdmin, normalizeAdminRole } from '../utils/roles';
import { ShieldAlert } from 'lucide-react';

export const Dashboard: React.FC = () => {
  const { activeModule, currentAdmin, setActiveModule } = useFranchise();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-slate-100 flex">
      {/* Persistent Left Sidebar for All Modules */}
      <Sidebar
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        setMobileOpen={setMobileSidebarOpen}
      />

      {/* Main Single-Page Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Navbar onOpenMobileSidebar={() => setMobileSidebarOpen(true)} />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeModule === 'overview' && (
            <div className="space-y-6 animate-fadeIn">
              {/* Dashboard Date Filter Control */}
              <DashboardDateFilter />

              {/* 1. Top Metrics: Total, Active, Expired with both Tricycle & Pedicab */}
              <DashboardMetrics />

              {/* 2. Middle: Reports & Analytics (Bar Chart & Pie Chart for both Tricycle & Pedicab) */}
              <DashboardAnalyticsSection />

              {/* 3. Downside: Total of Register/Renew Franchise (both Tricycle & Pedicab) - Naka-table */}
              <RegisterRenewTable />

              {/* 4. Footer: Pending Review, Passenger Complaints, Enforcer Violations, and Removed & Audit Trail (both Tricycle & Pedicab) - Naka-table */}
              <ReviewApprovalModal />
              <PendingReviewsTable />
            </div>
          )}

          {/* Each module renders directly inline on the page */}
          {activeModule === 'register' && <RegisterFranchiseModal />}
          {activeModule === 'renewal' && <ProcessRenewalModal />}
          {activeModule === 'qr_scanner' && <QRScannerModal />}
          {activeModule === 'driver_registry' && <DriverRegistryModal />}
          {activeModule === 'franchise_records' && <FranchiseRecordsModal />}
          {activeModule === 'reports' && <ReportsAnalyticsModal />}
          {activeModule === 'violation_entry' && <ViolationEntryModal />}
          {activeModule === 'system_access' && (
            isHeadAdmin(currentAdmin) ? (
              <SystemAccessModal />
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-12 text-center max-w-xl mx-auto my-12 shadow-sm animate-fadeIn">
                <div className="h-16 w-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto mb-4">
                  <ShieldAlert className="h-8 w-8" />
                </div>
                <h2 className="text-xl font-bold text-slate-900 mb-2">Access Restricted</h2>
                <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                  The <strong>User Management</strong> module is reserved for the <strong>Super Admin</strong>. Your current account role is <span className="font-semibold text-slate-800">[{normalizeAdminRole(currentAdmin.role, currentAdmin.adminId)}]</span>.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveModule('overview')}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
                >
                  Return to Dashboard Overview
                </button>
              </div>
            )
          )}
          {activeModule === 'account' && <AccountDashboard />}
        </main>
      </div>
    </div>
  );
};
