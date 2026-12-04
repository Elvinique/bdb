import type { AdminRole } from './types';

export type Permission =
  | 'overview:read'
  | 'donations:read'
  | 'donations:write'
  | 'volunteers:read'
  | 'volunteers:write'
  | 'feedback:read'
  | 'feedback:write'
  | 'events:read'
  | 'events:write'
  | 'articles:read'
  | 'articles:write'
  | 'candidate:read'
  | 'candidate:write'
  | 'compliance:read'
  | 'compliance:write'
  | 'audit:read'
  | 'contact:read'
  | 'contact:write'
  | 'users:manage';

export const PERMISSION_ROLES: Record<Permission, readonly AdminRole[]> = {
  'overview:read': [
    'SUPER_ADMIN',
    'CAMPAIGN_ADMIN',
    'CONTENT_MANAGER',
    'FINANCE_ADMIN',
    'COMPLIANCE_OFFICER',
    'VOLUNTEER_MANAGER',
    'EVENTS_MANAGER',
    'COMMUNICATIONS_MANAGER',
    'VIEWER',
  ],
  'donations:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'FINANCE_ADMIN', 'COMPLIANCE_OFFICER', 'VIEWER'],
  'donations:write': ['SUPER_ADMIN', 'FINANCE_ADMIN', 'COMPLIANCE_OFFICER'],
  'volunteers:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'VOLUNTEER_MANAGER', 'VIEWER'],
  'volunteers:write': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'VOLUNTEER_MANAGER'],
  'feedback:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER', 'COMMUNICATIONS_MANAGER', 'VIEWER'],
  'feedback:write': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER', 'COMMUNICATIONS_MANAGER'],
  'events:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'EVENTS_MANAGER', 'VIEWER'],
  'events:write': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'EVENTS_MANAGER'],
  'articles:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER', 'VIEWER'],
  'articles:write': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER'],
  'candidate:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER', 'VIEWER'],
  'candidate:write': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'CONTENT_MANAGER'],
  'compliance:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'FINANCE_ADMIN', 'COMPLIANCE_OFFICER', 'VIEWER'],
  'compliance:write': ['SUPER_ADMIN', 'COMPLIANCE_OFFICER'],
  'audit:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'FINANCE_ADMIN', 'COMPLIANCE_OFFICER', 'VIEWER'],
  'contact:read': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'COMMUNICATIONS_MANAGER', 'CONTENT_MANAGER', 'VIEWER'],
  'contact:write': ['SUPER_ADMIN', 'CAMPAIGN_ADMIN', 'COMMUNICATIONS_MANAGER', 'CONTENT_MANAGER'],
  'users:manage': ['SUPER_ADMIN'],
};

export function hasPermission(userRoles: readonly AdminRole[], permission: Permission): boolean {
  const allowed = PERMISSION_ROLES[permission];
  return userRoles.some((role) => allowed.includes(role));
}
