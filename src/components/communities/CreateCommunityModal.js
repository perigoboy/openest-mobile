// "Nova comunidade" (mobile): foto, nome, descrição, categoria, privacidade e
// os Matches que já entram junto. Tela cheia, no padrão dos formulários do app.
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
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
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";
import { pickImage } from "../../services/imageSource";
import {
  COMMUNITY_CATEGORIES,
  PRIVACY_OPTIONS,
  apiError,
  createCommunity,
  fetchMyMatches,
  uploadCommunityAvatar,
} from "../../services/communities";
import { MatchPickerList, useSelecao } from "./CommunitySheets";

function CreateCommunityContent({ onClose, onCreated }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Geral");
  const [privacy, setPrivacy] = useState("open");
  const [foto, setFoto] = useState(null);
  const [matches, setMatches] = useState({ loading: true, list: [] });
  const [selected, toggle] = useSelecao();
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    fetchMyMatches()
      .then((list) => { if (ativo) setMatches({ loading: false, list }); })
      .catch(() => { if (ativo) setMatches({ loading: false, list: [] }); });
    return () => { ativo = false; };
  }, []);

  async function escolherFoto() {
    try {
      const asset = await pickImage("gallery", { allowsEditing: true, aspect: [1, 1], quality: 0.7 });
      if (asset) setFoto(asset);
    } catch (err) {
      setErro(err?.message || "Não foi possível abrir a galeria.");
    }
  }

  const valido = name.trim().length >= 3;

  async function criar() {
    if (!valido) return setErro("Dê um nome com pelo menos 3 letras.");
    setSaving(true);
    setErro("");
    try {
      const avatar_url = foto ? await uploadCommunityAvatar(foto) : null;
      const comunidade = await createCommunity({
        name: name.trim(), description: description.trim(), category, privacy, avatar_url, initialMemberIds: [...selected],
      });
      onCreated?.(comunidade);
    } catch (err) {
      setErro(apiError(err, "Não foi possível criar a comunidade."));
      setSaving(false);
    }
    return undefined;
  }

  return (
    <Modal visible animationType="slide" onRequestClose={saving ? undefined : onClose}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]} testID="create-community-modal">
        <View style={styles.header}>
          <Pressable onPress={onClose} disabled={saving} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cancelar">
            <Ionicons name="close" size={26} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle} accessibilityRole="header">Nova comunidade</Text>
          <Pressable
            testID="create-community-submit"
            onPress={criar}
            disabled={saving || !valido}
            style={({ pressed }) => [styles.headerAction, (saving || !valido) && styles.disabled, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving || !valido }}
          >
            {saving ? <ActivityIndicator size="small" color={colors.onPrimary} /> : <Text style={styles.headerActionText}>Criar</Text>}
          </Pressable>
        </View>

        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.intro}>Reúna seus Matches com um canal de Avisos, grupos temáticos e eventos.</Text>

            <View style={styles.photoRow}>
              <Pressable onPress={escolherFoto} style={styles.photo} accessibilityRole="button" accessibilityLabel="Escolher foto da comunidade" testID="community-photo">
                {foto?.uri ? <Image source={{ uri: foto.uri }} style={styles.photoImage} /> : <Ionicons name="camera-outline" size={26} color={colors.textTertiary} />}
              </Pressable>
              <View style={styles.flex}>
                <Text style={styles.label}>Nome</Text>
                <TextInput
                  testID="community-name"
                  value={name}
                  onChangeText={setName}
                  maxLength={80}
                  placeholder="Ex.: Casais Liberais do Recife"
                  placeholderTextColor={colors.textTertiary}
                  style={styles.input}
                  accessibilityLabel="Nome da comunidade"
                />
              </View>
            </View>

            <Text style={styles.label}>Descrição</Text>
            <TextInput
              testID="community-description"
              value={description}
              onChangeText={setDescription}
              maxLength={1000}
              multiline
              placeholder="Do que se trata, regras de convivência…"
              placeholderTextColor={colors.textTertiary}
              style={[styles.input, styles.textArea]}
              accessibilityLabel="Descrição da comunidade"
            />

            <Text style={styles.label}>Categoria</Text>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {COMMUNITY_CATEGORIES.map((c) => (
                <Pressable
                  key={c}
                  testID={`category-${c}`}
                  onPress={() => setCategory(c)}
                  style={[styles.chip, category === c && styles.chipOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: category === c }}
                >
                  <Text style={[styles.chipText, category === c && styles.chipTextOn]}>{c}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Privacidade</Text>
            <View style={styles.privacyList} accessibilityRole="radiogroup">
              {PRIVACY_OPTIONS.map((p) => {
                const on = privacy === p.value;
                return (
                  <Pressable
                    key={p.value}
                    testID={`privacy-${p.value}`}
                    onPress={() => setPrivacy(p.value)}
                    style={[styles.privacy, on && styles.privacyOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${p.label}. ${p.description}`}
                  >
                    <Ionicons name={p.icon} size={20} color={on ? colors.accent : colors.textSecondary} />
                    <View style={styles.flex}>
                      <Text style={[styles.privacyTitle, on && styles.privacyTitleOn]}>{p.label}</Text>
                      <Text style={styles.privacyText}>{p.description}</Text>
                    </View>
                    <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={20} color={on ? colors.primary : colors.textTertiary} />
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>
              Adicionar Matches agora <Text style={styles.labelHint}>({selected.size} selecionado{selected.size === 1 ? "" : "s"})</Text>
            </Text>
            <MatchPickerList
              matches={matches.list}
              loading={matches.loading}
              selected={selected}
              onToggle={toggle}
              scroll={false}
              emptyText="Você ainda não tem Matches. Dá para adicionar depois."
            />
            {erro ? <Text style={styles.error} testID="create-community-error">{erro}</Text> : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

export default function CreateCommunityModal({ visible, ...props }) {
  return visible ? <CreateCommunityContent {...props} /> : null;
}

const createStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.surface },
    flex: { flex: 1 },
    header: {
      height: 56,
      flexDirection: "row",
      alignItems: "center",
      columnGap: spacing.md,
      paddingHorizontal: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerTitle: { flex: 1, ...typography.h3, color: colors.textPrimary },
    headerAction: { minWidth: 72, height: 36, paddingHorizontal: 16, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
    headerActionText: { ...typography.bodyStrong, color: colors.onPrimary },
    disabled: { opacity: 0.5 },
    pressed: { opacity: 0.75 },
    content: { padding: spacing.md, paddingBottom: spacing.xl },
    intro: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.md, lineHeight: 21 },
    photoRow: { flexDirection: "row", alignItems: "flex-end", columnGap: spacing.md },
    photo: {
      width: 68,
      height: 68,
      borderRadius: 20,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    photoImage: { width: "100%", height: "100%" },
    label: { ...typography.label, color: colors.textSecondary, marginTop: spacing.md, marginBottom: 6 },
    labelHint: { fontWeight: "400", color: colors.textTertiary },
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
    textArea: { minHeight: 80, textAlignVertical: "top" },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
    chipOn: { backgroundColor: colors.primarySoft, borderColor: "transparent" },
    chipText: { ...typography.body, color: colors.textSecondary },
    chipTextOn: { color: colors.accent, fontWeight: "700" },
    privacyList: { rowGap: 8 },
    privacy: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 12,
      padding: 12,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    privacyOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    privacyTitle: { ...typography.bodyStrong, color: colors.textPrimary },
    privacyTitleOn: { color: colors.accent },
    privacyText: { ...typography.caption, color: colors.textSecondary },
    error: { ...typography.body, color: colors.dangerText, marginTop: spacing.md },
  });
