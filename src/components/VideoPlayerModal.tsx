import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  FastForward,
  Link2,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Rewind,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Movie } from '../types/movie';
import {
  buildPlayerEmbedConfig,
  formatTimecode,
  isSafeMediaUrl,
  parseEmbedInput,
} from '../utils/media';
import { BannerAdSlot } from './AdSlot';

const AD_BREAK_INTERVAL_SECONDS = 600;
const SPONSOR_LINK_URL = 'https://auctionr.org/4/3f0db5fccd557215656188f3a82604ce';

interface VideoPlayerModalProps {
  movie: Movie;
  initialMode: 'movie' | 'trailer';
  initialProgressSeconds?: number;
  showAds?: boolean;
  onClose: () => void;
  onProgressUpdate: (movie: Movie, progressSeconds: number, durationSeconds: number) => void;
}

const QUALITY_LABELS: Record<string, string> = {
  default: 'Auto',
  highres: '4K (2160p)',
  hd2160: '2160p (4K)',
  hd1440: '1440p (HD)',
  hd1080: '1080p (HD)',
  hd720: '720p (HD)',
  large: '480p',
  medium: '360p',
  small: '240p',
};

const DEFAULT_QUALITY_OPTIONS = ['default', 'hd1080', 'hd720', 'large', 'medium', 'small'];

const VIMEO_QUALITY_MAP: Record<string, string> = {
  default: 'auto',
  highres: '4k',
  hd2160: '4k',
  hd1440: '2k',
  hd1080: '1080p',
  hd720: '720p',
  large: '540p',
  medium: '360p',
  small: '240p',
};

