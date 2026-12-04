import React, { useState, useEffect } from 'react';
import { useCampaign } from '../../context/CampaignContext';
import {
  LayoutDashboard,
  Users,
  Wallet,
  MessageSquare,
  Calendar,
  Settings,
  ArrowLeft,
  RotateCcw,
  Shield,
  AlertTriangle,
  FileSpreadsheet,
  Lock,
  FileText,
  Edit3,
  Save,
  RefreshCw,
} from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const {
    config,
    adminUser,
    updateCandidateConfig,
    isSampleProfile,
    toggleProfileMode,
    feedbackList,
    updateFeedbackStatus,
    volunteersList,
    updateVolunteerStatus,
    donationRecords,
    events,
    transparencyData,
    campaignFinanceConfig,
    fundraisingEnabled,
    updateComplianceSettings,
    recalculateTransparency,
    refreshAdminData,
    isAdminDataLoading,
    auditLogs,
    setCurrentPage,
    logoutAdmin,
    notify,
  } = useCampaign();

  const [activeTab, setActiveTab] = useState<
    'overview' | 'concerns' | 'volunteers' | 'donations' | 'audit' | 'compliance' | 'settings'
  >('overview');

  const [candidateNameInput, setCandidateNameInput] = useState(config.candidateName);
  const [constituencyNameInput, setConstituencyNameInput] = useState(config.constituencyName);
  const [sloganInput, setSloganInput] = useState(config.campaignSlogan);
  const [phoneInput, setPhoneInput] = useState(config.campaignPhone);
  const [emailInput, setEmailInput] = useState(config.campaignEmail);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  useEffect(() => {
    setCandidateNameInput(config.candidateName);
    setConstituencyNameInput(config.constituencyName);
    setSloganInput(config.campaignSlogan);
    setPhoneInput(config.campaignPhone);
    setEmailInput(config.campaignEmail);
  }, [config]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProfile) return;
    setIsSavingProfile(true);
    try {
      await updateCandidateConfig({
        candidateName: candidateNameInput,
        constituencyName: constituencyNameInput,
        campaignSlogan: sloganInput,
        campaignPhone: phoneInput,
        campaignEmail: emailInput,
      });
      notify('Updated Successfully', 'Candidate profile persisted to database.', 'success');
    } catch (err: any) {
      notify('Update Failed', err?.message || 'Unable to save candidate profile.', 'warning');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const verifiedProductionAmount = donationRecords
    .filter(
      (d) =>
        d.paymentStatus === 'successful' &&
        d.verificationStatus === 'verified' &&
        d.environment === 'production'
    )
    .reduce((sum, d) => sum + d.amount, 0);

  const verifiedTestAmount = donationRecords
    .filter(
      (d) =>
        d.paymentStatus === 'successful' &&
        d.verificationStatus === 'verified' &&
        d.environment === 'test'
    )
    .reduce((sum, d) => sum + d.amount, 0);

  const downloadCsv = (filename: string, rows: (string | number)[][]) => {
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      rows
        .map((row) =>
          row.map((cell) => `"${(cell ?? '').toString().replace(/"/g, '""')}"`).join(',')
        )
        .join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportVolunteersCsv = () => {
    const headers = ['Code', 'Full Name', 'Email', 'Phone', 'LGA', 'Ward', 'Community', 'Areas', 'Status', 'Date Joined'];
    const rows = volunteersList.map((v) => [
      v.volunteerCode || v.id,
      v.fullName,
      v.email,
      v.phone,
      v.lga,
      v.ward,
      v.community,
      (v.areas || v.interests || []).join('; '),
      v.status,
      v.dateJoined,
    ]);
    downloadCsv('khana-gokana-volunteers.csv', [headers, ...rows]);
    notify('Export Completed', 'Volunteers roster exported to CSV.', 'success');
  };

  const exportConcernsCsv = () => {
    const headers = ['Ref', 'Citizen Name', 'Phone', 'LGA', 'Ward', 'Community', 'Topic', 'Message', 'Status', 'Date Submitted'];
    const rows = feedbackList.map((f) => [
      f.referenceCode || f.id,
      f.fullName,
      f.phone || '',
      f.lga,
      f.ward,
      f.community,
      f.topic,
      f.message,
      f.status,
      f.dateSubmitted,
    ]);
    downloadCsv('community-voice-concerns.csv', [headers, ...rows]);
    notify('Export Completed', 'Community voice records exported to CSV.', 'success');
  };

  const exportDonationsCsv = () => {
    const headers = ['Reference', 'Environment', 'Donor Name', 'Email', 'Amount (NGN)', 'Method', 'Payment Status', 'Verification', 'Date'];
    const rows = donationRecords.map((d) => [
      d.reference,
      d.environment,
      d.donorName,
      d.email,
      d.amount,
      d.paymentMethod,
      d.paymentStatus,
      d.verificationStatus,
      d.date,
    ]);
    downloadCsv('campaign-donations-ledger.csv', [headers, ...rows]);
    notify('Export Completed', 'Donations ledger exported to CSV.', 'success');
  };

  return (
    <div className="min-h-screen bg-stone-900 text-stone-100 font-sans">
      <header className="bg-stone-950 border-b border-stone-800 sticky top-0 z-30 px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCurrentPage('home')}
              className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition flex items-center gap-1.5 text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Website</span>
            </button>
            <div className="h-4 w-px bg-stone-700" />
            <div>
              <h1 className="text-base font-bold text-white tracking-tight">
                Campaign Operations Console
              </h1>
              {adminUser && (
                <p className="text-[11px] text-emerald-400 font-mono">
                  {adminUser.email} • {adminUser.roles.join(', ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => refreshAdminData()}
              disabled={isAdminDataLoading}
              className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 border border-stone-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isAdminDataLoading ? 'animate-spin' : ''}`} />
              <span>Sync DB</span>
            </button>

            <button
              type="button"
              onClick={toggleProfileMode}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                isSampleProfile
                  ? 'bg-amber-600/30 text-amber-300 border border-amber-500/50'
                  : 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isSampleProfile ? 'Sample Profile' : 'Template Mode'}</span>
            </button>

            <button
              id="admin-logout-btn"
              type="button"
              onClick={logoutAdmin}
              className="px-3 py-1.5 bg-rose-950/80 hover:bg-rose-900 text-rose-200 hover:text-white rounded-lg text-xs font-semibold transition flex items-center gap-1.5 border border-rose-800/80 shadow-sm"
            >
              <Lock className="w-3.5 h-3.5 text-rose-400" />
              <span>Sign Out & Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-8">
        <div className="flex items-center gap-2 border-b border-stone-800 pb-4 mb-8 overflow-x-auto no-scrollbar">
          {[
            { id: 'overview' as const, label: 'Executive Dashboard', icon: LayoutDashboard },
            { id: 'concerns' as const, label: `Community Voice (${feedbackList.length})`, icon: MessageSquare },
            { id: 'volunteers' as const, label: `Volunteers (${volunteersList.length})`, icon: Users },
            { id: 'donations' as const, label: `Donations (${donationRecords.length})`, icon: Wallet },
            { id: 'compliance' as const, label: 'Compliance & Gates', icon: Shield },
            { id: 'audit' as const, label: `Audit Trail (${auditLogs.length})`, icon: FileText },
            { id: 'settings' as const, label: 'Candidate Settings', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-emerald-700 text-white shadow-md'
                    : 'bg-stone-800 text-stone-300 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 1. OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <div className="space-y-8 animate-in fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between text-stone-400">
                  <span className="text-xs font-bold uppercase tracking-wider">Verified Production Raised</span>
                  <Wallet className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-3xl font-extrabold text-white">
                  ₦{transparencyData.totalContributionsAmount.toLocaleString()}
                </div>
                <div className="text-xs text-stone-400">
                  {transparencyData.supporterCount} verified production donor(s)
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between text-stone-400">
                  <span className="text-xs font-bold uppercase tracking-wider">Registered Volunteers</span>
                  <Users className="w-4 h-4 text-sky-400" />
                </div>
                <div className="text-3xl font-extrabold text-white">{volunteersList.length}</div>
                <div className="text-xs text-stone-400">Database-confirmed volunteers</div>
              </div>

              <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between text-stone-400">
                  <span className="text-xs font-bold uppercase tracking-wider">Constituency Concerns</span>
                  <MessageSquare className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-3xl font-extrabold text-white">{feedbackList.length}</div>
                <div className="text-xs text-stone-400">Citizen petitions in database</div>
              </div>

              <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-2">
                <div className="flex items-center justify-between text-stone-400">
                  <span className="text-xs font-bold uppercase tracking-wider">Published Events</span>
                  <Calendar className="w-4 h-4 text-purple-400" />
                </div>
                <div className="text-3xl font-extrabold text-white">{events.length}</div>
                <div className="text-xs text-stone-400">Active townhalls & assemblies</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-white">Recent Community Petitions</h3>
                  <button type="button" onClick={() => setActiveTab('concerns')} className="text-xs text-emerald-400 hover:underline font-semibold">
                    View All
                  </button>
                </div>

                {feedbackList.length === 0 ? (
                  <p className="text-xs text-stone-500 py-6 text-center">No community feedback records in database yet.</p>
                ) : (
                  <div className="space-y-3">
                    {feedbackList.slice(0, 4).map((item) => (
                      <div key={item.id} className="p-4 rounded-xl bg-stone-900 border border-stone-800 text-xs space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">{item.fullName}</span>
                          <span className="text-[10px] font-mono text-emerald-400 px-2 py-0.5 rounded bg-emerald-950">
                            {item.topic}
                          </span>
                        </div>
                        <p className="text-stone-300 line-clamp-2">"{item.message}"</p>
                        <div className="flex justify-between text-[11px] text-stone-500 pt-1">
                          <span>{item.lga} • {item.ward}</span>
                          <span>{item.dateSubmitted}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-white">Active Candidate Profile</h3>
                  <button type="button" onClick={() => setActiveTab('settings')} className="text-xs text-emerald-400 hover:underline font-semibold">
                    Edit
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-3 text-xs">
                  <div>
                    <span className="text-stone-500 block">Candidate Name:</span>
                    <span className="text-white font-bold text-sm">{config.candidateName}</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Constituency:</span>
                    <span className="text-white font-semibold">{config.constituencyName} ({config.stateName})</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Campaign Slogan:</span>
                    <span className="text-emerald-400 italic">"{config.campaignSlogan}"</span>
                  </div>
                  <div>
                    <span className="text-stone-500 block">Payment Environment:</span>
                    <span className="text-amber-300 font-mono uppercase">{campaignFinanceConfig.paymentEnvironment}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. CONCERNS TAB */}
        {activeTab === 'concerns' && (
          <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-6 animate-in fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">Constituency Needs & Community Petitions</h3>
                <p className="text-xs text-stone-400">Submitted via Community Voice and persisted in Supabase.</p>
              </div>
              <button type="button" onClick={exportConcernsCsv} className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-stone-700">
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400 uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-3">Ref</th>
                    <th className="py-3 px-3">Citizen Name</th>
                    <th className="py-3 px-3">LGA & Ward</th>
                    <th className="py-3 px-3">Topic</th>
                    <th className="py-3 px-3">Message</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60">
                  {feedbackList.map((item) => (
                    <tr key={item.id} className="hover:bg-stone-900/50 transition">
                      <td className="py-3 px-3 font-mono text-emerald-400">{item.referenceCode || item.id}</td>
                      <td className="py-3 px-3 font-semibold text-white">
                        {item.fullName}
                        {item.phone && <span className="block text-[10px] text-stone-500">{item.phone}</span>}
                      </td>
                      <td className="py-3 px-3 text-stone-300">
                        {item.lga}
                        <span className="block text-[10px] text-stone-500">{item.ward} ({item.community})</span>
                      </td>
                      <td className="py-3 px-3">{item.topic}</td>
                      <td className="py-3 px-3 text-stone-300 max-w-xs truncate" title={item.message}>{item.message}</td>
                      <td className="py-3 px-3">
                        <select
                          aria-label={`Status for ${item.fullName}`}
                          value={item.status}
                          onChange={(e) => updateFeedbackStatus(item.id, e.target.value)}
                          className="bg-stone-900 border border-stone-700 rounded-lg px-2 py-1 text-[11px] text-emerald-300"
                        >
                          {['NEW', 'REVIEWING', 'ASSIGNED', 'RESPONDED', 'CLOSED', 'ARCHIVED'].map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. VOLUNTEERS TAB */}
        {activeTab === 'volunteers' && (
          <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-6 animate-in fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">Grassroots Volunteer Roster</h3>
                <p className="text-xs text-stone-400">Constituents registered across Khana & Gokana wards.</p>
              </div>
              <button type="button" onClick={exportVolunteersCsv} className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-stone-700">
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400 uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-3">Code</th>
                    <th className="py-3 px-3">Volunteer</th>
                    <th className="py-3 px-3">LGA & Ward</th>
                    <th className="py-3 px-3">Availability</th>
                    <th className="py-3 px-3">Roles</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60">
                  {volunteersList.map((vol) => (
                    <tr key={vol.id} className="hover:bg-stone-900/50 transition">
                      <td className="py-3 px-3 font-mono text-emerald-400">{vol.volunteerCode || vol.id}</td>
                      <td className="py-3 px-3 font-semibold text-white">
                        {vol.fullName}
                        <span className="block text-[10px] text-stone-500">{vol.email} • {vol.phone}</span>
                      </td>
                      <td className="py-3 px-3 text-stone-300">
                        {vol.lga}
                        <span className="block text-[10px] text-stone-500">{vol.ward}</span>
                      </td>
                      <td className="py-3 px-3 text-stone-300">{vol.availability || 'Weekends'}</td>
                      <td className="py-3 px-3 text-stone-300 max-w-xs">{(vol.interests || vol.areas || []).join(', ')}</td>
                      <td className="py-3 px-3">
                        <select
                          aria-label={`Status for ${vol.fullName}`}
                          value={vol.status}
                          onChange={(e) => updateVolunteerStatus(vol.id, e.target.value)}
                          className="bg-stone-900 border border-stone-700 rounded-lg px-2 py-1 text-[11px] text-emerald-300"
                        >
                          {['NEW', 'CONTACTED', 'VERIFIED', 'ACTIVE', 'INACTIVE', 'ARCHIVED'].map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 4. DONATIONS TAB */}
        {activeTab === 'donations' && (
          <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-6 animate-in fade-in">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">Voluntary Contributions Ledger</h3>
                <p className="text-xs text-stone-400">
                  Server-verified Flutterwave ledger. Test transactions are separated from production transparency totals.
                </p>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => recalculateTransparency()}
                  className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition"
                >
                  Recalculate Public Totals
                </button>
                <button
                  type="button"
                  onClick={exportDonationsCsv}
                  className="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 border border-stone-700"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Export CSV</span>
                </button>
                <div className="text-xs text-emerald-400 font-bold bg-emerald-950 px-3 py-1.5 rounded-lg border border-emerald-800">
                  Prod Verified: ₦{verifiedProductionAmount.toLocaleString()} | Test: ₦{verifiedTestAmount.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400 uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-3">Reference</th>
                    <th className="py-3 px-3">Env</th>
                    <th className="py-3 px-3">Contributor</th>
                    <th className="py-3 px-3">Amount</th>
                    <th className="py-3 px-3">Payment Status</th>
                    <th className="py-3 px-3">Verification</th>
                    <th className="py-3 px-3">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60">
                  {donationRecords.map((don) => (
                    <tr key={don.id} className="hover:bg-stone-900/50 transition">
                      <td className="py-3 px-3 font-mono text-emerald-400">{don.reference}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          don.environment === 'production'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                            : 'bg-amber-950 text-amber-300 border border-amber-700'
                        }`}>
                          {don.environment}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-white">
                        {don.donorName}
                        <span className="block text-[10px] text-stone-500">{don.email}</span>
                      </td>
                      <td className="py-3 px-3 font-bold text-emerald-300 text-sm">
                        ₦{don.amount.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 uppercase font-mono text-[11px]">{don.paymentStatus}</td>
                      <td className="py-3 px-3 uppercase font-mono text-[11px]">{don.verificationStatus}</td>
                      <td className="py-3 px-3 text-stone-400 font-mono text-[11px]">{don.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 5. COMPLIANCE & GATES TAB */}
        {activeTab === 'compliance' && (
          <div className="space-y-6 animate-in fade-in">
            <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Shield className="w-5 h-5 text-emerald-400" />
                    <span>Authoritative Fundraising & Electoral Compliance Gate</span>
                  </h3>
                  <p className="text-xs text-stone-400">
                    Server-enforced compliance gates aligned with {campaignFinanceConfig.statutoryAuthority}.
                  </p>
                </div>

                <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  fundraisingEnabled
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                    : 'bg-amber-950 text-amber-300 border-amber-700'
                }`}>
                  {fundraisingEnabled
                    ? `● ACTIVE (${campaignFinanceConfig.paymentEnvironment.toUpperCase()})`
                    : `○ LOCKED (${campaignFinanceConfig.paymentEnvironment.toUpperCase()})`}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs text-amber-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-amber-300">
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                  <span>Production Safeguard</span>
                </div>
                <p className="text-stone-300 leading-relaxed">
                  Live production fundraising requires BOTH server environment authorization (`PAYMENT_ENVIRONMENT=production` & `LIVE_FUNDRAISING_ENABLED=true`) AND database compliance sign-off (`enabled` & `complianceApproved`).
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-1">
                  <span className="text-[11px] text-stone-500 uppercase tracking-wider block">Environment</span>
                  <span className="text-sm font-bold text-white uppercase">{campaignFinanceConfig.paymentEnvironment}</span>
                </div>
                <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-1">
                  <span className="text-[11px] text-stone-500 uppercase tracking-wider block">Individual Cap</span>
                  <span className="text-sm font-bold text-white">₦{campaignFinanceConfig.individualContributionLimitNgn.toLocaleString()}</span>
                </div>
                <div className="p-4 rounded-xl bg-stone-900 border border-stone-800 space-y-1">
                  <span className="text-[11px] text-stone-500 uppercase tracking-wider block">Compliance Sign-Off</span>
                  <span className="text-sm font-bold text-white">
                    {campaignFinanceConfig.complianceApproved ? 'Approved' : 'Pending Sign-Off'}
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-stone-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-white">Database Fundraising Switch</p>
                  <p className="text-[11px] text-stone-400">
                    Requires `COMPLIANCE_OFFICER` or `SUPER_ADMIN` role.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateComplianceSettings({ enabled: !campaignFinanceConfig.dbEnabled })}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                      campaignFinanceConfig.dbEnabled
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{campaignFinanceConfig.dbEnabled ? 'Disable DB Fundraising Flag' : 'Enable DB Fundraising Flag'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 6. AUDIT TRAIL TAB */}
        {activeTab === 'audit' && (
          <div className="p-6 rounded-2xl bg-stone-950 border border-stone-800 space-y-6 animate-in fade-in">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileText className="w-5 h-5 text-emerald-400" />
                  <span>System Audit Trail</span>
                </h3>
                <p className="text-xs text-stone-400">Database-persisted log of security, payment, and administrative actions.</p>
              </div>
              <span className="text-xs text-stone-400">Entries: <strong>{auditLogs.length}</strong></span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-800 text-stone-400 uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-3">Actor</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Resource</th>
                    <th className="py-3 px-3">Details</th>
                    <th className="py-3 px-3">Timestamp</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/60 font-mono">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-stone-900/50 transition">
                      <td className="py-3 px-3 text-stone-200">
                        <span className="font-sans font-semibold block">{log.actor}</span>
                        <span className="text-[10px] text-stone-500">{log.role}</span>
                      </td>
                      <td className="py-3 px-3">{log.action}</td>
                      <td className="py-3 px-3 text-stone-400">{log.resource}</td>
                      <td className="py-3 px-3 font-sans text-stone-300 max-w-xs truncate" title={log.details || ''}>
                        {log.details || '—'}
                      </td>
                      <td className="py-3 px-3 text-stone-400 text-[10px] whitespace-nowrap">{log.timestamp}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          log.status === 'SUCCESS'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : 'bg-rose-950 text-rose-300 border border-rose-800'
                        }`}>
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 7. SETTINGS TAB */}
        {activeTab === 'settings' && (
          <div className="max-w-3xl p-6 sm:p-8 rounded-2xl bg-stone-950 border border-stone-800 space-y-6 animate-in fade-in">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-emerald-400" />
                <span>Candidate Profile Settings (Persisted to Database)</span>
              </h3>
              <p className="text-xs text-stone-400">
                Updates are validated and saved server-side to `candidate_profile`.
              </p>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label htmlFor="admin-candidate-name" className="block text-xs font-semibold text-stone-300 mb-1">
                  Candidate Full Name
                </label>
                <input
                  id="admin-candidate-name"
                  type="text"
                  required
                  value={candidateNameInput}
                  onChange={(e) => setCandidateNameInput(e.target.value)}
                  className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label htmlFor="admin-constituency" className="block text-xs font-semibold text-stone-300 mb-1">
                  Federal Constituency Name
                </label>
                <input
                  id="admin-constituency"
                  type="text"
                  required
                  value={constituencyNameInput}
                  onChange={(e) => setConstituencyNameInput(e.target.value)}
                  className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label htmlFor="admin-slogan" className="block text-xs font-semibold text-stone-300 mb-1">
                  Campaign Slogan
                </label>
                <input
                  id="admin-slogan"
                  type="text"
                  required
                  value={sloganInput}
                  onChange={(e) => setSloganInput(e.target.value)}
                  className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="admin-phone" className="block text-xs font-semibold text-stone-300 mb-1">
                    Campaign Official Phone
                  </label>
                  <input
                    id="admin-phone"
                    type="text"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label htmlFor="admin-email" className="block text-xs font-semibold text-stone-300 mb-1">
                    Campaign Official Email
                  </label>
                  <input
                    id="admin-email"
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="w-full bg-stone-900 border border-stone-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-4 flex items-center gap-3">
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-3 px-6 rounded-xl transition shadow flex items-center gap-2 text-xs"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingProfile ? 'Saving...' : 'Save Parameters to Database'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
};
