// Encontros — convites de encontro, encontros marcados e eventos de comunidade
// confirmados (espelha a /events do web). Dar Match sozinho NÃO cria encontro.
// Cards com foto (Cloudinary), selo de status, data/hora e local, e as ações
// Abrir chat, Salvar na agenda e Desistir. Acompanha o tema claro/escuro.
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Avatar } from "../../components";
import { cancelEncontro, fetchMatches, frase1a1 } from "../../services/match";
import { AvatarStack, ConfirmedPreview, WhoIsGoingSheet } from "../../components/ConfirmedUsers";
import { onSocketEvent } from "../../services/socket";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";

// Selo de cada tipo de card: o encontro 1:1 é verde (coração), o evento de
// comunidade é roxo (grupo) e o match ainda sem data fica neutro.
const SELOS = {
  Agendado: { label: "Encontro 1:1", icon: "heart", tom: "um" },
  Comunidade: { label: "Comunidade", icon: "people", tom: "grupo" },
  "A combinar": { label: "A combinar", icon: "person-outline", tom: "neutro" },
  "Convite enviado": { label: "Convite enviado", icon: "hourglass-outline", tom: "neutro" },
  "Convite recebido": { label: "Convite recebido", icon: "mail-unread-outline", tom: "neutro" },
};

function StatusBadge({ status }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const selo = SELOS[status] || { label: status, icon: "calendar-outline", tom: "neutro" };
  const cor = { um: colors.successText, grupo: colors.accent, neutro: colors.textSecondary }[selo.tom];
  const fundo = { um: styles.badgeOneOnOne, grupo: styles.badgeCommunity, neutro: styles.badgeNeutral }[selo.tom];
  return (
    <View style={[styles.badge, fundo]} testID="encontro-selo">
      <Ionicons name={selo.icon} size={12} color={cor} />
      <Text style={[styles.badgeText, { color: cor }]} numberOfLines={1}>{selo.label}</Text>
    </View>
  );
}

function Detail({ icon, text }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  if (!text) return null;
  return (
    <View style={styles.detail}>
      <Ionicons name={icon} size={15} color={colors.textSecondary} />
      <Text style={styles.detailText} numberOfLines={1}>{text}</Text>
    </View>
  );
}