export function VideoPlayerModal({
  movie,
  initialMode,
  initialProgressSeconds = 0,
  showAds = true,
  onClose,
  onProgressUpdate,
}: VideoPlayerModalProps) {
  const [mode, setMode] = useState<'movie' | 'trailer'>(initialMode);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [quality, setQuality] = useState<string>('default');
  const [embedQualityParam, setEmbedQualityParam] = useState<string>('default');
  const [availableQualities, setAvailableQualities] = useState<string[]>(DEFAULT_QUALITY_OPTIONS);
  const [embedStartAt, setEmbedStartAt] = useState<number>(
    initialMode === 'movie' ? initialProgressSeconds : 0
  );
  const [embedReloadKey, setEmbedReloadKey] = useState(0);

  const [isBuffering, setIsBuffering] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showChrome, setShowChrome] = useState(true);
  const [seekBadge, setSeekBadge] = useState<string | null>(null);
  const [activeHoldDir, setActiveHoldDir] = useState<-1 | 0 | 1>(0);
  const [adBreakOpen, setAdBreakOpen] = useState(false);
  const [adCountdown, setAdCountdown] = useState(5);
  const [adInstanceKey, setAdInstanceKey] = useState(0);
  const [sponsorTaskState, setSponsorTaskState] = useState<'idle' | 'verifying' | 'done'>('idle');

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const lastSavedRef = useRef<number>(0);
  const chromeTimerRef = useRef<number | null>(null);
  const seekBadgeTimerRef = useRef<number | null>(null);
  const liveTimeRef = useRef<number>(0);
  const durationRef = useRef<number>(movie.durationMinutes * 60);
  const holdActiveRef = useRef<boolean>(false);
  const holdLockUntilRef = useRef<number>(0);
  const holdDelayRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const holdAccumRef = useRef<number>(0);
  const suppressNextClickRef = useRef<boolean>(false);
  const clickResetTimerRef = useRef<number | null>(null);
  const seekByRef = useRef<(deltaSeconds: number, accumulate?: boolean) => void>(() => {});
  const watchSecondsSinceAdRef = useRef<number>(0);
  const wasPlayingBeforeAdRef = useRef<boolean>(false);
  const sponsorTaskTimerRef = useRef<number | null>(null);

  const fullActive = isFullscreen || isExpanded;

  const activeType = mode === 'trailer' ? movie.trailerType : movie.videoType;
  const activeUrl = mode === 'trailer' ? movie.trailerUrl : movie.videoUrl;
  const hasTrailer = Boolean(movie.trailerUrl && movie.trailerUrl.trim().length > 0);

  const parsedEmbed = useMemo(
    () => (activeType === 'embed' ? parseEmbedInput(activeUrl) : null),
    [activeType, activeUrl]
  );

  const embedConfig = useMemo(() => {
    if (activeType !== 'embed') {
      return { url: null, provider: 'other' as const, videoId: null };
    }
    return buildPlayerEmbedConfig(activeUrl, {
      startSeconds: embedStartAt,
      quality: embedQualityParam,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
  }, [activeType, activeUrl, embedStartAt, embedQualityParam]);

  const playerAspectRatio = parsedEmbed?.aspectRatio || 16 / 9;
  const validMp4 = activeType === 'mp4' && isSafeMediaUrl(activeUrl);

  const wakeChrome = useCallback(() => {
    setShowChrome(true);
    if (chromeTimerRef.current) {
      window.clearTimeout(chromeTimerRef.current);
    }
    chromeTimerRef.current = window.setTimeout(() => {
      setShowChrome(false);
    }, 5000);
  }, []);

  useEffect(() => {
    wakeChrome();
    backButtonRef.current?.focus();

    const handleActivityWake = () => wakeChrome();
    window.addEventListener('mousemove', handleActivityWake, { passive: true });
    window.addEventListener('pointermove', handleActivityWake, { passive: true });
    window.addEventListener('touchstart', handleActivityWake, { passive: true });
    window.addEventListener('blur', handleActivityWake);

    return () => {
      if (chromeTimerRef.current) {
        window.clearTimeout(chromeTimerRef.current);
      }
      if (seekBadgeTimerRef.current) {
        window.clearTimeout(seekBadgeTimerRef.current);
      }
      window.removeEventListener('mousemove', handleActivityWake);
      window.removeEventListener('pointermove', handleActivityWake);
      window.removeEventListener('touchstart', handleActivityWake);
      window.removeEventListener('blur', handleActivityWake);
    };
  }, [wakeChrome]);

  const postYouTubeCommand = useCallback(
    (func: string, args: unknown[] = []) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func,
          args,
        }),
        '*'
      );
    },
    []
  );

  const postVimeoCommand = useCallback((method: string, value?: unknown) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify(
        value === undefined ? { method } : { method, value }
      ),
      '*'
    );
  }, []);

  const initEmbedBridge = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;

    if (embedConfig.provider === 'youtube') {
      win.postMessage(
        JSON.stringify({
          event: 'listening',
          id: 1,
          channel: 'widget',
        }),
        '*'
      );
    } else if (embedConfig.provider === 'vimeo') {
      postVimeoCommand('addEventListener', 'timeupdate');
      postVimeoCommand('addEventListener', 'play');
      postVimeoCommand('addEventListener', 'pause');
      postVimeoCommand('addEventListener', 'ended');
      postVimeoCommand('getDuration');
    }
  }, [embedConfig.provider, postVimeoCommand]);

  // Listen to live timestamp, state, and quality updates from embedded YouTube / Vimeo iframes
  useEffect(() => {
    if (activeType !== 'embed' || !embedConfig.url) return;

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin.toLowerCase();
      const isYoutubeOrigin =
        origin.includes('youtube.com') || origin.includes('youtube-nocookie.com');
      const isVimeoOrigin = origin.includes('vimeo.com');

      if (!isYoutubeOrigin && !isVimeoOrigin) return;

      let payload: Record<string, unknown> | null = null;
      if (typeof event.data === 'string') {
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
      } else if (typeof event.data === 'object' && event.data !== null) {
        payload = event.data as Record<string, unknown>;
      }
      if (!payload) return;

      if (isYoutubeOrigin) {
        if (payload.event === 'onReady') {
          initEmbedBridge();
          if (quality !== 'default') {
            postYouTubeCommand('setPlaybackQuality', [quality]);
          }
          return;
        }

        if (payload.event === 'infoDelivery' && typeof payload.info === 'object' && payload.info) {
          const info = payload.info as Record<string, unknown>;

          if (
            typeof info.currentTime === 'number' &&
            Number.isFinite(info.currentTime) &&
            !holdActiveRef.current &&
            Date.now() >= holdLockUntilRef.current
          ) {
            liveTimeRef.current = info.currentTime;
            setCurrentTime(info.currentTime);
            if (
              mode === 'movie' &&
              Math.abs(info.currentTime - lastSavedRef.current) >= 10
            ) {
              lastSavedRef.current = info.currentTime;
              const nextDur =
                typeof info.duration === 'number' && info.duration > 0
                  ? info.duration
                  : duration || movie.durationMinutes * 60;
              onProgressUpdate(movie, info.currentTime, nextDur);
            }
          }

          if (typeof info.duration === 'number' && info.duration > 0) {
            setDuration(info.duration);
          }

          if (typeof info.playerState === 'number') {
            if (info.playerState === 1) {
              setIsPlaying(true);
              setIsBuffering(false);
            } else if (info.playerState === 2 || info.playerState === 0) {
              setIsPlaying(false);
              setIsBuffering(false);
            } else if (info.playerState === 3) {
              setIsBuffering(true);
            }
          }

          if (typeof info.muted === 'boolean') {
            setIsMuted(info.muted);
          }
          if (typeof info.volume === 'number') {
            setVolume(Math.min(1, Math.max(0, info.volume / 100)));
          }
          if (typeof info.playbackRate === 'number') {
            setPlaybackRate(info.playbackRate);
          }
          if (
            Array.isArray(info.availableQualityLevels) &&
            info.availableQualityLevels.length > 0
          ) {
            const levels = info.availableQualityLevels.filter(
              (q): q is string => typeof q === 'string'
            );
            const withAuto = levels.includes('default') ? levels : ['default', ...levels];
            setAvailableQualities(withAuto);
          }
          if (typeof info.playbackQuality === 'string' && quality === 'default') {
            // Keep Auto selected unless user picked explicit quality
          }
        }
      } else if (isVimeoOrigin) {
        const evtName = payload.event;
        const data = (payload.data as Record<string, unknown> | undefined) || {};
        if (evtName === 'timeupdate') {
          if (
            typeof data.seconds === 'number' &&
            !holdActiveRef.current &&
            Date.now() >= holdLockUntilRef.current
          ) {
            liveTimeRef.current = data.seconds;
            setCurrentTime(data.seconds);
            if (mode === 'movie' && Math.abs(data.seconds - lastSavedRef.current) >= 10) {
              lastSavedRef.current = data.seconds;
              onProgressUpdate(
                movie,
                data.seconds,
                typeof data.duration === 'number' ? data.duration : duration || movie.durationMinutes * 60
              );
            }
          }
          if (typeof data.duration === 'number' && data.duration > 0) {
            setDuration(data.duration);
          }
        } else if (evtName === 'play') {
          setIsPlaying(true);
          setIsBuffering(false);
        } else if (evtName === 'pause' || evtName === 'ended') {
          setIsPlaying(false);
        } else if (payload.method === 'getDuration' && typeof payload.value === 'number') {
          setDuration(payload.value);
        }
      }
    };

    window.addEventListener('message', handleMessage);

    // Handshake heartbeat in case iframe finishes loading before listener mounts
    const heartbeat = window.setInterval(() => {
      initEmbedBridge();
    }, 800);
    const stopHeartbeat = window.setTimeout(() => {
      window.clearInterval(heartbeat);
    }, 6000);

    return () => {
      window.removeEventListener('message', handleMessage);
      window.clearInterval(heartbeat);
      window.clearTimeout(stopHeartbeat);
    };
  }, [
    activeType,
    duration,
    embedConfig.url,
    initEmbedBridge,
    mode,
    movie,
    onProgressUpdate,
    postYouTubeCommand,
    quality,
  ]);

  const togglePlay = () => {
    if (activeType === 'embed') {
      if (embedConfig.provider === 'youtube') {
        postYouTubeCommand(isPlaying ? 'pauseVideo' : 'playVideo');
        setIsPlaying((prev) => !prev);
      } else if (embedConfig.provider === 'vimeo') {
        postVimeoCommand(isPlaying ? 'pause' : 'play');
        setIsPlaying((prev) => !prev);
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {
        setStreamError('Playback was blocked by the browser. Press Play again to start.');
      });
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    if (activeType === 'embed') {
      const nextMuted = !isMuted;
      setIsMuted(nextMuted);
      if (embedConfig.provider === 'youtube') {
        postYouTubeCommand(nextMuted ? 'mute' : 'unMute');
      } else if (embedConfig.provider === 'vimeo') {
        postVimeoCommand('setVolume', nextMuted ? 0 : volume || 0.9);
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    const nextMuted = nextVol === 0;
    setIsMuted(nextMuted);

    if (activeType === 'embed') {
      if (embedConfig.provider === 'youtube') {
        if (nextVol > 0) postYouTubeCommand('unMute');
        postYouTubeCommand('setVolume', [Math.round(nextVol * 100)]);
      } else if (embedConfig.provider === 'vimeo') {
        postVimeoCommand('setVolume', nextVol);
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    video.volume = nextVol;
    if (nextVol > 0 && video.muted) {
      video.muted = false;
    }
  };

  const handleSeek = useCallback(
    (nextTime: number) => {
      liveTimeRef.current = nextTime;
      setCurrentTime(nextTime);

      if (activeType === 'embed') {
        if (embedConfig.provider === 'youtube') {
          postYouTubeCommand('seekTo', [nextTime, true]);
        } else if (embedConfig.provider === 'vimeo') {
          postVimeoCommand('setCurrentTime', nextTime);
        }
        return;
      }

      const video = videoRef.current;
      if (!video) return;
      video.currentTime = nextTime;
    },
    [activeType, embedConfig.provider, postVimeoCommand, postYouTubeCommand]
  );

  const seekBy = useCallback(
    (deltaSeconds: number, accumulate = false) => {
      wakeChrome();
      const video = videoRef.current;
      const locked = holdActiveRef.current || Date.now() < holdLockUntilRef.current;
      const baseTime =
        !locked && activeType === 'mp4' && video
          ? video.currentTime
          : liveTimeRef.current;
      const maxTime =
        activeType === 'mp4' && video && video.duration > 0
          ? video.duration
          : durationRef.current;
      const clampedTarget = Math.min(Math.max(0, maxTime), Math.max(0, baseTime + deltaSeconds));

      holdLockUntilRef.current = Date.now() + 450;
      handleSeek(clampedTarget);

      if (accumulate) {
        const appliedDelta = clampedTarget - baseTime;
        if (Math.abs(appliedDelta) > 0.05) {
          holdAccumRef.current += appliedDelta;
        } else if (holdAccumRef.current === 0) {
          holdAccumRef.current = deltaSeconds;
        }
      } else {
        holdAccumRef.current = deltaSeconds;
      }

      const rounded = Math.round(holdAccumRef.current);
      setSeekBadge(rounded > 0 ? `+${rounded}s` : `${rounded}s`);
      if (seekBadgeTimerRef.current) {
        window.clearTimeout(seekBadgeTimerRef.current);
      }
      seekBadgeTimerRef.current = window.setTimeout(() => {
        setSeekBadge(null);
        holdAccumRef.current = 0;
      }, 650);
    },
    [activeType, handleSeek, wakeChrome]
  );

  seekByRef.current = seekBy;

  const stopHoldSeek = useCallback(() => {
    if (holdDelayRef.current !== null) {
      window.clearTimeout(holdDelayRef.current);
      holdDelayRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    if (holdActiveRef.current) {
      holdActiveRef.current = false;
      holdLockUntilRef.current = Date.now() + 450;
      setActiveHoldDir(0);
    }
    if (clickResetTimerRef.current !== null) {
      window.clearTimeout(clickResetTimerRef.current);
    }
    clickResetTimerRef.current = window.setTimeout(() => {
      suppressNextClickRef.current = false;
      clickResetTimerRef.current = null;
    }, 200);
  }, []);

  const startHoldSeek = useCallback(
    (deltaSeconds: number) => {
      stopHoldSeek();
      suppressNextClickRef.current = true;
      holdActiveRef.current = true;
      holdAccumRef.current = 0;
      setActiveHoldDir(deltaSeconds > 0 ? 1 : -1);
      seekByRef.current(deltaSeconds, true);

      holdDelayRef.current = window.setTimeout(() => {
        holdIntervalRef.current = window.setInterval(() => {
          if (!holdActiveRef.current) return;
          seekByRef.current(deltaSeconds, true);
        }, 140);
      }, 260);
    },
    [stopHoldSeek]
  );

  useEffect(() => {
    const handleGlobalRelease = () => {
      stopHoldSeek();
    };
    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    window.addEventListener('blur', handleGlobalRelease);
    return () => {
      stopHoldSeek();
      if (clickResetTimerRef.current !== null) {
        window.clearTimeout(clickResetTimerRef.current);
      }
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
      window.removeEventListener('blur', handleGlobalRelease);
    };
  }, [stopHoldSeek]);

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (activeType === 'embed') {
      if (embedConfig.provider === 'youtube') {
        postYouTubeCommand('setPlaybackRate', [rate]);
      } else if (embedConfig.provider === 'vimeo') {
        postVimeoCommand('setPlaybackRate', rate);
      }
      return;
    }

    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const handleQualityChange = (nextQuality: string) => {
    setQuality(nextQuality);

    if (activeType === 'embed') {
      if (embedConfig.provider === 'youtube') {
        postYouTubeCommand('setPlaybackQualityRange', [nextQuality, nextQuality]);
        postYouTubeCommand('setPlaybackQuality', [nextQuality]);
        if (embedConfig.videoId) {
          postYouTubeCommand('loadVideoById', [
            {
              videoId: embedConfig.videoId,
              startSeconds: Math.floor(currentTime),
              suggestedQuality: nextQuality,
            },
          ]);
        } else {
          setEmbedStartAt(Math.floor(currentTime));
          setEmbedQualityParam(nextQuality);
          setEmbedReloadKey((k) => k + 1);
        }
      } else if (embedConfig.provider === 'vimeo') {
        const vimeoQuality = VIMEO_QUALITY_MAP[nextQuality] || 'auto';
        postVimeoCommand('setQuality', vimeoQuality);
      }
    }
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    if (!el) return;

    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      try {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Fallback handled below
      }
      setIsExpanded(false);
      return;
    }

    if (isExpanded) {
      setIsExpanded(false);
      return;
    }

    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      } else {
        setIsExpanded(true);
      }
    } catch {
      setIsExpanded(true);
    }
  };

  const togglePiP = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore unsupported PiP
    }
  };

  const triggerAdBreak = useCallback(() => {
    if (!showAds) return;
    const mp4Video = videoRef.current;
    const currentlyPlaying =
      activeType === 'mp4'
        ? Boolean(mp4Video && !mp4Video.paused && !mp4Video.ended)
        : isPlaying;
    wasPlayingBeforeAdRef.current = currentlyPlaying;

    if (activeType === 'mp4' && mp4Video && !mp4Video.paused) {
      mp4Video.pause();
    } else if (activeType === 'embed') {
      if (embedConfig.provider === 'youtube') {
        postYouTubeCommand('pauseVideo');
        setIsPlaying(false);
      } else if (embedConfig.provider === 'vimeo') {
        postVimeoCommand('pause');
        setIsPlaying(false);
      }
    }

    watchSecondsSinceAdRef.current = 0;
    if (sponsorTaskTimerRef.current !== null) {
      window.clearTimeout(sponsorTaskTimerRef.current);
      sponsorTaskTimerRef.current = null;
    }
    setSponsorTaskState('idle');
    setAdCountdown(5);
    setAdInstanceKey((k) => k + 1);
    setAdBreakOpen(true);
    wakeChrome();
  }, [
    activeType,
    embedConfig.provider,
    isPlaying,
    postVimeoCommand,
    postYouTubeCommand,
    showAds,
    wakeChrome,
  ]);

  const handleSponsorTaskClick = useCallback(() => {
    setSponsorTaskState((prev) => {
      if (prev === 'done' || prev === 'verifying') return prev;
      return 'verifying';
    });
    if (sponsorTaskTimerRef.current !== null) {
      window.clearTimeout(sponsorTaskTimerRef.current);
    }
    sponsorTaskTimerRef.current = window.setTimeout(() => {
      sponsorTaskTimerRef.current = null;
      setSponsorTaskState('done');
    }, 650);
  }, []);

  const closeAdBreak = useCallback(() => {
    setAdBreakOpen(false);
    if (wasPlayingBeforeAdRef.current) {
      if (activeType === 'mp4' && videoRef.current) {
        void videoRef.current.play().catch(() => {
          // Ignore browser autoplay restrictions
        });
      } else if (activeType === 'embed') {
        if (embedConfig.provider === 'youtube') {
          postYouTubeCommand('playVideo');
          setIsPlaying(true);
        } else if (embedConfig.provider === 'vimeo') {
          postVimeoCommand('play');
          setIsPlaying(true);
        }
      }
    }
    wasPlayingBeforeAdRef.current = false;
    wakeChrome();
  }, [
    activeType,
    embedConfig.provider,
    postVimeoCommand,
    postYouTubeCommand,
    wakeChrome,
  ]);

  const canContinueFromAd = adCountdown === 0 && sponsorTaskState === 'done';

  // Trigger sponsored ad break every 10 minutes while watching
  useEffect(() => {
    if (!showAds || adBreakOpen || streamError) return;
    const sourceReady = activeType === 'mp4' ? validMp4 : Boolean(embedConfig.url);
    if (!sourceReady) return;

    const ticker = window.setInterval(() => {
      const activelyWatching =
        activeType === 'mp4'
          ? Boolean(videoRef.current && !videoRef.current.paused && !videoRef.current.ended)
          : embedConfig.provider === 'other'
            ? true
            : isPlaying;

      if (!activelyWatching) return;

      watchSecondsSinceAdRef.current += 1;
      if (watchSecondsSinceAdRef.current >= AD_BREAK_INTERVAL_SECONDS) {
        triggerAdBreak();
      }
    }, 1000);

    return () => window.clearInterval(ticker);
  }, [
    activeType,
    adBreakOpen,
    embedConfig.provider,
    embedConfig.url,
    isPlaying,
    showAds,
    streamError,
    triggerAdBreak,
    validMp4,
  ]);

  // Skip countdown for active ad break pop-up
  useEffect(() => {
    if (!adBreakOpen || adCountdown <= 0) return;
    const timer = window.setTimeout(() => {
      setAdCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [adBreakOpen, adCountdown]);

  useEffect(() => {
    return () => {
      if (sponsorTaskTimerRef.current !== null) {
        window.clearTimeout(sponsorTaskTimerRef.current);
      }
    };
  }, []);

  const handleClose = useCallback(() => {
    if (mode === 'movie' && liveTimeRef.current > 0) {
      onProgressUpdate(movie, liveTimeRef.current, durationRef.current);
    }
    onClose();
  }, [mode, movie, onClose, onProgressUpdate]);

  // Keyboard and TV remote listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      wakeChrome();

      if (e.key === 'Escape') {
        if (adBreakOpen) {
          if (canContinueFromAd) {
            closeAdBreak();
          }
          return;
        }
        if (isExpanded && !document.fullscreenElement) {
          setIsExpanded(false);
          return;
        }
        handleClose();
        return;
      }

      if (adBreakOpen) return;

      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;

      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
        return;
      }

      if (e.key === 'MediaPlayPause' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
        return;
      }

      if (e.key.toLowerCase() === 'm') {
        toggleMute();
        return;
      }

      if (e.key === 'MediaFastForward' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        seekByRef.current(10, e.repeat);
        return;
      }

      if (e.key === 'MediaRewind' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        seekByRef.current(-10, e.repeat);
        return;
      }

      if (activeType !== 'mp4' || !videoRef.current) return;

      if (e.key === 'MediaPlay') {
        e.preventDefault();
        void videoRef.current.play();
      } else if (e.key === 'MediaPause') {
        e.preventDefault();
        videoRef.current.pause();
      } else if (e.key === ' ' && document.activeElement === videoRef.current) {
        e.preventDefault();
        togglePlay();
      } else if (
        e.key === 'ArrowRight' &&
        document.activeElement?.getAttribute('data-tv-seek-target') === 'true'
      ) {
        e.preventDefault();
        seekByRef.current(10, e.repeat);
      } else if (
        e.key === 'ArrowLeft' &&
        document.activeElement?.getAttribute('data-tv-seek-target') === 'true'
      ) {
        e.preventDefault();
        seekByRef.current(-10, e.repeat);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    activeType,
    adBreakOpen,
    canContinueFromAd,
    closeAdBreak,
    currentTime,
    duration,
    handleClose,
    isExpanded,
    isPlaying,
    isMuted,
    movie.durationMinutes,
    wakeChrome,
  ]);

  // Reset state when switching between movie and trailer
  useEffect(() => {
    stopHoldSeek();
    setAdBreakOpen(false);
    setAdCountdown(5);
    setSponsorTaskState('idle');
    if (sponsorTaskTimerRef.current !== null) {
      window.clearTimeout(sponsorTaskTimerRef.current);
      sponsorTaskTimerRef.current = null;
    }
    watchSecondsSinceAdRef.current = 0;
    wasPlayingBeforeAdRef.current = false;
    setStreamError(null);
    setIsBuffering(activeType === 'mp4');
    liveTimeRef.current = 0;
    holdLockUntilRef.current = 0;
    holdAccumRef.current = 0;
    setCurrentTime(0);
    setDuration(activeType === 'embed' ? movie.durationMinutes * 60 : 0);
    setIsPlaying(false);
    setQuality('default');
    setEmbedQualityParam('default');
    setAvailableQualities(DEFAULT_QUALITY_OPTIONS);
    setEmbedStartAt(mode === 'movie' ? initialProgressSeconds : 0);
    lastSavedRef.current = 0;

    if (mode === 'movie') {
      onProgressUpdate(movie, initialProgressSeconds, movie.durationMinutes * 60);
    }
  }, [mode, movie.id, stopHoldSeek]);

  // Listen to fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const effectiveDuration = duration > 0 ? duration : movie.durationMinutes * 60;
  durationRef.current = effectiveDuration;
  const progressRatio =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;
  const overlayVisible = showChrome;

  const qualityChoices = availableQualities.includes(quality)
    ? availableQualities
    : [quality, ...availableQualities];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#080808] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Now playing ${movie.title}`}
      ref={containerRef}
      onMouseMove={wakeChrome}
      onPointerMove={wakeChrome}
      onTouchStart={wakeChrome}
      onFocusCapture={wakeChrome}
    >
      {/* Invisible Wake Sensor when Controls Auto-Hide (Uses <span> to preserve div nth-of-type layout) */}
      <span
        aria-hidden="true"
        onMouseMove={wakeChrome}
        onPointerMove={wakeChrome}
        onTouchStart={wakeChrome}
        onClick={wakeChrome}
        className={`absolute inset-0 z-20 bg-transparent ${
          overlayVisible ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      />

      {/* Netflix-style Auto-Hiding Floating Cinema Top Bar (Transparent Background, Zero Gradients) */}
      <div
        className={`absolute top-0 inset-x-0 z-30 bg-transparent px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 transition-opacity duration-200 ${
          overlayVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onMouseMove={wakeChrome}
        onPointerMove={wakeChrome}
        onTouchStart={wakeChrome}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            ref={backButtonRef}
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#202020]/90 hover:bg-[#2E2E2E] text-[#FFFFFF] text-xs font-semibold rounded-lg border border-[#333333] transition-colors cursor-pointer shrink-0"
            aria-label="Back to catalog"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-2xl font-bold text-[#FFFFFF] [text-shadow:0_1px_4px_#080808] truncate">
              {movie.title}
            </h2>
            <p className="text-[11px] sm:text-xs text-[#BDBDBD] [text-shadow:0_1px_4px_#080808] tabular-nums truncate">
              {movie.releaseYear} · {movie.category} · {movie.maturityRating} ·{' '}
              {mode === 'trailer' ? 'Official Trailer' : 'Feature'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasTrailer && (
            <div className="hidden items-center bg-[#151515] border border-[#2A2A2A] rounded-lg p-1">
              <button
                type="button"
                onClick={() => setMode('movie')}
                className={`hidden px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'movie'
                    ? 'bg-[#E50914] text-[#FFFFFF]'
                    : 'text-[#BDBDBD] hover:text-[#FFFFFF]'
                }`}
              >
                Full Film
              </button>
              <button
                type="button"
                onClick={() => setMode('trailer')}
                className={`hidden px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'trailer'
                    ? 'bg-[#E50914] text-[#FFFFFF]'
                    : 'text-[#BDBDBD] hover:text-[#FFFFFF]'
                }`}
              >
                Trailer
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="hidden items-center gap-1.5 px-3 sm:px-3.5 py-2 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            aria-label={fullActive ? 'Exit fullscreen' : 'Play fullscreen'}
          >
            {fullActive ? (
              <>
                <Minimize className="w-4 h-4" />
                <span className="hidden sm:inline">Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize className="w-4 h-4" />
                <span className="hidden sm:inline">Fullscreen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Full-Bleed Theater Stage — scales proportionally across mobile, tablet, desktop, and TV */}
      <div className="w-full h-full flex items-center justify-center bg-[#080808] overflow-hidden">
        <div
          className="relative bg-[#080808] overflow-hidden flex items-center justify-center"
          style={
            fullActive || activeType === 'embed'
              ? {
                  width: '100%',
                  height: '100%',
                }
              : {
                  aspectRatio: `${playerAspectRatio}`,
                  width: `min(100vw, calc(100dvh * ${playerAspectRatio}))`,
                  maxHeight: '100dvh',
                }
          }
        >
          {activeType === 'embed' ? (
            embedConfig.url ? (
              <div
                className="w-full h-full flex items-center justify-center bg-[#080808]"
                style={
                  fullActive
                    ? { width: '100%', height: '100%' }
                    : {
                        aspectRatio: `${playerAspectRatio}`,
                        width: `min(100vw, calc(100dvh * ${playerAspectRatio}))`,
                        maxHeight: '100dvh',
                      }
                }
              >
                <iframe
                  ref={iframeRef}
                  key={`${movie.id}-${mode}-${embedReloadKey}`}
                  src={embedConfig.url}
                  title={`${movie.title} video stream`}
                  onLoad={initEmbedBridge}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="text-center p-8 max-w-md">
                <p className="text-base font-semibold text-[#FFFFFF]">
                  Unable to load embed URL
                </p>
                <p className="mt-2 text-sm text-[#BDBDBD]">
                  Please verify this film uses an authorized HTTPS YouTube, Vimeo, or embeddable player link.
                </p>
              </div>
            )
          ) : !validMp4 ? (
            <div className="text-center p-8 max-w-md">
              <p className="text-base font-semibold text-[#FFFFFF]">Invalid MP4 stream address</p>
              <p className="mt-2 text-sm text-[#BDBDBD]">
                Provide a valid HTTPS MP4 video URL in the Admin Dashboard.
              </p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                tabIndex={0}
                data-tv-seek-target="true"
                key={`${movie.id}-${mode}-${activeUrl}`}
                src={activeUrl}
                preload="metadata"
                playsInline
                onClick={togglePlay}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  setDuration(vid.duration || 0);
                  setIsBuffering(false);
                  if (
                    mode === 'movie' &&
                    initialProgressSeconds > 5 &&
                    initialProgressSeconds < (vid.duration || 0) - 10
                  ) {
                    vid.currentTime = initialProgressSeconds;
                    liveTimeRef.current = initialProgressSeconds;
                    setCurrentTime(initialProgressSeconds);
                  }
                  void vid.play().catch(() => {
                    // Autoplay might be deferred until user clicks play
                  });
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onWaiting={() => setIsBuffering(true)}
                onCanPlay={() => setIsBuffering(false)}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  if (holdActiveRef.current || Date.now() < holdLockUntilRef.current) return;
                  liveTimeRef.current = vid.currentTime;
                  setCurrentTime(vid.currentTime);
                  if (
                    mode === 'movie' &&
                    Math.abs(vid.currentTime - lastSavedRef.current) >= 10
                  ) {
                    lastSavedRef.current = vid.currentTime;
                    onProgressUpdate(movie, vid.currentTime, vid.duration || movie.durationMinutes * 60);
                  }
                }}
                onEnded={() => {
                  setIsPlaying(false);
                  if (mode === 'movie' && videoRef.current) {
                    onProgressUpdate(movie, videoRef.current.duration || 0, videoRef.current.duration || 0);
                  }
                }}
                onError={() => {
                  setIsBuffering(false);
                  setStreamError(
                    'Unable to stream this MP4 source. Check network connectivity or source URL.'
                  );
                }}
                className="w-full h-full object-contain bg-[#080808] cursor-pointer"
              />

              {isBuffering && !streamError && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#080808]/60 pointer-events-none">
                  <div className="px-4 py-2 bg-[#151515] border border-[#2A2A2A] rounded-lg text-xs font-medium text-[#FFFFFF]">
                    Loading stream...
                  </div>
                </div>
              )}

              {streamError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#080808]/90 p-6 text-center">
                  <p className="text-sm font-medium text-[#FFFFFF] max-w-md">{streamError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setStreamError(null);
                      setIsBuffering(true);
                      videoRef.current?.load();
                    }}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry Stream
                  </button>
                </div>
              )}
            </>
          )}

          {seekBadge && (
            <div className="pointer-events-none absolute inset-0 z-[25] flex items-center justify-center">
              <span className="px-4 py-2 bg-[#151515]/95 border border-[#333333] rounded-lg font-mono text-sm font-bold text-[#FFFFFF]">
                {seekBadge}
              </span>
            </div>
          )}

          {/* Shared Netflix-Style Bottom Playback Deck (Transparent Background, Active for BOTH Embed & MP4) */}
          {(activeType === 'mp4' ? validMp4 : Boolean(embedConfig.url)) && (
            <div
              className={`absolute inset-x-0 bottom-0 z-30 bg-transparent px-3 sm:px-6 py-3.5 flex flex-col gap-2.5 transition-opacity duration-200 ${
                overlayVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
              }`}
              onMouseMove={wakeChrome}
              onPointerMove={wakeChrome}
              onTouchStart={wakeChrome}
            >
              {/* Seek Bar & Live Moving Timestamp */}
              <div className="flex items-center gap-3">
                <span className="text-xs font-mono text-[#FFFFFF] [text-shadow:0_1px_4px_#080808] tabular-nums w-14">
                  {formatTimecode(currentTime)}
                </span>
                <div className="relative flex-1 h-2 bg-[#2A2A2A] rounded-full overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-[#E50914]"
                    style={{ width: `${progressRatio}%` }}
                  />
                  <input
                    type="range"
                    min={0}
                    max={effectiveDuration || 100}
                    step={0.5}
                    value={Math.min(currentTime, effectiveDuration || 100)}
                    onChange={(e) => {
                      wakeChrome();
                      handleSeek(Number(e.target.value));
                    }}
                    aria-label="Seek video position"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
                <span className="text-xs font-mono text-[#BDBDBD] [text-shadow:0_1px_4px_#080808] tabular-nums w-14 text-right">
                  {formatTimecode(effectiveDuration)}
                </span>
              </div>

              {/* Controls Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      e.preventDefault();
                      e.currentTarget.focus();
                      startHoldSeek(-10);
                    }}
                    onPointerUp={stopHoldSeek}
                    onPointerCancel={stopHoldSeek}
                    onPointerLeave={stopHoldSeek}
                    onBlur={stopHoldSeek}
                    onContextMenu={(e) => e.preventDefault()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (!e.repeat) startHoldSeek(-10);
                      }
                    }}
                    onKeyUp={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        stopHoldSeek();
                      }
                    }}
                    onClick={() => {
                      if (suppressNextClickRef.current) {
                        suppressNextClickRef.current = false;
                        return;
                      }
                      seekBy(-10);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[#FFFFFF] text-xs font-semibold rounded-lg border cursor-pointer select-none touch-none transition-colors ${
                      activeHoldDir === -1
                        ? 'bg-[#E50914] border-[#E50914]'
                        : 'bg-[#202020] hover:bg-[#2C2C2C] border-[#333333]'
                    }`}
                    aria-label="Fast forward back 10 seconds, hold to rewind continuously"
                    title="Tap or hold to rewind (J / Rewind)"
                  >
                    <Rewind className="w-3.5 h-3.5" />
                    <span className="font-mono">-10s</span>
                  </button>

                  <button
                    type="button"
                    onClick={togglePlay}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg cursor-pointer"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5 fill-current" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Play
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onPointerDown={(e) => {
                      if (e.pointerType === 'mouse' && e.button !== 0) return;
                      e.preventDefault();
                      e.currentTarget.focus();
                      startHoldSeek(10);
                    }}
                    onPointerUp={stopHoldSeek}
                    onPointerCancel={stopHoldSeek}
                    onPointerLeave={stopHoldSeek}
                    onBlur={stopHoldSeek}
                    onContextMenu={(e) => e.preventDefault()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (!e.repeat) startHoldSeek(10);
                      }
                    }}
                    onKeyUp={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        stopHoldSeek();
                      }
                    }}
                    onClick={() => {
                      if (suppressNextClickRef.current) {
                        suppressNextClickRef.current = false;
                        return;
                      }
                      seekBy(10);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[#FFFFFF] text-xs font-semibold rounded-lg border cursor-pointer select-none touch-none transition-colors ${
                      activeHoldDir === 1
                        ? 'bg-[#E50914] border-[#E50914]'
                        : 'bg-[#202020] hover:bg-[#2C2C2C] border-[#333333]'
                    }`}
                    aria-label="Fast forward 10 seconds, hold to fast forward continuously"
                    title="Tap or hold to fast forward (L / Fast Forward)"
                  >
                    <span className="font-mono">+10s</span>
                    <FastForward className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={toggleMute}
                    className="p-2 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] rounded-lg cursor-pointer"
                    aria-label={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>

                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="Volume"
                    className="hidden sm:block w-20 accent-[#E50914] cursor-pointer"
                  />
                </div>

                <div className="flex items-center gap-2">
                  {/* Video Quality Selector */}
                  <select
                    value={quality}
                    onChange={(e) => handleQualityChange(e.target.value)}
                    aria-label="Video quality"
                    className="bg-[#202020] text-[#FFFFFF] text-xs font-mono border border-[#333333] rounded-lg px-2.5 py-1.5 cursor-pointer"
                  >
                    {qualityChoices.map((q) => (
                      <option key={q} value={q}>
                        {QUALITY_LABELS[q] || q.toUpperCase()}
                      </option>
                    ))}
                  </select>

                  {/* Playback Speed */}
                  <select
                    value={playbackRate}
                    onChange={(e) => handleRateChange(Number(e.target.value))}
                    aria-label="Playback speed"
                    className="bg-[#202020] text-[#FFFFFF] text-xs font-mono border border-[#333333] rounded-lg px-2 py-1.5 cursor-pointer"
                  >
                    <option value={0.75}>0.75x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.25}>1.25x</option>
                    <option value={1.5}>1.5x</option>
                  </select>

                  {activeType === 'mp4' && document.pictureInPictureEnabled && (
                    <button
                      type="button"
                      onClick={() => void togglePiP()}
                      className="p-2 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] rounded-lg cursor-pointer hidden sm:flex"
                      aria-label="Picture in picture"
                      title="Picture in Picture"
                    >
                      <PictureInPicture2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="p-2 bg-[#202020] hover:bg-[#2C2C2C] text-[#FFFFFF] rounded-lg cursor-pointer"
                    aria-label={fullActive ? 'Exit fullscreen' : 'Fullscreen'}
                    title={fullActive ? 'Exit Fullscreen' : 'Fullscreen'}
                  >
                    {fullActive ? (
                      <Minimize className="w-4 h-4" />
                    ) : (
                      <Maximize className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* In-Player Pop-Up Ad Break Overlay */}
      {showAds && adBreakOpen && (
        <div
          className="absolute inset-0 z-40 bg-[#080808]/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sponsored ad break"
        >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#151515] border border-[#2B2B2B] rounded-xl p-5 sm:p-6 shadow-2xl flex flex-col items-center gap-4 relative">
            {canContinueFromAd && (
              <button
                type="button"
                onClick={closeAdBreak}
                className="absolute right-3.5 top-3.5 p-1.5 bg-[#202020] hover:bg-[#2C2C2C] text-[#BDBDBD] hover:text-[#FFFFFF] rounded-lg transition-colors cursor-pointer"
                aria-label="Close advertisement and resume"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <div className="text-center pr-6 pl-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#E50914]">
                Sponsored Ad Break
              </p>
              <p className="mt-1 text-xs text-[#BDBDBD]">
                Visit our sponsor link below to continue watching
              </p>
            </div>

            <BannerAdSlot key={adInstanceKey} variant="300x250" />

            {/* Sponsor Link Task */}
            <div
              className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-lg border transition-colors ${
                sponsorTaskState === 'done'
                  ? 'bg-[#202020] border-[#E50914]/60'
                  : 'bg-[#202020] border-[#2E2E2E]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                    sponsorTaskState === 'done'
                      ? 'bg-[#E50914] border-[#E50914] text-[#FFFFFF]'
                      : 'bg-[#151515] border-[#333333] text-[#FFFFFF]'
                  }`}
                >
                  {sponsorTaskState === 'done' ? (
                    <Check className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 text-left">
                  <p className="text-sm font-semibold text-[#FFFFFF] truncate">
                    Visit Sponsor Link
                  </p>
                  <p className="text-xs text-[#BDBDBD] truncate">
                    Open sponsor link to resume movie
                  </p>
                </div>
              </div>

              {sponsorTaskState === 'done' ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#151515] border border-[#E50914] text-[#FFFFFF] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
                  <Check className="w-3.5 h-3.5 text-[#E50914]" aria-hidden="true" />
                  Done
                </span>
              ) : sponsorTaskState === 'verifying' ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#151515] border border-[#333333] text-[#BDBDBD] text-xs font-semibold rounded-lg whitespace-nowrap shrink-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  Checking...
                </span>
              ) : (
                <a
                  href={SPONSOR_LINK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleSponsorTaskClick}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#E50914] hover:bg-[#C40711] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Open Link</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            <button
              type="button"
              disabled={!canContinueFromAd}
              onClick={closeAdBreak}
              className="w-full px-5 py-3 bg-[#E50914] hover:bg-[#C40711] disabled:bg-[#202020] disabled:text-[#BDBDBD] disabled:border disabled:border-[#333333] text-[#FFFFFF] text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed tabular-nums"
            >
              {adCountdown > 0
                ? `Continue watching in ${adCountdown}s`
                : sponsorTaskState !== 'done'
                  ? 'Complete Sponsor Link Task to Continue'
                  : 'Continue Watching'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
