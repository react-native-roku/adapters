import {
  createVideoFailureReporter,
  videoTracks,
  videoReady,
  videoEndedBeforePlayback,
  type SceneVideoTrack,
  type DownloadedVideoRanges,
  type VideoObservation,
} from 'react-native-roku/primitives';
import {
  bufferEvent,
  describeAudioTracks,
  describeTextTracks,
  endedBeforePlayingEvent,
  errorEvent,
  hostErrorEvent,
  loadEvent,
  loadStartEvent,
  playbackRateEvent,
  playbackStateEvent,
  progressEvent,
  seekEvent,
} from './events.ts';
import type {ResolvedSource} from './source.ts';
import {warnOnce} from './warn.ts';

/** The event props the native view accepts, as they are named in the spec. */
export type EventName =
  | 'onVideoLoadStart'
  | 'onVideoLoad'
  | 'onVideoProgress'
  | 'onVideoSeek'
  | 'onVideoEnd'
  | 'onVideoBuffer'
  | 'onVideoError'
  | 'onVideoPlaybackStateChanged'
  | 'onPlaybackRateChange'
  | 'onReadyForDisplay'
  | 'onAudioTracks'
  | 'onTextTracks'
  | 'onVolumeChange';
export type Handlers = Partial<
  Record<EventName, (_event: {nativeEvent: unknown}) => unknown>
>;

export interface PlaybackOptions {
  readonly resolved: ResolvedSource;
  /** The latest handlers; read on every event, so a re-render's new callbacks are used. */
  readonly handlers: () => Handlers;
  readonly downloadedRanges?: () => DownloadedVideoRanges | undefined;
  /** False when the app turned captions off, so no text track counts as selected. */
  readonly captionsOn?: () => boolean;
  /** Called when a track list or the current track changes, so the view can re-render. */
  readonly changed?: () => void;
  /** Defers the error report one turn so Roku's code and details fields arrive first. */
  readonly defer?: (run: () => void) => void;
}

