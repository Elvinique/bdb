import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { ServerConfig } from './env';
import type {
  AdminRole,
  ArticleDbRecord,
  AuditLogDbRecord,
  ContactMessageDbRecord,
  EventDbRecord,
  EventRegistrationDbRecord,
  FeedbackDbRecord,
  TransparencyTotals,
  VolunteerDbRecord,
} from './types';
import { ADMIN_ROLES } from './types';

export class StoreError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'StoreError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface ProfileWithRoles {
  profileId: string;
  authUserId: string | null;
  email: string;
  fullName: string;
  isActive: boolean;
  roles: AdminRole[];
}

export interface CampaignStore {
  isConfigured(): boolean;
  getProfileWithRolesByAuthUser(authUserId: string, email?: string): Promise<ProfileWithRoles | null>;
  listAdminUsers(): Promise<ProfileWithRoles[]>;
  assignOrRevokeRole(profileId: string, roleId: AdminRole, action: 'assign' | 'revoke', assignedByProfileId: string): Promise<void>;

  getPublicTransparencyTotals(): Promise<TransparencyTotals>;
  getPublicEvents(): Promise<EventDbRecord[]>;
  getPublicArticles(): Promise<ArticleDbRecord[]>;
  getPublicCandidateProfile(): Promise<Record<string, unknown> | null>;
  updateCandidateProfile(input: Record<string, unknown>): Promise<Record<string, unknown>>;

  createVolunteer(input: {
    volunteerCode: string;
    fullName: string;
    email: string;
    phone: string;
    lga: string;
    ward: string;
    community: string;
    areas: string[];
    availability: string;
    skills?: string;
    consentVolunteer: boolean;
    consentUpdates: boolean;
  }): Promise<VolunteerDbRecord>;
  listVolunteers(): Promise<VolunteerDbRecord[]>;
  updateVolunteerStatus(id: string, status: string): Promise<VolunteerDbRecord>;

  createFeedback(input: {
    referenceCode: string;
    fullName: string;
    email?: string;
    phone?: string;
    lga: string;
    ward: string;
    community: string;
    topic: string;
    message: string;
  }): Promise<FeedbackDbRecord>;
  listFeedback(): Promise<FeedbackDbRecord[]>;
  updateFeedbackStatus(id: string, status: string, internalNotes?: string): Promise<FeedbackDbRecord>;

  reserveEventSeats(input: {
    eventId: string;
    passCode: string;
    attendeeName: string;
    email: string;
    phone?: string;
    seats: number;
  }): Promise<{ passCode: string; eventId: string; registeredCount: number; capacity: number }>;
  listEventRegistrations(eventId: string): Promise<EventRegistrationDbRecord[]>;
  checkInEventRegistration(eventId: string, registrationId: string, checkedIn: boolean): Promise<EventRegistrationDbRecord>;

  createContactMessage(input: {
    referenceCode: string;
    fullName: string;
    email: string;
    phone?: string;
    message: string;
  }): Promise<ContactMessageDbRecord>;
  listContactMessages(): Promise<ContactMessageDbRecord[]>;

  upsertNewsletterSubscriber(email: string): Promise<{ email: string; alreadySubscribed: boolean }>;

  createArticle(input: {
    id: string;
    title: string;
    slug: string;
    category: string;
    publicationDate: string;
    readTime?: string;
    excerpt: string;
    content: string[];
    imageUrl?: string;
    author: string;
    status: string;
  }): Promise<ArticleDbRecord>;
  updateArticle(id: string, input: Partial<{
    title: string;
    category: string;
    excerpt: string;
    content: string[];
    status: string;
  }>): Promise<ArticleDbRecord>;

  appendAuditLog(input: {
    actor: string;
    role: string;
    action: string;
    resource: string;
    resourceId?: string | null;
    details?: string | null;
    status?: string;
  }): Promise<AuditLogDbRecord | null>;
  listAuditLogs(limit?: number): Promise<AuditLogDbRecord[]>;
}

