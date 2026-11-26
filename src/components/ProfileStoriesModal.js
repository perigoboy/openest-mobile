// "Ver foto de perfil" (Chat): todas as fotos de quem está do outro lado da
// conversa, em tela cheia, no padrão Stories (o mesmo do painel do web):
//   • barrinhas no topo, uma por foto; a ativa enche em 4,5 s e avança em loop;
//   • toque no lado esquerdo → foto anterior; no direito → próxima;
//   • segurar (onPressIn) pausa; soltar (onPressOut) retoma — sem trocar;
//   • 1 foto: uma barra cheia e parada; sem fotos: aviso com as iniciais.
//
// Formato recomendado de stories: área 9:16 (ex.: 1080×1920) logo abaixo da
// barra de status. A foto aparece INTEIRA dentro dela, sem zoom nem corte
// (antes ela cobria a tela toda e, num celular alto, perdia ~40% da largura).
// O que sobra ganha a própria foto desfocada e escurecida ao fundo, como o
// Instagram faz com fotos que não são 9:16.
//
// As fotos vêm da API na hora de abrir (GET /api/conversas/:id/perfil) ou,
// com `loadProfile`, de outra fonte (ex.: perfil de um membro de comunidade).
// `footer(profile)` desenha um rodapé sobre a foto (nome, bio e ações).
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
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "./Avatar";
import { useTheme } from "../contexts/ThemeContext";
import { fetchConversationProfile } from "../services/conversations";
import { radius, spacing, typography } from "../styles/theme";

export const STORY_DURATION_MS = 4500;
// Proporção recomendada para stories (largura / altura).
export const STORY_ASPECT = 9 / 16;
// Até isso é um toque (troca de foto); mais que isso é "segurar para ver".
const HOLD_DELAY_MS = 250;
const PHOTO_RADIUS = 14;
// O fundo desfocado é decodificado em 1/4 do tamanho e ampliado: o visual é
// o mesmo e o celular tem bem menos imagem para desfocar.
const BACKDROP_SCALE = 4;
const WHITE = "#FFFFFF";

// Avatar gerado (ui-avatars) não é foto da pessoa.
const fotoReal = (url) => (url && !/ui-avatars\.com/i.test(url) ? url : null);

// Área do story (9:16) dentro da tela, abaixo da barra de status: a largura
// toda num celular alto; em telas mais baixas (ou tablets), a maior área
// 9:16 que cabe, centralizada.
export function storyFrame({ width, height }, insets = {}) {
  const top = insets.top || 0;
  const disponivelW = Math.max(0, width - (insets.left || 0) - (insets.right || 0));
  const disponivelH = Math.max(0, height - top - (insets.bottom || 0));
  const w = Math.min(disponivelW, disponivelH * STORY_ASPECT);
  const h = w / STORY_ASPECT;
  return { left: (width - w) / 2, top, width: w, height: h };
}

// Maior tamanho em que a foto cabe INTEIRA na área (sem corte), centralizada.
export function fitContain(frame, size) {
  if (!frame || !size || !(size.width > 0) || !(size.height > 0)) return null;
  const escala = Math.min(frame.width / size.width, frame.height / size.height);
  const width = size.width * escala;
  const height = size.height * escala;
  return {
    left: (frame.width - width) / 2,
    top: (frame.height - height) / 2,
    width,
    height,
  };
}

export default function ProfileStoriesModal({ visible, ...props }) {
  // Monta só aberto: cada abertura começa na 1ª foto e busca o perfil de novo.
  if (!visible) return null;
  return <StoriesViewer {...props} />;
}

// Foto desfocada e escurecida ocupando a tela inteira (atrás da área 9:16).
function Backdrop({ uri, width, height }) {
  const w = Math.ceil(width / BACKDROP_SCALE);
  const h = Math.ceil(height / BACKDROP_SCALE);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="stories-backdrop">
      {uri ? (
        <Image
          source={{ uri }}
          resizeMode="cover"
          resizeMethod="resize"
          blurRadius={6}
          style={{
            position: "absolute",
            width: w,
            height: h,
            left: (width - w) / 2,
            top: (height - h) / 2,
            transform: [{ scale: BACKDROP_SCALE }],
          }}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, styles.backdropDim]} />
    </View>
  );
}

