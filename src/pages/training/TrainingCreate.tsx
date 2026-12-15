import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHead } from '../../components/shell/PageHead';
import { apiClient, API_BASE_URL } from '../../api/client';
import { getAppToken, useAuthStore } from '../../stores/auth.store';
import './TrainingCreate.css';

type VideoSource = 'none' | 'upload' | 'url';
type QuestionType = 'multiple_choice' | 'true_false';

interface TrainingQuestion {
  id: string;
  type: QuestionType;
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
  questions: TrainingQuestion[];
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
const TRUE_FALSE_OPTIONS = ['True', 'False'];
const ALLOWED_VIDEO_TYPES = [
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
];

const makeId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const makeQuestion = (type: QuestionType = 'multiple_choice'): TrainingQuestion => ({
  id: makeId(),
  type,
  prompt: '',
  options:
    type === 'true_false'
      ? [...TRUE_FALSE_OPTIONS]
      : Array.from({ length: MIN_OPTIONS }, () => ''),
  correctAnswer: -1,
});

const makeVideo = (): TrainingVideoSection => ({
  id: makeId(),
  title: '',
  sourceType: 'none',
  file: null,
  videoUrl: '',
  questions: [],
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

  if (!token) {
    throw new Error('Your session has expired. Please sign in again.');
  }

  const formData = new FormData();
  formData.append('video', file);

  const authState = useAuthStore.getState();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };

  if (authState.orgId) {
    headers['x-tenant-id'] = authState.orgId;
  }

  const response = await fetch(
    `${API_BASE_URL}${VIDEO_UPLOAD_ENDPOINT}`,
    {
      method: 'POST',
      headers,
      body: formData,
    },
  );

  const rawText = await response.text();

  let result: UploadedVideoResponse & { message?: string } = {};

  try {
    result = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error('The video upload service returned an unreadable response.');
  }

  if (!response.ok) {
    throw new Error(
      result.message || `Video upload failed (${response.status}).`,
    );
  }

  const url = getUploadedUrl(result);

  if (!url) {
    throw new Error(
      'Upload succeeded, but the response did not contain a video URL.',
    );
  }

  return url;
}

function validateQuestion(
  question: TrainingQuestion,
  label: string,
): string | null {
  if (!question.prompt.trim()) {
    return `Enter the question text for ${label}.`;
  }

  if (question.type === 'multiple_choice') {
    if (question.options.length < MIN_OPTIONS) {
      return `${label} must have at least ${MIN_OPTIONS} options.`;
    }

    if (question.options.some((option) => !option.trim())) {
      return `Fill in every answer option for ${label}.`;
    }
  }

  if (
    !Number.isInteger(question.correctAnswer) ||
    question.correctAnswer < 0 ||
    question.correctAnswer >= question.options.length
  ) {
    return `Select the correct answer for ${label}.`;
  }

  return null;
}

function validateDraft(draft: TrainingDraft): string | null {
  if (!draft.title.trim()) return 'Enter a training title.';
  if (!draft.category.trim()) return 'Enter a training category.';
  if (!draft.slug.trim()) return 'Enter a module slug.';

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)) {
    return 'Use a valid slug: lowercase letters, numbers, and hyphens only.';
  }

  if (draft.questions.length === 0 && draft.videos.length === 0) {
    return 'Add at least one question or one video section before publishing.';
  }

  for (let index = 0; index < draft.questions.length; index += 1) {
    const error = validateQuestion(
      draft.questions[index],
      `standalone question ${index + 1}`,
    );

    if (error) return error;
  }

  for (let videoIndex = 0; videoIndex < draft.videos.length; videoIndex += 1) {
    const video = draft.videos[videoIndex];
    const label = `Video ${videoIndex + 1}`;

    if (video.sourceType === 'url' && video.videoUrl.trim()) {
      try {
        new URL(video.videoUrl.trim());
      } catch {
        return `Enter a valid URL for ${label}.`;
      }
    }

    if (video.sourceType === 'upload' && !video.file) {
      return `Choose a video file for ${label}, or select No video.`;
    }

    for (
      let questionIndex = 0;
      questionIndex < video.questions.length;
      questionIndex += 1
    ) {
      const error = validateQuestion(
        video.questions[questionIndex],
        `${label}, question ${questionIndex + 1}`,
      );

      if (error) return error;
    }
  }

  return null;
}

