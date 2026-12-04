import React, { useState, useEffect } from 'react';
import { useCampaign } from '../../context/CampaignContext';
import { launchFlutterwaveCheckout } from '../../lib/payments/flutterwave';
import { ApiError } from '../../lib/api/client';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  CreditCard,
  Building2,
  Smartphone,
  Check,
  Download,
  Lock,
  Loader2,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react';

interface VerifiedReceipt {
  id: string;
  reference: string;
  donorName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  environment: 'test' | 'production';
  verifiedAt: string;
}

export const DonationModal: React.FC = () => {
  const {
    isDonationModalOpen,
    setIsDonationModalOpen,
    donationPresetAmount,
    donationPrefillData,
    config,
    campaignFinanceConfig,
    initializeDonation,
    verifyDonation,
    notify,
  } = useCampaign();

  const [paymentMethod, setPaymentMethod] = useState<'card' | 'transfer' | 'ussd'>('card');
  const [amount, setAmount] = useState<number>(donationPresetAmount || 10000);
  const [donorName, setDonorName] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [donorPhone, setDonorPhone] = useState('');
  const [donorLga, setDonorLga] = useState(config.lgas[0]?.name || 'Khana Local Government Area');
  const [frequency, setFrequency] = useState<'one-time' | 'monthly'>('one-time');
  const [declarationsAccepted, setDeclarationsAccepted] = useState(true);
  const [processingStage, setProcessingStage] = useState<
    'idle' | 'initializing' | 'checkout' | 'verifying'
  >('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [completedRecord, setCompletedRecord] = useState<VerifiedReceipt | null>(null);

  useEffect(() => {
    if (donationPresetAmount) {
      setAmount(donationPresetAmount);
    }
  }, [donationPresetAmount]);

  useEffect(() => {
    if (donationPrefillData) {
      if (donationPrefillData.donorName) setDonorName(donationPrefillData.donorName);
      if (donationPrefillData.email) setDonorEmail(donationPrefillData.email);
      if (donationPrefillData.phone) setDonorPhone(donationPrefillData.phone);
      if (donationPrefillData.lga) setDonorLga(donationPrefillData.lga);
      if (donationPrefillData.frequency) setFrequency(donationPrefillData.frequency);
    }
  }, [donationPrefillData]);

  if (!isDonationModalOpen) return null;

  const isProcessing = processingStage !== 'idle';

  const handleProcessDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;
    setErrorMessage('');

    if (!campaignFinanceConfig.enabled) {
      setErrorMessage(
        campaignFinanceConfig.unavailableReason ||
          'Online fundraising is currently disabled pending compliance approval.'
      );
      return;
    }

    if (!donorName.trim() || !donorEmail.trim()) {
      setErrorMessage('Please provide your full name and email address for the receipt.');
      return;
    }

    if (!declarationsAccepted) {
      setErrorMessage('Electoral Act statutory declarations must be accepted before proceeding.');
      return;
    }

    if (
      amount < campaignFinanceConfig.minAmountNgn ||
      amount > campaignFinanceConfig.maxAmountNgn
    ) {
      setErrorMessage(
        `Contribution amount must be between ₦${campaignFinanceConfig.minAmountNgn.toLocaleString()} and ₦${campaignFinanceConfig.maxAmountNgn.toLocaleString()}.`
      );
      return;
    }

    try {
      setProcessingStage('initializing');
      const initResult = await initializeDonation({
        donorName: donorName.trim(),
        email: donorEmail.trim(),
        phone: donorPhone.trim() || undefined,
        amount,
        currency: 'NGN',
        frequency,
        lga: donorLga,
        state: config.stateName || 'Rivers State',
        paymentMethod,
        declarationsAccepted: true,
      });

      setProcessingStage('checkout');
      const callbackData = await launchFlutterwaveCheckout({
        publicKey: initResult.publicKey,
        txRef: initResult.reference,
        amount: initResult.amount,
        currency: initResult.currency,
        donorName: initResult.donorName,
        email: initResult.email,
        phone: donorPhone.trim() || undefined,
        candidateName: config.candidateName,
        paymentMethod,
      });

      if (!callbackData?.transaction_id) {
        throw new Error('Payment gateway did not return a transaction ID for verification.');
      }

      setProcessingStage('verifying');
      const verified = await verifyDonation(initResult.reference, callbackData.transaction_id);

      setCompletedRecord({
        id: verified.donation.id,
        reference: verified.donation.reference,
        donorName: verified.donation.donorName,
        amount: verified.donation.amount,
        currency: verified.donation.currency,
        paymentMethod: verified.donation.paymentMethod,
        environment: verified.donation.environment,
        verifiedAt: verified.donation.verifiedAt,
      });

      notify(
        'Payment Verified!',
        `Thank you, ${verified.donation.donorName}! Server verification succeeded for ${verified.donation.reference}.`,
        'success'
      );
    } catch (err: any) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err?.message || 'Unable to complete payment verification. Please retry.';
      setErrorMessage(msg);
      notify('Payment Notice', msg, 'warning');
    } finally {
      setProcessingStage('idle');
    }
  };

  const handleClose = () => {
    setIsDonationModalOpen(false);
    setCompletedRecord(null);
    setProcessingStage('idle');
    setErrorMessage('');
  };

  const presetValues = [5000, 10000, 25000, 50000, 100000];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="donation-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-stone-950/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-lg bg-stone-900 border border-stone-700 rounded-3xl shadow-2xl text-white overflow-hidden my-8">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-6 border-b border-stone-800 bg-stone-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-950 border border-emerald-700 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 id="donation-modal-title" className="text-base font-bold text-white">
                {completedRecord ? 'Verified Contribution Receipt' : 'Voluntary Campaign Contribution'}
              </h3>
              <p className="text-[11px] text-stone-400 flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-emerald-400 inline" />
                <span>Server-Verified Flutterwave Gateway • Electoral Compliance</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="w-8 h-8 rounded-full bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white flex items-center justify-center transition focus:outline-none focus:ring-2 focus:ring-emerald-500"
            aria-label="Close donation modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {completedRecord ? (
            <div className="space-y-6 text-center">
              <div className="w-16 h-16 rounded-full bg-emerald-950 border-2 border-emerald-500 mx-auto flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-900/40">
                <Check className="w-8 h-8" />
              </div>

              <div>
                <h4 className="text-lg font-bold text-white">Thank You for Standing with Us!</h4>
                <p className="text-xs text-stone-400 mt-1 max-w-xs mx-auto">
                  Your contribution has been independently verified by the campaign backend with Flutterwave.
                </p>
                {completedRecord.environment === 'test' && (
                  <span className="inline-block mt-2 px-3 py-1 rounded-full bg-amber-950 text-amber-300 border border-amber-700 text-[10px] font-bold uppercase tracking-wider">
                    TEST MODE TRANSACTION — NOT A REAL CHARGE
                  </span>
                )}
              </div>

              <div className="p-5 rounded-2xl bg-stone-950 border border-stone-800 text-left text-xs space-y-3">
                <div className="flex justify-between border-b border-stone-800/80 pb-2">
                  <span className="text-stone-400">Transaction Ref:</span>
                  <span className="font-mono text-emerald-400 font-bold">{completedRecord.reference}</span>
                </div>
                <div className="flex justify-between border-b border-stone-800/80 pb-2">
                  <span className="text-stone-400">Environment:</span>
                  <span className="text-white uppercase font-semibold">{completedRecord.environment}</span>
                </div>
                <div className="flex justify-between border-b border-stone-800/80 pb-2">
                  <span className="text-stone-400">Contributor:</span>
                  <span className="text-white font-medium">{completedRecord.donorName}</span>
                </div>
                <div className="flex justify-between border-b border-stone-800/80 pb-2">
                  <span className="text-stone-400">Amount Verified:</span>
                  <span className="font-bold text-sm text-emerald-400">
                    ₦{completedRecord.amount.toLocaleString()} ({completedRecord.currency})
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-stone-400">Audit Status:</span>
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-bold text-[11px] bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-700/60">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    SERVER VERIFIED
                  </span>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full bg-emerald-700 hover:bg-emerald-600 text-white font-bold py-3 rounded-xl text-xs transition flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>PRINT / SAVE RECEIPT</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white font-semibold py-2.5 rounded-xl text-xs transition"
                >
                  Done & Close Window
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleProcessDonation} className="space-y-5">
              {/* Authoritative Disabled Gate Notice */}
              {!campaignFinanceConfig.enabled && (
                <div
                  role="status"
                  className="p-4 rounded-xl bg-amber-950/60 border border-amber-700/80 flex items-start gap-3 text-xs text-amber-100"
                >
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-amber-300 uppercase tracking-wider">
                      Online Fundraising Locked
                    </p>
                    <p className="leading-relaxed text-stone-200">
                      {campaignFinanceConfig.unavailableReason ||
                        'Online fundraising is currently disabled pending compliance and payment gateway verification.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Test Mode Identification */}
              {campaignFinanceConfig.enabled && campaignFinanceConfig.testMode && (
                <div className="p-3 bg-amber-950/50 border border-amber-700/70 rounded-xl flex items-start gap-2.5 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                  <p>
                    <strong>Sandbox Test Mode:</strong> Payments run in Flutterwave test mode. No real funds are charged, and test records are excluded from public financial totals.
                  </p>
                </div>
              )}

              {/* Electoral Compliance Notice */}
              <div className="p-3 bg-emerald-950/60 border border-emerald-800/70 rounded-xl flex items-start gap-2.5 text-xs text-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                <p>
                  <strong>Electoral Compliance:</strong> Contributions adhere to {campaignFinanceConfig.statutoryAuthority} (individual cap: ₦{campaignFinanceConfig.individualContributionLimitNgn.toLocaleString()}).
                </p>
              </div>

              {/* Amount Display & Presets */}
              <div className="p-4 rounded-2xl bg-stone-950 border border-stone-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label htmlFor="modal-donation-amount" className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider block">
                      Contribution Amount (NGN)
                    </label>
                    <div className="text-2xl font-extrabold text-emerald-400 mt-0.5">
                      ₦{Number(amount || 0).toLocaleString()}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-950 text-emerald-300 text-[11px] font-bold border border-emerald-800">
                    Voluntary Civic Grant
                  </span>
                </div>

                <input
                  id="modal-donation-amount"
                  type="number"
                  min={campaignFinanceConfig.minAmountNgn}
                  max={campaignFinanceConfig.maxAmountNgn}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  disabled={!campaignFinanceConfig.enabled || isProcessing}
                  className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />

                <div className="grid grid-cols-5 gap-1.5 pt-1">
                  {presetValues.map((val) => (
                    <button
                      key={val}
                      type="button"
                      disabled={!campaignFinanceConfig.enabled || isProcessing}
                      onClick={() => setAmount(val)}
                      className={`py-1.5 text-[11px] font-bold rounded-lg border transition ${
                        amount === val
                          ? 'bg-emerald-700 border-emerald-500 text-white'
                          : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                      }`}
                    >
                      ₦{(val / 1000).toFixed(0)}k
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <span className="block text-xs font-semibold text-stone-300 mb-2">
                  Select Preferred Payment Channel
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'card' as const, label: 'Debit Card', icon: CreditCard },
                    { id: 'transfer' as const, label: 'Bank Transfer', icon: Building2 },
                    { id: 'ussd' as const, label: 'USSD Code', icon: Smartphone },
                  ].map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!campaignFinanceConfig.enabled || isProcessing}
                        onClick={() => setPaymentMethod(m.id)}
                        className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 transition text-xs font-bold ${
                          paymentMethod === m.id
                            ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300'
                            : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Donor Fields */}
              <div className="space-y-3 pt-1">
                <div>
                  <label htmlFor="modal-donor-name" className="block text-xs font-semibold text-stone-300 mb-1">
                    Your Full Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="modal-donor-name"
                    type="text"
                    required
                    disabled={!campaignFinanceConfig.enabled || isProcessing}
                    placeholder="Enter donor name"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="modal-donor-email" className="block text-xs font-semibold text-stone-300 mb-1">
                    Email for Official Receipt <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="modal-donor-email"
                    type="email"
                    required
                    disabled={!campaignFinanceConfig.enabled || isProcessing}
                    placeholder="donor@example.com"
                    value={donorEmail}
                    onChange={(e) => setDonorEmail(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="modal-donor-phone" className="block text-xs font-semibold text-stone-300 mb-1">
                    Phone Number <span className="text-stone-500">(Optional)</span>
                  </label>
                  <input
                    id="modal-donor-phone"
                    type="tel"
                    disabled={!campaignFinanceConfig.enabled || isProcessing}
                    placeholder="+234 803 000 0000"
                    value={donorPhone}
                    onChange={(e) => setDonorPhone(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-stone-300 leading-relaxed pt-1">
                  <input
                    id="modal-donor-declarations"
                    type="checkbox"
                    checked={declarationsAccepted}
                    disabled={!campaignFinanceConfig.enabled || isProcessing}
                    onChange={(e) => setDeclarationsAccepted(e.target.checked)}
                    className="w-4 h-4 rounded mt-0.5 text-emerald-600 bg-stone-950 border-stone-600 focus:ring-emerald-500"
                  />
                  <span>
                    I confirm this voluntary contribution is from my own personal funds in compliance with the Electoral Act 2022.
                  </span>
                </label>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-xs text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-xl p-3"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={!campaignFinanceConfig.enabled || isProcessing}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3.5 px-6 rounded-xl transition shadow-lg shadow-emerald-950/50 flex items-center justify-center gap-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  {processingStage === 'initializing' && (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-200" />
                      <span>Initializing Secure Transaction...</span>
                    </>
                  )}
                  {processingStage === 'checkout' && (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-200" />
                      <span>Completing Flutterwave Checkout...</span>
                    </>
                  )}
                  {processingStage === 'verifying' && (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-200" />
                      <span>Verifying Payment with Server...</span>
                    </>
                  )}
                  {processingStage === 'idle' && (
                    <span>
                      {campaignFinanceConfig.enabled
                        ? `PAY ₦${Number(amount || 0).toLocaleString()} WITH FLUTTERWAVE`
                        : 'FUNDRAISING CURRENTLY DISABLED'}
                    </span>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
