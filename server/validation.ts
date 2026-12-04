import { z } from 'zod';
import { ADMIN_ROLES } from './types';

const cleanText = (maxLen: number) =>
  z
    .string()
    .trim()
    .min(1, 'Field is required')
    .max(maxLen, `Must be at most ${maxLen} characters`);

const optionalCleanText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Must be at most ${maxLen} characters`)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined));

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(254),
  password: z.string().min(8, 'Password must be at least 8 characters').max(256),
});

export const volunteerSchema = z.object({
  fullName: cleanText(120),
  email: z.string().trim().email('Valid email address is required').max(254),
  phone: cleanText(30),
  lga: cleanText(80),
  ward: optionalCleanText(80).default('Constituency General'),
  community: optionalCleanText(120).default('Urban Central'),
  areas: z.array(z.string().trim().min(1).max(80)).max(12).optional().default([]),
  availability: z
    .enum(['Weekends', 'Weekdays', 'Flexible', 'Full-time'])
    .optional()
    .default('Weekends'),
  skills: optionalCleanText(200),
  consentVolunteer: z.boolean().optional().default(true),
  consentUpdates: z.boolean().optional().default(false),
});

export const feedbackSchema = z.object({
  fullName: cleanText(120),
  email: z
    .string()
    .trim()
    .email('Valid email address is required')
    .max(254)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  phone: optionalCleanText(30),
  lga: cleanText(80),
  ward: optionalCleanText(80).default('Constituency General'),
  community: cleanText(120),
  topic: cleanText(80),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
});

export const eventRsvpSchema = z.object({
  eventId: cleanText(80),
  name: cleanText(120),
  email: z.string().trim().email('Valid email address is required').max(254),
  phone: optionalCleanText(30),
  seats: z.coerce.number().int().min(1).max(10).default(1),
});

export const contactSchema = z.object({
  name: cleanText(120),
  email: z.string().trim().email('Valid email address is required').max(254),
  phone: optionalCleanText(30),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
});

export const newsletterSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(254),
});

export const donationInitSchema = z.object({
  donorName: cleanText(120),
  email: z.string().trim().email('Valid email address is required').max(254),
  phone: optionalCleanText(30),
  amount: z.coerce.number().finite().positive('Amount must be positive'),
  currency: z.literal('NGN').optional().default('NGN'),
  frequency: z.enum(['one-time', 'monthly']).optional().default('one-time'),
  lga: optionalCleanText(80),
  state: optionalCleanText(80).default('Rivers State'),
  paymentMethod: z.enum(['card', 'transfer', 'ussd']).optional().default('card'),
  declarationsAccepted: z.literal(true, {
    errorMap: () => ({
      message: 'Electoral Act statutory declarations must be accepted before contribution.',
    }),
  }),
  idempotencyKey: optionalCleanText(128),
});

export const donationVerifySchema = z.object({
  reference: cleanText(120),
  transactionId: z.union([z.string().trim().min(1).max(80), z.number().int().positive()]).transform(String),
});

export const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().trim().min(1, 'Message cannot be empty').max(2000),
      })
    )
    .min(1, 'At least one message is required')
    .max(20, 'Conversation history exceeds maximum turn limit'),
});

export const adminVolunteerStatusSchema = z.object({
  status: z.enum(['NEW', 'CONTACTED', 'VERIFIED', 'ACTIVE', 'INACTIVE', 'ARCHIVED']),
});

export const adminFeedbackStatusSchema = z.object({
  status: z.enum(['NEW', 'REVIEWING', 'ASSIGNED', 'RESPONDED', 'CLOSED', 'ARCHIVED']),
  internalNotes: optionalCleanText(1000),
});

export const adminDonationStatusSchema = z.object({
  paymentStatus: z.enum(['pending', 'processing', 'successful', 'failed', 'cancelled', 'refunded']),
  note: optionalCleanText(500),
});

export const adminCandidateUpdateSchema = z.object({
  candidateName: cleanText(150).optional(),
  constituencyName: cleanText(150).optional(),
  stateName: cleanText(80).optional(),
  partyName: cleanText(120).optional(),
  campaignSlogan: cleanText(200).optional(),
  subSlogan: optionalCleanText(250),
  campaignEmail: z
    .string()
    .trim()
    .email('Valid email required')
    .max(254)
    .optional(),
  campaignPhone: optionalCleanText(40),
  headquartersAddress: optionalCleanText(250),
});

export const adminComplianceUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  complianceApproved: z.boolean().optional(),
  minAmountNgn: z.coerce.number().min(100).max(1000000).optional(),
  maxAmountNgn: z.coerce.number().min(500).max(50000000).optional(),
  reviewedBy: optionalCleanText(150),
});

export const adminArticleSchema = z.object({
  title: cleanText(220),
  slug: cleanText(160).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  category: z.enum(['Campaign', 'Community', 'Policy', 'Events', 'Updates']),
  publicationDate: cleanText(40),
  readTime: optionalCleanText(30).default('4 min read'),
  excerpt: cleanText(500),
  content: z.array(cleanText(4000)).min(1).max(30),
  imageUrl: optionalCleanText(300),
  author: cleanText(120),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional().default('PUBLISHED'),
});

export const adminRoleAssignSchema = z.object({
  profileId: z.string().uuid('Valid profile UUID is required'),
  roleId: z.enum(ADMIN_ROLES),
  action: z.enum(['assign', 'revoke']),
});
