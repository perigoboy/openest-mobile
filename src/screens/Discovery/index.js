// Discovery — integração do Discovery Engine (T030), no visual do tema
// claro/escuro (sem o fundo em degradê nem os botões de vidro):
// o baralho vem de GET /api/users/buscar (serviço src/services/discovery.js),
// que já respeita os filtros do backend e exclui perfis já interagidos.
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Avatar, DiscoveryCard, Loader } from "../../components";
import { useAuth } from "../../contexts/AuthContext";
import { DEFAULT_PREFERENCES, loadPreferences } from "../../services/searchPreferences";
import { fetchCompatibleProfiles } from "../../services/discovery";
import { isAlreadyProcessedError, likeProfileWithMatch, passProfile } from "../../services/interactions";
import MatchCelebrationModal from "../../components/MatchCelebrationModal";
import { SUPER_COLOR, SUPER_QUOTA_PADRAO, avisoLimiteSuper, fetchSuperQuota, superLikeUser } from "../../services/likes";
import { CARD_SCREEN_RATIO } from "../../components/DiscoveryCard";
import { distanceKm } from "../../services/userLocation";
import { fetchMyProfile } from "../../services/profile";
import { resolveMediaUrl } from "../../utils/mediaUrl";
import { REPORT_REASONS, submitReport } from "../../services/moderation";
import { blockUser } from "../../services/block";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";
import { tapLight, tapMedium } from "../../utils/haptics";

