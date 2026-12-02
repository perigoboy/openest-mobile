// Peças pequenas das Comunidades (mobile): avatar quadrado arredondado (como
// no WhatsApp), selo do tipo de perfil, selo de privacidade e formatadores.
import React, { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { privacyOption } from "../../services/communities";

export const iniciais = (nome = "") =>
  String(nome)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

export const participantes = (n = 0) => `${n} ${n === 1 ? "participante" : "participantes"}`;
export const membros = (n = 0) => `${n} ${n === 1 ? "membro" : "membros"}`;

export function formatarDataEvento(valor) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// "14:32" hoje, "Ontem", ou "dd/mm".
export function horaCurta(valor, agora = new Date()) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "";
  const mesmoDia = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (mesmoDia(d, agora)) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const ontem = new Date(agora);
  ontem.setDate(agora.getDate() - 1);
  if (mesmoDia(d, ontem)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// Prévia nas listas: "Ana: oi" (ou só o texto das mensagens do sistema).
export function previaDaUltima(ultima) {
  if (!ultima) return null;
  if (ultima.type === "system") return ultima.text;
  const autor = ultima.is_mine ? "Você" : ultima.sender_name;
  return autor ? `${autor}: ${ultima.text}` : ultima.text;
}

// Cor estável por pessoa (nome do remetente), só com cores do tema.
export function corDoRemetente(colors, id = "") {
  const paleta = [colors.accent, colors.successText, colors.warning, colors.readTickOnSurface || colors.accent, colors.dangerText];
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return paleta[h % paleta.length];
}

export function CommunityAvatar({ uri, name, size = 48, style }) {
  const styles = useThemedStyles(createStyles);
  const [falhou, setFalhou] = useState(false);
  const caixa = { width: size, height: size, borderRadius: Math.round(size * 0.28) };
  if (uri && !falhou) {
    return <Image source={{ uri }} style={[styles.image, caixa, style]} onError={() => setFalhou(true)} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[styles.fallback, caixa, style]}>
      <Text style={[styles.initials, { fontSize: Math.round(size / 2.7) }]}>{iniciais(name)}</Text>
    </View>
  );
}

// Tipo de perfil ao lado do nome: Casal / Individual / Grupo.
export function ProfileBadge({ label }) {
  const styles = useThemedStyles(createStyles);
  if (!label) return null;
  const casal = /casal/i.test(label);
  const grupo = /grupo/i.test(label);
  return (
    <View style={[styles.badge, casal && styles.badgeCouple, grupo && styles.badgeGroup]} testID="profile-badge">
      <Text style={[styles.badgeText, casal && styles.badgeTextCouple, grupo && styles.badgeTextGroup]}>{label}</Text>
    </View>
  );
}

export function PrivacyChip({ value }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const p = privacyOption(value);
  return (
    <View style={styles.chip}>
      <Ionicons name={p.icon} size={12} color={colors.textSecondary} />
      <Text style={styles.chipText}>{p.label}</Text>
    </View>
  );
}

export function CategoryChip({ label }) {
  const styles = useThemedStyles(createStyles);
  if (!label) return null;
  return (
    <View style={[styles.chip, styles.chipAccent]}>
      <Text style={[styles.chipText, styles.chipTextAccent]}>{label}</Text>
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    image: { backgroundColor: colors.surfaceMuted },
    fallback: { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
    initials: { color: colors.accent, fontWeight: "700" },
    badge: {
      paddingHorizontal: 7,
      paddingVertical: 1,
      borderRadius: 999,
      backgroundColor: colors.surfaceMuted,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    badgeCouple: { backgroundColor: colors.primarySoft, borderColor: "transparent" },
    badgeGroup: { backgroundColor: colors.successSoft, borderColor: "transparent" },
    badgeText: { fontSize: 11, fontWeight: "600", color: colors.textSecondary },
    badgeTextCouple: { color: colors.accent },
    badgeTextGroup: { color: colors.successText },
    chip: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 4,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    chipAccent: { backgroundColor: colors.primarySoft, borderColor: "transparent" },
    chipText: { fontSize: 12, fontWeight: "500", color: colors.textSecondary },
    chipTextAccent: { color: colors.accent, fontWeight: "600" },
  });
