import { apiRequest } from '../api/client';
import type { CampaignFinanceConfig, DonationRecord } from '../../types';

export interface InitializeDonationPayload {
  donorName: string;
  email: string;
  phone?: string;
  amount: number;
  currency: 'NGN';
  frequency: 'one-time' | 'monthly';
  lga?: string;
  state?: string;
  paymentMethod: 'card' | 'transfer' | 'ussd';
  declarationsAccepted: true;
  idempotencyKey?: string;
}

export interface InitializeDonationResponse {
  success: boolean;
  reference: string;
  amount: number;
  currency: 'NGN';
  environment: 'test' | 'production';
  testMode: boolean;
  publicKey: string;
  authorizationUrl?: string;
  donorName: string;
  email: string;
  paymentMethod: string;
}

export interface VerifyDonationResponse {
  success: boolean;
  alreadyVerified?: boolean;
  donation: {
    id: string;
    reference: string;
    donorName: string;
    amount: number;
    currency: string;
    paymentMethod: string;
    paymentStatus: DonationRecord['paymentStatus'];
    verificationStatus: DonationRecord['verificationStatus'];
    environment: 'test' | 'production';
    verifiedAt: string;
  };
}

export async function fetchAuthoritativeFundraisingConfig(): Promise<CampaignFinanceConfig> {
  const res = await apiRequest<{ success: boolean; config: CampaignFinanceConfig }>(
    '/api/fundraising/config'
  );
  return res.config;
}

export async function initializeDonationOnServer(
  payload: InitializeDonationPayload
): Promise<InitializeDonationResponse> {
  return apiRequest<InitializeDonationResponse>('/api/donations/initialize', {
    method: 'POST',
    json: payload,
  });
}

export async function verifyDonationOnServer(
  reference: string,
  transactionId: string | number
): Promise<VerifyDonationResponse> {
  return apiRequest<VerifyDonationResponse>('/api/donations/verify', {
    method: 'POST',
    json: { reference, transactionId: String(transactionId) },
  });
}
