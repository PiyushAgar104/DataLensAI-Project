
import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, FileText, BarChart3, MapPin, TrendingUp, Layers,
  Database, UserCheck, Download, Search, RefreshCw, Filter,
  CalendarDays, ChevronRight, Activity, Table2,
  AlertCircle as CircleAlert, CheckCircle2, X, Brain, ArrowUpRight
} from 'lucide-react';
import AiNarrator from './AiNarrator';
import DataChat from '../components/DataChat';
import {
  deleteSavedReport,
  exportDataset,
  forecastDataset,
  getSavedReports,
  profileDataset,
  runAutoML,
  saveSavedReport,
} from '../services/api';

export const getDynamicCategories = () => [];
export const getDynamicQa = () => [];

const C = {
  blue: '#315EBD',
  cyan: '#315EBD',
  purple: '#7665D8',
  green: '#218565',
  orange: '#A96812',
  red: '#B9384E',
  muted: '#718096',
};

const runBusinessModel = async () => {
  setAutoMLLoading(true);
  setAutoMLError('');
  setAutoMLResult(null);
  try {
    const result = await runAutoML(profile.dataset_id, {
      task: automlTask,
      target_column: automlTask === 'clustering' ? null : automlTarget,
    });
    setAutoMLResult(result);
  } catch (error) {
    setAutoMLError(error?.message || 'Business model training failed.');
  } finally {
    setAutoMLLoading(false);
  }
};

const styles = {
  page: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
    color: 'var(--text-primary)',
  },
  card: {
    background: 'var(--card-bg, var(--bg-card, rgba(255,255,255,0.035)))',
    border: '1px solid var(--border-glow, rgba(148,163,184,0.15))',
    borderRadius: 16,
    padding: 18,
    minWidth: 0,
  },
  label: {
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--text-secondary)',
    letterSpacing: '.04em',
  },
  muted: {
    color: 'var(--text-muted)',
    fontSize: 12,
  },
  button: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 9,
    padding: '9px 13px',
    cursor: 'pointer',
    fontWeight: 700,
    fontSize: 12,
    border: '1px solid var(--border-glow, rgba(148,163,184,.2))',
  },
  input: {
    width: '100%',
    minWidth: 0,
    padding: '10px 11px',
    borderRadius: 9,
    border: '1px solid var(--border-glow, rgba(148,163,184,.2))',
    background: 'var(--bg-dark, rgba(0,0,0,.15))',
    color: 'var(--text-primary)',
    fontSize: 12,
    outline: 'none',
  },
};

const formatNumber = (value) => {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : String(value);
};

const safeArray = (value) => Array.isArray(value) ? value : [];

const downloadFile = ({ blob, filename }) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

function SectionTitle({ title, subtitle, icon: Icon }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 16 }}>
      {Icon && (
        <div style={{
          width: 38, height: 38, borderRadius: 11,
          background: 'rgba(49,94,189,.1)',
          color: C.blue, display: 'grid', placeItems: 'center'
        }}>
          <Icon size={19} />
        </div>
      )}
      <div>
        <div style={{ fontWeight: 800, fontSize: 15 }}>{title}</div>
        {subtitle && <div style={styles.muted}>{subtitle}</div>}
      </div>
    </div>
  );
}

function EmptyState({ title, description }) {
  return (
    <div style={{
      minHeight: 135, display: 'flex', flexDirection: 'column',
      justifyContent: 'center', alignItems: 'center',
      textAlign: 'center', gap: 8, color: 'var(--text-secondary)'
    }}>
      <Database size={24} opacity={0.5} />
      <strong style={{ fontSize: 13 }}>{title}</strong>
      <span style={{ fontSize: 12, maxWidth: 340 }}>{description}</span>
    </div>
  );
}