function serializeQuestion(question: TrainingQuestion) {
  return {
    type: question.type,
    question: question.prompt.trim(),
    options: question.options.map((option) => option.trim()),
    correctAnswer: question.correctAnswer,
    correctAnswerText: question.options[question.correctAnswer],
  };
}

export function TrainingCreate() {
  const navigate = useNavigate();

  const [draft, setDraft] = useState<TrainingDraft>({
    title: '',
    category: '',
    slug: '',
    questions: [],
    videos: [],
  });

  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const questionCount = useMemo(
    () =>
      draft.questions.length +
      draft.videos.reduce(
        (total, video) => total + video.questions.length,
        0,
      ),
    [draft.questions, draft.videos],
  );

  function updateTraining<K extends keyof TrainingDraft>(
    key: K,
    value: TrainingDraft[K],
  ) {
    setDraft((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function updateStandaloneQuestion(
    questionId: string,
    updater: (question: TrainingQuestion) => TrainingQuestion,
  ) {
    setDraft((current) => ({
      ...current,
      questions: current.questions.map((question) =>
        question.id === questionId ? updater(question) : question,
      ),
    }));
  }

  function addStandaloneQuestion(type: QuestionType = 'multiple_choice') {
    setDraft((current) => ({
      ...current,
      questions: [...current.questions, makeQuestion(type)],
    }));
    setError('');
  }

  function removeStandaloneQuestion(questionId: string) {
    setDraft((current) => ({
      ...current,
      questions: current.questions.filter(
        (question) => question.id !== questionId,
      ),
    }));
  }

  function updateVideo(
    videoId: string,
    updater: (video: TrainingVideoSection) => TrainingVideoSection,
  ) {
    setDraft((current) => ({
      ...current,
      videos: current.videos.map((video) =>
        video.id === videoId ? updater(video) : video,
      ),
    }));
  }

  function addVideo() {
    setDraft((current) => ({
      ...current,
      videos: [...current.videos, makeVideo()],
    }));
    setError('');
  }

  function removeVideo(videoId: string) {
    setDraft((current) => ({
      ...current,
      videos: current.videos.filter((video) => video.id !== videoId),
    }));
  }

  function addVideoQuestion(
    videoId: string,
    type: QuestionType = 'multiple_choice',
  ) {
    updateVideo(videoId, (video) => ({
      ...video,
      questions: [...video.questions, makeQuestion(type)],
    }));
  }

  function updateVideoQuestion(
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

  function removeVideoQuestion(videoId: string, questionId: string) {
    updateVideo(videoId, (video) => ({
      ...video,
      questions: video.questions.filter(
        (question) => question.id !== questionId,
      ),
    }));
  }

  function addOption(
    updateQuestion: (
      updater: (question: TrainingQuestion) => TrainingQuestion,
    ) => void,
  ) {
    updateQuestion((question) => {
      if (question.type !== 'multiple_choice') return question;

      return {
        ...question,
        options: [...question.options, ''],
      };
    });
  }

  function removeOption(
    updateQuestion: (
      updater: (question: TrainingQuestion) => TrainingQuestion,
    ) => void,
    optionIndex: number,
  ) {
    updateQuestion((question) => {
      if (
        question.type !== 'multiple_choice' ||
        question.options.length <= MIN_OPTIONS
      ) {
        return question;
      }

      const options = question.options.filter(
        (_, index) => index !== optionIndex,
      );

      const correctAnswer =
        question.correctAnswer === optionIndex
          ? -1
          : question.correctAnswer > optionIndex
            ? question.correctAnswer - 1
            : question.correctAnswer;

      return {
        ...question,
        options,
        correctAnswer,
      };
    });
  }

  function changeQuestionType(
    question: TrainingQuestion,
    type: QuestionType,
  ): TrainingQuestion {
    if (question.type === type) return question;

    return {
      ...question,
      type,
      options:
        type === 'true_false'
          ? [...TRUE_FALSE_OPTIONS]
          : Array.from({ length: MIN_OPTIONS }, () => ''),
      correctAnswer: -1,
    };
  }

  function handleFile(videoId: string, file?: File) {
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

    updateVideo(videoId, (video) => ({
      ...video,
      file,
      videoUrl: '',
      sourceType: 'upload',
    }));
  }

  async function handlePublish(
    event: React.FormEvent<HTMLFormElement>,
  ) {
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
        let contentRef: string | null = null;

        if (video.sourceType === 'url' && video.videoUrl.trim()) {
          contentRef = video.videoUrl.trim();
        }

        if (video.sourceType === 'upload' && video.file) {
          setUploadStatus(
            `Uploading video ${index + 1} of ${draft.videos.length}…`,
          );

          contentRef = await uploadTrainingVideo(video.file);
        }

        videoPayload.push({
          title: video.title.trim() || `Video ${index + 1}`,
          contentRef,
          questions: video.questions.map(serializeQuestion),
        });
      }

      setUploadStatus('Publishing training…');

      await apiClient.post(TRAINING_CREATE_ENDPOINT, getAppToken, {
        name: draft.title.trim(),
        title: draft.title.trim(),
        category: draft.category.trim(),
        slug: draft.slug.trim(),

        // Questions that are not attached to a video.
        questions: draft.questions.map(serializeQuestion),

        // Video sections can have a null contentRef when no video is added.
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
        subtitle="Create a training module with optional videos and interactive questions."
        actions={
          <button
            type="button"
            className="ax-btn ax-btn--secondary"
            onClick={() => navigate('/training')}
          >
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
                    slug: slugManuallyEdited
                      ? current.slug
                      : slugify(title),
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
                onChange={(event) =>
                  updateTraining('category', event.target.value)
                }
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
              <small>
                Lowercase letters, numbers and hyphens only.
              </small>
            </label>
          </div>
        </section>

        <section className="training-builder__content-heading">
          <div>
            <span className="training-builder__eyebrow">STEP 02</span>
            <h2>Standalone questions</h2>
            <p>
              Add questions that are not attached to any video. This section
              is optional.
            </p>
          </div>

          <span className="training-builder__count">
            {draft.questions.length} questions
          </span>
        </section>

        {draft.questions.map((question, index) => (
          <QuestionEditor
            key={question.id}
            question={question}
            questionIndex={index}
            disabled={busy}
            onChange={(updater) =>
              updateStandaloneQuestion(question.id, updater)
            }
            onRemove={() => removeStandaloneQuestion(question.id)}
            onTypeChange={(type) =>
              updateStandaloneQuestion(question.id, (current) =>
                changeQuestionType(current, type),
              )
            }
            onAddOption={(updater) => addOption(updater)}
            onRemoveOption={(updater, optionIndex) =>
              removeOption(updater, optionIndex)
            }
          />
        ))}

        <div className="training-builder__add-actions">
          <button
            type="button"
            className="training-builder__add-question"
            onClick={() => addStandaloneQuestion('multiple_choice')}
            disabled={busy}
          >
            <span>+</span> Add multiple-choice question
          </button>

          <button
            type="button"
            className="training-builder__add-question"
            onClick={() => addStandaloneQuestion('true_false')}
            disabled={busy}
          >
            <span>+</span> Add True / False question
          </button>
        </div>

        <section className="training-builder__content-heading">
          <div>
            <span className="training-builder__eyebrow">STEP 03</span>
            <h2>Video sections</h2>
            <p>
              Videos are optional. You can add questions to a section without
              uploading or linking a video.
            </p>
          </div>

          <div className="training-builder__stats">
            <span>{draft.videos.length} videos</span>
            <span>
              {draft.videos.reduce(
                (total, video) => total + video.questions.length,
                0,
              )}{' '}
              video questions
            </span>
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
            onAddQuestion={(type) => addVideoQuestion(video.id, type)}
            onUpdateQuestion={(questionId, updater) =>
              updateVideoQuestion(video.id, questionId, updater)
            }
            onRemoveQuestion={(questionId) =>
              removeVideoQuestion(video.id, questionId)
            }
            onTypeChange={(questionId, type) =>
              updateVideoQuestion(video.id, questionId, (current) =>
                changeQuestionType(current, type),
              )
            }
          />
        ))}

        <button
          type="button"
          className="training-builder__add-video"
          onClick={addVideo}
          disabled={busy}
        >
          <span className="training-builder__add-icon">+</span>
          <span>
            <strong>
              {draft.videos.length ? 'Add another video section' : 'Add video section'}
            </strong>
            <small>
              You can add questions to this section even without a video.
            </small>
          </span>
        </button>

        {error && (
          <div
            className="training-builder__alert training-builder__alert--error"
            role="alert"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            className="training-builder__alert training-builder__alert--success"
            role="status"
          >
            {success}
          </div>
        )}

        <footer className="training-builder__footer">
          <div className="training-builder__footer-copy">
            <strong>Ready to publish?</strong>
            <span>
              {draft.videos.length} video sections · {questionCount} questions
            </span>
          </div>

          <div className="training-builder__footer-actions">
            <button
              type="button"
              className="ax-btn ax-btn--secondary"
              onClick={() => navigate('/training')}
              disabled={busy}
            >
              Cancel
            </button>

            <button
              type="submit"
              className={`ax-btn ax-btn--primary ax-btn--lg${busy ? ' is-loading' : ''}`}
              disabled={busy}
            >
              <span className="ax-btn__spinner" aria-hidden="true" />
              <span className="ax-btn__label">
                {busy ? uploadStatus || 'Publishing…' : 'Publish Training'}
              </span>
            </button>
          </div>
        </footer>
      </form>
    </main>
  );
}

function QuestionEditor({
  question,
  questionIndex,
  disabled,
  onChange,
  onRemove,
  onTypeChange,
  onAddOption,
  onRemoveOption,
}: {
  question: TrainingQuestion;
  questionIndex: number;
  disabled: boolean;
  onChange: (
    updater: (question: TrainingQuestion) => TrainingQuestion,
  ) => void;
  onRemove: () => void;
  onTypeChange: (type: QuestionType) => void;
  onAddOption: (
    updater: (question: TrainingQuestion) => TrainingQuestion,
  ) => void;
  onRemoveOption: (
    updater: (question: TrainingQuestion) => TrainingQuestion,
    index: number,
  ) => void;
}) {
  const isTrueFalse = question.type === 'true_false';

  return (
    <article className="training-builder__question">
      <div className="training-builder__question-header">
        <strong>Question {questionIndex + 1}</strong>

        <button
          type="button"
          className="training-builder__text-button"
          onClick={onRemove}
          disabled={disabled}
        >
          Remove
        </button>
      </div>

      <label className="training-builder__field">
        <span>Question type <b>*</b></span>
        <select
          className="ax-select"
          value={question.type}
          onChange={(event) =>
            onTypeChange(event.target.value as QuestionType)
          }
          disabled={disabled}
        >
          <option value="multiple_choice">Multiple choice</option>
          <option value="true_false">True / False</option>
        </select>
      </label>

      <label className="training-builder__field">
        <span>Question <b>*</b></span>
        <textarea
          className="ax-input training-builder__textarea"
          rows={2}
          value={question.prompt}
          onChange={(event) =>
            onChange((current) => ({
              ...current,
              prompt: event.target.value,
            }))
          }
          placeholder="Enter your question..."
          disabled={disabled}
        />
      </label>

      <div className="training-builder__options-heading">
        <span>Answer options <b>*</b></span>
        <small>
          {isTrueFalse
            ? 'Fixed True / False options'
            : `${question.options.length} options · Minimum 6`}
        </small>
      </div>

      <div className="training-builder__options">
        {question.options.map((option, index) => (
          <div
            className="training-builder__option"
            key={`${question.id}-option-${index}`}
          >
            <span className="training-builder__option-letter">
              {isTrueFalse
                ? option
                : String.fromCharCode(65 + index)}
            </span>

            {isTrueFalse ? (
              <div className="training-builder__fixed-option">
                {option}
              </div>
            ) : (
              <>
                <input
                  className="ax-input"
                  value={option}
                  onChange={(event) =>
                    onChange((current) => ({
                      ...current,
                      options: current.options.map((value, optionIndex) =>
                        optionIndex === index
                          ? event.target.value
                          : value,
                      ),
                    }))
                  }
                  placeholder={`Option ${index + 1}`}
                  disabled={disabled}
                />

                {question.options.length > MIN_OPTIONS && (
                  <button
                    type="button"
                    className="training-builder__option-remove"
                    aria-label={`Remove option ${index + 1}`}
                    onClick={() => onRemoveOption(onChange, index)}
                    disabled={disabled}
                  >
                    ×
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>

      {!isTrueFalse && (
        <button
          type="button"
          className="training-builder__text-button training-builder__add-option"
          onClick={() => onAddOption(onChange)}
          disabled={disabled}
        >
          + Add another option
        </button>
      )}

      <label className="training-builder__field training-builder__answer">
        <span>Correct answer <b>*</b></span>
        <select
          className="ax-select"
          value={question.correctAnswer < 0 ? '' : question.correctAnswer}
          onChange={(event) =>
            onChange((current) => ({
              ...current,
              correctAnswer:
                event.target.value === ''
                  ? -1
                  : Number(event.target.value),
            }))
          }
          disabled={disabled}
        >
          <option value="">Select the correct answer</option>
          {question.options.map((option, index) => (
            <option key={index} value={index}>
              {isTrueFalse
                ? option
                : `${String.fromCharCode(65 + index)} — ${option.trim() || `Option ${index + 1}`}`}
            </option>
          ))}
        </select>
      </label>
    </article>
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
  onTypeChange,
}: {
  video: TrainingVideoSection;
  videoIndex: number;
  disabled: boolean;
  onChange: (
    updater: (video: TrainingVideoSection) => TrainingVideoSection,
  ) => void;
  onRemove: () => void;
  onFile: (file?: File) => void;
  onAddQuestion: (type: QuestionType) => void;
  onUpdateQuestion: (
    questionId: string,
    updater: (question: TrainingQuestion) => TrainingQuestion,
  ) => void;
  onRemoveQuestion: (questionId: string) => void;
  onTypeChange: (questionId: string, type: QuestionType) => void;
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
          <span className="training-builder__video-number">
            {String(videoIndex + 1).padStart(2, '0')}
          </span>

          <div>
            <span className="training-builder__eyebrow">VIDEO SECTION</span>
            <h3>Video {videoIndex + 1}</h3>
          </div>
        </div>

        <button
          type="button"
          className="ax-btn ax-btn--ghost ax-btn--sm training-builder__remove"
          onClick={onRemove}
          disabled={disabled}
        >
          Remove section
        </button>
      </header>

      <div className="training-builder__video-body">
        <label className="training-builder__field">
          <span>Video section title <small>(optional)</small></span>
          <input
            className="ax-input"
            value={video.title}
            onChange={(event) =>
              onChange((current) => ({
                ...current,
                title: event.target.value,
              }))
            }
            placeholder={`e.g. Introduction to ${videoIndex + 1}`}
            disabled={disabled}
          />
        </label>

        <label className="training-builder__field">
          <span>Video source</span>
          <select
            className="ax-select"
            value={video.sourceType}
            onChange={(event) => {
              const sourceType = event.target.value as VideoSource;

              onChange((current) => ({
                ...current,
                sourceType,
                file: sourceType === 'upload' ? current.file : null,
                videoUrl: sourceType === 'url' ? current.videoUrl : '',
              }));
            }}
            disabled={disabled}
          >
            <option value="none">No video — questions only</option>
            <option value="upload">Upload a video</option>
            <option value="url">Use a video URL</option>
          </select>
          <small>
            Adding a video is optional. You can create a question-only section.
          </small>
        </label>

        {video.sourceType === 'upload' && (
          <div className="training-builder__upload">
            <label className="training-builder__dropzone">
              <input
                type="file"
                accept="video/mp4,video/webm,video/ogg,video/quicktime"
                onChange={(event) => onFile(event.target.files?.[0])}
                disabled={disabled}
              />

              <span className="training-builder__upload-icon">↑</span>
              <strong>
                {video.file ? video.file.name : 'Choose a video file'}
              </strong>
              <span>
                {video.file
                  ? `${(video.file.size / (1024 * 1024)).toFixed(1)} MB`
                  : 'MP4, WebM, OGG or MOV · Max 500 MB'}
              </span>
              <em>Browse files</em>
            </label>

            {previewUrl && (
              <video
                className="training-builder__preview"
                src={previewUrl}
                controls
                preload="metadata"
              >
                Your browser does not support video playback.
              </video>
            )}
          </div>
        )}

        {video.sourceType === 'url' && (
          <label className="training-builder__field">
            <span>Video reference URL</span>
            <input
              className="ax-input"
              type="url"
              value={video.videoUrl}
              onChange={(event) =>
                onChange((current) => ({
                  ...current,
                  videoUrl: event.target.value,
                }))
              }
              placeholder="https://www.youtube.com/watch?v=..."
              disabled={disabled}
            />
            <small>
              Paste a publicly accessible YouTube, Vimeo or direct video URL.
            </small>
          </label>
        )}

        <div className="training-builder__questions-heading">
          <div>
            <span className="training-builder__eyebrow">KNOWLEDGE CHECK</span>
            <h4>Questions for this video</h4>
          </div>

          <span className="training-builder__count">
            {video.questions.length} questions
          </span>
        </div>

        {video.questions.map((question, index) => (
          <QuestionEditor
            key={question.id}
            question={question}
            questionIndex={index}
            disabled={disabled}
            onChange={(updater) =>
              onUpdateQuestion(question.id, updater)
            }
            onRemove={() => onRemoveQuestion(question.id)}
            onTypeChange={(type) => onTypeChange(question.id, type)}
            onAddOption={(updater) =>
              updater((current) => ({
                ...current,
                options: [...current.options, ''],
              }))
            }
            onRemoveOption={(updater, optionIndex) =>
              updater((current) => {
                if (current.options.length <= MIN_OPTIONS) return current;

                const options = current.options.filter(
                  (_, option) => option !== optionIndex,
                );

                const correctAnswer =
                  current.correctAnswer === optionIndex
                    ? -1
                    : current.correctAnswer > optionIndex
                      ? current.correctAnswer - 1
                      : current.correctAnswer;

                return {
                  ...current,
                  options,
                  correctAnswer,
                };
              })
            }
          />
        ))}

        <div className="training-builder__add-actions">
          <button
            type="button"
            className="training-builder__add-question"
            onClick={() => onAddQuestion('multiple_choice')}
            disabled={disabled}
          >
            <span>+</span> Add multiple-choice question
          </button>

          <button
            type="button"
            className="training-builder__add-question"
            onClick={() => onAddQuestion('true_false')}
            disabled={disabled}
          >
            <span>+</span> Add True / False question
          </button>
        </div>
      </div>
    </section>
  );
}

export default TrainingCreate;