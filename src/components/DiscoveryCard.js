// src/components/DiscoveryCard.js
// Cartão da Descoberta (um perfil por vez, estilo Tinder): a foto ocupa todo
// o espaço do baralho, com gradiente escuro na base e nome, idade, local,
// distância e bio por cima. Só mostra as linhas que o perfil realmente tem
// (nada de "?" ou "Mora em ," vazio).
//
// Gesto: PanResponder + Animated do próprio React Native. O cartão segue o
// dedo (translateX/translateY + rotação até ±12°), os selos CURTI / PASSAR
// aparecem conforme o arraste e, ao soltar:
//   dx > 110 (ou flick rápido p/ direita)  → voa para a direita → onSwipe("like")
//   dx < -110 (ou flick rápido p/ esquerda) → voa para a esquerda → onSwipe("pass")
//   senão → volta ao centro com spring.
// Os botões ✕ / ♥ da tela chamam `ref.swipe(direction)`, que faz a MESMA saída.
// onSwipeStart(direction) avisa o início da saída; onSwipe(direction, profile)
// só é chamado quando a animação de saída TERMINA, uma única vez, com o perfil
// deste cartão.
//
// A tela renderiza um cartão por perfil com `key={profile.id}`: cada perfil
// ganha um cartão novo (posição 0,0), sem herdar o estado do anterior.
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  Animated,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../contexts/ThemeContext";

// Teto da altura do cartão em relação à tela (o flex preenche o resto).
export const CARD_SCREEN_RATIO = 0.8;
// Arraste (px) que completa o swipe ao soltar o dedo.
export const SWIPE_THRESHOLD = 110;
// Velocidade (px/ms do PanResponder) de um flick que completa mesmo curto.
export const SWIPE_VELOCITY_THRESHOLD = 0.8;
// O cartão só assume o toque depois de 6 px de arraste horizontal dominante:
// toques e arrastes verticais seguem para os botões do cartão.
export const SWIPE_ACTIVE_OFFSET = 6;
// Quanto do arraste vertical o cartão acompanha.
export const SWIPE_VERTICAL_FACTOR = 0.25;
// Duração (ms) da saída e margem além da borda da tela.
export const SWIPE_EXIT_DURATION_MS = 260;
export const SWIPE_OFFSCREEN_MARGIN = 120;
// Rotação máxima (graus), a mesma do web.
export const SWIPE_MAX_ROTATION = 12;

// O PanResponder deve assumir este movimento? Só arraste horizontal dominante.
export function shouldCaptureSwipe(gesture) {
  const dx = Math.abs(gesture?.dx || 0);
  const dy = Math.abs(gesture?.dy || 0);
  return dx > SWIPE_ACTIVE_OFFSET && dx > dy;
}

// Ao soltar: "like", "pass" ou null (volta ao centro). O flick só conta se o
// arraste residual aponta para o mesmo lado (ida e volta não dispara).
export function resolveSwipe(dx, vx = 0, threshold = SWIPE_THRESHOLD) {
  if (dx >= threshold || (vx >= SWIPE_VELOCITY_THRESHOLD && dx > 0)) return "like";
  if (dx <= -threshold || (vx <= -SWIPE_VELOCITY_THRESHOLD && dx < 0)) return "pass";
  return null;
}

function hasValue(value) {
  return value !== null && value !== undefined && value !== "" && value !== "?";
}