function handlePgError(err: { code?: string; message?: string }, fallbackMessage: string): never {
  if (err.code === '23505') {
    throw new StoreError(409, 'DUPLICATE_RECORD', 'A conflicting or duplicate record already exists.');
  }
  if (err.code === '23503') {
    throw new StoreError(400, 'INVALID_REFERENCE', 'Referenced parent record does not exist.');
  }
  if (err.code === '23514') {
    throw new StoreError(422, 'CONSTRAINT_VIOLATION', 'Submitted values violate database constraints.');
  }
  if (err.message?.includes('EVENT_FULL')) {
    throw new StoreError(409, 'EVENT_FULL', 'Not enough seats remaining for this event.');
  }
  if (err.message?.includes('DUPLICATE_RSVP')) {
    throw new StoreError(409, 'DUPLICATE_RSVP', 'This email is already registered for this event.');
  }
  if (err.message?.includes('EVENT_NOT_FOUND')) {
    throw new StoreError(404, 'EVENT_NOT_FOUND', 'The selected event could not be found.');
  }
  if (err.message?.includes('EVENT_UNAVAILABLE')) {
    throw new StoreError(400, 'EVENT_UNAVAILABLE', 'This event is not currently open for registration.');
  }
  throw new StoreError(500, 'DATABASE_ERROR', fallbackMessage);
}

export class SupabaseCampaignStore implements CampaignStore {
  private readonly client: SupabaseClient | null;

  constructor(config: ServerConfig) {
    if (config.supabaseUrl && config.supabaseServiceRoleKey) {
      this.client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } else {
      this.client = null;
    }
  }

  isConfigured(): boolean {
    return this.client !== null;
  }

  private db(): SupabaseClient {
    if (!this.client) {
      throw new StoreError(
        503,
        'DATABASE_UNCONFIGURED',
        'Database service is not configured. Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.'
      );
    }
    return this.client;
  }

  async getProfileWithRolesByAuthUser(authUserId: string, email?: string): Promise<ProfileWithRoles | null> {
    const db = this.db();
    const { data: initialProfile, error } = await db
      .from('profiles')
      .select('id, auth_user_id, email, full_name, is_active')
      .eq('auth_user_id', authUserId)
      .maybeSingle();

    let profile = initialProfile;

    if (error) handlePgError(error, 'Failed to query administrator profile.');

    if (!profile && email) {
      const { data: emailMatch, error: emailErr } = await db
        .from('profiles')
        .select('id, auth_user_id, email, full_name, is_active')
        .eq('email', email.toLowerCase())
        .is('auth_user_id', null)
        .maybeSingle();

      if (emailErr) handlePgError(emailErr, 'Failed to query administrator profile by email.');
      if (emailMatch) {
        const { data: linked, error: linkErr } = await db
          .from('profiles')
          .update({ auth_user_id: authUserId, updated_at: new Date().toISOString() })
          .eq('id', emailMatch.id)
          .is('auth_user_id', null)
          .select('id, auth_user_id, email, full_name, is_active')
          .single();
        if (linkErr) handlePgError(linkErr, 'Failed to link administrator profile.');
        profile = linked;
      }
    }

    if (!profile) return null;

    const { data: roleRows, error: roleErr } = await db
      .from('user_roles')
      .select('role_id')
      .eq('profile_id', profile.id);

    if (roleErr) handlePgError(roleErr, 'Failed to query administrator roles.');

    const roles = (roleRows || [])
      .map((r) => r.role_id as AdminRole)
      .filter((r) => (ADMIN_ROLES as readonly string[]).includes(r));

    return {
      profileId: profile.id,
      authUserId: profile.auth_user_id,
      email: profile.email,
      fullName: profile.full_name,
      isActive: Boolean(profile.is_active),
      roles,
    };
  }

  async listAdminUsers(): Promise<ProfileWithRoles[]> {
    const db = this.db();
    const { data: profiles, error } = await db
      .from('profiles')
      .select('id, auth_user_id, email, full_name, is_active')
      .order('created_at', { ascending: true });
    if (error) handlePgError(error, 'Failed to list profiles.');

    const { data: allRoles, error: rolesErr } = await db
      .from('user_roles')
      .select('profile_id, role_id');
    if (rolesErr) handlePgError(rolesErr, 'Failed to list role assignments.');

    const roleMap = new Map<string, AdminRole[]>();
    for (const row of allRoles || []) {
      const list = roleMap.get(row.profile_id) || [];
      if ((ADMIN_ROLES as readonly string[]).includes(row.role_id)) {
        list.push(row.role_id as AdminRole);
      }
      roleMap.set(row.profile_id, list);
    }

    return (profiles || []).map((p) => ({
      profileId: p.id,
      authUserId: p.auth_user_id,
      email: p.email,
      fullName: p.full_name,
      isActive: Boolean(p.is_active),
      roles: roleMap.get(p.id) || [],
    }));
  }

