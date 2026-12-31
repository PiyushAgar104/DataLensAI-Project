
import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Cpu,
  Database,
  LayoutDashboard,
  UploadCloud,
  X,
  LogOut,
  User
} from 'lucide-react';

import LandingPage from './sections/LandingPage';
import PowerBiDashboard from './dashboard/PowerBiDashboard';
import { ANALYSIS_LIMIT, readAnalysisCount } from './services/analysisUsage';

function normalizeProfile(profile) {
  const numericColumns = profile.columns.filter(
    (column) => column.type === 'numeric'
  );

  const categoricalColumns = profile.columns.filter(
    (column) => column.type === 'categorical'
  );

  const dateColumns = profile.columns.filter(
    (column) => column.type === 'datetime'
  );

  const fallbackNumericColumn = numericColumns.find(
    (column) =>
      !/(?:^|[^a-z0-9])(?:id|key|identifier|index|row number)(?:$|[^a-z0-9])/i.test(
        column.name
      )
  );

  const primaryNumericColumn = Object.prototype.hasOwnProperty.call(
    profile.business_metrics || {},
    'primary_numeric_column'
  )
    ? profile.business_metrics.primary_numeric_column
    : fallbackNumericColumn?.name;

  const categoryColumn =
    categoricalColumns.find((column) =>
      /category|product|item|department/i.test(column.name)
    ) || categoricalColumns[0];

  const categoriesDistribution = categoryColumn
    ? (profile.categorical_summaries[categoryColumn.name] || []).map(
        (item, index) => ({
          column: categoryColumn.name,
          label: String(item.label),
          value: `${item.percentage}%`,
          pct: item.percentage,
          color: [
            'var(--neon-cyan)',
            'var(--neon-violet)',
            'var(--neon-gold)',
          ][index % 3],
        })
      )
    : [];

  const totals = profile.numeric_summaries;
  const businessMetrics = profile.business_metrics || {};

  const formatMetric = (value) =>
    value != null && Number.isFinite(Number(value))
      ? Number(value).toLocaleString(undefined, {
          maximumFractionDigits: 2,
        })
      : undefined;

  const groupedInsights = Object.entries(
    profile.grouped_summaries || {}
  ).flatMap(([column, metrics]) =>
    Object.entries(metrics).flatMap(([numericColumn, values]) =>
      values.map((value) => ({
        column,
        numericColumn,
        ...value,
      }))
    )
  );

  return {
    ...profile,
    hasDates: dateColumns.length > 0,
    hasCategories: categoricalColumns.length > 0,
    hasGeographic: profile.columns.some((column) =>
      /region|country|city|state|zip/i.test(column.name)
    ),
    hasCustomers: profile.columns.some((column) =>
      /customer|user|client/i.test(column.name)
    ),
    hasSales: Boolean(primaryNumericColumn),
    categoriesDistribution,
    groupedSummaries: profile.grouped_summaries,
    groupedInsights,
    insights: profile.insights || [],
    businessMetrics,
    primaryCategoryColumn: categoryColumn?.name,
    primaryNumericColumn,
    kpiData: {
      primaryTotal: primaryNumericColumn
        ? formatMetric(totals[primaryNumericColumn]?.sum)
        : undefined,
      totalProfit: formatMetric(businessMetrics.profit_total),
      totalOrders: formatMetric(businessMetrics.total_orders),
      totalCustomers: formatMetric(businessMetrics.unique_customers),
      unitsSold: formatMetric(businessMetrics.units_sold),
      avgOrderValue: formatMetric(businessMetrics.average_order_value),
      profitMargin: formatMetric(businessMetrics.profit_margin_pct),
      periodChange: formatMetric(businessMetrics.period_change_pct),
    },
  };
}

