import { useState } from "react";
import { Pressable, Text, View } from "react-native";

export function Page({ title, children }) {
  return <View style={{ flex: 1, padding: 60, backgroundColor: "#101925" }}>
    <Text style={{ color: "#79e9c4", fontSize: 22 }}>LIBRARY REFERENCE</Text>
    <Text style={{ marginVertical: 14, color: "#ffffff", fontSize: 36 }}>{title}</Text>
    {children}
  </View>;
}

export function Button({ id, label, press }) {
  const [focused, setFocus] = useState(false);
  return <Pressable nativeID={id} hasTVPreferredFocus onPress={press}
    onFocus={() => { setFocus(true); console.log("LIBFOCUS " + id); }}
    onBlur={() => setFocus(false)}
    style={{ width: 550, padding: 16, borderRadius: 10, backgroundColor: focused ? "#79e9c4" : "#546279" }}>
    <Text style={{ color: focused ? "#101925" : "#ffffff", fontSize: 26 }}>{label}</Text>
  </Pressable>;
}
