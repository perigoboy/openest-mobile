// Eventos da comunidade (mobile): próximos e anteriores, confirmar presença
// (o evento entra em Encontros) e criar evento (mesmo seletor de data/hora do
// agendamento do chat).
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useToast } from "../../components";
import ScheduleModal from "../../components/ScheduleModal";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";
import {
  apiError, createCommunityEvent, deleteCommunityEvent, fetchCommunity, fetchCommunityEvents, rsvpCommunityEvent,
} from "../../services/communities";
import { formatarDataEvento } from "../../components/communities/CommunityBits";
import { ConfirmedPreview, WhoIsGoingSheet } from "../../components/ConfirmedUsers";

const diaEMes = (valor) => {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return { dia: "--", mes: "" };
  return { dia: String(d.getDate()).padStart(2, "0"), mes: d.toLocaleString("pt-BR", { month: "short" }).replace(".", "") };
};

function EventCard({ evento, passado, podeApagar, ocupado, onRsvp, onApagar, onVerConfirmados, styles, colors }) {
  const confirmados = Array.isArray(evento.confirmedUsers) ? evento.confirmedUsers : [];
  const total = evento.confirmedCount ?? evento.going_count ?? confirmados.length;
  const { dia, mes } = diaEMes(evento.event_date);
  return (
    <View style={[styles.card, passado && styles.cardPast]} testID={`community-event-${evento.id}`}>
      <View style={styles.date}>
        <Text style={styles.dateDay}>{dia}</Text>
        <Text style={styles.dateMonth}>{mes}</Text>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle}>{evento.title}</Text>
        <Text style={styles.cardLine}><Ionicons name="time-outline" size={13} color={colors.textSecondary} /> {formatarDataEvento(evento.event_date)}</Text>
        {evento.location ? <Text style={styles.cardLine}><Ionicons name="location-outline" size={13} color={colors.textSecondary} /> {evento.location}</Text> : null}
        {evento.description ? <Text style={styles.cardDescription}>{evento.description}</Text> : null}
        <Pressable
          onPress={confirmados.length ? () => onVerConfirmados(evento) : undefined}
          disabled={!confirmados.length}
          hitSlop={6}
          accessibilityRole={confirmados.length ? "button" : undefined}
          testID={`event-count-${evento.id}`}
        >
          <Text style={styles.cardCount}>{total} confirmado{total === 1 ? "" : "s"}</Text>
        </Pressable>
        {/* Quem vai: avatares + nomes; toque abre a lista completa. */}
        <ConfirmedPreview
          users={confirmados}
          prefix={passado ? "Foram" : "Vão"}
          onPress={() => onVerConfirmados(evento)}
          testID={`event-going-${evento.id}`}
        />
        <View style={styles.cardActions}>
          {!passado ? (
            <Pressable
              testID={`rsvp-${evento.id}`}
              onPress={() => onRsvp(evento)}
              disabled={ocupado}
              style={[styles.rsvp, evento.going ? styles.rsvpOn : styles.rsvpOff, ocupado && styles.disabled]}
              accessibilityRole="button"
              accessibilityState={{ selected: evento.going, disabled: ocupado }}
              accessibilityLabel={evento.going ? "Presença confirmada. Toque para cancelar" : "Confirmar presença"}
            >
              {evento.going ? <Ionicons name="checkmark-circle" size={16} color={colors.successText} /> : null}
              <Text style={[styles.rsvpText, evento.going && styles.rsvpTextOn]}>{evento.going ? "Vou" : "Confirmar presença"}</Text>
            </Pressable>
          ) : null}
          {podeApagar ? (
            <Pressable onPress={() => onApagar(evento)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Apagar ${evento.title}`} testID={`delete-event-${evento.id}`}>
              <Ionicons name="trash-outline" size={18} color={colors.dangerText} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function Events({ communityId, navigation }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const toast = useToast();
  const { user } = useAuth();
  const [comunidade, setComunidade] = useState(null);
  const [estado, setEstado] = useState({ loading: true, upcoming: [], past: [] });
  const [versao, setVersao] = useState(0);
  const [criando, setCriando] = useState(false);
  const [ocupado, setOcupado] = useState(null);
  const [quemVai, setQuemVai] = useState(null); // evento com a lista "Quem vai" aberta

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);

  useEffect(() => {
    let ativo = true;
    Promise.all([fetchCommunity(communityId), fetchCommunityEvents(communityId)])
      .then(([c, ev]) => {
        if (!ativo) return;
        setComunidade(c);
        setEstado({ loading: false, upcoming: ev.upcoming || [], past: ev.past || [] });
      })
      .catch((err) => {
        if (!ativo) return;
        setEstado((e) => ({ ...e, loading: false }));
        toast.show(apiError(err), { type: "error" });
      });
    return () => { ativo = false; };
  }, [communityId, versao]); // eslint-disable-line react-hooks/exhaustive-deps

  async function rsvp(evento) {
    setOcupado(evento.id);
    try {
      const atualizado = await rsvpCommunityEvent(communityId, evento.id, !evento.going);
      setEstado((e) => ({ ...e, upcoming: e.upcoming.map((x) => (x.id === evento.id ? atualizado : x)) }));
      toast.show(atualizado.going ? "Presença confirmada. O evento aparece em Encontros." : "Presença cancelada.", { type: "success" });
    } catch (err) {
      toast.show(apiError(err), { type: "error" });
    } finally {
      setOcupado(null);
    }
  }

  function apagar(evento) {
    Alert.alert(`Apagar “${evento.title}”?`, "O evento some para todos da comunidade.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteCommunityEvent(communityId, evento.id);
            toast.show("Evento apagado.", { type: "success" });
            recarregar();
          } catch (err) {
            toast.show(apiError(err), { type: "error" });
          }
        },
      },
    ]);
  }

  async function criar(payload) {
    setCriando(false);
    try {
      await createCommunityEvent(communityId, {
        title: payload.titulo,
        // "AAAA-MM-DDTHH:mm" sem fuso = hora local do celular.
        event_date: new Date(payload.scheduled_at).toISOString(),
        location: payload.local,
        description: payload.nota,
      });
      toast.show("Evento criado. Você já está confirmado.", { type: "success" });
      recarregar();
    } catch (err) {
      toast.show(apiError(err, "Não foi possível criar o evento."), { type: "error" });
    }
  }

  const podeApagar = (e) => comunidade?.is_admin || String(e.created_by) === String(user?.id);
  const card = (e, passado) => (
    <EventCard
      key={e.id}
      evento={e}
      passado={passado}
      podeApagar={podeApagar(e)}
      ocupado={ocupado === e.id}
      onRsvp={rsvp}
      onApagar={apagar}
      onVerConfirmados={setQuemVai}
      styles={styles}
      colors={colors}
    />
  );

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right", "bottom"]} testID="community-events">
      <View style={styles.header}>
        <Pressable onPress={() => navigation?.navigate?.("Community", { communityId })} style={styles.headerIcon} hitSlop={6} accessibilityRole="button" accessibilityLabel="Voltar para a comunidade" testID="community-events-back">
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerTexts}>
          <Text style={styles.headerTitle} accessibilityRole="header">Eventos</Text>
          {comunidade ? <Text style={styles.headerSubtitle} numberOfLines={1}>{comunidade.name}</Text> : null}
        </View>
        <Pressable
          testID="new-event"
          onPress={() => setCriando(true)}
          style={({ pressed }) => [styles.newButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Criar evento"
        >
          <Ionicons name="add" size={18} color={colors.onPrimary} />
          <Text style={styles.newButtonText}>Criar</Text>
        </Pressable>
      </View>

      {estado.loading ? (
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.sectionTitle}>Eventos próximos</Text>
          {estado.upcoming.length ? estado.upcoming.map((e) => card(e, false)) : <Text style={styles.muted}>Nenhum evento marcado. Que tal criar o primeiro?</Text>}
          <Text style={styles.sectionTitle}>Eventos anteriores</Text>
          {estado.past.length ? estado.past.map((e) => card(e, true)) : <Text style={styles.muted}>Nada por aqui ainda.</Text>}
        </ScrollView>
      )}

      <ScheduleModal
        visible={criando}
        heading="Novo evento"
        subtitle={comunidade?.name || "Comunidade"}
        initialTitle="Encontro da comunidade"
        submitLabel="Criar evento"
        onClose={() => setCriando(false)}
        onSubmit={criar}
      />
      <WhoIsGoingSheet
        visible={!!quemVai}
        users={quemVai?.confirmedUsers || []}
        subtitle={quemVai ? `${quemVai.title} · ${(quemVai.confirmedUsers || []).length} confirmado${(quemVai.confirmedUsers || []).length === 1 ? "" : "s"}` : undefined}
        community={comunidade ? { id: comunidade.id, name: comunidade.name } : { id: communityId }}
        onClose={() => setQuemVai(null)}
      />
    </SafeAreaView>
  );
}

export default function CommunityEventsScreen({ navigation, route }) {
  const communityId = route?.params?.communityId;
  if (communityId == null) return null;
  return <Events key={String(communityId)} communityId={communityId} navigation={navigation} />;
}

const createStyles = (colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      height: 58,
      flexDirection: "row",
      alignItems: "center",
      columnGap: 4,
      paddingHorizontal: spacing.xs,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    headerTexts: { flex: 1, minWidth: 0 },
    headerTitle: { ...typography.h3, color: colors.textPrimary },
    headerSubtitle: { ...typography.caption, color: colors.textSecondary },
    newButton: { flexDirection: "row", alignItems: "center", columnGap: 4, height: 36, paddingHorizontal: 14, marginRight: spacing.sm, borderRadius: 18, backgroundColor: colors.primary },
    newButtonText: { ...typography.bodyStrong, color: colors.onPrimary },
    pressed: { opacity: 0.75 },
    disabled: { opacity: 0.5 },
    loading: { marginTop: spacing.xl },
    content: { padding: spacing.md, paddingBottom: spacing.xl },
    sectionTitle: {
      ...typography.caption,
      fontWeight: "700",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: colors.textTertiary,
      marginTop: spacing.md,
      marginBottom: spacing.sm,
    },
    muted: { ...typography.body, color: colors.textSecondary },
    card: {
      flexDirection: "row",
      columnGap: 14,
      padding: 14,
      marginBottom: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    cardPast: { opacity: 0.7 },
    date: { width: 54, alignItems: "center", paddingVertical: 6, borderRadius: radius.md, backgroundColor: colors.primarySoft, alignSelf: "flex-start" },
    dateDay: { fontSize: 20, fontWeight: "800", color: colors.accent },
    dateMonth: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", color: colors.accent },
    cardBody: { flex: 1, minWidth: 0, rowGap: 3 },
    cardTitle: { ...typography.bodyStrong, color: colors.textPrimary },
    cardLine: { ...typography.caption, fontSize: 13, color: colors.textSecondary },
    cardDescription: { ...typography.caption, fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
    cardCount: { ...typography.caption, color: colors.textTertiary },
    cardActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
    rsvp: { flexDirection: "row", alignItems: "center", columnGap: 5, height: 34, paddingHorizontal: 14, borderRadius: 17 },
    rsvpOff: { backgroundColor: colors.primary },
    rsvpOn: { backgroundColor: colors.successSoft },
    rsvpText: { ...typography.label, color: colors.onPrimary },
    rsvpTextOn: { color: colors.successText },
  });
