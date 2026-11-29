import { isSecureVideoUrl } from "@/lib/academy-curriculum";

function getEmbedUrl(url: URL, autoplay: boolean): string | null {
  const host = url.hostname;
  const [route, id] = url.pathname.split("/").filter(Boolean);
  const isYouTube = ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host);
  let youtubeId: string | null | undefined;

  if (host === "youtu.be") {
    youtubeId = route;
  } else if (isYouTube && route === "watch") {
    youtubeId = url.searchParams.get("v");
  } else if (
    (isYouTube && ["embed", "shorts", "live"].includes(route)) ||
    (["youtube-nocookie.com", "www.youtube-nocookie.com"].includes(host) && route === "embed")
  ) {
    youtubeId = id;
  }

  if (youtubeId && /^[\w-]{11}$/.test(youtubeId)) {
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${youtubeId}`);
    embed.searchParams.set("playsinline", "1");
    const start = url.searchParams.get("start") ?? url.searchParams.get("t");
    const time = start?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    if (time) {
      const seconds =
        Number(time[1] ?? 0) * 3600 + Number(time[2] ?? 0) * 60 + Number(time[3] ?? 0);
      if (Number.isSafeInteger(seconds) && seconds > 0) {
        embed.searchParams.set("start", String(seconds));
      }
    }
    if (autoplay) {
      embed.searchParams.set("autoplay", "1");
      embed.searchParams.set("mute", "1");
    }
    return embed.href;
  }

  const isVimeo = ["vimeo.com", "www.vimeo.com"].includes(host);
  const vimeoId = isVimeo ? route : host === "player.vimeo.com" && route === "video" ? id : null;
  if (vimeoId && /^\d+$/.test(vimeoId)) {
    const embed = new URL(`https://player.vimeo.com/video/${vimeoId}`);
    const hash = url.searchParams.get("h") ?? (isVimeo ? id : null);
    if (hash && /^[\da-f]+$/i.test(hash)) embed.searchParams.set("h", hash);
    if (autoplay) {
      embed.searchParams.set("autoplay", "1");
      embed.searchParams.set("muted", "1");
    }
    return embed.href;
  }

  return null;
}

export function LessonVideo({
  title,
  videoUrl,
  autoplay = false,
}: {
  title: string;
  videoUrl: string;
  autoplay?: boolean;
}) {
  if (!isSecureVideoUrl(videoUrl)) return null;

  const url = new URL(videoUrl);
  const embedUrl = getEmbedUrl(url, autoplay);
  const isVideoFile = /\.(mp4|webm|ogv|ogg|mov|m4v)$/i.test(url.pathname);

  return (
    <div className="mt-3 max-w-4xl space-y-2">
      {embedUrl && (
        <iframe
          className="aspect-video w-full rounded-md bg-black"
          src={embedUrl}
          title={title}
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      )}
      {isVideoFile && !embedUrl && (
        <video
          className="aspect-video w-full rounded-md bg-black"
          src={url.href}
          aria-label={title}
          controls
          playsInline
          autoPlay={autoplay}
          muted={autoplay}
          preload="metadata"
        />
      )}
      <a
        href={url.href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block text-sm text-primary underline"
      >
        Open video in a new tab
      </a>
    </div>
  );
}
