/**
 * Builders for the payloads of the library's native events, and the track
 * choosing rules. Pure logic, no React. Shapes follow
 * src/specs/VideoNativeComponent.ts, because src/Video.tsx reads
 * `event.nativeEvent`.
 */

import type {
  NativeVideoErrorDetails,
  SceneVideoTrack,
} from 'react-native-roku/primitives';
import {languageCode} from './subtitles.ts';

export interface AudioTrack {
  readonly index: number;
  readonly title?: string;
  readonly language?: string;
  readonly type?: string;
  readonly selected: boolean;
}
export interface TextTrack {
  readonly index: number;
  readonly title?: string;
  readonly language?: string;
  readonly selected: boolean;
}

/** `{type, value}` as `src/Video.tsx` sends it; the value is always a string there. */
export interface SelectedTrack {
  readonly type?: string;
  readonly value?: string | number;
}

export const loadStartEvent = (
  uri: string,
  type: string,
  isNetwork: boolean,
) => ({
  isNetwork,
  type,
  uri,
});

export const progressEvent = (
  currentTime: number,
  duration: number | undefined,
  ranges: ReadonlyArray<readonly [number, number]> | undefined,
) => ({
  currentTime,
  // With download ranges, the end of the range holding the playhead; without, the playhead.
  playableDuration:
    ranges?.find(
      ([start, end]) => start <= currentTime && currentTime <= end,
    )?.[1] ?? (ranges ? 0 : currentTime),
  seekableDuration: duration ?? 0,
});

export const seekEvent = (currentTime: number, seekTime: number) => ({
  currentTime,
  seekTime,
});
export const bufferEvent = (isBuffering: boolean) => ({isBuffering});
export const playbackStateEvent = (isPlaying: boolean, isSeeking: boolean) => ({
  isPlaying,
  isSeeking,
});
export const playbackRateEvent = (isPlaying: boolean) => ({
  playbackRate: isPlaying ? 1 : 0,
});

export function loadEvent(input: {
  readonly currentTime: number;
  readonly duration: number;
  readonly audioTracks: readonly AudioTrack[];
  readonly textTracks: readonly TextTrack[];
}) {
  return {
    currentTime: input.currentTime,
    duration: input.duration,
    // Roku does not report the decoded size.
    naturalSize: {width: 0, height: 0, orientation: 'landscape' as const},
    audioTracks: input.audioTracks,
    textTracks: input.textTracks,
    videoTracks: [] as never[],
  };
}

/** The error event for a failure Roku's decoder reported. */
export function errorEvent(details: NativeVideoErrorDetails | undefined) {
  const code = details?.nativeCode;
  const parts = [
    code === undefined ? undefined : `code ${code}`,
    details?.category,
    details?.internalCode === undefined
      ? undefined
      : `internal ${details.internalCode}`,
  ].filter(Boolean);
  return {
    error: {
      errorString: `Roku video playback failed${
        parts.length ? ` (${parts.join(', ')})` : ''
      }`,
      ...(code === undefined ? {} : {errorCode: String(code), code}),
      ...(details?.category ? {domain: details.category} : {}),
    },
  };
}

/** The error event for a problem found before the decoder was involved (bad address, DRM, ...). */
export function hostErrorEvent(message: string, code?: string) {
  return {
    error: {
      errorString: message,
      ...(code ? {errorCode: code} : {}),
      domain: 'react-native-roku',
    },
  };
}

/** Roku's error for content that ended before it played anything. */
export const endedBeforePlayingEvent = (format: string) => ({
  error: {
    errorCode: 'ROKU_VIDEO',
    errorString: `Roku ${format.toUpperCase()} ended before playback started`,
  },
});

// --- Audio tracks -----------------------------------------------------------

export const describeAudioTracks = (
  tracks: readonly SceneVideoTrack[],
  current: unknown,
): AudioTrack[] =>
  tracks.map((track, index) => ({
    index,
    ...(track.title ? {title: track.title} : {}),
    ...(track.language ? {language: track.language} : {}),
    ...(track.format ? {type: track.format} : {}),
    selected: current !== undefined && track.id === current,
  }));

