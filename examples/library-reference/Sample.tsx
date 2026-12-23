import { useEffect, useRef } from "react";
import { Text } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Screen } from "react-native-screens";
import Svg, { Circle } from "react-native-svg";
import Video from "react-native-video";
import { still } from "./checks";

const size = { width: 320, height: 180 };
const label = { fontSize: 25, color: "#ffffff" };

function Insets({ finish }) {
  const { top, left, right, bottom } = useSafeAreaInsets();
  const values = [top, left, right, bottom];
  useEffect(() => finish(values.every(n => Number.isFinite(n) && n >= 0)), []);
  return <Text style={label}>{"Insets  " + values.join(" / ")}</Text>;
}

function Clip({ operation, finish }) {
  const ref = useRef(null);
  const phase = useRef("starting");
  const seek = operation === "seek-end";
  function progress({ currentTime }) {
    if (currentTime <= 0 || phase.current !== "starting") return;
    if (seek) {
      phase.current = "seeking";
      ref.current.seek(5);
    } else {
      phase.current = "pausing";
      ref.current.pause();
    }
  }
  function state({ isPlaying }) {
    if (phase.current === "pausing" && !isPlaying) {
      phase.current = "resuming";
      ref.current.resume();
    } else if (phase.current === "resuming" && isPlaying) {
      phase.current = "resumed";
    }
  }
  return <Video ref={ref} source={{ uri: "pkg:/clip.mp4", type: "video/mp4" }}
    style={size} focusable={false} muted onProgress={progress} onPlaybackStateChanged={state}
    onSeek={({ seekTime }) => { if (seekTime === 5) phase.current = "confirmed"; }}
    onError={event => { console.log("LIBERROR " + JSON.stringify(event)); finish(false); }}
    onEnd={() => finish(phase.current === (seek ? "confirmed" : "resumed"))} />;
}

export function Sample({ library, operation, finish }) {
  useEffect(() => {
    if (["render", "render-root"].includes(operation)) finish(true);
  }, []);
  switch (library) {
    case "expo-image": return <Image source={{ uri: still }} style={size} />;
    case "expo-linear-gradient": return <LinearGradient colors={["#5adbc0", "#385ce8"]} style={size} />;
    case "react-native-gesture-handler": return <GestureHandlerRootView style={size}><Text style={label}>Gesture root</Text></GestureHandlerRootView>;
    case "react-native-safe-area-context": return <SafeAreaProvider style={size}><Insets finish={finish} /></SafeAreaProvider>;
    case "react-native-screens": return <Screen activityState={2} style={size}><Text style={label}>Active screen</Text></Screen>;
    case "react-native-svg": return <Svg width={180} height={180}><Circle cx={90} cy={90} r={75} fill="#79e9c4" /></Svg>;
    case "react-native-video": return <Clip operation={operation} finish={finish} />;
    default: throw Error("Missing sample " + library);
  }
}
