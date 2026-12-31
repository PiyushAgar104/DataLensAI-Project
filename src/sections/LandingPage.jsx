
import React from 'react';
import { motion } from 'framer-motion';
import { Sparkles, ArrowRight, Play, Check, Database } from 'lucide-react';
import UploadSection from '../components/UploadSection';
import LiveFlowVisual from '../components/LiveFlowVisual';
import { ANALYSIS_LIMIT } from '../services/analysisUsage';

const TRUST_BADGES = [
  'CSV and Excel support',
  'Calculated from your dataset',
  'No account required',
  'Five analyses per browser'
];

const FEATURES = [
  { title: 'CSV and Excel uploads', desc: 'Analyze CSV, XLS, or XLSX files and select a worksheet when available.' },
  { title: 'Dataset preview', desc: 'Review source rows and detected column types before exploring results.' },
  { title: 'Data profiling', desc: 'See row counts, missing values, duplicates, summaries, and correlations.' },
  { title: 'Calculated KPIs', desc: 'Show relevant totals and averages only when the uploaded columns support them.' },
  { title: 'Category analysis', desc: 'Compare products, categories, and other groups using actual records.' },
  { title: 'Regional analysis', desc: 'Compare regional performance when geographic fields are present.' },
  { title: 'Trend charts', desc: 'Explore date-based patterns when the dataset includes usable dates.' },
  { title: 'Interactive charts', desc: 'View supported distributions, comparisons, and numerical relationships.' },
  { title: 'Dataset insights', desc: 'Review findings tied to calculated values in the current dataset.' },
  { title: 'Data Copilot', desc: 'Ask questions and receive answers grounded in uploaded data.' },
  { title: 'Forecasting', desc: 'Project a selected metric only when sufficient dated observations exist.' },
  { title: 'Filters', desc: 'Narrow supported profiles and results by relevant dataset fields.' },
  { title: 'Data quality', desc: 'Identify missing cells and duplicate rows without modifying source data.' },
  { title: 'Correlation analysis', desc: 'Inspect relationships between numeric columns when available.' },
  { title: 'Browser usage limit', desc: 'Track up to five successful analyses in this browser.' }
];

const WORKFLOW_STEPS = [
  { step: '01', title: 'Upload Data', desc: 'Select a supported CSV or Excel file to begin.' },
  { step: '02', title: 'Profile Data', desc: 'Review detected columns, missing values, duplicates, and summaries.' },
  { step: '03', title: 'Explore Trends', desc: 'Use charts and filters that match the uploaded data.' },
  { step: '04', title: 'Ask Questions', desc: 'Get evidence-backed answers and forecasts when the data supports them.' }
];

const CAPABILITY_HIGHLIGHTS = [
  { name: 'Data quality', role: 'Profile', text: 'Inspect detected types, missing cells, duplicates, and numeric summaries before drawing conclusions.' },
  { name: 'Business metrics', role: 'Calculate', text: 'View revenue, profit, order, and quantity metrics only when matching fields are available.' },
  { name: 'Dataset Copilot', role: 'Ask', text: 'Explore the uploaded records with answers that include supporting values and acknowledge unavailable data.' }
];

