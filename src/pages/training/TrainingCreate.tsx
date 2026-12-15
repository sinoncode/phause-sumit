import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHead } from '../../components/shell/PageHead';
import { apiClient, API_BASE_URL } from '../../api/client';
import { getAppToken, useAuthStore } from '../../stores/auth.store';
import './TrainingCreate.css';

type VideoSource = 'upload' | 'url';

interface TrainingQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctAnswer: number;
}

interface TrainingVideoSection {
  id: string;
  title: string;
  sourceType: VideoSource;
  file: File | null;
  videoUrl: string;
  questions: TrainingQuestion[];
}

interface TrainingDraft {
  title: string;
  category: string;
  slug: string;
  videos: TrainingVideoSection[];
}

interface UploadedVideoResponse {
  url?: string;
  videoUrl?: string;
  contentRef?: string;
  data?: {
    url?: string;
    videoUrl?: string;
    contentRef?: string;
  };
}

const VIDEO_UPLOAD_ENDPOINT = '/api/training/videos/upload';
const TRAINING_CREATE_ENDPOINT = '/api/training/modules';
const MIN_OPTIONS = 6;
const MAX_VIDEO_SIZE_MB = 500;
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];

const makeId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const makeQuestion = (): TrainingQuestion => ({
  id: makeId(),
  prompt: '',
  options: Array.from({ length: MIN_OPTIONS }, () => ''),
  correctAnswer: -1,
});

const makeVideo = (): TrainingVideoSection => ({
  id: makeId(),
  title: '',
  sourceType: 'upload',
  file: null,
  videoUrl: '',
  questions: [makeQuestion()],
});

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

function getUploadedUrl(response: UploadedVideoResponse): string {
  return (
    response.url ??
    response.videoUrl ??
    response.contentRef ??
    response.data?.url ??
    response.data?.videoUrl ??
    response.data?.contentRef ??
    ''
  );
}

async function uploadTrainingVideo(file: File): Promise<string> {
  const token = getAppToken();
  if (!token) throw new Error('Your session has expired. Please sign in again.');

  const formData = new FormData();
  formData.append('video', file);

  const authState = useAuthStore.getState();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (authState.orgId) headers['x-tenant-id'] = authState.orgId;

  const response = await fetch(`${API_BASE_URL}${VIDEO_UPLOAD_ENDPOINT}`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const rawText = await response.text();
  let result: UploadedVideoResponse & { message?: string } = {};
  try {
    result = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error('The video upload service returned an unreadable response.');
  }

  if (!response.ok) {
    throw new Error(result.message || `Video upload failed (${response.status}).`);
  }

  const url = getUploadedUrl(result);
  if (!url) {
    throw new Error('Upload succeeded, but the response did not contain a video URL. Check the upload API response format.');
  }
  return url;
}

function validateDraft(draft: TrainingDraft): string | null {
  if (!draft.title.trim()) return 'Enter a training title.';
  if (!draft.category.trim()) return 'Enter a training category.';
  if (!draft.slug.trim()) return 'Enter a module slug.';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)) {
    return 'Use a valid slug: lowercase letters, numbers, and hyphens only.';
  }
  if (draft.videos.length === 0) return 'Add at least one video section.';

  for (let videoIndex = 0; videoIndex < draft.videos.length; videoIndex += 1) {
    const video = draft.videos[videoIndex];
    const label = `Video ${videoIndex + 1}`;

    if (video.sourceType === 'upload' && !video.file) {
      return `Choose a video file for ${label}, or switch to the video URL option.`;
    }
    if (video.sourceType === 'url' && !video.videoUrl.trim()) {
      return `Enter a video URL for ${label}.`;
    }
    if (video.questions.length === 0) return `Add at least one question to ${label}.`;

    for (let questionIndex = 0; questionIndex < video.questions.length; questionIndex += 1) {
      const question = video.questions[questionIndex];
      const questionLabel = `${label}, question ${questionIndex + 1}`;
      if (!question.prompt.trim()) return `Enter the question text for ${questionLabel}.`;
      if (question.options.length < MIN_OPTIONS) {
        return `${questionLabel} must have at least ${MIN_OPTIONS} options.`;
      }
      if (question.options.some((option) => !option.trim())) {
        return `Fill in every option for ${questionLabel}.`;
      }
      if (
        !Number.isInteger(question.correctAnswer) ||
        question.correctAnswer < 0 ||
        question.correctAnswer >= question.options.length
      ) {
        return `Select the correct answer for ${questionLabel}.`;
      }
    }
  }

  return null;
}

