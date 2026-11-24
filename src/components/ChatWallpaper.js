// Fundo do chat com textura sutil (estilo WhatsApp), adaptada ao tema.
// Um único tile transparente é repetido e tingido com a cor do tema.
import React from "react";
import { Image, StyleSheet, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";

const PATTERN = require("../../assets/chat-pattern.png");

export default function ChatWallpaper({ children, style, testID = "chat-wallpaper" }) {
  const { colors, isDark } = useTheme();
  return (
    // View + Image em vez do ImageBackground (depreciado no RN 0.88).
    <View testID={testID} style={[styles.fill, { backgroundColor: colors.chatBackground }, style]}>
      <Image
        source={PATTERN}
        resizeMode="repeat"
        style={[StyleSheet.absoluteFill, styles.pattern, { tintColor: colors.chatPattern, opacity: isDark ? 0.08 : 0.07 }]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // absoluteFill não dá largura/altura à Image com resizeMode "repeat".
  pattern: { width: "100%", height: "100%" },
});
