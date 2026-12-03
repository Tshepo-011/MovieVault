export function parseEmbedInput(rawInput: string): {
  isIframeTag: boolean;
  src: string | null;
  aspectRatio: number;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { isIframeTag: false, src: null, aspectRatio: 16 / 9 };
  }

  const isIframeTag = /<iframe\b/i.test(trimmed);
  let extractedSrc = trimmed;
  let aspectRatio = 16 / 9;

  if (isIframeTag) {
    const srcMatch = trimmed.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const rawAttr = srcMatch?.[1] ?? srcMatch?.[2] ?? '';
    if (!rawAttr) {
      return { isIframeTag: true, src: null, aspectRatio };
    }
    extractedSrc = rawAttr
      .replace(/&amp;/gi, '&')
      .replace(/&#38;/g, '&')
      .trim();

    const widthMatch = trimmed.match(/\bwidth\s*=\s*["']?(\d{2,4})["']?/i);
    const heightMatch = trimmed.match(/\bheight\s*=\s*["']?(\d{2,4})["']?/i);
    if (widthMatch && heightMatch) {
      const w = Number(widthMatch[1]);
      const h = Number(heightMatch[1]);
      if (w > 0 && h > 0) {
        aspectRatio = Math.min(3, Math.max(0.5, w / h));
      }
    }
  }

  return { isIframeTag, src: extractedSrc, aspectRatio };
}

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('svg:')) {
    return true;
  }
  const { isIframeTag, src } = parseEmbedInput(trimmed);
  const candidate = isIframeTag ? src : trimmed;
  if (!candidate) return false;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageUrlOrDataUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 250000;
  }
  return isSafeMediaUrl(trimmed);
}

export function compressThumbnailFile(file: File, maxBytes = 180000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file (PNG, JPG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected thumbnail file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxWidth = 1080;
        const maxHeight = 1080;
        let width = img.naturalWidth || 720;
        let height = img.naturalHeight || 1080;
        const scale = Math.min(1, maxWidth / width, maxHeight / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to process image in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.86;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > maxBytes && quality > 0.35) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > maxBytes) {
          reject(
            new Error(
              'Thumbnail image is too large even after compression. Try a smaller image or paste an HTTPS image URL.'
            )
          );
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function normalizeEmbedUrl(rawInput: string): string | null {
  const { src } = parseEmbedInput(rawInput);
  if (!src) return null;

  try {
    const parsed = new URL(src);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase();

    // Normalize YouTube links (preserving youtube-nocookie.com & safe params)
    if (host === 'youtu.be') {
      const videoId = parsed.pathname.replace(/^\//, '').split('/')[0];
      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`;
      }
    }

    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const targetOrigin = host.endsWith('youtube-nocookie.com')
        ? 'https://www.youtube-nocookie.com'
        : 'https://www.youtube.com';

      if (parsed.pathname.startsWith('/embed/')) {
        const nextUrl = new URL(`${targetOrigin}${parsed.pathname}`);
        parsed.searchParams.forEach((value, key) => {
          nextUrl.searchParams.set(key, value);
        });
        if (!nextUrl.searchParams.has('rel')) {
          nextUrl.searchParams.set('rel', '0');
        }
        if (!nextUrl.searchParams.has('fs')) {
          nextUrl.searchParams.set('fs', '1');
        }
        if (!nextUrl.searchParams.has('playsinline')) {
          nextUrl.searchParams.set('playsinline', '1');
        }
        return nextUrl.toString();
      }
      if (parsed.pathname.startsWith('/shorts/')) {
        const videoId = parsed.pathname.split('/')[2];
        if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
          return `${targetOrigin}/embed/${videoId}?rel=0&modestbranding=1&fs=1&playsinline=1`;
        }
      }
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return `${targetOrigin}/embed/${v}?rel=0&modestbranding=1&fs=1&playsinline=1`;
      }
    }

    // Normalize Vimeo links
    if (host === 'vimeo.com' || host === 'www.vimeo.com') {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      if (id && /^\d+$/.test(id)) {
        return `https://player.vimeo.com/video/${id}`;
      }
    }

    if (host === 'player.vimeo.com' && parsed.pathname.startsWith('/video/')) {
      return `https://player.vimeo.com${parsed.pathname}${parsed.search}`;
    }

    // Allow other HTTPS embed links directly
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface PlayerEmbedConfig {
  url: string | null;
  provider: 'youtube' | 'vimeo' | 'other';
  videoId: string | null;
}

export function buildPlayerEmbedConfig(
  rawInput: string,
  options?: {
    startSeconds?: number;
    quality?: string;
    origin?: string;
  }
): PlayerEmbedConfig {
  const normalized = normalizeEmbedUrl(rawInput);
  if (!normalized) {
    return { url: null, provider: 'other', videoId: null };
  }

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();

    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const match = parsed.pathname.match(/\/embed\/([a-zA-Z0-9_-]{6,20})/);
      const videoId = match?.[1] ?? null;

      parsed.searchParams.set('enablejsapi', '1');
      parsed.searchParams.set('playsinline', '1');
      if (!parsed.searchParams.has('fs')) {
        parsed.searchParams.set('fs', '1');
      }
      if (options?.origin) {
        parsed.searchParams.set('origin', options.origin);
      }
      if (options?.startSeconds && options.startSeconds > 5) {
        parsed.searchParams.set('start', String(Math.floor(options.startSeconds)));
      }
      if (options?.quality && options.quality !== 'default') {
        parsed.searchParams.set('vq', options.quality);
      }

      return {
        url: parsed.toString(),
        provider: 'youtube',
        videoId,
      };
    }

    if (host === 'player.vimeo.com') {
      const match = parsed.pathname.match(/\/video\/(\d+)/);
      const videoId = match?.[1] ?? null;
      parsed.searchParams.set('api', '1');
      parsed.searchParams.set('player_id', 'movievault_vimeo');

      let finalUrl = parsed.toString();
      if (options?.startSeconds && options.startSeconds > 5) {
        finalUrl += `#t=${Math.floor(options.startSeconds)}s`;
      }
      return {
        url: finalUrl,
        provider: 'vimeo',
        videoId,
      };
    }

    return { url: parsed.toString(), provider: 'other', videoId: null };
  } catch {
    return { url: normalized, provider: 'other', videoId: null };
  }
}

export function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function slugifyMovieId(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || 'film'}-${suffix}`;
}
