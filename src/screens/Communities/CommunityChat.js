// Chat de um subgrupo da comunidade (mobile), em tempo real: nome do
// remetente + selo do perfil (Casal / Individual), citações estilo WhatsApp,
// câmera nativa e fotos de visualização única. No canal de Avisos, quem não é
// admin vê o aviso no lugar da barra de digitação (o servidor também bloqueia).
// Tocar no nome do grupo (cabeçalho) abre os membros do grupo, como no
// WhatsApp; tocar num membro abre o perfil com Stories e Curtir / Dar Match.
// A sala do socket só fica ativa com a tela em foco (abas continuam montadas).
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useToast } from "../../components";
import { ActionSheet } from "../../components/BottomSheet";
import ImagePreviewModal from "../../components/ImagePreviewModal";
import { ViewOnceCard, ViewOnceViewer } from "../../components/ViewOnce";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme, useThemedStyles } from "../../contexts/ThemeContext";
import { radius, spacing, typography } from "../../styles/theme";
import { getSocket } from "../../services/socket";
import { pickImage } from "../../services/imageSource";
import {
  apiError,
  fetchGroupMessages,
  markGroupRead,
  normalizeMessage,
  openGroupViewOnce,
  sendGroupImage,
  sendGroupText,
} from "../../services/communities";
import { ProfileBadge, corDoRemetente, membros } from "../../components/communities/CommunityBits";
import { GroupMembersSheet } from "../../components/communities/CommunitySheets";
import MemberProfileModal, { apiErrorText, enviarCurtida } from "../../components/MemberProfileModal";
import { fetchUserProfile } from "../../services/likes";
import MatchCelebrationModal from "../../components/MatchCelebrationModal";

const GRUPO_MS = 5 * 60 * 1000;
const SHEET_CLOSE_DELAY_MS = Platform.OS === "ios" ? 350 : 0;

const hora = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};
const mesmoDia = (a, b) => {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
};
function rotuloDoDia(v, agora = new Date()) {
  const d = new Date(v);
  if (mesmoDia(d, agora)) return "Hoje";
  const ontem = new Date(agora);
  ontem.setDate(agora.getDate() - 1);
  if (mesmoDia(d, ontem)) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long" });
}
const textoCitacao = (c) => {
  if (!c) return "";
  if (c.type === "view_once") return "Foto de visualização única";
  if (c.type === "image") return c.content || c.caption || "Foto";
  return c.content || "";
};