export default function LandingPage({
  user,
  onEnterDemo,
  onStartIngest,
  onUploadComplete,
  onUploadStart,
  analysisCount = 0,
  usageReady = false,
  usageError = '',
  onUsageChange,
}) {
  const userName =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.user_metadata?.display_name ||
    user?.email?.split('@')[0] ||
    'User';

  return (
    <div style={{ width: '100%' }}>

      {/* Header */}
      <header
        className="glass-card"
        style={{
          position: 'fixed',
          top: '20px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '90%',
          maxWidth: '1200px',
          padding: '14px 28px',
          zIndex: 100,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderRadius: '16px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-glow)',
          boxShadow: '0 8px 32px 0 rgba(15, 23, 42, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ width: '10px', height: '10px', background: 'var(--neon-cyan)', boxShadow: '0 0 8px var(--neon-cyan-glow)', borderRadius: '50%' }} />
          <div>
            <h1 style={{ fontSize: '1.05rem', fontWeight: 'bold', letterSpacing: '0.08em', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>DataLensAI</h1>
            <span style={{ display: 'block', marginTop: '2px', color: 'var(--text-muted)', fontSize: '0.62rem', letterSpacing: '0.02em' }}>Created by Piyush Agar</span>
          </div>
        </div>

        <nav style={{ display: 'flex', gap: '24px', fontSize: '0.82rem', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.05em' }} className="nav-menu">
          <a href="#how-it-works" style={{ color: 'var(--text-secondary)', textDecoration: 'none', transition: 'color 0.15s' }}>Workflow</a>
          <a href="#features" style={{ color: 'var(--text-secondary)', textDecoration: 'none', transition: 'color 0.15s' }}>Capabilities</a>
          <a href="#upload" style={{ color: 'var(--text-secondary)', textDecoration: 'none', transition: 'color 0.15s' }}>Upload</a>
        </nav>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button onClick={onEnterDemo} className="btn-primary" style={{ padding: '10px 20px', fontSize: '0.8rem', borderRadius: '8px' }}>Go to upload</button>
        </div>
      </header>

      {/* Hero */}
      <section
        style={{
          minHeight: '100vh',
          paddingTop: '150px',
          paddingBottom: '60px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        <div className="landing-container" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', alignItems: 'center', gap: '40px', textAlign: 'left', minHeight: '80vh' }}>

          {/* Left info */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6 }}
            style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
          >
            {user && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  marginBottom: '4px',
                }}
              >
                <span
                  style={{
                    color: 'var(--primary)',
                    fontSize: '1.05rem',
                    fontWeight: '700',
                  }}
                >
                  Welcome, {userName}!
                </span>

                <span
                  style={{
                    color: 'var(--text-secondary)',
                    fontSize: '0.78rem',
                  }}
                >
                  {user.email}
                </span>
              </div>
            )}

            <div style={{ display: 'inline-flex', alignSelf: 'flex-start', padding: '6px 12px', borderRadius: '20px', background: 'rgba(101, 88, 232, 0.08)', border: '1px solid rgba(101, 88, 232, 0.18)', color: 'var(--primary)', fontSize: '0.75rem', fontWeight: 'bold', letterSpacing: '0.08em', fontFamily: 'var(--font-mono)' }}>
              <Sparkles size={12} style={{ marginRight: '6px' }} />
              <span>BUSINESS DATA INTELLIGENCE</span>
            </div>

            <h2 style={{ fontSize: '3rem', fontWeight: '900', lineHeight: '1.15', color: 'var(--text-primary)' }}>
              Transform Raw Data Into Intelligent Insights
            </h2>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: '1.6', maxWidth: '480px' }}>
              Upload CSV or Excel files. DataLensAI profiles the actual records and surfaces patterns supported by the selected dataset.
            </p>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button onClick={onStartIngest} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', borderRadius: '8px' }}>
                <span>Ingest Dataset</span>
                <ArrowRight size={14} />
              </button>
              <button onClick={onEnterDemo} className="btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', borderRadius: '8px' }}>
                <Play size={12} fill="var(--primary)" stroke="none" />
                <span>See how it works</span>
              </button>
            </div>

            {/* Badges */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', marginTop: '16px' }}>
              {TRUST_BADGES.map((badge, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  <Check size={12} className="glow-cyan" />
                  <span>{badge}</span>
                </div>
              ))}
            </div>
          </motion.div>

          {/* Right visual floating mock */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8 }}
            style={{ position: 'relative', height: '380px', width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center' }}
          >
            <motion.div
              className="glass-card"
              style={{
                width: '95%',
                height: '320px',
                borderRadius: '16px',
                padding: '20px',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-glow)',
                boxShadow: '0 10px 24px rgba(32, 35, 56, 0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                position: 'relative'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(17,24,39,0.08)', paddingBottom: '8px' }}>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--neon-red)' }} />
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--neon-gold)' }} />
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--neon-cyan)' }} />
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>DATALENSAI_MONITOR_SYS</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px', flex: 1 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div className="glass-card" style={{ padding: '8px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: '8px', fontSize: '0.65rem', border: '1px solid rgba(255, 255, 255, 0.15)' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>REVENUE</span>
                      <div style={{ fontSize: '0.7rem', fontWeight: 'bold', marginTop: '4px', color: 'var(--text-primary)' }}>Calculated after upload</div>
                    </div>
                    <div className="glass-card" style={{ padding: '8px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: '8px', fontSize: '0.65rem', border: '1px solid rgba(255, 255, 255, 0.15)' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>ORDERS</span>
                      <div style={{ fontSize: '0.7rem', fontWeight: 'bold', marginTop: '4px', color: 'var(--text-primary)' }}>Calculated after upload</div>
                    </div>
                  </div>
                  <div className="glass-card" style={{ flex: 1, padding: '8px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: '8px', display: 'flex', flexDirection: 'column', border: '1px solid rgba(255, 255, 255, 0.15)' }}>
                    <span style={{ fontSize: '0.6rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Charts from your data</span>
                    <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: 'var(--text-secondary)', fontSize: '0.7rem', textAlign: 'center' }}>
                      Trends appear when supported by your columns.
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div className="glass-card" style={{ flex: 1, padding: '8px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: '8px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(255, 255, 255, 0.15)' }}>
                    <Database size={22} style={{ color: 'var(--primary)' }} />
                    <span style={{ fontSize: '0.62rem', color: 'var(--text-secondary)', marginTop: '8px', textAlign: 'center' }}>Data quality and column types</span>
                  </div>
                  <div className="glass-card" style={{ padding: '8px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: '8px', fontSize: '0.55rem', display: 'flex', flexDirection: 'column', gap: '2px', border: '1px solid rgba(255, 255, 255, 0.15)' }}>
                    <div><span style={{ color: 'var(--primary)' }}>●</span> No account required</div>
                    <div><span style={{ color: 'var(--primary)' }}>●</span> Actual data only</div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Smaller secondary floating cards */}
            <motion.div
              className="glass-card"
              style={{
                position: 'absolute',
                bottom: '10px',
                right: '-10px',
                width: '200px',
                padding: '12px',
                background: 'var(--bg-card)',
                border: '1px solid var(--neon-gold)',
                boxShadow: '0 8px 24px rgba(255, 184, 107, 0.2)',
                borderRadius: '12px',
                zIndex: 10
              }}
            >
              <div style={{ fontSize: '0.65rem', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>DATA-GROUNDED INSIGHTS</div>
              <p style={{ fontSize: '0.72rem', marginTop: '4px', lineHeight: '1.3' }}>Insights are calculated from the file you upload.</p>
            </motion.div>
          </motion.div>

        </div>
      </section>

      {/* Upload */}
      <section id="upload" style={{ padding: '60px 0', background: 'rgba(255, 255, 255, 0.02)', borderTop: '1px solid var(--border-glow)', borderBottom: '1px solid var(--border-glow)' }}>
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '30px' }}>
            <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>
              Data Ingestion Channel
            </span>
            <h3 style={{ fontSize: '1.8rem', fontWeight: 'bold' }}>Ingest Your Dataset</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '6px' }}>
              {usageReady
                ? `${Math.max(0, ANALYSIS_LIMIT - analysisCount)} of ${ANALYSIS_LIMIT} analyses remaining`
                : 'Checking available analyses…'}
            </p>
          </div>
          <UploadSection
            onUploadComplete={onUploadComplete}
            onUploadStart={onUploadStart}
            analysisCount={analysisCount}
            usageReady={usageReady}
            usageError={usageError}
            onUsageChange={onUsageChange}
          />
        </div>
      </section>

      {/* Workflow */}
      <section id="how-it-works" style={{ padding: '80px 0' }}>
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '50px' }}>
            <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--neon-cyan)', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>
              Core Pipeline Workflow
            </span>
            <h3 style={{ fontSize: '2rem', fontWeight: 'bold' }}>How DataLensAI Operates</h3>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '20px' }}>
            {WORKFLOW_STEPS.map((step, idx) => (
              <motion.div
                key={idx}
                className="glass-card"
                style={{ padding: '24px', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}
              >
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.6rem', fontWeight: 'bold', color: 'var(--neon-cyan)', opacity: 0.35 }}>
                  {step.step}
                </div>
                <h4 style={{ fontSize: '1rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--neon-gold)' }}>{step.title}</h4>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', lineHeight: '1.4' }}>{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Pipeline Flow */}
      <section style={{ padding: '60px 0' }}>
        <div className="landing-container">
          <LiveFlowVisual />
        </div>
      </section>

      {/* Capabilities list */}
      <section id="features" style={{ padding: '80px 0', background: 'rgba(255, 255, 255, 0.02)', borderTop: '1px solid var(--border-glow)' }}>
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '50px' }}>
            <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--neon-gold)', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>
              Terminal Capabilities
            </span>
            <h3 style={{ fontSize: '2rem', fontWeight: 'bold' }}>DataLensAI Engine Features</h3>
          </div>

          <div className="grid-cols-3" style={{ gap: '16px' }}>
            {FEATURES.map((feat, idx) => (
              <div
                key={idx}
                className="glass-card"
                style={{ padding: '20px', borderRadius: '12px', borderLeft: '3px solid var(--neon-cyan)' }}
              >
                <h4 style={{ fontSize: '0.9rem', fontWeight: 'bold', marginBottom: '4px', textTransform: 'uppercase', color: 'var(--text-primary)' }}>{feat.title}</h4>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', lineHeight: '1.4' }}>{feat.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capability highlights */}
      <section style={{ padding: '80px 0' }}>
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '50px' }}>
            <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>
              Data-Led Analysis
            </span>
            <h3 style={{ fontSize: '2rem', fontWeight: 'bold' }}>Explore your data with confidence</h3>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '20px' }}>
            {CAPABILITY_HIGHLIGHTS.map((highlight, idx) => (
              <div
                key={idx}
                className="glass-card"
                style={{ padding: '24px', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}
              >
                <div style={{ fontSize: '0.68rem', color: 'var(--primary)', fontWeight: 'bold', letterSpacing: '0.08em' }}>
                  {highlight.role.toUpperCase()}
                </div>
                <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', fontWeight: 'bold' }}>
                  {highlight.name}
                </h4>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', lineHeight: '1.4' }}>
                  {highlight.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ padding: '60px 0 30px 0', borderTop: '1px solid var(--border-glow)', background: 'transparent' }}>
        <div className="landing-container" style={{ display: 'grid', gridTemplateColumns: '2fr repeat(4, 1fr)', gap: '30px', width: '100%', textAlign: 'left', marginBottom: '30px' }}>
          <div>
            <h1 style={{ fontSize: '1.1rem', fontWeight: 'bold', marginBottom: '12px', letterSpacing: '0.05em', fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>DATALENSAI</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', lineHeight: '1.4', maxWidth: '240px' }}>
              Analyze CSV and Excel datasets with source-grounded summaries, charts, and insights.
            </p>
          </div>
          {['Product', 'Terminals', 'Documentation', 'Resources'].map((colTitle, idx) => (
            <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--text-primary)' }}>{colTitle}</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.75rem' }}>
                <a href="#how-it-works" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>Features</a>
                <a href="#features" style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}>API Terminals</a>
              </div>
            </div>
          ))}
        </div>

        <div className="landing-container" style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-glow)', paddingTop: '16px', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
          <span>© 2026 DataLensAI — Owned by Piyush Agar</span>
          <span>Created by Piyush Agar</span>
        </div>
      </footer>

    </div>
  );
}
