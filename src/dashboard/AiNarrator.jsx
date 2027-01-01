import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, FileText, TrendingUp, CheckSquare } from 'lucide-react';

export default function AiNarrator({ dataProfile }) {
  const [activeNarrative, setActiveNarrative] = useState('summary'); 
  const cats = dataProfile?.categoriesDistribution || [];
  const topCat = cats[0] || { label: 'No categorical field', value: 'Unavailable' };
  const timeSeries = dataProfile?.time_series || [];
  const firstObservation = timeSeries[0];
  const lastObservation = timeSeries[timeSeries.length - 1];
  const recommendations = (dataProfile?.insights || [])
    .filter((insight) => insight.action)
    .slice(0, 3)
    .map((insight) => ({
      text: insight.action,
      impact: insight.importance || 'Informational',
      color: insight.importance === 'High' || insight.importance === 'Critical' ? 'var(--color-error)' : 'var(--color-emerald)',
    }));

  return (
    <div className="glass-card" style={{ padding: '24px', borderRadius: '12px', height: '100%', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-glow)', paddingBottom: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sparkles size={16} className="tone-emerald" />
          <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold' }}>Dataset Insights</h3>
        </div>

        {/* Tab switchers */}
        <div style={{ display: 'flex', gap: '4px', background: 'var(--color-sage-soft)', padding: '3px', borderRadius: '6px', border: '1px solid var(--border-glow)' }}>
          {[
            { id: 'summary', label: 'Executive Summary' },
            { id: 'story', label: 'Story Mode' },
            { id: 'recommend', label: 'Smart Actions' }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveNarrative(tab.id)}
              style={{
                padding: '6px 12px',
                fontSize: '0.72rem',
                border: 'none',
                background: activeNarrative === tab.id ? 'var(--color-emerald)' : 'transparent',
                color: activeNarrative === tab.id ? 'var(--color-card)' : 'var(--text-secondary)',
                fontWeight: 'bold',
                cursor: 'pointer',
                borderRadius: '4px',
                transition: 'all 0.2s'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Narrative Feed */}
      <div style={{ flex: 1, minHeight: '180px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <AnimatePresence mode="wait">
          {activeNarrative === 'summary' && (
            <motion.div
              key="summary"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <FileText size={18} style={{ color: 'var(--color-emerald)', marginTop: '3px' }} />
                <p style={{ fontSize: '0.9rem', lineHeight: '1.6', color: 'var(--text-primary)' }}>
                  <strong>Dataset profile:</strong> {dataProfile.rows.toLocaleString()} rows were analyzed across {dataProfile.columns_count} columns. {topCat.label !== 'No categorical field' ? `${topCat.label} is the most frequent category at ${topCat.value}.` : 'No categorical field was detected.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '10px', fontSize: '0.8rem', color: 'var(--text-secondary)', paddingLeft: '28px' }}>
                <div>DATA PROFILE STATUS: <span style={{ color: 'var(--color-emerald)', fontWeight: 'bold' }}>PROFILED</span></div>
                <div>INSIGHTS: <span style={{ color: 'var(--color-graphite)', fontWeight: 'bold' }}>{(dataProfile.insights || []).length} DATA-BACKED</span></div>
              </div>
            </motion.div>
          )}

          {activeNarrative === 'story' && (
            <motion.div
              key="story"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <TrendingUp size={18} style={{ color: 'var(--color-sage)', marginTop: '3px' }} />
                <p style={{ fontSize: '0.9rem', lineHeight: '1.6', color: 'var(--text-primary)' }}>
                  <strong>Observed data story:</strong> The uploaded dataset contains {dataProfile.missing_cells.toLocaleString()} missing cells and {dataProfile.duplicate_rows.toLocaleString()} duplicate rows. {firstObservation && lastObservation ? `${lastObservation.date.slice(0, 10)} recorded ${Number(lastObservation.value).toLocaleString()} versus ${firstObservation.date.slice(0, 10)} at ${Number(firstObservation.value).toLocaleString()} for the selected numeric series.` : 'No dated numeric series is available for a trend comparison.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: '10px', fontSize: '0.8rem', color: 'var(--text-secondary)', paddingLeft: '28px' }}>
                <div>DATED OBSERVATIONS: <span style={{ color: 'var(--color-emerald)', fontWeight: 'bold' }}>{timeSeries.length.toLocaleString()}</span></div>
                <div>CAUSALITY: <span style={{ color: 'var(--color-graphite)', fontWeight: 'bold' }}>NOT INFERRED</span></div>
              </div>
            </motion.div>
          )}

          {activeNarrative === 'recommend' && (
            <motion.div
              key="recommend"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
            >
              {recommendations.length ? recommendations.map((rec, idx) => (
                <div 
                  key={idx} 
                  className="glass-card"
                  style={{ 
                    padding: '10px 14px', 
                    background: 'var(--color-card-soft)',
                    borderLeft: `3px solid ${rec.color}`,
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderTop: '1px solid var(--color-card-soft)',
                    borderRight: '1px solid var(--color-card-soft)',
                    borderBottom: '1px solid var(--color-card-soft)'
                  }}
                >
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <CheckSquare size={14} style={{ color: rec.color }} />
                    <span style={{ color: 'var(--text-primary)' }}>{rec.text}</span>
                  </div>
                  <span 
                    style={{ 
                      fontSize: '0.7rem', 
                      fontFamily: 'var(--font-mono)', 
                      color: rec.color === 'var(--color-emerald)' ? 'var(--color-emerald)' : 'var(--color-graphite)',
                      background: `${rec.color}12`,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      fontWeight: 'bold'
                    }}
                  >
                    {rec.impact}
                  </span>
                </div>
              )) : <div style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>Recommendations are unavailable until a governed decision model is configured for this dataset.</div>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </div>
  );
}
