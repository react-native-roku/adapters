import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import binding from "./binding.mjs";
const { effectiveSrc, resolveVideoFormat, resolveSource, sourceIdentity, resetWarnings } = binding;

let warnings;
beforeEach(() => {
  resetWarnings();
  warnings = [];
  console.warn = (...args) => warnings.push(args.join(" "));
});

// What src/Video.tsx sends for <Video source={{ uri }} /> with nothing else set.
const plain = (uri, extra = {}) => ({
  uri,
  isNetwork: true,
  isAsset: false,
  isLocalAssetFile: false,
  shouldCache: false,
  type: "",
  mainVer: 0,
  patchVer: 0,
  requestHeaders: [],
  startPosition: -1,
  ...extra,
});

test("finds the stream format from the type or the address", () => {
  assert.equal(resolveVideoFormat("https://cdn.invalid/a.m3u8"), "hls");
  assert.equal(resolveVideoFormat("https://cdn.invalid/a.mpd?token=1"), "dash");
  assert.equal(resolveVideoFormat("https://cdn.invalid/a.MP4#t=3"), "mp4");
  assert.equal(resolveVideoFormat("https://cdn.invalid/a.mkv"), "mkv");
  assert.equal(resolveVideoFormat("https://cdn.invalid/show.ism/manifest"), "ism");
  assert.equal(resolveVideoFormat("https://cdn.invalid/stream", "m3u8"), "hls");
  assert.equal(resolveVideoFormat("https://cdn.invalid/stream", "application/vnd.apple.mpegurl; charset=utf-8"), "hls");
  assert.equal(resolveVideoFormat("https://cdn.invalid/stream", "mpd"), "dash");
  assert.equal(resolveVideoFormat("https://cdn.invalid/a.mp4", "auto"), "mp4");
  // A declared type that Roku cannot play wins over the address.
  assert.equal(resolveVideoFormat("https://cdn.invalid/a.mp4", "webm"), undefined);
  assert.equal(resolveVideoFormat("https://cdn.invalid/stream"), undefined);
  assert.equal(resolveVideoFormat("https://cdn.invalid/toString", "toString"), undefined);
});