function BarList({ items, color = C.blue, valueKey = 'total' }) {
  if (!items.length) {
    return <EmptyState title="No grouped data available" description="This visualization needs a categorical field and numeric measure." />;
  }

  const max = Math.max(...items.map((item) => Math.abs(Number(item[valueKey]) || 0)), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
      {items.map((item, index) => {
        const value = Number(item[valueKey]) || 0;
        return (
          <div key={`${item.label}-${index}`}>
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              gap: 10, marginBottom: 6, fontSize: 12
            }}>
              <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {item.label || 'Unknown'}
              </span>
              <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatNumber(value)}
              </strong>
            </div>
            <div style={{
              height: 8, background: 'var(--accent-soft, rgba(148,163,184,.12))',
              borderRadius: 20, overflow: 'hidden'
            }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(Math.abs(value) / max * 100, 100)}%` }}
                transition={{ duration: .55 }}
                style={{ height: '100%', background: color, borderRadius: 20 }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function KpiCard({ item, index }) {
  const colors = [C.blue, C.cyan, C.purple, C.green, C.orange];
  const color = item.color || colors[index % colors.length];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * .04 }}
      style={{
        ...styles.card,
        padding: 16,
        minHeight: 115,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div style={{
        position: 'absolute', right: -15, top: -20,
        width: 75, height: 75, borderRadius: '50%',
        background: color, opacity: .07, filter: 'blur(4px)'
      }} />
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', gap: 8
      }}>
        <span style={styles.label}>{item.label}</span>
        <span style={{ color, background: `${color}18`, padding: 7, borderRadius: 9 }}>
          <Activity size={15} />
        </span>
      </div>
      <div style={{
        fontSize: 22, fontWeight: 850, marginTop: 12,
        letterSpacing: '-.04em', overflowWrap: 'anywhere'
      }}>
        {item.value}
      </div>
      <div style={{
        ...styles.muted, marginTop: 5,
        overflow: 'hidden', textOverflow: 'ellipsis'
      }}>
        {item.detail || 'Calculated from uploaded data'}
      </div>
    </motion.div>
  );
}

export default function PowerBiDashboard({
  dataProfile,
  plan = 'free',
  datasetAvailable = true,
  onReset,
  onProfileChange
}) {
  const profile = dataProfile || {};
  const columns = safeArray(profile.columns);
  const cats = safeArray(profile.categoriesDistribution);
  const groupedInsights = safeArray(profile.groupedInsights);
  const timeSeries = safeArray(profile.time_series);
  const insights = safeArray(profile.insights);
  const numericColumns = columns.filter((column) =>
    column.type === 'numeric' &&
    !/(?:^|[^a-z0-9])(?:id|key|identifier|index|row number)(?:$|[^a-z0-9])/i.test(column.name)
  );
  const dateColumns = columns.filter((column) => column.type === 'datetime');

  const primaryColumn = profile.primaryNumericColumn;
  const categoryColumn = profile.primaryCategoryColumn;
  const revenueColumn = profile.businessMetrics?.revenue_column;
  const profitColumn = profile.businessMetrics?.profit_column;

  const [activePage, setActivePage] = useState(1);
  const [shareChartType, setShareChartType] = useState('donut');
  const [insightFilter, setInsightFilter] = useState('All');
  const [insightSearch, setInsightSearch] = useState('');
  const [filterChoices] = useState(() => profile.filter_options || {});
  const [draftFilters, setDraftFilters] = useState({});
  const [activeFilters, setActiveFilters] = useState({});
  const [filterLoading, setFilterLoading] = useState(false);
  const [filterError, setFilterError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [reportSearch, setReportSearch] = useState('');
  const [exportError, setExportError] = useState('');
  const [savedReports, setSavedReports] = useState([]);
  const [savedReportsError, setSavedReportsError] = useState('');
  const [savedReportsLoading, setSavedReportsLoading] = useState(false);
  const [savedReportBusy, setSavedReportBusy] = useState(false);
  const [showSavedReports, setShowSavedReports] = useState(false);
  const [showSaveReport, setShowSaveReport] = useState(false);
  const [savedReportTitle, setSavedReportTitle] = useState('');
  const [selectedSavedReport, setSelectedSavedReport] = useState(null);
  const hasPremiumFeatures = ['pro', 'business'].includes(plan);

  const [forecastDateColumn, setForecastDateColumn] = useState(
    dateColumns[0]?.name || ''
  );
  const [forecastTargetColumn, setForecastTargetColumn] = useState(
    primaryColumn || numericColumns[0]?.name || ''
  );
  const [forecastPeriods, setForecastPeriods] = useState(3);
  const [forecastResult, setForecastResult] = useState(null);
  const [forecastError, setForecastError] = useState('');
  const [forecastLoading, setForecastLoading] = useState(false);
  const [automlTask, setAutoMLTask] = useState('regression');
  const [automlTarget, setAutoMLTarget] = useState(
    numericColumns[0]?.name || columns[0]?.name || ''
  );
  const [automlResult, setAutoMLResult] = useState(null);
  const [automlError, setAutoMLError] = useState('');
  const [automlLoading, setAutoMLLoading] = useState(false);

  useEffect(() => {
    if (!hasPremiumFeatures) {
      setSavedReports([]);
      return undefined;
    }

    let active = true;
    setSavedReportsLoading(true);
    getSavedReports()
      .then((reports) => {
        if (active) {
          setSavedReports(Array.isArray(reports) ? reports : []);
          setSavedReportsError('');
        }
      })
      .catch((error) => {
        if (active) setSavedReportsError(error.message);
      })
      .finally(() => {
        if (active) setSavedReportsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [hasPremiumFeatures]);

  useEffect(() => {
    if (!['pro', 'business'].includes(plan) && [5, 6].includes(activePage)) {
      setActivePage(1);
    }
  }, [activePage, plan]);

  const dateFilterColumn =
    dateColumns.find((column) => /date|time/i.test(column.name))?.name ||
    dateColumns[0]?.name;

  const filterColumns = [
    {
      label: 'Region',
      column: columns.find((column) =>
        /region|country|state|city|territory|area/i.test(column.name)
      )?.name
    },
    {
      label: 'Category',
      column: columns.find((column) =>
        /categor|department/i.test(column.name)
      )?.name
    },
    {
      label: 'Product',
      column: columns.find((column) =>
        /product|item|sku/i.test(column.name)
      )?.name
    }
  ].filter((item, index, list) =>
    item.column && list.findIndex((other) => other.column === item.column) === index
  );

  const primaryGroups = useMemo(() => groupedInsights
    .filter((item) =>
      item.numericColumn === primaryColumn &&
      item.column === categoryColumn
    )
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0)),
    [groupedInsights, primaryColumn, categoryColumn]
  );

  const regionColumn = columns.find((column) =>
    /region|country|state|city|territory/i.test(column.name)
  )?.name;

  const regionalGroups = groupedInsights
    .filter((item) =>
      item.numericColumn === primaryColumn &&
      /region|country|state|city|territory|area/i.test(item.column)
    )
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));

  const regionalRevenueGroups = groupedInsights
    .filter((item) =>
      item.column === regionColumn && item.numericColumn === revenueColumn
    )
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));

  const regionalProfitGroups = groupedInsights
    .filter((item) =>
      item.column === regionColumn && item.numericColumn === profitColumn
    )
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));

  const visualizations = profile.visualizations || {};
  const histogramColumn =
    primaryColumn || Object.keys(visualizations.histograms || {})[0];
  const histogramBins =
    visualizations.histograms?.[histogramColumn] || [];
  const scatter = visualizations.scatter || {};
  const stacked = visualizations.stacked || {};
  const stackedItems = safeArray(stacked.items);
  const stackedRegions = [...new Set(stackedItems.map((item) => item.region))].slice(0, 6);
  const stackedCategories = [...new Set(stackedItems.map((item) => item.category))].slice(0, 5);

  const pieData = useMemo(() => {
    const top = cats.slice(0, 4);
    const remaining = Math.max(
      0,
      100 - top.reduce((sum, item) => sum + (Number(item.pct) || 0), 0)
    );
    return remaining > .01
      ? [...top, {
          label: 'Other / Missing',
          value: `${remaining.toFixed(1)}%`,
          pct: remaining,
          color: '#64748b'
        }]
      : top;
  }, [cats]);

  const kpis = useMemo(() => {
    const real = profile.kpiData || {};
    const metrics = [];
    const add = (id, label, value, color, detail) => {
      if (value !== undefined && value !== null && value !== '') {
        metrics.push({ id, label, value, color, detail });
      }
    };

    add('rows', 'Total Records', formatNumber(profile.rows), C.cyan, 'Uploaded rows');
    add('columns', 'Data Fields', formatNumber(profile.columns_count), C.purple, 'Detected columns');

    const mainLabel = revenueColumn
      ? 'Total Revenue'
      : primaryColumn ? `Total ${primaryColumn}` : '';

    if (mainLabel) {
      add('primary', mainLabel, formatNumber(real.primaryTotal), C.blue, primaryColumn);
    }

    add('profit', 'Total Profit', formatNumber(real.totalProfit), C.green,
      profile.businessMetrics?.profit_column);
    add('orders', 'Total Orders', formatNumber(real.totalOrders), C.orange,
      profile.businessMetrics?.order_column);
    add('units', 'Units Sold', formatNumber(real.unitsSold), C.cyan,
      profile.businessMetrics?.quantity_column);
    add('aov', 'Average Order Value', formatNumber(real.avgOrderValue), C.purple,
      'Revenue / distinct orders');
    add('margin', 'Profit Margin',
      real.profitMargin == null ? undefined : `${real.profitMargin}%`,
      C.green, 'Profit divided by revenue');
    add('customers', 'Unique Customers', formatNumber(real.totalCustomers),
      C.cyan, profile.businessMetrics?.customer_column);
    add('change', 'Monthly Change',
      real.periodChange == null ? undefined : `${real.periodChange}%`,
      C.orange, 'Latest observed period comparison');

    return metrics;
  }, [profile, revenueColumn, primaryColumn]);

  const insightCategories = [
    'All',
    ...new Set(insights.map((item) => item.category).filter(Boolean))
  ];

  const visibleInsights = insights.filter((item) =>
    (insightFilter === 'All' || item.category === insightFilter) &&
    `${item.title || ''} ${item.explanation || ''} ${item.action || ''}`
      .toLowerCase().includes(insightSearch.toLowerCase())
  );

  const pages = [
    { id: 1, name: 'Executive Overview', icon: Layers, subtitle: 'Business performance at a glance' },
    { id: 2, name: 'Sales Analytics', icon: BarChart3, subtitle: 'Category and measure analysis' },
    { id: 3, name: 'Customer Analytics', icon: UserCheck, subtitle: 'Customer coverage and activity' },
    { id: 4, name: 'Regional Analytics', icon: MapPin, subtitle: 'Geographic performance analysis' },
    { id: 5, name: 'Forecasting', icon: TrendingUp, subtitle: 'Dataset-driven projections' },
    { id: 6, name: 'Insights & Q&A', icon: Sparkles, subtitle: 'Calculated findings and dataset-grounded questions' }
  ];

  const updateDraftFilter = (column, value) => {
    setDraftFilters((current) => ({ ...current, [column]: value }));
  };

  const applyFilters = async (sourceFilters = draftFilters) => {
    const filters = Object.fromEntries(
      Object.entries(sourceFilters).filter(([, value]) =>
        value && (typeof value !== 'object' || value.start || value.end)
      )
    );

    if (!profile.dataset_id) {
      setFilterError('Dataset ID is unavailable.');
      return;
    }

    setFilterLoading(true);
    setFilterError('');

    try {
      const result = await profileDataset(
        profile.dataset_id,
        filters,
        profile.selected_worksheet
      );
      setActiveFilters(filters);
      setForecastResult(null);
      onProfileChange?.(result);
    } catch (error) {
      setFilterError(error?.message || 'Unable to apply filters.');
    } finally {
      setFilterLoading(false);
    }
  };

  const runForecast = async () => {
    if (!forecastDateColumn || !forecastTargetColumn) {
      setForecastError('Select a date field and numeric measure.');
      return;
    }

    setForecastLoading(true);
    setForecastError('');

    try {
      const result = await forecastDataset(
        profile.dataset_id,
        {
          date_column: forecastDateColumn,
          target_column: forecastTargetColumn,
          periods: forecastPeriods
        },
        activeFilters,
        profile.selected_worksheet
      );
      setForecastResult(result);
    } catch (error) {
      setForecastResult(null);
      setForecastError(error?.message || 'Forecast calculation failed.');
    } finally {
      setForecastLoading(false);
    }
  };

  const forecastHistory = safeArray(forecastResult?.historical);
  const forecastValues = safeArray(forecastResult?.forecast);

  const buildReport = () => ({
      dataset: profile.name,
      dataset_id: profile.dataset_id,
      generated_at: new Date().toISOString(),
      rows: profile.rows,
      columns: profile.columns_count,
      missing_cells: profile.missing_cells,
      duplicate_rows: profile.duplicate_rows,
      kpis,
      insights,
      categories: cats,
      grouped_insights: groupedInsights,
      filters: activeFilters,
      forecast: forecastResult,
    });

  const downloadExport = async (kind, format, payload) => {
    setExportError('');
    try {
      const result = await exportDataset(profile.dataset_id, kind, format, payload);
      downloadFile(result);
    } catch (error) {
      setExportError(error.message || 'Export failed.');
    }
  };

  const exportReport = () => downloadExport('report', 'json', buildReport());
  const exportReportPdf = () => downloadExport('report', 'pdf', buildReport());
  const exportInsights = () =>
    downloadExport('insights', 'json', visibleInsights);
  const exportInsightsCsv = () =>
    downloadExport('insights', 'csv', visibleInsights);
  const exportForecastCsv = () =>
    downloadExport('forecast', 'csv', forecastValues);

  const handleSaveReport = async () => {
    const title = savedReportTitle.trim();
    if (!title || !profile.dataset_id) return;
    setSavedReportBusy(true);
    setSavedReportsError('');
    try {
      await saveSavedReport({
        dataset_id: profile.dataset_id,
        title,
        report_data: buildReport(),
      });
      const reports = await getSavedReports();
      setSavedReports(Array.isArray(reports) ? reports : []);
      setShowSaveReport(false);
      setSavedReportTitle('');
    } catch (error) {
      setSavedReportsError(error.message || 'Unable to save report.');
    } finally {
      setSavedReportBusy(false);
    }
  };

  const handleDeleteSavedReport = async (reportId) => {
    setSavedReportBusy(true);
    setSavedReportsError('');
    try {
      await deleteSavedReport(reportId);
      setSavedReports((reports) => reports.filter((report) => report.id !== reportId));
      if (selectedSavedReport?.id === reportId) setSelectedSavedReport(null);
    } catch (error) {
      setSavedReportsError(error.message || 'Unable to delete report.');
    } finally {
      setSavedReportBusy(false);
    }
  };

  const activePageInfo = pages.find((page) => page.id === activePage);

  const filteredPages = pages
    .filter((page) => datasetAvailable || ![5, 6].includes(page.id))
    .filter((page) => plan === 'business' || plan === 'pro' || ![5, 6].includes(page.id))
    .filter((page) =>
    page.name.toLowerCase().includes(reportSearch.toLowerCase())
    );

  const chartValues = [
    ...forecastHistory.map((item) => Number(item.value)),
    ...forecastValues.map((item) => Number(item.value))
  ].filter(Number.isFinite);

  const chartMin = chartValues.length ? Math.min(...chartValues) : 0;
  const chartMax = chartValues.length ? Math.max(...chartValues) : 1;
  const chartRange = chartMax - chartMin || 1;

  const forecastPoint = (value, index) => {
    const x = 10 + index / Math.max(chartValues.length - 1, 1) * 180;
    const y = 55 - ((Number(value) - chartMin) / chartRange) * 48;
    return `${x},${y}`;
  };

  const historyPoints = forecastHistory
    .map((item, index) => forecastPoint(item.value, index)).join(' ');

  const forecastPoints = forecastValues.length
    ? [forecastHistory[forecastHistory.length - 1], ...forecastValues]
      .filter(Boolean)
      .map((item, index) =>
        forecastPoint(item.value, Math.max(forecastHistory.length - 1, 0) + index)
      ).join(' ')
    : '';

  return (
    <div style={styles.page} className="datalens-report">

      <style>{`
        .datalens-report * { box-sizing: border-box; }
        .datalens-report button { font-family: inherit; }
        .dl-grid-kpi {
          display:grid;
          grid-template-columns:repeat(auto-fit,minmax(165px,1fr));
          gap:12px;
        }
        .dl-grid-two {
          display:grid;
          grid-template-columns:repeat(2,minmax(0,1fr));
          gap:16px;
        }
        .dl-grid-three {
          display:grid;
          grid-template-columns:repeat(3,minmax(0,1fr));
          gap:16px;
        }
        .dl-sidebar {
          display:grid;
          grid-template-columns:220px minmax(0,1fr);
          gap:16px;
          align-items:start;
        }
        .dl-nav-item {
          width:100%;
          display:flex;
          align-items:center;
          gap:10px;
          text-align:left;
          padding:11px 12px;
          border:0;
          border-radius:10px;
          cursor:pointer;
          background:transparent;
          color:var(--text-secondary);
          transition:all .2s ease;
        }
        .dl-nav-item:hover {
          background:var(--accent-soft,rgba(99,102,241,.1));
          color:var(--text-primary);
        }
        .dl-nav-item.active {
          color:#fff;
          background:var(--primary);
          box-shadow:0 3px 10px rgba(49,94,189,.16);
        }
        .dl-table {
          width:100%;
          border-collapse:collapse;
          font-size:12px;
          min-width:480px;
        }
        .dl-table th,.dl-table td {
          padding:10px;
          text-align:left;
          border-bottom:1px solid var(--border-glow,rgba(148,163,184,.15));
        }
        .dl-table th { color:var(--text-secondary); }
        .dl-table-wrap { width:100%; overflow:auto; }
        .dl-pill {
          display:inline-flex;
          align-items:center;
          padding:5px 9px;
          border-radius:7px;
          background:var(--accent-soft,rgba(99,102,241,.1));
          font-size:11px;
          color:var(--text-secondary);
        }
        .dl-control {
          display:flex;
          flex-direction:column;
          gap:6px;
          min-width:130px;
          flex:1;
          font-size:11px;
          color:var(--text-secondary);
        }
        @media(max-width:850px) {
          .dl-sidebar { grid-template-columns:1fr; }
          .dl-nav-list {
            display:flex!important;
            overflow-x:auto;
            padding-bottom:5px;
          }
          .dl-nav-item { width:auto; min-width:max-content; }
          .dl-grid-three { grid-template-columns:repeat(2,minmax(0,1fr)); }
        }
        @media(max-width:600px) {
          .dl-grid-two,.dl-grid-three { grid-template-columns:1fr; }
          .dl-grid-kpi { grid-template-columns:repeat(2,minmax(0,1fr)); }
          .dl-grid-kpi > div { padding:12px!important; }
        }
        @media print {
          body { background:white!important; color:black!important; }
          .dl-no-print { display:none!important; }
          .datalens-report { color:black!important; }
          .datalens-report [style*="background"] {
            print-color-adjust:exact;
            -webkit-print-color-adjust:exact;
          }
          .datalens-report .glass-card {
            break-inside:avoid;
          }
        }
      `}</style>

      {/* Header */}
      <div style={{
        ...styles.card,
        padding: '17px 20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 15
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 13,
            background: 'linear-gradient(135deg,rgba(99,102,241,.2),rgba(6,182,212,.12))',
            display: 'grid', placeItems: 'center', color: C.cyan
          }}>
            <Database size={22} />
          </div>
          <div>
            <div style={{
              fontSize: 10, fontWeight: 800, color: C.cyan,
              letterSpacing: '.12em'
            }}>
              DATALENSAI · ANALYTICS WORKSPACE
            </div>
            <div style={{
              fontSize: 17, fontWeight: 850,
              overflowWrap: 'anywhere'
            }}>
              {profile.name || 'Dataset Report'}
            </div>
            <div style={styles.muted}>
              {formatNumber(profile.rows)} records · {formatNumber(profile.columns_count)} fields
            </div>
          </div>
        </div>

        <div className="dl-no-print" style={{
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'
        }}>
          {hasPremiumFeatures ? (
            <>
              <button
                type="button"
                onClick={exportReport}
                style={{ ...styles.button, background: 'var(--accent-soft,rgba(99,102,241,.1))', color: 'var(--text-primary)' }}
              >
                <Download size={14} /> Export JSON
              </button>
              <button
                type="button"
                onClick={exportReportPdf}
                style={{ ...styles.button, background: 'var(--accent-soft,rgba(99,102,241,.1))', color: 'var(--text-primary)' }}
              >
                <FileText size={14} /> Export PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavedReportTitle(`${profile.name || 'Dataset'} report`);
                  setShowSaveReport(true);
                }}
                style={{ ...styles.button, background: 'var(--accent-soft,rgba(99,102,241,.1))', color: 'var(--text-primary)' }}
              >
                Save report
              </button>
              <button
                type="button"
                onClick={() => setShowSavedReports(true)}
                style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
              >
                Saved reports
              </button>
            </>
          ) : (
            <span style={styles.muted}>Exports and saved reports are available with Pro.</span>
          )}
          <button
            type="button"
            onClick={onReset}
            style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
          >
            <RefreshCw size={14} /> New Dataset
          </button>
        </div>
      </div>
      {exportError && <p role="alert" style={{ color: C.red }}>{exportError}</p>}

      {/* Dataset schema */}
      <div style={{
        ...styles.card,
        padding: '12px 15px',
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8
      }}>
        <span style={{ ...styles.label, marginRight: 5 }}>
          <Database size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
          DETECTED FIELDS
        </span>
        {columns.map((column, index) => (
          <span key={`${column.name}-${index}`} className="dl-pill">
            {column.name}
            <span style={{ color: C.cyan, marginLeft: 6, fontWeight: 800 }}>
              {column.type}
            </span>
          </span>
        ))}
        {!columns.length && <span style={styles.muted}>No column metadata available.</span>}
      </div>

      {plan === 'business' && datasetAvailable && (
        <section style={styles.card}>
          <SectionTitle
            title="Business model lab"
            subtitle="Business-only model training runs against this uploaded dataset."
            icon={Brain}
          />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
            <label className="dl-control">
              Task
              <select
                style={styles.input}
                value={automlTask}
                onChange={(event) => setAutoMLTask(event.target.value)}
              >
                <option value="regression">Regression</option>
                <option value="classification">Classification</option>
                <option value="clustering">Clustering</option>
              </select>
            </label>
            {automlTask !== 'clustering' && (
              <label className="dl-control">
                Target field
                <select
                  style={styles.input}
                  value={automlTarget}
                  onChange={(event) => setAutoMLTarget(event.target.value)}
                >
                  {columns.map((column) => (
                    <option key={column.name} value={column.name}>{column.name}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              disabled={automlLoading || (automlTask !== 'clustering' && !automlTarget)}
              onClick={runBusinessModel}
              style={{ ...styles.button, background: 'var(--accent)', color: '#fff' }}
            >
              {automlLoading ? 'Training…' : 'Train model'}
            </button>
          </div>
          {automlError && <p role="alert" style={{ color: C.red, marginTop: 12 }}>{automlError}</p>}
          {automlResult && (
            <pre style={{
              marginTop: 14,
              padding: 12,
              borderRadius: 9,
              background: 'var(--surface-warm, #f6f5f2)',
              overflowX: 'auto',
              fontSize: 12,
            }}>
              {JSON.stringify(automlResult, null, 2)}
            </pre>
          )}
        </section>
      )}

      {/* Filter panel */}
      {datasetAvailable && <div style={styles.card}>
        <div style={{
          display: 'flex', justifyContent: 'space-between',
          alignItems: 'center', gap: 10, flexWrap: 'wrap'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Filter size={17} color={C.cyan} />
            <strong style={{ fontSize: 13 }}>Dataset Filters</strong>
            <span className="dl-pill">
              {Object.keys(activeFilters).length} active
            </span>
          </div>
          <button
            className="dl-no-print"
            type="button"
            onClick={() => setShowFilters((value) => !value)}
            style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
          >
            {showFilters ? 'Hide filters' : 'Show filters'}
            <ChevronRight size={14} style={{
              transform: showFilters ? 'rotate(90deg)' : 'none',
              transition: '.2s'
            }} />
          </button>
        </div>

        {showFilters && (
          <div className="dl-no-print" style={{
            display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 16,
            alignItems: 'end'
          }}>
            {dateFilterColumn && (
              <>
                <label className="dl-control">
                  <span><CalendarDays size={12} style={{ verticalAlign: 'middle' }} /> Date from</span>
                  <input
                    type="date"
                    style={styles.input}
                    value={draftFilters[dateFilterColumn]?.start || ''}
                    onChange={(event) => updateDraftFilter(dateFilterColumn, {
                      ...draftFilters[dateFilterColumn],
                      start: event.target.value
                    })}
                  />
                </label>
                <label className="dl-control">
                  Date to
                  <input
                    type="date"
                    style={styles.input}
                    value={draftFilters[dateFilterColumn]?.end || ''}
                    onChange={(event) => updateDraftFilter(dateFilterColumn, {
                      ...draftFilters[dateFilterColumn],
                      end: event.target.value
                    })}
                  />
                </label>
              </>
            )}

            {filterColumns.map(({ label, column }) => (
              <label className="dl-control" key={column}>
                {label}
                <select
                  style={styles.input}
                  value={draftFilters[column] || ''}
                  onChange={(event) => updateDraftFilter(column, event.target.value)}
                >
                  <option value="">All</option>
                  {safeArray(filterChoices[column]).map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </label>
            ))}

            <button
              type="button"
              onClick={() => applyFilters()}
              disabled={filterLoading}
              style={{
                ...styles.button, background: C.blue, color: '#fff',
                border: 0, opacity: filterLoading ? .6 : 1
              }}
            >
              <CheckCircle2 size={14} />
              {filterLoading ? 'Applying...' : 'Apply Filters'}
            </button>

            <button
              type="button"
              onClick={() => {
                setDraftFilters({});
                applyFilters({});
              }}
              disabled={filterLoading}
              style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
            >
              <X size={14} /> Clear
            </button>
          </div>
        )}
        {filterError && (
          <p role="alert" style={{ color: C.red, fontSize: 12, marginTop: 10 }}>
            {filterError}
          </p>
        )}
      </div>}

      {/* Report navigation and content */}
      <div className="dl-sidebar">
        <aside style={{
          ...styles.card,
          padding: 12,
          position: 'sticky',
          top: 12
        }} className="dl-no-print">
          <div style={{
            padding: '6px 8px 12px',
            fontSize: 10, fontWeight: 800, color: 'var(--text-muted)',
            letterSpacing: '.12em'
          }}>
            REPORT NAVIGATION
          </div>

          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search size={14} style={{
              position: 'absolute', left: 10, top: 11,
              color: 'var(--text-muted)'
            }} />
            <input
              value={reportSearch}
              onChange={(event) => setReportSearch(event.target.value)}
              placeholder="Find a report..."
              style={{ ...styles.input, paddingLeft: 31 }}
            />
          </div>

          <div className="dl-nav-list" style={{
            display: 'flex', flexDirection: 'column', gap: 4
          }}>
            {filteredPages.map((page) => {
              const Icon = page.icon;
              return (
                <button
                  type="button"
                  key={page.id}
                  onClick={() => setActivePage(page.id)}
                  className={`dl-nav-item ${activePage === page.id ? 'active' : ''}`}
                >
                  <Icon size={16} />
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{page.name}</span>
                  {activePage === page.id && <ChevronRight size={14} style={{ marginLeft: 'auto' }} />}
                </button>
              );
            })}
          </div>

          <div style={{
            borderTop: '1px solid var(--border-glow,rgba(148,163,184,.15))',
            marginTop: 15, padding: '12px 7px 3px'
          }}>
            <div style={{ fontSize: 10, color: C.green, fontWeight: 800 }}>
              <CheckCircle2 size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              DATA PROFILE LOADED
            </div>
            <div style={{ ...styles.muted, marginTop: 5 }}>
              Dataset ID: {String(profile.dataset_id || 'Unavailable').slice(0, 15)}
            </div>
          </div>
        </aside>

        <main style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <div style={{
            display: 'flex', justifyContent: 'space-between',
            alignItems: 'center', flexWrap: 'wrap', gap: 10
          }}>
            <div>
              <div style={{
                fontSize: 10, fontWeight: 800,
                color: C.cyan, letterSpacing: '.12em'
              }}>
                REPORT / {String(activePage).padStart(2, '0')}
              </div>
              <div style={{ fontSize: 20, fontWeight: 850, marginTop: 3 }}>
                {activePageInfo?.name}
              </div>
              <div style={styles.muted}>{activePageInfo?.subtitle}</div>
            </div>
            <span className="dl-pill">
              <Activity size={12} style={{ marginRight: 5 }} />
              Dataset analysis
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: .2 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
            >

              {/* PAGE 1 */}
              {activePage === 1 && (
                <>
                  <div className="dl-grid-kpi">
                    {kpis.map((item, index) => (
                      <KpiCard key={item.id} item={item} index={index} />
                    ))}
                  </div>

                  <div style={styles.card}>
                    <SectionTitle
                      icon={Sparkles}
                      title="Executive Summary"
                      subtitle="Automated overview of your uploaded dataset"
                    />
                    <p style={{
                      color: 'var(--text-secondary)', fontSize: 13,
                      lineHeight: 1.8, margin: 0
                    }}>
                      Your dataset <strong>{profile.name || 'uploaded file'}</strong> contains{' '}
                      <strong>{formatNumber(profile.rows)} records</strong> and{' '}
                      <strong>{formatNumber(profile.columns_count)} fields</strong>.
                      The profiling process identified{' '}
                      <strong>{formatNumber(profile.missing_cells)} missing cells</strong> and{' '}
                      <strong>{formatNumber(profile.duplicate_rows)} duplicate rows</strong>.
                      {cats.length
                        ? ` The leading detected category is ${cats[0]?.label || 'Unknown'}.`
                        : ' No categorical distribution was identified.'}
                    </p>
                    <div style={{
                      display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 15
                    }}>
                      <span className="dl-pill">Rows: {formatNumber(profile.rows)}</span>
                      <span className="dl-pill">Columns: {formatNumber(profile.columns_count)}</span>
                      <span className="dl-pill">Missing: {formatNumber(profile.missing_cells)}</span>
                      <span className="dl-pill">Duplicates: {formatNumber(profile.duplicate_rows)}</span>
                    </div>
                  </div>

                  <div className="dl-grid-two">
                    <div style={styles.card}>
                      <SectionTitle
                        icon={TrendingUp}
                        title="Primary Data Trend"
                        subtitle="Time-series observations detected in your dataset"
                      />
                      {timeSeries.length > 1 ? (
                        <>
                          <svg viewBox="0 0 200 75" style={{ width: '100%', height: 170 }}>
                            {(() => {
                              const values = timeSeries.map((point) => Number(point.value)).filter(Number.isFinite);
                              const min = Math.min(...values);
                              const max = Math.max(...values);
                              const range = max - min || 1;
                              const points = timeSeries.map((point, index) => {
                                const x = 8 + index / Math.max(timeSeries.length - 1, 1) * 184;
                                const y = 62 - ((Number(point.value) - min) / range) * 53;
                                return `${x},${y}`;
                              }).join(' ');
                              return (
                                <>
                                  {[15, 35, 55].map((y) => (
                                    <line key={y} x1="5" y1={y} x2="195" y2={y} stroke="var(--border-glow)" strokeDasharray="3 3" />
                                  ))}
                                  <polyline points={points} fill="none" stroke={C.cyan} strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
                                </>
                              );
                            })()}
                          </svg>
                          <div style={styles.muted}>
                            {timeSeries.length} observed time-series points
                          </div>
                        </>
                      ) : (
                        <EmptyState title="Time series unavailable" description="A date field with sufficient observations is needed for trend analysis." />
                      )}
                    </div>
                    <div style={styles.card}>
                      <SectionTitle
                        icon={Brain}
                        title="Dataset Insights"
                        subtitle="Profile calculations and data-backed observations"
                      />
                      <AiNarrator dataProfile={profile} />
                    </div>
                  </div>

                  <div style={styles.card}>
                    <SectionTitle
                      icon={Table2}
                      title="Statistical Summary"
                      subtitle="Descriptive statistics for detected numeric fields"
                    />
                    <div className="dl-table-wrap">
                      <table className="dl-table">
                        <thead>
                          <tr>
                            {['Column', 'Mean', 'Median', 'Std. Dev.', 'Min', 'Max'].map((item) => (
                              <th key={item}>{item}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(profile.numeric_summaries || {}).map(([column, summary]) => (
                            <tr key={column}>
                              <td><strong>{column}</strong></td>
                              {['mean', '50%', 'std', 'min', 'max'].map((key) => (
                                <td key={key}>{formatNumber(summary?.[key])}</td>
                              ))}
                            </tr>
                          ))}
                          {!Object.keys(profile.numeric_summaries || {}).length && (
                            <tr><td colSpan="6">No numeric statistical summary available.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* PAGE 2 */}
              {activePage === 2 && (
                <>
                  {!profile.hasSales && (
                    <div style={{
                      ...styles.card, borderColor: `${C.orange}55`,
                      color: C.orange, fontSize: 12
                    }}>
                      <CircleAlert size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      No sales-specific business measures were detected. General category analysis may still be available.
                    </div>
                  )}

                  <div className="dl-grid-two">
                    <div style={styles.card}>
                      <SectionTitle icon={BarChart3} title="Category Distribution" subtitle="Top categories by record share" />
                      <BarList items={cats.slice(0, 8).map((item) => ({
                        ...item,
                        total: Number(item.pct ?? parseFloat(item.value)) || 0
                      }))} valueKey="total" color={C.blue} />
                    </div>
                    <div style={styles.card}>
                      <SectionTitle icon={TrendingUp} title="Top Grouped Measures" subtitle={primaryColumn || 'Primary numeric field'} />
                      <BarList items={primaryGroups.slice(0, 8)} color={C.cyan} />
                    </div>
                  </div>

                  <div style={styles.card}>
                    <SectionTitle icon={Layers} title="Top 10 Category Breakdown" subtitle="Relative distribution of the leading categories" />
                    {cats.length ? (
                      <div style={{
                        display: 'flex', alignItems: 'end', gap: 12,
                        height: 190, overflowX: 'auto', padding: '12px 5px'
                      }}>
                        {cats.slice(0, 10).map((item, index) => {
                          const pct = Number(item.pct) || 0;
                          const max = Math.max(...cats.map((category) => Number(category.pct) || 0), 1);
                          return (
                            <div key={`${item.label}-${index}`} title={`${item.label}: ${pct}%`} style={{
                              minWidth: 42, height: '100%', display: 'flex',
                              flexDirection: 'column', alignItems: 'center', gap: 6
                            }}>
                              <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>{pct.toFixed(1)}%</span>
                              <div style={{
                                flex: 1, width: '100%', display: 'flex',
                                alignItems: 'end', background: 'var(--accent-soft)',
                                borderRadius: 6, overflow: 'hidden'
                              }}>
                                <motion.div
                                  initial={{ height: 0 }}
                                  animate={{ height: `${pct / max * 100}%` }}
                                  style={{
                                    width: '100%',
                                    background: item.color || C.blue,
                                    borderRadius: 6
                                  }}
                                />
                              </div>
                              <span style={{
                                fontSize: 9, color: 'var(--text-muted)',
                                maxWidth: 55, overflow: 'hidden',
                                textOverflow: 'ellipsis', whiteSpace: 'nowrap'
                              }}>
                                {item.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <EmptyState title="No categories detected" description="Categorical data is needed to generate this chart." />
                    )}
                  </div>

                  <div style={styles.card}>
                    <SectionTitle icon={BarChart3} title="Category Share" subtitle="Pie / donut visualization" />
                    <div className="dl-no-print" style={{ display: 'flex', gap: 7, marginBottom: 12 }}>
                      {['donut', 'pie'].map((type) => (
                        <button
                          type="button"
                          key={type}
                          onClick={() => setShareChartType(type)}
                          style={{
                            ...styles.button,
                            background: shareChartType === type ? C.blue : 'transparent',
                            color: shareChartType === type ? '#fff' : 'var(--text-primary)',
                            border: 0
                          }}
                        >
                          {type === 'pie' ? 'Pie' : 'Donut'}
                        </button>
                      ))}
                    </div>
                    {pieData.length ? (
                      <div className="dl-grid-two" style={{ alignItems: 'center' }}>
                        <div style={{ width: 190, height: 190, margin: 'auto', position: 'relative' }}>
                          <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
                            {shareChartType === 'donut' && (
                              <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--border-glow)" strokeWidth="5" />
                            )}
                            {(() => {
                              let offset = 0;
                              return pieData.map((item, index) => {
                                const pct = Number(item.pct) || 0;
                                const element = (
                                  <circle
                                    key={index}
                                    cx="18" cy="18" r="15.9"
                                    fill="none"
                                    stroke={item.color || C.blue}
                                    strokeWidth={shareChartType === 'pie' ? 31.8 : 5}
                                    strokeDasharray={`${pct} ${100 - pct}`}
                                    strokeDashoffset={-offset}
                                  />
                                );
                                offset += pct;
                                return element;
                              });
                            })()}
                          </svg>
                          {shareChartType === 'donut' && (
                            <div style={{
                              position: 'absolute', inset: 0,
                              display: 'grid', placeItems: 'center',
                              fontSize: 12, fontWeight: 800
                            }}>SHARE</div>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {pieData.map((item, index) => (
                            <div key={index} style={{
                              display: 'flex', alignItems: 'center',
                              gap: 9, fontSize: 12
                            }}>
                              <span style={{
                                width: 10, height: 10, borderRadius: 3,
                                background: item.color || C.blue
                              }} />
                              <span style={{ flex: 1 }}>{item.label}</span>
                              <strong>{item.value}</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <EmptyState title="No distribution data" description="Category data is required." />
                    )}
                  </div>

                  {(histogramBins.length > 0 || scatter.points?.length > 0) && (
                    <div className="dl-grid-two">
                      {histogramBins.length > 0 && (
                        <div style={styles.card}>
                          <SectionTitle icon={BarChart3} title="Numeric Distribution" subtitle={histogramColumn} />
                          <div style={{ display: 'flex', alignItems: 'end', height: 130, gap: 5 }}>
                            {histogramBins.map((bin, index) => {
                              const max = Math.max(...histogramBins.map((item) => Number(item.count) || 0), 1);
                              return (
                                <div key={index} title={`${bin.label}: ${bin.count}`} style={{
                                  flex: 1, height: '100%', display: 'flex',
                                  alignItems: 'end', minWidth: 0
                                }}>
                                  <div style={{
                                    width: '100%',
                                    height: `${Number(bin.count) / max * 100}%`,
                                    background: C.cyan,
                                    borderRadius: '4px 4px 0 0'
                                  }} />
                                </div>
                              );
                            })}
                          </div>
                          <div style={styles.muted}>Histogram record frequency</div>
                        </div>
                      )}
                      {scatter.points?.length > 0 && (
                        <div style={styles.card}>
                          <SectionTitle icon={Activity} title="Scatter Analysis" subtitle={`${scatter.x_column} vs ${scatter.y_column}`} />
                          <svg viewBox="0 0 220 120" style={{ width: '100%', height: 140 }}>
                            {(() => {
                              const xs = scatter.points.map((point) => Number(point.x));
                              const ys = scatter.points.map((point) => Number(point.y));
                              const minX = Math.min(...xs), maxX = Math.max(...xs);
                              const minY = Math.min(...ys), maxY = Math.max(...ys);
                              return scatter.points.map((point, index) => (
                                <circle
                                  key={index}
                                  cx={10 + (Number(point.x) - minX) / (maxX - minX || 1) * 200}
                                  cy={105 - (Number(point.y) - minY) / (maxY - minY || 1) * 90}
                                  r="2.5" fill={C.purple} fillOpacity=".75"
                                >
                                  <title>{`${point.x}, ${point.y}`}</title>
                                </circle>
                              ));
                            })()}
                          </svg>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* PAGE 3 */}
              {activePage === 3 && (
                <>
                  {!profile.hasCustomers && (
                    <div style={{
                      ...styles.card, color: C.orange, fontSize: 12
                    }}>
                      <CircleAlert size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      No customer identifier was detected. Customer-specific analysis is limited.
                    </div>
                  )}

                  <div className="dl-grid-two">
                    <div style={styles.card}>
                      <SectionTitle icon={UserCheck} title="Customer Coverage" subtitle="Unique customer identifiers" />
                      <div style={{ fontSize: 32, fontWeight: 850, color: C.cyan }}>
                        {formatNumber(profile.businessMetrics?.unique_customers ?? profile.kpiData?.totalCustomers)}
                      </div>
                      <p style={styles.muted}>
                        {profile.hasCustomers
                          ? `Detected customer field: ${profile.businessMetrics?.customer_column || 'Customer identifier'}`
                          : 'A customer identifier is required to calculate unique customers.'}
                      </p>
                    </div>

                    <div style={styles.card}>
                      <SectionTitle icon={TrendingUp} title="Customer Retention" subtitle="Cohort-based analysis" />
                      <EmptyState
                        title="Retention not calculated"
                        description="Cohort retention needs a customer identifier and event dates grouped into acquisition cohorts."
                      />
                    </div>
                  </div>

                  <div className="dl-grid-two">
                    <div style={styles.card}>
                      <SectionTitle icon={Activity} title="Customer Activity Trend" />
                      <EmptyState
                        title="Period-level customer activity unavailable"
                        description={profile.hasCustomers && profile.hasDates
                          ? 'The date and customer fields are detected, but distinct customers by period are not currently calculated.'
                          : 'A date field and customer identifier are both required.'}
                      />
                    </div>
                    <div style={styles.card}>
                      <SectionTitle icon={Layers} title="Conversion Funnel" />
                      <EmptyState
                        title="Funnel data unavailable"
                        description="Conversion analysis needs event, stage or funnel columns in the uploaded dataset."
                      />
                    </div>
                  </div>
                </>
              )}

              {/* PAGE 4 */}
              {activePage === 4 && (
                <>
                  {!profile.hasGeographic && (
                    <div style={{
                      ...styles.card, color: C.orange, fontSize: 12
                    }}>
                      <CircleAlert size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                      No geographic field was detected in this dataset.
                    </div>
                  )}

                  <div className="dl-grid-two">
                    <div style={styles.card}>
                      <SectionTitle icon={MapPin} title="Geographic Coverage" subtitle="Detected location fields" />
                      {regionColumn ? (
                        <>
                          <div style={{ fontSize: 18, fontWeight: 800 }}>{regionColumn}</div>
                          <p style={styles.muted}>
                            Location labels are available. A geographic map requires coordinates or a geocoding service.
                          </p>
                        </>
                      ) : (
                        <EmptyState title="Location data unavailable" description="Add a region, city, country or state field for geographic analysis." />
                      )}
                    </div>

                    <div style={styles.card}>
                      <SectionTitle icon={BarChart3} title="Regional Performance" subtitle="Top regional measures" />
                      <BarList
                        items={(regionalRevenueGroups.length ? regionalRevenueGroups : regionalGroups).slice(0, 8)}
                        color={C.cyan}
                      />
                    </div>
                  </div>

                  <div style={styles.card}>
                    <SectionTitle icon={TrendingUp} title="Regional Revenue and Profit" />
                    {(regionalRevenueGroups.length || regionalProfitGroups.length) ? (
                      <div className="dl-table-wrap">
                        <table className="dl-table">
                          <thead>
                            <tr>
                              <th>Region</th>
                              <th>Revenue</th>
                              <th>Profit</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(regionalRevenueGroups.length ? regionalRevenueGroups : regionalProfitGroups).slice(0, 15).map((item) => {
                              const profit = regionalProfitGroups.find((group) => group.label === item.label);
                              const revenue = regionalRevenueGroups.find((group) => group.label === item.label);
                              return (
                                <tr key={item.label}>
                                  <td><strong>{item.label}</strong></td>
                                  <td>{formatNumber(revenue?.total)}</td>
                                  <td style={{ color: Number(profit?.total) < 0 ? C.red : C.green }}>
                                    {formatNumber(profit?.total)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <EmptyState title="Regional measures unavailable" description="Regional numeric grouped totals were not returned by the dataset profiler." />
                    )}
                  </div>

                  <div style={styles.card}>
                    <SectionTitle icon={Activity} title="Numeric Correlation Analysis" subtitle="Relationships between detected numeric fields" />
                    {Object.keys(profile.correlation || {}).length > 1 ? (
                      <div className="dl-table-wrap">
                        <table className="dl-table">
                          <thead>
                            <tr>
                              <th>Field</th>
                              {Object.keys(profile.correlation).slice(0, 8).map((column) => (
                                <th key={column}>{column}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(profile.correlation).slice(0, 8).map(([row, values]) => (
                              <tr key={row}>
                                <td><strong>{row}</strong></td>
                                {Object.keys(profile.correlation).slice(0, 8).map((column) => {
                                  const value = Number(values?.[column]);
                                  const valid = Number.isFinite(value);
                                  return (
                                    <td key={column} style={{
                                      background: valid
                                        ? `rgba(${value < 0 ? '139,92,246' : '6,182,212'},${.08 + Math.abs(value) * .35})`
                                        : 'transparent'
                                    }}>
                                      {valid ? value.toFixed(2) : '—'}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <EmptyState title="Correlation matrix unavailable" description="At least two numeric measures are required." />
                    )}
                  </div>

                  {stackedItems.length > 0 && (
                    <div style={styles.card}>
                      <SectionTitle
                        icon={Layers}
                        title="Regional Category Composition"
                        subtitle={`${stacked.value_column || 'Measure'} by region and category`}
                      />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {stackedRegions.map((region) => {
                          const total = stackedItems
                            .filter((item) => item.region === region)
                            .reduce((sum, item) => sum + Number(item.value || 0), 0);
                          const max = Math.max(...stackedRegions.map((name) =>
                            stackedItems.filter((item) => item.region === name)
                              .reduce((sum, item) => sum + Number(item.value || 0), 0)
                          ), 1);
                          return (
                            <div key={region} style={{
                              display: 'grid',
                              gridTemplateColumns: '80px 1fr 85px',
                              alignItems: 'center', gap: 10, fontSize: 11
                            }}>
                              <strong>{region}</strong>
                              <div style={{
                                display: 'flex', height: 12,
                                borderRadius: 20, overflow: 'hidden',
                                background: 'var(--accent-soft)'
                              }}>
                                <div style={{
                                  width: `${total / max * 100}%`,
                                  background: C.cyan,
                                  borderRadius: 20
                                }} />
                              </div>
                              <strong style={{ textAlign: 'right' }}>{formatNumber(total)}</strong>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* PAGE 5 */}
              {activePage === 5 && (
                <>
                  <div className="dl-grid-two">
                    <div style={styles.card}>
                      <SectionTitle icon={TrendingUp} title="Forecast Configuration" subtitle="Select the dataset fields to project" />

                      <label className="dl-control" style={{ marginBottom: 14 }}>
                        Date column
                        <select
                          style={styles.input}
                          value={forecastDateColumn}
                          onChange={(event) => {
                            setForecastDateColumn(event.target.value);
                            setForecastResult(null);
                          }}
                        >
                          <option value="">Select date field</option>
                          {dateColumns.map((column) => (
                            <option key={column.name} value={column.name}>{column.name}</option>
                          ))}
                        </select>
                      </label>

                      <label className="dl-control" style={{ marginBottom: 14 }}>
                        Numeric measure
                        <select
                          style={styles.input}
                          value={forecastTargetColumn}
                          onChange={(event) => {
                            setForecastTargetColumn(event.target.value);
                            setForecastResult(null);
                          }}
                        >
                          <option value="">Select numeric measure</option>
                          {numericColumns.map((column) => (
                            <option key={column.name} value={column.name}>{column.name}</option>
                          ))}
                        </select>
                      </label>

                      <label className="dl-control" style={{ marginBottom: 16 }}>
                        Forecast periods
                        <select
                          style={styles.input}
                          value={forecastPeriods}
                          onChange={(event) => setForecastPeriods(Number(event.target.value))}
                        >
                          {[1, 3, 6, 12].map((period) => (
                            <option key={period} value={period}>{period} periods</option>
                          ))}
                        </select>
                      </label>

                      <button
                        type="button"
                        onClick={runForecast}
                        disabled={forecastLoading || !dateColumns.length || !numericColumns.length}
                        style={{
                          ...styles.button,
                          width: '100%',
                          padding: 12,
                          background: C.blue,
                          color: '#fff',
                          border: 0,
                          opacity: forecastLoading ? .6 : 1
                        }}
                      >
                        <TrendingUp size={15} />
                        {forecastLoading ? 'Calculating forecast...' : 'Generate Forecast'}
                      </button>

                      {forecastError && (
                        <p role="alert" style={{ color: C.red, fontSize: 12 }}>
                          {forecastError}
                        </p>
                      )}

                      {(!dateColumns.length || !numericColumns.length) && (
                        <p style={styles.muted}>
                          Forecasting requires at least one detected date field and one numeric field.
                        </p>
                      )}

                      <p style={{ ...styles.muted, lineHeight: 1.6, marginTop: 12 }}>
                        Forecast projections are model estimates based on historical observations. Prediction intervals are approximate and not guarantees.
                      </p>
                    </div>

                    <div style={styles.card}>
                      <SectionTitle icon={Activity} title="Forecast Visualization" subtitle="Historical observations and future projections" />
                      {forecastResult ? (
                        <>
                          <svg viewBox="0 0 200 65" style={{ width: '100%', height: 160 }}>
                            {[10, 30, 50].map((y) => (
                              <line key={y} x1="5" y1={y} x2="195" y2={y} stroke="var(--border-glow)" strokeDasharray="3 3" />
                            ))}
                            {historyPoints && (
                              <polyline points={historyPoints} fill="none" stroke={C.cyan} strokeWidth="2.5" />
                            )}
                            {forecastPoints && (
                              <polyline points={forecastPoints} fill="none" stroke={C.orange} strokeWidth="2.5" strokeDasharray="4 3" />
                            )}
                          </svg>
                          <div style={{
                            display: 'flex', flexWrap: 'wrap',
                            gap: 12, fontSize: 11, marginBottom: 10
                          }}>
                            <span style={{ color: C.cyan }}>● Historical</span>
                            <span style={{ color: C.orange }}>● Forecast</span>
                          </div>
                          <div style={styles.muted}>
                            {forecastResult.target_column} · {forecastResult.frequency} · {forecastResult.method}
                          </div>
                        </>
                      ) : (
                        <EmptyState title="No forecast generated" description="Configure the fields and click Generate Forecast to calculate projections." />
                      )}
                    </div>
                  </div>

                  {forecastResult && (
                    <div style={styles.card}>
                      <div style={{
                        display: 'flex', justifyContent: 'space-between',
                        alignItems: 'center', flexWrap: 'wrap', gap: 10
                      }}>
                        <SectionTitle icon={Table2} title="Forecast Results" subtitle="Predicted values and approximate intervals" />
                        {hasPremiumFeatures && (
                          <button
                            type="button"
                            onClick={exportForecastCsv}
                            style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
                          >
                            <Download size={14} /> Export CSV
                          </button>
                        )}
                      </div>
                      <div className="dl-table-wrap">
                        <table className="dl-table">
                          <thead>
                            <tr>
                              <th>Period</th>
                              <th>Forecast</th>
                              <th>Lower Estimate</th>
                              <th>Upper Estimate</th>
                            </tr>
                          </thead>
                          <tbody>
                            {forecastValues.map((item, index) => (
                              <tr key={item.date || index}>
                                <td>{String(item.date || '').slice(0, 10)}</td>
                                <td><strong>{formatNumber(item.value)}</strong></td>
                                <td>{formatNumber(item.lower)}</td>
                                <td>{formatNumber(item.upper)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="dl-grid-three">
                    {[
                      ['Forecast status', forecastResult ? 'Calculated' : 'Not run'],
                      ['Historical points', forecastResult ? forecastHistory.length : timeSeries.length],
                      ['Projection periods', forecastResult ? forecastValues.length : forecastPeriods]
                    ].map(([label, value]) => (
                      <div key={label} style={{ ...styles.card, textAlign: 'center' }}>
                        <div style={styles.muted}>{label}</div>
                        <div style={{ fontSize: 21, fontWeight: 850, color: C.cyan, marginTop: 7 }}>
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* PAGE 6 */}
              {activePage === 6 && (
                <>
                  <div style={styles.card}>
                    <SectionTitle icon={Sparkles} title="Calculated data insights" subtitle="Findings and suggested actions based on the uploaded records" />

                    <div className="dl-no-print" style={{
                      display: 'flex', gap: 8, flexWrap: 'wrap',
                      marginBottom: 15
                    }}>
                      <div style={{ position: 'relative', flex: 1, minWidth: 160 }}>
                        <Search size={14} style={{
                          position: 'absolute', left: 10, top: 11,
                          color: 'var(--text-muted)'
                        }} />
                        <input
                          value={insightSearch}
                          onChange={(event) => setInsightSearch(event.target.value)}
                          placeholder="Search insights..."
                          style={{ ...styles.input, paddingLeft: 31 }}
                        />
                      </div>

                      <select
                        style={{ ...styles.input, width: 'auto', minWidth: 110 }}
                        value={insightFilter}
                        onChange={(event) => setInsightFilter(event.target.value)}
                      >
                        {insightCategories.map((category) => (
                          <option key={category} value={category}>{category}</option>
                        ))}
                      </select>

                      {hasPremiumFeatures && (
                        <>
                          <button
                            type="button"
                            onClick={exportInsights}
                            disabled={!visibleInsights.length}
                            style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
                          >
                            <Download size={14} /> Export JSON
                          </button>

                          <button
                            type="button"
                            onClick={exportInsightsCsv}
                            disabled={!visibleInsights.length}
                            style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
                          >
                            <FileText size={14} /> CSV
                          </button>
                        </>
                      )}
                    </div>

                    <div style={{
                      display: 'flex', flexDirection: 'column',
                      gap: 11, maxHeight: 470, overflowY: 'auto'
                    }}>
                      {visibleInsights.length ? visibleInsights.map((item, index) => {
                        const critical = ['high', 'critical'].includes(
                          String(item.importance || '').toLowerCase()
                        );
                        return (
                          <details
                            key={`${item.category}-${index}`}
                            style={{
                              border: '1px solid var(--border-glow,rgba(148,163,184,.15))',
                              borderLeft: `3px solid ${critical ? C.orange : C.cyan}`,
                              borderRadius: 10,
                              padding: 13
                            }}
                          >
                            <summary style={{
                              cursor: 'pointer', fontWeight: 800,
                              fontSize: 12, listStylePosition: 'inside'
                            }}>
                              {item.title || 'Dataset Insight'}
                              <span className="dl-pill" style={{ marginLeft: 8 }}>
                                {item.importance || 'Informational'}
                              </span>
                            </summary>
                            <p style={{
                              fontSize: 12, color: 'var(--text-secondary)',
                              lineHeight: 1.7, marginTop: 12
                            }}>
                              {item.explanation || 'No explanation provided.'}
                            </p>
                            {item.action && (
                              <div style={{
                                background: 'var(--accent-soft,rgba(99,102,241,.08))',
                                borderRadius: 8, padding: 11, fontSize: 12,
                                lineHeight: 1.6
                              }}>
                                <strong><ArrowUpRight size={13} style={{ verticalAlign: 'middle' }} /> Recommended action:</strong>
                                <div style={{ marginTop: 4 }}>{item.action}</div>
                              </div>
                            )}
                            {item.metric != null && (
                              <pre style={{
                                fontSize: 10, whiteSpace: 'pre-wrap',
                                color: 'var(--text-muted)', marginTop: 9
                              }}>
                                {JSON.stringify(item.metric, null, 2)}
                              </pre>
                            )}
                          </details>
                        );
                      }) : (
                        <EmptyState
                          title="No matching insights"
                          description="Try another search or category. Insights depend on the available dataset fields."
                        />
                      )}
                    </div>
                  </div>

                  <div style={styles.card}>
                    <SectionTitle icon={Brain} title="Dataset Q&A" subtitle="Ask about supported calculations in your uploaded dataset; generated AI is deferred" />
                    <div style={{ minHeight: 460 }}>
                      {datasetAvailable ? (
                        <DataChat
                          datasetId={profile.dataset_id}
                          filters={activeFilters}
                          worksheet={profile.selected_worksheet}
                        />
                      ) : (
                        <p style={styles.muted}>
                          This saved dataset snapshot is read-only. Re-upload the file to ask questions about its underlying rows.
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}

            </motion.div>
          </AnimatePresence>

          {/* Footer */}
          <div style={{
            ...styles.card,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            padding: '12px 16px'
          }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              DataLensAI · Automated Dataset Analytics
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.green }}>
              <CheckCircle2 size={13} /> Report workspace active
            </div>
          </div>

          {(showSaveReport || showSavedReports) && (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="saved-report-title"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1100,
                background: 'rgba(0,0,0,.62)',
                display: 'grid',
                placeItems: 'center',
                padding: 18,
              }}
            >
              <section style={{
                ...styles.card,
                width: 'min(640px, 100%)',
                maxHeight: '85vh',
                overflowY: 'auto',
                background: 'var(--bg-card, #fff)',
              }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  marginBottom: 16,
                }}>
                  <h2 id="saved-report-title" style={{ margin: 0, fontSize: 18 }}>
                    {showSaveReport ? 'Save report' : 'Saved reports'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSaveReport(false);
                      setShowSavedReports(false);
                      setSelectedSavedReport(null);
                    }}
                    aria-label="Close saved reports"
                    style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
                  >
                    <X size={15} />
                  </button>
                </div>

                {showSaveReport ? (
                  <>
                    <label className="dl-control">
                      Report title
                      <input
                        autoFocus
                        maxLength={160}
                        value={savedReportTitle}
                        onChange={(event) => setSavedReportTitle(event.target.value)}
                        style={styles.input}
                      />
                    </label>
                    <div style={{ display: 'flex', justifyContent: 'end', gap: 8, marginTop: 16 }}>
                      <button
                        type="button"
                        onClick={() => setShowSaveReport(false)}
                        style={{ ...styles.button, background: 'transparent', color: 'var(--text-primary)' }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savedReportBusy || !savedReportTitle.trim()}
                        onClick={handleSaveReport}
                        style={{ ...styles.button, background: 'var(--accent)', color: '#fff' }}
                      >
                        {savedReportBusy ? 'Saving…' : 'Save report'}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {savedReportsLoading && <p style={styles.muted}>Loading saved reports…</p>}
                    {!savedReportsLoading && savedReports.length === 0 && (
                      <p style={styles.muted}>No saved reports yet. Save a report from this dashboard.</p>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {savedReports.map((report) => (
                        <div
                          key={report.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            border: '1px solid var(--border-glow, rgba(148,163,184,.2))',
                            borderRadius: 10,
                            padding: 10,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedSavedReport(report)}
                            style={{
                              ...styles.button,
                              border: 0,
                              background: 'transparent',
                              color: 'var(--text-primary)',
                              justifyContent: 'start',
                              textAlign: 'left',
                            }}
                          >
                            <span>
                              <strong>{report.title}</strong>
                              <br />
                              <small style={styles.muted}>
                                {new Date(report.updated_at || report.created_at).toLocaleString()}
                              </small>
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={savedReportBusy}
                            onClick={() => handleDeleteSavedReport(report.id)}
                            aria-label={`Delete ${report.title}`}
                            style={{ ...styles.button, background: 'transparent', color: C.red }}
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                    </div>
                    {selectedSavedReport && (
                      <pre style={{
                        marginTop: 14,
                        padding: 12,
                        borderRadius: 9,
                        background: 'var(--accent-soft, rgba(99,102,241,.08))',
                        maxHeight: 280,
                        overflow: 'auto',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        fontSize: 11,
                      }}>
                        {JSON.stringify(selectedSavedReport.report_data, null, 2)}
                      </pre>
                    )}
                  </>
                )}
                {savedReportsError && (
                  <p role="alert" style={{ color: C.red, marginBottom: 0 }}>
                    {savedReportsError}
                  </p>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
