import { timingSafeEqualStr } from './security';

export interface FlutterwaveVerifyResponseData {
  id: number | string;
  tx_ref: string;
  flw_ref?: string;
  amount: number;
  charged_amount?: number;
  currency: string;
  status: string;
  payment_type?: string;
  processor_response?: string;
  created_at?: string;
  customer?: {
    email?: string;
    name?: string;
    phone_number?: string;
  };
}

export interface FlutterwaveInitParams {
  reference: string;
  amount: number;
  currency: string;
  email: string;
  name: string;
  phone?: string;
  redirectUrl: string;
  paymentOptions: string;
}

export interface FlutterwaveInitResult {
  authorizationUrl?: string;
}

export interface FlutterwaveGateway {
  isConfigured(): boolean;
  initializeHostedPayment(params: FlutterwaveInitParams): Promise<FlutterwaveInitResult>;
  verifyTransaction(transactionId: string): Promise<{
    ok: boolean;
    data?: FlutterwaveVerifyResponseData;
    errorMessage?: string;
  }>;
  verifyWebhookSignature(verifHashHeader: string | undefined): boolean;
}

export class HttpFlutterwaveGateway implements FlutterwaveGateway {
  private readonly publicKey: string;
  private readonly secretKey: string;
  private readonly webhookHash: string;

  constructor(opts: { publicKey: string; secretKey: string; webhookHash: string }) {
    this.publicKey = opts.publicKey;
    this.secretKey = opts.secretKey;
    this.webhookHash = opts.webhookHash;
  }

  isConfigured(): boolean {
    return Boolean(this.publicKey && this.secretKey);
  }

  async initializeHostedPayment(params: FlutterwaveInitParams): Promise<FlutterwaveInitResult> {
    if (!this.secretKey) {
      return {};
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch('https://api.flutterwave.com/v3/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tx_ref: params.reference,
          amount: params.amount,
          currency: params.currency,
          redirect_url: params.redirectUrl,
          payment_options: params.paymentOptions,
          customer: {
            email: params.email,
            name: params.name,
            phonenumber: params.phone || undefined,
          },
          customizations: {
            title: 'Engr. Buradum Baribefe Daniel Campaign',
            description: 'Voluntary Campaign Contribution • Khana/Gokana 2027',
          },
          meta: {
            constituency: 'Khana/Gokana Federal Constituency',
            compliance: 'Electoral Act 2022',
          },
        }),
        signal: controller.signal,
      });

      const body = (await response.json()) as {
        status?: string;
        data?: { link?: string };
      };

      if (response.ok && body.status === 'success' && body.data?.link) {
        return { authorizationUrl: body.data.link };
      }
      return {};
    } catch {
      return {};
    } finally {
      clearTimeout(timer);
    }
  }

  async verifyTransaction(transactionId: string): Promise<{
    ok: boolean;
    data?: FlutterwaveVerifyResponseData;
    errorMessage?: string;
  }> {
    if (!this.secretKey) {
      return { ok: false, errorMessage: 'Flutterwave secret key is not configured.' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);

    try {
      const url = `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });

      const body = (await response.json()) as {
        status?: string;
        message?: string;
        data?: FlutterwaveVerifyResponseData;
      };

      if (!response.ok || body.status !== 'success' || !body.data) {
        return {
          ok: false,
          errorMessage: body.message || `Flutterwave verification returned HTTP ${response.status}`,
        };
      }

      return { ok: true, data: body.data };
    } catch {
      return { ok: false, errorMessage: 'Unable to reach Flutterwave verification API.' };
    } finally {
      clearTimeout(timer);
    }
  }

  verifyWebhookSignature(verifHashHeader: string | undefined): boolean {
    if (!this.webhookHash || !verifHashHeader) {
      return false;
    }
    return timingSafeEqualStr(verifHashHeader.trim(), this.webhookHash.trim());
  }
}