export function TrainingCreate() {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<TrainingDraft>({
    title: '',
    category: '',
    slug: '',
    videos: [],
  });
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const questionCount = useMemo(
    () => draft.videos.reduce((total, video) => total + video.questions.length, 0),
    [draft.videos],
  );

  function updateTraining<K extends keyof TrainingDraft>(key: K, value: TrainingDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateVideo(videoId: string, updater: (video: TrainingVideoSection) => TrainingVideoSection) {
    setDraft((current) => ({
      ...current,
      videos: current.videos.map((video) => (video.id === videoId ? updater(video) : video)),
    }));
  }

  function addVideo() {
    setDraft((current) => ({ ...current, videos: [...current.videos, makeVideo()] }));
    setError('');
  }

  function removeVideo(videoId: string) {
    setDraft((current) => ({
      ...current,
      videos: current.videos.filter((video) => video.id !== videoId),
    }));
  }

  function addQuestion(videoId: string) {
    updateVideo(videoId, (video) => ({
      ...video,
      questions: [...video.questions, makeQuestion()],
    }));
  }

  function updateQuestion(
    videoId: string,
    questionId: string,
    updater: (question: TrainingQuestion) => TrainingQuestion,
  ) {
    updateVideo(videoId, (video) => ({
      ...video,
      questions: video.questions.map((question) =>
        question.id === questionId ? updater(question) : question,
      ),
    }));
  }

  function removeQuestion(videoId: string, questionId: string) {
    updateVideo(videoId, (video) => ({
      ...video,
      questions: video.questions.filter((question) => question.id !== questionId),
    }));
  }

  function addOption(videoId: string, questionId: string) {
    updateQuestion(videoId, questionId, (question) => ({
      ...question,
      options: [...question.options, ''],
    }));
  }

  function removeOption(videoId: string, questionId: string, optionIndex: number) {
    updateQuestion(videoId, questionId, (question) => {
      const options = question.options.filter((_, index) => index !== optionIndex);
      const correctAnswer =
        question.correctAnswer === optionIndex
          ? -1
          : question.correctAnswer > optionIndex
            ? question.correctAnswer - 1
            : question.correctAnswer;
      return { ...question, options, correctAnswer };
    });
  }

  function handleFile(videoId: string, file: File | undefined) {
    if (!file) return;
    if (!ALLOWED_VIDEO_TYPES.includes(file.type)) {
      setError('Use an MP4, WebM, OGG, or MOV video file.');
      return;
    }
    if (file.size > MAX_VIDEO_SIZE_MB * 1024 * 1024) {
      setError(`The video must be smaller than ${MAX_VIDEO_SIZE_MB} MB.`);
      return;
    }
    setError('');
    updateVideo(videoId, (video) => ({ ...video, file, videoUrl: '', sourceType: 'upload' }));
  }

  async function handlePublish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    const validationError = validateDraft(draft);
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    try {
      const videoPayload = [];

      for (let index = 0; index < draft.videos.length; index += 1) {
        const video = draft.videos[index];
        let contentRef = video.videoUrl.trim();

        if (video.sourceType === 'upload' && video.file) {
          setUploadStatus(`Uploading video ${index + 1} of ${draft.videos.length}…`);
          contentRef = await uploadTrainingVideo(video.file);
        }

        videoPayload.push({
          title: video.title.trim() || `Video ${index + 1}`,
          contentRef,
          questions: video.questions.map((question) => ({
            question: question.prompt.trim(),
            options: question.options.map((option) => option.trim()),
            correctAnswer: question.correctAnswer,
          })),
        });
      }

      setUploadStatus('Publishing training…');

      await apiClient.post(TRAINING_CREATE_ENDPOINT, getAppToken, {
        name: draft.title.trim(),
        title: draft.title.trim(),
        category: draft.category.trim(),
        slug: draft.slug.trim(),
        videos: videoPayload,
      });

      setSuccess('Training published successfully.');
      window.setTimeout(() => navigate('/training'), 900);
    } catch (publishError) {
      setError(
        publishError instanceof Error
          ? publishError.message
          : 'Unable to publish this training. Please try again.',
      );
    } finally {
      setBusy(false);
      setUploadStatus('');
    }
  }

  return (
    <main className="training-builder">
      <PageHead
        title="Create Training"
        subtitle="Build a video-based training module with multiple-choice knowledge checks."
        actions={
          <button type="button" className="ax-btn ax-btn--secondary" onClick={() => navigate('/training')}>
            Cancel
          </button>
        }
      />

      <form onSubmit={handlePublish} className="training-builder__form">
        <section className="ax-card training-builder__panel">
          <div className="training-builder__section-heading">
            <div>
              <span className="training-builder__eyebrow">STEP 01</span>
              <h2>Training information</h2>
              <p>Start with the basic details of your learning module.</p>
            </div>
            <span className="training-builder__step-icon">01</span>
          </div>

          <div className="training-builder__fields">
            <label className="training-builder__field training-builder__field--full">
              <span>Training title <b>*</b></span>
              <input
                className="ax-input"
                value={draft.title}
                onChange={(event) => {
                  const title = event.target.value;
                  setDraft((current) => ({
                    ...current,
                    title,
                    slug: slugManuallyEdited ? current.slug : slugify(title),
                  }));
                }}
                placeholder="e.g. Recognising phishing emails"
                required
              />
            </label>

            <label className="training-builder__field">
              <span>Category <b>*</b></span>
              <input
                className="ax-input"
                value={draft.category}
                onChange={(event) => updateTraining('category', event.target.value)}
                placeholder="e.g. Phishing awareness"
                required
              />
            </label>

            <label className="training-builder__field">
              <span>Module slug <b>*</b></span>
              <input
                className="ax-input"
                value={draft.slug}
                onChange={(event) => {
                  setSlugManuallyEdited(true);
                  updateTraining('slug', slugify(event.target.value));
                }}
                placeholder="recognising-phishing-emails"
                required
              />
              <small>Used in the module URL. Lowercase letters, numbers and hyphens.</small>
            </label>
          </div>
        </section>

        <section className="training-builder__content-heading">
          <div>
            <span className="training-builder__eyebrow">STEP 02</span>
            <h2>Training content</h2>
            <p>Add videos and attach knowledge-check questions to each video.</p>
          </div>
          <div className="training-builder__stats">
            <span>{draft.videos.length} videos</span>
            <span>{questionCount} questions</span>
          </div>
        </section>

        {draft.videos.map((video, videoIndex) => (
          <VideoEditor
            key={video.id}
            video={video}
            videoIndex={videoIndex}
            disabled={busy}
            onChange={(updater) => updateVideo(video.id, updater)}
            onRemove={() => removeVideo(video.id)}
            onFile={(file) => handleFile(video.id, file)}
            onAddQuestion={() => addQuestion(video.id)}
            onUpdateQuestion={(questionId, updater) => updateQuestion(video.id, questionId, updater)}
            onRemoveQuestion={(questionId) => removeQuestion(video.id, questionId)}
            onAddOption={(questionId) => addOption(video.id, questionId)}
            onRemoveOption={(questionId, optionIndex) => removeOption(video.id, questionId, optionIndex)}
          />
        ))}

        <button type="button" className="training-builder__add-video" onClick={addVideo} disabled={busy}>
          <span className="training-builder__add-icon">+</span>
          <span>
            <strong>{draft.videos.length ? 'Add another video' : 'Add video'}</strong>
            <small>Create a new video section with its own questions.</small>
          </span>
        </button>

        {error && <div className="training-builder__alert training-builder__alert--error" role="alert">{error}</div>}
        {success && <div className="training-builder__alert training-builder__alert--success" role="status">{success}</div>}

        <footer className="training-builder__footer">
          <div className="training-builder__footer-copy">
            <strong>Ready to publish?</strong>
            <span>{draft.videos.length} video sections · {questionCount} questions</span>
          </div>
          <div className="training-builder__footer-actions">
            <button type="button" className="ax-btn ax-btn--secondary" onClick={() => navigate('/training')} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className={`ax-btn ax-btn--primary ax-btn--lg${busy ? ' is-loading' : ''}`} disabled={busy}>
              <span className="ax-btn__spinner" aria-hidden="true" />
              <span className="ax-btn__label">{busy ? uploadStatus || 'Publishing…' : 'Publish Training'}</span>
            </button>
          </div>
        </footer>
      </form>
    </main>
  );
}

