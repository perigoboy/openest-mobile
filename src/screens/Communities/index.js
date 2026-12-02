// Comunidades (mobile) — aberta pelo botão "Comunidades" no topo de Conversas.
// Suas comunidades (prévia + não lidas), pedidos enviados e Descobrir (filtro
// por categoria). "Nova" abre o formulário com seleção de Matches.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useToast } from "../../components";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";
import { getSocket } from "../../services/socket";
import { COMMUNITY_CATEGORIES, apiError, joinCommunity, listCommunities } from "../../services/communities";
import {
  CategoryChip, CommunityAvatar, PrivacyChip, horaCurta, participantes, previaDaUltima,
} from "../../components/communities/CommunityBits";
import CreateCommunityModal from "../../components/communities/CreateCommunityModal";
import { LikesIndicator } from "../../components/LikesShortcut";

const normalizar = (t = "") => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function Communities({ navigation, route }) {
  // Volta para onde a pessoa estava: Descobrir (botão do topo) ou Conversas.
  const origem = route?.params?.from === "Discovery" ? "Discovery" : "Matches";
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const toast = useToast();
  const [categoria, setCategoria] = useState("");
  const [busca, setBusca] = useState("");
  const [estado, setEstado] = useState({ loading: true, mine: [], pending: [], discover: [] });
  const [versao, setVersao] = useState(0);
  const [atualizando, setAtualizando] = useState(false);
  const [criando, setCriando] = useState(false);
  const [entrando, setEntrando] = useState(null);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  // Busca na API só depois de uma pausa na digitação.
  const [termo, setTermo] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTermo(busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);

  useEffect(() => {
    let ativo = true;
    listCommunities({ category: categoria || undefined, q: termo || undefined })
      .then((r) => { if (ativo) setEstado({ loading: false, ...r }); })
      .catch((err) => {
        if (!ativo) return;
        setEstado((e) => ({ ...e, loading: false }));
        toast.show(apiError(err, "Não foi possível carregar as comunidades."), { type: "error" });
      })
      .finally(() => { if (ativo) setAtualizando(false); });
    return () => { ativo = false; };
    // `toast` muda a cada render do provider; não deve refazer a busca.
  }, [categoria, termo, versao]); // eslint-disable-line react-hooks/exhaustive-deps

  // Voltar para a tela e ser adicionado a uma comunidade: atualiza a lista.
  useEffect(() => {
    const off = navigation?.addListener?.("focus", recarregar);
    const socket = getSocket();
    socket?.on?.("community_added", recarregar);
    return () => {
      off?.();
      socket?.off?.("community_added", recarregar);
    };
  }, [navigation, recarregar]);

  const minhas = useMemo(() => {
    const t = normalizar(busca);
    return t ? estado.mine.filter((c) => normalizar(c.name).includes(t)) : estado.mine;
  }, [estado.mine, busca]);

  const abrir = (id) => navigation?.navigate?.("Community", { communityId: id });

  async function entrar(c) {
    setEntrando(c.id);
    try {
      const r = await joinCommunity(c.id);
      if (r.status === "active") abrir(c.id);
      else {
        toast.show("Pedido enviado. Um administrador vai analisar.", { type: "success" });
        recarregar();
      }
    } catch (err) {
      toast.show(apiError(err), { type: "error" });
    } finally {
      setEntrando(null);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]} testID="communities-screen">
      <View style={styles.header}>
        <Pressable
          testID="communities-back"
          onPress={() => navigation?.navigate?.(origem)}
          style={styles.headerIcon}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={origem === "Discovery" ? "Voltar para Descobrir" : "Voltar para Conversas"}
        >
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </Pressable>
        {/* Uma linha só (encolhe a fonte se precisar): com voltar + coração + "Nova",
            em 320–360 dp "Comunidades" quebrava no meio da palavra. */}
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} testID="communities-title">
          Comunidades
        </Text>
        {/* Indicador discreto: quantas pessoas curtiram você (abre a lista). */}
        <LikesIndicator onPress={() => navigation?.navigate?.("Likes", { from: "Communities" })} />
        <Pressable
          testID="new-community"
          onPress={() => setCriando(true)}
          style={({ pressed }) => [styles.newButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Nova comunidade"
        >
          <Ionicons name="add" size={18} color={colors.onPrimary} />
          <Text style={styles.newButtonText} numberOfLines={1}>Nova</Text>
        </Pressable>
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.textTertiary} />
        <TextInput
          testID="communities-search"
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar comunidades"
          placeholderTextColor={colors.textTertiary}
          style={styles.searchInput}
          autoCorrect={false}
          accessibilityLabel="Buscar comunidades"
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={() => { setAtualizando(true); recarregar(); }} tintColor={colors.primary} />}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.sectionTitle}>Suas comunidades</Text>
        {estado.loading && !estado.mine.length ? (
          <ActivityIndicator color={colors.primary} style={styles.loading} />
        ) : minhas.length ? (
          minhas.map((c) => (
            <Pressable
              key={c.id}
              testID={`my-community-${c.id}`}
              onPress={() => abrir(c.id)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}${c.unread ? `, ${c.unread} não lidas` : ""}`}
            >
              <CommunityAvatar uri={c.avatar_url} name={c.name} size={50} />
              <View style={styles.rowTexts}>
                <Text style={styles.rowTitle} numberOfLines={1}>{c.name}</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {c.last_message ? `${c.last_message.group_name} · ${previaDaUltima(c.last_message)}` : participantes(c.member_count)}
                </Text>
              </View>
              <View style={styles.rowSide}>
                {c.last_activity_at ? <Text style={[styles.time, c.unread ? styles.timeUnread : null]}>{horaCurta(c.last_activity_at)}</Text> : null}
                {c.unread ? (
                  <View style={styles.unread}><Text style={styles.unreadText}>{c.unread > 99 ? "99+" : c.unread}</Text></View>
                ) : null}
              </View>
            </Pressable>
          ))
        ) : (
          <View style={styles.emptyCard} testID="communities-empty">
            <Ionicons name="people-outline" size={22} color={colors.accent} />
            <Text style={styles.emptyText}>
              {busca ? "Nenhuma comunidade sua com esse nome." : "Você ainda não participa de nenhuma comunidade. Crie uma e chame seus Matches!"}
            </Text>
          </View>
        )}

        {estado.pending.length ? (
          <>
            <Text style={styles.sectionTitle}>Pedidos enviados</Text>
            {estado.pending.map((c) => (
              <View key={c.id} style={styles.row} testID={`pending-${c.id}`}>
                <CommunityAvatar uri={c.avatar_url} name={c.name} size={44} />
                <View style={styles.rowTexts}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{c.name}</Text>
                  <Text style={styles.rowSubtitle}>Aguardando aprovação</Text>
                </View>
                <Ionicons name="time-outline" size={18} color={colors.textTertiary} />
              </View>
            ))}
          </>
        ) : null}

        <Text style={styles.sectionTitle}>Descobrir comunidades</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {["", ...COMMUNITY_CATEGORIES].map((c) => {
            const on = categoria === c;
            return (
              <Pressable
                key={c || "todas"}
                testID={`filter-${c || "todas"}`}
                onPress={() => setCategoria(c)}
                style={[styles.filter, on && styles.filterOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.filterText, on && styles.filterTextOn]}>{c || "Todas"}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {estado.discover.length ? (
          estado.discover.map((c) => (
            <View key={c.id} style={styles.card} testID={`discover-${c.id}`}>
              <CommunityAvatar uri={c.avatar_url} name={c.name} size={52} />
              <View style={styles.rowTexts}>
                <Text style={styles.rowTitle} numberOfLines={1}>{c.name}</Text>
                <View style={styles.cardChips}>
                  <CategoryChip label={c.category} />
                  <PrivacyChip value={c.privacy} />
                </View>
                {c.description ? <Text style={styles.cardDescription} numberOfLines={2}>{c.description}</Text> : null}
                <Text style={styles.cardMeta}>{participantes(c.member_count)}</Text>
              </View>
              <Pressable
                testID={`join-${c.id}`}
                onPress={() => entrar(c)}
                disabled={entrando === c.id}
                style={({ pressed }) => [styles.joinButton, entrando === c.id && styles.disabled, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={c.privacy === "approval" ? `Pedir para entrar em ${c.name}` : `Entrar em ${c.name}`}
              >
                <Text style={styles.joinText}>{c.privacy === "approval" ? "Pedir" : "Entrar"}</Text>
              </Pressable>
            </View>
          ))
        ) : (
          <Text style={styles.muted}>{estado.loading ? "Carregando…" : "Nenhuma comunidade para descobrir com esse filtro."}</Text>
        )}
      </ScrollView>

      <CreateCommunityModal
        visible={criando}
        onClose={() => setCriando(false)}
        onCreated={(c) => {
          setCriando(false);
          toast.show(c.member_count > 1 ? `Comunidade criada com ${c.member_count - 1} Match(es).` : "Comunidade criada!", { type: "success" });
          recarregar();
          abrir(c.id);
        }}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.xs, paddingTop: spacing.xs, paddingBottom: spacing.xs, columnGap: 4 },
    headerIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { flex: 1, ...typography.h1, color: colors.textPrimary },
    newButton: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 4,
      height: 36,
      paddingHorizontal: 14,
      marginRight: spacing.sm,
      borderRadius: 18,
      backgroundColor: colors.primary,
    },
    newButtonText: { ...typography.bodyStrong, color: colors.onPrimary },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.5 },
    search: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 8,
      height: 40,
      marginHorizontal: spacing.md,
      marginBottom: spacing.xs,
      paddingHorizontal: 12,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
    },
    searchInput: { flex: 1, ...typography.body, color: colors.textPrimary, paddingVertical: 0 },
    content: { paddingBottom: spacing.xl },
    loading: { marginVertical: spacing.lg },
    sectionTitle: {
      ...typography.caption,
      fontWeight: "700",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: colors.textTertiary,
      marginTop: spacing.lg,
      marginBottom: spacing.xs,
      marginHorizontal: spacing.md,
    },
    row: { flexDirection: "row", alignItems: "center", columnGap: 12, paddingHorizontal: spacing.md, paddingVertical: 10 },
    rowPressed: { backgroundColor: colors.surfaceMuted },
    rowTexts: { flex: 1, minWidth: 0, rowGap: 3 },
    rowTitle: { ...typography.bodyStrong, color: colors.textPrimary },
    rowSubtitle: { ...typography.caption, fontSize: 13, color: colors.textSecondary },
    rowSide: { alignItems: "flex-end", rowGap: 5 },
    time: { ...typography.caption, color: colors.textTertiary },
    timeUnread: { color: colors.accent, fontWeight: "700" },
    unread: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
    unreadText: { fontSize: 11, fontWeight: "700", color: colors.onPrimary },
    emptyCard: {
      flexDirection: "row",
      columnGap: 10,
      marginHorizontal: spacing.md,
      padding: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.border,
    },
    emptyText: { flex: 1, ...typography.body, color: colors.textSecondary, lineHeight: 21 },
    filters: { paddingHorizontal: spacing.md, columnGap: 8, paddingBottom: spacing.sm },
    filter: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
    filterOn: { backgroundColor: colors.primarySoft, borderColor: "transparent" },
    filterText: { ...typography.body, fontSize: 14, color: colors.textSecondary },
    filterTextOn: { color: colors.accent, fontWeight: "700" },
    card: {
      flexDirection: "row",
      alignItems: "flex-start",
      columnGap: 12,
      marginHorizontal: spacing.md,
      marginBottom: spacing.sm,
      padding: 12,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    cardChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    cardDescription: { ...typography.caption, fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
    cardMeta: { ...typography.caption, color: colors.textTertiary },
    joinButton: { height: 34, paddingHorizontal: 14, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
    joinText: { ...typography.label, color: colors.onPrimary },
    muted: { ...typography.body, color: colors.textSecondary, marginHorizontal: spacing.md },
  });
