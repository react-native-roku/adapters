import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { Page, Button } from "../ui";
import { Operations } from "../Operations";
import { journey } from "../journey";

export default function Home() {
  const router = useRouter();
  const [returned, setReturned] = useState(false);
  const [running, setRunning] = useState(false);
  useFocusEffect(useCallback(() => {
    if (journey.opened) {
      journey.opened = false;
      console.log("LIBREF expo-router push-back " + (journey.correct ? "pass" : "fail"));
      setReturned(true);
    }
  }, []));
  if (running) return <Operations />;
  return <Page title={returned ? "expo-router   /   push-back   /   " + (journey.correct ? "pass" : "fail") : "Home"}>
    <Button id="home" label={returned ? "Start library checks" : "Open details"}
      press={() => returned ? setRunning(true) : router.push("/details/42")} />
  </Page>;
}
