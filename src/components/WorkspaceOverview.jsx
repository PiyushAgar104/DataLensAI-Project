import React, { useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Clock3,
  Database,
  FileText,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';

const formatDate = (value) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

export default function WorkspaceOverview({
  user,
  plan,
  analysisCount,
  usageLimit,
  usageReady,
  datasets,
  reports,
  reportsError,
  onUpload,
  onOpenBilling,
  onOpenHistory,
  onRestoreDataset,
}) {
  const used = Math.max(0, Number(analysisCount) || 0);
  const limit = Math.max(1, Number(usageLimit) || 1);
  const remaining = Math.max(0, limit - used);
  const latestProfile = datasets[0]?.profile;
  const hasQuality = latestProfile?.quality_score != null
    && Number.isFinite(Number(latestProfile.quality_score));
  const quality = hasQuality ? Number(latestProfile.quality_score) : null;
  const planLabel = plan.charAt(0).toUpperCase() + plan.slice(1);
  const firstName = typeof user?.user_metadata?.full_name === 'string'
    ? user.user_metadata.full_name.trim().split(/\s+/)[0]
    : '';
  const [leftDatasetId, setLeftDatasetId] = useState('');
  const [rightDatasetId, setRightDatasetId] = useState('');
  const comparableDatasets = datasets.filter(
    (dataset) => dataset.profile && typeof dataset.profile === 'object'
  );
  const leftDataset = comparableDatasets.find(
    (dataset) => dataset.dataset_id === leftDatasetId
  ) || comparableDatasets[0];
  const rightDataset = comparableDatasets.find(
    (dataset) => dataset.dataset_id === rightDatasetId
      && dataset.dataset_id !== leftDataset?.dataset_id
  ) || comparableDatasets.find(
    (dataset) => dataset.dataset_id !== leftDataset?.dataset_id
  );
  const profileMetrics = [
    { label: 'Rows', key: 'rows' },
    { label: 'Columns', key: 'columns_count' },
    { label: 'Missing cells', key: 'missing_cells' },
    { label: 'Duplicate rows', key: 'duplicate_rows' },
    { label: 'Data quality', key: 'quality_score', suffix: '%' },
  ];
  const formatMetric = (value, suffix = '') => (
    value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
      ? `${Number(value).toLocaleString()}${suffix}`
      : '—'
  );

  return (
    <section className="overview-page" aria-labelledby="overview-title">
      <div className="overview-welcome">
        <div>
          <p className="eyebrow">YOUR WORKSPACE</p>
          <h1 id="overview-title">Good to see you{firstName ? `, ${firstName}` : ''}</h1>
          <p>Bring in a dataset to get a clear picture of what your data contains.</p>
        </div>
        <button type="button" className="btn-primary" onClick={onUpload}>
          <UploadCloud size={17} /> Upload a dataset
        </button>
      </div>

      <div className="overview-metrics">
        <article className="overview-metric-card">
          <span className="overview-metric-icon"><BarChart3 size={18} /></span>
          <span className="overview-metric-label">Analyses this month</span>
          <strong>{usageReady ? `${used} / ${limit}` : '—'}</strong>
          <span className="overview-metric-note">{usageReady ? `${remaining} remaining on your plan` : 'Loading account usage'}</span>
          <div
            className="usage-meter"
            role="progressbar"
            aria-label="Monthly analysis usage"
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={usageReady ? Math.min(used, limit) : 0}
          >
            <span style={{ width: `${usageReady ? Math.min((used / limit) * 100, 100) : 0}%` }} />
          </div>
        </article>

        <article className="overview-metric-card">
          <span className="overview-metric-icon violet"><ShieldCheck size={18} /></span>
          <span className="overview-metric-label">Current plan</span>
          <strong>{usageReady ? planLabel : '—'}</strong>
          <button type="button" className="overview-inline-link" onClick={onOpenBilling}>
            View plan and billing <ArrowUpRight size={14} />
          </button>
        </article>

        <article className="overview-metric-card">
          <span className="overview-metric-icon green"><Database size={18} /></span>
          <span className="overview-metric-label">Available dataset history</span>
          <strong>{datasets.length}</strong>
          <span className="overview-metric-note">
            {['pro', 'business'].includes(plan) ? 'Saved to your account' : 'This session'}
          </span>
        </article>

        <article className="overview-metric-card">
          <span className="overview-metric-icon amber"><Clock3 size={18} /></span>
          <span className="overview-metric-label">Latest data quality</span>
          <strong>{hasQuality ? `${quality}%` : '—'}</strong>
          <span className="overview-metric-note">
            {hasQuality ? `From ${datasets[0]?.name || 'your latest dataset'}` : 'Analyze a dataset to see its quality score'}
          </span>
        </article>
      </div>

      <div className="overview-content-grid">
        <section className="overview-panel">
          <div className="overview-panel-heading">
            <div>
              <h2>Recent datasets</h2>
              <p>Recent analyses available in this workspace</p>
            </div>
            <button type="button" className="overview-inline-link" onClick={onOpenHistory}>
              View history <ArrowUpRight size={14} />
            </button>
          </div>
          {datasets.length ? (
            <div className="overview-list">
              {datasets.slice(0, 5).map((dataset) => (
                <button
                  type="button"
                  className="overview-list-row"
                  key={dataset.dataset_id}
                  onClick={() => onRestoreDataset(dataset)}
                >
                  <span className="overview-list-icon"><Database size={17} /></span>
                  <span className="overview-list-copy">
                    <strong>{dataset.name || 'Untitled dataset'}</strong>
                    <small>{formatDate(dataset.created_at || dataset.updated_at)}</small>
                  </span>
                  <span className="overview-list-detail">
                    {dataset.files?.length
                      ? 'Open analysis'
                      : ['pro', 'business'].includes(plan)
                        ? 'Saved profile'
                        : 'Session profile'}
                  </span>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
          ) : (
            <div className="overview-empty">
              <Database size={23} />
              <strong>No datasets yet</strong>
              <span>Your recent uploads and analyzed files will appear here.</span>
              <button type="button" className="btn-secondary" onClick={onUpload}>
                Upload your first dataset
              </button>
            </div>
          )}
        </section>

        <section className="overview-panel">
          <div className="overview-panel-heading">
            <div>
              <h2>Saved reports</h2>
              <p>Reports saved from your dataset analyses</p>
            </div>
            <FileText size={18} className="overview-panel-icon" />
          </div>
          {reportsError ? (
            <div className="overview-empty overview-empty-compact" role="alert">
              <FileText size={23} />
              <strong>Saved reports unavailable</strong>
              <span>{reportsError}</span>
            </div>
          ) : reports.length ? (
            <div className="overview-list">
              {reports.slice(0, 5).map((report) => (
                <div className="overview-list-row overview-report-row" key={report.id}>
                  <span className="overview-list-icon violet"><FileText size={17} /></span>
                  <span className="overview-list-copy">
                    <strong>{report.title || 'Saved report'}</strong>
                    <small>{formatDate(report.updated_at || report.created_at)}</small>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="overview-empty overview-empty-compact">
              <FileText size={23} />
              <strong>{['pro', 'business'].includes(plan) ? 'No saved reports yet' : 'Reports are part of Pro'}</strong>
              <span>
                {['pro', 'business'].includes(plan)
                  ? 'Save a report from an analysis to keep it here.'
                  : 'Upgrade to save reports and export your analysis.'}
              </span>
              {!['pro', 'business'].includes(plan) && (
                <button type="button" className="overview-inline-link" onClick={onOpenBilling}>
                  Compare plans <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {comparableDatasets.length >= 2 && (
        <section className="overview-panel dataset-comparison" aria-labelledby="dataset-comparison-title">
          <div className="overview-panel-heading">
            <div>
              <h2 id="dataset-comparison-title">Compare dataset profiles</h2>
              <p>Compare available profile summaries side by side</p>
            </div>
          </div>
          <p className="overview-comparison-note">
            This compares profile summaries only; uploaded row-level data is not retained. Free-plan history is limited to this session.
          </p>
          <div className="overview-comparison-selectors">
            <label>
              <span>First dataset</span>
              <select
                value={leftDataset?.dataset_id || ''}
                onChange={(event) => {
                  setLeftDatasetId(event.target.value);
                  if (event.target.value === rightDataset?.dataset_id) {
                    setRightDatasetId(
                      comparableDatasets.find((dataset) => dataset.dataset_id !== event.target.value)?.dataset_id || ''
                    );
                  }
                }}
              >
                {comparableDatasets.map((dataset) => (
                  <option key={dataset.dataset_id} value={dataset.dataset_id}>{dataset.name || 'Untitled dataset'}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Second dataset</span>
              <select
                value={rightDataset?.dataset_id || ''}
                onChange={(event) => {
                  setRightDatasetId(event.target.value);
                  if (event.target.value === leftDataset?.dataset_id) {
                    setLeftDatasetId(
                      comparableDatasets.find((dataset) => dataset.dataset_id !== event.target.value)?.dataset_id || ''
                    );
                  }
                }}
              >
                {comparableDatasets.map((dataset) => (
                  <option key={dataset.dataset_id} value={dataset.dataset_id}>{dataset.name || 'Untitled dataset'}</option>
                ))}
              </select>
            </label>
          </div>
          {leftDataset && rightDataset && (
            <div className="overview-comparison-table-wrap">
              <table className="overview-comparison-table">
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    <th scope="col">{leftDataset.name || 'First dataset'}</th>
                    <th scope="col">{rightDataset.name || 'Second dataset'}</th>
                  </tr>
                </thead>
                <tbody>
                  {profileMetrics.map(({ label, key, suffix }) => (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      <td>{formatMetric(leftDataset.profile[key], suffix)}</td>
                      <td>{formatMetric(rightDataset.profile[key], suffix)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