/** Roku reports three-letter languages, including bibliographic variants (`eng`, `fre`). */
export function audioLanguageMatches(
  native: string | undefined,
  requested: string,
): boolean {
  if (!native || !requested) {
    return false;
  }
  if (native.toLowerCase() === requested) {
    return true;
  }
  try {
    return (
      new Intl.Locale(native).language === new Intl.Locale(requested).language
    );
  } catch {
    const first = native.toLowerCase().split('-')[0] ?? '';
    const second = requested.split('-')[0] ?? '';
    return (
      first === second || (second.length === 2 && first.startsWith(second))
    );
  }
}

/** The Roku track id for the library's `selectedAudioTrack`, or `undefined` for "leave it". */
export function chooseAudioTrack(
  tracks: readonly SceneVideoTrack[],
  selected: SelectedTrack | undefined,
): string | undefined {
  if (!selected || selected.type === 'system' || selected.type === 'disabled') {
    return undefined;
  }
  const value = String(selected.value ?? '').toLowerCase();
  const track =
    selected.type === 'index'
      ? tracks[Number(selected.value)]
      : selected.type === 'title'
      ? tracks.find((item) => item.title?.toLowerCase() === value)
      : selected.type === 'language'
      ? tracks.find((item) => audioLanguageMatches(item.language, value))
      : undefined;
  return track?.id;
}

// --- Text tracks ------------------------------------------------------------

function languageRank(offered: string | undefined, requested: string): number {
  if (!offered || !requested) {
    return 0;
  }
  if (offered.toLowerCase() === requested) {
    return 3;
  }
  try {
    const have = new Intl.Locale(offered);
    const want = new Intl.Locale(requested);
    if (have.language !== want.language) {
      return 0;
    }
    // A requested script or region narrows the match; a plain language accepts any.
    if (
      (want.script || want.region) &&
      have.maximize().script !== want.maximize().script
    ) {
      return 0;
    }
    return have.region && have.region === want.region ? 2 : 1;
  } catch {
    const [language, ...parts] = offered.toLowerCase().split('-');
    const [desiredLanguage, ...desiredParts] = requested.split('-');
    const script = parts.find((part) => /^[a-z]{4}$/.test(part));
    const desiredScript = desiredParts.find((part) => /^[a-z]{4}$/.test(part));
    const have = languageCode(language ?? '') ?? language;
    const want = languageCode(desiredLanguage ?? '') ?? desiredLanguage;
    return have === want &&
      (!desiredScript || script === desiredScript)
      ? 1
      : 0;
  }
}

/** The Roku track id for the library's `selectedTextTrack`, or `undefined` for none. */
export function chooseTextTrack(
  tracks: readonly SceneVideoTrack[],
  selection: SelectedTrack | undefined,
): string | undefined {
  if (!selection) {
    return undefined;
  }
  const type = selection.type;
  if (type === 'index') {
    const index = Number(selection.value);
    return Number.isInteger(index) ? tracks[index]?.id : undefined;
  }
  if (type !== 'language' && type !== 'title') {
    return undefined;
  }
  const value = String(selection.value ?? '').toLowerCase();
  if (type === 'title') {
    return tracks.find((track) => track.title?.toLowerCase() === value)?.id;
  }
  let best: string | undefined;
  let rank = 0;
  for (const track of tracks) {
    const candidate = languageRank(track.language, value);
    if (candidate > rank) {
      rank = candidate;
      best = track.id;
    }
  }
  return best;
}

export const describeTextTracks = (
  tracks: readonly SceneVideoTrack[],
  active: string | undefined,
): TextTrack[] =>
  tracks.map(({id, title, language}, index) => ({
    index,
    ...(title ? {title} : {}),
    ...(language ? {language} : {}),
    selected: id === active,
  }));
