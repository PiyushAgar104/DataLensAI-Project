import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Sparkles, FileText, BarChart3, LineChart, PieChart, MapPin, 
  TrendingUp, HelpCircle, Layers, Database, UserCheck, Settings,
  Cpu, RotateCw, Network, HelpCircle as HelpIcon, ChevronRight
} from 'lucide-react';
import AiNarrator from './AiNarrator';
import PredictivePanel from './PredictivePanel';
import SpatialTwinZone from './SpatialTwinZone';
import VisualizationZone from './VisualizationZone';
import RealTimeMonitoring from './RealTimeMonitoring';
import DataChat from '../components/DataChat';
import { forecastDataset } from '../services/api';

export const getDynamicCategories = (fileName = '') => {
  return [];
};

export const getDynamicQa = (fileName = '', topCatName = '', topCatVal = '') => {
  return [];
};

export default function PowerBiDashboard({ dataProfile, onReset }) {
  const cats = dataProfile?.categoriesDistribution || [];
  const topCat = cats[0] || { label: 'No categorical field', value: 'Unavailable' };
  const groupedInsights = dataProfile?.groupedInsights || [];
  const primaryGroups = groupedInsights
    .filter((item) => item.numericColumn === dataProfile?.primaryNumericColumn && item.column === dataProfile?.primaryCategoryColumn)
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  const regionalGroups = groupedInsights
    .filter((item) => item.numericColumn === dataProfile?.primaryNumericColumn && /region|country|state|city|territory|area/i.test(item.column))
    .sort((a, b) => Number(b.total || 0) - Number(a.total || 0));
  const timeSeries = dataProfile?.time_series || [];
  const insights = dataProfile?.insights || [];

  const getPieChartData = () => {
    if (!cats || cats.length === 0) return [];
    const topCategories = cats.slice(0, 4);
    const remainingPct = Math.max(0, 100 - topCategories.reduce((sum, item) => sum + (Number(item.pct) || 0), 0));
    return remainingPct > 0.01
      ? [...topCategories, {
          label: 'Other / missing records',
          value: `${remainingPct.toFixed(2)}%`,
          pct: remainingPct,
          color: '#6B7280',
        }]
      : topCategories;
  };

  const pieData = getPieChartData();

  const [activePage, setActivePage] = useState(1);
  const [hoveredData, setHoveredData] = useState(null);
  const [activeNode, setActiveNode] = useState(null);
  const [rotationAngle, setRotationAngle] = useState(0);
  const [insightFilter, setInsightFilter] = useState('All');
  const [insightSearch, setInsightSearch] = useState('');
  const dateColumns = dataProfile?.columns.filter((column) => column.type === 'datetime') || [];
  const numericColumns = dataProfile?.columns.filter((column) =>
    column.type === 'numeric' && !/(?:^|[^a-z0-9])(?:id|key|identifier|index|row number)(?:$|[^a-z0-9])/i.test(column.name)
  ) || [];
  const [forecastDateColumn, setForecastDateColumn] = useState(() => dateColumns[0]?.name || '');
  const [forecastTargetColumn, setForecastTargetColumn] = useState(() => dataProfile?.primaryNumericColumn || numericColumns[0]?.name || '');
  const [forecastPeriods, setForecastPeriods] = useState(3);
  const [forecastResult, setForecastResult] = useState(null);
  const [forecastError, setForecastError] = useState('');
  const [forecastLoading, setForecastLoading] = useState(false);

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
      }));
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

  // Auto rotate clusters
  useEffect(() => {
    const timer = setInterval(() => {
      setRotationAngle(prev => (prev + 0.5) % 360);
    }, 50);
    return () => clearInterval(timer);
  }, []);

  const project3D = (x, y, z) => {
    const rad = (rotationAngle * Math.PI) / 180;
    const rotX = x * Math.cos(rad) - z * Math.sin(rad);
    const rotZ = x * Math.sin(rad) + z * Math.cos(rad);
    const perspective = 300;
    const scale = perspective / (perspective + rotZ);
    return { x: 200 + rotX * scale, y: 100 + y * scale, depth: rotZ };
  };

  const clusterPoints = [
    ...Array.from({ length: 12 }, (_, i) => ({ x: Math.sin(i)*25, y: Math.cos(i)*25, z: (i%3-1)*15, color: 'var(--neon-cyan)' })),
    ...Array.from({ length: 12 }, (_, i) => ({ x: 80 + Math.sin(i)*20, y: 30 + Math.cos(i)*20, z: -40 + (i%3-1)*10, color: 'var(--neon-gold)' })),
    ...Array.from({ length: 8 }, (_, i) => ({ x: -70 + Math.sin(i)*18, y: -40 + Math.cos(i)*18, z: 30 + (i%3-1)*12, color: 'var(--neon-violet)' })),
  ];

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
    return [
      { id: 1, label: "Primary Numeric Total", value: realKpi?.primaryTotal ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-cyan)' },
      { id: 2, label: "Profit Total", value: realKpi?.totalProfit ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-violet)' },
      { id: 3, label: "Rows", value: realKpi?.totalOrders ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-gold)' },
      { id: 4, label: "Unique Customers", value: realKpi?.totalCustomers ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-cyan)' },
      { id: 5, label: "Growth Rate", value: realKpi?.growthRate ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-violet)' },
      { id: 6, label: "Numeric Mean", value: realKpi?.avgOrderValue ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-cyan)' },
      { id: 7, label: "Conversion Rate", value: realKpi?.conversionRate ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-gold)' },
      { id: 8, label: "Forecast Accuracy", value: realKpi?.forecastAccuracy ?? "Unavailable", change: null, sparkline: [], color: 'var(--neon-cyan)' }
    ];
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
              <span style={{ fontSize: '0.62rem', padding: '1px 4px', borderRadius: '3px', background: 'rgba(91, 127, 255, 0.15)', color: 'var(--neon-cyan)', fontWeight: 'bold' }}>
                {col.type}
              </span>
            </div>
          ))}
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
      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '16px', minHeight: '600px' }}>
        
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
                          <span>{kpi.label.toUpperCase()}</span>
                          <span style={{ color: kpi.color }}>●</span>
                        </div>
                        <div style={{ fontSize: '1.2rem', fontWeight: 'bold', margin: '4px 0', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>
                          {kpi.value}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.65rem' }}>
                          <span style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>{kpi.change || 'Actual dataset value'}</span>
                          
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
                  <div className="glass-card" style={{ padding: '16px 20px', borderRadius: '16px', background: 'rgba(91, 127, 255, 0.05)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                      <Sparkles size={14} className="glow-cyan" />
                      <span style={{ fontSize: '0.75rem', fontWeight: 'bold', color: 'var(--neon-gold)', fontFamily: 'var(--font-mono)' }}>AUTOGENERATED REPORT SUMMARY</span>
                    </div>
                    <p style={{ fontSize: '0.88rem', lineHeight: '1.5', color: 'var(--text-secondary)' }}>
                      <strong>Executive Summary:</strong> {dataProfile.rows.toLocaleString()} rows and {dataProfile.columns_count} columns were profiled. Missing cells: {dataProfile.missing_cells.toLocaleString()}; duplicate rows: {dataProfile.duplicate_rows.toLocaleString()}. Forecasts remain unavailable unless the uploaded data contains sufficient time-series observations.
                    </p>
                  </div>

                  {/* Main Overview Graphics */}
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr', gap: '16px' }}>
                    <div className="glass-card" style={{ padding: '16px', height: '240px', display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Primary Data Trend Line</span>
                      <div style={{ flex: 1, marginTop: '12px' }}>
                        <svg viewBox="0 0 200 65" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                          {timeSeries.length > 1 ? (
                            <polyline
                              points={timeSeries.map((point, index) => {
                                const max = Math.max(...timeSeries.map((item) => Number(item.value) || 0));
                                const min = Math.min(...timeSeries.map((item) => Number(item.value) || 0));
                                const x = 10 + (index / (timeSeries.length - 1)) * 180;
                                const y = 55 - (((Number(point.value) || 0) - min) / Math.max(max - min, 1)) * 50;
                                return `${x},${y}`;
                              }).join(' ')}
                              fill="none"
                              stroke="var(--neon-cyan)"
                              strokeWidth="2.5"
                            />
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
                          {primaryGroups.slice(0, 5).map((item, index) => (
                            <div key={`${item.column}-${item.label}`} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '0.75rem' }}>
                              <span><strong>{index === 0 ? 'Top: ' : ''}{item.label}</strong> ({item.column})</span>
                              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--neon-cyan)' }}>{Number(item.total).toLocaleString()}</span>
                            </div>
                          ))}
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
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>Category Share of Records</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginTop: '12px', flex: 1 }}>
                        <div style={{ height: '100px', width: '100px', position: 'relative', flexShrink: 0 }}>
                          <svg viewBox="0 0 36 36" style={{ width: '100%', height: '100%' }}>
                            <circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="4" />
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
                                    strokeWidth="4"
                                    strokeDasharray={`${pct} 100`}
                                    strokeDashoffset={offset}
                                  />
                                );
                              });
                            })()}
                          </svg>
                          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', fontSize: '0.65rem', fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>SHARE</div>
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
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '10px', justifyContent: 'center', marginTop: '12px' }}>
                        {regionalGroups.slice(0, 5).map((reg, i) => (
                          <div key={i} style={{ display: 'flex', justifyItems: 'center', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: ['var(--neon-cyan)', 'var(--neon-violet)', 'var(--neon-gold)'][i % 3] }} />
                              <span style={{ fontWeight: 'bold' }}>{reg.label}</span>
                            </div>
                            <div style={{ display: 'flex', gap: '16px', fontFamily: 'var(--font-mono)' }}>
                              <span>{Number(reg.total).toLocaleString()}</span>
                              <span style={{ color: 'var(--neon-cyan)' }}>{reg.column}</span>
                            </div>
                          </div>
                        ))}
                        {!regionalGroups.length && <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>No grouped numeric totals are available for a detected geographic field.</span>}
                      </div>
                    </div>

                  </div>

                  <div className="grid-cols-3" style={{ gap: '16px' }}>
                    {/* Numeric correlations */}
                    <div className="glass-card" style={{ padding: '16px', height: '200px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 'bold', alignSelf: 'flex-start' }}>Correlations with {dataProfile.primaryNumericColumn || 'primary measure'}</span>
                      <div style={{ width: '100%', marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px', overflowY: 'auto' }}>
                        {Object.entries(dataProfile.correlation?.[dataProfile.primaryNumericColumn] || {})
                          .filter(([column]) => column !== dataProfile.primaryNumericColumn)
                          .sort((a, b) => Math.abs(Number(b[1])) - Math.abs(Number(a[1])))
                          .slice(0, 4)
                          .map(([column, value]) => (
                            <div key={column} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                              <span>{column}</span><strong>{Number(value).toFixed(3)}</strong>
                            </div>
                          ))}
                        {!Object.keys(dataProfile.correlation?.[dataProfile.primaryNumericColumn] || {}).some((column) => column !== dataProfile.primaryNumericColumn) && (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>At least two numeric measures are needed for correlations.</span>
                        )}
                      </div>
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
                        : <p style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>Linear regression over uploaded observations; intervals are estimates, not guarantees.</p>}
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
                            <strong>{forecastResult.target_column} · {forecastResult.frequency} cadence</strong>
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
                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '16px' }}>
                  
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
                    <DataChat datasetId={dataProfile.dataset_id} />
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
