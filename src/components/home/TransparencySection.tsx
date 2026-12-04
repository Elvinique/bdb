import React from 'react';
import { useCampaign } from '../../context/CampaignContext';
import { ShieldCheck, Users, Calendar, MapPin, MessageSquare } from 'lucide-react';
import { CollapsibleSection } from '../common/CollapsibleSection';

export const TransparencySection: React.FC = () => {
  const { transparencyData, events, config } = useCampaign();
  const totalWards = config.lgas.reduce((sum, l) => sum + l.wardsCount, 0);

  return (
    <section
      id="transparency-section"
      className="py-16 sm:py-24 bg-stone-50 text-stone-900 border-b border-stone-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto space-y-4 mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            <span>ACCOUNTABILITY IN PRACTICE</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-stone-900 tracking-tight">
            Civic Participation & Accountability
          </h2>
          <p className="text-base sm:text-lg text-stone-600">
            Responsible representation starts with open community engagement, verifiable grassroots mobilization, and transparent constituency reporting.
          </p>
          <div className="inline-block px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-semibold border border-emerald-300/60">
            Open Constituency Participation Metrics
          </div>
        </div>

        <CollapsibleSection
          theme="stone-50"
          collapsedHeightMobile="420px"
          expandLabel="View Constituency Participation & Governance"
          collapseLabel="Collapse Accountability Data"
          badge="Civic Scorecard"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
            <div className="p-6 rounded-2xl bg-white border border-stone-200 shadow-sm space-y-2">
              <div className="w-10 h-10 rounded-lg bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-700">
                <Users className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                Active Volunteers
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-stone-900">
                {transparencyData.activeVolunteers.toLocaleString()}
              </p>
              <p className="text-[11px] text-stone-400">Registered grassroots organizers</p>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-stone-200 shadow-sm space-y-2">
              <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                <Calendar className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                Completed Events
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-stone-900">
                {transparencyData.eventsCompleted}
              </p>
              <p className="text-[11px] text-stone-400">Ward sessions & townhalls held</p>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-stone-200 shadow-sm space-y-2">
              <div className="w-10 h-10 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700">
                <MessageSquare className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                Upcoming Town Halls
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-stone-900">
                {events.filter((e) => e.isUpcoming).length}
              </p>
              <p className="text-[11px] text-stone-400">Open public listening sessions</p>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-stone-200 shadow-sm space-y-2">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <MapPin className="w-5 h-5" />
              </div>
              <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                Electoral Wards Covered
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-stone-900">
                {totalWards}
              </p>
              <p className="text-[11px] text-stone-400">Across {config.lgas.length} Local Government Areas</p>
            </div>
          </div>

          <div className="p-6 sm:p-10 rounded-3xl bg-white border border-stone-200 shadow-sm">
            <div className="max-w-2xl mb-6 space-y-2">
              <h3 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
                Constituency Stewardship & Open Reporting Commitments
              </h3>
              <p className="text-sm text-stone-600">
                Every ward liaison desk and community consultation operates on verifiable public reporting standards.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
                <h4 className="text-sm font-bold text-stone-900">Quarterly Town Hall Scorecards</h4>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Open community briefings across Khana and Gokana before and after legislative sessions.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
                <h4 className="text-sm font-bold text-stone-900">Tracked Citizen Petitions</h4>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Every community concern logged through Community Voice receives a traceable reference code for policy review.
                </p>
              </div>
              <div className="p-5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
                <h4 className="text-sm font-bold text-stone-900">NDPR Data Minimization</h4>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Volunteer and event registration records are protected under strict access controls with zero third-party data sharing.
                </p>
              </div>
            </div>
          </div>
        </CollapsibleSection>
      </div>
    </section>
  );
};