// 1:1: os dois avatares e a frase de quem confirmou (toque abre a lista).
function Confirmacao1a1({ item, onPress }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const texto = frase1a1(item);
  if (!texto || !item.participants?.length) return null;
  const tudoCerto = item.confirmation === "confirmed";
  return (
    <Pressable
      testID={`encontro-confirmacao-${item.id}`}
      onPress={onPress}
      style={({ pressed }) => [styles.confirmRow, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={`${texto}. Toque para ver os participantes`}
    >
      <AvatarStack users={item.participants} max={2} size={24} />
      <Ionicons
        name={tudoCerto ? "checkmark-done" : "hourglass-outline"}
        size={14}
        color={tudoCerto ? colors.successText : colors.textTertiary}
      />
      <Text style={[styles.confirmText, tudoCerto && { color: colors.successText }]} numberOfLines={1}>{texto}</Text>
    </Pressable>
  );
}

function EventCard({ item, onOpenChat, onGoogle, onDesistir, onVerConfirmados }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  // Evento de comunidade: card com acento roxo, o botão leva ao grupo e
  // "Desistir" só cancela a presença (o evento continua para os outros).
  const comunidade = item.tipo === "comunidade";
  const convite = item.tipo === "convite";
  const rotuloDesistir = convite ? (item.confirmation === "waiting_me" ? "Recusar" : "Cancelar convite") : "Desistir";
  return (
    <View style={[styles.card, comunidade && styles.cardCommunity]} testID={`match-${item.id}`}>
      <View style={styles.cardTop}>
        <Avatar uri={item.photo || undefined} name={item.name} size={48} />
        <View style={styles.cardHeading}>
          <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
          {item.titulo && item.titulo !== item.name ? (
            <Text style={styles.titulo} numberOfLines={1}>{item.titulo}</Text>
          ) : null}
        </View>
        <StatusBadge status={item.status} />
      </View>

      <View style={styles.details}>
        <Detail icon="time-outline" text={item.dateTime || (item.status === "A combinar" ? "A combinar" : null)} />
        <Detail icon="location-outline" text={item.local} />
      </View>

      {comunidade ? (
        <ConfirmedPreview users={item.confirmedUsers || []} onPress={() => onVerConfirmados(item)} testID={`encontro-going-${item.id}`} />
      ) : (
        <Confirmacao1a1 item={item} onPress={() => onVerConfirmados(item)} />
      )}

      <View style={styles.actions}>
        <Pressable
          testID={`match-chat-${item.id}`}
          style={({ pressed }) => [styles.actionBtn, styles.chatBtn, pressed && { backgroundColor: colors.primaryPressed }]}
          onPress={() => onOpenChat(item)}
          accessibilityRole="button"
          accessibilityLabel={comunidade ? `Abrir o grupo ${item.name}` : `Abrir conversa com ${item.name}`}
        >
          <Ionicons name={comunidade ? "people-outline" : "chatbubble-ellipses-outline"} size={16} color={colors.onPrimary} />
          <Text style={styles.chatBtnText} numberOfLines={1}>{comunidade ? "Abrir grupo" : "Abrir chat"}</Text>
        </Pressable>

        {item.googleUrl ? (
          <Pressable
            testID={`match-google-${item.id}`}
            style={({ pressed }) => [styles.actionBtn, styles.outlineBtn, pressed && styles.pressedSoft]}
            onPress={() => onGoogle(item)}
            accessibilityRole="button"
            accessibilityLabel="Salvar no Google Agenda"
          >
            <Ionicons name="calendar-outline" size={16} color={colors.accent} />
            <Text style={styles.outlineBtnText} numberOfLines={1}>Agenda</Text>
          </Pressable>
        ) : null}

        <Pressable
          testID={`match-desistir-${item.id}`}
          style={({ pressed }) => [styles.actionBtn, styles.ghostBtn, pressed && styles.pressedSoft]}
          onPress={() => onDesistir(item)}
          accessibilityRole="button"
          accessibilityLabel={comunidade ? `Desistir do evento ${item.titulo || item.name}` : convite ? `${rotuloDesistir}: encontro com ${item.name}` : `Desistir do encontro com ${item.name}`}
        >
          <Text style={styles.desistirText} numberOfLines={1}>{rotuloDesistir}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function Encontros({ navigation }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [quemVai, setQuemVai] = useState(null); // card com a lista "Quem vai" aberta

  const loadMatches = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await fetchMatches();
      setMatches(result || []);
    } catch (error) {
      console.error("Erro ao carregar encontros:", error);
      Alert.alert("Erro", "Não foi possível carregar seus encontros.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMatches();
    const unsubscribe = navigation?.addListener?.("focus", () => loadMatches(true));
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadMatches]);

  // Se o outro lado desistir enquanto esta tela está aberta, some na hora.
  useEffect(() => {
    const off = onSocketEvent("encontro_cancelado", () => loadMatches(true));
    return off;
  }, [loadMatches]);

  const openChat = useCallback(
    (item) => {
      if (item?.tipo === "comunidade" && item.communityId != null) {
        navigation?.navigate?.("Community", { communityId: item.communityId });
        return;
      }
      if (item?.conversationId != null) {
        navigation?.navigate?.("Chat", {
          conversationId: item.conversationId,
          contact: { name: item.name, avatar: item.photo },
        });
      } else {
        Alert.alert("Conversa indisponível", "Ainda não há uma conversa para este encontro.");
      }
    },
    [navigation]
  );

  const openGoogle = useCallback((item) => {
    if (item?.googleUrl) Linking.openURL(item.googleUrl);
  }, []);

  // "Desistir" só encerra o que é do card — NUNCA o match nem a conversa:
  //   • encontro 1:1 marcado → desmarca o encontro (o card do chat vira
  //     "Encontro cancelado"); • convite → cancela/recusa o convite;
  //   • evento de comunidade → cancela só a minha presença.
  // Chama apenas DELETE /api/events/cancelar/:id (nunca a rota de desfazer match).
  const handleDesistir = useCallback((item) => {
    const comunidade = item?.tipo === "comunidade";
    const convite = item?.tipo === "convite";
    const recebido = convite && item.confirmation === "waiting_me";
    Alert.alert(
      comunidade ? "Desistir do evento" : convite ? (recebido ? "Recusar convite" : "Cancelar convite") : "Desmarcar encontro",
      comunidade
        ? `Sua presença em “${item.titulo || item.name}” será cancelada. O evento continua para os outros participantes.`
        : convite
          ? `${recebido ? "Recusar" : "Cancelar"} o convite de encontro com ${item.name}? O match e a conversa continuam.`
          : "Deseja desmarcar este encontro? Vocês continuarão com o match e poderão conversar normalmente pelo chat.",
      [
        { text: "Voltar", style: "cancel" },
        {
          text: comunidade ? "Desistir" : convite ? (recebido ? "Recusar" : "Cancelar convite") : "Desmarcar",
          style: "destructive",
          onPress: async () => {
            try {
              await cancelEncontro(item);
              // Sai só daqui: a conversa continua na aba Conversas.
              setMatches((prev) => prev.filter((m) => m.id !== item.id));
            } catch (error) {
              if (error?.response?.status === 404) {
                // Já tinha sido desmarcado (ex.: pelo outro lado): some daqui também.
                setMatches((prev) => prev.filter((m) => m.id !== item.id));
                loadMatches(true);
                Alert.alert("Encontro já cancelado", "Este encontro já tinha sido cancelado. O match e a conversa continuam.");
                return;
              }
              console.error("Erro ao desistir do encontro:", error);
              Alert.alert("Erro", "Não foi possível remover este encontro.");
            }
          },
        },
      ]
    );
  }, [loadMatches]);

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Encontros</Text>
        <Text style={styles.subtitle}>Seus encontros e eventos confirmados</Text>
      </View>

      {loading ? (
        <View style={styles.loading} testID="encontros-loading">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          testID="encontros-list"
          data={matches}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <EventCard item={item} onOpenChat={openChat} onGoogle={openGoogle} onDesistir={handleDesistir} onVerConfirmados={setQuemVai} />
          )}
          contentContainerStyle={[styles.listContent, matches.length === 0 && styles.emptyListContent]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadMatches(true)}
              tintColor={colors.accent}
              colors={[colors.primary]}
              accessibilityLabel="Atualizar encontros"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState} testID="encontros-empty">
              <View style={styles.emptyBadge}>
                <Ionicons name="calendar-outline" size={28} color={colors.accent} />
              </View>
              <Text style={styles.emptyTitle}>Você ainda não tem encontros</Text>
              <Text style={styles.emptySubtitle}>
                Envie um convite de encontro pelo chat ou confirme presença num evento de comunidade para ele aparecer aqui.
              </Text>
            </View>
          }
        />
      )}
      <WhoIsGoingSheet
        visible={!!quemVai}
        title={quemVai?.tipo === "comunidade" ? "Quem vai" : "Participantes"}
        users={quemVai ? (quemVai.tipo === "comunidade" ? quemVai.confirmedUsers : quemVai.participants) || [] : []}
        subtitle={quemVai ? (quemVai.tipo === "comunidade" ? `${quemVai.titulo || quemVai.name} · ${(quemVai.confirmedUsers || []).length} confirmado${(quemVai.confirmedUsers || []).length === 1 ? "" : "s"}` : frase1a1(quemVai)) : undefined}
        community={quemVai?.communityId != null ? { id: quemVai.communityId, name: quemVai.name } : undefined}
        onClose={() => setQuemVai(null)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.sm,
    },
    title: { ...typography.h1, color: colors.textPrimary },
    subtitle: { ...typography.body, fontSize: 14, color: colors.textSecondary, marginTop: 2 },
    loading: { flex: 1, alignItems: "center", justifyContent: "center" },
    // A barra inferior agora faz parte do layout: basta um respiro normal.
    listContent: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.lg },
    emptyListContent: { flexGrow: 1, justifyContent: "center" },
    emptyState: { alignItems: "center", paddingHorizontal: spacing.xl },
    emptyBadge: {
      width: 60,
      height: 60,
      borderRadius: 30,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: { ...typography.h3, color: colors.textPrimary, textAlign: "center", marginTop: spacing.md },
    emptySubtitle: { ...typography.body, color: colors.textSecondary, textAlign: "center", marginTop: spacing.xs },

    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      marginBottom: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    cardTop: { flexDirection: "row", alignItems: "center", columnGap: 12 },
    cardHeading: { flex: 1 },
    name: { ...typography.bodyStrong, fontSize: 16, color: colors.textPrimary },
    titulo: { ...typography.caption, fontSize: 13, color: colors.textSecondary, marginTop: 2 },

    // Evento de comunidade: acento roxo sutil (borda + faixa à esquerda).
    cardCommunity: {
      borderWidth: 1,
      borderColor: colors.primary,
      borderLeftWidth: 4,
    },

    badge: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 4,
      flexShrink: 0,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: radius.pill,
    },
    badgeOneOnOne: { backgroundColor: colors.successSoft },
    badgeCommunity: { backgroundColor: colors.primarySoft },
    badgeNeutral: { backgroundColor: colors.surfaceMuted },
    badgeText: { fontSize: 12, fontWeight: "600" },

    details: { marginTop: 12, rowGap: 6 },
    detail: { flexDirection: "row", alignItems: "center", columnGap: 8 },
    detailText: { ...typography.body, fontSize: 14, color: colors.textPrimary, flexShrink: 1 },

    // Botões nunca encolhem nem quebram o texto ("Abr / ir"): se não couberem
    // lado a lado (tela estreita), descem para a linha de baixo.
    confirmRow: { flexDirection: "row", alignItems: "center", columnGap: 8, paddingVertical: 4 },
    confirmText: { ...typography.caption, color: colors.textSecondary, flex: 1 },
    actions: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      columnGap: spacing.sm,
      rowGap: spacing.sm,
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
    },
    actionBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      columnGap: 6,
      height: 38,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      flexShrink: 0,
    },
    // Cresce para ocupar o espaço livre, mas nunca fica menor que o texto.
    chatBtn: { flexGrow: 1, flexShrink: 0, backgroundColor: colors.primary },
    chatBtnText: { ...typography.label, color: colors.onPrimary },
    outlineBtn: { borderWidth: 1, borderColor: colors.border },
    outlineBtnText: { ...typography.label, color: colors.accent },
    ghostBtn: { paddingHorizontal: 10 },
    desistirText: { ...typography.label, color: colors.dangerText },
    pressedSoft: { backgroundColor: colors.surfaceMuted },
  });
