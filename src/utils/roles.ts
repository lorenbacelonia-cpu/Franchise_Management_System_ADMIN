/**
 * Role-Based Access Control (RBAC) Utilities
 * Handles permissions for Super Admin vs Staff.
 * Strictly enforces that Pedicab and Tricycle users (drivers, operators, commuters, enforcers)
 * have NO ACCESS to this administrative system.
 */

export const isSuperAdmin = (admin?: { role?: string; adminId?: string } | string | null): boolean => {
  if (!admin) return false;
  const role = (typeof admin === 'string' ? admin : admin.role || '').toLowerCase().trim();
  const id = (typeof admin === 'object' && admin?.adminId ? admin.adminId : '').toUpperCase().trim();
  return (
    id === 'ADMIN' ||
    id === 'ADM-2026-001' ||
    role.includes('super') ||
    role.includes('head') ||
    role.includes('chief') ||
    role.includes('master')
  );
};

export const isStaff = (admin?: { role?: string; adminId?: string } | string | null): boolean => {
  if (!admin) return false;
  const role = (typeof admin === 'string' ? admin : admin.role || '').toLowerCase().trim();
  return role.includes('staff');
};

/**
 * Validates whether a given role string belongs to authorized administrative personnel.
 * Only Super Admin and Staff are granted access to this system.
 */
export const isAuthorizedAdminRole = (role?: string): boolean => {
  if (!role) return false;
  const r = role.toLowerCase().trim();
  return isSuperAdmin(r) || isStaff(r) || r === 'administrator' || r === 'admin';
};

/**
 * Normalizes any admin role strictly to either "Super Admin" or "Staff".
 * Completely eliminates any legacy or errant roles such as "Traffic Enforcer / Administrator".
 */
export const normalizeAdminRole = (adminOrRole?: any, fallbackAdminId?: string): 'Super Admin' | 'Staff' => {
  if (!adminOrRole && !fallbackAdminId) return 'Staff';
  if (isSuperAdmin(adminOrRole) || (fallbackAdminId && isSuperAdmin({ role: '', adminId: fallbackAdminId }))) {
    return 'Super Admin';
  }
  return 'Staff';
};

// Backwards-compatible alias for existing imports
export const isHeadAdmin = isSuperAdmin;

