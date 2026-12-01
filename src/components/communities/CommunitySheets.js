// Folhas e modais das Comunidades (mobile): lista de Matches com seleção,
// "Adicionar Matches", novo grupo, participantes (com pedidos de entrada) e
// membros de um subgrupo (toque no nome do grupo, no chat).
// Tocar num participante abre o perfil dele (Stories + Curtir / Dar Match).
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Avatar from "../Avatar";
import { BottomSheet } from "../BottomSheet";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";
import {
  addMatchesToCommunity,
  apiError,
  approveRequest,
  createGroup,
  fetchEligibleMatches,
  fetchGroupMembers,
  fetchMembers,
  fetchRequests,
  rejectRequest,
} from "../../services/communities";
import { ProfileBadge, membros, participantes } from "./CommunityBits";
import MemberProfileModal from "../MemberProfileModal";
import { useAuth } from "../../contexts/AuthContext";

const normalizar = (t = "") => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

// Lista de Matches com busca e caixas de seleção (1 toque por pessoa).
export function MatchPickerList({ matches, loading, selected, onToggle, emptyText, maxHeight = 340, scroll = true }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [busca, setBusca] = useState("");
  const visiveis = useMemo(() => {
    const termo = normalizar(busca);
    return termo ? matches.filter((m) => normalizar(m.name).includes(termo)) : matches;
  }, [matches, busca]);

  const linhas = visiveis.map((m) => {
    const marcado = selected.has(m.id);
    return (
      <Pressable
        key={m.id}
        testID={`match-option-${m.id}`}
        onPress={() => onToggle(m.id)}
        style={({ pressed }) => [styles.matchRow, marcado && styles.matchRowSelected, pressed && styles.pressed]}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: marcado }}
        accessibilityLabel={`${m.name}${m.relationship_label ? `, ${m.relationship_label}` : ""}`}
      >
        <Avatar uri={m.avatar} name={m.name} size={42} />
        <View style={styles.matchTexts}>
          <Text style={styles.matchName} numberOfLines={1}>{m.name}</Text>
          <View style={styles.matchMeta}>
            <ProfileBadge label={m.relationship_label} />
            {m.gender ? <Text style={styles.matchGender}>{m.gender}</Text> : null}
          </View>
        </View>
        <View style={[styles.check, marcado && styles.checkOn]}>
          {marcado ? <Ionicons name="checkmark" size={15} color={colors.onPrimary} /> : null}
        </View>
      </Pressable>
    );
  });

  return (
    <View style={styles.picker}>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.textTertiary} />
        <TextInput
          testID="match-picker-search"
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar nos seus Matches"
          placeholderTextColor={colors.textTertiary}
          style={styles.searchInput}
          autoCorrect={false}
          accessibilityLabel="Buscar nos seus Matches"
        />
      </View>
      {loading ? (
        <ActivityIndicator style={styles.loading} color={colors.primary} />
      ) : visiveis.length ? (
        scroll ? <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled">{linhas}</ScrollView> : <View>{linhas}</View>
      ) : (
        <Text style={styles.empty}>{busca ? `Ninguém com “${busca}” nos seus Matches.` : emptyText}</Text>
      )}
    </View>
  );
}

export function useSelecao() {
  const [selected, setSelected] = useState(() => new Set());
  const toggle = (id) => setSelected((prev) => {
    const novo = new Set(prev);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    return novo;
  });
  return [selected, toggle];
}

