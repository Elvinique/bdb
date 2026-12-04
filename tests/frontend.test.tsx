// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CampaignProvider, useCampaign } from '../src/context/CampaignContext';
import { AdminLoginModal } from '../src/components/modals/AdminLoginModal';
import { VolunteerModal } from '../src/components/modals/VolunteerModal';
import { DonationModal } from '../src/components/modals/DonationModal';
import { CommunityVoiceSection } from '../src/components/home/CommunityVoiceSection';
import { TransparencySection } from '../src/components/home/TransparencySection';

function mockBootstrapFetch(overrides: Record<string, any> = {}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();

    if (url.endsWith('/api/public/bootstrap')) {
      return new Response(
        JSON.stringify({
          success: true,
          databaseConfigured: true,
          fundraisingConfig: {
            office: 'HOUSE_OF_REPRESENTATIVES',
            constituency: 'Khana/Gokana Federal Constituency',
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
            unavailableReason: 'Online fundraising is locked pending compliance verification.',
            ...(overrides.fundraisingConfig || {}),
          },
          transparency: {
            totalContributionsAmount: 150000,
            supporterCount: 3,
            eventsCompleted: 1,
            activeVolunteers: 12,
            excludesTestTransactions: true,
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
      return new Response(JSON.stringify({ authenticated: false, user: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.endsWith('/api/transparency')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            totalContributionsAmount: 150000,
            supporterCount: 3,
            eventsCompleted: 1,
            activeVolunteers: 12,
            excludesTestTransactions: true,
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

describe('Priority 9 & 11: Frontend Integrity, Persistence & Error Handling', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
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

  it('DonationModal displays disabled compliance lock when fundraising is disabled', async () => {
    vi.stubGlobal('fetch', mockBootstrapFetch());

    const OpenDonationTrigger = () => {
      const { setIsDonationModalOpen } = useCampaign();
      React.useEffect(() => {
        setIsDonationModalOpen(true);
      }, [setIsDonationModalOpen]);
      return <DonationModal />;
    };

    render(
      <CampaignProvider>
        <OpenDonationTrigger />
      </CampaignProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Online Fundraising Locked/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /FUNDRAISING CURRENTLY DISABLED/i })).toBeDisabled();
  });

  it('VolunteerModal preserves user input on 500 error and only shows confirmation after 201 persistence', async () => {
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
    // Input is preserved on failure!
    expect((screen.getByLabelText(/Full Legal \/ Preferred Name/i) as HTMLInputElement).value).toBe(
      'Grace Barikor'
    );

    // Retry succeeds
    shouldFail = false;
    fireEvent.click(screen.getByRole('button', { name: /JOIN THE VOLUNTEER TEAM/i }));

    await waitFor(() => {
      expect(screen.getByText(/CONFIRMED IN DATABASE/i)).toBeInTheDocument();
      expect(screen.getByText('VOL-999-CONFIRMED')).toBeInTheDocument();
    });
  });

  it('CommunityVoiceSection preserves form values on API error and TransparencySection displays exact DB totals', async () => {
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
        <TransparencySection />
      </CampaignProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('₦150,000')).toBeInTheDocument();
    });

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
});
