
import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Cpu,
  Database,
  LayoutDashboard,
  UploadCloud,
  X,
  LogOut,
  User,
  CreditCard,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

import LandingPage from './sections/LandingPage';
import PowerBiDashboard from './dashboard/PowerBiDashboard';
import { ANALYSIS_LIMIT } from './services/analysisUsage';
import { supabase } from './lib/supabase';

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
  const [view, setView] = useState('landing');
  const [dataProfile, setDataProfile] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showPricing, setShowPricing] = useState(false);
  const [datasetHistory, setDatasetHistory] = useState([]);

  const [analysisCount, setAnalysisCount] = useState(0);
  const [plan, setPlan] = useState('free');
  const [subscriptionStatus, setSubscriptionStatus] = useState('inactive');
  const [usageReady, setUsageReady] = useState(false);
  const [usageError, setUsageError] = useState('');
  const [usageLoadError, setUsageLoadError] = useState('');

  const isPaid =
    plan !== 'free' &&
    ['active', 'trialing'].includes(subscriptionStatus);

  const displayedCount = isPaid
    ? analysisCount
    : Math.min(analysisCount, ANALYSIS_LIMIT);

  const isLimitReached = !isPaid && displayedCount >= ANALYSIS_LIMIT;

  const loadAccountUsage = useCallback(async () => {
    if (!user?.id) return;

    setUsageReady(false);
    setUsageLoadError('');

    try {
      const { data: subscription, error: subscriptionError } =
        await supabase
          .from('datalensai_subscriptions')
          .select('plan, status')
          .eq('user_id', user.id)
          .maybeSingle();

      if (subscriptionError) throw subscriptionError;

      const { count, error: usageErrorResult } = await supabase
        .from('datalensai_analysis_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id);

      if (usageErrorResult) throw usageErrorResult;

      const currentPlan = subscription?.plan || 'free';
      const currentStatus = subscription?.status || 'inactive';

      setPlan(currentPlan);
      setSubscriptionStatus(currentStatus);
      setAnalysisCount(count || 0);

      if (
        currentPlan === 'free' &&
        (count || 0) >= ANALYSIS_LIMIT
      ) {
        setUsageError(
          'You have used all 5 free analyses. Upgrade your plan to continue.'
        );
      } else {
        setUsageError('');
      }
    } catch (error) {
      console.error('Account usage loading failed:', error);
      setUsageLoadError(
        'Unable to load your account usage. Please refresh the page.'
      );
    } finally {
      setUsageReady(true);
    }
  }, [user?.id]);

  useEffect(() => {
    loadAccountUsage();
  }, [loadAccountUsage]);

  const handleAnalysisSuccess = (profile, count) => {
    const nextCount = Number(count);

    if (Number.isFinite(nextCount)) {
      setAnalysisCount(nextCount);
    } else {
      setAnalysisCount((previous) => previous + 1);
    }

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
              analysisCount={displayedCount}
              usageReady={usageReady}
              usageError={
                usageLoadError ||
                usageError ||
                (isLimitReached
                  ? 'You have used all 5 free analyses. Upgrade your plan to continue.'
                  : '')
              }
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

              <button
                type="button"
                className="sidebar-link"
                onClick={() => setShowPricing(true)}
              >
                <CreditCard size={16} />
                Plans & Billing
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
                gap: '12px',
                flexWrap: 'wrap',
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
                    {usageReady
                      ? isPaid
                        ? `${plan.toUpperCase()} plan · Unlimited analyses`
                        : `${displayedCount} of ${ANALYSIS_LIMIT} successful analyses used`
                      : 'Loading account usage...'}
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                }}
              >
                <span className="light-mode-badge">
                  {isPaid
                    ? 'Paid plan active'
                    : `${Math.max(0, ANALYSIS_LIMIT - displayedCount)} remaining`}
                </span>

                {!isPaid && (
                  <button
                    type="button"
                    className="sidebar-link"
                    onClick={() => setShowPricing(true)}
                  >
                    <CreditCard size={15} />
                    Upgrade plan
                  </button>
                )}
              </div>
            </header>

            {usageLoadError && (
              <div
                role="alert"
                style={{
                  padding: '12px 16px',
                  margin: '12px 0',
                  border: '1px solid #dc8b37',
                  borderRadius: '10px',
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertCircle size={18} />
                {usageLoadError}
                <button
                  type="button"
                  onClick={loadAccountUsage}
                  style={{ marginLeft: 'auto' }}
                >
                  Retry
                </button>
              </div>
            )}

            {isLimitReached && (
              <div
                role="alert"
                style={{
                  padding: '16px',
                  margin: '12px 0',
                  border: '1px solid #d69b45',
                  borderRadius: '12px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <AlertCircle size={21} />
                <div style={{ flex: 1 }}>
                  <strong>Free plan limit reached</strong>
                  <p style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
                    You have used all 5 free analyses. Upgrade to continue.
                  </p>
                </div>
                <button
                  type="button"
                  className="sidebar-link"
                  onClick={() => setShowPricing(true)}
                >
                  View plans
                </button>
              </div>
            )}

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

            {showPricing && (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="pricing-title"
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 1000,
                  background: 'rgba(0,0,0,0.65)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '20px',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: '720px',
                    padding: '24px',
                    borderRadius: '18px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-glow)',
                    color: 'var(--text-primary)',
                    maxHeight: '90vh',
                    overflowY: 'auto',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <p className="eyebrow">DataLensAI subscriptions</p>
                      <h2 id="pricing-title">Choose your plan</h2>
                    </div>

                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => setShowPricing(false)}
                      aria-label="Close plans"
                    >
                      <X size={20} />
                    </button>
                  </div>

                  <p style={{ color: 'var(--text-secondary)' }}>
                    Your account: {user?.email}
                  </p>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                      gap: '14px',
                      marginTop: '20px',
                    }}
                  >
                    <div
                      style={{
                        padding: '18px',
                        borderRadius: '12px',
                        border: '1px solid var(--border-glow)',
                      }}
                    >
                      <h3>Free</h3>
                      <h2>₹0</h2>
                      <p>5 successful analyses</p>
                      {plan === 'free' && (
                        <span>
                          <CheckCircle2 size={15} /> Current plan
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        padding: '18px',
                        borderRadius: '12px',
                        border: '1px solid var(--border-glow)',
                      }}
                    >
                      <h3>Pro</h3>
                      <h2>₹399/month</h2>
                      <p>Unlimited analyses</p>
                      <p>For individual users</p>
                    </div>

                    <div
                      style={{
                        padding: '18px',
                        borderRadius: '12px',
                        border: '1px solid var(--border-glow)',
                      }}
                    >
                      <h3>Business</h3>
                      <h2>₹999/month</h2>
                      <p>Unlimited analyses</p>
                      <p>For business users</p>
                    </div>
                  </div>

                  <p
                    style={{
                      marginTop: '20px',
                      fontSize: '0.85rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Razorpay checkout is not connected yet. No payment will be
                    charged from this screen. We will connect verified monthly
                    subscriptions in the next step.
                  </p>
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
