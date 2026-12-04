export const ADMIN_ROLES = [
  'SUPER_ADMIN',
  'CAMPAIGN_ADMIN',
  'CONTENT_MANAGER',
  'FINANCE_ADMIN',
  'COMPLIANCE_OFFICER',
  'VOLUNTEER_MANAGER',
  'EVENTS_MANAGER',
  'COMMUNICATIONS_MANAGER',
  'VIEWER',
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'successful'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export type VerificationStatus = 'unverified' | 'verified' | 'mismatch' | 'failed';

export interface AuthSessionUser {
  authUserId: string;
  profileId: string;
  email: string;
  fullName: string;
  roles: AdminRole[];
}

export interface AuthoritativeFundraisingConfig {
  office: string;
  constituency: string;
  state: string;
  statutoryAuthority: string;
  expenditureLimitNgn: number;
  individualContributionLimitNgn: number;
  minAmountNgn: number;
  maxAmountNgn: number;
  supportedCurrencies: string[];
  paymentProvider: 'flutterwave';
  paymentEnvironment: 'test' | 'production';
  providerConfigured: boolean;
  complianceApproved: boolean;
  dbEnabled: boolean;
  enabled: boolean;
  liveFundraisingEnabled: boolean;
  testMode: boolean;
  publicKey: string;
  unavailableReason: string | null;
}

export interface DonationDbRecord {
  id: string;
  reference: string;
  donorName: string;
  email: string;
  phone: string | null;
  amount: number;
  currency: string;
  frequency: 'one-time' | 'monthly';
  lga: string | null;
  state: string;
  paymentMethod: string;
  paymentProvider: string;
  paymentStatus: PaymentStatus;
  verificationStatus: VerificationStatus;
  environment: 'test' | 'production';
  flwTransactionId: string | null;
  flwRef: string | null;
  status: string;
  complianceChecked: boolean;
  verifiedAt: string | null;
  refundedAt: string | null;
  providerMetadata: Record<string, unknown>;
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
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
  totalContributionsAmount: number;
  supporterCount: number;
  eventsCompleted: number;
  activeVolunteers: number;
  excludesTestTransactions: true;
  calculatedAt: string;
}