// ── Adicionar Matches ──────────────────────────────────────────────────────
function AddMatchesContent({ community, onClose, onAdded }) {
  const styles = useThemedStyles(createStyles);
  const [estado, setEstado] = useState({ loading: true, list: [], canAdd: true });
  const [selected, toggle] = useSelecao();
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    fetchEligibleMatches(community.id)
      .then((r) => { if (ativo) setEstado({ loading: false, list: r.matches, canAdd: r.canAdd }); })
      .catch((err) => { if (ativo) { setEstado({ loading: false, list: [], canAdd: false }); setErro(apiError(err)); } });
    return () => { ativo = false; };
  }, [community.id]);

  async function adicionar() {
    setSaving(true);
    setErro("");
    try {
      onAdded?.(await addMatchesToCommunity(community.id, [...selected]));
    } catch (err) {
      setErro(apiError(err, "Não foi possível adicionar agora."));
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title="Adicionar Matches"
      subtitle={`Entram em “${community.name}”, no Avisos e no Geral.`}
      testID="add-matches-sheet"
    >
      {estado.canAdd ? (
        <MatchPickerList
          matches={estado.list}
          loading={estado.loading}
          selected={selected}
          onToggle={toggle}
          emptyText="Todos os seus Matches já estão aqui (ou você ainda não tem Matches)."
        />
      ) : (
        <Text style={styles.empty}>Só administradores podem adicionar pessoas nesta comunidade.</Text>
      )}
      {erro ? <Text style={styles.error}>{erro}</Text> : null}
      <Pressable
        testID="add-matches-submit"
        onPress={adicionar}
        disabled={saving || !selected.size || !estado.canAdd}
        style={({ pressed }) => [styles.primary, (saving || !selected.size || !estado.canAdd) && styles.disabled, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ disabled: saving || !selected.size }}
      >
        <Text style={styles.primaryText}>{saving ? "Adicionando…" : `Adicionar${selected.size ? ` (${selected.size})` : ""}`}</Text>
      </Pressable>
    </BottomSheet>
  );
}
export function AddMatchesSheet({ visible, community, ...props }) {
  return visible && community ? <AddMatchesContent community={community} {...props} /> : null;
}

