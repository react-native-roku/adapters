import {
  resolveVideoFormat,
  videoSourceError,
  type SceneVideoSource,
} from 'react-native-roku/primitives';
import {sidecars, type Sidecar} from './subtitles.ts';
import {warnOnce} from './warn.ts';

/** The part of `VideoSrc` (src/specs/VideoNativeComponent.ts) this file reads. */
export interface NativeSrc {
  readonly uri?: string;
  readonly type?: string;
  readonly requestHeaders?: ReadonlyArray<{
    readonly key: string;
    readonly value: string;
  }>;
  /** Milliseconds; the library sends -1 when none was asked for. */
  readonly startPosition?: number;
  readonly drm?: object;
  readonly textTracks?: readonly Sidecar[];
  readonly ad?: object;
  readonly cropStart?: number;
  readonly cropEnd?: number;
  readonly [other: string]: unknown;
}

export type ResolvedSource =
  | {readonly kind: 'empty'}
  | {
      readonly kind: 'error';
      /** A short stable code, reported as `errorCode` in `onVideoError`. */
      readonly code: string;
      readonly message: string;
    }
  | {
      readonly kind: 'ready';
      readonly source: SceneVideoSource;
      readonly uri: string;
      readonly type: string;
      readonly isNetwork: boolean;
    };

const fail = (code: string, message: string): ResolvedSource => ({
  kind: 'error',
  code,
  message,
});

/**
 * Decides what the native view does with the library's `src`: nothing (no
 * address), report an error (content Roku cannot play), or play.
 */
export function resolveSource(
  src: NativeSrc | null | undefined,
  maxBitRate?: number,
): ResolvedSource {
  if (src == null) {
    return {kind: 'empty'};
  }
  const uri = src.uri;
  if (uri == null || uri === '') {
    return {kind: 'empty'};
  }
  if (src.drm && Object.keys(src.drm).length > 0) {
    return fail(
      'C30_VIDEO_DRM',
      'DRM playback is not available on Roku through this library',
    );
  }
  if (typeof uri !== 'string') {
    return fail(
      'C30_VIDEO_URI',
      'Video requires an HTTP or packaged (pkg:/) address on Roku',
    );
  }
  const type = typeof src.type === 'string' ? src.type : '';
  const format = resolveVideoFormat(uri, type);
  if (!format) {
    return fail(
      'C30_VIDEO_FORMAT',
      type && type !== 'auto'
        ? `Roku cannot play the stream type "${type}"; use m3u8, mpd, mp4, mkv or ism`
        : 'The stream format is not in the address; set source.type to m3u8, mpd, mp4, mkv or ism',
    );
  }
  const entries: Array<readonly [string, string]> = [];
  for (const item of Array.isArray(src.requestHeaders)
    ? src.requestHeaders
    : []) {
    if (!item || typeof item.key !== 'string') {
      continue;
    }
    entries.push([item.key.toLowerCase(), item.value]);
  }
  entries.sort(([a], [b]) => (a === b ? 0 : a < b ? -1 : 1));
  const headers = Object.fromEntries(entries);
  const start = src.startPosition;
  const subtitleTracks = sidecars(src.textTracks);
  if (src.ad && Object.keys(src.ad).length > 0) {
    warnOnce(
      'ads',
      'ad insertion is not available; the stream plays without ads',
    );
  }
  if ((src.cropStart ?? 0) > 0 || (src.cropEnd ?? 0) > 0) {
    warnOnce(
      'crop',
      'cropStart and cropEnd are ignored; the whole stream plays',
    );
  }
  const source: SceneVideoSource = {
    uri,
    format,
    ...(entries.length ? {headers} : {}),
    ...(typeof start === 'number' && Number.isFinite(start) && start >= 0
      ? {startPosition: start / 1000}
      : {}),
    ...(subtitleTracks.length ? {subtitleTracks} : {}),
    ...(maxBitRate === undefined || maxBitRate === 0
      ? {}
      : {maxBandwidth: Math.floor(maxBitRate / 1000)}),
  };
  const problem = videoSourceError(source);
  if (problem) {
    return fail(problem.code, problem.message);
  }
  return {kind: 'ready', uri, type, isNetwork: /^https?:/i.test(uri), source};
}

/**
 * Two sources with the same identity play the same content, so changing only
 * incidental fields (metadata, buffer settings) keeps the running stream.
 */
export function sourceIdentity(resolved: ResolvedSource): string {
  return resolved.kind === 'ready'
    ? JSON.stringify(resolved.source)
    : resolved.kind === 'error'
    ? `error:${resolved.code}:${resolved.message}`
    : '';
}

/**
 * `setSourceCmd` replaces the source until the app's own `src` prop changes.
 * `declared` is the identity of the `src` prop when the override was made.
 */
export interface SourceOverride {
  readonly declared: string;
  readonly src: NativeSrc | null | undefined;
}
export function effectiveSrc(
  declaredSrc: NativeSrc | null | undefined,
  override: SourceOverride | undefined,
): NativeSrc | null | undefined {
  return override &&
    override.declared === sourceIdentity(resolveSource(declaredSrc))
    ? override.src
    : declaredSrc;
}
