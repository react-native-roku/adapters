import { useState } from "react";
import { Pressable, Text, View } from "react-native";

export function Page({ title, children }) {
  return <View style={{ flex: 1, padding: 60, backgroundColor: "#101925" }}>
    <Text style={{ color: "#79e9c4", fontSize: 22 }}>LIBRARY REFERENCE</Text>
    <Text style={{ marginVertical: 14, color: "#ffffff", fontSize: 36 }}>{title}</Text>
    {children}
  </View>;
}

export function Button({ id, label, press, enabled = true, result }) {
  const [focused, setFocus] = useState(false);
  return <Pressable nativeID={id} disabled={!enabled} focusable={enabled} hasTVPreferredFocus={enabled} onPress={press}
    onFocus={() => { setFocus(true); console.log("LIBFOCUS " + id); }}
    onBlur={() => setFocus(false)}
    style={{ width: 660, paddingHorizontal: 16, paddingVertical: 8, marginBottom: 6, borderRadius: 8,
      backgroundColor: !enabled ? "#202e43" : focused ? "#79e9c4" : "#546279" }}>
    <Text style={{ color: enabled ? (focused ? "#101925" : "#ffffff") :
      result === "pass" ? "#79e9c4" : result === "fail" ? "#ff8282" : result === "unsupported" ? "#ffcd78" : "#a2b0c4",
      fontSize: 24, lineHeight: 30 }}>{result ? label + "   /   " + result : label}</Text>
  </Pressable>;
}
