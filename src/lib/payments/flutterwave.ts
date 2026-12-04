/**
 * Flutterwave Payment Gateway Client Integration (v3.js)
 * Checkout parameters and references MUST come from POST /api/donations/initialize,
 * and verification MUST be completed server-side via POST /api/donations/verify.
 */

declare global {
  interface Window {
    FlutterwaveCheckout?: (config: FlutterwaveConfig) => void;
  }
}

export interface FlutterwaveConfig {
  public_key: string;
  tx_ref: string;
  amount: number;
  currency: string;
  payment_options?: string;
  meta?: Record<string, string | number>;
  customer: {
    email: string;
    phone_number?: string;
    name: string;
  };
  customizations: {
    title: string;
    description: string;
    logo?: string;
  };
  callback: (response: FlutterwaveCallbackData) => void;
  onclose: (incomplete?: boolean) => void;
}

export interface FlutterwaveCallbackData {
  amount: number;
  currency: string;
  customer: {
    name: string;
    email: string;
    phone_number?: string;
  };
  flw_ref?: string;
  status: string;
  transaction_id: number;
  tx_ref: string;
}

export interface FlutterwavePaymentOptions {
  publicKey: string;
  txRef: string;
  amount: number;
  currency: string;
  donorName: string;
  email: string;
  phone?: string;
  candidateName?: string;
  logoUrl?: string;
  paymentMethod?: 'card' | 'transfer' | 'ussd' | 'all';
}

export function loadFlutterwaveScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.FlutterwaveCheckout === 'function') {
      resolve(true);
      return;
    }

    if (typeof document === 'undefined') {
      resolve(false);
      return;
    }

    const existingScript = document.querySelector(
      'script[src="https://checkout.flutterwave.com/v3.js"]'
    );
    if (existingScript) {
      if (typeof window.FlutterwaveCheckout === 'function') {
        resolve(true);
      } else {
        existingScript.addEventListener('load', () => resolve(true));
        existingScript.addEventListener('error', () => resolve(false));
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.flutterwave.com/v3.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

/**
 * Launches Flutterwave Inline Checkout using server-issued publicKey and txRef.
 * Returning from this promise only yields the provider callback reference, which
 * MUST subsequently be verified by POST /api/donations/verify on the backend.
 */
export async function launchFlutterwaveCheckout(
  options: FlutterwavePaymentOptions
): Promise<FlutterwaveCallbackData> {
  if (!options.publicKey || !options.txRef) {
    throw new Error('Server payment initialization details are missing.');
  }

  const isLoaded = await loadFlutterwaveScript();
  if (!isLoaded || typeof window.FlutterwaveCheckout !== 'function') {
    throw new Error(
      'Flutterwave checkout library could not be loaded. Please check your internet connection.'
    );
  }

  const candidate = options.candidateName || 'Engr. Buradum Baribefe Daniel';
  const logo =
    options.logoUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/assets/images/official-poster.png`
      : undefined);

  let paymentOptions = 'card,banktransfer,ussd';
  if (options.paymentMethod === 'card') {
    paymentOptions = 'card';
  } else if (options.paymentMethod === 'transfer') {
    paymentOptions = 'banktransfer,card';
  } else if (options.paymentMethod === 'ussd') {
    paymentOptions = 'ussd,card';
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    try {
      window.FlutterwaveCheckout!({
        public_key: options.publicKey,
        tx_ref: options.txRef,
        amount: options.amount,
        currency: options.currency || 'NGN',
        payment_options: paymentOptions,
        customer: {
          email: options.email,
          phone_number: options.phone || '',
          name: options.donorName,
        },
        customizations: {
          title: `${candidate} Campaign`,
          description: 'Voluntary Campaign Contribution • Khana/Gokana 2027',
          logo,
        },
        meta: {
          constituency: 'Khana/Gokana Federal Constituency',
          state: 'Rivers State',
          election_year: '2027',
          compliance: 'Electoral Act 2022',
        },
        callback: (response: FlutterwaveCallbackData) => {
          settled = true;
          resolve(response);
        },
        onclose: (incomplete?: boolean) => {
          if (!settled) {
            settled = true;
            reject(
              new Error(
                incomplete
                  ? 'Payment was cancelled before completion.'
                  : 'Checkout window closed.'
              )
            );
          }
        },
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        reject(err);
      }
    }
  });
}