function StoriesViewer({
  conversationId,
  contactName,
  contactPhoto,
  onClose,
  loadProfile,
  footer,
  closeLabel = "Fechar fotos e voltar para a conversa",
  durationMs = STORY_DURATION_MS,
}) {
  const insets = useSafeAreaInsets();
  const janela = useWindowDimensions();
  const { colors } = useTheme();
  const [area, setArea] = useState(null); // tamanho real do modal (onLayout)
  const [state, setState] = useState({ status: "loading", profile: null, gone: false });
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState({}); // { [url]: true } — carregou (ou falhou)
  const [failed, setFailed] = useState({});
  const [sizes, setSizes] = useState({}); // { [url]: { width, height } } da foto original
  const [holding, setHolding] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  // Onde a barra parou ao segurar, e de qual foto (trocar de foto zera).
  const pausedRef = useRef({ index: -1, value: 0 });
  const loadRef = useRef(loadProfile);
  loadRef.current = loadProfile;

  useEffect(() => {
    let cancelled = false;
    const carregar = loadRef.current || (() => fetchConversationProfile(conversationId));
    carregar()
      .then((profile) => {
        if (!cancelled) setState({ status: "ready", profile, gone: false });
      })
      .catch((error) => {
        console.error("Erro ao carregar as fotos do perfil:", error?.message || error);
        // 404: a conversa/match não existe mais (ex.: o outro lado desfez).
        if (!cancelled) setState({ status: "error", profile: null, gone: error?.response?.status === 404 });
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
  const currentUrl = photos[current];
  const running = many && !holding && !!loaded[currentUrl];

  const tela = area || janela;
  const frame = storyFrame(tela, insets);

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

  const markLoaded = (url, event) => {
    const original = event?.nativeEvent?.source;
    if (original?.width > 0 && original?.height > 0) {
      setSizes((prev) => (prev[url] ? prev : { ...prev, [url]: { width: original.width, height: original.height } }));
    }
    setLoaded((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };
  const markFailed = (url) => {
    setFailed((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
    setLoaded((prev) => (prev[url] ? prev : { ...prev, [url]: true })); // a barra segue
  };

  const retry = () => {
    setState({ status: "loading", profile: null, gone: false });
    setAttempt((n) => n + 1);
  };

  const relationship = profile?.relationship_label || null;
  const avatarUri = fotoReal(profile?.foto_url) || fotoReal(contactPhoto);
  const fill = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  let backdropUri = null;
  let body;
  if (state.status === "loading") {
    backdropUri = fotoReal(contactPhoto);
    body = (
      <View style={styles.center} testID="stories-loading">
        <ActivityIndicator size="large" color={WHITE} />
      </View>
    );
  } else if (state.status === "error") {
    body = state.gone ? (
      <View style={styles.center} testID="stories-gone">
        <Ionicons name="person-remove-outline" size={44} color="rgba(255,255,255,0.85)" />
        <Text style={styles.emptyTitle}>Este perfil não está mais disponível</Text>
        <Text style={styles.emptyText}>A conversa pode ter sido encerrada.</Text>
      </View>
    ) : (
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
    backdropUri = failed[currentUrl] ? null : currentUrl;
    body = (
      <View style={StyleSheet.absoluteFill}>
        {/* Área 9:16 com a foto inteira (sem zoom); as outras ficam prontas, invisíveis. */}
        <View
          style={[styles.frame, { left: frame.left, top: frame.top, width: frame.width, height: frame.height }]}
          pointerEvents="none"
          testID="stories-frame"
        >
          {photos.map((url, i) => {
            const active = i === current;
            const opacity = { opacity: active ? 1 : 0 };
            if (failed[url]) {
              return (
                <View
                  key={url}
                  style={[StyleSheet.absoluteFill, styles.center, opacity]}
                  testID={active ? "stories-photo-failed" : undefined}
                >
                  <Avatar name={name} size={112} />
                </View>
              );
            }
            // Sabendo o tamanho original, a caixa tem a proporção exata da foto
            // (cantos arredondados na própria foto); antes disso, "contain".
            const fit = fitContain(frame, sizes[url]);
            return (
              <Image
                key={url}
                testID={active ? "stories-photo" : undefined}
                source={{ uri: url }}
                style={[
                  fit ? { position: "absolute", ...fit, borderRadius: PHOTO_RADIUS } : StyleSheet.absoluteFill,
                  opacity,
                ]}
                resizeMode={fit ? "cover" : "contain"}
                onLoad={(event) => markLoaded(url, event)}
                onError={() => markFailed(url)}
                accessible={active}
                accessibilityLabel={active ? `Foto ${i + 1} de ${total} de ${name}` : undefined}
                importantForAccessibility={active ? "yes" : "no-hide-descendants"}
              />
            );
          })}
        </View>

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
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      <View
        style={styles.root}
        testID="profile-stories-modal"
        accessibilityViewIsModal
        accessibilityValue={total ? { min: 1, max: total, now: current + 1 } : undefined}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          if (width > 0 && height > 0 && (width !== area?.width || height !== area?.height)) {
            setArea({ width, height });
          }
        }}
      >
        <Backdrop uri={backdropUri} width={tela.width} height={tela.height} />
        {body}

        {/* Degradê no topo: barrinhas e textos legíveis sobre qualquer foto. */}
        <LinearGradient
          colors={["rgba(0,0,0,0.62)", "rgba(0,0,0,0.28)", "rgba(0,0,0,0)"]}
          style={[styles.topShade, { height: insets.top + 128 }]}
          pointerEvents="none"
        />

        {/* Topo da área 9:16: barrinhas + avatar, nome, formato e fechar. */}
        <View
          style={[styles.top, { left: frame.left, width: frame.width, paddingTop: frame.top + spacing.sm }]}
          pointerEvents="box-none"
        >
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
                  <Text style={styles.badgeText} numberOfLines={1}>{relationship}</Text>
                </View>
              ) : null}
            </View>
            <Pressable
              testID="stories-close"
              onPress={onClose}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              hitSlop={10}
            >
              <Ionicons name="close" size={26} color={WHITE} />
            </Pressable>
          </View>
        </View>

        {/* Rodapé opcional (perfil de membro): nome, bio e ação sobre a foto. */}
        {footer && state.status === "ready" ? (
          <>
            <LinearGradient
              colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.55)", "rgba(0,0,0,0.88)"]}
              style={[styles.bottomShade, { height: insets.bottom + 260 }]}
              pointerEvents="none"
            />
            <View
              style={[styles.footer, { left: frame.left, width: frame.width, paddingBottom: insets.bottom + spacing.md }]}
              pointerEvents="box-none"
              testID="stories-footer"
            >
              {footer(profile)}
            </View>
          </>
        ) : null}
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
  backdropDim: {
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    rowGap: spacing.sm,
  },
  frame: {
    position: "absolute",
  },
  zones: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
  },
  zone: {
    flex: 1,
  },
  topShade: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  bottomShade: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  footer: {
    position: "absolute",
    bottom: 0,
    paddingHorizontal: spacing.md,
  },
  top: {
    position: "absolute",
    top: 0,
    paddingHorizontal: spacing.sm,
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
    flexShrink: 0,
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
