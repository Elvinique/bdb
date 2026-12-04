// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CampaignProvider } from '../src/context/CampaignContext';
import { AdminLoginModal } from '../src/components/modals/AdminLoginModal';
import { VolunteerModal } from '../src/components/modals/VolunteerModal';
import { CommunityVoiceSection } from '../src/components/home/CommunityVoiceSection';
import { TransparencySection } from '../src/components/home/TransparencySection';
import { HeroSection } from '../src/components/home/HeroSection';
import { GetInvolvedSection } from '../src/components/home/GetInvolvedSection';
import { FinalCtaSection } from '../src/components/home/FinalCtaSection';
import { Footer } from '../src/components/layout/Footer';
import { Navbar } from '../src/components/layout/Navbar';
import { AdminDashboard } from '../src/components/admin/AdminDashboard';
import { useCampaign } from '../src/context/CampaignContext';

function mockBootstrapFetch(
  overrides: {
    transparency?: Record<string, number>;
    sessionUser?: {
      profileId: string;
      email: string;
      fullName: string;
      roles: string[];
    } | null;
    customHandler?: (url: string, init?: RequestInit) => Promise<Response> | Response;
  } = {}
) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.endsWith('/api/public/bootstrap')) {
      return new Response(
        JSON.stringify({
          success: true,
          databaseConfigured: true,
          transparency: {
            eventsCompleted: 2,
            activeVolunteers: 14,
            ...(overrides.transparency || {}),
          },
          events: [],
          articles: [],
          candidateProfile: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/api/auth/session')) {
      return new Response(
        JSON.stringify({
          authenticated: Boolean(overrides.sessionUser),
          user: overrides.sessionUser ?? null,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    if (url.endsWith('/api/transparency')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            eventsCompleted: 2,
            activeVolunteers: 14,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (overrides.customHandler) {
      return overrides.customHandler(url, init);
    }

    return new Response(JSON.stringify({ error: 'Unexpected fetch' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

describe('Frontend Payment Removal & Core Civic Functionality', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('contains zero donation or payment CTAs across Navbar, HeroSection, GetInvolvedSection, FinalCtaSection, TransparencySection, and Footer', async () => {
    vi.stubGlobal('fetch', mockBootstrapFetch());

    render(
      <CampaignProvider>
        <Navbar />
        <HeroSection />
        <TransparencySection />
        <GetInvolvedSection />
        <FinalCtaSection />
        <Footer />
      </CampaignProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('14')).toBeInTheDocument();
    });

    expect(screen.queryByText(/\bDONATE\b/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Make a Contribution/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Donate to Campaign/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Donation Terms/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Flutterwave/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Citizen Funding/i)).not.toBeInTheDocument();
  });

  it('AdminLoginModal uses email + password authentication without any hardcoded 2255 passcode', async () => {
    vi.stubGlobal('fetch', mockBootstrapFetch());

    render(
      <CampaignProvider>
        <AdminLoginModal isOpenDirect={true} />
      </CampaignProvider>
    );

    expect(screen.queryByText(/2255/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Staff Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password$/i)).toBeInTheDocument();
  });

  it('VolunteerModal preserves user input on 500 error and confirms after 201 persistence', async () => {
    let shouldFail = true;
    vi.stubGlobal(
      'fetch',
      mockBootstrapFetch({
        customHandler: async (url: string) => {
          if (url.endsWith('/api/volunteers')) {
            if (shouldFail) {
              return new Response(JSON.stringify({ success: false, error: 'Database offline' }), {
                status: 500,
                headers: { 'Content-Type': 'application/json' },
              });
            }
            return new Response(
              JSON.stringify({
                success: true,
                id: 'VOL-999-CONFIRMED',
                data: {
                  id: 'uuid-1',
                  volunteerCode: 'VOL-999-CONFIRMED',
                  fullName: 'Grace Barikor',
                  email: 'grace@example.com',
                  phone: '+2348030001111',
                  lga: 'Khana Local Government Area',
                  ward: 'Ward 02',
                  community: 'Bori',
                  areas: ['Field organizing'],
                  availability: 'Weekends',
                  skills: 'Community Mobilization',
                  status: 'ACTIVE',
                  createdAt: '2026-12-04T08:00:00Z',
                },
              }),
              { status: 201, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
        },
      })
    );

    const OpenVolunteerTrigger = () => {
      const { setIsVolunteerModalOpen } = useCampaign();
      React.useEffect(() => {
        setIsVolunteerModalOpen(true);
      }, [setIsVolunteerModalOpen]);
      return <VolunteerModal />;
    };

    render(
      <CampaignProvider>
        <OpenVolunteerTrigger />
      </CampaignProvider>
    );

    fireEvent.change(screen.getByLabelText(/Full Legal \/ Preferred Name/i), {
      target: { value: 'Grace Barikor' },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'grace@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Phone \/ WhatsApp/i), {
      target: { value: '+2348030001111' },
    });

    fireEvent.click(screen.getByRole('button', { name: /JOIN THE VOLUNTEER TEAM/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Database offline');
    });
    expect((screen.getByLabelText(/Full Legal \/ Preferred Name/i) as HTMLInputElement).value).toBe(
      'Grace Barikor'
    );

    shouldFail = false;
    fireEvent.click(screen.getByRole('button', { name: /JOIN THE VOLUNTEER TEAM/i }));

    await waitFor(() => {
      expect(screen.getByText(/CONFIRMED IN DATABASE/i)).toBeInTheDocument();
      expect(screen.getByText('VOL-999-CONFIRMED')).toBeInTheDocument();
    });
  });

  it('CommunityVoiceSection preserves form values on API error', async () => {
    vi.stubGlobal(
      'fetch',
      mockBootstrapFetch({
        customHandler: async (url: string) => {
          if (url.endsWith('/api/community-feedback')) {
            return new Response(
              JSON.stringify({ success: false, error: 'Message must be at least 10 characters' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
        },
      })
    );

    render(
      <CampaignProvider>
        <CommunityVoiceSection />
      </CampaignProvider>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Kelechi Nwosu' } });
    fireEvent.change(screen.getByLabelText(/Community \/ Area/i), { target: { value: 'Bori' } });
    fireEvent.change(screen.getByLabelText(/Describe What Needs Attention/i), {
      target: { value: 'Short' },
    });

    fireEvent.click(screen.getByRole('button', { name: /SUBMIT YOUR CONCERN/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Message must be at least 10 characters');
    });
    expect((screen.getByLabelText(/Full Name/i) as HTMLInputElement).value).toBe('Kelechi Nwosu');
  });

  it('AdminDashboard renders aggregate overview only and hides PII tabs for VIEWER role', async () => {
    vi.stubGlobal(
      'fetch',
      mockBootstrapFetch({
        sessionUser: {
          profileId: 'prof-viewer-1',
          email: 'viewer@bdb.ng',
          fullName: 'Campaign Viewer',
          roles: ['VIEWER'],
        },
        customHandler: async (url: string) => {
          if (url.endsWith('/api/admin/overview')) {
            return new Response(
              JSON.stringify({
                success: true,
                counts: { volunteers: 42, feedback: 17, events: 6 },
                transparency: { eventsCompleted: 2, activeVolunteers: 14 },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (
            url.endsWith('/api/admin/volunteers') ||
            url.endsWith('/api/admin/feedback') ||
            url.endsWith('/api/admin/audit-logs')
          ) {
            return new Response(
              JSON.stringify({ success: false, code: 'FORBIDDEN', error: 'Denied' }),
              { status: 403, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
        },
      })
    );

    render(
      <CampaignProvider>
        <AdminDashboard />
      </CampaignProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getByText('17')).toBeInTheDocument();
      expect(screen.getByText('Aggregate petition count: 17.', { exact: false })).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Community Voice/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Volunteers \(/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Audit Trail/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Candidate Settings/i })).not.toBeInTheDocument();
  });
});
