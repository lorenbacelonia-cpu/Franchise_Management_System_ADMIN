import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useFranchise } from '../context/FranchiseContext';
import type { ActiveModule } from '../types';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  MessageSquare,
  UserCheck,
  X,
  ChevronRight,
  Volume2,
  VolumeX,
  ArrowRight,
} from 'lucide-react';

export interface NotificationItem {
  id: string;
  type: 'passenger' | 'complaint' | 'violation';
  title: string;
  description: string;
  assignedModule: ActiveModule;
  assignedModuleName: string;
  assignedTabName: string;
  vehicleCategory?: 'Tricycle' | 'Pedicab';
  plateOrMtop?: string;
  date: string;
  severity: 'high' | 'medium' | 'info';
  targetData?: any;
}

const STORAGE_KEY_SOUND = 'tabaco_trd_notification_sound_enabled';
const STORAGE_KEY_READ_IDS = 'tabaco_trd_notification_read_ids';

const loadStoredReadIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_READ_IDS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return new Set(arr);
      }
    }
  } catch (err) {
    console.debug('Failed to parse read notification IDs from storage:', err);
  }
  return new Set();
};

const saveReadIdsToStorage = (ids: Set<string>) => {
  try {
    // Keep most recent 1000 items to prevent storage bloat
    const arr = Array.from(ids).slice(-1000);
    localStorage.setItem(STORAGE_KEY_READ_IDS, JSON.stringify(arr));
  } catch (err) {
    console.debug('Failed to save read notification IDs to storage:', err);
  }
};

/**
 * High-definition synthetic chime using the browser Web Audio API.
 * Dual-tone chime: D5 (587Hz) to A5 (880Hz) with smooth harmonic shimmer.
 */
export const playNotificationChime = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => { });
    }

    const now = ctx.currentTime;

    // Tone 1: Clear fundamental bell note (D5 -> A5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    osc1.frequency.exponentialRampToValueAtTime(880.00, now + 0.12);

    gain1.gain.setValueAtTime(0.18, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);

    // Tone 2: Harmonic sparkle (A5 -> D6)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880.00, now + 0.08);
    osc2.frequency.exponentialRampToValueAtTime(1174.66, now + 0.22);

    gain2.gain.setValueAtTime(0.001, now);
    gain2.gain.setValueAtTime(0.12, now + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    osc2.connect(gain2);
    gain2.connect(ctx.destination);

    osc1.start(now);
    osc1.stop(now + 0.45);
    osc2.start(now + 0.08);
    osc2.stop(now + 0.55);
  } catch (e) {
    console.debug('Notification audio playback prevented:', e);
  }
};

