export const ADMIN_ROLES = [
  'SUPER_ADMIN',
  'CAMPAIGN_ADMIN',
  'CONTENT_MANAGER',
  'COMPLIANCE_OFFICER',
  'VOLUNTEER_MANAGER',
  'EVENTS_MANAGER',
  'COMMUNICATIONS_MANAGER',
  'VIEWER',
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export interface AuthSessionUser {
  authUserId: string;
  profileId: string;
  email: string;
  fullName: string;
  roles: AdminRole[];
}

export interface VolunteerDbRecord {
  id: string;
  volunteerCode: string;
  fullName: string;
  email: string;
  phone: string;
  lga: string;
  ward: string;
  community: string;
  areas: string[];
  availability: string;
  skills: string;
  status: string;
  createdAt: string;
}

export interface FeedbackDbRecord {
  id: string;
  referenceCode: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  lga: string;
  ward: string;
  community: string;
  topic: string;
  message: string;
  status: string;
  createdAt: string;
}

export interface EventDbRecord {
  id: string;
  title: string;
  slug: string;
  eventType: string;
  description: string;
  eventDate: string;
  eventTime: string;
  location: string;
  lga: string;
  capacity: number;
  registeredCount: number;
  isUpcoming: boolean;
  status: string;
}

export interface EventRegistrationDbRecord {
  id: string;
  passCode: string;
  eventId: string;
  attendeeName: string;
  email: string;
  phone: string | null;
  seats: number;
  checkedIn: boolean;
  createdAt: string;
}

export interface ArticleDbRecord {
  id: string;
  title: string;
  slug: string;
  category: string;
  publicationDate: string;
  readTime: string | null;
  excerpt: string;
  content: string[];
  imageUrl: string | null;
  author: string;
  status: string;
  createdAt: string;
}

export interface ContactMessageDbRecord {
  id: string;
  referenceCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  message: string;
  status: string;
  createdAt: string;
}

export interface AuditLogDbRecord {
  id: string;
  actor: string;
  role: string;
  action: string;
  resource: string;
  resourceId: string | null;
  details: string | null;
  status: string;
  createdAt: string;
}

export interface TransparencyTotals {
  eventsCompleted: number;
  activeVolunteers: number;
  calculatedAt: string;
}
