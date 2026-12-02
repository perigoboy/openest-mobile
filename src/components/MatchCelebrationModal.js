// "É um Match!" — celebração no tema do Openest (no lugar do Alert nativo
// branco do Android). Usado em Quem curtiu você, Descobrir, perfil de membro
// da comunidade e no menu da mensagem do chat de grupo.
//   • backdrop escuro + card elevado com borda lilás, fade + escala;
//   • as duas fotos lado a lado, com um coração roxo no meio;
//   • "Abrir chat" (primário, roxo) e "Depois" (discreto).
import React, { useEffect, useRef } from "react";
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Avatar from "./Avatar";
import { useAuth } from "../contexts/AuthContext";
import { useTheme, useThemedStyles } from "../contexts/ThemeContext";
import { getUserAvatar } from "../utils/avatar";
import { spacing, typography } from "../styles/theme";

const BACKDROP = "rgba(0, 0, 0, 0.78)";
const FOTO = 96;

// Foto do usuário logado (mantido por compatibilidade): ver utils/avatar.
export const minhaFoto = (user) => getUserAvatar(user);

export default function MatchCelebrationModal({ visible, other, onOpenChat, onClose, isSuperMatch = false, testID = "match-celebration" }) {
  if (!visible) return null;
  return <Celebracao other={other || {}} onOpenChat={onOpenChat} onClose={onClose} isSuperMatch={isSuperMatch} testID={testID} />;
}

function Celebracao({ other, onOpenChat, onClose, isSuperMatch, testID }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user } = useAuth();
  const opacidade = useRef(new Animated.Value(0)).current;
  const escala = useRef(new Animated.Value(0.86)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacidade, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(escala, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
    ]).start();
  }, [opacidade, escala]);

  const nome = other.name || "essa pessoa";
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View style={[styles.backdrop, { opacity: opacidade }]} testID={testID}>
        <Animated.View
          style={[styles.card, { transform: [{ scale: escala }] }]}
          accessibilityViewIsModal
          accessibilityRole="alert"
          accessibilityLabel={`É um Match! Você e ${nome} curtiram um ao outro.`}
        >
          <View style={styles.fotos}>
            <View style={[styles.foto, styles.fotoEsquerda]} testID="match-celebration-me">
              <Avatar uri={getUserAvatar(user) || undefined} name={user?.name || "Você"} size={FOTO} />
            </View>
            <View style={[styles.foto, styles.fotoDireita]} testID="match-celebration-other">
              <Avatar uri={getUserAvatar(other) || undefined} name={nome} size={FOTO} />
            </View>
            <View style={styles.coracao}>
              <Ionicons name="heart" size={22} color={colors.onPrimary} />
            </View>
          </View>

          {isSuperMatch ? (
            <View style={styles.superTag} testID="match-celebration-super">
              <Ionicons name="star" size={13} color="#1F1300" />
              <Text style={styles.superTagTexto}>Super Match</Text>
            </View>
          ) : null}
          <Text style={styles.titulo} accessibilityRole="header">É um Match!</Text>
          <Text style={styles.subtitulo}>
            Você e <Text style={styles.nome}>{nome}</Text> curtiram um ao outro. Agora vocês já podem conversar no privado.
          </Text>

          {onOpenChat ? (
            <Pressable
              testID="match-open-chat"
              onPress={onOpenChat}
              style={({ pressed }) => [styles.primario, pressed && styles.pressionado]}
              accessibilityRole="button"
              accessibilityLabel={`Abrir chat com ${nome}`}
            >
              <Ionicons name="chatbubble-ellipses" size={18} color={colors.onPrimary} />
              <Text style={styles.primarioTexto}>Abrir chat</Text>
            </Pressable>
          ) : null}
          <Pressable
            testID="match-later"
            onPress={onClose}
            style={({ pressed }) => [styles.secundario, pressed && styles.pressionado]}
            accessibilityRole="button"
            accessibilityLabel="Depois"
          >
            <Text style={styles.secundarioTexto}>Depois</Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: BACKDROP, alignItems: "center", justifyContent: "center", padding: spacing.lg },
    card: {
      width: "100%",
      maxWidth: 380,
      alignItems: "center",
      paddingTop: spacing.xl,
      paddingBottom: spacing.lg,
      paddingHorizontal: spacing.lg,
      borderRadius: 24,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.primary + "66",
    },
    fotos: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
    foto: { borderRadius: FOTO / 2 + 4, borderWidth: 3, borderColor: colors.primary, backgroundColor: colors.surfaceElevated },
    fotoEsquerda: { marginRight: -14, transform: [{ rotate: "-6deg" }] },
    fotoDireita: { marginLeft: -14, transform: [{ rotate: "6deg" }] },
    coracao: {
      position: "absolute",
      bottom: -8,
      alignSelf: "center",
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      borderWidth: 3,
      borderColor: colors.surfaceElevated,
    },
    titulo: { ...typography.h1, fontSize: 28, color: colors.textPrimary, marginTop: spacing.sm, textAlign: "center" },
    // Tag âmbar do Super Match (★), acima do título.
    superTag: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 4,
      marginTop: spacing.sm,
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: "#F59E0B",
    },
    superTagTexto: { fontSize: 12, fontWeight: "800", color: "#1F1300", letterSpacing: 0.3 },
    subtitulo: { ...typography.body, color: colors.textSecondary, textAlign: "center", lineHeight: 21, marginTop: spacing.xs, marginBottom: spacing.lg },
    nome: { fontWeight: "700", color: colors.textPrimary },
    primario: {
      alignSelf: "stretch",
      height: 50,
      borderRadius: 999,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      columnGap: spacing.sm,
      backgroundColor: colors.primary,
    },
    primarioTexto: { ...typography.bodyStrong, color: colors.onPrimary },
    secundario: {
      alignSelf: "stretch",
      height: 46,
      marginTop: spacing.sm,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.border,
    },
    secundarioTexto: { ...typography.bodyStrong, color: colors.textSecondary },
    pressionado: { opacity: 0.8 },
  });