test("plays a plain address", () => {
  const resolved = resolveSource(plain("https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"));
  assert.deepEqual(resolved, {
    kind: "ready",
    uri: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    type: "",
    isNetwork: true,
    source: { uri: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", format: "hls" },
  });
});

test("turns the library's header list into a record, sorted, with lowercase names", () => {
  const resolved = resolveSource(
    plain("https://cdn.invalid/a.mp4", {
      requestHeaders: [
        { key: "X-Token", value: "abc" },
        { key: "Authorization", value: "Bearer 1" },
      ],
    }),
  );
  assert.equal(resolved.kind, "ready");
  assert.deepEqual(Object.entries(resolved.source.headers), [
    ["authorization", "Bearer 1"],
    ["x-token", "abc"],
  ]);
});

test("converts the start position from milliseconds and ignores the library's -1", () => {
  assert.equal(resolveSource(plain("https://cdn.invalid/a.mp4", { startPosition: 90_500 })).source.startPosition, 90.5);
  assert.equal(resolveSource(plain("https://cdn.invalid/a.mp4", { startPosition: 0 })).source.startPosition, 0);
  assert.equal("startPosition" in resolveSource(plain("https://cdn.invalid/a.mp4")).source, false);
  assert.equal(
    "startPosition" in resolveSource(plain("https://cdn.invalid/a.mp4", { startPosition: NaN })).source,
    false,
  );
});

test("accepts a packaged file", () => {
  const resolved = resolveSource(plain("pkg:/videos/intro.mp4", { isNetwork: false }));
  assert.equal(resolved.kind, "ready");
  assert.equal(resolved.isNetwork, false);
});

test("an empty or missing source plays nothing and is not an error", () => {
  assert.deepEqual(resolveSource(undefined), { kind: "empty" });
  assert.deepEqual(resolveSource(null), { kind: "empty" });
  assert.deepEqual(resolveSource(plain("")), { kind: "empty" });
});

test("reports content Roku cannot play as an error, not a crash", () => {
  const code = (src) => resolveSource(src).code;
  assert.equal(code(plain("file:///data/a.mp4")), "C30_VIDEO_URI");
  assert.equal(code(plain("https://cdn.invalid/stream")), "C30_VIDEO_FORMAT");
  assert.equal(code(plain("https://cdn.invalid/a.mp4", { type: "webm" })), "C30_VIDEO_FORMAT");
  assert.equal(
    code(
      plain("https://cdn.invalid/a.m3u8", {
        drm: { type: "fairplay", licenseServer: "https://l.invalid" },
      }),
    ),
    "C30_VIDEO_DRM",
  );
  assert.equal(
    code(plain("https://cdn.invalid/a.m3u8", { requestHeaders: [{ key: "Bad Name", value: "x" }] })),
    "C30_VIDEO_HEADER",
  );
  assert.equal(
    code(
      plain("https://cdn.invalid/a.m3u8", {
        requestHeaders: [{ key: "X", value: "a\r\nInjected: 1" }],
      }),
    ),
    "C30_VIDEO_HEADER",
  );
});

test("an empty drm object is not DRM", () => {
  assert.equal(resolveSource(plain("https://cdn.invalid/a.m3u8", { drm: {} })).kind, "ready");
});

test("omits absent headers and preserves numeric and boolean values as strings", () => {
  const resolve = (requestHeaders) => resolveSource(plain("https://cdn.invalid/a.mp4", { requestHeaders }));
  const absent = [{ key: "Authorization", value: undefined }, { key: "X-Other", value: null }];
  assert.deepEqual(resolve(absent), resolve([]));
  const result = resolve([
    ...absent,
    { key: "X-A", value: 42 },
    { key: "X-B", value: false },
    { key: "X-C", value: 0 },
    { key: "X-D", value: true },
    { key: "X-A", value: undefined },
  ]);
  assert.equal(result.kind, "ready");
  assert.deepEqual(result.source.headers, { "x-a": "42", "x-b": "false", "x-c": "0", "x-d": "true" });
  assert.equal(resolve([{ key: "Bad Name", value: 1 }]).code, "C30_VIDEO_HEADER");
});

test("invalid headers become playback errors before a view mounts", () => {
  for (const [key,value] of [["Bad Name","ok"],["Accept","bad\0data"],["Accept",{}]]) {
    assert.equal(resolveSource(plain("pkg:/clip.mp4",{requestHeaders:[{key,value}]})).code, "C30_VIDEO_HEADER");
  }
});

test("maps external SRT and TTML files and converts the adaptive cap to kbps",()=>{
  const source = plain("https://fixture.invalid/video.m3u8", {textTracks:[
    {title:"English",type:"application/x-subrip",language:"en",uri:"pkg:/en.srt"},
    {title:"French",type:"application/ttml+xml",language:"fr",uri:"https://fixture.invalid/fr.ttml"},
  ]});
  const mapped = resolveSource(source,2500900);
  assert.deepEqual(mapped.source.subtitleTracks, [
    {Description:"English",Language:"eng",TrackName:"pkg:/en.srt"},
    {Description:"French",Language:"fre",TrackName:"https://fixture.invalid/fr.ttml"},
  ]);
  assert.equal(mapped.source.maxBandwidth,2500);
  assert.notEqual(sourceIdentity(mapped),sourceIdentity(resolveSource(source)));
  assert.deepEqual(resolveSource(source,0),resolveSource(source));
});

test("out-of-range bitrate hints warn once and play without a cap", () => {
  const src = plain("https://fixture.invalid/video.m3u8");
  const uncapped = resolveSource(src);
  assert.equal(uncapped.kind, "ready");
  assert.equal("maxBandwidth" in uncapped.source, false);
  assert.deepEqual(resolveSource(src, 0), uncapped);
  assert.equal(resolveSource(src, 1000).source.maxBandwidth, 1);
  assert.equal(resolveSource(src, 2147483647999).source.maxBandwidth, 2147483647);
  assert.equal(warnings.length, 0);
  for (const value of [-1, 999, NaN, Infinity, -Infinity, null, 2147483648000, Number.MAX_SAFE_INTEGER, "1000"]) {
    assert.deepEqual(resolveSource(src, value), uncapped);
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /maxBitRate/);
});

test("one unusable subtitle never prevents valid tracks or the video playing", () => {
  const en = { title: "English", language: "en", type: "application/x-subrip", uri: "pkg:/en.srt" };
  const fr = { ...en, title: "French", language: "fr", uri: "https://fixture.invalid/fr.srt" };
  const play = (...textTracks) => resolveSource(plain("pkg:/clip.mp4", { textTracks }));
  const both = play(en, fr);
  assert.equal(both.source.subtitleTracks.length, 2);
  for (const bad of [
    { title: "" }, { title: "  " }, { uri: "file:/invalid" }, { uri: "local.srt" },
    { uri: "pkg:/bad name.srt" }, { uri: "https://fixture.invalid/\ntrack" },
  ]) {
    const track = { ...en, ...bad };
    assert.deepEqual(play(en, track, fr), both);
    assert.deepEqual(play(track), play());
  }
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Side-loaded subtitles/);
});

