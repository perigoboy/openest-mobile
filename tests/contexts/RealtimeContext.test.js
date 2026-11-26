// tests/contexts/RealtimeContext.test.js
// T045 — socket acompanha o login · T048 — eventos viram notificação local.
import React from "react";
import { Text } from "react-native";
import { act, render, screen, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { RealtimeProvider, handleLikeReceived, handleRealtimeEvent, isMockToken, useRealtime } from "../../src/contexts/RealtimeContext";
import { getLikesCount, setLikesCount } from "../../src/services/likes";
import { __mockSocket as socket, connectSocket, disconnectSocket } from "../../src/services/socket";
import {
  areNotificationsEnabled,
  registerForPushNotificationsAsync,
} from "../../src/services/notifications";
import { showInAppNotification } from "../../src/services/inAppNotifications";
import { clearActiveConversation, setActiveConversation } from "../../src/services/activeConversation";

let mockAuth = { signed: true, user: { id: "me" } };
jest.mock("../../src/contexts/AuthContext", () => ({
  useAuth: () => mockAuth,
}));

jest.mock("../../src/services/socket", () => {
  const handlers = {};
  const fake = {
    connected: false,
    handlers,
    emit: jest.fn(),
    connect: jest.fn(),
    on: jest.fn((event, fn) => {
      (handlers[event] = handlers[event] || new Set()).add(fn);
    }),
    off: jest.fn((event, fn) => handlers[event] && handlers[event].delete(fn)),
    fire(event, payload) {
      (handlers[event] || new Set()).forEach((fn) => fn(payload));
    },
  };
  return {
    SOCKET_EVENTS: {
      NOTIFICATION: "notification",
      NEW_MATCH: "new_match",
      NEW_LIKE_RECEIVED: "new_like_received",
      NEW_MESSAGE: "new_message",
      MESSAGE_DELIVERED_ACK: "message_delivered_ack",
      MARK_MESSAGES_READ: "mark_messages_read",
    },
    connectSocket: jest.fn(),
    disconnectSocket: jest.fn(),
    getSocket: () => fake,
    __mockSocket: fake,
  };
});

jest.mock("../../src/services/notifications", () => ({
  areNotificationsEnabled: jest.fn(),
  registerForPushNotificationsAsync: jest.fn(),
  buildInAppNotificationFromSocket: jest.requireActual("../../src/services/notifications").buildInAppNotificationFromSocket,
}));
jest.mock("../../src/services/inAppNotifications", () => ({
  showInAppNotification: jest.fn(() => "inapp-1"),
}));

function Status() {
  const { connected } = useRealtime();
  return <Text testID="status">{connected ? "online" : "offline"}</Text>;
}

function renderProvider() {
  return render(
    <RealtimeProvider>
      <Status />
    </RealtimeProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(socket.handlers).forEach((k) => delete socket.handlers[k]);
  socket.emit.mockClear();
  socket.connect.mockClear();
  clearActiveConversation();
  mockAuth = { signed: true, user: { id: "me" } };
  SecureStore.getItemAsync.mockResolvedValue("jwt-real");
  areNotificationsEnabled.mockResolvedValue(true);
  registerForPushNotificationsAsync.mockResolvedValue(null);
});

describe("RealtimeProvider — conexão", () => {
  it("após o login conecta o socket com o JWT e registra o push", async () => {
    renderProvider();

    await waitFor(() => expect(connectSocket).toHaveBeenCalledWith("jwt-real"));
    expect(registerForPushNotificationsAsync).toHaveBeenCalledTimes(1);
  });

  it("login de desenvolvimento (token mock) não abre socket", async () => {
    SecureStore.getItemAsync.mockResolvedValue("mock-token-admin-123");
    renderProvider();

    await act(async () => {});
    expect(connectSocket).not.toHaveBeenCalled();
    expect(registerForPushNotificationsAsync).not.toHaveBeenCalled();
  });

  it("deslogado: desconecta o socket", async () => {
    mockAuth = { signed: false, user: null };
    renderProvider();

    await act(async () => {});
    expect(disconnectSocket).toHaveBeenCalled();
    expect(connectSocket).not.toHaveBeenCalled();
  });

  it("expõe o status da conexão", async () => {
    renderProvider();
    expect(screen.getByTestId("status").props.children).toBe("offline");

    act(() => socket.fire("connect"));
    expect(screen.getByTestId("status").props.children).toBe("online");

    act(() => socket.fire("disconnect"));
    expect(screen.getByTestId("status").props.children).toBe("offline");
  });

  it("falha de autenticação do socket não derruba o app", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    renderProvider();

    act(() => socket.fire("connect_error", new Error("Erro de autenticação")));
    expect(screen.getByTestId("status").props.children).toBe("offline");
    warn.mockRestore();
  });

  it("remove os listeners ao desmontar", async () => {
    const { unmount } = renderProvider();
    await act(async () => {});
    unmount();
    expect(socket.handlers.notification.size).toBe(0);
    expect(socket.handlers.new_match.size).toBe(0);
  });
});