  async assignOrRevokeRole(
    profileId: string,
    roleId: AdminRole,
    action: 'assign' | 'revoke',
    assignedByProfileId: string
  ): Promise<void> {
    const db = this.db();
    if (action === 'assign') {
      const { error } = await db
        .from('user_roles')
        .upsert(
          { profile_id: profileId, role_id: roleId, assigned_by: assignedByProfileId },
          { onConflict: 'profile_id,role_id' }
        );
      if (error) handlePgError(error, 'Failed to assign role.');
    } else {
      const { error } = await db
        .from('user_roles')
        .delete()
        .eq('profile_id', profileId)
        .eq('role_id', roleId);
      if (error) handlePgError(error, 'Failed to revoke role.');
    }
  }

  async getPublicTransparencyTotals(): Promise<TransparencyTotals> {
    if (!this.client) {
      return {
        eventsCompleted: 0,
        activeVolunteers: 0,
        calculatedAt: new Date().toISOString(),
      };
    }

    const { data, error } = await this.client.rpc('get_public_transparency_totals');
    if (error) {
      handlePgError(error, 'Failed to compute public civic transparency totals.');
    }

    const parsed = (data || {}) as Record<string, unknown>;
    return {
      eventsCompleted: Number(parsed.eventsCompleted || 0),
      activeVolunteers: Number(parsed.activeVolunteers || 0),
      calculatedAt: new Date().toISOString(),
    };
  }

