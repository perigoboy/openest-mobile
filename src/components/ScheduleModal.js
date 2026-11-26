// src/components/ScheduleModal.js
// Front — modal de "Agendar Encontro" (espelha o ScheduleModal do web).
// Monta o payload { conversation_id, other_user_id, titulo, scheduled_at,
// local, nota } e devolve via onSubmit; o Chat envia como [CONVITE_EVENTO].
import React, { useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { radius, spacing, typography } from "../styles/theme";
import { useTheme, useThemedStyles } from "../contexts/ThemeContext";

// "YYYY-MM-DDTHH:mm" no horário local (mesmo formato do datetime-local do web).
export function formatDateTimeLocal(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Junta o DIA de `day` com a HORA de `time` (segundos zerados).
export function combineDateAndTime(day, time) {
  const d = new Date(day);
  d.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return d;
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export function formatDateTimeLabel(date) {
  if (!(date instanceof Date)) return "Escolher data e hora";
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

// `heading`, `subtitle`, `initialTitle` e `submitLabel` deixam o mesmo modal
// servir também para "Criar evento" da comunidade (padrão: convite do chat).
export default function ScheduleModal({
  visible, contactName, conversationId, otherUserId, onClose, onSubmit,
  heading = "Agendar Encontro",
  subtitle,
  initialTitle,
  submitLabel = "Enviar Convite",
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const tituloPadrao = initialTitle ?? `Encontro com ${contactName || "Usuário"}`;
  const [titulo, setTitulo] = useState(tituloPadrao);
  const [date, setDate] = useState(null);
  const [local, setLocal] = useState("");
  const [nota, setNota] = useState("");
  // iOS: picker embutido com rascunho; Android usa o diálogo nativo imperativo.
  const [iosPickerOpen, setIosPickerOpen] = useState(false);
  const [iosDraft, setIosDraft] = useState(() => new Date());
  const pickerBusy = useRef(false);
  // Estável enquanto o modal está aberto (sem `new Date()` a cada render).
  const minDate = useMemo(() => startOfToday(), [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  function reset() {
    setTitulo(tituloPadrao);
    setDate(null);
    setLocal("");
    setNota("");
    setIosPickerOpen(false);
    pickerBusy.current = false;
  }

  function close() {
    reset();
    onClose?.();
  }

  // Android: data → hora, cada uma num diálogo nativo aberto UMA vez por toque.
  // (O componente declarativo reabria o diálogo a cada render — `value` com
  // `new Date()` e `onChange` novo — e o dia voltava para hoje.)
  function openAndroidPickers() {
    if (pickerBusy.current) return;
    pickerBusy.current = true;
    const base = date || new Date();
    const done = () => { pickerBusy.current = false; };

    DateTimePickerAndroid.open({
      value: base,
      mode: "date",
      minimumDate: minDate,
      onValueChange: (_event, pickedDay) => {
        if (!(pickedDay instanceof Date)) return done();
        // Mantém o dia escolhido e parte da hora já escolhida (ou a atual).
        const day = combineDateAndTime(pickedDay, base);
        DateTimePickerAndroid.open({
          value: day,
          mode: "time",
          is24Hour: true,
          onValueChange: (_e, pickedTime) => {
            if (pickedTime instanceof Date) setDate(combineDateAndTime(day, pickedTime));
            done();
          },
          onDismiss: done,
          onError: done,
        });
      },
      onDismiss: done,
      onError: done,
    });
  }

  function openPicker() {
    if (Platform.OS === "android") {
      openAndroidPickers();
      return;
    }
    setIosDraft(date || new Date());
    setIosPickerOpen(true);
  }

  function confirmIosPicker() {
    setDate(iosDraft);
    setIosPickerOpen(false);
  }

  function handleSubmit() {
    if (!date) return;
    onSubmit?.({
      conversation_id: conversationId,
      other_user_id: otherUserId,
      titulo: titulo.trim() || tituloPadrao,
      scheduled_at: formatDateTimeLocal(date),
      local: local.trim(),
      nota: nota.trim(),
    });
    reset();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.card} testID="schedule-modal">
          <View style={styles.header}>
            <Ionicons name="calendar" size={22} color={colors.primaryLight} />
            <Text style={styles.title}>{heading}</Text>
            <TouchableOpacity
              testID="schedule-close"
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel="Fechar agendamento"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </TouchableOpacity>
          </View>
          <Text style={styles.subtitle}>{subtitle ?? `com ${contactName || "Usuário"}`}</Text>

          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Título</Text>
            <TextInput
              testID="schedule-titulo"
              style={styles.input}
              value={titulo}
              onChangeText={setTitulo}
              placeholder="Ex: Café no centro"
              placeholderTextColor={colors.textMuted}
              maxLength={100}
              accessibilityLabel="Título do encontro"
            />

            <Text style={styles.label}>Data e hora *</Text>
            <TouchableOpacity
              testID="schedule-pick-datetime"
              style={styles.input}
              onPress={openPicker}
              accessibilityRole="button"
              accessibilityLabel="Escolher data e hora do encontro"
            >
              <Text style={[styles.dateText, !date && styles.datePlaceholder]}>{formatDateTimeLabel(date)}</Text>
            </TouchableOpacity>

            <Text style={styles.label}>Local</Text>
            <TextInput
              testID="schedule-local"
              style={styles.input}
              value={local}
              onChangeText={setLocal}
              placeholder="Ex: Praça do Ferreira"
              placeholderTextColor={colors.textMuted}
              maxLength={200}
              accessibilityLabel="Local do encontro"
            />

            <Text style={styles.label}>Nota (opcional)</Text>
            <TextInput
              testID="schedule-nota"
              style={[styles.input, styles.textArea]}
              value={nota}
              onChangeText={setNota}
              placeholder="Algum detalhe extra..."
              placeholderTextColor={colors.textMuted}
              maxLength={300}
              multiline
              accessibilityLabel="Nota do encontro"
            />

            <TouchableOpacity
              testID="schedule-submit"
              style={[styles.submit, !date && styles.submitDisabled]}
              onPress={handleSubmit}
              disabled={!date}
              accessibilityRole="button"
              accessibilityLabel={submitLabel === "Enviar Convite" ? "Enviar convite de encontro" : submitLabel}
              accessibilityState={{ disabled: !date }}
            >
              <Text style={styles.submitText}>{submitLabel}</Text>
            </TouchableOpacity>
          </ScrollView>

          {iosPickerOpen ? (
            <View testID="schedule-ios-picker">
              <DateTimePicker
                testID="schedule-datetimepicker"
                value={iosDraft}
                mode="datetime"
                display="spinner"
                minimumDate={minDate}
                onValueChange={(_event, selected) => {
                  if (selected instanceof Date) setIosDraft(selected);
                }}
                onDismiss={() => setIosPickerOpen(false)}
              />
              <TouchableOpacity
                testID="schedule-picker-confirm"
                style={styles.pickerConfirm}
                onPress={confirmIosPicker}
                accessibilityRole="button"
                accessibilityLabel="Confirmar data e hora"
              >
                <Text style={styles.pickerConfirmText}>Confirmar</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  card: {
    maxHeight: "85%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
  },
  header: { flexDirection: "row", alignItems: "center", columnGap: spacing.sm },
  title: { ...typography.h3, color: colors.text, flex: 1 },
  subtitle: { ...typography.body, color: colors.textMuted, marginTop: spacing.xs, marginBottom: spacing.md },
  label: { ...typography.caption, color: colors.textMuted, marginBottom: spacing.xs, marginTop: spacing.sm },
  input: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    ...typography.body,
    justifyContent: "center",
  },
  textArea: { minHeight: 80, textAlignVertical: "top" },
  dateText: { ...typography.body, color: colors.text },
  datePlaceholder: { color: colors.textMuted },
  submit: {
    marginTop: spacing.lg,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  submitDisabled: { opacity: 0.5 },
  pickerConfirm: { alignSelf: "flex-end", paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  pickerConfirmText: { ...typography.body, color: colors.primaryLight, fontWeight: "700" },
  submitText: { ...typography.h3, color: colors.white },
});
