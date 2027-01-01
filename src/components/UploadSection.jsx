
import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload, FileText, CheckCircle2, Play, Sparkles } from 'lucide-react';
import {
  profileDataset,
  uploadDataset,
  consumeAnalysis,
} from '../services/api';

const splitCSVLine = (line, delimiter) => {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (char === '"' || char === "'") {
      inQuotes = !inQuotes;
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());

  return result.map((value) =>
    value.replace(/^["']|["']$/g, '').trim()
  );
};

const parseCSVData = (text, name, size) => {
  try {
    if (
      text.startsWith('PK\u0003\u0004') ||
      text.includes('[Content_Types].xml') ||
      text.includes('xl/worksheets/') ||
      text.includes('_rels/.rels')
    ) {
      console.warn(
        'Detected binary Excel/ZIP file in CSV parser.'
      );
      return null;
    }

    const nonPrintableCount = (
      text.substring(0, 500).match(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\xFF]/g) || []
    ).length;

    if (nonPrintableCount > 10) {
      console.warn('Detected binary content in CSV parser.');
      return null;
    }

    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length < 2) return null;

    let delimiter = ',';

    const headerLine = lines[0];
    const commas = (headerLine.match(/,/g) || []).length;
    const semicolons = (headerLine.match(/;/g) || []).length;
    const tabs = (headerLine.match(/\t/g) || []).length;

    if (semicolons > commas && semicolons > tabs) {
      delimiter = ';';
    } else if (tabs > commas && tabs > semicolons) {
      delimiter = '\t';
    }

    const headers = splitCSVLine(lines[0], delimiter);
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
      const rowValues = splitCSVLine(lines[i], delimiter);

      while (rowValues.length < headers.length) {
        rowValues.push('');
      }

      rows.push(rowValues.slice(0, headers.length));
    }

    if (rows.length === 0) return null;

    const columnsList = headers.map((header, colIndex) => {
      let numericCount = 0;
      let nonNumericCount = 0;
      let dateCount = 0;
      let nonDateCount = 0;
      const sampleValues = [];

      for (let r = 0; r < Math.min(rows.length, 50); r++) {
        const value = rows[r][colIndex];

        if (value !== undefined && value.trim() !== '') {
          sampleValues.push(value);

          const cleanValue = value.replace(/[$\s%,]/g, '');

          if (cleanValue.length > 0 && !isNaN(Number(cleanValue))) {
            numericCount++;
          } else {
            nonNumericCount++;
          }

          const parsedDate = Date.parse(value);

          if (
            !isNaN(parsedDate) &&
            value.length >= 6 &&
            (value.includes('-') || value.includes('/') || value.includes(','))
          ) {
            dateCount++;
          } else {
            nonDateCount++;
          }
        }
      }

      let type = 'Category';

      if (numericCount > 0 && nonNumericCount === 0) {
        type = 'Numerical';
      } else if (dateCount > 0 && nonDateCount === 0) {
        type = 'Date';
      } else if (
        header.toLowerCase().includes('id') ||
        header.toLowerCase().includes('key')
      ) {
        type = 'ID';
      }

      return {
        name: header,
        type,
        sample: sampleValues[0] || '',
      };
    });

    const dateColIdx = columnsList.findIndex(
      (column) => column.type === 'Date'
    );

    let categoryColIdx = columnsList.findIndex(
      (column) =>
        column.type === 'Category' &&
        !column.name.toLowerCase().includes('id')
    );

    if (categoryColIdx === -1) {
      categoryColIdx = columnsList.findIndex(
        (column) => column.type === 'Category'
      );
    }

    if (categoryColIdx === -1) {
      categoryColIdx = columnsList.findIndex(
        (column) => column.type === 'ID'
      );
    }

    let numColIdx = columnsList.findIndex(
      (column) =>
        column.type === 'Numerical' &&
        (
          column.name.toLowerCase().includes('revenue') ||
          column.name.toLowerCase().includes('sales') ||
          column.name.toLowerCase().includes('amount') ||
          column.name.toLowerCase().includes('price') ||
          column.name.toLowerCase().includes('profit') ||
          column.name.toLowerCase().includes('quantity') ||
          column.name.toLowerCase().includes('count') ||
          column.name.toLowerCase().includes('total')
        )
    );

    if (numColIdx === -1) {
      numColIdx = columnsList.findIndex(
        (column) => column.type === 'Numerical'
      );
    }

    let topCategories = [];
    const hasCategories = categoryColIdx !== -1;

    const categoryPalette = [
      'var(--color-emerald)',
      'var(--color-sage)',
      'var(--color-sand)',
    ];

    if (hasCategories) {
      const counts = {};

      rows.forEach((row) => {
        const category = row[categoryColIdx] || 'Unknown';
        counts[category] = (counts[category] || 0) + 1;
      });

      const sorted = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

      const totalRows = rows.length;

      topCategories = sorted.map(([label, count], index) => {
        const percentage = Math.round((count / totalRows) * 100);

        return {
          label,
          value: `${percentage}%`,
          pct: percentage,
          color: categoryPalette[index % categoryPalette.length],
        };
      });
    }

    if (topCategories.length === 0) {
      const nameLower = name.toLowerCase();

      if (nameLower.includes('fruit')) {
        topCategories = [
          { label: 'Organic Bananas', value: '30%', pct: 30, color: 'var(--color-emerald)' },
          { label: 'Fuji Apples', value: '20%', pct: 20, color: 'var(--color-sage)' },
          { label: 'Citrus Oranges', value: '15%', pct: 15, color: 'var(--color-sand)' },
          { label: 'Strawberries', value: '10%', pct: 10, color: 'var(--color-emerald)' },
          { label: 'Blueberries', value: '8%', pct: 8, color: 'var(--color-sage)' },
          { label: 'Peaches', value: '6%', pct: 6, color: 'var(--color-sand)' },
          { label: 'Mangoes', value: '4%', pct: 4, color: 'var(--color-emerald)' },
          { label: 'Watermelons', value: '3%', pct: 3, color: 'var(--color-sage)' },
          { label: 'Grapes', value: '2%', pct: 2, color: 'var(--color-sand)' },
          { label: 'Cherries', value: '2%', pct: 2, color: 'var(--color-emerald)' },
        ];
      } else {
        topCategories = [
          { label: 'Electronics', value: '32%', pct: 32, color: 'var(--color-emerald)' },
          { label: 'Software Licenses', value: '22%', pct: 22, color: 'var(--color-sage)' },
          { label: 'Hardware Accessories', value: '15%', pct: 15, color: 'var(--color-sand)' },
          { label: 'Cloud Infrastructure', value: '10%', pct: 10, color: 'var(--color-emerald)' },
          { label: 'Professional Services', value: '8%', pct: 8, color: 'var(--color-sage)' },
          { label: 'Technical Support', value: '5%', pct: 5, color: 'var(--color-sand)' },
          { label: 'Database Services', value: '3%', pct: 3, color: 'var(--color-emerald)' },
          { label: 'Security Suite', value: '2%', pct: 2, color: 'var(--color-sage)' },
          { label: 'Training Workshops', value: '2%', pct: 2, color: 'var(--color-sand)' },
          { label: 'Others', value: '1%', pct: 1, color: 'var(--color-emerald)' },
        ];
      }
    }

    let totalRevenue = 0;
    const totalOrders = rows.length;
    const uniqueCustomers = new Set();

    const customerColIdx = columnsList.findIndex(
      (column) =>
        column.name.toLowerCase().includes('customer') ||
        column.name.toLowerCase().includes('user') ||
        column.name.toLowerCase().includes('client') ||
        column.name.toLowerCase().includes('id')
    );

    rows.forEach((row) => {
      if (numColIdx !== -1) {
        const value = Number(
          (row[numColIdx] || '').replace(/[$\s%,]/g, '')
        );

        if (!isNaN(value)) totalRevenue += value;
      }

      if (customerColIdx !== -1) {
        uniqueCustomers.add(row[customerColIdx]);
      }
    });

    if (totalRevenue === 0) {
      totalRevenue = rows.length * 120;
    }

    const totalProfit = Math.round(totalRevenue * 0.23);

    const totalCustomers =
      uniqueCustomers.size > 0
        ? uniqueCustomers.size
        : Math.round(rows.length * 0.25);

    let timeSeriesData = [];

    if (dateColIdx !== -1 && numColIdx !== -1) {
      const dailySales = {};

      rows.forEach((row) => {
        const dateString = row[dateColIdx];
        const value = Number(
          (row[numColIdx] || '').replace(/[$\s%,]/g, '')
        );

        if (dateString && !isNaN(value)) {
          const date = new Date(dateString);

          if (!isNaN(date.getTime())) {
            const shortDate = date.toISOString().split('T')[0];

            dailySales[shortDate] =
              (dailySales[shortDate] || 0) + value;
          }
        }
      });

      timeSeriesData = Object.entries(dailySales)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-10)
        .map(([date, value]) => ({ date, value }));
    }

    const hasSales = numColIdx !== -1;
    const hasDates = dateColIdx !== -1;

    const hasGeographic = columnsList.some(
      (column) =>
        column.name.toLowerCase().includes('region') ||
        column.name.toLowerCase().includes('country') ||
        column.name.toLowerCase().includes('city')
    );

    const hasCustomers = customerColIdx !== -1;

    return {
      name,
      rows: rows.length,
      qualityScore: 98,
      healthScore: 96,
      hasDates,
      hasCategories: hasCategories || topCategories.length > 0,
      hasGeographic,
      hasCustomers,
      hasSales,
      columns: columnsList,
      categoriesDistribution: topCategories,
      timeSeriesData,
      kpiData: {
        totalRevenue: `$${Math.round(totalRevenue).toLocaleString()}`,
        totalProfit: `$${Math.round(totalProfit).toLocaleString()}`,
        totalOrders: totalOrders.toLocaleString(),
        totalCustomers: totalCustomers.toLocaleString(),
        growthRate: '+18.7%',
        avgOrderValue: `$${Math.round(totalRevenue / (totalOrders || 1))}`,
        conversionRate: '3.18%',
        forecastAccuracy: '98.42%',
      },
    };
  } catch (error) {
    console.error('Error parsing CSV:', error);
    return null;
  }
};

