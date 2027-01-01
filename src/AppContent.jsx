
import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Database,
  LayoutDashboard,
  UploadCloud,
  X,
  LogOut,
  User,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Menu,
  Search
} from 'lucide-react';

import LandingPage from './sections/LandingPage';
import PowerBiDashboard from './dashboard/PowerBiDashboard';
import UploadSection from './components/UploadSection';
import BrandLogo from './components/BrandLogo';
import WorkspaceOverview from './components/WorkspaceOverview';
import { ANALYSIS_LIMIT } from './services/analysisUsage';
import phonePeQr from '../phonepe-qr.webp.jpeg';
import {
  cancelSubscription,
  createUpiPaymentRequest,
  decideUpiPaymentRequest,
  downloadInvoice,
  getAdminAccess,
  getAdminPaymentEvidence,
  getAdminPaymentRequests,
  getDatasetHistory,
  getSavedReports,
  getAccountUsage,
  getSubscriptionPaymentDetails,
  getSubscriptionInvoices,
  getUpiPaymentRequests,
} from './services/api';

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
            'var(--color-emerald)',
            'var(--color-sage)',
            'var(--color-sand)',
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
  const [view, setView] = useState('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dataProfile, setDataProfile] = useState(null);
  const [datasetAvailable, setDatasetAvailable] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showPricing, setShowPricing] = useState(false);
  const [datasetHistory, setDatasetHistory] = useState([]);
  const [datasetHistoryQuery, setDatasetHistoryQuery] = useState('');
  const [datasetHistoryError, setDatasetHistoryError] = useState('');
  const [datasetHistoryLoading, setDatasetHistoryLoading] = useState(false);
  const [savedReports, setSavedReports] = useState([]);
  const [savedReportsError, setSavedReportsError] = useState('');

  const [analysisCount, setAnalysisCount] = useState(0);
  const [plan, setPlan] = useState('free');
  const [subscriptionStatus, setSubscriptionStatus] = useState('inactive');
  const [usageLimit, setUsageLimit] = useState(ANALYSIS_LIMIT);
  const [renewsAt, setRenewsAt] = useState(null);
  const [cancelAtPeriodEnd, setCancelAtPeriodEnd] = useState(false);
  const [usageReady, setUsageReady] = useState(false);
  const [usageError, setUsageError] = useState('');
  const [usageLoadError, setUsageLoadError] = useState('');
  const [billingHistoryError, setBillingHistoryError] = useState('');
  const [billingInvoices, setBillingInvoices] = useState([]);
  const [billingInvoiceError, setBillingInvoiceError] = useState('');
  const [billingMessage, setBillingMessage] = useState('');
  const [billingError, setBillingError] = useState('');
  const [billingBusy, setBillingBusy] = useState(false);
  const [paymentDetails, setPaymentDetails] = useState(null);
  const [selectedCheckoutPlan, setSelectedCheckoutPlan] = useState('');
  const [paymentUtr, setPaymentUtr] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState(null);
  const [paymentRequests, setPaymentRequests] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminPaymentRequests, setAdminPaymentRequests] = useState([]);
  const [adminReviewNotes, setAdminReviewNotes] = useState({});

  const isPaid =
    plan !== 'free' &&
    ['active', 'trialing', 'canceling'].includes(subscriptionStatus);

  const displayedCount = isPaid
    ? analysisCount
    : Math.min(analysisCount, usageLimit);

  const isLimitReached =
    usageReady && !usageLoadError && displayedCount >= usageLimit;

  const loadAccountUsage = useCallback(async () => {
    if (!user?.id) return;

    setUsageReady(false);
    setUsageLoadError('');

    try {
      const usage = await getAccountUsage();
      const currentPlan = usage?.plan || 'free';
      const currentStatus = usage?.status || 'inactive';
      const count = Number(usage?.usage ?? 0);

      setPlan(currentPlan);
      setSubscriptionStatus(currentStatus);
      setUsageLimit(Number(usage?.limit ?? ANALYSIS_LIMIT));
      setAnalysisCount(count);
      setRenewsAt(usage?.renews_at || null);
      setCancelAtPeriodEnd(Boolean(usage?.cancel_at_period_end));
      if (['pro', 'business'].includes(currentPlan)) {
        try {
          const history = await getDatasetHistory();
          setDatasetHistory(Array.isArray(history) ? history : []);
          setDatasetHistoryError('');
        } catch (error) {
          setDatasetHistoryError(error.message);
        }
      }

      if (
        count >= Number(usage?.limit ?? ANALYSIS_LIMIT)
      ) {
        setUsageError(
          `You have used all ${Number(usage?.limit ?? ANALYSIS_LIMIT)} monthly analyses. Upgrade your plan or try again next month.`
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

  useEffect(() => {
    if (!['pro', 'business'].includes(plan)) {
      setSavedReports([]);
      setSavedReportsError('');
      return undefined;
    }

    let active = true;
    getSavedReports()
      .then((reports) => {
        if (active) {
          setSavedReports(Array.isArray(reports) ? reports : []);
          setSavedReportsError('');
        }
      })
      .catch((error) => {
        if (active) setSavedReportsError(error.message);
      });

    return () => {
      active = false;
    };
  }, [plan, view]);

  useEffect(() => {
    if (!showPricing) return;

    let active = true;
    setBillingHistoryError('');
    getSubscriptionPaymentDetails()
      .then((details) => {
        if (active) setPaymentDetails(details);
      })
      .catch((error) => {
        if (active) setBillingError(error.message);
      });
    getUpiPaymentRequests()
      .then((requests) => {
        if (active) setPaymentRequests(Array.isArray(requests) ? requests : []);
      })
      .catch((error) => {
        if (active) setBillingHistoryError(error.message);
      });
    getAdminAccess()
      .then(async ({ is_admin: admin }) => {
        if (!active) return;
        setIsAdmin(Boolean(admin));
        if (admin) {
          const requests = await getAdminPaymentRequests();
          if (active) setAdminPaymentRequests(Array.isArray(requests) ? requests : []);
        }
      })
      .catch((error) => {
        if (active) setBillingError(error.message);
      });
    getSubscriptionInvoices()
      .then((invoices) => {
        if (active) setBillingInvoices(Array.isArray(invoices) ? invoices : []);
      })
      .catch((error) => {
        if (active) setBillingInvoiceError(error.message);
      });

    return () => {
      active = false;
    };
  }, [showPricing]);

  const handleSubscribe = (selectedPlan) => {
    setSelectedCheckoutPlan(selectedPlan);
    setPaymentUtr('');
    setPaymentScreenshot(null);
    setBillingError('');
    setBillingMessage('');
  };

  const handlePaymentSubmission = async (event) => {
    event.preventDefault();
    if (!selectedCheckoutPlan) return;
    setBillingBusy(true);
    setBillingError('');
    setBillingMessage('');
    try {
      const request = await createUpiPaymentRequest(
        selectedCheckoutPlan,
        paymentUtr,
        paymentScreenshot
      );
      setPaymentRequests((current) => [request, ...current]);
      setBillingMessage('Payment request submitted. Your plan will activate only after an administrator verifies the transaction.');
      setSelectedCheckoutPlan('');
      setPaymentUtr('');
      setPaymentScreenshot(null);
      const history = await getUpiPaymentRequests();
      setPaymentRequests(Array.isArray(history) ? history : []);
    } catch (error) {
      setBillingError(error.message);
    } finally {
      setBillingBusy(false);
    }
  };

  const handlePaymentDecision = async (requestId, decision) => {
    setBillingBusy(true);
    setBillingError('');
    setBillingMessage('');
    try {
      await decideUpiPaymentRequest(
        requestId,
        decision,
        adminReviewNotes[requestId] || ''
      );
      const [queue, history, invoices] = await Promise.all([
        getAdminPaymentRequests(),
        getUpiPaymentRequests(),
        getSubscriptionInvoices(),
      ]);
      setAdminPaymentRequests(Array.isArray(queue) ? queue : []);
      setPaymentRequests(Array.isArray(history) ? history : []);
      setBillingInvoices(Array.isArray(invoices) ? invoices : []);
      if (decision === 'approved') {
        await loadAccountUsage();
        setBillingMessage('Payment approved and subscription activated.');
      } else {
        setBillingMessage('Payment request rejected.');
      }
    } catch (error) {
      setBillingError(error.message);
    } finally {
      setBillingBusy(false);
    }
  };

  const handleViewPaymentEvidence = async (requestId) => {
    setBillingError('');
    try {
      const evidence = await getAdminPaymentEvidence(requestId);
      const url = URL.createObjectURL(evidence);
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      setBillingError(error.message);
    }
  };

  const handleCancelSubscription = async () => {
    setBillingBusy(true);
    setBillingError('');
    setBillingMessage('');
    try {
      await cancelSubscription();
      await loadAccountUsage();
      setBillingMessage('Cancellation is scheduled for the end of your current billing period.');
    } catch (error) {
      setBillingError(error.message);
    } finally {
      setBillingBusy(false);
    }
  };

  const handleAnalysisSuccess = (profile, count, usage) => {
    const nextCount = Number(count);

    if (Number.isFinite(nextCount)) {
      setAnalysisCount(nextCount);
    } else {
      setAnalysisCount((previous) => previous + 1);
    }

    if (usage && typeof usage === 'object') {
      setPlan(usage.plan || 'free');
      setSubscriptionStatus(usage.status || 'inactive');
      setUsageLimit(Number(usage.limit ?? ANALYSIS_LIMIT));
      setRenewsAt(usage.renews_at || null);
      setCancelAtPeriodEnd(Boolean(usage.cancel_at_period_end));
    }

    setUsageReady(true);
    setUsageLoadError('');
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

  const openDatasetHistory = async () => {
    setShowHistory(true);
    if (!isPaid) return;
    setDatasetHistoryLoading(true);
    setDatasetHistoryError('');
    try {
      const history = await getDatasetHistory();
      setDatasetHistory(Array.isArray(history) ? history : []);
    } catch (error) {
      setDatasetHistoryError(error.message);
    } finally {
      setDatasetHistoryLoading(false);
    }
  };

  const handleInvoiceDownload = async (invoiceNumber) => {
    try {
      const { blob, filename } = await downloadInvoice(invoiceNumber);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setBillingInvoiceError(error.message);
    }
  };

  const restoreDataset = (dataset) => {
    setDataProfile(normalizeProfile(dataset.profile));
    setDatasetAvailable(Array.isArray(dataset.files) && dataset.files.length > 0);
    setShowHistory(false);
    setView('dashboard');
    setMobileNavOpen(false);
  };

  const filteredDatasetHistory = datasetHistory.filter((dataset) => {
    const query = datasetHistoryQuery.trim().toLowerCase();
    return !query || `${dataset.name || ''} ${dataset.dataset_id || ''}`
      .toLowerCase()
      .includes(query);
  });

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
              onOpenBilling={() => {
                setView('dashboard');
                setShowPricing(true);
              }}
              analysisCount={displayedCount}
              usageLimit={usageLimit}
              plan={plan}
              usageReady={usageReady && !usageLoadError}
              usageError={
                usageLoadError ||
                usageError ||
                (isLimitReached
                  ? `You have used all ${usageLimit} monthly analyses. Upgrade your plan to continue.`
                  : '')
              }
              onUsageChange={handleAnalysisSuccess}
              onEnterDemo={() => {
                document
                  .querySelector('section:nth-of-type(2)')
                  ?.scrollIntoView({ behavior: 'smooth' });
              }}
              onUploadStart={() => {
                setDataProfile(null);
                setDatasetAvailable(false);
              }}
              onUploadComplete={(profile) => {
                if (profile?.dataset_id) {
                  setDataProfile(normalizeProfile(profile));
                  setDatasetAvailable(true);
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
            <aside className={`app-sidebar ${mobileNavOpen ? 'mobile-open' : ''}`}>
              <BrandLogo className="app-sidebar-brand" markSize={32} />

              <button
                type="button"
                className={
                  ['overview', 'dashboard'].includes(view)
                    ? 'sidebar-link active'
                    : 'sidebar-link'
                }
                onClick={() => {
                  setView('overview');
                  setMobileNavOpen(false);
                }}
              >
                <LayoutDashboard size={16} />
                Dashboard
              </button>

              <button
                type="button"
                className={view === 'upload' ? 'sidebar-link active' : 'sidebar-link'}
                onClick={() => {
                  setView('upload');
                  setMobileNavOpen(false);
                }}
              >
                <UploadCloud size={16} />
                Upload data
              </button>

              <button
                type="button"
                className="sidebar-link"
                onClick={() => {
                  setMobileNavOpen(false);
                  openDatasetHistory();
                }}
              >
                <Database size={16} />
                Dataset history
              </button>

              <button
                type="button"
                className="sidebar-link"
                onClick={() => {
                  setMobileNavOpen(false);
                  setShowPricing(true);
                }}
              >
                <CreditCard size={16} />
                Plans & Billing
              </button>

              <div className="sidebar-spacer" />

              <div
                className="sidebar-account"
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

            <header className="workspace-header">
              <div
                className="workspace-heading"
              >
                <button
                  type="button"
                  className="mobile-nav-toggle"
                  aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'}
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((open) => !open)}
                >
                  <Menu size={19} />
                </button>

                <div>
                  <h1>
                    {view === 'upload'
                      ? 'Upload data'
                      : view === 'dashboard' && dataProfile
                        ? 'Dataset analysis'
                        : 'Workspace overview'}
                  </h1>
                  <span className="workspace-usage-caption">
                    {usageReady && !usageLoadError
                      ? `${plan.toUpperCase()} plan · ${displayedCount} of ${usageLimit} monthly analyses used`
                      : usageLoadError ? 'Usage unavailable' : 'Loading account usage...'}
                  </span>
                </div>
              </div>

              <div className="workspace-header-actions">
                <span className="light-mode-badge">
                  {usageReady && !usageLoadError
                    ? `${Math.max(0, usageLimit - displayedCount)} remaining`
                    : usageLoadError ? 'Usage unavailable' : 'Loading usage…'}
                </span>

                {!isPaid && (
                  <button
                    type="button"
                    className="btn-secondary workspace-upgrade"
                    onClick={() => setShowPricing(true)}
                  >
                    <CreditCard size={15} />
                    Upgrade plan
                  </button>
                )}
                <span className="workspace-user" title={user?.email || 'Signed in user'}>
                  <span className="workspace-user-avatar">
                    {(user?.email || 'U').charAt(0).toUpperCase()}
                  </span>
                  <span>{user?.email || 'Signed in user'}</span>
                </span>
              </div>
            </header>

            {usageLoadError && (
              <div
                role="alert"
                style={{
                  padding: '12px 16px',
                  margin: '12px 0',
                  border: '1px solid var(--color-error)',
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
                  border: '1px solid var(--color-sand)',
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
                  <strong>Monthly analysis limit reached</strong>
                  <p style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
                    You have used this month’s {usageLimit} analyses. Upgrade
                    your plan or wait for the monthly reset.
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

            <main className="workspace-main">
              {view === 'upload' ? (
                <section className="upload-page">
                  <div className="page-intro">
                    <p className="eyebrow">DATA INGESTION</p>
                    <h2>Upload a dataset</h2>
                    <p>Drop in a CSV or Excel file. We validate the source and build the analysis from its actual contents.</p>
                  </div>
                  <UploadSection
                    analysisCount={displayedCount}
                    onUsageChange={handleAnalysisSuccess}
                    onUploadComplete={(profile) => {
                      if (profile?.dataset_id) {
                        setDataProfile(normalizeProfile(profile));
                        setDatasetAvailable(true);
                        setView('dashboard');
                      }
                    }}
                  />
                </section>
              ) : view === 'dashboard' && dataProfile ? (
                <PowerBiDashboard
                  key={dataProfile.dataset_id}
                  dataProfile={dataProfile}
                  plan={plan}
                  datasetAvailable={datasetAvailable}
                  onProfileChange={(profile) =>
                    setDataProfile(normalizeProfile(profile))
                  }
                  onReset={() => {
                    setDataProfile(null);
                    setView('upload');
                  }}
                />
              ) : (
                <WorkspaceOverview
                  user={user}
                  plan={plan}
                  analysisCount={displayedCount}
                  usageLimit={usageLimit}
                  usageReady={usageReady && !usageLoadError}
                  datasets={datasetHistory}
                  reports={savedReports}
                  reportsError={savedReportsError}
                  onUpload={() => setView('upload')}
                  onOpenBilling={() => setShowPricing(true)}
                  onOpenHistory={openDatasetHistory}
                  onRestoreDataset={restoreDataset}
                />
              )}
            </main>

            {showHistory && (
              <div className="profile-panel">
                <div className="profile-panel-header">
                  <div>
                    <p className="eyebrow">
                      {isPaid ? 'Persistent account history' : 'Current session'}
                    </p>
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

                {datasetHistoryLoading && (
                  <p className="profile-note">Loading saved dataset history…</p>
                )}
                {datasetHistoryError && (
                  <p role="alert" className="profile-note">{datasetHistoryError}</p>
                )}
                <label className="history-search">
                  <Search size={16} aria-hidden="true" />
                  <span className="sr-only">Search dataset history by name</span>
                  <input
                    type="search"
                    value={datasetHistoryQuery}
                    onChange={(event) => setDatasetHistoryQuery(event.target.value)}
                    placeholder="Search datasets by name…"
                    aria-label="Search dataset history by name"
                  />
                </label>
                {datasetHistory.length === 0 && !datasetHistoryLoading && (
                  <p className="profile-note">
                    No datasets have been analyzed yet.
                  </p>
                )}
                {datasetHistory.length > 0 && filteredDatasetHistory.length === 0 && (
                  <p className="profile-note">No datasets match that search.</p>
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
                  {filteredDatasetHistory.map((dataset) => (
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
                          {new Date(dataset.created_at || dataset.updated_at).toLocaleString()}
                          {isPaid ? ' · Saved to account' : ' · Current session'}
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
                  background: 'rgba(36,42,39,0.65)',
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

                  {usageReady && !usageLoadError && (
                    <p style={{ color: 'var(--text-secondary)', marginTop: '8px' }}>
                      Current plan: <strong>{plan.toUpperCase()}</strong>
                      {' · '}{displayedCount}/{usageLimit} analyses used this month
                      {renewsAt && (
                        <> · {cancelAtPeriodEnd ? 'Access ends' : 'Renews'}{' '}
                          {new Date(renewsAt).toLocaleDateString()}</>
                      )}
                    </p>
                  )}

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                      gap: '14px',
                      marginTop: '20px',
                    }}
                  >
                    {[
                      {
                        id: 'free',
                        title: 'Free',
                        price: '₹0',
                        details: ['5 analyses/month', 'Core data profiling'],
                      },
                      {
                        id: 'pro',
                        title: 'Pro',
                        price: '₹399/month',
                        details: [
                          '100 analyses/month',
                          'Dataset insights and forecasting',
                          'Dataset history and saved reports',
                          'JSON, CSV, PDF exports',
                        ],
                      },
                      {
                        id: 'business',
                        title: 'Business',
                        price: '₹999/month',
                        details: [
                          '500 analyses/month',
                          'All Pro features',
                          'Business analytics',
                        ],
                      },
                    ].map((item) => (
                      <div
                        key={item.id}
                        style={{
                          padding: '18px',
                          borderRadius: '12px',
                          border: `1px solid ${plan === item.id ? 'var(--primary)' : 'var(--border-glow)'}`,
                          background: plan === item.id ? 'var(--accent-soft)' : 'transparent',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '10px',
                        }}
                      >
                        <div>
                          <h3>{item.title}</h3>
                          <h2>{item.price}</h2>
                        </div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
                          {item.details.map((detail) => (
                            <p key={detail} style={{ margin: '5px 0' }}>{detail}</p>
                          ))}
                        </div>
                        {item.id !== 'free' && (
                          <button
                            type="button"
                            className="btn-primary"
                            disabled={billingBusy}
                            onClick={() => handleSubscribe(item.id)}
                          >
                            {billingBusy ? 'Please wait…' : plan === item.id ? `Renew ${item.title}` : `Choose ${item.title}`}
                          </button>
                        )}
                        {plan === item.id && (
                          <span style={{ color: 'var(--primary)', fontSize: '0.82rem' }}>
                            <CheckCircle2 size={15} /> Current plan
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <p style={{ marginTop: '16px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Pay using the displayed PhonePe QR/UPI details. Every payment is checked manually; subscriptions do not renew automatically.
                  </p>

                  {selectedCheckoutPlan && (
                    <section
                      style={{
                        marginTop: '20px',
                        padding: '18px',
                        border: '1px solid var(--border-glow)',
                        borderRadius: '12px',
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '20px',
                        alignItems: 'start',
                      }}
                    >
                      <div>
                        <img
                          src={paymentDetails?.qr_image_url || phonePeQr}
                          alt="PhonePe UPI payment QR code"
                          style={{
                            display: 'block',
                            width: '100%',
                            maxWidth: '220px',
                            borderRadius: '8px',
                            background: 'var(--color-card)',
                          }}
                        />
                      </div>
                      <div>
                        <h3 style={{ marginTop: 0 }}>Manual UPI payment</h3>
                        <p>
                          Plan: <strong>{selectedCheckoutPlan === 'pro' ? 'Pro' : 'Business'}</strong>
                          {' · '}Amount:{' '}
                          <strong>
                            ₹{(
                              Number(paymentDetails?.plans?.[selectedCheckoutPlan]?.amount) ||
                              (selectedCheckoutPlan === 'pro' ? 39900 : 99900)
                            ) / 100}
                          </strong>
                        </p>
                        {paymentDetails?.configured ? (
                          <p>
                            Pay to <strong>{paymentDetails.payee_name}</strong>
                            {' · '}UPI ID <strong>{paymentDetails.upi_id}</strong>
                          </p>
                        ) : (
                          <p role="alert" style={{ color: 'var(--color-error)' }}>
                            UPI checkout has not been configured by the administrator. You can’t submit a payment request yet.
                          </p>
                        )}
                        <form onSubmit={handlePaymentSubmission}>
                          <label htmlFor="upi-utr">UPI transaction ID / UTR</label>
                          <input
                            id="upi-utr"
                            value={paymentUtr}
                            onChange={(event) => setPaymentUtr(event.target.value)}
                            minLength={6}
                            maxLength={64}
                            required
                            autoComplete="off"
                            style={{ display: 'block', width: '100%', margin: '6px 0 12px' }}
                          />
                          <label htmlFor="upi-screenshot">Payment screenshot (optional, PNG/JPEG/WebP, up to 5 MiB)</label>
                          <input
                            id="upi-screenshot"
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(event) => setPaymentScreenshot(event.target.files?.[0] || null)}
                            style={{ display: 'block', width: '100%', margin: '6px 0 12px' }}
                          />
                          <button
                            type="submit"
                            className="btn-primary"
                            disabled={billingBusy || !paymentDetails?.configured}
                          >
                            {billingBusy ? 'Submitting…' : 'Submit for verification'}
                          </button>
                          <button
                            type="button"
                            className="sidebar-link"
                            onClick={() => setSelectedCheckoutPlan('')}
                            style={{ marginLeft: '10px' }}
                          >
                            Close
                          </button>
                        </form>
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          Your plan stays unchanged while verification is pending. An authorized administrator must confirm the bank transaction; a screenshot or UTR alone never activates access.
                        </p>
                      </div>
                    </section>
                  )}

                  {isPaid && !cancelAtPeriodEnd && (
                    <button
                      type="button"
                      className="sidebar-link"
                      disabled={billingBusy}
                      onClick={handleCancelSubscription}
                    >
                      Cancel at period end
                    </button>
                  )}
                  {cancelAtPeriodEnd && (
                    <p style={{ color: 'var(--text-secondary)' }}>
                      Cancellation is scheduled. Your paid access remains available until the current period ends.
                    </p>
                  )}
                  {billingMessage && <p role="status" style={{ color: 'var(--color-emerald)' }}>{billingMessage}</p>}
                  {billingError && <p role="alert" style={{ color: 'var(--color-error)' }}>{billingError}</p>}
                  {billingHistoryError && (
                    <p role="alert" style={{ color: 'var(--text-secondary)' }}>
                      Billing history unavailable: {billingHistoryError}
                    </p>
                  )}

                  <section style={{ marginTop: '24px' }}>
                    <h3>Billing history</h3>
                    <p style={{ margin: '6px 0 12px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Payment references and downloadable invoice receipts are shown here. GST tax details require issuer configuration.
                    </p>
                    {paymentRequests.length === 0 && !billingHistoryError && (
                      <p style={{ color: 'var(--text-secondary)' }}>No payments recorded.</p>
                    )}
                    {paymentRequests.map((payment) => (
                      <div
                        key={payment.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '12px',
                          padding: '10px 0',
                          borderTop: '1px solid var(--border-glow)',
                          flexWrap: 'wrap',
                          fontSize: '0.84rem',
                        }}
                      >
                        <span>{payment.plan?.toUpperCase()} · UTR {payment.utr}</span>
                        <span>₹{(Number(payment.amount) / 100).toLocaleString('en-IN')} · {payment.status === 'pending' ? 'Pending verification' : payment.status}</span>
                        <span>{new Date(payment.submitted_at).toLocaleDateString()}</span>
                        {payment.review_note && <span>Note: {payment.review_note}</span>}
                        {payment.status === 'approved' && billingInvoices.find(
                          (invoice) => invoice.payment_request_id === payment.id
                        ) && (
                          <button
                            type="button"
                            className="sidebar-link"
                            onClick={() => handleInvoiceDownload(
                              billingInvoices.find((invoice) => invoice.payment_request_id === payment.id).invoice_number
                            )}
                          >
                            Download invoice
                          </button>
                        )}
                      </div>
                    ))}
                    {billingInvoiceError && (
                      <p role="alert" style={{ color: 'var(--text-secondary)' }}>
                        Invoice unavailable: {billingInvoiceError}
                      </p>
                    )}
                  </section>

                  {isAdmin && (
                    <section style={{ marginTop: '28px' }}>
                      <h3>Admin · UPI verification queue</h3>
                      {adminPaymentRequests.length === 0 && (
                        <p style={{ color: 'var(--text-secondary)' }}>No payment requests are waiting.</p>
                      )}
                      {adminPaymentRequests.map((request) => (
                        <article
                          key={request.id}
                          style={{
                            display: 'grid',
                            gap: '8px',
                            padding: '14px 0',
                            borderTop: '1px solid var(--border-glow)',
                          }}
                        >
                          <strong>
                            {request.plan?.toUpperCase()} · ₹{(Number(request.amount) / 100).toLocaleString('en-IN')} · {request.status}
                          </strong>
                          <span>User: {request.user_id} · UTR: {request.utr}</span>
                          <span>Submitted: {new Date(request.submitted_at).toLocaleString()}</span>
                          {request.reviewed_at && (
                            <span>
                              Reviewed: {new Date(request.reviewed_at).toLocaleString()}
                              {request.reviewed_by ? ` · Admin ${request.reviewed_by}` : ''}
                              {request.review_note ? ` · ${request.review_note}` : ''}
                            </span>
                          )}
                          {request.evidence_path && (
                            <button
                              type="button"
                              className="sidebar-link"
                              onClick={() => handleViewPaymentEvidence(request.id)}
                              style={{ justifySelf: 'start' }}
                            >
                              View submitted screenshot
                            </button>
                          )}
                          {request.status === 'pending' && (
                            <>
                              <label htmlFor={`review-note-${request.id}`}>Admin review note (optional)</label>
                              <input
                                id={`review-note-${request.id}`}
                                value={adminReviewNotes[request.id] || ''}
                                maxLength={1000}
                                onChange={(event) => setAdminReviewNotes((current) => ({
                                  ...current,
                                  [request.id]: event.target.value,
                                }))}
                              />
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <button
                                  type="button"
                                  className="btn-primary"
                                  disabled={billingBusy}
                                  onClick={() => handlePaymentDecision(request.id, 'approved')}
                                >
                                  Approve verified payment
                                </button>
                                <button
                                  type="button"
                                  className="sidebar-link"
                                  disabled={billingBusy}
                                  onClick={() => handlePaymentDecision(request.id, 'rejected')}
                                >
                                  Reject
                                </button>
                              </div>
                              <small style={{ color: 'var(--text-secondary)' }}>
                                Approve only after matching the UTR and exact amount against the bank/UPI account. Do not approve from a screenshot alone.
                              </small>
                            </>
                          )}
                        </article>
                      ))}
                    </section>
                  )}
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