test("warns once about parts of the source Roku ignores, and still plays", () => {
  const src = plain("https://cdn.invalid/a.m3u8", {
    textTracks: [{ title: "en", language: "en", type: "text/vtt", uri: "https://cdn.invalid/en.vtt" }],
    ad: { type: "csai", adTagUrl: "https://ads.invalid/tag" },
    cropStart: 5,
  });
  assert.equal(resolveSource(src).kind, "ready");
  resolveSource(src);
  assert.equal(warnings.length, 3);
});

test("the identity ignores incidental fields and tracks the playing content", () => {
  const a = sourceIdentity(
    resolveSource(
      plain("https://cdn.invalid/a.m3u8", {
        metadata: { title: "A" },
        bufferConfig: { minBufferMs: 1 },
      }),
    ),
  );
  const b = sourceIdentity(resolveSource(plain("https://cdn.invalid/a.m3u8", { metadata: { title: "B" } })));
  const c = sourceIdentity(resolveSource(plain("https://cdn.invalid/b.m3u8")));
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(sourceIdentity({ kind: "empty" }), "");
});

test("setSourceCmd's replacement lasts only until the app's own source changes", () => {
  const declared = plain("https://cdn.invalid/a.m3u8");
  const replacement = plain("https://cdn.invalid/b.m3u8");
  const override = { declared: sourceIdentity(resolveSource(declared)), src: replacement };
  assert.equal(effectiveSrc(declared, override), replacement);
  // Re-rendering with the same declared source keeps the replacement...
  assert.equal(effectiveSrc(plain("https://cdn.invalid/a.m3u8", { metadata: {} }), override), replacement);
  // ...and the app changing its source drops it.
  const changed = plain("https://cdn.invalid/c.m3u8");
  assert.equal(effectiveSrc(changed, override), changed);
  assert.equal(effectiveSrc(declared, undefined), declared);
  // A replacement that clears the source is a replacement too.
  assert.equal(effectiveSrc(declared, { declared: override.declared, src: undefined }), undefined);
});

test("an opaque URL may have a format from the caller, but an unsupported declaration wins", () => {
  assert.equal(resolveVideoFormat("https://example.invalid/play", undefined, "mp4"), "mp4");
  assert.equal(resolveVideoFormat("https://example.invalid/play", "webm", "mp4"), undefined);
  assert.equal(resolveVideoFormat("https://example.invalid/live.m3u8", undefined, "mp4"), "hls");
});

test("simple DRM uses the native agent and keeps license fields separate from media headers", () => {
  const uri = "https://fixture.invalid/movie.mpd";
  const licenseServer = "https://fixture.invalid/license";
  for (const type of ["widevine", "playready"]) {
    const drm = {type, licenseServer, headers:[], useExternalGetLicense: false, contentId:undefined};
    const result = resolveSource(plain(uri, {drm}));
    assert.deepEqual(result.source, {uri, format:"dash", drmParams:{keySystem:type,licenseServerURL:licenseServer}});
    assert.notEqual(sourceIdentity(result),sourceIdentity(resolveSource(plain(uri))));
  }
});

test("rejects manual licensing, unknown systems and extra options before sending any request", () => {
  const uri = "https://fixture.invalid/movie.mpd";
  for (const field of [
    {type:"clearkey"}, {licenseServer:undefined}, {licenseServer:"pkg:/secret"}, {licenseServer:"https://"},
    {headers:[{key:"Authorization",value:"secret"}]}, {multiDrm:true}, {certificateUrl:"secret"},
    {contentId:"secret"}, {useExternalGetLicense:true}, {getLicense:()=>assert.fail("unexpected JS license request")},
  ]) {
    const drm = {type:"widevine",licenseServer:"https://fixture.invalid/license",...field};
    const result = resolveSource(plain(uri,{drm}));
    assert.equal(result.code, "C30_VIDEO_DRM");
    assert.doesNotMatch(JSON.stringify(result),/secret|fixture.invalid/);
  }
});

test("successive failed addresses have different identities without exposing them in errors", () => {
  const bad = (id) => plain("https://fixture.invalid/" + id + ".mpd?key=private", {
    drm: { type: "widevine", licenseServer: "https://fixture.invalid/license", headers: [{ key: "X", value: "1" }] },
  });
  const first = resolveSource(bad("a"));
  const second = resolveSource(bad("b"));
  assert.equal(first.code, "C30_VIDEO_DRM");
  assert.equal(first.message, second.message);
  assert.doesNotMatch(JSON.stringify([first, second]), /fixture.invalid|private/);
  assert.equal(sourceIdentity(first), sourceIdentity(resolveSource(bad("a"))));
  assert.notEqual(sourceIdentity(first), sourceIdentity(second));
  const override = { declared: sourceIdentity(first), src: plain("pkg:/override.mp4") };
  const next = bad("b");
  assert.equal(effectiveSrc(next, override), next);
});
