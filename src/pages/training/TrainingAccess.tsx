import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  completePublicTraining,
  getPublicTraining,
  type PublicTrainingAccess,
} from '../../api/training/training.api';

type Question = {
  type: 'multiple_choice' | 'true_false';
  question: string;
  options: string[];
  correctAnswer: number;
  correctAnswerText: string;
};


function getYouTubeEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);

    let videoId = '';

    if (url.hostname.includes('youtu.be')) {
      videoId = url.pathname.split('/').filter(Boolean)[0] ?? '';
    } else if (url.hostname.includes('youtube.com')) {
      videoId =
        url.searchParams.get('v') ??
        url.pathname.match(/\/(?:embed|shorts)\/([^/?]+)/)?.[1] ??
        '';
    }

    return videoId
      ? `https://www.youtube.com/embed/${videoId}`
      : null;
  } catch {
    return null;
  }
}

function getVimeoEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);

    if (!url.hostname.includes('vimeo.com')) {
      return null;
    }

    const videoId = url.pathname
      .split('/')
      .filter(Boolean)
      .find((part) => /^\d+$/.test(part));

    return videoId
      ? `https://player.vimeo.com/video/${videoId}`
      : null;
  } catch {
    return null;
  }
}

export default function TrainingAccess() {
  const { token = '' } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [access, setAccess] = useState<PublicTrainingAccess | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    let active = true;
    getPublicTraining(token)
      .then((result) => {
        if (active) setAccess(result);
      })
      .catch((caught) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : 'Unable to open training.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const questions = useMemo(() => {
    if (!access) return [] as Question[];
    const moduleRecord = access.module;
    const moduleQuestions = Array.isArray(moduleRecord.questions)
      ? (moduleRecord.questions as Question[])
      : [];
    const materials = Array.isArray(moduleRecord.materials)
      ? (moduleRecord.materials as Array<{ questions?: Question[] }>)
      : [];
    return [
      ...moduleQuestions,
      ...materials.flatMap((material) =>
        Array.isArray(material.questions) ? material.questions : [],
      ),
    ];
  }, [access]);

  const materials = useMemo(
    () =>
      access && Array.isArray(access.module.materials)
        ? (access.module.materials as Array<{
            title: string;
            type: 'video' | 'pdf' | 'image';
            contentRef: string;
          }>)
        : [],
    [access],
  );

  async function submitTraining() {
    if (!access) return;
    setError('');
    if (questions.some((_, index) => answers[String(index)] === undefined)) {
      setError('Answer every question before submitting.');
      return;
    }

    const correct = questions.reduce(
      (count, question, index) =>
        answers[String(index)] === question.correctAnswer ? count + 1 : count,
      0,
    );
    const score = questions.length
      ? Math.round((correct / questions.length) * 100)
      : 100;

    setSubmitting(true);
    try {
      await completePublicTraining(token, score);
      setComplete(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to submit training.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <main style={{ padding: 40 }}>Loading training...</main>;
  }
  if (error && !access) {
    return <main style={{ padding: 40, maxWidth: 620, margin: '0 auto' }}>{error}</main>;
  }
  if (!access) return null;

  if (complete) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ maxWidth: 560, textAlign: 'center' }}>
          <h1>Training completed</h1>
          <p>Your completion has been recorded.</p>
        </div>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', background: '#0b1621', color: '#fff', padding: '40px 20px' }}>
      <div style={{ maxWidth: 900, margin: '0 auto' }}>
        <h1>{String(access.module.title ?? access.module.name ?? 'Security training')}</h1>
        <p>{String(access.module.description ?? '')}</p>

      {materials.map((material, index) => {
  const youtubeUrl = getYouTubeEmbedUrl(material.contentRef);
  const vimeoUrl = getVimeoEmbedUrl(material.contentRef);

  return (
    <section
      key={`${material.title}-${index}`}
      style={{
        marginTop: 28,
        padding: 22,
        background: '#101f2c',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 16,
      }}
    >
      <h2 style={{ marginTop: 0, marginBottom: 16 }}>
        {material.title}
      </h2>

      {material.type === 'video' && (
        <>
          {youtubeUrl || vimeoUrl ? (
            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                overflow: 'hidden',
                borderRadius: 12,
              }}
            >
              <iframe
                src={youtubeUrl || vimeoUrl || ''}
                title={material.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                style={{
                  width: '100%',
                  height: '100%',
                  border: 0,
                }}
              />
            </div>
          ) : (
            <video
              controls
              preload="metadata"
              src={material.contentRef}
              style={{
                display: 'block',
                width: '100%',
                maxHeight: 520,
                borderRadius: 12,
                background: '#000',
              }}
            >
              Your browser does not support video playback.
            </video>
          )}
        </>
      )}

      {material.type === 'image' && (
        <img
          alt={material.title}
          src={material.contentRef}
          loading="lazy"
          style={{
            display: 'block',
            maxWidth: '100%',
            maxHeight: 650,
            objectFit: 'contain',
            borderRadius: 12,
          }}
        />
      )}

      {material.type === 'pdf' && (
        <div>
          <iframe
            src={material.contentRef}
            title={material.title}
            style={{
              width: '100%',
              height: 650,
              border: 0,
              borderRadius: 12,
              background: '#fff',
            }}
          />

          <a
            href={material.contentRef}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              marginTop: 12,
              color: '#93c5fd',
              textDecoration: 'none',
            }}
          >
            Open PDF in a new tab
          </a>
        </div>
      )}
    </section>
  );
})}

        {questions.map((question, index) => (
          <section
            key={`${question.question}-${index}`}
            style={{ marginTop: 24, padding: 16, background: '#101f2c', borderRadius: 12 }}
          >
            <h3>{question.question}</h3>
            {question.options.map((option, optionIndex) => (
              <label key={option} style={{ display: 'block', marginTop: 8 }}>
                <input
                  type="radio"
                  name={`question-${index}`}
                  checked={answers[String(index)] === optionIndex}
                  onChange={() =>
                    setAnswers((current) => ({
                      ...current,
                      [String(index)]: optionIndex,
                    }))
                  }
                />{' '}
                {option}
              </label>
            ))}
          </section>
        ))}

        {error && <p style={{ color: '#f87171' }}>{error}</p>}
        <button
          type="button"
          onClick={() => void submitTraining()}
          disabled={submitting}
          style={{ marginTop: 24, padding: '12px 20px' }}
        >
          {submitting ? 'Submitting...' : 'Submit training'}
        </button>
      </div>
    </main>
  );
}
