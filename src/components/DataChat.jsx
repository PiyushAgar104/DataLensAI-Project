import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { askDataset, getAIChatStatus } from '../services/api';

const SUGGESTIONS = [
  "Why did sales drop?",
  "Show last month performance",
  "Compare regions",
  "Predict next quarter revenue",
  "Which category should I focus on?",
  "Find unusual transactions",
  "Generate business report"
];

export default function DataChat({ datasetId, filters = {}, worksheet = null }) {
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      sender: 'bot',
      text: "Dataset calculations are ready. Ask about totals, trends, data quality, or grouped performance.",
      chartType: null
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [aiStatus, setAiStatus] = useState(null);
  const [aiStatusError, setAiStatusError] = useState(false);
  const feedEndRef = useRef(null);
  const filterKey = JSON.stringify(filters);
  const contextKey = `${datasetId}:${worksheet || ''}:${filterKey}`;
  const currentContextKey = useRef(contextKey);

  useEffect(() => {
    currentContextKey.current = contextKey;
    setMessages([{
      id: `welcome-${datasetId}`,
      sender: 'bot',
      text: 'Dataset loaded for supported calculations. Ask about totals, averages, missing values, duplicates, or available fields.',
      chartType: null,
    }]);
    setInputValue('');
    setIsTyping(false);

    let active = true;
    setAiStatus(null);
    setAiStatusError(false);
    getAIChatStatus()
      .then((status) => {
        if (active) setAiStatus(status);
      })
      .catch(() => {
        if (active) setAiStatusError(true);
      });

    return () => {
      active = false;
    };
  }, [contextKey, datasetId]);

  const scrollToBottom = () => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  const handleSend = (textToSend) => {
    const text = textToSend || inputValue;
    if (!text.trim() || isTyping) return;

    const userMsgId = Date.now().toString();
    setMessages(prev => [...prev, { id: userMsgId, sender: 'user', text }]);
    setInputValue('');
    setIsTyping(true);
    const requestContext = contextKey;
    askDataset(datasetId, text, [], filters, worksheet)
      .then((response) => {
        if (currentContextKey.current !== requestContext) return;
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          sender: 'bot',
          text: response.answer,
          evidence: response.evidence,
          aiExplanation: response.ai_explanation,
          aiStatus: response.ai_status,
          aiMessage: response.ai_message,
          aiUsage: response.ai_usage,
          chartRecommendation: response.chart_recommendation,
          chartType: null,
        }]);
        if (response.ai_usage?.remaining != null) {
          setAiStatus((previous) => previous ? {
            ...previous,
            enabled: response.ai_status !== 'limit_reached' && response.ai_status !== 'unavailable',
            reason: response.ai_status === 'limit_reached' ? 'limit_reached' : previous.reason,
            used: response.ai_usage.used,
            limit: response.ai_usage.limit,
            remaining: response.ai_usage.remaining,
            resets_at: response.ai_usage.resets_at,
          } : previous);
        }
      })
      .catch((error) => {
        if (currentContextKey.current !== requestContext) return;
        setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), sender: 'bot', text: `Analysis unavailable: ${error.message}`, chartType: null }]);
      })
      .finally(() => {
        if (currentContextKey.current === requestContext) setIsTyping(false);
      });
  };

  const aiStatusText = aiStatusError
    ? 'AI availability could not be checked. Server-calculated answers remain available.'
    : aiStatus === null
      ? 'Checking server-side AI availability…'
      : aiStatus.enabled
        ? `AI explanations available · ${aiStatus.remaining} requests remaining this month`
        : aiStatus.reason === 'limit_reached'
          ? 'Monthly AI chat limit reached · server-calculated answers remain available'
          : aiStatus.reason === 'monthly_cap_not_configured'
            ? 'AI is disabled until a separate monthly chat cap is configured'
            : aiStatus.reason === 'usage_meter_not_configured'
              ? 'AI is disabled until server-side usage metering is configured'
              : 'AI provider configuration is needed on the server';

  return (
    <div className="glass-card dataset-chat" style={{ display: 'flex', flexDirection: 'column', height: '100%', borderRadius: '12px', overflow: 'hidden' }}>
      
      {/* Header */}
      <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-glow)', display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div style={{ color: 'var(--color-emerald)' }}>
          <Sparkles size={16} className="tone-emerald" />
        </div>
        <div>
          <h3 style={{ fontSize: '0.95rem', fontWeight: 'bold' }}>Dataset Q&amp;A</h3>
          <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }} aria-live="polite">
            {aiStatusText}. Follow-up context is temporary and not saved to your account.
          </span>
          {aiStatus?.enabled && (
            <span className="chat-privacy-note">
              AI receives bounded statistics, calculated evidence, and category labels—not raw rows.
              Avoid sensitive datasets unless the configured provider is approved for them.
            </span>
          )}
        </div>
      </div>

      {/* Chat Feed */}
      <div style={{ flex: 1, padding: '16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', minHeight: '260px', maxHeight: '380px' }}>
        {messages.map((msg) => (
          <div 
            key={msg.id}
            style={{ 
              display: 'flex', 
              gap: '10px', 
              alignItems: 'flex-start',
              maxWidth: '85%',
              alignSelf: msg.sender === 'user' ? 'flex-end' : 'flex-start',
              flexDirection: msg.sender === 'user' ? 'row-reverse' : 'row'
            }}
          >
            <div 
              style={{ 
                width: '28px', 
                height: '28px', 
                borderRadius: '6px', 
                background: msg.sender === 'user' ? 'var(--color-emerald-soft)' : 'var(--color-sage-soft)',
                color: msg.sender === 'user' ? 'var(--color-emerald)' : 'var(--color-graphite)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <span style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>{msg.sender === 'user' ? 'U' : 'Data'}</span>
            </div>

            <div 
              style={{
                background: msg.sender === 'user' ? 'var(--color-emerald-soft)' : 'var(--color-card)',
                border: msg.sender === 'user' ? '1px solid var(--color-border)' : '1px solid var(--border-glow)',
                borderRadius: '8px',
                padding: '10px 14px',
                fontSize: '0.82rem',
                lineHeight: '1.4',
                color: 'var(--text-primary)'
              }}
            >
              {msg.evidence?.length > 0 && <strong className="chat-result-label">Server-calculated result</strong>}
              <div>{msg.text}</div>
              {msg.aiExplanation && (
                <div className="chat-ai-explanation">
                  <strong>AI explanation</strong>
                  <p>{msg.aiExplanation}</p>
                </div>
              )}
              {msg.aiMessage && msg.sender === 'bot' && (
                <div className="chat-ai-status" role="status">{msg.aiMessage}</div>
              )}
              {msg.chartRecommendation && (
                <div className="chat-chart-recommendation">
                  <strong>Chart suggestion:</strong> {msg.chartRecommendation.type} chart using{' '}
                  <code>{msg.chartRecommendation.x_column}</code> and{' '}
                  <code>{msg.chartRecommendation.y_column}</code>. {msg.chartRecommendation.reason}
                </div>
              )}
              {msg.evidence?.length > 0 && (
                <details className="chat-evidence">
                  <summary>Show calculated evidence</summary>
                  <div className="chat-evidence-table-wrap">
                    <table>
                      <thead><tr><th>Measure</th><th>Value</th></tr></thead>
                      <tbody>
                        {msg.evidence.slice(0, 8).map((item, index) => (
                          <tr key={`${item.metric || 'evidence'}-${index}`}>
                            <th scope="row">{item.metric || 'Evidence'}</th>
                            <td>
                              {typeof item.value === 'object' && item.value !== null
                                ? JSON.stringify(item.value)
                                : String(item.value ?? '—')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              )}
            </div>
          </div>
        ))}

        {isTyping && (
          <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', alignSelf: 'flex-start' }}>
            <div style={{ width: '28px', height: '28px', borderRadius: '6px', background: 'var(--color-sage-soft)', color: 'var(--color-emerald)', display: 'flex', alignItems: 'center', justifyItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Data</span>
            </div>
            <div style={{ padding: '8px 12px', background: 'var(--color-card-soft)', border: '1px solid rgba(255,255,255,0.8)', borderRadius: '8px', display: 'flex', gap: '3px', alignItems: 'center' }}>
              <div style={{ width: '5px', height: '5px', background: 'var(--color-emerald)', borderRadius: '50%', animation: 'bounce 1.2s infinite 0.1s' }} />
              <div style={{ width: '5px', height: '5px', background: 'var(--color-emerald)', borderRadius: '50%', animation: 'bounce 1.2s infinite 0.2s' }} />
              <div style={{ width: '5px', height: '5px', background: 'var(--color-emerald)', borderRadius: '50%', animation: 'bounce 1.2s infinite 0.3s' }} />
            </div>
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Suggestions */}
      <div style={{ display: 'flex', gap: '6px', padding: '8px 16px', overflowX: 'auto', borderTop: '1px solid var(--border-glow)', whiteSpace: 'nowrap' }}>
        {SUGGESTIONS.map((sug) => (
          <button 
            key={sug}
            type="button"
            disabled={isTyping}
            onClick={() => handleSend(sug)}
            style={{ 
              padding: '4px 10px', 
              borderRadius: '20px', 
              background: 'var(--color-card-soft)',
              border: '1px solid rgba(255,255,255,0.8)',
              color: 'var(--text-secondary)',
              fontSize: '0.72rem',
              cursor: 'pointer',
              transition: 'all 0.15s'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--color-emerald)'; e.currentTarget.style.color = 'var(--color-emerald)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.8)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
          >
            {sug}
          </button>
        ))}
      </div>

      {/* Input form */}
      <form 
        onSubmit={(e) => { e.preventDefault(); handleSend(); }}
        style={{ padding: '12px 16px', borderTop: '1px solid var(--border-glow)', background: 'var(--color-card)', display: 'flex', gap: '8px', alignItems: 'center' }}
      >
        <input 
          type="text" 
          aria-label="Ask a question about this dataset"
          value={inputValue}
          maxLength={1000}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder="Ask about totals, trends, comparisons, or data quality..."
          className="glass-input"
          style={{ flex: 1, padding: '8px 12px', fontSize: '0.82rem' }}
        />
        <button 
          type="submit" 
          className="btn-primary" 
          disabled={isTyping || !inputValue.trim()}
          style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', gap: '4px', borderRadius: '6px' }}
        >
          <Send size={12} />
          <span style={{ fontSize: '0.8rem' }}>Query</span>
        </button>
      </form>
    </div>
  );
}
