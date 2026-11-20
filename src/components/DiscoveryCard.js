// src/components/DiscoveryCard.js
// T029 — cartão da tela de Descoberta: a foto do perfil (ImageBackground)
// ocupa o espaço disponível da área do cartão, com teto de ~80% da altura da
// tela, com gradiente escuro na base, exibindo nome, idade, localização e
// distância com excelência visual — sem nunca cobrir topBar ou barra de ações.
// T032 — gesto de swipe com react-native-gesture-handler + Reanimated: o
// arraste move/rotaciona o cartão com animação fluida e, ao ultrapassar o
// threshold (ou com um flick rápido), aciona o MESMO callback de ação dos
// botões Like/Pass da Discovery via `onSwipe(direction)`.
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import {
  View,
  Text,
  ImageBackground,
  StyleSheet,
  TouchableOpacity,
  Alert,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../contexts/ThemeContext";
import { BlurView } from "expo-blur";
import { Ionicons } from "@expo/vector-icons";

// Fração da altura da tela ocupada pelo cartão (T029).
export const CARD_SCREEN_RATIO = 0.8;
// Fração da largura da tela que o arraste precisa atingir para completar o
// swipe (T032) — 30% é o padrão de apps de relacionamento.
export const SWIPE_SCREEN_RATIO = 0.3;
// Velocidade (px/s) mínima de um "flick" rápido que completa o swipe mesmo
// com deslocamento curto (T032).
export const SWIPE_VELOCITY_THRESHOLD = 700;
// Duração (ms) da animação que manda o cartão pra fora da tela. O baralho só
// avança DEPOIS dela (onSwipe é chamado no fim), para o próximo perfil nunca
// aparecer "voando" dentro do cartão que está saindo.
export const SWIPE_EXIT_DURATION_MS = 260;
// Mantido por compatibilidade (o reset agora acontece ao trocar de perfil).
export const SWIPE_RESET_DELAY_MS = 280;
// Rotação máxima (graus) — a mesma do web.
export const SWIPE_MAX_ROTATION = 12;
// Pilha: cada nível abaixo do topo encolhe 5% e desce 10 px.
export const STACK_SCALE_STEP = 0.05;
export const STACK_OFFSET_Y = 10;
// O Pan só assume o toque depois de 8 px de arraste horizontal; um arraste
// vertical maior que isso antes (rolar / tocar) libera o toque para os filhos.
export const SWIPE_ACTIVE_OFFSET = 8;
export const SWIPE_FAIL_OFFSET_Y = 24;
const SPRING_BACK = { damping: 20, stiffness: 180 };

// T032 — decide se o arraste completa o swipe: "like" (para a direita),
// "pass" (para a esquerda) ou null (volta ao centro com spring). A velocidade
// só completa quando o arraste residual aponta para o mesmo lado, evitando
// gatilho invertido em gestos de ida e volta. A diretiva "worklet" é o que
// permite rodar dentro do onEnd na UI thread (e continua chamável do JS/Jest).
export function resolveSwipe(translationX, velocityX, threshold) {
  "worklet";
  const flickRight = velocityX >= SWIPE_VELOCITY_THRESHOLD && translationX >= 0;
  const flickLeft = velocityX <= -SWIPE_VELOCITY_THRESHOLD && translationX <= 0;
  if (translationX >= threshold || flickRight) return "like";
  if (-translationX >= threshold || flickLeft) return "pass";
  return null;
}

// `ref.swipe("like" | "pass")`: os botões ♥ / X fazem a MESMA saída animada
// do gesto (o cartão voa para o lado e só então o baralho avança).
// Pilha (Descoberta): `depth` é a posição do cartão no baralho (0 = topo,
// 1 = o próximo, 2 = o seguinte). Só o topo recebe toque e gesto; os de trás
// ficam menores (5% por nível) e crescem conforme o topo é arrastado, lendo o
// arraste do topo em `stackDragX` (shared value da tela). Quando o topo sai, o
// próximo já está em tamanho cheio e vira o topo SEM remontar (mesma key), então
// foto, nome e idade já estão desenhados: nada pisca.
const DiscoveryCard = forwardRef(function DiscoveryCard(
  { profile, style, onSwipe, onReportPress, onBlockPress, depth = 0, stackDragX },
  ref
) {
  const isTop = depth === 0;
  // testIDs dos cartões de trás ganham sufixo: o topo continua único nos testes.
  const tid = (id) => (isTop ? id : `${id}-${depth}`);
  // Só o fundo/borda do card dependem do tema; o texto fica sobre a foto
  // (sombra escura), então mantém cores fixas nos dois modos.
  const { colors } = useTheme();
  const themedCard = { backgroundColor: colors.surfaceMuted, borderColor: colors.border };
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const swipeThreshold = Math.round(windowWidth * SWIPE_SCREEN_RATIO);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  // Posição do cartão quando o dedo pousou (o arraste soma a partir dela).
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  // true enquanto o cartão sai da tela: ignora novos gestos e toques.
  const exiting = useSharedValue(false);
  const onSwipeRef = useRef(onSwipe);
  const exitTimer = useRef(null);
  onSwipeRef.current = onSwipe;

  // O topo publica o próprio arraste para a pilha (os cartões de trás crescem
  // com ele). Ao virar topo, publica a posição atual (0) e zera o crescimento.
  useAnimatedReaction(
    () => translateX.value,
    (x) => {
      if (isTop && stackDragX) stackDragX.value = x;
    },
    [isTop, stackDragX]
  );

  useEffect(() => () => clearTimeout(exitTimer.current), []);

  // Avisa a tela só quando o cartão já saiu (timer no JS: chamar runOnJS no
  // callback de fim do withTiming é um bug conhecido do Worklets no Android).
  // Estável (só usa refs): o gesto memoizado abaixo pode guardá-la.
  const finishExit = useCallback((direction) => {
    clearTimeout(exitTimer.current);
    exitTimer.current = setTimeout(() => onSwipeRef.current?.(direction), SWIPE_EXIT_DURATION_MS);
  }, []);

  function flyOut(direction) {
    if (!isTop || exiting.value) return;
    exiting.value = true;
    const offScreen = direction === "like" ? windowWidth * 1.4 : -windowWidth * 1.4;
    translateX.value = withTiming(offScreen, { duration: SWIPE_EXIT_DURATION_MS });
    translateY.value = withTiming(translateY.value + 30, { duration: SWIPE_EXIT_DURATION_MS });
    finishExit(direction);
  }

  useImperativeHandle(ref, () => ({ swipe: flyOut }));

  // T032 — gesto Pan: o arraste segue o dedo (com deslocamento vertical
  // suave); no fim, resolveSwipe decide entre completar (anima o cartão para
  // fora da tela e chama onSwipe na JS thread) ou voltar ao centro com spring.
  //
  // - Memoizado: antes o gesto era recriado a cada render da tela (ex.: o
  //   contexto de auth atualizando o avatar). Um re-attach no meio do arraste
  //   podia perder o onEnd e deixar o cartão parado fora do centro.
  // - activeOffsetX / failOffsetY: só assume o toque com arraste horizontal
  //   (> 8 px) dominante; toques curtos seguem para os botões do cartão.
  // - startX/startY: pegar o cartão enquanto ele volta com spring continua de
  //   onde ele está (sem "pulo" para o dedo).
  // - onFinalize: se o gesto for cancelado (sem onEnd), o cartão volta ao centro.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(isTop)
        .activeOffsetX([-SWIPE_ACTIVE_OFFSET, SWIPE_ACTIVE_OFFSET])
        .failOffsetY([-SWIPE_FAIL_OFFSET_Y, SWIPE_FAIL_OFFSET_Y])
        .onStart(() => {
          cancelAnimation(translateX);
          cancelAnimation(translateY);
          startX.value = translateX.value;
          startY.value = translateY.value;
        })
        .onUpdate((e) => {
          if (exiting.value) return;
          translateX.value = startX.value + e.translationX;
          translateY.value = startY.value + e.translationY * 0.35;
        })
        .onEnd((e) => {
          if (exiting.value) return;
          const direction = resolveSwipe(translateX.value, e.velocityX, swipeThreshold);
          if (!direction) {
            translateX.value = withSpring(0, SPRING_BACK);
            translateY.value = withSpring(0, SPRING_BACK);
            return;
          }
          exiting.value = true;
          const offScreen = direction === "like" ? windowWidth * 1.4 : -windowWidth * 1.4;
          translateX.value = withTiming(offScreen, { duration: SWIPE_EXIT_DURATION_MS });
          translateY.value = withTiming(translateY.value + 30, { duration: SWIPE_EXIT_DURATION_MS });
          // Avisa o JS AGORA (nunca no callback de fim do withTiming: bug do
          // Worklets 0.10.0 no Android/New Architecture, reanimated#9786); o JS
          // espera a saída terminar antes de chamar onSwipe (finishExit).
          runOnJS(finishExit)(direction);
        })
        .onFinalize((_e, success) => {
          if (success || exiting.value) return;
          if (translateX.value !== 0 || translateY.value !== 0) {
            translateX.value = withSpring(0, SPRING_BACK);
            translateY.value = withSpring(0, SPRING_BACK);
          }
        }),
    [isTop, swipeThreshold, windowWidth, finishExit, translateX, translateY, startX, startY, exiting]
  );

  // Rotação proporcional ao arraste (até ±12°) dá o "peso" visual do gesto.
  // Cartões de trás: cada nível encolhe 5% e desce 10 px; o arraste do topo
  // (0 → threshold) os leva até o nível de cima (0,95 → 1 para o próximo).
  const animatedStyle = useAnimatedStyle(() => {
    let level = 0;
    if (depth > 0) {
      const drag = stackDragX ? Math.abs(stackDragX.value) : 0;
      level = Math.max(depth - Math.min(drag / swipeThreshold, 1), 0);
    }
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value + level * STACK_OFFSET_Y },
        { rotate: `${interpolate(translateX.value, [-windowWidth, 0, windowWidth], [-SWIPE_MAX_ROTATION, 0, SWIPE_MAX_ROTATION])}deg` },
        { scale: 1 - level * STACK_SCALE_STEP },
      ],
    };
  });

  // Selos CURTI/PASSAR surgem conforme o arraste se aproxima do threshold.
  const likeStampStyle = useAnimatedStyle(() => ({
    opacity: Math.min(Math.max(translateX.value / swipeThreshold, 0), 1),
  }));
  const passStampStyle = useAnimatedStyle(() => ({
    opacity: Math.min(Math.max(-translateX.value / swipeThreshold, 0), 1),
  }));

  if (!profile) return null;

  return (
    // O Animated.View É o cartão (layout + testID + transformações do
    // gesto): o ImageBackground do RN repassa o testID somente para o Image
    // interno, então o container de layout precisa existir por conta própria.
    // O flex faz o cartão preencher exatamente o espaço livre da Discovery
    // (nunca cobre a topBar com avatar e filtros nem a barra de ações) e o
    // maxHeight numérico limita a 80% da tela (T029). O GestureDetector não
    // cria view — só attacha o gesto no filho único — então o layout
    // continua idêntico; e animar o próprio cartão (um wrapper interno
    // seria recortado pelo overflow: hidden) deixa a saída visível (T032).
    <GestureDetector gesture={pan}>
      <Animated.View
        testID={tid("discovery-card")}
        // Topo no topo absoluto (zIndex + elevation no Android) e o único que
        // recebe toque; os de trás nem aparecem para o leitor de tela.
        pointerEvents={isTop ? "auto" : "none"}
        importantForAccessibility={isTop ? "auto" : "no-hide-descendants"}
        accessibilityElementsHidden={!isTop}
        style={[styles.card, themedCard, { flex: 1, maxHeight: Math.round(windowHeight * CARD_SCREEN_RATIO) }, style, animatedStyle]}
      >
        <ImageBackground
          testID={tid("discovery-card-image")}
          source={{ uri: profile.photo }}
          imageStyle={styles.image}
          resizeMode="cover"
          style={styles.fill}
        >
          <TouchableOpacity
            testID={tid("btn-report-profile")}
            style={styles.optionsButton}
            onPress={onReportPress}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Denunciar perfil"
          >
            <Ionicons name="alert-circle" size={22} color="#fff" />
          </TouchableOpacity>

          {onBlockPress ? (
            <TouchableOpacity
              testID={tid("btn-block-profile")}
              style={[styles.optionsButton, { backgroundColor: "rgba(231,76,60,0.45)" }]}
              onPress={onBlockPress}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Bloquear usuário"
            >
              <Ionicons name="ban" size={22} color="#fff" />
            </TouchableOpacity>
          ) : null}

          {profile.kindLabel ? (
            <BlurView intensity={30} tint="light" style={styles.badge}>
              <Ionicons name="people" size={16} color="#6D1BC7" />
              <Text style={styles.badgeText}>{profile.kindLabel}</Text>
            </BlurView>
          ) : null}

          <LinearGradient testID={tid("discovery-shade")} colors={["transparent", "rgba(0,0,0,0.85)"]} style={styles.shade} />

          {/* Selos do gesto (T032) — pointerEvents="none" para não roubar o toque. */}
          <Animated.View style={[styles.stamp, styles.stampLike, likeStampStyle]} pointerEvents="none" testID={tid("discovery-stamp-like")}>
            <Text style={[styles.stampText, styles.stampLikeText]}>CURTI</Text>
          </Animated.View>
          <Animated.View style={[styles.stamp, styles.stampPass, passStampStyle]} pointerEvents="none" testID={tid("discovery-stamp-pass")}>
            <Text style={[styles.stampText, styles.stampPassText]}>PASSAR</Text>
          </Animated.View>

          <View style={styles.footer}>
            <Text testID={tid("discovery-name")} style={styles.name}>
              {profile.name}, {profile.age}
            </Text>
            <Text style={styles.loc}>Mora em {profile.neighborhood}, {profile.city}</Text>
            <Text style={styles.dist}>{profile.distance}</Text>
          </View>
        </ImageBackground>
      </Animated.View>
    </GestureDetector>
  );
});

export default DiscoveryCard;

const styles = StyleSheet.create({
  card: {
    width: "100%",
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  image: { borderRadius: 24 },
  fill: { flex: 1 },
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
  optionsButton: {
    position: "absolute",
    top: 16,
    right: 16,
    zIndex: 2,
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
    backgroundColor: "rgba(13,13,15,0.48)",
  },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 220 },
  footer: { position: "absolute", left: 18, right: 18, bottom: 18 },
  name: { fontSize: 28, fontWeight: "800", color: "#fff" },
  loc: { marginTop: 4, fontSize: 15, color: "rgba(255,255,255,0.92)" },
  dist: { fontSize: 14, color: "rgba(255,255,255,0.82)" },
  // Selos CURTIR/PASSAR do gesto de swipe (T032)
  stamp: {
    position: "absolute",
    top: 22,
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
