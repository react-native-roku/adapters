import { Children, forwardRef, isValidElement, type ComponentPropsWithoutRef, type ComponentRef } from "react";
import { View } from "react-native";

// The platform has no navigation controller. Keep covered screens mounted
// for Back, but exclude their content from layout and remote focus.
export default function createScreenStack() {
  return forwardRef<ComponentRef<typeof View>, ComponentPropsWithoutRef<typeof View>>(
    function ScreenStack({ children, style }, ref) {
      const screens = Children.toArray(children).filter(isValidElement);
      return (
        <View ref={ref} style={style}>
          {screens.map((screen, index) => (
            <View key={screen.key} style={index === screens.length - 1 ? { flex: 1 } : { display: "none" }}>
              {screen}
            </View>
          ))}
        </View>
      );
    },
  );
}
