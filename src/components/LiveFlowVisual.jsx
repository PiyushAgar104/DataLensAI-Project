import React from 'react';
import { motion } from 'framer-motion';
import { Database, Filter, Brain, Cpu, BarChart3, LineChart, FileSpreadsheet, Eye, TrendingUp } from 'lucide-react';

const PIPELINE_STEPS = [
  { id: 'sources', label: 'Upload File', icon: Database, color: 'var(--color-emerald)' },
  { id: 'clean', label: 'Validate Data', icon: Filter, color: 'var(--color-sand)' },
  { id: 'process', label: 'Detect Types', icon: Brain, color: 'var(--color-emerald)' },
  { id: 'ml', label: 'Summarize', icon: Cpu, color: 'var(--color-sand)' },
  { id: 'analytics', label: 'Calculate Metrics', icon: BarChart3, color: 'var(--color-emerald)' },
  { id: 'visual', label: 'Build Charts', icon: Eye, color: 'var(--color-sand)' },
  { id: 'insight', label: 'Generate Insights', icon: LineChart, color: 'var(--color-emerald)' },
  { id: 'dash', label: 'Explore Results', icon: FileSpreadsheet, color: 'var(--color-sand)' },
  { id: 'decision', label: 'Ask Questions', icon: TrendingUp, color: 'var(--color-emerald)' },
];

export default function LiveFlowVisual() {
  return (
    <div 
      className="glass-card" 
      style={{ 
        width: '100%', 
        padding: '24px', 
        borderRadius: '16px', 
        overflowX: 'auto',
        position: 'relative',
        background: 'var(--bg-card)',
        border: '1px solid var(--border-glow)'
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: '20px' }}>
        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--color-emerald)', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>
          DATA WORKFLOW // DATALENSAI
        </span>
        <h3 style={{ fontSize: '1.25rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>From upload to data-backed insights</h3>
      </div>

      <div 
        style={{ 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'space-between', 
          minWidth: '940px', 
          padding: '16px 8px', 
          position: 'relative' 
        }}
      >
        {PIPELINE_STEPS.map((step, idx) => {
          const Icon = step.icon;
          return (
            <React.Fragment key={step.id}>
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.3, delay: idx * 0.05 }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  width: '90px',
                  position: 'relative',
                  zIndex: 2,
                }}
              >
                <motion.div
                  whileHover={{ scale: 1.05 }}
                  style={{
                    width: '50px',
                    height: '50px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: `1px solid ${step.color}44`,
                    boxShadow: `0 0 10px ${step.color}15`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = step.color;
                    e.currentTarget.style.boxShadow = `0 0 15px ${step.color}45`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = `${step.color}44`;
                    e.currentTarget.style.boxShadow = `0 0 10px ${step.color}15`;
                  }}
                >
                  <Icon size={20} style={{ color: step.color }} />
                </motion.div>
                
                <span 
                  style={{ 
                    fontSize: '0.72rem', 
                    color: 'var(--text-secondary)', 
                    textAlign: 'center',
                    fontWeight: 'bold',
                    lineHeight: '1.2',
                    fontFamily: 'var(--font-sans)'
                  }}
                >
                  {step.label.toUpperCase()}
                </span>
              </motion.div>

              {idx < PIPELINE_STEPS.length - 1 && (
                <div 
                  style={{ 
                    flex: 1, 
                    height: '1.5px', 
                    background: 'rgba(255, 255, 255, 0.15)', 
                    position: 'relative',
                    top: '-14px',
                    margin: '0 -8px',
                    zIndex: 1,
                    overflow: 'hidden'
                  }}
                >
                  <motion.div
                    animate={{
                      left: ['-100%', '100%']
                    }}
                    transition={{
                      repeat: Infinity,
                      duration: 2.0,
                      ease: 'linear'
                    }}
                    style={{
                      position: 'absolute',
                      width: '40px',
                      height: '100%',
                      background: `linear-gradient(90deg, transparent, ${step.color}, transparent)`,
                    }}
                  />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
      
      <div 
        style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          borderTop: '1px solid var(--border-glow)', 
          marginTop: '20px', 
          paddingTop: '12px',
          fontSize: '0.75rem',
          color: 'var(--text-secondary)',
          fontFamily: 'var(--font-mono)'
        }}
      >
        <div>ANALYSIS: <span style={{ color: 'var(--color-emerald)', fontWeight: 'bold' }}>DATASET-DRIVEN</span></div>
        <div>ACCESS: <span style={{ color: 'var(--color-emerald)', fontWeight: 'bold' }}>NO ACCOUNT REQUIRED</span></div>
        <div>FORECASTS: <span style={{ color: 'var(--color-emerald)', fontWeight: 'bold' }}>WHEN DATA ALLOWS</span></div>
      </div>
    </div>
  );
}
