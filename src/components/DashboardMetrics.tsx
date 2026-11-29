import React, { useMemo } from 'react';
import { useFranchise } from '../context/FranchiseContext';
import { isDateMatchingFilter, getFilterDisplayLabel } from '../utils/dateFilter';

export const DashboardMetrics: React.FC = () => {
  const {
    franchises,
    setActiveModule,
    dateFilter
  } = useFranchise();

  const isFiltered = dateFilter.preset !== 'all';
  const filterLabel = isFiltered ? getFilterDisplayLabel(dateFilter) : 'Official Registry';

  // 1. Unified Tricycle & Pedicab records (filtered by date if active)
  const categoryFranchises = useMemo(() => {
    if (!isFiltered) return franchises;
    return franchises.filter(f => {
      const targetDate = f.registrationDate || f.paymentDate || (f as any).createdAt;
      return isDateMatchingFilter(targetDate, dateFilter);
    });
  }, [franchises, dateFilter, isFiltered]);

  // 2. Metric 1: TOTAL FRANCHISES (Combined, Tricycle, Pedicab)
  const totalCount = categoryFranchises.length;
  const totalTricycle = categoryFranchises.filter(f => f.vehicleCategory === 'Tricycle').length;
  const totalPedicab = categoryFranchises.filter(f => f.vehicleCategory === 'Pedicab').length;

  // 3. Metric 2: TOTAL ACTIVE (Combined, Tricycle, Pedicab)
  const activeCount = categoryFranchises.filter(f => f.status === 'Active').length;
  const activeTricycle = categoryFranchises.filter(f => f.status === 'Active' && f.vehicleCategory === 'Tricycle').length;
  const activePedicab = categoryFranchises.filter(f => f.status === 'Active' && f.vehicleCategory === 'Pedicab').length;

  // 4. Metric 3: EXPIRED FRANCHISE (Combined, Tricycle, Pedicab)
  const expiredTricycle = categoryFranchises.filter(f => (f.status === 'Expired' || f.status === 'Pending Renewal') && f.vehicleCategory === 'Tricycle').length;
  const expiredPedicab = categoryFranchises.filter(f => (f.status === 'Expired' || f.status === 'Pending Renewal') && f.vehicleCategory === 'Pedicab').length;
  const allExpiredCount = expiredTricycle + expiredPedicab;

  return (
    <div className="space-y-4 mb-8">
      {/* Grid of 3 Main Metrics Cards: Total, Active, Expired */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

        {/* CARD 1: TOTAL FRANCHISES */}
        <div
          onClick={() => setActiveModule('franchise_records')}
          className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm transition-all hover:shadow-md hover:border-indigo-300 cursor-pointer group relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-indigo-500 rounded-t-3xl" />
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                Total Franchises
              </h3>
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${isFiltered ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'text-slate-400 bg-slate-100 border-slate-200'}`}>
                {filterLabel}
              </span>
            </div>

            {/* Combined Total */}
            <div className="mt-3 flex items-baseline space-x-2.5 flex-wrap">
              <span className="text-4xl font-black text-slate-900 group-hover:text-indigo-600 transition-colors">
                {totalCount}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                {isFiltered ? 'units in selected timeframe' : 'total registered units'}
              </span>
            </div>

            {/* DUAL BREAKDOWN: TRICYCLE & PEDICAB */}
            <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
              {/* Tricycle */}
              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-900">
                    Tricycle
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.2 rounded-full">
                    {totalCount > 0 ? `${Math.round((totalTricycle / totalCount) * 100)}%` : '0%'}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline space-x-1">
                  <span className="text-xl font-black text-emerald-800">{totalTricycle}</span>
                  <span className="text-[10px] text-emerald-600 font-medium">units</span>
                </div>
              </div>

              {/* Pedicab */}
              <div className="bg-sky-50/70 border border-sky-200/80 rounded-2xl p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-sky-900">
                    Pedicab
                  </span>
                  <span className="text-[10px] font-semibold text-sky-700 bg-sky-100/80 px-1.5 py-0.2 rounded-full">
                    {totalCount > 0 ? `${Math.round((totalPedicab / totalCount) * 100)}%` : '0%'}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline space-x-1">
                  <span className="text-xl font-black text-sky-800">{totalPedicab}</span>
                  <span className="text-[10px] text-sky-600 font-medium">units</span>
                </div>
              </div>
            </div>

            <p className="mt-3 text-[11px] text-slate-400 italic">
              {allExpiredCount > 0
                ? `Includes ${allExpiredCount} expired unit(s) requiring renewal`
                : `Complete combined fleet in the Tabaco City registry`}
            </p>
          </div>
        </div>

        {/* CARD 2: TOTAL ACTIVE */}
        <div
          onClick={() => setActiveModule('franchise_records')}
          className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm transition-all hover:shadow-md hover:border-emerald-300 cursor-pointer group relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-emerald-500 rounded-t-3xl" />
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                Total Active
              </h3>
              <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
                Official Registry
              </span>
            </div>

            {/* Combined Active */}
            <div className="mt-3 flex items-baseline space-x-2.5 flex-wrap">
              <span className="text-4xl font-black text-slate-900 group-hover:text-emerald-700 transition-colors">
                {activeCount}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                of {totalCount} operational
              </span>
            </div>

            {/* DUAL BREAKDOWN: TRICYCLE & PEDICAB */}
            <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
              {/* Active Tricycle */}
              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-900">
                    Tricycle
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.2 rounded-full">
                    Active
                  </span>
                </div>
                <div className="mt-1 flex items-baseline space-x-1">
                  <span className="text-xl font-black text-emerald-800">{activeTricycle}</span>
                  <span className="text-[10px] text-emerald-600 font-medium">of {totalTricycle}</span>
                </div>
              </div>

              {/* Active Pedicab */}
              <div className="bg-sky-50/70 border border-sky-200/80 rounded-2xl p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-sky-900">
                    Pedicab
                  </span>
                  <span className="text-[10px] font-bold text-sky-700 bg-sky-100/80 px-1.5 py-0.2 rounded-full">
                    Active
                  </span>
                </div>
                <div className="mt-1 flex items-baseline space-x-1">
                  <span className="text-xl font-black text-sky-800">{activePedicab}</span>
                  <span className="text-[10px] text-sky-600 font-medium">of {totalPedicab}</span>
                </div>
              </div>
            </div>

            <p className="mt-3 text-[11px] text-slate-400 italic">
              Verified, non-expired units permitted on Tabaco City routes
            </p>
          </div>
        </div>

        {/* CARD 3: EXPIRED FRANCHISE */}
        <div 
          onClick={() => setActiveModule('franchise_records')}
          className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm transition-all hover:shadow-md hover:border-rose-300 cursor-pointer group relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-rose-500 rounded-t-3xl" />
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                Expired Franchise
              </h3>
              <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
                Official Registry
              </span>
            </div>

            {/* Combined Expired */}
            <div className="mt-3 flex items-baseline space-x-2.5 flex-wrap">
              <span className="text-4xl font-black text-slate-900 group-hover:text-rose-700 transition-colors">
                {allExpiredCount}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                units
              </span>
            </div>

            {/* DUAL BREAKDOWN: TRICYCLE & PEDICAB */}
            <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
              {/* Expired Tricycle */}
              <div className="bg-rose-50/70 border border-rose-200/80 rounded-2xl p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-rose-900">
                    Tricycle
                  </span>
                  <span className="text-[10px] font-bold text-rose-700 bg-rose-100/80 px-1.5 py-0.2 rounded-full">
                    Expired
                  </span>
                </div>
                <div className="mt-1 flex items-baseline space-x-1">
                  <span className="text-xl font-black text-rose-800">{expiredTricycle}</span>
                  <span className="text-[10px] text-rose-600 font-medium">units</span>
                </div>
              </div>

              {/* Expired Pedicab */}
              <div className="bg-rose-50/70 border border-rose-200/80 rounded-2xl p-2.5 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-rose-900">
                    Pedicab
                  </span>
                  <span className="text-[10px] font-bold text-rose-700 bg-rose-100/80 px-1.5 py-0.2 rounded-full">
                    Expired
                  </span>
                </div>
                <div className="mt-1 flex items-baseline space-x-1">
                  <span className="text-xl font-black text-rose-800">{expiredPedicab}</span>
                  <span className="text-[10px] text-rose-600 font-medium">units</span>
                </div>
              </div>
            </div>

            <p className="mt-3 text-[11px] text-slate-400 italic">
              Past permit expiration date
            </p>
          </div>
        </div>

      </div>
    </div>
  );
};
