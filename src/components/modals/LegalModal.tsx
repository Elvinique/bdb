import React from 'react';
import { useCampaign } from '../../context/CampaignContext';
import { X, Shield, BookOpen, Lock, Scale } from 'lucide-react';

export const LegalModal: React.FC = () => {
  const {
    isLegalModalOpen,
    setIsLegalModalOpen,
    legalModalTab,
    setLegalModalTab,
    config,
  } = useCampaign();

  if (!isLegalModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-stone-950/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-3xl bg-white border border-stone-200 rounded-3xl shadow-2xl text-stone-900 overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-stone-200 bg-stone-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 border border-emerald-300 flex items-center justify-center text-emerald-800">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h3 id="legal-modal-title" className="text-base font-bold text-stone-900">
                Legal, Governance & Privacy Framework
              </h3>
              <p className="text-xs text-stone-500">
                Aligned with the Nigerian Electoral Act 2022, INEC Guidelines & NDPR
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsLegalModalOpen(false)}
            aria-label="Close legal framework modal"
            className="w-8 h-8 rounded-full bg-stone-200 hover:bg-stone-300 text-stone-600 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-stone-200 bg-stone-100/70 px-6">
          <button
            type="button"
            onClick={() => setLegalModalTab('governance')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              legalModalTab === 'governance'
                ? 'border-emerald-700 text-emerald-900 bg-white'
                : 'border-transparent text-stone-500 hover:text-stone-900'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Governance & INEC Standards</span>
          </button>

          <button
            type="button"
            onClick={() => setLegalModalTab('terms')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              legalModalTab === 'terms'
                ? 'border-emerald-700 text-emerald-900 bg-white'
                : 'border-transparent text-stone-500 hover:text-stone-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Portal Terms of Use</span>
          </button>

          <button
            type="button"
            onClick={() => setLegalModalTab('privacy')}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              legalModalTab === 'privacy'
                ? 'border-emerald-700 text-emerald-900 bg-white'
                : 'border-transparent text-stone-500 hover:text-stone-900'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Privacy & NDPR Compliance</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-6 sm:p-8 max-h-[70vh] overflow-y-auto space-y-4 text-sm text-stone-700 leading-relaxed font-normal">
          {legalModalTab === 'governance' && (
            <div className="space-y-4">
              <h4 className="text-base font-bold text-stone-900">
                Electoral Act 2022 & Civic Compliance Standards
              </h4>
              <p>
                The {config.candidateName} Campaign Organization operates in strict compliance with the Constitution of the Federal Republic of Nigeria, the Electoral Act 2022, and civic communication standards published by the Independent National Electoral Commission (INEC).
              </p>
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                <p className="font-bold text-stone-900">Core Civic Commitments:</p>
                <ul className="list-disc list-inside space-y-1 text-stone-600">
                  <li>This digital platform is dedicated to civic information, policy consultation, volunteer mobilization, and event participation.</li>
                  <li>This portal does not process online payments or solicit financial transactions.</li>
                  <li>All constituent petitions and feedback are logged for policy review by the constituency team.</li>
                  <li>Public campaign disclosures and town hall reports are maintained for civic scrutiny.</li>
                </ul>
              </div>
            </div>
          )}

          {legalModalTab === 'terms' && (
            <div className="space-y-4">
              <h4 className="text-base font-bold text-stone-900">
                Civic Portal Terms of Use
              </h4>
              <p>
                By using this digital campaign portal to submit community feedback, register as a volunteer, or reserve seats for town halls, you agree to the following guidelines:
              </p>
              <ol className="list-decimal list-inside space-y-2 text-xs text-stone-600">
                <li>Information submitted through public forms should be accurate and submitted in good faith for civic engagement.</li>
                <li>Event RSVPs are subject to venue capacity limits to ensure safe, orderly community gatherings.</li>
                <li>Respectful, constructive civic discourse is expected across all community feedback and helpdesk interactions.</li>
                <li>Automated abuse, spam submissions, or unauthorized access attempts are blocked and logged for platform security.</li>
              </ol>
            </div>
          )}

          {legalModalTab === 'privacy' && (
            <div className="space-y-4">
              <h4 className="text-base font-bold text-stone-900">
                Privacy Policy & Nigeria Data Protection Regulation (NDPR)
              </h4>
              <p>
                The campaign is committed to safeguarding the privacy and personal data of every volunteer, attendee, and citizen who interacts with our digital platforms.
              </p>
              <div className="space-y-2 text-xs text-stone-600">
                <p>
                  <strong>Data Minimization:</strong> We do NOT collect national identity numbers (NIN), Bank Verification Numbers (BVN), payment card data, or biometric records.
                </p>
                <p>
                  <strong>Purpose Limitation:</strong> Information provided through community feedback forms, RSVP registrations, and volunteer applications is used exclusively for campaign organizing and constituent outreach.
                </p>
                <p>
                  <strong>No Third-Party Commercialization:</strong> We do not sell, rent, or lease citizen contact information to commercial brokers or third-party advertisers.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex justify-end">
          <button
            type="button"
            onClick={() => setIsLegalModalOpen(false)}
            className="px-5 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 transition"
          >
            Close Legal Notice
          </button>
        </div>
      </div>
    </div>
  );
};
