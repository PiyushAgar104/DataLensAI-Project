
import React from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  ArrowRight,
  Play,
  Check,
  Database,
  UserCircle,
  CreditCard,
  ShieldCheck
} from 'lucide-react';

import UploadSection from '../components/UploadSection';
import LiveFlowVisual from '../components/LiveFlowVisual';
import { ANALYSIS_LIMIT } from '../services/analysisUsage';

const TRUST_BADGES = [
  'CSV and Excel support',
  'Insights calculated from your data',
  'Secure user accounts',
  'Personal analysis dashboard'
];

const FEATURES = [
  { title: 'CSV and Excel uploads', desc: 'Analyze CSV, XLS, or XLSX files and select a worksheet when available.' },
  { title: 'Dataset preview', desc: 'Review source rows and detected column types before exploring results.' },
  { title: 'Data profiling', desc: 'See row counts, missing values, duplicates, summaries, and correlations.' },
  { title: 'Calculated KPIs', desc: 'Show relevant totals and averages when uploaded columns support them.' },
  { title: 'Category analysis', desc: 'Compare products, categories, and other groups using actual records.' },
  { title: 'Regional analysis', desc: 'Compare regional performance when geographic fields are present.' },
  { title: 'Trend charts', desc: 'Explore date-based patterns when the dataset includes usable dates.' },
  { title: 'Interactive charts', desc: 'View supported distributions, comparisons, and numerical relationships.' },
  { title: 'Dataset insights', desc: 'Review findings tied to calculated values in your dataset.' },
  { title: 'Data Copilot', desc: 'Ask questions and receive answers grounded in uploaded data.' },
  { title: 'Forecasting', desc: 'Project selected metrics when sufficient dated observations exist.' },
  { title: 'Filters', desc: 'Narrow supported profiles and results by relevant dataset fields.' },
  { title: 'Data quality', desc: 'Identify missing cells and duplicate rows without modifying source data.' },
  { title: 'Correlation analysis', desc: 'Inspect relationships between numeric columns when available.' },
  { title: 'Account-based usage', desc: 'Track your analysis usage and subscription plan from your account.' }
];

const WORKFLOW_STEPS = [
  { step: '01', title: 'Upload Data', desc: 'Select a supported CSV or Excel file to begin.' },
  { step: '02', title: 'Profile Data', desc: 'Review detected columns, missing values, duplicates, and summaries.' },
  { step: '03', title: 'Explore Trends', desc: 'Use charts and filters that match your uploaded data.' },
  { step: '04', title: 'Ask Questions', desc: 'Get evidence-backed answers and forecasts when supported by your data.' }
];

const CAPABILITY_HIGHLIGHTS = [
  {
    name: 'Data quality',
    role: 'Profile',
    text: 'Inspect detected types, missing cells, duplicates, and numeric summaries before drawing conclusions.'
  },
  {
    name: 'Business metrics',
    role: 'Calculate',
    text: 'View revenue, profit, order, and quantity metrics when matching fields are available.'
  },
  {
    name: 'Dataset Copilot',
    role: 'Ask',
    text: 'Explore uploaded records with answers that include supporting values.'
  }
];