describe("RealtimeProvider — eventos viram banner in-app (sem push remoto)", () => {
  it("nova mensagem mostra o banner com nome, prévia e foto", async () => {
    renderProvider();
    await waitFor(() => expect(registerForPushNotificationsAsync).toHaveBeenCalled());

    await act(async () => {
      socket.fire("notification", {
        type: "message",
        sender_name: "Ana",
        sender_avatar: "https://res.cloudinary.com/x/ana.jpg",
        content: "Oi!",
        conversation_id: 42,
        sender_id: "u-ana",
      });
    });

    expect(showInAppNotification).toHaveBeenCalledWith({
      type: "message",
      name: "Ana",
      message: "Oi!",
      avatar: "https://res.cloudinary.com/x/ana.jpg",
      conversationId: 42,
      userId: "u-ana",
    });
  });

  it("novo match mostra o banner de match", async () => {
    renderProvider();
    await waitFor(() => expect(registerForPushNotificationsAsync).toHaveBeenCalled());

    await act(async () => {
      socket.fire("new_match", { conversation_id: 9, match_id: "m1", other_user_name: "Bruno", user_id: "u-bruno" });
    });

    expect(showInAppNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: "match", name: "Bruno", conversationId: 9, userId: "u-bruno" })
    );
  });

  it("com push remoto ativo não duplica (o backend já notifica)", async () => {
    registerForPushNotificationsAsync.mockResolvedValue("ExponentPushToken[x]");
    renderProvider();
    await waitFor(() => expect(registerForPushNotificationsAsync).toHaveBeenCalled());
    await act(async () => {});

    await act(async () => {
      socket.fire("notification", { sender_name: "Ana", content: "Oi!", conversation_id: 42 });
    });

    expect(showInAppNotification).not.toHaveBeenCalled();
  });
});

describe("handleRealtimeEvent", () => {
  it("não notifica a conversa que está aberta", async () => {
    setActiveConversation(42);
    await expect(handleRealtimeEvent("notification", { conversation_id: 42 }, { pushRegistered: false })).resolves.toBe(false);
    expect(showInAppNotification).not.toHaveBeenCalled();
  });

  it("respeita as notificações desligadas", async () => {
    areNotificationsEnabled.mockResolvedValue(false);
    await expect(handleRealtimeEvent("new_match", {}, { pushRegistered: false })).resolves.toBe(false);
    expect(showInAppNotification).not.toHaveBeenCalled();
  });

  it("isMockToken reconhece só o token de desenvolvimento", () => {
    expect(isMockToken("mock-token-admin-123")).toBe(true);
    expect(isMockToken("eyJhbGciOi...")).toBe(false);
    expect(isMockToken(null)).toBe(false);
  });
});

// --- ACK global de entrega (arquitetura persistente) ----------------------
// Receber a mensagem em QUALQUER tela já confirma a entrega ao servidor:
// é o que acende o 2º check cinza do outro lado sem abrir o chat.
describe("ACK global de entrega", () => {
  async function montarLogado() {
    renderProvider();
    await waitFor(() => expect(socket.handlers.new_message).toBeTruthy());
    socket.emit.mockClear();
  }

  it("confirma a entrega ao receber new_message fora do chat", async () => {
    await montarLogado();
    clearActiveConversation();

    act(() => socket.fire("new_message", { id: 7, conversation_id: 42, sender_id: "u2" }));

    expect(socket.emit).toHaveBeenCalledWith("message_delivered_ack", { conversation_id: 42 });
    expect(socket.emit).not.toHaveBeenCalledWith("mark_messages_read", { conversation_id: 42 });
  });

  it("com a conversa aberta na tela, também marca como lida", async () => {
    await montarLogado();
    setActiveConversation(42);

    act(() => socket.fire("new_message", { id: 8, conversation_id: 42, sender_id: "u2" }));

    expect(socket.emit).toHaveBeenCalledWith("message_delivered_ack", { conversation_id: 42 });
    expect(socket.emit).toHaveBeenCalledWith("mark_messages_read", { conversation_id: 42 });
  });

  it("mensagem sem conversa não dispara nada", async () => {
    await montarLogado();
    act(() => socket.fire("new_message", { id: 9 }));
    expect(socket.emit).not.toHaveBeenCalled();
  });
});

describe("Curtida recebida (new_like_received)", () => {
  const CURTIDA = {
    fromUser: { id: "bia", name: "Bia Lima", avatar: "https://res.cloudinary.com/x/bia.jpg" },
    source: "community",
    communityName: "teste2",
    count: 4,
  };

  it("atualiza o contador na hora e mostra o aviso clicável de curtida", async () => {
    setLikesCount(0);
    areNotificationsEnabled.mockResolvedValue(true);
    await handleLikeReceived(CURTIDA);
    expect(getLikesCount()).toBe(4);
    expect(showInAppNotification).toHaveBeenCalledWith(expect.objectContaining({
      type: "like",
      name: "Bia Lima curtiu seu perfil!",
      message: "Pela comunidade teste2 · toque para ver",
      avatar: "https://res.cloudinary.com/x/bia.jpg",
    }));
  });

  it("com as notificações desligadas só atualiza o contador", async () => {
    setLikesCount(0);
    areNotificationsEnabled.mockResolvedValue(false);
    await handleLikeReceived({ ...CURTIDA, count: 2 });
    expect(getLikesCount()).toBe(2);
    expect(showInAppNotification).not.toHaveBeenCalled();
  });

  it("o provider escuta o evento do socket", async () => {
    SecureStore.getItemAsync.mockResolvedValue("jwt-real");
    registerForPushNotificationsAsync.mockResolvedValue(null);
    areNotificationsEnabled.mockResolvedValue(true);
    renderProvider();
    await waitFor(() => expect(socket.on).toHaveBeenCalledWith("new_like_received", expect.any(Function)));
    await act(async () => { socket.fire("new_like_received", { ...CURTIDA, count: 7 }); });
    expect(getLikesCount()).toBe(7);
  });
});
