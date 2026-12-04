import React, { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import {
  CampaignConfig,
  LegislativePriority,
  NewsArticle,
  CampaignEvent,
  DonationRecord,
  VolunteerRecord,
  CommunityFeedbackRecord,
  TransparencyData,
  CampaignFinanceConfig,
  AuditLogRecord,
  AdminUserSession,
  PaymentStatus,
} from '../types';
import {
  PLACEHOLDER_CONFIG,
  SAMPLE_CANDIDATE_CONFIG,
  INITIAL_DONATIONS,
  INITIAL_VOLUNTEERS,
  INITIAL_FEEDBACK,
  INITIAL_TRANSPARENCY_DATA,
  CAMPAIGN_EVENTS,
  NEWS_ARTICLES,
} from '../config/campaignConfig';
import { apiRequest, ApiError } from '../lib/api/client';
import {
  initializeDonationOnServer,
  verifyDonationOnServer,
  type InitializeDonationPayload,
  type InitializeDonationResponse,
  type VerifyDonationResponse,
} from '../lib/payments/provider';

export type AppView =
  | 'home'
  | 'about'
  | 'vision'
  | 'priorities'
  | 'constituency'
  | 'news'
  | 'events'
  | 'get-involved'
  | 'donate'
  | 'contact'
  | 'admin';

export interface ToastNotification {
  id: string;
  title: string;
  message: string;
  type: 'success' | 'info' | 'warning';
}

export const DEFAULT_FINANCE_CONFIG: CampaignFinanceConfig = {
  office: 'HOUSE_OF_REPRESENTATIVES',
  constituency: 'Khana/Gokana Federal Constituency',
  state: 'Rivers State',
  expenditureLimitNgn: 100000000,
  individualContributionLimitNgn: 50000000,
  minAmountNgn: 500,
  maxAmountNgn: 50000000,
  supportedCurrencies: ['NGN'],
  statutoryAuthority: 'Electoral Act 2022, Section 88(4)',
  paymentProvider: 'flutterwave',
  paymentEnvironment: 'test',
  providerConfigured: false,
  complianceApproved: false,
  dbEnabled: false,
  enabled: false,
  liveFundraisingEnabled: false,
  testMode: true,
  unavailableReason: 'Loading authoritative fundraising configuration from server...',
};

interface BootstrapResponse {
  success: boolean;
  databaseConfigured: boolean;
  fundraisingConfig: CampaignFinanceConfig;
  transparency: {
    totalContributionsAmount: number;
    supporterCount: number;
    eventsCompleted: number;
    activeVolunteers: number;
    excludesTestTransactions: boolean;
  };
  events: Array<{
    id: string;
    title: string;
    eventType: CampaignEvent['type'];
    description: string;
    eventDate: string;
    eventTime: string;
    location: string;
    lga: string;
    capacity: number;
    registeredCount: number;
    isUpcoming: boolean;
  }>;
  articles: Array<{
    id: string;
    title: string;
    slug: string;
    category: NewsArticle['category'];
    publicationDate: string;
    readTime: string | null;
    excerpt: string;
    content: string[];
    imageUrl: string | null;
    author: string;
  }>;
  candidateProfile: Record<string, any> | null;
}

interface CampaignContextType {
  config: CampaignConfig;
  isSampleMode: boolean;
  isSampleProfile: boolean;
  setIsSampleMode: (val: boolean) => void;
  toggleProfileMode: () => void;
  updateConfigField: (field: keyof CampaignConfig, val: any) => void;
  updateCandidateConfig: (partial: Partial<CampaignConfig>) => Promise<void>;

  activeView: AppView;
  currentPage: AppView;
  setActiveView: (view: AppView) => void;
  setCurrentPage: (view: AppView) => void;
  navigateTo: (view: AppView, elementId?: string) => void;

  // Modals
  selectedPriority: LegislativePriority | null;
  setSelectedPriority: (p: LegislativePriority | null) => void;
  selectedArticle: NewsArticle | null;
  setSelectedArticle: (a: NewsArticle | null) => void;
  selectedEventForRsvp: CampaignEvent | null;
  setSelectedEventForRsvp: (e: CampaignEvent | null) => void;
  isVolunteerModalOpen: boolean;
  setIsVolunteerModalOpen: (open: boolean) => void;
  isDonationModalOpen: boolean;
  setIsDonationModalOpen: (open: boolean) => void;
  donationPresetAmount: number | null;
  setDonationPresetAmount: (amt: number | null) => void;
  donationPrefillData: { donorName?: string; email?: string; phone?: string; lga?: string; frequency?: 'one-time' | 'monthly' } | null;
  setDonationPrefillData: (data: { donorName?: string; email?: string; phone?: string; lga?: string; frequency?: 'one-time' | 'monthly' } | null) => void;
  isLegalModalOpen: boolean;
  setIsLegalModalOpen: (open: boolean) => void;
  legalModalTab: 'finance' | 'terms' | 'privacy';
  setLegalModalTab: (tab: 'finance' | 'terms' | 'privacy') => void;
  isConfigModalOpen: boolean;
  setIsConfigModalOpen: (open: boolean) => void;

  // Staff / Admin Authentication (Server-Verified HttpOnly Cookie + Supabase Auth)
  isAdminAuthenticated: boolean;
  isAuthChecking: boolean;
  adminUser: AdminUserSession | null;
  isAdminLoginModalOpen: boolean;
  setIsAdminLoginModalOpen: (open: boolean) => void;
  loginAdmin: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logoutAdmin: () => Promise<void>;
  refreshAdminData: () => Promise<void>;
  isAdminDataLoading: boolean;

  // Confirmed Database Records & Workflows
  donations: DonationRecord[];
  donationRecords: DonationRecord[];
  initializeDonation: (payload: InitializeDonationPayload) => Promise<InitializeDonationResponse>;
  verifyDonation: (reference: string, transactionId: string | number) => Promise<VerifyDonationResponse>;
  updateDonationStatus: (id: string, paymentStatus: PaymentStatus) => Promise<void>;

  volunteers: VolunteerRecord[];
  volunteersList: VolunteerRecord[];
  addVolunteer: (vol: {
    fullName: string;
    email: string;
    phone: string;
    lga: string;
    ward: string;
    community: string;
    areas: string[];
    availability: string;
    skills?: string;
  }) => Promise<VolunteerRecord>;
  updateVolunteerStatus: (id: string, status: string) => Promise<void>;

  feedbackList: CommunityFeedbackRecord[];
  addFeedback: (item: {
    fullName: string;
    email?: string;
    phone?: string;
    lga: string;
    ward: string;
    community: string;
    topic: string;
    message: string;
  }) => Promise<CommunityFeedbackRecord>;
  updateFeedbackStatus: (id: string, status: string) => Promise<void>;

  events: CampaignEvent[];
  registerForEvent: (
    eventId: string,
    registrant: { name: string; email: string; phone: string; seats: number }
  ) => Promise<{ passCode: string; registeredCount: number; capacity: number }>;

  articles: NewsArticle[];
  submitContactMessage: (input: { name: string; email: string; phone?: string; message: string }) => Promise<string>;
  subscribeNewsletter: (email: string) => Promise<{ alreadySubscribed: boolean; message: string }>;

  transparencyData: TransparencyData;
  refreshPublicTransparency: () => Promise<void>;
  recalculateTransparency: () => Promise<void>;

  // Authoritative Compliance & Audit
  campaignFinanceConfig: CampaignFinanceConfig;
  fundraisingEnabled: boolean;
  updateComplianceSettings: (updates: {
    enabled?: boolean;
    complianceApproved?: boolean;
  }) => Promise<void>;
  auditLogs: AuditLogRecord[];

  // Feedback Notifications
  notifications: ToastNotification[];
  dismissNotification: (id: string) => void;
  notify: (title: string, message: string, type?: 'success' | 'info' | 'warning') => void;
}

const CampaignContext = createContext<CampaignContextType | undefined>(undefined);

export const CampaignProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [isSampleMode, setIsSampleMode] = useState<boolean>(true);
  const [customConfig, setCustomConfig] = useState<CampaignConfig>(SAMPLE_CANDIDATE_CONFIG);
  const [activeView, setActiveView] = useState<AppView>('home');

  // Modals
  const [selectedPriority, setSelectedPriority] = useState<LegislativePriority | null>(null);
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [selectedEventForRsvp, setSelectedEventForRsvp] = useState<CampaignEvent | null>(null);
  const [isVolunteerModalOpen, setIsVolunteerModalOpen] = useState<boolean>(false);
  const [isDonationModalOpen, setIsDonationModalOpen] = useState<boolean>(false);
  const [donationPresetAmount, setDonationPresetAmount] = useState<number | null>(null);
  const [donationPrefillData, setDonationPrefillData] = useState<{
    donorName?: string;
    email?: string;
    phone?: string;
    lga?: string;
    frequency?: 'one-time' | 'monthly';
  } | null>(null);
  const [isLegalModalOpen, setIsLegalModalOpen] = useState<boolean>(false);
  const [legalModalTab, setLegalModalTab] = useState<'finance' | 'terms' | 'privacy'>('finance');
  const [isConfigModalOpen, setIsConfigModalOpen] = useState<boolean>(false);

  // Server-verified Staff Authentication state (NEVER read from sessionStorage or localStorage)
  const [adminUser, setAdminUser] = useState<AdminUserSession | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isAdminLoginModalOpen, setIsAdminLoginModalOpen] = useState<boolean>(false);
  const [isAdminDataLoading, setIsAdminDataLoading] = useState<boolean>(false);

  const isAdminAuthenticated = Boolean(adminUser && adminUser.roles.length > 0);

  // Records
  const [donations, setDonations] = useState<DonationRecord[]>(INITIAL_DONATIONS);
  const [volunteers, setVolunteers] = useState<VolunteerRecord[]>(INITIAL_VOLUNTEERS);
  const [feedbackList, setFeedbackList] = useState<CommunityFeedbackRecord[]>(INITIAL_FEEDBACK);
  const [events, setEvents] = useState<CampaignEvent[]>(CAMPAIGN_EVENTS);
  const [articles, setArticles] = useState<NewsArticle[]>(NEWS_ARTICLES);
  const [transparencyData, setTransparencyData] = useState<TransparencyData>(INITIAL_TRANSPARENCY_DATA);

  // Compliance & Audit
  const [campaignFinanceConfig, setCampaignFinanceConfig] =
    useState<CampaignFinanceConfig>(DEFAULT_FINANCE_CONFIG);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  // Notifications
  const [notifications, setNotifications] = useState<ToastNotification[]>([]);

  const notify = useCallback(
    (title: string, message: string, type: 'success' | 'info' | 'warning' = 'success') => {
      const id = 'notif-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6);
      setNotifications((prev) => [...prev, { id, title, message, type }]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }, 4500);
    },
    []
  );

  const dismissNotification = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const applyTransparencyTotals = useCallback(
    (totals: {
      totalContributionsAmount: number;
      supporterCount: number;
      eventsCompleted: number;
      activeVolunteers: number;
      excludesTestTransactions?: boolean;
    }) => {
      setTransparencyData((prev) => ({
        ...prev,
        totalContributionsAmount: totals.totalContributionsAmount,
        supporterCount: totals.supporterCount,
        eventsCompleted: totals.eventsCompleted,
        activeVolunteers: totals.activeVolunteers,
        excludesTestTransactions: totals.excludesTestTransactions ?? true,
        resourceAllocation: prev.resourceAllocation.map((cat) => ({
          ...cat,
          amount: Math.round((totals.totalContributionsAmount * cat.percentage) / 100),
        })),
      }));
    },
    []
  );

  const refreshPublicTransparency = useCallback(async () => {
    try {
      const res = await apiRequest<{
        success: boolean;
        data: {
          totalContributionsAmount: number;
          supporterCount: number;
          eventsCompleted: number;
          activeVolunteers: number;
          excludesTestTransactions: boolean;
        };
      }>('/api/transparency');
      if (res.success && res.data) {
        applyTransparencyTotals(res.data);
      }
    } catch {
      // Keep existing state if transient error
    }
  }, [applyTransparencyTotals]);

  const refreshAdminData = useCallback(async () => {
    setIsAdminDataLoading(true);
    try {
      const [donRes, volRes, fbRes, logRes, compRes] = await Promise.allSettled([
        apiRequest<{ success: boolean; data: any[] }>('/api/admin/donations'),
        apiRequest<{ success: boolean; data: any[] }>('/api/admin/volunteers'),
        apiRequest<{ success: boolean; data: any[] }>('/api/admin/feedback'),
        apiRequest<{ success: boolean; data: any[] }>('/api/admin/audit-logs'),
        apiRequest<{ success: boolean; data: CampaignFinanceConfig }>('/api/admin/compliance'),
      ]);

      if (donRes.status === 'fulfilled') {
        setDonations(
          donRes.value.data.map((d) => ({
            id: d.id,
            donorName: d.donorName,
            email: d.email,
            phone: d.phone,
            amount: d.amount,
            currency: d.currency || 'NGN',
            frequency: d.frequency || 'one-time',
            lga: d.lga,
            state: d.state,
            paymentMethod: d.paymentMethod,
            paymentProvider: d.paymentProvider,
            paymentStatus: d.paymentStatus,
            verificationStatus: d.verificationStatus,
            environment: d.environment,
            flwTransactionId: d.flwTransactionId,
            reference: d.reference,
            date: String(d.createdAt || '').split('T')[0],
            verifiedAt: d.verifiedAt,
            status: d.status,
          }))
        );
      }

      if (volRes.status === 'fulfilled') {
        setVolunteers(
          volRes.value.data.map((v) => ({
            id: v.id,
            volunteerCode: v.volunteerCode,
            fullName: v.fullName,
            email: v.email,
            phone: v.phone,
            lga: v.lga,
            ward: v.ward,
            community: v.community,
            areas: v.areas || [],
            interests: v.areas || [],
            availability: v.availability,
            skills: v.skills,
            dateJoined: String(v.createdAt || '').split('T')[0],
            status: v.status,
          }))
        );
      }

      if (fbRes.status === 'fulfilled') {
        setFeedbackList(
          fbRes.value.data.map((f) => ({
            id: f.id,
            referenceCode: f.referenceCode,
            fullName: f.fullName,
            email: f.email,
            phone: f.phone,
            lga: f.lga,
            ward: f.ward,
            community: f.community,
            topic: f.topic,
            message: f.message,
            dateSubmitted: String(f.createdAt || '').split('T')[0],
            status: f.status,
          }))
        );
      }

      if (logRes.status === 'fulfilled') {
        setAuditLogs(
          logRes.value.data.map((l) => ({
            id: l.id,
            actor: l.actor,
            role: l.role,
            action: l.action,
            resource: l.resource,
            resourceId: l.resourceId,
            timestamp: String(l.createdAt || '').replace('T', ' ').substring(0, 19) + ' UTC',
            status: l.status,
            details: l.details,
          }))
        );
      }

      if (compRes.status === 'fulfilled' && compRes.value.data) {
        setCampaignFinanceConfig(compRes.value.data);
      }
    } finally {
      setIsAdminDataLoading(false);
    }
  }, []);

  // Hydrate authoritative public state + verify existing HttpOnly session on mount
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const [bootRes, sessionRes] = await Promise.allSettled([
          apiRequest<BootstrapResponse>('/api/public/bootstrap'),
          apiRequest<{ authenticated: boolean; user: AdminUserSession | null }>('/api/auth/session'),
        ]);

        if (cancelled) return;

        if (bootRes.status === 'fulfilled' && bootRes.value.success) {
          const boot = bootRes.value;
          if (boot.fundraisingConfig) {
            setCampaignFinanceConfig(boot.fundraisingConfig);
          }
          if (boot.transparency) {
            applyTransparencyTotals(boot.transparency);
          }
          if (Array.isArray(boot.events) && boot.events.length > 0) {
            setEvents(
              boot.events.map((e) => ({
                id: e.id,
                title: e.title,
                type: e.eventType,
                date: e.eventDate,
                time: e.eventTime,
                location: e.location,
                lga: e.lga,
                description: e.description,
                capacity: e.capacity,
                registeredCount: e.registeredCount,
                isUpcoming: e.isUpcoming,
              }))
            );
          }
          if (Array.isArray(boot.articles) && boot.articles.length > 0) {
            setArticles(
              boot.articles.map((a) => ({
                id: a.id,
                title: a.title,
                slug: a.slug,
                category: a.category,
                date: a.publicationDate,
                readTime: a.readTime || '4 min read',
                excerpt: a.excerpt,
                content: a.content,
                imageUrl: a.imageUrl || '/assets/images/bori-youth-empowerment-workshop.jpg',
                author: a.author,
              }))
            );
          }
          if (boot.candidateProfile) {
            const p = boot.candidateProfile;
            setCustomConfig((prev) => ({
              ...prev,
              candidateName: p.candidate_name || prev.candidateName,
              constituencyName: p.constituency_name || prev.constituencyName,
              stateName: p.state_name || prev.stateName,
              partyName: p.party_name || prev.partyName,
              campaignSlogan: p.campaign_slogan || prev.campaignSlogan,
              subSlogan: p.sub_slogan || prev.subSlogan,
              campaignEmail: p.campaign_email || prev.campaignEmail,
              campaignPhone: p.campaign_phone || prev.campaignPhone,
              headquartersAddress: p.headquarters_address || prev.headquartersAddress,
            }));
          }
        }

        if (sessionRes.status === 'fulfilled' && sessionRes.value.authenticated && sessionRes.value.user) {
          setAdminUser(sessionRes.value.user);
        } else {
          setAdminUser(null);
        }
      } catch {
        // Keep safe defaults if server unreachable
      } finally {
        if (!cancelled) {
          setIsAuthChecking(false);
        }
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyTransparencyTotals]);

  useEffect(() => {
    if (isAdminAuthenticated) {
      refreshAdminData();
    }
  }, [isAdminAuthenticated, refreshAdminData]);

  const currentConfig = isSampleMode ? customConfig : PLACEHOLDER_CONFIG;

  const toggleProfileMode = () => {
    setIsSampleMode((prev) => !prev);
  };

  const updateConfigField = (field: keyof CampaignConfig, val: any) => {
    setCustomConfig((prev) => ({ ...prev, [field]: val }));
  };

  const updateCandidateConfig = async (partial: Partial<CampaignConfig>) => {
    await apiRequest<{ success: boolean; data: Record<string, any> }>('/api/admin/candidate-profile', {
      method: 'PATCH',
      json: partial,
    });
    setCustomConfig((prev) => ({ ...prev, ...partial }));
  };

  const navigateTo = (view: AppView, elementId?: string) => {
    if (view === 'admin' && !isAdminAuthenticated) {
      setIsAdminLoginModalOpen(true);
      return;
    }
    setActiveView(view);
    if ((view === 'home' || view === 'about' || view === 'vision' || view === 'constituency') && elementId) {
      setTimeout(() => {
        const el = document.getElementById(elementId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    } else if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const loginAdmin = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await apiRequest<{
        success: boolean;
        user: AdminUserSession;
      }>('/api/auth/login', {
        method: 'POST',
        json: { email: email.trim(), password },
      });

      if (res.success && res.user) {
        setAdminUser(res.user);
        setIsAdminLoginModalOpen(false);
        setActiveView('admin');
        notify('Access Granted', `Signed in as ${res.user.fullName}.`, 'success');
        return { ok: true };
      }
      return { ok: false, error: 'Authentication failed.' };
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to reach authentication server.';
      notify('Access Denied', msg, 'warning');
      return { ok: false, error: msg };
    }
  };

  const logoutAdmin = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session state even if network call fails
    }
    setAdminUser(null);
    setDonations([]);
    setVolunteers([]);
    setFeedbackList([]);
    setAuditLogs([]);
    setActiveView('home');
    notify('Portal Locked', 'Admin session ended and server session revoked.', 'info');
  };

  const initializeDonation = async (
    payload: InitializeDonationPayload
  ): Promise<InitializeDonationResponse> => {
    return initializeDonationOnServer(payload);
  };

  const verifyDonation = async (
    reference: string,
    transactionId: string | number
  ): Promise<VerifyDonationResponse> => {
    const result = await verifyDonationOnServer(reference, transactionId);
    await refreshPublicTransparency();
    if (isAdminAuthenticated) {
      await refreshAdminData();
    }
    return result;
  };

  const updateDonationStatus = async (id: string, paymentStatus: PaymentStatus) => {
    const res = await apiRequest<{ success: boolean; data: any }>(
      `/api/admin/donations/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        json: { paymentStatus },
      }
    );
    setDonations((prev) =>
      prev.map((d) =>
        d.id === id
          ? { ...d, paymentStatus: res.data.paymentStatus, status: res.data.status }
          : d
      )
    );
    await refreshPublicTransparency();
    notify('Status Updated', `Donation status updated to ${paymentStatus}.`, 'info');
  };

  const addVolunteer = async (volData: {
    fullName: string;
    email: string;
    phone: string;
    lga: string;
    ward: string;
    community: string;
    areas: string[];
    availability: string;
    skills?: string;
  }): Promise<VolunteerRecord> => {
    const res = await apiRequest<{ success: boolean; id: string; data: any }>('/api/volunteers', {
      method: 'POST',
      json: {
        ...volData,
        consentVolunteer: true,
        consentUpdates: false,
      },
    });

    const confirmed: VolunteerRecord = {
      id: res.data.id || res.id,
      volunteerCode: res.data.volunteerCode || res.id,
      fullName: res.data.fullName,
      email: res.data.email,
      phone: res.data.phone,
      lga: res.data.lga,
      ward: res.data.ward,
      community: res.data.community,
      areas: res.data.areas || volData.areas,
      interests: res.data.areas || volData.areas,
      availability: res.data.availability,
      skills: res.data.skills,
      dateJoined: String(res.data.createdAt || new Date().toISOString()).split('T')[0],
      status: res.data.status || 'ACTIVE',
    };

    await refreshPublicTransparency();
    notify(
      'Welcome to the Movement!',
      `Thank you, ${confirmed.fullName}! Your volunteer profile (${confirmed.volunteerCode}) has been saved.`,
      'success'
    );
    return confirmed;
  };

  const updateVolunteerStatus = async (id: string, status: string) => {
    const res = await apiRequest<{ success: boolean; data: any }>(
      `/api/admin/volunteers/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', json: { status } }
    );
    setVolunteers((prev) => prev.map((v) => (v.id === id ? { ...v, status: res.data.status } : v)));
    await refreshPublicTransparency();
    notify('Volunteer Updated', `Volunteer status changed to ${status}.`, 'info');
  };

  const addFeedback = async (itemData: {
    fullName: string;
    email?: string;
    phone?: string;
    lga: string;
    ward: string;
    community: string;
    topic: string;
    message: string;
  }): Promise<CommunityFeedbackRecord> => {
    const res = await apiRequest<{ success: boolean; id: string; data: any }>(
      '/api/community-feedback',
      { method: 'POST', json: itemData }
    );
    const confirmed: CommunityFeedbackRecord = {
      id: res.data.id || res.id,
      referenceCode: res.data.referenceCode || res.id,
      fullName: res.data.fullName,
      email: res.data.email,
      phone: res.data.phone,
      lga: res.data.lga,
      ward: res.data.ward,
      community: res.data.community,
      topic: res.data.topic,
      message: res.data.message,
      dateSubmitted: String(res.data.createdAt || new Date().toISOString()).split('T')[0],
      status: res.data.status || 'NEW',
    };

    notify(
      'Community Concern Logged',
      `Your feedback (${confirmed.referenceCode}) on "${confirmed.topic}" has been saved.`,
      'success'
    );
    return confirmed;
  };

  const updateFeedbackStatus = async (id: string, status: string) => {
    const res = await apiRequest<{ success: boolean; data: any }>(
      `/api/admin/feedback/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', json: { status } }
    );
    setFeedbackList((prev) => prev.map((f) => (f.id === id ? { ...f, status: res.data.status } : f)));
    notify('Concern Updated', `Status changed to ${status}.`, 'info');
  };

  const registerForEvent = async (
    eventId: string,
    registrant: { name: string; email: string; phone: string; seats: number }
  ): Promise<{ passCode: string; registeredCount: number; capacity: number }> => {
    const res = await apiRequest<{
      success: boolean;
      passCode: string;
      data: { passCode: string; registeredCount: number; capacity: number };
    }>('/api/events/rsvp', {
      method: 'POST',
      json: { eventId, ...registrant },
    });

    setEvents((prev) =>
      prev.map((e) =>
        e.id === eventId
          ? { ...e, registeredCount: res.data?.registeredCount ?? e.registeredCount + registrant.seats }
          : e
      )
    );

    notify(
      'RSVP Confirmed',
      `Reserved ${registrant.seats} seat(s). Pass code: ${res.passCode}`,
      'success'
    );
    return {
      passCode: res.passCode,
      registeredCount: res.data?.registeredCount ?? 0,
      capacity: res.data?.capacity ?? 0,
    };
  };

  const submitContactMessage = async (input: {
    name: string;
    email: string;
    phone?: string;
    message: string;
  }): Promise<string> => {
    const res = await apiRequest<{ success: boolean; referenceCode: string }>('/api/contact', {
      method: 'POST',
      json: input,
    });
    notify(
      'Message Delivered',
      `Thank you, ${input.name}. Reference: ${res.referenceCode}`,
      'success'
    );
    return res.referenceCode;
  };

  const subscribeNewsletter = async (
    email: string
  ): Promise<{ alreadySubscribed: boolean; message: string }> => {
    const res = await apiRequest<{
      success: boolean;
      alreadySubscribed: boolean;
      message: string;
    }>('/api/newsletter/subscribe', {
      method: 'POST',
      json: { email },
    });
    notify('Newsletter Subscription', res.message, 'success');
    return { alreadySubscribed: res.alreadySubscribed, message: res.message };
  };

  const updateComplianceSettings = async (updates: {
    enabled?: boolean;
    complianceApproved?: boolean;
  }) => {
    const res = await apiRequest<{ success: boolean; data: CampaignFinanceConfig }>(
      '/api/admin/compliance',
      { method: 'PATCH', json: updates }
    );
    setCampaignFinanceConfig(res.data);
    notify(
      'Compliance Configuration Updated',
      `Fundraising status: ${res.data.enabled ? 'Enabled' : 'Locked'} (${res.data.paymentEnvironment}).`,
      'info'
    );
  };

  const recalculateTransparency = async () => {
    const res = await apiRequest<{
      success: boolean;
      data: {
        totalContributionsAmount: number;
        supporterCount: number;
        eventsCompleted: number;
        activeVolunteers: number;
        excludesTestTransactions: boolean;
      };
    }>('/api/admin/transparency/recalculate', { method: 'POST' });
    applyTransparencyTotals(res.data);
    notify(
      'Transparency Recalculated',
      `Verified production total: ₦${res.data.totalContributionsAmount.toLocaleString()} across ${res.data.supporterCount} donor(s).`,
      'success'
    );
  };

  return (
    <CampaignContext.Provider
      value={{
        config: currentConfig,
        isSampleMode,
        isSampleProfile: isSampleMode,
        setIsSampleMode,
        toggleProfileMode,
        updateConfigField,
        updateCandidateConfig,
        activeView,
        currentPage: activeView,
        setActiveView,
        setCurrentPage: setActiveView,
        navigateTo,
        selectedPriority,
        setSelectedPriority,
        selectedArticle,
        setSelectedArticle,
        selectedEventForRsvp,
        setSelectedEventForRsvp,
        isVolunteerModalOpen,
        setIsVolunteerModalOpen,
        isDonationModalOpen,
        setIsDonationModalOpen,
        donationPresetAmount,
        setDonationPresetAmount,
        donationPrefillData,
        setDonationPrefillData,
        isLegalModalOpen,
        setIsLegalModalOpen,
        legalModalTab,
        setLegalModalTab,
        isConfigModalOpen,
        setIsConfigModalOpen,
        isAdminAuthenticated,
        isAuthChecking,
        adminUser,
        isAdminLoginModalOpen,
        setIsAdminLoginModalOpen,
        loginAdmin,
        logoutAdmin,
        refreshAdminData,
        isAdminDataLoading,
        donations,
        donationRecords: donations,
        initializeDonation,
        verifyDonation,
        updateDonationStatus,
        volunteers,
        volunteersList: volunteers,
        addVolunteer,
        updateVolunteerStatus,
        feedbackList,
        addFeedback,
        updateFeedbackStatus,
        events,
        registerForEvent,
        articles,
        submitContactMessage,
        subscribeNewsletter,
        transparencyData,
        refreshPublicTransparency,
        recalculateTransparency,
        campaignFinanceConfig,
        fundraisingEnabled: campaignFinanceConfig.enabled,
        updateComplianceSettings,
        auditLogs,
        notifications,
        dismissNotification,
        notify,
      }}
    >
      {children}
    </CampaignContext.Provider>
  );
};

export const useCampaign = () => {
  const context = useContext(CampaignContext);
  if (!context) {
    throw new Error('useCampaign must be used within a CampaignProvider');
  }
  return context;
};
