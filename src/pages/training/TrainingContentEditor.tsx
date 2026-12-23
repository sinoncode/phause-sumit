import { useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileImage,
  FileText,
  FileVideo,
  ImagePlus,
  LoaderCircle,
  Plus,
  Trash2,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';

import type {
  TrainingContentItem,
  TrainingQuestion,
} from '../../api/training/training.api';
import './TrainingContentEditor.css';

interface Props {
  videos: TrainingContentItem[];
  materials: TrainingContentItem[];
  disabled?: boolean;
  onUploadingChange: (uploading: boolean) => void;
  onVideosChange: (items: TrainingContentItem[]) => void;
  onMaterialsChange: (items: TrainingContentItem[]) => void;
  onUpload: (file: File, type: TrainingContentItem['type']) => Promise<string>;
}

type Collection = 'videos' | 'materials';

const createQuestion = (
  type: TrainingQuestion['type'] = 'multiple_choice',
): TrainingQuestion => ({
  type,
  question: '',
  options: type === 'true_false' ? ['True', 'False'] : ['', ''],
  correctAnswer: 0,
  correctAnswerText: '',
});

const createItem = (
  type: TrainingContentItem['type'],
): TrainingContentItem => ({
  title: '',
  type,
  contentRef: '',
  questions: [],
});

function getFileAccept(type: TrainingContentItem['type']) {
  if (type === 'video') return 'video/mp4,video/webm,video/ogg,video/quicktime';
  if (type === 'pdf') return '.pdf,application/pdf';
  return 'image/png,image/jpeg,image/webp,image/gif';
}

function getFileIcon(type: TrainingContentItem['type']) {
  if (type === 'video') return FileVideo;
  if (type === 'pdf') return FileText;
  return FileImage;
}

export default function TrainingContentEditor({
  videos,
  materials,
  disabled = false,
  onUploadingChange,
  onVideosChange,
  onMaterialsChange,
  onUpload,
}: Props) {
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState('');
  const uploadInProgress = useRef(false);

  const updateCollection = (
    collection: Collection,
    items: TrainingContentItem[],
  ) => {
    if (collection === 'videos') onVideosChange(items);
    else onMaterialsChange(items);
  };

  const getCollection = (collection: Collection) =>
    collection === 'videos' ? videos : materials;

  function addItem(collection: Collection, type: TrainingContentItem['type']) {
    updateCollection(collection, [
      ...getCollection(collection),
      createItem(type),
    ]);
  }

  function updateItem(
    collection: Collection,
    index: number,
    updater: (item: TrainingContentItem) => TrainingContentItem,
  ) {
    updateCollection(
      collection,
      getCollection(collection).map((item, itemIndex) =>
        itemIndex === index ? updater(item) : item,
      ),
    );
  }

  function removeItem(collection: Collection, index: number) {
    updateCollection(
      collection,
      getCollection(collection).filter((_, itemIndex) => itemIndex !== index),
    );
  }

  async function handleFile(
    collection: Collection,
    index: number,
    file?: File,
  ) {
    if (!file) return;
    if (uploadInProgress.current) return;

    const item = getCollection(collection)[index];
    if (!item) return;

    const allowed = getFileAccept(item.type)
      .split(',')
      .map((value) => value.trim());

    const isAllowed =
      allowed.includes(file.type) ||
      allowed.some((value) => value.startsWith('.') && file.name.toLowerCase().endsWith(value));

    if (!isAllowed) {
      setUploadError(`Please select a valid ${item.type} file.`);
      return;
    }

    if (file.size > 500 * 1024 * 1024) {
      setUploadError('The file must not exceed 500 MB.');
      return;
    }

    const key = `${collection}-${index}`;
    uploadInProgress.current = true;
    setUploadingKey(key);
    onUploadingChange(true);
    setUploadError('');

    try {
      // Keep the old URL until the replacement upload succeeds.
      const uploadedUrl = await onUpload(file, item.type);

      updateItem(collection, index, (current) => ({
        ...current,
        contentRef: uploadedUrl,
      }));
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : `Unable to upload ${file.name}.`,
      );
    } finally {
      uploadInProgress.current = false;
      setUploadingKey(null);
      onUploadingChange(false);
    }
  }

  function updateItemQuestion(
    collection: Collection,
    itemIndex: number,
    questionIndex: number,
    updater: (question: TrainingQuestion) => TrainingQuestion,
  ) {
    updateItem(collection, itemIndex, (material) => ({
      ...material,
      questions: (material.questions ?? []).map((question, index) =>
        index === questionIndex ? updater(question) : question,
      ),
    }));
  }

  function addItemQuestion(collection: Collection, itemIndex: number) {
    updateItem(collection, itemIndex, (material) => ({
      ...material,
      questions: [...(material.questions ?? []), createQuestion()],
    }));
  }

  function removeItemQuestion(
    collection: Collection,
    itemIndex: number,
    questionIndex: number,
  ) {
    updateItem(collection, itemIndex, (material) => ({
      ...material,
      questions: (material.questions ?? []).filter(
        (_, index) => index !== questionIndex,
      ),
    }));
  }

  function addQuestionOption(
    collection: Collection,
    itemIndex: number,
    questionIndex: number,
  ) {
    updateItemQuestion(collection, itemIndex, questionIndex, (current) => ({
      ...current,
      options: [...(current.options ?? []), ''],
    }));
  }

  function removeQuestionOption(
    collection: Collection,
    itemIndex: number,
    questionIndex: number,
    optionIndex: number,
  ) {
    updateItemQuestion(collection, itemIndex, questionIndex, (current) => {
      const options = (current.options ?? []).filter(
        (_, index) => index !== optionIndex,
      );
      const selectedAnswer = Number(current.correctAnswer);
      const correctAnswer =
        selectedAnswer === optionIndex
          ? 0
          : selectedAnswer > optionIndex
            ? selectedAnswer - 1
            : selectedAnswer;

      return {
        ...current,
        options,
        correctAnswer,
        correctAnswerText: options[correctAnswer] ?? '',
      };
    });
  }

  function renderContentCard(
    collection: Collection,
    item: TrainingContentItem,
    index: number,
  ) {
    const Icon = getFileIcon(item.type);
    const key = `${collection}-${index}`;
    const isUploading = uploadingKey === key;

    return (
      <article className="training-content-card" key={`${collection}-${index}`}>
        <div className="training-content-card__header">
          <div className="training-content-card__identity">
            <span className={`training-content-card__icon training-content-card__icon--${item.type}`}>
              <Icon size={20} />
            </span>

            <div>
              <span className="training-content-card__eyebrow">
                {collection === 'videos' ? 'COURSE VIDEO' : 'LEARNING MATERIAL'}
                {' · '}
                {String(index + 1).padStart(2, '0')}
              </span>
              <h4>{item.title || `Untitled ${item.type}`}</h4>
            </div>
          </div>

          <button
            type="button"
            className="training-content-icon-button is-danger"
            onClick={() => removeItem(collection, index)}
            disabled={disabled || uploadingKey !== null}
            aria-label="Remove content"
            title="Remove"
          >
            <Trash2 size={17} />
          </button>
        </div>

        <div className="training-content-card__body">
          <label className="training-content-field">
            <span>Content title</span>
            <input
              value={item.title}
              disabled={disabled}
              placeholder="Enter a clear title"
              onChange={(event) =>
                updateItem(collection, index, (current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
            />
          </label>

          {collection === 'materials' && (
            <label className="training-content-field">
              <span>Material type</span>
              <select
                value={item.type}
                disabled={disabled || uploadingKey !== null}
                onChange={(event) =>
                  updateItem(collection, index, (current) => ({
                    ...current,
                    type: event.target.value as TrainingContentItem['type'],
                  }))
                }
              >
                <option value="pdf">PDF document</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
              </select>
            </label>
          )}

          <div className="training-content-upload">
            <div className="training-content-upload__copy">
              <strong>
                {item.contentRef ? 'Resource uploaded or linked' : 'Upload a resource'}
              </strong>
              <span>
                {item.type === 'video'
                  ? 'MP4, WEBM, OGG or MOV · Up to 500 MB'
                  : item.type === 'pdf'
                    ? 'PDF document · Up to 500 MB'
                    : 'JPG, PNG, WEBP or GIF · Up to 500 MB'}
              </span>
            </div>

            <label className="training-content-upload__button">
              {isUploading ? (
                <LoaderCircle size={17} className="training-content-spin" />
              ) : (
                <UploadCloud size={17} />
              )}
              {isUploading ? 'Uploading...' : item.contentRef ? 'Replace file' : 'Choose file'}
              <input
                type="file"
                accept={getFileAccept(item.type)}
                disabled={disabled || uploadingKey !== null}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  void handleFile(collection, index, event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="training-content-or">
            <span>OR ADD A RESOURCE LINK</span>
          </div>

          <label className="training-content-field">
            <span>Resource URL</span>
            <input
              type="url"
              value={item.contentRef}
              disabled={disabled || isUploading}
              placeholder="https://example.com/resource"
              onChange={(event) =>
                updateItem(collection, index, (current) => ({
                  ...current,
                  contentRef: event.target.value,
                }))
              }
            />
          </label>

          {item.contentRef && (
            <div className="training-content-resource">
              <div className="training-content-resource__status">
                <CheckCircle2 size={17} />
                <span>Resource link added</span>
              </div>

              <a
                href={item.contentRef}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open resource <ExternalLink size={14} />
              </a>
            </div>
          )}

          {item.contentRef && item.type === 'image' && (
            <div className="training-content-preview">
              <img src={item.contentRef} alt={item.title || 'Training material'} />
            </div>
          )}

          {item.contentRef && item.type === 'video' && (
            <div className="training-content-preview">
              <video src={item.contentRef} controls preload="metadata" />
            </div>
          )}

          {item.contentRef && item.type === 'pdf' && (
            <div className="training-content-pdf">
              <FileText size={22} />
              <div>
                <strong>{item.title || 'PDF resource'}</strong>
                <span>PDF resource ready to open</span>
              </div>
              <a href={item.contentRef} target="_blank" rel="noopener noreferrer">
                Preview <ExternalLink size={14} />
              </a>
            </div>
          )}
        </div>

        <div className="training-material-questions">
            <div className="training-material-questions__heading">
              <div>
                <span className="training-content-card__eyebrow">KNOWLEDGE CHECK</span>
                <h5>Questions for this {item.type}</h5>
                <p>Questions stay attached to this resource.</p>
              </div>

              <span className="training-material-questions__count">
                {(item.questions ?? []).length}
              </span>
            </div>

            <div className="training-material-questions__actions">
              <button
                type="button"
                onClick={() => addItemQuestion(collection, index)}
                disabled={disabled || uploadingKey !== null}
              >
                <Plus size={15} /> Add question
              </button>
            </div>

            {(item.questions ?? []).map((question, questionIndex) => (
              <div
                className="training-material-question"
                key={`${collection}-${index}-question-${questionIndex}`}
              >
                <div className="training-material-question__top">
                  <strong>Question {questionIndex + 1}</strong>
                  <button
                    type="button"
                    className="training-content-icon-button is-danger"
                    onClick={() =>
                      removeItemQuestion(collection, index, questionIndex)
                    }
                    disabled={disabled || uploadingKey !== null}
                    aria-label="Remove question"
                  >
                    <X size={16} />
                  </button>
                </div>

                <label className="training-content-field">
                  <span>Question type</span>
                  <select
                    value={question.type}
                    disabled={disabled || uploadingKey !== null}
                    onChange={(event) => {
                      const type = event.target.value as TrainingQuestion['type'];
                      updateItemQuestion(
                        collection,
                        index,
                        questionIndex,
                        (current) => ({
                          ...current,
                          type,
                          options: type === 'true_false'
                            ? ['True', 'False']
                            : ((current.options ?? []).length >= 2
                              ? current.options ?? ['', '']
                              : ['', '']),
                          correctAnswer: 0,
                          correctAnswerText: '',
                        }),
                      );
                    }}
                  >
                    <option value="multiple_choice">Multiple choice</option>
                    <option value="true_false">True / False</option>
                  </select>
                </label>

                <label className="training-content-field">
                  <span>Question</span>
                  <textarea
                    rows={2}
                    value={question.question}
                    disabled={disabled || uploadingKey !== null}
                    placeholder="Enter a question about this material..."
                    onChange={(event) =>
                      updateItemQuestion(
                        collection,
                        index,
                        questionIndex,
                        (current) => ({
                          ...current,
                          question: event.target.value,
                        }),
                      )
                    }
                  />
                </label>

                {question.type === 'true_false' ? (
                  <div className="training-material-question__options">
                    <span className="training-content-field__label">
                      Correct answer
                    </span>
                    {['True', 'False'].map((option, optionIndex) => (
                      <label
                        className="training-material-question__option training-material-question__option--answer"
                        key={option}
                      >
                        <input
                          type="radio"
                          name={`${collection}-${index}-question-${questionIndex}`}
                          checked={Number(question.correctAnswer) === optionIndex}
                          disabled={disabled || uploadingKey !== null}
                          onChange={() =>
                            updateItemQuestion(
                              collection,
                              index,
                              questionIndex,
                              (current) => ({
                                ...current,
                                options: ['True', 'False'],
                                correctAnswer: optionIndex,
                                correctAnswerText: option,
                              }),
                            )
                          }
                        />
                        <span>{option}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="training-material-question__options">
                    <div className="training-material-question__answers-heading">
                      <span className="training-content-field__label">
                        Answer options
                      </span>
                      <button
                        type="button"
                        className="training-material-question__add-option"
                        disabled={disabled || uploadingKey !== null}
                        onClick={() =>
                          addQuestionOption(collection, index, questionIndex)
                        }
                      >
                        <Plus size={14} /> Add option
                      </button>
                    </div>

                    {(question.options ?? []).map((option, optionIndex) => (
                      <div className="training-material-question__option" key={optionIndex}>
                        <input
                          type="radio"
                          name={`${collection}-${index}-question-${questionIndex}`}
                          checked={Number(question.correctAnswer) === optionIndex}
                          disabled={disabled || uploadingKey !== null}
                          aria-label={`Set option ${optionIndex + 1} as correct`}
                          onChange={() =>
                            updateItemQuestion(
                              collection,
                              index,
                              questionIndex,
                              (current) => ({
                                ...current,
                                correctAnswer: optionIndex,
                                correctAnswerText:
                                  current.options[optionIndex] ?? '',
                              }),
                            )
                          }
                        />

                        <input
                          value={option}
                          disabled={disabled || uploadingKey !== null}
                          placeholder={`Option ${optionIndex + 1}`}
                          onChange={(event) =>
                            updateItemQuestion(
                              collection,
                              index,
                              questionIndex,
                              (current) => {
                                const options = [...current.options];
                                options[optionIndex] = event.target.value;
                                return {
                                  ...current,
                                  options,
                                  correctAnswerText:
                                    Number(current.correctAnswer) === optionIndex
                                      ? event.target.value
                                      : current.correctAnswerText,
                                };
                              },
                            )
                          }
                        />

                        {(question.options ?? []).length > 2 && (
                          <button
                            type="button"
                            className="training-content-icon-button is-danger"
                            disabled={disabled || uploadingKey !== null}
                            aria-label={`Remove option ${optionIndex + 1}`}
                            onClick={() =>
                              removeQuestionOption(
                                collection,
                                index,
                                questionIndex,
                                optionIndex,
                              )
                            }
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <label className="training-content-field">
                  <span>Correct answer explanation (optional)</span>
                  <input
                    value={question.correctAnswerText ?? ''}
                    disabled={disabled || uploadingKey !== null}
                    placeholder="Explain why this answer is correct"
                    onChange={(event) =>
                      updateItemQuestion(
                        collection,
                        index,
                        questionIndex,
                        (current) => ({
                          ...current,
                          correctAnswerText: event.target.value,
                        }),
                      )
                    }
                  />
                </label>
              </div>
            ))}
        </div>
      </article>
    );
  }

  return (
    <div className="training-content-editor">
      {uploadError && (
        <div className="training-content-editor__error" role="alert">
          {uploadError}
          <button type="button" onClick={() => setUploadError('')}>
            <X size={15} />
          </button>
        </div>
      )}

      <section className="training-content-group">
        <div className="training-content-group__heading">
          <div>
            <span className="training-content-card__eyebrow">01 · COURSE MEDIA</span>
            <h3>Learning videos</h3>
            <p>Add video lessons employees should watch during the training.</p>
          </div>

          <div className="training-content-add-group">
            <button
              type="button"
              className="training-content-add"
              onClick={() => addItem('videos', 'video')}
              disabled={disabled || uploadingKey !== null}
            >
              <Plus size={16} /> Add video
            </button>
          </div>
        </div>

        {videos.length === 0 ? (
          <div className="training-content-empty">
            <Video size={24} />
            <strong>No videos added yet</strong>
            <span>Add a video lesson or paste a video URL.</span>
          </div>
        ) : (
          videos.map((item, index) => renderContentCard('videos', item, index))
        )}
      </section>

      <section className="training-content-group">
        <div className="training-content-group__heading">
          <div>
            <span className="training-content-card__eyebrow">02 · SUPPORTING RESOURCES</span>
            <h3>Learning materials</h3>
            <p>Add PDFs and images with their own knowledge-check questions.</p>
          </div>

          <div className="training-content-add-group">
            <button
              type="button"
              className="training-content-add"
              onClick={() => addItem('materials', 'pdf')}
              disabled={disabled || uploadingKey !== null}
            >
              <Plus size={16} /> Add PDF
            </button>
            <button
              type="button"
              className="training-content-add training-content-add--secondary"
              onClick={() => addItem('materials', 'image')}
              disabled={disabled || uploadingKey !== null}
            >
              <ImagePlus size={16} /> Add image
            </button>
          </div>
        </div>

        {materials.length === 0 ? (
          <div className="training-content-empty">
            <FileText size={24} />
            <strong>No learning materials added</strong>
            <span>Add a PDF or image. You can add questions under each material.</span>
          </div>
        ) : (
          materials.map((item, index) => renderContentCard('materials', item, index))
        )}
      </section>
    </div>
  );
}