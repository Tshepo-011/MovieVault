import { useEffect, useRef, useState } from 'react';

export type AdBannerVariant =
  | '468x60'
  | '300x250'
  | '160x600'
  | '160x300'
  | '728x90'
  | '320x50';

interface AdSpec {
  key: string;
  width: number;
  height: number;
  src: string;
  sizeClass: string;
}

const AD_SPECS: Record<AdBannerVariant, AdSpec> = {
  '468x60': {
    key: '5aaed0154feafbce9c679d6c08577a35',
    width: 468,
    height: 60,
    src: 'https://bancadeltempoidea.org/22/5aaed0154feafbce9c679d6c08577a35',
    sizeClass: 'w-[468px] h-[60px]',
  },
  '300x250': {
    key: '3e01adf7dcf0c777d68eecccd471540f',
    width: 300,
    height: 250,
    src: 'https://bancadeltempoidea.org/22/3e01adf7dcf0c777d68eecccd471540f',
    sizeClass: 'w-[300px] h-[250px]',
  },
  '160x600': {
    key: 'b3ca69b3b418964a656f322fedf77fd9',
    width: 160,
    height: 600,
    src: 'https://bancadeltempoidea.org/22/b3ca69b3b418964a656f322fedf77fd9',
    sizeClass: 'w-[160px] h-[600px]',
  },
  '160x300': {
    key: 'e81cda8bce98890da7ac46401deaec91',
    width: 160,
    height: 300,
    src: 'https://bancadeltempoidea.org/22/e81cda8bce98890da7ac46401deaec91',
    sizeClass: 'w-[160px] h-[300px]',
  },
  '728x90': {
    key: 'c9f777d5bd7691340a10786bd0844db3',
    width: 728,
    height: 90,
    src: 'https://bancadeltempoidea.org/22/c9f777d5bd7691340a10786bd0844db3',
    sizeClass: 'w-[728px] h-[90px]',
  },
  '320x50': {
    key: 'ce68442f0acfcc53e2efb25954ab5435',
    width: 320,
    height: 50,
    src: 'https://bancadeltempoidea.org/22/ce68442f0acfcc53e2efb25954ab5435',
    sizeClass: 'w-[320px] h-[50px]',
  },
};

function buildBannerSrcDoc(spec: AdSpec): string {
  const optionsJson = JSON.stringify({
    key: spec.key,
    format: 'iframe',
    height: spec.height,
    width: spec.width,
    params: {},
  });

  return [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8" />',
    '<base target="_blank" />',
    '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#080808;display:flex;align-items:center;justify-content:center;}</style>',
    '</head>',
    '<body>',
    `<script type="text/javascript">atOptions = ${optionsJson};</script>`,
    `<script type="text/javascript" data-cfasync="false" src="${spec.src}"></script>`,
    '</body>',
    '</html>',
  ].join('');
}

export function useMediaMinWidth(minWidthPx: number): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia(`(min-width: ${minWidthPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(`(min-width: ${minWidthPx}px)`);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [minWidthPx]);

  return matches;
}

interface BannerAdSlotProps {
  variant: AdBannerVariant;
  className?: string;
}

export function BannerAdSlot({ variant, className = '' }: BannerAdSlotProps) {
  const spec = AD_SPECS[variant];
  const srcDoc = buildBannerSrcDoc(spec);

  return (
    <div
      className={`bg-[#151515] border border-[#262626] rounded-xl p-2.5 flex flex-col items-center justify-center max-w-full overflow-hidden ${className}`}
      aria-label="Advertisement"
    >
      <div className="max-w-full overflow-hidden flex items-center justify-center rounded bg-[#080808]">
        <iframe
          title={`Advertisement ${variant}`}
          srcDoc={srcDoc}
          width={spec.width}
          height={spec.height}
          scrolling="no"
          referrerPolicy="no-referrer-when-downgrade"
          className={`border-0 overflow-hidden block max-w-full ${spec.sizeClass}`}
        />
      </div>
    </div>
  );
}

interface ResponsiveLeaderboardAdProps {
  desktopVariant?: '728x90' | '468x60';
  className?: string;
}

export function ResponsiveLeaderboardAd({
  desktopVariant = '728x90',
  className = '',
}: ResponsiveLeaderboardAdProps) {
  const minWidth = desktopVariant === '728x90' ? 768 : 640;
  const isDesktop = useMediaMinWidth(minWidth);

  return (
    <div className={`flex justify-center ${className}`}>
      <BannerAdSlot variant={isDesktop ? desktopVariant : '320x50'} />
    </div>
  );
}

const NATIVE_AD_SCRIPT_SRC =
  'https://bancadeltempoidea.org/21/39b7a212197fef0f8f748f9b6713c75c';
const NATIVE_AD_CONTAINER_ID = 'container-39b7a212197fef0f8f748f9b6713c75c';

function buildNativeBannerSrcDoc(): string {
  return [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8" />',
    '<base target="_blank" />',
    '<style>html,body{margin:0;padding:0;width:100%;background:#151515;color:#ffffff;font-family:sans-serif;overflow-x:hidden;}</style>',
    '</head>',
    '<body>',
    `<div id="${NATIVE_AD_CONTAINER_ID}"></div>`,
    `<script async fetchpriority="high" data-cfasync="false" src="${NATIVE_AD_SCRIPT_SRC}"></script>`,
    '<script>(function(){var send=function(){try{var h=Math.max(120,Math.min(600,document.body.scrollHeight||180));window.parent.postMessage({type:"mv-native-ad-height",height:h},"*");}catch(e){}};if(typeof ResizeObserver!=="undefined"){new ResizeObserver(send).observe(document.body);}window.addEventListener("load",send);setTimeout(send,600);setTimeout(send,1800);})();</script>',
    '</body>',
    '</html>',
  ].join('');
}

export function NativeBannerAd({ className = '' }: { className?: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState(200);
  const srcDoc = buildNativeBannerSrcDoc();

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as { type?: string; height?: number } | null;
      if (data?.type === 'mv-native-ad-height' && typeof data.height === 'number' && Number.isFinite(data.height)) {
        const clamped = Math.max(120, Math.min(600, Math.round(data.height)));
        setFrameHeight(clamped);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return (
    <div
      className={`bg-[#151515] border border-[#262626] rounded-xl p-4 sm:p-5 flex flex-col overflow-hidden ${className}`}
      aria-label="Recommendations"
    >
      <iframe
        ref={iframeRef}
        title="Recommendations"
        srcDoc={srcDoc}
        height={frameHeight}
        scrolling="no"
        referrerPolicy="no-referrer-when-downgrade"
        className="w-full border-0 overflow-hidden block rounded bg-[#151515]"
      />
    </div>
  );
}
