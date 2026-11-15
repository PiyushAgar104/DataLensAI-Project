import React, { useState } from 'react';
import { Check, Clock3, Sparkles } from 'lucide-react';
import { requestUpgrade } from '../services/api';

export const PLAN_DEFINITIONS = [
  {
    id: 'FREE',
    name: 'Free Tier',
    price: '₹0',
    description: 'Explore the platform with five lifetime analyses.',
    features: ['5 lifetime successful analyses', 'Basic analytics', 'Dataset history', 'Standard LensIQ access'],
  },
  {
    id: 'PRO_TERMINAL',
    name: 'Pro Terminal',
    price: '₹299',
    description: 'Advanced tools for individual analysts.',
    features: ['100 total analyses', 'Advanced charts and EDA', 'Predictive analytics', 'Report exports'],
  },
  {
    id: 'BUSINESS_VAULT',
    name: 'Business Vault',
    price: '₹999',
    description: 'A larger analytical workspace for teams.',
    features: ['500 total analyses', 'Automated reporting', 'Business insights', 'Team-ready workspace'],
  },
];

export default function SubscriptionPanel({ account, onClose, onUpdated }) {
  const [busyPlan, setBusyPlan] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const currentPlan = account?.plan_name || 'FREE';
  const pendingPlans = new Set((account?.upgrade_requests || []).filter((item) => item.status === 'PENDING').map((item) => item.requested_plan));

  const submitRequest = async (planId) => {
    setBusyPlan(planId);
    setMessage('');
    setError('');
    try {
      await requestUpgrade(planId);
      setMessage('Your manual activation request is pending administrator review.');
      onUpdated?.();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyPlan('');
    }
  };

  return (
    <section className="subscription-panel" aria-label="Subscription plans">
      <div className="subscription-header">
        <div>
          <p className="eyebrow">Access & plans</p>
          <h2>Choose the right workspace</h2>
          <p className="subscription-copy">Upgrades are manually reviewed. Clicking a plan never activates paid features automatically.</p>
        </div>
        {onClose && <button type="button" className="icon-button" onClick={onClose} aria-label="Close plans">×</button>}
      </div>
      <div className="subscription-usage">
        <div><span className="profile-label">Current plan</span><strong>{currentPlan.replace('_', ' ')}</strong></div>
        <div><span className="profile-label">Analyses remaining</span><strong>{account?.analysis_credits_remaining ?? 'Unavailable'}</strong></div>
        <div><span className="profile-label">Usage</span><strong>{account?.analysis_credits_used ?? 0} completed</strong></div>
      </div>
      {message && <div className="auth-success" role="status">{message}</div>}
      {error && <div className="auth-error" role="alert">{error}</div>}
      <div className="subscription-grid">
        {PLAN_DEFINITIONS.map((plan) => {
          const isCurrent = currentPlan === plan.id;
          const isPending = pendingPlans.has(plan.id);
          return (
            <article key={plan.id} className={`subscription-card ${plan.id === 'PRO_TERMINAL' ? 'featured' : ''}`}>
              <div className="subscription-card-top">
                <span className="subscription-icon"><Sparkles size={16} /></span>
                <span className="subscription-status">{isCurrent ? 'Current' : plan.id === 'FREE' ? 'Included' : ''}</span>
              </div>
              <h3>{plan.name}</h3>
              <div className="subscription-price">{plan.price}<small>/ month</small></div>
              <p>{plan.description}</p>
              <ul>{plan.features.map((feature) => <li key={feature}><Check size={14} />{feature}</li>)}</ul>
              {plan.id !== 'FREE' && !isCurrent && (
                <button type="button" className="btn-primary" disabled={busyPlan === plan.id || isPending} onClick={() => submitRequest(plan.id)}>
                  {busyPlan === plan.id ? 'Submitting…' : isPending ? <><Clock3 size={14} /> Pending review</> : 'Request manual activation'}
                </button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