function GroupChat({ communityId, groupId, navigation }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const toast = useToast();
  const { user } = useAuth();
  const meuId = user?.id != null ? String(user.id) : "";
  const [estado, setEstado] = useState({ loading: true, erro: null });
  const [grupo, setGrupo] = useState(null);
  const [podeEnviar, setPodeEnviar] = useState(false);
  const [mensagens, setMensagens] = useState([]); // mais recentes primeiro (lista invertida)
  const [pagina, setPagina] = useState({ atual: 1, temMais: false, carregando: false });
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [respondendo, setRespondendo] = useState(null);
  const [acoes, setAcoes] = useState(null);
  // Autor da mensagem: perfil aberto (Stories) e relação comigo por pessoa.
  const [perfilAutor, setPerfilAutor] = useState(null);
  const [relacoes, setRelacoes] = useState({}); // { [userId]: { relationshipWithMe, conversationId } }
  const [matchCom, setMatchCom] = useState(null); // { id, name, avatar, conversationId } → "É um Match!"
  const [membrosAbertos, setMembrosAbertos] = useState(false); // folha "Membros do grupo"
  const [anexo, setAnexo] = useState(false);
  const [previa, setPrevia] = useState(null);
  const [visor, setVisor] = useState(null);
  const [abrindo, setAbrindo] = useState(null);
  const [focado, setFocado] = useState(() => navigation?.isFocused?.() ?? true);
  const listRef = useRef(null);

  // Teclado abriu: a lista (invertida) volta para a mensagem mais recente,
  // que fica logo acima da barra de digitação.
  useEffect(() => {
    const evento = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const sub = Keyboard.addListener(evento, () => {
      listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
    });
    return () => sub?.remove?.();
  }, []);

  useEffect(() => {
    let ativo = true;
    fetchGroupMessages(communityId, groupId, 1)
      .then((r) => {
        if (!ativo) return;
        setGrupo(r.group);
        setPodeEnviar(!!r.can_send);
        setMensagens(r.messages);
        setPagina({ atual: 1, temMais: !!r.pagination?.hasNext, carregando: false });
        setEstado({ loading: false, erro: null });
      })
      .catch((err) => { if (ativo) setEstado({ loading: false, erro: apiError(err, "Não foi possível abrir este grupo.") }); });
    return () => { ativo = false; };
  }, [communityId, groupId]);

  useEffect(() => {
    const offFocus = navigation?.addListener?.("focus", () => setFocado(true));
    const offBlur = navigation?.addListener?.("blur", () => setFocado(false));
    return () => { offFocus?.(); offBlur?.(); };
  }, [navigation]);

  // Tempo real só com a tela em foco.
  useEffect(() => {
    if (!focado) return undefined;
    const socket = getSocket();
    const id = Number(groupId);
    let ativo = true;
    const entrar = () => socket?.emit?.("join_community_group", id, (ack) => {
      if (ativo && ack?.ok) setPodeEnviar(!!ack.can_send);
    });
    const onNova = (bruta) => {
      if (String(bruta?.group_id) !== String(groupId)) return;
      const msg = normalizeMessage(bruta);
      setMensagens((prev) => (prev.some((m) => m.id === msg.id) ? prev : [msg, ...prev]));
      if (String(msg.sender_id) !== meuId) markGroupRead(communityId, groupId).catch(() => {});
    };
    if (socket?.connected) entrar();
    socket?.on?.("connect", entrar);
    socket?.on?.("new_community_message", onNova);
    markGroupRead(communityId, groupId).catch(() => {});
    return () => {
      ativo = false;
      socket?.off?.("connect", entrar);
      socket?.off?.("new_community_message", onNova);
      socket?.emit?.("leave_community_group", id);
    };
  }, [focado, communityId, groupId, meuId]);

  const adicionar = useCallback((msg) => {
    setMensagens((prev) => (prev.some((m) => m.id === msg.id) ? prev : [msg, ...prev]));
  }, []);

  async function carregarAnteriores() {
    if (pagina.carregando || !pagina.temMais) return;
    setPagina((p) => ({ ...p, carregando: true }));
    try {
      const r = await fetchGroupMessages(communityId, groupId, pagina.atual + 1);
      setMensagens((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        return [...prev, ...r.messages.filter((m) => !ids.has(m.id))];
      });
      setPagina({ atual: pagina.atual + 1, temMais: !!r.pagination?.hasNext, carregando: false });
    } catch (err) {
      setPagina((p) => ({ ...p, carregando: false }));
      toast.show(apiError(err), { type: "error" });
    }
  }

  async function enviarTexto() {
    const conteudo = texto.trim();
    if (!conteudo || enviando) return;
    setEnviando(true);
    try {
      adicionar(await sendGroupText(communityId, groupId, conteudo, respondendo?.id ?? null));
      setTexto("");
      setRespondendo(null);
    } catch (err) {
      if (err?.response?.status === 403) setPodeEnviar(false);
      toast.show(apiError(err, "Não foi possível enviar a mensagem."), { type: "error" });
    } finally {
      setEnviando(false);
    }
  }

  async function escolherFoto(origem) {
    try {
      const asset = await pickImage(origem);
      if (asset) setPrevia(asset);
    } catch (err) {
      toast.show(err?.message || "Não foi possível abrir a câmera/galeria.", { type: "error" });
    }
  }

  async function enviarFoto({ caption, viewOnce }) {
    const asset = previa;
    setPrevia(null);
    if (!asset) return;
    toast.show("Enviando foto…", { type: "info" });
    try {
      adicionar(await sendGroupImage(communityId, groupId, asset, { caption, viewOnce, replyToId: respondendo?.id ?? null }));
      setRespondendo(null);
    } catch (err) {
      toast.show(apiError(err, "Não foi possível enviar a foto."), { type: "error" });
    }
  }

  async function abrirUnica(msg) {
    if (abrindo) return;
    setAbrindo(msg.id);
    try {
      const r = await openGroupViewOnce(communityId, msg.id);
      setVisor(r);
      setMensagens((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_opened: true } : m)));
    } catch (err) {
      if (err?.response?.status === 410) {
        setMensagens((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_opened: true } : m)));
      }
      toast.show(apiError(err, "Não foi possível abrir a foto."), { type: "error" });
    } finally {
      setAbrindo(null);
    }
  }

  const ehAvisos = !!grupo?.is_announcement;
  const autor = (m) => (String(m.sender_id) === meuId ? "Você" : m.sender?.name || "Alguém");
  // Subtítulo do cabeçalho: quantos membros e a dica de que dá para tocar.
  const totalMembros = typeof grupo?.member_count === "number" ? grupo.member_count : null;
  const subtituloDoGrupo = totalMembros == null
    ? "Toque para ver os membros"
    : ehAvisos ? `Só admins enviam · ${membros(totalMembros)}` : `${membros(totalMembros)} · toque para ver`;

  const guardarRelacao = (userId, relacao) => setRelacoes((r) => ({ ...r, [String(userId)]: relacao }));

  // Toque longo: abre o menu e, se a mensagem é de outra pessoa, descobre a
  // relação com ela (para o rótulo certo: curtir, curtir de volta ou privado).
  function abrirAcoes(msg) {
    setAcoes(msg);
    const id = msg?.sender_id != null ? String(msg.sender_id) : "";
    if (!id || id === meuId || msg.type === "system" || relacoes[id]) return;
    fetchUserProfile(id)
      .then((p) => guardarRelacao(id, { relationshipWithMe: p?.relationshipWithMe || "none", conversationId: p?.conversationId || null }))
      .catch(() => {});
  }

  async function curtirAutor(msg) {
    const id = String(msg.sender_id);
    const nome = msg.sender?.name || "A pessoa";
    try {
      const nova = await enviarCurtida(id, { community: { id: communityId } });
      guardarRelacao(id, nova);
      if (nova.relationshipWithMe === "matched") {
        setTimeout(() => setMatchCom({ id, name: nome, avatar: msg.sender?.avatar || null, conversationId: nova.conversationId }), SHEET_CLOSE_DELAY_MS);
      } else {
        toast.show(`Curtida enviada! ${nome} será notificado(a).`, { type: "success" });
      }
    } catch (err) {
      toast.show(apiErrorText(err), { type: "error" });
    }
  }

  function opcoesDoAutor(msg) {
    const id = msg?.sender_id != null ? String(msg.sender_id) : "";
    if (!id || id === meuId || msg.type === "system") return [];
    const nome = msg.sender?.name || "Alguém";
    const contato = { id, name: nome, avatar: msg.sender?.avatar || null };
    const rel = relacoes[id];
    const verPerfil = {
      key: "profile", testID: "community-action-profile", label: "Ver perfil", description: nome, icon: "person-circle-outline",
      onPress: () => setTimeout(() => setPerfilAutor(contato), SHEET_CLOSE_DELAY_MS),
    };
    let relacao;
    if (rel?.relationshipWithMe === "matched") {
      relacao = {
        key: "private", testID: "community-action-private", label: "Mensagem privada", icon: "chatbubble-ellipses-outline",
        onPress: () => navigation?.navigate?.("Chat", { conversationId: rel.conversationId, contact: contato }),
      };
    } else if (rel?.relationshipWithMe === "liked_by_me") {
      relacao = {
        key: "liked", testID: "community-action-liked", label: "Curtida enviada", description: `Aguardando ${nome} curtir de volta`, icon: "checkmark-circle-outline",
        onPress: () => toast.show(`Você já curtiu ${nome}.`, { type: "info" }),
      };
    } else {
      const deVolta = rel?.relationshipWithMe === "liked_me";
      relacao = {
        key: "like", testID: "community-action-like",
        label: deVolta ? "Curtir de volta (Dar Match)" : "Curtir / Dar Match",
        description: deVolta ? `${nome} curtiu você` : undefined,
        icon: deVolta ? "heart" : "heart-outline",
        onPress: () => curtirAutor(msg),
      };
    }
    return [verPerfil, relacao];
  }

  const opcoes = acoes ? [
    { key: "reply", testID: "community-action-reply", label: "Responder", icon: "arrow-undo-outline", onPress: () => setRespondendo(acoes) },
    ...(acoes.type === "text" ? [{
      key: "copy", testID: "community-action-copy", label: "Copiar", icon: "copy-outline",
      onPress: async () => {
        await Clipboard.setStringAsync(acoes.content || "");
        toast.show("Mensagem copiada", { type: "success" });
      },
    }] : []),
    ...opcoesDoAutor(acoes),
  ] : [];

  function renderItem({ item: msg, index }) {
    // Lista invertida: o item "de cima" na tela é o próximo do array.
    const anterior = mensagens[index + 1];
    const novoDia = !anterior || !mesmoDia(msg.created_at, anterior.created_at);
    const separador = novoDia && msg.created_at ? (
      <View style={styles.dayChip}><Text style={styles.dayChipText}>{rotuloDoDia(msg.created_at)}</Text></View>
    ) : null;

    if (msg.type === "system") {
      return (
        <View>
          {separador}
          <View style={styles.systemRow} testID={`system-${msg.id}`}>
            <Text style={styles.systemText}>{msg.content}</Text>
          </View>
        </View>
      );
    }

    const minha = String(msg.sender_id) === meuId;
    const agrupada = !novoDia && anterior && anterior.type !== "system" && anterior.sender_id === msg.sender_id
      && Math.abs(new Date(msg.created_at) - new Date(anterior.created_at)) <= GRUPO_MS;
    const metaCor = minha ? colors.bubbleSentMeta : colors.bubbleReceivedMeta;

    return (
      <View>
        {separador}
        <View style={[styles.msgRow, minha ? styles.mine : styles.theirs, agrupada && styles.grouped]}>
          <Pressable
            testID={`community-message-${msg.id}`}
            onLongPress={() => abrirAcoes(msg)}
            delayLongPress={300}
            style={[styles.bubble, minha ? styles.bubbleSent : styles.bubbleReceived]}
            accessibilityHint="Toque e segure para responder"
          >
            {!minha && !agrupada ? (
              <View style={styles.sender}>
                <Text style={[styles.senderName, { color: corDoRemetente(colors, msg.sender_id) }]} numberOfLines={1}>{msg.sender?.name || "Alguém"}</Text>
                <ProfileBadge label={msg.sender?.relationship_label} />
              </View>
            ) : null}
            {msg.reply_to ? (
              <View style={[styles.quote, minha ? styles.quoteSent : styles.quoteReceived]} testID={`quote-${msg.id}`}>
                <Text style={[styles.quoteAuthor, minha && styles.quoteAuthorSent]} numberOfLines={1}>
                  {String(msg.reply_to.sender_id) === meuId ? "Você" : msg.reply_to.sender_name || "Alguém"}
                </Text>
                <Text style={[styles.quoteText, minha && styles.quoteTextSent]} numberOfLines={2}>{textoCitacao(msg.reply_to)}</Text>
              </View>
            ) : null}
            {msg.type === "view_once" ? (
              <ViewOnceCard
                message={{ id: msg.id, isMine: minha, viewOnceOpened: !!msg.is_opened }}
                tone={minha ? "sent" : "received"}
                opening={abrindo === msg.id}
                onOpen={() => abrirUnica(msg)}
              />
            ) : msg.type === "image" ? (
              <>
                <Image source={{ uri: msg.media_url }} style={styles.image} resizeMode="cover" accessibilityLabel={msg.caption ? `Foto: ${msg.caption}` : "Foto enviada no grupo"} />
                {msg.caption ? <Text style={[styles.text, minha ? styles.textSent : styles.textReceived]}>{msg.caption}</Text> : null}
              </>
            ) : (
              <Text style={[styles.text, minha ? styles.textSent : styles.textReceived]}>{msg.content}</Text>
            )}
            <Text style={[styles.meta, { color: metaCor }]}>{hora(msg.created_at)}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]} testID="community-chat">
      {/*
        Mesmo arranjo do chat 1:1: o KeyboardAvoidingView envolve a tela
        inteira (cabeçalho + lista + digitação) e, no Android, usa "height".
        Com o edge-to-edge do Expo SDK 58 o sistema não redimensiona mais a
        janela sozinho — sem isso o teclado cobria a barra de digitação.
      */}
      <KeyboardAvoidingView
        testID="community-keyboard-avoiding-view"
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
      <View style={styles.header}>
        <Pressable
          testID="community-chat-back"
          onPress={() => navigation?.navigate?.("Community", { communityId })}
          style={styles.headerIcon}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Voltar para a comunidade"
        >
          <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
        </Pressable>
        {/* Avatar + nome do grupo: toque abre os membros (estilo WhatsApp). */}
        <TouchableOpacity
          testID="community-chat-header-info"
          style={styles.headerInfo}
          activeOpacity={0.6}
          onPress={() => setMembrosAbertos(true)}
          disabled={!grupo}
          accessibilityRole="button"
          accessibilityLabel={`${grupo?.name || "Grupo"}. ${subtituloDoGrupo}`}
          accessibilityHint="Abre a lista de membros do grupo"
        >
          <View style={[styles.groupIcon, ehAvisos && styles.groupIconAnnouncement]}>
            <Ionicons name={ehAvisos ? "megaphone" : "people"} size={18} color={ehAvisos ? colors.accent : colors.textSecondary} />
          </View>
          <View style={styles.headerTexts}>
            <Text style={styles.headerTitle} numberOfLines={1}>{grupo?.name || "Grupo"}</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1} testID="community-chat-header-subtitle">{subtituloDoGrupo}</Text>
          </View>
        </TouchableOpacity>
      </View>

        <View style={styles.messages}>
          {estado.loading ? (
            <ActivityIndicator color={colors.primary} style={styles.loading} />
          ) : estado.erro ? (
            <Text style={styles.state}>{estado.erro}</Text>
          ) : mensagens.length ? (
            <FlatList
              ref={listRef}
              testID="community-message-list"
              data={mensagens}
              inverted
              keyExtractor={(m) => String(m.id)}
              renderItem={renderItem}
              contentContainerStyle={styles.listContent}
              onEndReached={carregarAnteriores}
              onEndReachedThreshold={0.2}
              ListFooterComponent={pagina.carregando ? <ActivityIndicator color={colors.primary} /> : null}
              keyboardShouldPersistTaps="handled"
            />
          ) : (
            <Text style={styles.state}>{ehAvisos ? "Nenhum aviso ainda." : "Nenhuma mensagem ainda. Puxe o assunto!"}</Text>
          )}
        </View>

        {estado.erro ? null : podeEnviar ? (
          <View style={styles.composerWrap}>
            {respondendo ? (
              <View style={styles.replyBanner} testID="community-reply-banner">
                <View style={styles.replyContent}>
                  <Text style={styles.replyAuthor} numberOfLines={1}>{autor(respondendo)}</Text>
                  <Text style={styles.replyText} numberOfLines={1}>{textoCitacao(respondendo)}</Text>
                </View>
                <Pressable onPress={() => setRespondendo(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancelar resposta">
                  <Ionicons name="close" size={20} color={colors.textSecondary} />
                </Pressable>
              </View>
            ) : null}
            <View style={styles.composer}>
              <Pressable testID="community-attach" onPress={() => setAnexo(true)} style={styles.composerIcon} hitSlop={6} accessibilityRole="button" accessibilityLabel="Enviar foto">
                <Ionicons name="add" size={26} color={colors.accent} />
              </Pressable>
              <View style={styles.pill}>
                <TextInput
                  testID="community-input"
                  value={texto}
                  onChangeText={setTexto}
                  placeholder={ehAvisos ? "Escreva um aviso" : "Mensagem"}
                  placeholderTextColor={colors.textTertiary}
                  style={styles.input}
                  multiline
                  maxLength={4000}
                  accessibilityLabel="Mensagem"
                />
                {!texto ? (
                  <Pressable testID="community-camera" onPress={() => escolherFoto("camera")} hitSlop={6} accessibilityRole="button" accessibilityLabel="Tirar foto com a câmera">
                    <Ionicons name="camera-outline" size={22} color={colors.textSecondary} />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                testID="community-send"
                onPress={enviarTexto}
                disabled={!texto.trim() || enviando}
                style={[styles.send, (!texto.trim() || enviando) && styles.sendDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Enviar mensagem"
                accessibilityState={{ disabled: !texto.trim() || enviando }}
              >
                <Ionicons name="send" size={18} color={colors.onPrimary} />
              </Pressable>
            </View>
          </View>
        ) : grupo ? (
          <View style={styles.readonly} testID="announcement-readonly">
            <Ionicons name="megaphone-outline" size={18} color={colors.textSecondary} />
            <Text style={styles.readonlyText}>Apenas administradores podem enviar mensagens neste canal</Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <ActionSheet testID="community-message-actions" visible={!!acoes} onClose={() => setAcoes(null)} title="Mensagem" options={opcoes} />
      <ActionSheet
        testID="community-attach-sheet"
        visible={anexo}
        onClose={() => setAnexo(false)}
        options={[
          { key: "camera", testID: "community-attach-camera", label: "Câmera", description: "Tirar uma foto agora", icon: "camera-outline", onPress: () => setTimeout(() => escolherFoto("camera"), SHEET_CLOSE_DELAY_MS) },
          { key: "gallery", testID: "community-attach-gallery", label: "Galeria", description: "Escolher uma foto (dá para enviar com visualização única)", icon: "images-outline", onPress: () => setTimeout(() => escolherFoto("gallery"), SHEET_CLOSE_DELAY_MS) },
        ]}
      />
      <ImagePreviewModal visible={!!previa} asset={previa} onClose={() => setPrevia(null)} onSend={enviarFoto} />
      <ViewOnceViewer visible={!!visor} url={visor?.url} caption={visor?.caption} onClose={() => setVisor(null)} />
      <MemberProfileModal
        visible={!!perfilAutor}
        userId={perfilAutor?.id}
        name={perfilAutor?.name}
        avatar={perfilAutor?.avatar}
        community={{ id: communityId }}
        onClose={() => setPerfilAutor(null)}
        onRelationChange={guardarRelacao}
      />
      <GroupMembersSheet
        visible={membrosAbertos}
        community={{ id: communityId }}
        group={grupo}
        onClose={() => setMembrosAbertos(false)}
      />
      <MatchCelebrationModal
        visible={!!matchCom}
        other={matchCom || undefined}
        onOpenChat={matchCom?.conversationId != null ? () => {
          const atual = matchCom;
          setMatchCom(null);
          navigation?.navigate?.("Chat", { conversationId: atual.conversationId, contact: { id: atual.id, name: atual.name, avatar: atual.avatar } });
        } : undefined}
        onClose={() => setMatchCom(null)}
      />
    </SafeAreaView>
  );
}

export default function CommunityChatScreen({ navigation, route }) {
  const { communityId, groupId } = route?.params || {};
  if (communityId == null || groupId == null) return null;
  return <GroupChat key={`${communityId}-${groupId}`} communityId={communityId} groupId={groupId} navigation={navigation} />;
}

const BUBBLE_RADIUS = 16;

const createStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.surface },
    flex: { flex: 1 },
    header: {
      height: 58,
      flexDirection: "row",
      alignItems: "center",
      columnGap: 8,
      paddingHorizontal: spacing.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerIcon: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
    // Área tocável do cabeçalho (avatar + nome + subtítulo) ocupa o resto da linha.
    headerInfo: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", columnGap: 8, height: 50, paddingRight: spacing.sm, borderRadius: radius.md },
    groupIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted },
    groupIconAnnouncement: { backgroundColor: colors.primarySoft },
    headerTexts: { flex: 1, minWidth: 0 },
    headerTitle: { ...typography.bodyStrong, fontSize: 16, color: colors.textPrimary },
    headerSubtitle: { ...typography.caption, color: colors.textSecondary },
    messages: { flex: 1, backgroundColor: colors.chatBackground },
    loading: { marginTop: spacing.xl },
    state: { ...typography.body, color: colors.textSecondary, textAlign: "center", marginTop: spacing.xl, paddingHorizontal: spacing.lg },
    listContent: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
    dayChip: {
      alignSelf: "center",
      marginVertical: spacing.sm,
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: radius.sm,
      backgroundColor: colors.surface,
    },
    dayChipText: { ...typography.caption, fontWeight: "600", color: colors.textSecondary },
    systemRow: { alignSelf: "center", maxWidth: "88%", marginVertical: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    systemText: { ...typography.caption, fontSize: 12.5, color: colors.textSecondary, textAlign: "center", lineHeight: 17 },
    msgRow: { flexDirection: "row", marginTop: 6 },
    grouped: { marginTop: 2 },
    mine: { justifyContent: "flex-end" },
    theirs: { justifyContent: "flex-start" },
    bubble: { maxWidth: "82%", paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4, borderRadius: BUBBLE_RADIUS },
    bubbleSent: { backgroundColor: colors.bubbleSent, borderBottomRightRadius: 4 },
    bubbleReceived: { backgroundColor: colors.bubbleReceived, borderBottomLeftRadius: 4 },
    sender: { flexDirection: "row", alignItems: "center", columnGap: 6, marginBottom: 3, flexWrap: "wrap" },
    senderName: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
    quote: { borderLeftWidth: 3, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 5 },
    quoteSent: { backgroundColor: "rgba(255,255,255,0.16)", borderLeftColor: colors.bubbleSentText },
    quoteReceived: { backgroundColor: colors.surfaceMuted, borderLeftColor: colors.accent },
    quoteAuthor: { fontSize: 12, fontWeight: "700", color: colors.accent },
    quoteAuthorSent: { color: colors.bubbleSentText },
    quoteText: { fontSize: 12.5, color: colors.textSecondary },
    quoteTextSent: { color: colors.bubbleSentMeta },
    text: { ...typography.body, lineHeight: 21 },
    textSent: { color: colors.bubbleSentText },
    textReceived: { color: colors.bubbleReceivedText },
    image: { width: 220, height: 220, borderRadius: 12, marginBottom: 4, backgroundColor: colors.surfaceMuted },
    meta: { fontSize: 11, alignSelf: "flex-end", marginTop: 2 },
    composerWrap: { backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    replyBanner: {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 10,
      marginHorizontal: spacing.sm,
      marginTop: spacing.sm,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.md,
      borderLeftWidth: 3,
      borderLeftColor: colors.accent,
      backgroundColor: colors.surfaceMuted,
    },
    replyContent: { flex: 1, minWidth: 0 },
    replyAuthor: { fontSize: 12.5, fontWeight: "700", color: colors.accent },
    replyText: { fontSize: 13, color: colors.textSecondary },
    composer: { flexDirection: "row", alignItems: "flex-end", columnGap: 6, paddingHorizontal: spacing.xs, paddingVertical: spacing.xs },
    composerIcon: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
    pill: {
      flex: 1,
      flexDirection: "row",
      alignItems: "flex-end",
      columnGap: 8,
      minHeight: 44,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: 22,
      backgroundColor: colors.inputBg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    input: { flex: 1, maxHeight: 120, ...typography.body, color: colors.textPrimary, paddingVertical: 0 },
    send: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary },
    sendDisabled: { opacity: 0.45 },
    readonly: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      columnGap: 8,
      minHeight: 56,
      paddingHorizontal: spacing.md,
      backgroundColor: colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    readonlyText: { flexShrink: 1, ...typography.body, fontSize: 14, color: colors.textSecondary, textAlign: "center" },
  });
