// "Ver foto de perfil" (Chat): todas as fotos de quem está do outro lado da
// conversa, em tela cheia, no padrão Stories (o mesmo do painel do web):
//   • barrinhas no topo, uma por foto; a ativa enche em 4,5 s e avança em loop;
//   • toque no lado esquerdo → foto anterior; no direito → próxima;
//   • segurar (onPressIn) pausa; soltar (onPressOut) retoma — sem trocar;
//   • 1 foto: uma barra cheia e parada; sem fotos: aviso com as iniciais.
// As fotos vêm da API na hora de abrir (GET /api/conversas/:id/perfil).
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "./Avatar";
import { useTheme } from "../contexts/ThemeContext";
import { fetchConversationProfile } from "../services/conversations";
import { radius, spacing, typography } from "../styles/theme";

export const STORY_DURATION_MS = 4500;
// Até isso é um toque (troca de foto); mais que isso é "segurar para ver".
const HOLD_DELAY_MS = 250;
const WHITE = "#FFFFFF";

export default function ProfileStoriesModal({ visible, ...props }) {
  // Monta só aberto: cada abertura começa na 1ª foto e busca o perfil de novo.
  if (!visible) return null;
  return <StoriesViewer {...props} />;
}

function StoriesViewer({ conversationId, contactName, contactPhoto, onClose, durationMs = STORY_DURATION_MS }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [state, setState] = useState({ status: "loading", profile: null });
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState({}); // { [url]: true } — carregou (ou falhou)
  const [failed, setFailed] = useState({});
  const [holding, setHolding] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  // Onde a barra parou ao segurar, e de qual foto (trocar de foto zera).
  const pausedRef = useRef({ index: -1, value: 0 });

  useEffect(() => {
    let cancelled = false;
    fetchConversationProfile(conversationId)
      .then((profile) => {
        if (!cancelled) setState({ status: "ready", profile });
      })
      .catch((error) => {
        console.error("Erro ao carregar as fotos do perfil:", error?.message || error);
        if (!cancelled) setState({ status: "error", profile: null });
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, attempt]);

  const profile = state.profile;
  const name = profile?.name || contactName || "Perfil";
  const photos = state.status === "ready" && Array.isArray(profile?.photos) ? profile.photos : [];
  const total = photos.length;
  const current = total ? Math.min(index, total - 1) : 0;
  const many = total > 1;
  const running = many && !holding && !!loaded[photos[current]];

  // Barra ativa: anda só com a foto carregada e sem dedo na tela; ao soltar,
  // continua de onde parou.
  useEffect(() => {
    if (!running) return undefined;
    const from = pausedRef.current.index === current ? pausedRef.current.value : 0;
    progress.setValue(from);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: Math.max(0, (1 - from) * durationMs),
      easing: Easing.linear,
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (finished) setIndex((i) => (i + 1) % total);
    });
    return () => {
      animation.stop();
      progress.stopAnimation((value) => {
        pausedRef.current = { index: current, value };
      });
    };
  }, [running, current, total, durationMs, progress]);

  const goTo = useCallback(
    (next) => {
      if (!many) return;
      pausedRef.current = { index: -1, value: 0 };
      progress.setValue(0);
      setIndex(((next % total) + total) % total);
    },
    [many, total, progress]
  );

  const markLoaded = (url, error = false) => {
    setLoaded((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
    if (error) setFailed((prev) => ({ ...prev, [url]: true }));
  };

  const retry = () => {
    setState({ status: "loading", profile: null });
    setAttempt((n) => n + 1);
  };

  const relationship = profile?.relationship_label || null;
  const avatarUri = profile?.foto_url || contactPhoto || null;
  const fill = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  let body;
  if (state.status === "loading") {
    body = (
      <View style={styles.center} testID="stories-loading">
        {contactPhoto ? (
          <Image source={{ uri: contactPhoto }} style={[StyleSheet.absoluteFill, styles.dim]} resizeMode="cover" blurRadius={8} />
        ) : null}
        <ActivityIndicator size="large" color={WHITE} />
      </View>
    );
  } else if (state.status === "error") {
    body = (
      <View style={styles.center} testID="stories-error">
        <Ionicons name="cloud-offline-outline" size={44} color="rgba(255,255,255,0.85)" />
        <Text style={styles.emptyTitle}>Não foi possível carregar as fotos</Text>
        <Text style={styles.emptyText}>Confira a conexão e tente de novo.</Text>
        <Pressable
          testID="stories-retry"
          onPress={retry}
          style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Tentar carregar as fotos de novo"
        >
          <Text style={styles.retryText}>Tentar de novo</Text>
        </Pressable>
      </View>
    );
  } else if (total === 0) {
    body = (
      <View style={styles.center} testID="stories-empty">
        <Avatar name={name} size={112} />
        <Text style={styles.emptyTitle}>{name} ainda não adicionou fotos</Text>
        <Text style={styles.emptyText}>Quando houver fotos no perfil, elas aparecem aqui.</Text>
      </View>
    );
  } else {
    body = (
      <View style={StyleSheet.absoluteFill}>
        {photos.map((url, i) => {
          const active = i === current;
          if (failed[url]) {
            return (
              <View
                key={url}
                style={[StyleSheet.absoluteFill, styles.center, { opacity: active ? 1 : 0 }]}
                testID={active ? "stories-photo-failed" : undefined}
              >
                <Avatar name={name} size={112} />
              </View>
            );
          }
          return (
            <Image
              key={url}
              testID={active ? "stories-photo" : undefined}
              source={{ uri: url }}
              style={[StyleSheet.absoluteFill, { opacity: active ? 1 : 0 }]}
              resizeMode="cover"
              onLoad={() => markLoaded(url)}
              onError={() => markLoaded(url, true)}
              accessible={active}
              accessibilityLabel={active ? `Foto ${i + 1} de ${total} de ${name}` : undefined}
              importantForAccessibility={active ? "yes" : "no-hide-descendants"}
            />
          );
        })}

        {/* Metades da tela: tocar troca; segurar pausa (sem trocar). */}
        <View style={styles.zones}>
          <Pressable
            testID="stories-prev"
            style={styles.zone}
            onPress={() => goTo(current - 1)}
            onLongPress={() => {}}
            delayLongPress={HOLD_DELAY_MS}
            onPressIn={() => setHolding(true)}
            onPressOut={() => setHolding(false)}
            accessibilityRole="button"
            accessibilityLabel="Foto anterior"
          />
          <Pressable
            testID="stories-next"
            style={styles.zone}
            onPress={() => goTo(current + 1)}
            onLongPress={() => {}}
            delayLongPress={HOLD_DELAY_MS}
            onPressIn={() => setHolding(true)}
            onPressOut={() => setHolding(false)}
            accessibilityRole="button"
            accessibilityLabel="Próxima foto"
          />
        </View>
      </View>
    );
  }

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <View
        style={styles.root}
        testID="profile-stories-modal"
        accessibilityViewIsModal
        accessibilityValue={total ? { min: 1, max: total, now: current + 1 } : undefined}
      >
        {body}

        {/* Topo sobreposto: barrinhas + avatar, nome, formato e fechar. */}
        <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]} pointerEvents="box-none">
          <View style={styles.shade} pointerEvents="none" />
          {total > 0 ? (
            <View style={styles.bars} testID="stories-bars" pointerEvents="none">
              {photos.map((url, i) => {
                const done = i < current || (i === current && !many);
                return (
                  <View key={url} style={styles.bar} testID="stories-bar">
                    {done ? (
                      <View style={[styles.fill, styles.fillFull]} testID="stories-bar-done" />
                    ) : i === current ? (
                      <Animated.View style={[styles.fill, { width: fill }]} testID="stories-bar-active" />
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          <View style={styles.header} pointerEvents="box-none">
            <Avatar uri={avatarUri} name={name} size={36} style={styles.headerAvatar} />
            <View style={styles.headerTexts} pointerEvents="none">
              <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
                {name}
              </Text>
              {relationship ? (
                <View style={[styles.badge, { backgroundColor: colors.primary }]} testID="stories-relationship">
                  <Ionicons name="people-outline" size={12} color={WHITE} />
                  <Text style={styles.badgeText}>{relationship}</Text>
                </View>
              ) : null}
            </View>
            <Pressable
              testID="stories-close"
              onPress={onClose}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Fechar fotos e voltar para a conversa"
              hitSlop={10}
            >
              <Ionicons name="close" size={26} color={WHITE} />
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// Tela imersiva: preto e branco em qualquer tema (a foto manda no contraste).
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    rowGap: spacing.sm,
  },
  dim: {
    opacity: 0.35,
  },
  zones: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
  },
  zone: {
    flex: 1,
  },
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.md,
  },
  shade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.28)",
  },
  bars: {
    flexDirection: "row",
    columnGap: spacing.xs,
    marginBottom: spacing.sm + 2,
  },
  bar: {
    flex: 1,
    height: 3,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255, 255, 255, 0.38)",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: WHITE,
    borderRadius: radius.pill,
  },
  fillFull: {
    width: "100%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: spacing.sm + 2,
  },
  headerAvatar: {
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.85)",
  },
  headerTexts: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    columnGap: spacing.sm,
  },
  name: {
    ...typography.bodyStrong,
    color: WHITE,
    flexShrink: 1,
    textShadowColor: "rgba(0, 0, 0, 0.35)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeText: {
    ...typography.caption,
    fontWeight: "600",
    color: WHITE,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.35)",
  },
  pressed: {
    opacity: 0.7,
  },
  emptyTitle: {
    ...typography.h3,
    color: WHITE,
    textAlign: "center",
    marginTop: spacing.sm,
  },
  emptyText: {
    ...typography.body,
    color: "rgba(255, 255, 255, 0.72)",
    textAlign: "center",
  },
  retry: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 4,
    borderRadius: radius.pill,
    backgroundColor: WHITE,
  },
  retryText: {
    ...typography.bodyStrong,
    color: "#000000",
  },
});
