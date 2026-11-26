// Perfil de outra pessoa (membro de comunidade, autor de mensagem, quem
// curtiu ou quem vai a um evento): todas as fotos no padrão Stories e, no
// rodapé, nome, idade, formato, comunidade em comum, bio e o botão conforme a
// relação comigo:
//   'none'        → "Curtir / Dar Match"   (envia e vira "Curtida enviada")
//   'liked_me'    → "Curtir de volta (Dar Match)" em destaque (vira Match na hora)
//   'liked_by_me' → "Curtida enviada"      (desabilitado)
//   'matched'     → "Abrir chat privado"
import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import ProfileStoriesModal from "./ProfileStoriesModal";
import MatchCelebrationModal from "./MatchCelebrationModal";
import { useTheme } from "../contexts/ThemeContext";
import { fetchUserProfile, likeUser, refreshLikesCount, relationAction } from "../services/likes";
import { navigateToChat } from "../routes/navigationRef";
import { radius, spacing, typography } from "../styles/theme";

const WHITE = "#FFFFFF";

export const apiErrorText = (err, fallback = "Não foi possível concluir agora.") =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

// Curtir com 1 toque (usado também no menu da mensagem do chat de grupo).
// Devolve a nova relação: { relationshipWithMe, conversationId }.
export async function enviarCurtida(userId, { community } = {}) {
  const r = await likeUser(userId, community?.id ? { source: "community", communityId: community.id } : {});
  refreshLikesCount();
  return r?.matched
    ? { relationshipWithMe: "matched", conversationId: r.conversationId || r.match?.conversationId || null }
    : { relationshipWithMe: "liked_by_me", conversationId: null };
}

export default function MemberProfileModal({ visible, userId, name, avatar, community, onClose, onRelationChange }) {
  if (!visible || !userId) return null;
  return (
    <MemberProfile
      userId={userId}
      name={name}
      avatar={avatar}
      community={community}
      onClose={onClose}
      onRelationChange={onRelationChange}
    />
  );
}

function MemberProfile({ userId, name, avatar, community, onClose, onRelationChange }) {
  const { colors } = useTheme();
  const [relacao, setRelacao] = useState(null); // { relationshipWithMe, conversationId }
  const [enviando, setEnviando] = useState(false);
  // Retorno visual no próprio rodapé (um toast ficaria atrás do Modal).
  const [aviso, setAviso] = useState(null); // { text, error }
  const [celebrar, setCelebrar] = useState(false); // "É um Match!" por cima do perfil

  const carregar = () =>
    fetchUserProfile(userId).then((perfil) => {
      setRelacao({ relationshipWithMe: perfil?.relationshipWithMe || "none", conversationId: perfil?.conversationId || null });
      return perfil;
    });

  function abrirChat(perfil, rel = relacao) {
    setCelebrar(false);
    onClose?.();
    navigateToChat(rel?.conversationId, { id: userId, name: perfil?.name || name, avatar: perfil?.avatar || avatar || null });
  }

  async function agir(perfil) {
    const atual = relacao?.relationshipWithMe || "none";
    if (atual === "matched") {
      abrirChat(perfil);
      return;
    }
    if (atual === "liked_by_me" || enviando) return;
    setEnviando(true);
    try {
      const nova = await enviarCurtida(userId, { community });
      setRelacao(nova);
      onRelationChange?.(userId, nova);
      const quem = perfil?.name || name || "A pessoa";
      setAviso({
        text: nova.relationshipWithMe === "matched"
          ? `É um Match com ${quem}! Agora vocês podem conversar no privado.`
          : "Curtida enviada! O usuário será notificado.",
      });
      if (nova.relationshipWithMe === "matched") setCelebrar(true);
    } catch (err) {
      setAviso({ text: apiErrorText(err), error: true });
    } finally {
      setEnviando(false);
    }
  }

  const rodape = (perfil) => {
    const acao = relationAction(relacao?.relationshipWithMe || perfil?.relationshipWithMe);
    const comum = community?.name || perfil?.commonCommunities?.[0]?.name || null;
    const idade = perfil?.age != null ? `, ${perfil.age}` : "";
    const destaque = acao?.highlight;
    const pronto = acao?.key === "sent";
    return (
      <View style={styles.info} testID="member-profile-footer">
        {/* Dentro do Modal dos Stories: aparece por cima dele (Android e iOS). */}
        <MatchCelebrationModal
          visible={celebrar}
          other={{ name: perfil?.name || name, avatar: perfil?.avatar || avatar }}
          onOpenChat={relacao?.conversationId != null ? () => abrirChat(perfil) : undefined}
          onClose={() => setCelebrar(false)}
        />
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1}>{`${perfil?.name || name || "Perfil"}${idade}`}</Text>
          {perfil?.relationship_label ? (
            <View style={[styles.badge, { backgroundColor: colors.primary }]} testID="member-profile-badge">
              <Text style={styles.badgeText}>{perfil.relationship_label}</Text>
            </View>
          ) : null}
        </View>
        {comum ? (
          <View style={styles.metaRow}>
            <Ionicons name="people-outline" size={14} color="rgba(255,255,255,0.85)" />
            <Text style={styles.meta} numberOfLines={1}>{`Comunidade em comum: ${comum}`}</Text>
          </View>
        ) : null}
        {perfil?.bio ? <Text style={styles.bio} numberOfLines={3}>{perfil.bio}</Text> : null}
        {aviso ? (
          <Text style={[styles.aviso, aviso.error && styles.avisoErro]} testID="member-profile-feedback" accessibilityLiveRegion="polite">
            {aviso.text}
          </Text>
        ) : null}
        {acao ? (
          <Pressable
            testID={`member-profile-action-${acao.key}`}
            onPress={() => agir(perfil)}
            disabled={pronto || enviando}
            style={({ pressed }) => [
              styles.action,
              // Verde escuro (successDark): texto branco com 4,7:1 (o success dava 2,7:1).
              { backgroundColor: destaque ? colors.successDark || colors.success : pronto ? "rgba(255,255,255,0.18)" : colors.primary },
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={acao.label}
            accessibilityState={{ disabled: pronto || enviando, busy: enviando }}
          >
            {enviando ? (
              <ActivityIndicator color={WHITE} />
            ) : (
              <>
                <Ionicons name={acao.icon} size={20} color={WHITE} />
                <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{acao.label}</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <ProfileStoriesModal
      visible
      contactName={name}
      contactPhoto={avatar}
      loadProfile={carregar}
      footer={rodape}
      closeLabel="Fechar perfil"
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  info: { rowGap: spacing.xs + 2 },
  titleRow: { flexDirection: "row", alignItems: "center", columnGap: spacing.sm },
  title: { ...typography.h2, color: WHITE, flexShrink: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill },
  badgeText: { ...typography.caption, fontWeight: "700", color: WHITE },
  metaRow: { flexDirection: "row", alignItems: "center", columnGap: 6 },
  meta: { ...typography.caption, color: "rgba(255,255,255,0.85)", flexShrink: 1 },
  bio: { ...typography.body, color: "rgba(255,255,255,0.92)", lineHeight: 20 },
  aviso: { ...typography.caption, color: "#B7F5CF", fontWeight: "600" },
  avisoErro: { color: "#FFB4B4" },
  action: {
    marginTop: spacing.xs,
    height: 50,
    borderRadius: radius.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    columnGap: spacing.sm,
  },
  actionText: { ...typography.bodyStrong, color: WHITE },
  pressed: { opacity: 0.85 },
});
