// Quem confirmou presença (eventos da comunidade e Encontros):
//   <ConfirmedPreview>  avatares sobrepostos + "Vão: Ana, Bia e mais 2" (toque abre a lista)
//   <WhoIsGoingSheet>   folha "Quem vai" com todos; tocar numa pessoa abre o
//                       perfil dela (Stories + Curtir / Dar Match).
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Avatar from "./Avatar";
import { BottomSheet } from "./BottomSheet";
import MemberProfileModal from "./MemberProfileModal";
import { ProfileBadge } from "./communities/CommunityBits";
import { useAuth } from "../contexts/AuthContext";
import { useTheme, useThemedStyles } from "../contexts/ThemeContext";
import { resolveMediaUrl } from "../utils/mediaUrl";
import { spacing, typography } from "../styles/theme";

const foto = (url) => (url ? resolveMediaUrl(url) || url : undefined);

// "Ana", "Ana e Bia", "Ana, Bia e Caio", "Ana, Bia e mais 3".
export function nomesConfirmados(users = [], meuId = "") {
  const nomes = users.map((u) => (String(u.id) === String(meuId) ? "Você" : u.name || "Alguém"));
  if (nomes.length <= 1) return nomes[0] || "";
  if (nomes.length <= 3) return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
  return `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`;
}

export function AvatarStack({ users = [], max = 3, size = 26 }) {
  const styles = useThemedStyles(createStyles);
  const visiveis = users.slice(0, max);
  const resto = users.length - visiveis.length;
  return (
    <View style={styles.stack} pointerEvents="none">
      {visiveis.map((u, i) => (
        <View key={u.id || i} style={[styles.stackItem, { marginLeft: i === 0 ? 0 : -size * 0.35, zIndex: max - i }]}>
          <Avatar uri={foto(u.avatar)} name={u.name} size={size} />
        </View>
      ))}
      {resto > 0 ? (
        <View style={[styles.more, { width: size, height: size, borderRadius: size / 2, marginLeft: -size * 0.35 }]}>
          <Text style={styles.moreText}>+{resto}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function ConfirmedPreview({ users = [], prefix = "Vão", onPress, testID }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user } = useAuth();
  if (!users.length) return null;
  const texto = `${prefix}: ${nomesConfirmados(users, user?.id)}`;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.preview, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${texto}. Toque para ver quem vai`}
      hitSlop={6}
    >
      <AvatarStack users={users} />
      <Text style={styles.previewText} numberOfLines={1}>{texto}</Text>
      {onPress ? <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} /> : null}
    </Pressable>
  );
}

export function WhoIsGoingSheet({ visible, users = [], title = "Quem vai", subtitle, community, onClose }) {
  return visible ? <WhoIsGoing users={users} title={title} subtitle={subtitle} community={community} onClose={onClose} /> : null;
}

function WhoIsGoing({ users, title, subtitle, community, onClose }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { user } = useAuth();
  const meuId = user?.id != null ? String(user.id) : "";
  const [perfil, setPerfil] = useState(null);
  const total = users.length;
  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={title}
      subtitle={subtitle || `${total} confirmado${total === 1 ? "" : "s"}`}
      testID="who-is-going-sheet"
    >
      <ScrollView style={styles.list}>
        {users.map((u) => {
          const souEu = String(u.id) === meuId;
          return (
            <Pressable
              key={u.id}
              testID={`going-${u.id}`}
              onPress={souEu ? undefined : () => setPerfil(u)}
              disabled={souEu}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              accessibilityRole={souEu ? undefined : "button"}
              accessibilityLabel={souEu ? "Você" : `Ver perfil de ${u.name}`}
            >
              <Avatar uri={foto(u.avatar)} name={u.name} size={42} />
              <View style={styles.rowTexts}>
                <Text style={styles.name} numberOfLines={1}>{souEu ? `${u.name} (você)` : u.name}</Text>
                <ProfileBadge label={u.relationship_label} />
              </View>
              {u.status === "pending" ? <Text style={styles.pending}>Aguardando</Text> : null}
              {souEu ? null : <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />}
            </Pressable>
          );
        })}
      </ScrollView>
      <MemberProfileModal
        visible={!!perfil}
        userId={perfil?.id}
        name={perfil?.name}
        avatar={foto(perfil?.avatar)}
        community={community}
        onClose={() => setPerfil(null)}
      />
    </BottomSheet>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    stack: { flexDirection: "row", alignItems: "center" },
    stackItem: { borderRadius: 999, borderWidth: 2, borderColor: colors.surface },
    more: { alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted, borderWidth: 2, borderColor: colors.surface },
    moreText: { ...typography.caption, fontSize: 10, fontWeight: "700", color: colors.textSecondary },
    preview: { flexDirection: "row", alignItems: "center", columnGap: 8, paddingVertical: 4, alignSelf: "stretch" },
    previewText: { ...typography.caption, color: colors.textSecondary, flex: 1 },
    pressed: { opacity: 0.7 },
    list: { maxHeight: 440 },
    row: { flexDirection: "row", alignItems: "center", columnGap: 12, paddingVertical: 8 },
    rowTexts: { flex: 1, minWidth: 0, rowGap: 3 },
    name: { ...typography.bodyStrong, color: colors.textPrimary },
    pending: { ...typography.caption, color: colors.textTertiary },
  });