function distanceToKm(profile, userLocation) {
  if (profile?.latitude != null && profile?.longitude != null && userLocation) {
    const km = distanceKm(userLocation, { latitude: profile.latitude, longitude: profile.longitude });
    if (Number.isFinite(km)) return km;
  }
  const raw = String(profile?.distance || "").replace(",", ".");
  const match = raw.match(/([\d.]+)/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

function matchesGender(profile, gender) {
  if (!gender || gender === "all") return true;
  if (gender === "women") return profile.kind === "single";
  if (gender === "men") return profile.kind === "single";
  if (gender === "couples") return profile.kind === "couple";
  if (gender === "groups") return profile.kind === "group";
  return true;
}

export function applyPreferences(profiles, prefs, userLocation) {
  const active = { ...DEFAULT_PREFERENCES, ...(prefs || {}) };
  return (profiles || []).filter((p) => {
    const age = Number(p.age);
    if (!Number.isFinite(age) || age < active.minAge || age > active.maxAge) return false;
    if (distanceToKm(p, userLocation) > active.maxDistanceKm) return false;
    return matchesGender(p, active.gender);
  });
}

function shortFilterLabel(prefs) {
  if (prefs.gender !== "all" || prefs.minAge !== 18 || prefs.maxAge !== 35) return "Filtros";
  if (prefs.maxDistanceKm < 500) return `${String(prefs.maxDistanceKm).replace(".", ",")} km`;
  return "Perto de mim";
}

export default function Discovery({ navigation }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user, updateUser } = useAuth();
  const [index, setIndex] = useState(0);
  const [prefs, setPrefs] = useState(DEFAULT_PREFERENCES);
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState(null);
  const [reportDescription, setReportDescription] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);
  const hiddenProfileIds = useRef(new Set());
  // T030 — baralho vindo da API (Discovery Engine). O backend já aplica os
  // filtros de idade/status/interesses e exclui perfis já interagidos.
  const [deck, setDeck] = useState([]);
  const [loading, setLoading] = useState(true);
  const [matchProfile, setMatchProfile] = useState(null);
  // Super Match (★): cota de 2 a cada 24h, perfis marcados como ★ antes da
  // saída do cartão e o aviso no tema ("Super Match enviado!" / limite).
  const [superQuota, setSuperQuota] = useState(SUPER_QUOTA_PADRAO);
  const [aviso, setAviso] = useState(null); // { texto, tipo: "super" | "limite" }
  const avisoTimer = useRef(null);
  const superIds = useRef(new Set());
  // Trava contra duplo disparo: true do toque em ♥/X até o cartão sair e o
  // baralho avançar (o gesto tem a própria trava no cartão).
  const isSwipingRef = useRef(false);
  // Perfis já curtidos/passados nesta sessão: nunca voltam ao baralho, nem se
  // a lista for recarregada antes de a API registrar a interação.
  const processedIds = useRef(new Set());
  // Requisições em andamento por perfil (evita curtir o mesmo perfil 2x).
  const pendingIds = useRef(new Set());
  // Cartão atual: os botões ♥ / X disparam a mesma saída animada do gesto.
  const cardRef = useRef(null);
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  // No celular não cabem 3 botões + a pílula com texto sem cobrir o logo do
  // centro: a pílula de filtros vira só o ícone (com um ponto se há filtro
  // ativo). Em telas largas (tablet) continua com o texto.
  const filtroCompacto = windowWidth < 520;
  // Ponto no botão compacto: algum filtro diferente do padrão (idade, distância, gênero).
  const filtroAtivo = Object.keys(DEFAULT_PREFERENCES).some((k) => prefs?.[k] !== DEFAULT_PREFERENCES[k]);
  const userPhoto = Array.isArray(user?.photos)
    ? user.photos.find((photo) => typeof photo === "string" && photo.startsWith("http"))
    : null;
  // Foto principal do usuário logado (Cloudinary) para o avatar do topo.
  // Sem foto → o Avatar mostra as iniciais do nome (nunca foto de teste fixa).
  const myAvatarUri =
    resolveMediaUrl(userPhoto || (typeof user?.foto_url === "string" ? user.foto_url : null)) || undefined;
  const visibleDeck = deck.filter(
    (item) => !hiddenProfileIds.current.has(item.id)
  );
  const profile = visibleDeck[index] || null;
  // Só o perfil atual é renderizado; o próximo apenas tem a foto pré-carregada
  // para aparecer na hora em que o atual sai.
  const nextPhoto = visibleDeck[index + 1]?.photo || null;
  // Sempre o perfil do render mais recente (callbacks do cartão/timers).
  const profileRef = useRef(profile);
  profileRef.current = profile;
  // Cartão novo na tela → libera os botões de novo.
  useEffect(() => {
    isSwipingRef.current = false;
  }, [profile?.id]);

  useEffect(() => {
    if (nextPhoto && typeof Image.prefetch === "function") {
      Promise.resolve()
        .then(() => Image.prefetch(nextPhoto))
        .catch(() => {});
    }
  }, [nextPhoto]);

  // Busca os perfis compatíveis na API e reseta o baralho para o 1º card.
  const loadProfiles = useCallback(async (currentPrefs) => {
    setLoading(true);
    try {
      const { profiles } = await fetchCompatibleProfiles(currentPrefs);
      setDeck(
        profiles.filter(
          (item) => !hiddenProfileIds.current.has(item.id) && !processedIds.current.has(item.id)
        )
      );
      setIndex(0);
    } catch (error) {
      console.error("Erro ao buscar perfis compatíveis:", error?.response?.status, error?.response?.data || error?.message);
      setDeck([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Hidrata o contexto com o perfil real (foto do Cloudinary) ao abrir a
  // Descoberta, para o avatar do topo não depender de visitar o Perfil antes.
  useEffect(() => {
    let active = true;
    fetchMyProfile()
      .then((data) => {
        if (!active || !data) return;
        const photos = Array.isArray(data.photos) ? data.photos : [];
        updateUser?.({ name: data.name, foto_url: data.foto_url, photos });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [updateUser]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const saved = await loadPreferences();
      if (!mounted) return;
      setPrefs(saved);
      loadProfiles(saved);
    })();
    // Recarrega ao voltar dos Filtros (quando hÃ¡ listener de foco).
    const unsubscribe =
      navigation && typeof navigation.addListener === "function"
        ? navigation.addListener("focus", async () => {
            const saved = await loadPreferences();
            if (mounted) {
              setPrefs(saved);
              loadProfiles(saved);
            }
          })
        : undefined;
    return () => {
      mounted = false;
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [loadProfiles]);

  function openFilters() {
    if (navigation && typeof navigation.navigate === "function") {
      navigation.navigate("SearchPreferences", {
        initial: prefs,
        onApply: (clean) => {
          setPrefs(clean);
          loadProfiles(clean);
        },
      });
    }
  }

  // Avatar do próprio usuário (topo) → tela de Configurações (tab "Settings").
  function openSettings() {
    if (navigation && typeof navigation.navigate === "function") {
      navigation.navigate("Settings");
    }
  }

  function next() {
    setIndex((i) => i + 1);
  }

  // Curtida em segundo plano: o cartão já saiu e o próximo já está na tela
  // (antes o baralho esperava a resposta da API, e o cartão ficava "preso"
  // fora da tela durante a requisição). O match abre o modal quando chegar.
  async function registerLike(target) {
    if (pendingIds.current.has(target.id)) return;
    pendingIds.current.add(target.id);
    const ehSuper = superIds.current.has(target.id);
    superIds.current.delete(target.id);
    try {
      if (ehSuper) {
        const r = await superLikeUser(target.id);
        if (r?.superQuota) setSuperQuota((q) => ({ ...q, ...r.superQuota }));
        if (r?.matched) {
          setMatchProfile({ ...target, conversationId: r.conversationId ?? r.match?.conversationId ?? null, isSuperMatch: true });
        }
        return;
      }
      const { match, conversationId } = await likeProfileWithMatch(target.id);
      if (match) setMatchProfile({ ...target, conversationId });
    } catch (error) {
      // ★ recusado pelo servidor (cota acabou em outro aparelho): atualiza o
      // contador e avisa no tema do app.
      if (ehSuper && error?.response?.status === 429) {
        const dados = error.response.data || {};
        setSuperQuota((q) => ({ ...q, ...(dados.superQuota || {}), remaining: 0, nextResetAt: dados.nextResetAt ?? q.nextResetAt }));
        mostrarAviso(avisoLimiteSuper(dados.nextResetAt), "limite");
        return;
      }
      // "Você já curtiu este perfil." → já processado; 404 → o perfil foi
      // excluído. Nos dois casos só segue (console.error abriria a tela
      // vermelha do LogBox no Expo).
      if (isAlreadyProcessedError(error) || error?.response?.status === 404) return;
      console.warn("Erro ao registrar curtida:", error?.response?.status, error?.response?.data || error?.message);
      Alert.alert("Não foi possível curtir", "Tente novamente em instantes.");
    } finally {
      pendingIds.current.delete(target.id);
    }
  }

  const carregarCotaSuper = useCallback(() => {
    fetchSuperQuota()
      .then((cota) => setSuperQuota(cota))
      .catch(() => {});
  }, []);

  useEffect(() => {
    carregarCotaSuper();
    const off = navigation?.addListener?.("focus", carregarCotaSuper);
    return () => {
      if (typeof off === "function") off();
      clearTimeout(avisoTimer.current);
    };
  }, [carregarCotaSuper, navigation]);

  function mostrarAviso(texto, tipo) {
    clearTimeout(avisoTimer.current);
    setAviso({ texto, tipo });
    avisoTimer.current = setTimeout(() => setAviso(null), tipo === "limite" ? 4500 : 2200);
  }

  // ★: com cota, marca o perfil como Super Match e faz a mesma saída do ♥;
  // sem cota, avisa quanto falta para recarregar (sem Alert nativo).
  function enviarSuperMatch() {
    // Durante a saída de um cartão (♥/✕ ou arraste), trocar de perfil
    // desmontaria o cartão e perderia a curtida/o passe.
    if (isSwipingRef.current || !profile) return;
    if (superQuota.remaining <= 0) {
      tapLight();
      mostrarAviso(avisoLimiteSuper(superQuota.nextResetAt), "limite");
      return;
    }
    tapMedium();
    superIds.current.add(profile.id);
    setSuperQuota((q) => ({ ...q, used: q.used + 1, remaining: Math.max(0, q.remaining - 1) }));
    mostrarAviso("Super Match enviado! ★", "super");
    swipeWithButton("like");
  }

  // Passar fica registrado na API (como no web) e o perfil não volta.
  async function registerPass(target) {
    if (pendingIds.current.has(target.id)) return;
    pendingIds.current.add(target.id);
    try {
      await passProfile(target.id);
    } catch (error) {
      if (!isAlreadyProcessedError(error) && error?.response?.status !== 404) {
        console.warn("Erro ao passar perfil:", error?.response?.status, error?.response?.data || error?.message);
      }
    } finally {
      pendingIds.current.delete(target.id);
    }
  }

  // Chamado quando o cartão JÁ saiu da tela (gesto ou botões): avança o
  // baralho na hora e registra a interação em seguida.
  function handleCardSwipe(direction, swipedProfile) {
    const current = profileRef.current;
    const target = swipedProfile || current;
    // Aviso atrasado de um cartão que já não é o atual (ex.: o perfil foi
    // bloqueado no meio): ignora, para nunca curtir/passar o perfil errado.
    if (!target || !current || target.id !== current.id) return;
    isSwipingRef.current = false;
    if (processedIds.current.has(target.id)) return;
    processedIds.current.add(target.id);
    next();
    if (direction === "like") registerLike(target);
    else registerPass(target);
  }

  // Botões: animam o cartão para o lado antes de trocar de perfil. Sem o
  // cartão montado (ex.: carregando), cai direto na ação.
  function swipeWithButton(direction) {
    if (isSwipingRef.current || !profile) return;
    isSwipingRef.current = true;
    if (cardRef.current?.swipe) cardRef.current.swipe(direction);
    else handleCardSwipe(direction);
  }

  // O baralho já avançou quando o match chega: fechar só esconde o modal.
  function dismissMatch() {
    setMatchProfile(null);
  }

  function openMatchChat() {
    if (navigation && typeof navigation.navigate === "function" && matchProfile) {
      navigation.navigate("Chat", {
        conversationId: matchProfile.conversationId ?? undefined,
        contact: { id: matchProfile.id, name: matchProfile.name, avatar: matchProfile.photo || null },
      });
    }
    dismissMatch();
  }

  function openReportModal(targetProfile) {
    setReportTarget(targetProfile);
    setReportReason(null);
    setReportDescription("");
  }

  function closeReportModal() {
    if (submittingReport) return;
    setReportTarget(null);
    setReportReason(null);
    setReportDescription("");
  }

  async function handleSubmitReport() {
    if (!reportTarget || !reportReason || submittingReport) return;

    setSubmittingReport(true);
    try {
      await submitReport(
        reportTarget.id,
        reportReason,
        reportDescription.trim()
      );

      hiddenProfileIds.current.add(reportTarget.id);
      setDeck((currentDeck) => [...currentDeck]);
      setReportTarget(null);
      setReportReason(null);
      setReportDescription("");
      Alert.alert(
        "Denúncia enviada",
        "Obrigado por nos avisar. Este perfil não será mais exibido para você."
      );
    } catch (error) {
      console.error(
        "Erro ao enviar denúncia:",
        error?.response?.status,
        error?.response?.data || error?.message
      );
      Alert.alert(
        "Não foi possível denunciar",
        error?.response?.data?.error ||
          "Tente novamente em alguns instantes."
      );
    } finally {
      setSubmittingReport(false);
    }
  }

  // T037 — Bloquear usuário: dispara POST /api/bloquear e remove o perfil
  // do baralho local imediatamente (critério de aceite: não aparece mais em
  // nenhuma tela do app).
  async function handleBlockUser(targetProfile) {
    try {
      await blockUser(targetProfile.id);
      hiddenProfileIds.current.add(targetProfile.id);
      setDeck((currentDeck) => [...currentDeck]);
      Alert.alert(
        "Usuário bloqueado",
        "Este perfil não será mais exibido para você."
      );
    } catch (error) {
      console.error("Erro ao bloquear usuário:", error);
      Alert.alert(
        "Não foi possível bloquear",
        error?.response?.data?.error || "Tente novamente em alguns instantes."
      );
    }
  }

  return (
    <View style={styles.bg}>
      <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
        <View style={styles.topBar}>
          <TouchableOpacity
            testID="btn-my-avatar"
            style={styles.avatarRing}
            onPress={openSettings}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Abrir configurações"
          >
            <Avatar uri={myAvatarUri} name={user?.name} size={38} />
          </TouchableOpacity>
          <View style={styles.brandCenter} pointerEvents="none">
            <Image testID="discovery-brand" source={require("../../../assets/logo-chama.png")} style={styles.brandLogo} resizeMode="contain" />
          </View>
          <View style={styles.topRight} testID="discovery-top-actions">
            <TouchableOpacity
              testID="btn-encontros"
              style={styles.iconButton}
              onPress={() => navigation?.navigate?.("Encontros")}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Abrir meus encontros"
            >
              <Ionicons name="calendar-outline" size={19} color={colors.textPrimary} />
            </TouchableOpacity>
            {/* Comunidades: ao lado do calendário (a barra inferior segue com 5 abas). */}
            <TouchableOpacity
              testID="btn-communities"
              style={styles.iconButton}
              onPress={() => navigation?.navigate?.("Communities", { from: "Discovery" })}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Abrir comunidades"
            >
              <Ionicons name="people-outline" size={19} color={colors.textPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              testID="btn-filters"
              style={filtroCompacto ? styles.iconButton : styles.pill}
              onPress={openFilters}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Abrir filtros de busca"
              accessibilityHint={shortFilterLabel(prefs)}
            >
              <Ionicons name="options-outline" size={filtroCompacto ? 19 : 16} color={colors.textPrimary} />
              {filtroCompacto ? (
                filtroAtivo ? <View style={styles.filterDot} testID="filters-active-dot" /> : null
              ) : (
                <Text style={styles.pillText} numberOfLines={1}>{shortFilterLabel(prefs)}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.cardArea}>
          {loading ? (
            // T030: loader inline enquanto a API responde.
            <Loader />
          ) : profile ? (
            <View style={[styles.deck, { maxHeight: Math.round(windowHeight * CARD_SCREEN_RATIO) }]}>
              {/* Um cartão por vez, ocupando todo o baralho. A key por perfil
                  dá a cada perfil um cartão novo, já na posição (0, 0). */}
              <DiscoveryCard
                key={profile.id}
                ref={cardRef}
                profile={profile}
                onSwipe={handleCardSwipe}
                onSwipeStart={() => {
                  isSwipingRef.current = true;
                }}
                onReportPress={() => openReportModal(profile)}
                onBlockPress={() => handleBlockUser(profile)}
              />
            </View>
          ) : (
            <View style={styles.empty}>
              <View style={styles.emptyBadge}>
                <Ionicons name={deck.length === 0 ? "options-outline" : "sparkles-outline"} size={26} color={colors.accent} />
              </View>
              <Text style={styles.emptyTitle}>
                {deck.length === 0 ? "Nenhum perfil nos filtros atuais" : "Você viu todo mundo"}
              </Text>
              <Text style={styles.emptySubtitle}>
                {deck.length === 0
                  ? "Ajuste a distância, a idade ou o grupo para ver mais pessoas."
                  : "Volte aos filtros para ampliar a busca."}
              </Text>
              {deck.length === 0 ? (
                <TouchableOpacity accessibilityRole="button" testID="btn-open-filters" style={styles.restart} onPress={openFilters}>
                  <Text style={styles.restartText}>Ajustar filtros</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity accessibilityRole="button" testID="btn-restart" style={styles.restart} onPress={() => loadProfiles(prefs)}>
                  <Text style={styles.restartText}>Ver de novo</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {aviso ? (
            <View
              style={[styles.aviso, aviso.tipo === "super" ? styles.avisoSuper : styles.avisoLimite]}
              pointerEvents="none"
              testID={aviso.tipo === "super" ? "super-feedback" : "super-limit-notice"}
              accessibilityLiveRegion="polite"
            >
              <Ionicons name={aviso.tipo === "super" ? "star" : "time-outline"} size={16} color={aviso.tipo === "super" ? "#FFFFFF" : SUPER_COLOR} />
              <Text style={[styles.avisoTexto, aviso.tipo === "super" && styles.avisoTextoSuper]}>{aviso.texto}</Text>
            </View>
          ) : null}
        </View>

        {/* Ações: passar / Super Match / curtir (com feedback tátil). Some com
            a pilha vazia ("Nenhum perfil nos filtros atuais"). */}
        {profile ? (
        <View style={styles.actions} testID="discovery-actions">
          <TouchableOpacity
            testID="btn-pass"
            style={[styles.actionButton, styles.actionSecondary]}
            onPress={() => {
              tapLight();
              swipeWithButton("pass");
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Passar perfil"
          >
            <Ionicons name="close" size={30} color={colors.dangerText} />
          </TouchableOpacity>
          <TouchableOpacity
            testID="btn-superlike"
            style={[styles.actionButton, styles.actionSmall, superQuota.remaining > 0 ? styles.superAtivo : styles.superEsgotado]}
            onPress={enviarSuperMatch}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Super Match. ${superQuota.remaining} de ${superQuota.limit} disponíveis`}
          >
            <Ionicons name="star" size={22} color={superQuota.remaining > 0 ? SUPER_COLOR : colors.textTertiary} />
            <View style={[styles.superBadge, superQuota.remaining <= 0 && styles.superBadgeVazio]} testID="super-quota-badge">
              <Text style={styles.superBadgeTexto}>{`${superQuota.remaining}/${superQuota.limit}`}</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            testID="btn-like"
            style={[styles.actionButton, styles.actionPrimary]}
            onPress={() => {
              tapMedium();
              swipeWithButton("like");
            }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Curtir perfil"
          >
            <Ionicons name="heart" size={30} color={colors.onPrimary} />
          </TouchableOpacity>
        </View>
        ) : null}
        <Modal
          visible={Boolean(reportTarget)}
          transparent
          animationType="slide"
          onRequestClose={closeReportModal}
        >
          <View style={styles.reportOverlay}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={closeReportModal}
              accessibilityLabel="Fechar denúncia"
              accessibilityRole="button"
            />
            <View style={styles.reportSheet}>
              <View style={styles.reportHandle} />
              <Text style={styles.reportTitle}>
                Denunciar {reportTarget?.name}
              </Text>
              <Text style={styles.reportSubtitle}>
                Selecione o motivo que melhor descreve o problema.
              </Text>
              <ScrollView
                style={styles.reportReasons}
                keyboardShouldPersistTaps="handled"
              >
                {REPORT_REASONS.map((reason) => {
                  const selected = reportReason === reason;
                  return (
                    <TouchableOpacity
                      key={reason}
                      testID={`report-reason-${REPORT_REASONS.indexOf(reason)}`}
                      style={[
                        styles.reportReason,
                        selected && styles.reportReasonSelected,
                      ]}
                      onPress={() => setReportReason(reason)}
                      activeOpacity={0.75}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.reportReasonText,
                          selected && styles.reportReasonTextSelected,
                        ]}
                      >
                        {reason}
                      </Text>
                      <Ionicons
                        name={selected ? "radio-button-on" : "radio-button-off"}
                        size={20}
                        color={selected ? colors.accent : colors.textTertiary}
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <TextInput
                testID="report-description"
                style={styles.reportDescription}
                placeholder="Detalhes adicionais (opcional)"
                placeholderTextColor={colors.textTertiary}
                selectionColor={colors.primary}
                value={reportDescription}
                onChangeText={setReportDescription}
                multiline
                maxLength={1000}
                textAlignVertical="top"
                editable={!submittingReport}
                accessibilityLabel="Detalhes adicionais da denúncia"
              />
              <View style={styles.reportActions}>
                <TouchableOpacity
                  style={styles.reportCancel}
                  onPress={closeReportModal}
                  disabled={submittingReport}
                  accessibilityRole="button"
                >
                  <Text style={styles.reportCancelText}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="submit-report"
                  style={[
                    styles.reportSubmit,
                    (!reportReason || submittingReport) &&
                      styles.reportSubmitDisabled,
                  ]}
                  onPress={handleSubmitReport}
                  disabled={!reportReason || submittingReport}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                >
                  {submittingReport ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.reportSubmitText}>Enviar denúncia</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
      {/* "É um Match!" no tema do app (mesmo modal de Quem curtiu você e Comunidades). */}
      <MatchCelebrationModal
        visible={Boolean(matchProfile)}
        isSuperMatch={Boolean(matchProfile?.isSuperMatch)}
        other={{ name: matchProfile?.name, avatar: matchProfile?.photo }}
        onOpenChat={openMatchChat}
        onClose={dismissMatch}
      />
    </View>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    bg: { flex: 1, backgroundColor: colors.background },
    safe: { flex: 1, paddingHorizontal: spacing.md },
    topBar: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, position: "relative" },
    avatarRing: { width: 42, height: 42, borderRadius: 21, padding: 2, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center", zIndex: 2 },
    brandCenter: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", zIndex: 1 },
    brandLogo: { width: 64, height: 42 },
    topRight: { flexDirection: "row", alignItems: "center", columnGap: 8, zIndex: 2 },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 6,
      maxWidth: 132,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      flexShrink: 1,
    },
    pillText: { ...typography.label, fontSize: 12, color: colors.textPrimary, flexShrink: 1 },
    // Filtro ativo no botão compacto (celular): ponto na cor da marca.
    filterDot: {
      position: "absolute",
      top: 7,
      right: 7,
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: colors.primary,
      borderWidth: 1.5,
      borderColor: colors.surface,
    },
    cardArea: { flex: 1, justifyContent: "center", paddingVertical: 10, overflow: "hidden" },
    // Baralho: um único cartão ocupando toda a área central.
    deck: { flex: 1, width: "100%" },
    empty: {
      borderRadius: radius.xl,
      padding: spacing.lg,
      alignItems: "center",
      rowGap: 8,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    emptyBadge: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primarySoft,
      marginBottom: 4,
    },
    emptyTitle: { ...typography.h3, color: colors.textPrimary, textAlign: "center" },
    emptySubtitle: { ...typography.body, fontSize: 14, color: colors.textSecondary, textAlign: "center" },
    restart: { marginTop: 8, backgroundColor: colors.primary, paddingHorizontal: 20, height: 42, justifyContent: "center", borderRadius: radius.pill },
    restartText: { ...typography.label, color: colors.onPrimary },
    // A barra inferior é fixa agora: basta um respiro normal embaixo.
    actions: { flexDirection: "row", alignItems: "center", justifyContent: "center", columnGap: 20, marginTop: 6, paddingBottom: spacing.md },
    actionButton: {
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: colors.scheme === "dark" ? 0.4 : 0.1,
      shadowRadius: 8,
      elevation: 3,
    },
    actionSecondary: {
      width: 62,
      height: 62,
      borderRadius: 31,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    actionSmall: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    // ★ Super Match: âmbar enquanto houver cota; o badge mostra "1/2".
    superAtivo: { borderColor: SUPER_COLOR, borderWidth: 1.5 },
    superEsgotado: { opacity: 0.75 },
    superBadge: {
      position: "absolute",
      top: -8,
      right: -12,
      minWidth: 30,
      height: 20,
      paddingHorizontal: 5,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: SUPER_COLOR,
      borderWidth: 2,
      borderColor: colors.background,
    },
    superBadgeVazio: { backgroundColor: colors.textTertiary },
    superBadgeTexto: { fontSize: 11, fontWeight: "800", color: "#1F1300" },
    aviso: {
      position: "absolute",
      top: 14,
      alignSelf: "center",
      maxWidth: "92%",
      flexDirection: "row",
      alignItems: "center",
      columnGap: 8,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: radius.pill,
      borderWidth: 1,
    },
    avisoSuper: { backgroundColor: "#B45309", borderColor: SUPER_COLOR },
    avisoLimite: { backgroundColor: colors.surfaceElevated, borderColor: SUPER_COLOR },
    avisoTexto: { ...typography.label, color: colors.textPrimary, flexShrink: 1 },
    avisoTextoSuper: { color: "#FFFFFF" },
    actionPrimary: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: colors.primary,
    },
    reportOverlay: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: colors.overlay,
    },
    reportSheet: {
      maxHeight: "88%",
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xl,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      backgroundColor: colors.surfaceElevated,
    },
    reportHandle: {
      width: 36,
      height: 4,
      alignSelf: "center",
      marginBottom: spacing.md,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    reportTitle: {
      ...typography.h2,
      color: colors.textPrimary,
    },
    reportSubtitle: {
      ...typography.body,
      color: colors.textSecondary,
      marginTop: spacing.xs,
      marginBottom: spacing.md,
    },
    reportReasons: {
      flexGrow: 0,
    },
    reportReason: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
      marginBottom: spacing.xs,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    reportReasonSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    reportReasonText: {
      ...typography.body,
      flex: 1,
      color: colors.textPrimary,
      marginRight: spacing.sm,
    },
    reportReasonTextSelected: {
      color: colors.accent,
      fontWeight: "600",
    },
    reportDescription: {
      minHeight: 72,
      maxHeight: 112,
      padding: spacing.md,
      marginTop: spacing.sm,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.inputBg,
      color: colors.textPrimary,
      ...typography.body,
    },
    reportActions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      columnGap: spacing.sm,
      marginTop: spacing.md,
    },
    reportCancel: {
      minHeight: 48,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
    },
    reportCancelText: {
      ...typography.bodyStrong,
      color: colors.textSecondary,
    },
    reportSubmit: {
      minHeight: 48,
      minWidth: 148,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      backgroundColor: colors.dangerDark,
    },
    reportSubmitDisabled: {
      opacity: 0.5,
    },
    reportSubmitText: {
      ...typography.bodyStrong,
      color: "#FFFFFF",
    },
  });