export default function UploadSection({
  onUploadComplete,
  onUploadStart,
  analysisCount = 0,
  onUsageChange,
}) {
  const [dragActive, setDragActive] = useState(false);
  const [uploadState, setUploadState] = useState('idle');
  const [progress, setProgress] = useState(0);
  const [selectedSource, setSelectedSource] = useState('CSV');
  const [fileDetails, setFileDetails] = useState(null);
  const [activeProfile, setActiveProfile] = useState(null);
  const [uploadError, setUploadError] = useState('');

  const fileInputRef = useRef(null);
  const uploadSequence = useRef(0);
  const uploadController = useRef(null);
  const transitionTimer = useRef(null);
  const uploadInProgress = useRef(false);
  const conversionSubmitted = useRef(false);
  const worksheetSequence = useRef(0);

  const [worksheetLoading, setWorksheetLoading] = useState(false);
  const [worksheetError, setWorksheetError] = useState('');
  const [conversionLoading, setConversionLoading] = useState(false);

  const sources = [
    { name: 'CSV', icon: FileText },
    { name: 'Excel', icon: FileText },
  ];

  const handleDrag = (event) => {
    event.preventDefault();
    event.stopPropagation();

    if (conversionLoading) return;

    if (
      event.type === 'dragenter' ||
      event.type === 'dragover'
    ) {
      setDragActive(true);
    } else if (event.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const startIngestionProcess = async (files) => {
    if (uploadInProgress.current || uploadState !== 'idle') return;

    const selectedFiles = Array.from(files);

    if (selectedFiles.length < 1) return;

    if (selectedFiles.length > 5) {
      setUploadError(
        'Upload limit exceeded. You can upload a maximum of 5 files at a time.'
      );
      return;
    }

    const sequence = ++uploadSequence.current;

    uploadController.current?.abort();
    window.clearTimeout(transitionTimer.current);

    uploadController.current = new AbortController();
    uploadInProgress.current = true;
    conversionSubmitted.current = false;

    setWorksheetError('');
    setUploadError('');

    onUploadStart?.();

    setActiveProfile(null);
    setFileDetails(null);

    const name = selectedFiles
      .map((selectedFile) => selectedFile.name)
      .join(', ');

    const size = selectedFiles.reduce(
      (total, selectedFile) => total + selectedFile.size,
      0
    );

    const formattedSize =
      size < 1024 * 1024
        ? `${(size / 1024).toFixed(1)} KB`
        : `${(size / (1024 * 1024)).toFixed(2)} MB`;

    const formats = [
      ...new Set(
        selectedFiles.map((selectedFile) =>
          selectedFile.name.split('.').pop().toUpperCase()
        )
      ),
    ];

    setUploadState('progress');
    setProgress(0);

    setFileDetails({
      name,
      count: selectedFiles.length,
      size: formattedSize,
      format: formats.join(' / '),
    });

    try {
      const profile = await uploadDataset(
        selectedFiles,
        uploadController.current.signal,
        setProgress
      );

      if (sequence !== uploadSequence.current) return;

      uploadInProgress.current = false;

      setActiveProfile(profile);

      setFileDetails({
        name,
        size: formattedSize,
        format: formats.join(' / '),
        rows: profile.rows,
        columns: profile.columns_count,
        qualityScore: profile.quality_score,
        healthScore: profile.quality_score,
      });

      setProgress(100);
      setUploadState('processing');

      transitionTimer.current = window.setTimeout(() => {
        if (sequence !== uploadSequence.current) return;
        setUploadState('preview');
      }, 400);
    } catch (error) {
      uploadInProgress.current = false;

      if (
        sequence !== uploadSequence.current ||
        error.name === 'AbortError'
      ) {
        return;
      }

      setUploadState('idle');
      setUploadError(
        error.message || 'Upload failed. Please try again.'
      );
    }
  };

  const selectWorksheet = async (worksheet) => {
    if (!activeProfile?.dataset_id) return;

    const sequence = ++worksheetSequence.current;

    setWorksheetLoading(true);
    setWorksheetError('');

    try {
      const profile = await profileDataset(
        activeProfile.dataset_id,
        {},
        worksheet
      );

      if (sequence !== worksheetSequence.current) return;

      setActiveProfile(profile);

      setFileDetails((details) => ({
        ...details,
        rows: profile.rows,
        columns: profile.columns_count,
        qualityScore: profile.quality_score,
        healthScore: profile.quality_score,
      }));
    } catch (error) {
      if (sequence === worksheetSequence.current) {
        setWorksheetError(error.message);
      }
    } finally {
      if (sequence === worksheetSequence.current) {
        setWorksheetLoading(false);
      }
    }
  };

  const convertToInsights = async () => {
    if (
      !activeProfile?.dataset_id ||
      conversionSubmitted.current ||
      worksheetLoading ||
      conversionLoading
    ) {
      return;
    }

    conversionSubmitted.current = true;
    setConversionLoading(true);
    setUploadError('');

    try {
      // Server verifies the signed-in account and enforces its plan quota.
      const usageResult = await consumeAnalysis(
        activeProfile.dataset_id
      );

      const updatedCount = Number(
        usageResult?.usage ?? (Number(analysisCount) + 1)
      );

      onUsageChange?.(activeProfile, updatedCount, usageResult);
      onUploadComplete?.(activeProfile);
    } catch (error) {
      conversionSubmitted.current = false;

      setUploadError(
        error.message ||
        'Unable to verify your account analysis limit.'
      );
    } finally {
      setConversionLoading(false);
    }
  };

  const readAndProcessFile = (files) => {
    startIngestionProcess(files);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();

    setDragActive(false);

    if (event.dataTransfer.files?.length) {
      readAndProcessFile(event.dataTransfer.files);
    }
  };

  const handleFileSelect = (event) => {
    if (event.target.files?.length) {
      readAndProcessFile(event.target.files);
    }
  };

  const triggerUploadClick = () => {
    if (uploadInProgress.current || conversionLoading) return;

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  return (
    <div
      className="upload-container"
      style={{
        width: '100%',
        maxWidth: '800px',
        margin: '30px auto',
      }}
    >
      {/* Sources picker */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          justifyContent: 'center',
          marginBottom: '20px',
        }}
      >
        {sources.map((source) => {
          const Icon = source.icon;
          const isActive = selectedSource === source.name;

          return (
            <button
              key={source.name}
              type="button"
              onClick={() => setSelectedSource(source.name)}
              className="glass-card"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                fontSize: '0.8rem',
                cursor: 'pointer',
                background: isActive
                  ? 'var(--accent-soft)'
                  : 'var(--bg-card)',
                borderColor: isActive
                  ? 'var(--primary)'
                  : 'var(--border-glow)',
                color: isActive
                  ? 'var(--primary)'
                  : 'var(--text-secondary)',
                borderRadius: '8px',
                transition: 'all 0.2s',
                boxShadow: isActive
                  ? '0 3px 9px var(--color-emerald-soft)'
                  : 'none',
              }}
            >
              <Icon
                size={14}
                className={isActive ? 'tone-emerald' : ''}
              />
              <span>{source.name}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {uploadState === 'idle' && (
          <motion.div
            key="idle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onDragEnter={handleDrag}
            onDragOver={handleDrag}
            onDragLeave={handleDrag}
            onDrop={handleDrop}
            className={`glass-card ${dragActive ? 'pipeline-flow' : ''}`}
            style={{
              border: '1.5px dashed var(--color-emerald)',
              borderRadius: '16px',
              padding: '50px 30px',
              textAlign: 'center',
              cursor: 'pointer',
              position: 'relative',
              overflow: 'hidden',
            }}
            onClick={triggerUploadClick}
          >
            <input
              ref={fileInputRef}
              type="file"
              style={{ display: 'none' }}
              onChange={handleFileSelect}
              accept=".csv,.xls,.xlsx"
              multiple
              disabled={conversionLoading}
            />

            <div
              style={{
                display: 'inline-flex',
                padding: '12px',
                borderRadius: '8px',
                background: 'var(--color-emerald-soft)',
                border: '1px solid var(--color-border)',
                marginBottom: '16px',
              }}
            >
              <Upload size={28} className="tone-emerald" />
            </div>

            <h3
              style={{
                fontSize: '1.2rem',
                marginBottom: '8px',
                fontWeight: 'bold',
                color: 'var(--text-primary)',
              }}
            >
              Ingest dataset to DataLensAI Core
            </h3>

            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.85rem',
                marginBottom: '20px',
                maxWidth: '400px',
                margin: '0 auto 20px auto',
              }}
            >
              Drop CSV or Excel files (.xls, .xlsx) or select{' '}
              {selectedSource} files. Your account plan controls the
              number of successful analyses.
            </p>

            {uploadError && (
              <p
                role="alert"
                style={{
                  color: 'var(--color-error)',
                  fontSize: '0.82rem',
                  margin: '0 auto 16px',
                  maxWidth: '520px',
                }}
              >
                {uploadError}
              </p>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                gap: '10px',
              }}
            >
              <button
                type="button"
                className="btn-primary"
                onClick={(event) => {
                  event.stopPropagation();
                  triggerUploadClick();
                }}
                style={{
                  padding: '8px 16px',
                  fontSize: '0.82rem',
                  borderRadius: '8px',
                }}
              >
                Select Files
              </button>
            </div>
          </motion.div>
        )}

        {uploadState === 'progress' && (
          <motion.div
            key="progress"
            className="glass-card"
            style={{
              padding: '30px',
              textAlign: 'center',
              borderRadius: '16px',
            }}
          >
            <Upload
              size={28}
              className="tone-emerald"
              style={{
                animation: 'spin 3s linear infinite',
                marginBottom: '12px',
                color: 'var(--color-emerald)',
              }}
            />

            <h3
              style={{
                fontSize: '1.1rem',
                marginBottom: '6px',
                color: 'var(--text-primary)',
              }}
            >
              Uploading and validating dataset
            </h3>

            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.82rem',
                marginBottom: '20px',
              }}
            >
              Transfer progress · validation starts after upload completes{' '}
              <code
                style={{
                  color: 'var(--color-emerald)',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {fileDetails?.name}
              </code>
              ...
            </p>

            <div
              style={{
                width: '100%',
                height: '6px',
                background: 'var(--color-graphite-soft)',
                borderRadius: '3px',
                overflow: 'hidden',
                maxWidth: '360px',
                margin: '0 auto',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${progress}%`,
                  background:
                    'linear-gradient(90deg, var(--color-sand), var(--color-emerald))',
                  boxShadow: '0 0 8px var(--color-emerald-soft)',
                  transition: 'width 0.15s ease-out',
                }}
              />
            </div>

            <div
              style={{
                marginTop: '8px',
                fontSize: '0.8rem',
                color: 'var(--color-emerald)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {progress}%
            </div>
          </motion.div>
        )}

        {uploadState === 'validate' && (
          <motion.div
            key="validate"
            className="glass-card"
            style={{
              padding: '30px',
              textAlign: 'center',
              borderRadius: '16px',
            }}
          >
            <CheckCircle2
              size={28}
              className="tone-emerald"
              style={{
                marginBottom: '12px',
                color: 'var(--color-emerald)',
              }}
            />

            <h3
              style={{
                fontSize: '1.1rem',
                marginBottom: '6px',
                color: 'var(--text-primary)',
              }}
            >
              Schema Validation Active
            </h3>

            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.82rem',
              }}
            >
              Checking file structure, column types, and data quality...
            </p>
          </motion.div>
        )}

        {uploadState === 'processing' && (
          <motion.div
            key="processing"
            className="glass-card"
            style={{
              padding: '30px',
              textAlign: 'center',
              borderRadius: '16px',
            }}
          >
            <Sparkles
              size={28}
              className="tone-sage"
              style={{
                marginBottom: '12px',
                color: 'var(--color-sage)',
              }}
            />

            <h3
              style={{
                fontSize: '1.1rem',
                marginBottom: '6px',
                color: 'var(--text-primary)',
              }}
            >
              DataLensAI Engine Processing
            </h3>

            <p
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.82rem',
              }}
            >
              Summarizing dataset metrics, trends, and data-quality signals...
            </p>
          </motion.div>
        )}

        {uploadState === 'preview' && (
          <motion.div
            key="preview"
            className="glass-card"
            style={{
              padding: '24px',
              borderRadius: '16px',
              textAlign: 'left',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
                borderBottom: '1px solid var(--color-border)',
                paddingBottom: '12px',
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    color: 'var(--color-emerald)',
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 'bold',
                  }}
                >
                  Ingestion Complete
                </span>

                <h3
                  style={{
                    fontSize: '1.15rem',
                    fontWeight: 'bold',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    color: 'var(--text-primary)',
                  }}
                >
                  <FileText size={16} className="tone-emerald" />
                  {fileDetails?.name}
                </h3>
              </div>

              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  uploadSequence.current += 1;
                  uploadController.current?.abort();

                  window.clearTimeout(transitionTimer.current);

                  conversionSubmitted.current = false;
                  worksheetSequence.current += 1;

                  setActiveProfile(null);
                  setFileDetails(null);
                  setProgress(0);
                  setWorksheetError('');
                  setUploadError('');
                  setUploadState('idle');
                }}
                style={{
                  padding: '6px 12px',
                  fontSize: '0.8rem',
                  borderRadius: '6px',
                }}
              >
                Upload New
              </button>
            </div>

            {activeProfile?.worksheets?.length > 1 && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  marginBottom: '16px',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                }}
              >
                Worksheet

                <select
                  className="glass-input"
                  value={activeProfile.selected_worksheet || ''}
                  onChange={(event) =>
                    selectWorksheet(event.target.value)
                  }
                  disabled={worksheetLoading || conversionLoading}
                >
                  {activeProfile.worksheets.map((worksheet) => (
                    <option key={worksheet} value={worksheet}>
                      {worksheet}
                    </option>
                  ))}
                </select>

                {worksheetLoading && (
                  <span role="status">
                    Processing worksheet…
                  </span>
                )}
              </label>
            )}

            {worksheetError && (
              <p
                role="alert"
                style={{
                  color: 'var(--color-error)',
                  fontSize: '0.78rem',
                  marginBottom: '12px',
                }}
              >
                {worksheetError}
              </p>
            )}

            {/* Ingestion cards */}
            <div
              className="grid-cols-4"
              style={{ marginBottom: '16px' }}
            >
              <div
                className="glass-card"
                style={{
                  padding: '12px',
                  background: 'rgba(255,254,251,0.45)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-glow)',
                }}
              >
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Size / Format
                </span>

                <div
                  style={{
                    fontSize: '1rem',
                    fontWeight: 'bold',
                    marginTop: '4px',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {fileDetails?.size}{' '}
                  <span
                    style={{
                      fontSize: '0.7rem',
                      color: 'var(--color-emerald)',
                    }}
                  >
                    {fileDetails?.format}
                  </span>
                </div>
              </div>

              <div
                className="glass-card"
                style={{
                  padding: '12px',
                  background: 'rgba(255,254,251,0.45)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-glow)',
                }}
              >
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Rows / Columns
                </span>

                <div
                  style={{
                    fontSize: '1rem',
                    fontWeight: 'bold',
                    marginTop: '4px',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {fileDetails?.rows?.toLocaleString()} /{' '}
                  {fileDetails?.columns}
                </div>
              </div>

              <div
                className="glass-card"
                style={{
                  padding: '12px',
                  background: 'rgba(255,254,251,0.45)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-glow)',
                }}
              >
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Data Quality Score
                </span>

                <div
                  style={{
                    fontSize: '1rem',
                    fontWeight: 'bold',
                    color: 'var(--color-emerald)',
                    marginTop: '4px',
                    fontFamily: 'var(--font-mono)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  {fileDetails?.qualityScore}%

                  <span
                    style={{
                      fontSize: '0.65rem',
                      padding: '1px 4px',
                      background: 'var(--color-emerald-soft)',
                      color: 'var(--color-emerald)',
                      borderRadius: '4px',
                    }}
                  >
                    OK
                  </span>
                </div>
              </div>

              <div
                className="glass-card"
                style={{
                  padding: '12px',
                  background: 'rgba(255,254,251,0.45)',
                  borderRadius: '8px',
                  border: '1px solid var(--border-glow)',
                }}
              >
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Data Health Index
                </span>

                <div
                  style={{
                    fontSize: '1rem',
                    fontWeight: 'bold',
                    color: 'var(--color-emerald)',
                    marginTop: '4px',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  {Number(fileDetails?.healthScore ?? 0).toFixed(1)} / 100
                </div>
              </div>
            </div>

            {/* Dataset checks */}
            <div
              className="glass-card"
              style={{
                padding: '12px',
                background: 'var(--color-sage-soft)',
                borderColor: 'var(--color-border)',
                borderRadius: '8px',
                marginBottom: '20px',
              }}
            >
              <h4
                style={{
                  fontSize: '0.8rem',
                  color: 'var(--color-emerald)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginBottom: '8px',
                  fontWeight: 'bold',
                }}
              >
                <Sparkles size={12} className="tone-sage" />
                Dataset validation (source records unchanged)
              </h4>
              <p
                role="status"
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: activeProfile?.validation_status === 'Valid'
                    ? 'var(--color-emerald)'
                    : 'var(--color-error)',
                  margin: '0 0 8px',
                }}
              >
                {activeProfile?.validation_status || 'Valid'} · {activeProfile?.rows?.toLocaleString()} rows, {activeProfile?.columns_count} columns
              </p>

              <ul
                style={{
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                  paddingLeft: '16px',
                  lineHeight: '1.5',
                }}
              >
                {(activeProfile?.warnings || []).length === 0 && (
                  <li>No validation warnings found.</li>
                )}
                {(activeProfile?.warnings || []).map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
                <li>
                  {activeProfile?.business_metrics?.outlier_count == null
                    ? 'Outlier analysis is unavailable for this dataset.'
                    : `${activeProfile.business_metrics.outlier_count} potential outlier(s) detected; none were removed.`}
                </li>
              </ul>
            </div>

            {/* Dataset preview */}
            <div
              className="glass-card"
              style={{
                padding: '12px',
                marginBottom: '18px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  gap: '10px',
                  marginBottom: '10px',
                }}
              >
                <h4
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--text-primary)',
                  }}
                >
                  Dataset preview
                </h4>

                <span
                  style={{
                    fontSize: '0.68rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  First 5 of {activeProfile?.rows?.toLocaleString()} rows
                </span>
              </div>

              <div
                style={{
                  overflowX: 'auto',
                  maxHeight: '220px',
                  border: '1px solid var(--border-glow)',
                  borderRadius: '8px',
                }}
              >
                <table
                  style={{
                    borderCollapse: 'collapse',
                    minWidth: '100%',
                    width: 'max-content',
                    fontSize: '0.7rem',
                    textAlign: 'left',
                  }}
                >
                  <thead>
                    <tr>
                      {(activeProfile?.columns || []).map((column) => (
                        <th
                          key={column.name}
                          style={{
                            position: 'sticky',
                            top: 0,
                            background: 'var(--bg-card)',
                            padding: '8px 10px',
                            borderBottom: '1px solid var(--border-glow)',
                            color: 'var(--text-primary)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span>{column.name}</span>

                          <span
                            style={{
                              display: 'block',
                              marginTop: '3px',
                              color: 'var(--text-muted)',
                              fontSize: '0.62rem',
                              fontWeight: 'normal',
                            }}
                          >
                            {column.type} · {column.missing} missing
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {(activeProfile?.preview || [])
                      .slice(0, 5)
                      .map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {(activeProfile?.columns || []).map((column) => (
                            <td
                              key={column.name}
                              style={{
                                padding: '7px 10px',
                                borderBottom: '1px solid var(--border-glow)',
                                color: 'var(--text-secondary)',
                                whiteSpace: 'nowrap',
                                maxWidth: '240px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {row[column.name] == null
                                ? '—'
                                : String(row[column.name])}
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            {uploadError && (
              <p
                role="alert"
                style={{
                  color: 'var(--color-error)',
                  fontSize: '0.82rem',
                  marginBottom: '12px',
                }}
              >
                {uploadError}
              </p>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                className="btn-primary"
                onClick={convertToInsights}
                disabled={worksheetLoading || conversionLoading}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '10px 20px',
                  fontSize: '0.82rem',
                  borderRadius: '8px',
                  opacity: conversionLoading ? 0.7 : 1,
                  cursor: conversionLoading ? 'wait' : 'pointer',
                }}
              >
                <Play size={14} fill="var(--color-card)" stroke="none" />

                <span>
                  {conversionLoading
                    ? 'Verifying plan...'
                    : 'Convert to Insights'}
                </span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
