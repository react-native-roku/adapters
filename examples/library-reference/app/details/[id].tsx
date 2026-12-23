import { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Page, Button } from "../../ui";
import { journey } from "../../journey";

export default function Details() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  useEffect(() => {
    journey.opened = true;
    journey.correct = id === "42";
  }, [id]);
  return <Page title={"Details " + id}>
    <Button id="details" label="Back to Home" press={() => router.back()} />
  </Page>;
}