  async getPublicEvents(): Promise<EventDbRecord[]> {
    if (!this.client) return [];
    const { data, error } = await this.client
      .from('events')
      .select('*')
      .eq('status', 'PUBLISHED')
      .order('created_at', { ascending: true });
    if (error) handlePgError(error, 'Failed to load published events.');
    return (data || []).map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug,
      eventType: row.event_type,
      description: row.description,
      eventDate: row.event_date,
      eventTime: row.event_time,
      location: row.location,
      lga: row.lga,
      capacity: Number(row.capacity),
      registeredCount: Number(row.registered_count),
      isUpcoming: Boolean(row.is_upcoming),
      status: row.status,
    }));
  }

  async getPublicArticles(): Promise<ArticleDbRecord[]> {
    if (!this.client) return [];
    const { data, error } = await this.client
      .from('articles')
      .select('*')
      .eq('status', 'PUBLISHED')
      .order('created_at', { ascending: false });
    if (error) handlePgError(error, 'Failed to load published articles.');
    return (data || []).map((row) => ({
      id: row.id,
      title: row.title,
      slug: row.slug,
      category: row.category,
      publicationDate: row.publication_date,
      readTime: row.read_time ?? null,
      excerpt: row.excerpt,
      content: Array.isArray(row.content) ? row.content : [String(row.content || '')],
      imageUrl: row.image_url ?? null,
      author: row.author,
      status: row.status,
      createdAt: row.created_at,
    }));
  }

  async getPublicCandidateProfile(): Promise<Record<string, unknown> | null> {
    if (!this.client) return null;
    const { data, error } = await this.client
      .from('candidate_profile')
      .select('*')
      .limit(1)
      .maybeSingle();
    if (error) handlePgError(error, 'Failed to load candidate profile.');
    return data || null;
  }

  async updateCandidateProfile(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const db = this.db();
    const existing = await this.getPublicCandidateProfile();
    const payload = {
      candidate_name: input.candidateName,
      constituency_name: input.constituencyName,
      state_name: input.stateName,
      party_name: input.partyName,
      campaign_slogan: input.campaignSlogan,
      sub_slogan: input.subSlogan,
      campaign_email: input.campaignEmail,
      campaign_phone: input.campaignPhone,
      headquarters_address: input.headquartersAddress,
      updated_at: new Date().toISOString(),
    };

    const cleanPayload = Object.fromEntries(
      Object.entries(payload).filter(([, v]) => v !== undefined)
    );

    if (existing && typeof existing.id === 'string') {
      const { data, error } = await db
        .from('candidate_profile')
        .update(cleanPayload)
        .eq('id', existing.id)
        .select('*')
        .single();
      if (error) handlePgError(error, 'Failed to update candidate profile.');
      return data;
    }

    const { data, error } = await db
      .from('candidate_profile')
      .insert({
        candidate_name: input.candidateName || 'Engr. Buradum Baribefe Daniel',
        office_sought: 'Federal House of Representatives',
        constituency_name: input.constituencyName || 'Khana/Gokana Federal Constituency',
        state_name: input.stateName || 'Rivers State',
        party_name: input.partyName || 'New Nigeria Peoples Party (NNPP)',
        party_abbreviation: 'NNPP',
        campaign_slogan: input.campaignSlogan || "Let's Build As One",
        election_year: '2027',
        ...cleanPayload,
      })
      .select('*')
      .single();
    if (error) handlePgError(error, 'Failed to persist candidate profile.');
    return data;
  }

  async createVolunteer(input: {
    volunteerCode: string;
    fullName: string;
    email: string;
    phone: string;
    lga: string;
    ward: string;
    community: string;
    areas: string[];
    availability: string;
    skills?: string;
    consentVolunteer: boolean;
    consentUpdates: boolean;
  }): Promise<VolunteerDbRecord> {
    const db = this.db();
    const { data, error } = await db
      .from('volunteers')
      .insert({
        volunteer_code: input.volunteerCode,
        full_name: input.fullName,
        email: input.email.toLowerCase(),
        phone: input.phone,
        lga: input.lga,
        ward: input.ward,
        community: input.community,
        areas: input.areas,
        availability: input.availability,
        skills: input.skills || '',
        consent_volunteer: input.consentVolunteer,
        consent_updates: input.consentUpdates,
        status: 'ACTIVE',
      })
      .select('*')
      .single();

    if (error) handlePgError(error, 'Failed to persist volunteer registration.');
    return {
      id: data.id,
      volunteerCode: data.volunteer_code,
      fullName: data.full_name,
      email: data.email,
      phone: data.phone,
      lga: data.lga,
      ward: data.ward,
      community: data.community,
      areas: Array.isArray(data.areas) ? data.areas : [],
      availability: data.availability,
      skills: data.skills || '',
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async listVolunteers(): Promise<VolunteerDbRecord[]> {
    const db = this.db();
    const { data, error } = await db
      .from('volunteers')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) handlePgError(error, 'Failed to load volunteers.');
    return (data || []).map((row) => ({
      id: row.id,
      volunteerCode: row.volunteer_code,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      lga: row.lga,
      ward: row.ward,
      community: row.community,
      areas: Array.isArray(row.areas) ? row.areas : [],
      availability: row.availability,
      skills: row.skills || '',
      status: row.status,
      createdAt: row.created_at,
    }));
  }

  async updateVolunteerStatus(id: string, status: string): Promise<VolunteerDbRecord> {
    const db = this.db();
    const { data, error } = await db
      .from('volunteers')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) handlePgError(error, 'Failed to update volunteer status.');
    if (!data) throw new StoreError(404, 'VOLUNTEER_NOT_FOUND', 'Volunteer record not found.');
    return {
      id: data.id,
      volunteerCode: data.volunteer_code,
      fullName: data.full_name,
      email: data.email,
      phone: data.phone,
      lga: data.lga,
      ward: data.ward,
      community: data.community,
      areas: Array.isArray(data.areas) ? data.areas : [],
      availability: data.availability,
      skills: data.skills || '',
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async createFeedback(input: {
    referenceCode: string;
    fullName: string;
    email?: string;
    phone?: string;
    lga: string;
    ward: string;
    community: string;
    topic: string;
    message: string;
  }): Promise<FeedbackDbRecord> {
    const db = this.db();
    const { data, error } = await db
      .from('community_feedback')
      .insert({
        reference_code: input.referenceCode,
        full_name: input.fullName,
        email: input.email ? input.email.toLowerCase() : null,
        phone: input.phone || null,
        lga: input.lga,
        ward: input.ward,
        community: input.community,
        topic: input.topic,
        message: input.message,
        status: 'NEW',
      })
      .select('*')
      .single();

    if (error) handlePgError(error, 'Failed to persist community feedback.');
    return {
      id: data.id,
      referenceCode: data.reference_code,
      fullName: data.full_name,
      email: data.email ?? null,
      phone: data.phone ?? null,
      lga: data.lga,
      ward: data.ward,
      community: data.community,
      topic: data.topic,
      message: data.message,
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async listFeedback(): Promise<FeedbackDbRecord[]> {
    const db = this.db();
    const { data, error } = await db
      .from('community_feedback')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) handlePgError(error, 'Failed to load community feedback.');
    return (data || []).map((row) => ({
      id: row.id,
      referenceCode: row.reference_code,
      fullName: row.full_name,
      email: row.email ?? null,
      phone: row.phone ?? null,
      lga: row.lga,
      ward: row.ward,
      community: row.community,
      topic: row.topic,
      message: row.message,
      status: row.status,
      createdAt: row.created_at,
    }));
  }

  async updateFeedbackStatus(id: string, status: string, internalNotes?: string): Promise<FeedbackDbRecord> {
    const db = this.db();
    const updates: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
    if (internalNotes !== undefined) updates.internal_notes = internalNotes;
    const { data, error } = await db
      .from('community_feedback')
      .update(updates)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) handlePgError(error, 'Failed to update feedback status.');
    if (!data) throw new StoreError(404, 'FEEDBACK_NOT_FOUND', 'Feedback record not found.');
    return {
      id: data.id,
      referenceCode: data.reference_code,
      fullName: data.full_name,
      email: data.email ?? null,
      phone: data.phone ?? null,
      lga: data.lga,
      ward: data.ward,
      community: data.community,
      topic: data.topic,
      message: data.message,
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async reserveEventSeats(input: {
    eventId: string;
    passCode: string;
    attendeeName: string;
    email: string;
    phone?: string;
    seats: number;
  }): Promise<{ passCode: string; eventId: string; registeredCount: number; capacity: number }> {
    const db = this.db();
    const { data, error } = await db.rpc('reserve_event_seats', {
      p_event_id: input.eventId,
      p_pass_code: input.passCode,
      p_attendee_name: input.attendeeName,
      p_email: input.email.toLowerCase(),
      p_phone: input.phone || '',
      p_seats: input.seats,
    });
    if (error) handlePgError(error, 'Failed to reserve event seats.');
    const res = (data || {}) as Record<string, unknown>;
    return {
      passCode: String(res.pass_code || input.passCode),
      eventId: String(res.event_id || input.eventId),
      registeredCount: Number(res.registered_count || 0),
      capacity: Number(res.capacity || 0),
    };
  }

  async listEventRegistrations(eventId: string): Promise<EventRegistrationDbRecord[]> {
    const db = this.db();
    const { data, error } = await db
      .from('event_registrations')
      .select('*')
      .eq('event_id', eventId)
      .order('created_at', { ascending: false });
    if (error) handlePgError(error, 'Failed to load event registrations.');
    return (data || []).map((row) => ({
      id: row.id,
      passCode: row.pass_code,
      eventId: row.event_id,
      attendeeName: row.attendee_name,
      email: row.email,
      phone: row.phone ?? null,
      seats: Number(row.seats),
      checkedIn: Boolean(row.checked_in),
      createdAt: row.created_at,
    }));
  }

  async checkInEventRegistration(
    eventId: string,
    registrationId: string,
    checkedIn: boolean
  ): Promise<EventRegistrationDbRecord> {
    const db = this.db();
    const { data, error } = await db
      .from('event_registrations')
      .update({ checked_in: checkedIn })
      .eq('event_id', eventId)
      .eq('id', registrationId)
      .select('*')
      .maybeSingle();
    if (error) handlePgError(error, 'Failed to update event check-in.');
    if (!data) throw new StoreError(404, 'REGISTRATION_NOT_FOUND', 'Registration not found.');
    return {
      id: data.id,
      passCode: data.pass_code,
      eventId: data.event_id,
      attendeeName: data.attendee_name,
      email: data.email,
      phone: data.phone ?? null,
      seats: Number(data.seats),
      checkedIn: Boolean(data.checked_in),
      createdAt: data.created_at,
    };
  }

  async createContactMessage(input: {
    referenceCode: string;
    fullName: string;
    email: string;
    phone?: string;
    message: string;
  }): Promise<ContactMessageDbRecord> {
    const db = this.db();
    const { data, error } = await db
      .from('contact_messages')
      .insert({
        reference_code: input.referenceCode,
        full_name: input.fullName,
        email: input.email.toLowerCase(),
        phone: input.phone || null,
        message: input.message,
        status: 'NEW',
      })
      .select('*')
      .single();
    if (error) handlePgError(error, 'Failed to persist contact message.');
    return {
      id: data.id,
      referenceCode: data.reference_code,
      fullName: data.full_name,
      email: data.email,
      phone: data.phone ?? null,
      message: data.message,
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async listContactMessages(): Promise<ContactMessageDbRecord[]> {
    const db = this.db();
    const { data, error } = await db
      .from('contact_messages')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) handlePgError(error, 'Failed to load contact messages.');
    return (data || []).map((row) => ({
      id: row.id,
      referenceCode: row.reference_code,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone ?? null,
      message: row.message,
      status: row.status,
      createdAt: row.created_at,
    }));
  }

  async upsertNewsletterSubscriber(email: string): Promise<{ email: string; alreadySubscribed: boolean }> {
    const db = this.db();
    const normalized = email.toLowerCase().trim();
    const { data: existing, error: findErr } = await db
      .from('newsletter_subscribers')
      .select('id, status')
      .eq('email', normalized)
      .maybeSingle();
    if (findErr) handlePgError(findErr, 'Failed to check newsletter subscription.');

    if (existing && existing.status === 'SUBSCRIBED') {
      return { email: normalized, alreadySubscribed: true };
    }

    const { error } = await db.from('newsletter_subscribers').upsert(
      {
        email: normalized,
        status: 'SUBSCRIBED',
        subscribed_at: new Date().toISOString(),
        unsubscribed_at: null,
      },
      { onConflict: 'email' }
    );
    if (error) handlePgError(error, 'Failed to persist newsletter subscription.');
    return { email: normalized, alreadySubscribed: false };
  }

  async createArticle(input: {
    id: string;
    title: string;
    slug: string;
    category: string;
    publicationDate: string;
    readTime?: string;
    excerpt: string;
    content: string[];
    imageUrl?: string;
    author: string;
    status: string;
  }): Promise<ArticleDbRecord> {
    const db = this.db();
    const { data, error } = await db
      .from('articles')
      .insert({
        id: input.id,
        title: input.title,
        slug: input.slug,
        category: input.category,
        publication_date: input.publicationDate,
        read_time: input.readTime || '4 min read',
        excerpt: input.excerpt,
        content: input.content,
        image_url: input.imageUrl || null,
        author: input.author,
        status: input.status,
      })
      .select('*')
      .single();
    if (error) handlePgError(error, 'Failed to create article.');
    return {
      id: data.id,
      title: data.title,
      slug: data.slug,
      category: data.category,
      publicationDate: data.publication_date,
      readTime: data.read_time ?? null,
      excerpt: data.excerpt,
      content: Array.isArray(data.content) ? data.content : [],
      imageUrl: data.image_url ?? null,
      author: data.author,
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async updateArticle(
    id: string,
    input: Partial<{ title: string; category: string; excerpt: string; content: string[]; status: string }>
  ): Promise<ArticleDbRecord> {
    const db = this.db();
    const updates = Object.fromEntries(
      Object.entries({
        title: input.title,
        category: input.category,
        excerpt: input.excerpt,
        content: input.content,
        status: input.status,
      }).filter(([, v]) => v !== undefined)
    );
    const { data, error } = await db
      .from('articles')
      .update(updates)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) handlePgError(error, 'Failed to update article.');
    if (!data) throw new StoreError(404, 'ARTICLE_NOT_FOUND', 'Article not found.');
    return {
      id: data.id,
      title: data.title,
      slug: data.slug,
      category: data.category,
      publicationDate: data.publication_date,
      readTime: data.read_time ?? null,
      excerpt: data.excerpt,
      content: Array.isArray(data.content) ? data.content : [],
      imageUrl: data.image_url ?? null,
      author: data.author,
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async appendAuditLog(input: {
    actor: string;
    role: string;
    action: string;
    resource: string;
    resourceId?: string | null;
    details?: string | null;
    status?: string;
  }): Promise<AuditLogDbRecord | null> {
    if (!this.client) return null;
    const { data, error } = await this.client
      .from('audit_logs')
      .insert({
        actor: input.actor,
        role: input.role,
        action: input.action,
        resource: input.resource,
        resource_id: input.resourceId ?? null,
        details: input.details ?? null,
        status: input.status || 'SUCCESS',
      })
      .select('*')
      .single();
    if (error) {
      console.error('Audit log persistence error:', error.message);
      return null;
    }
    return {
      id: data.id,
      actor: data.actor,
      role: data.role,
      action: data.action,
      resource: data.resource,
      resourceId: data.resource_id ?? null,
      details: data.details ?? null,
      status: data.status,
      createdAt: data.created_at,
    };
  }

  async listAuditLogs(limit = 100): Promise<AuditLogDbRecord[]> {
    const db = this.db();
    const { data, error } = await db
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) handlePgError(error, 'Failed to load audit logs.');
    return (data || []).map((row) => ({
      id: row.id,
      actor: row.actor,
      role: row.role,
      action: row.action,
      resource: row.resource,
      resourceId: row.resource_id ?? null,
      details: row.details ?? null,
      status: row.status,
      createdAt: row.created_at,
    }));
  }
}