const DiscoveryCard = forwardRef(function DiscoveryCard(
  { profile, style, onSwipe, onSwipeStart, onReportPress, onBlockPress },
  ref
) {
  const { colors } = useTheme();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();

  // Posição do cartão (uma por cartão: a tela troca o cartão a cada perfil).
  const position = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  // Entrada suave do cartão novo.
  const appear = useRef(new Animated.Value(0.96)).current;

  // Refs sempre atualizadas: o PanResponder é criado uma vez e nunca fica
  // preso em closures antigas.
  const isSwipingRef = useRef(false);
  const onSwipeRef = useRef(onSwipe);
  const onSwipeStartRef = useRef(onSwipeStart);
  const profileRef = useRef(profile);
  const widthRef = useRef(windowWidth);
  onSwipeRef.current = onSwipe;
  onSwipeStartRef.current = onSwipeStart;
  profileRef.current = profile;
  widthRef.current = windowWidth;

  useEffect(() => {
    position.setValue({ x: 0, y: 0 });
    isSwipingRef.current = false;
    Animated.spring(appear, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true }).start();
  }, [profile?.id, position, appear]);

  useEffect(
    () => () => {
      position.stopAnimation();
      appear.stopAnimation();
    },
    [position, appear]
  );

  // Saída animada (gesto e botões). Ignora chamadas repetidas durante a saída.
  const flyOutRef = useRef(null);
  flyOutRef.current = (direction) => {
    if (isSwipingRef.current) return false;
    if (direction !== "like" && direction !== "pass") return false;
    isSwipingRef.current = true;
    // A tela trava ações que trocariam de perfil (★) até a saída acabar.
    onSwipeStartRef.current?.(direction);
    // O perfil DESTE cartão vai junto no fim: a tela nunca age sobre outro.
    const swiped = profileRef.current;
    const width = widthRef.current;
    const toX = direction === "like" ? width + SWIPE_OFFSCREEN_MARGIN : -width - SWIPE_OFFSCREEN_MARGIN;
    Animated.timing(position.x, {
      toValue: toX,
      duration: SWIPE_EXIT_DURATION_MS,
      useNativeDriver: true,
    }).start(({ finished }) => {
      // Desmontado no meio (finished = false): não avisa nada.
      if (finished) onSwipeRef.current?.(direction, swiped);
    });
    return true;
  };

  const springBackRef = useRef(null);
  springBackRef.current = () => {
    Animated.spring(position, {
      toValue: { x: 0, y: 0 },
      friction: 6,
      tension: 70,
      useNativeDriver: true,
    }).start();
  };

  useImperativeHandle(ref, () => ({ swipe: (direction) => flyOutRef.current(direction) }), []);

  const panResponder = useRef(
    PanResponder.create({
      // Toque simples fica com os botões do cartão; só o arraste é do cartão.
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) => !isSwipingRef.current && shouldCaptureSwipe(g),
      // Captura também quando o dedo começou em um botão do cartão.
      onMoveShouldSetPanResponderCapture: (_e, g) => !isSwipingRef.current && shouldCaptureSwipe(g),
      onPanResponderGrant: () => {
        position.stopAnimation();
      },
      onPanResponderMove: (_e, g) => {
        if (isSwipingRef.current) return;
        position.setValue({ x: g.dx, y: g.dy * SWIPE_VERTICAL_FACTOR });
      },
      onPanResponderRelease: (_e, g) => {
        if (isSwipingRef.current) return;
        const direction = resolveSwipe(g.dx, g.vx);
        if (direction) flyOutRef.current(direction);
        else springBackRef.current();
      },
      // Outro responder (ex.: sistema) tomou o toque: volta ao centro.
      onPanResponderTerminate: () => {
        if (!isSwipingRef.current) springBackRef.current();
      },
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  if (!profile) return null;

  const rotate = position.x.interpolate({
    inputRange: [-windowWidth, 0, windowWidth],
    outputRange: [`-${SWIPE_MAX_ROTATION}deg`, "0deg", `${SWIPE_MAX_ROTATION}deg`],
    extrapolate: "clamp",
  });
  const likeOpacity = position.x.interpolate({
    inputRange: [0, SWIPE_THRESHOLD],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  const passOpacity = position.x.interpolate({
    inputRange: [-SWIPE_THRESHOLD, 0],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });

  const place = [profile.neighborhood, profile.city].filter(hasValue).join(", ");
  const showAge = hasValue(profile.age);

  return (
    <Animated.View
      testID="discovery-card"
      {...panResponder.panHandlers}
      style={[
        styles.card,
        { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        { flex: 1, width: "100%", maxHeight: Math.round(windowHeight * CARD_SCREEN_RATIO) },
        style,
        {
          transform: [
            { translateX: position.x },
            { translateY: position.y },
            { rotate },
            { scale: appear },
          ],
        },
      ]}
    >
      {/* View + Image em vez do ImageBackground (depreciado no RN 0.88). */}
      <View style={styles.fill}>
        <Image
          testID="discovery-card-image"
          source={{ uri: profile.photo }}
          resizeMode="cover"
          style={[StyleSheet.absoluteFill, styles.image]}
        />
        <LinearGradient
          colors={["rgba(0,0,0,0.35)", "transparent"]}
          style={styles.topShade}
          pointerEvents="none"
        />

        {profile.kindLabel ? (
          <BlurView intensity={30} tint="light" style={styles.badge}>
            <Ionicons name="people" size={16} color="#6D1BC7" />
            <Text style={styles.badgeText}>{profile.kindLabel}</Text>
          </BlurView>
        ) : null}

        {/* Ações do perfil, lado a lado (antes ficavam uma em cima da outra). */}
        <View style={styles.cornerActions}>
          <TouchableOpacity
            testID="btn-report-profile"
            style={styles.cornerButton}
            onPress={onReportPress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Denunciar perfil"
          >
            <Ionicons name="flag-outline" size={18} color="#fff" />
          </TouchableOpacity>
          {onBlockPress ? (
            <TouchableOpacity
              testID="btn-block-profile"
              style={[styles.cornerButton, styles.blockButton]}
              onPress={onBlockPress}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Bloquear usuário"
            >
              <Ionicons name="ban" size={18} color="#fff" />
            </TouchableOpacity>
          ) : null}
        </View>

        <LinearGradient
          testID="discovery-shade"
          colors={["transparent", "rgba(0,0,0,0.85)"]}
          style={styles.shade}
          pointerEvents="none"
        />

        {/* Selos do gesto: pointerEvents="none" para não roubar o toque. */}
        <Animated.View
          style={[styles.stamp, styles.stampLike, { opacity: likeOpacity }]}
          pointerEvents="none"
          testID="discovery-stamp-like"
        >
          <Text style={[styles.stampText, styles.stampLikeText]}>CURTI</Text>
        </Animated.View>
        <Animated.View
          style={[styles.stamp, styles.stampPass, { opacity: passOpacity }]}
          pointerEvents="none"
          testID="discovery-stamp-pass"
        >
          <Text style={[styles.stampText, styles.stampPassText]}>PASSAR</Text>
        </Animated.View>

        <View style={styles.footer} pointerEvents="none">
          <Text testID="discovery-name" style={styles.name} numberOfLines={2}>
            {profile.name}
            {showAge ? `, ${profile.age}` : ""}
          </Text>
          {place ? (
            <View style={styles.row}>
              <Ionicons name="location-outline" size={15} color="rgba(255,255,255,0.9)" />
              <Text style={styles.rowText} numberOfLines={1}>{place}</Text>
            </View>
          ) : null}
          {hasValue(profile.distance) ? (
            <View style={styles.row}>
              <Ionicons name="navigate-outline" size={15} color="rgba(255,255,255,0.9)" />
              <Text style={styles.rowText} numberOfLines={1}>{profile.distance}</Text>
            </View>
          ) : null}
          {hasValue(profile.bio) ? (
            <Text testID="discovery-bio" style={styles.bio} numberOfLines={2}>
              {profile.bio}
            </Text>
          ) : null}
        </View>
      </View>
    </Animated.View>
  );
});

export default DiscoveryCard;

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  image: { borderRadius: 24 },
  fill: { flex: 1 },
  topShade: { position: "absolute", left: 0, right: 0, top: 0, height: 110 },
  badge: {
    position: "absolute",
    top: 16,
    left: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.65)",
  },
  badgeText: { fontSize: 13, fontWeight: "700", color: "#6D1BC7" },
  cornerActions: {
    position: "absolute",
    top: 14,
    right: 14,
    zIndex: 2,
    flexDirection: "row",
    columnGap: 8,
  },
  cornerButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
    backgroundColor: "rgba(13,13,15,0.45)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.35)",
  },
  blockButton: { backgroundColor: "rgba(231,76,60,0.55)" },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "45%" },
  footer: { position: "absolute", left: 20, right: 20, bottom: 22, rowGap: 6 },
  name: {
    fontSize: 30,
    fontWeight: "800",
    color: "#fff",
    textShadowColor: "rgba(0,0,0,0.35)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  row: { flexDirection: "row", alignItems: "center", columnGap: 6 },
  rowText: { flexShrink: 1, fontSize: 15, color: "rgba(255,255,255,0.92)" },
  bio: { fontSize: 14, lineHeight: 19, color: "rgba(255,255,255,0.85)" },
  // Selos CURTI / PASSAR do gesto.
  stamp: {
    position: "absolute",
    top: 70,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 3,
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  stampLike: { left: 18, borderColor: "#12B76A", transform: [{ rotate: "-14deg" }] },
  stampLikeText: { color: "#12B76A" },
  stampPass: { right: 18, borderColor: "#F04438", transform: [{ rotate: "14deg" }] },
  stampPassText: { color: "#F04438" },
  stampText: { fontSize: 22, fontWeight: "900", letterSpacing: 1 },
});
