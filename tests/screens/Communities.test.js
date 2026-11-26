// Comunidades (mobile): lista, criação com Matches, hub (Eventos, Avisos,
// grupos, "Adicionar Matches") e chat do subgrupo (Avisos só leitura para
// quem não é admin, tempo real, remetente com selo do perfil e citações).
import React from "react";
import { FlatList, Keyboard, KeyboardAvoidingView, Platform } from "react-native";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import Communities from "../../src/screens/Communities";
import CommunityHub from "../../src/screens/Communities/CommunityHub";
import CommunityChat from "../../src/screens/Communities/CommunityChat";
import { ToastProvider } from "../../src/components";
import {
  addMatchesToCommunity,
  createCommunity,
  fetchCommunity,
  fetchEligibleMatches,
  fetchGroupMessages,
  fetchMyMatches,
  joinCommunity,
  listCommunities,
  sendGroupText,
} from "../../src/services/communities";

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return { Ionicons: (p) => React.createElement(Text, p, p.name) };
});
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));
jest.mock("expo-image-picker", () => ({
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  requestCameraPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  launchImageLibraryAsync: jest.fn().mockResolvedValue({ canceled: true }),
  launchCameraAsync: jest.fn().mockResolvedValue({ canceled: true }),
}));
jest.mock("../../src/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" } }) }));

// Socket falso: guarda os ouvintes e responde ao "entrar no grupo".
const mockHandlers = {};
let mockCanSend = false;
const mockSocket = {
  connected: true,
  on: jest.fn((ev, fn) => { (mockHandlers[ev] = mockHandlers[ev] || []).push(fn); }),
  off: jest.fn((ev, fn) => { mockHandlers[ev] = (mockHandlers[ev] || []).filter((f) => f !== fn); }),
  emit: jest.fn((ev, _arg, ack) => {
    if (ev === "join_community_group" && typeof ack === "function") ack({ ok: true, can_send: mockCanSend });
  }),
};
jest.mock("../../src/services/socket", () => ({ getSocket: () => mockSocket, SOCKET_ACK_TIMEOUT_MS: 8000 }));

jest.mock("../../src/services/communities", () => {
  const real = jest.requireActual("../../src/services/communities");
  return {
    ...real,
    listCommunities: jest.fn(),
    fetchMyMatches: jest.fn(),
    createCommunity: jest.fn(),
    uploadCommunityAvatar: jest.fn(),
    joinCommunity: jest.fn(),
    fetchCommunity: jest.fn(),
    fetchEligibleMatches: jest.fn(),
    addMatchesToCommunity: jest.fn(),
    fetchMembers: jest.fn().mockResolvedValue([]),
    fetchRequests: jest.fn().mockResolvedValue([]),
    joinGroup: jest.fn(),
    fetchGroupMessages: jest.fn(),
    sendGroupText: jest.fn(),
    sendGroupImage: jest.fn(),
    markGroupRead: jest.fn().mockResolvedValue({ ok: true }),
    openGroupViewOnce: jest.fn(),
  };
});

const disparar = (evento, payload) => act(() => { (mockHandlers[evento] || []).forEach((fn) => fn(payload)); });
const agora = () => new Date().toISOString();
const amanha = () => new Date(Date.now() + 86400000).toISOString();

const navegacao = () => ({ navigate: jest.fn(), addListener: jest.fn(() => jest.fn()), isFocused: () => true });
const montar = (Tela, params, navigation = navegacao()) => {
  render(<ToastProvider><Tela navigation={navigation} route={{ params }} /></ToastProvider>);
  return navigation;
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockHandlers).forEach((k) => delete mockHandlers[k]);
  mockCanSend = false;
});

