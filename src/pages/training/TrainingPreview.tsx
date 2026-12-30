import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ExternalLink, Loader2 } from 'lucide-react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { PageHead } from '../../components/shell/PageHead';
import {
  getTrainingModulePreview,
  type TrainingModule,
} from '../../api/training/training.api';
import './TrainingPreview.css';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isTrainingModule(value: unknown): value is TrainingModule {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.category === 'string'
  );
}

function moduleFromLocationState(state: unknown, moduleId: string) {
  if (!isRecord(state) || !isTrainingModule(state.module)) return null;
  return state.module.id === moduleId ? state.module : null;
}

export default function TrainingPreview() {
  const { moduleId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [module, setModule] = useState<TrainingModule | null>(() =>
    moduleFromLocationState(location.state, moduleId),
  );
  const [loading, setLoading] = useState(!module);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const cachedModule = moduleFromLocationState(location.state, moduleId);
    if (cachedModule) {
      setModule(cachedModule);
      setLoading(false);
      setError('');
      return () => {
        active = false;
      };
    }

    setLoading(true);
    setError('');
    getTrainingModulePreview(moduleId)
      .then((result) => {
        if (active) setModule(result);
      })
      .catch((caught) => {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : 'Unable to load the training preview.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [location.state, moduleId]);

  const materials =
    module?.materials?.length
      ? module.materials
      : (module?.videos ?? []);
  const questions = [
    ...(module?.questions ?? []),
    ...(module?.materials ?? []).flatMap((material) => material.questions ?? []),
  ];

  return (
    <main className="training-preview">
      <PageHead
        title="Training preview"
        subtitle="Review the module as it will appear in the training library."
        actions={
          <button
            type="button"
            className="training-preview__back"
            onClick={() => navigate('/training')}
          >
            <ArrowLeft size={16} />
            Back to training
          </button>
        }
      />

      {loading && (
        <div className="training-preview__message" role="status">
          <Loader2 className="training-preview__spinner" size={20} />
          Loading training preview...
        </div>
      )}
      {!loading && error && (
        <div className="training-preview__message training-preview__message--error" role="alert">
          {error}
        </div>
      )}

      {!loading && !error && module && (
        <article className="training-preview__content">
          <header className="training-preview__hero">
            {(module.banner || module.thumbnailUrl) && (
              <img
                className="training-preview__banner"
                src={module.banner || module.thumbnailUrl}
                alt=""
              />
            )}
            <div className="training-preview__hero-copy">
              <div className="training-preview__eyebrow">
                <BookOpen size={16} />
                {module.category || 'General training'}
                {module.isGlobal && (
                  <span className="training-preview__global">Global</span>
                )}
              </div>
              <h2>{module.title}</h2>
              {module.description && <p>{module.description}</p>}
              <div className="training-preview__metadata">
                {module.skillLevel && <span>{module.skillLevel}</span>}
                {module.completionTime && (
                  <span>{module.completionTime} min</span>
                )}
                {module.passingMarks != null && (
                  <span>Pass mark: {module.passingMarks}%</span>
                )}
              </div>
            </div>
          </header>

          {module.tags && module.tags.length > 0 && (
            <div className="training-preview__tags">
              {module.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          )}

          <section className="training-preview__section">
            <h3>Learning materials</h3>
            {materials.length === 0 ? (
              <p className="training-preview__empty">No learning materials added.</p>
            ) : (
              <div className="training-preview__materials">
                {materials.map((material, index) => (
                  <article
                    className="training-preview__material"
                    key={`${material.title}-${index}`}
                  >
                    <h4>{material.title}</h4>
                    {material.type === 'image' && (
                      <img src={material.contentRef} alt={material.title} />
                    )}
                    {material.type === 'video' && (
                      <video src={material.contentRef} controls preload="metadata" />
                    )}
                    {material.type === 'pdf' && (
                      <a
                        href={material.contentRef}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open PDF <ExternalLink size={15} />
                      </a>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="training-preview__section">
            <h3>Knowledge check</h3>
            {questions.length === 0 ? (
              <p className="training-preview__empty">No quiz questions added.</p>
            ) : (
              <ol className="training-preview__questions">
                {questions.map((question, index) => {
                  const correctAnswer =
                    typeof question.correctAnswer === 'number'
                      ? question.options[question.correctAnswer]
                      : question.correctAnswer;
                  return (
                    <li key={`${question.question}-${index}`}>
                      <strong>{question.question}</strong>
                      <ul>
                        {question.options.map((option, optionIndex) => (
                          <li
                            className={
                              optionIndex === question.correctAnswer ||
                              option === correctAnswer
                                ? 'is-correct'
                                : undefined
                            }
                            key={`${option}-${optionIndex}`}
                          >
                            {option}
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </article>
      )}
    </main>
  );
}
