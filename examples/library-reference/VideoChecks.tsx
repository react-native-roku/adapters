import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Video from "react-native-video";

const clip = { uri: "pkg:/clip.mp4", type: "video/mp4" };
const size = { width: 480, height: 270 };
const label = { color: "#101925", fontSize: 26, lineHeight: 36 };
const button = { backgroundColor: "#79e9c4", padding: 12, width: 300 };

export function OverlaySelect({ finish }) {
  const time = useRef(0);
  const selected = useRef(null);
  const [advancing, setAdvancing] = useState(false);
  const [focused, setFocused] = useState(false);
  function progress({ currentTime }) {
    time.current = currentTime;
    if (selected.current !== null && currentTime > selected.current) {
      console.log("CLIP advanced " + selected.current + " " + currentTime);
      finish(true);
    } else if (currentTime > 0) setAdvancing(true);
  }
  function select() {
    if (focused && time.current > 0) {
      selected.current = time.current;
      console.log("CLIP select " + time.current);
    }
  }
  return <View style={size}>
    <Video source={clip} style={size} controls={false} focusable={false} muted
      onProgress={progress} onEnd={() => finish(false)} onError={() => finish(false)} />
    {advancing && <Pressable nativeID="clip-overlay" focusable hasTVPreferredFocus
      onFocus={() => { setFocused(true); console.log("CLIP focused"); }}
      onBlur={() => setFocused(false)} onPress={select}
      style={{ ...button, position: "absolute", left: 60, top: 100, backgroundColor: focused ? "#79e9c4" : "#546279" }}>
      <Text style={label}>{focused ? "Select over video" : "Waiting for focus"}</Text>
    </Pressable>}
  </View>;
}

// Each close removes a playing view. The same opener must regain focus
// before the next Select. An end event cannot stand in for a close.
export function ReopenClip({ finish }) {
  const [open, setOpen] = useState(false);
  const cycles = useRef(0);
  const first = useRef(null);
  const playing = useRef(false);
  function launch() {
    if (cycles.current === 3) return;
    first.current = null;
    playing.current = false;
    setOpen(true);
  }
  function progress({ currentTime }) {
    if (!playing.current || !(currentTime > 0)) return;
    if (first.current === null) {
      first.current = currentTime;
      console.log("CLIP first " + (cycles.current + 1) + " " + currentTime);
      if (currentTime > 1.5) finish(false);
    } else if (currentTime >= first.current + 1) {
      playing.current = false;
      cycles.current += 1;
      console.log("CLIP close " + cycles.current + " " + currentTime);
      setOpen(false);
    }
  }
  function focused() {
    console.log("CLIP opener " + cycles.current);
    if (cycles.current === 3) finish(true);
  }
  return <View style={size}>
    <Pressable nativeID="clip-open" focusable={!open} disabled={open} hasTVPreferredFocus={!open}
      onPress={launch} onFocus={focused} style={button}>
      <Text style={label}>Open clip</Text>
    </Pressable>
    {open && <Video source={clip} style={{ ...size, position: "absolute", top: 0, left: 0 }}
      controls={false} focusable={false} muted progressUpdateInterval={200}
      onPlaybackStateChanged={({ isPlaying }) => { playing.current = isPlaying; }}
      onProgress={progress} onEnd={() => finish(false)} onError={() => finish(false)} />}
    {open && <Pressable nativeID="clip-playing" focusable hasTVPreferredFocus
      onFocus={() => console.log("CLIP playing focus " + (cycles.current + 1))}
      style={{ ...button, position: "absolute", left: 20, top: 170 }}>
      <Text style={label}>Playing</Text>
    </Pressable>}
  </View>;
}

const sidecar = {
  ...clip,
  textTracks: [{ title: "English", language: "en", type: "application/x-subrip", uri: "pkg:/captions.srt" }],
};

// A selected track is a decoder observation. Visibility also depends on
// the user's caption setting, which this example never changes.
export function Sidecar({ finish }) {
  const selected = useRef(false);
  function tracks({ textTracks }) {
    console.log("CLIP captions " + JSON.stringify(textTracks));
    selected.current = textTracks.some(track => track.selected && track.title === "English" && /^(eng|en)$/i.test(track.language));
  }
  function progress({ currentTime }) {
    if (selected.current && currentTime >= 1.5) {
      console.log("CLIP subtitle selected " + currentTime);
      finish(true, "English selected");
    }
  }
  return <Video source={sidecar} style={size} controls={false} focusable={false} muted
    selectedTextTrack={{ type: "index", value: 0 }} onTextTracks={tracks}
    onProgress={progress} onEnd={() => finish(false)} onError={() => finish(false)} />;
}