// ── Lista ─────────────────────────────────────────────────────────────────
describe("Comunidades — lista", () => {
  beforeEach(() => {
    listCommunities.mockResolvedValue({
      mine: [{
        id: 1, name: "Casais do Recife", member_count: 3, unread: 2, last_activity_at: agora(),
        last_message: { group_name: "Geral", type: "text", text: "oi", sender_name: "Bia" },
      }],
      pending: [{ id: 3, name: "Pendente Liberal", member_count: 5 }],
      discover: [{ id: 2, name: "Liberais do Sertão", category: "Liberal", privacy: "approval", member_count: 10, description: "Rolês e conversa" }],
    });
  });

  it("mostra suas comunidades (prévia + não lidas), pedidos e descobrir", async () => {
    const nav = montar(Communities, {});
    expect(await screen.findByText("Casais do Recife")).toBeTruthy();
    expect(screen.getByText("Geral · Bia: oi")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("Aguardando aprovação")).toBeTruthy();
    expect(screen.getByText("Liberais do Sertão")).toBeTruthy();

    fireEvent.press(screen.getByTestId("my-community-1"));
    expect(nav.navigate).toHaveBeenCalledWith("Community", { communityId: 1 });
  });

  it("filtra Descobrir por categoria", async () => {
    montar(Communities, {});
    await screen.findByText("Casais do Recife");
    fireEvent.press(screen.getByTestId("filter-Casais"));
    await waitFor(() => expect(listCommunities).toHaveBeenLastCalledWith({ category: "Casais", q: undefined }));
  });

  it("pedir para entrar (sob aprovação) avisa e recarrega", async () => {
    joinCommunity.mockResolvedValue({ status: "pending" });
    montar(Communities, {});
    await screen.findByText("Liberais do Sertão");
    fireEvent.press(screen.getByTestId("join-2"));
    expect(await screen.findByText("Pedido enviado. Um administrador vai analisar.")).toBeTruthy();
    expect(joinCommunity).toHaveBeenCalledWith(2);
    await waitFor(() => expect(listCommunities.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it("cabeçalho em telas estreitas: título e 'Nova' ficam em uma linha (sem 'Comunida/des')", async () => {
    montar(Communities, {});
    await screen.findByText("Casais do Recife");
    const titulo = screen.getByTestId("communities-title");
    expect(titulo.props.numberOfLines).toBe(1);
    expect(titulo.props.adjustsFontSizeToFit).toBe(true);
    expect(screen.getByText("Nova").props.numberOfLines).toBe(1);
  });

  it("botão Voltar leva para Conversas", async () => {
    const nav = montar(Communities, {});
    await screen.findByText("Casais do Recife");
    fireEvent.press(screen.getByLabelText("Voltar para Conversas"));
    expect(nav.navigate).toHaveBeenCalledWith("Matches");
  });

  it("aberta pelo Descobrir, o Voltar volta para o Descobrir", async () => {
    const nav = montar(Communities, { from: "Discovery" });
    await screen.findByText("Casais do Recife");
    fireEvent.press(screen.getByTestId("communities-back"));
    expect(nav.navigate).toHaveBeenCalledWith("Discovery");
  });
});

// ── Criar comunidade com Matches ──────────────────────────────────────────
describe("Comunidades — criar com Matches", () => {
  it("envia nome, categoria, privacidade e os Matches escolhidos", async () => {
    listCommunities.mockResolvedValue({ mine: [], pending: [], discover: [] });
    fetchMyMatches.mockResolvedValue([
      { id: "u1", name: "Bia Lima", relationship_label: "Individual" },
      { id: "u2", name: "Caio Reis", relationship_label: "Casal" },
    ]);
    createCommunity.mockResolvedValue({ id: 9, name: "Casais do Sertão", member_count: 2 });
    const nav = montar(Communities, {});

    expect(await screen.findByTestId("communities-empty")).toBeTruthy();
    fireEvent.press(screen.getByTestId("new-community"));
    fireEvent.changeText(await screen.findByTestId("community-name"), "Casais do Sertão");
    fireEvent.press(screen.getByTestId("category-Casais"));
    fireEvent.press(screen.getByTestId("privacy-approval"));
    fireEvent.press(await screen.findByTestId("match-option-u1"));
    expect(screen.getByText("(1 selecionado)")).toBeTruthy();

    await act(async () => { fireEvent.press(screen.getByTestId("create-community-submit")); });
    expect(createCommunity).toHaveBeenCalledWith({
      name: "Casais do Sertão", description: "", category: "Casais", privacy: "approval", avatar_url: null, initialMemberIds: ["u1"],
    });
    expect(nav.navigate).toHaveBeenCalledWith("Community", { communityId: 9 });
  });
});

// ── Hub ───────────────────────────────────────────────────────────────────
const HUB = (extra = {}) => ({
  id: 5, name: "Casais do Recife", category: "Casais", privacy: "open", member_count: 3,
  description: "Encontros e conversas",
  membership: { role: "admin", status: "active" }, is_admin: true, can_add_members: true, pending_requests: 1,
  announcements: { id: 10, name: "Avisos", is_announcement: true, unread: 1, last_message: { type: "system", text: "Bia agora faz parte da comunidade", created_at: agora() } },
  groups: [{ id: 11, name: "Geral", unread: 0, last_message: { type: "text", text: "oi", sender_name: "Bia", is_mine: false, created_at: agora() } }],
  other_groups: [{ id: 12, name: "Solteiros", member_count: 2 }],
  events: { next: { id: 1, title: "Festa na praia", event_date: amanha() }, upcoming_count: 1, past_count: 0 },
  ...extra,
});

describe("Comunidades — hub", () => {
  it("cabeçalho, Eventos, Avisos, grupos e botões de admin", async () => {
    fetchCommunity.mockResolvedValue(HUB());
    const nav = montar(CommunityHub, { communityId: 5 });

    expect(await screen.findByText("Casais do Recife")).toBeTruthy();
    expect(screen.getByText("Comunidade · 3 participantes")).toBeTruthy();
    expect(screen.getByTestId("community-events-row")).toHaveTextContent(/Festa na praia/);
    expect(screen.getByTestId("community-announcements-row")).toHaveTextContent(/Bia agora faz parte da comunidade/);
    expect(screen.getByText("Grupos dos quais você participa")).toBeTruthy();
    expect(screen.getByTestId("community-group-11")).toHaveTextContent(/Bia: oi/);
    expect(screen.getByText("Outros grupos da comunidade")).toBeTruthy();
    expect(screen.getByTestId("add-group")).toBeTruthy();
    expect(screen.getByTestId("pending-requests")).toBeTruthy();

    fireEvent.press(screen.getByTestId("community-announcements-row"));
    expect(nav.navigate).toHaveBeenCalledWith("CommunityChat", { communityId: 5, groupId: 10 });
    fireEvent.press(screen.getByTestId("community-events-row"));
    expect(nav.navigate).toHaveBeenCalledWith("CommunityEvents", { communityId: 5 });
  });

  it("Voltar retorna à lista sem perder de onde ela foi aberta (Descobrir/Conversas)", async () => {
    fetchCommunity.mockResolvedValue(HUB());
    const nav = montar(CommunityHub, { communityId: 5 });
    await screen.findByText("Casais do Recife");
    fireEvent.press(screen.getByTestId("community-back"));
    // `merge: true` preserva o `from` da rota Comunidades no React Navigation 7.
    expect(nav.navigate).toHaveBeenCalledWith("Communities", undefined, { merge: true });
  });

  it("+ Adicionar Matches: lista os elegíveis e adiciona com 1 toque", async () => {
    fetchCommunity.mockResolvedValue(HUB());
    fetchEligibleMatches.mockResolvedValue({ canAdd: true, matches: [{ id: "u3", name: "Duda Alves", relationship_label: "Casal" }] });
    addMatchesToCommunity.mockResolvedValue({ added: [{ id: "u3", name: "Duda Alves" }], already_members: [], member_count: 4 });
    montar(CommunityHub, { communityId: 5 });

    fireEvent.press(await screen.findByTestId("add-matches"));
    fireEvent.press(await screen.findByTestId("match-option-u3"));
    await act(async () => { fireEvent.press(screen.getByTestId("add-matches-submit")); });
    expect(addMatchesToCommunity).toHaveBeenCalledWith(5, ["u3"]);
    expect(await screen.findByText("1 pessoa adicionada à comunidade.")).toBeTruthy();
  });

  it("membro comum: sem 'Adicionar grupo' e sem 'Adicionar Matches' em comunidade fechada", async () => {
    fetchCommunity.mockResolvedValue(HUB({
      membership: { role: "member", status: "active" }, is_admin: false, can_add_members: false, pending_requests: 0, privacy: "approval",
    }));
    montar(CommunityHub, { communityId: 5 });
    await screen.findByText("Casais do Recife");
    expect(screen.queryByTestId("add-group")).toBeNull();
    expect(screen.queryByTestId("add-matches")).toBeNull();
    expect(screen.queryByTestId("pending-requests")).toBeNull();
  });
});

// ── Chat do subgrupo ──────────────────────────────────────────────────────
const MENSAGENS_AVISOS = () => ({
  group: { id: 10, community_id: 5, name: "Avisos", is_announcement: true },
  can_send: false,
  pagination: { hasNext: false },
  messages: [
    { id: 2, group_id: 10, type: "text", content: "Bem-vindos!", sender_id: "admin", sender: { name: "Ana Souza", relationship_label: "Casal" }, created_at: agora() },
    { id: 1, group_id: 10, type: "system", content: "Ana Souza criou a comunidade", sender_id: null, created_at: agora() },
  ],
});

describe("Comunidades — chat do subgrupo", () => {
  it("Avisos para membro comum: só leitura, com o aviso no lugar da digitação", async () => {
    fetchGroupMessages.mockResolvedValue(MENSAGENS_AVISOS());
    montar(CommunityChat, { communityId: 5, groupId: 10 });

    expect(await screen.findByTestId("announcement-readonly")).toHaveTextContent(/Apenas administradores podem enviar mensagens neste canal/);
    expect(screen.queryByTestId("community-input")).toBeNull();
    expect(screen.getByText("Bem-vindos!")).toBeTruthy();
    expect(screen.getByText("Ana Souza")).toBeTruthy();
    expect(screen.getByText("Casal")).toBeTruthy();
    expect(screen.getByText("Ana Souza criou a comunidade")).toBeTruthy();
    expect(mockSocket.emit).toHaveBeenCalledWith("join_community_group", 10, expect.any(Function));
  });

  it("admin no Avisos escreve e envia", async () => {
    mockCanSend = true;
    fetchGroupMessages.mockResolvedValue({ ...MENSAGENS_AVISOS(), can_send: true });
    sendGroupText.mockResolvedValue({ id: 3, group_id: 10, type: "text", content: "Regras novas", sender_id: "me", created_at: agora() });
    montar(CommunityChat, { communityId: 5, groupId: 10 });

    fireEvent.changeText(await screen.findByTestId("community-input"), "Regras novas");
    await act(async () => { fireEvent.press(screen.getByTestId("community-send")); });
    expect(sendGroupText).toHaveBeenCalledWith(5, 10, "Regras novas", null);
    expect(await screen.findByText("Regras novas")).toBeTruthy();
  });

  describe("teclado (mesmo arranjo do chat 1:1)", () => {
    // Desfaz o Platform.OS trocado e os spies (não vaza para os outros testes).
    afterEach(() => jest.restoreAllMocks());

    const abrirGeral = async () => {
      mockCanSend = true;
      fetchGroupMessages.mockResolvedValue({
        group: { id: 11, community_id: 5, name: "Geral", is_announcement: false }, can_send: true, pagination: { hasNext: false },
        messages: [{ id: 30, group_id: 11, type: "text", content: "Última mensagem", sender_id: "u2", sender: { name: "Bia" }, created_at: agora() }],
      });
      montar(CommunityChat, { communityId: 5, groupId: 11 });
      await screen.findByTestId("community-input");
    };

    it("Android: KeyboardAvoidingView 'height' envolvendo cabeçalho, lista e barra de digitação", async () => {
      jest.replaceProperty(Platform, "OS", "android");
      await abrirGeral();
      const kav = screen.getByTestId("community-keyboard-avoiding-view");
      expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.behavior).toBe("height");
      expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset).toBe(0);
      // Tudo dentro dele: quando o teclado sobe, a barra sobe junto.
      expect(within(kav).getByTestId("community-chat-back")).toBeTruthy();
      expect(within(kav).getByTestId("community-message-list")).toBeTruthy();
      expect(within(kav).getByTestId("community-input")).toBeTruthy();
      expect(within(kav).getByTestId("community-attach")).toBeTruthy();
      expect(within(kav).getByTestId("community-send")).toBeTruthy();
    });

    it("iOS: 'padding', como no chat 1:1", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      await abrirGeral();
      expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.behavior).toBe("padding");
    });

    it("teclado abriu: a lista volta para a última mensagem", async () => {
      jest.replaceProperty(Platform, "OS", "android");
      const ouvintes = {};
      const addListener = jest.spyOn(Keyboard, "addListener").mockImplementation((evento, fn) => {
        ouvintes[evento] = fn;
        return { remove: jest.fn() };
      });
      const rolar = jest.spyOn(FlatList.prototype, "scrollToOffset").mockImplementation(() => {});
      await abrirGeral();

      expect(ouvintes.keyboardDidShow).toEqual(expect.any(Function));
      act(() => { ouvintes.keyboardDidShow({ endCoordinates: { height: 300 } }); });
      expect(rolar).toHaveBeenCalledWith({ offset: 0, animated: true });
      addListener.mockRestore();
      rolar.mockRestore();
    });
  });

  it("Geral: mensagem nova chega em tempo real com nome e selo; responder cita a original", async () => {
    mockCanSend = true;
    fetchGroupMessages.mockResolvedValue({
      group: { id: 11, community_id: 5, name: "Geral", is_announcement: false }, can_send: true, pagination: { hasNext: false }, messages: [],
    });
    sendGroupText.mockResolvedValue({ id: 21, group_id: 11, type: "text", content: "Eu topo!", sender_id: "me", created_at: agora(), reply_to: { id: 20, sender_name: "Bia Lima", type: "text", content: "Happy hour?" } });
    montar(CommunityChat, { communityId: 5, groupId: 11 });

    await screen.findByTestId("community-input");
    disparar("new_community_message", { id: 20, group_id: 11, type: "text", content: "Happy hour?", sender_id: "u2", sender: { name: "Bia Lima", relationship_label: "Individual" }, created_at: agora() });
    disparar("new_community_message", { id: 99, group_id: 77, type: "text", content: "De outro grupo", sender_id: "u9", created_at: agora() });
    expect(screen.getByText("Happy hour?")).toBeTruthy();
    expect(screen.getByText("Bia Lima")).toBeTruthy();
    expect(screen.getByText("Individual")).toBeTruthy();
    expect(screen.queryByText("De outro grupo")).toBeNull();

    fireEvent(screen.getByTestId("community-message-20"), "longPress");
    fireEvent.press(await screen.findByTestId("community-action-reply"));
    expect(screen.getByTestId("community-reply-banner")).toHaveTextContent(/Bia Lima/);
    fireEvent.changeText(screen.getByTestId("community-input"), "Eu topo!");
    await act(async () => { fireEvent.press(screen.getByTestId("community-send")); });
    expect(sendGroupText).toHaveBeenCalledWith(5, 11, "Eu topo!", 20);
    expect(await screen.findByTestId("quote-21")).toHaveTextContent(/Happy hour\?/);
  });
});