export default function LandingPage({
  user,
  onOpenBilling,
  onEnterDemo,
  onStartIngest,
  onUploadComplete,
  onUploadStart,
  analysisCount = 0,
  usageLimit = ANALYSIS_LIMIT,
  plan = 'free',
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

  const remainingAnalyses = Math.max(0, usageLimit - analysisCount);

  const scrollTo = (id) => {
    document.getElementById(id)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  };

  const sectionStyle = {
    maxWidth: '1200px',
    width: '90%',
    margin: '0 auto'
  };

  const cardStyle = {
    background: 'var(--bg-card)',
    border: '1px solid var(--border-glow)',
    borderRadius: '18px',
    boxShadow: '0 12px 35px rgba(15, 23, 42, 0.045)'
  };

  return (
    <div style={{ width: '100%', overflow: 'hidden' }}>

      {/* NAVIGATION */}
      <header
        className="glass-card"
        style={{
          position: 'fixed',
          top: '14px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '92%',
          maxWidth: '1200px',
          padding: '13px 22px',
          zIndex: 100,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '15px',
          borderRadius: '16px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-glow)',
          boxShadow: '0 8px 32px rgba(15, 23, 42, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              background: 'rgba(101, 88, 232, 0.12)',
              display: 'grid',
              placeItems: 'center'
            }}
          >
            <Database size={19} color="var(--primary)" />
          </div>

          <div>
            <h1 style={{
              fontSize: '1rem',
              fontWeight: '800',
              letterSpacing: '-0.03em',
              color: 'var(--text-primary)'
            }}>
              DataLensAI
            </h1>
            <span style={{
              display: 'block',
              marginTop: '2px',
              color: 'var(--text-muted)',
              fontSize: '0.62rem'
            }}>
              Created by Piyush Agar
            </span>
          </div>
        </div>

        <nav
          className="nav-menu"
          style={{
            display: 'flex',
            gap: '22px',
            fontSize: '0.78rem',
            fontWeight: '600',
            alignItems: 'center'
          }}
        >
          {[
            ['Workflow', 'how-it-works'],
            ['Features', 'features'],
            ['Upload', 'upload'],
            ['Pricing', 'pricing']
          ].map(([label, id]) => (
            <a
              key={id}
              href={`#${id}`}
              style={{
                color: 'var(--text-secondary)',
                textDecoration: 'none'
              }}
            >
              {label}
            </a>
          ))}
        </nav>

        <div style={{ display: 'flex', gap: '9px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={onOpenBilling}
            className="btn-secondary"
            style={{
              padding: '10px 14px',
              fontSize: '0.78rem',
              borderRadius: '9px',
            }}
          >
            Plans & billing
          </button>
          <button
            onClick={() => scrollTo('upload')}
            className="btn-primary"
            style={{
              padding: '10px 16px',
              fontSize: '0.78rem',
              borderRadius: '9px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            Go to upload <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* HERO */}
      <section
        style={{
          minHeight: '90vh',
          paddingTop: '135px',
          paddingBottom: '65px',
          display: 'flex',
          alignItems: 'center',
          position: 'relative'
        }}
      >
        <div
          className="landing-container"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            alignItems: 'center',
            gap: '45px',
            textAlign: 'left'
          }}
        >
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
                  alignItems: 'center',
                  gap: '11px',
                  padding: '12px 15px',
                  borderRadius: '12px',
                  background: 'rgba(101, 88, 232, 0.07)',
                  border: '1px solid rgba(101, 88, 232, 0.14)',
                  width: 'fit-content'
                }}
              >
                <UserCircle size={25} color="var(--primary)" />

                <div>
                  <div style={{
                    color: 'var(--primary)',
                    fontSize: '0.92rem',
                    fontWeight: '700'
                  }}>
                    Welcome, {userName}!
                  </div>
                  <div style={{
                    color: 'var(--text-secondary)',
                    fontSize: '0.73rem'
                  }}>
                    {user.email}
                  </div>
                </div>
              </div>
            )}

            <div
              style={{
                display: 'inline-flex',
                alignSelf: 'flex-start',
                padding: '7px 13px',
                borderRadius: '30px',
                background: 'rgba(101, 88, 232, 0.08)',
                border: '1px solid rgba(101, 88, 232, 0.18)',
                color: 'var(--primary)',
                fontSize: '0.72rem',
                fontWeight: 'bold',
                letterSpacing: '0.07em',
                alignItems: 'center'
              }}
            >
              <Sparkles size={13} style={{ marginRight: '7px' }} />
              BUSINESS DATA INTELLIGENCE
            </div>

            <h2 style={{
              fontSize: 'clamp(2.3rem, 4.5vw, 3.5rem)',
              fontWeight: '900',
              lineHeight: '1.12',
              letterSpacing: '-0.045em',
              color: 'var(--text-primary)'
            }}>
              Transform Raw Data Into{' '}
              <span style={{ color: 'var(--primary)' }}>
                Intelligent Insights
              </span>
            </h2>

            <p style={{
              color: 'var(--text-secondary)',
              fontSize: '0.98rem',
              lineHeight: '1.75',
              maxWidth: '490px'
            }}>
              Upload CSV or Excel files. DataLensAI profiles your actual
              records and transforms complex datasets into clear,
              actionable business insights.
            </p>

            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <button
                onClick={onStartIngest}
                className="btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.85rem',
                  borderRadius: '9px',
                  padding: '12px 19px'
                }}
              >
                Ingest Dataset <ArrowRight size={15} />
              </button>

              <button
                onClick={onEnterDemo}
                className="btn-secondary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.85rem',
                  borderRadius: '9px',
                  padding: '12px 19px'
                }}
              >
                <Play size={13} /> See how it works
              </button>
            </div>

            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '15px',
              marginTop: '10px'
            }}>
              {TRUST_BADGES.map((badge) => (
                <div
                  key={badge}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)'
                  }}
                >
                  <Check size={13} color="var(--primary)" />
                  {badge}
                </div>
              ))}
            </div>
          </motion.div>

          {/* PRODUCT PREVIEW */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8 }}
            style={{
              position: 'relative',
              minHeight: '390px',
              width: '100%',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center'
            }}
          >
            <div
              className="glass-card"
              style={{
                ...cardStyle,
                width: '100%',
                minHeight: '320px',
                padding: '23px',
                display: 'flex',
                flexDirection: 'column',
                gap: '17px'
              }}
            >
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingBottom: '13px',
                borderBottom: '1px solid var(--border-glow)'
              }}>
                <div style={{ fontWeight: '800', color: 'var(--text-primary)' }}>
                  Analytics Overview
                </div>
                <span style={{
                  fontSize: '0.68rem',
                  padding: '6px 10px',
                  borderRadius: '20px',
                  background: 'rgba(16,185,129,0.10)',
                  color: '#059669'
                }}>
                  Live preview
                </span>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px'
              }}>
                {['Revenue', 'Orders'].map((item) => (
                  <div
                    key={item}
                    style={{
                      padding: '16px',
                      borderRadius: '12px',
                      background: 'rgba(101, 88, 232, 0.055)',
                      border: '1px solid var(--border-glow)'
                    }}
                  >
                    <div style={{
                      color: 'var(--text-secondary)',
                      fontSize: '0.75rem'
                    }}>
                      {item}
                    </div>
                    <div style={{
                      fontSize: '0.9rem',
                      fontWeight: '700',
                      marginTop: '9px',
                      color: 'var(--text-primary)'
                    }}>
                      Calculated after upload
                    </div>
                  </div>
                ))}
              </div>

              <div style={{
                flex: 1,
                padding: '17px',
                borderRadius: '12px',
                border: '1px solid var(--border-glow)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                gap: '12px',
                minHeight: '120px'
              }}>
                <Database size={32} color="var(--primary)" />
                <div style={{
                  fontSize: '0.82rem',
                  color: 'var(--text-secondary)',
                  textAlign: 'center'
                }}>
                  Interactive charts and insights generated from your dataset
                </div>
              </div>
            </div>

            <motion.div
              animate={{ y: [0, -7, 0] }}
              transition={{ duration: 4, repeat: Infinity }}
              style={{
                ...cardStyle,
                position: 'absolute',
                bottom: '-8px',
                right: '-12px',
                padding: '15px',
                width: '210px',
                zIndex: 2
              }}
            >
              <div style={{
                fontSize: '0.7rem',
                color: 'var(--primary)',
                fontWeight: '800'
              }}>
                <ShieldCheck size={14} style={{
                  display: 'inline',
                  verticalAlign: 'middle',
                  marginRight: '5px'
                }} />
                DATA-GROUNDED INSIGHTS
              </div>
              <p style={{
                fontSize: '0.75rem',
                marginTop: '7px',
                color: 'var(--text-secondary)',
                lineHeight: '1.5'
              }}>
                Every insight is based on the dataset you upload.
              </p>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* UPLOAD */}
      <section
        id="upload"
        style={{
          padding: '75px 0',
          background: 'rgba(255,255,255,0.025)',
          borderTop: '1px solid var(--border-glow)',
          borderBottom: '1px solid var(--border-glow)',
          scrollMarginTop: '90px'
        }}
      >
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <span style={{
              fontSize: '0.73rem',
              textTransform: 'uppercase',
              color: 'var(--primary)',
              fontWeight: 'bold',
              letterSpacing: '0.08em'
            }}>
              Data Ingestion
            </span>

            <h3 style={{
              fontSize: '2rem',
              fontWeight: '800',
              marginTop: '8px'
            }}>
              Ingest Your Dataset
            </h3>

            <p style={{
              color: 'var(--text-secondary)',
              fontSize: '0.8rem',
              marginTop: '9px'
            }}>
              {usageReady
                ? `${remainingAnalyses} of ${usageLimit} monthly analyses remaining · ${plan.toUpperCase()}`
                : 'Checking available analyses…'}
            </p>

            {usageError && (
              <p style={{
                color: '#dc6464',
                fontSize: '0.78rem',
                marginTop: '8px'
              }}>
                {usageError}
              </p>
            )}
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

      {/* WORKFLOW */}
      <section
        id="how-it-works"
        style={{ padding: '85px 0', scrollMarginTop: '90px' }}
      >
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '48px' }}>
            <span style={{
              fontSize: '0.73rem',
              textTransform: 'uppercase',
              color: 'var(--primary)',
              fontWeight: 'bold',
              letterSpacing: '0.08em'
            }}>
              Simple Workflow
            </span>

            <h3 style={{
              fontSize: '2rem',
              fontWeight: '800',
              marginTop: '9px'
            }}>
              How DataLensAI Works
            </h3>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '18px'
          }}>
            {WORKFLOW_STEPS.map((step) => (
              <motion.div
                key={step.step}
                whileHover={{ y: -5 }}
                className="glass-card"
                style={{
                  ...cardStyle,
                  padding: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}
              >
                <div style={{
                  fontSize: '1.6rem',
                  fontWeight: '900',
                  color: 'var(--primary)',
                  opacity: 0.55
                }}>
                  {step.step}
                </div>

                <h4 style={{
                  fontSize: '0.95rem',
                  fontWeight: '800',
                  color: 'var(--text-primary)'
                }}>
                  {step.title}
                </h4>

                <p style={{
                  color: 'var(--text-secondary)',
                  fontSize: '0.82rem',
                  lineHeight: '1.6'
                }}>
                  {step.desc}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* LIVE PIPELINE */}
      <section style={{ padding: '55px 0' }}>
        <div className="landing-container">
          <LiveFlowVisual />
        </div>
      </section>

      {/* FEATURES */}
      <section
        id="features"
        style={{
          padding: '85px 0',
          background: 'rgba(255,255,255,0.025)',
          borderTop: '1px solid var(--border-glow)',
          scrollMarginTop: '90px'
        }}
      >
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '48px' }}>
            <span style={{
              fontSize: '0.73rem',
              textTransform: 'uppercase',
              color: 'var(--primary)',
              fontWeight: 'bold',
              letterSpacing: '0.08em'
            }}>
              Platform Capabilities
            </span>

            <h3 style={{
              fontSize: '2rem',
              fontWeight: '800',
              marginTop: '9px'
            }}>
              Everything You Need to Analyze Data
            </h3>
          </div>

          <div className="grid-cols-3" style={{ gap: '17px' }}>
            {FEATURES.map((feat) => (
              <motion.div
                key={feat.title}
                whileHover={{ y: -4 }}
                className="glass-card"
                style={{
                  ...cardStyle,
                  padding: '21px',
                  borderLeft: '3px solid var(--primary)'
                }}
              >
                <h4 style={{
                  fontSize: '0.88rem',
                  fontWeight: '800',
                  marginBottom: '8px',
                  color: 'var(--text-primary)'
                }}>
                  {feat.title}
                </h4>

                <p style={{
                  color: 'var(--text-secondary)',
                  fontSize: '0.8rem',
                  lineHeight: '1.6'
                }}>
                  {feat.desc}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CAPABILITY HIGHLIGHTS */}
      <section style={{ padding: '85px 0' }}>
        <div className="landing-container">
          <div style={{ textAlign: 'center', marginBottom: '45px' }}>
            <span style={{
              fontSize: '0.73rem',
              textTransform: 'uppercase',
              color: 'var(--primary)',
              fontWeight: 'bold'
            }}>
              Data-Led Analysis
            </span>

            <h3 style={{
              fontSize: '2rem',
              fontWeight: '800',
              marginTop: '9px'
            }}>
              Explore Your Data with Confidence
            </h3>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '20px'
          }}>
            {CAPABILITY_HIGHLIGHTS.map((highlight) => (
              <div
                key={highlight.name}
                className="glass-card"
                style={{
                  ...cardStyle,
                  padding: '25px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}
              >
                <div style={{
                  fontSize: '0.68rem',
                  color: 'var(--primary)',
                  fontWeight: '800',
                  letterSpacing: '0.08em'
                }}>
                  {highlight.role.toUpperCase()}
                </div>

                <h4 style={{
                  color: 'var(--text-primary)',
                  fontSize: '1rem',
                  fontWeight: '800'
                }}>
                  {highlight.name}
                </h4>

                <p style={{
                  color: 'var(--text-secondary)',
                  fontSize: '0.82rem',
                  lineHeight: '1.65'
                }}>
                  {highlight.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{
        padding: '55px 0 25px',
        borderTop: '1px solid var(--border-glow)'
      }}>
        <div
          className="landing-container"
          style={{
            display: 'grid',
            gridTemplateColumns: '2fr repeat(3, 1fr)',
            gap: '30px',
            marginBottom: '35px'
          }}
        >
          <div>
            <h1 style={{
              fontSize: '1.15rem',
              fontWeight: '900',
              marginBottom: '12px',
              color: 'var(--text-primary)'
            }}>
              DataLensAI
            </h1>

            <p style={{
              color: 'var(--text-secondary)',
              fontSize: '0.82rem',
              lineHeight: '1.7',
              maxWidth: '260px'
            }}>
              Analyze CSV and Excel datasets with source-grounded summaries,
              charts, and intelligent insights.
            </p>
          </div>

          {[
            {
              title: 'Product',
              links: [['Features', 'features'], ['Workflow', 'how-it-works']]
            },
            {
              title: 'Platform',
              links: [['Upload', 'upload'], ['Pricing', 'pricing']]
            },
            {
              title: 'Account',
              links: [['My Account', 'account'], ['Billing', 'billing']]
            }
          ].map((group) => (
            <div
              key={group.title}
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <span style={{
                fontSize: '0.8rem',
                fontWeight: '800',
                color: 'var(--text-primary)'
              }}>
                {group.title}
              </span>

              {group.links.map(([label, id]) => (
                <a
                  key={id}
                  href={`#${id}`}
                  style={{
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    textDecoration: 'none'
                  }}
                >
                  {label}
                </a>
              ))}
            </div>
          ))}
        </div>

        <div
          className="landing-container"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            borderTop: '1px solid var(--border-glow)',
            paddingTop: '18px',
            fontSize: '0.73rem',
            color: 'var(--text-muted)'
          }}
        >
          <span>© 2026 DataLensAI — Owned by Piyush Agar</span>
          <span>Built for smarter data decisions.</span>
        </div>
      </footer>

      {/* RESPONSIVE STYLES */}
      <style>{`
        @media (max-width: 850px) {
          .landing-container {
            width: 92% !important;
          }
        }

        @media (max-width: 700px) {
          .nav-menu {
            display: none !important;
          }

          .landing-container {
            grid-template-columns: 1fr !important;
            gap: 35px !important;
          }

          .landing-container > div {
            min-width: 0;
          }

          .grid-cols-3 {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }

          #how-it-works .landing-container > div:last-child {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }

          footer .landing-container {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }
        }

        @media (max-width: 460px) {
          .grid-cols-3 {
            grid-template-columns: 1fr !important;
          }

          #how-it-works .landing-container > div:last-child {
            grid-template-columns: 1fr !important;
          }

          header {
            padding: 11px 13px !important;
          }
        }
      `}</style>

    </div>
  );
}
