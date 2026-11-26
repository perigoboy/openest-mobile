// src/contexts/RealtimeContext.js
// T045 — abre a conexão Socket.IO (com o JWT) quando o usuário loga e fecha
//        no logout.
// T048 — registra o Expo Push Token e, enquanto o app está aberto, transforma
//        os eventos `notification` / `new_match` do socket em notificações
//        locais quando o push remoto não está disponível.
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useAuth } from "./AuthContext";
import {
  SOCKET_EVENTS,
  connectSocket,
  disconnectSocket,
  getSocket,
} from "../services/socket";
import {
  areNotificationsEnabled,
  buildInAppNotificationFromSocket,
  registerForPushNotificationsAsync,
} from "../services/notifications";
import { showInAppNotification } from "../services/inAppNotifications";
import { getActiveConversation, isConversationActive } from "../services/activeConversation";
import { refreshLikesCount, setLikesCount } from "../services/likes";

const RealtimeContext = createContext({ connected: false });

// Token do login de desenvolvimento (admin/123 no AuthContext): não existe no
// backend, então não adianta abrir socket nem registrar push com ele.
export function isMockToken(token) {
  return typeof token === "string" && token.startsWith("mock-");
}

// Front-1 — Mostra o banner in-app ao receber um evento de socket (mensagem/
// match). Só com o push remoto DESATIVADO (Expo Go/sem token): com push ativo,
// o próprio SO mostra o aviso e não queremos duplicar. Nunca para a conversa
// que já está aberta, nem com as notificações desligadas nas Configurações.
export async function handleRealtimeEvent(event, payload, { pushRegistered }) {
  if (pushRegistered) return false;
  const conversationId = payload?.conversation_id ?? payload?.conversationId;
  if (isConversationActive(conversationId)) return false;
  if (!(await areNotificationsEnabled())) return false;
  return showInAppNotification(buildInAppNotificationFromSocket(event, payload));
}

// Comunidades: "você foi adicionado" (por um Match ou pedido aprovado). Não há
// push para isso, então o banner in-app aparece sempre (se as notificações
// estiverem ligadas); o toque abre a comunidade.
export async function handleCommunityAdded(payload = {}) {
  if (payload?.community_id == null) return false;
  if (!(await areNotificationsEnabled())) return false;
  return showInAppNotification({
    type: "community",
    name: payload.name || "Comunidade",
    message: "Você agora faz parte desta comunidade 💜",
    avatar: null,
    conversationId: null,
    communityId: payload.community_id,
  });
}

// Curtida recebida (sem match ainda): atualiza o contador na hora e mostra
// um aviso discreto no topo ("Bia curtiu seu perfil!"); o toque abre
// "Quem curtiu você". Sempre in-app: não existe push para curtida.
export async function handleLikeReceived(payload = {}) {
  if (payload?.count != null) setLikesCount(payload.count);
  else refreshLikesCount();
  const nome = payload?.fromUser?.name || "Alguém";
  if (!(await areNotificationsEnabled())) return false;
  return showInAppNotification({
    type: "like",
    name: payload?.isSuper ? `${nome} te deu um Super Match! ★` : `${nome} curtiu seu perfil!`,
    message: payload?.communityName ? `Pela comunidade ${payload.communityName} · toque para ver` : "Toque para ver e dar Match de volta",
    avatar: payload?.fromUser?.avatar || null,
    conversationId: null,
    userId: payload?.fromUser?.id ?? null,
  });
}

export function RealtimeProvider({ children }) {
  const { signed, user } = useAuth();
  const [connected, setConnected] = useState(false);
  const pushRegistered = useRef(false);

  // Conecta/desconecta conforme o login.
  useEffect(() => {
    if (!signed) {
      pushRegistered.current = false;
      disconnectSocket();
      setConnected(false);
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        const token = await SecureStore.getItemAsync("user_token");
        if (cancelled || !token || isMockToken(token)) return;
        connectSocket(token);
        const pushToken = await registerForPushNotificationsAsync();
        if (!cancelled) pushRegistered.current = !!pushToken;
      } catch (error) {
        console.error("Erro ao iniciar o tempo real:", error?.message || error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [signed, user?.id]);

  // Eventos globais (valem em qualquer tela do app).
  useEffect(() => {
    if (!signed) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onConnectError = (error) => {
      setConnected(false);
      console.warn("[socket] Falha na conexão em tempo real:", error?.message || error);
    };
    const onNotification = (payload) =>
      handleRealtimeEvent(SOCKET_EVENTS.NOTIFICATION, payload, { pushRegistered: pushRegistered.current });
    const onNewMatch = (payload) => {
      refreshLikesCount(); // a curtida virou match: sai de "Quem curtiu você"
      return handleRealtimeEvent(SOCKET_EVENTS.NEW_MATCH, payload, { pushRegistered: pushRegistered.current });
    };

    // ACK GLOBAL DE ENTREGA: vale em QUALQUER tela do app. Assim que o socket
    // recebe a mensagem, confirma ao servidor — é o que acende o 2º check
    // cinza do outro lado na hora, sem abrir o chat nem dar refresh.
    const onNewMessage = (message) => {
      const conversationId = message?.conversation_id;
      if (conversationId == null) return;
      socket.emit(SOCKET_EVENTS.MESSAGE_DELIVERED_ACK, { conversation_id: conversationId });
      // Se a conversa já está aberta na tela, também conta como lida.
      if (isConversationActive(conversationId)) {
        socket.emit(SOCKET_EVENTS.MARK_MESSAGES_READ, { conversation_id: conversationId });
      }
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on(SOCKET_EVENTS.NOTIFICATION, onNotification);
    socket.on(SOCKET_EVENTS.NEW_MATCH, onNewMatch);
    socket.on(SOCKET_EVENTS.NEW_MESSAGE, onNewMessage);
    socket.on("community_added", handleCommunityAdded);
    socket.on(SOCKET_EVENTS.NEW_LIKE_RECEIVED, handleLikeReceived);
    setConnected(socket.connected);

    // Voltar do segundo plano: o socket pode ter caído em background. Religa
    // e, ao reconectar, o servidor faz o resync das entregas automaticamente.
    const onAppStateChange = (estado) => {
      if (estado !== "active") return;
      if (!socket.connected) socket.connect();
      const ativa = getActiveConversation();
      if (ativa != null) {
        socket.emit(SOCKET_EVENTS.MARK_MESSAGES_READ, { conversation_id: ativa });
      }
    };
    const appStateSub = AppState.addEventListener("change", onAppStateChange);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off(SOCKET_EVENTS.NOTIFICATION, onNotification);
      socket.off(SOCKET_EVENTS.NEW_MATCH, onNewMatch);
      socket.off(SOCKET_EVENTS.NEW_MESSAGE, onNewMessage);
      socket.off("community_added", handleCommunityAdded);
      socket.off(SOCKET_EVENTS.NEW_LIKE_RECEIVED, handleLikeReceived);
      appStateSub?.remove?.();
    };
  }, [signed]);

  return <RealtimeContext.Provider value={{ connected }}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
