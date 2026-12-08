import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Sparkles, FileText, BarChart3, LineChart, PieChart, MapPin, 
  TrendingUp, HelpCircle, Layers, Database, UserCheck, Settings,
  Cpu, RotateCw, Network, HelpCircle as HelpIcon, ChevronRight
} from 'lucide-react';
import AiNarrator from './AiNarrator';
import DataChat from '../components/DataChat';
import { forecastDataset, profileDataset } from '../services/api';

export const getDynamicCategories = (fileName = '') => {
  return [];
};

export const getDynamicQa = (fileName = '', topCatName = '', topCatVal = '') => {
  return [];
};

export default function PowerBiDashboard({ dataProfile, onReset, onProfileChange }) {
  const cats = dataProfile?.categoriesDistribution || [];
  const topCat = cats[0] || { label: 'No categorical field', value: 'Unavailable' };
  const groupedInsights = dataProfile?.groupedInsights || [];
  const primaryGroups = groupedInsights
    .filter((item) => item.numericColumn === dataProfile?.primaryNumericColumn && item.column === dataProfile?.primaryCategoryColumn)
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  const regionalGroups = groupedInsights
    .filter((item) => item.numericColumn === dataProfile?.primaryNumericColumn && /region|country|state|city|territory|area/i.test(item.column))
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  const regionColumn = dataProfile?.columns.find((column) => /region|country|state|city|territory/i.test(column.name))?.name;
  const revenueColumn = dataProfile?.businessMetrics?.revenue_column;
  const profitColumn = dataProfile?.businessMetrics?.profit_column;
  const regionalRevenueGroups = groupedInsights
    .filter((item) => item.column === regionColumn && item.numericColumn === revenueColumn)
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  const regionalProfitGroups = groupedInsights
    .filter((item) => item.column === regionColumn && item.numericColumn === profitColumn)
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  const timeSeries = dataProfile?.time_series || [];
  const insights = dataProfile?.insights || [];
  const visualizations = dataProfile?.visualizations || {};
  const histogramColumn = dataProfile?.primaryNumericColumn || Object.keys(visualizations.histograms || {})[0];
  const histogramBins = visualizations.histograms?.[histogramColumn] || [];
  const scatter = visualizations.scatter || {};
  const stacked = visualizations.stacked || {};
  const stackedItems = stacked.items || [];
  const stackedRegions = [...new Set(stackedItems.map((item) => item.region))].slice(0, 6);
  const stackedCategories = [...new Set(stackedItems.map((item) => item.category))].slice(0, 5);
  const stackedTotals = stackedRegions.map((region) => stackedItems
    .filter((item) => item.region === region)
    .reduce((sum, item) => sum + Number(item.value || 0), 0));
  const maxStackedTotal = Math.max(...stackedTotals, 1);
  const maxRegionalRevenue = Math.max(...regionalRevenueGroups.map((item) => Math.abs(Number(item.total) || 0)), 1);
  const maxRegionalProfit = Math.max(...regionalProfitGroups.map((item) => Math.abs(Number(item.total) || 0)), 1);
  const correlationColumns = Object.keys(dataProfile?.correlation || {}).slice(0, 5);
  const timeValues = timeSeries.map((point) => Number(point.value)).filter(Number.isFinite);
  const timeMin = timeValues.length ? Math.min(...timeValues) : 0;
  const timeMax = timeValues.length ? Math.max(...timeValues) : 1;
  const timeRange = timeMax - timeMin || 1;
  const trendPoints = timeSeries.map((point, index) => {
    const x = 10 + (index / Math.max(timeSeries.length - 1, 1)) * 180;
    const y = 55 - ((Number(point.value) - timeMin) / timeRange) * 50;
    return `${x},${y}`;
  }).join(' ');

  const getPieChartData = () => {
    if (!cats || cats.length === 0) return [];
    const topCategories = cats.slice(0, 4);
    const remainingPct = Math.max(0, 100 - topCategories.reduce((sum, item) => sum + (Number(item.pct) || 0), 0));
    return remainingPct > 0.01
      ? [...topCategories, {
          label: 'Other categories / missing',
          value: `${remainingPct.toFixed(2)}%`,
          pct: remainingPct,
          color: '#6B7280',
        }]
      : topCategories;
  };

  const pieData = getPieChartData();

  const [activePage, setActivePage] = useState(1);
  const [shareChartType, setShareChartType] = useState('donut');
  const [trendChartType, setTrendChartType] = useState('line');
  const [insightFilter, setInsightFilter] = useState('All');
  const [insightSearch, setInsightSearch] = useState('');
  const [filterChoices] = useState(() => dataProfile?.filter_options || {});
  const [draftFilters, setDraftFilters] = useState({});
  const [activeFilters, setActiveFilters] = useState({});
  const [filterLoading, setFilterLoading] = useState(false);
  const [filterError, setFilterError] = useState('');
  const dateColumns = dataProfile?.columns.filter((column) => column.type === 'datetime') || [];
  const dateFilterColumn = dateColumns.find((column) => /date|time/i.test(column.name))?.name || dateColumns[0]?.name;
  const filterColumns = [
    { label: 'Region', column: dataProfile?.columns.find((column) => /region|country|state|city|territory/i.test(column.name))?.name },
    { label: 'Category', column: dataProfile?.columns.find((column) => /categor|department/i.test(column.name))?.name },
    { label: 'Product', column: dataProfile?.columns.find((column) => /product|item|sku/i.test(column.name))?.name },
  ].filter((filter, index, list) => filter.column && list.findIndex((item) => item.column === filter.column) === index);
  const numericColumns = dataProfile?.columns.filter((column) =>
    column.type === 'numeric' && !/(?:^|[^a-z0-9])(?:id|key|identifier|index|row number)(?:$|[^a-z0-9])/i.test(column.name)
  ) || [];
  const [forecastDateColumn, setForecastDateColumn] = useState(() => dateColumns[0]?.name || '');
  const [forecastTargetColumn, setForecastTargetColumn] = useState(() => dataProfile?.primaryNumericColumn || numericColumns[0]?.name || '');
  const [forecastPeriods, setForecastPeriods] = useState(3);
  const [forecastResult, setForecastResult] = useState(null);
  const [forecastError, setForecastError] = useState('');
  const [forecastLoading, setForecastLoading] = useState(false);

  const updateDraftFilter = (column, value) => {
    setDraftFilters((current) => ({ ...current, [column]: value }));
  };

  const applyFilters = async (sourceFilters = draftFilters) => {
    const filters = Object.fromEntries(
      Object.entries(sourceFilters).filter(([, value]) =>
        value && (typeof value !== 'object' || value.start || value.end)
      )
    );
    setFilterLoading(true);
    setFilterError('');
    try {
      const profile = await profileDataset(dataProfile.dataset_id, filters, dataProfile.selected_worksheet);
      setActiveFilters(filters);
      onProfileChange?.(profile);
    } catch (error) {
      setFilterError(error.message);
    } finally {
      setFilterLoading(false);
    }
  };

  const runForecast = async () => {
    if (!forecastDateColumn || !forecastTargetColumn) {
      setForecastError('Choose a detected date and numeric measure to run a forecast.');
      return;
    }
    setForecastLoading(true);
    setForecastError('');
    try {
      setForecastResult(await forecastDataset(dataProfile.dataset_id, {
        date_column: forecastDateColumn,
        target_column: forecastTargetColumn,
        periods: forecastPeriods,
      }, activeFilters, dataProfile.selected_worksheet));
    } catch (error) {
      setForecastResult(null);
      setForecastError(error.message);
    } finally {
      setForecastLoading(false);
    }
  };

  const forecastHistory = forecastResult?.historical || [];
  const forecastValues = forecastResult?.forecast || [];
  const chartValues = [
    ...forecastHistory.map((item) => Number(item.value)),
    ...forecastValues.map((item) => Number(item.value)),
  ].filter(Number.isFinite);
  const chartMin = chartValues.length ? Math.min(...chartValues) : 0;
  const chartMax = chartValues.length ? Math.max(...chartValues) : 1;
  const chartRange = chartMax - chartMin || 1;
  const chartPoint = (value, index) => {
    const x = 10 + (index / Math.max(chartValues.length - 1, 1)) * 180;
    const y = 55 - ((Number(value) - chartMin) / chartRange) * 50;
    return `${x},${y}`;
  };
  const historyPoints = forecastHistory.map((item, index) => chartPoint(item.value, index)).join(' ');
  const forecastPoints = forecastValues.length
    ? [forecastHistory[forecastHistory.length - 1], ...forecastValues]
        .map((item, index) => chartPoint(item.value, Math.max(forecastHistory.length - 1, 0) + index))
        .join(' ')
    : '';

  const pages = [
    { id: 1, name: "Executive Overview", icon: Layers },
    { id: 2, name: "Sales Analytics", icon: BarChart3 },
    { id: 3, name: "Customer Analytics", icon: UserCheck },
    { id: 4, name: "Regional Analytics", icon: MapPin },
    { id: 5, name: "Forecasting & Predictions", icon: TrendingUp },
    { id: 6, name: "AI Insights & Recommendations", icon: Sparkles }
  ];

  const getKpiData = () => {
    const realKpi = dataProfile?.kpiData;
    const metrics = [];
    const addMetric = (id, label, value, color, detail) => {
      if (value !== undefined && value !== null && value !== '') {
        metrics.push({ id, label, value, color, detail, sparkline: [] });
      }
    };
    const revenueColumn = dataProfile?.businessMetrics?.revenue_column;
    const primaryColumn = dataProfile?.primaryNumericColumn;
    const primaryLabel = revenueColumn
      ? 'Total Revenue'
      : primaryColumn ? `Total ${primaryColumn}` : '';

    addMetric('rows', 'Rows', dataProfile?.rows?.toLocaleString(), 'var(--neon-cyan)', 'Uploaded records');
    addMetric('columns', 'Columns', dataProfile?.columns_count?.toLocaleString(), 'var(--neon-violet)', 'Detected fields');
    if (primaryLabel) addMetric('primary', primaryLabel, realKpi?.primaryTotal, 'var(--neon-cyan)', primaryColumn);
    addMetric('profit', 'Total Profit', realKpi?.totalProfit, 'var(--neon-violet)', dataProfile?.businessMetrics?.profit_column);
    addMetric('orders', 'Total Orders', realKpi?.totalOrders, 'var(--neon-gold)', dataProfile?.businessMetrics?.order_column);
    addMetric('units', 'Units Sold', realKpi?.unitsSold, 'var(--neon-cyan)', dataProfile?.businessMetrics?.quantity_column);
    addMetric('aov', 'Average Order Value', realKpi?.avgOrderValue, 'var(--neon-violet)', 'Revenue divided by distinct orders');
    addMetric('margin', 'Profit Margin', realKpi?.profitMargin != null ? `${realKpi.profitMargin}%` : undefined, 'var(--neon-emerald)', 'Profit divided by revenue');
    addMetric('customers', 'Unique Customers', realKpi?.totalCustomers, 'var(--neon-cyan)', dataProfile?.businessMetrics?.customer_column);
    addMetric('period-change', 'Latest Monthly Change', realKpi?.periodChange != null ? `${realKpi.periodChange}%` : undefined, 'var(--neon-gold)', 'Compared with the previous observed month');
    return metrics;
  };

  const kpis = getKpiData();
  const insightCategories = ['All', ...new Set(insights.map((item) => item.category).filter(Boolean))];
  const visibleInsights = insights.filter((item) =>
    (insightFilter === 'All' || item.category === insightFilter) &&
    `${item.title} ${item.explanation} ${item.action}`.toLowerCase().includes(insightSearch.toLowerCase())
  );
  const exportInsights = () => {
    const blob = new Blob([JSON.stringify(visibleInsights, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `datalensai-insights-${dataProfile.dataset_id}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%' }}>
      
      {/* Top AI Profiler Header */}
      <div 
        className="glass-card" 
        style={{ 
          padding: '14px 20px', 
          borderRadius: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ padding: '8px', borderRadius: '8px', background: 'rgba(0, 217, 255, 0.12)', color: 'var(--neon-emerald)' }}>
            <Database size={18} className="glow-cyan" />
          </div>
          <div>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>ACTIVE DATASET SCHEMA</span>
            <h2 style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>{dataProfile.name}</h2>
          </div>
        </div>

        {/* Column Profiler Tags */}
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {dataProfile.columns.map((col, idx) => (
            <div 
              key={idx}
              style={{ 
                padding: '4px 10px', 
                borderRadius: '6px', 
                background: 'rgba(255, 255, 255, 0.05)', 
                border: '1px solid rgba(255, 255, 255, 0.12)',
                fontSize: '0.72rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>{col.name}</span>
              <span style={{ fontSize: '0.62rem', padding: '1px 4px', borderRadius: '3px', background: 'rgba(101, 88, 232, 0.12)', color: 'var(--neon-cyan)', fontWeight: 'bold' }}>
                {col.type}
              </span>
            </div>
          ))}
        </div>

        <div className="dataset-filters">
          {dateFilterColumn && (
            <label>
              Date from
              <input
                type="date"
                className="glass-input"
                value={draftFilters[dateFilterColumn]?.start || ''}
                onChange={(event) => updateDraftFilter(dateFilterColumn, {
                  ...draftFilters[dateFilterColumn],
                  start: event.target.value,
                })}
              />
            </label>
          )}
          {dateFilterColumn && (
            <label>
              Date to
              <input
                type="date"
                className="glass-input"
                value={draftFilters[dateFilterColumn]?.end || ''}
                onChange={(event) => updateDraftFilter(dateFilterColumn, {
                  ...draftFilters[dateFilterColumn],
                  end: event.target.value,
                })}
              />
            </label>
          )}
          {filterColumns.map(({ label, column }) => (
            <label key={column}>
              {label}
              <select
                className="glass-input"
                value={draftFilters[column] || ''}
                onChange={(event) => updateDraftFilter(column, event.target.value)}
              >
                <option value="">All</option>
                {(filterChoices[column] || []).map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          ))}
          {(dateFilterColumn || filterColumns.length > 0) && (
            <>
              <button type="button" className="btn-primary" onClick={applyFilters} disabled={filterLoading}>
                {filterLoading ? 'Applying…' : 'Apply filters'}
              </button>
              {Object.keys(activeFilters).length > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setDraftFilters({});
                    applyFilters({});
                  }}
                  disabled={filterLoading}
                >
                  Clear
                </button>
              )}
            </>
          )}
          {filterError && <span role="alert" style={{ color: 'var(--neon-red)', fontSize: '0.72rem' }}>{filterError}</span>}
        </div>

        <button 
          onClick={onReset}
          className="btn-secondary" 
          style={{ padding: '8px 14px', fontSize: '0.75rem', borderRadius: '8px' }}
        >
          Upload Another Dataset
        </button>
      </div>

      {/* Main Power BI Report Container */}
      <div className="report-pages" style={{ display: 'grid', gap: '16px', minHeight: '600px' }}>
        
        {/* Left Page tabs (Power BI sidebar style) */}
        <div 
          className="glass-card" 
          style={{ 
            padding: '16px 12px', 
            borderRadius: '16px', 
            display: 'flex', 
            flexDirection: 'column', 
            gap: '6px',
            alignSelf: 'stretch'
          }}
        >
          <div style={{ padding: '0 8px 12px 8px', borderBottom: '1px solid rgba(17,24,39,0.08)', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 'bold', textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>Report Pages</span>
          </div>

          {pages.map((p) => {
            const Icon = p.icon;
            const isActive = activePage === p.id;
            return (
              <button
                key={p.id}
                onClick={() => setActivePage(p.id)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  background: isActive ? 'linear-gradient(135deg, var(--primary), var(--secondary))' : 'transparent',
                  color: isActive ? '#ffffff' : 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.25s',
                  boxShadow: isActive ? '0 4px 12px rgba(123, 97, 255, 0.2)' : 'none'
                }}
              >
                <Icon size={14} style={{ color: isActive ? '#ffffff' : 'var(--neon-cyan)' }} />
                <span style={{ fontSize: '0.78rem', fontWeight: isActive ? 'bold' : 'normal' }}>{p.name}</span>
              </button>
            );
          })}

          <div style={{ marginTop: 'auto', padding: '12px 8px 0 8px', borderTop: '1px solid rgba(17,24,39,0.08)', fontSize: '0.65rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            <div>ENGINE: POWER_BI_v3</div>
            <div>STATUS: AUTO_SYNC</div>
          </div>
        </div>

        {/* Right Dynamic Page Content */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.2 }}
              style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              
              {/* PAGE 1: Executive Overview */}
              {activePage === 1 && (
                <>
                  {/* AUTO KPI SECTION */}
                  <div className="grid-cols-4" style={{ gap: '12px' }}>
                    {kpis.map((kpi) => (
                      <div 
                        key={kpi.id} 
                        className="glass-card" 
                        style={{ padding: '14px 16px', borderRadius: '12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: '90px' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.7rem', fontWeight: 'bold' }}>
                          <span title={kpi.detail || ''}>{kpi.label.toUpperCase()}</span>
                          <span style={{ color: kpi.color }}>●</span>
                        </div>
                        <div style={{ fontSize: '1.2rem', fontWeight: 'bold', margin: '4px 0', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                          {kpi.value}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.65rem' }}>
                          <span style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>{kpi.detail || 'Calculated from uploaded data'}</span>
                          
                          {/* Mini sparkline */}
                          <svg width="45" height="15" style={{ overflow: 'visible' }}>
                            <path
                              d={kpi.sparkline.length ? `M ${kpi.sparkline.map((val, i) => `${(i * 45) / 6}, ${13 - (val / Math.max(...kpi.sparkline)) * 10}`).join(' L ')}` : ''}
                              fill="none"
                              stroke={kpi.color}
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                          </svg>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* AI REPORT GENERATOR */}
                  <div className="glass-card" style={{ padding: '16px 20px', borderRadius: '16px', background: 'rgba(101, 88, 232, 0.04)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                      <Sparkles size={14} className="glow-cyan" />
                      <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--neon-gold)', fontFamily: 'var(--font-mono)' }}>AUTOGENERATED REPORT SUMMARY</span>
                    </div>
                    <p style={{ fontSize: '0.88rem', lineHeight: '1.5', color: 'var(--text-secondary)' }}>
                      <strong>Executive Summary:</strong> {dataProfile.rows.toLocaleString()} rows and {dataProfile.columns_count} columns were profiled. Missing cells: {dataProfile.missing_cells.toLocaleString()}; duplicate rows: {dataProfile.duplicate_rows.toLocaleString()}. Forecasts remain unavailable unless the uploaded data contains sufficient time-series observations.
                    </p>
                    <details style={{ marginTop: '10px', fontSize: '0.75rem' }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--accent)', fontWeight: 700 }}>Statistical summary</summary>
                      <div style={{ overflowX: 'auto', marginTop: '8px' }}>
                        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: '500px', textAlign: 'left' }}>
                          <thead><tr>{['Column', 'Mean', 'Median', 'Std. dev.', 'Min', 'Max'].map((label) => <th key={label} style={{ padding: '6px', borderBottom: '1px solid var(--border-glow)' }}>{label}</th>)}</tr></thead>
                          <tbody>
                            {Object.entries(dataProfile.numeric_summaries || {}).map(([column, summary]) => (
                              <tr key={column}>
                                <td style={{ padding: '6px', borderBottom: '1px solid var(--border-glow)' }}>{column}</td>
                                {['mean', '50%', 'std', 'min', 'max'].map((key) => (
                                  <td key={key} style={{ padding: '6px', borderBottom: '1px solid var(--border-glow)', fontFamily: 'var(--font-mono)' }}>
                                    {summary[key] == null ? '—' : Number(summary[key]).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  </div>

                  {/* Main Overview Graphics */}
                  <div className="overview-graphics" style={{ display: 'grid', gap: '16px' }}>
                    <div className="glass-card" style={{ padding: '16px', height: '240px', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Primary Data Trend</span>
                        {timeSeries.length > 1 && (
                          <div className="chart-type-toggle">
                            {['line', 'area'].map((type) => (
                              <button type="button" key={type} className={trendChartType === type ? 'active' : ''} onClick={() => setTrendChartType(type)}>
                                {type === 'line' ? 'Line' : 'Area'}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div style={{ flex: 1, marginTop: '12px' }}>
                        <svg viewBox="0 0 200 65" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                          {timeSeries.length > 1 ? (
                            <>
                              {trendChartType === 'area' && <polygon points={`10,55 ${trendPoints} 190,55`} fill="var(--accent-soft)" />}
                              <polyline points={trendPoints} fill="none" stroke="var(--neon-cyan)" strokeWidth="2.5" />
                            </>
                          ) : (
                            <text x="10" y="35" fill="var(--text-secondary)" fontSize="7">Time-series data unavailable</text>
                          )}
                        </svg>
                      </div>
                    </div>
                    <AiNarrator dataProfile={dataProfile} />
                  </div>
                </>
              )}

              {/* PAGE 2: Sales Analytics */}
              {activePage === 2 && (
                <>
                  {!dataProfile.hasSales && (
                    <div className="glass-card" style={{ padding: '12px', background: 'rgba(255, 77, 77, 0.08)', border: '1px solid rgba(255, 77, 77, 0.2)', color: 'var(--neon-red)', fontSize: '0.78rem', borderRadius: '8px' }}>
                      <strong>Notice:</strong> No numeric measure was detected; measure-based analysis is unavailable for this dataset.
                    </div>
                  )}

                  <div className="grid-cols-2" style={{ gap: '16px' }}>
                    
                    {/* Category Revenue Bar Chart */}
                    <div className="glass-card" style={{ padding: '16px', height: '240px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Category Record Share</span>
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '12px', justifyContent: 'center', marginTop: '12px' }}>
                        {cats.slice(0, 5).map((item, idx) => (
                          <div key={idx} style={{ fontSize: '0.78rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                              <span>{item?.label || 'Unknown'}</span>
                              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>{item?.value || '0%'}</span>
                            </div>
                            <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.06)', borderRadius: '3px', overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: item?.value || '0%', background: item?.color || 'var(--neon-cyan)' }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Product Performance (Waterfall Chart) */}
                    <div className="glass-card" style={{ padding: '16px', height: '240px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Top Grouped Measure Totals</span>
                      <div style={{ flex: 1, marginTop: '12px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', overflowY: 'auto' }}>
                          {primaryGroups.slice(0, 5).map((item, index) => {
                            const scale = Math.max(...primaryGroups.map((group) => Math.abs(Number(group.total) || 0)), 1);
                            return (
                              <div key={`${item.column}-${item.label}`} title={`${item.label}: ${Number(item.total).toLocaleString()}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(75px, 0.8fr) 1.2fr auto', alignItems: 'center', gap: '8px', fontSize: '0.72rem' }}>
                                <span><strong>{index === 0 ? 'Top: ' : ''}{item.label}</strong></span>
                                <div style={{ height: '7px', background: 'var(--accent-soft)', borderRadius: '99px', overflow: 'hidden' }}>
                                  <div style={{ width: `${Math.abs(Number(item.total) || 0) / scale * 100}%`, height: '100%', background: 'var(--neon-cyan)' }} />
                                </div>
                                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--neon-cyan)' }}>{Number(item.total).toLocaleString()}</span>
                              </div>
                            );
                          })}
                          {!primaryGroups.length && <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Grouped numeric analysis unavailable.</span>}
                        </div>
                      </div>
                    </div>

                  </div>

                  <div className="grid-cols-3" style={{ gap: '16px' }}>
                    {/* Top 10 Categories */}
                    <div className="glass-card" style={{ padding: '16px', height: '200px', display: 'flex', flexDirection: 'column', gridColumn: 'span 2' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Top 10 Category Distribution</span>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'stretch', gap: '16px', justifyContent: 'flex-start', padding: '0 10px', marginTop: '12px', overflowX: 'auto' }}>
                        {(() => {
                          const top10Cats = cats.slice(0, 10);
                          const maxPct = Math.max(...top10Cats.map(c => c.pct || 1), 1);
                          return top10Cats.map((item, idx) => {
                            const val = item.pct || 0;
                            const heightPercent = (val / maxPct) * 100;
                            const labelText = item?.label || '';
                            const label = labelText.length > 7 ? labelText.substring(0, 6) + '..' : labelText;
                            return (
                              <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', width: '36px', height: '100%', flexShrink: 0 }} title={item.label}>
                                <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end' }}>
                                  <div style={{ width: '100%', height: `${heightPercent}%`, background: `linear-gradient(to top, var(--primary), ${item.color || 'var(--neon-cyan)'})`, borderRadius: '4px', transition: 'height 0.4s' }} />
                                </div>
                                <span style={{ fontSize: '0.52rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', width: '100%', textAlign: 'center' }}>{label}</span>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>

                    {/* Revenue Distribution Pie Chart */}
                    <div className="glass-card" style={{ padding: '16px', height: '200px', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Category Share of Records</span>
                        <div className="chart-type-toggle">
                          {['pie', 'donut'].map((type) => (
                            <button type="button" key={type} className={shareChartType === type ? 'active' : ''} onClick={() => setShareChartType(type)}>
                              {type === 'pie' ? 'Pie' : 'Donut'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginTop: '12px', flex: 1 }}>
                        <div style={{ height: '100px', width: '100px', position: 'relative', flexShrink: 0 }}>
                          <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%' }}>
                            {shareChartType === 'donut' && <circle cx="18" cy="18" r="15.9" fill="none" stroke="var(--border-glow)" strokeWidth="4" />}
                            {(() => {
                              let accumulatedPct = 0;
                              return pieData.map((item, idx) => {
                                const pct = item.pct || 0;
                                const offset = -accumulatedPct;
                                accumulatedPct += pct;
                                return (
                                  <circle
                                    key={idx}
                                    cx="18"
                                    cy="18"
                                    r="15.9"
                                    fill="none"
                                    stroke={item.color || 'var(--neon-cyan)'}
                                    strokeWidth={shareChartType === 'pie' ? '31.8' : '4'}
                                    strokeDasharray={`${pct} 100`}
                                    strokeDashoffset={offset}
                                  />
                                );
                              });
                            })()}
                          </svg>
                          {shareChartType === 'donut' && <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontSize: '0.65rem', fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>SHARE</div>}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, justifyContent: 'center', overflow: 'hidden' }}>
                          {pieData.map((item, idx) => (
                            <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.7rem' }}>
                              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: item.color || 'var(--neon-cyan)', flexShrink: 0 }} />
                              <span style={{ fontWeight: 'bold', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80px' }} title={item.label}>
                                {item.label}
                              </span>
                              <span style={{ color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)', marginLeft: 'auto', flexShrink: 0 }}>
                                {item.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  {(histogramBins.length > 0 || scatter.points?.length > 0) && (
                    <div className="grid-cols-2" style={{ gap: '16px' }}>
                      {histogramBins.length > 0 && (
                        <div className="glass-card" style={{ padding: '16px', minHeight: '210px' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Distribution · {histogramColumn}</span>
                          <svg viewBox="0 0 220 120" role="img" aria-label={`Histogram of ${histogramColumn}`} style={{ width: '100%', height: '150px', marginTop: '8px' }}>
                            {(() => {
                              const maxCount = Math.max(...histogramBins.map((bin) => bin.count), 1);
                              const slot = 200 / histogramBins.length;
                              return histogramBins.map((bin, index) => {
                                const height = (bin.count / maxCount) * 90;
                                return (
                                  <g key={`${bin.start}-${index}`}>
                                    <title>{`${bin.label}: ${bin.count} records`}</title>
                                    <rect x={10 + index * slot} y={100 - height} width={Math.max(slot - 2, 1)} height={height} rx="2" fill="var(--neon-cyan)" />
                                    <text x={10 + index * slot + slot / 2} y="114" textAnchor="middle" fill="var(--text-muted)" fontSize="5">{bin.count}</text>
                                  </g>
                                );
                              });
                            })()}
                            <line x1="10" y1="100" x2="210" y2="100" stroke="var(--border-glow)" />
                          </svg>
                        </div>
                      )}
                      {scatter.points?.length > 0 && (
                        <div className="glass-card" style={{ padding: '16px', minHeight: '210px' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>{scatter.x_column} vs {scatter.y_column}</span>
                          <svg viewBox="0 0 220 120" role="img" aria-label={`Scatter plot of ${scatter.x_column} and ${scatter.y_column}`} style={{ width: '100%', height: '150px', marginTop: '8px' }}>
                            {(() => {
                              const xs = scatter.points.map((point) => Number(point.x));
                              const ys = scatter.points.map((point) => Number(point.y));
                              const minX = Math.min(...xs), maxX = Math.max(...xs);
                              const minY = Math.min(...ys), maxY = Math.max(...ys);
                              return scatter.points.map((point, index) => {
                                const x = 10 + ((Number(point.x) - minX) / (maxX - minX || 1)) * 200;
                                const y = 100 - ((Number(point.y) - minY) / (maxY - minY || 1)) * 90;
                                return <circle key={index} cx={x} cy={y} r="2.2" fill="var(--neon-violet)" fillOpacity="0.7"><title>{`${scatter.x_column}: ${point.x}; ${scatter.y_column}: ${point.y}`}</title></circle>;
                              });
                            })()}
                            <line x1="10" y1="100" x2="210" y2="100" stroke="var(--border-glow)" />
                          </svg>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* PAGE 3: Customer Analytics */}
              {activePage === 3 && (
                <>
                  {!dataProfile.hasCustomers && (
                    <div className="glass-card" style={{ padding: '12px', background: 'rgba(255, 77, 77, 0.08)', border: '1px solid rgba(255, 77, 77, 0.2)', color: 'var(--neon-red)', fontSize: '0.78rem', borderRadius: '8px' }}>
                      <strong>AI Alert:</strong> Customer identifiers were not detected. Customer metrics are unavailable for this dataset.
                    </div>
                  )}

                  <div className="grid-cols-2" style={{ gap: '16px' }}>
                    
                    {/* Customer coverage */}
                    <div className="glass-card" style={{ padding: '16px', height: '240px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Customer Coverage</span>
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8px', marginTop: '12px' }}>
                        {dataProfile.hasCustomers ? (
                          <>
                            <strong style={{ fontSize: '1.6rem', color: 'var(--neon-cyan)' }}>{Number(dataProfile.businessMetrics.unique_customers || 0).toLocaleString()}</strong>
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>distinct values in {dataProfile.businessMetrics.customer_column || 'the detected customer field'}</span>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>Distinct identifiers do not by themselves establish retention or customer growth.</span>
                          </>
                        ) : <span style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>No customer identifier was detected in the uploaded columns.</span>}
                      </div>
                    </div>

                    {/* Retention availability */}
                    <div className="glass-card" style={{ padding: '16px', height: '240px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Cohort Retention Analysis</span>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', marginTop: '12px', color: 'var(--text-secondary)', fontSize: '0.78rem', lineHeight: '1.5' }}>
                        Cohort retention is not calculated. It requires a customer identifier and event dates grouped into comparable acquisition cohorts.
                      </div>
                    </div>

                  </div>

                  <div className="grid-cols-3" style={{ gap: '16px' }}>
                    {/* Customer activity trend availability */}
                    <div className="glass-card" style={{ padding: '16px', height: '200px', display: 'flex', flexDirection: 'column', gridColumn: 'span 2' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Customer Activity Trend</span>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', marginTop: '12px', color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                        {dataProfile.hasCustomers && dataProfile.hasDates
                          ? 'Date and customer fields were detected, but distinct customers by period are not currently calculated.'
                          : 'A date field and customer identifier are both required; one or both are missing.'}
                      </div>
                    </div>

                    {/* Conversion Funnel */}
                    <div className="glass-card" style={{ padding: '16px', height: '200px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Conversion Funnel</span>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '12px', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                        Conversion metrics require event or funnel columns in the uploaded dataset.
                      </div>
                    </div>
                  </div>

                </>
              )}

              {/* PAGE 4: Regional Analytics */}
              {activePage === 4 && (
                <>
                  {!dataProfile.hasGeographic && (
                    <div className="glass-card" style={{ padding: '12px', background: 'rgba(255, 77, 77, 0.08)', border: '1px solid rgba(255, 77, 77, 0.2)', color: 'var(--neon-red)', fontSize: '0.78rem', borderRadius: '8px' }}>
                      <strong>AI Alert:</strong> Geographic fields were not detected. Regional metrics are unavailable for this dataset.
                    </div>
                  )}

                  <div className="grid-cols-2" style={{ gap: '16px' }}>
                    
                    {/* Geographic visualization availability */}
                    <div className="glass-card" style={{ padding: '16px', height: '260px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Geographic Visualization</span>
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', marginTop: '12px', padding: '16px', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.06)', borderRadius: '12px', color: 'var(--text-secondary)', fontSize: '0.78rem', lineHeight: '1.5' }}>
                        {dataProfile.hasGeographic
                          ? 'Location labels were detected. A geographic map requires coordinates or a geocoding service; none are inferred here.'
                          : 'No geographic field was detected in the uploaded dataset.'}
                      </div>
                    </div>

                    {/* Regional Performance Dashboard */}
                    <div className="glass-card" style={{ padding: '16px', height: '260px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Regional Performance Metrics</span>
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '10px', justifyContent: 'center', marginTop: '12px', overflowY: 'auto' }}>
                        {(regionalRevenueGroups.length ? regionalRevenueGroups : regionalGroups).slice(0, 5).map((region, index) => {
                          const revenue = regionalRevenueGroups.find((item) => item.label === region.label);
                          const profit = regionalProfitGroups.find((item) => item.label === region.label);
                          return (
                            <div key={region.label} style={{ display: 'grid', gridTemplateColumns: '72px 1fr', gap: '8px', alignItems: 'center', fontSize: '0.68rem', borderBottom: '1px solid var(--border-glow)', paddingBottom: '7px' }}>
                              <strong>{region.label}</strong>
                              <div style={{ display: 'grid', gap: '4px' }}>
                                {revenue && (
                                  <div title={`${region.label} revenue: ${Number(revenue.total).toLocaleString()}`} style={{ display: 'grid', gridTemplateColumns: '44px 1fr auto', alignItems: 'center', gap: '6px' }}>
                                    <span style={{ color: 'var(--text-secondary)' }}>Revenue</span>
                                    <div style={{ height: '5px', background: 'var(--accent-soft)', borderRadius: '9px', overflow: 'hidden' }}>
                                      <div style={{ width: `${Math.abs(Number(revenue.total)) / maxRegionalRevenue * 100}%`, height: '100%', background: 'var(--neon-cyan)' }} />
                                    </div>
                                    <span>{Number(revenue.total).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                                  </div>
                                )}
                                {profit && (
                                  <div title={`${region.label} profit: ${Number(profit.total).toLocaleString()}`} style={{ display: 'grid', gridTemplateColumns: '44px 1fr auto', alignItems: 'center', gap: '6px' }}>
                                    <span style={{ color: 'var(--text-secondary)' }}>Profit</span>
                                    <div style={{ height: '5px', background: 'var(--accent-soft)', borderRadius: '9px', overflow: 'hidden' }}>
                                      <div style={{ width: `${Math.abs(Number(profit.total)) / maxRegionalProfit * 100}%`, height: '100%', background: Number(profit.total) < 0 ? 'var(--neon-red)' : 'var(--neon-emerald)' }} />
                                    </div>
                                    <span>{Number(profit.total).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                                  </div>
                                )}
                                {!revenue && !profit && <span>{Number(region.total).toLocaleString()} {region.numericColumn}</span>}
                              </div>
                            </div>
                          );
                        })}
                        {!regionalGroups.length && !regionalRevenueGroups.length && <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>No grouped numeric totals are available for a detected geographic field.</span>}
                      </div>
                    </div>

                  </div>

                  <div className="grid-cols-3" style={{ gap: '16px' }}>
                    {/* Numeric correlations */}
                    <div className="glass-card" style={{ padding: '16px', height: '200px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Numeric Correlation Heatmap</span>
                      {correlationColumns.length > 1 ? (
                        <div style={{ overflow: 'auto', marginTop: '8px' }}>
                          <table style={{ borderCollapse: 'separate', borderSpacing: '2px', fontSize: '0.58rem' }}>
                            <thead><tr><th />{correlationColumns.map((column) => <th key={column} title={column} style={{ maxWidth: '52px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{column}</th>)}</tr></thead>
                            <tbody>
                              {correlationColumns.map((row) => (
                                <tr key={row}>
                                  <th title={row} style={{ maxWidth: '68px', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' }}>{row}</th>
                                  {correlationColumns.map((column) => {
                                    const value = Number(dataProfile.correlation?.[row]?.[column]);
                                    return (
                                      <td key={column} title={`${row} vs ${column}: ${Number.isFinite(value) ? value.toFixed(3) : 'unavailable'}`} style={{ width: '34px', height: '24px', textAlign: 'center', borderRadius: '3px', color: 'var(--text-primary)', background: Number.isFinite(value) ? `rgba(${value < 0 ? '117, 87, 213' : '66, 99, 235'}, ${0.08 + Math.abs(value) * 0.35})` : 'var(--bg-dark)' }}>
                                        {Number.isFinite(value) ? value.toFixed(2) : '—'}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem', marginTop: '10px' }}>At least two numeric measures are needed for correlations.</span>}
                    </div>

                    {/* Regional measure share */}
                    <div className="glass-card" style={{ padding: '16px', height: '200px', display: 'flex', flexDirection: 'column', gridColumn: 'span 2' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Top Regional Totals</span>
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8px', marginTop: '12px' }}>
                        {regionalGroups.slice(0, 4).map((item) => (
                          <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '0.75rem' }}>
                            <span>{item.label}</span><strong>{Number(item.total).toLocaleString()}</strong>
                          </div>
                        ))}
                        {!regionalGroups.length && <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Regional totals are unavailable for this schema.</span>}
                      </div>
                    </div>
                  </div>
                  {stackedItems.length > 0 && (
                    <div className="glass-card" style={{ padding: '16px' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>
                        {stacked.value_column} by {stacked.region_column} and {stacked.category_column}
                      </span>
                      <div style={{ display: 'grid', gap: '8px', marginTop: '12px' }}>
                        {stackedRegions.map((region) => {
                          const total = stackedItems.filter((item) => item.region === region).reduce((sum, item) => sum + Number(item.value || 0), 0);
                          return (
                            <div key={region} style={{ display: 'grid', gridTemplateColumns: '80px minmax(0, 1fr) 100px', gap: '8px', alignItems: 'center', fontSize: '0.68rem' }}>
                              <strong>{region}</strong>
                              <div style={{ display: 'flex', height: '12px', borderRadius: '3px', overflow: 'hidden', background: 'var(--bg-dark)' }}>
                                {stackedCategories.map((category, index) => {
                                  const value = stackedItems.find((item) => item.region === region && item.category === category)?.value || 0;
                                  return value > 0 ? (
                                    <div key={category} title={`${region} · ${category}: ${Number(value).toLocaleString()}`} style={{ width: `${Number(value) / maxStackedTotal * 100}%`, background: ['var(--neon-cyan)', 'var(--neon-violet)', 'var(--neon-emerald)', 'var(--neon-gold)', '#8C9AAF'][index % 5] }} />
                                  ) : null;
                                })}
                              </div>
                              <span style={{ textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{total.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '10px', fontSize: '0.62rem', color: 'var(--text-secondary)' }}>
                        {stackedCategories.map((category, index) => <span key={category}><i style={{ display: 'inline-block', width: '7px', height: '7px', marginRight: '4px', borderRadius: '2px', background: ['var(--neon-cyan)', 'var(--neon-violet)', 'var(--neon-emerald)', 'var(--neon-gold)', '#8C9AAF'][index % 5] }} />{category}</span>)}
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* PAGE 5: Forecasting & Predictions */}
              {activePage === 5 && (
                <>
                  <div className="grid-cols-2" style={{ gap: '16px' }}>
                    
                    {/* Forecast Control Panel */}
                    <div className="glass-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Dataset Trend Forecast</span>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.75rem' }}>
                        Date column
                        <select className="glass-input" value={forecastDateColumn} onChange={(event) => { setForecastDateColumn(event.target.value); setForecastResult(null); }}>
                          <option value="">Select a date field</option>
                          {dateColumns.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                        </select>
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.75rem' }}>
                        Numeric measure
                        <select className="glass-input" value={forecastTargetColumn} onChange={(event) => { setForecastTargetColumn(event.target.value); setForecastResult(null); }}>
                          <option value="">Select a numeric measure</option>
                          {numericColumns.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                        </select>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem' }}>
                        Forecast periods
                        <select className="glass-input" value={forecastPeriods} onChange={(event) => setForecastPeriods(Number(event.target.value))}>
                          {[1, 3, 6, 12].map((period) => <option key={period} value={period}>{period}</option>)}
                        </select>
                      </label>
                      <button type="button" className="btn-primary" onClick={runForecast} disabled={forecastLoading || !dateColumns.length || !numericColumns.length}>
                        {forecastLoading ? 'Calculating…' : 'Calculate forecast'}
                      </button>
                      {forecastError && <p role="alert" style={{ color: 'var(--neon-red)', fontSize: '0.75rem' }}>{forecastError}</p>}
                      {!dateColumns.length || !numericColumns.length
                        ? <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Forecasting requires a detected date and numeric measure.</p>
                        : <p style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>Holt linear exponential smoothing uses uploaded observations. Forecast intervals are approximate, not guarantees.</p>}
                    </div>

                    {/* Forecast chart from API response */}
                    <div className="glass-card" style={{ padding: '16px', minHeight: '240px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Historical Values & Projection</span>
                      <div style={{ flex: 1, marginTop: '12px', display: 'flex', flexDirection: 'column' }}>
                        <svg viewBox="0 0 200 65" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                          {historyPoints && <polyline points={historyPoints} fill="none" stroke="var(--neon-cyan)" strokeWidth="2" />}
                          {forecastPoints && <polyline points={forecastPoints} fill="none" stroke="var(--neon-gold)" strokeWidth="2.5" strokeDasharray="3 2" />}
                          {!forecastResult && <text x="10" y="35" fill="var(--text-secondary)" fontSize="7">Run a forecast to see dataset-derived projections.</text>}
                        </svg>
                        {forecastResult && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginTop: '8px', fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                            <strong>{forecastResult.target_column} · {forecastResult.frequency} cadence · {forecastResult.method}</strong>
                            {forecastValues.map((item) => (
                              <div key={item.date} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                                <span>{item.date.slice(0, 10)}</span>
                                <span>{Number(item.value).toLocaleString()} ({Number(item.lower).toLocaleString()}–{Number(item.upper).toLocaleString()})</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                  </div>

                  <div className="grid-cols-4" style={{ gap: '12px' }}>
                    {[
                      { label: "Forecast status", val: forecastResult ? "Calculated" : "Not run", desc: "Uses the selected dataset columns" },
                      { label: "Numeric measure", val: forecastResult?.target_column || dataProfile.primaryNumericColumn || "Unavailable", desc: "Selected from uploaded schema" },
                      { label: "Historical points", val: forecastResult ? forecastHistory.length.toLocaleString() : timeSeries.length.toLocaleString(), desc: "Observed values used by the trend model" },
                      { label: "Dataset", val: dataProfile.dataset_id.slice(0, 8), desc: "Current dataset only" }
                    ].map((m, i) => (
                      <div key={i} className="glass-card" style={{ padding: '12px', borderRadius: '8px', textAlign: 'center' }}>
                        <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>{m.label}</span>
                        <div style={{ fontSize: '1rem', fontWeight: 'bold', margin: '2px 0', fontFamily: 'var(--font-mono)', color: 'var(--neon-cyan)' }}>{m.val}</div>
                        <span style={{ fontSize: '0.55rem', color: 'var(--text-muted)' }}>{m.desc}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {/* PAGE 6: AI Insights & Recommendations */}
              {activePage === 6 && (
                <div className="insights-chat-layout" style={{ display: 'grid', gap: '16px' }}>
                  
                  {/* AI Insight Engine Answers */}
                  <div className="glass-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold', borderBottom: '1px solid rgba(17,24,39,0.08)', paddingBottom: '8px' }}>
                      AI Insight Engine Answers
                    </span>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      <input className="glass-input" placeholder="Search insights" value={insightSearch} onChange={(event) => setInsightSearch(event.target.value)} style={{ flex: 1, minWidth: '150px', padding: '7px 10px' }} />
                      <select className="glass-input" value={insightFilter} onChange={(event) => setInsightFilter(event.target.value)} style={{ padding: '7px 10px' }}>
                        {insightCategories.map((category) => <option key={category}>{category}</option>)}
                      </select>
                      <button type="button" className="btn-secondary" onClick={exportInsights} style={{ padding: '7px 10px' }}>Export</button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', maxHeight: '380px' }}>
                      {visibleInsights.length ? visibleInsights.map((item, idx) => (
                        <details key={`${item.category}-${idx}`} style={{ fontSize: '0.8rem', borderLeft: `2px solid ${item.importance === 'High' || item.importance === 'Critical' ? 'var(--neon-red)' : 'var(--neon-cyan)'}`, paddingLeft: '8px' }}>
                          <summary style={{ cursor: 'pointer', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                            {item.title} <span style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>({item.importance})</span>
                          </summary>
                          <p style={{ color: 'var(--text-secondary)', lineHeight: '1.4', margin: '6px 0' }}>{item.explanation}</p>
                          <p style={{ color: 'var(--text-secondary)', lineHeight: '1.4', margin: 0 }}><strong>Next step:</strong> {item.action}</p>
                          <pre style={{ fontSize: '0.65rem', whiteSpace: 'pre-wrap', color: 'var(--text-muted)' }}>{JSON.stringify(item.metric)}</pre>
                          <p style={{ color: 'var(--text-muted)', fontSize: '0.68rem', marginTop: '6px' }}>Evidence is calculated from the uploaded dataset.</p>
                        </details>
                      )) : (
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                          No dataset-supported business insights were found. Add relevant numeric, categorical, customer, region, or date fields to enable more analysis.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Neural Copilot chat */}
                  <div style={{ height: '460px' }}>
                    <DataChat
                      datasetId={dataProfile.dataset_id}
                      filters={activeFilters}
                      worksheet={dataProfile.selected_worksheet}
                    />
                  </div>

                </div>
              )}

            </motion.div>
          </AnimatePresence>

        </div>
      </div>
    </div>
  );
}
