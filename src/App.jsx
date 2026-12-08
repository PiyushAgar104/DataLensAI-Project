import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LogOut, Cpu, LayoutDashboard, UploadCloud, UserRound, X, Sparkles, Database } from 'lucide-react';
import LandingPage from './sections/LandingPage';
import PowerBiDashboard from './dashboard/PowerBiDashboard';
import AuthScreen from './components/AuthScreen';
import SubscriptionPanel from './components/SubscriptionPanel';
import { getAccountSummary, getDatasetHistory, getDatasetProfile } from './services/api';
import { AuthProvider, useAuth } from './context/AuthContext';

function normalizeProfile(profile) {
  const numericColumns = profile.columns.filter((column) => column.type === 'numeric');
  const categoricalColumns = profile.columns.filter((column) => column.type === 'categorical');
  const dateColumns = profile.columns.filter((column) => column.type === 'datetime');
  const fallbackNumericColumn = numericColumns.find((column) => !/(?:^|[^a-z0-9])(?:id|key|identifier|index|row number)(?:$|[^a-z0-9])/i.test(column.name));
  const primaryNumericColumn = Object.prototype.hasOwnProperty.call(profile.business_metrics || {}, 'primary_numeric_column')
    ? profile.business_metrics.primary_numeric_column
    : fallbackNumericColumn?.name;
  const categoryColumn = categoricalColumns.find((column) => /category|product|item|department/i.test(column.name)) || categoricalColumns[0];
  const categoriesDistribution = categoryColumn
    ? (profile.categorical_summaries[categoryColumn.name] || []).map((item, index) => ({
        column: categoryColumn.name,
        label: String(item.label),
        value: `${item.percentage}%`,
        pct: item.percentage,
        color: ['var(--neon-cyan)', 'var(--neon-violet)', 'var(--neon-gold)'][index % 3],
      }))
    : [];
  const totals = profile.numeric_summaries;
  const groupedInsights = Object.entries(profile.grouped_summaries || {}).flatMap(([column, metrics]) =>
    Object.entries(metrics).flatMap(([numericColumn, values]) => values.map((value) => ({
      column,
      numericColumn,
      ...value,
    })))
  );
  return {
    ...profile,
    hasDates: dateColumns.length > 0,
    hasCategories: categoricalColumns.length > 0,
    hasGeographic: profile.columns.some((column) => /region|country|city|state|zip/i.test(column.name)),
    hasCustomers: profile.columns.some((column) => /customer|user|client/i.test(column.name)),
    hasSales: Boolean(primaryNumericColumn),
    categoriesDistribution,
    groupedSummaries: profile.grouped_summaries,
    groupedInsights,
    insights: profile.insights || [],
    businessMetrics: profile.business_metrics || {},
    primaryCategoryColumn: categoryColumn?.name,
    primaryNumericColumn,
    kpiData: {
      primaryTotal: primaryNumericColumn && totals[primaryNumericColumn]?.sum != null ? Number(totals[primaryNumericColumn].sum).toLocaleString(undefined, { maximumFractionDigits: 2 }) : 'Unavailable',
      totalProfit: profile.business_metrics?.profit_total != null ? Number(profile.business_metrics.profit_total).toLocaleString(undefined, { maximumFractionDigits: 2 }) : 'Unavailable',
      totalOrders: profile.rows.toLocaleString(),
      totalCustomers: (profile.business_metrics?.unique_customers ?? profile.columns.find((column) => /customer|user|client/i.test(column.name))?.unique)?.toLocaleString() ?? 'Unavailable',
      growthRate: 'Unavailable',
      avgOrderValue: primaryNumericColumn && totals[primaryNumericColumn]?.mean != null ? Number(totals[primaryNumericColumn].mean).toLocaleString(undefined, { maximumFractionDigits: 2 }) : 'Unavailable',
      conversionRate: 'Unavailable',
      forecastAccuracy: 'Unavailable',
    },
  };
}

