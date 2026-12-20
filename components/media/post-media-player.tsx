'use client'

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, FileText, Image as ImageIcon, Loader2, Video } from 'lucide-react'
import { resolvePlayback, getUnplayableLabel } from '@/lib/media'
import type { MediaSource, ResolvedPlayback } from '@/lib/types/media'
import { cn } from '@/lib/utils'

function MediaPlaceholder({
  label,
  detail,
  icon: Icon = Video,
}: {
  label: string
  detail?: string | null
  icon?: typeof Video
}) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
      <div className="rounded-full bg-background/80 p-4 shadow-sm">
        <Icon className="h-8 w-8 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      {detail ? (
        <p className="max-w-sm text-xs text-destructive dark:text-red-300">{detail}</p>
      ) : null}
    </div>
  )
}

function VideoSurface({
  playback,
  autoPlay,
  className,
  containerAspectRatio,
}: {
  playback: ResolvedPlayback
  autoPlay?: boolean
  className?: string
  containerAspectRatio: number | null
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [videoAspectRatio, setVideoAspectRatio] = useState<number | null>(null)

  const { url, rawUrl, streamType } = playback

  // Mirrors the mobile app's feed logic (FullscreenFeedPostItem): the browser's
  // own videoWidth/videoHeight already account for any rotation flag, so a
  // genuinely portrait clip reports <=1 reliably -- but a pre-fix
  // talynk-video-processor output has the pillarboxing baked into the actual
  // pixels as a landscape canvas, which also reports >1 and is
  // indistinguishable from real landscape content. Only trust a <=1 (portrait
  // /square) ratio; for a reported landscape ratio, default to covering the
  // frame instead of showing the whole (possibly bar-padded) frame shrunk down.
  const trustedAspectRatio = videoAspectRatio != null && videoAspectRatio > 1 ? null : videoAspectRatio
  const aspectRatioMismatch =
    trustedAspectRatio != null && containerAspectRatio
      ? Math.abs(trustedAspectRatio - containerAspectRatio) / containerAspectRatio
      : 0
  const objectFitClass = trustedAspectRatio != null && aspectRatioMismatch > 0.18 ? 'object-contain' : 'object-cover'

  useEffect(() => {
    const video = videoRef.current
    if (!video || !url) return

    setLoading(true)
    setFailed(false)

    let destroyed = false
    let cleanup: (() => void) | undefined

    const playNatively = (src: string) => {
      video.src = src
    }

    // Safari plays .m3u8 natively; every other browser needs hls.js, which
    // fetches the playlist over XHR and is therefore CORS-checked.
    const needsHlsJs =
      streamType === 'hls' && !video.canPlayType('application/vnd.apple.mpegurl')

    if (!needsHlsJs) {
      playNatively(url)
      return
    }

    void import('hls.js')
      .then(({ default: Hls }) => {
        if (destroyed) return

        if (!Hls.isSupported()) {
          playNatively(rawUrl ?? url)
          return
        }

        const hls = new Hls({ enableWorker: true })
        hls.loadSource(url)
        hls.attachMedia(video)
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          hls.destroy()
          if (rawUrl) {
            // Playlist unreachable (commonly the media bucket CORS rule) —
            // degrade to the original MP4, which needs no CORS.
            playNatively(rawUrl)
          } else {
            setFailed(true)
            setLoading(false)
          }
        })

        cleanup = () => hls.destroy()
      })
      .catch(() => {
        if (!destroyed) playNatively(rawUrl ?? url)
      })

    return () => {
      destroyed = true
      cleanup?.()
    }
  }, [url, rawUrl, streamType])

  if (failed) {
    return (
      <MediaPlaceholder
        label="Playback failed"
        detail="The video stream could not be loaded."
        icon={AlertTriangle}
      />
    )
  }

  return (
    <>
      {loading ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : null}
      <video
        ref={videoRef}
        controls
        playsInline
        preload="metadata"
        autoPlay={autoPlay}
        // Omit poster entirely when null: an empty string makes Chrome fire a
        // bogus request. Never set crossOrigin — it would make the request
        // CORS-checked and break on the CDN.
        {...(playback.posterUrl ? { poster: playback.posterUrl } : {})}
        className={cn('h-full w-full bg-black', objectFitClass, className)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget
          if (v.videoWidth > 0 && v.videoHeight > 0) {
            setVideoAspectRatio(v.videoWidth / v.videoHeight)
          }
        }}
        onLoadedData={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onError={() => {
          setLoading(false)
          setFailed(true)
        }}
      />
    </>
  )
}

/**
 * Single playback surface for post media across both portals. Handles HLS,
 * raw MP4 fallback, images, and the pipeline states where nothing can play.
 */
export function PostMediaPlayer({
  source,
  autoPlay,
  className,
  title,
  fill,
}: {
  source: MediaSource | null | undefined
  autoPlay?: boolean
  className?: string
  title?: string | null
  /** Fill the parent box edge-to-edge instead of the default fixed aspect-video card. */
  fill?: boolean
}) {
  const playback = resolvePlayback(source)
  const [imageFailed, setImageFailed] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerAspectRatio, setContainerAspectRatio] = useState<number | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setContainerAspectRatio(el.clientWidth / el.clientHeight)
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  let body: React.ReactNode

  if (playback.kind === 'text') {
    body = <MediaPlaceholder label="Text post — no media" icon={FileText} />
  } else if (!playback.url) {
    body = <MediaPlaceholder label="No media available" icon={ImageIcon} />
  } else if (playback.kind === 'image') {
    body = imageFailed ? (
      <MediaPlaceholder label="Image unavailable" icon={ImageIcon} />
    ) : (
      <img
        src={playback.url}
        alt={title || 'Post media'}
        loading="lazy"
        className="h-full w-full bg-black object-contain"
        onError={() => setImageFailed(true)}
      />
    )
  } else if (!playback.playable) {
    body = (
      <MediaPlaceholder
        label={getUnplayableLabel(playback)}
        detail={playback.processingError}
      />
    )
  } else {
    body = (
      <VideoSurface
        playback={playback}
        autoPlay={autoPlay}
        containerAspectRatio={containerAspectRatio}
      />
    )
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative w-full overflow-hidden bg-muted/40 dark:bg-muted/20',
        fill ? 'h-full' : 'aspect-video rounded-lg',
        className
      )}
    >
      {body}
    </div>
  )
}
