import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { checks } from "./checks";
import { TimingBox, Sample } from "./Sample";
import { Page, Button } from "./ui";
import catalog from "./operations.json";

const screens = Object.keys(catalog).filter(name => name !== "expo-router");

export function Operations() {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState([]);
  const [sample, setSample] = useState(null);
  const [busy, setBusy] = useState(false);
  const startTiming = useRef(null);
  const pending = useRef(false);
  const library = screens[index];
  const operation = catalog[library][results.length];
  useEffect(() => {
    if (!busy) console.log("LIBREADY " + library + " " + (operation || "next") + " run");
  }, [library, operation, busy]);

  function select() {
    if (pending.current) return;
    if (!operation) {
      setIndex((index + 1) % screens.length);
      setResults([]);
      setSample(null);
      return;
    }
    setBusy(true);
    pending.current = true;
    let done = false;
    const timeout = setTimeout(() => finish(false), 25000);
    function finish(value, detail) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      const result = value?.unsupported ? "unsupported" : value === true ? "pass" : "fail";
      console.log("LIBREF " + library + " " + operation + " " + result + (value?.unsupported ? " " + value.unsupported : ""));
      setResults([...results, { operation, result, detail }]);
      if (library === "react-native-video") setSample(null);
      pending.current = false;
      setBusy(false);
    }
    if (operation === "withTiming") startTiming.current(finish);
    else if (checks[operation]) {
      Promise.resolve().then(() => checks[operation]()).then(finish, error => {
        console.log("LIBERROR " + String(error));
        finish(false);
      });
    } else setSample(<Sample key={operation} library={library} operation={operation} finish={finish} />);
  }

  return <Page title={library}>
    {library === "react-native-reanimated" && <TimingBox start={startTiming} />}
    {catalog[library].map((name, i) => {
      const current = name === operation;
      return <Button key={library + "/" + name} id={current ? "run" : "operation-" + i}
        enabled={current && !(busy && library === "react-native-video")} press={select} label={current && busy ? name + "…" : [name, results[i]?.detail].filter(Boolean).join("   ")}
        result={results[i]?.result} />;
    })}
    {!operation && <Button id="run" press={select} label="Next library" />}
    <View style={{ marginTop: 14 }}>{sample}</View>
  </Page>;
}
