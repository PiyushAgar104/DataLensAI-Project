import React from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  FileSpreadsheet,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import './PublicLandingPage.css';

const PLANS = [
  {
    name: 'Free',
    price: '₹0',
    cadence: 'forever',
    usage: '5 analyses each month',
    description: 'Explore a dataset and review its core profile.',
    features: ['CSV and Excel uploads', 'Data quality profile', 'Core summaries and charts'],
    action: 'Start free',
  },
  {
    name: 'Pro',
    price: '₹399',
    cadence: 'per month',
    usage: '100 analyses each month',
    description: 'More room for regular analysis and reporting.',
    features: ['Everything in Free', 'Forecasting and dataset history', 'Saved reports and exports'],
    action: 'Create account',
    featured: true,
  },
  {
    name: 'Business',
    price: '₹999',
    cadence: 'per month',
    usage: '500 analyses each month',
    description: 'Higher usage and Business-only analytics.',
    features: ['Everything in Pro', 'Business analytics', 'Higher analysis allowance'],
    action: 'Create account',
  },
];

export default function PublicLandingPage({ onOpenAuth }) {
  const openSignup = () => onOpenAuth('signup');
  const openLogin = () => onOpenAuth('login');

  return (
    <main className="public-landing">
      <header className="public-nav">
        <a className="public-logo" href="#top" aria-label="DataLensAI home">
          <BrandLogo markSize={36} />
        </a>
        <nav className="public-nav-links" aria-label="Main navigation">
          <a href="#features">Features</a>
          <a href="#plans">Plans</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="public-nav-actions">
          <button type="button" className="public-login" onClick={openLogin}>Sign in</button>
          <button type="button" className="public-primary public-nav-cta" onClick={openSignup}>
            Get started <ArrowRight size={15} />
          </button>
        </div>
      </header>

      <section className="public-hero" id="top">
        <div className="public-hero-copy">
          <div className="public-eyebrow"><Sparkles size={14} /> Data analysis that stays grounded</div>
          <h1>Make better decisions with the data you already have.</h1>
          <p>
            Upload a CSV or Excel workbook to review data quality, explore real
            summaries, and build charts from the fields in your dataset.
          </p>
          <div className="public-hero-actions">
            <button type="button" className="public-primary" onClick={openSignup}>
              Start with Free <ArrowRight size={16} />
            </button>
            <a className="public-secondary" href="#features">Explore features</a>
          </div>
          <div className="public-proof">
            <span><Check size={14} /> No card needed for Free</span>
            <span><Check size={14} /> Real dataset calculations</span>
          </div>
        </div>

        <div className="public-preview" aria-label="Illustration of the empty analytics workspace">
          <div className="public-preview-top">
            <div>
              <span className="public-preview-kicker">YOUR WORKSPACE</span>
              <h2>Analytics overview</h2>
            </div>
            <span className="public-preview-badge"><ShieldCheck size={13} /> Data-led</span>
          </div>
          <div className="public-preview-body">
            <div className="public-preview-icon"><FileSpreadsheet size={22} /></div>
            <strong>Your data, your results</strong>
            <p>Upload a dataset to see its real metrics, quality checks, and charts here.</p>
            <div className="public-preview-steps">
              <span><i>01</i> Upload CSV or Excel</span>
              <span><i>02</i> Review calculated findings</span>
              <span><i>03</i> Save or export a report</span>
            </div>
          </div>
          <div className="public-preview-footer">No sample metrics or charts are shown as live account data.</div>
        </div>
      </section>

      <section className="public-section" id="features">
        <div className="public-section-heading">
          <span className="public-section-kicker">BUILT FOR PRACTICAL ANALYSIS</span>
          <h2>From uploaded file to useful findings</h2>
          <p>Every metric and visualization is based on the dataset you select.</p>
        </div>
        <div className="public-feature-grid">
          <article className="public-feature-card">
            <div className="public-feature-icon"><FileSpreadsheet size={20} /></div>
            <h3>Validate and profile</h3>
            <p>Inspect detected columns, missing values, duplicates, and summaries before drawing conclusions.</p>
          </article>
          <article className="public-feature-card">
            <div className="public-feature-icon"><BarChart3 size={20} /></div>
            <h3>Explore real patterns</h3>
            <p>Use charts, comparisons, correlations, and forecasts when the selected data supports them.</p>
          </article>
          <article className="public-feature-card">
            <div className="public-feature-icon"><MessageSquareText size={20} /></div>
            <h3>Ask dataset questions</h3>
            <p>Get server-calculated answers with supporting evidence. Optional AI explanations require separate server configuration and usage caps.</p>
          </article>
        </div>
      </section>

      <section className="public-section public-plans-section" id="plans">
        <div className="public-section-heading">
          <span className="public-section-kicker">SIMPLE MONTHLY PLANS</span>
          <h2>Choose the analysis allowance you need</h2>
          <p>Subscription activation follows verified manual UPI payment review.</p>
        </div>
        <div className="public-plan-grid">
          {PLANS.map((plan) => (
            <article className={`public-plan-card${plan.featured ? ' is-featured' : ''}`} key={plan.name}>
              {plan.featured && <span className="public-plan-tag">POPULAR</span>}
              <h3>{plan.name}</h3>
              <p>{plan.description}</p>
              <div className="public-plan-price">
                <strong>{plan.price}</strong><span>{plan.cadence}</span>
              </div>
              <div className="public-plan-usage">{plan.usage}</div>
              <ul>
                {plan.features.map((feature) => <li key={feature}><Check size={15} />{feature}</li>)}
              </ul>
              <button type="button" className={plan.featured ? 'public-primary' : 'public-plan-button'} onClick={openSignup}>
                {plan.action}
              </button>
            </article>
          ))}
        </div>
        <p className="public-payment-note">
          Paid plans use the existing PhonePe QR/manual UPI flow. Plans activate only
          after an administrator verifies the transaction; renewals are manual.
          Create an account and choose the plan from Billing to submit a payment request.
        </p>
      </section>

      <section className="public-section public-faq-section" id="faq">
        <div className="public-section-heading">
          <span className="public-section-kicker">GOOD TO KNOW</span>
          <h2>Questions, answered clearly</h2>
        </div>
        <div className="public-faq-list">
          <details>
            <summary>Which files can I analyze?</summary>
            <p>DataLensAI accepts CSV and supported Excel workbooks. Upload validation runs before analytics are generated.</p>
          </details>
          <details>
            <summary>Does a payment activate a plan automatically?</summary>
            <p>No. Paid plans use a manual UPI request. An administrator must verify the transaction against bank records and approve it.</p>
          </details>
          <details>
            <summary>Are uploaded rows stored permanently?</summary>
            <p>No. Uploaded rows are held in a temporary backend cache. Account history stores profile snapshots, not the original rows.</p>
          </details>
          <details>
            <summary>Are chat conversations saved?</summary>
            <p>No. Follow-up context is temporary, expires with the dataset cache, and is not saved to your account.</p>
          </details>
        </div>
      </section>

      <footer className="public-footer">
        <BrandLogo markSize={30} />
        <span>DataLensAI · Analytics based on your data</span>
        <button type="button" onClick={openLogin}>Sign in</button>
      </footer>
    </main>
  );
}