function AppContent() {
  const { user, loading, logout, connectionError } = useAuth();
  const [view, setView] = useState('landing'); 
  const [dataProfile, setDataProfile] = useState(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
  const [account, setAccount] = useState(user);
  const [showHistory, setShowHistory] = useState(false);
  const [datasetHistory, setDatasetHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    if (!user) return;
    setAccount(user);
    getAccountSummary().then(setAccount).catch(() => setAccount(user));
  }, [user]);

  const openDatasetHistory = async () => {
    setShowHistory(true);
    setHistoryLoading(true);
    setHistoryError('');
    try {
      setDatasetHistory(await getDatasetHistory());
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  const restoreDataset = async (datasetId) => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const profile = await getDatasetProfile(datasetId);
      setDataProfile(normalizeProfile(profile));
      setShowHistory(false);
      setShowPlans(false);
      setView('dashboard');
    } catch (error) {
      setHistoryError(error.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  if (loading) {
    return <div className="auth-loading">Restoring secure session…</div>;
  }
  if (!user) return <AuthScreen connectionError={connectionError} />;

  return (
    <div className="app-root">
      
      <AnimatePresence mode="wait">
        {view === 'landing' ? (
          <motion.div
            key="landing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <LandingPage 
              onEnterDemo={() => {
                document.querySelector('section:nth-of-type(2)')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onUploadStart={() => {
                setDataProfile(null);
              }}
              onUploadComplete={(profile) => {
                if (profile?.dataset_id) {
                  setDataProfile(normalizeProfile(profile));
                  setAccount((current) => ({ ...current, analysis_credits_remaining: profile.analysis_credits_remaining, plan_name: profile.plan_name }));
                  setShowPlans(false);
                  setView('dashboard');
                }
              }}
              onStartIngest={() => {
                const uploadEl = document.querySelector('section:nth-of-type(2)');
                if (uploadEl) {
                  uploadEl.scrollIntoView({ behavior: 'smooth' });
                }
              }}
            />
          </motion.div>
        ) : (
          <motion.div
            key="dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="workspace-shell"
          >
            <aside className="app-sidebar">
              <div className="app-sidebar-brand"><span className="brand-mark">D</span><span>DataLensAI</span></div>
              <button type="button" className={view === 'dashboard' ? 'sidebar-link active' : 'sidebar-link'} onClick={() => setView('dashboard')}><LayoutDashboard size={16} /> Dashboard</button>
              <button type="button" className="sidebar-link" onClick={() => { setDataProfile(null); setView('landing'); }}><UploadCloud size={16} /> Upload data</button>
              <button type="button" className="sidebar-link" onClick={openDatasetHistory}><Database size={16} /> Dataset history</button>
              <button type="button" className="sidebar-link" onClick={() => setShowProfile(true)}><UserRound size={16} /> Profile & preferences</button>
              <button type="button" className="sidebar-link" onClick={() => setShowPlans(true)}><Sparkles size={16} /> Plans & access <span className="sidebar-badge">{account?.analysis_credits_remaining ?? '—'}</span></button>
              <div className="sidebar-spacer" />
              <button type="button" className="sidebar-link" onClick={async () => { await logout(); setView('landing'); }}><LogOut size={16} /> Sign out</button>
            </aside>

            {/* Header */}
            <header 
              className="workspace-header"
              style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center', 
                padding: '14px 20px', 
                borderRadius: '12px',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-glow)',
                boxShadow: '0 8px 32px 0 rgba(15, 23, 42, 0.08)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ padding: '8px', borderRadius: '8px', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                  <Cpu size={18} className="glow-cyan" />
                </div>
                <div>
                  <h1 style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>Analytics workspace</h1>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>{user.full_name || user.email}</span>
                </div>
              </div>
              <span className="light-mode-badge">Light workspace</span>
            </header>

            {/* Content Sheets */}
            <div style={{ flex: 1, minHeight: '60vh' }}>
              {showPlans ? (
                <SubscriptionPanel account={account} onClose={() => setShowPlans(false)} onUpdated={() => getAccountSummary().then(setAccount).catch(() => {})} />
              ) : dataProfile ? (
                <PowerBiDashboard key={dataProfile.dataset_id} dataProfile={dataProfile} onReset={() => {
                  setDataProfile(null);
                  setView('landing');
                }} />
              ) : (
                <div className="glass-card" style={{ padding: '32px', textAlign: 'center' }}>
                  Upload a dataset to initialize the analytics terminal.
                </div>
              )}
            </div>

            {showProfile && (
              <div className="profile-panel">
                <div className="profile-panel-header"><div><p className="eyebrow">Account</p><h2>Profile & preferences</h2></div><button type="button" className="icon-button" onClick={() => setShowProfile(false)} aria-label="Close profile"><X size={18} /></button></div>
                <div className="profile-grid">
                  <div><span className="profile-label">Name</span><strong>{account?.full_name || 'Not provided'}</strong></div>
                  <div><span className="profile-label">Email</span><strong>{account?.email}</strong></div>
                  <div><span className="profile-label">Authentication</span><strong>{account?.auth_provider === 'password' ? 'Email & password' : account?.auth_provider}</strong></div>
                  <div><span className="profile-label">Account created</span><strong>{account?.created_at ? new Date(account.created_at).toLocaleDateString() : 'Unavailable'}</strong></div>
                  <div><span className="profile-label">Current plan</span><strong>{account?.plan_name || 'FREE'}</strong></div>
                  <div><span className="profile-label">Analyses remaining</span><strong>{account?.analysis_credits_remaining ?? 'Unavailable'}</strong></div>
                </div>
                <p className="profile-note">Appearance is intentionally light-only for a calm, readable analytics workspace. Sensitive credentials and session tokens are never displayed.</p>
              </div>
            )}

            {showHistory && (
              <div className="profile-panel">
                <div className="profile-panel-header">
                  <div><p className="eyebrow">Saved analyses</p><h2>Dataset history</h2></div>
                  <button type="button" className="icon-button" onClick={() => setShowHistory(false)} aria-label="Close dataset history"><X size={18} /></button>
                </div>
                {historyLoading && <p className="profile-note">Loading saved datasets…</p>}
                {historyError && <p className="auth-error" role="alert">{historyError}</p>}
                {!historyLoading && !historyError && datasetHistory.length === 0 && <p className="profile-note">No saved datasets are available for this account.</p>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '55vh', overflowY: 'auto' }}>
                  {datasetHistory.map((dataset) => (
                    <button
                      type="button"
                      key={dataset.dataset_id}
                      className="sidebar-link"
                      onClick={() => restoreDataset(dataset.dataset_id)}
                      disabled={historyLoading}
                      style={{ width: '100%', justifyContent: 'space-between', textAlign: 'left', height: 'auto', padding: '12px' }}
                    >
                      <span style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <strong>{dataset.name}</strong>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                          {new Date(dataset.created_at).toLocaleString()} · {dataset.files.length} file(s)
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <footer className="app-footer">© 2026 DataLensAI — Owned by Piyush Agar</footer>

          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