export function createPlayback(options: PlaybackOptions) {
  const {resolved} = options;
  const state = {
    loaded: false,
    ended: false,
    failed: false,
    buffering: false,
    playing: false,
    durationSeen: false,
    seek: undefined as {time: number} | undefined,
    reportedSeeking: false,
    retired: false,
  };
  let audio: readonly SceneVideoTrack[] = [];
  let currentAudio: unknown;
  let subtitles: readonly SceneVideoTrack[] | undefined;
  let currentSubtitle: string | undefined;
  let lastTextTracks: string | undefined;
  let failures = createFailureReporter();
  function createFailureReporter() {
    return createVideoFailureReporter(
      (details) => send('onVideoError', errorEvent(details)),
      options.defer,
    );
  }

  const observerFailed = () =>
    warnOnce(
      'observer',
      'an event handler failed; later events are still delivered',
    );
  /** Calls the app's handler. A handler that throws or rejects never stops later events. */
  function send(name: EventName, payload: unknown): void {
    if (state.retired) {
      return;
    }
    const handler = options.handlers()[name];
    if (!handler) {
      return;
    }
    try {
      Promise.resolve(handler({nativeEvent: payload})).catch(observerFailed);
    } catch {
      observerFailed();
    }
  }

  function publishPlayback(playing: boolean): void {
    const seeking = state.seek !== undefined;
    if (playing === state.playing && seeking === state.reportedSeeking) {
      return;
    }
    const rateChanged = playing !== state.playing;
    state.playing = playing;
    state.reportedSeeking = seeking;
    send('onVideoPlaybackStateChanged', playbackStateEvent(playing, seeking));
    if (rateChanged) {
      send('onPlaybackRateChange', playbackRateEvent(playing));
    }
  }

  /** The text track that shows, or none when the app turned captions off. */
  const shownSubtitle = () =>
    options.captionsOn?.() ?? true ? currentSubtitle : undefined;

  function load(event: VideoObservation): void {
    const snapshot = event.snapshot;
    if (state.retired || state.loaded || !videoReady(event)) {
      return;
    }
    if (
      !state.durationSeen &&
      event.kind !== 'progress' &&
      event.kind !== 'frame'
    ) {
      return;
    }
    state.loaded = true;
    send(
      'onVideoLoad',
      loadEvent({
        currentTime: snapshot.position ?? 0,
        duration: snapshot.duration ?? 0,
        audioTracks: describeAudioTracks(audio, currentAudio),
        textTracks: describeTextTracks(subtitles ?? [], shownSubtitle()),
      }),
    );
  }

  return {
    /** Reports the start of loading, or the reason nothing can load. Call once when the source mounts. */
    start(): void {
      if (state.retired) {
        failures = createFailureReporter();
      }
      state.retired = false;
      if (resolved.kind === 'ready') {
        send(
          'onVideoLoadStart',
          loadStartEvent(resolved.uri, resolved.type, resolved.isNetwork),
        );
      } else if (resolved.kind === 'error') {
        warnOnce(`source:${resolved.code}`, resolved.message);
        send('onVideoError', hostErrorEvent(resolved.message, resolved.code));
      }
    },
    /** Stops all reporting for this source. */
    retire(): void {
      state.retired = true;
      failures.retire();
      state.seek = undefined;
    },
    get retired(): boolean {
      return state.retired;
    },
    get playing(): boolean {
      return state.playing;
    },

    /**
     * Records a seek request, runs `perform` (which asks the Video node), and
     * reports `isSeeking` until the node confirms the position. A failure of
     * `perform` forgets the request.
     */
    seek(time: number, perform: (time: number) => void): void {
      if (state.retired || state.failed || !Number.isFinite(time) || time < 0) {
        return;
      }
      const request = {time};
      const previous = state.seek;
      state.seek = request;
      try {
        perform(time);
      } catch (error) {
        if (state.seek === request) {
          state.seek = previous;
        }
        throw error;
      }
      publishPlayback(state.playing);
    },

    observe(event: VideoObservation): void {
      const snapshot = event.snapshot;
      const pendingSeek = state.seek;
      if (state.retired) {
        return;
      }
      if (event.kind === 'error-details') {
        failures.observe(event);
        return;
      }
      if (state.failed) {
        return;
      }
      switch (event.kind) {
        case 'state': {
          const buffering = snapshot.state === 'buffering';
          if (buffering !== state.buffering) {
            state.buffering = buffering;
            send('onVideoBuffer', bufferEvent(buffering));
          }
          const playing = snapshot.state === 'playing';
          if (snapshot.state === 'stopped' || snapshot.state === 'finished') {
            state.seek = undefined;
          }
          publishPlayback(playing);
          if (playing) {
            state.ended = false;
          }
          if (snapshot.state === 'finished' && !state.ended) {
            state.ended = true;
            if (
              resolved.kind === 'ready' &&
              videoEndedBeforePlayback(snapshot)
            ) {
              state.failed = true;
              send(
                'onVideoError',
                endedBeforePlayingEvent(resolved.source.format),
              );
            } else {
              send('onVideoEnd', {});
            }
          }
          load(event);
          break;
        }
        case 'duration':
          state.durationSeen = true;
          load(event);
          break;
        case 'progress':
          load(event);
          if (snapshot.position !== undefined && !state.retired) {
            send(
              'onVideoProgress',
              progressEvent(
                snapshot.position,
                snapshot.duration,
                options.downloadedRanges?.(),
              ),
            );
          }
          break;
        case 'frame':
          load(event);
          send('onReadyForDisplay', {});
          break;
        case 'seek':
          // A confirmation for a seek that has been replaced is not reported.
          if (
            state.seek !== pendingSeek ||
            (pendingSeek && pendingSeek.time !== event.seekTime)
          ) {
            break;
          }
          state.seek = undefined;
          send(
            'onVideoSeek',
            seekEvent(
              snapshot.position ?? event.seekTime ?? 0,
              event.seekTime ?? 0,
            ),
          );
          publishPlayback(state.playing);
          break;
        case 'error':
          state.failed = true;
          state.seek = undefined;
          publishPlayback(false);
          failures.observe(event);
          break;
      }
    },

    /** A failure the Video element raised (a command it could not apply). */
    hostError(error: Error): void {
      const code = (error as {code?: unknown}).code;
      send(
        'onVideoError',
        hostErrorEvent(
          error.message,
          typeof code === 'string' ? code : undefined,
        ),
      );
    },

    audioTracks(value: unknown): void {
      if (state.retired) {
        return;
      }
      audio = videoTracks('audio', value);
      send('onAudioTracks', {
        audioTracks: describeAudioTracks(audio, currentAudio),
      });
      options.changed?.();
    },
    currentAudioTrack(value: unknown): void {
      if (state.retired || currentAudio === value) {
        return;
      }
      currentAudio = value;
      if (audio.length) {
        send('onAudioTracks', {audioTracks: describeAudioTracks(audio, value)});
      }
      options.changed?.();
    },
    subtitleTracks(value: unknown): void {
      if (state.retired) {
        return;
      }
      subtitles = videoTracks('subtitle', value);
      options.changed?.();
    },
    currentSubtitleTrack(value: unknown): void {
      if (state.retired) {
        return;
      }
      currentSubtitle = typeof value === 'string' ? value : undefined;
      options.changed?.();
    },
    get audio() {
      return audio;
    },
    get subtitles(): readonly SceneVideoTrack[] {
      return subtitles ?? [];
    },
    get currentSubtitle(): string | undefined {
      return currentSubtitle;
    },

    /** Reports the text tracks and which one shows, only when either changed. */
    textTracks(): void {
      if (state.retired || !subtitles) {
        return;
      }
      const tracks = describeTextTracks(subtitles, shownSubtitle());
      const key = JSON.stringify(tracks);
      if (key === lastTextTracks) {
        return;
      }
      lastTextTracks = key;
      send('onTextTracks', {textTracks: tracks});
    },
    volume(volume: number): void {
      if (!state.retired) {
        send('onVolumeChange', {volume});
      }
    },
  };
}

export type Playback = ReturnType<typeof createPlayback>;
