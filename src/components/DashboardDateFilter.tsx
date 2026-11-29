import React, { useState } from 'react';
import { useFranchise } from '../context/FranchiseContext';
import {
  Calendar,
  RotateCcw,
  CalendarDays
} from 'lucide-react';
import type { DateFilterPreset } from '../utils/dateFilter';
import {
  getFilterDisplayLabel,
  getTodayYMD,
  getYesterdayYMD
} from '../utils/dateFilter';

export const DashboardDateFilter: React.FC = () => {
  const { dateFilter, setDateFilter, resetDateFilter } = useFranchise();
  const [showCustomRange, setShowCustomRange] = useState(false);

  const presets: { id: DateFilterPreset; label: string }[] = [
    { id: 'all', label: 'All Time' },
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'week', label: 'Last 7 Days' },
    { id: 'month', label: 'This Month' },
    { id: 'custom', label: 'Custom Date' },
  ];

  const handleSelectPreset = (preset: DateFilterPreset) => {
    if (preset === 'custom') {
      setDateFilter(prev => ({
        ...prev,
        preset: 'custom',
        selectedDate: prev.selectedDate || getTodayYMD(),
      }));
      setShowCustomRange(true);
      return;
    }

    setShowCustomRange(false);
    setDateFilter({
      preset,
      selectedDate: preset === 'today' ? getTodayYMD() : preset === 'yesterday' ? getYesterdayYMD() : '',
      startDate: undefined,
      endDate: undefined,
    });
  };

  const handleCustomDateChange = (val: string) => {
    setDateFilter({
      preset: 'custom',
      selectedDate: val,
      startDate: undefined,
      endDate: undefined,
    });
  };

  const handleRangeChange = (field: 'startDate' | 'endDate', val: string) => {
    setDateFilter(prev => ({
      ...prev,
      preset: 'custom',
      selectedDate: '',
      [field]: val,
    }));
  };

  const isFiltered = dateFilter.preset !== 'all';
  const activeLabel = getFilterDisplayLabel(dateFilter);

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-5 transition-all">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        
        {/* Left: Icon, Label & Active Filter Badge */}
        <div className="flex items-center space-x-3">
          <div className="h-10 w-10 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shrink-0 shadow-2xs">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Filter by Date
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-all ${
                  isFiltered
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-slate-100 text-slate-500 border-slate-200'
                }`}
              >
                {activeLabel}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium mt-0.5">
              Filter records, analytics, and operational metrics by exact timeframe
            </p>
          </div>
        </div>

        {/* Right: Preset Pills & Reset */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200/80 text-xs font-bold flex-wrap gap-1">
            {presets.map(p => {
              const active = dateFilter.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p.id)}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer text-xs font-bold ${
                    active
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Reset Button */}
          {isFiltered && (
            <button
              type="button"
              onClick={resetDateFilter}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition-all cursor-pointer flex items-center space-x-1"
              title="Reset date filter to All Time"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Custom Date / Range Picker */}
      {(dateFilter.preset === 'custom' || showCustomRange) && (
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center space-x-2 text-xs font-bold text-slate-700">
            <CalendarDays className="h-4 w-4 text-emerald-600" />
            <span>Select Specific Date or Custom Date Range:</span>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            {/* Single Day Picker */}
            <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs">
              <span className="text-[11px] font-semibold text-slate-500">Day:</span>
              <input
                type="date"
                value={dateFilter.selectedDate || ''}
                onChange={(e) => handleCustomDateChange(e.target.value)}
                className="bg-transparent font-mono font-bold text-slate-800 text-xs focus:outline-none cursor-pointer"
              />
            </div>

            <span className="text-slate-300 text-xs font-bold">— or range —</span>

            {/* Range Start */}
            <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs">
              <span className="text-[11px] font-semibold text-slate-500">From:</span>
              <input
                type="date"
                value={dateFilter.startDate || ''}
                onChange={(e) => handleRangeChange('startDate', e.target.value)}
                className="bg-transparent font-mono font-bold text-slate-800 text-xs focus:outline-none cursor-pointer"
              />
            </div>

            {/* Range End */}
            <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs">
              <span className="text-[11px] font-semibold text-slate-500">To:</span>
              <input
                type="date"
                value={dateFilter.endDate || ''}
                onChange={(e) => handleRangeChange('endDate', e.target.value)}
                className="bg-transparent font-mono font-bold text-slate-800 text-xs focus:outline-none cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
