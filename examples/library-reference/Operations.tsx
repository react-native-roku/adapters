import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { checks } from "./checks";
import { Sample } from "./Sample";
import { Page, Button } from "./ui";
import catalog from "./operations.json";

const screens = Object.keys(catalog).filter(name => name !== "expo-router");

export function Operations() {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState([]);
  const [sample, setSample] = useState(null);
  const [busy, setBusy] = useState(false);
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
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      const result = value?.unsupported ? "unsupported" : value === true ? "pass" : "fail";
      console.log("LIBREF " + library + " " + operation + " " + result + (value?.unsupported ? " " + value.unsupported : ""));
      setResults([...results, { operation, result }]);
      pending.current = false;
      setBusy(false);
    }
    if (checks[operation]) {
      Promise.resolve().then(() => checks[operation]()).then(finish, error => {
        console.log("LIBERROR " + String(error));
        finish(false);
      });
    } else setSample(<Sample key={operation} library={library} operation={operation} finish={finish} />);
  }

  return <Page title={library}>
    <Button id="run" press={select} label={busy ? "Running…" : operation || "Next library"} />
    <View style={{ marginTop: 20 }}>
      {results.map(({ operation, result }) =>
        <Text key={operation} style={{ fontSize: 24, lineHeight: 34, color: result === "pass" ? "#79e9c4" : result === "fail" ? "#ff8282" : "#ffcd78" }}>
          {operation + "   /   " + result}
        </Text>)}
      {sample}
    </View>
  </Page>;
}