function AppContent({ user, onLogout }) {
  // Keep the existing Landing Page as the first screen after login.
  const [view, setView] = useState('landing');

  const [dataProfile, setDataProfile] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [datasetHistory, setDatasetHistory] = useState([]);
  const [analysisCount, setAnalysisCount] = useState(0);
  const [usageReady, setUsageReady] = useState(false);
  const [usageError, setUsageError] = useState('');

  useEffect(() => {
    try {
      setAnalysisCount(readAnalysisCount());
    } catch {
      setUsageError(
        'Browser storage is unavailable. Enable local storage to use the analysis limit.'
      );
    } finally {
      setUsageReady(true);
    }
  }, []);

  const handleAnalysisSuccess = (profile, count) => {
    setAnalysisCount(count);
    setUsageError('');

    setDatasetHistory((history) => [
      {
        dataset_id: profile.dataset_id,
        name: profile.name,
        created_at: new Date().toISOString(),
        files: [profile.name],
        profile,
      },
      ...history.filter(
        (item) => item.dataset_id !== profile.dataset_id
      ),
    ]);
  };

  const openDatasetHistory = () => setShowHistory(true);

  const restoreDataset = (dataset) => {
    setDataProfile(normalizeProfile(dataset.profile));
    setShowHistory(false);
    setView('dashboard');
  };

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
              user={user}
              analysisCount={analysisCount}
              usageReady={usageReady}
              usageError={usageError}
              onUsageChange={handleAnalysisSuccess}
              onEnterDemo={() => {
                document
                  .querySelector('section:nth-of-type(2)')
                  ?.scrollIntoView({ behavior: 'smooth' });
              }}
              onUploadStart={() => setDataProfile(null)}
              onUploadComplete={(profile) => {
                if (profile?.dataset_id) {
                  setDataProfile(normalizeProfile(profile));
                  setView('dashboard');
                }
              }}
              onStartIngest={() => {
                const uploadEl = document.querySelector(
                  'section:nth-of-type(2)'
                );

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
              <div className="app-sidebar-brand">
                <span className="brand-mark">D</span>
                <span>DataLensAI</span>
              </div>

              <button
                type="button"
                className={
                  view === 'dashboard'
                    ? 'sidebar-link active'
                    : 'sidebar-link'
                }
                onClick={() => setView('dashboard')}
              >
                <LayoutDashboard size={16} />
                Dashboard
              </button>

              <button
                type="button"
                className="sidebar-link"
                onClick={() => {
                  setDataProfile(null);
                  setView('landing');
                }}
              >
                <UploadCloud size={16} />
                Upload data
              </button>

              <button
                type="button"
                className="sidebar-link"
                onClick={openDatasetHistory}
              >
                <Database size={16} />
                Dataset history
              </button>

              <div className="sidebar-spacer" />

              <div
                style={{
                  padding: '12px',
                  borderTop: '1px solid var(--border-glow)',
                  marginTop: '12px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginBottom: '12px',
                    overflow: 'hidden',
                  }}
                >
                  <User size={17} />
                  <span
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {user?.email || 'Signed in user'}
                  </span>
                </div>

                <button
                  type="button"
                  className="sidebar-link"
                  onClick={onLogout}
                  style={{ width: '100%' }}
                >
                  <LogOut size={16} />
                  Logout
                </button>
              </div>
            </aside>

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
                boxShadow: '0 8px 32px 0 rgba(15, 23, 42, 0.08)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <div
                  style={{
                    padding: '8px',
                    borderRadius: '8px',
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  <Cpu size={18} className="glow-cyan" />
                </div>

                <div>
                  <h1
                    style={{
                      fontSize: '1rem',
                      fontWeight: 'bold',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Analytics workspace
                  </h1>

                  <span
                    style={{
                      fontSize: '0.68rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {analysisCount} of {ANALYSIS_LIMIT} successful analyses
                    used
                  </span>
                </div>
              </div>

              <span className="light-mode-badge">
                Light workspace ·{' '}
                {Math.max(0, ANALYSIS_LIMIT - analysisCount)} remaining
              </span>
            </header>

            <div style={{ flex: 1, minHeight: '60vh' }}>
              {dataProfile ? (
                <PowerBiDashboard
                  key={dataProfile.dataset_id}
                  dataProfile={dataProfile}
                  onProfileChange={(profile) =>
                    setDataProfile(normalizeProfile(profile))
                  }
                  onReset={() => {
                    setDataProfile(null);
                    setView('landing');
                  }}
                />
              ) : (
                <div
                  className="glass-card"
                  style={{
                    padding: '32px',
                    textAlign: 'center',
                  }}
                >
                  Upload a dataset to initialize the analytics workspace.
                </div>
              )}
            </div>

            {showHistory && (
              <div className="profile-panel">
                <div className="profile-panel-header">
                  <div>
                    <p className="eyebrow">Current session</p>
                    <h2>Dataset history</h2>
                  </div>

                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setShowHistory(false)}
                    aria-label="Close dataset history"
                  >
                    <X size={18} />
                  </button>
                </div>

                {datasetHistory.length === 0 && (
                  <p className="profile-note">
                    No datasets have been analyzed in this session.
                  </p>
                )}

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    maxHeight: '55vh',
                    overflowY: 'auto',
                  }}
                >
                  {datasetHistory.map((dataset) => (
                    <button
                      type="button"
                      key={dataset.dataset_id}
                      className="sidebar-link"
                      onClick={() => restoreDataset(dataset)}
                      style={{
                        width: '100%',
                        justifyContent: 'space-between',
                        textAlign: 'left',
                        height: 'auto',
                        padding: '12px',
                      }}
                    >
                      <span
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px',
                        }}
                      >
                        <strong>{dataset.name}</strong>

                        <span
                          style={{
                            fontSize: '0.72rem',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {new Date(dataset.created_at).toLocaleString()} · 1
                          file
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <footer className="app-footer">
              © 2026 DataLensAI — Owned by Piyush Agar
            </footer>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App({ user, onLogout }) {
  return <AppContent user={user} onLogout={onLogout} />;
}