function VideoEditor({
  video,
  videoIndex,
  disabled,
  onChange,
  onRemove,
  onFile,
  onAddQuestion,
  onUpdateQuestion,
  onRemoveQuestion,
  onAddOption,
  onRemoveOption,
}: {
  video: TrainingVideoSection;
  videoIndex: number;
  disabled: boolean;
  onChange: (updater: (video: TrainingVideoSection) => TrainingVideoSection) => void;
  onRemove: () => void;
  onFile: (file: File | undefined) => void;
  onAddQuestion: () => void;
  onUpdateQuestion: (id: string, updater: (question: TrainingQuestion) => TrainingQuestion) => void;
  onRemoveQuestion: (id: string) => void;
  onAddOption: (id: string) => void;
  onRemoveOption: (id: string, index: number) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    if (!video.file) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(video.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [video.file]);

  return (
    <section className="ax-card training-builder__video">
      <header className="training-builder__video-header">
        <div className="training-builder__video-title">
          <span className="training-builder__video-number">{String(videoIndex + 1).padStart(2, '0')}</span>
          <div>
            <span className="training-builder__eyebrow">VIDEO SECTION</span>
            <h3>Video {videoIndex + 1}</h3>
          </div>
        </div>
        <button type="button" className="ax-btn ax-btn--ghost ax-btn--sm training-builder__remove" onClick={onRemove} disabled={disabled}>
          Remove video
        </button>
      </header>

      <div className="training-builder__video-body">
        <label className="training-builder__field">
          <span>Video section title <small>(optional)</small></span>
          <input
            className="ax-input"
            value={video.title}
            onChange={(event) => onChange((current) => ({ ...current, title: event.target.value }))}
            placeholder={`e.g. Introduction to ${videoIndex + 1}`}
            disabled={disabled}
          />
        </label>

        <div className="training-builder__source-tabs" role="tablist" aria-label={`Video ${videoIndex + 1} source`}>
          <button
            type="button"
            role="tab"
            aria-selected={video.sourceType === 'upload'}
            className={video.sourceType === 'upload' ? 'is-active' : ''}
            onClick={() => onChange((current) => ({ ...current, sourceType: 'upload', videoUrl: '' }))}
            disabled={disabled}
          >
            Upload video
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={video.sourceType === 'url'}
            className={video.sourceType === 'url' ? 'is-active' : ''}
            onClick={() => onChange((current) => ({ ...current, sourceType: 'url', file: null }))}
            disabled={disabled}
          >
            Video URL
          </button>
        </div>

        {video.sourceType === 'upload' ? (
          <div className="training-builder__upload">
            <label className="training-builder__dropzone">
              <input
                type="file"
                accept="video/mp4,video/webm,video/ogg,video/quicktime"
                onChange={(event) => onFile(event.target.files?.[0])}
                disabled={disabled}
              />
              <span className="training-builder__upload-icon">↑</span>
              <strong>{video.file ? video.file.name : 'Choose a video file'}</strong>
              <span>{video.file ? `${(video.file.size / (1024 * 1024)).toFixed(1)} MB` : 'MP4, WebM, OGG or MOV · Max 500 MB'}</span>
              <em>Browse files</em>
            </label>
            {previewUrl && (
              <video className="training-builder__preview" src={previewUrl} controls preload="metadata">
                Your browser does not support video playback.
              </video>
            )}
          </div>
        ) : (
          <label className="training-builder__field">
            <span>Video reference URL <b>*</b></span>
            <input
              className="ax-input"
              type="url"
              value={video.videoUrl}
              onChange={(event) => onChange((current) => ({ ...current, videoUrl: event.target.value }))}
              placeholder="https://www.youtube.com/watch?v=..."
              disabled={disabled}
            />
            <small>Paste a publicly accessible YouTube, Vimeo or direct video URL.</small>
          </label>
        )}

        <div className="training-builder__questions-heading">
          <div>
            <span className="training-builder__eyebrow">KNOWLEDGE CHECK</span>
            <h4>Questions for this video</h4>
          </div>
          <span className="training-builder__count">{video.questions.length} questions</span>
        </div>

        {video.questions.map((question, questionIndex) => (
          <article className="training-builder__question" key={question.id}>
            <div className="training-builder__question-header">
              <strong>Question {questionIndex + 1}</strong>
              <button
                type="button"
                className="training-builder__text-button"
                onClick={() => onRemoveQuestion(question.id)}
                disabled={disabled}
              >
                Remove
              </button>
            </div>

            <label className="training-builder__field">
              <span>Question <b>*</b></span>
              <textarea
                className="ax-input training-builder__textarea"
                rows={2}
                value={question.prompt}
                onChange={(event) => onUpdateQuestion(question.id, (current) => ({ ...current, prompt: event.target.value }))}
                placeholder="Enter your question..."
                disabled={disabled}
              />
            </label>

            <div className="training-builder__options-heading">
              <span>Answer options <b>*</b></span>
              <small>{question.options.length} options · Minimum 6</small>
            </div>

            <div className="training-builder__options">
              {question.options.map((option, optionIndex) => (
                <div className="training-builder__option" key={`${question.id}-option-${optionIndex}`}>
                  <span className="training-builder__option-letter">{String.fromCharCode(65 + optionIndex)}</span>
                  <input
                    className="ax-input"
                    value={option}
                    onChange={(event) => onUpdateQuestion(question.id, (current) => ({
                      ...current,
                      options: current.options.map((value, index) => index === optionIndex ? event.target.value : value),
                    }))}
                    placeholder={`Option ${optionIndex + 1}`}
                    disabled={disabled}
                    required
                  />
                  {question.options.length > MIN_OPTIONS && (
                    <button
                      type="button"
                      className="training-builder__option-remove"
                      aria-label={`Remove option ${optionIndex + 1}`}
                      onClick={() => onRemoveOption(question.id, optionIndex)}
                      disabled={disabled}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button type="button" className="training-builder__text-button training-builder__add-option" onClick={() => onAddOption(question.id)} disabled={disabled}>
              + Add another option
            </button>

            <label className="training-builder__field training-builder__answer">
              <span>Correct answer <b>*</b></span>
              <select
                className="ax-select"
                value={question.correctAnswer < 0 ? '' : question.correctAnswer}
                onChange={(event) => onUpdateQuestion(question.id, (current) => ({ ...current, correctAnswer: event.target.value === '' ? -1 : Number(event.target.value) }))}
                disabled={disabled}
              >
                <option value="">Select the correct answer</option>
                {question.options.map((option, optionIndex) => (
                  <option key={optionIndex} value={optionIndex}>
                    {String.fromCharCode(65 + optionIndex)} — {option.trim() || `Option ${optionIndex + 1}`}
                  </option>
                ))}
              </select>
            </label>
          </article>
        ))}

        <button type="button" className="training-builder__add-question" onClick={onAddQuestion} disabled={disabled}>
          <span>+</span> Add question
        </button>
      </div>
    </section>
  );
}

export default TrainingCreate;