// ── Novo grupo (admins) ────────────────────────────────────────────────────
function CreateGroupContent({ communityId, onClose, onCreated }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState("");

  async function criar() {
    if (name.trim().length < 2) return setErro("Dê um nome ao grupo.");
    setSaving(true);
    setErro("");
    try {
      onCreated?.(await createGroup(communityId, { name: name.trim(), description: description.trim() }));
    } catch (err) {
      setErro(apiError(err, "Não foi possível criar o grupo."));
      setSaving(false);
    }
    return undefined;
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.center} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.card} testID="create-group-modal">
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Novo grupo</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar">
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>
          <Text style={styles.cardSubtitle}>Um assunto ou público da comunidade (ex.: Casais, Solteiros).</Text>
          <Text style={styles.label}>Nome do grupo</Text>
          <TextInput
            testID="group-name"
            value={name}
            onChangeText={setName}
            maxLength={60}
            placeholder="Ex.: Casais"
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
            accessibilityLabel="Nome do grupo"
          />
          <Text style={styles.label}>Descrição (opcional)</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            maxLength={500}
            multiline
            style={[styles.input, styles.textArea]}
            accessibilityLabel="Descrição do grupo"
          />
          {erro ? <Text style={styles.error}>{erro}</Text> : null}
          <Pressable
            testID="create-group-submit"
            onPress={criar}
            disabled={saving}
            style={({ pressed }) => [styles.primary, saving && styles.disabled, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>{saving ? "Criando…" : "Criar grupo"}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function CreateGroupModal({ visible, ...props }) {
  return visible ? <CreateGroupContent {...props} /> : null;
}

// ── Participantes da comunidade (+ pedidos de entrada para admins) ou, com
// `group`, os membros de um subgrupo (toque no nome do grupo, no chat) ─────
function MembersContent({ community, group, onClose, onChanged }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [estado, setEstado] = useState({ loading: true, members: [], requests: [] });
  const [versao, setVersao] = useState(0);
  const [ocupado, setOcupado] = useState(null);
  const [erro, setErro] = useState("");
  const [perfil, setPerfil] = useState(null);
  // O chat do grupo só conhece o id da comunidade: o nome vem com a lista.
  const [nomeDaComunidade, setNomeDaComunidade] = useState(community.name || "");
  const { user } = useAuth();
  const meuId = user?.id != null ? String(user.id) : "";
  const groupId = group?.id ?? null;

  useEffect(() => {
    let ativo = true;
    const carregar = groupId != null
      ? fetchGroupMembers(community.id, groupId).then((r) => {
        if (ativo && r.community?.name) setNomeDaComunidade(r.community.name);
        return [r.members, []];
      })
      : Promise.all([fetchMembers(community.id), community.is_admin ? fetchRequests(community.id) : Promise.resolve([])]);
    carregar
      .then(([members, requests]) => { if (ativo) setEstado({ loading: false, members, requests }); })
      .catch((err) => { if (ativo) { setEstado((e) => ({ ...e, loading: false })); setErro(apiError(err)); } });
    return () => { ativo = false; };
  }, [community.id, community.is_admin, groupId, versao]);

  async function responder(userId, aprovar) {
    setOcupado(userId);
    try {
      if (aprovar) await approveRequest(community.id, userId);
      else await rejectRequest(community.id, userId);
      setVersao((v) => v + 1);
      onChanged?.();
    } catch (err) {
      setErro(apiError(err));
    } finally {
      setOcupado(null);
    }
  }

  const doGrupo = groupId != null;
  const subtitulo = doGrupo ? [group.name, nomeDaComunidade].filter(Boolean).join(" · ") : community.name;
  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={doGrupo ? "Membros do grupo" : "Participantes"}
      subtitle={subtitulo}
      testID={doGrupo ? "group-members-sheet" : "members-sheet"}
    >
      <ScrollView style={styles.membersScroll}>
        {estado.requests.length ? (
          <>
            <Text style={styles.sectionTitle}>Pedidos de entrada</Text>
            {estado.requests.map((r) => (
              <View key={r.id} style={styles.memberRow}>
                <Avatar uri={r.avatar} name={r.name} size={40} />
                <View style={styles.matchTexts}>
                  <Text style={styles.matchName} numberOfLines={1}>{r.name}</Text>
                  <ProfileBadge label={r.relationship_label} />
                </View>
                <Pressable
                  onPress={() => responder(r.id, false)}
                  disabled={ocupado === r.id}
                  style={styles.iconAction}
                  accessibilityRole="button"
                  accessibilityLabel={`Recusar ${r.name}`}
                >
                  <Ionicons name="close" size={18} color={colors.dangerText} />
                </Pressable>
                <Pressable
                  testID={`approve-${r.id}`}
                  onPress={() => responder(r.id, true)}
                  disabled={ocupado === r.id}
                  style={[styles.smallPrimary, ocupado === r.id && styles.disabled]}
                  accessibilityRole="button"
                  accessibilityLabel={`Aprovar ${r.name}`}
                >
                  <Text style={styles.primaryText}>Aprovar</Text>
                </Pressable>
              </View>
            ))}
          </>
        ) : null}
        <Text style={styles.sectionTitle}>
          {estado.loading ? "Carregando…" : doGrupo ? membros(estado.members.length) : participantes(estado.members.length)}
        </Text>
        {estado.members.map((m) => {
          const souEu = String(m.id) === meuId;
          return (
            <Pressable
              key={m.id}
              testID={`member-${m.id}`}
              onPress={souEu ? undefined : () => setPerfil(m)}
              disabled={souEu}
              style={({ pressed }) => [styles.memberRow, pressed && styles.pressed]}
              accessibilityRole={souEu ? undefined : "button"}
              accessibilityLabel={souEu ? `${m.name} (você)` : `Ver perfil de ${m.name}`}
            >
              <Avatar uri={m.avatar} name={m.name} size={40} />
              <View style={styles.matchTexts}>
                <Text style={styles.matchName} numberOfLines={1}>{souEu ? `${m.name} (você)` : m.name}</Text>
                <ProfileBadge label={m.relationship_label} />
              </View>
              {m.role === "admin" ? <Text style={styles.adminTag}>Admin</Text> : null}
              {souEu ? null : <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />}
            </Pressable>
          );
        })}
        {erro ? <Text style={styles.error}>{erro}</Text> : null}
      </ScrollView>
      {/* Dentro da folha (Modal aninhado): abre por cima dela no Android e no iOS. */}
      <MemberProfileModal
        visible={!!perfil}
        userId={perfil?.id}
        name={perfil?.name}
        avatar={perfil?.avatar}
        community={{ id: community.id, name: community.name || nomeDaComunidade }}
        onClose={() => setPerfil(null)}
      />
    </BottomSheet>
  );
}
export function MembersSheet({ visible, community, ...props }) {
  return visible && community ? <MembersContent community={community} {...props} /> : null;
}
// Membros de um subgrupo: a mesma lista (Admin, Individual/Casal) e o mesmo
// toque → perfil com Stories e Curtir / Dar Match.
export function GroupMembersSheet({ visible, community, group, ...props }) {
  return visible && community && group ? <MembersContent community={community} group={group} {...props} /> : null;
}

const createStyles = (colors) =>
  StyleSheet.create({
    picker: { rowGap: spacing.sm, marginBottom: spacing.sm },
    search: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 8,
      height: 40,
      paddingHorizontal: 12,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
    },
    searchInput: { flex: 1, ...typography.body, color: colors.textPrimary, paddingVertical: 0 },
    loading: { marginVertical: spacing.lg },
    empty: { ...typography.body, color: colors.textSecondary, marginVertical: spacing.md, lineHeight: 21 },
    matchRow: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 12,
      paddingVertical: 8,
      paddingHorizontal: 8,
      borderRadius: radius.md,
    },
    matchRowSelected: { backgroundColor: colors.primarySoft },
    matchTexts: { flex: 1, minWidth: 0, rowGap: 3 },
    matchName: { ...typography.bodyStrong, color: colors.textPrimary },
    matchMeta: { flexDirection: "row", alignItems: "center", columnGap: 6 },
    matchGender: { ...typography.caption, color: colors.textTertiary },
    check: {
      width: 24,
      height: 24,
      borderRadius: 8,
      borderWidth: 2,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    pressed: { opacity: 0.75 },
    primary: {
      marginTop: spacing.sm,
      height: 48,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryText: { ...typography.bodyStrong, color: colors.onPrimary },
    disabled: { opacity: 0.5 },
    error: { ...typography.body, color: colors.dangerText, marginTop: spacing.xs },
    center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.md, backgroundColor: colors.overlay },
    card: {
      width: "100%",
      maxWidth: 420,
      padding: spacing.md,
      borderRadius: radius.xl,
      backgroundColor: colors.surfaceElevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    cardTitle: { ...typography.h3, color: colors.textPrimary },
    cardSubtitle: { ...typography.caption, color: colors.textSecondary, marginTop: 4, marginBottom: spacing.sm },
    label: { ...typography.label, color: colors.textSecondary, marginTop: spacing.sm, marginBottom: 6 },
    input: {
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.inputBg,
      color: colors.textPrimary,
      ...typography.body,
    },
    textArea: { minHeight: 70, textAlignVertical: "top" },
    membersScroll: { maxHeight: 440 },
    sectionTitle: {
      ...typography.caption,
      fontWeight: "700",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: colors.textTertiary,
      marginTop: spacing.sm,
      marginBottom: 4,
    },
    memberRow: { flexDirection: "row", alignItems: "center", columnGap: 12, paddingVertical: 8 },
    adminTag: {
      ...typography.caption,
      fontWeight: "700",
      color: colors.accent,
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      overflow: "hidden",
    },
    iconAction: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.dangerSoft },
    smallPrimary: { height: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
  });