export const NotificationBell: React.FC = () => {
  const {
    passengerAccounts,
    complaints,
    violations,
    setActiveModule,
  } = useFranchise();

  const [isOpen, setIsOpen] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'passenger' | 'complaint' | 'violation'>('all');
  const [readIds, setReadIds] = useState<Set<string>>(() => loadStoredReadIds());
  const [justViewedIds, setJustViewedIds] = useState<Set<string>>(new Set());
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Helper to mark notification IDs as read and persist to localStorage
  const markIdsAsRead = (idsToMark: string[]) => {
    setReadIds(prev => {
      const next = new Set(prev);
      let changed = false;
      idsToMark.forEach(id => {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      });
      if (changed) {
        saveReadIdsToStorage(next);
      }
      return changed ? next : prev;
    });
  };

  // Sound preference state (enabled by default)
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_SOUND);
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });

  const toggleSound = () => {
    setSoundEnabled(prev => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY_SOUND, String(next));
      } catch { }
      if (next) {
        playNotificationChime();
      }
      return next;
    });
  };

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setJustViewedIds(new Set());
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Build notifications from live state (Passenger Accounts, Reports/Complaints, Violations)
  const notifications = useMemo(() => {
    const list: NotificationItem[] = [];

    // 1. Mobile Passenger Accounts
    passengerAccounts.forEach(p => {
      list.push({
        id: `pass-${p.id || p.username}`,
        type: 'passenger',
        title: `New Passenger User: ${p.fullname || p.username}`,
        description: `@${p.username} registered via mobile passenger app`,
        assignedModule: 'system_access',
        assignedModuleName: 'User Managements',
        assignedTabName: 'Passenger Accounts',
        date: p.createdAt ? new Date(p.createdAt).toLocaleDateString() : 'Recent',
        severity: 'info',
        targetData: p,
      });
    });

    // 2. Passenger Complaints / Reports (Pending or Under Investigation)
    complaints.forEach(c => {
      if (c.status !== 'Resolved' && c.status !== 'Dismissed') {
        const statusTag = c.status === 'Under Investigation' ? '[Under Investigation] ' : '';
        list.push({
          id: `comp-${c.id}`,
          type: 'complaint',
          title: `${statusTag}Report: ${c.issueType}`,
          description: `Plate: ${c.cityPlateNumber || c.mtopNumber || 'N/A'} — ${c.description ? c.description.slice(0, 60) + '...' : 'Awaiting admin response'}`,
          assignedModule: 'violation_entry',
          assignedModuleName: 'Violation and Reports',
          assignedTabName: 'Reports Tab',
          vehicleCategory: c.vehicleCategory || 'Tricycle',
          plateOrMtop: c.cityPlateNumber || c.mtopNumber,
          date: c.incidentDate || 'Recent',
          severity: c.status === 'Under Investigation' ? 'info' : 'medium',
          targetData: c,
        });
      }
    });

    // 3. Violations open (Pending or Under Investigation)
    violations.forEach(v => {
      if (v.status !== 'Settled' && v.status !== 'Dismissed') {
        const statusTag = v.status === 'Under Investigation' ? '[Under Investigation] ' : '';
        list.push({
          id: `viol-${v.id}`,
          type: 'violation',
          title: `${statusTag}Citation: ${v.violationType}`,
          description: `Plate ${v.cityPlateNumber || v.mtopNumber} — Driver: ${v.driverName} (Fine: ₱${Number(v.fineAmount || 0).toLocaleString()})`,
          assignedModule: 'violation_entry',
          assignedModuleName: 'Violation and Reports',
          assignedTabName: 'Citations Tab',
          vehicleCategory: (v as any).vehicleCategory || 'Tricycle',
          plateOrMtop: v.cityPlateNumber || v.mtopNumber,
          date: v.dateSubmitted || 'Recent',
          severity: v.status === 'Under Investigation' ? 'info' : 'medium',
          targetData: v,
        });
      }
    });

    // 4. Excessive Violations / Multiple Offender Warning for Admin (exclude Dismissed cases)
    const offenderCounts = new Map<string, { plate: string; driver: string; count: number; category?: any }>();
    violations.forEach(v => {
      if (v.status === 'Dismissed') return;
      const key = (v.cityPlateNumber || v.mtopNumber || '').trim().toUpperCase();
      if (!key) return;
      const existing = offenderCounts.get(key) || { plate: key, driver: v.driverName || 'Driver', count: 0, category: (v as any).vehicleCategory };
      existing.count += 1;
      if (v.driverName && (existing.driver === 'Driver' || !existing.driver)) {
        existing.driver = v.driverName;
      }
      offenderCounts.set(key, existing);
    });
    complaints.forEach(c => {
      if (c.status === 'Dismissed') return;
      const key = (c.cityPlateNumber || c.mtopNumber || '').trim().toUpperCase();
      if (!key) return;
      const existing = offenderCounts.get(key) || { plate: key, driver: 'Driver', count: 0, category: c.vehicleCategory };
      existing.count += 1;
      offenderCounts.set(key, existing);
    });

    offenderCounts.forEach((info, key) => {
      if (info.count >= 2) {
        list.push({
          id: `repeat-${key}-${info.count}`,
          type: 'violation',
          title: `⚠️ Excessive Violations: ${info.driver}`,
          description: `Plate ${info.plate} has ${info.count} recorded violations/reports. Admin action advised.`,
          assignedModule: 'violation_entry',
          assignedModuleName: 'Violation and Reports',
          assignedTabName: 'Repeat Offenders',
          vehicleCategory: info.category || 'Tricycle',
          plateOrMtop: info.plate,
          date: 'Action Advised',
          severity: 'high',
          targetData: { multipleOffender: true, plate: info.plate },
        });
      }
    });

    return list;
  }, [passengerAccounts, complaints, violations]);

  const unreadCount = useMemo(() => {
    return notifications.filter(n => !readIds.has(n.id)).length;
  }, [notifications, readIds]);

  // Track previous notification count to trigger chime on incoming alerts
  const isFirstMountRef = useRef(true);
  const prevCountRef = useRef(unreadCount);

  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      prevCountRef.current = unreadCount;
      return;
    }

    if (unreadCount > prevCountRef.current && soundEnabled) {
      playNotificationChime();
    }
    prevCountRef.current = unreadCount;
  }, [unreadCount, soundEnabled]);

  const filteredNotifications = useMemo(() => {
    if (filterType === 'all') return notifications;
    return notifications.filter(n => n.type === filterType);
  }, [notifications, filterType]);

  const handleMarkAllRead = () => {
    const allIds = notifications.map(n => n.id);
    markIdsAsRead(allIds);
    setJustViewedIds(new Set());
  };

  const handleToggleOpen = () => {
    const willOpen = !isOpen;
    setIsOpen(willOpen);
    if (willOpen) {
      if (soundEnabled && unreadCount > 0) {
        playNotificationChime();
      }
      // Track which notifications were unread at the moment of opening
      const unreadBeforeOpen = new Set<string>();
      notifications.forEach(n => {
        if (!readIds.has(n.id)) {
          unreadBeforeOpen.add(n.id);
        }
      });
      setJustViewedIds(unreadBeforeOpen);

      // Automatically mark all current notifications as viewed/read!
      // This immediately clears the unread badge from the bell and persists to localStorage
      if (notifications.length > 0) {
        markIdsAsRead(notifications.map(n => n.id));
      }
    } else {
      setJustViewedIds(new Set());
    }
  };

  const handleNotificationClick = (item: NotificationItem) => {
    markIdsAsRead([item.id]);
    setIsOpen(false);
    setJustViewedIds(new Set());

    if (item.type === 'passenger') {
      try {
        sessionStorage.setItem('tabaco_trd_active_system_access_tab', 'citizens');
        if (item.targetData?.username || item.targetData?.fullname) {
          sessionStorage.setItem('tabaco_trd_citizen_search', item.targetData?.username || item.targetData?.fullname || '');
        }
      } catch { }
      setActiveModule('system_access');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('tabaco_switch_tab', {
          detail: {
            module: 'system_access',
            tab: 'citizens',
            search: item.targetData?.username || item.targetData?.fullname || '',
          }
        }));
      }, 50);
    } else if (item.type === 'complaint') {
      try {
        sessionStorage.setItem('tabaco_trd_active_violation_tab', 'reports');
        if (item.plateOrMtop) {
          sessionStorage.setItem('tabaco_trd_violation_search', item.plateOrMtop);
        }
        if (item.targetData?.id) {
          sessionStorage.setItem('tabaco_trd_violation_expanded', item.targetData.id);
        }
      } catch { }
      setActiveModule('violation_entry');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('tabaco_switch_tab', {
          detail: {
            module: 'violation_entry',
            tab: 'reports',
            search: item.plateOrMtop || '',
            expandedId: item.targetData?.id,
          }
        }));
      }, 50);
    } else if (item.type === 'violation') {
      const isMultiple = Boolean(item.targetData?.multipleOffender);
      const tab = isMultiple ? 'multiple_violations' : 'violations';
      try {
        sessionStorage.setItem('tabaco_trd_active_violation_tab', tab);
        if (item.plateOrMtop) {
          sessionStorage.setItem('tabaco_trd_violation_search', item.plateOrMtop);
        }
      } catch { }
      setActiveModule('violation_entry');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('tabaco_switch_tab', {
          detail: {
            module: 'violation_entry',
            tab,
            search: item.plateOrMtop || '',
          }
        }));
      }, 50);
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Icon Trigger Button */}
      <button
        type="button"
        onClick={handleToggleOpen}
        className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
        title="View Notifications"
        aria-label="View notifications"
      >
        <Bell className="h-4 w-4 text-slate-700" />

        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-black text-white shadow-xs animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Popover */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[92vw] bg-white rounded-2xl border border-slate-200 shadow-2xl z-50 overflow-hidden animate-fadeIn">
          {/* Header */}
          <div className="p-3.5 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
            <div className="flex items-center space-x-2">
              <div className="p-1.5 bg-emerald-500/20 text-emerald-400 rounded-lg">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-black tracking-tight text-white flex items-center gap-1.5">
                  <span>Notifications</span>
                  {justViewedIds.size > 0 && (
                    <span className="bg-emerald-600 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {justViewedIds.size} viewed
                    </span>
                  )}
                  {unreadCount > 0 && (
                    <span className="bg-rose-600 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {unreadCount} new
                    </span>
                  )}
                </h4>
                <p className="text-[10px] text-slate-400">Passengers, Reports &amp; Violations</p>
              </div>
            </div>

            <div className="flex items-center space-x-1.5">
              {/* Sound Toggle Button */}
              <button
                type="button"
                onClick={toggleSound}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center space-x-1 text-[10px] font-bold ${soundEnabled
                  ? 'text-emerald-400 hover:text-emerald-300 bg-emerald-950/60 border border-emerald-500/30'
                  : 'text-slate-400 hover:text-slate-300 bg-slate-800 border border-slate-700'
                  }`}
                title={soundEnabled ? 'Notification chime ON (Click to mute)' : 'Notification chime OFF (Click to turn on)'}
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sound ON</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Muted</span>
                  </>
                )}
              </button>

              {(unreadCount > 0 || justViewedIds.size > 0) && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 px-2 py-1 rounded hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Type Filter Pills */}
          <div className="flex items-center gap-1 p-2 bg-slate-50 border-b border-slate-200 overflow-x-auto text-[11px] no-scrollbar">
            {(['all', 'passenger', 'complaint', 'violation'] as const).map(type => {
              const labelMap: Record<string, string> = {
                all: `All (${notifications.length})`,
                passenger: `Passengers (${notifications.filter(n => n.type === 'passenger').length})`,
                complaint: `Reports (${notifications.filter(n => n.type === 'complaint').length})`,
                violation: `Violations (${notifications.filter(n => n.type === 'violation').length})`,
              };
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFilterType(type)}
                  className={`px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap transition-all cursor-pointer ${filterType === type
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                    }`}
                >
                  {labelMap[type]}
                </button>
              );
            })}
          </div>

          {/* Notifications List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {filteredNotifications.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 mb-2 opacity-80" />
                <p className="text-xs font-bold text-slate-700">All caught up!</p>
                <p className="text-[11px] text-slate-400 mt-0.5">No pending alerts requiring attention.</p>
              </div>
            ) : (
              filteredNotifications.map(item => {
                const isJustViewed = justViewedIds.has(item.id);
                const isUnread = !readIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => handleNotificationClick(item)}
                    className={`p-3 transition-colors cursor-pointer flex items-start space-x-3 hover:bg-slate-50 ${
                      isUnread || isJustViewed ? 'bg-emerald-50/50' : 'bg-white'
                    }`}
                  >
                    {/* Icon based on notification type */}
                    <div className="shrink-0 mt-0.5">
                      {item.type === 'passenger' && (
                        <div className="p-2 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <UserCheck className="w-4 h-4" />
                        </div>
                      )}
                      {item.type === 'complaint' && (
                        <div className="p-2 rounded-xl bg-rose-100 text-rose-700 border border-rose-200">
                          <MessageSquare className="w-4 h-4" />
                        </div>
                      )}
                      {item.type === 'violation' && (
                        <div className="p-2 rounded-xl bg-orange-100 text-orange-700 border border-orange-200">
                          <AlertTriangle className="w-4 h-4" />
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center space-x-1.5 flex-wrap">
                          {item.vehicleCategory && (
                            <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full border ${item.vehicleCategory === 'Pedicab'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}>
                              {item.vehicleCategory}
                            </span>
                          )}
                          {item.plateOrMtop && (
                            <span className="text-[10px] font-mono font-bold text-slate-800 bg-slate-100 px-1.5 py-0.2 rounded">
                              {item.plateOrMtop}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0 font-medium flex items-center gap-1.5">
                          {isJustViewed && (
                            <span className="bg-emerald-100 text-emerald-800 text-[9px] font-bold px-1.5 py-0.2 rounded-full border border-emerald-300">
                              Viewed
                            </span>
                          )}
                          {isUnread && (
                            <span className="bg-rose-100 text-rose-700 text-[9px] font-bold px-1.5 py-0.2 rounded-full border border-rose-300">
                              New
                            </span>
                          )}
                          <span>{item.date}</span>
                        </span>
                      </div>

                      <h5 className="text-xs font-bold text-slate-900 mt-1 truncate">
                        {item.title}
                      </h5>
                      <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                        {item.description}
                      </p>

                      {/* Assigned Module Destination Pill & Navigation Link */}
                      <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px]">
                        <div className="flex items-center space-x-1 min-w-0">
                          <span className="text-slate-400 font-medium">Assigned:</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold border border-slate-200 truncate">
                            {item.assignedModuleName} &rarr; {item.assignedTabName}
                          </span>
                        </div>
                        <span className="shrink-0 font-bold text-emerald-600 flex items-center gap-0.5 ml-2 hover:underline">
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-slate-300 shrink-0 self-center" />
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="p-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between px-3">
            <span className="text-[10px] text-slate-400">
              Live updates with sound
            </span>
            <button
              type="button"
              onClick={playNotificationChime}
              className="text-[10px] font-bold text-sky-600 hover:text-sky-700 cursor-pointer"
            >
              Test Chime
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
