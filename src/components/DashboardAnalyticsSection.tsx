import React, { useState, useMemo } from 'react';
import { useFranchise } from '../context/FranchiseContext';
import { isRecordExpired } from '../utils/fareUtils';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend
} from 'recharts';

export const DashboardAnalyticsSection: React.FC = () => {
  const { franchises } = useFranchise();

  // Category filter for analytics
  const [vehicleFilter, setVehicleFilter] = useState<'all' | 'Tricycle' | 'Pedicab'>('all');
  const [pieMode, setPieMode] = useState<'fleet' | 'status'>('fleet');

  // Filtered dataset
  const targetFranchises = useMemo(() => {
    if (vehicleFilter === 'all') return franchises;
    return franchises.filter(f => (f.vehicleCategory || '').toLowerCase() === vehicleFilter.toLowerCase());
  }, [franchises, vehicleFilter]);

  // Total counts
  const totalUnits = targetFranchises.length;
  const activeUnits = targetFranchises.filter(f => f.status === 'Active' && !isRecordExpired(f.expirationDate)).length;
  const expiredUnits = targetFranchises.filter(f => f.status === 'Expired' || isRecordExpired(f.expirationDate)).length;
  const pendingUnits = targetFranchises.filter(f => f.status === 'Pending Renewal').length;
  const underReviewUnits = targetFranchises.filter(f => f.status === 'Under Review').length;

  // Tricycle & Pedicab breakdown
  const tricycleCount = franchises.filter(f => (f.vehicleCategory || '').toLowerCase() === 'tricycle').length;
  const pedicabCount = franchises.filter(f => (f.vehicleCategory || '').toLowerCase() === 'pedicab').length;

  // Monthly Trend Data for Bar Chart (Jan - Dec)
  const monthlyTrendData = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    return months.map((month, idx) => {
      let tricycleReg = 0;
      let pedicabReg = 0;
      let renewals = 0;

      targetFranchises.forEach(f => {
        const isRenewal = Boolean(
          f.status === 'Pending Renewal' ||
          (f.applicationNo && f.applicationNo.toLowerCase().includes('ren')) ||
          (f.nameChangeHistory && f.nameChangeHistory.length > 0)
        );

        const regDate = f.registrationDate || f.paymentDate;
        if (regDate) {
          const d = new Date(regDate);
          if (!isNaN(d.getTime()) && d.getMonth() === idx) {
            if (isRenewal) {
              renewals++;
            } else if ((f.vehicleCategory || '').toLowerCase() === 'pedicab') {
              pedicabReg++;
            } else {
              tricycleReg++;
            }
          }
        } else if (f.expirationDate && (f.status === 'Active' || f.status === 'Pending Renewal')) {
          const d = new Date(f.expirationDate);
          if (!isNaN(d.getTime()) && d.getMonth() === idx) {
            renewals++;
          }
        }
      });

      return {
        month,
        'Tricycle Reg': tricycleReg,
        'Pedicab Reg': pedicabReg,
        'Total Reg': tricycleReg + pedicabReg,
        'Renewals': renewals,
      };
    });
  }, [targetFranchises]);

  // Pie Chart Data
  const fleetPieData = useMemo(() => {
    if (vehicleFilter === 'all') {
      const total = tricycleCount + pedicabCount;
      if (total === 0) {
        return [
          { name: 'Tricycle Units', value: 1, count: 0, color: '#10b981' },
          { name: 'Pedicab Units', value: 1, count: 0, color: '#8b5cf6' },
        ];
      }
      return [
        {
          name: 'Tricycles',
          count: tricycleCount,
          value: tricycleCount,
          color: '#10b981', // emerald-500
        },
        {
          name: 'Pedicabs',
          count: pedicabCount,
          value: pedicabCount,
          color: '#8b5cf6', // violet-500
        },
      ];
    }

    // Single category breakdown by route / parada
    const routeCounts: Record<string, number> = {};
    targetFranchises.forEach(f => {
      const r = f.routeParada?.trim() || 'Unassigned Route';
      routeCounts[r] = (routeCounts[r] || 0) + 1;
    });

    const routeEntries = Object.entries(routeCounts).sort((a, b) => b[1] - a[1]);
    if (routeEntries.length === 0) {
      return [{ name: `No ${vehicleFilter} Units`, value: 1, count: 0, color: '#94a3b8' }];
    }

    const palette = ['#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];
    const topRoutes = routeEntries.slice(0, 5).map(([name, count], i) => ({
      name,
      count,
      value: count,
      color: palette[i % palette.length],
    }));

    const otherCount = routeEntries.slice(5).reduce((sum, [, c]) => sum + c, 0);
    if (otherCount > 0) {
      topRoutes.push({
        name: 'Other Paradas',
        count: otherCount,
        value: otherCount,
        color: '#94a3b8',
      });
    }

    return topRoutes;
  }, [vehicleFilter, targetFranchises, tricycleCount, pedicabCount]);

  const statusPieData = useMemo(() => {
    if (totalUnits === 0) {
      return [{ name: 'No Units', value: 1, count: 0, color: '#94a3b8' }];
    }
    const isPed = vehicleFilter === 'Pedicab';
    return [
      { name: 'Active', count: activeUnits, value: activeUnits, color: isPed ? '#8b5cf6' : '#10b981' },
      { name: 'Pending Renewal', count: pendingUnits, value: pendingUnits, color: isPed ? '#06b6d4' : '#f59e0b' },
      { name: 'Expired', count: expiredUnits, value: expiredUnits, color: isPed ? '#f43f5e' : '#ef4444' },
      {
        name: 'Under Review',
        count: underReviewUnits,
        value: underReviewUnits,
        color: isPed ? '#3b82f6' : '#6366f1',
      },
    ].filter(item => item.value > 0);
  }, [totalUnits, activeUnits, pendingUnits, expiredUnits, underReviewUnits, vehicleFilter]);

  const currentPieData = pieMode === 'fleet' ? fleetPieData : statusPieData;

  // Custom Bar Chart Tooltip
  const CustomBarTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-slate-900 text-white p-3 rounded-xl shadow-xl text-xs border border-slate-700 min-w-[170px]">
          <p className="font-bold text-slate-300 border-b border-slate-800 pb-1 mb-2">
            Month: {label}
          </p>
          <div className="space-y-1">
            {payload.map((entry: any, index: number) => (
              <div key={`item-${index}`} className="flex items-center justify-between space-x-2">
                <span className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                  <span className="text-slate-300">{entry.name}:</span>
                </span>
                <span className="font-bold text-white font-mono">{entry.value}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    return null;
  };

  // Custom Pie Chart Tooltip
  const CustomPieTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0];
      const total = currentPieData.reduce((acc, curr) => acc + curr.value, 0);
      const pct = total > 0 ? ((data.value / total) * 100).toFixed(1) : 0;
      return (
        <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-xl text-xs border border-slate-700">
          <p className="font-bold text-slate-200">{data.name}</p>
          <p className="font-mono text-emerald-400 font-bold mt-0.5">
            {data.value} units ({pct}%)
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8 mb-8">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
        <div>
          <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
            Reports &amp; Analytics
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Comparative visual trends and record distribution for Tricycles &amp; Pedicabs
          </p>
        </div>

        {/* Filter Controls */}
        <div className="flex items-center space-x-2 flex-wrap gap-y-2">
          {/* Vehicle Category Filter */}
          <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setVehicleFilter('all')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                vehicleFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unified (Both)
            </button>
            <button
              type="button"
              onClick={() => setVehicleFilter('Tricycle')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                vehicleFilter === 'Tricycle'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-emerald-700'
              }`}
            >
              Tricycle
            </button>
            <button
              type="button"
              onClick={() => setVehicleFilter('Pedicab')}
              className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                vehicleFilter === 'Pedicab'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-sky-700'
              }`}
            >
              Pedicab
            </button>
          </div>
        </div>
      </div>

      {/* Middle Charts: Bar Chart & Pie Chart side-by-side */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch mt-6">
        
        {/* 1. BAR CHART: Monthly Registrations & Renewals (7 cols) */}
        <div className="lg:col-span-7 bg-slate-50/70 border border-slate-200/90 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                Monthly Registrations &amp; Renewals
              </h3>
              <p className="text-[11px] text-slate-500">
                {vehicleFilter === 'all'
                  ? 'Annual record trends comparing Tricycle vs Pedicab'
                  : `Annual monthly registrations and renewals for ${vehicleFilter} units`}
              </p>
            </div>

            <div className="flex items-center space-x-2 text-[10px] font-bold">
              {(vehicleFilter === 'all' || vehicleFilter === 'Tricycle') && (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  Tricycle Reg
                </span>
              )}
              {(vehicleFilter === 'all' || vehicleFilter === 'Pedicab') && (
                <span className="inline-flex items-center gap-1 text-sky-700">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                  Pedicab Reg
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-amber-700">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Renewals
              </span>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<CustomBarTooltip />} />
                {(vehicleFilter === 'all' || vehicleFilter === 'Tricycle') && (
                  <Bar dataKey="Tricycle Reg" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={vehicleFilter === 'all' ? 22 : 28} />
                )}
                {(vehicleFilter === 'all' || vehicleFilter === 'Pedicab') && (
                  <Bar dataKey="Pedicab Reg" fill="#8b5cf6" radius={[4, 4, 0, 0]} maxBarSize={vehicleFilter === 'all' ? 22 : 28} />
                )}
                <Bar dataKey="Renewals" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={vehicleFilter === 'all' ? 22 : 28} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
            <span>Aggregated across Tabaco City registration dates</span>
            <span className="font-semibold text-slate-700">Jan – Dec 2026</span>
          </div>
        </div>

        {/* 2. PIE CHART: Fleet & Status Distribution (5 cols) */}
        <div className="lg:col-span-5 bg-slate-50/70 border border-slate-200/90 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                {vehicleFilter === 'all'
                  ? 'Fleet & Status Breakdown'
                  : `${vehicleFilter} Breakdown`}
              </h3>
              <p className="text-[11px] text-slate-500">
                {vehicleFilter === 'all'
                  ? pieMode === 'fleet'
                    ? 'Tricycle vs Pedicab proportion'
                    : 'Permit status distribution'
                  : pieMode === 'fleet'
                    ? `${vehicleFilter} route/parada distribution`
                    : `${vehicleFilter} permit status distribution`}
              </p>
            </div>

            {/* Switch Pie Mode */}
            <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setPieMode('fleet')}
                className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                  pieMode === 'fleet' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {vehicleFilter === 'all' ? 'Fleet' : 'Routes'}
              </button>
              <button
                type="button"
                onClick={() => setPieMode('status')}
                className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                  pieMode === 'status' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Status
              </button>
            </div>
          </div>

          <div className="h-64 sm:h-72 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={currentPieData}
                  cx="50%"
                  cy="45%"
                  innerRadius={50}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {currentPieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip content={<CustomPieTooltip />} />
                <Legend
                  verticalAlign="bottom"
                  height={36}
                  formatter={(val, entry: any) => (
                    <span className="text-[11px] font-semibold text-slate-700">
                      {val} ({entry.payload.value})
                    </span>
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {vehicleFilter === 'all'
                ? pieMode === 'fleet'
                  ? `${tricycleCount} Tricycles • ${pedicabCount} Pedicabs`
                  : `${activeUnits} Active • ${pendingUnits} Pending • ${expiredUnits} Expired`
                : `${activeUnits} Active • ${pendingUnits} Pending • ${expiredUnits} Expired`}
            </span>
            <span className="font-bold text-slate-700">
              {totalUnits} Total {vehicleFilter === 'all' ? 'Units' : vehicleFilter}
            </span>
          </div>
        </div>

      </div>
    </div>
  );
};
