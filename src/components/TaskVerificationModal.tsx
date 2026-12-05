import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crown,
  ExternalLink,
  Instagram,
  Link2,
  Loader2,
  Lock,
  Play,
  X,
  Youtube,
} from 'lucide-react';
import type { Movie } from '../types/movie';
import { BannerAdSlot } from './AdSlot';

interface TaskVerificationModalProps {
  movie: Movie;
  onClose: () => void;
  onUnlocked: () => void;
  onGoPremiere: () => void;
}

interface VerificationTask {
  id: 'youtube' | 'tiktok' | 'instagram' | 'link';
  title: string;
  subtitle: string;
  actionLabel: string;
  url: string;
}

const VERIFICATION_TASKS: VerificationTask[] = [
  {
    id: 'youtube',
    title: 'Follow YouTube Channel',
    subtitle: 'Open our YouTube channel and subscribe to unlock step 1',
    actionLabel: 'Follow',
    url: 'https://www.youtube.com/@Tshepo011',
  },
  {
    id: 'tiktok',
    title: 'Follow on TikTok',
    subtitle: 'Open TikTok and follow our page to unlock step 2',
    actionLabel: 'Follow',
    url: 'https://www.tiktok.com/@.tshepo_011',
  },
  {
    id: 'instagram',
    title: 'Follow on Instagram',
    subtitle: 'Open Instagram and follow our profile to unlock step 3',
    actionLabel: 'Follow',
    url: 'https://www.instagram.com/_tshepo_011',
  },
  {
    id: 'link',
    title: 'Visit Sponsor Link',
    subtitle: 'Press the link button below to verify your free pass',
    actionLabel: 'Open Link',
    url: 'https://auctionr.org/4/3f0db5fccd557215656188f3a82604ce',
  },
];

type TaskState = 'idle' | 'verifying' | 'done';

function renderTaskIcon(id: VerificationTask['id']) {
  if (id === 'youtube') return <Youtube className="w-4 h-4" aria-hidden="true" />;
  if (id === 'instagram') return <Instagram className="w-4 h-4" aria-hidden="true" />;
  if (id === 'tiktok') {
    return (
      <svg
        viewBox="0 0 24 24"
        className="w-4 h-4 fill-current"
        aria-hidden="true"
      >
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3Z" />
      </svg>
    );
  }
  return <Link2 className="w-4 h-4" aria-hidden="true" />;
}

export function TaskVerificationModal({
  movie,
  onClose,
  onUnlocked,
  onGoPremiere,
}: TaskVerificationModalProps) {
  const [taskStates, setTaskStates] = useState<Record<VerificationTask['id'], TaskState>>({
    youtube: 'idle',
    tiktok: 'idle',
    instagram: 'idle',
    link: 'idle',
  });

  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      timersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      timersRef.current = [];
    };
  }, [onClose]);

  const handleTaskClick = (taskId: VerificationTask['id']) => {
    setTaskStates((prev) => {
      if (prev[taskId] === 'done' || prev[taskId] === 'verifying') return prev;
      return { ...prev, [taskId]: 'verifying' };
    });

    const timerId = window.setTimeout(() => {
      setTaskStates((prev) => ({
        ...prev,
        [taskId]: 'done',
      }));
    }, 650);
    timersRef.current.push(timerId);
  };

  const completedCount = VERIFICATION_TASKS.filter(
    (t) => taskStates[t.id] === 'done'
  ).length;
  const totalCount = VERIFICATION_TASKS.length;
  const allCompleted = completedCount === totalCount;
  const progressPercent = (completedCount / totalCount) * 100;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#080808]/90 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-gate-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#151515] border border-[#2B2B2B] rounded-xl p-6 sm:p-8 shadow-2xl relative flex flex-col gap-5">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 p-2 text-[#BDBDBD] hover:text-[#FFFFFF] bg-[#202020] rounded-lg cursor-pointer"
          aria-label="Close unlock tasks"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="pr-10">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#E50914] mb-1.5">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Free Plan Access</span>
          </div>
          <h2
            id="task-gate-title"
            className="font-display text-2xl sm:text-3xl font-bold text-[#FFFFFF] leading-tight"
          >
            Complete Tasks to Watch
          </h2>
          <p className="mt-1.5 text-sm text-[#BDBDBD]">
            Follow the channels and open the link below to unlock{' '}
            <span className="text-[#FFFFFF] font-medium">{movie.title}</span> on the Free plan.
          </p>
        </div>

        {/* Progress Bar */}
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-[#BDBDBD] font-medium">Unlock Progress</span>
            <span className="font-mono font-semibold text-[#FFFFFF] tabular-nums">
              {completedCount} / {totalCount} done
            </span>
          </div>
          <div className="w-full h-2 bg-[#202020] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#E50914] transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Task List */}
        <div className="flex flex-col gap-2.5">
          {VERIFICATION_TASKS.map((task) => {
            const status = taskStates[task.id];
            const isDone = status === 'done';
            const isVerifying = status === 'verifying';

            return (
              <div
                key={task.id}
                className={`flex items-center justify-between gap-3 p-3.5 rounded-lg border transition-colors ${
                  isDone
                    ? 'bg-[#202020] border-[#E50914]/60'
                    : 'bg-[#202020] border-[#2E2E2E]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                      isDone
                        ? 'bg-[#E50914] border-[#E50914] text-[#FFFFFF]'
                        : 'bg-[#151515] border-[#333333] text-[#FFFFFF]'
                    }`}
                  >
                    {isDone ? <Check className="w-4 h-4" aria-hidden="true" /> : renderTaskIcon(task.id)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#FFFFFF] truncate">
                      {task.title}
                    </p>
                    <p className="text-xs text-[#BDBDBD] truncate">
                      {task.subtitle}
                    </p>
                  </div>
                </div>

                {isDone ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#151515] border border-[#E50914] text-[#FFFFFF] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
                    <Check className="w-3.5 h-3.5 text-[#E50914]" aria-hidden="true" />
                    Done
                  </span>
                ) : isVerifying ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#151515] border border-[#333333] text-[#BDBDBD] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Checking...
                  </span>
                ) : (
                  <a
                    href={task.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleTaskClick(task.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{task.actionLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-center">
          <BannerAdSlot variant="320x50" />
        </div>

        {/* Unlock Action + Premiere Shortcut */}
        <div className="flex flex-col gap-3 pt-1">
          <button
            type="button"
            disabled={!allCompleted}
            onClick={onUnlocked}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 bg-[#E50914] hover:bg-[#C40711] disabled:bg-[#202020] disabled:text-[#BDBDBD] disabled:border disabled:border-[#333333] text-[#FFFFFF] text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            {allCompleted
              ? 'Watch Movie Now'
              : `Complete ${totalCount - completedCount} more ${totalCount - completedCount === 1 ? 'task' : 'tasks'} to unlock`}
          </button>

          <button
            type="button"
            onClick={onGoPremiere}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#202020] hover:bg-[#2A2A2A] border border-[#2F2F2F] text-[#BDBDBD] hover:text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5 text-[#E50914]" aria-hidden="true" />
            Skip all tasks &amp; ads with Premiere
          </button>
        </div>
      </div>
    </div>
  );
}
