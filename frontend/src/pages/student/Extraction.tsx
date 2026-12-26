import { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { StudentLayout } from '../../components/layout';
import { Card, Button, Spinner } from '../../components/ui';
import { Upload, Camera, FileText, AlertCircle, CheckCircle, X } from 'lucide-react';
import { extractionApi } from '../../services/api';
import { toast } from 'react-toastify';
import type { ExtractionJob, DocumentType } from '../../types';
import { ExtractionForm } from './ExtractionForm';
import { toFormValues, toPayload, type ExtractableType, type FormValues, type Row } from './extractionFields';
import { TimetableChoices } from './TimetableChoices';
import { choiceGroups, isAttended, type Answers, type ChoiceGroup } from './choiceGroups';

const POLL_INTERVAL_MS = 2000;
// Five minutes: the server may try two models, twice.
const MAX_POLLS = 150;
// A phone changing networks shouldn't lose the job.
const MAX_FAILED_POLLS = 5;

export function Extraction() {
  const navigate = useNavigate();
  // The job is in the URL, so a reload or a link from the dashboard can pick it up again.
  const [params, setParams] = useSearchParams();
  const [resumedJob] = useState(params.get('job'));
  const [view, setView] = useState<'upload' | 'review' | 'processing'>(resumedJob ? 'processing' : 'upload');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [documentType, setDocumentType] = useState<DocumentType | ''>('');
  const [uploadProgress, setUploadProgress] = useState(resumedJob ? 100 : 0);
  const [extractionJob, setExtractionJob] = useState<ExtractionJob | null>(null);
  const [formValues, setFormValues] = useState<FormValues | null>(null);
  // Read once from the extraction, so editing a class can't change the questions.
  const [groups, setGroups] = useState<ChoiceGroup[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [needsType, setNeedsType] = useState(false);
  const [saving, setSaving] = useState(false);
  const pollTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      handleFileSelect(droppedFile);
    }
  }, []);

  const handleFileSelect = (selectedFile: File) => {
    // Validate file type
    const validTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
    if (!validTypes.includes(selectedFile.type)) {
      toast.error('Please upload a valid image (JPG, PNG) or PDF file');
      return;
    }

    const maxMb = selectedFile.type === 'application/pdf' ? 20 : 10;
    if (selectedFile.size > maxMb * 1024 * 1024) {
      toast.error(`File size must be less than ${maxMb}MB`);
      return;
    }

    setFile(selectedFile);
    
    setPreviewUrl(URL.createObjectURL(selectedFile));
  };

  const handleUpload = async () => {
    if (!file) return;

    try {
      setView('processing');
      setUploadProgress(0);

      // Upload file
      const job = await extractionApi.upload(
        file,
        documentType || undefined,
        (progress) => setUploadProgress(progress)
      );

      if (job.needsManualClassification) {
        setNeedsType(true);
        setDocumentType(job.detectedType ?? '');
        setView('upload');
        return;
      }

      setNeedsType(false);
      setExtractionJob(job);
      setParams({ job: job.id }, { replace: true });
      pollExtractionStatus(job.id);
    } catch (error: any) {
      toast.error(error.message || 'Upload failed');
      setView('upload');
    }
  };

  const openReview = (job: ExtractionJob) => {
    setExtractionJob(job);
    const values = toFormValues(job.documentType as ExtractableType, job.rawExtraction);
    setFormValues(values);
    setGroups(choiceGroups(values.rows));
    setAnswers({});
    setView('review');
  };

  const pollExtractionStatus = (jobId: string) => {
    let polls = 0;
    let failures = 0;

    const poll = async () => {
      try {
        const job = await extractionApi.getJob(jobId);
        failures = 0;
        if (job.status === 'confirmed') {
          toast.info('This document is already saved.');
          resetUpload();
          return;
        }
        // A failed job opens the same form, empty, for manual entry.
        if (job.status === 'needs_review' || job.status === 'failed') {
          openReview(job);
          return;
        }
      } catch (error: any) {
        failures++;
        if (error.code === 'NOT_FOUND' || failures >= MAX_FAILED_POLLS) {
          toast.error(error.message || 'Failed to check extraction status');
          setView('upload');
          return;
        }
      }

      polls++;
      if (polls < MAX_POLLS) {
        pollTimer.current = window.setTimeout(poll, POLL_INTERVAL_MS);
      } else {
        toast.error('This is taking longer than usual. Open it from the dashboard later.');
        setView('upload');
      }
    };

    poll();
  };

  const isShown = (row: Row) => isAttended(row, groups, answers);

  const handleConfirm = async () => {
    if (!extractionJob || !formValues) return;
    const rows = formValues.rows.filter(isShown);
    if (rows.length === 0) {
      toast.error('There are no classes to save. Change your choices or add a class.');
      return;
    }

    try {
      setSaving(true);
      const payload = toPayload(extractionJob.documentType as ExtractableType, { ...formValues, rows });
      const { createdRecords } = await extractionApi.confirm(extractionJob.id, payload);
      toast.success(`Saved ${createdRecords} ${createdRecords === 1 ? 'record' : 'records'}.`);
      navigate('/');
    } catch (error: any) {
      toast.error(error.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async () => {
    if (!extractionJob) return;

    try {
      if (extractionJob.status !== 'failed') await extractionApi.reject(extractionJob.id);
      toast.info('Extraction discarded');
      resetUpload();
    } catch (error: any) {
      toast.error(error.message || 'Failed to discard extraction');
    }
  };

  const resetUpload = () => {
    setFile(null);
    setPreviewUrl('');
    setDocumentType('');
    setNeedsType(false);
    setExtractionJob(null);
    setFormValues(null);
    setUploadProgress(0);
    setParams({}, { replace: true });
    setView('upload');
  };

  useEffect(() => {
    if (resumedJob) pollExtractionStatus(resumedJob);
    return () => window.clearTimeout(pollTimer.current);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Upload View
  if (view === 'upload') {
    return (
      <StudentLayout title="Upload Document" subtitle="Step 1">
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Document Type Selector */}
          <Card>
            <h3 className="font-headline-md text-on-surface mb-4">What are you uploading?</h3>
            {needsType && (
              <p role="alert" className="text-body-sm text-tertiary font-medium mb-3">
                We couldn't tell what this document is. Choose its type, then upload again.
              </p>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { type: 'timetable', label: 'Timetable', icon: 'table_chart' },
                { type: 'result', label: 'Results', icon: 'receipt_long' },
                { type: 'exam_schedule', label: 'Exam Schedule', icon: 'event_note' },
                { type: 'deadline', label: 'Assignment', icon: 'assignment' },
              ].map((item) => (
                <button
                  key={item.type}
                  type="button"
                  aria-pressed={documentType === item.type}
                  onClick={() => setDocumentType(item.type as DocumentType)}
                  className={`p-4 rounded-xl border transition-all ${
                    documentType === item.type
                      ? 'border-primary/40 bg-primary-light'
                      : 'border-transparent bg-surface-container-low hover:bg-surface-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-3xl block mb-2">
                    {item.icon}
                  </span>
                  <span className="font-label-md text-on-surface">{item.label}</span>
                </button>
              ))}
            </div>
            {!documentType && !needsType && (
              <p className="text-body-sm text-on-surface-variant mt-3">
                Or upload first, and we'll auto-detect the type
              </p>
            )}
          </Card>

          {/* Upload Area */}
          <Card>
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative p-12 text-center border-2 border-dashed rounded-2xl transition-colors ${
                isDragging
                  ? 'border-primary/40 bg-primary-light'
                  : 'border-outline-variant/60'
              }`}
            >
              {!file ? (
                <>
                  <Upload className="mx-auto mb-4 text-outline" size={48} />
                  <h3 className="font-headline-md text-on-surface mb-2">
                    Drop your document here
                  </h3>
                  <p className="text-body-sm text-on-surface-variant mb-4">
                    or click to browse (JPG or PNG up to 10MB, PDF up to 20MB)
                  </p>
                  <input
                    type="file"
                    id="file-upload"
                    className="peer sr-only"
                    accept="image/jpeg,image/png,application/pdf"
                    onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                  />
                  <label htmlFor="file-upload" className="inline-block rounded-xl cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-primary">
                    <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-medium text-sm bg-primary-light text-primary hover:bg-primary/10 transition-colors">
                      <FileText size={18} />
                      Browse Files
                    </span>
                  </label>
                  <div className="mt-4">
                    <input
                      type="file"
                      id="camera-upload"
                      className="peer sr-only"
                      accept="image/jpeg,image/png"
                      capture="environment"
                      onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                    />
                    <label
                      htmlFor="camera-upload"
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium cursor-pointer text-on-surface-variant hover:bg-surface-container-low peer-focus-visible:ring-2 peer-focus-visible:ring-primary"
                    >
                      <Camera size={18} />
                      Use Camera
                    </label>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  {previewUrl && file.type.startsWith('image/') && (
                    <img
                      src={previewUrl}
                      alt="Preview"
                      className="max-h-64 mx-auto rounded-xl"
                    />
                  )}
                  <div className="flex items-center justify-center gap-3">
                    <FileText size={20} className="text-primary" />
                    <span className="font-label-md text-on-surface">{file.name}</span>
                    <button
                      onClick={resetUpload}
                      aria-label="Remove file"
                      className="p-1 hover:bg-surface-container-low rounded"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <Button onClick={handleUpload} size="lg" disabled={needsType && !documentType}>
                    <Upload size={18} />
                    Upload & Extract
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* Info Card */}
          <Card variant="outlined" className="bg-surface-container-low">
            <div className="flex gap-3">
              <AlertCircle className="text-primary flex-shrink-0" size={20} />
              <div>
                <h4 className="font-label-md font-bold text-on-surface mb-1">
                  How it works
                </h4>
                <ul className="text-body-sm text-on-surface-variant space-y-1 list-disc list-inside">
                  <li>Upload a photo or scan of your document</li>
                  <li>AI extracts structured data in seconds</li>
                  <li>Review and confirm the extracted information</li>
                </ul>
              </div>
            </div>
          </Card>
        </div>
      </StudentLayout>
    );
  }

  // Processing View
  if (view === 'processing') {
    return (
      <StudentLayout title="Processing Document" subtitle="Step 2">
        <div className="max-w-2xl mx-auto">
          <Card className="text-center p-12">
            <Spinner size="lg" className="mx-auto mb-6" />
            <h3 className="font-headline-md text-on-surface mb-2">
              Reading your document...
            </h3>
            <p className="text-body-md text-on-surface-variant mb-6">
              Our AI is extracting structured data. This can take a minute or two for a detailed document.
            </p>
            {uploadProgress > 0 && (
              <div className="w-full bg-surface-variant rounded-full h-2 mb-2">
                <div
                  className="bg-primary h-2 rounded-full transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
            <p className="text-body-sm text-on-surface-variant">
              {uploadProgress < 100 ? `Uploading... ${uploadProgress}%` : 'Extracting data...'}
            </p>
          </Card>
        </div>
      </StudentLayout>
    );
  }

  // Review View (also used for manual entry when extraction fails)
  if (!extractionJob || !formValues) return null;
  const failed = extractionJob.status === 'failed';
  const highlight = !failed && extractionJob.confidence !== 'high';

  return (
    <StudentLayout title={failed ? 'Enter Details' : 'Review & Confirm'} subtitle="Step 3">
      <div className="max-w-6xl mx-auto space-y-6">
        {(failed || highlight) && (
          <Card className="bg-[#fff8f1] border-[#ffead6]">
            <div className="flex items-start gap-3" role="status">
              <AlertCircle className="text-tertiary flex-shrink-0" size={20} />
              <div>
                <h4 className="font-label-md font-bold text-on-surface mb-1">
                  {failed ? "We couldn't read this document" : 'Please check every field'}
                </h4>
                <p className="text-body-sm text-on-surface-variant">
                  {failed
                    ? 'Enter the details below, or discard and try a clearer image.'
                    : `Our confidence in this extraction is ${extractionJob.confidence ?? 'low'}, so some values may be wrong.`}
                </p>
              </div>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <h3 className="font-headline-md text-on-surface mb-4">Original Document</h3>
            {!file ? (
              <a href={extractionJob.sourceFilePath} target="_blank" rel="noreferrer" className="text-primary font-medium underline">
                Open the document you uploaded
              </a>
            ) : file.type === 'application/pdf' ? (
              <iframe src={previewUrl} title="Original document" className="w-full h-[600px] rounded-xl" />
            ) : (
              <img src={previewUrl} alt="The document you uploaded" className="w-full rounded-xl" />
            )}
          </Card>

          <Card>
            <h3 className="font-headline-md text-on-surface mb-4">
              {failed ? 'Details' : 'Extracted Information'}
            </h3>
            <div className="max-h-[600px] overflow-y-auto custom-scrollbar p-1">
              <ExtractionForm
                id="extraction-form"
                type={extractionJob.documentType as ExtractableType}
                values={formValues}
                highlight={highlight}
                isShown={isShown}
                onChange={setFormValues}
                onSubmit={handleConfirm}
              >
                {groups.length > 0 && <TimetableChoices groups={groups} answers={answers} onChange={setAnswers} />}
              </ExtractionForm>
            </div>

            <div className="flex gap-3 mt-6 pt-6 border-t border-outline-variant/20">
              <Button variant="outline" onClick={handleReject} disabled={saving} className="flex-1">
                <X size={18} />
                Discard
              </Button>
              <Button type="submit" form="extraction-form" loading={saving} className="flex-1">
                <CheckCircle size={18} />
                Confirm & Save
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </StudentLayout>
  );
}
