// Atalhos para "Quem curtiu você" com o contador em tempo real:
//   <LikesBanner>     faixa em destaque no topo de Conversas
//   <LikesIndicator>  ícone discreto (coração + número) no topo de Comunidades
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import useLikesCount from "../hooks/useLikesCount";
import { useTheme, useThemedStyles } from "../contexts/ThemeContext";
import { radius, spacing, typography } from "../styles/theme";

const rotulo = (n) => (n > 99 ? "99+" : String(n));

export function LikesBanner({ onPress }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const count = useLikesCount();
  const subtitulo = count
    ? `${count} ${count === 1 ? "pessoa curtiu" : "pessoas curtiram"} seu perfil · dê Match de volta`
    : "Quando alguém curtir seu perfil, aparece aqui";
  return (
    <Pressable
      testID="open-likes"
      onPress={onPress}
      style={({ pressed }) => [styles.banner, count > 0 && styles.bannerHot, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Quem curtiu você. ${subtitulo}`}
    >
      <View style={[styles.heart, { backgroundColor: count ? colors.primary : colors.primarySoft }]}>
        <Ionicons name="heart" size={20} color={count ? colors.onPrimary : colors.accent} />
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>Quem curtiu você</Text>
        <Text style={styles.subtitle} numberOfLines={1}>{subtitulo}</Text>
      </View>
      {count ? (
        <View style={styles.count} testID="likes-count">
          <Text style={styles.countText}>{rotulo(count)}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

export function LikesIndicator({ onPress }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const count = useLikesCount();
  return (
    <Pressable
      testID="open-likes-indicator"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.indicator, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={count ? `Quem curtiu você: ${count}` : "Quem curtiu você"}
    >
      <Ionicons name={count ? "heart" : "heart-outline"} size={22} color={count ? colors.primary : colors.textPrimary} />
      {count ? (
        <View style={styles.indicatorBadge} testID="likes-indicator-count">
          <Text style={styles.indicatorText}>{rotulo(count)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    banner: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 12,
      marginHorizontal: spacing.md,
      marginTop: spacing.xs,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    bannerHot: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    heart: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
    texts: { flex: 1, minWidth: 0 },
    title: { ...typography.bodyStrong, color: colors.textPrimary },
    subtitle: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    count: {
      minWidth: 24,
      height: 24,
      paddingHorizontal: 7,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    countText: { ...typography.caption, fontWeight: "700", color: colors.onPrimary },
    pressed: { opacity: 0.75 },
    indicator: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
    indicatorBadge: {
      position: "absolute",
      top: 2,
      right: 0,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      borderWidth: 1.5,
      borderColor: colors.background,
    },
    indicatorText: { fontSize: 10, fontWeight: "700", color: colors.onPrimary },
  });
