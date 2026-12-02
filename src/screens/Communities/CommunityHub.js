// Hub da comunidade (mobile), no formato do WhatsApp: cabeçalho com avatar e
// nome, "+ Adicionar Matches", linha Eventos, linha Avisos, "Grupos dos quais
// você participa" e o botão fixo "+ Adicionar grupo" (admins).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useToast } from "../../components";
import { ActionSheet } from "../../components/BottomSheet";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";
import { getSocket } from "../../services/socket";
import { apiError, deleteCommunity, fetchCommunity, joinCommunity, joinGroup, leaveCommunity } from "../../services/communities";
import {
  CategoryChip, CommunityAvatar, PrivacyChip, formatarDataEvento, horaCurta, participantes, previaDaUltima,
} from "../../components/communities/CommunityBits";
import { AddMatchesSheet, CreateGroupModal, MembersSheet } from "../../components/communities/CommunitySheets";

const EVENTOS_DO_HUB = ["community_activity", "community_updated", "community_event_updated", "community_added"];

function Row({ testID, icon, iconStyle, iconColor, title, subtitle, side, onPress, styles }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle || ""}`}
    >
      <View style={[styles.rowIcon, iconStyle]}>
        <Ionicons name={icon} size={20} color={iconColor} />
      </View>
      <View style={styles.rowTexts}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.rowSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {side}
    </Pressable>
  );
}

function Hub({ communityId, navigation }) {
  // Volta para a lista mantendo a origem (Descobrir ou Conversas): sem `merge`,
  // o React Navigation 7 apagaria o `from` da rota Comunidades.
  const voltarParaLista = () => navigation?.navigate?.("Communities", undefined, { merge: true });
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [estado, setEstado] = useState({ loading: true, data: null, erro: null });
  const [versao, setVersao] = useState(0);
  const [atualizando, setAtualizando] = useState(false);
  const [painel, setPainel] = useState(null); // 'add' | 'group' | 'members' | 'menu'
  const timer = useRef(null);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const recarregarEmBreve = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setVersao((v) => v + 1), 400);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    let ativo = true;
    fetchCommunity(communityId)
      .then((data) => { if (ativo) setEstado({ loading: false, data, erro: null }); })
      .catch((err) => { if (ativo) setEstado({ loading: false, data: null, erro: apiError(err, "Comunidade não encontrada.") }); })
      .finally(() => { if (ativo) setAtualizando(false); });
    return () => { ativo = false; };
  }, [communityId, versao]);

  // Foco: atualiza (ex.: não lidas ao voltar do chat) e entra na sala do hub.
  useEffect(() => {
    const socket = getSocket();
    const id = Number(communityId);
    const daqui = (p) => String(p?.community_id) === String(communityId);
    const onMudanca = (p) => { if (daqui(p)) recarregarEmBreve(); };
    const onApagada = (p) => {
      if (!daqui(p)) return;
      toast.show("Esta comunidade foi apagada.", { type: "info" });
      voltarParaLista();
    };
    const entrarNaSala = () => socket?.emit?.("join_community", id);
    const aoFocar = () => { recarregar(); entrarNaSala(); };
    const offFocus = navigation?.addListener?.("focus", aoFocar);
    if (socket?.connected) entrarNaSala();
    socket?.on?.("connect", entrarNaSala);
    EVENTOS_DO_HUB.forEach((ev) => socket?.on?.(ev, onMudanca));
    socket?.on?.("community_deleted", onApagada);
    return () => {
      offFocus?.();
      socket?.off?.("connect", entrarNaSala);
      EVENTOS_DO_HUB.forEach((ev) => socket?.off?.(ev, onMudanca));
      socket?.off?.("community_deleted", onApagada);
      socket?.emit?.("leave_community", id);
    };
    // `toast` muda a cada render do provider: fica fora das dependências.
  }, [communityId, navigation, recarregar, recarregarEmBreve]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = estado.data;
  const ativo = data?.membership?.status === "active";
  const abrirGrupo = (groupId) => navigation?.navigate?.("CommunityChat", { communityId, groupId });

  async function entrar() {
    try {
      const r = await joinCommunity(communityId);
      toast.show(r.status === "active" ? "Bem-vindo(a) à comunidade!" : "Pedido enviado. Um administrador vai analisar.", { type: "success" });
      recarregar();
    } catch (err) {
      toast.show(apiError(err), { type: "error" });
    }
  }

  async function entrarNoGrupo(g) {
    try {
      await joinGroup(communityId, g.id);
      recarregar();
      abrirGrupo(g.id);
    } catch (err) {
      toast.show(apiError(err), { type: "error" });
    }
  }

  function confirmar(apagar) {
    Alert.alert(
      apagar ? `Apagar “${data.name}”?` : `Sair de “${data.name}”?`,
      apagar
        ? "A comunidade, os grupos, as mensagens e os eventos serão apagados para todos."
        : "Você sai de todos os grupos desta comunidade e das presenças nos eventos dela.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: apagar ? "Apagar" : "Sair",
          style: "destructive",
          onPress: async () => {
            try {
              if (apagar) await deleteCommunity(communityId);
              else await leaveCommunity(communityId);
              toast.show(apagar ? "Comunidade apagada." : "Você saiu da comunidade.", { type: "success" });
              voltarParaLista();
            } catch (err) {
              toast.show(apiError(err), { type: "error" });
            }
          },
        },
      ]
    );
  }

  const header = (
    <View style={styles.header}>
      <Pressable onPress={voltarParaLista} style={styles.headerIcon} hitSlop={6} accessibilityRole="button" accessibilityLabel="Voltar para Comunidades" testID="community-back">
        <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
      </Pressable>
      <Text style={styles.headerTitle} accessibilityRole="header" numberOfLines={1}>Comunidade</Text>
      {ativo ? (
        <Pressable onPress={() => setPainel("menu")} style={styles.headerIcon} hitSlop={6} accessibilityRole="button" accessibilityLabel="Mais opções da comunidade" testID="community-menu-button">
          <Ionicons name="ellipsis-vertical" size={20} color={colors.textSecondary} />
        </Pressable>
      ) : <View style={styles.headerIcon} />}
    </View>
  );

  if (!data) {
    return (
      <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
        {header}
        <View style={styles.center}>
          {estado.loading ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.muted}>{estado.erro}</Text>}
        </View>
      </SafeAreaView>
    );
  }

  const avisos = data.announcements;
  const proximo = data.events?.next;
  const naoLidas = (n) => (n ? <View style={styles.unread}><Text style={styles.unreadText}>{n > 99 ? "99+" : n}</Text></View> : null);
  const lado = (ultima, unread) => (
    <View style={styles.rowSide}>
      {ultima ? <Text style={[styles.time, unread ? styles.timeUnread : null]}>{horaCurta(ultima.created_at)}</Text> : null}
      {naoLidas(unread)}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]} testID="community-hub">
      {header}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={() => { setAtualizando(true); recarregar(); }} tintColor={colors.primary} />}
      >
        <View style={styles.hero}>
          <CommunityAvatar uri={data.avatar_url} name={data.name} size={88} />
          <Text style={styles.heroTitle}>{data.name}</Text>
          <View style={styles.heroChips}>
            <CategoryChip label={data.category} />
            <PrivacyChip value={data.privacy} />
          </View>
          <Pressable onPress={ativo ? () => setPainel("members") : undefined} disabled={!ativo} accessibilityRole="button" testID="community-members">
            <Text style={styles.heroMembers}>Comunidade · {participantes(data.member_count)}</Text>
          </Pressable>
          {data.description ? <Text style={styles.heroDescription}>{data.description}</Text> : null}
          {ativo && data.can_add_members ? (
            <Pressable
              testID="add-matches"
              onPress={() => setPainel("add")}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Adicionar Matches"
            >
              <Ionicons name="person-add" size={17} color={colors.onPrimary} />
              <Text style={styles.primaryText}>Adicionar Matches</Text>
            </Pressable>
          ) : null}
          {!ativo ? (
            data.requested ? (
              <Text style={styles.pending}>Pedido enviado — aguardando aprovação</Text>
            ) : data.can_join ? (
              <Pressable testID="join-community" onPress={entrar} style={({ pressed }) => [styles.primary, pressed && styles.pressed]} accessibilityRole="button">
                <Text style={styles.primaryText}>{data.privacy === "approval" ? "Pedir para entrar" : "Entrar na comunidade"}</Text>
              </Pressable>
            ) : null
          ) : null}
        </View>

        {ativo ? (
          <>
            {data.is_admin && data.pending_requests > 0 ? (
              <Row
                styles={styles}
                testID="pending-requests"
                icon="person-add-outline"
                iconStyle={styles.iconWarning}
                iconColor={colors.warning}
                title="Pedidos de entrada"
                subtitle={`${data.pending_requests} aguardando sua aprovação`}
                onPress={() => setPainel("members")}
                side={<Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />}
              />
            ) : null}
            <Row
              styles={styles}
              testID="community-events-row"
              icon="calendar"
              iconStyle={styles.iconEvents}
              iconColor={colors.successText}
              title="Eventos"
              subtitle={proximo ? `${formatarDataEvento(proximo.event_date)} · ${proximo.title}` : "Nenhum evento agendado"}
              onPress={() => navigation?.navigate?.("CommunityEvents", { communityId })}
              side={(
                <View style={styles.rowSideInline}>
                  {data.events?.upcoming_count ? <Text style={styles.count}>{data.events.upcoming_count}</Text> : null}
                  <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                </View>
              )}
            />
            {avisos ? (
              <Row
                styles={styles}
                testID="community-announcements-row"
                icon="megaphone"
                iconStyle={styles.iconAnnouncement}
                iconColor={colors.accent}
                title="Avisos"
                subtitle={previaDaUltima(avisos.last_message) || "Nenhum aviso ainda"}
                onPress={() => abrirGrupo(avisos.id)}
                side={lado(avisos.last_message, avisos.unread)}
              />
            ) : null}

            <Text style={styles.sectionTitle}>Grupos dos quais você participa</Text>
            {data.groups.length ? data.groups.map((g) => (
              <Row
                key={g.id}
                styles={styles}
                testID={`community-group-${g.id}`}
                icon="chatbubbles-outline"
                iconColor={colors.textSecondary}
                title={g.name}
                subtitle={previaDaUltima(g.last_message) || g.description || "Sem mensagens ainda"}
                onPress={() => abrirGrupo(g.id)}
                side={lado(g.last_message, g.unread)}
              />
            )) : <Text style={styles.muted}>Você não está em nenhum grupo além do Avisos.</Text>}

            {data.other_groups.length ? (
              <>
                <Text style={styles.sectionTitle}>Outros grupos da comunidade</Text>
                {data.other_groups.map((g) => (
                  <View key={g.id} style={styles.row}>
                    <View style={styles.rowIcon}><Ionicons name="people-outline" size={20} color={colors.textSecondary} /></View>
                    <View style={styles.rowTexts}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{g.name}</Text>
                      <Text style={styles.rowSubtitle} numberOfLines={1}>{g.description || participantes(g.member_count)}</Text>
                    </View>
                    <Pressable testID={`join-group-${g.id}`} onPress={() => entrarNoGrupo(g)} style={styles.smallButton} accessibilityRole="button" accessibilityLabel={`Entrar no grupo ${g.name}`}>
                      <Text style={styles.smallButtonText}>Entrar</Text>
                    </Pressable>
                  </View>
                ))}
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {ativo && data.is_admin ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          <Pressable
            testID="add-group"
            onPress={() => setPainel("group")}
            style={({ pressed }) => [styles.footerButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Adicionar grupo"
          >
            <Ionicons name="add" size={20} color={colors.accent} />
            <Text style={styles.footerButtonText}>Adicionar grupo</Text>
          </Pressable>
        </View>
      ) : null}

      <AddMatchesSheet
        visible={painel === "add"}
        community={data}
        onClose={() => setPainel(null)}
        onAdded={(r) => {
          setPainel(null);
          const n = r.added?.length || 0;
          toast.show(n ? `${n} ${n === 1 ? "pessoa adicionada" : "pessoas adicionadas"} à comunidade.` : "Essas pessoas já estavam na comunidade.", { type: "success" });
          recarregar();
        }}
      />
      <CreateGroupModal
        visible={painel === "group"}
        communityId={communityId}
        onClose={() => setPainel(null)}
        onCreated={(g) => {
          setPainel(null);
          toast.show(`Grupo “${g.name}” criado.`, { type: "success" });
          recarregar();
          abrirGrupo(g.id);
        }}
      />
      <MembersSheet visible={painel === "members"} community={data} onClose={() => setPainel(null)} onChanged={recarregar} />
      <ActionSheet
        testID="community-menu"
        visible={painel === "menu"}
        onClose={() => setPainel(null)}
        title={data.name}
        options={[
          { key: "members", testID: "community-action-members", label: "Participantes", description: participantes(data.member_count), icon: "people-outline", onPress: () => setTimeout(() => setPainel("members"), 350) },
          ...(data.can_add_members ? [{ key: "add", testID: "community-action-add", label: "Adicionar Matches", icon: "person-add-outline", onPress: () => setTimeout(() => setPainel("add"), 350) }] : []),
          { key: "leave", testID: "community-action-leave", label: "Sair da comunidade", icon: "exit-outline", destructive: true, onPress: () => confirmar(false) },
          ...(data.is_admin ? [{ key: "delete", testID: "community-action-delete", label: "Apagar comunidade", icon: "trash-outline", destructive: true, onPress: () => confirmar(true) }] : []),
        ]}
      />
    </SafeAreaView>
  );
}

export default function CommunityHubScreen({ navigation, route }) {
  const communityId = route?.params?.communityId;
  if (communityId == null) return null;
  // key: trocar de comunidade recomeça a tela (sem "piscar" dados da anterior).
  return <Hub key={String(communityId)} communityId={communityId} navigation={navigation} />;
}

const createStyles = (colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    header: {
      height: 56,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    headerTitle: { flex: 1, ...typography.h3, color: colors.textPrimary },
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
    content: { paddingBottom: spacing.lg },
    hero: {
      alignItems: "center",
      rowGap: 8,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.md,
      borderBottomWidth: 8,
      borderBottomColor: colors.background,
    },
    heroTitle: { ...typography.h2, color: colors.textPrimary, textAlign: "center", marginTop: 4 },
    heroChips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
    heroMembers: { ...typography.body, color: colors.textSecondary },
    heroDescription: { ...typography.body, color: colors.textSecondary, textAlign: "center", lineHeight: 21 },
    primary: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 8,
      marginTop: spacing.xs,
      height: 44,
      paddingHorizontal: spacing.lg,
      borderRadius: 22,
      backgroundColor: colors.primary,
    },
    primaryText: { ...typography.bodyStrong, color: colors.onPrimary },
    pending: { ...typography.body, color: colors.warning, marginTop: spacing.xs },
    pressed: { opacity: 0.75 },
    row: { flexDirection: "row", alignItems: "center", columnGap: 12, paddingHorizontal: spacing.md, paddingVertical: 10 },
    rowPressed: { backgroundColor: colors.surfaceMuted },
    rowIcon: { width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted },
    iconEvents: { backgroundColor: colors.successSoft },
    iconAnnouncement: { backgroundColor: colors.primarySoft },
    iconWarning: { backgroundColor: colors.dangerSoft },
    rowTexts: { flex: 1, minWidth: 0, rowGap: 2 },
    rowTitle: { ...typography.bodyStrong, color: colors.textPrimary },
    rowSubtitle: { ...typography.caption, fontSize: 13, color: colors.textSecondary },
    rowSide: { alignItems: "flex-end", rowGap: 5 },
    rowSideInline: { flexDirection: "row", alignItems: "center", columnGap: 6 },
    count: {
      ...typography.caption,
      fontWeight: "700",
      color: colors.textSecondary,
      backgroundColor: colors.surfaceMuted,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      overflow: "hidden",
    },
    time: { ...typography.caption, color: colors.textTertiary },
    timeUnread: { color: colors.accent, fontWeight: "700" },
    unread: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
    unreadText: { fontSize: 11, fontWeight: "700", color: colors.onPrimary },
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
    muted: { ...typography.body, color: colors.textSecondary, marginHorizontal: spacing.md },
    smallButton: { height: 32, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
    smallButtonText: { ...typography.label, color: colors.textPrimary },
    footer: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    footerButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      columnGap: 6,
      height: 46,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    footerButtonText: { ...typography.bodyStrong, color: colors.accent },
  });
