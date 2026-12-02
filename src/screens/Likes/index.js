// "Quem curtiu você": perfis que curtiram você (pelo Descobrir ou por uma
// comunidade) e ainda não foram respondidos. Cada card tem foto, nome, idade,
// selo da comunidade de origem, "Ver fotos" (Stories) e dois botões diretos:
// Passar (X) e Dar Match (♥). Atualiza sozinha ao chegar uma curtida nova.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Avatar from "../../components/Avatar";
import MemberProfileModal, { apiErrorText } from "../../components/MemberProfileModal";
import MatchCelebrationModal from "../../components/MatchCelebrationModal";
import { ProfileBadge } from "../../components/communities/CommunityBits";
import { useToast } from "../../components";
import { fetchReceivedLikes, likeUser, passUser, setLikesCount } from "../../services/likes";
import { getSocket } from "../../services/socket";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";

function LikeCard({ like, ocupado, onVer, onPassar, onCurtir, styles, colors }) {
  const titulo = like.age != null ? `${like.name}, ${like.age}` : like.name;
  return (
    <View style={[styles.card, like.is_super && styles.cardSuper]} testID={`like-${like.id}`}>
      {like.is_super ? (
        <View style={styles.superSelo} testID={`like-super-${like.id}`}>
          <Ionicons name="star" size={11} color="#1F1300" />
          <Text style={styles.superSeloTexto}>Super Match</Text>
        </View>
      ) : null}
      <Pressable
        onPress={() => onVer(like)}
        style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Ver fotos de ${like.name}`}
        testID={`like-photos-${like.id}`}
      >
        <View>
          <Avatar uri={like.avatar || undefined} name={like.name} size={64} />
          {like.photos?.length > 1 ? (
            <View style={styles.photosCount}>
              <Ionicons name="images" size={10} color={colors.onPrimary} />
              <Text style={styles.photosCountText}>{like.photos.length}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.texts}>
          <Text style={styles.name} numberOfLines={1}>{titulo}</Text>
          <View style={styles.badges}>
            <ProfileBadge label={like.relationship_label} />
            {like.communityName ? (
              <View style={styles.communityChip} testID={`like-community-${like.id}`}>
                <Ionicons name="people" size={11} color={colors.accent} />
                <Text style={styles.communityText} numberOfLines={1}>
                  {like.source === "community" ? `Curtiu em ${like.communityName}` : like.communityName}
                </Text>
              </View>
            ) : null}
          </View>
          {like.bio ? <Text style={styles.bio} numberOfLines={1}>{like.bio}</Text> : null}
          <Text style={styles.link}>Ver fotos</Text>
        </View>
      </Pressable>
      <View style={styles.buttons}>
        <Pressable
          testID={`like-pass-${like.id}`}
          onPress={() => onPassar(like)}
          disabled={ocupado}
          style={({ pressed }) => [styles.round, styles.pass, (pressed || ocupado) && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Passar ${like.name}`}
        >
          <Ionicons name="close" size={24} color={colors.dangerText} />
        </Pressable>
        <Pressable
          testID={`like-match-${like.id}`}
          onPress={() => onCurtir(like)}
          disabled={ocupado}
          style={({ pressed }) => [styles.round, { backgroundColor: colors.primary }, (pressed || ocupado) && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Dar Match com ${like.name}`}
        >
          {ocupado ? <ActivityIndicator color={colors.onPrimary} /> : <Ionicons name="heart" size={22} color={colors.onPrimary} />}
        </Pressable>
      </View>
    </View>
  );
}

export default function Likes({ navigation, route }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const toast = useToast();
  const origem = route?.params?.from === "Communities" ? "Communities" : "Matches";
  const [likes, setLikes] = useState([]);
  const [estado, setEstado] = useState({ loading: true, refreshing: false, erro: null });
  const [ocupado, setOcupado] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [match, setMatch] = useState(null); // { like, conversationId } → "É um Match!"

  const carregar = useCallback(async (refreshing = false) => {
    setEstado((e) => ({ ...e, refreshing, erro: null }));
    try {
      const { likes: lista } = await fetchReceivedLikes();
      // ★ Super Match fixo no topo (a API já ordena; aqui é a garantia).
      setLikes([...lista.filter((l) => l.is_super), ...lista.filter((l) => !l.is_super)]);
      setEstado({ loading: false, refreshing: false, erro: null });
    } catch (err) {
      setEstado({ loading: false, refreshing: false, erro: apiErrorText(err, "Não foi possível carregar as curtidas.") });
    }
  }, []);

  useEffect(() => {
    carregar();
    const offFocus = navigation?.addListener?.("focus", () => carregar(true));
    const socket = getSocket();
    const aoCurtir = () => carregar(true);
    socket?.on?.("new_like_received", aoCurtir);
    return () => {
      offFocus?.();
      socket?.off?.("new_like_received", aoCurtir);
    };
  }, [carregar, navigation]);

  // Updater PURO: só calcula a lista nova.
  const tirar = (id) =>
    setLikes((lista) => lista.filter((l) => String(l.id) !== String(id)));

  // O contador global (faixa "Quem curtiu você" em Conversas e o indicador)
  // acompanha a lista DEPOIS da renderização. Antes ele era publicado de
  // dentro do updater do setLikes: o React roda o updater enquanto renderiza
  // <Likes>, e o aviso aos ouvintes mudava o estado do <LikesBanner> no meio
  // — "Cannot update a component (LikesBanner) while rendering a different
  // component (Likes)". Sem lista carregada (ou com erro) não publica nada.
  useEffect(() => {
    if (estado.loading || estado.erro) return;
    setLikesCount(likes.length);
  }, [likes, estado.loading, estado.erro]);

  async function passar(like) {
    setOcupado(like.id);
    try {
      await passUser(like.id, like.communityId ? { source: "community", communityId: like.communityId } : {});
      tirar(like.id);
    } catch (err) {
      toast.show(apiErrorText(err), { type: "error" });
    } finally {
      setOcupado(null);
    }
  }

  function avisarMatch(like, conversationId, isSuperMatch = false) {
    setMatch({ like, conversationId, isSuperMatch: isSuperMatch || Boolean(like?.is_super) });
  }

  function abrirChatDoMatch() {
    const atual = match;
    setMatch(null);
    if (atual?.conversationId != null) {
      navigation?.navigate?.("Chat", {
        conversationId: atual.conversationId,
        contact: { id: atual.like.id, name: atual.like.name, avatar: atual.like.avatar },
      });
    }
  }

  async function curtir(like) {
    setOcupado(like.id);
    try {
      const r = await likeUser(like.id, like.communityId ? { source: "community", communityId: like.communityId } : {});
      tirar(like.id);
      if (r?.matched) avisarMatch(like, r.conversationId ?? r.match?.conversationId, Boolean(r.isSuperMatch));
    } catch (err) {
      toast.show(apiErrorText(err), { type: "error" });
    } finally {
      setOcupado(null);
    }
  }

  const total = likes.length;
  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right"]} testID="likes-screen">
      <View style={styles.header}>
        <Pressable
          testID="likes-back"
          onPress={() => navigation?.navigate?.(origem)}
          style={styles.headerIcon}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={origem === "Communities" ? "Voltar para Comunidades" : "Voltar para Conversas"}
        >
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerTexts}>
          <Text style={styles.title} accessibilityRole="header">Quem curtiu você</Text>
          <Text style={styles.subtitle}>
            {estado.loading ? "Carregando…" : total ? `${total} ${total === 1 ? "curtida" : "curtidas"} esperando resposta` : "Nenhuma curtida nova"}
          </Text>
        </View>
      </View>

      {estado.loading ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : (
        <FlatList
          data={likes}
          keyExtractor={(l) => String(l.id)}
          renderItem={({ item }) => (
            <LikeCard
              like={item}
              ocupado={ocupado === item.id}
              onVer={setPerfil}
              onPassar={passar}
              onCurtir={curtir}
              styles={styles}
              colors={colors}
            />
          )}
          contentContainerStyle={[styles.list, !total && styles.listEmpty]}
          refreshControl={<RefreshControl refreshing={estado.refreshing} onRefresh={() => carregar(true)} tintColor={colors.accent} colors={[colors.primary]} />}
          ListEmptyComponent={
            <View style={styles.empty} testID="likes-empty">
              <View style={styles.emptyIcon}>
                <Ionicons name="heart-outline" size={30} color={colors.accent} />
              </View>
              <Text style={styles.emptyTitle}>{estado.erro || "Ninguém novo por aqui ainda"}</Text>
              <Text style={styles.emptyText}>
                Quando alguém curtir você no Descobrir ou numa comunidade, aparece aqui para você dar Match de volta.
              </Text>
            </View>
          }
        />
      )}

      <MemberProfileModal
        visible={!!perfil}
        userId={perfil?.id}
        name={perfil?.name}
        avatar={perfil?.avatar}
        community={perfil?.communityId ? { id: perfil.communityId, name: perfil.communityName } : undefined}
        onClose={() => setPerfil(null)}
        onRelationChange={(id, nova) => {
          if (nova.relationshipWithMe === "matched") tirar(id);
        }}
      />
      <MatchCelebrationModal
        visible={!!match}
        isSuperMatch={Boolean(match?.isSuperMatch)}
        other={{ name: match?.like?.name, avatar: match?.like?.avatar }}
        onOpenChat={match?.conversationId != null ? abrirChatDoMatch : undefined}
        onClose={() => setMatch(null)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: spacing.sm,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
    headerTexts: { flex: 1, minWidth: 0 },
    title: { ...typography.h2, color: colors.textPrimary },
    subtitle: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
    loading: { marginTop: spacing.xl },
    list: { padding: spacing.md, rowGap: spacing.sm },
    listEmpty: { flexGrow: 1, justifyContent: "center" },
    // Super Match: borda âmbar, fundo levemente dourado e selo no topo.
    cardSuper: {
      borderColor: "#F59E0B",
      borderWidth: 1.5,
      backgroundColor: colors.scheme === "dark" ? "#2A2113" : "#FFF8E6",
      paddingTop: spacing.md + 4,
    },
    superSelo: {
      position: "absolute",
      top: -9,
      left: spacing.md,
      flexDirection: "row",
      alignItems: "center",
      columnGap: 3,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: "#F59E0B",
      zIndex: 1,
    },
    superSeloTexto: { fontSize: 11, fontWeight: "800", color: "#1F1300" },
    card: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: spacing.sm,
      padding: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    cardMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", columnGap: 12 },
    photosCount: {
      position: "absolute",
      bottom: -2,
      right: -2,
      flexDirection: "row",
      alignItems: "center",
      columnGap: 2,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 8,
      backgroundColor: colors.primary,
    },
    photosCountText: { fontSize: 10, fontWeight: "700", color: colors.onPrimary },
    texts: { flex: 1, minWidth: 0, rowGap: 3 },
    name: { ...typography.bodyStrong, color: colors.textPrimary },
    badges: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 },
    communityChip: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 4,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.primarySoft,
      maxWidth: "100%",
    },
    communityText: { ...typography.caption, color: colors.accent, fontWeight: "600", flexShrink: 1 },
    bio: { ...typography.caption, color: colors.textSecondary },
    link: { ...typography.caption, color: colors.accent, fontWeight: "600" },
    buttons: { flexDirection: "row", columnGap: spacing.xs },
    round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
    pass: { backgroundColor: colors.dangerSoft },
    pressed: { opacity: 0.7 },
    empty: { alignItems: "center", paddingHorizontal: spacing.lg, rowGap: spacing.sm },
    emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft },
    emptyTitle: { ...typography.h3, color: colors.textPrimary, textAlign: "center" },
    emptyText: { ...typography.body, color: colors.textSecondary, textAlign: "center", lineHeight: 21 },
  });
